// Вид камеры 3D: чистый модуль без DOM и без состояния игры.
// Вид 0…3 — поворот точки зрения вокруг вертикали (y) шагами по 90°
// (по часовой стрелке при увеличении вида: C — следующий, Z — предыдущий).
// Камера НЕ меняет состояние игры: вид влияет только на проекцию и на
// пересчёт экранных направлений/осей в мировые. При виде 0 экранные оси
// совпадают с мировыми (x — «влево-вправо», z — «к себе-от себя»).
//
// Мировые оси: x — вправо, z — глубина («уходит в экран», +z = от зрителя),
// y — высота (+y = вниз экрана). Канонические экранные координаты (вид 0):
// xv — «влево-вправо» (+xv = вправо), zv — «к себе-от себя» (+zv = от себя).

export const VIEW_COUNT = 4; // 0, 1, 2, 3; 4 шага по 90° = исходный вид

// cos/sin угла поворота сцены для вида: сцена поворачивается на -view*90°
// вокруг вертикали (камера — на +view*90°). Целочисленные значения для 90°.
function cs(view) {
  const v = ((view % VIEW_COUNT) + VIEW_COUNT) % VIEW_COUNT;
  // [cos(-v*90°), sin(-v*90°)] = [cos(v*90°), -sin(v*90°)]
  const cos = [1, 0, -1, 0][v];
  const sin = [0, -1, 0, 1][v];
  return { cos, sin, v };
}

// Следующий/предыдущий вид (dir: 1 — по часовой (C), -1 — против (Z)).
export function nextView(view, dir = 1) {
  const { v } = cs(view);
  return ((v + dir) % VIEW_COUNT + VIEW_COUNT) % VIEW_COUNT;
}

// Мировые (x, z) → канонические экранные (xv, zv) для данного вида.
// Поворот точки мира вокруг вертикали на -view*90°: камера «смотрит» так,
// что при любом виде канонические оси экрана одинаковы.
export function toView(x, z, view) {
  const { cos, sin } = cs(view);
  return {
    xv: x * cos + z * sin,
    zv: -x * sin + z * cos,
  };
}

// Обратно: канонический экранный вектор (dxv, dzv) → мировые (dx, dz).
// Поворот канонического вектора на +view*90° вокруг вертикали.
export function fromView(dxv, dzv, view) {
  const { cos, sin } = cs(view);
  return {
    dx: dxv * cos - dzv * sin,
    dz: dxv * sin + dzv * cos,
  };
}

// Экранное направление → мировой сдвиг (dx, dz) для клавиш/кнопок/жестов.
// 'left'/'right' — по горизонтали экрана, 'in'/'out' — «к себе»/«от себя».
// Инвариант: toView(screenToWorld('left', v)) даёт xv = -1 при любом v —
// «влево на экране остаётся влево» (аналогично для остальных направлений).
export function screenToWorld(dir, view) {
  const map = { left: [-1, 0], right: [1, 0], in: [0, -1], out: [0, 1] };
  const d = map[dir];
  if (!d) throw new Error(`camera: unknown screen dir ${dir}`);
  const w = fromView(d[0], d[1], view);
  return { dx: Math.round(w.dx), dz: Math.round(w.dz) };
}

// Экранная ось поворота → мировая ось и знак направления оси.
//   'x' — экранная ось «влево-вправо» (Q/A): направлена вдоль экранного
//         «вправо» (канонический +xv); знак — проекция экранного «вправо»
//         (screenToWorld('right', view)) на выбранную мировую ось.
//   'z' — экранная ось «к себе-от себя» (E/D): направлена вдоль «от себя»
//         (канонический +zv); знак — проекция screenToWorld('out', view).
//   'y' — вертикаль: не меняется никогда (W/S), знак задаёт клавиша.
// Знак вычисляется из screenToWorld (скалярное произведение экранного
// направления на мировую ось), а не из отдельной таблицы — таблицы для
// нечётных видов расходились с fromView (угол в fromView: sin = -sin(v*90°)).
// При виде 0: 'x' → {axis:'x', sign:1}, 'z' → {axis:'z', sign:1} — как было.
// Клавиша передаёт dir (1 — «по часовой» вокруг экранной оси, -1 — против):
// итоговый вызов rotate3(axis, sign * dir).
export function screenAxisToWorld(axis, view) {
  const { v } = cs(view);
  if (axis === 'y') return { axis: 'y', sign: 1 };
  if (axis !== 'x' && axis !== 'z') throw new Error(`camera: unknown axis ${axis}`);
  // Экранное направление, вдоль которого направлена ось: 'x' → «вправо»,
  // 'z' → «от себя». Его мировой вектор — единственный источник знака.
  const world = screenToWorld(axis === 'x' ? 'right' : 'out', view);
  // Мировая ось: чётный вид — та же буква (x→x, z→z), нечётный — другая
  // (x→z, z→x): после поворота на 90° горизонталь экрана — это глубина.
  const a = v % 2 === 0 ? axis : (axis === 'x' ? 'z' : 'x');
  const sign = a === 'x' ? world.dx : world.dz;
  return { axis: a, sign: Math.sign(sign) };
}

// Ключ глубины клетки для вида: «насколько клетка в экране» (канонический
// xv + zv). Меньше — дальше от зрителя. Высота y — отдельный уровень
// сравнения (как в iso.compareDepth): верх стакана дальше, низ ближе.
export function depthKey(cell, view) {
  const c = cell.length === 3 ? cell : [cell[0], cell[1], 0];
  const { xv, zv } = toView(c[0], c[2], view);
  return xv + zv + c[1] * 1024;
}

// Компаратор painter's algorithm для вида: от дальнего к ближнему.
// Порядок уровней — как в iso.compareDepth (сначала x+z, потом y, потом
// координаты): при виде 0 тождествен iso.compareDepth. Финальный тай-брейк
// по каноническим координатам делает порядок полным, циклы невозможны,
// равная глубина не ломает сортировку.
export function compareDepth(a, b, view) {
  const ca = a.length === 3 ? a : [a[0], a[1], 0];
  const cb = b.length === 3 ? b : [b[0], b[1], 0];
  const ka = toView(ca[0], ca[2], view);
  const kb = toView(cb[0], cb[2], view);
  const sa = ka.xv + ka.zv;
  const sb = kb.xv + kb.zv;
  if (sa !== sb) return sa - sb;            // дальние (меньше xv+zv) — раньше
  if (ca[1] !== cb[1]) return ca[1] - cb[1]; // выше по экрану (меньше y) — раньше
  if (ka.xv !== kb.xv) return ka.xv - kb.xv;
  return ka.zv - kb.zv;
}
