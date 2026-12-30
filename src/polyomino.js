// Полимино (2D) и поликубы (3D): генерация, повороты, каноническая форма.
// Клетка — массив [x, y] (dim=2) или [x, y, z] (dim=3). Без зависимостей.

const DIRS_2D = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

const DIRS_3D = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

// Строковый ключ клетки для множеств и сравнения.
function cellKey(cell) {
  return cell.join(',');
}

// Сдвиг к нулевым минимумам + лексикографическая сортировка. Не мутирует вход.
// -0 из поворотов (y=-0) нормализуется в 0: строковый ключ "-0,1" отличается
// от "0,1" и ломал бы множества клеток.
export function normalize(cells) {
  const dim = cells[0].length;
  const mins = Array(dim).fill(Infinity);
  for (const c of cells) {
    for (let i = 0; i < dim; i++) mins[i] = Math.min(mins[i], c[i]);
  }
  const out = cells.map((c) => c.map((v, i) => {
    const d = v - mins[i];
    return d === 0 ? 0 : d; // -0 → 0
  }));
  out.sort((a, b) => {
    for (let i = 0; i < dim; i++) {
      if (a[i] !== b[i]) return a[i] - b[i];
    }
    return 0;
  });
  return out;
}

// Ограничивающий бокс клеток: минимумы и максимумы по каждой оси.
// dim берётся из первой клетки (2 — [x,y], 3 — [x,y,z]).
function bbox(cells) {
  const dim = cells[0].length;
  const min = Array(dim).fill(Infinity);
  const max = Array(dim).fill(-Infinity);
  for (const c of cells) for (let i = 0; i < dim; i++) {
    if (c[i] < min[i]) min[i] = c[i];
    if (c[i] > max[i]) max[i] = c[i];
  }
  return { min, max };
}

// Истинный центр бокса по каждой оси: (min + max) / 2 (полуцелый при чётной
// ширине). Используется для привязки визуального центра фигуры к точке поля
// (piece.cx): round(target - center) даёт ошибку ≤ 0.5 клетки за поворот, и
// привязка к абсолютному cx не даёт ей накапливаться.
function centerOfBox(b) {
  return b.min.map((m, i) => (m + b.max[i]) / 2);
}

// Центр поворота (пивот) по каждой оси: floor((min + max) / 2) — округление
// ВНИЗ к узлу сетки, одинаковое по всем осям. Решение об округлении центра у
// фигур с чётной шириной (зафиксировано здесь, D2):
//   * при чётной ширине/высоте (max-min+1 чётно) истинный центр полуцелый
//     (бокс 0..3 → 1.5); округляем вниз к узлу — пивот целый всегда;
//   * целый пивот ⇒ c - пивот целое, rot(целого) целое, пивот + целое =
//     целое: клетки после поворота остаются целыми БЕЗ дополнительного
//     round, поэтому 4 поворота вокруг одной точки — точное тождество
//     (rot^4 = id), орбита формы замыкается без дрейфа и без накопления
//     ошибки округления в клетках;
//   * floor стабилен при w ↔ h: поворот на 90° меняет оси бокса местами, и
//     floor по обеим осям даёт один и тот же «нижне-левый» узел центра
//     фигуры — пивот не скачет между поворотами;
//   * сдвиг визуального центра от поворота вокруг узла (а не истинного
//     центра) ≤ 1 клетки и убирается привязкой якоря к piece.cx в
//     rotatePiece (≤ 0.5 клетки за поворот, не накапливается).
// Округление вниз применяется только к пивоту; истинный центр (centerOfBox)
// для привязки не округляется никогда.
function pivotOf(b) {
  return b.min.map((m, i) => Math.floor((m + b.max[i]) / 2));
}
// Пивот клеток (floor-центр бокса, целый узел сетки) в координатах клеток —
// экспорт для spawn (piece.cx) и rotatePiece (относительный пивот).
export function pivotOfCells(cells) {
  return pivotOf(bbox(cells));
}

// Истинный центр бокса клеток (для spawn: piece.cx и rotatePiece: привязка).
export function centerOfCells(cells) {
  return centerOfBox(bbox(cells));
}

// Поворот вокруг центра (пивота) ограничивающего бокса фигуры (D2): визуально
// фигура остаётся на месте (сдвиг центра ≤ 0.5 клетки после привязки якоря в
// rotatePiece), 4 поворота возвращают исходную форму (орбита замкнута и в
// 2D, и в 3D — клетки целые, rot^4 = id без накопления round-ошибки).
// origin — необязательный пивот (для фигур, созданных вне spawn, берётся
// pivotOf бокса текущих клеток). Возвращает { cells: повёрнутые клетки
// (нормализованы к min=0, целые), centerNorm: истинный центр бокса
// нормализованных клеток (для привязки визуального центра к piece.cx) }.
// Не мутирует вход.
// 2D: axis — число шагов по 90° (dir=1 по часовой (x,y)->(y,-x), dir=-1
// против); поворот за один проход (rot^axis) — при axis кратном 4 клетки
// возвращаются ровно исходные. 3D: axis — 'x'|'y'|'z', один шаг 90° по
// часовой при dir=1 (координата по оси вращения не меняется).
export function rotateAroundCenter(cells, axis, dir, origin) {
  if (cells.length === 0) return { cells: [], centerNorm: origin || [0, 0, 0] };
  const dim = cells[0].length;
  const b = bbox(cells);
  const p = origin || pivotOf(b);
  const out = [];
  if (dim === 2) {
    let n = (((typeof axis === 'number' ? axis : 0) % 4) + 4) % 4;
    if (dir < 0) n = (4 - n) % 4; // против часовой = 4-n шагов по часовой
    for (const cell of cells) {
      let x = cell[0] - p[0], y = cell[1] - p[1];
      for (let s = 0; s < n; s++) { const t = x; x = y; y = -t; }
      out.push([p[0] + x, p[1] + y]);
    }
  } else {
    const d = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
    const sgn = dir > 0 ? 1 : -1;
    const a = (d + 1) % 3, bb = (d + 2) % 3;
    for (const cell of cells) {
      const v = [...cell];
      const va = v[a] - p[a], vb = v[bb] - p[bb];
      v[a] = p[a] + vb * sgn;
      v[bb] = p[bb] - va * sgn;
      out.push(v);
    }
  }
  const norm = normalize(out);
  return { cells: norm, centerNorm: centerOfBox(bbox(norm)) };
}

// Поворот на 90°: 2D — в плоскости (dir — число шагов, dir=1: (x,y)->(y,-x));
// 3D — вокруг оси axis ('x'|'y'|'z') на 90° по часовой при dir=1.
// Поворот вокруг угла (0,0) фигуры: базовая операция для канонической формы
// и орбит (там клетки нормализуются отдельно). Поворот «на месте» для игры —
// rotateAroundCenter (D2).
export function rotate(cells, axis, dir) {
  if (cells.length === 0) return [];
  const dim = cells[0].length;
  const out = [];
  for (const c of cells) {
    let x = c[0],
      y = c[1],
      z = dim === 3 ? c[2] : 0;
    if (dim === 2) {
      // axis — число шагов по 90° в плоскости (x, y) -> (y, -x) за шаг.
      const n = (((typeof axis === 'number' ? axis : 0) % 4) + 4) % 4;
      for (let s = 0; s < n; s++) {
        const t = x;
        x = y;
        y = -t;
      }
      out.push([x, y]);
    } else {
      const d = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
      const sgn = dir > 0 ? 1 : -1;
      // поворот на 90° вокруг оси d: две другие координаты (a,b) -> (b*sgn, -a*sgn)
      const a = (d + 1) % 3,
        b = (d + 2) % 3;
      const v = [x, y, z];
      const va = v[a],
        vb = v[b];
      v[a] = vb * sgn;
      v[b] = -va * sgn;
      out.push([v[0], v[1], v[2]]);
    }
  }
  return out;
}

// Все собственные вращения (det=+1): 4 в 2D, 24 в 3D. Каждое — функция клетки.
function rotations(dim) {
  if (dim === 2) {
    const list = [];
    for (let n = 0; n < 4; n++) {
      list.push((c) => {
        let x = c[0],
          y = c[1];
        for (let s = 0; s < n; s++) {
          const t = x;
          x = y;
          y = -t;
        }
        return [x, y];
      });
    }
    return list;
  }
  // Замыкание генераторов — поворотов на ±90° вокруг x, y, z.
  const gens = [];
  for (const axis of ['x', 'y', 'z']) {
    for (const dir of [1, -1]) gens.push((c) => rotate([c], axis, dir)[0]);
  }
  const seen = new Set();
  const list = [];
  const stack = [(c) => [...c]];
  while (stack.length) {
    const f = stack.pop();
    const key = f([0, 0, 0]).join(',') + '|' + f([1, 0, 0]).join(',') + '|' + f([0, 1, 0]).join(',') + '|' + f([0, 0, 1]).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(f);
    for (const g of gens) {
      stack.push((c) => g(f(c)));
    }
  }
  return list;
}

const ROT_2D = rotations(2);
const ROT_3D = rotations(3);

// Каноническая форма: минимум normalize по всем поворотам. Зеркала не
// отождествляются (только собственные вращения), поэтому 2D-числа —
// односторонние, а 3D — поликубы с различимыми зеркальными формами.
export function canonical(cells) {
  const dim = cells[0].length;
  let best = null;
  const list = dim === 2 ? ROT_2D : ROT_3D;
  for (const f of list) {
    const cand = normalize(cells.map((c) => f(c)));
    const key = cand.map(cellKey).join('|');
    if (best === null || key < best.key) best = { cells: cand, key };
  }
  return best.cells;
}

function neighbors(cell, dim) {
  const out = [];
  if (dim === 2) {
    for (const [dx, dy] of DIRS_2D) out.push([cell[0] + dx, cell[1] + dy]);
  } else {
    for (const [dx, dy, dz] of DIRS_3D) out.push([cell[0] + dx, cell[1] + dy, cell[2] + dz]);
  }
  return out;
}

function occupiedSet(cells) {
  const s = new Set(cells.map(cellKey));
  return s;
}

// Все уникальные (с точностью до поворотов) фиксированные полимино из size
// клеток. Рост от затравки + дедупликация по canonical. Результат отсортирован.
export function generatePolyominoes(size, dim) {
  if (size < 1) return [];
  let current = [normalize([[0, 0]])];
  if (dim === 3) current = [normalize([[0, 0, 0]])];
  for (let k = 1; k < size; k++) {
    const next = new Map();
    for (const shape of current) {
      const occ = occupiedSet(shape);
      for (const cell of shape) {
        for (const nb of neighbors(cell, dim)) {
          if (occ.has(cellKey(nb))) continue;
          const grown = normalize([...shape, nb]);
          const can = canonical(grown);
          const key = can.map(cellKey).join('|');
          if (!next.has(key)) next.set(key, can);
        }
      }
    }
    current = [...next.values()].sort((a, b) => {
      const ka = a.map(cellKey).join('|');
      const kb = b.map(cellKey).join('|');
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
  }
  return current;
}

// Кэш списков фигур по ключу (size,dim): генерация списка (самая дорогая
// часть — для 3D-6 это ~444 мс на вызов) выполняется один раз; при выдаче
// клетки клонируются, кэш не мутируется (поток фигур и тесты не могут
// изменить его). Детерминизм от seed не меняется: rng выбирает только
// индекс из списка, порядок генерации списка фиксирован (generatePolyominoes
// детерминирован), поэтому последовательность фигур от seed та же, что без
// кэша.
const shapeCache = new Map();

function cachedShapes(size, dim) {
  const key = `${size},${dim}`;
  if (!shapeCache.has(key)) shapeCache.set(key, generatePolyominoes(size, dim));
  return shapeCache.get(key);
}

// Выбор случайной фигуры из списка размера size; rng() возвращает [0,1).
// Возвращает копию клеток; список (кэш) не мутирует.
export function pickRandom(size, dim, rng) {
  const list = cachedShapes(size, dim);
  if (list.length === 0) return null;
  const i = Math.floor(rng() * list.length);
  return list[i].map((c) => [...c]);
}