"""Generate a season schedule for 13 fixed doubles teams.

Output: JSON with weekly sets (home, away, day index, slot) for the backend seed.
Usage: python3 generate.py --start 2027-02-03 --out season1.json
"""
import argparse
import itertools
import json
from datetime import date, timedelta

from ortools.sat.python import cp_model

DIVISIONS = {"A1": [0, 1, 2, 3], "A2": [4, 5, 6], "B1": [7, 8, 9], "B2": [10, 11, 12]}
WEEKS = 12
DAYS = ["Wed", "Thu", "Fri", "Sat", "Sun"]
SETS_PER_DAY = [2, 2, 3, 3, 3]
SLOTS = ["19:00", "19:30", "20:00"]

div = {t: d for d, ts in DIVISIONS.items() for t in ts}
conf = {t: d[0] for t, d in div.items()}
TEAMS = range(13)
PAIRS = list(itertools.combinations(TEAMS, 2))


def meetings(i, j):
    if div[i] == div[j]:
        return 5 if div[i] == "A2" else 4
    if conf[i] == conf[j]:
        return 2 if conf[i] == "A" else 3
    return 1


def solve(seed):
    m = cp_model.CpModel()
    W = range(WEEKS)
    D = range(len(DAYS))
    play = {(w, i, j, d): m.NewBoolVar("") for w in W for i, j in PAIRS for d in D}
    home = {(w, i, j): m.NewBoolVar("") for w in W for i, j in PAIRS}  # 1 = i hosts

    meet = {}
    for w in W:
        for i, j in PAIRS:
            meet[w, i, j] = sum(play[w, i, j, d] for d in D)
            m.Add(meet[w, i, j] <= 1)
    for i, j in PAIRS:
        m.Add(sum(meet[w, i, j] for w in W) == meetings(i, j))
        for w in range(WEEKS - 1):
            m.Add(meet[w, i, j] + meet[w + 1, i, j] <= 1)
    for w in W:
        for d in D:
            m.Add(sum(play[w, i, j, d] for i, j in PAIRS) == SETS_PER_DAY[d])
        for t in TEAMS:
            pairs_t = [(min(t, u), max(t, u)) for u in TEAMS if u != t]
            m.Add(sum(meet[w, a, b] for a, b in pairs_t) == 2)
            for d in D:
                m.Add(sum(play[w, a, b, d] for a, b in pairs_t) <= 1)

    # hosted[w,i,j] = i hosts j in week w; home[] only counts when they meet
    hi = {}
    for w in W:
        for i, j in PAIRS:
            a = m.NewBoolVar("")
            b = m.NewBoolVar("")
            m.Add(a <= home[w, i, j])
            m.Add(a <= meet[w, i, j])
            m.Add(a >= home[w, i, j] + meet[w, i, j] - 1)
            m.Add(b + a == meet[w, i, j])
            hi[w, i, j] = a  # i home
            hi[w, j, i] = b  # j home
    for t in TEAMS:
        m.Add(sum(hi[w, t, u] for w in W for u in TEAMS if u != t) == WEEKS)
    for i, j in PAIRS:
        hij = sum(hi[w, i, j] for w in W)
        hji = sum(hi[w, j, i] for w in W)
        m.Add(hij - hji <= 1)
        m.Add(hji - hij <= 1)

    s = cp_model.CpSolver()
    s.parameters.max_time_in_seconds = 120
    s.parameters.random_seed = seed
    s.parameters.num_workers = 2
    r = s.Solve(m)
    if r not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        raise SystemExit(f"no schedule found: {s.StatusName(r)}")

    out = []
    for w in W:
        for d in D:
            day_sets = []
            for i, j in PAIRS:
                if s.Value(play[w, i, j, d]):
                    h, a = (i, j) if s.Value(hi[w, i, j]) else (j, i)
                    day_sets.append((h, a))
            for slot, (h, a) in enumerate(day_sets):
                out.append({"week": w + 1, "day": d, "slot": slot, "home": h, "away": a})
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--start", default="2027-02-03", help="first Wednesday of the season")
    p.add_argument("--seed", type=int, default=1)
    p.add_argument("--out", default="season1.json")
    args = p.parse_args()

    start = date.fromisoformat(args.start)
    assert start.weekday() == 2, "season must start on a Wednesday"
    sets = solve(args.seed)
    for s in sets:
        day = start + timedelta(weeks=s["week"] - 1, days=s["day"])
        s["date"] = day.isoformat()
        s["time_et"] = SLOTS[s["slot"]]
    with open(args.out, "w") as f:
        json.dump({"divisions": DIVISIONS, "start": args.start, "sets": sets}, f, indent=1)
    print(f"wrote {len(sets)} sets to {args.out}")


if __name__ == "__main__":
    main()
