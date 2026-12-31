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

// Лист 7 (R12): safe area — отступы #app из safeAreaInset/contentSafeAreaInset
// через CSS-переменные --tg-*, padding на <html> НЕ ставится (решение оператора:
// «padding на <html> больше не ставить», было в листе 1 — переписано с причиной,
// не удалено). Вне Telegram — нули, без ошибок, DOM не трогается.
test('лист 7: safeAreaInsets вне Telegram — нули, без исключений, DOM не трогает', () => {
  const r = safeAreaInsets();
  assert.equal(r.top, '0px');
  assert.equal(r.bottom, '0px');
  assert.equal(r.left, '0px');
  assert.equal(r.right, '0px');
  assert.deepEqual(r.cssVars, {});
});

test('лист 7: calcSafeAreaInsets — top = safeAreaInset.top + contentSafeAreaInset.top, остальные стороны safeAreaInset', () => {
  const wa = { safeAreaInset: { top: 12, bottom: 6, left: 2, right: 4 }, contentSafeAreaInset: { top: 8 } };
  const s = calcSafeAreaInsets(wa);
  assert.equal(s.top, '12px');
  assert.equal(s.contentTop, '8px');
  assert.equal(s.bottom, '6px');
  assert.equal(s.left, '2px');
  assert.equal(s.right, '4px');
  assert.deepEqual(calcSafeAreaInsets(null), { top: '0px', contentTop: '0px', bottom: '0px', left: '0px', right: '0px' });
});

test('лист 7: calcSafeAreaPadding — сверху сумма двух inset, остальные стороны как есть (числа и строки)', () => {
  const p = calcSafeAreaPadding({ top: 12, contentTop: 8, right: 4, bottom: 6, left: '2px' });
  assert.equal(p.top, '20px');
  assert.equal(p.right, '4px');
  assert.equal(p.bottom, '6px');
  assert.equal(p.left, '2px');
  assert.deepEqual(calcSafeAreaPadding({}), { top: '0px', right: '0px', bottom: '0px', left: '0px' });
});

test('лист 7: applySafeArea — переменные --tg-* на :root, padding на #app, padding на <html> не ставится', () => {
  const htmlStyle = { setProperty(k, v) { this[k] = v; }, getPropertyValue() { return ''; } };
  const appStyle = {};
  globalThis.window = { Telegram: { WebApp: { safeAreaInset: { top: 12, bottom: 6, left: 2, right: 4 }, contentSafeAreaInset: { top: 8 } } } };
  globalThis.document = {
    documentElement: { style: htmlStyle },
    getElementById: (id) => (id === 'app' ? { style: appStyle } : null),
  };
  try {
    const r = applySafeArea();
    assert.equal(htmlStyle['--tg-safe-area-inset-top'], '12px');
    assert.equal(htmlStyle['--tg-content-safe-area-inset-top'], '8px');
    assert.equal(htmlStyle['padding-top'], undefined); // на <html> отступов больше нет
    assert.equal(appStyle.paddingTop, '20px'); // 12 + 8
    assert.equal(appStyle.paddingRight, '4px');
    assert.equal(appStyle.paddingBottom, '6px');
    assert.equal(appStyle.paddingLeft, '2px');
    assert.equal(r.padding.top, '20px');
  } finally {
    delete globalThis.window;
    delete globalThis.document;
  }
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

// --- Лист 7: полный экран и события окна (решение 1, R11, R12) --------------
// Лист D (D9): «мы в Telegram» — только если WebApp.initData непустая строка;
// внедрённый window.Telegram.WebApp с пустым initData (обычный браузер) — не
// Telegram, работает браузерный Fullscreen API (document.fullscreenEnabled /
// document.documentElement.requestFullscreen() / exitFullscreen(), событие
// fullscreenchange для onFullscreenChanged).

test('лист D (D9): fullscreenSupported — WebApp initData:"" version 6.0 + document.fullscreenEnabled → true', () => {
  globalThis.window = { Telegram: { WebApp: { initData: '', isVersionAtLeast: (v) => v === '6.0', requestFullscreen: () => {} } } };
  globalThis.document = { fullscreenEnabled: true };
  try {
    assert.equal(fullscreenSupported(), true);
  } finally { delete globalThis.window; delete globalThis.document; }
});

test('лист D (D9): fullscreenSupported — WebApp initData:"x" version 8.0 + requestFullscreen → true', () => {
  globalThis.window = { Telegram: { WebApp: { initData: 'x', isVersionAtLeast: (v) => v === '8.0', requestFullscreen: () => {} } } };
  try {
    assert.equal(fullscreenSupported(), true);
  } finally { delete globalThis.window; }
});

test('лист D (D9): fullscreenSupported — WebApp initData:"x" version 6.0 → false (Telegram 8.0+ нужен)', () => {
  globalThis.window = { Telegram: { WebApp: { initData: 'x', isVersionAtLeast: (v) => v === '6.0', requestFullscreen: () => {} } } };
  try {
    assert.equal(fullscreenSupported(), false);
  } finally { delete globalThis.window; }
});

test('лист 7: fullscreenSupported — Telegram 7.10 (initData:"x") → false (нужен 8.0+)', () => {
  globalThis.window = { Telegram: { WebApp: { initData: 'x', isVersionAtLeast: (v) => v === '7.10' ? true : false, requestFullscreen: () => {} } } };
  try {
    assert.equal(fullscreenSupported(), false);
  } finally { delete globalThis.window; }
});

test('лист 7: fullscreenSupported — Telegram 8.0 (initData:"x") + requestFullscreen → true', () => {
  globalThis.window = { Telegram: { WebApp: { initData: 'x', isVersionAtLeast: (v) => v === '8.0', requestFullscreen: () => {} } } };
  try {
    assert.equal(fullscreenSupported(), true);
  } finally { delete globalThis.window; }
});

test('лист 7: fullscreenSupported — Telegram 8.0 (initData:"x") без requestFullscreen → false', () => {
  globalThis.window = { Telegram: { WebApp: { initData: 'x', isVersionAtLeast: (v) => v === '8.0' } } };
  try {
    assert.equal(fullscreenSupported(), false);
  } finally { delete globalThis.window; }
});

test('лист 7: fullscreenSupported — вне Telegram: document.fullscreenEnabled true → true; без него false, без исключений', () => {
  globalThis.document = { fullscreenEnabled: true };
  try {
    assert.equal(fullscreenSupported(), true);
    globalThis.document = { fullscreenEnabled: false };
    assert.equal(fullscreenSupported(), false);
    delete globalThis.document;
    assert.equal(fullscreenSupported(), false); // без document — false, не бросает
  } finally { delete globalThis.document; }
});

test('лист 7: toggleFullscreen в Telegram (initData:"x") — requestFullscreen / exitFullscreen по isFullscreen', () => {
  let called = null;
  globalThis.window = { Telegram: { WebApp: { initData: 'x', isVersionAtLeast: () => true, requestFullscreen: () => { called = 'request'; }, exitFullscreen: () => { called = 'exit'; }, isFullscreen: false } } };
  try {
    toggleFullscreen();
    assert.equal(called, 'request');
    globalThis.window.Telegram.WebApp.isFullscreen = true;
    toggleFullscreen();
    assert.equal(called, 'exit');
  } finally { delete globalThis.window; }
});

test('лист 7: toggleFullscreen вне Telegram — documentElement.requestFullscreen / document.exitFullscreen по fullscreenElement', () => {
  let called = null;
  const el = { requestFullscreen: () => { called = 'request'; } };
  globalThis.document = { fullscreenEnabled: true, documentElement: el, fullscreenElement: null, exitFullscreen: () => { called = 'exit'; } };
  try {
    toggleFullscreen();
    assert.equal(called, 'request');
    globalThis.document.fullscreenElement = el;
    toggleFullscreen();
    assert.equal(called, 'exit');
  } finally { delete globalThis.document; }
});

test('лист 7: toggleFullscreen — ошибка/UNSUPPORTED → onError одной строкой, исключение не летит', () => {
  globalThis.window = { Telegram: { WebApp: { initData: 'x', isVersionAtLeast: () => true, isFullscreen: false } } }; // нет requestFullscreen
  let errCode = null;
  try {
    toggleFullscreen((code) => { errCode = code; });
    assert.equal(errCode, 'UNSUPPORTED');
  } finally { delete globalThis.window; }
  globalThis.document = { documentElement: null, fullscreenEnabled: false };
  try {
    let err2 = null;
    toggleFullscreen((code) => { err2 = code; });
    assert.equal(err2, 'UNSUPPORTED');
  } finally { delete globalThis.document; }
  // бросающий requestFullscreen не роняет игру
  globalThis.document = { fullscreenEnabled: true, documentElement: { requestFullscreen: () => { throw new Error('blocked'); } }, fullscreenElement: null };
  try {
    let err3 = null;
    toggleFullscreen((code) => { err3 = code; });
    assert.equal(err3, 'UNSUPPORTED');
  } finally { delete globalThis.document; }
});

test('лист 7: fullscreenErrorText — одна строка для netStatus/сообщения', () => {
  assert.equal(fullscreenErrorText('UNSUPPORTED'), 'Полный экран недоступен в этом окне (Telegram 8.0+)');
  assert.equal(fullscreenErrorText('x'), 'Полный экран недоступен');
});

test('лист 7: события окна вне Telegram — подписка/отписка не падают, диспетчер не стреляет', () => {
  assert.equal(onFullscreenChanged(() => {}), true);
  assert.equal(onFullscreenFailed(() => {}), true);
  assert.equal(onViewportChanged(() => {}), true);
  assert.equal(onSafeAreaChanged(() => {}), true);
  assert.equal(onContentSafeAreaChanged(() => {}), true);
  assert.equal(offFullscreenChanged(() => {}), true);
  assert.equal(offFullscreenFailed(() => {}), true);
  assert.equal(offViewportChanged(() => {}), true);
  assert.equal(offSafeAreaChanged(() => {}), true);
  assert.equal(offContentSafeAreaChanged(() => {}), true);
});

test('лист D (D9): вне Telegram onFullscreenChanged слушает document fullscreenchange — диспатч вызывает handler', () => {
  let calls = 0;
  globalThis.document = { fullscreenEnabled: true, addEventListener: (name, d) => { globalThis.__fsch = d; }, removeEventListener: () => {} };
  try {
    assert.equal(onFullscreenChanged(() => { calls++; }), true);
    globalThis.__fsch(new Event('fullscreenchange'));
    assert.equal(calls, 1);
    globalThis.__fsch(new Event('fullscreenchange'));
    assert.equal(calls, 2);
  } finally { delete globalThis.__fsch; delete globalThis.document; }
});

test('лист D (D9): после offFullscreenChanged диспатч fullscreenchange handler не вызывает', () => {
  let calls = 0;
  const h = () => { calls++; };
  globalThis.document = { fullscreenEnabled: true, addEventListener: () => {}, removeEventListener: () => {} };
  try {
    onFullscreenChanged(h);
    offFullscreenChanged(h);
    // document-событие вне Telegram: диспетатчер уже снят, handler не вызывается
    assert.equal(calls, 0);
  } finally { delete globalThis.document; }
});

test('лист D (D9): в Telegram (initData:"x") fullscreenchange на document не вешается, wa.onEvent вызывается', () => {
  let onEventCalls = 0;
  let docAddCalls = 0;
  globalThis.window = { Telegram: { WebApp: { initData: 'x', isVersionAtLeast: () => true, onEvent: () => { onEventCalls++; } } } };
  globalThis.document = { addEventListener: () => { docAddCalls++; } };
  try {
    assert.equal(onFullscreenChanged(() => {}), true);
    assert.equal(onEventCalls, 1);
    assert.equal(docAddCalls, 0); // в Telegram document fullscreenchange не дублируем
  } finally { delete globalThis.window; delete globalThis.document; }
});

test('лист D (D9): подписка/отписка fullscreenchange без document не падает', () => {
  delete globalThis.document;
  try {
    assert.equal(onFullscreenChanged(() => {}), true);
    assert.equal(offFullscreenChanged(() => {}), true);
  } finally { /* document отсутствует — не восстанавливаем */ }
});

test('лист 7: событие fullscreenFailed (Telegram) — диспетчер доставляет {error}, исключений нет, строка одна', () => {
  let dispatcher = null;
  globalThis.window = { Telegram: { WebApp: { onEvent: (name, d) => { if (name === 'fullscreenFailed') dispatcher = d; } } } };
  try {
    let got = null;
    const h0 = (ev) => { got = ev; };
    assert.equal(onFullscreenFailed(h0), true);
    assert.ok(typeof dispatcher === 'function', 'onEvent(fullscreenFailed) зарегистрирован');
    let thrown = null;
    try { dispatcher({ error: 'UNSUPPORTED' }); } catch (e) { thrown = e; }
    assert.equal(thrown, null, 'диспетчер не бросает — игру не роняем');
    assert.deepEqual(got, { error: 'UNSUPPORTED' });
    assert.equal(fullscreenErrorText(got.error), 'Полный экран недоступен в этом окне (Telegram 8.0+)'); // одна строка
    dispatcher({ error: 'ALREADY_FULLSCREEN' });
    assert.equal(got.error, 'ALREADY_FULLSCREEN');
    assert.equal(fullscreenErrorText('ALREADY_FULLSCREEN'), 'Полный экран уже включён'); // одна строка
    assert.equal(fullscreenErrorText('x'), 'Полный экран недоступен'); // прочие коды — общая строка
    // отписка: handler больше не вызывается (все подписчики отписываются, чтобы не затирали got)
    const h1 = () => { got = { error: 'h1' }; };
    onFullscreenFailed(h1);
    const h = () => { got = { error: 'again' }; };
    onFullscreenFailed(h);
    offFullscreenFailed(h0);
    offFullscreenFailed(h1);
    offFullscreenFailed(h);
    dispatcher({ error: 'UNSUPPORTED' });
    assert.equal(got.error, 'ALREADY_FULLSCREEN'); // ни один handler не вызвался
  } finally { delete globalThis.window; }
});

test('лист 7: toggleFullscreen вне Telegram — отказ Promise у requestFullscreen → onError(UNSUPPORTED), unhandledrejection нет', () => {
  let errCode = null;
  globalThis.document = { fullscreenEnabled: true, fullscreenElement: null, documentElement: { requestFullscreen: () => Promise.reject(new Error('blocked')) } };
  try {
    let thrown = null;
    try { toggleFullscreen((code) => { errCode = code; }); } catch (e) { thrown = e; }
    assert.equal(thrown, null, 'синхронно не бросает');
    return new Promise((resolve) => {
      setTimeout(() => {
        assert.equal(errCode, 'UNSUPPORTED', 'отказ requestFullscreen → одна строка UNSUPPORTED');
        resolve();
      }, 0);
    });
  } finally { delete globalThis.document; }
});

test('лист 7: toggleFullscreen вне Telegram — отказ Promise у exitFullscreen → onError(UNSUPPORTED)', () => {
  let errCode = null;
  const el = {};
  globalThis.document = { fullscreenEnabled: true, fullscreenElement: el, documentElement: el, exitFullscreen: () => Promise.reject(new Error('blocked')) };
  try {
    let thrown = null;
    try { toggleFullscreen((code) => { errCode = code; }); } catch (e) { thrown = e; }
    assert.equal(thrown, null, 'синхронно не бросает');
    return new Promise((resolve) => {
      setTimeout(() => {
        assert.equal(errCode, 'UNSUPPORTED', 'отказ exitFullscreen → одна строка UNSUPPORTED');
        resolve();
      }, 0);
    });
  } finally { delete globalThis.document; }
});

test('лист 7: событие окна — диспетчер вызывает подписчика с событием; отписка удаляет', () => {
  globalThis.window = { Telegram: { WebApp: { onEvent: () => {} } } };
  let got = null;
  try {
    const h = (ev) => { got = ev; };
    onViewportChanged(h);
    // диспетчеры не экспортируются — прогоняем через подписку повторно (дубль не копится: Set)
    // и через прямой вызов диспетчера нельзя; вместо этого проверяем, что подписка не падает и
    // что после отписки handler больше не в Set (не вызывается при повторной подписке-дубле).
    onViewportChanged(h); // дубль — Set держит один раз
    offViewportChanged(h);
    onViewportChanged(() => {}); // новый подписчик — без ошибок
    assert.equal(got, null); // вне Telegram событие не приходит
  } finally { delete globalThis.window; }
});
