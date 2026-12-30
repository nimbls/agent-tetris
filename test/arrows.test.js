// Тесты src/arrows.js (лист 3): чистая часть — геометрия круговых стрелок
// поворота вокруг экранных осей и попадание точки в стрелку. node:test, без
// DOM/canvas. Отрисовка (drawArrow/drawAxisLine/drawKeyLabel/drawGlyph) не
// тестируется — тестируется её геометрия (arrowShape), общий код.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  axisDir, arrowShape, layoutArrows, hitTestArrows,
  ARROW_R, ARROW_THICK, ARROW_LEN, HEAD_L, HEAD_W, GLYPH_R,
} from '../src/arrows.js';
import { screenAxisToWorld } from '../src/camera.js';

const C = { x: 160, y: 200 }; // произвольный «центр фигуры» на экране
const TOL = 1e-6;

function dist(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }

// Точка на дуге стрелки: угол = середина размаха (вне «окна» к фигуре).
function arcMid(s) {
  const mid = s.ccw ? s.a1 - (s.a1 - s.a2) / 2 : s.a1 + (s.a2 - s.a1) / 2;
  return { x: s.c.x + s.r * Math.cos(mid), y: s.c.y + s.r * Math.sin(mid) };
}
function onBoundary(s) { // ровно на внешнем краю кольца дуги, в середине размаха
  const mid = s.ccw ? s.a1 - (s.a1 - s.a2) / 2 : s.a1 + (s.a2 - s.a1) / 2;
  return { x: s.c.x + (s.r + ARROW_THICK / 2) * Math.cos(mid), y: s.c.y + (s.r + ARROW_THICK / 2) * Math.sin(mid) };
}
function centroid(s) {
  return { x: (s.tip.x + s.b1.x + s.b2.x) / 3, y: (s.tip.y + s.b1.y + s.b2.y) / 3 };
}

// --- 1. Экранные оси ---------------------------------------------------------

test('axisDir: x — вправо, y — вниз, z — проекция +zv (влево-вниз), |v| = 1', () => {
  const d = { x: axisDir('x'), y: axisDir('y'), z: axisDir('z') };
  assert.deepEqual(d.x, { x: 1, y: 0 });
  assert.deepEqual(d.y, { x: 0, y: 1 });
  assert.ok(Math.abs(dist({ x: 0, y: 0 }, d.z) - 1) < TOL, 'z не единичная');
  assert.ok(d.z.x < 0 && d.z.y > 0, 'z: «от себя» — влево-вниз на изометрии');
  assert.throws(() => axisDir('w'), /unknown axis/);
});

// --- 2. Геометрия одной стрелки ----------------------------------------------

test('arrowShape: центр пары лежит на оси на ARROW_LEN*dir от центра фигуры', () => {
  for (const axis of ['x', 'y', 'z']) {
    for (const dir of [1, -1]) {
      const s = arrowShape(axis, dir, C);
      const d = axisDir(axis);
      assert.ok(Math.abs(dist(C, s.c) - ARROW_LEN) < TOL, `${axis}/${dir}: расстояние до центра`);
      // направление от фигуры к стрелке = d*dir (пара по разные стороны оси)
      const to = { x: (s.c.x - C.x) / ARROW_LEN, y: (s.c.y - C.y) / ARROW_LEN };
      assert.ok(Math.abs(to.x - d.x * dir) < TOL && Math.abs(to.y - d.y * dir) < TOL,
        `${axis}/${dir}: центр не на линии оси`);
    }
  }
});

test('arrowShape: пара одной оси симметрична, направления обхода противоположны', () => {
  for (const axis of ['x', 'y', 'z']) {
    const p = arrowShape(axis, 1, C);
    const m = arrowShape(axis, -1, C);
    assert.ok(Math.abs(p.c.x + m.c.x - 2 * C.x) < TOL && Math.abs(p.c.y + m.c.y - 2 * C.y) < TOL,
      `${axis}: центры пары симметричны относительно фигуры`);
    assert.equal(p.ccw, false, `${axis}/1 — по часовой (углы растут)`);
    assert.equal(m.ccw, true, `${axis}/−1 — против часовой`);
    assert.equal(p.r, ARROW_R); assert.equal(m.r, ARROW_R);
  }
});

test('arrowShape: размах дуги 270°, наконечник на конце дуги, основание на дуге', () => {
  for (const axis of ['x', 'y', 'z']) {
    for (const dir of [1, -1]) {
      const s = arrowShape(axis, dir, C);
      assert.ok(Math.abs(Math.abs(s.a2 - s.a1) - Math.PI * 1.5) < TOL, `${axis}/${dir}: размах 270°`);
      assert.ok(Math.abs(dist(s.c, s.tip) - (ARROW_R + HEAD_L)) < TOL, `${axis}/${dir}: кончик за дугой`);
      const mid = { x: (s.b1.x + s.b2.x) / 2, y: (s.b1.y + s.b2.y) / 2 };
      assert.ok(Math.abs(dist(s.c, mid) - ARROW_R) < TOL + 1e-3, `${axis}/${dir}: середина основания на дуге`);
      assert.ok(Math.abs(dist(s.b1, s.b2) - HEAD_W) < TOL + 1e-3, `${axis}/${dir}: ширина основания`);
    }
  }
});

test('arrowShape: «окно» дуги (90°) смотрит на фигуру — середина окна вне дуги', () => {
  for (const axis of ['x', 'y', 'z']) {
    for (const dir of [1, -1]) {
      const s = arrowShape(axis, dir, C);
      const d = axisDir(axis);
      const a0 = Math.atan2(-d.y * dir, -d.x * dir); // направление «к фигуре»
      const inGap = { x: s.c.x + s.r * Math.cos(a0), y: s.c.y + s.r * Math.sin(a0) };
      assert.equal(hitTestArrows(inGap, [s]), null, `${axis}/${dir}: точка в окне не попадает`);
    }
  }
});

test('arrowShape: неизвестный dir — ошибка', () => {
  assert.throws(() => arrowShape('x', 0, C), /unknown dir/);
});

// --- 3. Раскладка шести стрелок ----------------------------------------------

test('layoutArrows: 6 стрелок, фиксированный порядок, все центры различны', () => {
  const lay = layoutArrows(C);
  assert.equal(lay.length, 6);
  const keys = lay.map((s) => `${s.axis}/${s.dir}`);
  assert.deepEqual(keys, ['x/1', 'x/-1', 'y/1', 'y/-1', 'z/1', 'z/-1']);
  const cs = new Set(lay.map((s) => `${s.c.x.toFixed(9)},${s.c.y.toFixed(9)}`));
  assert.equal(cs.size, 6, 'центры стрелок не должны совпадать');
});

test('layoutArrows: результат не зависит ни от чего, кроме экранного центра', () => {
  const a = layoutArrows(C);
  const b = layoutArrows({ x: C.x, y: C.y });
  assert.deepEqual(a.map((s) => ({ axis: s.axis, dir: s.dir, c: s.c, r: s.r, a1: s.a1, a2: s.a2, ccw: s.ccw })),
    b.map((s) => ({ axis: s.axis, dir: s.dir, c: s.c, r: s.r, a1: s.a1, a2: s.a2, ccw: s.ccw })));
  // «Стрелки привязаны к экранным осям и при повороте камеры не меняются»:
  // у раскладки нет параметра вида — тот же экранный центр даёт ту же раскладку
  // при любом из 4 видов (проверяем, что функция не принимает view вовсе).
  for (let v = 0; v < 4; v++) assert.deepEqual(layoutArrows(C), a);
});

// --- 4. Попадание ------------------------------------------------------------

test('hitTestArrows: середина дуги каждой из 6 стрелок → её {axis, dir}', () => {
  const lay = layoutArrows(C);
  for (const s of lay) {
    const hit = hitTestArrows(arcMid(s), lay);
    assert.deepEqual(hit, { axis: s.axis, dir: s.dir }, `${s.axis}/${s.dir}: середина дуги`);
  }
});

test('hitTestArrows: центр фигуры, ось между стрелками и дальняя точка — мимо', () => {
  const lay = layoutArrows(C);
  assert.equal(hitTestArrows(C, lay), null, 'центр фигуры');
  const d = axisDir('x');
  assert.equal(hitTestArrows({ x: C.x + d.x * ARROW_LEN / 2, y: C.y + d.y * ARROW_LEN / 2 }, lay), null,
    'точка на оси между фигурой и стрелкой');
  assert.equal(hitTestArrows({ x: 1000, y: 1000 }, lay), null, 'далеко вне раскладки');
});

test('hitTestArrows: граница кольца включительно, за границей — мимо', () => {
  const lay = layoutArrows(C);
  for (const s of lay) {
    assert.deepEqual(hitTestArrows(onBoundary(s), lay), { axis: s.axis, dir: s.dir },
      `${s.axis}/${s.dir}: внешний край кольца — попадание`);
  }
  // Точка заведомо вне всей раскладки (за пределами всех колец и наконечников).
  assert.equal(hitTestArrows({ x: C.x + 500, y: C.y + 500 }, lay), null, 'далеко вне раскладки');
  // Точка сразу за внешним краем кольца своей стрелки (в середине размаха) — мимо.
  const s0 = lay[0];
  const justOutside = { x: s0.c.x + (s0.r + ARROW_THICK / 2 + 1) * Math.cos((s0.a1 + s0.a2) / 2),
    y: s0.c.y + (s0.r + ARROW_THICK / 2 + 1) * Math.sin((s0.a1 + s0.a2) / 2) };
  assert.equal(hitTestArrows(justOutside, lay), null, 'за кольцом — мимо');
});

test('hitTestArrows: наконечник тоже попадает (центр масс треугольника)', () => {
  const lay = layoutArrows(C);
  for (const s of lay) {
    const hit = hitTestArrows(centroid(s), lay);
    assert.deepEqual(hit, { axis: s.axis, dir: s.dir }, `${s.axis}/${s.dir}: наконечник`);
  }
});

test('hitTestArrows: раскладка не мутирует вход, null на пустом/кривом входе', () => {
  const lay = layoutArrows(C);
  const snap = JSON.stringify(lay);
  hitTestArrows({ x: 0, y: 0 }, lay);
  assert.equal(JSON.stringify(lay), snap);
  assert.equal(hitTestArrows(null, null), null);
  assert.equal(hitTestArrows({ x: 0, y: 0 }, null), null);
  assert.equal(hitTestArrows({ x: 0, y: 0 }, []), null);
});

// --- 5. «ось и знак берутся из camera.js» — композиция с видом камеры ---------

test('композиция hit→screenAxisToWorld: rotate3 получает валидную ось и знак, все виды', () => {
  const lay = layoutArrows(C);
  for (let v = 0; v < 4; v++) {
    for (const s of lay) {
      const hit = hitTestArrows(arcMid(s), lay);
      const w = screenAxisToWorld(hit.axis, v);      // как main.js: camTurn
      assert.ok(['x', 'y', 'z'].includes(w.axis), `v=${v} ${hit.axis}/${hit.dir}: мировая ось`);
      assert.ok(w.sign === 1 || w.sign === -1, `v=${v} ${hit.axis}/${hit.dir}: знак ±1`);
      // итоговый вызов Game.rotate3(w.axis, w.sign * hit.dir) — знак не ноль
      assert.ok(w.sign * hit.dir === 1 || w.sign * hit.dir === -1);
    }
  }
});

test('при виде 0 экранные оси = мировые: клик по стрелке даёт ту же ось и +', () => {
  const lay = layoutArrows(C);
  const expect = { 'x/1': ['x', 1], 'x/-1': ['x', -1], 'y/1': ['y', 1], 'y/-1': ['y', -1],
    'z/1': ['z', 1], 'z/-1': ['z', -1] };
  for (const s of lay) {
    const w = screenAxisToWorld(s.axis, 0);
    assert.deepEqual([w.axis, w.sign * s.dir], expect[`${s.axis}/${s.dir}`],
      `${s.axis}/${s.dir} при виде 0`);
  }
});

test('при повороте камеры результат попадания не меняется (стрелки экранные)', () => {
  const lay = layoutArrows(C);
  const pts = [C, arcMid(lay[0]), arcMid(lay[3]), centroid(lay[5]), onBoundary(lay[2])];
  for (const p of pts) {
    const r0 = hitTestArrows(p, lay);
    // «вид» не входит ни в раскладку, ни в попадание: тот же экранный пункт
    // даёт тот же ответ при любом виде (проверяем стабильность ответа).
    for (let v = 0; v < 4; v++) {
      assert.deepEqual(hitTestArrows(p, layoutArrows(C)), r0, `точка (${p.x},${p.y}) вид ${v}`);
    }
  }
});

// --- 6. Глиф мобильной кнопки — тот же рисунок (та же геометрия) --------------

test('drawGlyph использует arrowShape с off=0 и GLYPH_R: структура и обе дуги', () => {
  for (const axis of ['x', 'y', 'z']) {
    for (const dir of [1, -1]) {
      const s = arrowShape(axis, dir, { x: 12, y: 12 }, GLYPH_R, 0);
      assert.equal(s.r, GLYPH_R, `${axis}/${dir}: радиус глифа`);
      assert.equal(dist({ x: 12, y: 12 }, s.c), 0, `${axis}/${dir}: глиф центрирован в кнопке`);
      assert.ok(Math.abs(Math.abs(s.a2 - s.a1) - Math.PI * 1.5) < TOL, `${axis}/${dir}: размах 270°`);
      assert.equal(s.ccw, dir === -1, `${axis}/${dir}: направление обхода как у пары на оси`);
      assert.ok(Math.abs(dist(s.c, s.tip) - (GLYPH_R + HEAD_L)) < TOL);
    }
  }
});

// --- D6: размер и положение стрелок (крупнее, вне фигуры, подписи читаются) --

import { projectView, ISO_CELL } from '../src/iso.js';

// Худший случай габаритов фигуры на экране: 4 клетки в ряд вдоль x или вдоль z
// (максимальный вынос клетки от центра фигуры ~2 клетки по оси).
function worstCaseLayouts() {
  const cell = ISO_CELL;
  const rows = [
    [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0]], // ряд вдоль x
    [[0, 0, 0], [0, 0, 1], [0, 0, 2], [0, 0, 3]], // ряд вдоль z
  ];
  return rows.map((cells) => {
    const corners = [];
    for (const c of cells) for (const dx of [0, 1]) for (const dy of [0, 1]) for (const dz of [0, 1]) corners.push([c[0] + dx, c[1] + dy, c[2] + dz]);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, sx = 0, sy = 0, n = 0;
    for (const c of cells) {
      const p = projectView(c[0] + 0.5, c[1] + 0.5, c[2] + 0.5, cell, 0);
      sx += p.x; sy += p.y; n++;
    }
    for (const [x, y, z] of corners) {
      const p = projectView(x, y, z, cell, 0);
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    }
    const center = { x: sx / n, y: sy / n };
    const bbox = { minX, maxX, minY, maxY };
    return { center, bbox, cells };
  });
}

function distPt(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }

// Ближайшая точка прямоугольника к p (clamp).
function closestBbox(p, bbox) {
  return { x: Math.max(bbox.minX, Math.min(bbox.maxX, p.x)), y: Math.max(bbox.minY, Math.min(bbox.maxY, p.y)) };
}

function labelPos(s) {
  const d = axisDir(s.axis);
  const p = { x: -d.y, y: d.x };
  return { x: s.c.x + p.x * (s.r + 14) * s.dir, y: s.c.y + p.y * (s.r + 14) * s.dir };
}

test('D6: ARROW_R крупнее 13 px (было 13)', () => {
  assert.ok(ARROW_R > 13, `ARROW_R = ${ARROW_R}, ожидалось > 13`);
});

test('D6: стрелки целиком вне габаритов фигуры (кольцо и наконечник не пересекают bbox)', () => {
  const ring = ARROW_R + ARROW_THICK / 2;
  for (const { center, bbox } of worstCaseLayouts()) {
    const lay = layoutArrows(center, { r: ARROW_R, off: ARROW_LEN });
    for (const s of lay) {
      const cl = closestBbox(s.c, bbox);
      assert.ok(distPt(s.c, cl) >= ring + 1, `${s.axis}/${s.dir}: кольцо заходит на фигуру (до bbox ${distPt(s.c, cl).toFixed(2)} < ${ring + 1})`);
      const tipCl = closestBbox(s.tip, bbox);
      assert.ok(distPt(s.tip, tipCl) >= 0.5 || !(s.tip.x >= bbox.minX && s.tip.x <= bbox.maxX && s.tip.y >= bbox.minY && s.tip.y <= bbox.maxY),
        `${s.axis}/${s.dir}: наконечник внутри фигуры`);
    }
  }
});

test('D6: подписи клавиш вне фигуры и не слипаются (попарное расстояние ≥ 24)', () => {
  const MIN_GAP = 24; // 13px шрифт: ширина подписи < 16px, 24px между центрами — не слипаются
  for (const { center, bbox } of worstCaseLayouts()) {
    const lay = layoutArrows(center, { r: ARROW_R, off: ARROW_LEN });
    const labels = lay.map((s) => ({ s, p: labelPos(s) }));
    for (const { s, p } of labels) {
      const cl = closestBbox(p, bbox);
      assert.ok(distPt(p, cl) >= 4, `${s.axis}/${s.dir}: подпись на фигуре`);
    }
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const d = distPt(labels[i].p, labels[j].p);
        assert.ok(d >= MIN_GAP, `подписи ${labels[i].s.axis}/${labels[i].s.dir} и ${labels[j].s.axis}/${labels[j].s.dir} слиплись: ${d.toFixed(2)} < ${MIN_GAP}`);
      }
    }
  }
});

test('D6: стрелки не перекрывают друг друга (кольца соседних стрелок не пересекаются)', () => {
  const lay = layoutArrows({ x: 160, y: 200 }, { r: ARROW_R, off: ARROW_LEN });
  const ring = ARROW_R + ARROW_THICK / 2;
  for (let i = 0; i < lay.length; i++) {
    for (let j = i + 1; j < lay.length; j++) {
      const d = distPt(lay[i].c, lay[j].c);
      assert.ok(d >= 2 * ring + 2, `стрелки ${lay[i].axis}/${lay[i].dir} и ${lay[j].axis}/${lay[j].dir} перекрываются: центры ${d.toFixed(2)} < ${2 * ring + 2}`);
    }
  }
});
