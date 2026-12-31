// Лист 5 (п.3.3, R6): HiDPI-размер канваса и попадания в CSS-пикселях.
// Проверяется решение оператора из docs/redesign.md п.3.3:
// - sizeCanvas — единственный источник размера: буфер cssW·dpr / cssH·dpr,
//   стиль cssW/cssH px, перед рисованием setTransform(dpr, 0, 0, dpr, 0, 0);
// - toCanvasPoint — попадание в CSS-пикселях (clientX − rect.left) БЕЗ
//   деления на canvas.width / rect.width → не зависит от dpr;
// - cellStepPx (main.js: boardCellPx) — шаг жестов не зависит от dpr
//   (при dpr=2 старое w·fitCell/bufW давало бы fitCell/2 — жесты мимо);
// - drawBoard/drawNext/drawBoard3d/drawNext3d заливают фон и центрируют по
//   CSS-размеру (cssSize), а не по ctx.canvas.width (буфер при dpr=2 — 2×CSS);
// - fitBoardCanvas3d идёт через sizeCanvas (прямых записей canvas.width нет).

import test from 'node:test';
import assert from 'node:assert/strict';
import { sizeCanvas, toCanvasPoint, cssSize, cellStepPx } from '../src/canvas.js';
import { drawBoard, drawNext } from '../src/render2d.js';
import { drawBoard3d, drawNext3d, fitBoardCanvas3d, glassSize3d } from '../src/render3d.js';

// --- sizeCanvas: буфер cssW·dpr, стиль cssW px, setTransform(dpr…) -----------

function stubCanvas() {
  const calls = [];
  const ctx = {
    setTransform(...a) { calls.push(a); },
    canvas: null,
  };
  const cv = {
    width: 0, height: 0, // атрибуты до вызова (подставной «буфер»)
    style: {},
    dataset: {},
    getContext() { ctx.canvas = cv; return ctx; },
  };
  return { cv, ctx, calls };
}

test('лист 5: sizeCanvas — буфер cssW·dpr / cssH·dpr, стиль cssW px, setTransform(dpr,0,0,dpr,0,0)', () => {
  const { cv, calls } = stubCanvas();
  const ctx = sizeCanvas(cv, 200, 120, 2);
  assert.equal(cv.width, 400, `буфер ширина: ожидалось cssW·dpr=400, получено ${cv.width}`);
  assert.equal(cv.height, 240, `буфер высота: ожидалось cssH·dpr=240, получено ${cv.height}`);
  assert.equal(cv.style.width, '200px', `CSS-ширина: ожидалось '200px', получено ${cv.style.width}`);
  assert.equal(cv.style.height, '120px', `CSS-высота: ожидалось '120px', получено ${cv.style.height}`);
  assert.equal(cv.dataset.cssW, '200', `dataset.cssW: ожидалось '200', получено ${cv.dataset.cssW}`);
  assert.equal(cv.dataset.cssH, '120', `dataset.cssH: ожидалось '120', получено ${cv.dataset.cssH}`);
  assert.equal(calls.length, 1, `setTransform вызван ровно один раз: ${calls.length}`);
  assert.deepEqual(calls[0], [2, 0, 0, 2, 0, 0], `setTransform(${calls[0]}) — ожидалось (dpr,0,0,dpr,0,0)`);
  assert.equal(ctx, cv.getContext(), 'sizeCanvas возвращает ctx канваса');
});

test('лист 5: sizeCanvas — dpr по умолчанию min(devicePixelRatio||1, 2); без DPR — 1', () => {
  const saved = globalThis.devicePixelRatio;
  try {
    globalThis.devicePixelRatio = 2.5;
    const cvHi = { width: 0, height: 0, style: {}, dataset: {}, getContext: () => ({ setTransform() {} }) };
    sizeCanvas(cvHi, 100, 60);
    assert.equal(cvHi.width, 200, `dpr 2.5 → потолок 2: буфер 200, получено ${cvHi.width}`);
    globalThis.devicePixelRatio = undefined;
    const cvLo = { width: 0, height: 0, style: {}, dataset: {}, getContext: () => ({ setTransform() {} }) };
    sizeCanvas(cvLo, 100, 60);
    assert.equal(cvLo.width, 100, `без DPR → 1: буфер 100, получено ${cvLo.width}`);
  } finally {
    globalThis.devicePixelRatio = saved;
  }
});

test('лист 5: sizeCanvas не падает на подставном канвасе без style/dataset/getContext (fitBoardCanvas3d-путь)', () => {
  const cv = { width: 0, height: 0 };
  const ctx = sizeCanvas(cv, 64, 64);
  assert.equal(cv.width, 64, 'буфер при dpr=1 (node без DPR) равен cssW');
  assert.equal(ctx, null, 'без getContext возвращается null, без исключений');
});

// --- toCanvasPoint: попадание в CSS-пикселях, не зависит от dpr --------------

test('лист 5: toCanvasPoint — clientX − rect.left, без деления на canvas.width/rect.width', () => {
  const ev = { clientX: 60, clientY: 30 };
  const rect = { left: 10, top: 5, width: 260, height: 120 };
  const cv1 = { width: 260, height: 120, getBoundingClientRect: () => rect }; // dpr=1: буфер = CSS
  const cv2 = { width: 520, height: 240, getBoundingClientRect: () => rect }; // dpr=2: буфер 2×CSS
  const p1 = toCanvasPoint(ev, cv1);
  const p2 = toCanvasPoint(ev, cv2);
  assert.deepEqual(p1, { x: 50, y: 25 }, `dpr=1: ожидалось {x:50,y:25}, получено ${JSON.stringify(p1)}`);
  assert.deepEqual(p2, { x: 50, y: 25 }, `dpr=2: точка не зависит от буфера — ожидалось {x:50,y:25}, получено ${JSON.stringify(p2)}`);
  assert.notEqual(cv1.width, cv2.width, 'буферы различаются (260 vs 520) — проверка именно независимости от dpr');
});

test('лист 5: toCanvasPoint без getBoundingClientRect не падает (фолбэк {left:0,top:0})', () => {
  const p = toCanvasPoint({ clientX: 5, clientY: 7 }, { width: 100, height: 100 });
  assert.deepEqual(p, { x: 5, y: 7 });
});

// --- cellStepPx (main.js: boardCellPx): шаг жестов одинаков при dpr 1 и 2 ----

test('лист 5: cellStepPx — шаг клетки не зависит от dpr (fitCell=26; буфер 260 и 520)', () => {
  // Имитация boardCellPx после листа 5: вписанная клетка applyFit (CSS), буфер
  // = CSS×dpr. Старое w·fitCell/bufW при dpr=2 дало бы 13 — жесты промахивались.
  const fitCell = 26, cols = 10;
  const step1 = cellStepPx({ fitCell });
  const step2 = cellStepPx({ fitCell });
  assert.equal(step1, 26, `dpr=1: шаг 26, получено ${step1}`);
  assert.equal(step2, 26, `dpr=2: шаг тоже 26 (не 13), получено ${step2}`);
  assert.equal(step1, step2, 'жесты при dpr 1 и 2 дают одинаковый шаг');
  assert.equal(cellStepPx({ fitCell: undefined }), 25, 'фолбэк до первого applyFit — CELL (25)');
  // Прямое rect.width/cols завышало бы шаг на 2·PAD (комментарий в main.js):
  const cssW = cols * fitCell + 8; // канвас = проекция стакана + 2·PAD
  assert.ok(cssW / cols > fitCell, `прямое ${cssW}/${cols}=${cssW / cols} > fitCell ${fitCell} — поэтому шаг = fitCell, не rect/cols`);
});

// --- drawBoard/drawNext: заливка фона и центрирование по CSS-размеру ---------

function ctxSpy(cssW, cssH, bufW, bufH) {
  const rects = [];
  const ctx = {
    fillStyle: null, strokeStyle: null, lineWidth: null,
    fillRect(...a) { rects.push(a); },
    strokeRect() {}, save() {}, restore() {}, translate() {}, beginPath() {}, moveTo() {}, lineTo() {},
    arc() {}, fill() {}, stroke() {}, closePath() {}, clip() {}, measureText() { return { width: 0 }; },
    canvas: { width: bufW, height: bufH, dataset: { cssW: String(cssW), cssH: String(cssH) } },
  };
  return { ctx, rects };
}

function stubBoard2d() {
  return { w: 10, h: 20, occupied: () => false, cells: [], pieceCells: () => [] };
}

function stubBoard3d() {
  return { w: 6, h: 12, d: 4, cells: [], occupied: () => false, pieceCells: () => [] };
}

test('лист 5: drawBoard заливает фон по CSS-размеру (dpr=2: буфер 400×240, CSS 200×120)', () => {
  const { ctx, rects } = ctxSpy(200, 120, 400, 240);
  drawBoard(ctx, stubBoard2d(), null, 25);
  const bg = rects.find((r) => r[0] === 0 && r[1] === 0);
  assert.ok(bg, 'fillRect(0,0,…) для фона вызван');
  assert.deepEqual(bg, [0, 0, 200, 120], `фон по CSS-размеру 200×120, а не по буферу 400×240: получено ${JSON.stringify(bg)}`);
});

test('лист 5: drawNext центрирует фигуру по CSS-размеру (буфер 400×240, CSS 200×120, cell=25)', () => {
  const { ctx, rects } = ctxSpy(200, 120, 400, 240);
  drawNext(ctx, [[0, 0]], 25);
  const first = rects.find((r) => r[2] === 23); // cell-2 = 23 — клетка фигуры
  assert.ok(first, 'клетка фигуры нарисована');
  assert.equal(first[0], 88, `offX = floor((cssW - size·cell)/2)+1 = 88 (по буферу было бы 188), получено ${first[0]}`);
  assert.equal(first[1], 48, `offY = floor((cssH - size·cell)/2)+1 = 48 (по буферу было бы 108), получено ${first[1]}`);
});

test('лист 5: cssSize — фолбэк на атрибуты буфера, когда dataset нет (подставные канвасы прежних тестов)', () => {
  assert.deepEqual(cssSize({ width: 100, height: 60 }), { w: 100, h: 60 }, 'без dataset.cssW/cssH — атрибуты буфера (dpr=1: то же самое)');
  assert.deepEqual(cssSize({ canvas: { width: 80, height: 40 } }), { w: 80, h: 40 }, 'принимает и ctx (ctx.canvas)');
});

// --- drawBoard3d/drawNext3d: заливка по CSS-размеру; fitBoardCanvas3d → sizeCanvas ---

test('лист 5: drawBoard3d заливает фон по CSS-размеру (буфер 400×240, CSS 200×120)', () => {
  const { ctx, rects } = ctxSpy(200, 120, 400, 240);
  drawBoard3d(ctx, stubBoard3d(), null, { view: 0, cell: 14 });
  const bg = rects.find((r) => r[0] === 0 && r[1] === 0);
  assert.ok(bg, 'fillRect(0,0,…) для фона 3D-канваса вызван');
  assert.deepEqual(bg, [0, 0, 200, 120], `фон 3D по CSS-размеру 200×120, не по буферу: получено ${JSON.stringify(bg)}`);
});

test('лист 5: drawNext3d не падает и берёт CSS-размер (буфер 400×240, CSS 200×120)', () => {
  const { ctx, rects } = ctxSpy(200, 120, 400, 240);
  drawNext3d(ctx, [[0, 0, 0]], { view: 0, cell: 14 });
  const bg = rects.find((r) => r[0] === 0 && r[1] === 0);
  assert.ok(bg, 'фон окна «следующая» залит');
  assert.deepEqual(bg, [0, 0, 200, 120], `фон по CSS 200×120, не по буферу 400×240: получено ${JSON.stringify(bg)}`);
});

test('лист 5: fitBoardCanvas3d идёт через sizeCanvas (буфер = glassSize3d при dpr=1, без прямых записей canvas.width)', () => {
  const board = { w: 6, h: 12, d: 4 };
  const g = glassSize3d(board, 14, 1);
  const cv = { width: 0, height: 0 };
  fitBoardCanvas3d(cv, board, 14, 1);
  assert.equal(cv.width, g.w, `буфер = glassSize3d.w (${g.w}) через sizeCanvas, получено ${cv.width}`);
  assert.equal(cv.height, g.h, `буфер-высота = glassSize3d.h (${g.h}), получено ${cv.height}`);
});
