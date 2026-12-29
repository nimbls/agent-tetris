// Тесты src/touch.js (лист 1): распознавание жестов без DOM по
// последовательности {x, y, t} (px, мс). Команды игры: rotate (тап),
// left/right (свайп — по одной команде на каждые cellPx пути), soft
// (свайп вниз), hard (быстрый свайп вниз). node:test, без зависимостей.
import test from 'node:test';
import assert from 'node:assert/strict';
import { recognizeGesture, recognizeGestures, TOUCH_COMMANDS, TOUCH_THRESHOLDS } from '../src/touch.js';

const cell = TOUCH_THRESHOLDS.cellPx; // 25 — ширина клетки

// Точка жеста. t — мс от начала жеста.
function pt(x, y, t) { return { x, y, t }; }

// --- Тап (поворот) ------------------------------------------------------------

test('тап короткий и малый → ["rotate"]', () => {
  assert.deepEqual(recognizeGesture([pt(100, 200, 0), pt(102, 201, 120)]), ['rotate']);
  assert.deepEqual(recognizeGesture([pt(0, 0, 0)]), ['rotate']); // одна точка — тоже тап
});

test('тап со сдвигом больше maxTapPx, но меньше половины клетки → []', () => {
  assert.deepEqual(recognizeGesture([pt(100, 200, 0), pt(111, 200, 100)]), []);
});

test('тап длиннее maxTapMs → []', () => {
  assert.deepEqual(recognizeGesture([pt(100, 200, 0), pt(101, 200, 400)]), []);
});

// --- Свайп влево/вправо: по одной команде на каждые cellPx пути ----------------

test('свайп вправо на полторы клетки → одна right (остаток < клетки)', () => {
  assert.deepEqual(recognizeGesture([pt(50, 300, 0), pt(50 + cell * 1.5, 301, 200)]), ['right']);
});

test('свайп вправо на 3 клетки → три команды right', () => {
  assert.deepEqual(recognizeGesture([pt(50, 300, 0), pt(50 + cell * 3, 300, 200)]), ['right', 'right', 'right']);
});

test('свайп влево на две клетки → две команды left', () => {
  assert.deepEqual(recognizeGesture([pt(100, 300, 0), pt(100 - cell * 2, 299, 200)]), ['left', 'left']);
});

test('свайп влево на одну клетку → одна left', () => {
  assert.deepEqual(recognizeGesture([pt(100, 300, 0), pt(100 - cell, 299, 200)]), ['left']);
});

test('свайп меньше половины клетки не считается сдвигом (и не тап — дольше maxTapMs)', () => {
  assert.deepEqual(recognizeGesture([pt(100, 300, 0), pt(100 + cell * 0.4, 300, 400)]), []);
});

test('свайп вправо медленный (дольше quickDropMs) всё равно right, не hard', () => {
  assert.deepEqual(recognizeGesture([pt(50, 300, 0), pt(50 + cell * 2, 300, 900)]), ['right', 'right']);
});

// --- cellPx из фактической ширины канваса (main.js: boardCellPx) --------------

test('recognizeGesture: нестандартный cellPx (масштаб канваса) — шаг по cellPx, не по 25', () => {
  // Канвас сжат CSS: отображаемая клетка 20px вместо 25. Свайп 60px = 3 клетки.
  assert.deepEqual(recognizeGesture([pt(0, 0, 0), pt(60, 0, 200)], { cellPx: 20 }), ['right', 'right', 'right']);
  // Тот же свайп с дефолтным cellPx=25 дал бы 2 команды — проверяем, что опция работает.
  assert.deepEqual(recognizeGesture([pt(0, 0, 0), pt(60, 0, 200)]), ['right', 'right']);
});

test('recognizeGestures: поток с нестандартным cellPx выдаёт шаги по нему', () => {
  const stream = [
    { type: 'start', x: 0, y: 0, t: 0 },
    { type: 'move', x: 20, y: 0, t: 40 },
    { type: 'move', x: 40, y: 0, t: 80 },
    { type: 'end', x: 60, y: 0, t: 120 },
  ];
  assert.deepEqual(recognizeGestures(stream, { cellPx: 20 }), ['right', 'right', 'right']);
});

// --- Свайп вниз: мягкое падение / быстрый сброс (одна команда) -----------------

test('свайп вниз на клетку, умеренно → ["soft"]', () => {
  assert.deepEqual(recognizeGesture([pt(100, 100, 0), pt(100, 100 + cell * 2, 500)]), ['soft']);
});

test('быстрый свайп вниз (быстрее quickDropMs, ≥ minQuickDropPx) → ["hard"]', () => {
  assert.deepEqual(recognizeGesture([pt(100, 100, 0), pt(101, 100 + 40, 120)]), ['hard']);
});

test('быстрый свайп вниз, но короче minQuickDropPx → ["soft"], не hard', () => {
  assert.deepEqual(recognizeGesture([pt(100, 100, 0), pt(100, 100 + 20, 120)]), ['soft']);
});

test('свайп вверх → []', () => {
  assert.deepEqual(recognizeGesture([pt(100, 300, 0), pt(100, 250, 200)]), []);
});

// --- Диагонали и шум -----------------------------------------------------------

test('диагональ вниз-вправо с преобладанием вертикали → ["soft"]', () => {
  assert.deepEqual(recognizeGesture([pt(100, 100, 0), pt(100 + 12, 100 + cell * 2, 400)]), ['soft']);
});

test('диагональ с преобладанием горизонтали → команды по знаку dx', () => {
  assert.deepEqual(recognizeGesture([pt(100, 100, 0), pt(100 + cell * 2, 100 + 8, 200)]), ['right', 'right']);
  assert.deepEqual(recognizeGesture([pt(100, 100, 0), pt(100 - cell * 2, 100 + 8, 200)]), ['left', 'left']);
});

// --- Поток событий (recognizeGestures): шаги по ходу pointermove ---------------

test('поток: pointermove по 25px выдаёт right на каждый шаг (стакан следует за пальцем)', () => {
  const stream = [
    { type: 'start', x: 0, y: 0, t: 0 },
    { type: 'move', x: 25, y: 0, t: 40 },
    { type: 'move', x: 50, y: 0, t: 80 },
    { type: 'move', x: 75, y: 0, t: 120 },
    { type: 'end', x: 75, y: 0, t: 160 },
  ];
  assert.deepEqual(recognizeGestures(stream), ['right', 'right', 'right']);
});

test('поток: свайп влево двумя шагами по move + остаток на end', () => {
  const stream = [
    { type: 'start', x: 100, y: 0, t: 0 },
    { type: 'move', x: 60, y: 0, t: 50 },  // 40px → 1 шаг (25), остаток 15
    { type: 'end', x: 30, y: 0, t: 100 },  // ещё 30px → 1 шаг на end
  ];
  assert.deepEqual(recognizeGestures(stream), ['left', 'left']);
});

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

test('поток: pointercancel завершает жест как отмену (без команд)', () => {
  const stream = [
    { type: 'start', x: 0, y: 0, t: 0 },
    { type: 'pointercancel', x: 0, y: 0, t: 5 },
  ];
  assert.deepEqual(recognizeGestures(stream), []);
});

test('поток без end не выдаёт команд для вертикали/тапа (горизонтальные шаги — по move, см. отдельный тест)', () => {
  const stream = [{ type: 'start', x: 0, y: 0, t: 0 }, { type: 'move', x: 10, y: 0, t: 100 }];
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

test('recognizeGesture: пустой/кривой вход → [], вход не мутируется', () => {
  assert.deepEqual(recognizeGesture([]), []);
  assert.deepEqual(recognizeGesture(null), []);
  const evs = [pt(0, 0, 0), pt(1, 1, 10)];
  const copy = evs.map((p) => ({ ...p }));
  recognizeGesture(evs);
  assert.deepEqual(evs, copy);
});

test('TOUCH_COMMANDS — полный набор команд игры', () => {
  assert.deepEqual(TOUCH_COMMANDS, ['rotate', 'left', 'right', 'soft', 'hard', 'pause']);
});
