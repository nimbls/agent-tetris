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

## Проверки

```sh
npm test   # то же, что node --test
```

Тесты — `test/*.test.js` на встроенном `node:test`, без зависимостей. CI запускает `npm test` на каждый PR в `main`.

## Telegram Mini App и выкладка

Требования к Mini App, сетевому ПвП и приёмке — `docs/spec.md`, решения — `docs/decisions/`.
Выкладка — только ручным запуском workflow `deploy` (`worker` — Cloudflare Worker ПвП
из `worker/`, `pages` — клиент на `https://nimbls.github.io/agent-tetris/`, `all` — оба).

Разовая настройка: Settings → Pages → Source «GitHub Actions»; секреты репозитория
`CLOUDFLARE_API_TOKEN` (токен с правом Workers Scripts: Edit) и `CLOUDFLARE_ACCOUNT_ID`. Выкладываются только запуски с `main`.
