// Рекорды (spec: «Рекорды»). Без DOM: чистые функции над хранилищем.
// Каскад хранилищ (единственный порядок, по spec):
//   1. Telegram.WebApp.CloudStorage — если isVersionAtLeast('6.9') и он есть;
//   2. иначе window.localStorage — если доступен;
//   3. иначе in-memory Map.
// Любая ошибка хранилища ловится и глушится: get → null, set → запись в
// запасную память (рекорд не теряется в сессии), игра не ломается.
// Для тестов хранилище подменяется: setStore(mock) / resetStore().

import { isVersionAtLeast } from './telegram.js';
import { STORE_KEYS } from './config.js';

const KEY_BEST = (dim, size) => STORE_KEYS.best(dim, size);

// --- Хранилища ---------------------------------------------------------------

// In-memory: запасная память (живёт всегда — не теряем значение при ошибке
// выбранного хранилища) и самостоятельная ветка «оба недоступны».
export class MemoryStore {
  constructor() { this.map = new Map(); }
  get(key) { return this.map.has(key) ? String(this.map.get(key)) : null; }
  set(key, value) { this.map.set(key, String(value)); return true; }
  remove(key) { this.map.delete(key); return true; }
  load() { return Promise.resolve(); } // кэш уже синхронный
}

// localStorage: синхронный, может отсутствовать (file://, песочница) или
// бросать (SecurityError, quota). Ошибки глушим.
export class LocalStore {
  constructor() { this.ls = (typeof window !== 'undefined' && window.localStorage) || null; }
  get(key) {
    if (!this.ls) return null;
    try { const v = this.ls.getItem(key); return v === null ? null : String(v); }
    catch (e) { return null; }
  }
  set(key, value) {
    if (!this.ls) return false;
    try { this.ls.setItem(key, String(value)); return true; }
    catch (e) { return false; }
  }
  remove(key) {
    if (!this.ls) return false;
    try { this.ls.removeItem(key); return true; }
    catch (e) { return false; }
  }
  load() { return Promise.resolve(); }
}

// CloudStorage (Telegram WebApp): асинхронный, колбэки. Держим синхронный
// кэш (последнее известное значение), чтобы игровой цикл не ждал колбэк
// и не падал. get читает кэш; load() подтягивает значение из облака в кэш
// (ошибки глушим); set пишет в кэш сразу и в облако без ожидания.
export class CloudStore {
  constructor() {
    const wa = (typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp) || null;
    this.cs = (wa && wa.CloudStorage) || null;
    this.cache = new Map();
  }
  ready() { return !!this.cs && typeof this.cs.getItem === 'function' && typeof this.cs.setItem === 'function'; }
  get(key) { return this.cache.has(key) ? String(this.cache.get(key)) : null; }
  set(key, value) {
    const s = String(value);
    this.cache.set(key, s);
    if (!this.ready()) return false;
    try { this.cs.setItem(key, s, () => {}); return true; }
    catch (e) { return false; }
  }
  remove(key) {
    this.cache.delete(key);
    if (!this.ready()) return false;
    try { this.cs.removeItem(key, () => {}); return true; }
    catch (e) { return false; }
  }
  load(key) {
    if (!this.ready()) return Promise.resolve();
    return new Promise((resolve) => {
      try {
        this.cs.getItem(key, (err, value) => {
          try {
            if (err || value === null || value === undefined) { resolve(null); return; }
            this.cache.set(key, String(value));
            resolve(String(value));
          } catch (e) { resolve(null); }
        });
      } catch (e) { resolve(null); }
    });
  }
}

// --- Выбор хранилища (каскад) ------------------------------------------------

const memory = new MemoryStore(); // запасная память: ошибки не теряют значение

function chooseStore() {
  if (isVersionAtLeast('6.9')) {
    const cloud = new CloudStore();
    if (cloud.ready()) return cloud;
  }
  const local = new LocalStore();
  if (local.ls) return local;
  return memory;
}

let store = chooseStore(); // текущее хранилище (для тестов подменяется)

// Безопасные обёртки над хранилищем: любая ошибка (в т.ч. бросающий mock)
// глушится здесь и не долетает до игрового цикла. get → null, set → запись
// в запасную память (значение не теряется в сессии), remove/load → тихо.
function sg(key) { try { return store.get(key); } catch (e) { return null; } }
function ss(key, value) { try { return store.set(key, value); } catch (e) { return false; } }
function sr(key) { try { return store.remove(key); } catch (e) { return false; } }
function sl(key) { try { return store.load(key); } catch (e) { return Promise.resolve(null); } }

// Подмена хранилища для тестов: mock с методами get/set/remove/load.
// Возвращает предыдущее хранилище (восстановить можно resetStore(prev)).
export function setStore(mock) {
  const prev = store;
  store = mock || chooseStore();
  return prev;
}
export function resetStore() { store = chooseStore(); return store; }

// Сброс запасной памяти (для тестов: изоляция между тестами; в игре не нужен —
// память живёт в сессии и держит последнее значение при сломанном хранилище).
export function resetMemory() { memory.map.clear(); }

// --- Чистый слой -------------------------------------------------------------

// Текущий рекорд (число) или null, если записи нет/хранилище недоступно.
// Читаем выбранное хранилище; при null/ошибке — запасная память (последнее
// сохранённое значение не теряется в сессии, даже если хранилище сломалось).
export function getBest(dim, size) {
  const key = KEY_BEST(dim, size);
  const v = sg(key);
  if (v !== null && v !== undefined) {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  const mem = memory.get(key);
  if (mem !== null && mem !== undefined) {
    const n = Number(mem);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

// Записать рекорд, если value строго больше текущего. Возвращает true при
// превышении (запись выполнена), false при равном/меньшем значении или при
// недоступном/сломанном хранилище. Ошибки не бросает.
export function setBest(dim, size, value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return false;
  const cur = getBest(dim, size);
  if (cur !== null && !(n > cur)) return false; // равный или меньший — без записи
  const ok = ss(KEY_BEST(dim, size), n);
  if (!ok) memory.set(KEY_BEST(dim, size), n); // запасная память: не теряем в сессии
  return ok;
}

// Асинхронно подтянуть значение из выбранного хранилища в кэш (CloudStorage
// при старте игры). Ошибки глушит; возвращает число|null (для тестов).
export function refreshBest(dim, size) {
  const key = KEY_BEST(dim, size);
  return sl(key).then((v) => {
    if (v !== null && v !== undefined) {
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    }
    return getBest(dim, size);
  }).catch(() => getBest(dim, size));
}

// Ключ ровно best:<dim>:<size> (проверка формата — в тестах).
export function keyBest(dim, size) { return KEY_BEST(dim, size); }
