import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalize,
  rotate,
  canonical,
  generatePolyominoes,
  pickRandom,
} from '../src/polyomino.js';

function keySet(cells) {
  return new Set(cells.map((c) => c.join(',')));
}

function shapeKey(cells) {
  return cells.map((c) => c.join(',')).join('|');
}

// Связность: BFS по 4-соседству (2D) / 6-соседству (3D).
function isConnected(cells, dim) {
  if (cells.length === 0) return true;
  const occ = keySet(cells);
  const seen = new Set([cells[0].join(',')]);
  const stack = [cells[0]];
  const dirs =
    dim === 2
      ? [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ]
      : [
          [1, 0, 0],
          [-1, 0, 0],
          [0, 1, 0],
          [0, -1, 0],
          [0, 0, 1],
          [0, 0, -1],
        ];
  while (stack.length) {
    const c = stack.pop();
    for (const d of dirs) {
      const nb =
        dim === 2 ? [c[0] + d[0], c[1] + d[1]] : [c[0] + d[0], c[1] + d[1], c[2] + d[2]];
      const k = nb.join(',');
      if (occ.has(k) && !seen.has(k)) {
        seen.add(k);
        stack.push(nb);
      }
    }
  }
  return seen.size === cells.length;
}

test('2D: количества односторонних полимино 7/18/60', () => {
  assert.equal(generatePolyominoes(4, 2).length, 7);
  assert.equal(generatePolyominoes(5, 2).length, 18);
  assert.equal(generatePolyominoes(6, 2).length, 60);
});

test('3D: количества поликубов с различимыми зеркалами 8/29/166', () => {
  assert.equal(generatePolyominoes(4, 3).length, 8);
  assert.equal(generatePolyominoes(5, 3).length, 29);
  assert.equal(generatePolyominoes(6, 3).length, 166);
});

test('normalize идемпотентен, не меняет форму и не мутирует вход', () => {
  for (const dim of [2, 3]) {
    const seed = dim === 2 ? [3, -1] : [3, -1, 2];
    const c2 = dim === 2 ? [4, 0] : [4, 0, 2];
    const c3 = dim === 2 ? [3, 0] : [3, 0, 2];
    const cells = [seed, c2, c3];
    const copy = cells.map((c) => [...c]);
    const once = normalize(cells);
    const twice = normalize(once);
    assert.deepEqual(once, twice);
    // форма та же с точностью до сдвига: минимумы обнулены, относительные
    // смещения клеток совпадают с исходными.
    const mins = Array(dim).fill(Infinity);
    for (const c of cells) for (let i = 0; i < dim; i++) mins[i] = Math.min(mins[i], c[i]);
    const shifted = cells.map((c) => c.map((v, i) => v - mins[i]));
    assert.deepEqual(keySet(once), keySet(shifted));
    assert.deepEqual(cells, copy);
  }
});

test('2D: rotate с 0 шагов — тождество, 4 шага возвращают форму', () => {
  const s = [
    [0, 0],
    [1, 0],
    [0, 1],
  ];
  assert.deepEqual(keySet(normalize(rotate(s, 0, 1))), keySet(s));
  let cur = s.map((c) => [...c]);
  for (let i = 0; i < 4; i++) cur = normalize(rotate(cur, 1, 1));
  assert.deepEqual(keySet(cur), keySet(s));
  // dir отрицательный: 4 шага в обратную сторону — тоже тождество
  cur = s.map((c) => [...c]);
  for (let i = 0; i < 4; i++) cur = normalize(rotate(cur, 1, -1));
  assert.deepEqual(keySet(cur), keySet(s));
});

test('2D: четыре поворота L-тетрамино дают 4 различные ориентации', () => {
  const s = [
    [0, 0],
    [1, 0],
    [2, 0],
    [2, 1],
  ];
  const orbit = new Set();
  for (let n = 0; n < 4; n++) orbit.add(shapeKey(normalize(rotate(s, n, 1))));
  assert.equal(orbit.size, 4);
});

test('3D: 24 вращения дают 24 различные ориентации несимметричной фигуры', () => {
  const shape = [
    [0, 0, 0],
    [1, 0, 0],
    [2, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  const gens = [];
  for (const axis of ['x', 'y', 'z']) {
    for (const dir of [1, -1]) gens.push((c) => rotate([c], axis, dir)[0]);
  }
  const rots = [];
  const seen = new Set();
  const stack = [(c) => [...c]];
  while (stack.length) {
    const f = stack.pop();
    const marker = [f([0, 0, 0]), f([1, 0, 0]), f([0, 1, 0]), f([0, 0, 1])]
      .map((c) => c.join(','))
      .join('|');
    if (seen.has(marker)) continue;
    seen.add(marker);
    rots.push(f);
    for (const g of gens) stack.push((c) => g(f(c)));
  }
  assert.equal(rots.length, 24);
  const keys = new Set();
  for (const f of rots) keys.add(shapeKey(normalize(shape.map((c) => f(c)))));
  assert.equal(keys.size, 24);
});

test('3D: rotate вокруг каждой оси на ±90° сохраняет каноническую форму', () => {
  const shape = [
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
    [1, 1, 1],
  ];
  const base = canonical(shape);
  for (const axis of ['x', 'y', 'z']) {
    for (const dir of [1, -1]) {
      const r = rotate(shape, axis, dir);
      assert.equal(r.length, shape.length);
      assert.deepEqual(canonical(r), base);
    }
  }
});

test('все сгенерированные фигуры связны', () => {
  for (const size of [4, 5, 6]) {
    for (const dim of [2, 3]) {
      for (const s of generatePolyominoes(size, dim)) {
        assert.ok(isConnected(s, dim), `несвязная фигура size=${size} dim=${dim}`);
      }
    }
  }
});

test('generatePolyominoes детерминирован', () => {
  for (const size of [4, 5, 6]) {
    for (const dim of [2, 3]) {
      const a = generatePolyominoes(size, dim);
      const b = generatePolyominoes(size, dim);
      assert.deepEqual(a.map(shapeKey), b.map(shapeKey));
    }
  }
});

test('canonical принадлежит орбите поворотов фигуры (2D и 3D)', () => {
  const s2 = [
    [0, 0],
    [1, 0],
    [2, 0],
    [2, 1],
  ];
  const can2 = canonical(s2);
  const orbit2 = new Set();
  for (let n = 0; n < 4; n++) orbit2.add(shapeKey(normalize(rotate(s2, n, 1))));
  assert.ok(orbit2.has(shapeKey(can2)));

  const s3 = [
    [0, 0, 0],
    [1, 0, 0],
    [2, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  const can3 = canonical(s3);
  const orbit3 = new Set();
  const gens = [];
  for (const axis of ['x', 'y', 'z']) {
    for (const dir of [1, -1]) gens.push((c) => rotate([c], axis, dir)[0]);
  }
  const stack = [(c) => [...c]];
  const seen3 = new Set();
  while (stack.length) {
    const f = stack.pop();
    const marker = [f([0, 0, 0]), f([1, 0, 0]), f([0, 1, 0]), f([0, 0, 1])]
      .map((c) => c.join(','))
      .join('|');
    if (seen3.has(marker)) continue;
    seen3.add(marker);
    orbit3.add(shapeKey(normalize(s3.map((c) => f(c)))));
    for (const g of gens) stack.push((c) => g(f(c)));
  }
  assert.ok(orbit3.has(shapeKey(can3)));
});

test('pickRandom: подставляемый rng, фигура из списка, список не мутирован', () => {
  const list2 = generatePolyominoes(5, 2);
  const before2 = list2.map(shapeKey).join(';');
  const pick = pickRandom(5, 2, () => 0.5);
  assert.equal(pick.length, 5);
  assert.ok(
    list2.some(
      (s) =>
        keySet(s).size === keySet(pick).size &&
        [...keySet(s)].every((k) => keySet(pick).has(k))
    )
  );
  assert.equal(list2.map(shapeKey).join(';'), before2);

  const list3 = generatePolyominoes(4, 3);
  const first = pickRandom(4, 3, () => 0);
  assert.deepEqual(keySet(first), keySet(list3[0]));
  assert.deepEqual(shapeKey(normalize(first)), shapeKey(normalize(list3[0])));
});

// Отражения (несобственные преобразования, det=-1): 2D — по x, 3D — по x/y/z.
function mirror2(cells) {
  return cells.map((c) => [-c[0], c[1]]);
}
function mirror3(cells, axis) {
  return cells.map((c) => {
    const m = [...c];
    m[axis === 'x' ? 0 : axis === 'y' ? 1 : 2] = -m[axis === 'x' ? 0 : axis === 'y' ? 1 : 2];
    return m;
  });
}

// Все собственные вращения как функции клетки (4 в 2D, 24 в 3D) — те же, что в src.
function allRotations(dim) {
  if (dim === 2) {
    const list = [];
    for (let n = 0; n < 4; n++) list.push((c) => rotate([c], n, 1)[0]);
    return list;
  }
  const gens = [];
  for (const axis of ['x', 'y', 'z']) {
    for (const dir of [1, -1]) gens.push((c) => rotate([c], axis, dir)[0]);
  }
  const seen = new Set();
  const list = [];
  const stack = [(c) => [...c]];
  while (stack.length) {
    const f = stack.pop();
    const key = [f([0, 0, 0]), f([1, 0, 0]), f([0, 1, 0]), f([0, 0, 1])]
      .map((c) => c.join(','))
      .join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(f);
    for (const g of gens) stack.push((c) => g(f(c)));
  }
  return list;
}

test('ни одна пара сгенерированных фигур не совпадает поворотом (canonical-ключи уникальны)', () => {
  for (const size of [4, 5, 6]) {
    for (const dim of [2, 3]) {
      const list = generatePolyominoes(size, dim);
      const keys = list.map((s) => shapeKey(canonical(s)));
      const uniq = new Set(keys);
      assert.equal(uniq.size, keys.length, `size=${size} dim=${dim}: две фигуры в одной орбите поворотов`);
      // canonical каждой фигуры принадлежит её собственной орбите (не "чужой" минимум)
      const rots = allRotations(dim);
      for (const s of list) {
        const base = shapeKey(canonical(s));
        let found = false;
        for (const f of rots) {
          if (shapeKey(canonical(normalize(s.map((c) => f(c))))) === base) { found = true; break; }
        }
        assert.ok(found, `size=${size} dim=${dim}: canonical вне орбиты поворотов`);
      }
    }
  }
});

test('ни одна пара не совпадает поворотом — явный перебор всех поворотов (2D/4, 3D/4)', () => {
  for (const dim of [2, 3]) {
    const list = generatePolyominoes(4, dim);
    const rots = allRotations(dim);
    let hits = 0;
    for (let i = 0; i < list.length; i++) {
      const ki = keySet(list[i]);
      for (let j = i + 1; j < list.length; j++) {
        for (const f of rots) {
          const rn = normalize(list[j].map((c) => f(c)));
          const kj = keySet(rn);
          if (kj.size === ki.size && [...ki].every((k) => kj.has(k))) hits++;
        }
      }
    }
    assert.equal(hits, 0, `dim=${dim}: пара фигур совпала поворотом`);
  }
});

test('поворот любой сгенерированной фигуры не меняет её canonical (орбита замкнута)', () => {
  for (const size of [4, 5, 6]) {
    for (const dim of [2, 3]) {
      const rots = allRotations(dim);
      for (const s of generatePolyominoes(size, dim)) {
        const base = shapeKey(canonical(s));
        for (const f of rots) {
          const r = normalize(s.map((c) => f(c)));
          assert.equal(shapeKey(canonical(r)), base, `size=${size} dim=${dim}: поворот ушёл из орбиты`);
        }
      }
    }
  }
});

test('зеркальные фигуры различаются: отражение не теряется и не склеивается канонизацией', () => {
  for (const size of [4, 5, 6]) {
    for (const dim of [2, 3]) {
      const list = generatePolyominoes(size, dim);
      const keys = new Set(list.map((s) => shapeKey(canonical(s))));
      let lostMirror = 0;
      for (const s of list) {
        const base = shapeKey(canonical(s));
        const mirrors = dim === 2 ? [mirror2(s)] : ['x', 'y', 'z'].map((ax) => mirror3(s, ax));
        let accounted = false;
        for (const m of mirrors) {
          const km = shapeKey(canonical(normalize(m)));
          if (km === base) { accounted = true; break; } // симметричная форма — зеркало то же
          if (keys.has(km)) { accounted = true; break; } // хиральная пара: зеркало — отдельная фигура списка
        }
        assert.ok(accounted, `size=${size} dim=${dim}: зеркало фигуры не в списке и не совпадает с ней`);
        if (!accounted) lostMirror++;
      }
      assert.equal(lostMirror, 0, `size=${size} dim=${dim}: потерянные зеркала`);
    }
  }
});

test('существует хиральная пара (зеркала — разные фигуры, обе в списке)', () => {
  // 2D: L-тетрамино и её отражение J — разные canonical, обе среди 7 фигур.
  const l2 = [
    [0, 0],
    [1, 0],
    [2, 0],
    [2, 1],
  ];
  const j2 = normalize(mirror2(l2));
  const list24 = generatePolyominoes(4, 2);
  const keys24 = new Set(list24.map((s) => shapeKey(canonical(s))));
  assert.notEqual(shapeKey(canonical(l2)), shapeKey(canonical(j2)));
  assert.ok(keys24.has(shapeKey(canonical(l2))));
  assert.ok(keys24.has(shapeKey(canonical(j2))));

  // 3D: среди 8 тетракубов есть фигура, чьё отражение — другая фигура списка.
  const list34 = generatePolyominoes(4, 3);
  const keys34 = new Set(list34.map((s) => shapeKey(canonical(s))));
  let chiralPair = 0;
  for (const s of list34) {
    const base = shapeKey(canonical(s));
    for (const ax of ['x', 'y', 'z']) {
      const km = shapeKey(canonical(normalize(mirror3(s, ax))));
      if (km !== base && keys34.has(km)) chiralPair++;
    }
  }
  assert.ok(chiralPair > 0, 'в 3D/4 нет ни одной хиральной пары — зеркала склеены');
});

// D1: pickRandom кэширует список фигур по (size,dim) и не мутирует кэш:
// второй вызов для 3D-6 быстрее 20 мс (первый — генерация списка ~444 мс).
test('pickRandom: кэш (size,dim), второй вызов < 20 мс, кэш не мутирован', () => {
  const listBefore = generatePolyominoes(6, 3).map((s) => s.map((c) => [...c]));
  const t0 = performance.now();
  pickRandom(6, 3, () => 0.5);
  const t1 = performance.now();
  const second = pickRandom(6, 3, () => 0.5);
  const t2 = performance.now();
  assert.ok(t2 - t1 < 20, `второй pickRandom(6,3) ${(t2 - t1).toFixed(2)} ms >= 20 ms`);
  assert.ok(second.length === 6, 'pickRandom(6,3) вернул фигуру из 6 клеток');
  const listAfter = generatePolyominoes(6, 3);
  assert.deepEqual(listAfter.map((s) => s.map((c) => c.join(',')).join('|')).sort().join(';'),
    listBefore.map((s) => s.map((c) => c.join(',')).join('|')).sort().join(';'), 'кэш/список фигур мутирован');
});

test('pickRandom от seed: поток фигур детерминирован и воспроизводим', () => {
  const rngA = mulberry32(42);
  const rngB = mulberry32(42);
  const seqA = [];
  const seqB = [];
  for (let i = 0; i < 50; i++) {
    seqA.push(shapeKey(normalize(pickRandom(5, 3, rngA))));
    seqB.push(shapeKey(normalize(pickRandom(5, 3, rngB))));
  }
  assert.deepEqual(seqA, seqB);
  // другой seed — другой поток (не константа)
  const rngC = mulberry32(7);
  const seqC = [];
  for (let i = 0; i < 50; i++) seqC.push(shapeKey(normalize(pickRandom(5, 3, rngC))));
  assert.notDeepEqual(seqA, seqC);
  // все выбранные фигуры действительно из списка размера
  const list = generatePolyominoes(5, 3);
  const keys = new Set(list.map((s) => shapeKey(normalize(s))));
  for (const k of seqA) assert.ok(keys.has(k));
});

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
