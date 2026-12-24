"""Reads the documents of the four seasons played before the website and writes apps/web/lib/past-seasons/<season>.json.

    python tools/past-seasons/build.py ["<folder of documents>"]

Without a folder it reads "Past seasons" in the games folder (tools/runner/folders.py).

It stops when a record, a score or a total doesn't add up, unless the slip is listed in KNOWN. docs/past-seasons.md says how to correct something.
"""
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parents[1] / "runner")]
import folders  # noqa: E402
from sheets import read  # noqa: E402

ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else folders.games_folder() / "Past seasons"
OUT = Path(__file__).parents[2] / "apps/web/lib/past-seasons"

# Lines that are not shown, and last names. The first part finds the text, the second replaces it.
LEFT_OUT = [
    (r"^That \w+ guy beat Stupid Kong 20-9\.\s*$", ""),
    (r"^Captain Falcon has never heard the saying .*?\.\s+(?=The Captain crushes)", ""),
    (r"\bCade B\w+", "Cade"),
]
# Slips in the documents themselves, looked at by hand. docs/past-seasons.md lists them.
KNOWN = {
    "melee-2012 week 7: kirby is 3-4, printed 3-3",
    "melee-2012 week 1: Cade's starters add up to 126, printed 119",
    "melee-2012 week 1: kirby has 25 on the roster and 15 in the words",
    "melee-2012 week 2: Corydon has 5 starters and 5 on the bench",
    "melee-2012 week 2: Corydon's starters add up to 94, printed 84",
    "melee-2012 week 3: Corydon's starters add up to 133, printed 153",
    "melee-2012 week 7: Corydon's starters add up to 118, printed 138",
    "melee-2012 week 8: Cade's starters add up to 118, printed 120",
    "melee-2012 week 12: Cade's starters add up to 118, printed 102",
    "melee-ultimate-2023 Week 3: fox @ dr-mario: dr-mario came in 1-1, printed 2-0",
    "melee-ultimate-2023 Week 4: dr-mario @ mario: dr-mario came in 2-1, printed 3-0",
    "melee-ultimate-2023 Week 6: Cade's pichu has 14, the game says 18",
    "melee-ultimate-2023 Week 6: Jacob's kirby has 49, the game says 14",
    "melee-ultimate-2023 Week 6: Jacob's luigi has 14, the game says 49",
    "melee-ultimate-2023 Week 10: Ryan's marth has 31, the game says 29",
    "melee-ultimate-2023 Week 10: Ryan's roy has 29, the game says 31",
}

NAMES = {
    "ganondorf": "ganondorf ganon", "bowser": "bowser", "mewtwo": "mewtwo", "donkey-kong": "donkey_kong dk dnokey_kong", "link": "link", "yoshi": "yoshi",
    "peach": "peach", "zelda": "zelda zelda/shiek zelda/sheik", "samus": "samus", "jigglypuff": "jigglypuff jigglypufff jiggplypuff", "pikachu": "pikachu", "pichu": "pichu",
    "mr-game-and-watch": "mgw m.gw mr._game_&_watch mr._game_and_watch game_and_watch game_&_watch mr.g&w mr._g_&_w g&w", "mario": "mario", "kirby": "kirby", "dr-mario": "dr._mario",
    "falco": "falco", "fox": "fox", "captain-falcon": "captain_falcon c._falcon cpt._falcon", "luigi": "luigi", "roy": "roy", "marth": "marth", "ness": "ness",
    "young-link": "young_link younglink y_link", "sheik": "sheik", "bowser-jr": "bowser_jr bowser_jr.", "king-k-rool": "king_k_rool", "sonic": "sonic", "isabelle": "isabelle",
    "mii-swordfighter": "mii mii_sword", "byleth": "byleth", "hero": "hero", "wario": "wario", "pit": "pit", "chrom": "chrom", "inkling": "inkling", "pac-man": "pac-man",
    "bayonetta": "bayonetta", "little-mac": "little_mac", "joker": "joker",
}
SLUG = {alias.replace("_", " "): slug for slug, aliases in NAMES.items() for alias in aliases.split()}
problems = []


def slug(name):
    return SLUG[re.sub(r"\s+", " ", name.replace("’", "'")).strip().lower()]


def text(path):
    return (ROOT / path).read_text(encoding="utf-8-sig")


def clean(words):
    for find, put in LEFT_OUT:
        words = re.sub(find, put, words, flags=re.M)
    return re.sub(r"[ \t]+$", "", words, flags=re.M).strip()


def wrong(what):
    if what not in KNOWN:
        problems.append(what)


def settle(week):
    """The bench has the points of the games. A total that was added up wrong keeps what was printed, beside the right sum."""
    scores = {f: s for g in week["games"] for f, s in zip((g["away"], g["home"]), g["score"])}
    for own in week["owners"]:
        for p in own["bench"]:
            p["points"] = scores[p["fighter"]]
        total = sum(p["points"] for p in own["starters"])
        if total != own["points"] and not any("counted" in p for p in own["starters"]):
            own["sum"] = total


def winner(g):
    return g["home"] if g["won"] == "home" else g["away"]


def records(games, into):
    for g in games:
        for side in ("away", "home"):
            into[g[side]][0 if g["won"] == side else 1] += 1


def same(season, week, table, printed):
    for f, (w, l) in printed.items():
        if table[f] != [w, l]:
            wrong(f"{season} week {week}: {f} is {table[f][0]}-{table[f][1]}, printed {w}-{l}")


def standings(groups, table):
    return [{"name": n, "rows": [{"fighter": f, "won": table[f][0], "lost": table[f][1]} for f in fs]} for n, fs in groups]


def save(season):
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{season['id']}.json").write_text(json.dumps(season, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


# ---- Melee, 2012 ----
DIVISIONS = ["BSP", "Girl Power", "Tiny Tims", "Humans"]
PICK = re.compile(r"([A-Za-z][A-Za-z.& ]*?)\s*\((\d+)\)[\s+]*-\s*(\(-\d+\)|\d+)")
SCORE = re.compile(r"(?<![\d#.])(\d+(?:\.\d+)?)\s*[-–]\s*\(?(-?\d+(?:\.\d+)?)\)?(?![\d%])")
# Week 15 has no standings from the week before to compare with, so its winners were read by hand.
WEEK_15 = "dr-mario peach mario young-link yoshi mr-game-and-watch mewtwo zelda roy jigglypuff kirby falco".split()
# Scores the words give in another way than "20-14", or more than once.
SAID = {(1, "mewtwo"): (17, 17), (1, "link"): (18, 18), (13, "zelda"): (15, 15), (13, "link"): (16, 16), (12, "link"): (16, 18), (16, "ganondorf"): (24, 20)}


def picks(block):
    return [{"fighter": slug(re.sub(r"^\s*(B|H|GP|TT|BSP|FLEX)\s*:", "", n)), "level": int(l), "points": int(p.strip("()"))} for n, l, p in PICK.findall(block)]


def table_2012(raw):
    end = raw.rfind("Humans\n")
    start = raw.rfind("BSP", 0, raw.rfind("Girl Power\n", 0, end))
    out, group = [], None
    for line in raw[start:].splitlines():
        head = line.split("\t")[0].strip()
        if head in DIVISIONS:
            group = (head, [])
            out.append(group)
        m = re.match(r"\s*(?:\d\.\s*)?([A-Z][A-Za-z.&/ ]*?)\s*(?:\([xy]\))?\s+(\d+)-(\d+)\b", line)
        if m and group:
            group[1].append((slug(m[1]), int(m[2]), int(m[3])))
    assert [len(r) for _, r in out] == [6, 6, 6, 6], out
    return out


def melee_2012():
    weeks, table, before = [], defaultdict(lambda: [0, 0]), {}
    for n in range(1, 17):
        if n == 14:
            weeks.append({"id": "14", "name": "Week 14", "missing": True})
            continue
        raw = text(f"weeks/SSBM{'' if n > 13 else 'F'}W{n}.docx.txt").replace("\u200b", "")
        printed = table_2012(raw)
        now = {f: (w, l) for _, rows in printed for f, w, l in rows}
        week = {"id": str(n), "name": f"Week {n}", "games": []}
        points = {}
        if n <= 13:
            cade, rest = re.split(r"CORYDON'S ROSTER", raw[raw.index("CADE'S ROSTER"):])
            corydon, rest = re.split(r"\nSCORE", rest, maxsplit=1)
            totals = [int(re.search(rf"{who}: (\d+)", rest)[1]) for who in ("Cade", "Corydon")]
            free = picks(re.split(r"F/A|Free Agents", rest, maxsplit=1)[1].split("Schedule")[0].split("Friday Night")[0].split("Thursday")[0])
            week["owners"] = []
            for who, block, total in (("Cade", cade, totals[0]), ("Corydon", corydon, totals[1])):
                first, bench = re.split(r"\nB:", block, maxsplit=1)
                own = {"name": who, "points": total, "starters": picks(first), "bench": picks(bench)}
                if len(own["starters"]) != 6 or len(own["bench"]) != 4:
                    wrong(f"melee-2012 week {n}: {who} has {len(own['starters'])} starters and {len(own['bench'])} on the bench")
                if sum(p["points"] for p in own["starters"]) != total:
                    wrong(f"melee-2012 week {n}: {who}'s starters add up to {sum(p['points'] for p in own['starters'])}, printed {total}")
                week["owners"].append(own)
            week["free"] = free
            points = {p["fighter"]: p["points"] for p in free + [x for o in week["owners"] for x in o["starters"] + o["bench"]]}
        # Every game: a line with both names, then what was written about it.
        body = re.split(r"\n[^\n]*(?:PUNCHING BAGS?|SUPER SMASHER)", raw, maxsplit=1)[0]
        if n == 1:
            body = body[body.index("Week 1\n"):]
        names = "|".join(sorted((re.escape(a) for a in SLUG), key=len, reverse=True))
        heads = list(re.finditer(rf"^\s*({names})\s+(vs|@)\s+({names})\s*:?[ \t]*([A-Z][a-z]+(?:day)? (?:Dawn|Morning|Afternoon|Evening|Night))?[ \t]*$", body, re.M | re.I))
        assert len(heads) == 12, (n, len(heads), [h[0] for h in heads])
        for i, h in enumerate(heads):
            words = body[h.end():heads[i + 1].start() if i < 11 else len(body)]
            g = {"away": slug(h[1]), "home": slug(h[3])}
            pair = (g["away"], g["home"])
            wins = [f for f in pair if f == WEEK_15[i]] if n == 15 else [f for f in pair if now[f][0] > before.get(f, (0, 0))[0]]
            assert len(wins) == 1, (n, pair, wins)
            g["won"] = "away" if wins[0] == g["away"] else "home"
            if n == 1:
                g["neutral"] = True
            found = [tuple(round(float(x)) for x in m) for m in SCORE.findall(words)]
            if (n, g["away"]) in SAID:
                score = SAID[n, g["away"]]
            else:
                assert found, (n, pair, words)
                high, low = max(found[-1]), min(found[-1])
                score = (high, low) if g["won"] == "away" else (low, high)
            g["score"] = list(score)
            for f, s in zip(pair, score):
                if points and points.get(f) != s:
                    wrong(f"melee-2012 week {n}: {f} has {points.get(f)} on the roster and {s} in the words")
            if h[4]:
                g["when"] = h[4]
            if clean(words):
                g["words"] = re.sub(r"\n\s*\n+", "\n\n", re.sub(r"^\s+", "", clean(words), flags=re.M) if n != 16 or i < 11 else clean(words))
            week["games"].append(g)
        if "owners" in week:
            settle(week)
        for key, title in (("best", "SUPER SMASHER"), ("worst", "PUNCHING BAGS?")):
            line = re.search(rf"{title}\s*\n\s*(.+)", raw)[1]
            week[key] = [slug(x) for x in re.findall(r"([A-Za-z.& ]+?)\s+Lv", line)]
        if n == 15:
            # Week 14's paper is gone, so the count starts again from what week 15 prints.
            for f, r in now.items():
                table[f] = list(r)
            for f, r in now.items():
                won = any(winner(g) == f for g in week["games"])
                gone = (r[0] - before[f][0] - won, r[1] - before[f][1] - (not won))
                if gone not in ((1, 0), (0, 1)):
                    wrong(f"melee-2012 week 14: {f} comes out as {gone}")
        else:
            records(week["games"], table)
            same("melee-2012", n, table, now)
        before = now
        weeks.append(week)
    weeks.append({"id": "playoffs", "name": "Playoffs", "missing": True})
    save({"id": "melee-2012", "game": "melee", "name": "Melee", "year": "2012", "owners": ["Cade", "Corydon"],
          "champion": {"fighter": "luigi", "note": "according to a later blog"},
          "standings": standings([(d, [r[0] for r in rows]) for d, rows in printed], table), "weeks": weeks})


# ---- Smash 64 ----
def smash_64():
    weeks, table = [], defaultdict(lambda: [0, 0])
    plan = re.split(r"\nWeek \d+\n", "\n" + text("n64/N64 Schedule.docx.txt").replace("\r", ""))[1:]
    for n in range(1, 7):
        raw = text(f"n64/FN64 Week {n}.docx.txt")
        week = {"id": str(n), "name": f"Week {n}", "games": [], "owners": []}
        points = {}
        for who, block, total in re.findall(r"(\w+)’s Roster[^\n]*\n(.*?)\nTotal: (\d+)", raw, re.S):
            rows = [{"fighter": slug(f), "points": int(p), "counted": int(c)} for f, p, c in re.findall(r"\d\.\s*([A-Za-z. ]+?):\s*(\d+)[^=\n]*=\s*(\d+)", block)]
            assert len(rows) == 4, (n, who, block)
            if sum(r["counted"] for r in rows) != int(total):
                wrong(f"smash-64 week {n}: {who} adds up to {sum(r['counted'] for r in rows)}, printed {total}")
            week["owners"].append({"name": who, "points": int(total), "starters": rows, "bench": []})
            points.update({r["fighter"]: r["points"] for r in rows})
        body = raw.split("Cade’s Comments", 1)[1].split("\n|", 1)[0]
        heads = list(re.finditer(r"^([A-Z][A-Za-z. ]+?)\s*@\s*([A-Z][A-Za-z. ]+?)\s*$", body, re.M))
        assert len(heads) == 6, (n, [h[0] for h in heads])
        times = {(slug(a), slug(b)): t.strip() for a, b, t in re.findall(r"^([A-Z][A-Za-z. ]+?)\s*@\s*(\w+(?: \w+)?)\t+([A-Z][a-z]+day \w+)", plan[n - 1], re.M)}
        for i, h in enumerate(heads):
            words = clean(body[h.end():heads[i + 1].start() if i < 5 else len(body)])
            a, b = slug(h[1]), slug(h[2])
            score = [points[a], points[b]]
            if sorted(score) not in [sorted(map(int, map(float, m))) for m in SCORE.findall(words)]:
                wrong(f"smash-64 week {n}: {a} @ {b} is {score} on the rosters, not in the words")
            week["games"].append({"away": a, "home": b, "won": "away" if score[0] > score[1] else "home", "score": score, "when": times[a, b], "words": words,
                                  **({"overtime": True} if re.search("sudden death|overtime", words) else {})})
        for key, title in (("best", "SUPER SMASHER"), ("worst", "PUNCHING BAG")):
            row = re.search(rf"{title}.*?\| Fighter: ([^|]+?) \| ([^|]+?)\s*\|", raw, re.S)
            week[key], week[key + "Words"] = [slug(row[1])], row[2]
        records(week["games"], table)
        weeks.append(week)
    weeks[5]["extra"] = {"title": "What to Expect! (Week 6 Edition)", "words": re.sub(r"\n\s*\n+", "\n\n", clean(text("n64/What to Expect! (Week 6 Edition).docx.txt")))}
    left = [("Left", "ness yoshi luigi mario"), ("Middle", "link fox donkey-kong kirby"), ("Right", "captain-falcon samus pikachu jigglypuff")]
    groups = [(d, sorted(fs.split(), key=lambda f: -table[f][0])) for d, fs in left]
    save({"id": "smash-64", "game": "ssb64", "name": "Smash 64", "year": "2015", "owners": ["Cade", "Corydon", "Ryan"], "champion": None, "planned": 14,
          "ended": "Cade’s asshole brother took the N64.",  # The year and the ending were told by Ryan; no document has them.
          "standings": standings(groups, table), "weeks": weeks})


# ---- Ultimate, 2020 ----
def ultimate_2020():
    book = read(ROOT / "ultimate/Standings and Stats.xlsx")
    groups, printed, order = [], {}, []
    for conference in ("WEST", "EAST"):
        for (r, c), v in sorted(book[conference].items()):
            if c == 3 and isinstance(book[conference].get((r, 4)), int) and isinstance(book[conference].get((r, 6)), int):
                f = slug(re.sub(r"\s*\(.*", "", v))
                printed[f] = (book[conference][r, 4], book[conference][r, 6])
                groups[-1][1].append(f)
            elif c == 3 and book[conference].get((r, 4)) == "Ovr Record":
                groups.append((v, []))
    assert [len(fs) for _, fs in groups] == [4] * 8, groups
    seen = {}
    for name, _ in groups:
        sheet = book[name]
        for (r, c), team in sorted(sheet.items()):
            if c not in (2, 9) or sheet.get((r + 2, c)) != "OPPONENT":
                continue
            me = slug(re.sub(r"\s*\(.*", "", team))
            for row in range(r + 3, r + 20):
                week = re.match(r"Week (\d+)", str(sheet.get((row, c - 1), "")))
                won = sheet.get((row, c + 1))
                if not week or won not in ("W", "L"):
                    continue
                other = sheet[row, c].strip()
                away = other.startswith("@")
                them = slug(re.sub(r"\s*\(.*", "", other.lstrip("@ ")))
                seen.setdefault((int(week[1]), *((me, them) if away else (them, me))), {})[me] = (won, sheet.get((row, c + 2)), sheet.get((row, c + 3)), str(sheet.get((row, c + 4), "")).strip())
    weeks, table = {}, defaultdict(lambda: [0, 0])
    days = {"Fri": "Friday", "Sat": "Saturday", "Sun": "Sunday", "Mon": "Monday"}
    for (n, a, h), sides in seen.items():
        label = f"ultimate-2020 week {n}: {a} @ {h}"
        if len(sides) != 2:
            wrong(f"{label} is on one sheet only: {sides}")
        if len({s[0] for s in sides.values()}) != len(sides):
            wrong(f"{label} has no single winner: {sides}")
        one, two = sides.get(a, (None,) * 4), sides.get(h, (None,) * 4)
        if None not in one[:3] and None not in two[:3] and (one[1], one[2]) != (two[2], two[1]):
            wrong(f"{label} has two scores: {one} and {two}")
        score = [one[1] if one[1] is not None else two[2], two[1] if two[1] is not None else one[2]]
        g = {"away": a, "home": h, "won": "away" if (one[0] or ("L" if two[0] == "W" else "W")) == "W" else "home", "score": None if score == [None, None] else score}
        day = re.search(r"\b(Fri|Sat|Sun|Mon)\b", f"{one[3]} {two[3]}")
        if day:
            g["when"] = days[day[1]]
        weeks.setdefault(n, []).append(g)
    out = []
    for n in sorted(weeks):
        rank = ["Friday", "Saturday", None, "Sunday", "Monday"]
        games = sorted(weeks[n], key=lambda g: rank.index(g.get("when")))
        if len(games) != 16 and n != 13:
            wrong(f"ultimate-2020 week {n} has {len(games)} games")
        records(games, table)
        out.append({"id": str(n), "name": f"Week {n}", "games": games})
    same("ultimate-2020", "13", table, printed)
    blog = clean(text("ultimate/Week 8 State of the League.docx.txt"))
    out[7]["extra"] = {"title": "Week 8 State of the League", "words": re.sub(r"^CADE [A-Z]+\s*\n", "", blog)}
    save({"id": "ultimate-2020", "game": "ultimate", "name": "Ultimate", "year": "2020", "owners": ["Cade", "Ryan"], "champion": None, "planned": 17,
          "standings": standings(groups, table), "weeks": out})


# ---- Melee's fighters in Ultimate, 2023-24 ----
def melee_ultimate():
    book, own = read(ROOT / "melee-ultimate/Standings, Schedule, and Stats.xlsx"), read(ROOT / "melee-ultimate/Fantasy Smash.xlsx")
    groups, printed = [], {}
    for conference in ("WEST", "EAST"):
        sheet = book[conference]
        for r in range(1, 18):
            if sheet.get((r, 4)) == "LVL":
                groups.append((sheet[r, 3], []))
            elif (r, 5) in sheet:
                f = slug(sheet[r, 3])
                groups[-1][1].append(f)
                printed[f] = (sheet[r, 5], sheet[r, 7])
    plan, stats = book["Schedule"], book["Scoring"]
    numbers, key = {}, None
    last = max(r for r, _ in stats)
    for r in range(1, last + 1):
        if (r, 1) in stats and (r, 11) not in stats:
            key = stats[r, 1]
        elif (r, 1) in stats:
            for c in (1, 11):
                numbers.setdefault((key, slug(stats[r, c]), slug(stats[r, 12 - c])), []).append({k: stats.get((r, c + d), 0) for k, d in (("kos", 1), ("sudden", 2), ("falls", 3), ("damage", 4), ("hit", 5), ("score", 8))})
    weeks, table, key = [], defaultdict(lambda: [0, 0]), None
    for r in range(1, max(r for r, _ in plan) + 1):
        a = plan.get((r, 1))
        if a is None or a == "AWAY":
            continue
        if (r, 11) not in plan:
            key = a
            regular = key.startswith("Week")
            if regular:
                weeks.append({"id": key[5:], "name": key, "games": []})
            elif weeks[-1]["id"] != "playoffs":
                same("melee-ultimate-2023", 12, table, printed)
                weeks.append({"id": "playoffs", "name": "Playoffs", "games": []})
            continue
        away, home = slug(a), slug(plan[r, 11])
        score = [plan[r, 5], plan[r, 7]]
        label = f"melee-ultimate-2023 {key}: {away} @ {home}"
        one, two = (next((s for s in numbers.get((key, *pair), []) if s["score"] == n), None) for pair, n in (((away, home), score[0]), ((home, away), score[1])))
        g = {"away": away, "home": home, "won": "away" if score[0] > score[1] else "home", "score": score, "when": plan[r, 12], "stage": plan[r, 13],
             "levels": [str(plan[r, 3]), str(plan[r, 9])]}
        if not regular:
            g["round"] = key
        for f, c in ((away, 2), (home, 10)):
            was = str(plan[r, c])
            if regular and was != f"{table[f][0]}-{table[f][1]}":
                wrong(f"{label}: {f} came in {table[f][0]}-{table[f][1]}, printed {was}")
        if not one or not two:
            wrong(f"{label} has no {score} on the Scoring sheet")
        else:
            if one["sudden"] or two["sudden"]:
                g["overtime"] = True
            g["stats"] = [{k: s[k] + (s["sudden"] if k == "kos" else 0) for k in ("kos", "falls", "damage", "hit")} for s in (one, two)]
        if regular:
            records([g], table)
        weeks[-1]["games"].append(g)
    for week in weeks[:12]:
        scores = {f: s for g in week["games"] for f, s in ((g["away"], g["score"][0]), (g["home"], g["score"][1]))}
        week["owners"] = []
        for who in ("Andrew", "Cade", "Jacob", "Ryan"):
            sheet = own[who]
            r, c = next(k for k, v in sheet.items() if v == week["name"])
            total, sides, at = sheet[r, c + 2], {"starters": [], "bench": []}, None
            for row in range(r + 1, r + 10):
                at = {"Starters": "starters", "Bench": "bench"}.get(sheet.get((row, c)), at)
                m = re.match(r"(.+?) \((.+)\)$", str(sheet.get((row, c + 1), "")))
                if m and at:
                    p = {"fighter": slug(m[1]), "level": m[2], "points": sheet[row, c + 6]}
                    sides[at].append(p)
                    if scores[p["fighter"]] != p["points"]:
                        wrong(f"melee-ultimate-2023 {week['name']}: {who}'s {p['fighter']} has {p['points']}, the game says {scores[p['fighter']]}")
            if sum(p["points"] for p in sides["starters"]) != total:
                wrong(f"melee-ultimate-2023 {week['name']}: {who} adds up to {sum(p['points'] for p in sides['starters'])}, printed {total}")
            week["owners"].append({"name": who, "points": total, **sides})
        settle(week)
        week["owners"].sort(key=lambda o: -o["points"])
    save({"id": "melee-ultimate-2023", "game": "ultimate", "name": "Melee fighters in Ultimate", "year": "2023–24", "owners": ["Andrew", "Cade", "Jacob", "Ryan"],
          "champion": {"fighter": winner(weeks[-1]["games"][-1])}, "standings": standings(groups, table), "weeks": weeks})


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    for build in (melee_2012, smash_64, ultimate_2020, melee_ultimate):
        build()
    print("\n".join(problems) or f"Nothing new. {len(KNOWN)} known slips.")
    sys.exit(bool(problems))
