// Лист 3: чистое состояние меню (без DOM). index.html держит оверлей #menu,
// main.js читает/пишется в DOM сам; здесь только данные и функции над ними —
// их можно гонять в node (test/menu-state.test.js), DOM там нет.

// Начальное состояние: меню открыто при первом запуске (redesign.md п.2),
// настройки по умолчанию — размер 4, 2D, соло.
export const DEFAULT_MENU = Object.freeze({ size: 4, dim: 2, mode: 'solo', open: true });

// Нормализация настроек из localStorage / формы (зеркало прежнего readSettings
// в main.js — вынесено как чистая функция, чтобы покрыть её тестом).
export function normalizeSettings(s = {}) {
  return {
    size: s.size === 5 || s.size === 6 ? s.size : 4,
    dim: s.dim === 3 ? 3 : 2,
    mode: s.mode === 'pvp' ? 'pvp' : (s.mode === 'net' ? 'net' : 'solo'),
  };
}

// Состояние меню как reducer: открытость оверлея + настройки. main.js применяет
// результат к DOM (класс .open у #menu, значения переключателей) сам.
export function menuReducer(state, action) {
  const s = state === undefined ? DEFAULT_MENU : state;
  if (!action || !action.type) return s;
  switch (action.type) {
    case 'open': return { ...s, open: true };
    case 'close': return { ...s, open: false };
    case 'toggle': return { ...s, open: !s.open };
    case 'setSize': return { ...s, size: normalizeSettings({ size: action.size }).size };
    case 'setDim': return { ...s, dim: action.dim === 3 ? 3 : 2 };
    case 'setMode': return { ...s, mode: normalizeSettings({ mode: action.mode }).mode };
    case 'applySettings': return { ...s, ...normalizeSettings({ ...s, ...(action.settings || {}) }) };
    default: return s;
  }
}

// Показывать ли второй стакан (#wrap2): локальный ПвП и сетевой ПвП (п.2).
export function isTwoBoards(mode) {
  return mode === 'pvp' || mode === 'net';
}

// Вид HUD блока .wrap (п.2): «панель» (поле|HUD) или «полоса» (HUD над полем).
// Чистый ответ для CSS-правил index.html — сами правила в разметке.
export function hudView(mode, narrow) {
  if (narrow) return 'stripe';
  if (mode === 'pvp') return 'stripe';
  if (mode === 'net') return 'panel-main-stripe2';
  return 'panel';
}

// Лист E (D6): при запуске под открытым меню игру не стартуют падающей фигурой
// (redesign.md, раздел 2 «Меню»: настройки меняются переключателями, игра
// стартует по «Играть»). Чистый ответ для main.js — без DOM: если меню открыто
// И это не вход по комнате (?room=/start_param — там сразу сетевой режим без
// меню, как раньше), игру создают и сразу ставят на паузу без сообщения «Пауза».
export function startPaused({ open, room } = {}) {
  return Boolean(open) && !Boolean(room);
}

// Лист B (D10): «Пауза» показывается только при закрытой меню. Чистый ответ
// для main.js — без DOM: если игра на паузе И оверлей #menu не открыт
// (classList.contains('open') читает main.js сам), текст «Пауза»; иначе ''.
// После закрытия меню (× или ☰) на паузе menuOpen=false → «Пауза» снова видна.
export function pauseText({ paused, menuOpen } = {}) {
  return Boolean(paused) && !Boolean(menuOpen) ? 'Пауза' : '';
}