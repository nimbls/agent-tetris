// 2D-отрисовка на canvas. Без зависимостей: чистые функции, принимают
// canvas-контексты и состояние игры. 3D-режим рисуется как 2D-проекция
// (x, y) — это заглушка вида, полноценный изометрический 3D — будущий шаг.

import { sizeCanvas, cssSize } from './canvas.js';

const CELL = 25;            // px на клетку
export { CELL };
const PAD = 4;              // поля вокруг стакана
export { PAD };

// Размер канваса под стакан board.w × board.h клеток при клетке cell px
// (2D-проекция, без вида камеры). Чистая функция — для вписывания в вьюпорт
// (src/layout.js) и теста (test/layout.test.js).
export function glassSize2d(board, cell = CELL) {
  return { w: board.w * cell + PAD * 2, h: board.h * cell + PAD * 2 };
}
// Прежние зашитые цвета канваса — запасные значения, когда темы нет
// (лист 30, D5): без темы вид остаётся прежним. Единственный источник для
// canvasColors/col и для теста (test/render2d.test.js).
export const COL_DEFAULTS = {
  bg: '#161d28',
  grid: '#263040',
  empty: '#1b2430',
  block: '#4f8cff',
  piece: '#ffd166',
  next: '#6fdc8c',
  text: '#d7dce6',
  dim: '#8fa0b4',
};
// Какие цвета канваса берутся из CSS-переменных темы (остальные — запасные).
const THEME_COL = { bg: '--t-bg', empty: '--t-bg-secondary', text: '--t-text' };

// Применённые переменные темы для канваса (вызывает main.js после applyTheme).
let canvasVars = null;
export function applyCanvasTheme(vars) {
  canvasVars = vars && typeof vars === 'object' ? vars : null;
}

// Цвета канваса: «цвет темы или запасной». Чистая функция (D5): с явным
// vars не зависит от состояния модуля и не мутирует вход; без vars — текущие
// применённые переменные (applyCanvasTheme), без них — прежние цвета.
export function canvasColors(vars = null) {
  const src = vars && typeof vars === 'object' ? vars : canvasVars;
  const out = {};
  for (const [k, fb] of Object.entries(COL_DEFAULTS)) {
    const tv = THEME_COL[k];
    out[k] = tv && src && typeof src[tv] === 'string' && src[tv].trim() !== '' ? src[tv].trim() : fb;
  }
  return out;
}
const col = (name) => canvasColors()[name];

// Размер канваса под стакан board.w × board.h клеток — через sizeCanvas
// (лист 5, п.3.3): все fitBoardCanvas* и прямые записи canvas.width = …
// проходят через sizeCanvas; буфер = CSS×dpr, стиль CSS px, setTransform(dpr…).
export function fitBoardCanvas(canvas, board, cell = CELL) {
  const g = glassSize2d(board, cell);
  sizeCanvas(canvas, g.w, g.h);
}

export function drawBoard(ctx, board, piece, cell = CELL) {
  const c = cssSize(ctx); // лист 5: заливка фона по CSS-размеру, не по ctx.canvas.width
  ctx.fillStyle = col('bg');
  ctx.fillRect(0, 0, c.w, c.h);
  const w = board.w, h = board.h;
  // сетка: пустые клетки (рисуются первыми, чтобы не затирать занятые)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!board.occupied(x, y, 0)) cellRect(ctx, x, y, col('empty'), true, cell);
  }
  // занятые клетки
  for (const k of board.cells) {
    const p = k.split(',');
    cellRect(ctx, Number(p[0]), Number(p[1]), col('block'), false, cell);
  }
  // текущая фигура
  if (piece) {
    for (const c of board.pieceCells(piece)) {
      cellRect(ctx, c[0], c[1], col('piece'), false, cell);
    }
  }
  // рамка
  ctx.strokeStyle = col('grid');
  ctx.lineWidth = 2;
  ctx.strokeRect(PAD - 1, PAD - 1, w * cell + 2, h * cell + 2);
}

function cellRect(ctx, x, y, fill, gridOnly = false, cell = CELL) {
  const px = PAD + x * cell + 1;
  const py = PAD + y * cell + 1;
  const s = cell - 2;
  if (!gridOnly) {
    ctx.fillStyle = fill;
    ctx.fillRect(px, py, s, s);
  }
  ctx.fillStyle = col('grid');
  ctx.fillRect(px + s - 1, py, 1, s);   // правая
  ctx.fillRect(px, py + s - 1, s, 1);   // нижняя
}

// Лист 7: отрисовка массива занятых клеток (снимок соперника из state) —
// уменьшенный стакан соперника рисуется тем же цветом блока. Чистая функция.
export function drawCells(ctx, cells, cellPx = CELL, color = col('block')) {
  ctx.save();
  ctx.translate(PAD, PAD);
  for (const c of cells) {
    const x = c[0] ?? 0, y = c[1] ?? 0;
    const px = x * cellPx + 1;
    const py = y * cellPx + 1;
    ctx.fillStyle = color;
    ctx.fillRect(px, py, cellPx - 2, cellPx - 2);
  }
  ctx.restore();
}

export function drawNext(ctx, next, cell = CELL) {
  const c = cssSize(ctx); // лист 5: фон и центрирование по CSS-размеру, не по ctx.canvas.width
  ctx.fillStyle = col('bg');
  ctx.fillRect(0, 0, c.w, c.h);
  if (!next) return;
  const size = next.length;
  const offX = Math.floor((c.w - size * cell) / 2);
  const offY = Math.floor((c.h - size * cell) / 2);
  for (const c of next) {
    const px = offX + c[0] * cell + 1;
    const py = offY + c[1] * cell + 1;
    ctx.fillStyle = col('next');
    ctx.fillRect(px, py, cell - 2, cell - 2);
  }
}

export function drawHud(elScore, elLevel, elLines, game) {
  elScore.textContent = game.score;
  elLevel.textContent = game.level;
  elLines.textContent = game.lines;
}

export function showMsg(elMsg, elText, text) {
  if (!text) { elMsg.classList.remove('show'); return; }
  elText.textContent = text;
  elMsg.classList.add('show');
}

// Подпись-заглушка для 3D/PvP: что именно показываем в оверлее.
export function modeLabel(dim, mode) {
  if (dim === 3 && mode === 'pvp') return '3D + PvP: изометрия включена, два стакана на одной клавиатуре — будущий шаг.';
  if (dim === 3) return '3D-режим: изометрия. ←/→ по x · ↑/↓ по глубине · Q/A W/S E/D — повороты · Shift — мягкое падение · Пробел — сброс.';
  if (mode === 'pvp') return 'PvP (заглушка): выбор сохранён в настройках. Два стакана на одной клавиатуре — будущий шаг.';
  return '';
}
