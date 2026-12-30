// Клиент сетевого ПвП (spec: docs/spec.md «Сетевой ПвП», решение
// docs/decisions/0001-pvp-cloudflare-worker.md). WebSocket wss://<WORKER>/room/<id>,
// протокол — JSON-сообщения с полем type (тот же формат, что worker/src/room-logic.js).
//
// Чистая часть (тестируется): roomSocketUrl, createRoomId, parseMessage,
// serializeMessage, rngPieceProvider. Состояние комнаты — класс NetClient:
// принимает транспорт (для тестов — объект {send,close,onopen,onmessage,onclose,
// onerror}; в браузере — настоящий WebSocket), троттлинг state (не чаще 5 раз/с,
// немедленно после фиксации фигуры), маршрутизация входящих сообщений в
// обработчики, разрыв = поражение без переподключения, ошибки не бросают
// исключений (недоступный Worker -> сообщение, игра не падает).

import { WORKER_URL } from './config.js';
import { mulberry32, nextInt } from './rng.js';
import { pickRandom } from './polyomino.js';

// Формат id комнаты, создаваемой клиентом: ровно 8 символов A-Za-z0-9
// (spec: «Сетевой ПвП»; сервер принимает шире — A-Za-z0-9_- 1..64).
export const CLIENT_ROOM_ID_RE = /^[A-Za-z0-9]{8}$/;

// Убрать схему и хвостовые слэши из адреса Worker'а (без regex-escape).
function stripBase(workerUrl) {
  let u = String(workerUrl || '');
  for (;;) {
    if (u.startsWith('wss://')) { u = u.slice(6); continue; }
    if (u.startsWith('https://')) { u = u.slice(8); continue; }
    if (u.startsWith('ws://')) { u = u.slice(5); continue; }
    if (u.startsWith('http://')) { u = u.slice(7); continue; }
    break;
  }
  while (u.endsWith('/')) u = u.slice(0, -1);
  return u;
}

// Адрес сокета комнаты (чистая функция).
export function roomSocketUrl(roomId, workerUrl = WORKER_URL) {
  return 'wss://' + stripBase(workerUrl) + '/room/' + encodeURIComponent(roomId);
}

// Создать id комнаты из 8 символов A-Za-z0-9 (rng — для тестов; по умолчанию
// Math.random, не мутируется). Символы: 0-9, A-Z, a-z (62).
export function createRoomId(rng = Math.random) {
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  let out = '';
  for (let i = 0; i < 8; i++) out += chars[nextInt(rng, chars.length)];
  return out;
}

// Разбор входящего сообщения. Всё, что не объект со строковым type, — локально
// ошибка bad_message (сервер так и классифицирует; клиент не падает).
export function parseMessage(raw) {
  let parsed;
  try {
    parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (e) {
    return { ok: false, reason: 'bad_message' };
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed) ||
      typeof parsed.type !== 'string' || parsed.type === '') {
    return { ok: false, reason: 'bad_message' };
  }
  return { ok: true, msg: parsed };
}

// Сериализация исходящего сообщения (чистая).
export function serializeMessage(msg) {
  return JSON.stringify(msg);
}

// Общий поток фигур от seed (как Versus.makeProvider, но чистая функция):
// оба клиента строят провайдера от одного seed -> k-я выданная фигура совпадает.
export function rngPieceProvider(seed, size, dim) {
  const rng = mulberry32(seed);
  const stream = [];
  let idx = 0;
  return function next() {
    if (idx >= stream.length) stream.push(pickRandom(size, dim, rng));
    return stream[idx++].map((c) => [...c]);
  };
}

// Интервал state: не чаще 5 раз в секунду (200 мс).
export const STATE_INTERVAL_MS = 200;

// Понятные тексты ошибок для пользователя (spec: «понятное сообщение»).
export const NET_ERROR_TEXT = {
  room_full: 'Комната заполнена — в ней уже двое (room_full).',
  bad_message: 'Некорректное сообщение от сервера (bad_message).',
  socket_error: 'Сетевая ошибка — соединение с комнатой потеряно.',
  close: 'Соединение с комнатой разорвано — поражение (переподключения нет).',
};

// Финальные сообщения сетевого матча (spec: «Победа!»/«Поражение»/«Комната
// заполнена»). kind: 'win' | 'lose' | 'over' (стакан заполнен) | 'room_full' |
// 'bad_message' | 'socket_error' | 'close' (обрыв без явной причины).
export const NET_FINISH_TEXT = {
  win: 'Победа! Вы выиграли сетевой матч.',
  lose: 'Поражение — соперник выиграл.',
  over: 'Стакан заполнен. R — заново от того же seed.',
  room_full: 'Комната заполнена — в ней уже двое (room_full).',
  bad_message: 'Некорректное сообщение от сервера (bad_message).',
  socket_error: 'Сетевая ошибка — соединение с комнатой потеряно.',
  close: 'Соединение с комнатой разорвано — поражение (переподключения нет).',
};

// Чистый выбор финального сообщения по причине завершения (одна точка
// правды для result/error/close и перерисовки render при gameOver).
export function netFinishText(kind) {
  return NET_FINISH_TEXT[kind] || NET_FINISH_TEXT.close;
}

export class NetClient {
  constructor({ roomId, workerUrl = WORKER_URL, name = 'player', size, dim, socket = null, handlers = {}, stateProvider = null } = {}) {
    this.roomId = roomId;
    this.workerUrl = workerUrl;
    this.name = name;
    this.size = size;
    this.dim = dim;
    this.socket = socket;            // null | {send,close,onopen,onmessage,onclose,onerror}
    this.handlers = handlers;        // joined/start/opponent/garbage/result/error/close/open
    this.stateProvider = stateProvider; // () => ({grid,score,lines}) для периодического state
    this.connected = false;
    this.joined = false;
    this.you = null;                 // 0 | 1 из joined
    this.seed = null;                // из start
    this.matchSize = size;           // из joined (матч задаёт первый игрок)
    this.matchDim = dim;
    this.opponent = { grid: null, score: 0, lines: 0 };
    this.lastStateAt = -Infinity;    // время последней отправки state (мс, шкала rAF из tick)
    this.lastTickAt = null;          // последнее время, переданное tick (шкала игрового цикла)
    this.pendingState = null;        // последний отложенный снимок
    this.ended = false;              // result/close — комната закрыта, тики не шлют
  }

  // Подключиться (или прикрепить уже созданный транспорт). Возвращает true при
  // успехе; любая ошибка (в т.ч. недоступный Worker: конструктор WebSocket
  // бросил, onopen не вызван) не бросает исключение — уходит в error/close.
  connect(socket = null) {
    if (this.ended) return false;
    if (socket) this.socket = socket;
    if (this.socket) {
      this.socket.onopen = () => this.onOpen();
      this.socket.onmessage = (ev) => this.onMessage(ev);
      this.socket.onclose = (ev) => this.onClose(ev);
      this.socket.onerror = (ev) => this.onError(ev);
      return true;
    }
    try {
      const ws = new WebSocket(roomSocketUrl(this.roomId, this.workerUrl));
      ws.onopen = () => this.onOpen();
      ws.onmessage = (ev) => this.onMessage(ev);
      ws.onclose = (ev) => this.onClose(ev);
      ws.onerror = (ev) => this.onError(ev);
      this.socket = ws;
      return true;
    } catch (e) {
      this.ended = true;
      if (this.handlers.error) this.handlers.error({ type: 'error', reason: 'socket_error' });
      return false;
    }
  }

  onOpen() {
    this.connected = true;
    if (this.handlers.open) this.handlers.open();
    this.sendNow({ type: 'join', name: this.name, size: this.size, dim: this.dim });
  }

  sendNow(msg) {
    if (!this.socket || this.ended) return false;
    try {
      this.socket.send(serializeMessage(msg));
      return true;
    } catch (e) {
      return false; // обрыв/недоступность — не бросаем
    }
  }

  // Отправить state: force=true — немедленно (после фиксации фигуры),
  // иначе — не чаще STATE_INTERVAL_MS (лишний снимок копится в pendingState).
  // now — время из шкалы игрового цикла (rAF, main.js: frame → net.tick(now));
  // по умолчанию — последнее время, переданное tick. Две шкалы (Date.now()
  // против rAF) не смешиваются: без шкалы от игрового цикла снимок не шлётся.
  sendState(grid, score, lines, force = false, now = this.lastTickAt) {
    if (this.ended || !this.connected) return false;
    if (now === null || now === undefined) return false; // нет шкалы от игрового цикла
    if (force) {
      this.pendingState = null;
      this.lastStateAt = now;
      return this.sendNow({ type: 'state', grid, score, lines });
    }
    if (now - this.lastStateAt >= STATE_INTERVAL_MS) {
      this.pendingState = null;
      this.lastStateAt = now;
      return this.sendNow({ type: 'state', grid, score, lines });
    }
    this.pendingState = { grid, score, lines };
    return true;
  }

  // Тик игрового цикла: шлёт текущий снимок по интервалу (5 раз/с).
  // now — rAF-время из main.js:frame (единственная шкала времени снимка).
  tick(now = this.lastTickAt) {
    if (this.ended || !this.connected || !this.stateProvider) return false;
    if (now === null || now === undefined) return false;
    this.lastTickAt = now;
    if (now - this.lastStateAt >= STATE_INTERVAL_MS) {
      const s = this.stateProvider();
      return this.sendState(s.grid, s.score, s.lines, false, now);
    }
    return false;
  }

  sendCleared(n) {
    if (this.ended || !this.connected) return false;
    return this.sendNow({ type: 'cleared', n });
  }

  sendOver() {
    if (this.ended || !this.connected) return false;
    return this.sendNow({ type: 'over' });
  }

  // Разрыв по нашей инициативе: закрываем транспорт, переподключения нет.
  disconnect() {
    this.ended = true;
    const s = this.socket;
    this.socket = null;
    if (s && typeof s.close === 'function') {
      try { s.close(); } catch (e) { /* ignore */ }
    }
  }

  onMessage(ev) {
    const data = ev && ev.data !== undefined ? ev.data : ev;
    const res = parseMessage(data);
    if (!res.ok) {
      if (this.handlers.error) this.handlers.error({ type: 'error', reason: res.reason });
      return;
    }
    const msg = res.msg;
    switch (msg.type) {
      case 'joined':
        this.joined = true;
        this.you = msg.you;
        this.matchSize = msg.size;
        this.matchDim = msg.dim;
        if (this.handlers.joined) this.handlers.joined(msg);
        break;
      case 'start':
        this.seed = msg.seed;
        if (this.handlers.start) this.handlers.start(msg);
        break;
      case 'opponent':
        this.opponent = { grid: msg.grid, score: msg.score, lines: msg.lines };
        if (this.handlers.opponent) this.handlers.opponent(msg);
        break;
      case 'garbage':
        if (this.handlers.garbage) this.handlers.garbage(msg);
        break;
      case 'result':
        this.ended = true;
        if (this.handlers.result) this.handlers.result(msg);
        break;
      case 'error':
        if (this.handlers.error) this.handlers.error(msg);
        break;
      default:
        if (this.handlers.error) this.handlers.error({ type: 'error', reason: 'bad_message' });
    }
  }

  onClose(ev) {
    this.connected = false;
    this.ended = true;
    this.socket = null;
    if (this.handlers.close) this.handlers.close(ev || { code: 1006, reason: '' });
  }

  onError(ev) {
    if (this.handlers.error) this.handlers.error({ type: 'error', reason: 'socket_error' });
  }
}

export default { roomSocketUrl, createRoomId, parseMessage, serializeMessage, rngPieceProvider, NetClient, STATE_INTERVAL_MS, NET_ERROR_TEXT, NET_FINISH_TEXT, netFinishText, CLIENT_ROOM_ID_RE };
