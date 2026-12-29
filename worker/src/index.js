// Worker ПвП: GET /health → 200; WebSocket /room/<id> → Durable Object Room
// (одна комната матча = один объект). Протокол и правила — docs/spec.md.
// Заглушка: Room принимает соединение и отвечает error not_implemented.
// Логику комнаты пишут агенты в worker/src/room-logic.js (без cloudflare:*).
import { DurableObject } from 'cloudflare:workers';

const ROOM_RE = /^\/room\/([A-Za-z0-9_-]{1,64})$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') return new Response('ok');
    const m = url.pathname.match(ROOM_RE);
    if (!m) return new Response('not found', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('expected websocket', { status: 426 });
    }
    return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(request);
  },
};

export class Room extends DurableObject {
  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws) {
    ws.send(JSON.stringify({ type: 'error', reason: 'not_implemented' }));
  }

  async webSocketClose(ws, code, reason) {
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) ws.close(code, reason);
    else ws.close();
  }
}
