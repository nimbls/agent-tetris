// Список обрабатываемых клавиш — единственный источник правды для клавиатуры
// (src/main.js: onKey — список handled; keyup — сброс pressedArrow).
// Лист 30, D3: повороты камеры Q (ось x, +1) и E (ось z, +1) в 3D были в
// onKey, но отсутствовали в списке handled — клавиши не доходили до обработки.
// Чистые функции, без DOM — для теста (test/keys.test.js).

export const HANDLED_KEYS = [
  // движение и общие
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Spacebar',
  'p', 'P', 'r', 'R', 'Enter', 'PageUp', 'PageDown', '9', '3',
  // игрок 1 / соло: WASD (движение), R/F T/G (повороты 3D), Shift (мягкое падение)
  'a', 'A', 'd', 'D', 's', 'S', 'w', 'W', 'f', 'F', 't', 'T', 'g', 'G', 'Shift',
  // игрок 2: numpad и , . / Home End Insert Delete
  '0', '1', '7', ',', '.', '/', 'Home', 'End', 'Insert', 'Delete',
  // вид: Z против часовой, C по часовой
  'z', 'Z', 'c', 'C',
  // D3: повороты камеры в 3D — Q (ось x, +1) и E (ось z, +1)
  'q', 'Q', 'e', 'E',
];

// Копия списка (вход не мутируется) — для тестов и экрана настроек.
export function handledKeys() {
  return [...HANDLED_KEYS];
}

// Чистая: входит ли клавиша в список обрабатываемых (onKey: `handled`).
export function isHandledKey(k) {
  return HANDLED_KEYS.includes(k);
}

// Клавиши, отпускание которых сбрасывает pressedArrow (нижний регистр).
export const KEYUP_RESET = ['q', 'a', 'w', 's', 'e', 'd', 'r', 'f', 't', 'g'];

// Чистая: сбрасывает ли клавиша pressedArrow (keyup в src/main.js).
export function isKeyupReset(k) {
  return KEYUP_RESET.includes((k || '').toLowerCase());
}
