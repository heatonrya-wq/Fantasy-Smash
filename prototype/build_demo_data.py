"""Build a self-consistent mock season (weeks 1-4 plus Wed/Thu of week 5) for the UI prototype."""
import json
import random
from pathlib import Path

R = random.Random(7)
ROOT = Path(__file__).resolve().parents[1]
sched = json.load(open(ROOT / "db/seed/demo-season.json"))

CHARS = ["Fox", "Falco", "Marth", "Sheik", "Captain Falcon", "Jigglypuff", "Peach", "Ice Climbers",
         "Samus", "Pikachu", "Luigi", "Dr. Mario", "Yoshi", "Ganondorf", "Mario", "Donkey Kong",
         "Young Link", "Link", "Mr. Game & Watch", "Roy", "Mewtwo", "Zelda", "Ness", "Pichu", "Bowser", "Kirby"]
STAGES = [("Battlefield", 0), ("Final Destination", 0), ("Yoshi's Story", 0), ("Fountain of Dreams", 0),
          ("Pokémon Stadium", 1), ("Dream Land N64", 0), ("Kongo Jungle N64", 0), ("Yoshi's Island N64", 0),
          ("Princess Peach's Castle", 1), ("Rainbow Cruise", 1), ("Kongo Jungle", 1), ("Jungle Japes", 1),
          ("Great Bay", 1), ("Temple", 1), ("Brinstar", 1), ("Brinstar Depths", 1), ("Yoshi's Island", 0),
          ("Green Greens", 1), ("Corneria", 1), ("Venom", 1), ("Poké Floats", 1), ("Mute City", 1),
          ("Big Blue", 1), ("Onett", 1), ("Fourside", 1), ("Icicle Mountain", 1), ("Mushroom Kingdom", 1),
          ("Mushroom Kingdom II", 1), ("Flat Zone", 1)]
ITEMS = ["Beam Sword", "Home-Run Bat", "Fan", "Star Rod", "Lip's Stick", "Ray Gun", "Fire Flower",
         "Super Scope", "Green Shell", "Red Shell", "Mr. Saturn", "Bob-omb", "Motion-Sensor Bomb",
         "Freezie", "Party Ball", "Barrel Cannon", "Hammer", "Poké Ball", "Heart Container",
         "Maxim Tomato", "Warp Star", "Super Mushroom", "Poison Mushroom", "Starman", "Bunny Hood",
         "Metal Box"]
TEAMS = [("Sky Comets", "SKY", "#e8202a"), ("Thunder Gulls", "THG", "#f5a300"), ("Riptide", "RIP", "#0091d5"),
         ("Lava Lords", "LAV", "#d4451c"), ("Ghost Lights", "GST", "#7b5cd6"), ("Rocket Boys", "RKT", "#1f6bff"),
         ("Glacier Kings", "GLK", "#26a6b8"), ("Hornet Swarm", "HRN", "#c99a00"), ("Storm Front", "STF", "#4b6584"),
         ("Iron Knights", "IRN", "#6d6d78"), ("Cyclone Club", "CYC", "#12a36b"), ("Meteor Mob", "MTR", "#b03a8c"),
         ("Phantom Five", "PHN", "#2b2b38")]
DIV_NAMES = {"A1": "Gale Division", "A2": "Ember Division", "B1": "Tide Division", "B2": "Stone Division"}
CONF = {"A": "Sky Conference", "B": "Ground Conference"}
SCORING = dict(game_win=3, ko=2, assist=1, stock_lost=-1, sd=-2, team_kill=-3, stock_left=1,
               dmg_per_100=1, partner_dmg_per_100=-1, spike=1, item_ko=1, shutout=2, comeback=2, last_standing=1)
SET_WIN_BONUS = 5
CURRENT_WEEK = 5
NOW = "2026-12-18T18:30:00-05:00"  # demo clock: week 5, Friday 6:30 PM ET


def slug(s):
    return "".join(c.lower() if c.isalnum() else "-" for c in s).strip("-").replace("--", "-")


# Fighters with rolled levels
fighters = []
for c in CHARS:
    fighters.append({"id": slug(c), "name": c, "level": R.randint(5, 9)})
R.shuffle(fighters)

# Teams: pair fighters, assign divisions by schedule indices
div_of = {t: d for d, ts in sched["divisions"].items() for t in ts}
teams = []
for i, (name, short, color) in enumerate(TEAMS):
    a, b = fighters[2 * i], fighters[2 * i + 1]
    d = div_of[i]
    teams.append({"id": slug(name), "idx": i, "name": name, "short": short, "color": color,
                  "division": DIV_NAMES[d], "conference": CONF[d[0]], "fighters": [a["id"], b["id"]],
                  "stages": [], "items": [], "chem": {"state": "full", "label": "Full chemistry", "level_mod": 1, "handicap_mod": 1, "weeks": 4}})

# Home pools: 4 stages each, every stage used
stage_cycle = [s for s, _ in STAGES]
R.shuffle(stage_cycle)
pool_slots = stage_cycle + R.sample(stage_cycle, 52 - len(stage_cycle))
for i, t in enumerate(teams):
    picks = []
    for s in pool_slots[4 * i:4 * i + 4]:
        picks.append(s)
    t["stages"] = [{"name": picks[k], "for": t["fighters"][k // 2]} for k in range(4)]
items = ITEMS[:]
R.shuffle(items)
for i, t in enumerate(teams):
    t["items"] = items[2 * i:2 * i + 2]
hazard = {s: h for s, h in STAGES}

fmap = {f["id"]: f for f in fighters}
tmap = {t["idx"]: t for t in teams}

# A week-3 blind swap between two teams to show chemistry rebuilding
swap_a, swap_b = teams[2], teams[9]
fa, fb = swap_a["fighters"][1], swap_b["fighters"][0]
# before week 3 they had each other's fighter; record history
blind_swap = {"week": 3, "teams": [swap_a["id"], swap_b["id"]], "sent": {swap_a["id"]: fb, swap_b["id"]: fa},
              "received": {swap_a["id"]: fa, swap_b["id"]: fb}}
for t in (swap_a, swap_b):
    t["chem"] = {"state": "neutral", "label": "Building (new pair since week 3)", "level_mod": 0, "handicap_mod": 0, "weeks": 2}


def roster(team, week):
    if week < 3 and team in (swap_a, swap_b):
        return [blind_swap["sent"][team["id"]] if f == blind_swap["received"][team["id"]] else f for f in team["fighters"]]
    return team["fighters"]


def strength(team, week):
    lv = sum(fmap[f]["level"] for f in roster(team, week)) / 2
    if team in (swap_a, swap_b):
        chem = -0.5 if week in (3, 4) else 0
    else:
        chem = 0 if week <= 2 else (0.25 if week <= 4 else 0.5)
    return lv + chem


def sim_game(home, away, week, stage):
    sh, sa = strength(home, week) + 0.35, strength(away, week)
    hf, af = roster(home, week), roster(away, week)
    stocks = {f: 4 for f in hf + af}
    side = {f: "home" for f in hf} | {f: "away" for f in af}
    brink = {"home": False, "away": False}
    st = {f: dict(kos=0, assists=0, stocks_lost=0, sds=0, team_kills=0, dmg=0.0, partner_dmg=0.0,
                  spikes=0, item_kos=0) for f in stocks}
    events = []
    frame = 0
    p_sd = 0.10 + (0.08 if hazard[stage] else 0)
    while True:
        alive_h = [f for f in hf if stocks[f] > 0]
        alive_a = [f for f in af if stocks[f] > 0]
        th, ta = sum(stocks[f] for f in hf), sum(stocks[f] for f in af)
        if th == 1 and ta >= 2:
            brink["home"] = True
        if ta == 1 and th >= 2:
            brink["away"] = True
        if not alive_h or not alive_a:
            break
        p_home_dies = sa ** 3 / (sa ** 3 + sh ** 3)
        victims = alive_h if R.random() < p_home_dies else alive_a
        victim = R.choice(victims)
        mine = alive_h if victim in alive_h else alive_a
        opp = alive_a if victim in alive_h else alive_h
        frame += R.randint(1500, 4200)
        pct = round(R.uniform(55, 165), 1)
        r = R.random()
        ev = {"victim": victim, "frame": frame, "pct": pct, "killer": None, "sd": False, "team_kill": False,
              "spike": False, "item": None}
        partner = [f for f in mine if f != victim]
        if r < p_sd:
            ev["sd"] = True
            st[victim]["sds"] += 1
        elif r < p_sd + 0.06 and partner:
            ev["team_kill"] = True
            ev["killer"] = partner[0]
            st[partner[0]]["team_kills"] += 1
            st[partner[0]]["partner_dmg"] += pct * 0.4
        else:
            killer = max(opp, key=lambda f: fmap[f]["level"] + R.random() * 4)
            ev["killer"] = killer
            st[killer]["kos"] += 1
            if R.random() < 0.12:
                ev["spike"] = True
                st[killer]["spikes"] += 1
            if R.random() < 0.08:
                own = home if killer in hf else away
                ev["item"] = R.choice(own["items"]) if R.random() < 0.7 else R.choice(ITEMS)
                st[killer]["item_kos"] += 1
            others = [f for f in opp if f != killer]
            if others and R.random() < 0.5:
                st[others[0]]["assists"] += 1
        attackers = opp if not ev["team_kill"] else opp + partner
        for a in attackers:
            st[a]["dmg"] += pct / len(attackers)
        stocks[victim] -= 1
        st[victim]["stocks_lost"] += 1
        events.append(ev)
    winner = "home" if any(stocks[f] > 0 for f in hf) else "away"
    win_f = hf if winner == "home" else af
    win_stocks_lost = sum(st[f]["stocks_lost"] for f in win_f)
    survivors = [f for f in stocks if stocks[f] > 0]
    lines = {}
    for f in stocks:
        won = side[f] == winner
        s = st[f]
        pts = {
            "Game win": SCORING["game_win"] if won else 0,
            "KOs": SCORING["ko"] * s["kos"],
            "Assists": SCORING["assist"] * s["assists"],
            "Stocks lost": SCORING["stock_lost"] * s["stocks_lost"],
            "SDs": SCORING["sd"] * s["sds"],
            "Team-kills": SCORING["team_kill"] * s["team_kills"],
            "Stocks left": SCORING["stock_left"] * stocks[f],
            "Damage": round(SCORING["dmg_per_100"] * s["dmg"] / 100, 2),
            "Partner damage": round(SCORING["partner_dmg_per_100"] * s["partner_dmg"] / 100, 2),
            "Spikes": SCORING["spike"] * s["spikes"],
            "Item KOs": SCORING["item_ko"] * s["item_kos"],
            "Shutout": SCORING["shutout"] if won and win_stocks_lost == 0 else 0,
            "Comeback": SCORING["comeback"] if won and brink[winner] else 0,
            "Last standing": SCORING["last_standing"] if len(survivors) == 1 and survivors[0] == f else 0,
        }
        total = round(sum(pts.values()), 2)
        lines[f] = {"kos": s["kos"], "assists": s["assists"], "stocks_lost": s["stocks_lost"], "sds": s["sds"],
                    "team_kills": s["team_kills"], "stocks_left": stocks[f], "dmg": round(s["dmg"]),
                    "spikes": s["spikes"], "item_kos": s["item_kos"], "points": total,
                    "breakdown": {k: v for k, v in pts.items() if v}}
    return {"stage": stage, "winner": winner, "duration_s": round(frame / 60), "lines": lines,
            "events": events}


def pick_stage(team, used):
    choices = [s["name"] for s in team["stages"] if s["name"] not in used] or [s["name"] for s in team["stages"]]
    return R.choice(choices)


sets = []
for i, s in enumerate(sched["sets"]):
    home, away = tmap[s["home"]], tmap[s["away"]]
    ent = {"id": f"s{i + 1}", "week": s["week"], "date": s["date"], "time": s["time_et"], "day": s["day"],
           "home": home["id"], "away": away["id"], "status": "scheduled", "games": [], "score": [0, 0],
           "odds_home": None, "points": {}}
    p = (strength(home, s["week"]) + 0.35) ** 3
    q = strength(away, s["week"]) ** 3
    gp = p / (p + q)
    set_p = gp * gp * (3 - 2 * gp)
    ent["odds_home"] = round(set_p * 100)
    done = s["week"] < CURRENT_WEEK or (s["week"] == CURRENT_WEEK and s["day"] <= 1)
    if done:
        used = []
        while max(ent["score"]) < 2:
            st = pick_stage(home, used)
            used.append(st)
            g = sim_game(home, away, s["week"], st)
            ent["games"].append(g)
            ent["score"][0 if g["winner"] == "home" else 1] += 1
        ent["status"] = "complete"
        ent["winner"] = home["id"] if ent["score"][0] == 2 else away["id"]
        ent["home_fighters"], ent["away_fighters"] = roster(home, s["week"]), roster(away, s["week"])
        for f in ent["home_fighters"] + ent["away_fighters"]:
            avg = sum(g["lines"][f]["points"] for g in ent["games"]) / len(ent["games"])
            won = (f in ent["home_fighters"]) == (ent["winner"] == home["id"])
            ent["points"][f] = round(avg + (SET_WIN_BONUS if won else 0), 2)
    sets.append(ent)

# Fantasy league
owners = [("you", "You", "Fox Only FD"), ("kenji", "kenji", "Wavedash Inc."), ("mayam", "maya_m", "Pound Town"),
          ("dre", "DreSmash", "No Items Fox Only"), ("tlee", "t.lee", "Final Destination Bros"),
          ("ogsam", "og_sam", "Peach Cobbler")]
order = sorted(fighters, key=lambda f: -(f["level"] + R.random() * 2.5))
rosters = {o[0]: [] for o in owners}
draft = []
pick = 0
for rnd in range(4):
    seq = owners if rnd % 2 == 0 else owners[::-1]
    for o in seq:
        f = order[pick]
        pick += 1
        rosters[o[0]].append(f["id"])
        draft.append({"round": rnd + 1, "pick": pick, "owner": o[0], "fighter": f["id"]})
free_agents = [f["id"] for f in order[pick:]]


def week_points(fid, week):
    return round(sum(s["points"].get(fid, 0) for s in sets if s["week"] == week and s["status"] == "complete"), 2)


lineups = {}
for o, fs in rosters.items():
    lineups[o] = {}
    for w in range(1, 13):
        starters = sorted(fs, key=lambda f: -fmap[f]["level"])[:3]
        lineups[o][w] = starters

ids = [o[0] for o in owners]


def rr(ids):
    n = len(ids)
    arr = ids[:]
    rounds = []
    for _ in range(n - 1):
        rounds.append([(arr[i], arr[n - 1 - i]) for i in range(n // 2)])
        arr = [arr[0]] + [arr[-1]] + arr[1:-1]
    return rounds


rounds = rr(ids)
matchups = []
for w in range(1, 11):
    for h, a in rounds[(w - 1) % 5]:
        m = {"week": w, "home": h, "away": a}
        if w <= CURRENT_WEEK:
            m["home_pts"] = round(sum(week_points(f, w) for f in lineups[h][w]), 2)
            m["away_pts"] = round(sum(week_points(f, w) for f in lineups[a][w]), 2)
        matchups.append(m)

for f in fighters:
    f["season_points"] = round(sum(week_points(f["id"], w) for w in range(1, CURRENT_WEEK + 1)), 2)
    f["team"] = next(t["id"] for t in teams if f["id"] in t["fighters"])
    f["owner"] = next((o for o, fs in rosters.items() if f["id"] in fs), None)
    f["projection"] = round(6 + (f["level"] - 5) * 3.2 + R.uniform(-2, 2), 1)

chat = [
    {"who": "system", "text": "Week 4 final: You beat og_sam 61.4 to 48.9.", "t": "Mon 9:02 AM"},
    {"who": "kenji", "text": "who let Peach Cobbler draft a Lvl 9 Jigglypuff in round 1 lmao", "t": "Mon 9:40 AM"},
    {"who": "ogsam", "text": "she's gonna rest the whole league, watch", "t": "Mon 9:44 AM"},
    {"who": "system", "text": "Blind swap executed in week 3: Riptide and Iron Knights traded fighters blind.", "t": "Wed 7:00 PM"},
    {"who": "dre", "text": "Icicle Mountain in the pool is a war crime", "t": "Thu 8:12 PM"},
    {"who": "mayam", "text": "my Ice Climbers SD'd twice on Big Blue. I'm logging off", "t": "Thu 9:05 PM"},
]

data = {"now": NOW, "week": CURRENT_WEEK, "fighters": fighters, "teams": teams, "sets": sets,
        "owners": [{"id": o, "handle": h, "team": n} for o, h, n in owners], "rosters": rosters,
        "free_agents": free_agents, "draft": draft, "lineups": lineups, "matchups": matchups,
        "chat": chat, "blind_swap": blind_swap, "scoring": SCORING, "set_win_bonus": SET_WIN_BONUS,
        "hazard": hazard}
out = ROOT / "prototype/data.json"
json.dump(data, open(out, "w"), ensure_ascii=False, separators=(",", ":"))
print("wrote", out, out.stat().st_size, "bytes;", sum(1 for s in sets if s["status"] == "complete"), "sets played")
