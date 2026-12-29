// Распознавание жестов тач-управления 2D. Без DOM: чистая функция по
// последовательности точек {x, y, t} (px, мс). Возвращает команды игры.
// Используется src/main.js (жесты на стакане + экранные кнопки).

export const TOUCH_COMMANDS = ['rotate', 'left', 'right', 'soft', 'hard', 'pause'];

// Пороги по умолчанию (spec: «Мобильная раскладка и тач»).
export const TOUCH_DEFAULTS = {
  cellPx: 25,        // ширина клетки (render2d: CELL = 25)
  minSwipePx: 12,    // минимальный сдвиг для свайпа (половина клетки — ниже)
  maxTapPx: 8,       // максимальный сдвиг пальца для тапа
  maxTapMs: 250,     // максимальная длительность тапа
  quickDropMs: 300,  // быстрее этого — «быстрый свайп вниз» (сброс)
  minQuickDropPx: 30, // минимальный сдвиг вниз для быстрого сброса
};

// Расстояние между двумя точками.
function dist(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

// Основная функция: массив точек одного жеста (pointerdown → pointerup).
// Пустой/короткий вход → []. Не мутирует вход.
export function recognizeGesture(events, opts = {}) {
  const o = { ...TOUCH_DEFAULTS, ...opts };
  const pts = (events || []).filter((p) => p && typeof p.x === 'number' && typeof p.y === 'number' && typeof p.t === 'number');
  if (pts.length < 1) return null;
  const first = pts[0];
  const last = pts[pts.length - 1];
  const dt = last.t - first.t;
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  const d = dist(first, last);

  // Тап: короткий по времени и малый по сдвигу → поворот.
  if (dt >= 0 && dt <= o.maxTapMs && d <= o.maxTapPx) return 'rotate';

  // Свайпы: нужен заметный сдвиг.
  if (adx >= o.minSwipePx || ady >= o.minSwipePx) {
    // Горизонтальный свайп — сдвиг на клетку за шаг ширины клетки:
    // порог — половина клетки (один шаг = одна клетка).
    if (adx >= ady && adx >= o.cellPx / 2) {
      return dx > 0 ? 'right' : 'left';
    }
    // Вертикальный свайп вниз.
    if (dy > 0 && ady >= adx && ady >= o.cellPx / 2) {
      // Быстрый свайп вниз — сброс (hard drop).
      if (dt >= 0 && dt <= o.quickDropMs && ady >= o.minQuickDropPx) return 'hard';
      return 'soft';
    }
    // Вертикальный свайп вверх — не команда (игнорируется).
  }
  return null;
}

// Распознать несколько жестов подряд (поток событий с type: 'start'/'move'/
// 'end'): каждый завершённый жест (end) даёт команду. Пустые/незавершённые
// последовательности игнорируются. Возвращает массив команд в порядке
// появления (для тестов и для main.js).
export function recognizeGestures(stream, opts = {}) {
  const out = [];
  if (!Array.isArray(stream)) return out;
  let current = [];
  for (const ev of stream) {
    if (!ev || typeof ev !== 'object') continue;
    if (ev.type === 'start' || ev.type === 'end' || ev.type === 'move') {
      if (ev.type === 'start') current = [];
      if (ev.x !== undefined && ev.y !== undefined && ev.t !== undefined) current.push({ x: ev.x, y: ev.y, t: ev.t });
      if (ev.type === 'end') {
        const cmd = recognizeGesture(current, opts);
        if (cmd) out.push(cmd);
        current = [];
      }
    }
  }
  return out;
}

// Экспорт порогов для тестов (проверка «сдвиг на клетку за шаг ширины клетки»).
export { TOUCH_DEFAULTS as TOUCH_THRESHOLDS };

export default recognizeGestures;
