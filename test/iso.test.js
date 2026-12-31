import { test } from 'node:test';
import assert from 'node:assert/strict';
import { project, compareDepth, depthKey, faceBrightness, faceColor, ISO_CELL, ISO_COS, ISO_SIN } from '../src/iso.js';

test('iso: project — опорные точки дают ожидаемые экранные координаты', () => {
  assert.deepEqual(project(0, 0, 0), { x: 0, y: 0 });
  assert.deepEqual(project(1, 0, 0), { x: ISO_CELL * ISO_COS, y: ISO_CELL * ISO_SIN });
  assert.deepEqual(project(0, 0, 1), { x: -ISO_CELL * ISO_COS, y: ISO_CELL * ISO_SIN });
  assert.deepEqual(project(0, 1, 0), { x: 0, y: ISO_CELL });
  assert.deepEqual(project(1, 1, 1), { x: 0, y: ISO_CELL * ISO_SIN * 2 + ISO_CELL });
});

test('iso: project — монотонность по каждой оси', () => {
  // +x: экранные x и y растут
  const a = project(0, 0, 0);
  const b = project(1, 0, 0);
  assert.ok(b.x > a.x && b.y > a.y);
  // +z: экранный x убывает, y растёт (глубина уходит в экран — влево-вверх)
  const c = project(0, 0, 1);
  assert.ok(c.x < a.x && c.y > a.y);
  // +y: экранный y растёт (высота вниз), x не меняется
  const d = project(0, 1, 0);
  assert.ok(d.y > a.y && d.x === a.x);
  // произвольные точки: порядок по x сохраняется на экране
  assert.ok(project(3, 0, 0).x > project(2, 0, 0).x);
  assert.ok(project(0, 0, 3).x < project(0, 0, 2).x);
});

test('iso: project — детерминированность и масштаб клетки', () => {
  const p1 = project(2, 3, 1, 10);
  const p2 = project(2, 3, 1, 10);
  assert.deepEqual(p1, p2);
  assert.deepEqual(project(2, 3, 1, 20), { x: (2 - 1) * 20 * ISO_COS, y: 3 * 20 + (2 + 1) * 20 * ISO_SIN });
});

// п.3.5: порядок по возрастанию xv+zv−y (выше — ближе к зрителю), при равенстве
// y по убыванию (ниже рисуется раньше), затем xv, затем zv. Старый тест
// «сначала x+z, при равенстве меньше y — раньше» переписан: тай-брейк по y
// изменён на убывание (было «меньше y — раньше» — противоречило п.3.5), а
// «(0,0,0) самая дальняя» больше не верно: (0,1,0) имеет ключ −1 — дальше.
test('iso: compareDepth — строгий полный порядок по правилу п.3.5 (xv+zv−y, y по убыванию)', () => {
  const cells = [
    [1, 0, 1], [0, 0, 0], [2, 1, 0], [0, 2, 3],
    [1, 0, 0], [0, 1, 0], [2, 0, 1], [1, 1, 1],
  ];
  const sorted = [...cells].sort(compareDepth);
  // порядок сортировки согласован с самим компаратором (нет инверсий)
  for (let i = 1; i < sorted.length; i++) {
    assert.ok(compareDepth(sorted[i - 1], sorted[i]) <= 0);
  }
  // (0,1,0): ключ −1 — самая дальняя — первая; (1,0,1): ключ 2, y=0 — последняя
  assert.deepEqual(sorted[0], [0, 1, 0]);
  assert.deepEqual(sorted[sorted.length - 1], [2, 0, 1]);
  // явные пары «дальше → раньше»: больше xv+zv — позже; больше y (ниже) — раньше
  assert.ok(compareDepth([0, 0, 0], [1, 0, 0]) < 0);  // xv+zv 0 < 1
  assert.ok(compareDepth([0, 0, 0], [0, 0, 1]) < 0);  // zv 0 < 1
  assert.ok(compareDepth([0, 1, 0], [0, 0, 0]) < 0);  // тот же xv+zv, y больше (ниже) — раньше
  assert.ok(compareDepth([2, 1, 0], [1, 0, 1]) < 0);  // ключ 1 < 2 — раньше
  assert.ok(compareDepth([1, 0, 1], [2, 0, 1]) < 0);  // тот же ключ, тот же y, меньше xv — раньше
  assert.ok(compareDepth([0, 1, 0], [1, 0, 0]) < 0);  // ключи −1 и 1 — раньше
  // равная глубина не ломает сортировку: дубликаты упорядочиваются стабильно
  const dupes = [[1, 0, 0], [1, 0, 0], [0, 0, 1], [0, 0, 1]];
  const s2 = [...dupes].sort(compareDepth);
  assert.deepEqual(s2, [[0, 0, 1], [0, 0, 1], [1, 0, 0], [1, 0, 0]]);
  // полностью одинаковые клетки — стабильный порядок (первые два не меняются местами)
  const same = [[1, 0, 0], [1, 0, 0], [1, 0, 0]];
  assert.deepEqual([...same].sort(compareDepth), same);
  // перестановки дают один и тот же порядок (отсутствие циклов)
  const perm = [cells[3], cells[0], cells[5], cells[7], cells[1], cells[4], cells[6], cells[2]].sort(compareDepth);
  assert.deepEqual(perm, sorted);
  // компаратор антисимметричен и согласован: compare(a,b) + compare(b,a) === 0
  for (const a of cells) for (const b of cells) {
    assert.equal(compareDepth(a, b) + compareDepth(b, a), 0);
  }
  // транзитивность на тройках из набора
  for (const a of cells) for (const b of cells) for (const c of cells) {
    if (compareDepth(a, b) <= 0 && compareDepth(b, c) <= 0) assert.ok(compareDepth(a, c) <= 0);
  }
});

test('iso: compareDepth — 2D-клетки (без z) сравниваются как z=0', () => {
  assert.equal(compareDepth([1, 2], [1, 2, 0]), 0);
  assert.ok(compareDepth([0, 0], [1, 0, 0]) < 0);
});

// п.3.4: видимые грани — всегда верх, +x' (xp), +z' (zp). Имена граней
// переименованы с right/left на канонические xp/zp (решение п.3.4); значения
// яркости те же (нормали те же векторы в канонических осях).
test('iso: faceBrightness — три видимые грани (top, xp, zp) дают три разных значения, стабильно', () => {
  const top = faceBrightness('top');
  const xp = faceBrightness('xp');
  const zp = faceBrightness('zp');
  assert.ok(top !== xp && xp !== zp && top !== zp);
  assert.ok(xp > top && top > zp); // свет справа-сверху: +x' ярче всех
  assert.equal(faceBrightness('top'), top);
  assert.equal(faceBrightness('xp'), xp);
  assert.equal(faceBrightness('zp'), zp);
  assert.ok(faceBrightness('nope') === 0);
});

test('iso: faceColor — три видимые грани дают три разных оттенка, повтор стабилен', () => {
  const rgb = [79, 140, 255];
  const colors = { top: faceColor(rgb, 'top'), xp: faceColor(rgb, 'xp'), zp: faceColor(rgb, 'zp') };
  assert.ok(colors.top !== colors.xp && colors.xp !== colors.zp && colors.top !== colors.zp);
  assert.equal(faceColor(rgb, 'top'), colors.top);
  // все оттенки — валидные rgb-строки в диапазоне 0..255
  for (const c of Object.values(colors)) {
    const m = c.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
    assert.ok(m);
    const vals = m.slice(1).map(Number);
    vals.forEach((v) => assert.ok(v >= 0 && v <= 255));
  }
  // яркость: грань +x' светлее грани +z' (компоненты больше)
  const r = (s) => Number(s.match(/^rgb\((\d+)/)[1]);
  assert.ok(r(colors.xp) > r(colors.zp));
  // базовый цвет не мутирует
  assert.deepEqual(rgb, [79, 140, 255]);
});

test('iso: depthKey — дальние (меньше xv+zv, больше y) дают меньший ключ (п.3.5)', () => {
  assert.ok(depthKey([0, 1, 0]) < depthKey([0, 0, 0])); // больше y (ниже) — дальше? нет: ниже — ближе к зрителю
  // ниже (больше y) → ключ МЕНЬШЕ → рисуется раньше (порядок по возрастанию ключа)
  assert.ok(depthKey([0, 1, 0]) < depthKey([0, 0, 0]), 'ниже (y=1) раньше: ключ меньше');
  assert.ok(depthKey([0, 0, 0]) < depthKey([1, 0, 0]), 'больше xv+zv — ближе (ключ больше)');
  assert.ok(depthKey([0, 0, 0]) < depthKey([0, 0, 1]), 'больше zv — ближе');
  assert.ok(depthKey([2, 0, 0]) < depthKey([0, 0, 3]), '2 < 3 по глубине');
  // 2D-клетки (без z) трактуются как z=0
  assert.equal(depthKey([1, 2]), depthKey([1, 2, 0]));
});
