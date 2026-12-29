// Общедоступные адреса и имена ключей хранилища (spec: «Адреса», «Рекорды»).
// Единственный источник правды для ключей: src/telegram.js реэкспортирует
// STORE_KEYS отсюда (лист 1), src/records.js читает ключи отсюда же —
// лист 7 (сетевой ПвП) берёт имена из одного места, без хардкода.

// Публичный адрес Worker'а ПвП (spec: «Адреса»). Выкладывает оператор —
// wrangler здесь не запускается, только строка.
export const WORKER_URL = 'https://agent-tetris.belkingutalin.workers.dev';

// Ключи хранилища (spec: «Рекорды»). best:<dim>:<size> — рекорд для пары
// (размерность стакана, размер фигуры); settings — настройки меню.
export const STORE_KEYS = {
  settings: 'agent-tetris:settings',
  best: (dim, size) => `best:${dim}:${size}`,
};
