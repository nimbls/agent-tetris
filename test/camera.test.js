// Тесты src/camera.js (лист 1): вид камеры 3D (0…3, шаг 90° вокруг
// вертикали). node:test, без DOM. Проверяется договорённость из spec.md:
// при любом виде экранные направления пересчитываются в мировые так, что
// «влево на экране остаётся влево»; 4 поворота камеры = исходный вид;
// порядок глубины учитывает вид (п.3.5: xv+zv−y по возрастанию, y по
// убыванию); экранные оси поворота → мировые ось+знак; cellToView (п.3.4)
// — биекция клеток стакана на клетки вида; при виде 0 всё совпадает с
// прежним мировым управлением (не ломаем лист 1).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VIEW_COUNT, nextView, toView, fromView, screenToWorld, screenAxisToWorld,
  depthKey, compareDepth, cellToView, cellFromView, viewSize,
} from '../src/camera.js';
import { projectView, project, compareDepth as isoCompareDepth, depthKey as isoDepthKey } from '../src/iso.js';
import { rotate } from '../src/polyomino.js';

// Клетка-заглушка для инварианта «4 поворота = 360°» (чистый поворот клеток).
const CELLS = [[2, 1, 3], [3, 1, 3], [3, 2, 3], [2, 2, 4]];

const dirs = ['left', 'right', 'in', 'out'];
const canon = { left: [-1, 0], right: [1, 0], in: [0, -1], out: [0, 1] };

// --- 1. «влево на экране остаётся влево» (и остальные направления) ---------

test('screenToWorld: влево на экране остаётся влево для всех 4 видов', () => {
  for (let v = 0; v < VIEW_COUNT; v++) {
    const w = screenToWorld('left', v);
    const t = toView(w.dx, w.dz, v);
    assert.equal(t.xv, -1, `v=${v}: left → dx=${w.dx}, dz=${w.dz}, xv=${t.xv}`);
    assert.equal(t.zv, 0, `v=${v}: left не должен трогать глубину канона`);
  }
});

test('screenToWorld: все 4 направления остаются собой для всех 4 видов', () => {
  for (const dir of dirs) {
    for (let v = 0; v < VIEW_COUNT; v++) {
      const w = screenToWorld(dir, v);
      const t = toView(w.dx, w.dz, v);
      assert.equal(t.xv, canon[dir][0], `v=${v} ${dir}: xv=${t.xv}`);
      assert.equal(t.zv, canon[dir][1], `v=${v} ${dir}: zv=${t.zv}`);
    }
  }
});

test('screenToWorld при виде 0 — мировые оси как раньше (не ломаем управление)', () => {
  assert.deepEqual(screenToWorld('left', 0), { dx: -1, dz: 0 });
  assert.deepEqual(screenToWorld('right', 0), { dx: 1, dz: 0 });
  assert.deepEqual(screenToWorld('in', 0), { dx: 0, dz: -1 });  // moveIn
  assert.deepEqual(screenToWorld('out', 0), { dx: 0, dz: 1 });  // moveOut
});

// --- 2. 4 поворота камеры = исходный вид -----------------------------------

test('nextView: 4 шага по часовой (C) и против (Z) возвращают исходный вид', () => {
  for (let v = 0; v < VIEW_COUNT; v++) {
    let u = v;
    for (let i = 0; i < 4; i++) u = nextView(u, 1);
    assert.equal(u, v, `C×4 из v=${v} дало ${u}`);
    u = v;
    for (let i = 0; i < 4; i++) u = nextView(u, -1);
    assert.equal(u, v, `Z×4 из v=${v} дало ${u}`);
  }
});

test('nextView: цикл по модулю 4 (Z: 0→3, C: 3→0) и значения всегда в 0…3', () => {
  assert.equal(nextView(0, -1), 3);
  assert.equal(nextView(3, 1), 0);
  assert.equal(nextView(2, 1), 3);
  assert.equal(nextView(1, -1), 0);
  let v = 0;
  for (let i = 0; i < 20; i++) {
    v = nextView(v, i % 2 ? 1 : -1);
    assert.ok(v >= 0 && v < VIEW_COUNT, `v=${v} вне диапазона`);
  }
});

// --- 3. cellToView: биекция клеток стакана на клетки вида (п.3.4) -----------

const W = 6, H = 12, D = 4; // стакан 3D: ширина 6, высота 12, глубина 4
const BOARD = { w: W, h: H, d: D };

test('cellToView: вид 0 — тождество (клетка вида = клетка мира)', () => {
  for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) for (let z = 0; z < D; z++) {
    const cv = cellToView([x, y, z], 0, BOARD);
    assert.deepEqual(cv, { x, y, z }, `(${x},${y},${z}) вид 0 не тождество`);
  }
});

test('cellToView: биекция клеток стакана 6×12×4 на клетки вида, виды 0–3', () => {
  for (let v = 0; v < VIEW_COUNT; v++) {
    const vs = viewSize(BOARD, v);
    const seen = new Set();
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) for (let z = 0; z < D; z++) {
      const cv = cellToView([x, y, z], v, BOARD);
      // клетка вида лежит в [0, w')×[0, h)×[0, d')
      assert.ok(cv.x >= 0 && cv.x < vs.w, `v=${v} (${x},${y},${z}): xv'=${cv.x} вне [0,${vs.w})`);
      assert.ok(cv.y >= 0 && cv.y < H, `v=${v} (${x},${y},${z}): y=${cv.y} вне [0,${H})`);
      assert.ok(cv.z >= 0 && cv.z < vs.d, `v=${v} (${x},${y},${z}): zv'=${cv.z} вне [0,${vs.d})`);
      assert.equal(cv.y, y, `v=${v} (${x},${y},${z}): y не сохраняется`);
      seen.add(`${cv.x},${cv.y},${cv.z}`);
    }
    // 6·12·4 = 288 клеток мира → ровно 288 различных клеток вида (инъекция на
    // прямоугольник [0,w')×[0,h)×[0,d') — биекция)
    assert.equal(seen.size, W * H * D, `v=${v}: образ не биекция (${seen.size} ≠ ${W * H * D})`);
  }
});

test('cellToView/cellFromView: обратимость для всех видов', () => {
  for (let v = 0; v < VIEW_COUNT; v++) {
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) for (let z = 0; z < D; z++) {
      const c = [x, y, z];
      const back = cellFromView(cellToView(c, v, BOARD), v, BOARD);
      assert.deepEqual(back, { x, y, z }, `v=${v} (${x},${y},${z}): не обратимо`);
    }
  }
});

test('cellToView: 4 шага камеры (полный оборот 360°) возвращают исходную клетку', () => {
  // 4 перехода вида по 90° = 360°: вид (v+4) ≡ v по модулю VIEW_COUNT, и
  // клетка вида после полного оборота — та же; обратимость возвращает мир.
  for (let v = 0; v < VIEW_COUNT; v++) {
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) for (let z = 0; z < D; z++) {
      const c = [x, y, z];
      const cv0 = cellToView(c, v, BOARD);
      const cv4 = cellToView(c, v + 4, BOARD); // 4 шага камеры
      assert.deepEqual(cv4, cv0, `v=${v} (${x},${y},${z}): вид+4 ≠ вид`);
      assert.deepEqual(cellFromView(cv4, v + 4, BOARD), { x, y, z }, `v=${v}: оборот не вернул клетку мира`);
    }
  }
});

// --- 4. Порядок глубины с учётом вида (п.3.5) --------------------------------

test('compareDepth: канонически дальняя клетка рисуется раньше, все виды', () => {
  // Пара строится от канона: «дальняя» (0,0), «ближняя» (4,0) и (0,4) —
  // переводятся из канона в мир для каждого вида и сравниваются.
  for (let v = 0; v < VIEW_COUNT; v++) {
    const far = [fromView(0, 0, v).dx, 0, fromView(0, 0, v).dz];
    const nearX = [fromView(4, 0, v).dx, 0, fromView(4, 0, v).dz];
    const nearZ = [fromView(0, 4, v).dx, 0, fromView(0, 4, v).dz];
    assert.ok(compareDepth(far, nearX, v) < 0, `v=${v}: дальняя по xv должна идти раньше`);
    assert.ok(compareDepth(far, nearZ, v) < 0, `v=${v}: дальняя по zv должна идти раньше`);
    // равная каноническая глубина — порядок полный и без циклов
    const a = [fromView(1, 2, v).dx, 0, fromView(1, 2, v).dz];
    const b = [fromView(2, 1, v).dx, 0, fromView(2, 1, v).dz];
    assert.ok(compareDepth(a, b, v) === -compareDepth(b, a, v), `v=${v}: антисимметрия`);
  }
});

test('compareDepth: куб над кубом (та же x,z,y−1) рисуется позже нижнего', () => {
  for (let v = 0; v < VIEW_COUNT; v++) {
    const below = [2, 5, 1];
    const above = [2, 4, 1]; // та же x,z, y−1 — выше, ближе к зрителю
    assert.ok(compareDepth(below, above, v) < 0, `v=${v}: нижний куб должен рисоваться раньше верхнего`);
    // сосед по +xv' и сосед по +zv' рисуются позже (ближе)
    const base = cellToView([1, 3, 2], v, BOARD);
    const xp = { x: base.x + 1, y: base.y, z: base.z };
    const zp = { x: base.x, y: base.y, z: base.z + 1 };
    assert.ok(compareDepth(base, xp, 0) < 0, `v=${v}: сосед по +x' позже`);
    assert.ok(compareDepth(base, zp, 0) < 0, `v=${v}: сосед по +z' позже`);
  }
});

test('compareDepth при виде 0 тождествен iso.compareDepth (вид 0 — тождество)', () => {
  const cells = [[0, 0, 0], [1, 0, 2], [2, 5, 1], [3, 0, 3], [1, 2, 1], [0, 7, 0]];
  for (let i = 0; i < cells.length; i++) {
    for (let j = 0; j < cells.length; j++) {
      assert.equal(compareDepth(cells[i], cells[j], 0), isoCompareDepth(cells[i], cells[j]),
        `(${cells[i]}) vs (${cells[j]})`);
    }
  }
});

test('depthKey при виде 0 тождествен iso.depthKey', () => {
  const cells = [[0, 0, 0], [1, 0, 2], [2, 5, 1], [3, 0, 3]];
  for (const c of cells) assert.equal(depthKey(c, 0), isoDepthKey(c));
});

test('depthKey: меньше xv+zv и больше y (ниже, ближе) — меньший ключ (п.3.5)', () => {
  assert.ok(depthKey([0, 0, 0], 0) < depthKey([1, 0, 0], 0)); // больше xv+zv — дальше? нет: больше ключ = ближе
  assert.ok(depthKey([1, 0, 0], 0) > depthKey([0, 0, 0], 0), 'больше xv+zv — ближе (ключ больше)');
  assert.ok(depthKey([0, 1, 0], 0) < depthKey([0, 0, 0], 0), 'ниже (больше y) — ближе к зрителю, но рисуется раньше: ключ меньше');
  assert.ok(depthKey([0, 0, 1], 0) > depthKey([0, 0, 0], 0), 'больше zv — ближе');
  // 2D-клетки (без z) трактуются как z=0
  assert.equal(depthKey([1, 2], 0), depthKey([1, 2, 0], 0));
});

// --- 5. Экранные оси поворота → мировые ось и знак -------------------------

test('screenAxisToWorld: при виде 0 экранные оси = мировые x/z (как было)', () => {
  assert.deepEqual(screenAxisToWorld('x', 0), { axis: 'x', sign: 1 }); // Q
  assert.deepEqual(screenAxisToWorld('z', 0), { axis: 'z', sign: 1 }); // E
  assert.deepEqual(screenAxisToWorld('y', 0), { axis: 'y', sign: 1 }); // W
});

test('screenAxisToWorld: таблица осей и знаков для всех видов', () => {
  // ось: чётный вид — x для 'x'-оси и z для 'z'-оси; нечётный — наоборот.
  // знаки — проекции экранных «вправо»/«от себя» на мировую ось (v = 0..3);
  // таблица согласована с fromView (sin = -sin(v*90°)), не с +v*90°:
  const want = {
    0: { x: ['x', 1], z: ['z', 1] },
    1: { x: ['z', -1], z: ['x', 1] },
    2: { x: ['x', -1], z: ['z', -1] },
    3: { x: ['z', 1], z: ['x', -1] },
  };
  for (let v = 0; v < VIEW_COUNT; v++) {
    for (const ax of ['x', 'z']) {
      const got = screenAxisToWorld(ax, v);
      assert.equal(got.axis, want[v][ax][0], `v=${v} ${ax}: ось ${got.axis}`);
      assert.equal(got.sign, want[v][ax][1], `v=${v} ${ax}: знак ${got.sign}`);
    }
    assert.deepEqual(screenAxisToWorld('y', v), { axis: 'y', sign: 1 }, `v=${v} вертикаль не меняется`);
  }
});

test('screenAxisToWorld: знак выводится из screenToWorld (не из таблицы)', () => {
  // Знак оси = проекция экранного направления («right» для 'x', «out» для 'z')
  // на выбранную мировую ось: screenToWorld(…, v).dx|dz. Именно этот инвариант
  // расходился с таблицей на нечётных видах (1 и 3) и ловит ошибку таблицы.
  for (let v = 0; v < VIEW_COUNT; v++) {
    for (const ax of ['x', 'z']) {
      const got = screenAxisToWorld(ax, v);
      const world = screenToWorld(ax === 'x' ? 'right' : 'out', v);
      const derived = Math.sign(got.axis === 'x' ? world.dx : world.dz);
      assert.equal(got.sign, derived, `v=${v} ${ax}: знак ${got.sign} ≠ из screenToWorld ${derived}`);
      assert.equal(Math.abs(got.sign), 1, `v=${v} ${ax}: знак не ±1`);
    }
  }
});

test('screenAxisToWorld: неизвестная ось — ошибка', () => {
  assert.throws(() => screenAxisToWorld('w', 0), /unknown axis/);
});

test('screenToWorld: неизвестное направление — ошибка', () => {
  assert.throws(() => screenToWorld('up', 0), /unknown screen dir/);
});

// --- 6. 4 экранных поворота = 360° (чистый поворот клеток) ------------------

test('4 поворота вокруг экранной оси «влево-вправо» (Q) = исходные клетки, все виды', () => {
  for (let v = 0; v < VIEW_COUNT; v++) {
    const { axis, sign } = screenAxisToWorld('x', v);
    let cells = CELLS.map((c) => [...c]);
    for (let i = 0; i < 4; i++) cells = rotate(cells, axis, sign * 1);
    assert.deepEqual(cells.map((c) => c.join(',')).sort(), CELLS.map((c) => c.join(',')).sort(),
      `v=${v}: Q×4 не вернул клетки (ось ${axis}, sign ${sign})`);
  }
});

test('4 поворота вокруг экранной оси «к себе-от себя» (E) = исходные клетки, все виды', () => {
  for (let v = 0; v < VIEW_COUNT; v++) {
    const { axis, sign } = screenAxisToWorld('z', v);
    let cells = CELLS.map((c) => [...c]);
    for (let i = 0; i < 4; i++) cells = rotate(cells, axis, sign * 1);
    assert.deepEqual(cells.map((c) => c.join(',')).sort(), CELLS.map((c) => c.join(',')).sort(),
      `v=${v}: E×4 не вернул клетки (ось ${axis}, sign ${sign})`);
  }
});

test('4 поворота A/D (dir=-1) вокруг экранных осей = исходные клетки, все виды', () => {
  for (const ax of ['x', 'z']) {
    for (let v = 0; v < VIEW_COUNT; v++) {
      const { axis, sign } = screenAxisToWorld(ax, v);
      let cells = CELLS.map((c) => [...c]);
      for (let i = 0; i < 4; i++) cells = rotate(cells, axis, sign * -1);
      assert.deepEqual(cells.map((c) => c.join(',')).sort(), CELLS.map((c) => c.join(',')).sort(),
        `v=${v} ${ax} dir=-1: 4 поворота не вернули клетки`);
    }
  }
});

// --- 7. Проекция с учётом вида: поворот мира = поворот камеры ---------------

test('projectView: вид 1 рисует мир (x,z) как вид 0 рисует мир (-z,x)', () => {
  for (const [x, y, z] of [[0, 0, 0], [1, 2, 3], [3, 0, 1], [2, 5, 2]]) {
    const a = projectView(x, y, z, 24, 1);
    const b = projectView(-z, y, x, 24, 0);
    assert.equal(a.x, b.x, `(${x},${y},${z}): x ${a.x} != ${b.x}`);
    assert.equal(a.y, b.y, `(${x},${y},${z}): y ${a.y} != ${b.y}`);
  }
});

test('projectView при виде 0 тождествен project (существующий рендер не меняется)', () => {
  for (const [x, y, z] of [[0, 0, 0], [1, 2, 3], [3, 0, 1]]) {
    const a = projectView(x, y, z, 24, 0);
    const b = project(x, y, z, 24);
    assert.equal(a.x, b.x);
    assert.equal(a.y, b.y);
  }
});
