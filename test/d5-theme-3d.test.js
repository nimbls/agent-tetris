// Тесты D5: фон 3D-канваса и окна «следующая фигура» берутся из темы Telegram,
// как в 2D (applyCanvasTheme / canvasColors из src/render2d.js), а не зашиты
// константой COL.bg (src/render3d.js:245,273).
import test from 'node:test';
import assert from 'node:assert/strict';
import { drawBoard3d, drawNext3d } from '../src/render3d.js';
import { applyCanvasTheme, canvasColors, COL_DEFAULTS } from '../src/render2d.js';

function fakeCtx(w = 400, h = 400) {
  const calls = [];
  const ctx = {
    calls,
    canvas: { width: w, height: h },
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    save() { calls.push('save'); },
    restore() { calls.push('restore'); },
    translate(x, y) { calls.push(['translate', x, y]); },
    fillRect(x, y, w2, h2) { calls.push(['fillRect', x, y, w2, h2, this.fillStyle]); },
    strokeRect() { calls.push('strokeRect'); },
    beginPath() { calls.push('beginPath'); },
    moveTo() { calls.push('moveTo'); },
    lineTo() { calls.push('lineTo'); },
    arc() { calls.push('arc'); },
    fillText() { calls.push('fillText'); },
    setLineDash() { calls.push('setLineDash'); },
    stroke() { calls.push('stroke'); },
    closePath() { calls.push('closePath'); },
    bezierCurveTo() { calls.push('bezierCurveTo'); },
    quadraticCurveTo() { calls.push('quadraticCurveTo'); },
    ellipse() { calls.push('ellipse'); },
    rect() { calls.push('rect'); },
    clearRect() { calls.push('clearRect'); },
    scale() { calls.push('scale'); },
    rotate() { calls.push('rotate'); },
    fill() { calls.push('fill'); },
    clip() { calls.push('clip'); },
    drawImage() { calls.push('drawImage'); },
  };
  return ctx;
}

const board = { w: 6, h: 12, d: 4, cells: [], pieceCells: () => [], collides: () => false };
const piece = { cells: [[2, 4, 1], [2, 5, 1], [3, 5, 1], [3, 6, 1]] };
const next = [[1, 0, 0], [2, 0, 0], [2, 1, 0], [3, 1, 0]];

// D5: смена темы меняет цвет фона, использованный 3D-отрисовкой.
test('D5: drawBoard3d красит фон цветом темы (--t-bg) после applyCanvasTheme', () => {
  applyCanvasTheme({ '--t-bg': '#0f1117' });
  const ctx = fakeCtx();
  drawBoard3d(ctx, board, null, { cell: 12, view: 0 });
  const fills = ctx.calls.filter((c) => c[0] === 'fillRect');
  assert.ok(fills.length > 0, 'drawBoard3d должен залить фон');
  assert.equal(fills[0][5], '#0f1117', 'фон 3D-канваса — цвет темы, а не зашитый COL.bg');
});

test('D5: drawNext3d красит фон цветом темы (--t-bg) после applyCanvasTheme', () => {
  applyCanvasTheme({ '--t-bg': '#10141d' });
  const ctx = fakeCtx(200, 200);
  drawNext3d(ctx, next, { cell: 14, view: 0 });
  const fills = ctx.calls.filter((c) => c[0] === 'fillRect');
  assert.ok(fills.length > 0, 'drawNext3d должен залить фон');
  assert.equal(fills[0][5], '#10141d', 'фон окна «следующая фигура» — цвет темы');
});

// Без темы — прежний вид (запасной цвет), как в 2D.
test('D5: без применённой темы 3D-фон — прежний COL_DEFAULTS.bg', () => {
  applyCanvasTheme(null);
  const ctx = fakeCtx();
  drawBoard3d(ctx, board, null, { cell: 12, view: 0 });
  const fills = ctx.calls.filter((c) => c[0] === 'fillRect');
  assert.equal(fills[0][5], COL_DEFAULTS.bg);
  const ctx2 = fakeCtx(200, 200);
  drawNext3d(ctx2, next, { cell: 14, view: 0 });
  const fills2 = ctx2.calls.filter((c) => c[0] === 'fillRect');
  assert.equal(fills2[0][5], COL_DEFAULTS.bg);
});

// Чисто: canvasColors(vars) не зависит от модульного состояния и не мутирует вход.
test('D5: canvasColors(vars) чистая: явные vars, без мутации входа', () => {
  applyCanvasTheme(null);
  const vars = { '--t-bg': '#0a0c11', '--t-bg-secondary': '#161a24', '--t-text': '#eee' };
  const snapshot = JSON.stringify(vars);
  const c = canvasColors(vars);
  assert.equal(c.bg, '#0a0c11');
  assert.equal(c.empty, '#161a24');
  assert.equal(c.text, '#eee');
  assert.equal(c.grid, COL_DEFAULTS.grid);
  assert.equal(JSON.stringify(vars), snapshot);
});
