# ADR-0001: сервер ПвП — Cloudflare Worker с Durable Objects

- Статус: принят
- Дата: 2026-12-29
- Решает: оператор

## Контекст

Игра выходит как Telegram Mini App; клиент — статика на GitHub Pages. Для ПвП по сети в реальном времени нужен сервер с WebSocket по TLS (WSS): страница на HTTPS не может подключаться к `ws://`. Собственный сервер оператора (3.8 ГБ RAM) уже занят другими сервисами, держать там ещё один процесс и выставлять его наружу с сертификатом не хочется. Рекорды хранятся без сервера (Telegram CloudStorage, запасной — localStorage).

## Решение

ПвП-сервер — Cloudflare Worker `agent-tetris` (`worker/`) на бесплатном тарифе; комната матча — один Durable Object класса `Room` (адрес по `idFromName(<id комнаты>)`), соединения — WebSocket Hibernation API. Хранилище объекта — SQLite (миграция `new_sqlite_classes`): на бесплатном тарифе доступен только этот вариант. Адрес — `https://agent-tetris.belkingutalin.workers.dev`. Приглашение — ссылка `t.me/giga_tetris_ulta_deluxe_bot/gigatetris?startapp=<комната>`. Выкладка — `.github/workflows/deploy.yml` (ручной запуск, `cloudflare/wrangler-action@v4`, секреты `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`).

## Почему

- Не нужен свой сервер и сертификат: WSS на `*.workers.dev` из коробки.
- Durable Object — естественная «комната»: оба игрока попадают в один объект, состояние матча в одном месте, без внешней базы.
- Hibernation: пока игроки молчат, объект не тратит время работы.
- Бесплатный тариф (по документации Cloudflare на 29.12.2026, раздел Durable Objects → Pricing): 100 000 запросов и 13 000 ГБ·с в сутки, сброс в 00:00 UTC — с запасом для игры. Каждое WebSocket-сообщение считается запросом (не проверено точное правило учёта для Hibernation), поэтому `state` ограничен 5 в секунду.

## Последствия

- Логика комнаты пишется чистым модулем `worker/src/room-logic.js` и тестируется `node --test` без среды Workers; `worker/src/index.js` — тонкая обёртка.
- `wrangler` запускается только в CI (на сервере оператора его не ставим).
- Переход с `[[migrations]]` на новое поле `exports` (Cloudflare теперь показывает его основным) — отдельным решением: после выкладки с `exports` вернуться к `migrations` нельзя.
