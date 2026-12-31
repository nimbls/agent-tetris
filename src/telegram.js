// Обвязка Telegram Mini App (window.Telegram.WebApp). Без зависимостей.
// Вне Telegram (обычный браузер) — заглушки без ошибок: игра полностью
// работает, кроме CloudStorage и кнопок Telegram. Чистые функции для
// темы и выбора комнаты экспортируются отдельно и тестируются.

// Формат id комнаты: как в ADR-0001 (startapp в Telegram) и spec.md.
export const ROOM_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

// Ключи хранилища (spec: «Рекорды») — единственный источник правды в
// src/config.js (лист 5); здесь реэкспорт для обратной совместимости
// (лист 1 уже отдавал STORE_KEYS отсюда): листы 6–7 берут имена из config.
export { STORE_KEYS } from './config.js';

// Публичный адрес Mini App для приглашения (spec: «Адреса»).
export const INVITE_URL = 'https://t.me/giga_tetris_ulta_deluxe_bot/gigatetris';

// --- Детектор среды -------------------------------------------------------

export function isTelegram() {
  return typeof window !== 'undefined' && !!window.Telegram && !!window.Telegram.WebApp;
}

// Проверка версии API: WebApp.isVersionAtLeast(v). Вне Telegram — false.
export function isVersionAtLeast(v) {
  const wa = (typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp) || null;
  if (!wa || typeof wa.isVersionAtLeast !== 'function') return false;
  try {
    return !!wa.isVersionAtLeast(v);
  } catch (e) {
    return false;
  }
}

// --- Тема → CSS-переменные (чистая функция) --------------------------------

// Цвета themeParams (spec: «Telegram») → CSS-переменные на :root.
// Неизвестные/пустые значения игнорируются (остаётся текущая тема).
// Возвращает применённые переменные { '--t-bg': '#…', … } — для тестов.
// Вне Telegram (themeParams отсутствует) — текущая тёмная тема (дефолты).
export const THEME_KEYS = {
  bg_color: '--t-bg',
  text_color: '--t-text',
  button_color: '--t-button',
  button_text_color: '--t-button-text',
  hint_color: '--t-hint',
  secondary_bg_color: '--t-bg-secondary',
};

// Цвет темы или запасной — чистая функция (лист 30, D5). vars — применённые
// CSS-переменные (как из themeToCssVars/applyTheme: {'--t-bg': '#…', …}),
// name — имя переменной ('--t-bg'), fallback — значение без темы.
// Пустое/пробельное значение темы игнорируется (остаётся запасной) — вид
// без темы не меняется. Не мутирует вход. Для теста (test/telegram.test.js).
export function themeVar(vars, name, fallback) {
  const v = vars && typeof vars === 'object' ? vars[name] : undefined;
  if (typeof v === 'string' && v.trim() !== '') return v.trim();
  return fallback;
}

export function defaultThemeParams() {
  return {
    bg_color: '#10141c',
    text_color: '#d7dce6',
    button_color: '#1c2532',
    button_text_color: '#d7dce6',
    hint_color: '#8fa0b4',
    secondary_bg_color: '#161d28',
  };
}

export function themeToCssVars(themeParams) {
  const src = (themeParams && typeof themeParams === 'object' && Object.keys(themeParams).length)
    ? themeParams
    : defaultThemeParams();
  const out = {};
  for (const [k, v] of Object.entries(THEME_KEYS)) {
    const val = src[k];
    if (typeof val === 'string' && val.trim() !== '') out[v] = val.trim();
  }
  return out; // чистая: ничего не применяет, вход не мутирует
}

// Применить переменные на :root (DOM-слой, не чистая — обёртка над чистой).
let lastThemeVars = null; // последние применённые переменные темы (для канваса, D5)

export function appliedThemeVars() {
  return lastThemeVars && typeof lastThemeVars === 'object' ? { ...lastThemeVars } : null;
}

export function applyTheme(themeParams) {
  const vars = themeToCssVars(themeParams);
  lastThemeVars = vars;
  if (typeof document !== 'undefined' && document.documentElement) {
    for (const [k, v] of Object.entries(vars)) document.documentElement.style.setProperty(k, v);
  }
  return vars;
}

// Событие themeChanged: подписка/отписка. В Telegram — на WebApp.themeChanged
// (с удалением старого обработчика, чтобы не копились дубли). Вне Telegram —
// подписка без ошибок, событие никогда не стреляет.
const themeHandlers = new Set();

export function subscribeThemeChanged(handler) {
  if (typeof handler !== 'function') return false;
  themeHandlers.add(handler);
  const wa = (typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp) || null;
  if (wa && typeof wa.onEvent === 'function') {
    try { wa.onEvent('themeChanged', themeChangedDispatcher); } catch (e) { /* ignore */ }
  }
  return true;
}

export function unsubscribeThemeChanged(handler) {
  themeHandlers.delete(handler);
  return true;
}

function themeChangedDispatcher() {
  const wa = (typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp) || null;
  const params = (wa && wa.themeParams) || null;
  const vars = applyTheme(params);
  for (const h of [...themeHandlers]) {
    try { h({ themeParams: params, cssVars: vars }); } catch (e) { /* ignore */ }
  }
}

// --- Safe area (лист 7, R12) -----------------------------------------------

// Отступы из safeAreaInset / contentSafeAreaInset (числа Telegram) и CSS
// env(safe-area-inset-*). ЧИСТАЯ: только считает px-строки, ничего не применяет
// и не читает DOM. top = safeAreaInset.top + contentSafeAreaInset.top
// (лист 7: «отступ сверху #app = tg-safe-area-inset-top + tg-content-safe-area-inset-top»).
export function calcSafeAreaInsets(wa) {
  const inset = (wa && (wa.safeAreaInset || wa.contentSafeAreaInset)) || null;
  const num = (v) => (typeof v === 'number' ? `${v}px` : null);
  const t = num(inset && inset.top) || '0px';
  const ct = num((wa && wa.contentSafeAreaInset && wa.contentSafeAreaInset.top)) || '0px';
  const b = num(inset && inset.bottom) || '0px';
  const l = num(inset && inset.left) || '0px';
  const r = num(inset && inset.right) || '0px';
  return { top: t, contentTop: ct, bottom: b, left: l, right: r };
}

// Расчёт отступов #app из safeAreaInset/contentSafeAreaInset — чистая функция
// (лист 7, тест test/telegram.test.js): сверху safeAreaInset.top +
// contentSafeAreaInset.top, остальные стороны — safeAreaInset. Вход — числа
// (как из Telegram) или px-строки; выход — px-строки для style.padding*.
export function calcSafeAreaPadding(insets) {
  const px = (v) => (typeof v === 'number' ? `${v}px` : (typeof v === 'string' && v.trim() !== '' ? v.trim() : '0px'));
  const top = (parseFloat(px(insets && insets.top)) + parseFloat(px(insets && insets.contentTop))).toFixed(0) + 'px';
  return {
    top,
    right: px(insets && insets.right),
    bottom: px(insets && insets.bottom),
    left: px(insets && insets.left),
  };
}

// Применить safe area: CSS-переменные --tg-safe-area-inset-* и
// --tg-content-safe-area-inset-* на :root (фолбэк, если Telegram их не выставил),
// padding — на #app (НЕ на <html>: лист 7 «padding на <html> больше не ставить»).
// Возвращает вычисленные значения (для тестов/логов). Вне Telegram — нули, без ошибок.
export function applySafeArea() {
  const wa = (typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp) || null;
  const s = calcSafeAreaInsets(wa);
  const vars = {
    '--tg-safe-area-inset-top': s.top,
    '--tg-safe-area-inset-bottom': s.bottom,
    '--tg-safe-area-inset-left': s.left,
    '--tg-safe-area-inset-right': s.right,
    '--tg-content-safe-area-inset-top': s.contentTop,
  };
  if (typeof document !== 'undefined' && document.documentElement) {
    try {
      for (const [k, v] of Object.entries(vars)) document.documentElement.style.setProperty(k, v);
    } catch (e) { /* ignore */ }
  }
  const app = (typeof document !== 'undefined' && document.getElementById && document.getElementById('app')) || null;
  if (app) {
    try {
      const p = calcSafeAreaPadding({ top: s.top, contentTop: s.contentTop, right: s.right, bottom: s.bottom, left: s.left });
      app.style.paddingTop = p.top;
      app.style.paddingRight = p.right;
      app.style.paddingBottom = p.bottom;
      app.style.paddingLeft = p.left;
    } catch (e) { /* ignore */ }
  }
  return { ...s, padding: calcSafeAreaPadding({ top: s.top, contentTop: s.contentTop, right: s.right, bottom: s.bottom, left: s.left }) };
}

// Совместимая обёртка (лист 1): не падает вне Telegram, возвращает нули.
// DOM не трогает — отступы применяет applySafeArea (лист 7).
export function safeAreaInsets() {
  const wa = (typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp) || null;
  const s = calcSafeAreaInsets(wa);
  return { top: s.top, bottom: s.bottom, left: s.left, right: s.right, cssVars: {} };
}

// --- BackButton -------------------------------------------------------------

// Подписка на BackButton: во время игры — пауза и выход в меню; в меню скрыт.
// handler вызывается при клике; возвращает true, если подписка активна.
export function onBack(handler) {
  if (typeof handler !== 'function') return false;
  const wa = (typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp) || null;
  if (wa && wa.BackButton && typeof wa.BackButton.onClick === 'function') {
    try { wa.BackButton.onClick(handler); return true; } catch (e) { return false; }
  }
  return false;
}

export function showBackButton() {
  const wa = (typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp) || null;
  if (wa && wa.BackButton && typeof wa.BackButton.show === 'function') {
    try { wa.BackButton.show(); return true; } catch (e) { return false; }
  }
  return false;
}

export function hideBackButton() {
  const wa = (typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp) || null;
  if (wa && wa.BackButton && typeof wa.BackButton.hide === 'function') {
    try { wa.BackButton.hide(); return true; } catch (e) { return false; }
  }
  return false;
}

// --- Выбор комнаты (чистая функция) -----------------------------------------

// Разбор search-строки: ?room=<id> (и прочие параметры — игнорируются).
export function parseSearch(search) {
  if (typeof search !== 'string') return {};
  const q = search.startsWith('?') ? search.slice(1) : search;
  const out = {};
  for (const pair of q.split('&')) {
    const i = pair.indexOf('=');
    if (i < 0) continue;
    out[decodeURIComponent(pair.slice(0, i).replace(/\+/g, ' '))] =
      decodeURIComponent(pair.slice(i + 1).replace(/\+/g, ' '));
  }
  return out;
}

// Комната: initDataUnsafe.start_param (в Telegram) ИЛИ ?room= (вне Telegram).
// Чистая: не читает window, принимает данные явно. Невалидный id → null.
export function roomFromInitData({ startParam, search } = {}) {
  let id = null;
  if (typeof startParam === 'string' && startParam.trim() !== '') id = startParam.trim();
  if (!id && typeof search === 'string') {
    const q = parseSearch(search);
    if (typeof q.room === 'string' && q.room.trim() !== '') id = q.room.trim();
  }
  if (!id || !ROOM_ID_RE.test(id)) return null;
  return id;
}

// Прочитать комнату из текущего окружения (не чистая — для main.js).
export function currentRoom() {
  if (isTelegram()) {
    const wa = window.Telegram.WebApp;
    const sp = (wa.initDataUnsafe && typeof wa.initDataUnsafe.start_param === 'string')
      ? wa.initDataUnsafe.start_param : undefined;
    return roomFromInitData({ startParam: sp, search: typeof location !== 'undefined' ? location.search : '' });
  }
  return roomFromInitData({ search: typeof location !== 'undefined' ? location.search : '' });
}

// --- Приглашение ------------------------------------------------------------

// «Позвать друга»: в Telegram — openTelegramLink, вне — копирование ссылки.
export function openInviteLink(roomId) {
  const url = roomId ? `${INVITE_URL}?startapp=${encodeURIComponent(roomId)}` : INVITE_URL;
  const wa = (typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp) || null;
  if (wa && typeof wa.openTelegramLink === 'function') {
    try { wa.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(url)}`); return true; } catch (e) { return false; }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
    try { navigator.clipboard.writeText(url); return true; } catch (e) { return false; }
  }
  return false;
}

// --- Инициализация (DOM-слой) -----------------------------------------------

// ready(), expand(), disableVerticalSwipes() (с isVersionAtLeast('6.1')).
// Вне Telegram — без ошибок, возвращает false.
export function initTelegram() {
  const wa = (typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp) || null;
  if (!wa) return false;
  try {
    if (typeof wa.ready === 'function') wa.ready();
    if (typeof wa.expand === 'function') wa.expand();
    if (isVersionAtLeast('6.1') && typeof wa.disableVerticalSwipes === 'function') wa.disableVerticalSwipes();
    return true;
  } catch (e) {
    return false;
  }
}

// Полная обвязка при старте: инициализация + тема + safe area (лист 7:
// отступы #app из --tg-safe-area-inset-* / --tg-content-safe-area-inset-*,
// padding на <html> не ставится — applySafeArea).
export function bootstrapTelegram() {
  const ok = initTelegram();
  applyTheme((typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.themeParams) || null);
  applySafeArea();
  return ok;
}

// --- Полный экран (лист 7, решение 1, R11) ---------------------------------

// Кнопка ⛶ видна, только если true. В Telegram — isVersionAtLeast('8.0') и есть
// WebApp.requestFullscreen; вне Telegram — document.fullscreenEnabled.
// Без Telegram и без document.fullscreenEnabled — false, без исключений.
// В Telegram — только если WebApp.initData непустая строка (реальный запуск в
// Telegram); внедрённый window.Telegram.WebApp с пустым initData (обычный
// браузер, версия 6.0) Telegram не считается — работает браузерный Fullscreen API.
const isTelegramWebApp = (wa) => wa && typeof wa.initData === 'string' && wa.initData.trim() !== '';

export function fullscreenSupported() {
  const wa = (typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp) || null;
  if (isTelegramWebApp(wa)) return isVersionAtLeast('8.0') && typeof wa.requestFullscreen === 'function';
  if (typeof document !== 'undefined' && document.fullscreenEnabled === true) return true;
  return false;
}

// Переключить полный экран. В Telegram — isFullscreen ? exitFullscreen() : requestFullscreen();
// вне — document.documentElement.requestFullscreen() / document.exitFullscreen().
// В Telegram requestFullscreen/exitFullscreen не бросают, а присылают событие
// fullscreenFailed (error=UNSUPPORTED/ALREADY_FULLSCREEN) — его ловит onFullscreenFailed
// (main.js: netSetStatus(fullscreenErrorText(ev.error))). Вне Telegram методы возвращают
// Promise: отказ (reject) try/catch не ловит — вешаем .catch(() => fail('UNSUPPORTED')).
// Синхронный бросок тоже не роняет игру: fail('UNSUPPORTED') одной строкой.
export function toggleFullscreen(onError) {
  const wa = (typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp) || null;
  const fail = (code) => { if (typeof onError === 'function') { try { onError(code); } catch (e) { /* ignore */ } } };
  // Вызвать метод полного экрана: синхронный бросок → fail; отказ Promise → .catch → fail.
  const call = (fn) => {
    try {
      const r = fn();
      if (r && typeof r.then === 'function') r.catch(() => fail('UNSUPPORTED')); // reject try/catch не ловит
      return true;
    } catch (e) {
      fail('UNSUPPORTED');
      return false;
    }
  };
  try {
    if (isTelegramWebApp(wa)) {
      if (wa.isFullscreen) { if (typeof wa.exitFullscreen === 'function') call(() => wa.exitFullscreen()); else fail('UNSUPPORTED'); }
      else if (typeof wa.requestFullscreen === 'function') call(() => wa.requestFullscreen());
      else fail('UNSUPPORTED');
    } else if (typeof document !== 'undefined' && document.documentElement) {
      if (document.fullscreenElement) { if (typeof document.exitFullscreen === 'function') call(() => document.exitFullscreen()); else fail('UNSUPPORTED'); }
      else if (typeof document.documentElement.requestFullscreen === 'function') call(() => document.documentElement.requestFullscreen());
      else fail('UNSUPPORTED');
    } else fail('UNSUPPORTED');
  } catch (e) {
    fail('UNSUPPORTED');
  }
}

// Текст ошибки fullscreenFailed одной строкой (для netStatus/сообщения).
export function fullscreenErrorText(code) {
  if (code === 'UNSUPPORTED') return 'Полный экран недоступен в этом окне (Telegram 8.0+)';
  if (code === 'ALREADY_FULLSCREEN') return 'Полный экран уже включён';
  return 'Полный экран недоступен';
}

// --- События окна Telegram (лист 7, R12) ------------------------------------

const windowEventHandlers = new Map(); // имя события -> Set(handler)
const documentEventListeners = new Map(); // имя события -> dispatcher на document (вне Telegram)

function windowEventDispatcher(name) {
  return (ev) => {
    for (const h of [...(windowEventHandlers.get(name) || [])]) {
      try { h(ev); } catch (e) { /* ignore — игру не роняем */ }
    }
  };
}

// Вне Telegram у полного экрана нет события 'fullscreenChanged' — вместо него
// браузерное 'fullscreenchange' на document (вход и выход через document API).
// В Telegram (непустой WebApp.initData) слушаем только wa.onEvent — не дублируем.
function subscribeDocumentFullscreenChange(name) {
  if (documentEventListeners.has(name)) return;
  if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
  const dispatcher = windowEventDispatcher(name);
  try { document.addEventListener('fullscreenchange', dispatcher); } catch (e) { /* ignore */ }
  documentEventListeners.set(name, dispatcher);
}

function unsubscribeDocumentFullscreenChange(name) {
  const dispatcher = documentEventListeners.get(name);
  if (!dispatcher) return;
  documentEventListeners.delete(name);
  if (typeof document === 'undefined' || typeof document.removeEventListener !== 'function') return;
  try { document.removeEventListener('fullscreenchange', dispatcher); } catch (e) { /* ignore */ }
}

function subscribeWindowEvent(name, handler) {
  if (typeof handler !== 'function') return false;
  if (!windowEventHandlers.has(name)) windowEventHandlers.set(name, new Set());
  windowEventHandlers.get(name).add(handler);
  const wa = (typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp) || null;
  if (name === 'fullscreenChanged' && !isTelegramWebApp(wa)) {
    subscribeDocumentFullscreenChange(name); // вне Telegram: document 'fullscreenchange'
  } else if (wa && typeof wa.onEvent === 'function') {
    try { wa.onEvent(name, windowEventDispatcher(name)); } catch (e) { /* ignore */ }
  }
  return true;
}

function unsubscribeWindowEvent(name, handler) {
  const set = windowEventHandlers.get(name);
  if (set) set.delete(handler);
  if (name === 'fullscreenChanged') unsubscribeDocumentFullscreenChange(name);
  return true;
}

// fullscreenChanged → обновить отступы и вызвать пересчёт раскладки (main.js).
export function onFullscreenChanged(handler) { return subscribeWindowEvent('fullscreenChanged', handler); }
export function offFullscreenChanged(handler) { return unsubscribeWindowEvent('fullscreenChanged', handler); }

// fullscreenFailed → ошибка полного экрана (Telegram: requestFullscreen не бросает,
// а присылает событие fullscreenFailed с error=UNSUPPORTED/ALREADY_FULLSCREEN).
export function onFullscreenFailed(handler) { return subscribeWindowEvent('fullscreenFailed', handler); }
export function offFullscreenFailed(handler) { return unsubscribeWindowEvent('fullscreenFailed', handler); }

// viewportChanged → пересчёт ТОЛЬКО при isStateStable (лист 7).
export function onViewportChanged(handler) { return subscribeWindowEvent('viewportChanged', handler); }
export function offViewportChanged(handler) { return unsubscribeWindowEvent('viewportChanged', handler); }

// safeAreaChanged → обновить отступы и пересчёт раскладки.
export function onSafeAreaChanged(handler) { return subscribeWindowEvent('safeAreaChanged', handler); }
export function offSafeAreaChanged(handler) { return unsubscribeWindowEvent('safeAreaChanged', handler); }

// contentSafeAreaChanged → обновить отступы и пересчёт раскладки.
export function onContentSafeAreaChanged(handler) { return subscribeWindowEvent('contentSafeAreaChanged', handler); }
export function offContentSafeAreaChanged(handler) { return unsubscribeWindowEvent('contentSafeAreaChanged', handler); }

export default {
  isTelegram,
  isVersionAtLeast,
  initTelegram,
  bootstrapTelegram,
  applyTheme,
  subscribeThemeChanged,
  unsubscribeThemeChanged,
  safeAreaInsets,
  applySafeArea,
  calcSafeAreaInsets,
  calcSafeAreaPadding,
  fullscreenSupported,
  toggleFullscreen,
  fullscreenErrorText,
  onFullscreenChanged,
  offFullscreenChanged,
  onFullscreenFailed,
  offFullscreenFailed,
  onViewportChanged,
  offViewportChanged,
  onSafeAreaChanged,
  offSafeAreaChanged,
  onContentSafeAreaChanged,
  offContentSafeAreaChanged,
  onBack,
  showBackButton,
  hideBackButton,
  currentRoom,
  openInviteLink,
};
