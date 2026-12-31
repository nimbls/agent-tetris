// Тесты src/render3d.js (лист 1): порядок кубов и видимые грани при любом
// виде камеры (R8, R9). node:test, без DOM/canvas.
//   - depthOrder (п.3.5): куб над кубом (та же x,z,y-1) рисуется позже
//     нижнего; сосед по +x' и сосед по +z' (канонические оси вида) рисуются
//     позже; для видов 0-3.
//   - drawCube (п.3.4): для видов 0-3 видимые грани - ровно верх, +x' (xp),
//     +z' (zp), проверено подставным ctx, записывающим пути и стили заливок;
//     форма граней не зависит от вида (канонические клетки вида).
import test from 'node:test';
import assert from 'node:assert/strict';
import { depthOrder, drawCube } from '../src/render3d.js';
import { faceColor } from '../src/iso.js';
import { cellToView, cellFromView } from '../src/camera.js';
import { ISO_CELL } from '../src/iso.js';

const W = 6, H = 12, D = 4; // стакан 3D: ширина 6, высота 12, глубина 4
const BOARD = { w: W, h: H, d: D };
const CELL = ISO_CELL;

// Подставной canvas-контекст: записывает пути (pts) и стили заливок (fillStyle).
function stubCtx() {
  const fills = [];
  let pts = null;
  const ctx = {
    fills,
    beginPath() { pts = []; this._paths = this._paths || []; this._paths.push(pts); },
    moveTo(x, y) { pts.push({ x, y }); },
    lineTo(x, y) { pts.push({ x, y }); },
    closePath() {},
    fill() { if (pts) this.fills.push({ style: this._fillStyle, pts: pts.slice() }); },
    stroke() {},
    save() {}, restore() {},
    set fillStyle(v) { this._fillStyle = v; },
    get fillStyle() { return this._fillStyle; },
    set strokeStyle(v) {},
    set lineWidth(v) {},
    set globalAlpha(v) {},
    canvas: { width: 1, height: 1 },
  };
  return ctx;
}

test('depthOrder: куб над кубом (та же x,z,y-1) рисуется позже нижнего, виды 0-3', () => {
  for (let v = 0; v < 4; v++) {
    const below = [1, 5, 2]; // нижний (y=5)
    const above = [1, 4, 2]; // та же x,z, y-1 - выше, ближе к зрителю
    const order = depthOrder([below, above], v, BOARD);
    assert.ok(order.indexOf(below) < order.indexOf(above), 'v=' + v + ': нижний куб должен рисоваться раньше верхнего');
  }
});

test('depthOrder: сосед по +x\' и сосед по +z\' рисуются позже, виды 0-3', () => {
  for (let v = 0; v < 4; v++) {
    const c = [1, 3, 2];
    const cv = cellToView(c, v, BOARD);
    // клетка мира, чья клетка вида - cv, сдвинутая на +1 по канонической оси
    const xp = cellFromView({ x: cv.x + 1, y: cv.y, z: cv.z }, v, BOARD);
    const zp = cellFromView({ x: cv.x, y: cv.y, z: cv.z + 1 }, v, BOARD);
    const orderX = depthOrder([c, xp], v, BOARD);
    const orderZ = depthOrder([c, zp], v, BOARD);
    assert.ok(orderX.indexOf(c) < orderX.indexOf(xp), 'v=' + v + ": сосед по +x' рисуется позже");
    assert.ok(orderZ.indexOf(c) < orderZ.indexOf(zp), 'v=' + v + ": сосед по +z' рисуется позже");
  }
});

test('depthOrder: больший ключ xv+zv-y рисуется позже; при равенстве ниже (больше y) - раньше', () => {
  const far = [0, 0, 0];
  const near = [3, 0, 2];
  const order = depthOrder([far, near], 0, BOARD);
  assert.ok(order.indexOf(far) < order.indexOf(near), 'дальняя (меньше xv+zv-y) рисуется раньше');
  // равный ключ xv+zv-y: ниже (больше y) рисуется раньше (y по убыванию)
  const a = [1, 1, 0]; // ключ 1+0-1=0, y=1
  const b = [0, 0, 0]; // ключ 0, y=0
  const order2 = depthOrder([a, b], 0, BOARD);
  assert.ok(order2.indexOf(a) < order2.indexOf(b), 'при равном ключе ниже (y=1) рисуется раньше (y по убыванию)');
});

test('drawCube: видимые грани - верх, +x\', +z\' (подставной ctx, записывающий пути), виды 0-3', () => {
  // подставной ctx записывает пути (pts) и стили заливок (fillStyle) - по
  // порядку отрисовки граней в drawCube: top -> xp (+x') -> zp (+z') (п.3.4).
  // Классификация путей по форме (инвариантна к каноническому сдвигу вида):
  // top - путь с минимальным minY (верхний уровень y); xp - из оставшихся
  // путь с максимальным maxX (край +x'); zp - оставшийся (край +z').
  const rgb = [79, 140, 255];
  const want = ['top', 'xp', 'zp'];
  const shapesByView = [];
  for (let v = 0; v < 4; v++) {
    const ctx = stubCtx();
    drawCube(ctx, 1, 3, 2, CELL, rgb, 0, 0, { fill: true }, v, BOARD);
    assert.equal(ctx.fills.length, 3, 'v=' + v + ': видимых граней должно быть ровно 3 (верх, +x\', +z\')');
    for (let i = 0; i < 3; i++) {
      assert.equal(ctx.fills[i].style, faceColor(rgb, want[i]), 'v=' + v + ': грань ' + i + ' - не ' + want[i]);
      assert.equal(ctx.fills[i].pts.length, 4, 'v=' + v + ': грань ' + want[i] + ' - не четырёхугольник (' + ctx.fills[i].pts.length + ' точек)');
    }
    const cls = {};
    for (const f of ctx.fills) {
      const minX = Math.min(...f.pts.map((p) => p.x)), maxX = Math.max(...f.pts.map((p) => p.x));
      const minY = Math.min(...f.pts.map((p) => p.y)), maxY = Math.max(...f.pts.map((p) => p.y));
      cls[f.style] = { w: maxX - minX, h: maxY - minY };
    }
    shapesByView.push(cls);
  }
  // форма каждой видимой грани не зависит от вида (канонический базис одинаков)
  for (let v = 1; v < 4; v++) {
    for (const face of want) {
      assert.deepEqual(shapesByView[v][face], shapesByView[0][face], 'v=' + v + ': форма грани ' + face + ' отличается от вида 0 (канон нарушен)');
    }
  }
});
