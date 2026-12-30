// Тесты src/render2d.js — чистая часть отрисовки (лист 7: drawCells для
// уменьшенного стакана соперника; остальное — DOM/canvas, здесь не трогаем).
import test from 'node:test';
import assert from 'node:assert/strict';
import { drawCells, CELL, canvasColors, applyCanvasTheme, COL_DEFAULTS } from '../src/render2d.js';

function fakeCtx() {
  const calls = [];
  return {
    calls,
    save() { calls.push('save'); },
    restore() { calls.push('restore'); },
    translate(x, y) { calls.push(['translate', x, y]); },
    fillRect(x, y, w, h) { calls.push(['fillRect', x, y, w, h]); },
  };
}

test('render2d: drawCells — пустой снимок ничего не рисует', () => {
  const ctx = fakeCtx();
  drawCells(ctx, []);
  assert.equal(ctx.calls.filter((c) => c[0] === 'fillRect').length, 0);
  assert.deepEqual(ctx.calls, ['save', ['translate', 4, 4], 'restore']);
});

test('render2d: drawCells — клетки рисуются в границах клетки, цвет по умолчанию', () => {
  const ctx = fakeCtx();
  drawCells(ctx, [[0, 0, 0], [1, 2, 0]]);
  const rects = ctx.calls.filter((c) => c[0] === 'fillRect');
  assert.equal(rects.length, 2);
  // первая клетка: PAD+1, размер CELL-2 (PAD/CELL — внутренние константы модуля)
  assert.equal(rects[0][1], 1);                       // x = 0*CELL + 1
  assert.equal(rects[0][2], 1);                       // y = 0*CELL + 1
  assert.equal(rects[0][3], CELL - 2);
  assert.equal(rects[0][4], CELL - 2);
  assert.equal(rects[1][1], 1 + CELL);                // x = 1*CELL + 1
  assert.equal(rects[1][2], 1 + 2 * CELL);            // y = 2*CELL + 1
});

test('render2d: drawCells — свой размер клетки и цвет; z игнорируется (2D-проекция)', () => {
  const ctx = fakeCtx();
  drawCells(ctx, [[2, 1, 5]], 10, '#abc');
  const rects = ctx.calls.filter((c) => c[0] === 'fillRect');
  assert.equal(rects.length, 1);
  assert.equal(rects[0][1], 21);                      // x = 2*10 + 1
  assert.equal(rects[0][2], 11);                      // y = 1*10 + 1
  assert.equal(rects[0][3], 8);
  assert.equal(rects[0][4], 8);
});

test('render2d: drawCells — не мутирует входной массив', () => {
  const cells = [[0, 1, 0]];
  const snapshot = JSON.stringify(cells);
  drawCells(fakeCtx(), cells);
  assert.equal(JSON.stringify(cells), snapshot);
});

// --- D5: канвас берёт цвета темы, без темы — прежние (чистая функция) --------

test('render2d: canvasColors без темы — прежние цвета канваса (вид не меняется)', () => {
  applyCanvasTheme(null);
  assert.deepEqual(canvasColors(), COL_DEFAULTS);
  assert.deepEqual(canvasColors(), { bg: '#161d28', grid: '#263040', empty: '#1b2430', block: '#4f8cff', piece: '#ffd166', next: '#6fdc8c', text: '#d7dce6', dim: '#8fa0b4' });
});

test('render2d: canvasColors с темой — фон/пусто/текст из --t-*, остальные запасные (D5)', () => {
  applyCanvasTheme({ '--t-bg': '#0f1117', '--t-bg-secondary': '#171b24', '--t-text': '#ffffff' });
  const c = canvasColors();
  assert.equal(c.bg, '#0f1117');            // фон канваса — тема
  assert.equal(c.empty, '#171b24');         // пустая клетка — тема
  assert.equal(c.text, '#ffffff');          // текст — тема
  assert.equal(c.grid, COL_DEFAULTS.grid);  // нет переменной темы — запасной
  assert.equal(c.block, COL_DEFAULTS.block);
  assert.equal(c.piece, COL_DEFAULTS.piece);
  assert.equal(c.next, COL_DEFAULTS.next);
  assert.equal(c.dim, COL_DEFAULTS.dim);
});

test('render2d: canvasColors(vars) — чистая: не зависит от модуля, не мутирует вход', () => {
  const vars = { '--t-bg': '#0f1117', '--t-bg-secondary': '#171b24', '--t-text': '#fff' };
  const a = canvasColors(vars);
  const b = canvasColors(vars);
  assert.deepEqual(a, b);
  assert.deepEqual(vars, { '--t-bg': '#0f1117', '--t-bg-secondary': '#171b24', '--t-text': '#fff' });
  applyCanvasTheme(null); // сброс состояния модуля — после явного vars не влияет на чистую ветку
  assert.deepEqual(canvasColors(vars), a);
});

test('render2d: applyCanvasTheme(null) возвращает прежние цвета канваса', () => {
  applyCanvasTheme({ '--t-bg': '#0f1117' });
  assert.equal(canvasColors().bg, '#0f1117');
  applyCanvasTheme(null);
  assert.equal(canvasColors().bg, COL_DEFAULTS.bg);
});
