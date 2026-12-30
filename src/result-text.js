// D7: выбор финального сообщения по режиму игры и исходу — одна точка правды
// для обработчиков result/error/close (src/main.js) и перерисовки render при
// gameOver в сетевом матче. Чистая функция: без DOM и побочных эффектов,
// детерминирована, вход не мутирует. Тестируется в node (test/d7-result-text.test.js).
import { NET_FINISH_TEXT } from './net.js';

// Исход: 'win' | 'loss' | 'glass-full' (стакан заполнен) | 'over' (то же, что
// glass-full, имя из словаря net.js) | null/undefined (причина ещё не пришла).
// Режим: 'net' (сетевой матч) | 'solo' (локальная игра).
export function resultText({ mode, outcome } = {}) {
  if (mode === 'net') {
    if (outcome === 'win') return NET_FINISH_TEXT.win; // «Победа!» — не меняем
    // В сетевом матче заполненный стакан у тебя — это проигрыш, а не текст
    // локальной игры («Стакан заполнен…»): явный result 'lose', 'over'/null
    // (стакан заполнен до/без прихода result) — одно и то же сообщение.
    if (outcome === 'loss' || outcome === 'glass-full' || outcome === 'over' || outcome == null) {
      return NET_FINISH_TEXT.lose;
    }
    // Прочие причины (room_full / bad_message / socket_error / close) — словарь.
    return NET_FINISH_TEXT[outcome] || NET_FINISH_TEXT.close;
  }
  // Локальная игра: прежний текст («Стакан заполнен. R — заново от того же seed.») — не меняем.
  return NET_FINISH_TEXT.over;
}
