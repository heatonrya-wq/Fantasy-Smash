"""What the trait page explains when a word is pointed at, or tapped on a phone (Ryan, December 23, 2026: "add tool tips to most things in the
trait tests"). One or two plain sentences each, with which way is good. The page adds an example from the column itself.

What an item, Pokémon, Assist Trophy, stage or trait does is told in the site's own words. They are in site_tips.json, which
apps/web/scripts/trait-page-tips.ts writes from the site's texts. Never change that file by hand."""
import json
import re
import unicodedata
from pathlib import Path

import trait_facts

SITE = json.loads(Path(__file__).with_name('site_tips.json').read_text(encoding='utf8'))
ART = Path(__file__).resolve().parents[2] / 'apps/web/public/art/ultimate'  # the site's pictures; the app has only the small ones
PAIRS = Path(__file__).resolve().parents[2] / 'apps/api/src/domain/traitPairs.json'  # which traits don't go together, once the site has the rule
FOLDER = {'item': 'items', 'pokemon': 'pokemon', 'assist': 'assist', 'stage': 'stages'}

RANGE = 'The real number is very likely somewhere in this range. It gets narrower with more matches.'

TABS = {
    'Values': 'What every trait and every way to pay is worth in points, from all matches so far.',
    'Downsides': 'What a fighter can give up to get points, and how much each hurts.',
    'Traits': 'How fighters with each trait did.',
    'Fighters': 'How each fighter did, whatever traits it had.',
    'Items': 'How teams did when this item was theirs. Only that team can pick it up.',
    'Pokémon': 'How teams did when this Pokémon came out of their Poké Balls.',
    'Assist Trophies': 'How teams did when this character came out of their Assist Trophies.',
    'CPU level': 'How fighters did at each CPU level. 9 plays best.',
    'Starting percent': 'How fighters did by the damage they begin every stock with.',
    'Launched further': 'How fighters did by how much further hits send them.',
    'Stocks': 'How fighters did by the stocks they began with.',
    'Number of traits': 'How fighters did by how many traits they had, main and extra together.',
    'Trait level': 'How fighters did by the level of their main trait.',
    'Stages': 'Where matches were played, and whether a stage favors red or blue.',
}

FIRST = {
    'Values': 'A trait, or something a fighter gives up. The number behind a trait is its number in the game.',
    'Downsides': 'What the fighter gave up, or the negative trait it had.',
    'Traits': 'The trait. The number behind it is its number in the game.',
    'CPU level': 'How well the computer plays the fighter: 1 is worst, 9 is best.',
    'Starting percent': 'The damage the fighter begins every stock with. 0 is normal.',
    'Launched further': 'How much further every hit sends the fighter, in percent. 0 is normal.',
    'Stocks': 'The stocks the fighter began with. 4 is normal.',
    'Number of traits': 'How many traits the fighter had. 0 is none at all, 1 is a main trait only.',
    'Trait level': 'The level of the main trait, 1 to 99. A higher level gives more attack and defense.',
}

VALUES = {
    'Points now': 'What it is worth in points after all matches so far. 10 points are one stock. A main trait’s points begin at the weakest one. Costs: it helps the fighter. Gives: it hurts the fighter.',
    'Could be': RANGE,
    'Won %': 'How many of its fighters were on the winning team. 50% is usual and more is better. With few fighters it is mostly luck.',
    'Last match': 'How much the newest match changed the points. Green: it looks better for the fighter than before. Red: worse.',
    'Since opened': 'How much the points changed since you opened this page. Green: it looks better for the fighter. Red: worse.',
    'Began at': 'The first guess, from before any match was played.',
    'How sure': 'How much the matches have told us about it. 0% is still the first guess, 100% is fully measured. "May help" or "may hurt" means it could do the opposite of what it is for.',
    'Fighters': 'How many fighters have had it. The more, the surer the other numbers.',
}

DOWNSIDES = {
    'Fighters': 'How many fighters gave this up. The more, the surer the other numbers.',
    'Won %': 'How many of the fighters who gave this up were on the winning team. 50% is usual.',
    'Stocks over expected': 'How many stocks better or worse their teams did than the other things both teams gave up explain. Below 0 is worse.',
    'Price group': 'Cheap, middling or dear, once the matches are clear about it.',
    'Win % it changes': 'How much it changes the chance to win. -5 means 5 fewer wins in 100 matches.',
    'Damage dealt': 'Damage the fighter dealt in a match, on average. A high number mostly means a long life, not a good fighter.',
    'Damage taken': 'Damage the fighter took in a match, on average. A high number mostly means a long life.',
    'Falls': 'Stocks the fighter lost in a match, on average. Fewer is better.',
    'When it could matter': 'How many of these fighters met an opponent with the kind of attack it is weak to. For the others it did nothing.',
}

# {who}: "its fighter" or "its three fighters together"
COUNTED = {
    'Deck': 'Which group it is dealt from. Point at the words below for what each means.',
    'Fighters': 'How many fighters had it. The more, the surer the other numbers.',
    'Teams': 'How many teams had it. The more, the surer the other numbers.',
    'Won %': 'How many of them won. 50% is usual and more is better. With few matches it is mostly luck.',
    'Could be': 'The real share of wins is very likely somewhere in this range. It gets narrower with more matches.',
    'Stocks over expected': 'How much better or worse its teams did than the CPU levels, starting damage, launch distance and stocks of both teams explain. Above 0 is better. It doesn’t count fighters, other traits or items.',
    'Damage dealt': 'Damage {who} dealt in a match, on average. A high number mostly means a long life, not a good fighter. Damage a minute says more.',
    'Damage taken': 'Damage {who} took in a match, on average. A high number mostly means a long life: whoever is knocked out early takes little.',
    'Knockouts': 'Opponents {who} knocked out in a match, on average. More is better.',
    'Falls': 'Stocks {who} lost in a match, on average. Fewer is better.',
    'Place': 'Average place among the six fighters of a match, by stocks taken less stocks lost. 1 is best, 6 is worst.',
    'Damage a minute': 'Damage a fighter dealt for each minute it was still in the match. More is better. All its damage together would mislead: it is high for whoever lives longer.',
    'Seconds a stock': 'How long a stock lasted. Longer is better.',
    'Knockouts a fall': 'Knockouts for each stock lost. Above 1 it took more stocks than it lost.',
    'Falls at %': 'The damage at which it lost its stocks, on average. Higher is better: it survived longer.',
    'Knocks out at %': 'The damage its opponents had when it knocked them out. Lower is better: it knocks out sooner.',
    'Assists': 'Knockouts by a partner that {who} helped with, in a match. More is better.',
    'First knockout %': 'In how many of 100 matches the first knockout was theirs. More is better.',
    'First to fall %': 'In how many of 100 matches the first stock lost was theirs. Fewer is better.',
    'Self-destructs': 'Stocks {who} lost in a match without being knocked out by anybody. Fewer is better.',
    'Partners knocked out': 'Partners {who} knocked out by accident in a match. Fewer is better.',
    'Damage to partners': 'Damage {who} did to partners in a match. Less is better.',
    'Healed': 'Damage {who} healed in a match. More is better.',
    'Items taken': 'Items {who} picked up in a match.',
    'Item knockouts': 'Knockouts {who} made with an item in a match. More is better.',
    'Spikes': 'Opponents {who} knocked straight down off the stage in a match. More is better.',
    'Falls at the sides %': 'Of 100 stocks lost, how many went out at the left or right.',
    'Falls at the top %': 'Of 100 stocks lost, how many went out at the top.',
    'Falls at the bottom %': 'Of 100 stocks lost, how many went out at the bottom.',
    'Last standing %': 'In how many of 100 matches it, or one of them, was the only fighter left at the end.',
    'Shutouts %': 'In how many of 100 matches its team won without losing a stock.',
    'Comebacks %': 'In how many of 100 matches its team won after being far behind.',
    'Final Smashes': 'Final Smashes {who} used in a match. Only matches with the Final Smash Meter count.',
    'Damage a Final Smash': 'Damage each of its Final Smashes did to opponents. More is better.',
    'To partners': 'Damage each of its Final Smashes did to its own partners. Less is better.',
    'Knockouts a Final Smash': 'Opponents each of its Final Smashes knocked out. More is better.',
    'Meter filled %': 'In how many of 100 matches its Final Smash Meter became full. More is better.',
}

GAINED, GAINED_RANGE = 'Stocks gained', 'Stocks gained, could be'
GAINS = {
    'Values': 'How many more stocks a team ends with when one of its fighters has this, compared with not having it. 2 is two stocks better. Below 0 is worse.',
    'Downsides': 'How many more stocks a team ends with when one of its fighters gives this up. Below 0 it costs stocks: -0.5 is half a stock.',
    'Fighters': 'How many more stocks a team ends with when it has this fighter, compared with an average one. Below 0 is worse.',
    'CPU level': 'How many more stocks a team ends with when one of its fighters plays at this level, compared with level 9. Below 0 is worse.',
    'Starting percent': 'How many more stocks a team ends with when one of its fighters begins like this, compared with 0%. Below 0 is worse.',
    'Launched further': 'How many more stocks a team ends with when one of its fighters is launched this much further, compared with not at all. Below 0 is worse.',
    'Stocks': 'How many more stocks a team ends with when one of its fighters begins with this many, compared with 4. Below 0 is worse.',
    'Trait level': 'How many more stocks a team ends with when a fighter has an average main trait of this level, compared with none. Only attack and defense grow here.',
    'Traits': 'How many more stocks a team ends with when one of its fighters has this, compared with having none. 2 is two stocks better. Below 0 is worse.',
    'Items': 'How many more stocks a team ends with when this item is one of its two, compared with one item fewer. 2 is two stocks better. Below 0 is worse.',
    'Pokémon': 'How many more stocks a team ends with when it has this Pokémon, compared with a team without any. 2 is two stocks better. Below 0 is worse.',
    'Assist Trophies': 'How many more stocks a team ends with when it has this Assist Trophy, compared with a team without any. 2 is two stocks better. Below 0 is worse.',
}

STAGES = {
    'Matches': 'How many matches were played here.',
    'Red won %': 'How often red won here. Near 50% is fair to both sides.',
    'Could be': COUNTED['Could be'],
    'Seconds of play': 'How long a match here lasted, on average.',
    'Stocks lost': 'Stocks both teams lost together in a match, on average.',
    'By the clock %': 'In how many of 100 matches here the time ran out before a team was beaten.',
}

# Words in the cells, and names of rows that are not a trait.
WORDS = {
    'Costs': 'It helps its fighter, so an owner pays these points for it.',
    'Gives': 'It hurts its fighter, so an owner gets these points for taking it.',
    'Main': 'The one trait that gives a fighter its attack and defense. It has a level. One fighter in ten has none.',
    'Extra': 'A smaller trait beside the main one. A fighter gets up to five extra and negative ones.',
    'Negative': 'A trait that is meant to hurt its fighter, for points.',
    'Control': 'Those who had none of the kind. The others are compared with them.',
    'No main trait': 'Fighters without any trait. Main traits are compared with them.',
    'No extra trait': 'Fighters with only a main trait. Extra and negative traits are compared with them.',
    'No item': 'Teams with one item instead of two. Items are compared with them.',
    'No Pokémon': 'Teams whose fighters could not open Poké Balls. Pokémon are compared with them.',
    'No Assist Trophy': 'Teams whose fighters could not open Assist Trophies. The trophies are compared with them.',
    'A CPU level, 9 to 5': 'One CPU level less, for any step from 9 down to 5. The fighter plays a little worse.',
    'A CPU level below 5': 'One CPU level less, for the steps below 5.',
    'Starting at 10%': 'The fighter begins every stock with 10% damage, also after a lost one. 20% counts twice, and so on. It isn’t counted as damage taken.',
    'Launched 20% further': 'Every hit sends the fighter 20% further, so it is knocked out sooner. 40% counts twice.',
    'A stock fewer': 'The fighter begins with one stock less than the others, 3 instead of 4.',
    **{f'CPU level {n} to {n - 1}': f'What this one step costs: the computer plays at level {n - 1} instead of {n}.' for n in range(9, 5, -1)},
    'attack': 'One of three types. Attack traits hit fighters with a grab trait harder.',
    'grab': 'One of three types. Grab traits hit fighters with a shield trait harder.',
    'shield': 'One of three types. Shield traits hit fighters with an attack trait harder.',
    'trait level': 'The level of the main trait, 1 to 99. A higher level gives more attack and defense.',
    'very rough': 'There are too few matches yet to go by this number.',
    'not clear yet': 'It could still be in more than one price group.',
    'no price yet': 'Too few matches for a price.',
}

ELSEWHERE = {
    'Matches': 'All trait matches played so far.',
    'Last 24 hours': 'Matches played in the last 24 hours.',
    'An hour': 'How many matches the PC plays in an hour at the moment.',
    'Not counted': 'Matches that were thrown away, because the battle was not set up exactly as asked. The reasons are at the bottom of the page.',
    'side All': 'Everything that has a price.',
    'side Positive': 'Only what helps a fighter and costs points.',
    'side Negative': 'Only what hurts a fighter and gives points.',
    'More columns': 'Shows every number there is about each row.',
    'balance': 'Whether the points tell how matches end. At 1, a team that is 10 points ahead ends one stock ahead. Below 1 the points promise too much, above 1 too little.',
}


ALL = {**WORDS, **ELSEWHERE, **{f'tab {kind}': tip for kind, tip in TABS.items()}}  # what the page looks up by name


def of(kind, columns):
    """A tip for every column of a table. Two columns may share a name: what "Could be" and "without it" mean goes by the one before."""
    own = {'Values': VALUES, 'Downsides': DOWNSIDES, 'Stages': STAGES}.get(kind, COUNTED)
    who, out = 'its three fighters together' if kind in ('Items', 'Pokémon', 'Assist Trophies') else 'the fighter', []
    for i, name in enumerate(columns):
        if i == 0:
            tip = FIRST.get(kind) or TABS[kind]
        elif name == GAINED:
            tip = GAINS[kind]
        elif name in (GAINED_RANGE, 'Could be'):
            tip = own.get(name, RANGE)
        elif name == 'without it':
            tip = f'The same number ({columns[i - 1]}) for all fighters who did not give this up, to compare.'
        else:
            tip = own[name]
        out.append(tip.replace('{who}', who))
    return out


def slug(kind, name):
    """The site's name for a thing's text and picture (fileName in lib/art.ts, stageSlug in lib/stages.ts)."""
    if kind == 'stage':
        plain = re.sub(r"[.']", '', unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode().lower().replace('&', 'and'))
    else:
        plain = re.sub(r"[\u0300-\u036f.'’]", '', unicodedata.normalize('NFKD', re.sub(r' \(.*$', '', name))).lower()
    return re.sub('[^a-z0-9]+', '-', plain).strip('-')


def thing(kind, name):
    """{'says': [lines], 'art': its small picture} for an item, a Pokémon, an Assist Trophy character or a stage. None when the site says nothing."""
    own = slug(kind, name)
    return {'says': [SITE[kind][own]], 'art': f'{FOLDER[kind]}/{own}-s.webp'} if own in SITE[kind] else None


def needs(effect):
    return trait_facts.NEEDS.get(effect)


def clean(line):
    return line[0].upper() + line[1:]


def together(name, effects, same):
    """The traits of other names that don't go together with this one (the site's rule, traitPairs.json), or None. same: {an effect: its extra traits}."""
    if not PAIRS.exists():
        return None
    rules, others, mine = json.loads(PAIRS.read_text(encoding='utf8')), [], {name, *(f'= {e}' for e in effects)}
    for part in ('covers', 'opposites'):
        for one, many in rules[part].items():
            if one in mine:
                for other in many:
                    others += same.get(other[2:], []) + [f'main traits with {other[2:]}'] if other.startswith('= ') else [other]
            elif mine & set(many):
                others.append(one)
    return f"Doesn’t go together with {', '.join(dict.fromkeys(others))}." if others else None


def trait(number, effect=None, name='', words=(), parts=(), middle=None, same=None):
    """Everything known about a trait, by its number on the site: what it does with its numbers, what it needs, its deck and type, a main
    trait's attack and defense, a bundle's parts, and what it can't be with. effect: the game's own name of what it does, words: what the
    trait tests call its effects, parts: (name, the game's effect) of a bundle, middle: attack and defense at level 50."""
    own = SITE['traits'].get(str(number))
    if not own:
        return None
    kind, facts = own['kind'], trait_facts.NEGATIVE.get(number) or trait_facts.FACTS.get(effect, [])
    says = [*([] if effect in trait_facts.INSTEAD else [(own['does'] or 'Attack and defense only') + '.']), *facts]
    if (effect or '').startswith('bringing_') and own['does'].startswith('Begins with'):
        thing_, says = re.sub('^Begins with (an?|the) ', '', own['does']), [*says, trait_facts.ITEM_COMES]
        says += [SITE['item'][slug('item', thing_)]] if slug('item', thing_) in SITE['item'] else []
    says += [f"{part}: {' '.join(trait_facts.FACTS.get(does, []))}" for part, does in parts]
    need = trait_facts.NEEDS_OF.get(number) or next(filter(None, map(needs, words)), None)
    if need:
        says.append(f"{'The stronger attacks work' if 'move_up' in (effect or '') else 'It works'} only when {need}.")
    if kind in ('attack', 'shield', 'grab', 'neutral'):
        says.append(f"Main trait, {kind if kind == 'neutral' else kind + ' type'}. {SITE['types'].get(kind, 'No type hits it harder or weaker.')}")
    else:
        says.append('Negative trait.' if number in trait_facts.NEGATIVE else 'Extra trait.')
    if 'stats' in own:
        low, high = own['stats'][:2], own['stats'][2:]
        says.append('Attack and defense: ' + ', '.join('{:,} and {:,} at level {}'.format(*two, level) for two, level in ((low, 1), (middle, 50), (high, 99)) if two) + '.')
    not_with = together(name, words, same or {})
    return {'says': [*says, *([not_with] if not_with else [])]}
