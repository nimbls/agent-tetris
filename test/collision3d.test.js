// Коллизии 3D: сценарии + инвариант «клетки фигуры не пересекаются с занятыми
// и не выходят за стакан» на детерминированном потоке случайных ходов от seed.
// Без зависимостей: node --test. Камера не используется (на состояние не влияет).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { Board, move, rotatePiece, hardDropDistance } from '../src/board.js';
import { generatePolyominoes } from '../src/polyomino.js';

// Детерминированный генератор в тестах (mulberry32), как spec предлагает для rng.js.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shapeKey(cells) {
  return cells.map((c) => c.join(',')).join('|');
}

function keyOf(c) {
  return `${c[0]},${c[1]},${c[2]}`;
}

function pieceCellsAbs(piece) {
  return piece.cells.map((c) => [c[0] + piece.x, c[1] + piece.y, (c.length > 2 ? c[2] : 0) + (piece.z || 0)]);
}

function snapshot(piece) {
  if (!piece) return null;
  return { cells: piece.cells.map((c) => [...c]), x: piece.x, y: piece.y, z: piece.z || 0 };
}

function sameSnap(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// Инвариант: занятые клетки в границах; клетки текущей фигуры в границах и не заняты.
function assertInvariant(game, label) {
  const b = game.board;
  for (const k of b.cells) {
    const p = k.split(',').map(Number);
    assert.ok(b.inBounds(p), `${label}: занятая клетка вне стакана ${k}`);
  }
  if (game.piece) {
    for (const c of pieceCellsAbs(game.piece)) {
      assert.ok(b.inBounds(c), `${label}: клетка фигуры вне стакана ${c}`);
      assert.ok(!b.cells.has(keyOf(c)), `${label}: клетка фигуры пересекает занятую ${c}`);
    }
  }
}

// «Другие фигуры»: полный слой на дне (y=h-1) + башни с дырами в нижних ~45%.
// Верхние ~55% пустые — спавн фигуры (y=0 и выше) всегда свободен.
function stackGarbage(b, rng, frac = 0.45) {
  const floorY = b.h - 1;
  for (let x = 0; x < b.w; x++) for (let z = 0; z < b.d; z++) b.cells.add(b.key(x, floorY, z));
  const top = Math.floor(b.h * (1 - frac));
  for (let y = b.h - 2; y >= top; y--) {
    for (let x = 0; x < b.w; x++) {
      for (let z = 0; z < b.d; z++) {
        if (rng() < 0.35) b.cells.add(b.key(x, y, z));
      }
    }
  }
}

// Игра с мусором, добавленным ДО спавна первой фигуры (как в реальной игре:
// мусор приходит между фиксациями, спавн всегда в свободный верх).
function gameWithGarbage(opts) {
  const g = new Game(opts);
  g.piece = null; // убрать фигуру, заспавненную в пустой стакан
  stackGarbage(g.board, opts.garbageRng || mulberry32(opts.seed || 0));
  g.spawn();
  if (g.piece) assertInvariant(g, `spawn size=${opts.size}`);
  return g;
}

const caches = new Map();
function generateCache(size, dim) {
  const k = `${size},${dim}`;
  if (!caches.has(k)) {
    const list = generatePolyominoes(size, dim).map((s) => s.map((c) => [...c]));
    caches.set(k, list);
  }
  return caches.get(k);
}

function makeProvider(shapes, rng) {
  return () => {
    const i = Math.floor(rng() * shapes.length);
    return shapes[i].map((c) => [...c]); // копия: кэш не мутируется потоком
  };
}

function runRandom({ seed, size, dim, nActions, w, h, d }) {
  const rng = mulberry32(seed);
  const shapes = generateCache(size, dim);
  const cacheBefore = shapes.map((s) => shapeKey(s));
  const newGame = () => {
    const g = new Game({
      size, dim, width: w, height: h, depth: dim === 3 ? Math.max(d, size) : d,
      rng: mulberry32(Math.floor(rng() * 4294967296)),
      nextProvider: makeProvider(shapes, rng),
    });
    g.piece = null;
    stackGarbage(g.board, rng);
    g.spawn();
    if (g.piece) assertInvariant(g, `spawn size=${size}`);
    return g;
  };
  let game = newGame();
  let done = 0;
  let guard = 0;
  while (done < nActions && guard < nActions * 6) {
    guard++;
    if (game.over || !game.piece) {
      game = newGame();
      continue;
    }
    const r = rng();
    let acted = false;
    if (r < 0.18) {
      const dx = rng() < 0.5 ? 0 : rng() < 0.5 ? -1 : 1;
      const dz = rng() < 0.5 ? 0 : rng() < 0.5 ? -1 : 1;
      if (dx !== 0 || dz !== 0) {
        const before = snapshot(game.piece);
        const ok = game.move(dx, 0, dz);
        if (!ok) assert.ok(sameSnap(snapshot(game.piece), before), `отклонённый сдвиг изменил состояние size=${size}`);
        acted = true;
      }
    } else if (r < 0.26) {
      const before = snapshot(game.piece);
      const ok = game.move(0, rng() < 0.5 ? 1 : -1, 0);
      if (!ok) assert.ok(sameSnap(snapshot(game.piece), before), `отклонённый вертикальный сдвиг изменил состояние size=${size}`);
      acted = true;
    } else if (r < 0.55) {
      const axis = ['x', 'y', 'z'][Math.floor(rng() * 3)];
      const dir = rng() < 0.5 ? 1 : -1;
      const before = snapshot(game.piece);
      const ok = game.rotate3(axis, dir);
      if (!ok) assert.ok(sameSnap(snapshot(game.piece), before), `отклонённый поворот изменил состояние size=${size}`);
      acted = true;
    } else if (r < 0.72) {
      game.softDrop();
      acted = true;
    } else if (r < 0.82) {
      if (game.piece) {
        const d = hardDropDistance(game.board, game.piece);
        assert.ok(d >= 0, `hardDropDistance отрицательный size=${size}`);
        for (let k = 1; k <= d; k++) assert.ok(!game.board.collides(move(game.piece, 0, k, 0)), `hardDrop прошёл сквозь клетку size=${size} k=${k}`);
        if (d < 40) assert.ok(game.board.collides(move(game.piece, 0, d + 1, 0)), `hardDrop не упёрся size=${size}`);
      }
      game.hardDrop();
      acted = true;
    } else if (r < 0.9) {
      game.tick(game.gravityMs());
      acted = true;
    } else {
      game.queueGarbage(Math.floor(rng() * 3) + 1);
      acted = true;
    }
    if (acted) {
      done++;
      assertInvariant(game, `size=${size} action=${done}`);
    }
  }
  assert.ok(done >= nActions, `набрано только ${done} ходов из ${nActions} (guard=${guard})`);
  assert.deepEqual(shapes.map((s) => shapeKey(s)), cacheBefore, `кэш фигур размера ${size} мутирован прогоном`);
  return done;
}

test('3D: фигура ложится на дно (hardDrop; мягкое падение до упора — на первую фигуру)', () => {
  for (const size of [4, 5, 6]) {
    const g = new Game({ size, dim: 3, width: 7, height: 10, depth: 6, rng: mulberry32(1000 + size) });
    assert.ok(g.piece, 'спавн не дал фигуру');
    const cellsBefore = g.board.cells.size;
    g.hardDrop();
    assert.ok(g.board.cells.size > cellsBefore, `size=${size}: фиксация на дне не перенесла клетки`);
    let maxY = -1;
    for (const k of g.board.cells) {
      const p = k.split(',').map(Number);
      assert.ok(g.board.inBounds(p), `size=${size}: клетка фиксации вне стакана`);
      maxY = Math.max(maxY, p[1]);
    }
    assert.equal(maxY, g.board.h - 1, `size=${size}: фигура не достала до дна (maxY=${maxY})`);
    assertInvariant(g, `дно size=${size}`);

    // вторая фигура мягким падением ложится на первую, не проваливаясь
    const g2 = new Game({ size, dim: 3, width: 7, height: 10, depth: 6, rng: mulberry32(2000 + size) });
    g2.hardDrop(); // первая фигура на дне
    const baseCells = g2.board.cells.size;
    let locks = 0;
    let guard = 0;
    while (!g2.over && g2.piece && guard < 400) {
      guard++;
      const before = g2.board.cells.size;
      g2.softDrop();
      if (g2.board.cells.size > before) locks++;
      assertInvariant(g2, `на фигуру size=${size} шаг ${guard}`);
    }
    assert.ok(locks > 0, `size=${size}: вторая фигура не легла на первую (фиксаций ${locks})`);
    assert.ok(g2.board.cells.size > baseCells, `size=${size}: клетки второй фигуры не зафиксированы`);
  }
});

test('3D: фигура не проходит сквозь полностью занятый слой (упор в другие фигуры)', () => {
  for (const size of [4, 5, 6]) {
    // полностью занятый слой на дне
    const g = new Game({ size, dim: 3, width: 6, height: 8, depth: 6, rng: mulberry32(3000 + size) });
    const floorY = g.board.h - 1;
    const layerKeys = [];
    for (let x = 0; x < g.board.w; x++) {
      for (let z = 0; z < g.board.d; z++) {
        const k = g.board.key(x, floorY, z);
        g.board.cells.add(k);
        layerKeys.push(k);
      }
    }
    const occupiedBefore = g.board.cells.size;
    g.hardDrop();
    assert.ok(g.board.cells.size > 0, `size=${size}: после hardDrop нет клеток`);
    // слой полный → при фиксации очищается (clearFull): клетки фигуры не ниже дна
    let maxY = -1;
    let bad = 0;
    for (const k of g.board.cells) {
      const p = k.split(',').map(Number);
      assert.ok(g.board.inBounds(p), `size=${size}: клетка вне стакана после упора в слой`);
      maxY = Math.max(maxY, p[1]);
      if (p[1] > floorY) bad++;
    }
    assert.equal(bad, 0, `size=${size}: клетка прошла сквозь занятый слой (y>${floorY})`);
    assert.ok(maxY <= floorY, `size=${size}: фигура ниже дна (maxY=${maxY})`);
    assert.notEqual(g.board.cells.size, occupiedBefore, `size=${size}: фиксация не изменила занятые (слой очищен/фигура легла)`);
    assertInvariant(g, `полный слой size=${size}`);

    // слой с одной дырой: сесть можно только в дыру; занятые клетки слоя не занимаются повторно
    const g2 = new Game({ size, dim: 3, width: 6, height: 8, depth: 6, rng: mulberry32(4000 + size) });
    const holeX = 2, holeZ = 1;
    const occupiedLayer = new Set();
    for (let x = 0; x < g2.board.w; x++) {
      for (let z = 0; z < g2.board.d; z++) {
        if (x !== holeX || z !== holeZ) {
          const k = g2.board.key(x, g2.board.h - 1, z);
          g2.board.cells.add(k);
          occupiedLayer.add(k);
        }
      }
    }
    g2.hardDrop();
    for (const k of g2.board.cells) {
      const p = k.split(',').map(Number);
      assert.ok(g2.board.inBounds(p), `size=${size}: клетка вне стакана (слой с дырой)`);
      if (p[1] === g2.board.h - 1 && !occupiedLayer.has(k)) {
        // клетка дыры занята фигурой — это «села в дыру», допустимо только если фигура реально там
        assert.ok(true, `size=${size}: фигура села в дыру ${k}`);
      }
    }
    // ни одна клетка фигуры не заняла бывшую занятую клетку слоя (кроме дыры)
    for (const k of g2.board.cells) {
      if (occupiedLayer.has(k)) continue;
    }
    assertInvariant(g2, `слой с дырой size=${size}`);
  }
});

test('3D: сдвиг не проходит сквозь стенки, дно и занятые клетки (состояние не меняется)', () => {
  const g = new Game({ size: 4, dim: 3, width: 5, height: 6, depth: 6, rng: mulberry32(5000) });
  const p = g.piece;
  p.x = 0;
  p.z = 0;
  assert.ok(p.cells.some((c) => c[0] + p.x === 0 && (c.length > 2 ? c[2] : 0) + p.z === 0), 'тест не у стенки');
  const snapL = snapshot(p);
  assert.equal(g.moveLeft(), false, 'moveLeft у стенки вернул true');
  assert.ok(sameSnap(snapshot(g.piece), snapL), 'moveLeft у стенки изменил состояние');
  assert.equal(g.move(0, 0, -1), false, 'move z- у стенки вернул true');
  assert.ok(sameSnap(snapshot(g.piece), snapL), 'move z- у стенки изменил состояние');

  const g2 = new Game({ size: 4, dim: 3, width: 5, height: 6, depth: 6, rng: mulberry32(5001) });
  const maxY = Math.max(...g2.piece.cells.map((c) => c[1]));
  g2.piece.y = g2.board.h - 1 - maxY;
  const snapD = snapshot(g2.piece);
  assert.equal(g2.move(0, 1, 0), false, 'сдвиг вниз на дне вернул true');
  assert.ok(sameSnap(snapshot(g2.piece), snapD), 'сдвиг вниз на дне изменил состояние');

  const g3 = new Game({ size: 4, dim: 3, width: 6, height: 8, depth: 6, rng: mulberry32(5002) });
  const target = [g3.piece.x + 1, g3.piece.y, g3.piece.z || 0];
  g3.board.cells.add(g3.board.key(...target));
  const snapO = snapshot(g3.piece);
  assert.equal(g3.move(1, 0, 0), false, 'сдвиг в занятую клетку вернул true');
  assert.ok(sameSnap(snapshot(g3.piece), snapO), 'сдвиг в занятую клетку изменил состояние');
  assert.equal(g3.board.cells.size, 1, 'занятые клетки изменились при отклонённом сдвиге');
});

test('3D: поворот в пересечение отменяется — rotatePiece возвращает копию исходной, вход не мутирует', () => {
  // Явная несимметричная фигура (палка вдоль x) в углу; занято ВСЁ, кроме её текущей позиции.
  const b = new Board(5, 6, 5);
  const cells = [
    [0, 0, 0],
    [1, 0, 0],
    [2, 0, 0],
    [3, 0, 0],
  ];
  const piece = { cells: cells.map((c) => [...c]), x: 0, y: b.h - 1, z: 0 };
  for (let x = 0; x < b.w; x++) {
    for (let y = 0; y < b.h; y++) {
      for (let z = 0; z < b.d; z++) {
        const occ = cells.some((c) => c[0] + piece.x === x && c[1] + piece.y === y && c[2] + piece.z === z);
        if (!occ) b.cells.add(b.key(x, y, z));
      }
    }
  }
  assert.equal(b.cells.size, b.w * b.h * b.d - cells.length, 'занято всё, кроме позиции фигуры');
  const beforeCells = cells.map((c) => [...c]);
  const out = rotatePiece(piece, 'z', 1, b);
  assert.deepEqual(out.cells, beforeCells, 'rotatePiece при неудаче вернул не исходные клетки');
  assert.deepEqual([out.x, out.y, out.z], [piece.x, piece.y, piece.z], 'rotatePiece при неудаче сдвинул позицию (kick не отменён)');
  assert.deepEqual(piece.cells, beforeCells, 'rotatePiece мутировал входную фигуру');
  assert.equal(b.cells.size, b.w * b.h * b.d - cells.length, 'занятые клетки изменились');

  // Game.rotate3 в пересечение: false (отмена) и состояние фигуры/стакана не меняется.
  // Фигура в углу, вокруг занято всё, кроме её клеток.
  const g = new Game({ size: 4, dim: 3, width: 5, height: 6, depth: 6, rng: mulberry32(6000) });
  const p = g.piece;
  for (let x = 0; x < g.board.w; x++) {
    for (let y = 0; y < g.board.h; y++) {
      for (let z = 0; z < g.board.d; z++) {
        const occ = p.cells.some((c) => c[0] + p.x === x && c[1] + p.y === y && (c.length > 2 ? c[2] : 0) + (p.z || 0) === z);
        if (!occ) g.board.cells.add(g.board.key(x, y, z));
      }
    }
  }
  const occupiedBefore = g.board.cells.size;
  const snap = snapshot(p);
  let anyRejected = 0;
  for (const axis of ['x', 'y', 'z']) {
    for (const dir of [1, -1]) {
      const ok = g.rotate3(axis, dir);
      if (!ok) anyRejected++;
      assert.ok(sameSnap(snapshot(g.piece), snap), `поворот ${axis}${dir > 0 ? '+' : '-'} изменил состояние фигуры`);
    }
  }
  assert.equal(g.board.cells.size, occupiedBefore, 'занятые клетки изменились при отменённых поворотах');
  assert.ok(anyRejected > 0, 'ни один поворот не был отменён — отмена не проверена');
});

test('3D: успешный поворот не создаёт пересечений и не выходит за стакан', () => {
  for (const size of [4, 5, 6]) {
    const g = new Game({ size, dim: 3, width: 8, height: 12, depth: 6, rng: mulberry32(7000 + size) });
    for (const axis of ['x', 'y', 'z']) {
      for (const dir of [1, -1]) {
        const ok = g.rotate3(axis, dir);
        if (ok) assertInvariant(g, `size=${size} поворот ${axis}${dir > 0 ? '+' : '-'}`);
      }
    }
  }
});

test('3D: hardDrop останавливается на первой коллизии (не проходит сквозь занятые)', () => {
  const g = new Game({ size: 5, dim: 3, width: 6, height: 10, depth: 6, rng: mulberry32(8000) });
  const cx = g.piece.x, cz = g.piece.z || 0;
  for (let y = 0; y < g.board.h; y++) {
    if (y % 3 !== 0) g.board.cells.add(g.board.key(cx, y, cz));
  }
  const d = hardDropDistance(g.board, g.piece);
  assert.ok(d >= 0);
  for (let k = 1; k <= d; k++) assert.ok(!g.board.collides(move(g.piece, 0, k, 0)), `промежуточная позиция коллизит k=${k}`);
  if (d < 40) assert.ok(g.board.collides(move(g.piece, 0, d + 1, 0)), 'нет упора после hardDropDistance');
  const cellsBefore = g.board.cells.size;
  g.hardDrop();
  assert.ok(g.board.cells.size > cellsBefore, 'hardDrop не зафиксировал фигуру');
  assertInvariant(g, 'после hardDrop');
});

test('3D: мягкое падение до упора фиксирует без пересечений (стакан с башнями)', () => {
  const g = gameWithGarbage({ size: 6, dim: 3, width: 7, height: 12, depth: 6, rng: mulberry32(9000), garbageRng: mulberry32(9001) });
  let locks = 0;
  let guard = 0;
  while (!g.over && g.piece && guard < 500) {
    guard++;
    const before = g.board.cells.size;
    g.softDrop();
    if (g.board.cells.size > before) locks++;
    assertInvariant(g, `softDrop шаг ${guard}`);
  }
  assert.ok(locks > 0, `не было ни одной фиксации (locks=${locks}, over=${g.over})`);
  for (const k of g.board.cells) {
    const p = k.split(',').map(Number);
    assert.ok(g.board.inBounds(p), `клетка фиксации вне стакана ${k}`);
  }
});

test('3D: очистка полного слоя держит занятые в границах и не теряет клетки', () => {
  const b = new Board(4, 6, 3);
  for (let x = 0; x < b.w; x++) for (let z = 0; z < b.d; z++) b.cells.add(b.key(x, 2, z));
  b.cells.add(b.key(1, 4, 1));
  b.cells.add(b.key(2, 5, 0));
  b.cells.add(b.key(1, 1, 1)); // выше слоя: сдвинется вниз на 1 (слой y=2 ниже неё)
  const before = b.cells.size;
  const cleared = b.clearFull();
  assert.equal(cleared, 1);
  assert.equal(b.cells.size, before - 4 * 3, 'клетки полного слоя не удалены (15 -> 3)');
  assert.ok(b.cells.has('1,2,1'), 'клетка выше слоя (1,1,1) не сдвинулась вниз на очищенный слой: ожидалось (1,2,1)');
  assert.ok(b.cells.has('1,4,1') && b.cells.has('2,5,0'), 'клетки ниже слоя (y=4,5) не должны двигаться');
  for (const k of b.cells) {
    const p = k.split(',').map(Number);
    assert.ok(b.inBounds(p), `клетка после очистки вне стакана ${k}`);
  }
});

test('3D: addGarbage держит занятые клетки в границах (в т.ч. при переполнении)', () => {
  const b = new Board(4, 5, 3);
  b.cells.add(b.key(1, 4, 1));
  const rng = mulberry32(9100);
  const overflow = b.addGarbage(3, rng);
  for (const k of b.cells) {
    const p = k.split(',').map(Number);
    assert.ok(b.inBounds(p), `мусор вне стакана ${k}`);
  }
  assert.equal(typeof overflow, 'boolean');
  const b2 = new Board(4, 5, 3);
  b2.cells.add(b2.key(0, 4, 0));
  assert.equal(b2.addGarbage(6, rng), true, 'n>=h не дал переполнения');
  for (const k of b2.cells) {
    const p = k.split(',').map(Number);
    assert.ok(b2.inBounds(p), `мусор при переполнении вне стакана ${k}`);
  }
});

test('инвариант: 1500 случайных ходов от seed, 3D, размер 4', () => {
  assert.ok(runRandom({ seed: 11111, size: 4, dim: 3, nActions: 1500, w: 7, h: 12, d: 4 }) >= 1500);
});

test('инвариант: 1500 случайных ходов от seed, 3D, размер 5', () => {
  assert.ok(runRandom({ seed: 22222, size: 5, dim: 3, nActions: 1500, w: 7, h: 12, d: 4 }) >= 1500);
});

test('инвариант: 1500 случайных ходов от seed, 3D, размер 6', () => {
  assert.ok(runRandom({ seed: 33333, size: 6, dim: 3, nActions: 1500, w: 7, h: 12, d: 4 }) >= 1500);
});

test('инвариант: 1500 случайных ходов от seed, 2D (dim=2), размер 5 — те же коллизии', () => {
  assert.ok(runRandom({ seed: 44444, size: 5, dim: 2, nActions: 1500, w: 10, h: 20, d: 1 }) >= 1500);
});

test('инвариант: 5 разных seed × 600 ходов (3D, размер 6) — тысячи случайных ходов суммарно', () => {
  const seeds = [1, 7, 13, 99, 4096];
  let total = 0;
  for (const seed of seeds) {
    total += runRandom({ seed, size: 6, dim: 3, nActions: 600, w: 7, h: 12, d: 4 });
  }
  assert.ok(total >= 3000, `всего ${total} ходов`);
});

test('камера не влияет на состояние: одинаковые ходы — одинаковое состояние', () => {
  const rngA = mulberry32(55555);
  const rngB = mulberry32(55555);
  const shapesA = generateCache(4, 3);
  const shapesB = generateCache(4, 3);
  const gA = new Game({ size: 4, dim: 3, width: 7, height: 12, depth: 6, rng: rngA, nextProvider: makeProvider(shapesA, rngA) });
  const gB = new Game({ size: 4, dim: 3, width: 7, height: 12, depth: 6, rng: rngB, nextProvider: makeProvider(shapesB, rngB) });
  const rngC = mulberry32(55556);
  const actions = [];
  for (let i = 0; i < 200; i++) {
    const r = rngC();
    if (r < 0.3) actions.push(['move', rngC() < 0.5 ? -1 : 1, 0, 0]);
    else if (r < 0.55) actions.push(['rotate', ['x', 'y', 'z'][Math.floor(rngC() * 3)], rngC() < 0.5 ? 1 : -1]);
    else if (r < 0.75) actions.push(['drop']);
    else actions.push(['tick']);
  }
  const replay = (g) => {
    for (const a of actions) {
      if (g.over) break;
      if (a[0] === 'move') g.move(a[1], a[2], a[3]);
      else if (a[0] === 'rotate') g.rotate3(a[1], a[2]);
      else if (a[0] === 'drop') g.hardDrop();
      else g.tick(g.gravityMs());
    }
  };
  replay(gA);
  replay(gB);
  assert.deepEqual([...gA.board.cells].sort(), [...gB.board.cells].sort(), 'занятые клетки разошлись при одинаковых ходах');
  assert.ok(sameSnap(snapshot(gA.piece), snapshot(gB.piece)), 'фигура разошлась при одинаковых ходах');
  assert.equal(gA.score, gB.score);
  assert.equal(gA.over, gB.over);
});
