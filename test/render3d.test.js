// Тесты src/render3d.js (лист D7): вписывание стакана в 3D-канвас при любом
// виде камеры. Чистая геометрия: origin3d/fitBoardCanvas3d + project() от
// КООРДИНАТ ВИДА (xv in {0,vs.w}, zv in {0,vs.d}, vs = viewSize(board, view)),
// без cellToView — тот рассчитан на клетки [0,w)×[0,d) и сдвигает углы коробки
// на viewShift (на 1 меньше), из-за чего в видах 1–3 bbox съезжал на клетку и
// стакан выходил за канвас. Базис один с рисованием: стенки drawWell и кубы
// corners строятся от тех же координат вида.
// Критерий: все 8 углов коробки вида [0,vs.w]×[0,h]×[0,vs.d] после сдвига
// origin3d лежат внутри канваса из fitBoardCanvas3d для видов 0–3; ширина
// bbox одинакова для видов 0 и 2, 1 и 3 (поворот на 180° не меняет размер).
import test from 'node:test';
import assert from 'node:assert/strict';
import { project, ISO_CELL } from '../src/iso.js';
import { viewSize } from '../src/camera.js';
import { origin3d, fitBoardCanvas3d, boardBounds3d } from '../src/render3d.js';

const W = 6, H = 12, D = 4; // стакан 3D: ширина 6, высота 12, глубина 4 (DEPTH_3D)
const CELL = ISO_CELL;
const BOARD = { w: W, h: H, d: D };
const BOARD2 = { w: 10, h: 20, d: 4 }; // доска 10×20×4 (дефект D7: клетка 42)

// Проекция угла коробки в координатах вида (D7): xv in {0,vs.w}, zv in {0,vs.d}
// напрямую в project() при виде 0 — без cellToView.
function viewProject(xv, y, zv, cell) {
  return project(xv, y, zv, cell);
}

// 8 углов коробки вида: xv in {0,vs.w}, zv in {0,vs.d}, y in {0,h}.
function viewCorners(board, view) {
  const vs = viewSize(board, view);
  const out = [];
  for (const xv of [0, vs.w]) for (const zv of [0, vs.d]) for (const y of [0, board.h]) out.push([xv, y, zv]);
  return out;
}

function inCanvas(px, py, cv) {
  return px >= -1e-9 && px <= cv.width + 1e-9 && py >= -1e-9 && py <= cv.height + 1e-9;
}

for (const [name, board] of [['6×12×3', BOARD], ['10×20×4', BOARD2]]) {
  test(`D7: все 8 углов коробки вида внутри канваса при видах 0–3 (${name}, координаты вида)`, () => {
    for (let view = 0; view < 4; view++) {
      const cv = { width: 0, height: 0 };
      fitBoardCanvas3d(cv, board, CELL, view);
      const o = origin3d(board, CELL, view);
      const vs = viewSize(board, view);
      for (const [xv, y, zv] of viewCorners(board, view)) {
        const p = viewProject(xv, y, zv, CELL);
        const sx = p.x + o.x, sy = p.y + o.y;
        assert.ok(inCanvas(sx, sy, cv), `view ${view}: угол вида (${xv},${y},${zv}) за канвасом: (${sx.toFixed(3)},${sy.toFixed(3)}) в ${cv.width}x${cv.height}`);
      }
      assert.ok(vs.w > 0 && vs.d > 0, `view ${view}: viewSize ${vs.w}x${vs.d}`);
    }
  });
}

// Ширина bbox одинакова для видов 0 и 2, 1 и 3 (поворот на 180° — тот же размер).
for (const [name, board] of [['6×12×3', BOARD], ['10×20×4', BOARD2]]) {
  test(`D7: ширина bbox одинакова для видов 0/2 и 1/3 (${name})`, () => {
    const widths = [];
    for (let view = 0; view < 4; view++) {
      const b = boardBounds3d(board, CELL, view);
      widths.push(Math.ceil(b.maxX - b.minX));
    }
    assert.equal(widths[0], widths[2], `ширина вида 0 (${widths[0]}) != вида 2 (${widths[2]})`);
    assert.equal(widths[1], widths[3], `ширина вида 1 (${widths[1]}) != вида 3 (${widths[3]})`);
  });
}

// bbox из boardBounds3d действительно содержит проекции всех 8 углов вида
// (не «уже» — min/max по тем же углам, что и рисование).
for (const [name, board] of [['6×12×3', BOARD], ['10×20×4', BOARD2]]) {
  test(`D7: boardBounds3d покрывает проекции всех 8 углов вида 0–3 (${name})`, () => {
    for (let view = 0; view < 4; view++) {
      const b = boardBounds3d(board, CELL, view);
      for (const [xv, y, zv] of viewCorners(board, view)) {
        const p = viewProject(xv, y, zv, CELL);
        assert.ok(p.x >= b.minX - 1e-9 && p.x <= b.maxX + 1e-9 && p.y >= b.minY - 1e-9 && p.y <= b.maxY + 1e-9,
          `view ${view}: проекция (${xv},${y},${zv}) вне bbox`);
      }
    }
  });
}

// Размер канваса не зависит от вида (поворот стакана не меняет размер).
for (const [name, board] of [['6×12×3', BOARD], ['10×20×4', BOARD2]]) {
  test(`D7: размер канваса не зависит от вида (${name})`, () => {
    const sizes = [];
    for (let view = 0; view < 4; view++) {
      const cv = { width: 0, height: 0 };
      fitBoardCanvas3d(cv, board, CELL, view);
      sizes.push(`${cv.width}x${cv.height}`);
    }
    assert.equal(new Set(sizes).size, 1, `размеры канваса по видам: ${sizes.join(' | ')}`);
  });
}

// origin3d/fitBoardCanvas3d учитывают вид (вид 1 ≠ вид 0 по сдвигу при w != d).
test('D7: origin3d учитывает вид (вид 1 ≠ вид 0 по сдвигу при w != d)', () => {
  const o0 = origin3d(BOARD, CELL, 0);
  const o1 = origin3d(BOARD, CELL, 1);
  assert.notDeepEqual(o0, o1, 'при w != d сдвиг для вида 1 отличается от вида 0');
  const cv = { width: 0, height: 0 };
  fitBoardCanvas3d(cv, BOARD, CELL, 1);
  assert.ok(cv.width > 0 && cv.height > 0);
});
