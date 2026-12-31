// Тесты D6 (лист 2, п.3.6): стрелки поворота считаются ОТ КЛЕТКИ стакана.
// До листа 2: pieceArrows вызывалась из main.js без клетки (fitCell), центры
// колец считались по ISO_CELL при клетке стакана 12 px и уезжали от экранного
// центра фигуры; канвас носил запас arrowMargin3d по периметру. Лист 2:
// геометрия — arrowMetrics(cell) (r = max(9, 0.45·cell), off = 1.9·cell + r,
// font = max(10, 0.42·cell), head = max(4, 0.12·cell)), канвас без запаса
// (glassSize3d = проекция стакана + 2·PAD по ширине и + 2·PAD + 4 по высоте),
// центры прижимаются clampLayout-ом внутрь канваса (отступ r + head + высота
// подписи), попадание работает только когда стрелки видны (main.js).
//
// Прежний вариант этого файла (до листа 2) проверял:
//   1) maxRingDist(layout, center) <= arrowMargin3d() — запас по периметру,
//      который лист 2 удаляет (п.3.6 «полей под стрелки нет»);
//   2) грепом src/main.js «каждый вызов pieceArrows передаёт клетку» — тест
//      искал строку в main.js вместо поведения pieceArrows(board, piece, {cell}).
// Оба переписаны ниже на проверку геометрии от клетки (п.3.6), не удалены молча.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pieceArrows, pieceScreenCenter, glassSize3d, origin3d, boardBounds3d, PAD,
} from '../src/render3d.js';
import {
  arrowMetrics, layoutArrows, hitTestArrows, axisDir,
} from '../src/arrows.js';
import { viewSize } from '../src/camera.js';
import { project, ISO_CELL } from '../src/iso.js';

const W = 6, H = 12, D = 4;
// доска: pieceCells возвращает клетки фигуры как есть (мировые координаты)
function boardOf(piece) {
  return { w: W, h: H, d: D, pieceCells: (p) => p.cells };
}
// вертикальная I в середине стакана и S-подобная (несимметричная)
const pieces = [
  { cells: [[2, 4, 1], [2, 5, 1], [2, 6, 1], [2, 7, 1]] },
  { cells: [[2, 4, 1], [2, 5, 1], [3, 5, 1], [3, 6, 1]] },
  { cells: [[1, 1, 0], [2, 1, 0], [2, 2, 0], [3, 2, 0]] },
];
// копия perp из src/arrows.js (поворот экранного направления на 90° по часовой)
const perp = (d) => ({ x: -d.y, y: d.x });
// подпись: центр на r + head + 2 от центра стрелки (drawKeyLabel, лист 2)
function labelPos(s) {
  const d = axisDir(s.axis), p = perp(d);
  return { x: s.c.x + p.x * (s.r + s.headPx + 2) * s.dir, y: s.c.y + p.y * (s.r + s.headPx + 2) * s.dir };
}
// точка на дуге: середина размаха (вне «окна» к фигуре)
function arcMid(s) {
  const mid = s.ccw ? s.a1 - (s.a1 - s.a2) / 2 : s.a1 + (s.a2 - s.a1) / 2;
  return { x: s.c.x + s.r * Math.cos(mid), y: s.c.y + s.r * Math.sin(mid) };
}
// фигура, сдвинутая к углу стакана (клетки мира; x<w, z<d, y<h)
function shiftPiece(piece, dx, dy, dz) {
  return { cells: piece.cells.map((c) => [c[0] + dx, c[1] + dy, c[2] + dz]) };
}
// углы стакана: (x,z) — 4 угла по x∈{0,w−4}, z∈{0,d−1}; y — низ/верх
const corners = [];
for (const dx of [0, W - 4]) for (const dz of [0, D - 1]) corners.push([dx, dz]);
const heights = [0, H - 4];

// 1. pieceArrows(board, piece, {cell}) при разных клетках: 6 стрелок, порядок
//    фиксирован, метрики каждой стрелки — ровно arrowMetrics(cell), центр пары
//    на оси на off·dir от экранного центра фигуры той же клетки.
for (const cell of [12, 24, 48]) {
  for (const piece of pieces) {
    for (let view = 0; view < 4; view++) {
      test(`D6→лист2: pieceArrows(cell=${cell}, view=${view}) — 6 стрелок, метрики от клетки, центры на оси`, () => {
        const board = boardOf(piece);
        const layout = pieceArrows(board, piece, { view, cell });
        assert.ok(layout, 'раскладка стрелок не должна быть null');
        assert.equal(layout.length, 6, `ожидалось 6 стрелок, получено ${layout.length}`);
        const keys = layout.map((s) => `${s.axis}/${s.dir}`);
        assert.deepEqual(keys, ['x/1', 'x/-1', 'y/1', 'y/-1', 'z/1', 'z/-1'], 'порядок стрелок фиксирован');
        const m = arrowMetrics(cell);
        for (const s of layout) {
          assert.equal(s.r, m.r, `${s.axis}/${s.dir}: r не из arrowMetrics(${cell})`);
          assert.equal(s.headPx, m.head, `${s.axis}/${s.dir}: head не из arrowMetrics(${cell})`);
          assert.equal(s.font, `${Math.round(m.font)}px system-ui, sans-serif`, `${s.axis}/${s.dir}: шрифт не из метрик клетки`);
        }
        const center = pieceScreenCenter(board, piece, { cell, view });
        assert.ok(center, 'экранный центр фигуры не должен быть null');
        const off = m.off;
        for (const s of layout) {
          const d = axisDir(s.axis);
          const dist = Math.hypot(s.c.x - center.x, s.c.y - center.y);
          assert.ok(Math.abs(dist - off) < 1e-6, `${s.axis}/${s.dir}: центр стрелки не на off=${off} от центра фигуры (${dist.toFixed(3)})`);
          const to = { x: (s.c.x - center.x) / off, y: (s.c.y - center.y) / off };
          assert.ok(Math.abs(to.x - d.x * s.dir) < 1e-6 && Math.abs(to.y - d.y * s.dir) < 1e-6,
            `${s.axis}/${s.dir}: центр не на линии оси в направлении d*dir`);
        }
      });
    }
  }
}

// 2. При клетке 12, 24, 48 все стрелки И подписи внутри канваса для фигуры в
//    любом углу стакана (x,z — 4 угла, y — низ/верх) и любом виде 0–3.
//    pieceArrows с w/h канваса (glassSize3d) применяет clampLayout внутри:
//    отступ прижима r + head + высота подписи (п.3.6) — внутри вся стрелка
//    с подписью, а не только центр. Проверяются все точки: центр стрелки,
//    кончик наконечника, основание наконечника, центр подписи.
for (const cell of [12, 24, 48]) {
  for (const piece of pieces) {
    for (const [dx, dz] of corners) {
      for (const dy of heights) {
        for (let view = 0; view < 4; view++) {
          test(`D6→лист2: cell=${cell} view=${view} угол x=${dx} z=${dz} y=${dy} — стрелки и подписи внутри канваса`, () => {
            const shifted = shiftPiece(piece, dx, dy, dz);
            const board = boardOf(shifted);
            const g = glassSize3d(board, cell, view);
            const layout = pieceArrows(board, shifted, { view, cell, w: g.w, h: g.h });
            assert.ok(layout, 'раскладка не должна быть null в углу стакана');
            const m = arrowMetrics(cell);
            const margin = m.r + m.head + m.font; // отступ прижима центра (п.3.6)
            for (const s of layout) {
              // вся стрелка с подписью — внутри канваса [0,w]×[0,h] (лист 2:
              // «все стрелки и подписи внутри канваса при клетке 12/24/48»).
              // При центре, прижатом к margin, самая дальняя точка (кончик на
              // r+head от центра, подпись на r+head+2) не опускается ниже
              // margin − (r+head+2) = font − 2 ≥ 8 > 0 — внутри, не у края.
              const pts = [s.c, s.tip, s.b1, s.b2, labelPos(s)];
              for (const pt of pts) {
                assert.ok(pt.x >= -1e-9 && pt.x <= g.w + 1e-9 && pt.y >= -1e-9 && pt.y <= g.h + 1e-9,
                  `${s.axis}/${s.dir}: точка (${pt.x.toFixed(2)},${pt.y.toFixed(2)}) вне канваса ${g.w}×${g.h}`);
              }
              // прижим центра внутрь канваса с отступом r + head + высота
              // подписи (п.3.6) — не «уехал к краю», когда фигура в углу.
              assert.ok(s.c.x >= margin - 1e-9 && s.c.x <= g.w - margin + 1e-9 && s.c.y >= margin - 1e-9 && s.c.y <= g.h - margin + 1e-9,
                `${s.axis}/${s.dir}: центр (${s.c.x.toFixed(2)},${s.c.y.toFixed(2)}) не прижат к [${margin.toFixed(2)}, ${(g.w - margin).toFixed(2)}]×[${margin.toFixed(2)}, ${(g.h - margin).toFixed(2)}]`);
            }
          });
        }
      }
    }
  }
}

// 3. glassSize3d без запаса (п.3.6): проекция стакана (bbox 8 углов коробки
//    в КООРДИНАТАХ ВИДА — xv in {0,vs.w}, zv in {0,vs.d}, y in {0,h},
//    project напрямую, D7; те же данные, что у boardBounds3d) + 2·PAD по
//    ширине и + 2·PAD + 4 по высоте. Слагаемого arrowMargin3d нет (удалена листом 2).
for (const cell of [12, 24, 48]) {
  for (let view = 0; view < 4; view++) {
    test(`D6→лист2: glassSize3d(cell=${cell}, view=${view}) без запаса — проекция + 2·PAD / + 2·PAD + 4`, () => {
      const board = boardOf(pieces[0]);
      const g = glassSize3d(board, cell, view);
      const vs = viewSize(board, view);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const xv of [0, vs.w]) for (const zv of [0, vs.d]) for (const y of [0, board.h]) {
        const p = project(xv, y, zv, cell);
        if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
      }
      assert.equal(g.w, Math.ceil(maxX - minX) + 2 * PAD, `ширина: ожидалось проекция+2·PAD, получено ${g.w}`);
      assert.equal(g.h, Math.ceil(maxY - minY) + 2 * PAD + 4, `высота: ожидалось проекция+2·PAD+4, получено ${g.h}`);
      assert.ok(g.w < 1000 && g.h < 1000, 'без запаса размер канваса остаётся разумным (не раздулся)');
    });
  }
}

// 4. Попадание по центру дуги каждой из 6 стрелок даёт свою ось и направление
//    при клетке 12 и 48 (геометрия от клетки; hitTestArrows — чистая).
//    Плюс: скрытые стрелки (layout = null) — попадания нет (main.js: стрелки
//    не рисуются и arrowLayout = null, arrowClick выходит при !arrowsVisible).
for (const cell of [12, 48]) {
  for (const piece of pieces) {
    test(`D6→лист2: попадание по центру дуги каждой из 6 стрелок → своя ось/dir при cell=${cell}`, () => {
      const board = boardOf(piece);
      const layout = pieceArrows(board, piece, { cell, view: 0 });
      for (const s of layout) {
        const hit = hitTestArrows(arcMid(s), layout);
        assert.deepEqual(hit, { axis: s.axis, dir: s.dir }, `${s.axis}/${s.dir}: центр дуги при cell=${cell}`);
      }
    });
  }
}

test('D6→лист2: скрытые стрелки (layout = null) — попадания нет', () => {
  assert.equal(hitTestArrows({ x: 160, y: 200 }, null), null);
  assert.equal(hitTestArrows({ x: 160, y: 200 }, undefined), null);
});
