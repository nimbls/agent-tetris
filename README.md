# agent-tetris

Игра на нативном JavaScript и canvas. Код пишут агенты доски задач через PR.

## Запуск в браузере

`index.html` подключает `src/main.js` как ES-модуль (`type="module"`).
Двойной клик по `index.html` работает не везде: часть браузеров блокирует
ES-модули (и `localStorage`) при открытии через `file://`. Запустите любой
локальный сервер — без установки зависимостей:

```sh
# вариант 1 — python3 (есть почти везде)
python3 -m http.server 8000
# открыть http://localhost:8000

# вариант 2 — node, без зависимостей (однострочник)
node -e "require('http').createServer((q,r)=>{const u=decodeURI(q.url).split('?')[0],p=require('path').join(process.cwd(),u==='/'?'/index.html':u);require('fs').readFile(p,(e,d)=>{if(e){r.writeHead(404);r.end('not found');return;}r.writeHead(200,{'Content-Type':u.endsWith('.js')?'text/javascript':'text/html'});r.end(d);});}).listen(8000,()=>console.log('http://localhost:8000'));"
```

## Управление

2D: стрелки — сдвиг и мягкое падение, Up/X — поворот, Пробел — hard drop,
P — пауза, R — рестарт.

3D (изометрия): ←/→ — сдвиг по x, ↑/↓ — сдвиг по глубине (z),
Q/A — поворот вокруг оси x, W/S — вокруг y, E/D — вокруг z (dir ±1),
Shift — мягкое падение, Пробел — hard drop. Переключатель 2D/3D в меню
запускает игру в выбранном режиме (3D — изометрический рендер, стакан
получает глубину, очистка — полные горизонтальные слои).

Клавиша `H` — спрятать/показать стрелки поворота (видимость: `arrowsVisible`,
по умолчанию на ПК показана, на тач скрыта; то же делает кнопка ↻ в верхней
строке, видна только в 3D).

Верхняя строка `#bar` (одна строка не выше 44 px): ☰ — меню (открывает `#menu`
и ставит паузу), заголовок (на узком окне скрыт), ⏸ — пауза, ↻ — стрелки
поворота (только 3D), ⛶ — полный экран (видна, только если режим доступен:
в Telegram — `WebApp.isVersionAtLeast('8.0')` + `requestFullscreen`, вне
Telegram — `document.fullscreenEnabled`; Telegram: `isFullscreen ?
exitFullscreen() : requestFullscreen()`, вне — `document.documentElement.
requestFullscreen()`/`exitFullscreen()`; ошибку `fullscreenFailed` показывают
одной строкой в `#netStatus`, игру не роняют), ? — справка по клавишам
(открывает `#help`). Настройки больше не живут в шапке: размер, 2D/3D и режим
— в меню `#menu` (оверлей), игра стартует по «Играть» (R4).

## Проверки

```sh
npm test   # то же, что node --test
```

Тесты — `test/*.test.js` на встроенном `node:test`, без зависимостей. CI запускает `npm test` на каждый PR в `main`.

## Сетевой ПвП (лист 7)

Режим «ПвП по сети» в меню (радио `ПвП по сети`) поверх локального ПвП и соло.

- Комната: `src/net.js` — клиент WebSocket `wss://<WORKER_URL>/room/<id>` (`WORKER_URL` — `src/config.js`, Worker выкладывает оператор, `wrangler` здесь не запускается).
- Создание комнаты: id из 8 символов `[A-Za-z0-9]` (`createRoomId`, по умолчанию `Math.random`; сервер принимает шире — `[A-Za-z0-9_-]{1,64}`, это допустимый формат `startapp` в Telegram).
- Вход: `WebApp.initDataUnsafe.start_param` (Telegram) или `?room=<id>` в адресной строке (`src/telegram.js`: `currentRoom`, `roomFromInitData`, `parseSearch`) — при наличии комнаты режим переключается на сетевой автоматически.
- «Позвать друга»: в Telegram — `WebApp.openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent('https://t.me/giga_tetris_ulta_deluxe_bot/gigatetris?startapp=<id>'))`, вне Telegram — копирование ссылки (`openInviteLink`).
- Протокол — JSON с полем `type` (тот же формат, что `worker/src/room-logic.js`, лист 6): `join` → `joined`/`start`; `state` (снимок стакана, счёт, линии) не чаще 5 раз/с и сразу после фиксации фигуры (`force`); `cleared n≥2` → сопернику `garbage {n-1}`; `over`/отключение → `result {winner}`; третий в комнате → `error room_full`; битое сообщение → `error bad_message`.
- Поток фигур общий: оба клиента строят `rngPieceProvider(seed, size, dim)` из `src/rng.js` от seed комнаты — k-я выданная фигура совпадает.
- На экране: свой стакан и уменьшенный стакан соперника (`drawCells` в `src/render2d.js`, масштаб 0.55 на `#board2`), счёт обоих в HUD, мусор через `Game.queueGarbage(n)` (как в локальном ПвП), итоговый экран с победителем (`result` → «Победа!»/«Поражение»).
- Разрыв соединения = поражение отключившегося, переподключения нет (`NetClient.disconnect` закрывает транспорт, `onClose` ставит `ended`; новые `send*`/`tick` не шлют).
- Недоступный Worker: конструктор WebSocket бросает → `NetClient.connect` ловит исключение, уходит в `handlers.error`/`close`, игра не падает и показывает понятное сообщение (`NET_ERROR_TEXT`: `room_full`, `bad_message`, `socket_error`, `close`). Если глобального `WebSocket` нет — то же самое (тест подменяет глобальный конструктор классом с бросающим конструктором, `try/finally` возвращает прежнее значение).
- Чистая часть (`roomSocketUrl`, `createRoomId`, `parseMessage`, `serializeMessage`, `rngPieceProvider`, `STATE_INTERVAL_MS`, `NET_ERROR_TEXT`, `CLIENT_ROOM_ID_RE`) покрыта `test/net.test.js` с подставным транспортом, без настоящего WebSocket.

## Telegram Mini App и выкладка

Требования к Mini App, сетевому ПвП и приёмке — `docs/spec.md`, решения — `docs/decisions/`.
Выкладка — только ручным запуском workflow `deploy` (`worker` — Cloudflare Worker ПвП
из `worker/`, `pages` — клиент на `https://nimbls.github.io/agent-tetris/`, `all` — оба).

Разовая настройка: Settings → Pages → Source «GitHub Actions»; секреты репозитория
`CLOUDFLARE_API_TOKEN` (токен с правом Workers Scripts: Edit) и `CLOUDFLARE_ACCOUNT_ID`. Выкладываются только запуски с `main`.
