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

test('одинаковая последовательность фигур при общем seed (реальные фиксации, разный темп)', () => {
  const rng = seeded(42);
  const v = new Versus({ width: 10, height: 20, rng });
  const g1 = v.game(1);
  const g2 = v.game(2);
  const pieceKey = (p) => (p ? p.cells.map((c) => c.join(',')).sort().join('|') : 'null');
  const streamKey = (s) => s.map((c) => c.join(',')).sort().join('|');
  // Игрок 1 фиксирует 5 фигур, игрок 2 — 3 (разный темп игры).
  const locked = [[], []];
  for (let i = 0; i < 5; i++) {
    if (g1.piece) locked[0].push(pieceKey(g1.piece));
    g1.hardDrop();
  }
  for (let i = 0; i < 3; i++) {
    if (g2.piece) locked[1].push(pieceKey(g2.piece));
    g2.hardDrop();
  }
  // k-я зафиксированная фигура у обоих — одна и та же фигура из потока.
  for (let k = 0; k < 3; k++) {
    assert.equal(locked[0][k], locked[1][k], `k-я зафиксированная фигура совпадает (2D)`);
  }
  // В потоке есть минимум 2 разные фигуры (не одна и та же вечно).
  const distinct = new Set(v.stream.slice(0, 8).map(streamKey)).size;
  assert.ok(distinct >= 2, `в потоке минимум 2 разные фигуры, а не одна (2D, distinct=${distinct})`);
  // Поток действительно продвигался по индексам обоих игроков.
  assert.ok(v.idx[0] > 2 && v.idx[1] > 2, 'счётчики выдачи обоих игроков двигались');
});

test('одинаковая последовательность фигур при общем seed в 3D (реальные фиксации, разный темп)', () => {
  const rng = seeded(99);
  const v = new Versus({ dim: 3, width: 6, height: 12, depth: 3, rng });
  const g1 = v.game(1);
  const g2 = v.game(2);
  const pieceKey = (p) => (p ? p.cells.map((c) => c.join(',')).sort().join('|') : 'null');
  const streamKey = (s) => s.map((c) => c.join(',')).sort().join('|');
  const locked = [[], []];
  for (let i = 0; i < 4; i++) {
    if (g1.piece) locked[0].push(pieceKey(g1.piece));
    g1.hardDrop();
  }
  for (let i = 0; i < 2; i++) {
    if (g2.piece) locked[1].push(pieceKey(g2.piece));
    g2.hardDrop();
  }
  for (let k = 0; k < 2; k++) {
    assert.equal(locked[0][k], locked[1][k], `k-я зафиксированная фигура совпадает (3D)`);
  }
  const distinct = new Set(v.stream.slice(0, 8).map(streamKey)).size;
  assert.ok(distinct >= 2, `в потоке минимум 2 разные фигуры, а не одна (3D, distinct=${distinct})`);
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
