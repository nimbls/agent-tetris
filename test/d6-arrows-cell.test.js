// Тесты D6: стрелки поворота в 3D считаются по клетке стакана.
// Дефект: pieceArrows вызывалась из main.js без клетки (fitCell), а стакан
// рисовался с fitCell — центры колец считались по ISO_CELL (24) при клетке
// стакана 12 px и уезжали от экранного центра фигуры.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pieceArrows, pieceScreenCenter, arrowMargin3d } from '../src/render3d.js';
import { ISO_CELL } from '../src/iso.js';

const W = 6, H = 12, D = 4;
function boardOf(piece) {
  return { w: W, h: H, d: D, pieceCells: (p) => p.cells };
}
// вертикальная I в середине стакана и S-подобная (несимметричная)
const pieces = [
  { cells: [[2, 4, 1], [2, 5, 1], [2, 6, 1], [2, 7, 1]] },
  { cells: [[2, 4, 1], [2, 5, 1], [3, 5, 1], [3, 6, 1]] },
  { cells: [[1, 1, 0], [2, 1, 0], [2, 2, 0], [3, 2, 0]] },
];

function maxRingDist(layout, center) {
  let max = 0;
  for (const s of layout) {
    const d = Math.hypot(s.x - center.x, s.y - center.y);
    if (d > max) max = d;
  }
  return max;
}

// D6 (позитивный): при клетке 12 и 24 px центры колец не дальше arrowMargin3d()
// от экранного центра фигуры, посчитанного с ТОЙ ЖЕ клеткой (pieceScreenCenter).
for (const cell of [12, 24]) {
  for (const piece of pieces) {
    for (let view = 0; view < 4; view++) {
      test(`D6: pieceArrows(cell=${cell}, view=${view}) согласован с pieceScreenCenter той же клетки`, () => {
        const board = boardOf(piece);
        const layout = pieceArrows(board, piece, { view, cell });
        assert.ok(layout, 'раскладка стрелок не должна быть null');
        const center = pieceScreenCenter(board, piece, { cell, view });
        assert.ok(center, 'экранный центр фигуры не должен быть null');
        assert.ok(
          maxRingDist(layout, center) <= arrowMargin3d(),
          `центры колец дальше arrowMargin3d (${maxRingDist(layout, center).toFixed(2)} > ${arrowMargin3d()}) при cell=${cell} view=${view}`
        );
      });
    }
  }
}

// D6 (регрессия, падает на origin/main): каждый вызов pieceArrows в main.js
// передаёт ту же клетку, что и соседний fitBoardCanvas3d/drawBoard3d (fitCell || ISO_CELL).
test('D6: main.js передаёт клетку стакана во все вызовы pieceArrows', () => {
  const mainJs = readFileSync('src/main.js', 'utf8');
  const calls = mainJs.match(/pieceArrows\([^;]*\);/g) || [];
  assert.ok(calls.length >= 4, `ожидалось ≥4 вызовов pieceArrows, найдено ${calls.length}`);
  for (const call of calls) {
    assert.ok(
      call.includes('cell:'),
      `вызов pieceArrows без клетки стакана: ${call.trim()}`
    );
  }
  // и клетка та же, что у стакана: fitCell || ISO_CELL (не зашитая ISO_CELL в другом месте)
  for (const call of calls) {
    assert.ok(
      call.includes('fitCell || ISO_CELL'),
      `клетка в pieceArrows не та же, что у стакана: ${call.trim()}`
    );
  }
});
