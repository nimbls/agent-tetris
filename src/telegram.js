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

// --- Safe area -------------------------------------------------------------

// Отступы: safeAreaInset / contentSafeAreaInset (если есть) и CSS
// env(safe-area-inset-*). Возвращает вычисленные значения (для тестов/логов);
// применяет padding на documentElement (вне Telegram — нули, без ошибок).
export function safeAreaInsets() {
  const wa = (typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp) || null;
  const inset = (wa && (wa.safeAreaInset || wa.contentSafeAreaInset)) || null;
  const env = (name) => {
    if (typeof window !== 'undefined' && window.CSS && typeof window.CSS.supports === 'function') {
      try { const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); if (v) return v; } catch (e) {}
    }
    return '0px';
  };
  const t = inset && typeof inset.top === 'number' ? `${inset.top}px` : env('safe-area-inset-top');
  const b = inset && typeof inset.bottom === 'number' ? `${inset.bottom}px` : env('safe-area-inset-bottom');
  const l = inset && typeof inset.left === 'number' ? `${inset.left}px` : env('safe-area-inset-left');
  const r = inset && typeof inset.right === 'number' ? `${inset.right}px` : env('safe-area-inset-right');
  const vars = { '--t-safe-top': t, '--t-safe-bottom': b, '--t-safe-left': l, '--t-safe-right': r };
  if (typeof document !== 'undefined' && document.documentElement) {
    try {
      document.documentElement.style.setProperty('padding-top', t);
      document.documentElement.style.setProperty('padding-bottom', b);
      document.documentElement.style.setProperty('padding-left', l);
      document.documentElement.style.setProperty('padding-right', r);
      for (const [k, v] of Object.entries(vars)) document.documentElement.style.setProperty(k, v);
    } catch (e) { /* ignore */ }
  }
  return { top: t, bottom: b, left: l, right: r, cssVars: vars };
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

// Полная обвязка при старте: инициализация + тема + safe area.
export function bootstrapTelegram() {
  const ok = initTelegram();
  applyTheme((typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.themeParams) || null);
  safeAreaInsets();
  return ok;
}

export default {
  isTelegram,
  isVersionAtLeast,
  initTelegram,
  bootstrapTelegram,
  applyTheme,
  subscribeThemeChanged,
  unsubscribeThemeChanged,
  safeAreaInsets,
  onBack,
  showBackButton,
  hideBackButton,
  currentRoom,
  openInviteLink,
};
