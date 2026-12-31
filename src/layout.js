// Лист 4 (п.3.1, п.3.2, R1/R3/R5/R7): вписывание стакана в доступное поле
// (.field: clientWidth/clientHeight — всё место, которое ему осталось) и
// окна «следующая». Чистые функции без DOM и canvas — тестируются в
// test/layout.test.js. Никакой модели высот (HEADER_H, HUD_H, TOUCH_*,
// chromeHeight, touchRows, touchHeight) больше нет: размер поля измеряется
// в main.js (ResizeObserver на #field1/#field2) и передаётся как availW/availH.

import { glassSize2d } from './render2d.js';
import { glassSize3d } from './render3d.js';
import { ISO_COS, ISO_SIN } from './iso.js';

// Пределы клетки (п.3.1): наибольшая целая клетка из [MIN_CELL, MAX_CELL],
// при которой стакан помещается в availW×availH. Потолка «≤ CELL/ISO_CELL»
// НЕТ (решение оператора: на широком поле клетка растёт до MAX_CELL).
export const MIN_CELL = 4;
export const MAX_CELL = 96;

// Вписать стакан в availW×availH: наибольшая целая клетка от MAX_CELL вниз
// до MIN_CELL, при которой glassSize2d/3d(board, cell, view) ≤ avail.
// Чистая функция: board собирается из cols/rows/d; dim 2 → glassSize2d
// (без view), dim 3 → glassSize3d (с view). Если не влезает даже на
// MIN_CELL — честно отдаём MIN_CELL (не «прибиваем» к полю, не заглушка).
export function fitGlass({ dim, availW, availH, cols, rows, d, view } = {}) {
  const d2 = dim === 3 ? 3 : 2;
  const board = d2 === 3
    ? { w: cols ?? 6, h: rows ?? 12, d: d ?? 4 }
    : { w: cols ?? 10, h: rows ?? 20 };
  const glass = d2 === 3
    ? (c) => glassSize3d(board, c, view || 0)
    : (c) => glassSize2d(board, c);
  const w = Math.max(0, availW || 0);
  const h = Math.max(0, availH || 0);
  let cell = null;
  for (let c = MAX_CELL; c >= MIN_CELL; c--) {
    const g = glass(c);
    if (g.w <= w && g.h <= h) { cell = c; break; }
  }
  if (cell === null) cell = MIN_CELL; // не влезает — честный отказ
  const g = glass(cell);
  return { cell, canvasW: g.w, canvasH: g.h };
}

// Лист 4 (п.3.2): клетка окна «следующая». Канвас квадратный со стороной
// availPx (main.js: ширина панели минус поля на ПК, 44–48 px в полосе).
// Клетка — наибольшая целая из [MIN_CELL, MAX_CELL], при которой фигура
// размера pieceSize (по условию — до 6) помещается в квадрат availPx×availPx:
// 2D — pieceSize·cell ≤ availPx (drawNext центрирует фигуру без полей);
// 3D — размах проекции фигуры (кубы в [0,pieceSize) по x/z/y):
//   ширина  2·(pieceSize−1)·cell·ISO_COS  (x−z от −(s−1) до +(s−1)),
//   высота  (2·(pieceSize−1)·ISO_SIN + (pieceSize−1))·cell  (x+z и y вниз).
// При pieceSize ≤ 1 ограничений нет — наибольшая клетка MAX_CELL.
export function fitNext(availPx, pieceSize, dim) {
  const side = Math.max(0, availPx || 0);
  const s = Math.max(1, pieceSize || 1);
  let limit = Infinity;
  if (s > 1) {
    if (dim === 3) {
      limit = Math.min(
        side / (2 * (s - 1) * ISO_COS),
        side / (2 * (s - 1) * ISO_SIN + (s - 1)),
      );
    } else {
      limit = side / s;
    }
  }
  let cell = MAX_CELL;
  if (limit < MAX_CELL) cell = Math.max(MIN_CELL, Math.floor(limit));
  return { cell, side };
}

// Лист C (D2): сторона квадратного канваса окна «следующая». Чистая функция.
// «Панель» (сторона = ширина HUD − поля .wrap 16 px) — только когда HUD стоит
// колонкой сбоку от поля (ПК, соло, .wrap в две колонки "field hud"); в полосе
// над полем (pvp, net-узкое, узкое окно — шаблон "hud" auto "field") — всегда
// 44–48 px, какой бы широкой полоса ни была: 386 px при окне 420 не раздувает
// канвас и не съедает высоту поля, стаканы локального ПвП остаются равными.
export function nextSide(availPx, panel) {
  const px = Math.max(0, availPx || 0);
  if (panel) return Math.max(44, px - 16); // колонка сбоку: ширина − поля 16
  return Math.min(48, Math.max(44, px)); // полоса над полем: всегда 44–48 px
}

// Лист C (D3): размер поля из измерений элемента. Элемент есть — его
// clientWidth/clientHeight как есть, даже 0 (фолбэк на окно — только когда
// элемента нет: окружение без DOM). fitGlass при 0 не падает: честно отдаёт
// MIN_CELL (не влезает даже на MIN_CELL — честный отказ, не заглушка).
export function fieldSizePx({ clientW, clientH, elExists, fallbackW, fallbackH } = {}) {
  if (elExists) return { w: clientW ?? 0, h: clientH ?? 0 };
  return {
    w: fallbackW ?? ((typeof window !== 'undefined' && window.innerWidth) || 390),
    h: fallbackH ?? ((typeof window !== 'undefined' && window.innerHeight) || 844),
  };
}
