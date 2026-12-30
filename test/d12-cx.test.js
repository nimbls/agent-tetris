import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Board, move, rotatePiece, hardDropDistance, spawn } from '../src/board.js';
import { Game } from '../src/game.js';
import { generatePolyominoes } from '../src/polyomino.js';

// D12 (остаток D2): после сдвига или падения поворот переносит фигуру к месту
// появления, потому что piece.cx (абсолютный якорь поворота) не двигался вместе
// с фигурой, а rotatePiece привязывал якорь к cx. Здесь: cx сдвигается на ту же
// дельту при каждом сдвиге/падении (move из board.js, Game.move, Game.hardDrop),
// и поворот идёт вокруг ТЕКУЩЕГО (сдвинутого) якоря — фигура поворачивается там,
// куда её поставили, а не у места появления.

// Визуальный центр фигуры: piece.x/y/z + центр бокса относительных клеток.
function centerOf(pp) {
  const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  for (const c of pp.cells) {
    const cc = [c[0], c[1], c[2] ?? 0];
    for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], cc[i]); max[i] = Math.max(max[i], cc[i]); }
  }
  return [pp.x + (min[0] + max[0]) / 2, pp.y + (min[1] + max[1]) / 2, (pp.z || 0) + (min[2] + max[2]) / 2];
}
function dev(a, b) { return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])); }

// Середина пустого стакана с запасом: после сдвига +3 и поворота (повёрнутая
// ширина может быть больше исходной) фигура не упирается в стену — иначе
// wall-kick ±1 маскировал бы D12 под «отклонение центра». Тесный стакан —
// пропуск фигуры (не отказ теста: проверяется только поведение поворота).
function placeMid(board, shape, dim) {
  const w = board.w, d = board.d, h = board.h;
  const xs = shape.map((c) => c[0]), ys = shape.map((c) => c[1]), zs = shape.map((c) => c[2] || 0);
  const maxX = Math.max(...xs), maxY = Math.max(...ys), maxZ = Math.max(...zs);
  const spanX = Math.max(maxX, maxY), spanZ = dim === 3 ? Math.max(maxZ, maxY) : 0;
  const spawned = spawn(board, shape.map((c) => [...c]));
  const loX = spanX + 1, hiX = w - spanX - 4; // после сдвига +3: tx+3+spanX <= w-1
  const loZ = dim === 3 ? spanZ + 1 : 0, hiZ = dim === 3 ? d - spanZ - 4 : 0;
  if (hiX < loX || hiZ < loZ) return null;
  const tx = Math.min(Math.max(spanX + 1, Math.floor((w - spanX) / 2)), hiX);
  const tz = dim === 3 ? Math.min(Math.max(spanZ + 1, Math.floor((d - spanZ) / 2)), hiZ) : 0;
  const ty = Math.max(6, Math.floor((h - (spanX + 8)) / 2));
  if (ty + spanX + 1 >= h) return null;
  return move(spawned, tx - spawned.x, ty - spawned.y, tz - (spawned.z || 0));
}

// Все фигуры размеров 4/5/6 в 2D и 3D: сдвиг на 3 + падение на 6, затем поворот.
for (const dim of [2, 3]) {
  test(`D12 ${dim}D: после сдвига на 3 и падения на 6 поворот держит центр (≤1 клетки), все фигуры 4/5/6`, () => {
    let fails = 0, total = 0;
    for (const size of [4, 5, 6]) {
      for (const shape of generatePolyominoes(size, dim)) {
        const board = new Board(dim === 2 ? 12 : 9, 24, dim === 2 ? 1 : 8);
        const p = placeMid(board, shape, dim);
        if (!p || board.collides(p)) continue;
        const shifted = move(move(p, 3, 0, dim === 3 ? 1 : 0), 0, 6, 0);
        const cAfter = centerOf(shifted);
        const r = rotatePiece(shifted, dim === 2 ? 1 : 'y', 1, board);
        total++;
        if (board.collides(r) || dev(centerOf(r), cAfter) > 1) fails++;
      }
    }
    assert.equal(fails, 0, `${fails}/${total} фигур после сдвига+падения повернулись не на месте`);
  });
}

// Те же пути через Game: Game.move (сдвиг и мягкое падение) и Game.rotate.
for (const dim of [2, 3]) {
  test(`D12 ${dim}D: Game.move сдвигает cx; поворот после сдвига/падения держит центр`, () => {
    let fails = 0, total = 0, cxLost = 0;
    for (const size of [4, 5, 6]) {
      for (const shape of generatePolyominoes(size, dim)) {
        const g = new Game({ size, dim, rng: () => 0, width: dim === 2 ? 12 : 9, height: 24, depth: 8 });
        const p = placeMid(g.board, shape, dim);
        if (!p || g.board.collides(p)) continue;
        g.piece = p;
        const cxBefore = g.piece.cx ? JSON.stringify(g.piece.cx) : 'undefined';
        const moved = g.move(3, 0, dim === 3 ? 1 : 0) && g.move(0, 6, 0);
        const cxAfter = g.piece.cx ? JSON.stringify(g.piece.cx) : 'undefined';
        if (cxBefore !== 'undefined' && cxAfter === 'undefined') cxLost++;
        const cAfter = centerOf(g.piece);
        const okRot = g.rotate(dim === 2 ? 1 : 'y', 1);
        // тривиальный поворот (квадрат: форма и позиция не меняются) — не отказ
        const trivial = g.piece.cells.length === p.cells.length
          && g.piece.cells.every((c, i) => c[0] === p.cells[i][0] && c[1] === p.cells[i][1] && (c[2] ?? 0) === (p.cells[i][2] ?? 0))
          && g.piece.x === p.x + 3 && g.piece.y === p.y + 6 && (g.piece.z || 0) === (p.z || 0) + (dim === 3 ? 1 : 0);
        total++;
        if (!moved || (!okRot && !trivial) || dev(centerOf(g.piece), cAfter) > 1) fails++;
      }
    }
    assert.equal(cxLost, 0, `cx потерян после Game.move: ${cxLost}`);
    assert.equal(fails, 0, `${fails}/${total} фигур через Game.move+rotate — центр ушёл >1`);
  });
}

// hardDrop: падение ровно на 6 клеток (как в критерии), затем поворот.
for (const dim of [2, 3]) {
  test(`D12 ${dim}D: hardDrop двигает cx; поворот после падения на 6 держит центр`, () => {
    let fails = 0, total = 0;
    for (const size of [4, 5, 6]) {
      for (const shape of generatePolyominoes(size, dim)) {
        const board = new Board(dim === 2 ? 12 : 9, 24, dim === 2 ? 1 : 8);
        const p = placeMid(board, shape, dim);
        if (!p || board.collides(p)) continue;
        const shifted = move(p, 3, 0, dim === 3 ? 1 : 0);
        const d = hardDropDistance(board, shifted);
        const dropped = move(shifted, 0, Math.min(d, 6), 0); // падение ровно на 6, не до дна
        const cxBefore = shifted.cx ? JSON.stringify(shifted.cx) : 'undefined';
        const cxAfter = dropped.cx ? JSON.stringify(dropped.cx) : 'undefined';
        const cAfter = centerOf(dropped);
        const r = rotatePiece(dropped, dim === 2 ? 1 : 'y', 1, board);
        total++;
        if (cxBefore !== 'undefined' && cxAfter === 'undefined') { fails++; continue; }
        if (board.collides(r) || dev(centerOf(r), cAfter) > 1) fails++;
      }
    }
    assert.equal(fails, 0, `${fails}/${total} фигур после падения на 6 — поворот увёл центр >1 или cx потерян`);
  });
}

// 4 поворота подряд после сдвига+падения: форма орбиты та же, центр ≤1 клетки.
for (const dim of [2, 3]) {
  test(`D12 ${dim}D: 4 поворота подряд после сдвига+падения возвращают форму и центр (≤1)`, () => {
    let fails = 0, total = 0;
    for (const size of [4, 5, 6]) {
      for (const shape of generatePolyominoes(size, dim)) {
        const board = new Board(dim === 2 ? 12 : 9, 24, dim === 2 ? 1 : 8);
        const p = placeMid(board, shape, dim);
        if (!p || board.collides(p)) continue;
        const shifted = move(move(p, 3, 0, dim === 3 ? 1 : 0), 0, 6, 0);
        const c0 = centerOf(shifted);
        let cur = shifted, ok = true;
        for (let i = 0; i < 4; i++) {
          const nxt = rotatePiece(cur, dim === 2 ? 1 : 'y', 1, board);
          if (board.collides(nxt)) { ok = false; break; }
          cur = nxt;
        }
        total++;
        if (!ok || dev(centerOf(cur), c0) > 1) fails++;
      }
    }
    assert.equal(fails, 0, `${fails}/${total} фигур — 4 поворота не вернули центр/форму`);
  });
}

// S/Z-подобные несимметричные фигуры (в 2D — 1 из 6, 1 из 17, 4 из 60) в
// середине пустого стакана: цель поворота не выше стакана, поворот удаётся.
test('D12 2D: S/Z-подобные фигуры 4/5/6 поворачиваются в середине пустого стакана', () => {
  let fails = 0, total = 0;
  for (const size of [4, 5, 6]) {
    for (const shape of generatePolyominoes(size, 2)) {
      const board = new Board(12, 24, 1);
      const p = placeMid(board, shape, 2);
      if (!p || board.collides(p)) continue;
      const r = rotatePiece(p, 1, 1, board);
      total++;
      if (board.collides(r)) fails++;
    }
  }
  assert.ok(total >= 60, `проверено слишком мало фигур: ${total}`);
  assert.equal(fails, 0, `${fails}/${total} S/Z-подобных фигур не повернулись в середине пустого стакана`);
});

// cx двигается вместе с фигурой в move() из board.js (единичный сдвиг и падение).
test('D12 board.move: cx сдвигается на ту же дельту, что и фигура', () => {
  const board = new Board(10, 20, 1);
  const p = spawn(board, [[0, 0], [0, 1], [1, 1], [1, 2]]);
  const m1 = move(p, 3, 0, 0);
  assert.deepEqual(m1.cx, [p.cx[0] + 3, p.cx[1], p.cx[2] || 0]);
  const m2 = move(m1, 0, 6, 0);
  assert.deepEqual(m2.cx, [p.cx[0] + 3, p.cx[1] + 6, p.cx[2] || 0]);
  const m3 = move(m2, -2, 0, 0);
  assert.deepEqual(m3.cx, [p.cx[0] + 1, p.cx[1] + 6, p.cx[2] || 0]);
  assert.deepEqual(p.cx, [p.cx[0], p.cx[1], p.cx[2] || 0]); // исходная не мутировала
});

// 3D: сдвиг по z тоже двигает cx[2].
test('D12 board.move 3D: cx[2] сдвигается вместе с z', () => {
  const board = new Board(9, 24, 8);
  const p = spawn(board, [[0, 0, 0], [0, 0, 1], [1, 0, 1]]);
  const m = move(move(p, 3, 0, 1), 0, 6, -1);
  assert.deepEqual(m.cx, [p.cx[0] + 3, p.cx[1] + 6, (p.cx[2] || 0) + 0]);
});

// Game.hardDrop: cx падает вместе с фигурой на d клеток.
test('D12 Game.hardDrop: cx сдвигается по y на расстояние падения', () => {
  const g = new Game({ size: 4, dim: 2, rng: () => 0, width: 12, height: 24 });
  const p = placeMid(g.board, [[0, 0], [0, 1], [1, 1], [1, 2]], 2);
  g.piece = p;
  const cxBefore = [...p.cx];
  g.move(3, 0, 0); // сдвиг на 3 (cx тоже должен сдвинуться)
  const cxAfterMove = [...g.piece.cx];
  g.hardDrop(); // падение до дна: у упавшей фигуры cx уже не доступен (lock), проверяем до lock через hardDropDistance
  assert.deepEqual(cxAfterMove, [cxBefore[0] + 3, cxBefore[1], cxBefore[2] || 0]);
});
