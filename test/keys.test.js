// Тесты src/keys.js — единственный источник правды для списка клавиш
// (лист 30, D3: Q/E в 3D). Чистые функции, без DOM, node:test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handledKeys, isHandledKey, isKeyupReset, KEYUP_RESET } from '../src/keys.js';

// Список до листа 30 (fc83089, src/main.js:595-597) — без q/Q/e/E: именно
// поэтому Q/E в 3D не работали. Регресс: все прежние клавиши остались.
const BEFORE_D3 = [
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Spacebar',
  'p', 'P', 'r', 'R', 'Enter', 'PageUp', 'PageDown', '9', '3',
  'a', 'A', 'd', 'D', 's', 'S', 'w', 'W', 'f', 'F', 't', 'T', 'g', 'G', 'Shift',
  '0', '1', '7', ',', '.', '/', 'Home', 'End', 'Insert', 'Delete', 'z', 'Z', 'c', 'C',
];

test('keys: D3 — Q и E (оба регистра) входят в список handled', () => {
  assert.equal(isHandledKey('q'), true);
  assert.equal(isHandledKey('Q'), true);
  assert.equal(isHandledKey('e'), true);
  assert.equal(isHandledKey('E'), true);
});

test('keys: регресс — все клавиши до D3 по-прежнему обрабатываются', () => {
  for (const k of BEFORE_D3) assert.equal(isHandledKey(k), true, `клавиша ${k} пропала из handled`);
  assert.equal(handledKeys().length, BEFORE_D3.length + 4); // + q Q e E
});

test('keys: не-обрабатываемые клавиши не входят в список', () => {
  for (const k of ['x', 'X', 'm', 'Escape', 'Tab', 'Backspace', 'Meta', '']) assert.equal(isHandledKey(k), false, `${k} не должен быть handled`);
});

test('keys: handledKeys — копия списка, вход не мутируется', () => {
  const copy = handledKeys();
  copy.push('bogus');
  assert.equal(handledKeys().includes('bogus'), false);
  assert.equal(handledKeys().includes('q'), true);
});

test('keys: keyup-сброс pressedArrow — Q/E/W/A/S/D/R/F/T/G', () => {
  for (const k of ['q', 'Q', 'e', 'E', 'a', 'w', 's', 'd', 'r', 'f', 't', 'g']) assert.equal(isKeyupReset(k), true, `отпускание ${k} должно сбрасывать pressedArrow`);
  assert.equal(isKeyupReset('z'), false);
  assert.equal(isKeyupReset(''), false);
  assert.deepEqual(KEYUP_RESET, ['q', 'a', 'w', 's', 'e', 'd', 'r', 'f', 't', 'g']);
});
