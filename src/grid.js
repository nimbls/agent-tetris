// Пустое поле: height строк по width клеток, 0 — пусто.
export function emptyGrid(width, height) {
  return Array.from({ length: height }, () => Array(width).fill(0));
}
