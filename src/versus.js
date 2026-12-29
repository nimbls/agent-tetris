// PvP-логика двух игроков на одном seed. Без DOM: состояние, шаг по
// таймеру, обмен мусором, определение победителя. 2D — dim=2 (d=1),
// 3D — dim=3 (глубина d>1); мусор — ряды (2D) или слои (3D).
import { Game } from './game.js';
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

// Игроки: 1 и 2 (индексы 0/1 в массиве this.players).
export class Versus {
  constructor(opts = {}) {
    const o = { ...DEFAULTS, ...opts };
    // Один общий поток фигур на двоих: Versus держит stream[] — массив
    // сгенерированных фигур (копии клеток), и у каждого игрока свой
    // счётчик выдачи idx[i]. Игрок i берёт stream[idx[i]++], при нехватке
    // дописывается новая фигура через pickRandom(rng). Последовательность
    // фигур у обоих игроков совпадает позлементно при любом темпе игры:
    // k-я зафиксированная фигура каждого — это stream[k-1].
    this.rng = o.rng;
    this.size = o.size;
    this.dim = o.dim;
    this.stream = [];
    this.idx = [0, 0];
    const self = this;
    const makeProvider = (i) => () => {
      if (self.idx[i] >= self.stream.length) self.stream.push(pickRandom(self.size, self.dim, self.rng));
      return self.stream[self.idx[i]++].map((c) => [...c]);
    };
    const common = {
      size: o.size,
      dim: o.dim,
      width: o.width,
      height: o.height,
      depth: o.dim === 3 ? Math.max(1, o.depth) : 1,
      level: o.level,
      gravityMs: o.gravityMs,
      rng: this.rng,
    };
    this.players = [
      new Game({ ...common, nextProvider: makeProvider(0) }),
      new Game({ ...common, nextProvider: makeProvider(1) }),
    ];
    // Очереди входящего мусора и колбэки вешаем на каждый Game.
    // Мусор применяется в Game.lockAndSpawn после фиксации фигуры (один
    // путь применения — без дублирования здесь).
    this.players[0].onClear = (cleared) => this.onCleared(0, cleared);
    this.players[1].onClear = (cleared) => this.onCleared(1, cleared);
    this.winner = null; // 1 | 2 — номер победившего игрока; null пока игра идёт
  }

  // Шаг таймера dtMs миллисекунд для обоих игроков. Возвращает true, пока
  // оба живы (после определения победителя тики не меняют состояние).
  tick(dtMs) {
    if (this.winner !== null) return false;
    for (const g of this.players) g.tick(dtMs);
    this.checkWinner();
    return this.winner === null;
  }

  // Внешняя отправка мусора игроку (1 или 2): n рядов/слоёв в очередь.
  // Очередь применяется после фиксации его фигуры (в Game.lockAndSpawn).
  feedGarbage(player, n) {
    const i = player - 1;
    if (i !== 0 && i !== 1) return;
    this.players[i].queueGarbage(n);
  }

  // Очистка у игрока i: 2+ рядов/слоёв → сопернику уходит (cleared - 1).
  // Один ряд/слой ничего не отправляет (мусора нет).
  onCleared(i, cleared) {
    if (cleared < 2) return;
    const rival = i === 0 ? 1 : 0;
    this.players[rival].queueGarbage(cleared - 1);
  }

  // Проиграл тот, чей стакан заполнился первым (gameOver первым);
  // второй — победитель. Если заполнились одновременно — победитель тот,
  // кто не является первым проверяемым (ничья в пользу второго; в
  // реальном времени одновременность означает «оба умерли в одном тике»).
  checkWinner() {
    if (this.winner !== null) return this.winner;
    const [a, b] = this.players;
    if (a.gameOver && !b.gameOver) this.winner = 2;
    else if (b.gameOver && !a.gameOver) this.winner = 1;
    else if (a.gameOver && b.gameOver) this.winner = 2;
    return this.winner;
  }

  // Общая пауза обоих игроков (P на клавиатуре). Возвращает состояние паузы.
  pause() {
    const p = this.players[0].paused ? false : true;
    for (const g of this.players) { g.paused = p; }
    return p;
  }

  // Рестарт: новый поток фигур (счётчики и stream сбрасываются), оба
  // стакана заново. Игроки берут фигуры из нового общего потока.
  restart() {
    this.stream = [];
    this.idx = [0, 0];
    for (const g of this.players) g.restart();
  }

  // Удобный доступ к игрокам.
  game(i) {
    return this.players[i - 1];
  }
}
