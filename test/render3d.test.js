// Тесты src/render3d.js (лист D10 → лист 1): вписывание стакана в 3D-канвас
// при любом виде камеры. Чистая геометрия: origin3d/fitBoardCanvas3d +
// project() от КАНОНИЧЕСКИХ клеток вида (cellToView, п.3.4), без DOM/canvas.
// Критерий: все 8 углов стакана (xv in {0,w'}, zv in {0,d'}, y in {0,h}) после
// сдвига origin3d лежат внутри канваса из fitBoardCanvas3d для видов 0–3.
// projectView остаётся для отдельных точек, но origin3d/boardBounds3d считают
// от канонических клеток — тест проверяет тот же базис (переписан с D10:
// базис рисования сменился на канонические координаты вида, п.3.4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { project, ISO_CELL } from '../src/iso.js';
import { cellToView, viewSize } from '../src/camera.js';
import { origin3d, fitBoardCanvas3d } from '../src/render3d.js';

const W = 6, H = 12, D = 4; // стакан 3D: ширина 6, высота 12, глубина 4 (DEPTH_3D)
const CELL = ISO_CELL;
const BOARD = { w: W, h: H, d: D };

// Проекция угла стакана в канонических координатах вида (п.3.4): клетка мира
// → клетка вида (cellToView) → project() при виде 0.
function canonProject(x, y, z, cell, view, board) {
  const cv = cellToView([x, y, z], view, board);
  return project(cv.x, y, cv.z, cell);
}

function wellCorners() {
  const out = [];
  for (const x of [0, W]) for (const z of [0, D]) for (const y of [0, H]) out.push([x, y, z]);
  return out;
}

// Клетки фигуры — внутри стакана: x in [0,w), z in [0,d), y in [0,h); их углы
// покрыты углами стакана (x+1<=w и т.д.), но проверяем и их явно.
function pieceCorners() {
  const out = [];
  for (const x of [0, W - 1]) for (const z of [0, D - 1]) for (const y of [0, H - 1]) out.push([x, y, z]);
  return out;
}

function inCanvas(px, py, cv) {
  return px >= -1e-9 && px <= cv.width + 1e-9 && py >= -1e-9 && py <= cv.height + 1e-9;
}

test('D10→лист1: все углы стакана внутри канваса при видах 0–3 (канонический базис)', () => {
  for (let view = 0; view < 4; view++) {
    const board = BOARD;
    const cv = { width: 0, height: 0 };
    fitBoardCanvas3d(cv, board, CELL, view);
    const o = origin3d(board, CELL, view);
    const vs = viewSize(board, view);
    for (const [x, y, z] of wellCorners()) {
      const p = canonProject(x, y, z, CELL, view, board);
      const sx = p.x + o.x, sy = p.y + o.y;
      assert.ok(inCanvas(sx, sy, cv), `view ${view}: угол стакана (${x},${y},${z}) за канвасом: (${sx.toFixed(3)},${sy.toFixed(3)}) в (${cv.width}x${cv.height})`);
    }
    // клетки вида лежат в [0,w')×[0,d') — канонический прямоугольник покрыт
    assert.ok(vs.w > 0 && vs.d > 0, `view ${view}: viewSize ${vs.w}x${vs.d}`);
  }
});

test('D10→лист1: углы клеток фигуры тоже внутри канваса при видах 0–3', () => {
  for (let view = 0; view < 4; view++) {
    const board = BOARD;
    const cv = { width: 0, height: 0 };
    fitBoardCanvas3d(cv, board, CELL, view);
    const o = origin3d(board, CELL, view);
    for (const [x, y, z] of pieceCorners()) {
      for (const dx of [0, 1]) for (const dy of [0, 1]) for (const dz of [0, 1]) {
        const p = canonProject(x + dx, y + dy, z + dz, CELL, view, board);
        const sx = p.x + o.x, sy = p.y + o.y;
        assert.ok(inCanvas(sx, sy, cv), `view ${view}: угол клетки (${x + dx},${y + dy},${z + dz}) за канвасом`);
      }
    }
  }
});

test('D10→лист1: размер канваса не зависит от вида (поворот стакана не меняет размер)', () => {
  const board = BOARD;
  const sizes = [];
  for (let view = 0; view < 4; view++) {
    const cv = { width: 0, height: 0 };
    fitBoardCanvas3d(cv, board, CELL, view);
    sizes.push(`${cv.width}x${cv.height}`);
  }
  assert.equal(new Set(sizes).size, 1, `размеры канваса по видам: ${sizes.join(' | ')}`);
});

test('D10→лист1: origin3d/fitBoardCanvas3d учитывают вид (вид 1 ≠ вид 0 по сдвигу)', () => {
  const board = BOARD;
  const o0 = origin3d(board, CELL, 0);
  const o1 = origin3d(board, CELL, 1);
  assert.notDeepEqual(o0, o1, 'при w != d сдвиг для вида 1 отличается от вида 0');
  const cv = { width: 0, height: 0 };
  fitBoardCanvas3d(cv, board, CELL, 1);
  assert.ok(cv.width > 0 && cv.height > 0);
});
