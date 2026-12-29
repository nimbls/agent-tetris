// Тесты src/touch.js (лист 1): распознавание жестов без DOM по
// последовательности {x, y, t} (px, мс). Команды игры: rotate (тап),
// left/right (свайп на шаг ширины клетки), soft (свайп вниз),
// hard (быстрый свайп вниз). node:test, без зависимостей.
import test from 'node:test';
import assert from 'node:assert/strict';
import { recognizeGesture, recognizeGestures, TOUCH_COMMANDS, TOUCH_THRESHOLDS } from '../src/touch.js';

const cell = TOUCH_THRESHOLDS.cellPx; // 25 — ширина клетки

// Точка жеста. t — мс от начала жеста.
function pt(x, y, t) { return { x, y, t }; }

// --- Тап (поворот) ------------------------------------------------------------

test('тап короткий и малый → rotate', () => {
  assert.equal(recognizeGesture([pt(100, 200, 0), pt(102, 201, 120)]), 'rotate');
  assert.equal(recognizeGesture([pt(0, 0, 0)]), 'rotate'); // одна точка — тоже тап
});

test('тап со сдвигом больше maxTapPx, но меньше половины клетки → не команда', () => {
  assert.equal(recognizeGesture([pt(100, 200, 0), pt(111, 200, 100)]), null);
});

test('тап длиннее maxTapMs → не команда', () => {
  assert.equal(recognizeGesture([pt(100, 200, 0), pt(101, 200, 400)]), null);
});

// --- Свайп влево/вправо: сдвиг на клетку за шаг ширины клетки ------------------

test('свайп вправо на полторы клетки → right', () => {
  assert.equal(recognizeGesture([pt(50, 300, 0), pt(50 + cell * 1.5, 301, 200)]), 'right');
});

test('свайп влево на одну клетку → left', () => {
  assert.equal(recognizeGesture([pt(100, 300, 0), pt(100 - cell, 299, 200)]), 'left');
});

test('свайп меньше половины клетки не считается сдвигом (и не тап — дольше maxTapMs)', () => {
  assert.equal(recognizeGesture([pt(100, 300, 0), pt(100 + cell * 0.4, 300, 400)]), null);
});

test('свайп вправо медленный (дольше quickDropMs) всё равно right, не hard', () => {
  assert.equal(recognizeGesture([pt(50, 300, 0), pt(50 + cell * 2, 300, 900)]), 'right');
});

// --- Свайп вниз: мягкое падение / быстрый сброс -------------------------------

test('свайп вниз на клетку, умеренно → soft', () => {
  assert.equal(recognizeGesture([pt(100, 100, 0), pt(100, 100 + cell * 2, 500)]), 'soft');
});

test('быстрый свайп вниз (быстрее quickDropMs, ≥ minQuickDropPx) → hard', () => {
  assert.equal(recognizeGesture([pt(100, 100, 0), pt(101, 100 + 40, 120)]), 'hard');
});

test('быстрый свайп вниз, но короче minQuickDropPx → soft, не hard', () => {
  assert.equal(recognizeGesture([pt(100, 100, 0), pt(100, 100 + 20, 120)]), 'soft');
});

test('свайп вверх → не команда', () => {
  assert.equal(recognizeGesture([pt(100, 300, 0), pt(100, 250, 200)]), null);
});

// --- Диагонали и шум -----------------------------------------------------------

test('диагональ вниз-вправо с преобладанием вертикали → soft', () => {
  assert.equal(recognizeGesture([pt(100, 100, 0), pt(100 + 12, 100 + cell * 2, 400)]), 'soft');
});

test('диагональ с преобладанием горизонтали → left/right по знаку dx', () => {
  assert.equal(recognizeGesture([pt(100, 100, 0), pt(100 + cell * 2, 100 + 8, 200)]), 'right');
  assert.equal(recognizeGesture([pt(100, 100, 0), pt(100 - cell * 2, 100 + 8, 200)]), 'left');
});

// --- Поток событий (recognizeGestures) -----------------------------------------

test('поток start/move/end: тап → rotate, свайп вниз (медленный) → soft', () => {
  const stream = [
    { type: 'start', x: 10, y: 10, t: 0 },
    { type: 'end', x: 11, y: 11, t: 100 },
    { type: 'start', x: 50, y: 50, t: 200 },
    { type: 'move', x: 50, y: 60, t: 250 },
    { type: 'end', x: 50, y: 100, t: 700 },
  ];
  assert.deepEqual(recognizeGestures(stream), ['rotate', 'soft']);
});

test('поток: pointercancel завершает жест как отмену (без команды)', () => {
  const stream = [
    { type: 'start', x: 0, y: 0, t: 0 },
    { type: 'pointercancel', x: 0, y: 0, t: 5 },
  ];
  assert.deepEqual(recognizeGestures(stream), []);
});

test('поток без end не выдаёт команд (незавершённый жест)', () => {
  const stream = [{ type: 'start', x: 0, y: 0, t: 0 }, { type: 'move', x: 60, y: 0, t: 100 }];
  assert.deepEqual(recognizeGestures(stream), []);
});

test('recognizeGestures: мусор в потоке (нет координат/типа) пропускается', () => {
  const stream = [
    { type: 'start', x: 1, y: 1, t: 0 },
    { type: 'end', x: 1, y: 1, t: 50 },
    null,
    { type: 'bogus' },
    { type: 'start', x: 0, y: 0, t: 0 },
    { type: 'end', x: 0, y: 0, t: 10 },
  ];
  assert.deepEqual(recognizeGestures(stream), ['rotate', 'rotate']);
});

// --- Не мутирует вход, пустой вход ----------------------------------------------

test('recognizeGesture: пустой/кривой вход → null, вход не мутируется', () => {
  assert.equal(recognizeGesture([]), null);
  assert.equal(recognizeGesture(null), null);
  const evs = [pt(0, 0, 0), pt(1, 1, 10)];
  const copy = evs.map((p) => ({ ...p }));
  recognizeGesture(evs);
  assert.deepEqual(evs, copy);
});

test('TOUCH_COMMANDS — полный набор команд игры', () => {
  assert.deepEqual(TOUCH_COMMANDS, ['rotate', 'left', 'right', 'soft', 'hard', 'pause']);
});
