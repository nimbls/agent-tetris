// Тесты src/telegram.js (лист 1): тема themeParams → CSS-переменные (чистая
// функция), выбор комнаты из initDataUnsafe.start_param или ?room=, заглушки
// вне Telegram. node:test, без зависимостей, без DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  themeToCssVars,
  defaultThemeParams,
  applyTheme,
  themeVar,
  appliedThemeVars,
  roomFromInitData,
  parseSearch,
  ROOM_ID_RE,
  isTelegram,
  isVersionAtLeast,
  initTelegram,
  safeAreaInsets,
  subscribeThemeChanged,
  unsubscribeThemeChanged,
} from '../src/telegram.js';

// --- Тема -------------------------------------------------------------------

test('themeToCssVars: все шесть цветов themeParams → шесть переменных', () => {
  const tp = {
    bg_color: '#0f1117',
    text_color: '#ffffff',
    button_color: '#2f6fdb',
    button_text_color: '#ffffff',
    hint_color: '#9aa7b5',
    secondary_bg_color: '#171b24',
  };
  const vars = themeToCssVars(tp);
  assert.equal(vars['--t-bg'], '#0f1117');
  assert.equal(vars['--t-text'], '#ffffff');
  assert.equal(vars['--t-button'], '#2f6fdb');
  assert.equal(vars['--t-button-text'], '#ffffff');
  assert.equal(vars['--t-hint'], '#9aa7b5');
  assert.equal(vars['--t-bg-secondary'], '#171b24');
});

test('themeToCssVars: неизвестные и пустые значения игнорируются', () => {
  const tp = { bg_color: '#111', extra_color: '#222', hint_color: '   ', text_color: '' };
  const vars = themeToCssVars(tp);
  assert.equal(vars['--t-bg'], '#111');
  assert.equal(vars['--t-text'], undefined); // пустое — игнорируется
  assert.equal(vars['--t-hint'], undefined); // пробелы — игнорируется
  assert.equal(vars['--t-extra'], undefined); // неизвестных ключей нет
  assert.equal(Object.keys(vars).length, 1);
});

test('themeToCssVars: без themeParams — тёмная тема по умолчанию', () => {
  const vars = themeToCssVars(null);
  const def = defaultThemeParams();
  assert.equal(vars['--t-bg'], def.bg_color);
  assert.equal(vars['--t-text'], def.text_color);
  assert.equal(vars['--t-button'], def.button_color);
  assert.equal(vars['--t-button-text'], def.button_text_color);
  assert.equal(vars['--t-hint'], def.hint_color);
  assert.equal(vars['--t-bg-secondary'], def.secondary_bg_color);
});

test('themeToCssVars: не мутирует вход и не зависит от порядка ключей', () => {
  const tp = { bg_color: '#111', text_color: '#eee', button_color: '#222', button_text_color: '#fff', hint_color: '#888', secondary_bg_color: '#161d28' };
  const copy = { ...tp };
  const a = themeToCssVars(tp);
  const b = themeToCssVars({ ...tp });
  assert.deepEqual(tp, copy);
  assert.deepEqual(a, b);
});

test('applyTheme: применяет переменные на :root и возвращает их (DOM-заглушка)', () => {
  // В node нет document — applyTheme должен не падать и вернуть переменные.
  const vars = applyTheme({ bg_color: '#123456' });
  assert.equal(vars['--t-bg'], '#123456');
});

// --- Выбор комнаты -----------------------------------------------------------

test('parseSearch: разбирает ?room= и игнорирует прочие параметры', () => {
  assert.deepEqual(parseSearch('?room=Ab9_x-1&foo=bar'), { room: 'Ab9_x-1', foo: 'bar' });
  assert.deepEqual(parseSearch('room=Zz9'), { room: 'Zz9' });
  assert.deepEqual(parseSearch(''), {});
  assert.deepEqual(parseSearch(undefined), {});
});

test('roomFromInitData: start_param (Telegram) — приоритет над ?room=', () => {
  assert.equal(roomFromInitData({ startParam: 'room_42', search: '?room=other' }), 'room_42');
});

test('roomFromInitData: без start_param — берётся ?room= из адреса', () => {
  assert.equal(roomFromInitData({ search: '?room=Ab9_x-1' }), 'Ab9_x-1');
  assert.equal(roomFromInitData({ search: '?foo=1&room=Zz9' }), 'Zz9');
});

test('roomFromInitData: нет ни start_param, ни ?room= → null', () => {
  assert.equal(roomFromInitData({}), null);
  assert.equal(roomFromInitData({ search: '?foo=bar' }), null);
  assert.equal(roomFromInitData({ startParam: '' }), null);
});

test('roomFromInitData: невалидный id → null (формат [A-Za-z0-9_-]{1,64})', () => {
  assert.equal(roomFromInitData({ startParam: 'a b' }), null);   // пробел
  assert.equal(roomFromInitData({ startParam: 'ab!' }), null);   // недопустимый символ
  assert.equal(roomFromInitData({ startParam: 'x'.repeat(65) }), null); // длиннее 64
  assert.equal(roomFromInitData({ startParam: 'x'.repeat(64) }), 'x'.repeat(64));
  assert.equal(roomFromInitData({ startParam: 'A-b_9' }), 'A-b_9');
});

test('ROOM_ID_RE: принимает допустимые id, отвергает недопустимые', () => {
  assert.ok(ROOM_ID_RE.test('gigatetris'));
  assert.ok(ROOM_ID_RE.test('A-b_9'));
  assert.ok(!ROOM_ID_RE.test('a b'));
  assert.ok(!ROOM_ID_RE.test('ab!'));
  assert.ok(!ROOM_ID_RE.test('x'.repeat(65)));
  assert.ok(ROOM_ID_RE.test('x'.repeat(1)));
});

// --- Вне Telegram: заглушки без ошибок ---------------------------------------

test('вне Telegram: isTelegram false, isVersionAtLeast false, initTelegram false', () => {
  assert.equal(isTelegram(), false);
  assert.equal(isVersionAtLeast('6.1'), false);
  assert.equal(initTelegram(), false);
});

test('вне Telegram: safeAreaInsets не падает и возвращает нули', () => {
  const r = safeAreaInsets();
  assert.equal(r.top, '0px');
  assert.equal(r.bottom, '0px');
  assert.equal(r.left, '0px');
  assert.equal(r.right, '0px');
  assert.deepEqual(Object.keys(r.cssVars).sort(), ['--t-safe-bottom', '--t-safe-left', '--t-safe-right', '--t-safe-top'].sort());
});

test('вне Telegram: подписка themeChanged не падает и не стреляет', () => {
  let called = 0;
  assert.equal(subscribeThemeChanged(() => { called++; }), true);
  assert.equal(unsubscribeThemeChanged(() => { called++; }), true);
  assert.equal(called, 0); // вне Telegram событие не приходит
});

// --- D5: «цвет темы или запасной» (чистая функция) ---------------------------

test('themeVar: цвет темы берётся, запасной — когда темы нет (D5)', () => {
  assert.equal(themeVar({ '--t-bg': '#0f1117' }, '--t-bg', '#10141c'), '#0f1117');
  assert.equal(themeVar({ '--t-text': '#ffffff' }, '--t-text', '#d7dce6'), '#ffffff');
  assert.equal(themeVar(null, '--t-bg', '#10141c'), '#10141c');          // без темы — запасной
  assert.equal(themeVar({}, '--t-bg', '#10141c'), '#10141c');            // переменной нет — запасной
  assert.equal(themeVar({ '--t-hint': '   ' }, '--t-hint', '#8fa0b4'), '#8fa0b4'); // пробелы — запасной
});

test('themeVar: не мутирует вход и не зависит от состояния', () => {
  const vars = { '--t-bg': '#0f1117' };
  const a = themeVar(vars, '--t-bg', '#10141c');
  const b = themeVar(vars, '--t-bg', '#10141c');
  assert.equal(a, b);
  assert.deepEqual(vars, { '--t-bg': '#0f1117' });
});

test('applyTheme: применённые переменные доступны через appliedThemeVars (D5)', () => {
  const vars = applyTheme({ bg_color: '#0f1117', text_color: '#ffffff', button_color: '#2f6fdb' });
  assert.equal(vars['--t-bg'], '#0f1117');
  const got = appliedThemeVars();
  assert.equal(got['--t-bg'], '#0f1117');
  assert.equal(got['--t-text'], '#ffffff');
  assert.equal(got['--t-button'], '#2f6fdb');
  // без темы — дефолты тёмной темы (вид прежний), и они же в appliedThemeVars
  applyTheme(null);
  const def = defaultThemeParams();
  assert.equal(appliedThemeVars()['--t-bg'], def.bg_color);
  assert.equal(appliedThemeVars()['--t-bg-secondary'], def.secondary_bg_color);
});
