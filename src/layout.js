// D4: вписывание стакана (2D и 3D) в вьюпорт по высоте вместе с шапкой, HUD и
// экранными кнопками. Чистая функция без DOM и canvas — тестируется в
// test/layout.test.js. Все константы зеркалируют CSS index.html (правила
// @media max-width:480px и pointer:coarse) и должны меняться вместе с ним.
//
// Модель вертикального стека одного стакана (index.html:113-142, #wrap1):
//   header (index.html:15-19, :85) + #stage padding 6 (:24) + .wrap padding 4 (:25)
//   + канвас стакана (fitBoardCanvas / fitBoardCanvas3d) + #touchBtns (:41-42)
//   + #hud (:28-29, :85) + .wrap padding 4 + #stage padding 6
// #hint1/#hint2 (подсказка клавиатуры) на телефоне скрыты (index.html, новое
// правило) — в высоту стека не входят. #msg — position:fixed, поток не трогает.

import { CELL, PAD, glassSize2d } from './render2d.js';
import { glassSize3d } from './render3d.js';
import { ISO_CELL } from './iso.js';

// --- константы раскладки (зеркало CSS index.html; менять вместе с ним)
export const HEADER_H = 73;  // header: pad 6*2 (:15) + controls min-height 44 (:19)
                             // + netStatus .hint margin-top 6 (:85) + строка 12px*1.4≈17
export const STAGE_PAD = 6;  // #stage padding (:24)
export const WRAP_PAD = 4;   // .wrap padding (:25)
export const HUD_H = 186;    // #hud: счёт 18px*1.4≈25 + уровень·линии 17 + рекорд 25
                             // + «Следующая фигура» 17 + margin-top 6 (:85) + #next
                             // max-height 96 на телефоне (новое CSS) = 25+17+25+23+96
export const TOUCH_BTN = 44; // .t-btn min-width/min-height (:42)
export const TOUCH_GAP = 6;  // #touchBtns gap (:41)
export const TOUCH_PAD = 6;  // #touchBtns padding (:41)
export const TOUCH_SLOT = TOUCH_BTN + TOUCH_GAP; // px на кнопку в ряду (44+6)
// Число видимых экранных кнопок в соло-раскладке (index.html:116-133):
// без data-dim — в обоих режимах; data-dim="2" — только 2D; data-dim="3" — только 3D.
export const TOUCH_BTNS_2D = 6;  // left right ↓ ⤓ ⟳ ⏸
export const TOUCH_BTNS_3D = 14; // + ⤊ ⤋, 6×rot, ⟲ ⟳

// Кнопки в ряду: ширина контента #wrap = viewW - 2*(STAGE_PAD+WRAP_PAD).
export function touchRows(nBtns, viewW) {
  const perRow = Math.max(1, Math.floor(Math.max(0, viewW - 2 * (STAGE_PAD + WRAP_PAD)) / TOUCH_SLOT));
  return Math.ceil(nBtns / perRow);
}

// Высота #touchBtns: padding 6*2 + ряды кнопок (44) + gap между рядами (6).
export function touchHeight(nBtns, viewW) {
  const r = touchRows(nBtns, viewW);
  return 2 * TOUCH_PAD + r * TOUCH_BTN + (r - 1) * TOUCH_GAP;
}

// Фиксированная часть высоты стека без канваса стакана.
// Если переданы измеренные высоты (getBoundingClientRect после отрисовки),
// используются они, а не модель: headerH — шапка, hudH — #hud, touchH —
// #touchBtns (0 = блок скрыт, как на ПК). Не измеренное (undefined) — модель.
export function chromeHeight(nBtns, viewW, { headerH, hudH, touchH, stagePad, wrapPad } = {}) {
  const hH = headerH !== undefined ? headerH : HEADER_H;
  const hud = hudH !== undefined ? hudH : HUD_H;
  const tH = touchH !== undefined ? touchH : touchHeight(nBtns, viewW);
  const sP = stagePad !== undefined ? stagePad : STAGE_PAD;
  const wP = wrapPad !== undefined ? wrapPad : WRAP_PAD;
  return hH + 2 * sP + 2 * wP + tH + hud;
}

// Максимальный размер клетки, при котором стакан (канвас) вписывается:
// ширина канваса ≤ доступной ширины, высота канваса ≤ viewH - chromeHeight.
// Клетка никогда не растёт больше исходной (CELL / ISO_CELL) и не меньше 4 px
// (иначе играть бессмысленно — на совсем низком вьюпорте просто не влезет).
export const MIN_CELL = 4;

export function fitGlass(opts = {}) {
  const dim = opts.dim === 3 ? 3 : 2;
  const viewW = Math.max(1, opts.viewW || 390);
  const viewH = Math.max(1, opts.viewH || 844);
  const cols = opts.cols ?? (dim === 3 ? 6 : 10);
  const rows = opts.rows ?? (dim === 3 ? 12 : 20);
  const d = opts.d ?? (dim === 3 ? 4 : 1);
  const view = dim === 3 ? (opts.view || 0) : 0;
  const maxCell = dim === 3 ? ISO_CELL : CELL;
  // Число кнопок: явный признак (измеренная видимость #touchBtns на устройстве),
  // иначе модель по размерности (обратная совместимость).
  const nBtns = opts.nBtns !== undefined ? opts.nBtns : (dim === 3 ? TOUCH_BTNS_3D : TOUCH_BTNS_2D);
  const fixedH = chromeHeight(nBtns, viewW, {
    headerH: opts.headerH, hudH: opts.hudH, touchH: opts.touchH,
    stagePad: opts.stagePad, wrapPad: opts.wrapPad,
  });
  const maxGlassH = Math.max(0, viewH - fixedH);
  const maxGlassW = Math.max(0, viewW - 2 * (STAGE_PAD + WRAP_PAD));
  const board = dim === 3 ? { w: cols, h: rows, d } : { w: cols, h: rows };
  const glass = dim === 3 ? (c) => glassSize3d(board, c, view) : (c) => glassSize2d(board, c);
  let cell = null;
  for (let c = maxCell; c >= MIN_CELL; c--) {
    const g = glass(c);
    if (g.w <= maxGlassW && g.h <= maxGlassH) { cell = c; break; }
  }
  if (cell === null) cell = MIN_CELL; // не влезает даже на минимальной клетке — честно отдаём размер
  const g = glass(cell);
  const usedHud = opts.hudH !== undefined ? opts.hudH : HUD_H;
  const usedTouch = opts.touchH !== undefined ? opts.touchH : touchHeight(nBtns, viewW);
  return {
    cell,
    canvasW: g.w,
    canvasH: g.h,
    totalH: fixedH + g.h,      // вся колонка: шапка + поля + стакан + кнопки + HUD
    glassH: g.h,               // только канвас стакана
    hudH: usedHud,             // только HUD (фактический или модельный)
    touchH: usedTouch,         // только экранные кнопки (фактические; 0 = скрыты)
    fixedH,
  };
}