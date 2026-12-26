"""Ultimate's side of the runner without the emulator: the plugin's frame lines turned into samples, the fighter
hashes the plugin forces, how fighters are seated by team color, and the check of what the game read back."""
import json
import re
import struct
import tempfile
import unittest
from unittest import mock
from pathlib import Path

import match_trace
import stage_songs
import ultimate_catalog as catalog
import ultimate_costumes as costumes
import ultimate_eden
import ultimate_pc as pc
import ultimate_rules as rules
import ultimate_setup as setup
import ultimate_songs
import ultimate_trace as trace
from adapter import GameFailed
from ultimate_adapter import UltimateAdapter
from ultimate_link import Link


def row(entry, stocks=3, damage=0.0, dead=0, sds=0, beat=0, team=0, kind=1):
    return [entry, kind, 0, stocks, damage, dead, sds, beat, 1, team]


def rows(*players):
    return {p[0]: p for p in players}


QUIET = rows(row(0), row(1), row(2, team=1), row(3, team=1))


class Samples(unittest.TestCase):
    def test_first_sample(self):
        fighters = trace.to_sample(QUIET, None, 4)
        self.assertEqual([f['stocks'] for f in fighters], [3, 3, 3, 3])
        self.assertTrue(all('koBy' not in f for f in fighters))

    def test_ko_goes_to_whoever_scored(self):
        after = rows(row(0, 2, dead=1), row(1), row(2, beat=1, team=1), row(3, team=1))
        fighters = trace.to_sample(after, QUIET, 4)
        self.assertEqual(fighters[0]['koBy'], 2)
        self.assertEqual(fighters[0]['stocks'], 2)

    def test_trainer_death_without_a_death_count(self):
        after = rows(row(0), row(1, 2), row(2, team=1), row(3, beat=1, team=1))
        self.assertEqual(trace.to_sample(after, QUIET, 4)[1]['koBy'], 3)

    def test_self_destruct_is_nobodys(self):
        after = rows(row(0), row(1, 2, dead=1, sds=1), row(2, team=1), row(3, team=1))
        self.assertEqual(trace.to_sample(after, QUIET, 4)[1]['koBy'], -1)

    def test_order_maps_entries_to_fighters(self):
        # fighter 1 plays from entry 2 and fighter 2 from entry 0; entry 0 KOs entry 1 (fighter 3)
        after = rows(row(0, beat=1), row(1, 2, dead=1), row(2, team=1), row(3, team=1))
        fighters = trace.to_sample(after, QUIET, 4, [2, 0, 1, 3])
        self.assertEqual(fighters[2]['koBy'], 1)
        self.assertNotIn('koBy', fighters[0])

    def test_missing_entry_keeps_the_last_reading(self):
        after = rows(row(0, damage=40.0), row(1), row(2, team=1))
        before = rows(row(0), row(1), row(2, team=1), row(3, 1, 55.0, team=1))
        self.assertEqual(trace.to_sample(after, before, 4)[3], {'stocks': 1, 'percent': 55.0, 'hitBy': None})


class Credit(unittest.TestCase):
    def test_last_hit_and_item_are_passed_on(self):
        now = {entry: r + [-1, 0] for entry, r in QUIET.items()}
        now[2] = row(2, damage=20, team=1) + [0, 1]  # entry 0 is a real fighter, not nobody
        fighters = trace.to_sample(now, QUIET, 4)
        self.assertEqual((fighters[2]['hitBy'], fighters[2]['item']), (0, True))
        self.assertIsNone(fighters[0]['hitBy'])

    def test_a_stock_given_to_a_teammate_is_no_death(self):
        before = rows(row(0), row(1), row(2, 2, team=1), row(3, 0, dead=3, team=1))
        after = rows(row(0), row(1), row(2, 1, team=1), row(3, 1, dead=3, team=1))
        fighters = trace.to_sample(after, before, 4)
        self.assertTrue(fighters[2]['gaveStock'])
        self.assertNotIn('koBy', fighters[2])


class Handicap(unittest.TestCase):
    @staticmethod
    def fighters(*handicaps):
        return [{'team': i // 2, 'handicap': h} for i, h in enumerate(handicaps)]

    def test_even_match_changes_nothing(self):
        self.assertEqual(setup.knockback_taken(self.fighters(5, 5, 5, 5)), [1, 1, 1, 1])

    def test_the_stronger_team_flies_less_and_hits_harder(self):
        home, _, away, _ = setup.knockback_taken(self.fighters(6, 6, 5, 5))
        self.assertLess(home, 1)
        self.assertGreater(away, 1)

    def test_the_payments_battle_sees_percents_and_stocks_that_are_not_as_asked(self):
        from singles_check import paid_wrong
        asked = [{'start_percent': 30, 'stocks': 1}, {'start_percent': 60}]
        row = lambda a, p, b, q: {'kind': 'sample', 'fighters': [{'stocks': a, 'percent': p}, {'stocks': b, 'percent': q}]}  # noqa: E731
        good = [row(1, 0, 2, 0), row(1, 30, 2, 60), row(1, 30, 2, 131), row(1, 30, 1, 131), row(1, 30, 1, 0), row(1, 30, 1, 60), row(1, 30, 1, 71)]
        self.assertEqual(paid_wrong([*good, {'kind': 'end', 'began': [30, 60]}], asked), [])
        self.assertIn('begins at 0%', paid_wrong([*good, {'kind': 'end', 'began': [0, 60]}], asked)[0])
        self.assertIn('comes back at 12%', paid_wrong([*good[:5], row(1, 30, 1, 12), {'kind': 'end', 'began': [30, 60]}], asked)[0])
        self.assertIn('begins with 2 stocks', paid_wrong([row(2, 0, 2, 0), {'kind': 'end', 'began': [30, 60]}], asked)[0])

    def test_a_fighter_can_give_up_being_launched_normally(self):
        fighters = self.fighters(5, 5, 5, 5)
        fighters[1]['launched'] = 20
        self.assertEqual(setup.knockback_taken(fighters), [1, 1.2, 1, 1])


class Rules(unittest.TestCase):
    SETTINGS = {'fighters': [], 'stocks': 3, 'minutes': 6, 'items': [104, 66], 'item_frequency': 'high', 'team_attack': True}

    def save(self, folder):
        data = bytearray(0x2000)
        struct.pack_into('<I', data, 0, len(data))
        for i, used in enumerate((5, 90, 12)):
            struct.pack_into('<I', data, rules.RECORDS + i * rules.STRIDE + rules.USED, used)
        path = Path(rules.ultimate_eden.user(folder), 'nand', 'user', 'save', '0', 'A', rules.ultimate_eden.TITLE, 'save_data')
        path.mkdir(parents=True)
        (path / 'system_data.bin').write_bytes(data)
        return path / 'system_data.bin', bytes(data)

    def test_only_the_last_used_ruleset_changes_and_the_first_save_is_kept(self):
        with tempfile.TemporaryDirectory() as folder:
            path, old = self.save(Path(folder))
            rules.write(self.SETTINGS, Path(folder))
            new, at = path.read_bytes(), rules.RECORDS + rules.STRIDE
            self.assertEqual(struct.unpack_from('<HB', new, at + rules.SECONDS), (360, 3))
            self.assertEqual(new[at + rules.FREQUENCY], 3)
            end = at + rules.SWITCH + rules.SWITCH_BYTES
            self.assertEqual((new[:at + rules.RULES_AT], new[end:]), (old[:at + rules.RULES_AT], old[end:]))
            self.assertEqual(path.with_name('system_data.before-league.bin').read_bytes(), old)
            self.assertEqual(rules.problems(self.SETTINGS, Path(folder)), [])
            self.assertTrue(rules.problems({**self.SETTINGS, 'items': []}, Path(folder)))

    def test_the_final_smash_meter_is_on_only_when_asked(self):
        off, on = rules.record(self.SETTINGS), rules.record({**self.SETTINGS, 'final_smash_meter': True})
        self.assertEqual([(i, a, b) for i, (a, b) in enumerate(zip(off, on)) if a != b], [(rules.METER - rules.RULES_AT, 0, 1)])
        self.assertEqual(off[:len(rules.RULES)][rules.METER - rules.RULES_AT], 0)  # league matches stay as they are

    def test_switch_holds_only_listed_items(self):
        bits = int.from_bytes(rules.switch({104, 66}), 'little')
        self.assertEqual([catalog.SWITCH[i] for i in range(len(catalog.SWITCH)) if bits >> i & 1], [104, 66])
        # as the game wrote it for a ruleset with only the Smash Ball on
        self.assertEqual(rules.switch({104}).hex(), '01000000000000000000fcffffffffffffffffffffffffffffff7fff')

    def test_containers_can_never_be_on(self):
        bits = int.from_bytes(rules.switch(set(catalog.ITEMS)), 'little')
        self.assertFalse(bits >> catalog.SWITCH.index(None) & 1)

    def test_no_items_means_frequency_none(self):
        data = rules.record({**self.SETTINGS, 'items': []})
        self.assertEqual(data[rules.FREQUENCY - rules.RULES_AT], 0)

    def test_an_unknown_save_is_refused(self):
        with self.assertRaises(GameFailed):
            rules.last_used(bytes(100))


class NewPc(unittest.TestCase):
    def other_eden(self, folder):
        user = Path(folder, 'mine', 'user')
        save = user / 'nand/user/save/0/A' / ultimate_eden.TITLE / 'save_data'
        for path in (user / 'keys/prod.keys', user / pc.FIRMWARE / 'a.nca', save / 'system_data.bin',
                     user / 'nand/user/save/0/A/0100000000000001/other.bin'):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(b'x')
        return user.parent

    def test_bring_copies_only_what_ultimate_needs(self):
        with tempfile.TemporaryDirectory() as folder:
            source, eden = self.other_eden(folder), Path(folder, 'runner', 'app')
            self.assertEqual(pc.missing(eden), ['Switch keys', 'Switch firmware', 'an Ultimate save'])
            pc.bring(source, eden)
            self.assertEqual(pc.missing(eden), [])
            self.assertFalse(list(eden.rglob('other.bin')))  # another game's save

    def test_bring_never_replaces_a_save(self):
        with tempfile.TemporaryDirectory() as folder:
            source, eden = self.other_eden(folder), Path(folder, 'runner', 'app')
            pc.bring(source, eden)
            rules.paths(eden)[0].write_bytes(b'ours')
            pc.bring(source / 'user', eden)
            self.assertEqual(rules.paths(eden)[0].read_bytes(), b'ours')

    def test_a_folder_without_keys_is_refused(self):
        with tempfile.TemporaryDirectory() as folder, self.assertRaises(ValueError):
            pc.bring(folder, Path(folder, 'app'))

    def test_miis_travel_in_one_file(self):
        with tempfile.TemporaryDirectory() as folder:
            first, second = Path(folder, 'first', 'app'), Path(folder, 'second', 'app')
            setup.mii_folder(first).mkdir(parents=True)
            for fighter_id, build in catalog.MII_BUILDS.items():
                name = build['name'].encode('utf-16-le').ljust(0x16, b'\0')
                (setup.mii_folder(first) / f'{fighter_id}.mii').write_bytes((b'\1' * 8 + name).ljust(setup.MII_LEN, b'\0'))
            file = Path(folder, 'league.miis.zip')
            pc.save_miis(file, first)
            self.assertEqual(len(pc.missing_miis(second)), 10)
            pc.load_miis(file, second)
            self.assertEqual(pc.missing_miis(second), [])

    def test_fresh_eden_gets_settings_and_the_game_folder(self):
        with tempfile.TemporaryDirectory() as folder:
            game = Path(folder, 'ultimate', 'base', 'game.nsp')
            for name in ('base', 'update'):
                (game.parents[1] / name).mkdir(parents=True)
            ultimate_eden.configure(Path(folder, 'app'), image=game)
            text = (Path(folder, 'app/user/config/qt-config.ini')).read_text(encoding='utf8')
            self.assertIn(f'Paths\\gamedirs\\4\\path={game.parents[1].as_posix()}\n', text)
            self.assertIn('airplane_mode=true', text)
            self.assertIn('audio_muted=false', text)
            ultimate_eden.configure(Path(folder, 'app'), image=game, tune={'audio_muted': 'true'})  # the trait tests
            self.assertIn('audio_muted\\default=false\naudio_muted=true\n', Path(folder, 'app/user/config/qt-config.ini').read_text(encoding='utf8'))
            ultimate_eden.configure(Path(folder, 'app'), image=game)  # and a match people watch after them
            self.assertIn('audio_muted=false', Path(folder, 'app/user/config/qt-config.ini').read_text(encoding='utf8'))


class Crash(unittest.TestCase):
    def test_only_this_runs_crash_counts(self):
        with tempfile.TemporaryDirectory() as folder:
            self.assertFalse(ultimate_eden.crashed(0, Path(folder)))
            log = Path(folder, 'user', 'log', 'eden_log.txt')
            log.parent.mkdir(parents=True)
            log.write_text('x' * 100000 + 'Break: Userspace PANIC! info1=0x0', encoding='utf8')
            self.assertTrue(ultimate_eden.crashed(0, Path(folder)))
            self.assertFalse(ultimate_eden.crashed(log.stat().st_mtime + 10, Path(folder)))


class Seating(unittest.TestCase):
    SETTINGS = {'fighters': [{'character': 1, 'team': 0}, {'character': 2, 'team': 0},
                             {'character': 3, 'team': 1}, {'character': 4, 'team': 1}]}

    def test_default_colors(self):
        self.assertEqual(setup.ports_for(self.SETTINGS, [0, 0, 1, 1]), [0, 1, 2, 3])

    def test_alternating_colors(self):
        self.assertEqual(setup.ports_for(self.SETTINGS, [0, 1, 0, 1]), [0, 2, 1, 3])

    def test_one_a_side_and_up_to_four(self):
        for a_side in (1, 3, 4):
            sides = [0] * a_side + [1] * a_side
            self.assertEqual(setup.ports_for({'fighters': [{'team': team} for team in sides]}, sides), list(range(2 * a_side)))

    def test_cards_are_written_for_everyone_who_plays(self):
        class Link:
            css, written = 0x1000, {}
            def poke(self, at, data): self.written[at] = data
        link, spots = Link(), [0x10000 * (i + 1) for i in range(8)]
        with mock.patch.object(setup, 'cards', lambda _: spots):
            setup.write_cards(link, [9, 8, 7, 6, 5, 4], [0, 0, 0, 1, 1, 1])
        self.assertEqual(link.written[link.css + setup.CSS_PLAYERS][0], 6)
        self.assertEqual([link.written[at + setup.CARD + 0x0C][0] for at in spots[:6]], [0, 0, 0, 1, 1, 1])
        self.assertNotIn(spots[6] + setup.CARD, link.written)

    def test_three_on_one_card_colors_fail(self):
        with self.assertRaises(GameFailed):
            setup.ports_for(self.SETTINGS, [0, 0, 0, 1])


class Hashes(unittest.TestCase):
    def test_known_hashes(self):
        self.assertEqual(setup.hash40('ui_chara_snake'), 0xe91c36763)
        self.assertEqual(setup.hash40('ui_chara_pitb'), 0xdf1f263d6)
        self.assertEqual(setup.hash40('ui_chara_random'), 0xfd5f7fa78)

    def test_every_fighter_has_a_hash(self):
        import ultimate_catalog as catalog
        for kind in catalog.FIGHTERS:
            if kind in catalog.MII_BUILDS:
                continue
            self.assertIn(kind, setup.UI_CHARA, catalog.FIGHTERS[kind])


class MiiFighters(unittest.TestCase):
    def save_file(self, root, name, kind, number):
        folder = root / 'user' / 'nand' / 'user' / 'save' / ('0' * 16) / 'PROFILE' / '01006A800016E000' / 'save_data' / 'mii'
        folder.mkdir(parents=True, exist_ok=True)
        record = bytearray(setup.MII_LEN)
        record[0:4] = number.to_bytes(4, 'little')
        record[8:8 + 2 * len(name)] = name.encode('utf-16-le')
        key = (0xC1 << 56) | (0x4C << 40) | setup.hash40('ui_chara_' + setup.UI_CHARA[kind])
        (folder / f'mii_{number}.bin').write_bytes(bytes(setup.MII_RECORD) + bytes(record) + key.to_bytes(8, 'little') + bytes(0x100))
        return bytes(record)

    def test_each_build_is_found_by_name_and_class(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            shantae = self.save_file(root, 'Shantae', catalog.MII_BRAWLER, 16456)
            self.save_file(root, 'Shantae', catalog.MII_GUNNER, 16457)  # same name, other class: not her
            records = setup.mii_records(root)
            self.assertEqual(setup.mii_record(1002, records), shantae)
            with self.assertRaises(GameFailed):
                setup.mii_record(1001, records)  # no Bomberman in this save

    def test_builds_have_their_own_names_that_fit_the_game(self):
        names = [build['name'] for build in catalog.MII_BUILDS.values()]
        self.assertEqual(len(set(names)), len(names))
        self.assertTrue(all(0 < len(name) <= 10 for name in names))
        self.assertTrue(all(build['costume'] for build in catalog.MII_BUILDS.values()))

    def test_a_build_reads_back_as_its_class(self):
        settings = {'fighters': [{'character': 1002, 'team': 0, 'level': 9}]}
        read = {'read': {'fighters': [{'character': catalog.MII_BRAWLER, 'cpu': True, 'team': 0}]}}
        self.assertEqual(setup.mismatches(read, settings), [])


class SharedEntry(unittest.TestCase):
    def test_pyra_and_mythra_use_the_keys_the_game_writes(self):
        self.assertEqual(setup.chara_hash(0x5A), 0xC10073143829F67E)
        self.assertEqual(setup.chara_hash(0x5B), 0xC1007414C6FC852A)
        self.assertEqual(setup.chara_hash(0x24) & ~setup.KEY_MASK, setup.hash40('ui_chara_pzenigame'))


class ReadBack(unittest.TestCase):
    SETTINGS = Seating.SETTINGS

    def test_match(self):
        read = {'fighters': [{'character': f['character'], 'cpu': True, 'team': f['team']} for f in self.SETTINGS['fighters']]}
        self.assertEqual(setup.mismatches({'read': read}, self.SETTINGS), [])

    def test_stage_ids_are_the_games(self):
        ids = dict(zip((name for _, name in catalog.STAGES.items()), catalog.STAGE_IDS)) if isinstance(catalog.STAGES, dict) else {
            name: catalog.STAGE_IDS[i] for i, name in catalog.STAGES}
        self.assertEqual(ids['Smashville'], 95)

    def test_wrong_stocks(self):
        read = {'stocks': 3, 'fighters': [{'character': f['character'], 'cpu': True, 'team': f['team']} for f in self.SETTINGS['fighters']]}
        self.assertEqual(len(setup.mismatches({'read': read}, {**self.SETTINGS, 'stocks': 4})), 1)

    def test_wrong_fighter_and_team(self):
        read = {'fighters': [{'character': 9, 'cpu': True, 'team': 1}] + [
            {'character': f['character'], 'cpu': True, 'team': f['team']} for f in self.SETTINGS['fighters'][1:]]}
        wrong = setup.mismatches({'read': read}, self.SETTINGS)
        self.assertEqual(len(wrong), 2)


class Songs(unittest.TestCase):
    def test_every_stage_has_its_own_songs(self):
        self.assertEqual(set(ultimate_songs.SONGS), {stage for stage, _ in catalog.STAGES})
        for songs in ultimate_songs.SONGS.values():
            self.assertGreater(len(songs), 1)
            self.assertEqual(len({s[0] for s in songs}), len(songs))
            self.assertEqual(len({s[1] for s in songs}), len(songs))
            self.assertTrue(all(s[2] > 0 for s in songs))

    def test_the_voted_song_or_one_of_the_stages_own(self):
        songs = ultimate_songs.SONGS[98]  # Midgar
        self.assertEqual(stage_songs.pick(songs, {'stage': 98, 'song': str(songs[3][0])}), songs[3][0])
        with self.assertRaises(GameFailed):
            stage_songs.pick(songs, {'stage': 98, 'song': str(ultimate_songs.SONGS[0][0][0])})  # Battlefield's
        self.assertTrue(all(stage_songs.pick(songs, {'stage': 98}) in {s[0] for s in songs} for _ in range(50)))

    def test_the_song_played_is_the_one_whose_file_was_opened(self):
        song, other = ultimate_songs.SONGS[98][3][0], ultimate_songs.SONGS[98][0][0]
        opened = [ultimate_songs.file_hash(ultimate_songs.FILES[s][0]) for s in (other, song)]
        self.assertEqual(ultimate_songs.file_hash('crs2_01_menu') >> 32, len('stream:/sound/bgm/bgm_crs2_01_menu.nus3audio'))
        with tempfile.TemporaryDirectory() as folder:
            link = Link(folder)
            link.out.write_text(f'{{"t":"stream","hash":{opened[0]}}}\n{{"t":"song","had":5,"set":{song}}}\n{{"t":"stream","hash":1}}\n')
            link.poll()
            self.assertIsNone(ultimate_songs.playing(98, link.song, link.streams))  # only opened before the battle: not this battle's
            with link.out.open('a') as out:
                out.write(f'{{"t":"stream","hash":{opened[1]}}}\n')
            link.poll()
            self.assertEqual(ultimate_songs.playing(98, link.song, link.streams), song)
            self.assertEqual(ultimate_songs.playing(98, song, {opened[0]}), other)  # the game played something else

    def test_the_match_reports_the_song_only_when_one_was_asked_for(self):
        with tempfile.TemporaryDirectory() as folder:
            recording = Path(folder) / 'Game.trace.jsonl'
            settings = {'fighters': [], 'song': '7'}
            writer = match_trace.TraceWriter(recording, 'ultimate', settings, {}, 60)
            writer.end(10, 'stocks', song=7)
            adapter = UltimateAdapter('none')
            self.assertEqual(adapter.played_song(recording, settings), '7')
            self.assertIsNone(adapter.played_song(recording, {'fighters': []}))


class Parity(unittest.TestCase):
    """Team-only items, how a knockout happened, downward hits and team costumes."""
    FIGHTERS = [{'character': 0x00, 'team': 0}, {'character': 0x09, 'team': 0}, {'character': 0x07, 'team': 1}, {'character': 1021, 'team': 1}]

    @staticmethod
    def full(entry, by=-1, item=0, reason=-1, mode=0, launch=0, **more):
        return row(entry, **more)[:trace.HIT_BY] + [by, item, 0, reason, mode, 0, launch]

    def lost(self, **how):
        before = rows(self.full(0, stocks=3, damage=90), self.full(1))
        now = rows(self.full(0, stocks=2, dead=1, **how), self.full(1, beat=1))
        return trace.to_sample(now, before, 2)[0]

    def test_how_a_knockout_happened(self):
        self.assertEqual((self.lost(reason=2)['zone'], self.lost(reason=2)['edge']), ('side', 'left'))
        self.assertEqual(self.lost(reason=3)['edge'], 'right')
        self.assertEqual([self.lost(reason=1)['zone'], self.lost(reason=0)['zone']], ['bottom', 'top'])
        self.assertEqual([self.lost(reason=0, mode=1)['zone'], self.lost(reason=0, mode=2)['zone']], ['star', 'screen'])
        self.assertNotIn('zone', self.lost())  # the game gave no reason: left out, never guessed

    def test_a_downward_hit_is_marked(self):
        before = rows(self.full(0), self.full(1))
        now = rows(self.full(0, damage=12, by=1, launch=-250), self.full(1))
        self.assertTrue(trace.to_sample(now, before, 2)[0]['down'])
        now = rows(self.full(0, damage=12, by=1, launch=250), self.full(1))
        self.assertNotIn('down', trace.to_sample(now, before, 2)[0])

    def test_the_clock_ran_out_when_both_teams_have_stocks(self):
        left = rows(*(row(e, stocks=s) for e, s in enumerate([1, 0, 2, 0])))
        self.assertEqual(trace.reason(left, [0, 1, 2, 3], self.FIGHTERS), 'time')
        left = rows(*(row(e, stocks=s) for e, s in enumerate([1, 1, 0, 0])))
        self.assertEqual(trace.reason(left, [0, 1, 2, 3], self.FIGHTERS), 'stocks')

    def test_costumes(self):
        self.assertEqual(set(costumes.COSTUMES), set(catalog.POOL) - set(catalog.MII_BUILDS))
        self.assertTrue(all(red != blue and 0 <= red < 8 and 0 <= blue < 8 for red, blue in costumes.COSTUMES.values()))
        self.assertEqual([costumes.costume(f) for f in self.FIGHTERS], [0, 1, 7, 0])  # Sans keeps his own
        self.assertEqual(costumes.costume({'character': 0, 'team': 1, 'costume': 6}), 6)

    def test_wrong_owners_costumes_and_knockback_are_caught(self):
        settings = {'fighters': self.FIGHTERS, 'item_owners': {'66': 0}}
        good = {'itemOwners': {'66': 0}, 'fighters': [{'character': catalog.fighter_kind(f['character']), 'cpu': True, 'team': f['team'],
                                                       'costume': costumes.costume(f), 'itemTeam': f['team'], 'knockback': 1.0} for f in self.FIGHTERS]}
        self.assertEqual(setup.mismatches({'read': good}, settings), [])
        for key, value in (('costume', 5), ('itemTeam', 1), ('knockback', 1.2)):
            bad = {**good, 'fighters': [{**good['fighters'][0], key: value}] + good['fighters'][1:]}
            self.assertEqual(len(setup.mismatches({'read': bad}, settings)), 1, key)
        self.assertEqual(len(setup.mismatches({'read': {**good, 'itemOwners': {}}}, settings)), 1)

    def test_very_low_and_very_high_are_the_nearest_the_game_has(self):
        self.assertEqual([rules.FREQUENCIES[f] for f in ('very_low', 'very_high')], [rules.FREQUENCIES['low'], rules.FREQUENCIES['high']])



class SuddenDeathTest(unittest.TestCase):
    """The count ends when the game's clock does."""
    FIGHTERS = Parity.FIGHTERS

    def follow(self, lines):
        from unittest import mock
        with tempfile.TemporaryDirectory() as folder:
            adapter = UltimateAdapter('none')
            adapter.settings, adapter.order, adapter.frame = {'fighters': self.FIGHTERS, 'stage': 98}, [0, 1, 2, 3], None
            adapter.pickups, adapter.refused, adapter.summons, adapter.appeared, adapter.gifts = [], [], [], set(), set()
            adapter.numbers = {}
            adapter.process = mock.Mock(**{'poll.return_value': None})
            adapter.link = mock.Mock(song=None, streams=set(), **{'poll.side_effect': [lines]})
            recording = Path(folder) / 'Game.trace.jsonl'
            adapter.trace = match_trace.TraceWriter(recording, 'ultimate', adapter.settings, {}, 60, measures=('item', 'zone', 'spike'))
            adapter._follow()
            self.assertIsNone(adapter.error)
            return match_trace.read(recording)[1], match_trace.end_record(recording)

    @staticmethod
    def line(n, go, *fighters):
        return {'t': 'f', 'n': n, 'go': go, 'p': [row(e, stocks=s, damage=d, dead=k, beat=b) for e, (s, d, k, b) in enumerate(fighters)]}

    def battle(self, *last):
        return [self.line(100, False, *[(1, 0, 0, 0)] * 4), self.line(200, True, *[(1, 0, 0, 0)] * 4),
                self.line(3799, True, (1, 40, 0, 0), (1, 10, 0, 0), (1, 30, 0, 0), (1, 5, 0, 0)), *last]

    AFTER = [{'t': 'pickup', 'n': 3900, 'e': 0, 'kind': 6}, {'t': 'result', 'n': 4500}]

    def test_the_fighters_own_numbers_are_kept(self):
        battle = self.battle({'t': 'result', 'n': 4500})
        self.assertNotIn('numbers', self.follow(battle)[1])
        end = self.follow([*battle[:3], {'t': 'params', 'e': 2, 'weight': 107.8}, *battle[3:]])[1]
        self.assertEqual(end['numbers'], [None, None, {'weight': 107.8}, None])

    def test_the_percents_are_read_a_moment_after_the_start(self):
        from unittest import mock
        start = [self.line(100, False, *[(1, 0, 0, 0)] * 4), self.line(200, True, *[(1, 0, 0, 0)] * 4)]
        late = [self.line(260, True, (1, 12, 0, 0), *[(1, 0, 0, 0)] * 3), {'t': 'result', 'n': 4500}]
        with mock.patch.object(UltimateAdapter, '_check_beginning') as check:
            self.follow(start + [self.line(201, True, (1, 30, 0, 0), *[(1, 0, 0, 0)] * 3)] + late)
            self.follow(start + late)  # nothing changed at the start, and the hit at 260 is no starting percent
            self.follow(start + [self.line(201, True, (1, 120, 0, 0), *[(1, 0, 0, 0)] * 3), self.line(202, True, (1, 70, 0, 0), *[(1, 0, 0, 0)] * 3)] + late)
        # the last one: seen on December 23, 2026, a fighter with 58 traits got 50% back a frame after it began
        self.assertEqual([call.args[0][0][4] for call in check.call_args_list], [30, 0, 120])

    def test_a_battle_that_began_during_a_read_is_followed_from_its_first_frame(self):
        begun = UltimateAdapter._begun
        old, loading, go, hurt = (self.line(n, on, (1, d, 0, 0), *[(1, 0, 0, 0)] * 3) for n, on, d in ((50, True, 99), (100, False, 0), (200, True, 0), (201, True, 30)))
        scene, weak, peek = {'t': 'scene', 'to': 'MeleeScene'}, {'t': 'weak', 'n': 200, 'e': 0, 'what': 'weaker', 'on': True}, {'t': 'peek', 'id': 4, 'hex': '00'}
        self.assertEqual(begun([old, scene, loading, peek]), [])  # not begun: it is followed as always
        self.assertEqual(begun([old, scene, loading, weak, go, peek, hurt]), [weak, go, hurt])
        from unittest import mock
        hit = self.line(227, True, (1, 35.1, 0, 0), *[(1, 0, 0, 0)] * 3)
        with mock.patch.object(UltimateAdapter, '_check_beginning') as check, mock.patch.object(UltimateAdapter, 'early', [go, hurt]), \
                mock.patch.object(match_trace.TraceWriter, 'sample', autospec=True, side_effect=match_trace.TraceWriter.sample) as sample:
            self.follow([hit, {'t': 'result', 'n': 4500}])
        self.assertEqual(check.call_args.args[0][0][4], 30)
        self.assertEqual([(call.args[1], call.args[2][0]['percent']) for call in sample.call_args_list], [(0, 0), (1, 30), (27, 35.1)])

    def test_a_match_that_began_wrong_is_played_to_its_end_and_told(self):
        """No live show ends for it: the runner sends what verify finds to the admin."""
        from unittest import mock
        import ultimate_setup
        lines = self.battle() + [{'t': 'result', 'n': 4500}]
        with mock.patch('ultimate_spirits.wrong_beginning', side_effect=lambda f, p: 'begins at 0%, asked 40%'), mock.patch('builtins.print'):
            _, end = self.follow(lines)
        self.assertEqual(len(end['began_wrong']), 4)
        with mock.patch.object(match_trace, 'read', return_value=({}, None)), mock.patch.object(match_trace, 'end_record', return_value=end), \
                mock.patch.object(ultimate_setup, 'mismatches', return_value=[]), mock.patch.object(ultimate_setup, 'unlisted', return_value=[]):
            told = UltimateAdapter('none').verify('x', {'fighters': self.FIGHTERS})
        self.assertEqual(told[0], 'as the battle began, fighter 1 begins at 0%, asked 40%')
        self.assertEqual(len(told), 4)

    def test_nothing_after_a_tie_counts(self):
        stats, end = self.follow(self.battle(
            self.line(3800, False, (1, 40, 0, 0), (1, 10, 0, 0), (1, 30, 0, 0), (1, 5, 0, 0)),
            self.line(3830, False, (1, 40, 0, 0), (1, 90, 0, 0), (1, 30, 0, 0), (1, 5, 0, 0)),
            self.line(4000, True, *[(1, 300, 0, 0)] * 4),
            self.line(4100, True, (1, 300, 0, 0), (1, 300, 0, 0), (0, 300, 1, 0), (0, 300, 1, 0)), *self.AFTER))
        self.assertEqual((stats['endReason'], stats['winnerTeam'], stats['durationFrames']), ('time', 1, 3700))
        self.assertEqual([line['damage_taken'] for line in stats['lines']], [40, 10, 30, 5])
        self.assertEqual([line['stocks_lost'] for line in stats['lines']], [0] * 4)
        self.assertEqual((stats['events'], end.get('pickups') or []), ([], []))

    def test_a_real_300_percent_does_not_end_it(self):
        stats, _ = self.follow(self.battle(
            self.line(3810, True, *[(1, 300, 0, 0)] * 4),
            self.line(3820, False, (1, 300, 0, 1), (1, 300, 0, 0), (0, 300, 1, 0), (1, 300, 0, 0)), *self.AFTER))
        self.assertEqual((stats['endReason'], stats['winnerTeam'], stats['lines'][0]['damage_taken']), ('time', 0, 300))
        self.assertEqual((stats['lines'][0]['kos'], len(stats['events'])), (1, 1))  # the knockout on the last line counts

    def test_the_last_knockout_counts_and_later_hits_do_not(self):
        stats, _ = self.follow(self.battle(
            self.line(3805, True, (1, 40, 0, 0), (1, 10, 0, 0), (1, 30, 0, 0), (0, 5, 1, 0)),
            self.line(3810, False, (1, 40, 0, 1), (1, 10, 0, 0), (0, 30, 1, 0), (0, 5, 1, 0)),
            self.line(3840, False, (1, 60, 0, 1), (1, 10, 0, 0), (0, 30, 1, 0), (0, 5, 1, 0)), *self.AFTER))
        self.assertEqual((stats['endReason'], stats['winnerTeam'], stats['lines'][0]['damage_taken']), ('stocks', 0, 40))
        self.assertEqual([line['stocks_lost'] for line in stats['lines']], [0, 0, 1, 1])


class Summons(unittest.TestCase):
    """Teams' own Pokémon and Assist Trophies."""
    SETTINGS = {**Seating.SETTINGS, 'summons': {'pokemon': {'0': [287], '1': [293, 288]}, 'assist': {'0': [180], '1': [200]}},
                'summons_spare': {'pokemon': [281], 'assist': [166]}}
    READ = {'pokemon': [[287], [288, 293], [281]], 'assist': [[180], [200], [166]]}

    def read(self, **more):
        return {'read': {'fighters': [{'character': f['character'], 'cpu': True, 'team': f['team']} for f in self.SETTINGS['fighters']], **more}}

    def test_what_the_plugin_is_sent(self):
        self.assertEqual(setup.summon_lists(self.SETTINGS), self.READ)
        self.assertEqual(setup.summon_lists(Seating.SETTINGS), {})

    def test_the_game_must_hold_the_picks(self):
        self.assertEqual(setup.mismatches(self.read(summons=self.READ), self.SETTINGS), [])
        self.assertEqual(len(setup.mismatches(self.read(), self.SETTINGS)), 1)
        self.assertEqual(len(setup.mismatches(self.read(summons=self.READ), Seating.SETTINGS)), 1)  # left from another match

    def test_the_master_ball_stays_off_with_teams_pokemon(self):
        base = {'stocks': 3, 'items': [0, 6, 7], 'item_frequency': 'high'}
        off, on = rules.record({**base, 'summons': self.SETTINGS['summons']}), rules.record({**base, 'items': [0, 6]})
        self.assertEqual(off, on)
        self.assertNotEqual(rules.record(base), on)

    def test_someone_elses_pick_is_wrong(self):
        came = [[10, 0, 'pokemon', 287], [20, 2, 'pokemon', 281], [30, None, 'assist', 200], [40, 1, 'assist', 200]]
        self.assertEqual(len(match_trace.wrong_summons({'summons': came}, self.SETTINGS)), 1)


    def test_a_team_without_any_cannot_have_the_balls(self):
        settings = {**self.SETTINGS, 'item_owners': {'66': 0}, 'summons': {'pokemon': {'0': [], '1': [293]}, 'assist': {'0': [180], '1': []}}}
        owners = {'66': 0, '6': 1, '7': 1, '0': 0}
        self.assertEqual(setup.owners(settings), owners)
        self.assertEqual(setup.owners(self.SETTINGS), {})  # teams with their own share the balls
        self.assertEqual(setup.summon_lists(settings)['pokemon'], [[], [293], [281]])
        came = [[10, 0, 'pokemon', 281], [20, 2, 'pokemon', 281], [30, 0, 'assist', 180], [40, 2, 'assist', 166]]
        self.assertEqual(len(match_trace.wrong_summons({'summons': came}, settings)), 2)  # fighters 1 and 3, who have none: not even a spare


class ChangeRulesTest(unittest.TestCase):
    """Another match in the same launch: its rules go into the running game, without searching the memory."""
    BEFORE, AFTER = {'stocks': 4, 'items': [0, 6]}, {'stocks': 3, 'minutes': 5, 'items': [104], 'final_smash_meter': True}

    def link(self, held):
        class Link:
            def peek(self, at, length):
                return held.get(at, b'')[:length] or None

            def send(self, verb, at, data):
                assert verb == 'poke', verb
                held[at] = bytes.fromhex(data)
        return Link()

    def test_the_menus_get_the_new_rules(self):
        old, new, size = rules.record(self.BEFORE), rules.record(self.AFTER), len(rules.RULES)
        held = {rules.MENU: old, rules.BATTLE: old[:size] + bytes(rules.BETWEEN) + old[size:]}
        rules.change(self.link(held), self.BEFORE, self.AFTER)
        self.assertEqual(held[rules.MENU], new)
        self.assertEqual((held[rules.BATTLE], held['t+530a9a0']), (new[:size], new[size:]))  # what lies between stays the game's

    def test_a_fighter_screen_that_opened_early_is_not_waited_for(self):
        import ultimate_setup
        from unittest import mock
        for opens, done, in_time in (('pause', 0, False), ('ready', 1, False), (None, 1, True)):
            link, ready = mock.Mock(scene='StageSelectScene'), mock.Mock()
            opened = lambda *a, **k: setattr(link, 'scene', 'CharaSelectScene')  # noqa: B023, E731
            ready.side_effect = opened if opens == 'ready' else None
            with mock.patch.object(ultimate_setup, 'pause', side_effect=opened if opens == 'pause' else None), mock.patch.object(ultimate_setup, 'wait_scene') as wait:
                self.assertEqual(ultimate_setup.to_cards(link, lambda: True, 30, ready), in_time)
            self.assertEqual((ready.call_count, wait.call_count), (done, int(in_time)))

    def test_a_missed_press_on_the_back_button_is_made_again(self):
        import ultimate_setup
        from unittest import mock
        missed = GameFailed('Ultimate never reached StageSelectScene')
        quiet = {name: mock.DEFAULT for name in ('home', 'to_cards', 'find_css')}
        for came, presses, fails in (([None], 1, False), ([missed, None], 2, False), ([missed] * 3, 3, True)):
            link = mock.Mock()
            with mock.patch.multiple(ultimate_setup, wait_scene=mock.Mock(side_effect=came), **quiet):
                if fails:
                    with self.assertRaises(GameFailed):
                        ultimate_setup.back_and_return(link, lambda: True)
                else:
                    ultimate_setup.back_and_return(link, lambda: True)
            self.assertEqual(link.press.call_count, presses)

    def test_moved_rules_ask_for_a_fresh_start(self):
        with self.assertRaises(rules.GameFailed):
            rules.change(self.link({rules.MENU: bytes(60)}), self.BEFORE, self.AFTER)

    def test_a_fresh_start_only_when_the_game_still_runs(self):
        from ultimate_adapter import UltimateAdapter
        from unittest import mock
        for ended, crashed in ((None, False), (None, True), (1, False)):
            adapter = UltimateAdapter('game.xci', stay=5)
            adapter.process, adapter.settings, adapter.booted = mock.Mock(**{'poll.return_value': ended}), self.AFTER, 0
            adapter.link = mock.Mock(position=0, partial=b'', **{'peek.return_value': None})
            with mock.patch('ultimate_adapter.eden.crashed', return_value=crashed), mock.patch('builtins.print'), \
                    mock.patch('ultimate_setup.wait_scene', side_effect=lambda link, names, alive, *a, **k: names[0] if alive() else self.fail_match()):
                if ended is None:
                    self.assertFalse(adapter._again(self.BEFORE))
                else:
                    with self.assertRaises(rules.GameFailed):
                        adapter._again(self.BEFORE)
            self.assertIsNone(adapter.process)

    def test_reading_the_strengths_never_stops_a_match(self):
        """Such a reading did on December 23, 2026: the order was no longer in what was read."""
        import ultimate_setup
        from ultimate_adapter import UltimateAdapter
        from unittest import mock
        for peek, strength in ((mock.Mock(return_value=b'\x2a'), {'strength': 42}), (mock.Mock(return_value=None), {}), (mock.Mock(side_effect=OSError), {})):
            adapter, read = UltimateAdapter('game.xci'), {'fighters': [{'character': 0}, {'character': 0}]}
            adapter.ask_numbers, adapter.order, adapter.link, adapter.folder, adapter.settings = True, [1, 0], mock.Mock(peek=peek, events=[]), Path('.'), {}
            with mock.patch('ultimate_adapter.trace.TraceWriter') as writer, mock.patch('ultimate_adapter.threading.Thread') as thread, mock.patch('builtins.print'):
                adapter._record(read)
            self.assertEqual(read['fighters'], [{'character': 0, **strength}] * 2)
            wrong = ultimate_setup.mismatches({'read': read}, {'fighters': [{'character': 0, 'team': 0, 'level': 5}, {'character': 0, 'team': 1, 'level': 9}]})
            self.assertEqual([w for w in wrong if 'strength' in w], ['fighter 2 CPU strength: asked level 9 (100), the game has 42'] if strength else [])
            writer.assert_called_once()
            thread.return_value.start.assert_called_once()

    def test_a_battle_begins_as_asked(self):
        import ultimate_spirits
        from ultimate_adapter import UltimateAdapter
        from unittest import mock
        effect = next(e for e, v in ultimate_spirits.EFFECTS.items() if (v['name'] or '').startswith('Trade-Off'))
        trade = next(n for n, s in ultimate_spirits.SPIRITS.items() if s['effect'] == effect)
        wrong = ultimate_spirits.wrong_beginning
        self.assertIsNone(wrong({'start_percent': 40}, 40.0))
        self.assertIsNone(wrong({}, 0.0))
        self.assertIn('asked 40%', wrong({'start_percent': 40}, 0.0))
        self.assertIsNone(wrong({'start_percent': 10, 'spirit': {'id': trade}}, 40.0))
        self.assertIsNotNone(wrong({'start_percent': 10, 'spirit': {'id': trade}}, 30.0))
        adapter = UltimateAdapter('game.xci')
        adapter.settings, adapter.order = {'fighters': [{'start_percent': 20}, {}], 'stage': 0}, [1, 0]
        adapter.link = mock.Mock(song=7, streams=set())
        row = lambda percent: [0, 0, 0, 4, percent]  # noqa: E731
        right, wrong_way = {0: row(0.0), 1: row(20.0)}, {0: row(20.0), 1: row(0.0)}
        for song, rows, problems in ((7, right, 0), (7, wrong_way, 2), (8, right, 1), (8, wrong_way, 3), (None, right, 0)):
            with mock.patch('ultimate_songs.playing', return_value=song), mock.patch('builtins.print'):
                adapter.ends_match = ()  # a league, Quick or practice match plays on, marked
                adapter._check_beginning(rows)
                self.assertEqual(len(adapter.began_wrong), problems)
                for ends in (('percents', 'song'), ('song',)):
                    adapter.ends_match = ends
                    if 'song' in ends and song == 8 or 'percents' in ends and rows is wrong_way:
                        with self.assertRaises(rules.GameFailed):
                            adapter._check_beginning(rows)
                    else:
                        adapter._check_beginning(rows)
        adapter.link.song = None  # the plugin had no chance to set it: what was asked still has to play, if anything was
        for asked, song, problems in (('7', 7, 0), ('7', 8, 1), (None, 8, 0)):
            adapter.settings['song'] = asked
            with mock.patch('ultimate_songs.playing', return_value=song), mock.patch('builtins.print'):
                adapter.ends_match = ()
                adapter._check_beginning(right)
                self.assertEqual(len(adapter.began_wrong), problems)
        adapter.link.song = 7
        adapter._check_beginning(right)
        self.assertEqual(adapter.began, [20.0, 0.0])
        adapter.link.send.assert_not_called()
        adapter.ask_numbers = True  # only the trait tests
        adapter._check_beginning(right)
        adapter.link.send.assert_called_once_with('params')

    def test_when_the_menus_draw_the_stage_asked_for_they_draw_again(self):
        import ultimate_setup as setup
        from types import SimpleNamespace
        from unittest import mock
        asked, other = catalog.STAGE_IDS[54], catalog.STAGE_IDS[0]
        fighters = [{'character': 9, 'team': i // 3, 'level': 5} for i in range(6)]

        def trips(*draws, stage=54, cards=()):
            """How often the start went back to the stage select. draws: the stages the menus' Random came out as."""
            left, link = list(draws), mock.Mock(events=[], scene='StageSelectScene')
            draw = lambda: link.events.append({'t': 'stage', 'at': 'preload', 'had': left.pop(0) if len(left) > 1 else left[0], 'set': asked})  # noqa: E731
            quiet = {name: mock.DEFAULT for name in ('pause', 'find_css', 'write_cards', 'team_battle', 'check_levels')}
            with mock.patch.multiple(setup, FAST=True, wait_scene=mock.Mock(side_effect=lambda *a, **k: draw()), write_records=mock.Mock(return_value=True),
                                     back_and_return=mock.Mock(side_effect=lambda *a, **k: draw()), card_teams=mock.Mock(return_value=[0, 0, 0, 1, 1, 1]),
                                     card_problems=mock.Mock(return_value=list(cards)), read_start=mock.Mock(return_value={}), **quiet):
                setup.start(link, {'fighters': fighters, 'stage': stage}, alive=lambda: True, seconds=1)
            return link.trips

        self.assertEqual(trips(other), 0)
        self.assertEqual(trips(asked, other), 1)
        self.assertEqual(trips(asked), 1)  # twice the same: it plays, and the song is checked as the battle begins
        with self.assertRaisesRegex(GameFailed, 'P1 is not Mario$'):
            trips(asked, cards=['P1 is not Mario'])
        self.assertFalse(setup.same_stage(SimpleNamespace(events=[]), {'stage': 54}))
        self.assertFalse(setup.same_stage(SimpleNamespace(events=[{'t': 'stage', 'at': 'preload', 'had': asked}]), {'stage': None}))

    def test_a_busy_pc_gets_more_time(self):
        import ultimate_setup
        from unittest import mock

        def wait(answers, step=0.1, opens=None):
            """Seconds until it gives up, or None if the scene came. answers: how long a press takes to be answered."""
            clock, due = [100.0], []

            class Link:
                def press(self, *a):
                    due.append((clock[0] + answers, len(due)))
                    return len(due) - 1

                def poll(self):
                    ready = [{'t': 'ack', 'id': n} for at, n in due if clock[0] - step < at <= clock[0]]
                    return ready + ([{'t': 'scene', 'to': 'X'}] if opens and clock[0] >= 100 + opens else [])
            sleep = lambda s: clock.__setitem__(0, clock[0] + step)  # noqa: E731
            with mock.patch.object(ultimate_setup.time, 'monotonic', lambda: clock[0]), mock.patch.object(ultimate_setup.time, 'sleep', sleep):
                try:
                    ultimate_setup.wait_scene(Link(), ('X',), lambda: True, 60, press=1)
                except rules.GameFailed:
                    return clock[0] - 100
        self.assertAlmostEqual(wait(0.05), 60, delta=1)  # as always
        self.assertAlmostEqual(wait(1e9), 120, delta=1)  # never answers: twice as long at most
        self.assertIsNone(wait(4.5, opens=85))  # answers slowly
        self.assertIsNone(wait(0.05, step=2, opens=100))  # the runner itself stands still

    def test_the_cards_are_read_when_they_are_there(self):
        import struct
        import ultimate_setup
        table = struct.pack('<16Q', *(v for i in range(8) for v in (1, 0x20000 + i)))
        answers = iter([None, struct.pack('<Q', 1), struct.pack('<Q', 0x30000), table])  # not readable, half made, ready
        link = type('Link', (), {'css': 0x10000, 'peek': lambda self, at, length: next(answers)})()
        self.assertEqual(ultimate_setup.cards(link), [0x20000 + i for i in range(8)])
        link.css = None
        with self.assertRaises(rules.GameFailed):
            ultimate_setup.cards(link)

    def test_the_players_records(self):
        import struct
        import ultimate_setup
        held = {}
        for base, step in ultimate_setup.RECORDS:
            for port in range(8):
                held[f't+{int(base[2:], 16) + port * step:x}'] = struct.pack('<I', port + 1)
        link = self.link(held)
        type(link).poke = lambda self, at, data: held.__setitem__(at, data)
        self.assertTrue(ultimate_setup.write_records(link, [9, 8, 7, 6, 5, 4], [0, 0, 0, 1, 1, 1]))
        random = 0xC100000000000000 | ultimate_setup.hash40(ultimate_setup.RANDOM)
        self.assertEqual(struct.unpack('<4I2Q2B', held['t+5308ec8'.replace('ec8', 'eb8')]), (5, 3, 1, 1, random, random, 0, 5))  # player 5, as the game had it
        self.assertEqual(struct.unpack('<3I', held['t+5309248']), (7, 0, 3))
        held['t+5309638'] = bytes(4)
        written = dict(held)
        self.assertFalse(ultimate_setup.write_records(link, [1], None))
        self.assertEqual(held, written)

    def test_an_address_belongs_to_one_visit(self):
        import tempfile
        import ultimate_link
        with tempfile.TemporaryDirectory() as folder:
            link = ultimate_link.Link(folder)
            link.out.write_text('{"t":"scene","to":"CharaSelectScene"}\n{"t":"css","addr":"0x5000"}\n')
            link.poll()
            self.assertEqual((link.scene, link.css), ('CharaSelectScene', 0x5000))
            with link.out.open('a') as out:
                out.write('{"t":"scene","to":"StageSelectScene"}\n{"t":"scene","to":"CharaSelectScene"}\n')
            link.poll()
            self.assertIsNone(link.css)

    @staticmethod
    def fail_match():
        raise rules.GameFailed('Eden closed during match setup')

    def test_player_two_leaves_its_card(self):
        import ultimate_setup
        mii, pyra = min(ultimate_setup.catalog.MII_BUILDS), min(ultimate_setup.SHARED_ENTRY)
        order = lambda *ids, more=True: ultimate_setup.ports_for(  # noqa: E731
            {'fighters': [{'character': c, 'team': i // 3} for i, c in enumerate(ids)]}, [0, 0, 0, 1, 1, 1], more)
        self.assertEqual(order(0, mii, 2, 3, 4, 5), [1, 0, 2, 3, 4, 5])
        self.assertEqual(order(mii, pyra, 2, 3, mii, 5), [0, 2, 1, 3, 4, 5])
        self.assertEqual(order(mii, 1, pyra, 3, 4, 5), [0, 1, 2, 3, 4, 5])
        self.assertEqual(order(0, mii, 2, 3, 4, 5, more=False), [0, 1, 2, 3, 4, 5])
        self.assertEqual(order(mii, mii, pyra, 3, 4, 5), [0, 1, 2, 3, 4, 5])  # nobody else: the next match gets a fresh start

    def test_the_battle_must_have_the_rules(self):
        # read from a running game on December 23, 2026
        seen = bytes.fromhex('00010000e00102050000020000010a0000010100000100010000000001000000000000ff000000000000000002000000')
        new = rules.record(self.AFTER)
        size = len(rules.RULES)
        self.assertEqual(seen[size + rules.BETWEEN:], bytes([2, 0, 0, 0]))
        held = {rules.BATTLE: new[:size] + bytes(rules.BETWEEN) + new[size:]}
        self.assertEqual(rules.battle_problems(self.link(held), self.AFTER), [])
        self.assertEqual(len(rules.battle_problems(self.link(held), self.BEFORE)), 1)


class Unlisted(unittest.TestCase):
    """Nothing off the item list appears."""

    def wrong(self, appeared, items, characters=(0, 1), gifts=()):
        settings = {'items': items, 'fighters': [{'character': character, 'team': i} for i, character in enumerate(characters)]}
        return setup.unlisted({'appeared': appeared, 'gifts': list(gifts)}, settings)

    def test_an_item_off_the_list_is_wrong(self):
        self.assertEqual(self.wrong([12, 8], [8]), ['item 12 (Food) appeared but was not on the list'])
        self.assertEqual(len(self.wrong([1], [8])), 1)  # a barrel

    def test_shots_and_characters_are_not_items_of_the_list(self):
        self.assertEqual(self.wrong([27, 28, 120, 247, 311], [27]), [])

    def test_what_traits_moves_and_listed_items_make_is_fine(self):
        self.assertEqual(self.wrong([50], [], gifts=[50]), [])
        self.assertEqual(self.wrong([66, 70], [], characters=(0x0D, 1)), [])
        self.assertEqual(len(self.wrong([66, 70], [])), 2)
        self.assertEqual(self.wrong([41, 65], [41]), [])

    def test_a_trace_from_before_says_nothing(self):
        self.assertEqual(setup.unlisted(None, {'items': [], 'fighters': []}), [])
        self.assertEqual(len(setup.unlisted({'appeared': [12], 'summons': [[9, 1, 'assist', 239]]}, {'items': [0], 'fighters': []})), 1, 'food from Chef Kawasaki too')

    def test_trophies_that_leave_items(self):
        """The same table as the site's, and one comes out only with all it can leave on the list."""
        site = (Path(__file__).parents[2] / 'apps/api/src/seed/summons/index.ts').read_text(encoding='utf8')
        names = json.loads((Path(__file__).parent / 'ultimate_summons.json').read_text(encoding='utf8'))
        slug = lambda name: name.lower().replace(' ', '-')
        there = {who: set(re.findall(r"'([a-z-]+)'", what)) for who, what in re.findall(r"'assist-([a-z-]+)': \[([^]]*)\]", site)}
        self.assertEqual({slug(names[str(n)]['name']): {slug(catalog.ITEMS[i]) for i in items} for n, items in catalog.BRINGS.items()}, there)
        self.assertEqual([catalog.can_come(244, items) for items in ([12], [10, 11, 12], [])], [False, True, False])
        self.assertTrue(catalog.can_come(240, []))

    def test_nobodys_trophies(self):
        """Without teams' own, only those that leave nothing off the list can come out, for either team."""
        lists = setup.summon_lists({'items': [0, 12], 'seed': 5})
        both = lists['assist'][0] + lists['assist'][1]
        self.assertEqual((len(both), len(set(both))), (len(setup.ASSISTS) - 3, len(both)))
        self.assertTrue(set(both).isdisjoint({242, 244, 247}) and 239 in both)
        self.assertEqual((lists, setup.summon_lists({'items': [12]})), (setup.summon_lists({'items': [0, 12], 'seed': 5}), {}))
        self.assertEqual(setup.summon_lists({'items': [0, *(i for all_of in catalog.BRINGS.values() for i in all_of)]}), {})


if __name__ == '__main__':
    unittest.main()
