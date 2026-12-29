// Тесты PvP-логики (src/versus.js): обмен мусором, очередь после фиксации,
// определение победителя, одинаковая последовательность фигур при общем
// seed, 2D (ряды) и 3D (слои). Стиль: grid/board/game — node:test +
// node:assert/strict, без зависимостей.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Versus } from '../src/versus.js';
import { Board } from '../src/board.js';

// Детерминированный rng с seed: xorshift32. rng() в [0,1).
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

// Заполнить стакан снизу n полными рядами (2D) или слоями (3D), оставляя
// верх пустым — для тестов переполнения и победителя.
function fillBottom(board, n) {
  const { w, h, d } = board;
  for (let y = h - n; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let z = 0; z < d; z++) board.cells.add(board.key(x, y, z));
    }
  }
}

test('мусор: очистка 2+ рядов отправляет сопернику n-1 рядов', () => {
  const v = new Versus({ width: 4, height: 6, rng: seeded(1) });
  const g1 = v.game(1);
  // Ручная очистка 3 рядов у игрока 1: сопернику (игрок 2) должно прийти 2.
  g1.board.addGarbage(0, seeded(2)); // нет-op для чистоты
  v.onCleared(0, 3);
  assert.equal(v.game(2).garbageQueue, 2);
});

test('мусор: очистка 1 ряда ничего не отправляет', () => {
  const v = new Versus({ width: 4, height: 6, rng: seeded(1) });
  v.onCleared(0, 1);
  assert.equal(v.game(2).garbageQueue, 0);
  v.onCleared(1, 1);
  assert.equal(v.game(1).garbageQueue, 0);
});

test('мусор: 3D — очистка 2+ слоёв отправляет сопернику n-1 слоёв', () => {
  const v = new Versus({ dim: 3, width: 4, height: 6, depth: 3, rng: seeded(1) });
  v.onCleared(0, 2);
  assert.equal(v.game(2).garbageQueue, 1);
  v.onCleared(1, 4);
  assert.equal(v.game(1).garbageQueue, 3);
});

test('очередь мусора не применяется до фиксации фигуры', () => {
  const v = new Versus({ width: 4, height: 8, rng: seeded(7) });
  const g = v.game(1);
  const before = g.board.cells.size;
  v.feedGarbage(1, 2); // мусор в очередь игрока 1
  assert.equal(g.garbageQueue, 2);
  // До фиксации клетки стакана не изменились: мусор не «вывалился» сам.
  assert.equal(g.board.cells.size, before);
  // Тикаем: фигура падает, но фиксации ещё нет — очередь на месте.
  g.tick(50);
  assert.equal(g.garbageQueue, 2);
});

test('очередь мусора применяется после фиксации фигуры', () => {
  const v = new Versus({ width: 4, height: 8, rng: seeded(7) });
  const g = v.game(1);
  v.feedGarbage(1, 2); // мусор в очередь ДО фиксации
  fillBottom(g.board, 4); // 4 полных ряда снизу — фигура упадёт на них
  g.spawn(); // текущая фигура появляется сверху (y=0)
  assert.ok(g.piece, 'фигура появилась');
  g.hardDrop(); // падение до упора → фиксация → onLock → применение очереди
  assert.equal(g.garbageQueue, 0, 'очередь опустошена после фиксации');
  // В стакане есть мусорный ряд с ровно одной дырой (не сплошной слой).
  let holeRows = 0;
  for (let y = 0; y < g.board.h; y++) {
    let count = 0;
    for (let x = 0; x < g.board.w; x++) if (g.board.occupied(x, y, 0)) count++;
    if (count === g.board.w - 1) holeRows++;
  }
  assert.ok(holeRows >= 1, 'есть мусорный ряд с дырой');
});

test('победитель: заполнился первым — проиграл, второй победил', () => {
  const v = new Versus({ width: 4, height: 4, rng: seeded(3) });
  const g1 = v.game(1);
  fillBottom(g1.board, 4); // стакан игрока 1 полон
  g1.over = true; // заполнился первым
  v.checkWinner();
  assert.equal(v.winner, 2, 'победил игрок 2');
  assert.equal(v.game(2).gameOver, false, 'стакан игрока 2 не переполнен');
});

test('победитель: одновременное заполнение — победитель определён', () => {
  const v = new Versus({ width: 4, height: 4, rng: seeded(3) });
  v.game(1).over = true;
  v.game(2).over = true;
  v.checkWinner();
  assert.ok(v.winner === 1 || v.winner === 2);
});

test('одинаковая последовательность фигур при общем seed', () => {
  const rng = seeded(42);
  const v = new Versus({ width: 6, height: 10, rng });
  const g1 = v.game(1);
  const g2 = v.game(2);
  // При общем потоке фигур текущие и следующие совпадают позлементно.
  const pieceKey = (p) => (p ? p.cells.map((c) => c.join(',')).sort().join('|') : 'null');
  const nextKey = (n) => (n && n.length ? n.map((c) => c.join(',')).sort().join('|') : 'null');
  assert.equal(pieceKey(g1.piece), pieceKey(g2.piece), 'после создания: текущие фигуры совпадают');
  assert.equal(nextKey(g1.next), nextKey(g2.next), 'после создания: следующие фигуры совпадают');
  const first = pieceKey(g1.piece);
  const firstNext = nextKey(g1.next);
  // Продвигаем поток: оба фиксируют текущую фигуру (piece=null), Versus
  // сбрасывает общий next, затем spawn у обоих берёт новую общую фигуру.
  g1.piece = null;
  g2.piece = null;
  v.tick(16); // оба без фигуры → sharedNext сброшен → новая общая фигура
  g1.spawn();
  g2.spawn();
  assert.equal(pieceKey(g1.piece), pieceKey(g2.piece), 'после продвижения: текущие фигуры совпадают');
  assert.equal(nextKey(g1.next), nextKey(g2.next), 'после продвижения: следующие фигуры совпадают');
  assert.notEqual(nextKey(g1.next), firstNext, 'новая фигура в потоке отличается от первой');
  for (let i = 0; i < 6; i++) {
    g1.piece = null;
    g2.piece = null;
    v.tick(16);
    g1.spawn();
    g2.spawn();
    assert.equal(pieceKey(g1.piece), pieceKey(g2.piece), `раунд ${i}: фигуры совпадают`);
  }
});

test('одинаковая последовательность фигур при общем seed в 3D', () => {
  const rng = seeded(99);
  const v = new Versus({ dim: 3, width: 5, height: 8, depth: 3, rng });
  const g1 = v.game(1);
  const g2 = v.game(2);
  const pieceKey = (p) => (p ? p.cells.map((c) => c.join(',')).sort().join('|') : 'null');
  assert.equal(pieceKey(g1.piece), pieceKey(g2.piece), 'после создания: текущие фигуры совпадают');
  for (let i = 0; i < 6; i++) {
    g1.piece = null;
    g2.piece = null;
    v.tick(16);
    g1.spawn();
    g2.spawn();
    assert.equal(pieceKey(g1.piece), pieceKey(g2.piece), `3D раунд ${i}: фигуры совпадают`);
  }
});

test('feedGarbage: некорректный номер игрока ничего не ломает', () => {
  const v = new Versus({ width: 4, height: 6, rng: seeded(1) });
  v.feedGarbage(0, 3);
  v.feedGarbage(3, 3);
  assert.equal(v.game(1).garbageQueue, 0);
  assert.equal(v.game(2).garbageQueue, 0);
  assert.equal(v.tick(16), true);
});

test('tick продвигает обоих игроков и определяет победителя', () => {
  const v = new Versus({ width: 4, height: 4, rng: seeded(5) });
  assert.equal(v.tick(100), true);
  assert.equal(v.winner, null);
  v.game(2).over = true;
  v.tick(16);
  assert.equal(v.winner, 1);
  assert.equal(v.tick(16), false, 'после определения победителя тики не оживляют игру');
});
