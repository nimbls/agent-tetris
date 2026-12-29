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
    const d = o.dim === 3 ? Math.max(1, o.depth) : 1;
    this.board = new Board(o.width, o.height, d);
    this.rng = o.rng;
    this.baseGravityMs = o.gravityMs;
    this.score = 0;
    this.level = o.level;
    this.lines = 0;
    this.over = false;
    this.paused = false;
    this.gravityTimer = 0;
    this.piece = null; // текущая фигура {cells,x,y,z} или null
    this.next = pickRandom(this.size, this.dim, this.rng) || null;
    this.spawn();
  }

  // gameOver — флаг окончания игры (алиас для this.over по требованию API).
  get gameOver() {
    return this.over;
  }

  // Следующая фигура: взять this.next, сгенерировать новую next.
  spawn() {
    const cells = this.next;
    this.next = pickRandom(this.size, this.dim, this.rng);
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
    };
    return this.lockAndSpawn();
  }

  rotate() {
    if (this.over || !this.piece) return false;
    // 2D: поворот в плоскости на 90° (axis = число шагов). 3D: вокруг оси y
    // (в плоскости xz — «тетрисное» вращение объёмной фигуры).
    const axis = this.dim === 3 ? 'y' : 1;
    const out = rotatePiece(this.piece, axis, 1, this.board);
    if (this.board.collides(out)) return false;
    this.piece = out;
    return true;
  }

  lockAndSpawn() {
    if (!this.piece) return false;
    this.board.lock(this.piece);
    const cleared = this.board.clearFull();
    if (cleared > 0) {
      this.lines += cleared;
      this.score += scoreFor(cleared, this.level);
      this.level = 1 + Math.floor(this.lines / 10);
    }
    this.piece = null;
    this.spawn();
    return true;
  }

  pause() {
    this.paused = !this.paused;
    return this.paused;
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
    this.next = pickRandom(this.size, this.dim, this.rng);
    this.spawn();
  }
}

// rotatePiece берётся из board.js (импорт наверху).
