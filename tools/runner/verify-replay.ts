// Compare a recorded match with the description it was launched from.
// Usage: node --import tsx tools/runner/verify-replay.ts <match.json> <replay.slp>
import { readFileSync } from 'node:fs';
import { SlippiGame } from '@slippi/slippi-js/node';
import { parseReplay } from '../../apps/api/src/parser/slp.js';

// Bit numbers match ITEM_BITS in match_codes.py and the typeId Slippi records for a spawned item.
const ITEMS = ['capsule', 'box', 'barrel', 'egg', 'party-ball', 'barrel-cannon', 'bob-omb', 'mr-saturn', 'heart-container', 'maxim-tomato',
  'starman', 'home-run-bat', 'beam-sword', 'parasol', 'green-shell', 'red-shell', 'ray-gun', 'freezie', 'food', 'motion-sensor-bomb', 'flipper',
  'super-scope', 'star-rod', 'lip-s-stick', 'fan', 'fire-flower', 'super-mushroom', 'poison-mushroom', 'hammer', 'warp-star', 'screw-attack',
  'bunny-hood', 'metal-box', 'cloaking-device', 'poke-ball'];
const FREQUENCY: Record<string, number> = { off: 255, very_low: 0, low: 1, medium: 2, high: 3, very_high: 4 };
// Knockback dealt and taken at handicaps 1 to 9, from the game's own table.
const RATIOS = [[0.35, 2.857], [0.4, 2.5], [0.46, 2.174], [0.53, 1.887], [0.61, 1.639], [0.7, 1.429], [0.8, 1.25], [0.93, 1.075], [1.07, 0.935]];
// Attacking or stomping these sends them moving, and the game then counts the attacker as their owner. That is not a pickup.
const KNOCKABLE = new Set(['green-shell', 'red-shell', 'mr-saturn', 'party-ball', 'barrel-cannon', 'freezie', 'bob-omb']);
const PICKING_UP = new Set([92, 93]); // light and heavy pickup actions
// Attacks (44-69), shields (178-182) and special moves (341 and up) can hit or reflect an item, which also changes its owner.
const canDeflect = (action: number) => (action >= 44 && action <= 69) || (action >= 178 && action <= 182) || action >= 341;
// Between two whole steps, each ratio changes by an even percentage. Matches knockback_ratios in match_codes.py.
const ratio = (handicap: number, column: 0 | 1) => {
  const low = Math.floor(handicap), below = RATIOS[low - 1]![column]!;
  return low === handicap ? below : below * (RATIOS[low]![column]! / below) ** (handicap - low);
};
const FIRST_POKEMON = 161, LAST_POKEMON = 190; // POKEMON in match_codes.py
const CHANSEY = 186; // this Pokémon lays eggs, so they can appear without the egg switch
const ZELDA = 19, SHEIK = 7; // internal IDs, used in frame data

const [matchPath, replayPath] = process.argv.slice(2);
if (!matchPath || !replayPath) {
  console.error('Usage: verify-replay.ts <match.json> <replay.slp>');
  process.exit(1);
}
const want = JSON.parse(readFileSync(matchPath, 'utf8'));
const raw = readFileSync(replayPath);
const game = new SlippiGame(replayPath);
const settings = game.getSettings()!;

// Read the match-setup block directly, so the check does not depend on library field names.
const start = 15 + 1 + raw[16]!;
if (raw[start] !== 0x36) throw new Error('No game start record');
const block = raw.subarray(start + 5, start + 5 + 0x138);
const itemMask = block.readBigUInt64BE(0x20);
const wantMask = (want.items ?? []).reduce((mask: bigint, item: string) => mask | 1n << BigInt(ITEMS.indexOf(item)), 0n);

const failures: string[] = [];
const check = (name: string, got: unknown, expected: unknown) => { if (got !== expected) failures.push(`${name}: expected ${expected}, got ${got}`); };
check('stage', settings.stageId, want.stage);
check('teams', settings.isTeams, true);
check('team attack', (block[1]! & 1) === 1, want.team_attack ?? true);
check('timer', block.readUInt32BE(0x10), (want.minutes ?? 8) * 60);
check('item frequency', block[0x0b], FREQUENCY[want.item_frequency ?? 'off']);
check('item mask', itemMask, wantMask);
check('fighters', settings.players.length, want.fighters.length);
want.fighters.forEach((fighter: any, i: number) => {
  const at = 0x60 + 0x24 * i;
  const p = settings.players.find(player => player.playerIndex === i);
  check(`P${i + 1} character`, p?.characterId, fighter.character);
  check(`P${i + 1} CPU`, p?.type, 1);
  check(`P${i + 1} level`, p?.cpuLevel, fighter.level);
  check(`P${i + 1} team`, p?.teamId, fighter.team);
  if (fighter.costume !== undefined) check(`P${i + 1} costume`, block[at + 3], fighter.costume);
  check(`P${i + 1} stocks`, p?.startStocks, want.stocks ?? 4);
  const handicap = fighter.handicap ?? 9, round = (value: number) => Math.round(value * 1000) / 1000;
  check(`P${i + 1} handicap`, block[at + 8], Math.floor(handicap));
  check(`P${i + 1} knockback dealt`, round(block.readFloatBE(at + 0x18)), round(ratio(handicap, 0)));
  check(`P${i + 1} knockback taken`, round(block.readFloatBE(at + 0x1c)), round(ratio(handicap, 1)));
});

const frames = Object.values(game.getFrames());
const spawned = new Map<number, number>();
const owners = new Map<number, number>(); // item -> port that last owned it
const users: Record<string, number[]> = {}; // item -> ports that picked it up or used it
let transforms = 0;
let chansey = false;
const released = new Map<number, { frame: number; port: number; pokemon: number }>(); // every Pokémon, with whoever opened its ball
const form = new Map<number, number>();
for (const frame of frames) {
  for (const item of (frame as any).items ?? []) {
    if (item.typeId < ITEMS.length) spawned.set(item.spawnId, item.typeId);
    const name = ITEMS[item.typeId];
    if (name && item.owner >= 0 && item.owner < 4 && owners.get(item.spawnId) !== item.owner) {
      const action = (frame as any).players?.[item.owner]?.post?.actionStateId ?? 0;
      const used = PICKING_UP.has(action) || (!KNOCKABLE.has(name) && !canDeflect(action));
      if (used && !(users[name] ??= []).includes(item.owner)) users[name].push(item.owner);
      owners.set(item.spawnId, item.owner);
    }
    if (item.typeId === CHANSEY) chansey = true;
    if (item.typeId >= FIRST_POKEMON && item.typeId <= LAST_POKEMON && !released.has(item.spawnId))
      released.set(item.spawnId, { frame: (frame as any).frame ?? item.frame, port: item.owner, pokemon: item.typeId });
  }
  for (const [index, player] of Object.entries((frame as any).players ?? {}) as any) {
    const id = player?.post?.internalCharacterId;
    if (id !== ZELDA && id !== SHEIK) continue;
    if (form.has(+index) && form.get(+index) !== id) transforms++;
    form.set(+index, id);
  }
}
want.fighters.forEach((fighter: any, i: number) => {
  if (fighter.character === 18) check(`P${i + 1} starting form`, form.get(i), ZELDA);
  if (fighter.character === 19) check(`P${i + 1} starting form`, form.get(i), SHEIK);
});
check('transformations', transforms, 0);
const items: Record<string, number> = {};
for (const type of spawned.values()) items[ITEMS[type]!] = (items[ITEMS[type]!] ?? 0) + 1;
for (const item of Object.keys(items)) if (!(want.items ?? []).includes(item) && !(item === 'egg' && chansey)) failures.push(`unexpected item spawned: ${item}`);

for (const [item, team] of Object.entries(want.item_owners ?? {})) {
  for (const port of users[item] ?? []) if (want.fighters[port].team !== team) failures.push(`${item} belongs to team ${team}, but P${port + 1} used it`);
}

const picks: Record<string, number[]> | undefined = want.summons?.pokemon;
if (picks) for (const { frame, port, pokemon } of released.values()) {
  const team = want.fighters[port]?.team;
  // A ball nobody held has no owner. Either team's Pokémon may come out of it.
  if (!(team === undefined ? Object.values(picks).flat() : picks[team] ?? []).includes(pokemon))
    failures.push(`Pokémon ${pokemon} came out for ${team === undefined ? 'nobody' : `P${port + 1} of team ${team}`} at frame ${frame}, but is not one of theirs`);
}

const report: Record<string, unknown> = { released: [...released.values()], seed: settings.randomSeed, frames: frames.length, itemsSpawned: items, itemUsers: users, transforms };
if (game.getGameEnd()) {
  const parsed = parseReplay(replayPath);
  check('winner found', parsed.winnerTeam !== null, true);
  Object.assign(report, {
    endReason: parsed.endReason, winnerTeam: parsed.winnerTeam, durationSeconds: Math.round(parsed.durationFrames / 60),
    lines: parsed.lines.map(l => ({ character: l.characterId, level: l.cpuLevel, team: l.teamId, kos: l.kos, assists: l.ko_assists, lost: l.stocks_lost,
      sds: l.sds, teamKills: l.team_kills, left: l.stocks_remaining, damage: Math.round(l.damage_dealt), toPartner: Math.round(l.damage_to_partner) })),
  });
} else report.endReason = 'incomplete';
console.log(JSON.stringify(report, null, 1));
if (failures.length) { console.error(`FAILED\n- ${failures.join('\n- ')}`); process.exit(1); }
console.log('PASS: every requested setting matches the replay');
