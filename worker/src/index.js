// Worker ПвП: GET /health → 200; WebSocket /room/<id> → Durable Object Room
// (одна комната матча = один объект). Протокол и правила — docs/spec.md
// «Сетевой ПвП», решение — docs/decisions/0001-pvp-cloudflare-worker.md.
//
// Логика комнаты — чистый модуль worker/src/room-logic.js (без cloudflare:*,
// тестируется node --test). Здесь — тонкая обёртка: WebSocket Hibernation API
// (ctx.acceptWebSocket, webSocketMessage, webSocketClose), состояние комнаты
// после пробуждения живёт в ws.serializeAttachment, проверка Origin — в маршруте.
import { DurableObject } from 'cloudflare:workers';
import { RoomLogic, checkOrigin, ROOM_ID_RE } from './room-logic.js';

const ROOM_PREFIX = /^\/room\//;

function emptyState() {
  return { players: [], seed: null, started: false, size: null, dim: null };
}

// Снимок комнаты из вложения ws (после пробуждения состояние только там).
function attachmentRoom(ws) {
  try {
    const a = ws.deserializeAttachment && ws.deserializeAttachment();
    if (a && a.room) return a.room;
  } catch (e) { /* пустой снимок */ }
  return emptyState();
}

// Самое полное состояние среди всех подключений комнаты (состояние одно на
// комнату; у нового ws вложение пустое — берём снимок у существующего).
function mergeRoom(wsList) {
  let best = emptyState();
  for (const ws of wsList) {
    const r = attachmentRoom(ws);
    if (r.players.length > best.players.length || (r.players.length === best.players.length && r.seed !== null && best.seed === null)) {
      best = r;
    }
  }
  return best;
}

// Найти ws по индексу игрока (для доставки «rival»/«you»).
function wsByYou(wsList, you) {
  return wsList.find((ws) => {
    try { return (ws.deserializeAttachment && ws.deserializeAttachment()?.you) === you; } catch (e) { return false; }
  }) || null;
}

function send(ws, msg) {
  try { ws.send(JSON.stringify(msg)); } catch (e) { /* соединение мертво — пропускаем */ }
}

function youOf(ws) {
  try { return ws.deserializeAttachment?.()?.you ?? null; } catch (e) { return null; }
}

function deliver(wsList, out, sender) {
  for (const d of out || []) {
    if (d.to === 'all') {
      for (const ws of wsList) send(ws, d.msg);
    } else if (d.to === 'you') {
      send(sender, d.msg);
    } else if (d.to === 'rival') {
      const you = youOf(sender);
      const rival = you === 0 ? wsByYou(wsList, 1) : wsByYou(wsList, 0);
      if (rival) send(rival, d.msg);
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') return new Response('ok');
    if (!ROOM_PREFIX.test(url.pathname)) return new Response('not found', { status: 404 });
    const roomId = url.pathname.slice('/room/'.length);
    if (!ROOM_ID_RE.test(roomId)) return new Response('not found', { status: 404 });
    // Проверка Origin — чистая функция checkOrigin (docs/spec.md «Сетевой ПвП»);
    // неверный Origin → 403 до создания WebSocket.
    if (!checkOrigin(request.headers.get('Origin'))) return new Response('forbidden', { status: 403 });
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('expected websocket', { status: 426 });
    }
    return env.ROOM.get(env.ROOM.idFromName(roomId)).fetch(request);
  },
};

export class Room extends DurableObject {
  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    server.serializeAttachment({ you: null, room: emptyState() });
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, data) {
    let msg;
    try {
      msg = typeof data === 'string' ? JSON.parse(data) : data;
    } catch (e) {
      send(ws, { type: 'error', reason: 'bad_message' });
      return;
    }
    const wsList = this.ctx.getWebSockets ? this.ctx.getWebSockets() : [ws];
    const room = new RoomLogic(mergeRoom(wsList));
    const attach = (ws.deserializeAttachment && ws.deserializeAttachment()) || { you: null, room: emptyState() };
    let res;
    if (attach.you === null || attach.you === undefined) {
      // Новое соединение: первое сообщение обязано быть join.
      if (!msg || typeof msg !== 'object' || msg.type !== 'join') {
        send(ws, { type: 'error', reason: 'bad_message' });
        return;
      }
      res = room.join(msg.name, msg.size, msg.dim);
      if (res.you !== undefined) attach.you = res.you;
    } else {
      res = room.message(attach.you, msg);
    }
    // Состояние комнаты — во вложение каждого ws (переживает hibernation).
    const snapshot = room.snapshot();
    const senderYou = res.you !== undefined ? res.you : youOf(ws);
    for (const s of wsList) {
      try {
        const a = (s.deserializeAttachment && s.deserializeAttachment()) || { you: null, room: emptyState() };
        s.serializeAttachment({ you: s === ws ? senderYou : a.you, room: snapshot });
      } catch (e) { /* ws уже закрыт */ }
    }
    deliver(wsList, res.out, ws);
    if (res.error === 'room_full') {
      try { ws.close(1008, 'room_full'); } catch (e) { /* уже закрыт */ }
    }
  }

  async webSocketClose(ws, code, reason) {
    const wsList = this.ctx.getWebSockets ? this.ctx.getWebSockets() : [ws];
    const room = new RoomLogic(mergeRoom(wsList));
    const attach = (ws.deserializeAttachment && ws.deserializeAttachment()) || { you: null, room: emptyState() };
    const you = attach.you;
    const res = you === null || you === undefined ? { out: [] } : room.disconnect(you);
    const snapshot = room.snapshot();
    for (const s of wsList) {
      try {
        const a = (s.deserializeAttachment && s.deserializeAttachment()) || { you: null, room: emptyState() };
        s.serializeAttachment({ you: a.you, room: snapshot });
      } catch (e) { /* ws уже закрыт */ }
    }
    deliver(wsList, res.out, ws);
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) ws.close(code, reason);
    else ws.close();
  }
}
