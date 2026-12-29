// Тесты src/records.js (лист 5): каскад хранилищ (CloudStorage → localStorage
// → память), ошибки хранилищ (не ломают игру, значение не теряется),
// сравнение (превышение/равный/меньший/нечисло), формат ключа best:<dim>:<size>,
// src/config.js (WORKER_URL, имена ключей) и реэкспорт из src/telegram.js.
// node:test (node 18: только test(), без before/after), без DOM. Хранилище
// подменяется через records.setStore() / resetStore() — реальный Telegram /
// localStorage для тестов не нужны. Запасная память — модульный синглтон,
// поэтому каждый тест начинает с records.resetMemory() (изоляция).

import test from 'node:test';
import assert from 'node:assert/strict';
import * as records from '../src/records.js';
import * as config from '../src/config.js';
import * as telegram from '../src/telegram.js';

// --- config / ключи ----------------------------------------------------------

test('config: WORKER_URL — публичный адрес Worker ПвП', () => {
  records.resetMemory();
  assert.equal(config.WORKER_URL, 'https://agent-tetris.belkingutalin.workers.dev');
});

test('config: STORE_KEYS.best — ровно best:<dim>:<size> для всех пар', () => {
  records.resetMemory();
  assert.equal(config.STORE_KEYS.best(4, 5), 'best:4:5');
  assert.equal(config.STORE_KEYS.best(2, 3), 'best:2:3');
  assert.equal(config.STORE_KEYS.best(3, 6), 'best:3:6');
  assert.equal(config.STORE_KEYS.best(6, 4), 'best:6:4');
});

test('config: STORE_KEYS.settings — ключ настроек меню', () => {
  records.resetMemory();
  assert.equal(config.STORE_KEYS.settings, 'agent-tetris:settings');
});

test('telegram.js реэкспортирует те же ключи хранилища, что config.js', () => {
  records.resetMemory();
  assert.equal(telegram.STORE_KEYS, config.STORE_KEYS);
  assert.equal(telegram.STORE_KEYS.best(4, 5), 'best:4:5');
});

test('records.keyBest совпадает с STORE_KEYS.best и не мутирует вход', () => {
  records.resetMemory();
  const d = 4, s = 5;
  assert.equal(records.keyBest(d, s), 'best:4:5');
  assert.equal(d, 4);
  assert.equal(s, 5);
});

// --- Вспомогательные хранилища-моки ------------------------------------------

// Синхронный localStorage-подобный объект с подсчётом вызовов и режимом ошибок.
function makeLocalMock(values = {}, opts = {}) {
  const data = new Map(Object.entries(values));
  const calls = { get: 0, set: 0, remove: 0 };
  return {
    data, calls,
    getItem(key) { calls.get++; if (opts.throwGet) throw new Error('get boom'); return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { calls.set++; if (opts.throwSet) throw new Error('set boom'); data.set(key, String(value)); },
    removeItem(key) { calls.remove++; if (opts.throwRemove) throw new Error('remove boom'); data.delete(key); },
  };
}

// CloudStorage-мок (Telegram WebApp): колбэки getItem/setItem/removeItem.
function makeCloudMock(values = {}, opts = {}) {
  const data = new Map(Object.entries(values));
  const calls = { get: 0, set: 0, remove: 0 };
  return {
    data, calls,
    getItem(key, cb) { calls.get++; if (opts.throwGet) throw new Error('cloud get boom'); setTimeout(() => cb(opts.errGet || null, data.has(key) ? data.get(key) : null), 0); },
    setItem(key, value, cb) { calls.set++; if (opts.throwSet) throw new Error('cloud set boom'); setTimeout(() => cb(opts.errSet || null), 0); data.set(key, String(value)); },
    removeItem(key, cb) { calls.remove++; if (opts.throwRemove) throw new Error('cloud remove boom'); setTimeout(() => cb(null), 0); data.delete(key); },
  };
}

function restoreWindow(prev) {
  if (prev === undefined) delete globalThis.window;
  else globalThis.window = prev;
}

// --- Ветка 3 каскада: память (оба хранилища недоступны) -----------------------

test('каскад: chooseStore без window возвращает MemoryStore', () => {
  records.resetMemory();
  const prev = globalThis.window;
  delete globalThis.window;
  try {
    const s = records.resetStore();
    assert.ok(s instanceof records.MemoryStore);
  } finally {
    restoreWindow(prev);
    records.resetStore();
  }
});

test('память: getBest пусто → null; setBest пишет и возвращает true', () => {
  records.resetMemory();
  const prev = records.setStore(new records.MemoryStore());
  assert.equal(records.getBest(4, 5), null);
  assert.equal(records.setBest(4, 5, 100), true);
  assert.equal(records.getBest(4, 5), 100);
  records.setStore(prev);
});

test('память: превышение → true и запись; равный и меньший → false без перезаписи', () => {
  records.resetMemory();
  const mock = new records.MemoryStore();
  const prev = records.setStore(mock);
  assert.equal(records.setBest(4, 5, 10), true);
  assert.equal(records.setBest(4, 5, 10), false); // равный — не рекорд
  assert.equal(records.setBest(4, 5, 5), false);  // меньший — не рекорд
  assert.equal(records.setBest(4, 5, 200), true);
  assert.equal(records.getBest(4, 5), 200);
  assert.equal(mock.map.get('best:4:5'), '200'); // ровно одна запись при превышении
  records.setStore(prev);
});

test('память: нечисло/NaN/Infinity не записываются, старое значение не затирается', () => {
  records.resetMemory();
  const mock = new records.MemoryStore();
  mock.map.set('best:4:5', '100');
  const prev = records.setStore(mock);
  assert.equal(records.setBest(4, 5, 'abc'), false);
  assert.equal(records.setBest(4, 5, NaN), false);
  assert.equal(records.setBest(4, 5, Infinity), false);
  assert.equal(records.setBest(4, 5, -Infinity), false);
  assert.equal(records.getBest(4, 5), 100); // не затёрто
  records.setStore(prev);
});

// --- Ветка 2 каскада: localStorage (версия <6.9 или нет CloudStorage) -----------

test('каскад: window.localStorage есть → resetStore выбирает LocalStore', () => {
  records.resetMemory();
  const prev = globalThis.window;
  globalThis.window = { localStorage: makeLocalMock() };
  try {
    const s = records.resetStore();
    assert.ok(s instanceof records.LocalStore);
  } finally {
    restoreWindow(prev);
    records.resetStore();
  }
});

test('localStorage: реальная запись в window.localStorage — рекорд переживает «перезагрузку»', () => {
  records.resetMemory();
  const prev = globalThis.window;
  const mock = makeLocalMock({ 'best:4:5': '30' });
  globalThis.window = { localStorage: mock };
  records.resetStore();
  try {
    assert.equal(records.getBest(4, 5), 30);        // подтянулось из localStorage
    assert.equal(records.setBest(4, 5, 30), false); // равный — без записи
    assert.equal(mock.calls.set, 0);                // перезаписи не было
    assert.equal(records.setBest(4, 5, 55), true);  // превышение — запись
    assert.equal(mock.calls.set, 1);
    assert.equal(mock.data.get('best:4:5'), '55');  // лежит в localStorage
    // «перезагрузка»: новый экземпляр LocalStore поверх того же localStorage
    records.setStore(new records.LocalStore());
    assert.equal(records.getBest(4, 5), 55);        // значение пережило «перезагрузку»
  } finally {
    records.resetStore();
    restoreWindow(prev);
  }
});

test('localStorage: ошибки get/set/remove не ломают игру, значение не теряется', () => {
  records.resetMemory();
  const prev = globalThis.window;
  const broken = makeLocalMock({ 'best:4:5': '40' }, { throwGet: true, throwSet: true, throwRemove: true });
  globalThis.window = { localStorage: broken };
  records.resetStore();
  try {
    assert.equal(records.getBest(4, 5), null);      // сломанный get → null, без исключения
    assert.equal(records.setBest(4, 5, 99), false); // сломанный set → false, без исключения
    assert.equal(records.getBest(4, 5), 99);        // запасная память держит значение (не потеряно)
    assert.equal(records.setBest(4, 5, 99), false); // равный — не рекорд даже при сломанном хранилище
    // «починили» хранилище — новый объект localStorage без ошибок, запись снова работает
    const fixed = makeLocalMock();
    globalThis.window = { localStorage: fixed };
    records.resetStore();
    assert.equal(records.setBest(4, 5, 120), true);
    assert.equal(fixed.data.get('best:4:5'), '120'); // значение дошло до localStorage
    assert.equal(records.getBest(4, 5), 120);
  } finally {
    records.resetStore();
    restoreWindow(prev);
  }
});

test('localStorage: window без localStorage → память, setBest работает', () => {
  records.resetMemory();
  const prev = globalThis.window;
  globalThis.window = {}; // localStorage отсутствует
  records.resetStore();
  try {
    assert.equal(records.getBest(3, 6), null);
    assert.equal(records.setBest(3, 6, 7), true);
    assert.equal(records.getBest(3, 6), 7);
  } finally {
    records.resetStore();
    restoreWindow(prev);
  }
});

// --- Ветка 1 каскада: CloudStorage (isVersionAtLeast('6.9') и WebApp.CloudStorage) ---

test('CloudStore: ready() истинен при CloudStorage, ложен без него', () => {
  records.resetMemory();
  const prev = globalThis.window;
  globalThis.window = { Telegram: { WebApp: { CloudStorage: makeCloudMock() } } };
  try {
    const ok = new records.CloudStore();
    assert.equal(ok.ready(), true);
    const noCloud = globalThis.window;
    noCloud.Telegram.WebApp.CloudStorage = undefined; // CloudStorage пропал
    const empty = new records.CloudStore();
    assert.equal(empty.ready(), false);
  } finally {
    restoreWindow(prev);
  }
});

test('CloudStore: getBest из кэша, refreshBest подтягивает из облака, setBest пишет в облако', async () => {
  records.resetMemory();
  const prev = globalThis.window;
  const cloud = makeCloudMock({ 'best:4:5': '50' });
  globalThis.window = { Telegram: { WebApp: { CloudStorage: cloud } } };
  try {
    const store = new records.CloudStore();
    const prevStore = records.setStore(store);
    assert.equal(records.getBest(4, 5), null); // кэш пуст до refresh
    const refreshed = await records.refreshBest(4, 5);
    assert.equal(refreshed, 50);               // подтянули из облака
    assert.equal(records.getBest(4, 5), 50);   // кэш заполнен
    assert.equal(cloud.calls.get, 1);
    assert.equal(records.setBest(4, 5, 70), true);
    assert.equal(cloud.calls.set, 1);          // запись ушла в CloudStorage
    assert.equal(cloud.data.get('best:4:5'), '70');
    assert.equal(records.setBest(4, 5, 70), false); // равный — без записи
    assert.equal(cloud.calls.set, 1);
    records.setStore(prevStore);
  } finally {
    restoreWindow(prev);
  }
});

test('CloudStore: ошибка колбэка getItem не ломает refreshBest (null, без исключения)', async () => {
  records.resetMemory();
  const prev = globalThis.window;
  globalThis.window = { Telegram: { WebApp: { CloudStorage: makeCloudMock({}, { errGet: new Error('cloud err') }) } } };
  try {
    const store = new records.CloudStore();
    const prevStore = records.setStore(store);
    const refreshed = await records.refreshBest(4, 5);
    assert.equal(refreshed, null);
    assert.equal(records.getBest(4, 5), null);
    records.setStore(prevStore);
  } finally {
    restoreWindow(prev);
  }
});

test('CloudStore: бросающий setItem → setBest false без исключения, память держит значение', () => {
  records.resetMemory();
  const prev = globalThis.window;
  globalThis.window = { Telegram: { WebApp: { CloudStorage: makeCloudMock({}, { throwSet: true }) } } };
  try {
    const store = new records.CloudStore();
    const prevStore = records.setStore(store);
    assert.equal(records.setBest(4, 5, 88), false); // сломанное облако → false
    assert.equal(records.getBest(4, 5), 88);        // запасная память держит
    records.setStore(prevStore);
  } finally {
    restoreWindow(prev);
  }
});

// --- Подмена хранилища, восстановление, полностью сломанный сторож -------------

test('setStore подменяет хранилище, resetStore возвращает каскад, prev восстанавливается', () => {
  records.resetMemory();
  const calls = { get: 0, set: 0 };
  const mock = { get() { calls.get++; return null; }, set() { calls.set++; return true; }, remove() { return true; }, load() { return Promise.resolve(); } };
  const real = records.setStore(mock);
  assert.equal(typeof real, 'object');            // вернулось предыдущее (реальный каскад)
  assert.equal(records.getBest(4, 5), null);
  assert.equal(calls.get, 1);                     // getBest шёл через mock
  assert.equal(records.setBest(4, 5, 12), true);
  assert.equal(calls.set, 1);                     // setBest шёл через mock
  records.resetStore();                           // снова каскад (в node — память)
  assert.equal(records.getBest(4, 5), null);      // значение mock не протекло в память
  const back = records.setStore(real);
  assert.equal(back, real);                       // восстановление вернуло то же хранилище
  assert.equal(records.getBest(4, 5), null);      // каскад работает после восстановления
});

test('getBest/setBest/refreshBest не бросают при полностью сломанном стороже', () => {
  records.resetMemory();
  const broken = { get() { throw new Error('boom'); }, set() { throw new Error('boom'); }, remove() { throw new Error('boom'); }, load() { throw new Error('boom'); } };
  const prev = records.setStore(broken);
  assert.equal(records.getBest(4, 5), null);
  assert.equal(records.setBest(4, 5, 123), false);
  assert.doesNotThrow(() => records.refreshBest(4, 5));
  records.setStore(prev);
});
