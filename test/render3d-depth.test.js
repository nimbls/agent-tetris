// Тесты листа 6 (п.3.4/решение 2, R10): подсказки глубины в 3D — цвет куба по
// слою (layerColor), тень места падения контуром после всех кубов (drawGhost),
// след фигуры на дне (floorFootprint + drawFloorTrace). Чистая геометрия и
// подставной canvas-контекст, без DOM. node:test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { faceColor } from '../src/iso.js';
import { cellToView } from '../src/camera.js';
import { Board } from '../src/board.js';
import {
  COL, layerColor, floorFootprint, drawGhost, drawFloorTrace, drawBoard3d, drawCubes,
} from '../src/render3d.js';

const W = 6, H = 12, D = 4; // стакан 3D: ширина 6, высота 12, глубина 4
const CELL = 24;
const rgb = (c) => `rgb(${c.join(', ')})`;
const layerTop = (y, h = H) => faceColor(layerColor(y, h), 'top');

// Подставной ctx: записывает операции (ops), заливки (fills: {style}), штрихи
// (strokes: {style, lineWidth} по порядку вызова stroke), globalAlpha (alphas).
function stubCtx(w = 400, h = 400) {
  const ops = [];
  const fills = [];
  const strokes = [];
  const alphas = [];
  const ctx = {
    ops, fills, strokes, alphas,
    canvas: { width: w, height: h },
    _fillStyle: '', _strokeStyle: '', _lineWidth: 1, _globalAlpha: 1,
    beginPath() { ops.push('beginPath'); },
    closePath() { ops.push('closePath'); },
    moveTo() { ops.push('moveTo'); },
    lineTo() { ops.push('lineTo'); },
    fill() { ops.push('fill'); this.fills.push({ style: this._fillStyle }); },
    stroke() { ops.push('stroke'); this.strokes.push({ style: this._strokeStyle, lineWidth: this._lineWidth }); },
    save() { ops.push('save'); },
    restore() { ops.push('restore'); },
    set fillStyle(v) { this._fillStyle = v; },
    get fillStyle() { return this._fillStyle; },
    set strokeStyle(v) { this._strokeStyle = v; },
    get strokeStyle() { return this._strokeStyle; },
    set lineWidth(v) { this._lineWidth = v; },
    get lineWidth() { return this._lineWidth; },
    set globalAlpha(v) { this._globalAlpha = v; this.alphas.push(v); },
    get globalAlpha() { return this._globalAlpha; },
    fillRect() { ops.push('fillRect'); },
    setLineDash() { ops.push('setLineDash'); },
    arc() { ops.push('arc'); },
    fillText() { ops.push('fillText'); },
    bezierCurveTo() { ops.push('bezierCurveTo'); },
    quadraticCurveTo() { ops.push('quadraticCurveTo'); },
    ellipse() { ops.push('ellipse'); },
    rect() { ops.push('rect'); },
    clearRect() { ops.push('clearRect'); },
    scale() { ops.push('scale'); },
    rotate() { ops.push('rotate'); },
    clip() { ops.push('clip'); },
    drawImage() { ops.push('drawImage'); },
    translate() { ops.push('translate'); },
  };
  return ctx;
}

function makeBoard(cells = []) {
  const b = new Board(W, H, D);
  for (const c of cells) b.cells.add(b.key(...c));
  return b;
}

// --- палитра слоя (R10): чистая функция, соседние слои разного цвета ---

test('лист6: layerColor — чистая функция, соседние слои разного цвета (h=12)', () => {
  const colors = [];
  for (let y = 0; y < H; y++) colors.push(layerColor(y, H));
  // чистая: повторный вызов даёт тот же результат (нет состояния/мутации)
  for (let y = 0; y < H; y++) assert.deepEqual(layerColor(y, H), colors[y], `повтор layerColor(${y}, ${H}) стабилен`);
  for (let y = 0; y < H - 1; y++) {
    assert.notDeepEqual(layerColor(y, H), layerColor(y + 1, H), `слои ${y} и ${y + 1} разного цвета`);
  }
  // все 6 цветов палитры достижимы по кругу (12 слоёв mod 6)
  assert.equal(new Set(colors.map((c) => c.join(','))).size, 6, `палитра по кругу даёт ровно 6 цветов`);
  for (const c of colors) {
    assert.equal(c.length, 3);
    c.forEach((v) => assert.ok(Number.isInteger(v) && v >= 0 && v <= 255, `компонент ${v} в 0..255`));
  }
});

test('лист6: layerColor — круг по модулю 6, y вне диапазона, палитра в одном объекте COL', () => {
  for (let y = 0; y < 3; y++) assert.notDeepEqual(layerColor(y, 4), layerColor(y + 1, 4), `h=4 слои ${y}/${y + 1} разные`);
  assert.deepEqual(layerColor(H, H), layerColor(0, H), 'y = h ≡ слой 0 (дно) по кругу');
  assert.deepEqual(layerColor(-1, H), layerColor(H - 1, H), 'y = -1 ≡ верхний слой по кругу');
  assert.notDeepEqual(layerColor(0, 4), layerColor(0, 12), 'y=0 при h=4 и h=12 — разные слои');
  assert.equal(COL.layers.length, 6, 'палитра — 6 цветов в одном объекте COL (как COL)');
  for (let i = 0; i < 6; i++) assert.notEqual(COL.layers[i], COL.layers[(i + 1) % 6], `соседние цвета палитры ${i}/${(i + 1) % 6} разные`);
});

// --- след на дне: floorFootprint (чистая) + drawFloorTrace (полупрозрачная заливка) ---

test('лист6: floorFootprint — уникальные пары (x\', z\') фигуры, виды 0–3', () => {
  const board = makeBoard();
  // две клетки фигуры в одной канонической клетке вида 1 ((0,0,1) и (1,0,0)
  // после поворота+сдвига дают одинаковый x',z') — дубликат снимается
  const dup = { cells: [[0, 0, 1], [1, 0, 0], [2, 0, 1]], x: 0, y: 0, z: 0 };
  const fp0 = floorFootprint(board, dup, 0);
  assert.deepEqual(fp0, [[0, 1], [1, 0], [2, 1]], 'вид 0: пары (x, z), дубликатов нет');
  const fp1 = floorFootprint(board, dup, 1);
  assert.equal(fp1.length, 3, 'вид 1: дубликат канонической пары снят (3 уникальных)');
  assert.deepEqual(new Set(fp1.map((p) => p.join(','))).size, 3);
  // пары — ровно канонические координаты клеток фигуры (порядок клеток фигуры)
  const manual = [];
  const seen = new Set();
  for (const c of board.pieceCells(dup)) {
    const cv = cellToView(c, 1, board);
    const k = `${cv.x},${cv.z}`;
    if (seen.has(k)) continue;
    seen.add(k);
    manual.push([cv.x, cv.z]);
  }
  assert.deepEqual(fp1, manual, 'floorFootprint = уникальные cellToView-пары в порядке клеток фигуры');
  const fp3 = floorFootprint(board, dup, 3);
  assert.ok(fp3.every((p) => p.length === 2 && Number.isInteger(p[0]) && Number.isInteger(p[1])), 'вид 3: пары — целые [x\', z\']');
  assert.equal(fp3.length, new Set(fp3.map((p) => p.join(','))).size, 'вид 3: без дубликатов');
});

test('лист6: floorFootprint — пустая/отсутствующая фигура и фигура у края дна', () => {
  const board = makeBoard();
  assert.deepEqual(floorFootprint(board, null, 0), [], 'нет фигуры — пустой след');
  assert.deepEqual(floorFootprint(board, { cells: [], x: 0, y: 0, z: 0 }, 0), [], 'фигура без клеток — пустой след');
  const corner = { cells: [[5, 4, 3]], x: 0, y: 0, z: 0 }; // угол стакана (вид 0: x=5, z=3)
  assert.deepEqual(floorFootprint(board, corner, 0), [[5, 3]]);
  const cv = cellToView([5, 4, 3], 1, board);
  assert.deepEqual(floorFootprint(board, corner, 1), [[cv.x, cv.z]], 'вид 1: пара — каноническая клетка угла');
});

test('лист6: drawFloorTrace — полупрозрачная заливка ровно по клеткам следа (y=h)', () => {
  const board = makeBoard();
  const piece = { cells: [[0, 0, 0], [1, 0, 0], [1, 0, 1]], x: 0, y: 0, z: 0 }; // 3 уникальные пары вида 0
  const fp = floorFootprint(board, piece, 0);
  const ctx = stubCtx();
  drawFloorTrace(ctx, board, piece, 0, 0, CELL, 0);
  assert.equal(ctx.fills.length, fp.length, `заливок ${ctx.fills.length} = уникальных пар следа ${fp.length}`);
  assert.ok(ctx.fills.length > 0, 'след на дне рисуется (фигура над дном)');
  for (const f of ctx.fills) assert.equal(f.style, faceColor(COL.piece, 'top'), 'заливка следа — цвет фигуры (затенённая грань, как сейчас)');
  assert.deepEqual(ctx.alphas, [0.35], `globalAlpha: [${ctx.alphas.join(',')}] — полупрозрачная заливка, не прежние 0.45 и не 1`);
  assert.equal(ctx.ops.filter((o) => o === 'save').length, ctx.ops.filter((o) => o === 'restore').length, 'save/restore сбалансированы');
  const ctx2 = stubCtx();
  drawFloorTrace(ctx2, board, null, 0, 0, CELL, 0);
  assert.equal(ctx2.fills.length, 0, 'без фигуры след не рисуется');
});

// --- тень: контур после всех кубов, без заливки, линия 2 px, цвет фигуры ---

test('лист6: drawGhost — контур без заливки, линия 2 px, цвет фигуры', () => {
  const board = makeBoard();
  const piece = { cells: [[0, 0, 0], [1, 0, 0]], x: 0, y: 0, z: 0 }; // dist>0: падает до y=11
  const ctx = stubCtx();
  drawGhost(ctx, board, piece, 0, 0, CELL, 0);
  assert.equal(ctx.fills.length, 0, 'тень без заливки (контур)');
  assert.ok(ctx.strokes.length > 0, 'контур места падения рисуется');
  for (const s of ctx.strokes) {
    assert.equal(s.lineWidth, 2, 'линия тени — 2 px');
    assert.equal(s.style, rgb(COL.piece), 'цвет тени — цвет фигуры');
  }
  assert.equal(ctx.alphas.length, 0, 'без globalAlpha (не полупрозрачная заливка до кубов)');
  const onFloor = { cells: [[0, 11, 0]], x: 0, y: 11, z: 0 }; // уже на дне: dist=0
  const ctx2 = stubCtx();
  drawGhost(ctx2, board, onFloor, 0, 0, CELL, 0);
  assert.equal(ctx2.strokes.length, 0, 'фигура на дне — тени нет');
  assert.equal(ctx2.fills.length, 0);
});

test('лист6: drawBoard3d — след до кубов, тень-контур после всех кубов, кубы по слою', () => {
  const board = makeBoard([[1, 5, 2], [2, 10, 1]]); // два зафиксированных куба: слои 6 и 1
  const piece = { cells: [[0, 0, 0], [1, 0, 0]], x: 0, y: 0, z: 0 };
  const ctx = stubCtx();
  drawBoard3d(ctx, board, piece, { cell: CELL, view: 0, arrows: false });
  assert.ok(ctx.ops.includes('fillRect'), 'фон залит (D5 не сломан)');
  // все заливки (след на дне + кубы) — до первого штриха тени (lineWidth 2):
  // тень рисуется ПОСЛЕ всех кубов (R10), заливок после неё нет
  const fillIs = ctx.ops.map((o, i) => (o === 'fill' ? i : -1)).filter((i) => i >= 0);
  const ghostIs = ctx.strokes.map((s, i) => (s.lineWidth === 2 ? i : -1)).filter((i) => i >= 0)
    .map((si) => ctx.ops.indexOf('stroke', si === 0 ? 0 : ctx.ops.indexOf('stroke') + 1));
  // сопоставим штрихи по порядку: индекс ops 'stroke' i-го stroke-вызова
  const strokeIs = [];
  let si = 0;
  for (let i = 0; i < ctx.ops.length; i++) {
    if (ctx.ops[i] === 'stroke') strokeIs.push(i);
  }
  const ghostStrokeIs = strokeIs.filter((_, i) => si < ctx.strokes.length && ctx.strokes[i].lineWidth === 2);
  const lastFill = Math.max(...fillIs);
  const firstGhost = Math.min(...ghostStrokeIs);
  assert.ok(lastFill < firstGhost, `все заливки до тени-контур: последний fill ${lastFill} < первый stroke 2px ${firstGhost}`);
  assert.ok(ghostStrokeIs.length > 0, 'тень-контур (2 px) присутствует после кубов');
  // среди заливок есть цвета слоёв обоих зафиксированных кубов и цвет фигуры
  const styles = new Set(ctx.fills.map((f) => f.style));
  assert.ok(styles.has(layerTop(5)), 'куб на y=5 — цвет слоя 6 (h-1-y)');
  assert.ok(styles.has(layerTop(10)), 'куб на y=10 — цвет слоя 1');
  assert.ok(styles.has(faceColor(COL.piece, 'top')), 'клетки фигуры — цвет фигуры');
  assert.ok(!styles.has(faceColor(COL.locked, 'top')), 'прежний единый COL.locked для заливки кубов больше не используется');
  assert.ok(ctx.alphas.includes(0.35), 'полупрозрачная заливка следа (0.35) в цепочке отрисовки');
});

test('лист6: drawCubes — зафиксированный куб по слою (layerColor), фигура — COL.piece, грани затенены как сейчас', () => {
  const board = makeBoard([[0, 0, 0], [1, 11, 1]]); // дно (слой 11) и верх (слой 0)
  const piece = { cells: [[2, 3, 2]], x: 0, y: 0, z: 0 }; // слой 8
  const ctx = stubCtx();
  drawCubes(ctx, board, piece, 0, 0, CELL, 0);
  assert.equal(ctx.fills.length, 9, `3 куба × 3 видимые грани = 9 заливок, получено ${ctx.fills.length}`);
  const styles = new Set(ctx.fills.map((f) => f.style));
  // ровно 3 базовых цвета (слой 11, слой 0, фигура) × 3 грани (top/xp/zp)
  assert.equal(styles.size, 9, `9 разных оттенков (3 цвета × 3 грани), получено ${styles.size}`);
  for (const base of [layerColor(0, H), layerColor(11, H), COL.piece]) {
    for (const face of ['top', 'xp', 'zp']) {
      assert.ok(styles.has(faceColor(base, face)), `грань ${face} цвета ${base.join(',')} присутствует (затенение как сейчас)`);
    }
  }
  assert.ok(!styles.has(faceColor(COL.locked, 'top')), 'COL.locked не используется для заливки кубов');
  assert.notEqual(layerTop(0), layerTop(1), 'соседние слои (y=0 и y=1) — разного цвета');
});
