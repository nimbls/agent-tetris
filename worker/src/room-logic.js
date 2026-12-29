// Логика комнаты сетевого ПвП — чистые функции/класс БЕЗ cloudflare:*.
// Протокол: docs/spec.md «Сетевой ПвП», решение — docs/decisions/0001-pvp-cloudflare-worker.md.
// Worker-обёртка (WebSocket Hibernation API, serializeAttachment) — worker/src/index.js.
//
// Сообщения протокола (JSON, поле type):
//   клиент → сервер: join {name,size,dim} | state {grid,score,lines} |
//                    cleared {n} | over {}
//   сервер → клиент: joined {you,size,dim} | start {seed} | opponent {grid,score,lines} |
//                    garbage {n} | result {winner} | error {reason: room_full|bad_message}

export const ROOM_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

// Разрешённые Origin (чистая функция, без cloudflare:* — подменяется в тестах).
export function checkOrigin(origin) {
  if (origin === 'https://nimbls.github.io') return true;
  if (typeof origin === 'string' && /^http:\/\/localhost(:\d+)?$/.test(origin)) return true;
  return false;
}

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

export class RoomLogic {
  constructor(state = {}, opts = {}) {
    // rand: () => целое 0..2^32-1 — источник seed для `start`. Инжектируется в тестах.
    this.rand = opts.rand || (() => Math.floor(Math.random() * 4294967296));
    this.players = (state.players || []).map((p) => ({ ...p }));
    this.seed = state.seed ?? null;
    this.started = !!state.started;
    this.size = state.size ?? null;
    this.dim = state.dim ?? null;
  }

  snapshot() {
    return {
      players: this.players.map((p) => ({ ...p })),
      seed: this.seed,
      started: this.started,
      size: this.size,
      dim: this.dim,
    };
  }

  // Присоединение. Возвращает { you, out: [{to, msg}], error }.
  // to: 'you' (отправителю), 'all' (всем подключённым), 'rival' (сопернику).
  join(name, size, dim) {
    if (this.players.length >= 2) {
      return { error: 'room_full', out: [{ to: 'you', msg: { type: 'error', reason: 'room_full' } }] };
    }
    if (typeof name !== 'string' || name === '' || !isFiniteNumber(size) || !isFiniteNumber(dim)) {
      return { error: 'bad_message', out: [{ to: 'you', msg: { type: 'error', reason: 'bad_message' } }] };
    }
    const you = this.players.length;
    if (you === 0) {
      this.size = size;
      this.dim = dim;
    }
    this.players.push({ name, you, size, dim, connected: true });
    const out = [{ to: 'you', msg: { type: 'joined', you, size: this.size, dim: this.dim } }];
    if (this.players.length === 2 && !this.started) {
      this.seed = this.rand();
      this.started = true;
      out.push({ to: 'all', msg: { type: 'start', seed: this.seed } });
    }
    return { you, out };
  }

  // Сообщение от игрока `from` (индекс в this.players). Возвращает { out, error }.
  message(from, msg) {
    const rival = from === 0 ? 1 : 0;
    const hasRival = this.players.length === 2;
    if (msg === null || typeof msg !== 'object' || !('type' in msg)) {
      return { error: 'bad_message', out: [{ to: 'you', msg: { type: 'error', reason: 'bad_message' } }] };
    }
    switch (msg.type) {
      case 'state': {
        if (!hasRival) return { out: [] };
        return {
          out: [{ to: 'rival', msg: { type: 'opponent', grid: msg.grid, score: msg.score, lines: msg.lines } }],
        };
      }
      case 'cleared': {
        if (!hasRival) return { out: [] };
        const n = Number(msg.n);
        if (isFiniteNumber(msg.n) && n >= 2) {
          return { out: [{ to: 'rival', msg: { type: 'garbage', n: n - 1 } }] };
        }
        return { out: [] }; // n < 2 — мусор не шлётся
      }
      case 'over': {
        if (!hasRival) return { out: [] };
        return { out: [{ to: 'rival', msg: { type: 'result', winner: rival } }] };
      }
      default:
        return { error: 'bad_message', out: [{ to: 'you', msg: { type: 'error', reason: 'bad_message' } }] };
    }
  }

  // Отключение игрока `from`. Возвращает { out } (result сопернику).
  disconnect(from) {
    if (from >= 0 && from < this.players.length) this.players[from].connected = false;
    const rival = from === 0 ? 1 : 0;
    if (this.players.length === 2 && this.players[rival]) {
      return { out: [{ to: 'rival', msg: { type: 'result', winner: rival } }] };
    }
    return { out: [] };
  }
}
