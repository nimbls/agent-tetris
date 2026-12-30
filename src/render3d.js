// Изометрическая 3D-отрисовка на canvas 2D context через src/iso.js.
// Без WebGL и зависимостей: чистые функции, принимают контекст и состояние.
// Куб рисуется тремя видимыми гранями, цвет грани — по освещению (iso.js).
// Порядок отрисовки — painter's algorithm: дальние кубы раньше ближних.

import { project, projectView, compareDepth, faceColor, ISO_CELL, ISO_COS, ISO_SIN } from './iso.js';
import { compareDepth as compareDepthView } from './camera.js';
import { hardDropDistance } from './board.js';
import { canvasColors, applyCanvasTheme } from './render2d.js';
import {
  layoutArrows, drawArrow, drawAxisLine, drawKeyLabel, ARROW_R, ARROW_LEN, HEAD_L,
} from './arrows.js';

const PAD = 8;
export { PAD };
const COL = {
  bg: '#161d28',
  well: '#263040',      // каркас стакана
  wellEdge: '#3a4a5e',  // рёбра дна/задних стенок
  locked: [79, 140, 255],
  piece: [255, 209, 102],
  ghost: [140, 160, 190],
  next: [111, 220, 140],
};

// Экранные границы стакана: минимальный ограничивающий прямоугольник проекции
// всех 8 углов стакана (x in {0,w}, z in {0,d}, y in {0,h}) для данного вида.
// Проекция аффинна по (x, z), поэтому прямоугольник углов покрывает и рёбра.
function boardBounds3d(board, cell, view) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const x of [0, board.w]) {
    for (const z of [0, board.d]) {
      for (const y of [0, board.h]) {
        const p = projectView(x, y, z, cell, view);
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
    }
  }
  return { minX, maxX, minY, maxY };
}

// Запас канваса под стрелки поворота вокруг экранных осей (D6): стрелки вынесены
// за пределы фигуры (ARROW_LEN от центра) и не должны обрезаться краем канваса
// ни при каком положении фигуры внутри стакана. Максимальный вынос любой
// стрелки (дуга + наконечник + подпись) от центра фигуры — длина оси
// drawAxisLine: ARROW_LEN + ARROW_R + HEAD_L + 6. Симметричный запас по всем
// сторонам, чтобы размер канваса не зависел от положения фигуры (не дёргался).
export const arrowMargin3d = () => ARROW_LEN + ARROW_R + HEAD_L + 6;

// Смещение начала координат, чтобы весь стакан (x in [0,w], z in [0,d],
// y in [0,h]) попадал в канвас при любом виде: левый верхний угол ограничивающего
// прямоугольника проекции — в (PAD + arrowMargin3d, PAD + arrowMargin3d). Вид 0:
// самая дальняя левая точка (0, h, d) — поведение исходное плюс запас под стрелки.
export function origin3d(board, cell = ISO_CELL, view = 0) {
  const b = boardBounds3d(board, cell, view);
  const m = arrowMargin3d();
  return {
    x: PAD + m - b.minX,
    y: PAD + m - b.minY,
  };
}

// Размер канваса под стакан: ограничивающий прямоугольник проекции стакана для
// данного вида + поля PAD и запас под стрелки (arrowMargin3d) по периметру
// (+4 по высоте на толщину штрихов). Чистая функция — для вписывания в вьюпорт
// (src/layout.js) и теста (test/layout.test.js).
export function glassSize3d(board, cell = ISO_CELL, view = 0) {
  const b = boardBounds3d(board, cell, view);
  const m = arrowMargin3d();
  return {
    w: Math.ceil(b.maxX - b.minX) + (PAD + m) * 2,
    h: Math.ceil(b.maxY - b.minY) + (PAD + m) * 2 + 4,
  };
}

export function fitBoardCanvas3d(canvas, board, cell = ISO_CELL, view = 0) {
  const g = glassSize3d(board, cell, view);
  canvas.width = g.w;
  canvas.height = g.h;
}

// Углы куба (x,y,z — абсолютные координаты клетки, cell — размер клетки,
// view — вид камеры 0…3).
function corners(x, y, z, cell, view) {
  return {
    tl: projectView(x, y, z, cell, view),        // (x, z)
    tr: projectView(x + 1, y, z, cell, view),    // (x+1, z)
    bl: projectView(x, y, z + 1, cell, view),    // (x, z+1)
    br: projectView(x + 1, y, z + 1, cell, view),
    tlb: projectView(x, y + 1, z, cell, view),
    trb: projectView(x + 1, y + 1, z, cell, view),
    blb: projectView(x, y + 1, z + 1, cell, view),
    brb: projectView(x + 1, y + 1, z + 1, cell, view),
  };
}

function path(ctx, pts) {
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
}

// Куб с тремя гранями и цветом по освещению. fill=false — только контур.
// view — вид камеры (0…3): углы куба считаются через projectView.
function drawCube(ctx, x, y, z, cell, rgb, ox, oy, opts = {}, view = 0) {
  const c = corners(x, y, z, cell, view);
  const shift = (p) => ({ x: p.x + ox, y: p.y + oy });
  const faces = [
    ['top', [c.tl, c.tr, c.br, c.bl]],
    ['right', [c.tr, c.br, c.brb, c.trb]],
    ['left', [c.bl, c.br, c.brb, c.blb]],
  ];
  if (opts.fill) {
    for (const [face, pts] of faces) {
      ctx.fillStyle = faceColor(rgb, face);
      path(ctx, pts.map(shift));
      ctx.fill();
    }
  }
  if (opts.stroke !== false) {
    ctx.strokeStyle = opts.stroke || 'rgba(0,0,0,.35)';
    ctx.lineWidth = opts.lineWidth || 1;
    for (const [, pts] of faces) {
      path(ctx, pts.map(shift));
      ctx.stroke();
    }
  }
}

// Каркас стакана: дно (сетка) + две задние стенки (линии).
function drawWell(ctx, board, ox, oy, cell, view) {
  const { w, h, d } = board;
  const p = (x, y, z) => shift(projectView(x, y, z, cell, view), ox, oy);
  ctx.strokeStyle = COL.well;
  ctx.lineWidth = 1;
  // дно: линии вдоль x (по z) и вдоль z (по x) на y = h
  for (let z = 0; z <= d; z++) {
    ctx.beginPath();
    ctx.moveTo(p(0, h, z).x, p(0, h, z).y);
    ctx.lineTo(p(w, h, z).x, p(w, h, z).y);
    ctx.stroke();
  }
  for (let x = 0; x <= w; x++) {
    ctx.beginPath();
    ctx.moveTo(p(x, h, 0).x, p(x, h, 0).y);
    ctx.lineTo(p(x, h, d).x, p(x, h, d).y);
    ctx.stroke();
  }
  // задняя правая стенка (z = 0): вертикали по x и верхнее ребро
  ctx.strokeStyle = COL.wellEdge;
  for (let x = 0; x <= w; x++) {
    ctx.beginPath();
    ctx.moveTo(p(x, 0, 0).x, p(x, 0, 0).y);
    ctx.lineTo(p(x, h, 0).x, p(x, h, 0).y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(p(0, 0, 0).x, p(0, 0, 0).y);
  ctx.lineTo(p(w, 0, 0).x, p(w, 0, 0).y);
  ctx.stroke();
  // задняя левая стенка (x = 0): вертикали по z и верхнее ребро
  for (let z = 0; z <= d; z++) {
    ctx.beginPath();
    ctx.moveTo(p(0, 0, z).x, p(0, 0, z).y);
    ctx.lineTo(p(0, h, z).x, p(0, h, z).y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(p(0, 0, 0).x, p(0, 0, 0).y);
  ctx.lineTo(p(0, 0, d).x, p(0, 0, d).y);
  ctx.stroke();
}

const shift = (pt, ox, oy) => ({ x: pt.x + ox, y: pt.y + oy });

// «Тень» (призрак) фигуры на дне: спуск по y до упора, бледные грани.
function drawGhost(ctx, board, piece, ox, oy, cell, view) {
  if (!piece) return;
  const dist = hardDropDistance(board, piece);
  if (dist <= 0) return;
  const ghost = { cells: piece.cells.map((c) => [...c]), x: piece.x, y: piece.y + dist, z: piece.z || 0 };
  const abs = board.pieceCells(ghost);
  ctx.save();
  ctx.globalAlpha = 0.45;
  for (const c of abs) drawCube(ctx, c[0], c[1], c[2], cell, COL.ghost, ox, oy, { fill: true, stroke: false }, view);
  ctx.restore();
}

// Все кубы (зафиксированные + текущая фигура), отсортированные painter's
// с учётом вида камеры: дальние по каноническим экранным осям — раньше.
function drawCubes(ctx, board, piece, ox, oy, cell, view) {
  const cubes = [];
  for (const k of board.cells) {
    const p = k.split(',');
    cubes.push([Number(p[0]), Number(p[1]), Number(p[2])]);
  }
  const pieceKeys = new Set();
  if (piece) {
    for (const c of board.pieceCells(piece)) {
      cubes.push(c);
      pieceKeys.add(`${c[0]},${c[1]},${c[2]}`);
    }
  }
  cubes.sort((a, b) => compareDepthView(a, b, view));
  for (const c of cubes) {
    drawCube(ctx, c[0], c[1], c[2], cell, pieceKeys.has(`${c[0]},${c[1]},${c[2]}`) ? COL.piece : COL.locked, ox, oy, { fill: true }, view);
  }
}

export function pieceScreenCenter(board, piece, opts = {}) {
  // Экранный центр текущей фигуры: среднее проекций центров клеток + ox/oy.
  // Чистая (по состоянию), без DOM. null, если фигуры нет.
  if (!piece) return null;
  const cell = opts.cell || ISO_CELL;
  const view = opts.view || 0;
  const ox = opts.ox !== undefined ? opts.ox : origin3d(board, cell, view).x;
  const oy = opts.oy !== undefined ? opts.oy : origin3d(board, cell, view).y;
  const cells = board.pieceCells(piece);
  if (!cells.length) return null;
  let sx = 0, sy = 0;
  for (const c of cells) {
    const p = projectView(c[0] + 0.5, c[1] + 0.5, c[2] + 0.5, cell, view);
    sx += p.x; sy += p.y;
  }
  return { x: sx / cells.length + ox, y: sy / cells.length + oy };
}

// Раскладка шести экранных стрелок у текущей фигуры (для отрисовки и hit-теста
// клика/тапа). Экранная: вид камеры НЕ участвует (стрелки привязаны к экрану;
// мировую ось и знак для экранной оси берёт main.js из camera.screenAxisToWorld).
export function pieceArrows(board, piece, opts = {}) {
  const center = pieceScreenCenter(board, piece, opts);
  if (!center) return null;
  return layoutArrows(center, { r: ARROW_R, off: ARROW_LEN });
}

export function drawBoard3d(ctx, board, piece, opts = {}) {
  const cell = opts.cell || ISO_CELL;
  const view = opts.view || 0;
  const ox = opts.ox !== undefined ? opts.ox : origin3d(board, cell, view).x;
  const oy = opts.oy !== undefined ? opts.oy : origin3d(board, cell, view).y;
  ctx.fillStyle = canvasColors().bg; // D5: фон 3D-канваса из темы, как 2D (applyCanvasTheme)
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  drawWell(ctx, board, ox, oy, cell, view);
  drawGhost(ctx, board, piece, ox, oy, cell, view);
  drawCubes(ctx, board, piece, ox, oy, cell, view);
  // Стрелки поворота вокруг экранных осей у текущей фигуры (3D, лист 3).
  if (piece && opts.arrows !== false) {
    const center = pieceScreenCenter(board, piece, { cell, view, ox, oy });
    const layout = opts.arrowLayout || (center ? layoutArrows(center, { r: ARROW_R, off: ARROW_LEN }) : null);
    if (layout) {
      const hl = opts.arrows && opts.arrows.highlight;
      for (const axis of ['x', 'y', 'z']) {
        const axisHl = hl && hl.axis === axis;
        drawAxisLine(ctx, center, axis, { highlight: axisHl });
      }
      const labels = { 'x/1': 'Q', 'x/-1': 'A', 'y/1': 'W', 'y/-1': 'S', 'z/1': 'E', 'z/-1': 'D' };
      for (const s of layout) {
        const isHl = hl && hl.axis === s.axis && hl.dir === s.dir;
        drawArrow(ctx, s, { highlight: isHl });
        drawKeyLabel(ctx, s, labels[`${s.axis}/${s.dir}`]);
      }
    }
  }
}

export function drawNext3d(ctx, next, opts = {}) {
  const cell = opts.cell || 14;
  const view = opts.view || 0;
  ctx.fillStyle = canvasColors().bg; // D5: фон окна «следующая фигура» из темы, как 2D
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (!next || !next.length) return;
  // границы проекции фигуры — центрируем в канвасе
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const c of next) {
    for (const p of [projectView(c[0], c[1], c[2], cell, view), projectView(c[0] + 1, c[1] + 1, c[2] + 1, cell, view)]) {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    }
  }
  const ox = Math.floor((ctx.canvas.width - (maxX - minX)) / 2 - minX);
  const oy = Math.floor((ctx.canvas.height - (maxY - minY)) / 2 - minY);
  for (const c of next) drawCube(ctx, c[0], c[1], c[2], cell, COL.next, ox, oy, { fill: true, stroke: 'rgba(0,0,0,.3)' }, view);
}

export function drawHud3d(elScore, elLevel, elLines, game) {
  elScore.textContent = game.score;
  elLevel.textContent = game.level;
  elLines.textContent = game.lines;
}
