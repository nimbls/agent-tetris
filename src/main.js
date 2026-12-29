// Точка входа (index.html, type=module). Меню, настройки, клавиатура,
// игровой цикл requestAnimationFrame + Game.tick(dt), отрисовка render2d.
// Без зависимостей. Запуск: http-сервер (см. README) — file:// в части
// браузеров блокирует ES-модули и localStorage.

import { Game } from './game.js';
import { fitBoardCanvas, drawBoard, drawNext, drawHud, showMsg, modeLabel } from './render2d.js';
import { fitBoardCanvas3d, drawBoard3d, drawNext3d } from './render3d.js';

const $ = (id) => document.getElementById(id);
const boardEl = $('board'), nextEl = $('next'), ctx = boardEl.getContext('2d'), nctx = nextEl.getContext('2d');
const sizeSel = $('sizeSel'), dim2 = $('dim2'), dim3 = $('dim3'), modeSolo = $('modeSolo'), modePvp = $('modePvp');
const btnNew = $('btnNew'), btnPause = $('btnPause');
const elScore = $('score'), elLevel = $('level'), elLines = $('lines');
const msgEl = $('msg'), msgText = $('msgText');

const STORE_KEY = 'agent-tetris:settings';
const DEPTH_3D = 4;

function loadSettings() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; }
  catch (e) { return {}; } // file:// или недоступный localStorage
}
function saveSettings(s) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch (e) { /* ignore */ }
}

function readSettings() {
  const s = loadSettings();
  const size = (s.size === 5 || s.size === 6) ? s.size : 4;
  const dim = s.dim === 3 ? 3 : 2;
  const mode = s.mode === 'pvp' ? 'pvp' : 'solo';
  return { size, dim, mode };
}

function applySettingsToMenu({ size, dim, mode }) {
  sizeSel.value = String(size);
  dim2.checked = dim === 2;
  dim3.checked = dim === 3;
  modeSolo.checked = mode === 'solo';
  modePvp.checked = mode === 'pvp';
}

function menuSettings() {
  return {
    size: Number(sizeSel.value),
    dim: dim3.checked ? 3 : 2,
    mode: modePvp.checked ? 'pvp' : 'solo',
  };
}

let game = null;
let last = 0;
let raf = 0;
let msgTimer = 0;

function newGame() {
  const s = menuSettings();
  saveSettings(s);
  const w = s.dim === 3 ? 6 : 10, h = s.dim === 3 ? 12 : 20, d = s.dim === 3 ? DEPTH_3D : 1;
  game = new Game({ size: s.size, dim: s.dim, width: w, height: h, depth: d, gravityMs: 750 });
  fitBoardCanvas(boardEl, game.board);
  const label = modeLabel(s.dim, s.mode);
  if (label) { showMsg(msgEl, msgText, label); clearTimeout(msgTimer); msgTimer = setTimeout(() => showMsg(msgEl, msgText, ''), 3000); }
  else showMsg(msgEl, msgText, '');
  render();
}

function render() {
  if (!game) return;
  if (game.dim === 3) {
    fitBoardCanvas3d(boardEl, game.board);
    drawBoard3d(ctx, game.board, game.piece);
    drawNext3d(nctx, game.next);
  } else {
    fitBoardCanvas(boardEl, game.board);
    drawBoard(ctx, game.board, game.piece);
    drawNext(nctx, game.next);
  }
  drawHud(elScore, elLevel, elLines, game);
  if (game.over) showMsg(msgEl, msgText, `Игра окончена. Счёт: ${game.score}. R — заново.`);
}

function frame(now) {
  const dt = Math.min(100, now - last);
  last = now;
  if (game && !game.over) game.tick(dt);
  render();
  raf = requestAnimationFrame(frame);
}

function onKey(e) {
  if (!game) return;
  const k = e.key;
  // только соло-управление; повторы не глотаем, но дефолт (скролл) глушим
  const handled = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Spacebar', 'x', 'X', 'p', 'P', 'r', 'R', 'q', 'Q', 'a', 'A', 'w', 'W', 'e', 'E', 'd', 'D', 'Shift'].includes(k);
  if (!handled) return;
  e.preventDefault();
  if (game.over && k !== 'r' && k !== 'R') return;
  if (k === 'r' || k === 'R') { newGame(); return; }
  if (k === 'p' || k === 'P') { togglePause(); return; }
  if (game.paused) return; // в паузе только P/R
  if (game.dim === 3) {
    // 3D-управление: стрелки влево/вправо — по x, вверх/вниз — по z (глубина);
    // Q/A — ось x, W/S — ось y, E/D — ось z (dir ±1); Shift — мягкое падение.
    if (k === 'ArrowLeft') game.moveLeft();
    else if (k === 'ArrowRight') game.moveRight();
    else if (k === 'ArrowUp') game.moveIn();
    else if (k === 'ArrowDown') game.moveOut();
    else if (k === 'Shift') game.softDrop();
    else if (k === 'q' || k === 'Q') game.rotate3('x', 1);
    else if (k === 'a' || k === 'A') game.rotate3('x', -1);
    else if (k === 'w' || k === 'W') game.rotate3('y', 1);
    else if (k === 's' || k === 'S') game.rotate3('y', -1);
    else if (k === 'e' || k === 'E') game.rotate3('z', 1);
    else if (k === 'd' || k === 'D') game.rotate3('z', -1);
    else if (k === ' ' || k === 'Spacebar') game.hardDrop();
  } else {
    if (k === 'ArrowLeft') game.moveLeft();
    else if (k === 'ArrowRight') game.moveRight();
    else if (k === 'ArrowDown') game.softDrop();
    else if (k === 'ArrowUp' || k === 'x' || k === 'X') game.rotate();
    else if (k === ' ' || k === 'Spacebar') game.hardDrop();
  }
}

function togglePause() {
  if (!game || game.over) return;
  game.pause();
  showMsg(msgEl, msgText, game.paused ? 'Пауза' : '');
  btnPause.textContent = game.paused ? 'Продолжить (P)' : 'Пауза (P)';
}

document.addEventListener('keydown', onKey);
btnNew.addEventListener('click', newGame);
btnPause.addEventListener('click', togglePause);
[dim2, dim3].forEach((el) => el.addEventListener('change', () => {
  saveSettings(menuSettings());
  newGame(); // переключатель 2D↔3D сразу запускает игру в выбранном режиме
}));
[modeSolo, modePvp].forEach((el) => el.addEventListener('change', () => saveSettings(menuSettings())));
sizeSel.addEventListener('change', () => saveSettings(menuSettings()));

applySettingsToMenu(readSettings());
newGame();
last = performance.now();
raf = requestAnimationFrame(frame);