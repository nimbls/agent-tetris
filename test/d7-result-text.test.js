// D7: тест выбора финального сообщения (src/result-text.js). Чистая функция
// resultText({ mode, outcome }) — одна точка правды для result/error/close в
// main.js и перерисовки render при gameOver в сетевом матче.
// Критерий готовности: файл падает на origin/main (модуля нет / старый выбор
// даёт «Стакан заполнен» для net+loss) и проходит после правки; `npm test` зелёный.
import assert from 'node:assert';
import { test } from 'node:test';
import { NET_FINISH_TEXT, netFinishText } from '../src/net.js';
import { resultText } from '../src/result-text.js';

test('net + win → «Победа!» (не меняем победителя)', () => {
  assert.equal(resultText({ mode: 'net', outcome: 'win' }), NET_FINISH_TEXT.win);
  assert.ok(NET_FINISH_TEXT.win.startsWith('Победа!'));
});

test('net + loss → «Поражение», не «Стакан заполнен»', () => {
  assert.equal(resultText({ mode: 'net', outcome: 'loss' }), NET_FINISH_TEXT.lose);
  assert.ok(resultText({ mode: 'net', outcome: 'loss' }).startsWith('Поражение'));
  assert.ok(!resultText({ mode: 'net', outcome: 'loss' }).startsWith('Стакан заполнен'));
});

// Суть дефекта D7: в сетевом матче заполненный стакан у проигравшего (kind
// 'over' из словаря, или причина ещё не пришла — null) — это поражение, а не
// текст локальной игры «Стакан заполнен…» (старый путь netFinishText('over')).
test('net + glass-full / over / null (стакан заполнен до result) → «Поражение»', () => {
  for (const outcome of ['glass-full', 'over', null, undefined]) {
    assert.equal(resultText({ mode: 'net', outcome }), NET_FINISH_TEXT.lose, `outcome=${outcome}`);
    assert.ok(!resultText({ mode: 'net', outcome }).startsWith('Стакан заполнен'), `outcome=${outcome}`);
  }
});

test('solo (локальная игра) → прежний текст «Стакан заполнен…», без изменений', () => {
  for (const outcome of ['win', 'loss', 'glass-full', 'over', null, undefined]) {
    assert.equal(resultText({ mode: 'solo', outcome }), NET_FINISH_TEXT.over, `solo outcome=${outcome}`);
    assert.ok(resultText({ mode: 'solo', outcome }).startsWith('Стакан заполнен'));
  }
  // режим по умолчанию (не указан) — тоже локальный текст, не падает
  assert.equal(resultText({}), NET_FINISH_TEXT.over);
});

test('прочие net-причины (room_full/bad_message/socket_error/close) → словарь, поведение не менялось', () => {
  for (const outcome of ['room_full', 'bad_message', 'socket_error', 'close']) {
    assert.equal(resultText({ mode: 'net', outcome }), NET_FINISH_TEXT[outcome]);
  }
  assert.equal(resultText({ mode: 'net', outcome: 'no_such_kind' }), NET_FINISH_TEXT.close);
});

// Регрессия: новый выбор для net+loss НЕ равен старому выбору «over → Стакан
// заполнен» (netFinishText('over') на origin/main). Если вернуть старое
// поведение (over/null в net → over-текст), тест упадёт именно здесь.
test('регрессия: net+loss не равен старому выбору netFinishText(«over»)', () => {
  assert.notEqual(resultText({ mode: 'net', outcome: 'loss' }), netFinishText('over'));
  assert.notEqual(resultText({ mode: 'net', outcome: 'over' }), netFinishText('over'));
});

test('чистота: детерминирована, вход не мутирует, без DOM', () => {
  const input = { mode: 'net', outcome: 'loss' };
  const snapshot = JSON.parse(JSON.stringify(input));
  const a = resultText(input);
  const b = resultText(input);
  assert.equal(a, b);
  assert.deepEqual(input, snapshot); // вход не изменён
  assert.equal(typeof resultText({ mode: 'net', outcome: 'win' }), 'string');
});
