// Тесты src/render2d.js — чистая часть отрисовки (лист 7: drawCells для
// уменьшенного стакана соперника; остальное — DOM/canvas, здесь не трогаем).
import test from 'node:test';
import assert from 'node:assert/strict';
import { drawCells, CELL } from '../src/render2d.js';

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
