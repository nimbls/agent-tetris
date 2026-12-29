// Логика стакана (2D и 3D). 2D — это d=1. Ось y — высота (вниз = +y),
// z — глубина. Занятые клетки — Set строковых ключей "x,y,z".
// Фигура (piece): {cells, x, y, z}, cells — массив относительных клеток
// [x, y] (2D) или [x, y, z] (3D).

import { rotate } from './polyomino.js';

function zOf(cell) {
  return cell.length > 2 ? cell[2] : 0;
}

export class Board {
  constructor(w, h, d = 1) {
    this.w = w;
    this.h = h;
    this.d = d;
    this.cells = new Set();
  }

  key(x, y, z) {
    return `${x},${y},${z}`;
  }

  // Клетка в пределах стакана?
  inBounds(cell) {
    const x = cell[0];
    const y = cell[1];
    const z = zOf(cell);
    return x >= 0 && x < this.w && y >= 0 && y < this.h && z >= 0 && z < this.d;
  }

  // Занята ли клетка (без проверки границ).
  occupied(x, y, z) {
    return this.cells.has(this.key(x, y, z));
  }

  // Абсолютные клетки фигуры.
  pieceCells(piece) {
    return piece.cells.map((c) => [c[0] + piece.x, c[1] + piece.y, zOf(c) + (piece.z || 0)]);
  }

  // Коллизия: выход за границы или пересечение с занятыми клетками.
  collides(piece) {
    for (const c of this.pieceCells(piece)) {
      if (!this.inBounds(c)) return true;
      if (this.cells.has(this.key(c[0], c[1], c[2]))) return true;
    }
    return false;
  }

  // Перенести клетки фигуры в занятые.
  lock(piece) {
    for (const c of this.pieceCells(piece)) {
      this.cells.add(this.key(c[0], c[1], c[2]));
    }
  }

  // Очистка полных рядов (2D: w клеток в ряду) или полных горизонтальных
  // слоёв (3D: w*d клеток в слое). Возвращает число очищенных рядов/слоёв.
  // Гравитация: клетки выше очищенных сдвигаются вниз (+y) на число
  // очищенных рядов ниже них.
  clearFull() {
    const full = [];
    const total = this.w * this.d;
    for (let y = 0; y < this.h; y++) {
      let count = 0;
      for (let x = 0; x < this.w; x++) {
        for (let z = 0; z < this.d; z++) {
          if (this.cells.has(this.key(x, y, z))) count++;
        }
      }
      if (count === total) full.push(y);
    }
    const next = new Set();
    for (const k of this.cells) {
      const parts = k.split(',');
      const x = Number(parts[0]);
      const y = Number(parts[1]);
      const z = Number(parts[2]);
      if (full.includes(y)) continue; // очищенный ряд/слой
      const drop = full.filter((fy) => fy > y).length; // очищенные ниже (+y)
      next.add(this.key(x, y + drop, z));
    }
    this.cells = next;
    return full.length;
  }

  // Добавить n мусорных рядов/слоёв с дырой снизу; содержимое сдвигается
  // вверх (−y). Дыра — одна клетка на ряд/слой (x из rng, z из rng).
  // Возвращает true, если стакан переполнен (содержимое ушло бы за верх).
  addGarbage(n, rng) {
    if (n <= 0) return false;
    const holes = [];
    for (let i = 0; i < n; i++) {
      holes.push({ x: Math.floor(rng() * this.w), z: Math.floor(rng() * this.d) });
    }
    let overflow = n >= this.h;
    const shifted = [];
    for (const k of this.cells) {
      const parts = k.split(',');
      const x = Number(parts[0]);
      const y = Number(parts[1]);
      const z = Number(parts[2]);
      const ny = y - n;
      if (ny < 0) {
        overflow = true;
        continue;
      }
      shifted.push([x, ny, z]);
    }
    this.cells.clear();
    for (const [x, y, z] of shifted) this.cells.add(this.key(x, y, z));
    // Мусор в нижние n рядов/слоёв (y в [h-n, h-1]).
    for (let i = 0; i < n; i++) {
      const y = this.h - n + i;
      if (y < 0 || y >= this.h) continue;
      const hx = holes[i].x;
      const hz = holes[i].z;
      for (let x = 0; x < this.w; x++) {
        for (let z = 0; z < this.d; z++) {
          if (x === hx && z === hz) continue;
          this.cells.add(this.key(x, y, z));
        }
      }
    }
    return overflow;
  }
}

// Сдвиг фигуры на (dx, dy, dz). Не мутирует исходную, возвращает новую.
export function move(piece, dx, dy, dz) {
  return {
    cells: piece.cells.map((c) => [...c]),
    x: piece.x + dx,
    y: piece.y + dy,
    z: (piece.z || 0) + (dz || 0),
  };
}

// Поворот фигуры с простейшим wall kick: пробуем (0,0,0) и смещения ±1
// по x и z, выбираем первый вариант без коллизии. Если ни один не подошёл —
// вращение не удалось, возвращаем копию исходной фигуры.
export function rotatePiece(piece, axis, dir, board) {
  const cells = rotate(piece.cells, axis, dir)
    .map((c) => c.map((v) => (v === 0 ? 0 : v))); // убираем -0 из поворота
  const kicks = [
    [0, 0, 0],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  for (const [kx, ky, kz] of kicks) {
    const cand = {
      cells,
      x: piece.x + kx,
      y: piece.y + ky,
      z: (piece.z || 0) + kz,
    };
    if (!board.collides(cand)) return cand;
  }
  return { cells: piece.cells.map((c) => [...c]), x: piece.x, y: piece.y, z: piece.z || 0 };
}

// На сколько клеток вниз (+y) фигура упадёт до упора.
export function hardDropDistance(board, piece) {
  let d = 0;
  while (true) {
    const cand = move(piece, 0, d + 1, 0);
    if (board.collides(cand)) break;
    d++;
  }
  return d;
}

// Появление фигуры по центру сверху: x = floor((w-maxX)/2),
// z = floor((d-maxZ)/2), y = 0 (верх стакана).
export function spawn(board, cells) {
  const c = cells.map((cc) => [...cc]);
  let maxX = 0;
  let maxZ = 0;
  for (const cc of c) {
    maxX = Math.max(maxX, cc[0]);
    maxZ = Math.max(maxZ, zOf(cc));
  }
  return {
    cells: c,
    x: Math.floor((board.w - maxX) / 2),
    y: 0,
    z: Math.floor((board.d - maxZ) / 2),
  };
}

// Очки за очистку: 100 * 2^(cleared-1) * level (cleared >= 1).
export function scoreFor(cleared, level) {
  if (cleared < 1) return 0;
  return 100 * Math.pow(2, cleared - 1) * level;
}
