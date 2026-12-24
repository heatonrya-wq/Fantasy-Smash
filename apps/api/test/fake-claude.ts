// A small stand-in for the Claude API on this machine. No test ever talks to the real one or needs a key.

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export type Reply = { say: string | null; mood?: string; tone?: string | null; serious?: boolean } | { status: number } | { stop: string } | 'hang';
export async function fakeClaude(answer: (asked: any, n: number) => Reply) {
  const asked: any[] = [], server = createServer((req, res) => {
    let raw = '';
    req.on('data', d => { raw += d; }).on('end', () => {
      const b = JSON.parse(raw), r = answer(b, asked.push({ body: b, headers: req.headers }));
      if (r === 'hang') return;
      const send = (status: number, x: object) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(x)); };
      if ('status' in r) return send(r.status, { type: 'error', error: { type: 'x', message: 'no' } });
      const text = 'stop' in r ? '' : JSON.stringify({ mood: 'calm', tone: null, serious: false, ...r });
      send(200, { id: 'msg_1', type: 'message', role: 'assistant', model: b.model, content: [{ type: 'text', text }], stop_reason: 'stop' in r ? r.stop : 'end_turn', stop_sequence: null, usage: { input_tokens: 900, cache_read_input_tokens: 5000, cache_creation_input_tokens: 0, output_tokens: 400 } });
    });
  });
  await new Promise<void>(ok => server.listen(0, '127.0.0.1', ok));
  return { asked, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => { server.closeAllConnections(); server.close(); } };
}
