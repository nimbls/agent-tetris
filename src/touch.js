// Распознавание жестов тач-управления 2D. Без DOM: чистая функция по
// последовательности точек {x, y, t} (px, мс). Возвращает команды игры.
// Используется src/main.js (жесты на стакане + экранные кнопки).
//
// Сдвиг по горизонтали выдаёт ПО ОДНОЙ команде left/right НА КАЖДЫЕ cellPx
// пройденных пикселей (spec: «сдвиг на клетку за шаг ширины клетки»):
// recognizeGesture возвращает массив команд (несколько left/right при
// длинном свайпе, минимум одна при превышении порога cellPx/2). В потоке
// recognizeGestures шаги эмитятся по ходу pointermove — стакан двигается
// вместе с пальцем.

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

// Сколько шагов ширины клетки пройдено от старта жеста (для эмиссии по ходу).
function stepsFrom(start, p, o) {
  const dx = p.x - start.x;
  const adx = Math.abs(dx);
  return { n: Math.floor(adx / o.cellPx), dir: dx > 0 ? 'right' : 'left', adx };
}

// Основная функция: массив точек одного жеста (pointerdown → pointerup).
// Возвращает МАССИВ команд: тап → ['rotate']; горизонтальный свайп →
// floor(|dx|/cellPx) команд left/right (минимум 1); вниз → ['soft'] или
// ['hard']; ничего → []. Не мутирует вход.
export function recognizeGesture(events, opts = {}) {
  const o = { ...TOUCH_DEFAULTS, ...opts };
  const pts = (events || []).filter((p) => p && typeof p.x === 'number' && typeof p.y === 'number' && typeof p.t === 'number');
  if (pts.length < 1) return [];
  const first = pts[0];
  const last = pts[pts.length - 1];
  const dt = last.t - first.t;
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  const d = dist(first, last);

  // Тап: короткий по времени и малый по сдвигу → поворот.
  if (dt >= 0 && dt <= o.maxTapMs && d <= o.maxTapPx) return ['rotate'];

  // Свайпы: нужен заметный сдвиг (половина клетки — порог детекции жеста).
  if (adx >= o.minSwipePx || ady >= o.minSwipePx) {
    // Горизонтальный свайп — по одной команде на каждые cellPx пути.
    if (adx >= ady && adx >= o.cellPx / 2) {
      const n = Math.max(1, Math.floor(adx / o.cellPx));
      return Array.from({ length: n }, () => (dx > 0 ? 'right' : 'left'));
    }
    // Вертикальный свайп вниз — одна команда (падение/сброс, не по клеткам).
    if (dy > 0 && ady >= adx && ady >= o.cellPx / 2) {
      // Быстрый свайп вниз — сброс (hard drop).
      if (dt >= 0 && dt <= o.quickDropMs && ady >= o.minQuickDropPx) return ['hard'];
      return ['soft'];
    }
    // Вертикальный свайп вверх — не команда (игнорируется).
  }
  return [];
}

// Поток событий (type: 'start'/'move'/'end'/'pointercancel'). Горизонтальные
// шаги выдаются по ходу pointermove (на каждые cellPx от старта жеста) —
// стакан следует за пальцем; на end выдаётся остаток (вертикаль/тап или
// недонакопленный горизонтальный шаг). Пустые/незавершённые — без команд.
export function recognizeGestures(stream, opts = {}) {
  const out = [];
  if (!Array.isArray(stream)) return out;
  const o = { ...TOUCH_DEFAULTS, ...opts };
  let current = [];
  let emitted = 0; // уже выданные шаги ширины клетки для текущего жеста
  const flush = (p) => {
    const dx = p.x - current[0].x;
    const adx = Math.abs(dx);
    if (adx >= o.cellPx / 2 && adx >= Math.abs(p.y - current[0].y)) {
      const total = Math.max(1, Math.floor(adx / o.cellPx));
      if (total > emitted) {
        for (let i = emitted; i < total; i++) out.push(dx > 0 ? 'right' : 'left');
        emitted = total;
      }
    }
  };
  for (const ev of stream) {
    if (!ev || typeof ev !== 'object') continue;
    if (ev.type === 'start' || ev.type === 'end' || ev.type === 'move' || ev.type === 'pointercancel') {
      if (ev.type === 'start') { current = []; emitted = 0; }
      if (ev.x !== undefined && ev.y !== undefined && ev.t !== undefined) current.push({ x: ev.x, y: ev.y, t: ev.t });
      if (ev.type === 'move' && current.length) flush(current[current.length - 1]);
      if (ev.type === 'end' && current.length) {
        const last = current[current.length - 1];
        const dt = last.t - current[0].t;
        const dx = last.x - current[0].x;
        const dy = last.y - current[0].y;
        const adx = Math.abs(dx);
        const ady = Math.abs(dy);
        const d = dist(current[0], last);
        if (dt >= 0 && dt <= o.maxTapMs && d <= o.maxTapPx) {
          out.push('rotate');
        } else if (dy > 0 && ady >= adx && ady >= o.cellPx / 2) {
          if (dt >= 0 && dt <= o.quickDropMs && ady >= o.minQuickDropPx) out.push('hard');
          else out.push('soft');
        } else if (adx >= ady && adx >= o.cellPx / 2) {
          flush(last); // остаток горизонтали (минимум один шаг)
        }
        current = [];
        emitted = 0;
      }
      if (ev.type === 'pointercancel') { current = []; emitted = 0; }
    }
  }
  return out;
}

// Экспорт порогов для тестов (проверка «сдвиг на клетку за шаг ширины клетки»).
export { TOUCH_DEFAULTS as TOUCH_THRESHOLDS };

export default recognizeGestures;
