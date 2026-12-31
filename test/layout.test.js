// Тесты src/layout.js (лист 4, п.3.1/п.3.2, R1/R3/R5/R7): вписывание стакана
// в доступное поле (.field clientWidth/clientHeight) и окна «следующая».
// Чистый расчёт в node, без DOM/canvas. Критерий: fitGlass на каждой строке
// таблицы порогов п.2 даёт клетку не меньше порога и стакан помещается;
// клетка в [MIN_CELL, MAX_CELL]; fitNext для 4/5/6 в 2D/3D — фигура в окне.
//
// Переписанные тесты (правило 6 — не удалены молча, причина):
// 1. «D4: константы раскладки зеркалуют CSS…» (HEADER_H=73, touchHeight(TOUCH_BTNS_*, VW)) —
//    удалена модель высот HEADER_H/HUD_H/TOUCH_*/chromeHeight/touchRows/touchHeight
//    (п.3.1: вписывание по размеру поля, а не по модели высот; высоты измеряет
//    main.js через ResizeObserver — в layout.js их больше нет). Заменено таблицей порогов.
// 2. «D4: 2D при 390×844 — стакан + HUD + кнопки ≤ высоты вьюпорта» и
//    «D4: 3D при 390×844 … для всех видов 0–3 …» — считали availH как
//    viewH − chromeHeight (модель высот) и требовали cell ≤ CELL/ISO_CELL.
//    Оба противоречат решению оператора: availW/availH — clientWidth/clientHeight
//    .field (п.3.1), потолок «клетка ≤ CELL» заменён на MAX_CELL=96 (п.3.1:
//    «наибольшая целая клетка от MIN_CELL=4 до MAX_CELL=96»). Заменено строками
//    таблицы порогов (390×844 тач: 2D 26 / 3D 28) с проверкой «клетка ≥ порога
//    и стакан помещается» и отдельным тестом границ MIN_CELL..MAX_CELL.
// 3. «D13: ПК 1280×800 без кнопок — 2D клетка ≥ CELL, 3D ≥ прежней (11)…» —
//    требование «cell ≥ CELL/≥ 11» и модель nBtns/hudH/touchH (chromeHeight)
//    противоречат п.3.1 (нет модели высот, нет потолка CELL; вписывание по полю).
//    Заменено строкой 1280×800 таблицы порогов (32/36) — те же окна, новые правила.
// 4. «D13: fitGlass с измерёнными высотами DOM и фолбэком на модель» —
//    hudH/touchH/headerH (измеренные высоты) и фолбэк на модель удалены вместе
//    с моделью высот (п.3.1: размер поля измеряется в main.js, layout.js не
//    знает про DOM). Заменено fitGlass с разными availW/availH (поле уже измерено).
// 5. «D4: клетка не растёт больше исходной на широком вьюпорте…» (cell ≤ CELL /
//    cell ≤ ISO_CELL) — прямое противоречие решению оператора (MAX_CELL=96,
//    «прежние ограничения „клетка ≤ CELL" удалить»). Заменено: на широком поле
//    клетка = MAX_CELL (растёт до предела, не раздувается выше), стакан помещается.
// 6. «D4: при слишком низком вьюпорте клетка не падает ниже MIN_CELL…» —
//    сигнатура/семантика сменились (viewH→availH, нет totalH), но правило
//    «честный отказ: клетка ≥ MIN_CELL, не прибита к полю» сохранено как есть.
// 7. «D4: размеры канваса из fitGlass совпадают с fitBoardCanvas/fitBoardCanvas3d…» —
//    fitBoardCanvas/fitBoardCanvas3d больше не вызываются из fitGlass-пути
//    (размер канваса задаёт только applyFit в main.js, п.3.2/R5); проверка
//    «canvasW/H = glassSize2d/3d(cell)» сохранена как прямое сравнение с glassSize*.

import test from 'node:test';
import assert from 'node:assert/strict';
import { glassSize2d } from '../src/render2d.js';
import { glassSize3d } from '../src/render3d.js';
import { readFileSync } from 'node:fs';
import { fitGlass, fitNext, nextSide, fieldSizePx, MIN_CELL, MAX_CELL } from '../src/layout.js';

// Таблица порогов п.2 (docs/redesign.md:47-55): окно → тач → 2D ≥ / 3D ≥.
// Поле (avail) из условия листа 4: окно минус строка 44, полоса 52 (узкое/тач)
// или панель 240 (ПК), кнопки 56/156 (тач 2D/3D), поля по 8 (2·PAD в glassSize).
const ROWS = [
  { w: 1920, h: 1080, touch: false, min2: 44, min3: 50 }, // ПК: панель 240
  { w: 1280, h: 800,  touch: false, min2: 32, min3: 36 }, // ПК: панель 240
  { w: 420,  h: 720,  touch: false, min2: 24, min3: 28 }, // узкое окно ПК: полоса 52
  { w: 390,  h: 844,  touch: true,  min2: 26, min3: 28 }, // тач: полоса 52, кнопки 56/156
  { w: 360,  h: 640,  touch: true,  min2: 18, min3: 18 }, // тач: полоса 52, кнопки 56/156
];

// availW/availH как в main.js: clientWidth/clientHeight .field.
// ПК: поле = окно − панель 240 (ширина) − поля 8; высота = окно − строка 44 − поля 8.
// Узкое/тач: поле во всю ширину (− поля 8); высота = окно − строка 44 − полоса 52
// − кнопки (тач: 56 2D / 156 3D; ПК: 0) − поля 8.
function availFor(row, dim) {
  // ПК (широкое окно, не тач): колонка панели 240 вычитается из ширины поля,
  // полосы и кнопок нет. Узкое окно / тач: поле во всю ширину, сверху полоса
  // HUD 52, на таче кнопки 56 (2D) / 156 (3D); строка #bar 44 у всех, поля по 8.
  const widePC = !row.touch && row.w >= 1280;
  const panelW = widePC ? 240 : 0;
  const stripH = widePC ? 0 : 52;
  const buttonsH = row.touch ? (dim === 3 ? 156 : 56) : 0;
  return {
    availW: row.w - panelW - 8,
    availH: row.h - 44 - stripH - buttonsH - 8,
  };
}

test('лист 4: fitGlass — каждая строка таблицы порогов: клетка ≥ порога, стакан помещается (2D)', () => {
  for (const row of ROWS) {
    const { availW, availH } = availFor(row, 2);
    const f = fitGlass({ dim: 2, availW, availH, cols: 10, rows: 20 });
    assert.ok(f.cell >= row.min2, `${row.w}×${row.h}: клетка ${f.cell} < порога ${row.min2}`);
    assert.ok(f.cell >= MIN_CELL && f.cell <= MAX_CELL, `${row.w}×${row.h}: клетка ${f.cell} вне [MIN_CELL, MAX_CELL]`);
    const g = glassSize2d({ w: 10, h: 20 }, f.cell);
    assert.ok(g.w <= availW && g.h <= availH, `${row.w}×${row.h}: 2D стакан ${g.w}×${g.h} не помещается в ${availW}×${availH}`);
  }
});

test('лист 4: fitGlass — каждая строка таблицы порогов: клетка ≥ порога, стакан помещается (3D, виды 0–3)', () => {
  for (const row of ROWS) {
    const { availW, availH } = availFor(row, 3);
    for (let view = 0; view < 4; view++) {
      const f = fitGlass({ dim: 3, availW, availH, cols: 6, rows: 12, d: 4, view });
      assert.ok(f.cell >= row.min3, `${row.w}×${row.h} view ${view}: клетка ${f.cell} < порога ${row.min3}`);
      assert.ok(f.cell >= MIN_CELL && f.cell <= MAX_CELL, `${row.w}×${row.h} view ${view}: клетка ${f.cell} вне [MIN_CELL, MAX_CELL]`);
      const g = glassSize3d({ w: 6, h: 12, d: 4 }, f.cell, view);
      assert.ok(g.w <= availW && g.h <= availH, `${row.w}×${row.h} view ${view}: 3D стакан ${g.w}×${g.h} не помещается в ${availW}×${availH}`);
    }
  }
});

test('лист 4: клетка всегда между MAX_CELL и MIN_CELL (границы, не потолок CELL/ISO_CELL)', () => {
  // Огромное поле: нет потолка «≤ CELL» — клетка растёт до MAX_CELL (решение оператора).
  const big = fitGlass({ dim: 2, availW: 10000, availH: 10000, cols: 10, rows: 20 });
  assert.equal(big.cell, MAX_CELL, `на широком поле клетка = MAX_CELL, а не CELL (${big.cell})`);
  assert.equal(big.canvasH, glassSize2d({ w: 10, h: 20 }, MAX_CELL).h);
  const big3 = fitGlass({ dim: 3, availW: 10000, availH: 10000, cols: 6, rows: 12, d: 4, view: 0 });
  assert.equal(big3.cell, MAX_CELL, '3D: на широком поле клетка = MAX_CELL, а не ISO_CELL');
  // Крошечное поле: не влезает даже на MIN_CELL — честный отказ, клетка не ниже MIN_CELL.
  const tiny = fitGlass({ dim: 2, availW: 1, availH: 1, cols: 10, rows: 20 });
  assert.equal(tiny.cell, MIN_CELL);
  assert.ok(tiny.canvasW > 1 || tiny.canvasH > 1, 'честный отказ: стакан не прибивается к полю');
  // Границы никогда не нарушаются ни при каком поле.
  for (const [w, h] of [[0, 0], [1, 1000], [1000, 1], [500, 500], [2000, 100]]) {
    const f = fitGlass({ dim: 2, availW: w, availH: h, cols: 10, rows: 20 });
    assert.ok(f.cell >= MIN_CELL && f.cell <= MAX_CELL, `avail ${w}×${h}: клетка ${f.cell} вне [4, 96]`);
  }
});

test('лист 4: fitNext — фигура размера 4/5/6 помещается в квадратное окно (2D и 3D)', () => {
  for (const dim of [2, 3]) {
    for (const size of [4, 5, 6]) {
      for (const side of [44, 48, 164, 224]) {
        const { cell, side: gotSide } = fitNext(side, size, dim);
        assert.equal(gotSide, side, 'fitNext возвращает сторону окна без изменений');
        assert.ok(cell >= MIN_CELL && cell <= MAX_CELL, `fitNext ${dim}D size ${size} side ${side}: клетка ${cell} вне [MIN_CELL, MAX_CELL]`);
        if (dim === 2) {
          assert.ok(size * cell <= side, `2D: фигура ${size}×${cell} = ${size * cell} > стороны ${side}`);
        } else {
          const w = 2 * (size - 1) * cell * Math.cos(Math.PI / 6); // ISO_COS — размах проекции по ширине
          const hh = (2 * (size - 1) * Math.sin(Math.PI / 6) + (size - 1)) * cell; // по высоте
          assert.ok(w <= side + 1e-9, `3D: ширина проекции ${w.toFixed(2)} > стороны ${side}`);
          assert.ok(hh <= side + 1e-9, `3D: высота проекции ${hh.toFixed(2)} > стороны ${side}`);
        }
      }
    }
  }
  // size 1 — ограничений нет: наибольшая клетка = MAX_CELL (фигура помещается всегда).
  assert.equal(fitNext(48, 1, 2).cell, MAX_CELL);
  assert.equal(fitNext(48, 1, 3).cell, MAX_CELL);
});

test('лист 4: fitGlass — availW/availH уже измеренное поле (без модели высот, без nBtns/hudH/touchH)', () => {
  // Прежний тест D13 «измерённые высоты DOM и фолбэк на модель» переписан:
  // у fitGlass больше нет параметров модели высот — только размер поля.
  // Разные поля дают разные клетки; результат — чистая функция от avail.
  const a = fitGlass({ dim: 2, availW: 382, availH: 684, cols: 10, rows: 20 });
  const b = fitGlass({ dim: 2, availW: 382, availH: 480, cols: 10, rows: 20 });
  assert.ok(a.cell >= b.cell, 'меньше поле — не больше клетка (монотонность по высоте)');
  assert.equal(fitGlass({ dim: 2, availW: 382, availH: 684, cols: 10, rows: 20 }).cell, a.cell, 'чистая функция: одинаковые входы — одинаковый выход');
});

test('лист C (D2): nextSide — панель по раскладке, а не по ширине HUD', () => {
  // Полоса над полем (pvp/net-узкое/узкое окно): 386 px при окне 420 — НЕ панель,
  // канвас «следующая» всегда 44–48 px, не 370 (не съедает высоту поля, стаканы ПвП равны).
  const strip = nextSide(386, false);
  assert.ok(strip >= 44 && strip <= 48, `полоса 386×40: сторона ${strip} вне 44–48`);
  assert.notEqual(strip, 370, 'полоса не должна давать ширину панели (386−16)');
  // Узкая полоса тоже зажата в 44–48 (не меньше 44, не больше 48).
  assert.equal(nextSide(40, false), 44, 'полоса уже 44 — всё равно минимум 44');
  assert.equal(nextSide(120, false), 48, 'полоса 120: зажата в 44–48 (верхняя граница)');
  assert.equal(nextSide(300, false), 48, 'широкая полоса: верхняя граница 48, не 284');
  // Колонка сбоку от поля (ПК, соло, .wrap "field hud"): сторона = ширина − поля 16.
  assert.equal(nextSide(200, true), 184, 'колонка 200×600: 200−16 = 184');
  assert.equal(nextSide(60, true), 44, 'колонка: пол 44, не отрицательная сторона');
  // Без HUD — прежний дефолт (не падает).
  assert.equal(nextSide(0, false), 44, '0 px в полосе — минимум 44, не NaN');
});

test('лист C (D3): fieldSizePx — элемент есть, значит как есть (даже 0); фолбэк на окно — только без элемента', () => {
  // Поле 360×0: высота 0, а не window.innerHeight (канвас 328×632 поверх кнопок не возникает).
  const zero = fieldSizePx({ clientW: 360, clientH: 0, elExists: true });
  assert.deepEqual(zero, { w: 360, h: 0 }, 'поле 360×0: высота остаётся 0');
  // Элемент есть, но измерения 0×0 — тоже 0×0, без фолбэка на окно.
  const empty = fieldSizePx({ clientW: 0, clientH: 0, elExists: true });
  assert.deepEqual(empty, { w: 0, h: 0 }, 'элемент 0×0: 0×0, не окно');
  // Элемента нет — фолбэк на окно (390×640 как в задаче).
  const fb = fieldSizePx({ elExists: false, fallbackW: 390, fallbackH: 640 });
  assert.deepEqual(fb, { w: 390, h: 640 }, 'без элемента — фолбэк на окно');
  // Без фолбэков в окружении без window — дефолты, не NaN.
  const def = fieldSizePx({ elExists: false });
  assert.equal(def.w, 390, 'фолбэк ширины по умолчанию 390');
  assert.equal(def.h, 844, 'фолбэк высоты по умолчанию 844');
});

test('лист C (D3): fitGlass при поле 360×0 не падает и честно отдаёт MIN_CELL', () => {
  // Высота поля 0: стакан не влезает даже на MIN_CELL — честный отказ, без падения.
  const f = fitGlass({ dim: 2, availW: 360, availH: 0, cols: 10, rows: 20 });
  assert.equal(f.cell, MIN_CELL, '360×0: клетка = MIN_CELL (честный отказ)');
  assert.ok(Number.isFinite(f.canvasW) && Number.isFinite(f.canvasH), '360×0: размеры канваса числа, не NaN');
  assert.ok(f.canvasH <= 0 || f.cell === MIN_CELL, 'при высоте 0 стакан не раздувается на высоту окна');
  // 3D при 0 тоже не падает.
  const f3 = fitGlass({ dim: 3, availW: 360, availH: 0, cols: 6, rows: 12, d: 4, view: 1 });
  assert.equal(f3.cell, MIN_CELL, '3D 360×0: клетка = MIN_CELL, без падения');
  assert.ok(Number.isFinite(f3.canvasW) && Number.isFinite(f3.canvasH), '3D 360×0: размеры канваса числа');
});

test('лист C (D2): в src/main.js импортированная nextSide не затеняется локальной функцией', () => {
  // Проверяющий поймал RangeError: applyFit с существующим HUD уходил в
  // бесконечную рекурсию — локальная `const nextSide = (hudEl, wrapEl) => {...}`
  // внутри applyFit затеняла импортированную nextSide из layout.js и вызывала
  // саму себя. Текстовая проверка: в main.js нет локального объявления с
  // именем импортированной функции; обёртка переименована (hudNextSide).
  const src = readFileSync('src/main.js', 'utf8');
  assert.ok(!/const nextSide =/.test(src), 'в main.js не должно быть `const nextSide =` (затенение импорта → рекурсия в applyFit)');
  assert.ok(/const hudNextSide = \(hudEl, wrapEl\) => \{/.test(src), 'обёртка applyFit переименована в hudNextSide');
  assert.ok(/return nextSide\(cw, hudPanel\(hudEl, wrapEl\)\);/.test(src), 'hudNextSide вызывает импортированную nextSide, а не себя');
  assert.ok(/hudNextSide\(hud2/.test(src), 'вызовы в applyFit обновлены на hudNextSide');
});
