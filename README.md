# agent-tetris

Игра на нативном JavaScript и canvas. Код пишут агенты доски задач через PR.

## Проверки

```sh
npm test   # то же, что node --test
```

Тесты — `test/*.test.js` на встроенном `node:test`, без зависимостей. CI запускает `npm test` на каждый PR в `main`.
