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

// Критерий готовности D4/D13: на ПК при окне 1280×800 (кнопок нет — #touchBtns
// скрыт, pointer:coarse не матчит) клетка не меньше прежней: CELL в 2D,
// в 3D — не меньше фактической до правки (11; ISO_CELL=24 физически не влезает:
// канвас 6×12 при 24 px = 678 px высоты + шапка 73 + поля 20 + HUD ≥ 90 > 800).
test('D13: ПК 1280×800 без кнопок — 2D клетка ≥ CELL, 3D ≥ прежней, сумма ≤ окна, канвас не шире доступной', () => {
  const PCW = 1280, PCH = 800;
  const maxW = PCW - 2 * (6 + 4);
  const f2 = fitGlass({ dim: 2, viewW: PCW, viewH: PCH, nBtns: 0, hudH: 90, touchH: 0, cols: 10, rows: 20 });
  assert.ok(f2.cell >= CELL, `ПК 2D: клетка ${f2.cell} меньше CELL ${CELL}`);
  assert.ok(f2.canvasW <= maxW, `ПК 2D: канвас ${f2.canvasW} шире доступной ${maxW}`);
  assert.ok(f2.glassH + f2.hudH + f2.touchH <= PCH, `ПК 2D: сумма ${f2.glassH + f2.hudH + f2.touchH} > ${PCH}`);
  assert.ok(f2.totalH <= PCH, `ПК 2D: вся колонка ${f2.totalH} > ${PCH}`);
  assert.equal(f2.touchH, 0); // на ПК кнопок в стеке нет — измеренная высота 0
  for (let view = 0; view < 4; view++) {
    const f3 = fitGlass({ dim: 3, viewW: PCW, viewH: PCH, nBtns: 0, hudH: 90, touchH: 0, w: 6, h: 12, d: 4, view });
    assert.ok(f3.cell >= 11, `ПК 3D view ${view}: клетка ${f3.cell} меньше прежней (11)`);
    assert.ok(f3.canvasW <= maxW, `ПК 3D view ${view}: канвас ${f3.canvasW} шире доступной ${maxW}`);
    assert.ok(f3.glassH + f3.hudH + f3.touchH <= PCH, `ПК 3D view ${view}: сумма ${f3.glassH + f3.hudH + f3.touchH} > ${PCH}`);
    assert.ok(f3.totalH <= PCH, `ПК 3D view ${view}: вся колонка ${f3.totalH} > ${PCH}`);
  }
});

// D4/D13: фактический путь — измеренные getBoundingClientRect() высоты шапки,
// HUD и #touchBtns (0 = блок скрыт, как на ПК) используются вместо модели;
// не измеренное (undefined) — фолбэк на константы (обратная совместимость).
test('D13: fitGlass с измерёнными высотами DOM и фолбэком на модель', () => {
  const meas = { headerH: 71, hudH: 182, touchH: 106 }; // телефон 3D после отрисовки
  const f = fitGlass({ dim: 3, viewW: 390, viewH: 844, nBtns: TOUCH_BTNS_3D, ...meas, w: 6, h: 12, d: 4, view: 0 });
  assert.equal(f.hudH, 182);   // фактический HUD, не модельный 186
  assert.equal(f.touchH, 106); // фактические кнопки, не модельный пересчёт
  assert.ok(f.totalH <= 844);
  const fm = fitGlass({ dim: 3, viewW: 390, viewH: 844, w: 6, h: 12, d: 4, view: 0 }); // без измерений — модель
  assert.equal(fm.hudH, HUD_H);
  assert.equal(fm.touchH, touchHeight(TOUCH_BTNS_3D, 390));
  // ПК: измеренный touchH=0 (кнопки скрыты) — в стеке нет кнопок, клетка не урезана
  const pc = fitGlass({ dim: 2, viewW: 1280, viewH: 800, nBtns: 0, hudH: 90, touchH: 0, cols: 10, rows: 20 });
  assert.equal(pc.touchH, 0);
  assert.ok(pc.cell >= CELL);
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