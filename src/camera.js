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
//
// Лист 1 (п.3.4): клетка мира переводится в клетку ВИДА cellToView() —
// поворот toView() и сдвиг, чтобы клетки вида лежали в [0, w')×[0, d'),
// где w', d' — ширина и глубина стакана в этом виде (при нечётном виде
// они меняются местами). Кубы, стенки, тень и стрелки рисуются от клеток
// вида прежней изометрией project() при виде 0; projectView() остаётся
// только для отдельных точек.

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

// Размеры стакана в координатах вида: при нечётном виде ширина и глубина
// меняются местами (поворот на 90°/270°).
export function viewSize(board, view) {
  const { v } = cs(view);
  return { w: v % 2 === 0 ? board.w : board.d, d: v % 2 === 0 ? board.d : board.w };
}

// Сдвиг канонических координат, чтобы клетки вида лежали в [0, w')×[0, d').
// toView поворачивает решётку w×d; сдвиг компенсирует отрицательные
// координаты (минимальный xv/zv у угла стакана). Сдвиг — константа для всех
// клеток стакана, на порядок глубины не влияет. min xv/zv по x∈[0,w), z∈[0,d):
// v=0: (0,0); v=1: (-(d-1), 0); v=2: (-(w-1), -(d-1)); v=3: (0, -(w-1))
export function viewShift(view, board) {
  const { v } = cs(view);
  const w = board.w, d = board.d;
  const sx = v === 1 ? d - 1 : v === 2 ? w - 1 : 0;
  const sz = v === 2 ? d - 1 : v === 3 ? w - 1 : 0;
  return { sx, sz };
}

// Клетка мира → клетка вида (п.3.4): поворот toView() и сдвиг в [0, w')×[0, d').
// y (высота) не поворачивается. Биекция клеток стакана w×h×d на клетки вида
// [0, w')×[0, h)×[0, d'): 4 шага камеры (view+4 ≡ view) возвращают исходную
// клетку; вид 0 — тождество. Чистая функция.
export function cellToView(cell, view, board) {
  const c = cell.length === 3 ? cell : [cell[0], cell[1], 0];
  const { xv, zv } = toView(c[0], c[2], view);
  const { sx, sz } = viewShift(view, board);
  return { x: xv + sx, y: c[1], z: zv + sz };
}

// Обратно: клетка вида → клетка мира (для обратимости и тестов).
export function cellFromView(cv, view, board) {
  const { sx, sz } = viewShift(view, board);
  const w = fromView(cv.x - sx, cv.z - sz, view);
  const norm = (n) => (n === 0 ? 0 : n); // убираем -0 после поворота на 180°
  return { x: norm(Math.round(w.dx)), y: cv.y, z: norm(Math.round(w.dz)) };
}

// Точка мира (x,y,z — любые, не только целые клетки) → канонические
// координаты вида (п.3.4): поворот toView и сдвиг viewShift, чтобы клетки
// вида лежали в [0,w')×[0,d'). y не поворачивается. Для кубов/стенок/границ
// проекции — единый базис с origin3d; projectView остаётся для точек.
export function viewPoint(x, y, z, view, board) {
  const { xv, zv } = toView(x, z, view);
  const { sx, sz } = viewShift(view, board);
  return { x: xv + sx, y, z: zv + sz };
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

// Ключ глубины клетки для вида (п.3.5): «насколько клетка в экране»
// (канонический xv + zv) минус высота y: y растёт вниз, поэтому выше —
// ближе к зрителю (ключ больше). Меньше ключ — дальше, рисуется раньше.
// Массив — клетка мира (поворачивается toView для вида), объект {x,y,z} —
// уже каноническая клетка вида (сдвиг не влияет на порядок, здесь не нужен).
export function depthKey(cell, view) {
  const c = cell.x !== undefined ? [cell.x, cell.y, cell.z]
    : (cell.length === 3 ? cell : [cell[0], cell[1], 0]);
  const { xv, zv } = cell.x !== undefined ? { xv: cell.x, zv: cell.z } : toView(c[0], c[2], view);
  return xv + zv - c[1];
}

// Компаратор painter's algorithm (п.3.5) — одна формула в iso.compareDepth
// для канонических клеток вида (объекты {x,y,z} или массивы [x,y,z]).
// camera.compareDepth(a, b, view) принимает и клетки мира (массивы — для
// них применяется toView вида; сдвиг cellToView — константа, на порядок не
// влияет) и уже канонические клетки (объекты {x,y,z} — без поворота).
// Формула: xv+zv−y по возрастанию (выше — ближе к зрителю), при равенстве
// y по убыванию (ниже рисуется раньше), затем xv, затем zv. Финальный
// тай-брейк по целым координатам делает порядок полным, циклы невозможны,
// равная глубина не ломает сортировку.
export function compareDepth(a, b, view) {
  return canonCompare(a, b, view);
}

// Клетка → канонический массив [xv, y, zv]: объект {x,y,z} уже канон
// (сдвиг не нужен для порядка), массив — клетка мира, поворачивается toView.
function canonCell(c, view) {
  if (c.x !== undefined) return [c.x, c.y, c.z];
  if (c.length === 3) {
    const v = toView(c[0], c[2], view);
    return [v.xv, c[1], v.zv];
  }
  return [c[0], c[1], 0];
}

function canonCompare(a, b, view) {
  const ca = canonCell(a, view), cb = canonCell(b, view);
  const ka = ca[0] + ca[2] - ca[1], kb = cb[0] + cb[2] - cb[1];
  if (ka !== kb) return ka - kb;            // дальние (меньше xv+zv−y) — раньше
  if (ca[1] !== cb[1]) return cb[1] - ca[1]; // ниже по экрану (больше y) — раньше
  if (ca[0] !== cb[0]) return ca[0] - cb[0];
  return ca[2] - cb[2];
}
