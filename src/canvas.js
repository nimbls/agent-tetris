// Лист 5 (п.3.3, R6): HiDPI-размер канваса и попадания в CSS-пикселях.
// Единственный источник установки размера канваса: буфер = CSS-размер × dpr
// (dpr = min(devicePixelRatio || 1, 2)), CSS-размер — style width/height в px,
// перед рисованием ctx.setTransform(dpr, 0, 0, dpr, 0, 0). Все координаты
// рисования и попаданий — CSS-пиксели: попадание — clientX − rect.left БЕЗ
// деления на canvas.width / rect.width (R6). fitBoardCanvas*/fitBoardCanvas3d
// и прямые записи canvas.width = … в main.js (applyFit, окно «следующая»)
// идут через sizeCanvas; заливка фона и центрирование drawBoard/drawBoard3d/
// drawNext* — по CSS-размеру (cssSize), а не по ctx.canvas.width.

import { CELL } from './render2d.js';

// sizeCanvas(canvas, cssW, cssH, dpr) → ctx (п.3.3): буфер cssW·dpr / cssH·dpr,
// стиль cssW/cssH px, перед рисованием setTransform(dpr, 0, 0, dpr, 0, 0).
// dpr по умолчанию — min(devicePixelRatio || 1, 2) (окружение без DPR → 1).
// Не падает без DOM (подставной канвас без style/dataset/getContext):
// фолбэки на атрибутах, ctx может быть null (тесты геометрии render3d).
export function sizeCanvas(canvas, cssW, cssH, dpr) {
  const d = Math.min(dpr !== undefined ? dpr : (globalThis.devicePixelRatio || 1), 2);
  const w = Math.round(cssW * d);
  const h = Math.round(cssH * d);
  canvas.width = w;    // буфер cssW·dpr (п.3.3)
  canvas.height = h;
  if (canvas.style) {           // DOM-канвас: CSS-размер 1:1 с вписыванием
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
  }
  if (canvas.dataset) {         // CSS-размер для рисования/геометрии (CSS-пиксели)
    canvas.dataset.cssW = String(cssW);
    canvas.dataset.cssH = String(cssH);
  }
  let ctx = null;
  if (typeof canvas.getContext === 'function') {
    try { ctx = canvas.getContext('2d'); } catch { ctx = null; }
  }
  if (ctx && typeof ctx.setTransform === 'function') ctx.setTransform(d, 0, 0, d, 0, 0);
  return ctx;
}

// toCanvasPoint(ev, canvas) → {x, y} в CSS-пикселях (п.3.3, R6): clientX −
// rect.left, БЕЗ деления на canvas.width / rect.width — не зависит от dpr.
export function toCanvasPoint(ev, canvas) {
  const r = (canvas && typeof canvas.getBoundingClientRect === 'function')
    ? canvas.getBoundingClientRect() : { left: 0, top: 0 };
  return {
    x: (ev && ev.clientX !== undefined ? ev.clientX : 0) - r.left,
    y: (ev && ev.clientY !== undefined ? ev.clientY : 0) - r.top,
  };
}

// CSS-размер канваса для рисования (заливка фона, центрирование, прижим
// стрелок): dataset.cssW/cssH от sizeCanvas; фолбэк — атрибуты буфера
// (при dpr=1 это то же самое; подставные канвасы тестов без dataset).
// Принимает и ctx (ctx.canvas), и сам элемент.
export function cssSize(canvas) {
  const el = (canvas && canvas.canvas) ? canvas.canvas : canvas;
  if (el && el.dataset) {
    const w = parseFloat(el.dataset.cssW);
    const h = parseFloat(el.dataset.cssH);
    if (!Number.isNaN(w) && !Number.isNaN(h)) return { w, h };
  }
  return { w: (el && el.width) || 0, h: (el && el.height) || 0 };
}

// Шаг «клетка» для жестов (main.js: boardCellPx, п.3.3/R6): вписанная клетка
// applyFit (CSS-пиксели). НЕ зависит от dpr: буфер = CSS×dpr, а старое
// w·fitCell/bufW при dpr=2 давало бы fitCell/2 — жесты промахивались бы.
// Фолбэк до первого applyFit — CELL (прежний дефолт).
export function cellStepPx({ fitCell } = {}) {
  return fitCell || CELL;
}
