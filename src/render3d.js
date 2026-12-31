// Изометрическая 3D-отрисовка на canvas 2D context через src/iso.js.
// Без WebGL и зависимостей: чистые функции, принимают контекст и состояние.
// Куб рисуется тремя видимыми гранями, цвет грани — по освещению (iso.js).
// Порядок отрисовки — painter's algorithm: дальние кубы раньше ближних.
//
// Лист 1 (п.3.4): кубы и стенки строятся от КЛЕТОК ВИДА (camera.cellToView) и
// рисуются прежней изометрией project() при виде 0. projectView() остаётся
// только для отдельных точек (центры фигур, границы проекции окна «следующая»
// — и те переведены на viewPoint, чтобы origin3d и рисование были в одном
// базисе). Видимые грани при любом виде — всегда верх, +x' (xp), +z' (zp).
// Порядок кубов (п.3.5): compareDepth iso.js для канонических клеток вида
// (xv+zv−y по возрастанию, y по убыванию, затем xv, zv) — depthOrder().

import { project, projectView, compareDepth, faceColor, ISO_CELL, ISO_COS, ISO_SIN } from './iso.js';
import { cellToView, viewSize, viewPoint, viewShift } from './camera.js';
import { hardDropDistance } from './board.js';
import { canvasColors, applyCanvasTheme } from './render2d.js';
import { sizeCanvas, cssSize } from './canvas.js';
import {
  layoutArrows, drawArrow, drawAxisLine, drawKeyLabel, ARROW_R, ARROW_LEN, HEAD_L,
} from './arrows.js';

const PAD = 8;
export { PAD };
export const COL = {
  bg: '#161d28',
  well: '#263040',      // каркас стакана
  wellEdge: '#3a4a5e',  // рёбра дна/задних стенок
  locked: [79, 140, 255],
  piece: [255, 209, 102],
  ghost: [140, 160, 190],
  next: [111, 220, 140],
  // Лист 6 (R10): палитра глубины — 6 цветов по кругу, в одном объекте
  // с остальными цветами (как COL). Слой 0 — дно; соседние слои разные.
  layers: ['#3a5a8c', '#5aa8c4', '#8fd08a', '#e8c45a', '#e07a5f', '#b26b8c'],
};

// Лист 6 (R10): цвет слоя h − 1 − y (0 — дно) из палитры COL.layers по кругу.
// Чистая функция: без ctx/DOM/стороны эффектов, соседние слои разного цвета
// (6 цветов палитры попарно различны), y вне [0, h−1] тоже работает (mod 6).
export function layerColor(y, h) {
  const idx = ((h - 1 - y) % 6 + 6) % 6;
  const hex = COL.layers[idx];
  const m = hex.match(/^#([0-9a-f]{6})$/i);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Дефолтный «стакан» окна «следующая»: клетки фигуры мировые, но канонический
// сдвиг нужен один для всех клеток фигуры (центрирование компенсирует его).
const NEXT_BOARD = { w: 4, d: 4, h: 12 };

// Экранные границы стакана: минимальный ограничивающий прямоугольник проекции
// всех 8 углов стакана в КООРДИНАТАХ ВИДА — xv in {0, vs.w}, zv in {0, vs.d}
// (vs = viewSize(board, view): границы коробки, по которым рисуются стенки
// drawWell и кубы corners, п.3.4), y in {0, h}. Углы проецируются напрямую
// project(xv, y, zv, cell) при виде 0 — БЕЗ cellToView: тот рассчитан на
// клетки [0,w)×[0,d) и сдвигает углы коробки на viewShift (на 1 меньше), из-за
// чего в видах 1–3 bbox съезжал на клетку и край стакана выходил за канвас
// (вид 1: x до 408 и y до 743 при канвасе 380×734; вид 3: x от −28). Проекция
// аффинна по (xv, zv), прямоугольник 8 углов покрывает и все рёбра коробки.
// Базис один с рисованием: стенки/кубы строятся от тех же координат вида.
export function boardBounds3d(board, cell, view) {
  const vs = viewSize(board, view);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const xv of [0, vs.w]) {
    for (const zv of [0, vs.d]) {
      for (const y of [0, board.h]) {
        const p = project(xv, y, zv, cell);
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
    }
  }
  return { minX, maxX, minY, maxY };
}

// Лист 2 (п.3.6): полей под стрелки НЕТ — геометрия стрелок от клетки
// (arrowMetrics в src/arrows.js), а центры прижимаются внутрь канваса
// clampLayout-ом при отрисовке (pieceArrows с w/h канваса). Запаса по периметру
// больше нет: glassSize3d = проекция стакана + 2·PAD по ширине и + 2·PAD + 4 по
// высоте (как до листа 2, без arrowMargin3d).
// Смещение начала координат, чтобы весь стакан (x in [0,w], z in [0,d],
// y in [0,h]) попадал в канвас при любом виде: левый верхний угол
// ограничивающего прямоугольника проекции — в (PAD, PAD). Поля под стрелки
// нет (п.3.6: glassSize3d без запаса, прижим — clampLayout по центрам).
// Вид 0: самая дальняя левая точка (0, h, d) — поведение исходное (базис
// канонический, согласован с кубами/стенками).
export function origin3d(board, cell = ISO_CELL, view = 0) {
  const b = boardBounds3d(board, cell, view);
  return { x: PAD - b.minX, y: PAD - b.minY };
}

// Размер канваса под стакан (п.3.6, без запаса): ограничивающий прямоугольник
// проекции стакана для данного вида + 2·PAD по ширине и + 2·PAD + 4 по высоте
// (4 — толщина штрихов). Стрелки полей не получают: их геометрия от клетки,
// а центры у края прижимаются clampLayout-ом. Чистая функция — для вписывания
// в вьюпорт (src/layout.js) и теста (test/layout.test.js). Сдвиг канона не
// меняет w/h (разность min/max), поэтому размер не зависит от базиса.
export function glassSize3d(board, cell = ISO_CELL, view = 0) {
  const b = boardBounds3d(board, cell, view);
  return {
    w: Math.ceil(b.maxX - b.minX) + PAD * 2,
    h: Math.ceil(b.maxY - b.minY) + PAD * 2 + 4,
  };
}

export function fitBoardCanvas3d(canvas, board, cell = ISO_CELL, view = 0) {
  const g = glassSize3d(board, cell, view);
  sizeCanvas(canvas, g.w, g.h); // лист 5: все fitBoardCanvas* через sizeCanvas (буфер CSS×dpr, стиль CSS px, setTransform(dpr…))
}

// Углы куба (x,y,z — абсолютные координаты клетки, cell — размер клетки,
// view — вид камеры 0…3) в КАНОНИЧЕСКИХ координатах вида (п.3.4): клетка мира
// cellToView (поворот + сдвиг в [0,w')×[0,d')), затем прежняя изометрия
// project() при виде 0. Видимые грани при любом виде — верх, +x', +z'.
function corners(x, y, z, cell, view, board) {
  const cv = cellToView([x, y, z], view, board);
  const xp = cv.x + 1, zp = cv.z + 1;
  return {
    tl: project(cv.x, y, cv.z, cell),
    tr: project(xp, y, cv.z, cell),
    bl: project(cv.x, y, zp, cell),
    br: project(xp, y, zp, cell),
    tlb: project(cv.x, y + 1, cv.z, cell),
    trb: project(xp, y + 1, cv.z, cell),
    blb: project(cv.x, y + 1, zp, cell),
    brb: project(xp, y + 1, zp, cell),
  };
}

function path(ctx, pts) {
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
}

// Куб с тремя видимыми гранями и цветом по освещению. fill=false — только
// контур. view — вид камеры (0…3): углы куба считаются от канонической клетки
// вида (corners → cellToView → project при виде 0). Видимые грани при любом
// виде — всегда верх, +x' (xp), +z' (zp) (п.3.4).
export function drawCube(ctx, x, y, z, cell, rgb, ox, oy, opts = {}, view = 0, board = NEXT_BOARD) {
  const c = corners(x, y, z, cell, view, board);
  const shift = (p) => ({ x: p.x + ox, y: p.y + oy });
  const faces = [
    ['top', [c.tl, c.tr, c.br, c.bl]],
    ['xp', [c.tr, c.br, c.brb, c.trb]],
    ['zp', [c.bl, c.br, c.brb, c.blb]],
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

// Каркас стакана (п.3.4) в канонических координатах вида: дно (сетка по
// x', z' на y = h) + две задние стенки — x' = 0 и z' = 0 (вертикали и
// верхние рёбра). Точки — viewPoint (единый базис с origin3d/corners).
function drawWell(ctx, board, ox, oy, cell, view) {
  const vs = viewSize(board, view);
  const h = board.h;
  const vp = (x, y, z) => viewPoint(x, y, z, view, board);
  const pv = (xv, y, zv) => shift(project(xv, y, zv, cell), ox, oy);
  const p = (x, y, z) => pv(vp(x, y, z).x, y, vp(x, y, z).z);
  ctx.strokeStyle = COL.well;
  ctx.lineWidth = 1;
  // дно: линии вдоль x' (zv = const) и вдоль z' (xv = const) на y = h
  for (let zv = 0; zv <= vs.d; zv++) {
    ctx.beginPath();
    ctx.moveTo(pv(0, h, zv).x, pv(0, h, zv).y);
    ctx.lineTo(pv(vs.w, h, zv).x, pv(vs.w, h, zv).y);
    ctx.stroke();
  }
  for (let xv = 0; xv <= vs.w; xv++) {
    ctx.beginPath();
    ctx.moveTo(pv(xv, h, 0).x, pv(xv, h, 0).y);
    ctx.lineTo(pv(xv, h, vs.d).x, pv(xv, h, vs.d).y);
    ctx.stroke();
  }
  // задняя стенка z' = 0: вертикали по x' и верхнее ребро
  ctx.strokeStyle = COL.wellEdge;
  for (let xv = 0; xv <= vs.w; xv++) {
    ctx.beginPath();
    ctx.moveTo(pv(xv, 0, 0).x, pv(xv, 0, 0).y);
    ctx.lineTo(pv(xv, h, 0).x, pv(xv, h, 0).y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(pv(0, 0, 0).x, pv(0, 0, 0).y);
  ctx.lineTo(pv(vs.w, 0, 0).x, pv(vs.w, 0, 0).y);
  ctx.stroke();
  // задняя стенка x' = 0: вертикали по z' и верхнее ребро
  for (let zv = 0; zv <= vs.d; zv++) {
    ctx.beginPath();
    ctx.moveTo(pv(0, 0, zv).x, pv(0, 0, zv).y);
    ctx.lineTo(pv(0, h, zv).x, pv(0, h, zv).y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(pv(0, 0, 0).x, pv(0, 0, 0).y);
  ctx.lineTo(pv(0, 0, vs.d).x, pv(0, 0, vs.d).y);
  ctx.stroke();
}

const shift = (pt, ox, oy) => ({ x: pt.x + ox, y: pt.y + oy });

// «Тень» (призрак) фигуры на дне: спуск по y до упора, контур места падения.
// Лист 6 (R10): рисуется ПОСЛЕ всех кубов (порядок задаёт drawBoard3d),
// контуром — без заливки, линия 2 px, цвет фигуры (COL.piece), а не
// полупрозрачной заливкой до кубов. Чистая по ctx — для теста (render3d-depth).
export function drawGhost(ctx, board, piece, ox, oy, cell, view) {
  if (!piece) return;
  const dist = hardDropDistance(board, piece);
  if (dist <= 0) return;
  const ghost = { cells: piece.cells.map((c) => [...c]), x: piece.x, y: piece.y + dist, z: piece.z || 0 };
  const rgb = `rgb(${COL.piece.join(', ')})`;
  for (const c of board.pieceCells(ghost)) drawCube(ctx, c[0], c[1], c[2], cell, COL.piece, ox, oy, { fill: false, stroke: rgb, lineWidth: 2 }, view, board);
}

// Лист 6 (R10): след фигуры на дне — уникальные канонические пары (x', z')
// клеток текущей фигуры (cellToView, п.3.4; y не участвует — клетки дна под
// фигурой имеют те же x', z'). Порядок — порядок клеток фигуры (детерминирован),
// дубликаты сняты. Чистая функция — для теста (render3d-depth).
export function floorFootprint(board, piece, view) {
  if (!piece) return [];
  const seen = new Set();
  const out = [];
  for (const c of board.pieceCells(piece)) {
    const cv = cellToView(c.length === 3 ? c : [c[0], c[1], 0], view, board);
    const k = `${cv.x},${cv.z}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push([cv.x, cv.z]);
  }
  return out;
}

// Лист 6 (R10): след на дне — клетки дна (y = h, сетка drawWell) под каждой
// клеткой текущей фигуры (по x', z' из floorFootprint) заливаются
// полупрозрачным цветом фигуры (globalAlpha 0.35, top-грань клетки дна).
// Вызывается в drawBoard3d после drawWell и до drawCubes (заливка дна под
// кубами). Чистая по ctx — для теста (render3d-depth).
export function drawFloorTrace(ctx, board, piece, ox, oy, cell, view) {
  if (!piece) return;
  const h = board.h;
  const alpha = 0.35;
  ctx.save();
  ctx.globalAlpha = alpha;
  for (const [xv, zv] of floorFootprint(board, piece, view)) {
    const c = corners(xv, h, zv, cell, view, board);
    ctx.fillStyle = faceColor(COL.piece, 'top');
    path(ctx, [c.tl, c.tr, c.br, c.bl].map((p) => ({ x: p.x + ox, y: p.y + oy })));
    ctx.fill();
  }
  ctx.restore();
}

// Порядок рисования кубов (п.3.5): клетки мира → канонические клетки вида
// (cellToView), затем compareDepth (xv+zv−y по возрастанию, y по убыванию,
// затем xv, zv). Чистая функция — экспортируется для теста (render3d-order).
export function depthOrder(cells, view, board) {
  return cells
    .map((c) => ({ c, v: cellToView(c.length === 3 ? c : [c[0], c[1], 0], view, board) }))
    .sort((a, b) => compareDepth(a.v, b.v))
    .map((o) => o.c);
}

// Все кубы (зафиксированные + текущая фигура), отсортированные painter's
// algorithm по каноническим клеткам вида (depthOrder/compareDepth, п.3.5).
export function drawCubes(ctx, board, piece, ox, oy, cell, view) {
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
  const order = depthOrder(cubes, view, board);
  for (const c of order) {
    drawCube(ctx, c[0], c[1], c[2], cell, pieceKeys.has(`${c[0]},${c[1]},${c[2]}`) ? COL.piece : layerColor(c[1], board.h), ox, oy, { fill: true }, view, board);
  }
}

export function pieceScreenCenter(board, piece, opts = {}) {
  // Экранный центр текущей фигуры: среднее проекций центров клеток (в
  // канонических координатах вида — единый базис с origin3d) + ox/oy.
  // Чистая (по состоянию), без DOM. null, если фигуры нет.
  if (!piece) return null;
  const cell = opts.cell || ISO_CELL;
  const view = opts.view || 0;
  const board3 = opts.board || board;
  const ox = opts.ox !== undefined ? opts.ox : origin3d(board, cell, view).x;
  const oy = opts.oy !== undefined ? opts.oy : origin3d(board, cell, view).y;
  const cells = board.pieceCells(piece);
  if (!cells.length) return null;
  let sx = 0, sy = 0;
  for (const c of cells) {
    const vp = viewPoint(c[0] + 0.5, c[1] + 0.5, c[2] + 0.5, view, board3);
    const p = project(vp.x, vp.y, vp.z, cell);
    sx += p.x; sy += p.y;
  }
  return { x: sx / cells.length + ox, y: sy / cells.length + oy };
}

// Раскладка шести экранных стрелок у текущей фигуры (для отрисовки и hit-теста
// клика/тапа). Экранная: вид камеры НЕ участвует (стрелки привязаны к экрану;
// мировую ось и знак для экранной оси берёт main.js из camera.screenAxisToWorld).
// Раскладка шести экранных стрелок у текущей фигуры (для отрисовки и hit-теста
// клика/тапа). Лист 2 (п.3.6): геометрия от клетки — layoutArrows(center,
// { cell: opts.cell }); когда известны размеры канваса (opts.w/opts.h),
// центры прижимаются внутрь clampLayout-ом (вся стрелка с подписью внутри).
// Экранная: вид камеры НЕ участвует (стрелки привязаны к экрану; мировую ось
// и знак для экранной оси берёт main.js из camera.screenAxisToWorld).
export function pieceArrows(board, piece, opts = {}) {
  const center = pieceScreenCenter(board, piece, opts);
  if (!center) return null;
  // Лист 2 (п.3.6): геометрия от клетки (layoutArrows({cell})) и прижим центров
  // внутрь канваса (layoutArrows({cell, w, h}) → clampLayout), когда известны
  // размеры канваса. Без клетки — прежние значения по умолчанию (глифы).
  return layoutArrows(center, opts.cell !== undefined
    ? { cell: opts.cell, w: opts.w, h: opts.h }
    : { r: ARROW_R, off: ARROW_LEN });
}

export function drawBoard3d(ctx, board, piece, opts = {}) {
  const cell = opts.cell || ISO_CELL;
  const view = opts.view || 0;
  const board3 = opts.board || board;
  const ox = opts.ox !== undefined ? opts.ox : origin3d(board, cell, view).x;
  const oy = opts.oy !== undefined ? opts.oy : origin3d(board, cell, view).y;
  const c = cssSize(ctx); // лист 5: заливка фона по CSS-размеру, не по ctx.canvas.width (рисование в CSS-пикселях, transform dpr делает сам)
  ctx.fillStyle = canvasColors().bg; // D5: фон 3D-канваса из темы, как 2D (applyCanvasTheme)
  ctx.fillRect(0, 0, c.w, c.h);
  drawWell(ctx, board3, ox, oy, cell, view);
  // Лист 6 (R10): след на дне — полупрозрачная заливка клеток дна (y = h,
  // сетка drawWell) под каждой клеткой текущей фигуры (по x', z') — до кубов.
  drawFloorTrace(ctx, board3, piece, ox, oy, cell, view);
  drawCubes(ctx, board3, piece, ox, oy, cell, view);
  // Лист 6 (R10): тень места падения — ПОСЛЕ всех кубов, контуром (без
  // заливки, линия 2 px, цвет фигуры), а не полупрозрачной заливкой до кубов.
  drawGhost(ctx, board3, piece, ox, oy, cell, view);
  // Стрелки поворота вокруг экранных осей у текущей фигуры (3D, лист 2/3).
  // Лист 2 (п.3.6): рисуются только когда видны (opts.arrowsVisible !== false —
  // main.js: toggleArrows/H, на таче скрыты по умолчанию); геометрия от клетки
  // (pieceArrows → layoutArrows({cell}) + clampLayout по канвасу), подписи —
  // шрифт из метрик клетки (s.font), вынос подписи r+head+2 (вся подпись
  // внутри канваса при отступе прижима r+head+высота подписи).
  if (piece && opts.arrows !== false && opts.arrowsVisible !== false) {
    const center = pieceScreenCenter(board, piece, { cell, view, ox, oy, board: board3 });
    const layout = opts.arrowLayout || (center ? layoutArrows(center, { cell }) : null);
    if (layout) {
      const hl = opts.arrows && opts.arrows.highlight;
      for (const axis of ['x', 'y', 'z']) {
        const axisHl = hl && hl.axis === axis;
        drawAxisLine(ctx, center, axis, { highlight: axisHl, cell });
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
  const board3 = opts.board || NEXT_BOARD;
  const c = cssSize(ctx); // лист 5: фон и центрирование по CSS-размеру, не по ctx.canvas.width
  ctx.fillStyle = canvasColors().bg; // D5: фон окна «следующая» из темы, как 2D
  ctx.fillRect(0, 0, c.w, c.h);
  if (!next || !next.length) return;
  // границы проекции фигуры в канонических координатах вида — центрируем в канвасе
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const c of next) {
    for (const d of [0, 1]) {
      const vp = viewPoint(c[0] + d, c[1] + d, c[2] + d, view, board3);
      const p = project(vp.x, vp.y, vp.z, cell);
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    }
  }
  const ox = Math.floor((c.w - (maxX - minX)) / 2 - minX);
  const oy = Math.floor((c.h - (maxY - minY)) / 2 - minY);
  for (const c of next) drawCube(ctx, c[0], c[1], c[2], cell, COL.next, ox, oy, { fill: true, stroke: 'rgba(0,0,0,.3)' }, view, board3);
}

export function drawHud3d(elScore, elLevel, elLines, game) {
  elScore.textContent = game.score;
  elLevel.textContent = game.level;
  elLines.textContent = game.lines;
}
