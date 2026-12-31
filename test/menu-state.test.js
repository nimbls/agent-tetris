// Тесты чистого состояния меню (src/menu-state.js). Без DOM — в node его нет.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_MENU, normalizeSettings, menuReducer, isTwoBoards, hudView, startPaused, pauseText } from '../src/menu-state.js';

test('DEFAULT_MENU — начальное состояние листа 3', () => {
  assert.deepEqual(DEFAULT_MENU, { size: 4, dim: 2, mode: 'solo', open: true });
});

test('normalizeSettings: валидные проходят как есть', () => {
  assert.deepEqual(normalizeSettings({ size: 5, dim: 3, mode: 'pvp' }), { size: 5, dim: 3, mode: 'pvp' });
  assert.deepEqual(normalizeSettings({ size: 6, dim: 2, mode: 'net' }), { size: 6, dim: 2, mode: 'net' });
  assert.deepEqual(normalizeSettings({ size: 4, dim: 2, mode: 'solo' }), { size: 4, dim: 2, mode: 'solo' });
});

test('normalizeSettings: невалидные фолбэкают на умолчания (как прежний readSettings)', () => {
  assert.deepEqual(normalizeSettings({}), { size: 4, dim: 2, mode: 'solo' });
  assert.deepEqual(normalizeSettings({ size: 7, dim: 1, mode: 'duel' }), { size: 4, dim: 2, mode: 'solo' });
  assert.deepEqual(normalizeSettings({ size: 5, dim: 3, mode: 'duel' }), { size: 5, dim: 3, mode: 'solo' });
  assert.deepEqual(normalizeSettings(undefined), { size: 4, dim: 2, mode: 'solo' });
});

test('menuReducer: без состояния/действия — умолчание, неизвестный тип не меняет состояние', () => {
  assert.deepEqual(menuReducer(undefined, { type: 'nope' }), DEFAULT_MENU);
  const st = { size: 6, dim: 3, mode: 'net', open: false };
  assert.deepEqual(menuReducer(st, { type: 'unknown' }), st);
});

test('menuReducer: open/close/toggle — иммутабельно', () => {
  const st = { size: 4, dim: 2, mode: 'solo', open: false };
  const opened = menuReducer(st, { type: 'open' });
  assert.equal(opened.open, true);
  assert.notEqual(opened, st);
  assert.deepEqual(menuReducer(st, { type: 'close' }), { ...st, open: false });
  assert.deepEqual(menuReducer(st, { type: 'toggle' }), { ...st, open: true });
  assert.deepEqual(menuReducer(opened, { type: 'toggle' }), { ...opened, open: false });
});

test('menuReducer: setSize/setDim/setMode/applySettings нормализуют значения', () => {
  let s = menuReducer(undefined, { type: 'setSize', size: 6 });
  assert.deepEqual(s, { size: 6, dim: 2, mode: 'solo', open: true });
  s = menuReducer(s, { type: 'setDim', dim: 3 });
  assert.deepEqual(s, { size: 6, dim: 3, mode: 'solo', open: true });
  s = menuReducer(s, { type: 'setMode', mode: 'pvp' });
  assert.deepEqual(s, { size: 6, dim: 3, mode: 'pvp', open: true });
  s = menuReducer(s, { type: 'applySettings', settings: { size: 4, dim: 2, mode: 'net' } });
  assert.deepEqual(s, { size: 4, dim: 2, mode: 'net', open: true });
  s = menuReducer(s, { type: 'applySettings', settings: { size: 9, mode: 'x' } });
  assert.deepEqual(s, { size: 4, dim: 2, mode: 'solo', open: true });
});

test('isTwoBoards: pvp и net показывают #wrap2, соло — нет', () => {
  assert.equal(isTwoBoards('pvp'), true);
  assert.equal(isTwoBoards('net'), true);
  assert.equal(isTwoBoards('solo'), false);
  assert.equal(isTwoBoards('duel'), false);
});

test('hudView: полоса у обоих стаканов pvp, у #wrap2 в net, у всех в узком окне', () => {
  assert.equal(hudView('solo', false), 'panel');
  assert.equal(hudView('pvp', false), 'stripe');
  assert.equal(hudView('net', false), 'panel-main-stripe2');
  assert.equal(hudView('solo', true), 'stripe');
  assert.equal(hudView('pvp', true), 'stripe');
  assert.equal(hudView('net', true), 'stripe');
});

test('startPaused: меню открыто без комнаты — игра стартует на паузе (D6)', () => {
  assert.equal(startPaused({ open: true }), true);
  assert.equal(startPaused({ open: true, room: undefined }), true);
  assert.equal(startPaused({ open: true, room: '' }), true);
});

test('startPaused: меню закрыто — игра стартует как обычно (D6)', () => {
  assert.equal(startPaused({ open: false }), false);
  assert.equal(startPaused({ open: false, room: 'abc12345' }), false);
  assert.equal(startPaused({}), false);
});

test('startPaused: вход по комнате (?room=/start_param) — сразу сетевой режим без паузы (D6)', () => {
  assert.equal(startPaused({ open: true, room: 'abc12345' }), false);
  assert.equal(startPaused({ open: true, room: 'room7' }), false);
});

test('pauseText: пауза при открытом меню — пусто, «Пауза» под меню не показывается (D10)', () => {
  assert.equal(pauseText({ paused: true, menuOpen: true }), '');
});

test('pauseText: пауза при закрытом меню — «Пауза» снова видна (D10)', () => {
  assert.equal(pauseText({ paused: true, menuOpen: false }), 'Пауза');
});

test('pauseText: без паузы — пусто, меню открыто или закрыто (D10)', () => {
  assert.equal(pauseText({ paused: false, menuOpen: false }), '');
  assert.equal(pauseText({ paused: false, menuOpen: true }), '');
  assert.equal(pauseText({ paused: true }), 'Пауза');
  assert.equal(pauseText({}), '');
});
