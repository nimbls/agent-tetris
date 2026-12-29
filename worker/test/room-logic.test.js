// Тесты worker/src/room-logic.js — чистая логика комнаты ПвП (без cloudflare:*).
// Покрыты все типы сообщений протокола (docs/spec.md «Сетевой ПвП»):
// join/joined/start, state→opponent, cleared→garbage, over→result,
// отключение→result, третий игрок→error room_full, плохое сообщение→error
// bad_message, валидация id комнаты, чистая проверка Origin.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomLogic, checkOrigin, ROOM_ID_RE } from '../src/room-logic.js';
import fs from 'node:fs';
import path from 'node:path';

const FIXTURE = { name: 'giga', size: 5, dim: 2 };

// Детерминированный источник seed: возвращает заданные значения по очереди.
function fakeRand(values) {
  let i = 0;
  return () => values[i++ % values.length];
}

function room(opts) {
  return new RoomLogic({}, opts);
}

// --- join / joined / start ---------------------------------------------------

test('room: первый join задаёт size/dim и получает joined {you:0,size,dim}', () => {
  const r = room();
  const res = r.join('alice', 5, 2);
  assert.equal(res.you, 0);
  assert.deepEqual(res.out, [{ to: 'you', msg: { type: 'joined', you: 0, size: 5, dim: 2 } }]);
  assert.equal(r.started, false);
  assert.equal(r.seed, null);
});

test('room: второй join получает те же size/dim первого и оба получают start {seed}', () => {
  const r = room({ rand: fakeRand([4242]) });
  r.join('alice', 6, 3);
  const res = r.join('bob', 4, 2); // size/dim второго игнорируются — матч задан первым
  assert.equal(res.you, 1);
  assert.deepEqual(res.out[0], { to: 'you', msg: { type: 'joined', you: 1, size: 6, dim: 3 } });
  assert.deepEqual(res.out[1], { to: 'all', msg: { type: 'start', seed: 4242 } });
  assert.equal(r.size, 6);
  assert.equal(r.dim, 3);
  assert.equal(r.seed, 4242);
  assert.equal(r.started, true);
});

test('room: start приходит только когда оба в комнате (один игрок — start нет)', () => {
  const r = room({ rand: fakeRand([1]) });
  const res = r.join('alice', 5, 2);
  assert.ok(!res.out.some((d) => d.msg.type === 'start'));
  assert.equal(r.started, false);
});

test('room: третий игрок → error room_full, состояние комнаты не меняется', () => {
  const r = room({ rand: fakeRand([7]) });
  r.join('a', 5, 2);
  r.join('b', 5, 2);
  const before = r.snapshot();
  const res = r.join('c', 5, 2);
  assert.equal(res.error, 'room_full');
  assert.deepEqual(res.out, [{ to: 'you', msg: { type: 'error', reason: 'room_full' } }]);
  assert.deepEqual(r.snapshot(), before);
});

test('room: комната остаётся полной после отключения (разрыв = поражение, без пересоздания)', () => {
  const r = room({ rand: fakeRand([7]) });
  r.join('a', 5, 2);
  r.join('b', 5, 2);
  r.disconnect(0);
  const res = r.join('c', 5, 2);
  assert.equal(res.error, 'room_full');
});

test('room: join с плохими полями (нет имени, нечисловые size/dim) → bad_message', () => {
  const r = room();
  assert.equal(r.join('', 5, 2).error, 'bad_message');
  assert.equal(r.join('x', '5', 2).error, 'bad_message');
  assert.equal(r.join('x', 5, '2').error, 'bad_message');
  assert.equal(r.join('x', NaN, 2).error, 'bad_message');
  assert.equal(r.players.length, 0);
});

// --- state → opponent --------------------------------------------------------

test('room: state пересылается сопернику как opponent {grid,score,lines}', () => {
  const r = room();
  r.join('a', 5, 2);
  r.join('b', 5, 2);
  const res = r.message(0, { type: 'state', grid: [[1, 2]], score: 13, lines: 4 });
  assert.deepEqual(res.out, [{ to: 'rival', msg: { type: 'opponent', grid: [[1, 2]], score: 13, lines: 4 } }]);
});

test('room: state без соперника — ничего не шлёт', () => {
  const r = room();
  r.join('a', 5, 2);
  const res = r.message(0, { type: 'state', grid: [], score: 0, lines: 0 });
  assert.deepEqual(res.out, []);
});

// --- cleared → garbage -------------------------------------------------------

test('room: cleared n≥2 → garbage {n−1} сопернику (n=2→1, n=5→4)', () => {
  const r = room();
  r.join('a', 5, 2);
  r.join('b', 5, 2);
  assert.deepEqual(r.message(0, { type: 'cleared', n: 2 }).out, [{ to: 'rival', msg: { type: 'garbage', n: 1 } }]);
  assert.deepEqual(r.message(1, { type: 'cleared', n: 5 }).out, [{ to: 'rival', msg: { type: 'garbage', n: 4 } }]);
});

test('room: cleared n<2 (0/1) — мусор не шлётся', () => {
  const r = room();
  r.join('a', 5, 2);
  r.join('b', 5, 2);
  assert.deepEqual(r.message(0, { type: 'cleared', n: 0 }).out, []);
  assert.deepEqual(r.message(0, { type: 'cleared', n: 1 }).out, []);
});

test('room: cleared без соперника — ничего не шлёт', () => {
  const r = room();
  r.join('a', 5, 2);
  assert.deepEqual(r.message(0, { type: 'cleared', n: 3 }).out, []);
});

// --- over / отключение → result {winner} -------------------------------------

test('room: over от игрока 0 → result {winner:1} сопернику', () => {
  const r = room();
  r.join('a', 5, 2);
  r.join('b', 5, 2);
  assert.deepEqual(r.message(0, { type: 'over' }).out, [{ to: 'rival', msg: { type: 'result', winner: 1 } }]);
});

test('room: over от игрока 1 → result {winner:0} сопернику', () => {
  const r = room();
  r.join('a', 5, 2);
  r.join('b', 5, 2);
  assert.deepEqual(r.message(1, { type: 'over' }).out, [{ to: 'rival', msg: { type: 'result', winner: 0 } }]);
});

test('room: отключение игрока 0 → result {winner:1} сопернику (и флаг connected=false)', () => {
  const r = room();
  r.join('a', 5, 2);
  r.join('b', 5, 2);
  const res = r.disconnect(0);
  assert.deepEqual(res.out, [{ to: 'rival', msg: { type: 'result', winner: 1 } }]);
  assert.equal(r.players[0].connected, false);
  assert.equal(r.players[1].connected, true);
});

test('room: отключение при одном игроке — result не шлётся', () => {
  const r = room();
  r.join('a', 5, 2);
  assert.deepEqual(r.disconnect(0).out, []);
});

// --- плохое сообщение → error bad_message ------------------------------------

test('room: сообщение без type / не объект / null → error bad_message отправителю', () => {
  const r = room();
  r.join('a', 5, 2);
  r.join('b', 5, 2);
  for (const bad of [{}, { grid: [] }, null, 'string', 42, [1, 2], { type: 'unknown' }]) {
    const res = r.message(0, bad);
    assert.equal(res.error, 'bad_message', `bad_message для ${JSON.stringify(bad)}`);
    assert.deepEqual(res.out, [{ to: 'you', msg: { type: 'error', reason: 'bad_message' } }]);
  }
});

// --- id комнаты --------------------------------------------------------------

test('room: ROOM_ID_RE — валидные id (8 символов, 64, _ и -), невалидные (65, пробел, /, пусто, юникод)', () => {
  assert.ok(ROOM_ID_RE.test('Ab9_0-12'));        // 8 символов, как создаёт клиент
  assert.ok(ROOM_ID_RE.test('a'.repeat(64)));    // максимум
  assert.ok(ROOM_ID_RE.test('A_B-C.9'.replace(/\./g, '_'))); // только допустимые буквы
  assert.ok(!ROOM_ID_RE.test('a'.repeat(65)));   // длиннее 64
  assert.ok(!ROOM_ID_RE.test('a b'));            // пробел
  assert.ok(!ROOM_ID_RE.test('a/b'));            // слэш
  assert.ok(!ROOM_ID_RE.test(''));               // пусто
  assert.ok(!ROOM_ID_RE.test('комната'));        // юникод
  assert.ok(!ROOM_ID_RE.test('a@'));             // спецсимвол
});

// --- Origin (чистая функция) -------------------------------------------------

test('room: checkOrigin — разрешены https://nimbls.github.io и http://localhost:*', () => {
  assert.equal(checkOrigin('https://nimbls.github.io'), true);
  assert.equal(checkOrigin('http://localhost:8080'), true);
  assert.equal(checkOrigin('http://localhost:3000'), true);
  assert.equal(checkOrigin('http://localhost'), true);
  assert.equal(checkOrigin('http://localhost:1'), true);
});

test('room: checkOrigin — прочие origin запрещены (403)', () => {
  assert.equal(checkOrigin('https://evil.example'), false);
  assert.equal(checkOrigin('https://localhost:8080'), false); // только http://localhost
  assert.equal(checkOrigin('http://127.0.0.1:8080'), false);
  assert.equal(checkOrigin('http://nimbls.github.io'), false);
  assert.equal(checkOrigin('https://nimbls.github.io.evil.com'), false);
  assert.equal(checkOrigin(null), false);
  assert.equal(checkOrigin(undefined), false);
  assert.equal(checkOrigin(''), false);
});

// --- модуль без cloudflare:* (требование задачи и ADR-0001) ------------------

test('room: room-logic.js не импортирует cloudflare:* (требование задачи и ADR-0001)', () => {
  const src = fs.readFileSync(new URL('../src/room-logic.js', import.meta.url), 'utf8');
  assert.ok(!src.match(/import .*from 'cloudflare:/), 'room-logic.js не должен импортировать cloudflare:*');
});

// --- статическая проверка обёртки worker/src/index.js ------------------------

test('room: index.js подключает room-logic (checkOrigin в маршруте, ROOM_ID_RE, Hibernation API)', () => {
  const src = fs.readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
  assert.ok(src.includes("from './room-logic.js'"), 'index.js импортирует room-logic.js');
  assert.ok(src.includes('checkOrigin'), 'Origin проверяется чистой функцией checkOrigin');
  assert.ok(src.includes('ROOM_ID_RE'), 'id комнаты валидируется ROOM_ID_RE');
  assert.ok(src.includes('acceptWebSocket'), 'используется ctx.acceptWebSocket (Hibernation API)');
  assert.ok(src.includes('serializeAttachment'), 'состояние комнаты живёт в ws.serializeAttachment');
  assert.ok(src.includes('webSocketMessage') && src.includes('webSocketClose'), 'обработчики webSocketMessage/webSocketClose');
  assert.ok(src.includes("status: 403"), 'неверный Origin → 403 в маршруте');
  assert.ok(!src.includes("from 'cloudflare:workers'") || (src.match(/from 'cloudflare:workers'/g) || []).length === 1, 'cloudflare:workers импортируется один раз (только DurableObject)');
});

// --- snapshot не мутирует прошлое состояние ----------------------------------

test('room: snapshot возвращает копию (изменение возвращённого объекта не трогает комнату)', () => {
  const r = room({ rand: fakeRand([99]) });
  r.join('a', 5, 2);
  r.join('b', 5, 2);
  const snap = r.snapshot();
  snap.players[0].name = 'hacked';
  snap.seed = 0;
  assert.equal(r.players[0].name, 'a');
  assert.equal(r.seed, 99);
});
