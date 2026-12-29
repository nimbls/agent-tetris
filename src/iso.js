import { toView } from './camera.js';

// Изометрическая проекция: чистая математика, без canvas и DOM.
// Оси сцены: x — вправо (по экрану вправо-вверх), z — глубина (по экрану
// влево-вверх, «уходит в экран»), y — высота (по экрану вниз, +y = вниз).
// Вид: тетрис «провалился в экран» из 2D — ось глубины уходит от зрителя.
// Вид камеры (0…3, шаг 90° вокруг вертикали) учитывается в projectView:
// мир сначала поворачивается вокруг вертикали на -view*90° (канонические
// экранные оси одинаковы при любом виде), затем применяется изометрия.

export const ISO_CELL = 24;                       // px на клетку по x/z/y
export const ISO_COS = Math.cos(Math.PI / 6);     // ≈ 0.8660254 — наклон оси x/z по горизонтали
export const ISO_SIN = Math.sin(Math.PI / 6);     // 0.5 — наклон оси x/z по вертикали

// Экранные координаты точки (x, y, z). Детерминировано, без округления.
export function project(x, y, z, cell = ISO_CELL) {
  return {
    x: (x - z) * cell * ISO_COS,
    y: (x + z) * cell * ISO_SIN + y * cell,
  };
}

// Экранные координаты точки с учётом вида камеры (0…3, шаг 90° вокруг
// вертикали). Мир поворачивается в канонические экранные оси (toView),
// затем применяется та же изометрия — вид 0 тождественен project().
export function projectView(x, y, z, cell = ISO_CELL, view = 0) {
  const v = toView(x, z, view);
  return project(v.xv, y, v.zv, cell);
}

// Ключ глубины клетки: меньше значение — дальше от зрителя (рисуется раньше).
// Глубина в сцену: (x + z) — «насколько клетка в экране», y — высота
// (верх стакана дальше от зрителя, низ — ближе).
export function depthKey(cell) {
  const c = cell.length === 3 ? cell : [cell[0], cell[1], 0];
  return c[0] + c[2] + c[1] * 1024;
}

// Компаратор painter's algorithm: от дальнего к ближнему. Строгий слабый
// порядок (финальный тай-брейк по целым координатам делает порядок полным,
// циклы невозможны). Равная глубина не ломает сортировку.
export function compareDepth(a, b) {
  const ca = a.length === 3 ? a : [a[0], a[1], 0];
  const cb = b.length === 3 ? b : [b[0], b[1], 0];
  const ka = ca[0] + ca[2];
  const kb = cb[0] + cb[2];
  if (ka !== kb) return ka - kb;          // дальние (меньше x+z) — раньше
  if (ca[1] !== cb[1]) return ca[1] - cb[1]; // выше по экрану (меньше y) — раньше
  if (ca[0] !== cb[0]) return ca[0] - cb[0];
  return ca[2] - cb[2];
}

// Освещение: фиксированный свет справа-сверху (в экранных осях).
const LIGHT = [1, -0.55, -0.25];
const LIGHT_LEN = Math.hypot(LIGHT[0], LIGHT[1], LIGHT[2]);
const FACES = {
  top: [0, -1, 0],   // верхняя грань (нормаль вверх экрана)
  right: [1, 0, 0],  // правая грань (вниз-вправо)
  left: [0, 0, 1],   // левая грань (вниз-влево)
};

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

// Яркость грани 0..1 по направлению света (детерминировано).
export function faceBrightness(face) {
  const n = FACES[face];
  if (!n) return 0;
  return Math.max(0, dot(n, LIGHT) / LIGHT_LEN);
}

// Цвет грани: базовый rgb [r,g,b] (0..255) затеняется по яркости грани.
// Три видимые грани дают три разных оттенка.
export function faceColor(rgb, face) {
  const b = 0.35 + 0.65 * faceBrightness(face);
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v * b)));
  return `rgb(${clamp(rgb[0])}, ${clamp(rgb[1])}, ${clamp(rgb[2])})`;
}

// Три видимые грани куба (порядок отрисовки внутри куба: top → right → left).
export const CUBE_FACES = ['top', 'right', 'left'];
