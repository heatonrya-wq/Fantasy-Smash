"""What is known about every trait beyond the site's one sentence, for its tip on the trait page (Ryan, December 23, 2026: "just give the FULL
detail of the trait/downside to the tooltip"). Every number is from docs/ultimate-spirits.md (read from the game's own spirits.prc, one copy
of the trait; a defense of x1.8 means damage divided by 1.8, as Glass Jaw's x0.77 made a battle's hits x1.30), docs/negative-traits.md or tools/runner/ultimate_weaknesses.json. Never guess one: what isn't known is left out and is in UNKNOWN."""
import json
from pathlib import Path

HARDER = '10% more damage'
_attack = lambda what: f'{what} do {HARDER}.'  # noqa: E731
_resist = lambda what: f'{what} do 40% less damage to it.'  # noqa: E731

# The game's name of an effect -> lines, the main thing first.
FACTS = {
    'light_weight': ['Weighs 10% less. Moves 30% faster on the ground, and jumps off opponents 15% higher.'],
    'body_offense_up': [_attack('Hits with any part of the body'), 'That is head, body, hip, punch, elbow, kick, knee, spin, bite and tail. Swords, shots and magic get nothing.'],
    'air_defense_up': ['Takes 23% less damage in the air.'],
    'light_jump': ['Falls up to 35% slower.'],
    'weapon_resist': [_resist('Swords, bats, hammers, whips and other weapons')],
    'hyper_smash': ['Smash attacks do 10% more damage, and can be charged 20% longer.'],
    'jump_up': ['Its jump starts 20% faster, and jumps off opponents are 10% higher.'],
    'throw_offense_up': ['Throws and hits while it holds somebody do 10% more damage.'],
    'dash_attack_offense_up': ['Dash attacks do 10% more damage. It also dashes 20% and runs 10% faster.'],
    'no_damage_speed_up': ['50% faster on the ground, as long as it is at 0% damage.'],
    'sacrifice_speed_up': ['Moves 40% faster, but begins each stock with 30% damage.'],
    'item_hitter': [_attack('Items it swings')],
    'energy_offense_resist_up': ['Its energy shots do 10% more damage, and those of others do 40% less to it.'],
    'sacrifice_defense_up': ['Takes 29% less damage, but begins each stock with 30% damage.'],
    'item_pitcher': ['Items it throws do 10% more damage and fly 30% faster.'],
    'assist_killer': ['Does 40% more damage to Assist Trophy characters. Nothing against fighters.'],
    'easy_just_shield': ['The moment for a perfect shield is 40% longer.'],
    'no_damage_offense_speed_up': ['10% more damage and 30% faster on the ground, as long as it is at 0% damage.'],
    'sacrifice_various_up': ['Does 18% more damage, takes 17% less and is 20% faster, but begins each stock with 30% damage.'],
    'mach_stamp': ['Drops three times as fast.'],
    'weapon_offense_up': [_attack('Swords, bats, hammers, whips and other weapons')],
    'change_extension': ['Metal, giant and the like last 50% longer, items it wears too.'],
    'pinch_various_up_plus': ['Once badly hurt it does 18% more damage, takes 28% less and is 40% faster.'],
    'pinch_various_up': ['Once badly hurt it does 10% more damage, takes 23% less and is 30% faster.'],
    'pinch_offense_up': ['Once badly hurt it does 10% more damage.'],
    'shoot_heal': ['Heals 20% for each knockout.'],
    'armor_knight': ['Does 15% more damage and takes 44% less, but walks and runs 30% slower.'],
    'magic_offense_up': [_attack('Magic attacks')],
    'fire_offense_up': [_attack('Fire and explosions')],
    'item_shooter': ['Shooting items do 10% more damage and hold 20% more shots.'],
    'shoot_offense_up': [_attack('Its shots, from its own moves and from items,')],
    'landing_frame_down': ['Lands 30% faster after an attack in the air.'],
    'air_offense_up': [_attack('Attacks in the air')],
    'sacrifice_offense_up': ['23% more damage, but begins each stock with 30% damage.'],
    'auto_heal_plus': ['Heals 5% about every 5 seconds.'],
    'water_resist': [_resist('Water and ice')],
    'fire_resist': [_resist('Fire and explosions')],
    'slow_super_armor': ['70% slower on the ground, and its jumps are half as high.'],
    'shield_shave_up': ['Its attacks wear shields down 30% faster.'],
    'start_dash': ['At the start of a match it does 10% more damage, takes 23% less and is 30% faster.'],
    'pinch_heal': ['Heals 50%, once, when it is badly hurt.'],
    'pinch_heal_plus': ['Heals 100%, once, when it is badly hurt.'],
    'pinch_heal_metal': ['Heals 30% and turns to metal, once, when it is badly hurt.'],
    'easy_escape': ['Dodges protect 20% longer, and dodges in the air go 20% further.'],
    'spike_shoes': ['Stops twice as fast.'],
    'weapon_offense_move_up': ['Weapons do 10% more damage, and it moves 10% faster.'],
    'weapon_offense_move_up_plus': ['Weapons do 20% more damage, and it moves 28% faster.'],
    'shield_max_up': ['Its shield holds 40% more and comes back 50% faster.'],
    'run_speed_up': ['20% faster on the ground.'],
    'weight_up_large': ['Weighs 20% more, but is 40% slower on the ground and jumps 20% less high.'],
    'final_offense_up': ['Its Final Smash does 50% more damage.'],
    'eat_various_up_plus': ['After eating it does 18% more damage, takes 28% less and is 35% faster.'],
    'thunder_offense_up': [_attack('Electric attacks')], 'ice_offense_up': [_attack('Water and ice')], 'thunder_resist': [_resist('Electric attacks')],
    'psi_offense_up': [_attack('PSI attacks')], 'magic_resist': [_resist('Magic attacks')], 'psi_resist': [_resist('PSI attacks')],
    'wave_offense_up': [_attack('Aura attacks')], 'wave_resist': [_resist('Aura attacks')],
    'special_n_offense_up': [_attack('Its neutral special')], 'special_s_offense_up': [_attack('Its side special')],
    'special_hi_offense_up': [_attack('Its up special')], 'special_lw_offense_up': [_attack('Its down special')],
    'personal_arm_offense_up': [_attack('Punches')],
    'personal_jump_down': ['Jumps 10% less high.'],
    'personal_speed_down': ['Runs and dashes 10% slower.'],
    'personal_weight_down': ['Weighs 20% less, so hits send it further. But it walks and runs 40% faster and jumps 10% higher.'],
    'personal_fire_resist_down': ['Fire does 20% more damage to it.'],
    'personal_water_resist_down': ['Water does 20% more damage to it.'],
    'personal_thunder_resist_down': ['Electric attacks do 20% more damage to it.'],
    'personal_dark_slayer': ['Attack and defense only. Its bonus is for fights against Galeem’s or Dharkon’s side, and our matches have neither.'],
    'personal_light_slayer': ['Attack and defense only. Its bonus is for fights against Galeem’s or Dharkon’s side, and our matches have neither.'],
    'charge_final_jammer': ['Slows down the Final Smash Meters of the other team.'],
    'pinch_highspeed_final_charge_plus': ['Once badly hurt, its Final Smash Meter fills faster.'],
}
INSTEAD = {'charge_final_jammer', 'pinch_highspeed_final_charge_plus', 'personal_dark_slayer', 'personal_light_slayer'}  # the site's sentence is about league matches or missing
ITEM_COMES = 'Has it as the match begins. Only its own team can pick it up.'

# The numbers read from the game's settings and the recorded matches (docs/ultimate-spirits.md, "Numbers for the tips"), as sentences.
NUMBERS = json.loads((Path(__file__).resolve().parents[1] / 'runner/ultimate_effect_numbers.json').read_text(encoding='utf8'))['numbers']
for _effect, _one in NUMBERS.items():
    FACTS[_effect] = [*FACTS.get(_effect, ()), _one['text'].replace("'", '’')]

# What isn't known, so that it is on a list and not in a tip (Ryan gets the list). The file's "open" has more about each.
UNKNOWN = {
    'super_armor': 'how hard a hit must be to move it', 'slow_super_armor': 'how hard a hit must be to move it', 'endure_smash_hold': 'how hard a hit must be to stop it',
    'quick_escape': 'how much faster', 'bringing_curry': 'how long it lasts', 'auto_catch': 'from how far', 'team_offense_defense_up': 'by how much',
    'pinch_highspeed_final_charge_plus': 'how much faster', 'pinch_offense_up': 'whether it wears off after 20 seconds',
    'pinch_various_up': 'whether it wears off after 20 seconds', 'pinch_various_up_plus': 'whether it wears off after 25 seconds',
}

WEAKER = lambda out, more: f'Its own hits do {out}% less damage and it takes {more}% more. Its shots and items keep their damage.'  # noqa: E731
# A negative trait by its number on the site -> lines, then what a battle has shown (docs/negative-traits.md).
NEGATIVE = {
    10001: ['Jumps 10% less high.', 'Seen in a battle.'],
    10002: ['Runs and dashes 10% slower.', 'Seen in a battle.'],
    10003: ['Weighs 20% less, so hits send it further. But it walks and runs 40% faster and jumps 10% higher.', 'Seen in a battle. It may help more than it hurts.'],
    10011: ['Each of the three does 20% more damage to it.', 'The numbers were seen in a battle.'],
    10101: ['Every hit counts, whoever does it.', 'Seen in a battle: a fireball did 5.0% instead of 3.9%.'],
    10102: ['All its attacks, throws and items.', 'Seen in a battle: a fireball did 3.1% instead of 3.9%.'],
    10103: ['Its shield is 25% smaller and holds 40% less.', 'Seen in a battle.'],
    10104: ['It keeps its jump from the ground.', 'Seen in a battle.'],
    10105: ['Nobody gets credit for that damage.', 'Seen in a battle: 56 times in one match.'],
    10106: ['Sleeps 2.5 seconds, every 15 to 30 seconds.', 'Seen in a battle: 4 times in one match.'],
    10107: ['Matters only while it holds an item.', 'Seen in a battle: a hit made it drop its item 4 times.'],
    10108: ['Hits its two partners too, so they suffer from it. Opponents take the usual damage.', 'Seen in a battle.'],
    10201: ['25% slower. Walking stays the same.', 'Seen in a battle.'],
    10202: ['Landings take 60% longer, after a jump and after an attack in the air.', 'Seen in a battle.'],
    10203: ['Brakes with about a third of the usual strength.', 'The change was seen in a battle. Whether it makes a computer play worse isn’t clear.'],
    10204: ['Falls 30% faster.', 'Seen in a battle.'],
    10205: ['35% slower to the sides in the air.', 'Seen in a battle.'],
    10206: ['Throws, and hits while it holds somebody, do 40% less.', 'Seen in a battle.'],
    10211: ['Swords, bats, hammers, whips and the like.', 'Seen in a battle.'],
    10214: ['Does nothing when no opponent attacks that way.', 'Seen in a battle: hits did 5.9% instead of 3.9%.'],
    10215: ['Does nothing when no opponent attacks that way.', 'Seen in a battle: hits did 5.9% instead of 3.9%.'],
    10216: ['Partners’ throws and items count too.', 'Seen in a battle: items 19 times, Final Smashes 9 times, a throw once.'],
    10301: ['The 6% go 1% at a time, one every half second.', 'Seen in a battle: 5 times in one match.'],
    10302: ['Open to a hit while it gets up.', 'Seen in a battle: 7 times in one match.'],
    10303: [WEAKER(25, 25), 'Seen in a battle.'],
    10304: [WEAKER(30, 30) + ' That is the most, after 3 minutes. It begins at nothing.', 'Seen in a battle.'],
    10305: [WEAKER(25, 25), 'Seen in a battle.'],
    10306: [WEAKER(30, 30) + ' It ends with the stock.', 'Seen in a battle.'],
    10307: [WEAKER(25, 25), 'Seen in a battle.'],
    10308: [WEAKER(25, 25), 'Seen in a battle: off again as soon as its team was no longer behind.'],
    10309: ['Seen in a battle: it did 1.1% damage a second meanwhile, 3.3% otherwise.'],
    10310: ['67% of its usual size, on every stock. Lighter and with less reach, but harder to hit.', 'Seen in a battle.'],
    10312: ['It passes over them.', 'Seen in a battle: none in 130 seconds.'],
    10314: ['It never touches one. Its partners still can.', 'Seen in a battle.'],
    10315: ['No Smash Ball works for it, and its Final Smash Meter stays empty.', 'Seen in a battle.'],
    10316: ['Opponents do the usual damage.', 'Seen in a battle.'],
    10317: ['Up to eight times in a match with 4 stocks.', 'Seen in a battle: 3 times in one match.'],
    10401: ['It turns and runs when an opponent is near, while there is floor ahead. Cornered or in the air it fights.', 'Seen in a battle: it ran 34 and 38 times, 8 to 10% of the match.'],
    10402: ['Every shield is stopped as it begins.', 'Seen in a battle.'],
    10404: ['Needs items in the match.', 'Seen in a battle: it took 5 items a minute, others 1 to 2, and did more damage than they did. So it may help.'],
    10405: ['Then it picks its own target again.', 'Seen in a battle: 10 of its 15 hits landed on the one it was after.'],
    10406: ['It starts when it next stands, lands or moves on the ground, and takes less than a second.', 'Seen in a battle: 8 taunts in 2 minutes.'],
    10601: ['None of the four, so no up special to come back with either.', 'Seen in a battle.'],
    10602: ['No jabs, tilts, smash attacks, air attacks or grabs.', 'Seen in a battle: 16 and 17 attacks a minute.'],
    10603: ['On the ground it still works.', 'Seen in a battle.'],
    10604: ['Neither from the ground nor in the air.', 'Seen in a battle: 10 attacks a minute, others 19 to 31.'],
    10605: ['It turns to the right as an attack begins.', 'Seen in a battle: 34 attacks to the right, none to the left.'],
    10606: ['It has to land on the stage to come back.', 'Tried in a battle. Fighters rarely hang on ledges.'],
    10607: ['Seen in a battle: 11 attacks a minute, others 19 to 31.'],
    10608: ['Its strongest attacks to knock out with.', 'Seen in a battle.'],
    10609: ['It walks.', 'Seen in a battle.'],
    10610: ['Neither on the spot, rolling, nor in the air. Getting up from the ground with a roll stays.', 'Seen in a battle.'],
    10611: ['The quick attacks on the ground.', 'Seen in a battle.'],
    10612: ['Tried in a battle. Fighters rarely do it, about once a minute.'],
    10613: ['So it can’t throw either.', 'Tried in a battle. Fighters rarely grab, about once a minute.'],
    10621: ['Good for its partners: they are left alone more.', 'Seen in a battle: 50 to 60% of what opponents did to its team went to it. An even share is 33%.'],
    10622: ['Partners who hit it by accident heal too.', 'Seen in a battle.'],
    10623: ['Both partners, each time.', 'Seen in a battle, twice.'],
    10624: ['Only matters with the Final Smash Meter on.', 'Seen in a battle: both who knocked it out used the Final Smash.'],
    10625: ['A fifth of its first size less for each stock.', 'Seen in a battle.'],
    10626: ['Seen in a battle: a jump about every 10 seconds.'],
    10627: ['Within 30 units of it. Its partners suffer, it doesn’t.', 'Seen in a battle: 5.5% instead of 7.4%.'],
    10628: ['What comes out belongs to an opponent. It can hit the whole team.', 'Seen in a battle: two of two.'],
    10629: ['The same opponent all match.', 'Seen in a battle.'],
}

# What an effect needs to do anything: an item of its team, a kind of fighter, or an opponent who attacks that way.
NEEDS = {**{name: f'its team has {what}' for name, what in {'Battering Items ↑': 'an item to swing', 'Battering Items Power ↑': 'an item to swing', 'Shooting Items ↑': 'a shooting item', 'Shooting Items Power ↑': 'a shooting item',
              'Thrown Items ↑': 'an item to throw', 'Hammer Duration ↑': 'a hammer', 'Transformation Duration ↑': 'a Super Mushroom or Metal Box', 'Invincibility after Eating': 'food', 'Stats ↑ ↑ after Eating': 'food',
              'Item Gravitation': 'an item to pick up', 'Item Autograb': 'an item to pick up'}.items()},
         **dict.fromkeys(('Sword Attack ↑', 'Weapon Attack ↑', 'Weapon Attack & Move Speed ↑', 'Weapon Attack & Move Speed ↑↑'), 'its fighter uses a weapon'),
         'Magic Attack ↑': 'its fighter uses magic', 'PSI Attack ↑': 'its fighter uses PSI', 'Aura Attack ↑': 'its fighter uses aura',
         'Fire Weakness': 'an opponent can attack with fire', 'Water Weakness': 'an opponent can attack with water', 'Electric Weakness': 'an opponent can attack with electricity'}
NEEDS_OF = {11003: 'its fighter uses magic, PSI or aura', 10011: 'an opponent can attack with fire, water or electricity'}  # traits with several parts

# Numbers of the game that a tip leaves out on purpose: small ones beside the main one.
LEFT_OUT = {
    'quick_escape': ['×0.6'],  # the file has no name for what it changes
    'light_weight': ['×1.15'], 'light_jump': ['×0.8', '×0.9'], 'jump_up': ['×1.4', '×1.1'], 'dash_attack_offense_up': [], 'slow_super_armor': ['×0.8'],
}
