import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyGrid } from '../src/grid.js';
import { clearFullRows } from '../src/grid.js';

test('emptyGrid даёт поле нужного размера из нулей', () => {
  const grid = emptyGrid(10, 20);
  assert.equal(grid.length, 20);
  assert.ok(grid.every((row) => row.length === 10 && row.every((c) => c === 0)));
});

test('clearFullRows убирает одну заполненную строку', () => {
  const grid = [
    [0, 0, 0],
    [1, 2, 3],
    [0, 4, 0],
  ];
  const original = grid.map((row) => [...row]);
  const { grid: next, cleared } = clearFullRows(grid);
  assert.equal(cleared, 1);
  assert.deepEqual(next, [
    [0, 0, 0],
    [0, 0, 0],
    [0, 4, 0],
  ]);
  assert.deepEqual(grid, original);
});

test('clearFullRows убирает несколько строк сразу', () => {
  const grid = [
    [1, 1],
    [2, 2],
    [0, 5],
    [7, 7],
  ];
  const { grid: next, cleared } = clearFullRows(grid);
  assert.equal(cleared, 3);
  assert.deepEqual(next, [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 5],
  ]);
});

test('clearFullRows ничего не убирает, если заполненных строк нет', () => {
  const grid = [
    [0, 1],
    [1, 0],
  ];
  const { grid: next, cleared } = clearFullRows(grid);
  assert.equal(cleared, 0);
  assert.deepEqual(next, grid);
});

test('clearFullRows очищает всё поле, если заполнены все строки', () => {
  const grid = [
    [9, 9, 9],
    [1, 2, 3],
  ];
  const { grid: next, cleared } = clearFullRows(grid);
  assert.equal(cleared, 2);
  assert.ok(next.every((row) => row.every((c) => c === 0)));
  assert.equal(next.length, grid.length);
});

test('clearFullRows возвращает поле той же высоты и ширины', () => {
  const grid = emptyGrid(10, 20);
  grid[19] = Array(10).fill(1);
  grid[18] = Array(10).fill(2);
  const { grid: next, cleared } = clearFullRows(grid);
  assert.equal(cleared, 2);
  assert.equal(next.length, 20);
  assert.ok(next.every((row) => row.length === 10));
});
