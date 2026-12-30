// Игровой цикл одного игрока (соло). Без DOM: состояние, шаг по таймеру,
// управление. 2D — это dim=2 (стакан d=1), 3D — dim=3 (глубина d>1).
import { Board, spawn, hardDropDistance, rotatePiece, scoreFor } from './board.js';
import { pickRandom } from './polyomino.js';

const DEFAULTS = {
  size: 4, // 4 | 5 | 6 — клетки в фигуре (тетрис/пентис/гексис)
  dim: 2, // 2 | 3
  width: 10,
  height: 20,
  depth: 4, // при dim=3; при dim=2 используется d=1
  level: 1,
  gravityMs: 800, // мс на один шаг падения на level=1
  rng: Math.random,
};

export class Game {
  constructor(opts = {}) {
    const o = { ...DEFAULTS, ...opts };
    this.size = o.size;
    this.dim = o.dim;
    const d = o.dim === 3 ? Math.max(1, o.depth ?? 4, o.size) : 1;
    this.board = new Board(o.width, o.height, d);
    this.rng = o.rng;
    this.nextProvider = o.nextProvider || null; // общий источник фигур (PvP: один поток на двоих)
    this.baseGravityMs = o.gravityMs;
    this.score = 0;
    this.level = o.level;
    this.lines = 0;
    this.over = false;
    this.paused = false;
    this.gravityTimer = 0;
    this.garbageQueue = 0; // входящий мусор: применяется после фиксации фигуры
    this.onLock = o.onLock || null;   // колбэк после переноса фигуры в стакан
    this.onClear = o.onClear || null; // колбэк после очистки: число рядов/слоёв
    this.piece = null; // текущая фигура {cells,x,y,z} или null
    this.next = this.pickNext();
    this.spawn();
  }

  // Взять следующую фигуру: из провайдера (PvP, общий поток) или свой rng.
  pickNext() {
    if (this.nextProvider) return this.nextProvider();
    return pickRandom(this.size, this.dim, this.rng) || null;
  }

  // gameOver — флаг окончания игры (алиас для this.over по требованию API).
  get gameOver() {
    return this.over;
  }

  // Следующая фигура: взять this.next, сгенерировать новую next.
  spawn() {
    const cells = this.next;
    this.next = this.pickNext();
    if (!cells) {
      this.over = true;
      this.piece = null;
      return null;
    }
    const p = spawn(this.board, cells);
    if (this.board.collides(p)) {
      this.over = true;
      this.piece = null;
      return null;
    }
    this.piece = p;
    return p;
  }

  gravityMs() {
    // Каждый уровень ускоряет падение: шаг = base / level (минимум 60 мс).
    return Math.max(60, this.baseGravityMs / this.level);
  }

  // Шаг таймера dtMs миллисекунд. Возвращает true, пока игра жива.
  tick(dtMs) {
    if (this.over || this.paused) return !this.over;
    this.gravityTimer += dtMs;
    while (this.gravityTimer >= this.gravityMs() && !this.over) {
      this.gravityTimer -= this.gravityMs();
      this.softDrop();
    }
    return !this.over;
  }

  move(dx, dy, dz) {
    if (this.over || !this.piece) return false;
    const cand = { ...this.piece };
    cand.cells = this.piece.cells.map((c) => [...c]);
    cand.x = this.piece.x + dx;
    cand.y = this.piece.y + dy;
    cand.z = (this.piece.z || 0) + (dz || 0);
    // cx — абсолютный якорь поворота (D12): двигается вместе с фигурой,
    // иначе после сдвига/падения поворот вернёт фигуру к месту появления.
    cand.cx = this.piece.cx
      ? [this.piece.cx[0] + dx, this.piece.cx[1] + dy, (this.piece.cx[2] || 0) + (dz || 0)]
      : undefined;
    if (this.board.collides(cand)) return false;
    this.piece = cand;
    return true;
  }

  moveLeft() {
    return this.move(-1, 0, 0);
  }

  moveRight() {
    return this.move(1, 0, 0);
  }

  // Движение по глубине (z): «в экран» — dir < 0, «из экрана» — dir > 0.
  moveDepth(dir) {
    return this.move(0, 0, dir);
  }

  moveIn() {
    return this.moveDepth(-1);
  }

  moveOut() {
    return this.moveDepth(1);
  }

  // Падение на один шаг вниз (+y); при упоре — фиксация, очистка, очки, спавн.
  softDrop() {
    if (this.over || !this.piece) return false;
    if (this.move(0, 1, 0)) return true;
    return this.lockAndSpawn();
  }

  hardDrop() {
    if (this.over || !this.piece) return false;
    const d = hardDropDistance(this.board, this.piece);
    this.piece = {
      cells: this.piece.cells.map((c) => [...c]),
      x: this.piece.x,
      y: this.piece.y + d,
      z: this.piece.z || 0,
      // cx — абсолютный якорь поворота (D12): падение двигает его вместе с фигурой.
      cx: this.piece.cx ? [this.piece.cx[0], this.piece.cx[1] + d, this.piece.cx[2] || 0] : undefined,
    };
    return this.lockAndSpawn();
  }

  rotate(axis, dir) {
    if (this.over || !this.piece) return false;
    // 2D: поворот в плоскости на 90° (axis = число шагов). 3D: вокруг оси
    // axis ('x'|'y'|'z') на 90° по часовой при dir=1 (против — dir=-1).
    const ax = axis === undefined ? (this.dim === 3 ? 'y' : 1) : axis;
    const d = dir === undefined ? 1 : dir;
    const out = rotatePiece(this.piece, ax, d, this.board);
    // Поворот отменён (все варианты wall-kick ведут в пересечение) либо
    // тривиален (позиция не изменилась): состояние не менялось — сообщаем false.
    const same =
      out.cells.length === this.piece.cells.length &&
      out.cells.every((c, i) => {
        const p = this.piece.cells[i];
        return c[0] === p[0] && c[1] === p[1] && (c[2] ?? 0) === (p[2] ?? 0);
      }) &&
      out.x === this.piece.x && out.y === this.piece.y && (out.z || 0) === (this.piece.z || 0);
    if (same) return false;
    if (this.board.collides(out)) return false;
    this.piece = out;
    return true;
  }

  // Поворот вокруг одной из трёх осей отдельными клавишами (3D-управление).
  rotate3(axis, dir) {
    return this.rotate(axis, dir);
  }

  lockAndSpawn() {
    if (!this.piece) return false;
    this.board.lock(this.piece);
    if (this.garbageQueue > 0) {
      const n = this.garbageQueue;
      this.garbageQueue = 0;
      if (this.board.addGarbage(n, this.rng)) this.over = true;
    }
    const cleared = this.board.clearFull();
    if (cleared > 0) {
      this.lines += cleared;
      this.score += scoreFor(cleared, this.level);
      this.level = 1 + Math.floor(this.lines / 10);
      if (this.onClear) this.onClear(cleared);
    }
    // Снимок состояния (сетевой onLock) — ПОСЛЕ очистки рядов и обновления
    // score/lines: соперник получает стакан без полных рядов и актуальный счёт.
    if (this.onLock) this.onLock(this.piece);
    this.piece = null;
    this.spawn();
    return true;
  }

  pause() {
    this.paused = !this.paused;
    return this.paused;
  }

  // Поставить n рядов/слоёв мусора в очередь входящего мусора.
  // Применяется в lockAndSpawn после фиксации фигуры (не мгновенно).
  queueGarbage(n) {
    if (n > 0) this.garbageQueue += n;
    return this.garbageQueue;
  }

  restart() {
    const d = this.dim === 3 ? this.board.d : 1;
    this.board = new Board(this.board.w, this.board.h, d);
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.over = false;
    this.paused = false;
    this.gravityTimer = 0;
    this.next = this.pickNext();
    this.spawn();
  }
}

// rotatePiece берётся из board.js (импорт наверху).
