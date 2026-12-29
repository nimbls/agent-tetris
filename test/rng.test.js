// Тесты src/rng.js: детерминизм mulberry32 (одинаковый seed → одинаковая
// последовательность; разные seed → разные потоки; seed не мутируется),
// значения в [0,1), совместимость с pickRandom (общий поток фигур ПвП).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32, nextInt, rngStream } from '../src/rng.js';
import { pickRandom } from '../src/polyomino.js';

test('rng: одинаковый seed → одинаковая последовательность (100 значений)', () => {
  const a = rngStream(42, 100);
  const b = rngStream(42, 100);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, rngStream(43, 100));
});

test('rng: последовательность воспроизводима между независимыми вызовами', () => {
  const s = 123456789;
  const first = mulberry32(s);
  const second = mulberry32(s);
  for (let i = 0; i < 50; i++) assert.equal(first(), second());
});

test('rng: разные seed → разные потоки (первые 20 значений)', () => {
  const a = rngStream(1, 20);
  const b = rngStream(2, 20);
  assert.notDeepEqual(a, b);
  // потоки не совпадают ни в одной позиции с потоком другого seed — маловероятно,
  // но достаточно, что последовательности различаются целиком (неDeepEqual выше).
});

test('rng: значения в [0, 1), 0 <= v < 1', () => {
  const rng = mulberry32(7);
  for (let i = 0; i < 1000; i++) {
    const v = rng();
    assert.ok(v >= 0 && v < 1, `значение ${v} вне [0,1)`);
  }
});

test('rng: seed не мутируется снаружи (число передаётся по значению)', () => {
  let seed = 987654321;
  const before = seed;
  const rng = mulberry32(seed);
  rngStream(seed, 50);
  assert.equal(seed, before);
  // повторный вызов от той же переменной даёт ту же последовательность
  assert.deepEqual(rngStream(seed, 30), rngStream(before, 30));
});

test('rng: nextInt — целое в [0, n), детерминировано от seed', () => {
  const a = mulberry32(5);
  const b = mulberry32(5);
  const vals = [];
  for (let i = 0; i < 100; i++) {
    const n = nextInt(a, 7);
    assert.ok(Number.isInteger(n) && n >= 0 && n < 7);
    vals.push(n);
  }
  const again = [];
  for (let i = 0; i < 100; i++) again.push(nextInt(b, 7));
  assert.deepEqual(vals, again);
});

test('rng: общий seed → одинаковый поток фигур (pickRandom, size 4/5/6, dim 2/3)', () => {
  for (const size of [4, 5, 6]) {
    for (const dim of [2, 3]) {
      const a = mulberry32(20261229);
      const b = mulberry32(20261229);
      const fa = [];
      const fb = [];
      for (let i = 0; i < 50; i++) {
        fa.push(pickRandom(size, dim, a).canonical);
        fb.push(pickRandom(size, dim, b).canonical);
      }
      assert.deepEqual(fa, fb, `поток фигур совпал для size=${size} dim=${dim}`);
    }
  }
});

test('rng: seed приводится к uint32 (отрицательный/большой seed не ломает)', () => {
  assert.deepEqual(rngStream(-1, 10), rngStream(4294967295, 10));
  assert.deepEqual(rngStream(4294967296, 10), rngStream(0, 10));
});
