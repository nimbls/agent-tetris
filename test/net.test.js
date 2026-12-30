// Тесты src/net.js — клиент сетевого ПвП (spec: docs/spec.md «Сетевой ПвП»).
// Чистая часть: roomSocketUrl, createRoomId, parseMessage, serializeMessage,
// rngPieceProvider. Класс NetClient — с подставным транспортом (fake socket:
// {send,close,onopen,onmessage,onclose,onerror}), без настоящего WebSocket.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NET_FINISH_TEXT, netFinishText,
  roomSocketUrl, createRoomId, parseMessage, serializeMessage, rngPieceProvider,
  NetClient, STATE_INTERVAL_MS, NET_ERROR_TEXT, CLIENT_ROOM_ID_RE,
} from '../src/net.js';
import { mulberry32 } from '../src/rng.js';

const WORKER = 'https://agent-tetris.belkingutalin.workers.dev';

// --- roomSocketUrl -----------------------------------------------------------

test('net: roomSocketUrl — wss://<WORKER>/room/<id>, без двойных слэшей', () => {
  assert.equal(roomSocketUrl('Ab9d2Xq1', WORKER), 'wss://agent-tetris.belkingutalin.workers.dev/room/Ab9d2Xq1');
  assert.equal(roomSocketUrl('Ab9d2Xq1', 'wss://' + WORKER), 'wss://agent-tetris.belkingutalin.workers.dev/room/Ab9d2Xq1');
  assert.equal(roomSocketUrl('Ab9d2Xq1', WORKER + '/'), 'wss://agent-tetris.belkingutalin.workers.dev/room/Ab9d2Xq1');
});

test('net: roomSocketUrl — кодирует id комнаты', () => {
  assert.equal(roomSocketUrl('a b', WORKER), 'wss://agent-tetris.belkingutalin.workers.dev/room/a%20b');
});

// --- createRoomId ------------------------------------------------------------

test('net: createRoomId — ровно 8 символов A-Za-z0-9', () => {
  const rng = mulberry32(1);
  for (let i = 0; i < 200; i++) {
    const id = createRoomId(rng);
    assert.equal(id.length, 8);
    assert.ok(CLIENT_ROOM_ID_RE.test(id), id);
  }
});

test('net: createRoomId — детерминированный rng даёт одинаковые id', () => {
  const a = createRoomId(mulberry32(7));
  const b = createRoomId(mulberry32(7));
  assert.equal(a, b);
  assert.notEqual(a, createRoomId(mulberry32(8)));
});

test('net: createRoomId — разные seed дают разные id (потоки не совпадают)', () => {
  const ids = new Set();
  for (let i = 0; i < 50; i++) ids.add(createRoomId(mulberry32(i)));
  assert.ok(ids.size > 40); // коллизий почти нет на 50 попытках
});

// --- parseMessage / serializeMessage -----------------------------------------

test('net: parseMessage разбирает валидные сообщения с type', () => {
  assert.deepEqual(parseMessage('{"type":"joined","you":0,"size":5,"dim":2}'), { ok: true, msg: { type: 'joined', you: 0, size: 5, dim: 2 } });
  assert.deepEqual(parseMessage({ type: 'start', seed: 42 }), { ok: true, msg: { type: 'start', seed: 42 } });
});

test('net: parseMessage — битый JSON / не объект / нет type -> bad_message', () => {
  assert.deepEqual(parseMessage('not json{'), { ok: false, reason: 'bad_message' });
  assert.deepEqual(parseMessage('null'), { ok: false, reason: 'bad_message' });
  assert.deepEqual(parseMessage('42'), { ok: false, reason: 'bad_message' });
  assert.deepEqual(parseMessage('{"a":1}'), { ok: false, reason: 'bad_message' });
  assert.deepEqual(parseMessage('{"type":""}'), { ok: false, reason: 'bad_message' });
  assert.deepEqual(parseMessage('{"type":1}'), { ok: false, reason: 'bad_message' });
  assert.deepEqual(parseMessage('[{"type":"x"}]'), { ok: false, reason: 'bad_message' });
});

test('net: serializeMessage -> parseMessage — круговорот', () => {
  const msg = { type: 'state', grid: ['0,0,0', '1,0,0'], score: 3, lines: 1 };
  assert.deepEqual(parseMessage(serializeMessage(msg)), { ok: true, msg });
});

// --- rngPieceProvider --------------------------------------------------------

test('net: rngPieceProvider — одинаковый seed даёт одинаковые фигуры', () => {
  const a = rngPieceProvider(42, 4, 2);
  const b = rngPieceProvider(42, 4, 2);
  const seqA = [], seqB = [];
  for (let i = 0; i < 30; i++) { seqA.push(JSON.stringify(a())); seqB.push(JSON.stringify(b())); }
  assert.deepEqual(seqA, seqB);
});

test('net: rngPieceProvider — разные seed дают разные потоки', () => {
  const a = rngPieceProvider(1, 4, 2);
  const b = rngPieceProvider(2, 4, 2);
  let same = 0;
  for (let i = 0; i < 30; i++) if (JSON.stringify(a()) === JSON.stringify(b())) same++;
  assert.ok(same < 30);
});

test('net: rngPieceProvider — не мутирует возвращённые клетки (копии)', () => {
  const p = rngPieceProvider(5, 4, 2);
  const f = p();
  f[0][0] = 99;
  const f2 = p();
  assert.notEqual(f2[0][0], 99); // поток не затёрт мутацией вызывающего
});

// --- NetClient: транспорт-фейк -----------------------------------------------

function fakeSocket() {
  return {
    sends: [],
    send: function (msg) { this.sends.push(msg); },
    close: function () { this.closed = true; },
    onopen: null, onmessage: null, onclose: null, onerror: null,
    closed: false,
  };
}

function clientWithFake(opts = {}) {
  const socket = fakeSocket();
  const calls = {};
  const handlers = {};
  ['joined', 'start', 'opponent', 'garbage', 'result', 'error', 'close', 'open'].forEach((h) => {
    handlers[h] = (msg) => { (calls[h] = calls[h] || []).push(msg); };
  });
  const c = new NetClient({
    roomId: 'Ab9d2Xq1', workerUrl: WORKER, name: 'giga', size: 5, dim: 2,
    socket, handlers, ...opts,
  });
  return { c, socket, calls };
}

function stateMsgs(log) {
  return log.map((m) => JSON.parse(m)).filter((m) => m.type === 'state');
}

test('net: connect вызывает onopen -> отправляется join {name,size,dim}', () => {
  const { c, socket, calls } = clientWithFake();
  assert.equal(c.connect(), true);
  assert.ok(socket.onopen);
  socket.onopen();
  assert.deepEqual(socket.sends.map((m) => JSON.parse(m)), [{ type: 'join', name: 'giga', size: 5, dim: 2 }]);
  assert.equal(c.connected, true);
  assert.deepEqual(calls.open, [undefined]);
});

test('net: connect с конструктором, бросающим исключение (Worker недоступен) — не падает', () => {
  const calls = {};
  const handlers = { error: (m) => { (calls.error = calls.error || []).push(m); } };
  const c = new NetClient({ roomId: 'Ab9d2Xq1', workerUrl: WORKER, name: 'giga', size: 5, dim: 2, handlers });
  // В Node 22+ глобальный WebSocket есть (конструктор не бросает), в Node 18 —
  // нет; чтобы тест был детерминированным на CI, подменяем глобальный WebSocket
  // классом, конструктор которого бросает, и возвращаем прежнее значение.
  const savedWebSocket = globalThis.WebSocket;
  globalThis.WebSocket = class {
    constructor() { throw new Error('worker unavailable'); }
  };
  try {
    let threw = false;
    try { c.connect(); } catch (e) { threw = true; }
    assert.equal(threw, false);
    assert.ok(calls.error.length >= 1 || c.ended);
  } finally {
    globalThis.WebSocket = savedWebSocket;
  }
});

test('net: sendState — не чаще 5 раз/с (200 мс), force — немедленно', () => {
  const { c, socket } = clientWithFake();
  c.connect(); socket.onopen();
  const now = 100000;
  c.sendState(['0,0,0'], 1, 0, false, now);      // отправлен (первый)
  c.sendState(['0,0,0'], 2, 0, false, now + 10); // отложен
  c.sendState(['0,0,0'], 3, 0, false, now + 20); // отложен (перезаписан)
  assert.equal(stateMsgs(socket.sends).length, 1);
  c.sendState(['1,1,0'], 9, 0, true, now + 30);  // force — немедленно
  const msgs = stateMsgs(socket.sends);
  assert.equal(msgs.length, 2);
  assert.deepEqual(msgs[0], { type: 'state', grid: ['0,0,0'], score: 1, lines: 0 });
  assert.deepEqual(msgs[1], { type: 'state', grid: ['1,1,0'], score: 9, lines: 0 });
});

test('net: sendState — по истечении интервала снова отправляется', () => {
  const { c, socket } = clientWithFake();
  c.connect(); socket.onopen();
  c.sendState(['0,0,0'], 1, 0, false, 100000);
  c.sendState(['0,0,0'], 2, 0, false, 100000 + STATE_INTERVAL_MS);
  assert.equal(stateMsgs(socket.sends).length, 2);
});

test('net: tick сбрасывает state по интервалу (5 раз/с)', () => {
  const { c, socket } = clientWithFake();
  c.connect(); socket.onopen();
  c.stateProvider = () => ({ grid: ['0,0,0'], score: 5, lines: 1 });
  c.tick(100000);                       // отправлен
  c.tick(100000 + 10);                  // рано — не отправляется
  assert.equal(stateMsgs(socket.sends).length, 1);
  c.tick(100000 + STATE_INTERVAL_MS);   // пора — отправлен
  assert.equal(stateMsgs(socket.sends).length, 2);
});

test('net: tick не шлёт после end (result/close) и без соединения', () => {
  const { c, socket } = clientWithFake();
  c.connect(); socket.onopen();
  c.stateProvider = () => ({ grid: [], score: 0, lines: 0 });
  c.ended = true;
  c.tick(100000);
  assert.equal(stateMsgs(socket.sends).length, 0);
  c.ended = false;
  c.connected = false;
  c.tick(100000);
  assert.equal(stateMsgs(socket.sends).length, 0);
});

test('net: маршрутизация входящих — joined/start/opponent/garbage/result', () => {
  const { c, socket, calls } = clientWithFake();
  c.connect(); socket.onopen();
  socket.onmessage({ data: JSON.stringify({ type: 'joined', you: 1, size: 6, dim: 3 }) });
  socket.onmessage({ data: JSON.stringify({ type: 'start', seed: 4242 }) });
  socket.onmessage({ data: JSON.stringify({ type: 'opponent', grid: ['0,0,0'], score: 7, lines: 2 }) });
  socket.onmessage({ data: JSON.stringify({ type: 'garbage', n: 3 }) });
  socket.onmessage({ data: JSON.stringify({ type: 'result', winner: 0 }) });
  assert.deepEqual(calls.joined, [{ type: 'joined', you: 1, size: 6, dim: 3 }]);
  assert.equal(c.you, 1);
  assert.equal(c.matchSize, 6);
  assert.equal(c.matchDim, 3);
  assert.deepEqual(calls.start, [{ type: 'start', seed: 4242 }]);
  assert.equal(c.seed, 4242);
  assert.deepEqual(calls.opponent, [{ type: 'opponent', grid: ['0,0,0'], score: 7, lines: 2 }]);
  assert.deepEqual(c.opponent, { grid: ['0,0,0'], score: 7, lines: 2 });
  assert.deepEqual(calls.garbage, [{ type: 'garbage', n: 3 }]);
  assert.deepEqual(calls.result, [{ type: 'result', winner: 0 }]);
  assert.equal(c.ended, true);
});

test('net: error -> handlers.error, ended не выставляется', () => {
  const { c, socket, calls } = clientWithFake();
  c.connect(); socket.onopen();
  socket.onmessage({ data: JSON.stringify({ type: 'error', reason: 'room_full' }) });
  assert.deepEqual(calls.error, [{ type: 'error', reason: 'room_full' }]);
  assert.equal(c.ended, false);
});

test('net: неизвестный type -> handlers.error bad_message', () => {
  const { c, socket, calls } = clientWithFake();
  c.connect(); socket.onopen();
  socket.onmessage({ data: JSON.stringify({ type: 'wtf' }) });
  assert.deepEqual(calls.error, [{ type: 'error', reason: 'bad_message' }]);
});

test('net: битое входящее сообщение -> handlers.error bad_message, без исключения', () => {
  const { c, socket, calls } = clientWithFake();
  c.connect(); socket.onopen();
  let threw = false;
  try {
    socket.onmessage({ data: '<<<garbage>>>' });
    socket.onmessage({ data: null });
  } catch (e) { threw = true; }
  assert.equal(threw, false);
  assert.deepEqual(calls.error, [{ type: 'error', reason: 'bad_message' }, { type: 'error', reason: 'bad_message' }]);
});

test('net: sendCleared/sendOver сериализуют тип протокола', () => {
  const { c, socket } = clientWithFake();
  c.connect(); socket.onopen();
  assert.equal(c.sendCleared(3), true);
  assert.equal(c.sendOver(), true);
  const msgs = socket.sends.map((m) => JSON.parse(m));
  assert.deepEqual(msgs[msgs.length - 2], { type: 'cleared', n: 3 });
  assert.deepEqual(msgs[msgs.length - 1], { type: 'over' });
});

test('net: send* при закрытом/отсутствующем сокете не бросают', () => {
  const c = new NetClient({ roomId: 'Ab9d2Xq1', workerUrl: WORKER, name: 'giga', size: 5, dim: 2 });
  let threw = false;
  try { c.sendState([], 0, 0); c.sendCleared(2); c.sendOver(); c.disconnect(); } catch (e) { threw = true; }
  assert.equal(threw, false);
});

test('net: close -> handlers.close, connected=false, ended=true, переподключения нет', () => {
  const { c, socket, calls } = clientWithFake();
  c.connect(); socket.onopen();
  socket.onclose({ code: 1008, reason: 'room_full' });
  assert.equal(c.connected, false);
  assert.equal(c.ended, true);
  assert.equal(c.socket, null);
  assert.deepEqual(calls.close, [{ code: 1008, reason: 'room_full' }]);
  // после close новые send/tick не шлют (переподключения нет)
  c.sendState([], 0, 0, true, 100000);
  assert.equal(socket.sends.length, 1); // только join
});

test('net: disconnect закрывает транспорт и не переподключается', () => {
  const { c, socket } = clientWithFake();
  c.connect(); socket.onopen();
  c.disconnect();
  assert.equal(socket.closed, true);
  assert.equal(c.socket, null);
  assert.equal(c.ended, true);
});

test('net: connect без глобального WebSocket (недоступный Worker) — не падает, handlers.error', () => {
  const calls = {};
  const handlers = { error: (m) => { (calls.error = calls.error || []).push(m); } };
  const c = new NetClient({ roomId: 'Ab9d2Xq1', workerUrl: WORKER, name: 'giga', size: 5, dim: 2, handlers });
  const saved = globalThis.WebSocket;
  delete globalThis.WebSocket;
  try {
    let threw = false;
    try { c.connect(); } catch (e) { threw = true; }
    assert.equal(threw, false);
    assert.equal(c.ended, true);
    assert.ok(calls.error.length >= 1);
  } finally {
    globalThis.WebSocket = saved;
  }
});

test('net: tick шлёт state через stateProvider не чаще интервала', () => {
  const { c, socket } = clientWithFake();
  c.connect(); socket.onopen();
  let count = 0;
  c.stateProvider = () => ({ grid: ['0,0,0'], score: ++count, lines: 0 });
  c.tick(100000);                       // отправлен (count=1)
  c.tick(100000 + 10);                  // рано — не отправляется
  assert.equal(stateMsgs(socket.sends).length, 1);
  assert.equal(stateMsgs(socket.sends)[0].score, 1);
  c.tick(100000 + STATE_INTERVAL_MS);   // пора — отправлен (count=2)
  assert.equal(stateMsgs(socket.sends).length, 2);
  assert.equal(stateMsgs(socket.sends)[1].score, 2);
});

test('net: tick не шлёт после end и без stateProvider', () => {
  const { c, socket } = clientWithFake();
  c.connect(); socket.onopen();
  c.ended = true;
  c.tick(100000);
  assert.equal(stateMsgs(socket.sends).length, 0);
  c.ended = false;
  c.tick(100000);
  assert.equal(stateMsgs(socket.sends).length, 0);
});

test('net: NET_ERROR_TEXT — понятные тексты для room_full/bad_message/обрыва', () => {
  assert.ok(NET_ERROR_TEXT.room_full.includes('room_full'));
  assert.ok(NET_ERROR_TEXT.bad_message.includes('bad_message'));
  assert.ok(NET_ERROR_TEXT.close.includes('поражение'));
});

test('net: CLIENT_ROOM_ID_RE — 8 символов A-Za-z0-9; серверный формат шире', () => {
  assert.ok(CLIENT_ROOM_ID_RE.test('Ab9d2Xq1'));
  assert.ok(!CLIENT_ROOM_ID_RE.test('Ab9d2X'));   // 7
  assert.ok(!CLIENT_ROOM_ID_RE.test('Ab9d2Xq1!')); // 9 с мусором
  assert.ok(!CLIENT_ROOM_ID_RE.test('Ab_9d2Xq1')); // подчёркивание клиент не генерит
});

test('net: одна шкала времени — tick(now) и sendState(force, now) не смешиваются с Date.now', () => {
  const { c, socket } = clientWithFake();
  c.connect(); socket.onopen();
  let count = 0;
  c.stateProvider = () => ({ grid: ['0,0,0'], score: ++count, lines: 0 });
  c.tick(100000); // шкала rAF: отправлен state (count=1), lastStateAt=lastTickAt=100000
  assert.equal(stateMsgs(socket.sends).length, 1);
  c.sendState([], 9, 0, true); // force-снимок из onLock без now — та же шкала (lastTickAt), не Date.now
  assert.equal(stateMsgs(socket.sends).length, 2);
  assert.equal(c.lastStateAt, 100000); // force не увёл lastStateAt в чужую шкалу
  c.tick(100000 + 10); // рано — не отправляется
  assert.equal(stateMsgs(socket.sends).length, 2);
  c.tick(100000 + STATE_INTERVAL_MS); // пора — отправлен (count=2)
  assert.equal(stateMsgs(socket.sends).length, 3);
  assert.equal(stateMsgs(socket.sends)[2].score, 2);
});

test('net: sendState без шкалы от игрового цикла (lastTickAt пуст, now не передан) не шлёт и не падает', () => {
  const { c, socket } = clientWithFake();
  c.connect(); socket.onopen();
  assert.equal(c.sendState([], 0, 0, true), false);
  assert.equal(c.sendState([], 0, 0, false), false);
  assert.equal(socket.sends.length, 1); // только join, state не уходил
});

test('net: NET_FINISH_TEXT/netFinishText — победа, поражение, стакан, комната заполнена', () => {
  assert.ok(NET_FINISH_TEXT.win.includes('Победа'));
  assert.ok(NET_FINISH_TEXT.lose.includes('Поражение'));
  assert.ok(NET_FINISH_TEXT.over.includes('Стакан заполнен'));
  assert.ok(NET_FINISH_TEXT.room_full.includes('Комната заполнена'));
  assert.equal(netFinishText('win'), NET_FINISH_TEXT.win);
  assert.equal(netFinishText('lose'), NET_FINISH_TEXT.lose);
  assert.equal(netFinishText('room_full'), NET_FINISH_TEXT.room_full);
  assert.equal(netFinishText('нет такой причины'), NET_FINISH_TEXT.close); // запасной вариант
});
