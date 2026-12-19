// Print the winning team of a finished replay, using the API's parser.
import { parseReplay } from '../../apps/api/src/parser/slp.js';

const { winnerTeam, endReason } = parseReplay(process.argv[2]!);
console.log(JSON.stringify({ winnerTeam: endReason === 'no_contest' ? null : winnerTeam, endReason }));
