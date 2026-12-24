"""Copies what the trait tests know to the website's Traits page, in one go (Ryan, December 23, 2026: "make the current list of traits and downsides live").

  .runner-venv/Scripts/python.exe tools/control/site_points.py          writes the files, then look at the change and commit it
  .runner-venv/Scripts/python.exe tools/control/site_points.py --facts  only the third, which needs no trait page

1. "now" in apps/api/src/domain/traitPoints.json: the column "Points now" of the running trait page (http://localhost:3471). Above 0 costs, below 0 gives.
   "prices" and "pay" beside it stay: they are the trait tests' first guess (spirit_points.today). Written over, every match would count twice.
2. apps/api/src/domain/traitsOn.json: the traits that are tested, which new seasons offer, once a switch on the trait page has made a list of its own.
3. apps/web/lib/trait-facts.json: what the trait page's tips say beyond the site's own sentence.
It commits and pushes nothing."""
import datetime
import json
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
POINTS, FACTS = ROOT / 'apps/api/src/domain/traitPoints.json', ROOT / 'apps/web/lib/trait-facts.json'
ON = ROOT / 'apps/api/src/domain/traitsOn.json'
PAGE = 'http://localhost:3471/data?-1'
PAY = {'A CPU level, 9 to 5': 'levels', 'A CPU level below 5': 'levelsBelow5', 'Starting at 10%': 'percent', 'Launched 20% further': 'launched', 'A stock fewer': 'stocks'}
OTHER_ROWS = re.compile(r'CPU level \d to \d$')  # the single steps: the site has one price for 9 to 5
PROOF = re.compile(r'^(Seen|Tried|The numbers were seen|The change was seen) in a battle\. ?')


def points(data, kept):
    """The block "now" from the trait page's data. kept: traitPoints.json as it is."""
    if data.get('error') or data.get('failed'):
        raise SystemExit(f"The trait page has an error: {data.get('error') or data['failed']}")
    table = data['tables']['Values']
    at, below = table['columns'].index('Points now'), set(table['negative'])
    ours = {one['trait']: one['id'] for one in kept['negative'] + kept['bundles']}
    bad, pay, prices, turned = {one['id'] for one in kept['negative']}, {}, {}, []
    for row in table['rows']:
        name, value = row[0], round(row[at], 1) + 0.0
        if name in PAY:
            pay[PAY[name]] = -value + 0.0
        elif not OTHER_ROWS.match(name):
            plain, number = re.fullmatch(r'(.+) \((\d+)\)', name).groups()
            key = ours.get(plain, int(number))  # the first negative traits have another number on the site
            if key in prices:
                raise SystemExit(f'Two rows for {key}: {name}')
            prices[key] = value
            if (key in bad) != (name in below):
                turned.append(key)
    if set(pay) != set(PAY.values()):
        raise SystemExit(f'Payments are missing: {set(PAY.values()) - set(pay)}')
    return {'date': datetime.date.today().isoformat(), 'matches': data['count'], 'pay': pay, 'turned': sorted(turned), 'prices': dict(sorted(prices.items()))}


def written(text, now):
    """traitPoints.json with this block, everything else as it was."""
    items = [f'"{n}": {v:g}' for n, v in now['prices'].items()]
    lines = ',\n'.join('      ' + ', '.join(items[i:i + 14]) for i in range(0, len(items), 14))
    head = ''.join(f'    "{key}": {json.dumps(now[key])},\n' for key in ('date', 'matches', 'pay', 'turned'))
    before = re.sub(r',\s*"now": \{.*\Z', '', text, flags=re.S) if '"now": {' in text else re.sub(r'\s*\}\s*\Z', '', text)
    return f'{before},\n  "now": {{\n{head}    "prices": {{\n{lines}\n    }}\n  }}\n}}\n'


def chosen(root=None):
    """traitsOn.json as text: what was switched last, or None while nobody has switched anything. It keeps the tests' own numbers, which they read too."""
    import trait_page
    runs = trait_page.spirit_runs
    root = Path(root or runs.ROOT)
    if not (root / 'traits-on.json').exists():
        return None
    json.loads((root / 'traits-on.json').read_text(encoding='utf8'))  # a broken file must not pass for the list to begin with
    return '{\n' + ',\n'.join(f'  "{kind}": {json.dumps(numbers)}' for kind, numbers in runs.traits_on(root).items()) + '\n}\n'


def facts():
    """{a trait's number on the site: lines}: the trait page's tips without the site's own sentence, its type and bare notes that it was tested."""
    import trait_page as page
    import trait_facts
    runs, site, out = page.spirit_runs, page.trait_tips.SITE['traits'], {}
    names = {**{n: runs.trait(n) for n, s in runs.spirits.SPIRITS.items() if 'trait' in s}, **{page.spirit_points.ON_SITE.get(n, n): runs.extra_trait(n) for n in runs.NEGATIVE}, **{n: runs.extra_trait(n) for n in runs.BUNDLES}}
    for number, name in sorted(names.items()):
        tip, own = page.ABOUT['Traits'].get(name), site.get(str(number))
        if not tip or not own:
            continue
        says = tip['says']
        # The first line is what the trait page says instead of the site's sentence, and the site keeps its own.
        if number not in {*trait_facts.NEGATIVE, *runs.BUNDLES} and runs.spirits.SPIRITS[number]['effect'] in trait_facts.INSTEAD:
            says = says[1:]
        said = {f"{own['does']}.", 'Attack and defense only.', 'Extra trait.', 'Negative trait.'}
        lines = [PROOF.sub('', x) for x in says if x not in said and not x.startswith(('Main trait, ', 'Doesn’t go together with '))]  # the site has its own rules for pairs, and says them in the form
        if lines := [x for x in lines if x]:
            out[number] = lines
    return out


def facts_text():
    return '{\n' + ',\n'.join(f'  "{n}": {json.dumps(lines, ensure_ascii=False)}' for n, lines in facts().items()) + '\n}\n'


def main():
    FACTS.write_text(facts_text(), encoding='utf8', newline='\n')
    if '--facts' in sys.argv:
        return
    with urllib.request.urlopen(PAGE, timeout=30) as reply:
        data = json.load(reply)
    text = POINTS.read_text(encoding='utf8')
    now = points(data, json.loads(text))
    new = written(text, now)
    json.loads(new)
    on = chosen()
    POINTS.write_text(new, encoding='utf8', newline='\n')
    if on:
        ON.write_text(on, encoding='utf8', newline='\n')
    print(f"{len(now['prices'])} traits and {len(now['pay'])} payments after {now['matches']} matches. Next: the small tests of spirits in apps/api and apps/web, then commit.")


if __name__ == '__main__':
    main()
