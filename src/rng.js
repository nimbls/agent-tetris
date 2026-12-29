// Детерминированный PRNG по seed (mulberry32) — общий поток фигур в
// сетевом ПвП: оба клиента и Worker строят одну и ту же последовательность
// от seed из сообщения `start`. Без DOM, без зависимостей.
// rng() возвращает число в [0, 1) — как ждёт src/polyomino.js pickRandom.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = a + 0x6d2b79f5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// Случайное целое в [0, n) от rng — для выбора фигуры из списка.
export function nextInt(rng, n) {
  return Math.floor(rng() * n);
}

// Поток значений rng от seed — для тестов «одинаковый seed → одинаковая
// последовательность» и для построения потока фигур (не мутирует seed).
export function rngStream(seed, count) {
  const rng = mulberry32(seed);
  const out = new Array(count);
  for (let i = 0; i < count; i++) out[i] = rng();
  return out;
}
