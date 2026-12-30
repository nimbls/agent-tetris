// Тесты src/layout.js (лист D4): вписывание стакана в вьюпорт телефона 390×844
// по высоте вместе с шапкой, HUD и экранными кнопками — 2D и 3D. Чистый расчёт
// размеров в node, без DOM/canvas. Критерий готовности: при вьюпорте 390×844
// сумма высот стакана (канвас), HUD и кнопок ≤ высоты вьюпорта, канвас не
// шире доступной ширины, клетка не больше исходной (CELL/ISO_CELL) и не меньше 4.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CELL, fitBoardCanvas, glassSize2d } from '../src/render2d.js';
import { fitBoardCanvas3d, glassSize3d } from '../src/render3d.js';
import { ISO_CELL } from '../src/iso.js';
import {
  fitGlass, HEADER_H, HUD_H, touchHeight, TOUCH_BTNS_2D, TOUCH_BTNS_3D, MIN_CELL,
} from '../src/layout.js';

const VW = 390, VH = 844; // телефон из описания D4

test('D4: константы раскладки зеркалуют CSS (не разъехались с index.html)', () => {
  // index.html:15 header padding 6*2 + controls min-height 44 (:19) + .hint margin 6 (:85)
  assert.equal(HEADER_H, 73);
  // index.html:41-42 #touchBtns: padding 6*2, gap 6, .t-btn min-height 44
  assert.equal(touchHeight(TOUCH_BTNS_2D, VW), 2 * 6 + 44);        // 6 кнопок в 1 ряд (370/50 = 7)
  assert.equal(touchHeight(TOUCH_BTNS_3D, VW), 2 * 6 + 2 * 44 + 6); // 14 кнопок → 2 ряда
});

test('D4: 2D при 390×844 — стакан + HUD + кнопки ≤ высоты вьюпорта', () => {
  const f = fitGlass({ dim: 2, viewW: VW, viewH: VH, cols: 10, rows: 20 });
  assert.ok(f.cell >= MIN_CELL && f.cell <= CELL, `клетка ${f.cell} вне [4, CELL]`);
  assert.ok(f.canvasW <= VW - 2 * (6 + 4), `канвас шире вьюпорта: ${f.canvasW}`);
  // критерий из задачи: сумма высот стакана, HUD и кнопок ≤ высоты вьюпорта
  assert.ok(f.glassH + f.hudH + f.touchH <= VH, `2D: стакан ${f.glassH} + HUD ${f.hudH} + кнопки ${f.touchH} = ${f.glassH + f.hudH + f.touchH} > ${VH}`);
  // и вся колонка (с шапкой и полями) тоже без прокрутки
  assert.ok(f.totalH <= VH, `2D: вся колонка ${f.totalH} > ${VH}`);
});

test('D4: 3D при 390×844 — для всех видов 0–3 стакан + HUD + кнопки ≤ высоты вьюпорта', () => {
  for (let view = 0; view < 4; view++) {
    const f = fitGlass({ dim: 3, viewW: VW, viewH: VH, w: 6, h: 12, d: 4, view });
    assert.ok(f.cell >= MIN_CELL && f.cell <= ISO_CELL, `view ${view}: клетка ${f.cell} вне [4, ISO_CELL]`);
    assert.ok(f.canvasW <= VW - 2 * (6 + 4), `view ${view}: канвас шире вьюпорта: ${f.canvasW}`);
    assert.ok(f.glassH + f.hudH + f.touchH <= VH, `view ${view}: стакан ${f.glassH} + HUD ${f.hudH} + кнопки ${f.touchH} = ${f.glassH + f.hudH + f.touchH} > ${VH}`);
    assert.ok(f.totalH <= VH, `view ${view}: вся колонка ${f.totalH} > ${VH}`);
  }
});

test('D4: клетка не растёт больше исходной на широком вьюпорте (только вписывание, не раздувание)', () => {
  const f2 = fitGlass({ dim: 2, viewW: 1200, viewH: 900, cols: 10, rows: 20 });
  assert.ok(f2.cell <= CELL, `2D: клетка раздута до ${f2.cell}`);
  assert.equal(f2.canvasH, glassSize2d({ w: 10, h: 20 }, f2.cell).h);
  const f3 = fitGlass({ dim: 3, viewW: 1200, viewH: 900, w: 6, h: 12, d: 4, view: 0 });
  assert.ok(f3.cell <= ISO_CELL, `3D: клетка раздута до ${f3.cell}`);
  assert.equal(f3.canvasH, glassSize3d({ w: 6, h: 12, d: 4 }, f3.cell, 0).h);
});

test('D4: при слишком низком вьюпорте клетка не падает ниже MIN_CELL (честный отказ, не заглушка)', () => {
  const f = fitGlass({ dim: 2, viewW: VW, viewH: 200, cols: 10, rows: 20 });
  assert.ok(f.cell >= MIN_CELL);
  assert.ok(f.totalH > 200); // честно: не влезает — не «прибили» к вьюпорту
});

test('D4: размеры канваса из fitGlass совпадают с fitBoardCanvas/fitBoardCanvas3d при той же клетке', () => {
  const f2 = fitGlass({ dim: 2, viewW: VW, viewH: VH, cols: 10, rows: 20 });
  const cv2 = { width: 0, height: 0 };
  fitBoardCanvas(cv2, { w: 10, h: 20 }, f2.cell);
  assert.equal(cv2.width, f2.canvasW);
  assert.equal(cv2.height, f2.canvasH);
  for (let view = 0; view < 4; view++) {
    const f3 = fitGlass({ dim: 3, viewW: VW, viewH: VH, w: 6, h: 12, d: 4, view });
    const cv3 = { width: 0, height: 0 };
    fitBoardCanvas3d(cv3, { w: 6, h: 12, d: 4 }, f3.cell, view);
    assert.equal(cv3.width, f3.canvasW, `view ${view}: ширина`);
    assert.equal(cv3.height, f3.canvasH, `view ${view}: высота`);
  }
});