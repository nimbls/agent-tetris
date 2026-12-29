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
export function normalize(cells) {
  const dim = cells[0].length;
  const mins = Array(dim).fill(0);
  for (const c of cells) {
    for (let i = 0; i < dim; i++) mins[i] = Math.min(mins[i], c[i]);
  }
  const out = cells.map((c) => c.map((v, i) => v - mins[i]));
  out.sort((a, b) => {
    for (let i = 0; i < dim; i++) {
      if (a[i] !== b[i]) return a[i] - b[i];
    }
    return 0;
  });
  return out;
}

// Поворот на 90°: 2D — в плоскости (dir — число шагов, dir=1: (x,y)->(y,-x));
// 3D — вокруг оси axis ('x'|'y'|'z') на 90° по часовой при dir=1.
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

// Выбор случайной фигуры из списка размера size; rng() возвращает [0,1).
// Возвращает копию клеток; список не мутирует.
export function pickRandom(size, dim, rng) {
  const list = generatePolyominoes(size, dim);
  if (list.length === 0) return null;
  const i = Math.floor(rng() * list.length);
  return list[i].map((c) => [...c]);
}
