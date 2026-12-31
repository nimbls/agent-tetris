// Тесты src/keys.js — единственный источник правды для списка клавиш
// (лист 30, D3: Q/E в 3D). Чистые функции, без DOM, node:test.
//
// Лист 2 (п.3.6, R2): добавлены h/H — переключатель видимости стрелок
// поворота (toggleArrows в main.js; её же вызовет кнопка #btnArrows листа 3);
// отпускание H сбрасывает pressedArrow, как у остальных клавиш поворота.
// Тесты ниже, проверявшие список «до листа 2» (длина +4 от D3 и KEYUP_RESET
// из 10 имён), переписаны на список с h/H — прежние утверждения противоречили
// решению оператора (лист 2 добавляет клавишу), не удалены молча.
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
// Лист 2 (п.3.6, R2): H — показать/скрыть стрелки поворота (та же функция,
// что кнопка #btnArrows листа 3). Добавлены оба регистра.
const AFTER_D3 = [...BEFORE_D3, 'q', 'Q', 'e', 'E'];
const AFTER_SHEET2 = [...AFTER_D3, 'h', 'H'];

test('keys: D3 — Q и E (оба регистра) входят в список handled', () => {
  assert.equal(isHandledKey('q'), true);
  assert.equal(isHandledKey('Q'), true);
  assert.equal(isHandledKey('e'), true);
  assert.equal(isHandledKey('E'), true);
});

test('keys: лист 2 (п.3.6) — h и H (оба регистра) входят в список handled', () => {
  assert.equal(isHandledKey('h'), true, 'h — переключатель видимости стрелок');
  assert.equal(isHandledKey('H'), true, 'H — переключатель видимости стрелок');
});

test('keys: регресс — все клавиши до D3 и листа 2 по-прежнему обрабатываются', () => {
  for (const k of AFTER_SHEET2) assert.equal(isHandledKey(k), true, `клавиша ${k} пропала из handled`);
  // + q Q e E (лист 30, D3) + h H (лист 2, п.3.6, R2)
  assert.equal(handledKeys().length, AFTER_D3.length + 2);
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

test('keys: keyup-сброс pressedArrow — Q/E/W/A/S/D/R/F/T/G + h (лист 2)', () => {
  for (const k of ['q', 'Q', 'e', 'E', 'a', 'w', 's', 'd', 'r', 'f', 't', 'g', 'h']) assert.equal(isKeyupReset(k), true, `отпускание ${k} должно сбрасывать pressedArrow`);
  assert.equal(isKeyupReset('z'), false);
  assert.equal(isKeyupReset(''), false);
  // лист 2 (п.3.6, R2): отпускание H сбрасывает pressedArrow, как у остальных
  // клавиш поворота (в списке сброса — нижний регистр, как в onKey main.js)
  assert.deepEqual(KEYUP_RESET, [...['q', 'a', 'w', 's', 'e', 'd', 'r', 'f', 't', 'g'], 'h']);
});
