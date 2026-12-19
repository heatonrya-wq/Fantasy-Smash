// Print a finished replay's normalized result, using the API's parser.
import { parseReplay } from '../../apps/api/src/parser/slp.js';

const { events, ...game } = parseReplay(process.argv[2]!);
console.log(JSON.stringify({ ...game, winnerTeam: game.endReason === 'no_contest' ? null : game.winnerTeam, stockEvents: events.length }));
