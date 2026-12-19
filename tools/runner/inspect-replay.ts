import { SlippiGame } from '@slippi/slippi-js/node';
import { parseReplay } from '../../apps/api/src/parser/slp.js';

const path = process.argv[2];
if (!path) {
  console.error('Supply the path to a local .slp replay');
  process.exit(1);
}

const game = new SlippiGame(path);
const settings = game.getSettings();
const end = game.getGameEnd();
if (!settings || !end) {
  console.error('The replay has no complete game record');
  process.exit(1);
}

const parsed = parseReplay(path);
console.log(JSON.stringify({
  teams: settings.isTeams,
  stage: settings.stageId,
  players: settings.players.map(player => ({
    port: player.port,
    characterId: player.characterId,
    cpuLevel: player.cpuLevel,
    type: player.type,
  })),
  end: end.gameEndMethod,
  endReason: parsed.endReason,
  lastFrame: game.getMetadata()?.lastFrame,
  statLines: parsed.lines.length,
  stockEvents: parsed.events.length,
}, null, 2));
