// Логика стакана (2D и 3D). 2D — это d=1. Ось y — высота (вниз = +y),
// z — глубина. Занятые клетки — Set строковых ключей "x,y,z".
// Фигура (piece): {cells, x, y, z}, cells — массив относительных клеток
// [x, y] (2D) или [x, y, z] (3D).

import { rotateAroundCenter, centerOfCells, pivotOfCells } from './polyomino.js';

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
// cx — абсолютный якорь поворота (spawn): он привязан к точке поля, а не к
// клеткам, поэтому при каждом сдвиге и падении двигается вместе с фигурой
// на ту же дельту. Иначе после move/hardDrop rotatePiece привязывает якорь
// к старому месту появления и поворот переносит фигуру назад (D12).
export function move(piece, dx, dy, dz) {
  return {
    cells: piece.cells.map((c) => [...c]),
    x: piece.x + dx,
    y: piece.y + dy,
    z: (piece.z || 0) + (dz || 0),
    cx: piece.cx ? [piece.cx[0] + dx, piece.cx[1] + dy, (piece.cx[2] || 0) + (dz || 0)] : undefined,
  };
}

// Поворот фигуры вокруг пивота (floor-центр бокса клеток, D2): визуально
// фигура остаётся на месте (сдвиг центра ≤ 0.5 клетки при свободном повороте
// после привязки якоря), 4 поворота возвращают исходную форму (орбита
// замкнута и в 2D, и в 3D: клетки целые, rot^4 = id без round-ошибки).
// piece.cx — абсолютный визуальный центр фигуры при появлении (ставит spawn:
// piece.x + pivotOfCells(cells)); сам поворот цель берёт от ТЕКУЩЕЙ позиции
// (piece.x/y/z + pivotOfCells текущих клеток), а не от cx, поэтому после
// сдвига/падения (D12) фигура поворачивается на месте, куда её поставили,
// а не возвращается к месту появления. Без cx (фигуры вне spawn) цель =
// piece.x + pivotOfCells(текущих клеток) — тот же код.
// Простейший wall kick: пробуем (0,0,0) и смещения ±1 по x и z (сдвиг на 1
// клетку — описан в тестах), выбираем первый вариант без коллизии. Если ни
// один не подошёл — вращение не удалось, возвращаем копию исходной фигуры
// (состояние не меняется, вход не мутирует).
export function rotatePiece(piece, axis, dir, board) {
  const pivotOld = pivotOfCells(piece.cells);
  // цель поворота — абсолютный якорь piece.cx, СДВИНУТЫЙ вместе с фигурой
  // (move/Game.move/hardDrop двигают cx на ту же дельту, D12): каждый поворот
  // привязывает визуальный центр к одному и тому же (текущему) якорю, поэтому
  // позиция на поле не дрейфует за много поворотов (rot^4 возвращает исходную
  // позицию), а после сдвига/падения фигура поворачивается там, куда её
  // поставили, а не у места появления. Без cx (фигуры вне spawn) цель =
  // piece.x/y/z + pivotOfCells(текущих клеток) — тот же код, якоря нет.
  // centerNorm ниже — центр бокса ПОВЁРНУТЫХ (нормализованных) клеток:
  // cand.x = round(target - centerNorm) + kick привязывает визуальный центр
  // результата (cand.x + centerNorm) к абсолютному target; kick ±1 по x/z,
  // по осям вне поворота разность 0. Якорь целый.
  const target = piece.cx
    ? [piece.cx[0], piece.cx[1], piece.cx[2] || 0]
    : [piece.x + pivotOld[0], piece.y + pivotOld[1], (piece.z || 0) + (pivotOld[2] || 0)];
  // пивот поворота — ОТНОСИТЕЛЬНЫЙ floor-центр бокса текущих клеток (целый
  // узел сетки, стабилен при w↔h): piece.cx - piece.x, когда якорь есть
  // (cx абсолютный — из spawn или сдвинутый move'ом); поворот вокруг
  // абсолютного cx дал бы дробные клетки и дрейф орбиты. Без cx пивот =
  // pivotOfCells текущих клеток.
  const origin = piece.cx ? [piece.cx[0] - piece.x, piece.cx[1] - piece.y, (piece.cx[2] || 0) - (piece.z || 0)] : pivotOld;
  const { cells, centerNorm } = rotateAroundCenter(piece.cells, axis, dir, origin);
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
      // якорь: round(target - centerNorm) — привязка визуального центра
      // (cand.x + centerNorm) к абсолютному target (piece.cx); kick ±1 по
      // осям x/z; по осям, не затронутым поворотом, разность 0. Якорь целый.
      x: Math.round(target[0] - centerNorm[0]) + kx,
      y: Math.round(target[1] - centerNorm[1]) + ky,
      z: Math.round((target[2] || 0) - (centerNorm[2] || 0)) + kz,
      cx: piece.cx ? piece.cx.map((v) => v) : undefined,
    };
    if (!board.collides(cand)) return cand;
  }
  return { cells: piece.cells.map((c) => [...c]), x: piece.x, y: piece.y, z: piece.z || 0, cx: piece.cx ? piece.cx.map((v) => v) : undefined };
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
// z = floor((d-maxZ)/2), y = 0 (верх стакана). o — центр ограничивающего
// бокса клеток (дробный при чётной ширине/высоте): якорь поворота (D2),
// rotatePiece привязывает визуальный центр к piece.x + o при каждом повороте,
// чтобы позиция на поле не дрейфовала за много поворотов.
export function spawn(board, cells) {
  const c = cells.map((cc) => [...cc]);
  let maxX = 0;
  let maxZ = 0;
  for (const cc of c) {
    maxX = Math.max(maxX, cc[0]);
    maxZ = Math.max(maxZ, zOf(cc));
  }
  const pivot = pivotOfCells(c);
  const x = Math.floor((board.w - maxX) / 2);
  const z = Math.floor((board.d - maxZ) / 2);
  return {
    cells: c,
    x,
    y: 0,
    z,
    // cx — абсолютный якорь поворота (D2): piece.x + pivotOfCells(cells) —
    // floor-центр бокса клеток (целый узел сетки; решение об округлении
    // центра у фигур с чётной шириной: вниз, floor, одинаково по всем
    // осям). rotatePiece привязывает визуальный центр к cx при каждом
    // повороте, позиция на поле не дрейфует за много поворотов.
    cx: [x + pivot[0], 0 + pivot[1], z + (pivot[2] || 0)],
  };
}

// Очки за очистку: 100 * 2^(cleared-1) * level (cleared >= 1).
export function scoreFor(cleared, level) {
  if (cleared < 1) return 0;
  return 100 * Math.pow(2, cleared - 1) * level;
}
