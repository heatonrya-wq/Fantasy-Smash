"""Writes the website's and the API's copy of the Ultimate spirits (apps/api/src/domain/ultimateSpirits.json) from
ultimate_spirits.json. Run it after changing that file; test_ultimate_spirits.py fails while the two differ."""
import json
from pathlib import Path

import ultimate_spirits as spirits

TARGET = Path(__file__).resolve().parents[2] / 'apps/api/src/domain/ultimateSpirits.json'


def row(number, spirit):
    effect = spirits.EFFECTS[spirit['effect']]
    out = {'id': number, 'name': spirit['name'], 'role': spirit['role'], 'class': spirit['class']}
    if spirit['role'] == 'primary':
        (attack1, attack), (defense1, defense) = spirit['attack'], spirit['defense']
        out.update(slots=spirit['slots'], xp=spirit['xp'], type=spirit['type'], attack1=attack1, attack=attack, defense1=defense1, defense=defense)
    else:
        out['cost'] = spirit['cost']
    if effect['name']:
        out['effect'] = effect['name']
    if effect['needs'] is not None:
        out['needs'] = effect['needs']
    if effect['name'] and not spirits.works(number):
        out['idle'] = True
    if spirit.get('offered'):
        out['offered'] = True
    if spirit.get('trait'):  # one no longer on offer keeps its name, for a season that has it
        out['trait'] = spirit['trait']
    return out


def text():
    lines = (json.dumps(row(number, spirit), ensure_ascii=False, separators=(',', ':')) for number, spirit in spirits.SPIRITS.items())
    return '[\n' + ',\n'.join(lines) + '\n]\n'


if __name__ == '__main__':
    TARGET.write_text(text(), encoding='utf8', newline='\n')
    print(f'{len(spirits.SPIRITS)} spirits, {len(spirits.OFFERED)} on offer')
