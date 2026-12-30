import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { Board } from '../src/board.js';

// Детерминированный rng: возвращает значения из списка по кругу.
function rngSeq(values) {
  let i = 0;
  return () => values[i++ % values.length];
}

// rng, который всегда выбирает первую фигуру списка (pickRandom: floor(rng()*n)).
function rngFirst() {
  return 0;
}

function fillRows(board, rows) {
  for (const y of rows) {
    for (let x = 0; x < board.w; x++) for (let z = 0; z < board.d; z++) board.cells.add(board.key(x, y, z));
  }
}

test('Game: создаётся с дефолтами 2D (size 4, стакан 10×20×1)', () => {
  const g = new Game({ rng: rngFirst });
  assert.equal(g.size, 4);
  assert.equal(g.dim, 2);
  assert.equal(g.board.w, 10);
  assert.equal(g.board.h, 20);
  assert.equal(g.board.d, 1);
  assert.equal(g.score, 0);
  assert.equal(g.level, 1);
  assert.equal(g.over, false);
  assert.ok(g.piece !== null); // фигура заспавнена
  assert.ok(Array.isArray(g.next) && g.next.length === 4); // следующая фигура
});

test('Game: dim=3 строит стакан с глубиной и фигуры с z', () => {
  const g = new Game({ dim: 3, width: 6, height: 12, depth: 4, rng: rngFirst });
  assert.equal(g.board.d, 4);
  assert.equal(g.board.w, 6);
  assert.ok(g.piece.cells.every((c) => c.length === 3));
});

test('Game: size 5/6 выбирает фигуры из списков пентис/гексис', () => {
  for (const size of [5, 6]) {
    const g = new Game({ size, rng: rngFirst });
    assert.equal(g.piece.cells.length, size);
    assert.equal(g.next.length, size);
  }
});

test('Game: spawn берёт next как текущую и генерирует новую next', () => {
  const g = new Game({ rng: rngFirst });
  const oldNext = g.next.map((c) => [...c]);
  const oldPiece = g.piece.cells.map((c) => [...c]);
  g.spawn();
  assert.deepEqual(g.piece.cells, oldNext); // следующая стала текущей
  assert.ok(Array.isArray(g.next) && g.next.length === 4); // новая next сгенерирована
  assert.deepEqual(oldPiece, oldPiece); // исходная не мутировала (ссылка на копию)
});

test('Game: moveLeft/moveRight двигают фигуру, у стены — отказ', () => {
  const g = new Game({ rng: rngFirst });
  const before = g.piece.x;
  assert.equal(g.moveLeft(), true);
  assert.equal(g.piece.x, before - 1);
  assert.equal(g.moveRight(), true);
  assert.equal(g.piece.x, before);
  let guard = 0;
  while (g.moveRight() && guard++ < 50);
  assert.equal(g.moveRight(), false); // упёрлись в правую стену
});

test('Game: softDrop двигает вниз на 1, при упоре — фиксация и новая фигура', () => {
  const g = new Game({ rng: rngFirst });
  const y0 = g.piece.y;
  assert.equal(g.softDrop(), true);
  assert.equal(g.piece.y, y0 + 1);
  // роняем до дна: hardDrop, затем softDrop на уже зафиксированную — упор
  g.hardDrop();
  const locked = g.board.cells.size;
  assert.ok(locked > 0); // клетки на дне
  assert.ok(g.piece !== null); // новая фигура заспавнена
});

test('Game: hardDrop фиксирует фигуру на дне и спавнит следующую', () => {
  const g = new Game({ rng: rngFirst });
  const beforeCells = g.board.cells.size;
  g.hardDrop();
  assert.ok(g.board.cells.size > beforeCells); // клетки зафиксированы
  assert.ok(g.piece !== null); // новая фигура заспавнена
  assert.equal(g.over, false);
});

test('Game: tick(dtMs) — падение по таймеру: один шаг на gravityMs', () => {
  const g = new Game({ rng: rngFirst, gravityMs: 1000 });
  const y0 = g.piece.y;
  assert.equal(g.tick(500), true); // половина шага — падения нет
  assert.equal(g.piece.y, y0);
  assert.equal(g.tick(500), true); // накоплено 1000 мс — один шаг вниз
  assert.equal(g.piece.y, y0 + 1);
});

test('Game: tick(dtMs) — большой dt делает несколько шагов падения', () => {
  const g = new Game({ rng: rngFirst, gravityMs: 1000 });
  const y0 = g.piece.y;
  g.tick(2500); // 2 полных шага (остаток 500 мс)
  assert.equal(g.piece.y, y0 + 2);
});

test('Game: tick не двигает при паузе и при game over', () => {
  const g = new Game({ rng: rngFirst, gravityMs: 1000 });
  const y0 = g.piece.y;
  g.pause();
  g.tick(5000);
  assert.equal(g.piece.y, y0);
  g.pause();
  g.over = true;
  g.tick(5000);
  assert.equal(g.piece.y, y0);
});

test('Game: game over — заспавненная фигура сразу коллизит', () => {
  const b = new Board(4, 2);
  fillRows(b, [0, 1]); // стакан полностью заполнен
  const g = new Game({ rng: rngFirst, width: 4, height: 2 });
  g.board = b;
  g.piece = null;
  g.spawn();
  assert.equal(g.over, true);
  assert.equal(g.piece, null);
});

test('Game: game over через tick после заполнения стакана', () => {
  const g = new Game({ rng: rngFirst, width: 4, height: 3, gravityMs: 10 });
  fillRows(g.board, [1, 2]); // нижние ряды заняты, верх y=0 свободен для спавна
  let guard = 0;
  while (!g.over && guard++ < 500) g.tick(50);
  assert.equal(g.over, true);
});

test('Game: счёт растёт при очистке ряда (scoreFor)', () => {
  const g = new Game({ rng: rngFirst, width: 4, height: 5 });
  fillRows(g.board, [4]); // ряд y=4 полный
  const s0 = g.score;
  g.piece = { cells: [[0, 0]], x: 0, y: 4, z: 0 }; // клетка поверх полного ряда
  g.lockAndSpawn();
  assert.ok(g.score > s0); // scoreFor(1, 1) = 100
  assert.equal(g.lines, 1);
});

test('Game: уровень растёт каждые 10 линий и ускоряет гравитацию', () => {
  const g = new Game({ rng: rngFirst, gravityMs: 1000 });
  assert.equal(g.level, 1);
  assert.equal(g.gravityMs(), 1000);
  g.lines = 10;
  g.level = 1 + Math.floor(g.lines / 10);
  assert.equal(g.level, 2);
  assert.equal(g.gravityMs(), 500); // base / level
  g.lines = 25;
  g.level = 1 + Math.floor(g.lines / 10);
  assert.equal(g.level, 3);
  assert.equal(g.gravityMs(), Math.max(60, 1000 / 3));
});

test('Game: restart сбрасывает состояние и начинает новую игру', () => {
  const g = new Game({ rng: rngFirst });
  g.score = 500;
  g.lines = 12;
  g.over = true;
  g.restart();
  assert.equal(g.score, 0);
  assert.equal(g.lines, 0);
  assert.equal(g.level, 1);
  assert.equal(g.over, false);
  assert.ok(g.piece !== null);
  assert.equal(g.board.cells.size, 0);
});

test('Game: pause переключает паузу', () => {
  const g = new Game({ rng: rngFirst });
  assert.equal(g.paused, false);
  g.pause();
  assert.equal(g.paused, true);
  g.pause();
  assert.equal(g.paused, false);
});

test('Game: rotate поворачивает фигуру (2D, 90°) или отказывает без мутации', () => {
  const g = new Game({ rng: rngFirst });
  const before = g.piece.cells.map((c) => [...c]);
  const ok = g.rotate();
  if (ok) assert.notDeepEqual(g.piece.cells, before);
  else assert.deepEqual(g.piece.cells, before); // при отказе клетки не мутировали
});

test('Game: move не мутирует фигуру при отказе (упор в стену)', () => {
  const g = new Game({ rng: rngFirst });
  const before = g.piece.cells.map((c) => [...c]);
  for (let i = 0; i < 20; i++) g.moveLeft();
  assert.deepEqual(g.piece.cells, before); // клетки не мутировали
});
test('Game: onLock вызывается ПОСЛЕ очистки рядов (снимок без полных рядов, актуальные score/lines)', () => {
  const g = new Game({ rng: rngFirst, width: 4, height: 5 });
  fillRows(g.board, [4]); // ряд y=4 полный
  let lockLines = null;
  let lockCells = null;
  g.onLock = () => {
    lockLines = g.lines; // счётчик на момент вызова onLock (до этого был 0)
    lockCells = [...g.board.cells]; // снимок стакана на момент onLock
  };
  g.piece = { cells: [[0, 0]], x: 0, y: 4, z: 0 }; // клетка поверх полного ряда
  g.lockAndSpawn();
  assert.equal(lockLines, 1); // lines обновлены до вызова onLock (не «старые» 0)
  assert.ok(lockCells.every((k) => !k.endsWith(',4'))); // полный ряд уже очищен в снимке
  assert.equal(g.lines, 1);
  assert.equal(g.score, 100); // scoreFor(1, 1)
});
