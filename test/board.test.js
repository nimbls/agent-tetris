import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Board, move, rotatePiece, hardDropDistance, spawn, scoreFor } from '../src/board.js';

function fillRow(board, y, value) {
  for (let x = 0; x < board.w; x++) for (let z = 0; z < board.d; z++) board.cells.add(board.key(x, y, z));
}

function rngSeq(values) {
  let i = 0;
  return () => values[i++ % values.length];
}

test('Board: создание и inBounds 2D (d=1)', () => {
  const b = new Board(4, 5);
  assert.equal(b.w, 4);
  assert.equal(b.h, 5);
  assert.equal(b.d, 1);
  assert.ok(b.inBounds([0, 0, 0]));
  assert.ok(b.inBounds([3, 4, 0]));
  assert.ok(!b.inBounds([4, 0, 0]));
  assert.ok(!b.inBounds([-1, 0, 0]));
  assert.ok(!b.inBounds([0, 5, 0]));
  assert.ok(b.inBounds([2, 3])); // 2D-клетка без z
});

test('Board: inBounds 3D учитывает глубину', () => {
  const b = new Board(3, 4, 2);
  assert.ok(b.inBounds([2, 3, 1]));
  assert.ok(!b.inBounds([2, 3, 2]));
  assert.ok(!b.inBounds([3, 0, 0]));
});

test('Board: collides — выход за границы', () => {
  const b = new Board(4, 5);
  const p = { cells: [[0, 0], [1, 0]], x: 3, y: 0, z: 0 };
  assert.ok(b.collides(p)); // клетка (4,0) за правой границей
  assert.ok(!b.collides({ cells: [[0, 0], [1, 0]], x: 2, y: 0, z: 0 }));
});

test('Board: collides — пересечение с занятыми клетками', () => {
  const b = new Board(4, 5);
  b.cells.add(b.key(1, 2, 0));
  const p = { cells: [[0, 0], [1, 0]], x: 0, y: 2, z: 0 };
  assert.ok(b.collides(p)); // (1,2) занята
  assert.ok(!b.collides({ cells: [[0, 0], [1, 0]], x: 2, y: 2, z: 0 }));
});

test('Board: lock переносит клетки фигуры в cells', () => {
  const b = new Board(4, 5);
  const p = { cells: [[0, 0], [1, 0], [0, 1]], x: 1, y: 2, z: 0 };
  b.lock(p);
  assert.ok(b.occupied(1, 2, 0));
  assert.ok(b.occupied(2, 2, 0));
  assert.ok(b.occupied(1, 3, 0));
  assert.equal(b.cells.size, 3);
});

test('Board: clearFull 2D очищает один полный ряд', () => {
  const b = new Board(4, 5);
  fillRow(b, 4);
  const n = b.clearFull();
  assert.equal(n, 1);
  assert.equal(b.cells.size, 0);
});

test('Board: clearFull 2D очищает N полных рядов сразу', () => {
  const b = new Board(4, 5);
  fillRow(b, 2);
  fillRow(b, 3);
  fillRow(b, 4);
  assert.equal(b.clearFull(), 3);
  assert.equal(b.cells.size, 0);
});

test('Board: clearFull 2D ничего не очищает без полных рядов', () => {
  const b = new Board(4, 5);
  b.cells.add(b.key(0, 4, 0));
  b.cells.add(b.key(1, 4, 0));
  assert.equal(b.clearFull(), 0);
  assert.ok(b.occupied(0, 4, 0));
  assert.ok(b.occupied(1, 4, 0));
});

test('Board: clearFull 2D — гравитация сдвигает верхние клетки вниз', () => {
  const b = new Board(4, 5);
  fillRow(b, 4); // очищается
  b.cells.add(b.key(1, 1, 0)); // клетка выше
  b.cells.add(b.key(2, 0, 0));
  assert.equal(b.clearFull(), 1);
  // ряд y=4 очищен; клетки с y=0,1 сдвинулись вниз на 1 (к y=1,2)
  assert.ok(!b.occupied(1, 1, 0));
  assert.ok(b.occupied(1, 2, 0));
  assert.ok(b.occupied(2, 1, 0));
});

test('Board: clearFull 2D — несколько рядов ниже сдвигают сильнее', () => {
  const b = new Board(4, 6);
  fillRow(b, 4);
  fillRow(b, 5);
  b.cells.add(b.key(1, 0, 0)); // два полных ряда ниже → сдвиг на 2
  assert.equal(b.clearFull(), 2);
  assert.ok(b.occupied(1, 2, 0));
});

test('Board: clearFull 3D очищает полный горизонтальный слой (w*d клеток)', () => {
  const b = new Board(3, 4, 2);
  for (let x = 0; x < 3; x++) for (let z = 0; z < 2; z++) b.cells.add(b.key(x, 3, z));
  assert.equal(b.clearFull(), 1);
  assert.equal(b.cells.size, 0);
});

test('Board: clearFull 3D — неполный слой (дыра) не очищается', () => {
  const b = new Board(3, 4, 2);
  for (let x = 0; x < 3; x++) for (let z = 0; z < 2; z++) b.cells.add(b.key(x, 3, z));
  b.cells.delete(b.key(0, 3, 0)); // дыра
  assert.equal(b.clearFull(), 0);
  assert.equal(b.cells.size, 5);
});

test('Board: clearFull 3D — несколько слоёв и гравитация', () => {
  const b = new Board(3, 5, 2);
  for (let y of [3, 4]) for (let x = 0; x < 3; x++) for (let z = 0; z < 2; z++) b.cells.add(b.key(x, y, z));
  b.cells.add(b.key(1, 0, 0)); // выше обоих слоёв
  assert.equal(b.clearFull(), 2);
  assert.ok(b.occupied(1, 2, 0)); // сдвиг на 2 вниз
  assert.equal(b.cells.size, 1);
});

test('move: не мутирует фигуру и возвращает новую позицию', () => {
  const p = { cells: [[0, 0], [1, 0]], x: 1, y: 2, z: 0 };
  const m = move(p, 1, -1, 1);
  assert.equal(m.x, 2);
  assert.equal(m.y, 1);
  assert.equal(m.z, 1);
  assert.equal(p.x, 1); // исходная не изменена
  assert.deepEqual(p.cells, [[0, 0], [1, 0]]);
});

test('rotatePiece: поворот без коллизии применяется (kick 0,0,0)', () => {
  const b = new Board(5, 5);
  const p = { cells: [[0, 0], [0, 1]], x: 2, y: 2, z: 0 };
  const r = rotatePiece(p, 1, 1, b);
  assert.deepEqual(r.cells, [[0, 0], [1, 0]]); // (x,y)->(y,-x): (0,1)->(1,0)
  assert.equal(r.x, 2);
});

test('rotatePiece: wall kick ±1 по x спасает вращение у стены', () => {
  const b = new Board(3, 5);
  // вертикальное домино у правой стены: без kick вышло бы за x=3
  const p = { cells: [[0, 0], [0, 1]], x: 2, y: 2, z: 0 };
  const r = rotatePiece(p, 1, 1, b);
  assert.deepEqual(r.cells, [[0, 0], [1, 0]]); // повёрнуто
  assert.equal(r.x, 1); // kick −1 по x
});

test('rotatePiece: вращение блокируется, если все kick коллизят', () => {
  const b = new Board(2, 1);
  const p = { cells: [[0, 0], [1, 0]], x: 0, y: 0, z: 0 };
  const r = rotatePiece(p, 1, 1, b);
  assert.deepEqual(r.cells, [[0, 0], [1, 0]]); // без изменений
  assert.equal(r.x, 0);
  assert.equal(r.y, 0);
});

test('rotatePiece: не мутирует исходную фигуру', () => {
  const b = new Board(5, 5);
  const p = { cells: [[0, 0], [0, 1]], x: 2, y: 2, z: 0 };
  const before = p.cells.map((c) => [...c]);
  rotatePiece(p, 1, 1, b);
  assert.deepEqual(p.cells, before);
});

test('hardDropDistance: пустое поле — до дна', () => {
  const b = new Board(4, 5);
  const p = { cells: [[0, 0]], x: 2, y: 0, z: 0 };
  assert.equal(hardDropDistance(b, p), 4); // y 0..4
});

test('hardDropDistance: останавливается на занятой клетке', () => {
  const b = new Board(4, 5);
  b.cells.add(b.key(2, 3, 0));
  const p = { cells: [[0, 0]], x: 2, y: 0, z: 0 };
  assert.equal(hardDropDistance(b, p), 2); // до y=2 (y=3 занят)
});

test('spawn: по центру сверху (2D)', () => {
  const b = new Board(4, 5);
  const p = spawn(b, [[0, 0], [1, 0]]);
  assert.equal(p.x, 1); // floor((4-1)/2)
  assert.equal(p.y, 0);
  assert.equal(p.z, 0);
});

test('spawn: по центру сверху (3D, учитывает z)', () => {
  const b = new Board(5, 10, 3);
  const p = spawn(b, [[0, 0, 0], [1, 0, 0]]);
  assert.equal(p.x, 2); // floor((5-1)/2)
  assert.equal(p.z, 1); // floor((3-0)/2)
  assert.equal(p.y, 0);
});

test('addGarbage: добавляет ряд с дырой снизу и сдвигает содержимое вверх', () => {
  const b = new Board(4, 5);
  b.cells.add(b.key(1, 4, 0)); // содержимое на дне
  b.cells.add(b.key(2, 3, 0));
  const overflow = b.addGarbage(1, rngSeq([0.5])); // дыра x=2 (floor(0.5*4))
  assert.equal(overflow, false);
  // мусорный ряд y=4, дыра x=2
  assert.ok(!b.occupied(2, 4, 0));
  assert.ok(b.occupied(0, 4, 0));
  assert.ok(b.occupied(1, 4, 0));
  assert.ok(b.occupied(3, 4, 0));
  // содержимое сдвинулось вверх на 1 (−y): 4->3, 3->2
  assert.ok(b.occupied(1, 3, 0));
  assert.ok(b.occupied(2, 2, 0));
});

test('addGarbage: несколько рядов с дырами (3D, слои)', () => {
  const b = new Board(3, 5, 2);
  b.cells.add(b.key(0, 4, 0));
  const overflow = b.addGarbage(2, rngSeq([0.0, 0.0, 0.9, 0.9])); // дыры (0,0) и (2,1) (2 вызова rng на слой)
  assert.equal(overflow, false);
  // нижний мусорный слой y=3: дыра (0,0)
  assert.ok(!b.occupied(0, 3, 0));
  assert.ok(b.occupied(1, 3, 0));
  // мусорный слой y=4: дыра (2,1)
  assert.ok(!b.occupied(2, 4, 1));
  assert.ok(b.occupied(0, 4, 1));
  // содержимое 4->2 (сдвиг на 2 вверх)
  assert.ok(b.occupied(0, 2, 0));
});

test('addGarbage: переполнение возвращает true', () => {
  const b = new Board(4, 2);
  b.cells.add(b.key(1, 0, 0)); // содержимое у верха — при сдвиге вверх уйдёт за край
  assert.equal(b.addGarbage(1, rngSeq([0.0])), true);
});

test('addGarbage: n<=0 ничего не делает и не переполняет', () => {
  const b = new Board(4, 5);
  assert.equal(b.addGarbage(0, rngSeq([0.0])), false);
  assert.equal(b.addGarbage(-1, rngSeq([0.0])), false);
  assert.equal(b.cells.size, 0);
});

test('scoreFor: 100 * 2^(cleared-1) * level', () => {
  assert.equal(scoreFor(0, 1), 0);
  assert.equal(scoreFor(1, 1), 100);
  assert.equal(scoreFor(2, 1), 200);
  assert.equal(scoreFor(3, 1), 400);
  assert.equal(scoreFor(4, 1), 800);
  assert.equal(scoreFor(1, 0), 0);
  assert.equal(scoreFor(2, 3), 600);
});
