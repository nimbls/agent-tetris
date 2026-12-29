import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyGrid } from '../src/grid.js';

test('emptyGrid даёт поле нужного размера из нулей', () => {
  const grid = emptyGrid(10, 20);
  assert.equal(grid.length, 20);
  assert.ok(grid.every((row) => row.length === 10 && row.every((c) => c === 0)));
});
