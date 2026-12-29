// Пустое поле: height строк по width клеток, 0 — пусто.
export function emptyGrid(width, height) {
  return Array.from({ length: height }, () => Array(width).fill(0));
}

// Убирает заполненные строки (все клетки не 0), сверху добавляет столько же
// пустых. Возвращает { grid, cleared } — новое поле и число убранных строк.
export function clearFullRows(grid) {
  const width = grid[0].length;
  const kept = grid.filter((row) => row.some((cell) => cell === 0));
  const cleared = grid.length - kept.length;
  const empty = Array.from({ length: cleared }, () => Array(width).fill(0));
  return { grid: [...empty, ...kept], cleared };
}
