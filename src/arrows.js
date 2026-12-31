// Круговые стрелки поворота вокруг экранных осей (лист 3).
// Чистая часть (геометрия и попадание точки в стрелку) — без DOM и canvas,
// тестируется (test/arrows.test.js). Отрисовка — функции с ctx ниже: рисунок
// один и для 3D-рендера (render3d.js), и для мобильных кнопок (main.js).
//
// Лист 2 (п.3.6): геометрия стрелок — ФУНКЦИЯ КЛЕТКИ, полей под стрелки нет.
// arrowMetrics(cell) → { r, off, font, head } — единственный источник размеров:
//   r    = max(9, 0.45·cell)            — радиус дуги;
//   off  = 1.9·cell + r                 — вынос центра стрелки от центра фигуры;
//   font = max(10, 0.42·cell) px        — шрифт подписи (высота подписи ≈ font px);
//   head = max(4, 0.12·cell)            — вынос наконечника за дугу.
// layoutArrows/drawArrow/drawAxisLine/drawKeyLabel и попадание берут размеры из
// метрик клетки (opts.cell), а не из констант. Константы ниже — значения по
// умолчанию для вызовов без клетки (глифы мобильных кнопок, обратная совмести-
// мость: GLYPH_R и толщина кольца от клетки не зависят).
//
// Экранные оси — канонические, НЕ зависят от вида камеры: стрелки привязаны
// к экрану и при повороте камеры не меняются (layoutArrows не принимает вид).
// Мировую ось и знак поворота для экранной оси берёт вызывающий код из
// camera.screenAxisToWorld(axis, view) — единственный источник правды.
//
//   'x' — горизонталь «влево-вправо» (+x — вправо);
//   'y' — вертикаль (+y — вниз, как на экране; вокруг вертикали знак задаёт
//         клавиша/кнопка, ось не меняется никогда — camera.js);
//   'z' — глубина «к себе-от себя»: на изометрическом экране +z («от себя»)
//         идёт влево-вниз — экранная проекция канонического +zv
//         (project(0,0,1) − project(0,0,0) = (−ISO_COS, +ISO_SIN), |v| = 1).
//
// Стрелка: дуга (часть окружности) + наконечник. dir = 1 — «по часовой
// стрелке» на экране (ctx.arc: углы растут, counterclockwise = false),
// dir = −1 — против. У каждой экранной оси пара стрелок: центры пары лежат
// на линии оси по разные стороны от центра фигуры (симметрично), дуга каждой
// повёрнута «от фигуры» — сектор 90° у центра дуги смотрит на фигуру.

import { ISO_COS, ISO_SIN } from './iso.js';

export const ARROW_R = 18;      // радиус дуги по умолчанию (без клетки), px
export const ARROW_THICK = 8;   // толщина кольца попадания (±THICK/2 от дуги)
export const ARROW_LEN = 96;    // вынос центра стрелки по умолчанию (без клетки), px
export const HEAD_L = 5;        // вынос наконечника за дугу по умолчанию, px
export const HEAD_W = 5;        // ширина основания наконечника, px
export const GLYPH_R = 8;       // радиус дуги в мобильной кнопке (не меняется: кнопки 24px)

// Метрики стрелки от клетки (п.3.6). Чистая функция — единственный источник
// размеров для раскладки, отрисовки, подписи и прижима к краю канваса.
export function arrowMetrics(cell) {
  const c = Math.max(4, Number.isFinite(cell) ? cell : ARROW_R);
  return {
    r: Math.max(9, 0.45 * c),
    off: 1.9 * c + Math.max(9, 0.45 * c),
    font: Math.max(10, 0.42 * c),
    head: Math.max(4, 0.12 * c),
  };
}

// Единичное экранное направление оси (|v| = 1).
export function axisDir(axis) {
  if (axis === 'x') return { x: 1, y: 0 };
  if (axis === 'y') return { x: 0, y: 1 };
  if (axis === 'z') return { x: -ISO_COS, y: ISO_SIN };
  throw new Error(`arrows: unknown axis ${axis}`);
}

// Перпендикуляр к экранному направлению (поворот на 90° по часовой на экране).
function perp(d) {
  return { x: -d.y, y: d.x };
}

const TAU = Math.PI * 2;
const GAP = Math.PI / 4;        // половина «окна» дуги, смотрящего на фигуру
const SWEEP = Math.PI * 1.5;    // размах дуги (270°)

// Нормализованное угловое расстояние (a − b) в [−π, π] (экранная конвенция:
// atan2(dy, dx), y вниз — та же, что у a1/a2 и у попадания).
function angDist(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

// Точка на окружности: угол в экранной конвенции (0 — вправо, рост — по
// часовой на экране).
function at(c, r, a) {
  return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
}

// Метрики одной раскладки: opts.cell → arrowMetrics(opts.cell), иначе
// opts.r/opts.off (значения по умолчанию), подпись/наконечник — из метрик.
function metricsOf(opts) {
  if (opts && opts.cell !== undefined) return arrowMetrics(opts.cell);
  return { r: (opts && opts.r) || ARROW_R, off: (opts && opts.off) !== undefined ? opts.off : ARROW_LEN,
    font: 13, head: HEAD_L };
}

// Геометрия одной стрелки (чистая). center — экранная точка фигуры (для
// пары на оси) или центр кнопки (off = 0); r/off — из метрик клетки (или
// значения по умолчанию); font — строка шрифта подписи ('13px …'), head —
// вынос наконечника. Возвращает { …, font, headPx } для drawKeyLabel.
export function arrowShape(axis, dir, center, r = ARROW_R, off = ARROW_LEN, font, head) {
  if (dir !== 1 && dir !== -1) throw new Error(`arrows: unknown dir ${dir}`);
  const d = axisDir(axis);
  const c = { x: center.x + d.x * off * dir, y: center.y + d.y * off * dir };
  // «Окно» дуги смотрит на фигуру: направление от центра стрелки к центру
  // фигуры = −d*dir.
  const a0 = Math.atan2(-d.y * dir, -d.x * dir);
  const a1 = a0 + GAP;
  const ccw = dir === -1;               // dir=1 — по часовой (углы растут)
  const a2 = ccw ? a1 - SWEEP : a1 + SWEEP;
  const t = { x: Math.cos(a2), y: Math.sin(a2) };   // радиальное направление конца
  const n = { x: -t.y, y: t.x };                     // поперечное (касательное)
  const rim = at(c, r, a2);                          // конец дуги
  const hd = head !== undefined ? head : HEAD_L;
  return {
    axis, dir, c, r, a1, a2, ccw,
    font: font !== undefined ? font : '13px system-ui, sans-serif',
    headPx: hd,
    // наконечник: треугольник (кончик за дугой, основание на дуге)
    tip: at(c, r + hd, a2),
    b1: { x: rim.x + n.x * (HEAD_W / 2), y: rim.y + n.y * (HEAD_W / 2) },
    b2: { x: rim.x - n.x * (HEAD_W / 2), y: rim.y - n.y * (HEAD_W / 2) },
  };
}

// Раскладка шести стрелок у фигуры (порядок фиксирован: x/1, x/−1, y/1,
// y/−1, z/1, z/−1). Чистая: зависит только от экранного центра фигуры и
// клетки (opts.cell → arrowMetrics; без клетки — прежние значения по умолчанию).
export function layoutArrows(center, opts = {}) {
  const m = metricsOf(opts);
  let out = [];
  for (const axis of ['x', 'y', 'z']) {
    for (const dir of [1, -1]) out.push(arrowShape(axis, dir, center, m.r, m.off, `${Math.round(m.font)}px system-ui, sans-serif`, m.head));
  }
  // Лист 2 (п.3.6): когда известны размеры канваса (w/h) и клетка, центры
  // стрелок прижимаются внутрь канваса clampLayout-ом — вся стрелка с
  // подписью внутри, полей под стрелки нет. Без w/h — прежнее поведение
  // (глифы мобильных кнопок, тесты геометрии без канваса).
  if (opts.w !== undefined && opts.h !== undefined && opts.cell !== undefined && out) {
    out = clampLayout(out, opts.w, opts.h, opts.cell);
  }
  return out;
}

// Прижим центров стрелок внутрь канваса (п.3.6): отступ r + head + высота
// подписи (font px) — чтобы внутри была вся стрелка с подписью, а не только
// центр. Не мутирует раскладку: возвращает новую (чистая, для теста и для
// pieceArrows, когда известны w/h канваса).
export function clampLayout(layout, w, h, cell) {
  if (!Array.isArray(layout)) return layout;
  const m = arrowMetrics(cell);
  // Отступ прижима (п.3.6): r + head + высота подписи — внутри канваса должна
  // быть вся стрелка с подписью, а не только центр. Высота подписи ≈ font px.
  const margin = m.r + m.head + m.font;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  return layout.map((s) => {
    const c = { x: clamp(s.c.x, margin, w - margin), y: clamp(s.c.y, margin, h - margin) };
    const dx = c.x - s.c.x, dy = c.y - s.c.y;
    // сдвигаются все точки стрелки (центр, кончик и основание наконечника);
    // подпись drawKeyLabel рисует от s.c — пересчитается сама.
    return { ...s, c, tip: { x: s.tip.x + dx, y: s.tip.y + dy },
      b1: { x: s.b1.x + dx, y: s.b1.y + dy }, b2: { x: s.b2.x + dx, y: s.b2.y + dy } };
  });
}

// Попадание точки в треугольник (барицентрически, на границе — включено).
function inTriangle(p, a, b, c) {
  const d1 = { x: b.x - a.x, y: b.y - a.y };
  const d2 = { x: c.x - a.x, y: c.y - a.y };
  const dp = { x: p.x - a.x, y: p.y - a.y };
  const det = d1.x * d2.y - d1.y * d2.x;
  if (det === 0) return false;
  const u = (dp.x * d2.y - dp.y * d2.x) / det;
  const v = (d1.x * dp.y - d1.y * dp.x) / det;
  return u >= -1e-9 && v >= -1e-9 && u + v <= 1 + 1e-9;
}

// Попадание точки в раскладку: {axis, dir} первой подходящей стрелки или null.
// Дуга: |dist − r| ≤ THICK/2 и угол вне «окна» (сектор 90° к фигуре).
// Затем наконечник. Порядок — фиксированный порядок layoutArrows.
// Работает с раскладкой любой клетки (r/head из метрик — в s).
export function hitTestArrows(p, layout) {
  if (!Array.isArray(layout)) return null;
  // Дуга: |dist − r| ≤ THICK/2 и угол вне «окна» (сектор 90° к фигуре).
  // При тесной геометрии от клетки (r = 9 при cell = 12) кольца соседних
  // стрелок перекрываются, поэтому «первая по порядку» не годится: центр
  // дуги СВОЕЙ стрелки (|dist − r| = 0) обязан выигрывать у чужой
  // (|dist − r| > 0) — возвращаем дугового кандидата с наименьшим |dist − r|.
  // Наконечники (треугольники) — только если дуговых кандидатов нет (порядок
  // layoutArrows сохранён). Чистая функция.
  const arcHits = [];
  for (const s of layout) {
    const dx = p.x - s.c.x, dy = p.y - s.c.y;
    const dist = Math.hypot(dx, dy);
    if (Math.abs(dist - s.r) <= ARROW_THICK / 2 + 1e-6) {
      const ang = Math.atan2(dy, dx);
      if (Math.abs(angDist(ang, Math.atan2(-axisDir(s.axis).y * s.dir, -axisDir(s.axis).x * s.dir))) >= GAP - 1e-9) {
        arcHits.push({ hit: { axis: s.axis, dir: s.dir }, err: Math.abs(dist - s.r) });
      }
    }
  }
  if (arcHits.length) {
    arcHits.sort((a, b) => a.err - b.err);
    return arcHits[0].hit;
  }
  for (const s of layout) {
    if (inTriangle(p, s.tip, s.b1, s.b2)) return { axis: s.axis, dir: s.dir };
  }
  return null;
}

// --- Отрисовка (canvas; рисунок тот же, что тестируется через геометрию) ---

export const COL_ARROW = '#93a7bd';
export const COL_AXIS = 'rgba(147,167,189,.55)';
export const COL_HL = '#ffd166';
export const COL_LABEL = '#8fa0b4';

function pathArc(ctx, s) {
  ctx.beginPath();
  ctx.arc(s.c.x, s.c.y, s.r, s.a1, s.a2, s.ccw);
}

// Дуга + наконечник. opts: {highlight: bool, width: px}. Размеры — из s
// (метрики клетки: r/headPx), толщина кольца — ARROW_THICK (не от клетки).
export function drawArrow(ctx, s, opts = {}) {
  const hl = opts.highlight;
  ctx.save();
  ctx.strokeStyle = hl ? COL_HL : COL_ARROW;
  ctx.lineWidth = (opts.width || 2.5) + (hl ? 1.5 : 0);
  ctx.lineCap = 'round';
  pathArc(ctx, s);
  ctx.stroke();
  ctx.fillStyle = hl ? COL_HL : COL_ARROW;
  ctx.beginPath();
  ctx.moveTo(s.tip.x, s.tip.y);
  ctx.lineTo(s.b1.x, s.b1.y);
  ctx.lineTo(s.b2.x, s.b2.y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// Экранная ось через центр фигуры: линия вдоль axisDir под обеими стрелками.
// Длина — от метрик клетки (off + r + head + 6), не от зашитых констант.
export function drawAxisLine(ctx, center, axis, opts = {}) {
  const d = axisDir(axis);
  const m = opts.cell !== undefined ? arrowMetrics(opts.cell)
    : { off: (opts.off !== undefined ? opts.off : ARROW_LEN), r: (opts.r !== undefined ? opts.r : ARROW_R), head: (opts.head !== undefined ? opts.head : HEAD_L) };
  const len = m.off + m.r + m.head + 6;
  ctx.save();
  ctx.strokeStyle = opts.highlight ? COL_HL : COL_AXIS;
  ctx.lineWidth = opts.highlight ? 3 : 1.5;
  ctx.beginPath();
  ctx.moveTo(center.x - d.x * len, center.y - d.y * len);
  ctx.lineTo(center.x + d.x * len, center.y + d.y * len);
  ctx.stroke();
  ctx.restore();
}

// Подпись клавиши рядом со стрелкой (на той же стороне, что и стрелка пары).
// Вынесена за дугу (perp от оси, наружу от фигуры): вынос r + head + 2 — при
// отступе прижима r + head + высота подписи вся подпись внутри канваса при
// клетке 12/24/48 (п.3.6). Шрифт — из метрик клетки (s.font).
export function drawKeyLabel(ctx, s, text) {
  const d = axisDir(s.axis);
  const p = perp(d);
  const pos = { x: s.c.x + p.x * (s.r + s.headPx + 2) * s.dir, y: s.c.y + p.y * (s.r + s.headPx + 2) * s.dir };
  ctx.save();
  ctx.fillStyle = COL_LABEL;
  ctx.font = s.font || '13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, pos.x, pos.y);
  ctx.restore();
}

// Глиф для мобильной кнопки: тот же рисунок (arrowShape, off = 0, GLYPH_R).
// Кнопки 24px — геометрия глифов от клетки не зависит (лист 3).
export function drawGlyph(ctx, axis, dir, cx, cy, r = GLYPH_R) {
  const s = arrowShape(axis, dir, { x: cx, y: cy }, r, 0);
  drawArrow(ctx, s, { width: 2 });
}
