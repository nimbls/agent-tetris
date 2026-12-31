// Точка входа (index.html, type=module). Меню, настройки, клавиатура,
// игровой цикл requestAnimationFrame + Game.tick(dt) / Versus.tick(dt),
// отрисовка render2d / render3d. Без зависимостей. Запуск: http-сервер
// (см. README) — file:// в части браузеров блокирует ES-модули и localStorage.

import { Game } from './game.js';
import { Versus } from './versus.js';
import { drawBoard, drawNext, drawHud, showMsg, CELL, drawCells, applyCanvasTheme } from './render2d.js';
import { sizeCanvas, toCanvasPoint, cssSize, cellStepPx } from './canvas.js'; // лист 5 (п.3.3, R6): HiDPI-размер и попадания в CSS-пикселях
import { drawBoard3d, drawNext3d, pieceArrows } from './render3d.js';
import { ISO_CELL } from './iso.js';
import { isHandledKey, isKeyupReset } from './keys.js';
import { bootstrapTelegram, hideBackButton, showBackButton, onBack, isTelegram, currentRoom, openInviteLink, appliedThemeVars, fullscreenSupported, toggleFullscreen, fullscreenErrorText, onFullscreenChanged, onFullscreenFailed, onViewportChanged, onSafeAreaChanged, onContentSafeAreaChanged, applySafeArea } from './telegram.js';
import { recognizeGestures } from './touch.js';
import { nextView, screenToWorld, screenAxisToWorld } from './camera.js';
import { hitTestArrows, drawGlyph, GLYPH_R } from './arrows.js';
import { getBest, refreshBest, setBest } from './records.js';
import { normalizeSettings, isTwoBoards, startPaused, pauseText } from './menu-state.js';
import { NetClient, createRoomId, rngPieceProvider, NET_ERROR_TEXT, NET_FINISH_TEXT, netFinishText } from './net.js';
import { resultText } from './result-text.js';
import { fitGlass, fitNext, nextSide, fieldSizePx } from './layout.js';

const $ = (id) => document.getElementById(id);
const boardEl = $('board'), nextEl = $('next'), ctx = boardEl.getContext('2d'), nctx = nextEl.getContext('2d');
const board2El = $('board2'), next2El = $('next2'), ctx2 = board2El.getContext('2d'), nctx2 = next2El.getContext('2d');
const field1El = $('field1'), field2El = $('field2');
const sizeSel = $('sizeSel'), dim2 = $('dim2'), dim3 = $('dim3'), modeSolo = $('modeSolo'), modePvp = $('modePvp');
const btnNew = $('btnNew'), btnPause = $('btnPause');
const elScore = $('score'), elLevel = $('level'), elLines = $('lines');
const elScore2 = $('score2'), elLevel2 = $('level2'), elLines2 = $('lines2');
const elBest = $('best'), elBest2 = $('best2');
const modeNet = $('modeNet'), netCtl = $('netCtl'), btnNetCreate = $('btnNetCreate'), btnInvite = $('btnInvite'), netStatus = $('netStatus');
const msgEl = $('msg'), msgText = $('msgText');
const wrap2 = $('wrap2'), hud2 = $('hud2'), hint1 = $('hint1'), hint2 = $('hint2');
const appEl = $('app'), menuEl = $('menu'), helpEl = $('help'), btnArrows = $('btnArrows'), btnFullscreen = $('btnFullscreen');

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
  return normalizeSettings(loadSettings());
}

function applySettingsToMenu({ size, dim, mode }) {
  sizeSel.value = String(size);
  dim2.checked = dim === 2;
  dim3.checked = dim === 3;
  modeSolo.checked = mode === 'solo';
  modePvp.checked = mode === 'pvp';
  modeNet.checked = mode === 'net';
}

function menuSettings() {
  return {
    size: Number(sizeSel.value),
    dim: dim3.checked ? 3 : 2,
    mode: modePvp.checked ? 'pvp' : (modeNet.checked ? 'net' : 'solo'),
  };
}

// Тексты подсказок с раскладками (соло — как было; pvp — две раскладки).
function hintText(dim, mode) {
  if (mode === 'net') return 'ПвП по сети: фигуры общие от seed комнаты. Стрелки — сдвиг/мягкое падение/сброс · Q/A W/S E/D — повороты экранных осей (3D) · Z/C — вид · P — пауза · R — заново от того же seed.';
  if (mode === 'pvp') {
    if (dim === 3) {
      return 'P1: <b>WASD</b> — экранные влево/вправо/мягкое падение/сброс · <b>R/F</b> — поворот экранной оси z · <b>T/G</b> — экранной оси x · <b>Z/C</b> — вид камеры · <b>Shift</b> — мягкое падение · <b>Пробел</b> — сброс · P2: <b>←/→</b> — экранные влево/вправо · <b>↑/↓</b> — к себе/от себя · <b>numpad 8/2</b> и <b>, / .</b> — поворот y · <b>PageUp/9 / PageDown/3</b> и <b>/</b> — поворот экранной оси x · <b>numpad 0</b> — мягкое падение · <b>Enter</b> — рестарт · <b>P</b> — пауза';
    }
    return 'P1: <b>WASD</b> — влево/вправо/мягкое падение/сброс · <b>R/F</b> — поворот · P2: <b>←/→</b> — влево/вправо · <b>↓</b> — мягкое падение · <b>↑</b> — сброс · <b>numpad 7/1</b> и <b>, / .</b> — поворот · <b>Enter</b> — рестарт · <b>P</b> — пауза';
  }
  if (dim === 3) return '3D: <b>←/→</b> по экрану влево/вправо · <b>↑/↓</b> к себе/от себя · <b>Q/A, W/S, E/D</b> — повороты вокруг экранных осей (влево-вправо / вертикаль / к себе-от себя) · <b>Z</b> — вид против часовой · <b>C</b> — по часовой · <b>Shift</b> — мягкое падение · <b>Пробел</b> — сброс · <b>P</b> — пауза · <b>R</b> — рестарт';
  return '2D: <b>стрелки</b> — сдвиг/мягкое падение · <b>Up / X</b> — поворот · <b>Пробел</b> — сброс · <b>P</b> — пауза · <b>R</b> — рестарт';
}

let game = null;   // Game (соло) или Versus (pvp)
let last = 0;
let raf = 0;
let msgTimer = 0;
let mode = 'solo';
let view = 0;      // вид камеры 3D: 0…3, шаг 90° вокруг вертикали (Z/C)
// Лист 3: раскладка экранных стрелок у текущей фигуры (для клика/тапа по
// стрелке — hit-тест в экранных координатах канваса) и подсветка при нажатии
// клавиши (Q/A — x, W/S — y, E/D — z). Раскладка экранная: вид не участвует.
let arrowLayout = null;   // соло / board (player 1 в pvp)
let arrowLayout2 = null;  // board2 (player 2 в pvp)
// Лист 2 (п.3.6, R2): видимость стрелок поворота. На таче скрыты по умолчанию
// (экранные кнопки), на ПК — видны. Переключает H (onKey) и #btnArrows (лист 3)
// через toggleArrows(); render при скрытых не рисует и держит arrowLayout = null.
let arrowsVisible = !(window.matchMedia && window.matchMedia('(pointer:coarse)').matches);
let pressedArrow = null;  // {axis, dir} — подсветка стрелки на рендере
let fitCell = null;       // клетка, вписанная в вьюпорт поля 1 (src/layout.js: fitGlass)
let fitCell2 = null;      // клетка поля 2 (pvp: второй стакан; net: стакан соперника в #field2)
let nextCell = null;      // клетка окна «следующая» #next (src/layout.js: fitNext)
let nextCell2 = null;     // клетка окна «следующая» #next2 (поле 2 / соперник)
let recordAnnounced = false; // соло: рекорд для текущих dim/size уже проверен в конце игры (setBest вызывается один раз, не каждый кадр)
// Лист 7: сетевой ПвП — клиент комнаты, снимок соперника, флаги матча.
let net = null;        // NetClient текущей комнаты (null вне сетевого режима)
let netFinishKind = null; // 'win'|'lose'|'over'|'room_full'|… — причина финала (src/net.js: netFinishText), close/error не затирают её
let netActive = false; // идёт сетевой матч (после start от Worker'а)
let netSentOver = false; // over уже отправлен сопернику
let opponent = null;   // последний снимок соперника {grid,score,lines}

// Экранное направление → мировой сдвиг (камера не трогает состояние игры:
// вид влияет только на пересчёт управления). dir: left/right/in/out.
function camShift(g, dir) {
  if (!g || g.over || g.paused) return false;
  const w = screenToWorld(dir, view);
  return g.move(w.dx, 0, w.dz);
}

// Экранная ось поворота → мировая ось и знак (Q/A — «влево-вправо»,
// E/D — «к себе-от себя», W/S — вертикаль, не меняется никогда).
function camTurn(g, axis, dir) {
  if (!g || g.over || g.paused) return false;
  if (axis === 'y') return g.rotate3('y', dir);
  const w = screenAxisToWorld(axis, view);
  return g.rotate3(w.axis, w.sign * dir);
}

// --- Telegram-обвязка и тач (лист 1) ---------------------------------------

// BackButton: во время игры (соло И локальный ПвП) — пауза и выход в меню;
// в меню скрыт. Явное решение для ПвП: кнопка видна, первый клик ставит
// оба стакана на паузу (Versus.pause), второй — выход в меню.
// Лист E (D8): кнопка паузы — глиф ⏸/▶ в одну строку на узкой #bar (390 px),
// подсказка в title вместо текста «Пауза (P)»/«Продолжить (P)» (кнопка в две строки).
function setPauseGlyph(btn, paused) {
  if (!btn) return;
  btn.textContent = paused ? '▶' : '⏸';
  btn.title = paused ? 'Продолжить (P)' : 'Пауза (P)';
}

function backToMenu() {
  if (!game) return;
  game = null;
  wrap2.style.display = 'none';
  hud2.style.display = 'none';
  if (appEl) appEl.dataset.mode = 'solo';      // лист 3: #app[data-mode] рядом со скрытием wrap2
  showMsg(msgEl, msgText, '');
  setPauseGlyph(btnPause, false);
  hideBackButton();
  render();
}

function setupBackButton() {
  if (!isTelegram()) { hideBackButton(); return; }
  if (game) {
    showBackButton();
    onBack(() => {
      if (!game) return;
      const paused = game.paused || (game.players && game.players[0].paused);
      if (paused) { backToMenu(); return; }
      // Пауза через общий путь (Game.pause / Versus.pause — оба стакана в ПвП).
      const p = game.pause ? game.pause() : (game.players ? game.players[0].pause() : false);
      setPauseGlyph(btnPause, p);
      showMsg(msgEl, msgText, pauseText({ paused: p, menuOpen: menuEl ? menuEl.classList.contains('open') : false }));
    });
  } else {
    hideBackButton();
  }
}

// Лист 4 (п.3.1, п.3.2, R1/R3/R5/R7): вписать стакан в доступное поле.
// Размер канваса задаёт ТОЛЬКО applyFit (буфер = CSS-размер 1:1, R5);
// render() только рисует (fitBoardCanvas*/fitBoardCanvas3d из render убраны).
// availW/availH — clientWidth/clientHeight элемента .field (#field1/#field2),
// их читает ResizeObserver на каждом поле (ниже). Модель высот (шапка/HUD/
// кнопки) удалена — поле уже измерено браузером, layout.js считает чистую
// клетку по размеру поля. Окно «следующая»: квадратный канвас, сторона —
// ширина панели минус поля (ПК) или 44–48 px (полоса); клетка fitNext так,
// чтобы фигура размера 6 помещалась (п.3.2).
function applyFit() {
  if (!game) return;
  const dpr = Math.min(globalThis.devicePixelRatio || 1, 2); // лист 5 (п.3.3, R6): буфер = CSS×dpr, dpr ≤ 2
  const b = game.board || (game.players && game.players[0] && game.players[0].board);
  if (!b) return;
  const dim = game.dim === 3 ? 3 : 2;
  const view0 = dim === 3 ? view : 0;
  const fieldSize = (el) => {
    // Лист C (D3): элемент поля есть — его clientWidth/clientHeight как есть,
    // даже 0 (360×0 не превращается в окно 360×640); фолбэк на окно — только
    // когда элемента нет (окружение без DOM). fitGlass при 0 не падает.
    return fieldSizePx({
      clientW: el ? el.clientWidth : 0,
      clientH: el ? el.clientHeight : 0,
      elExists: Boolean(el),
      fallbackW: window.innerWidth || document.documentElement.clientWidth || 390,
      fallbackH: window.innerHeight || document.documentElement.clientHeight || 844,
    });
  };
  const f1 = fitGlass({ dim, availW: fieldSize(field1El).w, availH: fieldSize(field1El).h, cols: b.w, rows: b.h, d: b.d || 1, view: view0 });
  // поле 2: локальный ПвП — свой fitGlass на #field2; сетевой — стакан соперника в #field2 тем же fitGlass.
  const b2 = (game.players && game.players[1] && game.players[1].board) || b;
  const f2 = fitGlass({ dim, availW: fieldSize(field2El).w, availH: fieldSize(field2El).h, cols: b2.w, rows: b2.h, d: b2.d || 1, view: view0 });
  fitCell = f1.cell;
  fitCell2 = f2.cell;
  const set = (el, f) => {
    if (!el) return;
    sizeCanvas(el, f.canvasW, f.canvasH, dpr); // лист 5: единственный источник размера канваса (буфер CSS×dpr, стиль CSS px, setTransform(dpr…))
  };
  set(boardEl, f1);
  set(board2El, f2);
  // окно «следующая»: сторона канваса — ширина панели (hud.clientWidth − поля 16)
  // или 44–48 px в полосе (узкое/pvp/net-узкое); клетка — fitNext (фигура 6).
  // Лист C (D2): «панель» определяется раскладкой, а не шириной HUD — иначе
  // полоса над полем шириной 386 px (окно 420) считалась панелью, канвас
  // раздувался на всю ширину HUD, съедал высоту поля и делал стаканы ПвП неравными.
  const hudPanel = (hudEl, wrapEl) => {
    if (!hudEl) return false;
    let areas = '';
    if (wrapEl) { try { areas = getComputedStyle(wrapEl).gridTemplateAreas || ''; } catch (e) { areas = ''; } }
    if (areas) return areas.includes('"field hud"'); // .wrap в две колонки: ПК, соло
    return hudEl.clientHeight > hudEl.clientWidth; // фолбэк без computed: колонка выше, чем шире
  };
  const hudNextSide = (hudEl, wrapEl) => {
    if (!hudEl) return 120;
    const cw = hudEl.clientWidth || 120;
    return nextSide(cw, hudPanel(hudEl, wrapEl)); // панель: ширина − 16; полоса: 44–48
  };
  const s1 = hudNextSide(hud2 && hud2.style.display !== 'none' ? hud2 : document.getElementById('hud'), hud2 && hud2.style.display !== 'none' ? wrap2 : document.getElementById('wrap1'));
  const s2 = hudNextSide(hud2, wrap2);
  const n1 = fitNext(s1, 6, dim);
  const n2 = fitNext(s2, 6, dim);
  nextCell = n1.cell;
  nextCell2 = n2.cell;
  const setNext = (el, n, side) => {
    if (!el) return;
    sizeCanvas(el, side, side, dpr); // лист 5: окно «следующая» — квадратный канвас через sizeCanvas (буфер CSS×dpr)
  };
  setNext(nextEl, n1, s1);
  setNext(next2El, n2, s2);
}

// Лист 5 (п.3.3, R6): шаг «клетка» для жестов — вписанная клетка applyFit
// (CSS-пиксели), а не CELL исходного рендера. НЕ зависит от dpr: буфер =
// CSS×dpr, и старое w·fitCell/cw при dpr=2 давало бы fitCell/2 — жесты
// промахивались бы (toCanvasPoint и попадания — тоже без деления на
// canvas.width/rect.width). Прямое rect.width/cols тоже не годится: оно
// завышает шаг на padding канваса (2*PAD) — при свайпе на 3 клетки (75 px)
// floor(75/26.8)=2 команды вместо 3. Источник — cellStepPx (src/canvas.js);
// фолбэк до первого applyFit — CELL (прежний дефолт).
function boardCellPx() {
  return cellStepPx({ fitCell });
}

// Тач-жесты на стакане: последовательность pointerdown/pointermove/pointerup
// → команды игры (rotate/left/right/soft/hard). Экранные кнопки — те же команды.
function wireTouch() {
  const board = boardEl;
  if (!board || typeof board.addEventListener !== 'function') return;
  let seq = [];
  const push = (ev) => {
    if (!ev) return;
    const t = ev.timeStamp || (typeof performance !== 'undefined' ? performance.now() : Date.now());
    seq.push({ x: ev.clientX, y: ev.clientY, t, type: ev.type });
    if (ev.type === 'pointerup' || ev.type === 'pointercancel') {
      const cmds = recognizeGestures(seq, { cellPx: boardCellPx() });
      for (const cmd of cmds) applyTouchCmd(cmd);
      seq = [];
    }
  };
  board.addEventListener('pointerdown', push, { passive: true });
  board.addEventListener('pointermove', push, { passive: true });
  board.addEventListener('pointerup', push, { passive: true });
  board.addEventListener('pointercancel', push, { passive: true });

  // Лист 3: клик/тап по экранной стрелке поворота на 3D-канвасе → поворот
  // фигуры. Координаты приводятся к пикселям канваса (CSS может сжимать его
  // на узких экранах — как boardCellPx для жестов). Ось и знак — из camera.js
  // (screenAxisToWorld): стрелка отдаёт экранную ось и dir, камера пересчитывает.
  function arrowClick(ev, el, layout) {
    if (!layout || !arrowsVisible || !game) return; // лист 2: попадание только при видимых стрелках
    let g = game;
    if (mode === 'pvp' && typeof game.game === 'function') g = game.game(el === board2El ? 2 : 1);
    if (!g || g.dim !== 3 || g.over || g.paused) return;
    const r = el.getBoundingClientRect();
    if (!r.width) return;
    // Лист 5 (п.3.3, R6): попадание в CSS-пикселях — toCanvasPoint, БЕЗ
    // деления на canvas.width / rect.width (sx/sy при dpr=2 умножали бы
    // координаты попадания на 2 и стрелки не нажимались бы на HiDPI).
    const pt = toCanvasPoint(ev, el);
    const hit = hitTestArrows(pt, layout);
    if (!hit) return;
    camTurn(g, hit.axis, hit.dir);
    render();
  }
  boardEl.addEventListener('click', (ev) => arrowClick(ev, boardEl, arrowLayout));
  if (board2El) board2El.addEventListener('click', (ev) => arrowClick(ev, board2El, arrowLayout2));

  const btns = $('touchBtns');
  if (btns) {
    btns.addEventListener('click', (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest('button.t-btn') : null;
      const cmd = btn && btn.dataset && btn.dataset.cmd;
      if (cmd) applyTouchCmd(cmd);
    });
  }
  // Кнопка ☰ (меню): открывает оверлей #menu (настройки + «Играть») и ставит паузу.
  // Настройки больше не живут в шапке (R4) — #controls внутри #menu. Видимость
  // самой ☰ — только CSS (см. index.html): видна всегда. Inline-стилей нет.
  const btnMenu = $('btnMenu');
  if (btnMenu) {
    btnMenu.addEventListener('click', () => {
      if (!menuEl) return;
      const opening = !menuEl.classList.contains('open');
      menuEl.classList.toggle('open');
      if (opening && game && !game.paused) togglePause(); // ☰ открывает меню и ставит паузу
    });
  }
  if (menuEl) {
    menuEl.addEventListener('click', (ev) => { // × внутри меню закрывает оверлей
      if (ev.target && ev.target.classList.contains('close')) menuEl.classList.remove('open');
    });
  }
}

// Лист 3: мобильные кнопки-стрелки поворота — тот же рисунок, что на 3D-рендере
// (src/arrows.js: drawGlyph рисует ту же геометрию arrowShape с off=0).
function paintGlyphs() {
  const btns = $('touchBtns');
  if (!btns) return;
  for (const btn of btns.querySelectorAll('button[data-cmd^="rot:"]')) {
    const m = /^rot:([xyz]):(-1|1)$/.exec(btn.dataset.cmd || '');
    const cv = btn.querySelector('canvas.t-ico');
    if (!m || !cv) continue;
    const c = cv.getContext('2d');
    c.clearRect(0, 0, cv.width, cv.height);
    c.strokeStyle = '#93a7bd';
    c.fillStyle = '#93a7bd';
    c.lineWidth = 2;
    drawGlyph(c, m[1], Number(m[2]), 12, 12, GLYPH_R);
  }
}

// Лист 3: состав тач-кнопок зависит от размерности (CSS: [data-dim]).
function syncTouchDim() {
  const btns = $('touchBtns');
  if (btns && game) btns.dataset.dim = String(game.dim === 3 ? 3 : 2);
  if (appEl && game) appEl.dataset.dim = String(game.dim === 3 ? 3 : 2); // лист 3: #btnArrows видна только в 3D
}

function applyTouchCmd(cmd) {
  if (!game) return;
  if (cmd === 'pause') { togglePause(); return; }
  if (mode === 'pvp') return; // локальный ПвП — только клавиатура (ПК)
  const g = game;
  if (g.over || g.paused) return;
  // Лист 3: мобильные кнопки-стрелки поворота — экранная ось и dir, мировая
  // ось и знак — из camera.js (тот же путь, что клавиши Q/A W/S E/D).
  if (cmd.startsWith('rot:')) {
    const m = /^rot:([xyz]):(-1|1)$/.exec(cmd);
    if (m) camTurn(g, m[1], Number(m[2]));
    return;
  }
  if (cmd === 'in' || cmd === 'out') { camShift(g, cmd); return; }
  if (cmd.startsWith('cam:')) {
    const d = Number(cmd.slice(4));
    if (d === 1 || d === -1) { view = nextView(view, d); render(); }
    return;
  }
  if (cmd === 'rotate') g.rotate();
  else if (cmd === 'left') (g.dim === 3 ? camShift(g, 'left') : g.moveLeft());
  else if (cmd === 'right') (g.dim === 3 ? camShift(g, 'right') : g.moveRight());
  else if (cmd === 'soft') g.softDrop();
  else if (cmd === 'hard') g.hardDrop();
}

function netCleanup() {
  if (net) { try { net.disconnect(); } catch (e) { /* ignore */ } net = null; }
  netActive = false;
  netSentOver = false;
  netFinishKind = null;
  opponent = null;
  if (netStatus) netStatus.textContent = '';
}

// Снимок своего стакана для state: массив занятых клеток [x,y,z] (протокол листа 6).
function gridSnapshot(g) {
  if (!g || !g.board) return [];
  return [...g.board.cells].map((k) => k.split(',').map(Number));
}

function netSetStatus(t) { if (netStatus) netStatus.textContent = t; }
function netShow(t) { showMsg(msgEl, msgText, t); }

// Обработчики входящих сообщений комнаты (маршрутизация в NetClient.onMessage).
const netHandlers = {
  open: () => netSetStatus('Соединение с комнатой открыто, ждём соперника…'),
  joined: (msg) => netSetStatus(`В комнате (игрок ${(msg.you ?? 0) + 1}), ждём соперника…`),
  start: (msg) => beginNetGame(msg.seed),
  opponent: (msg) => { opponent = { grid: msg.grid ?? [], score: msg.score ?? 0, lines: msg.lines ?? 0 }; render(); },
  garbage: (msg) => { if (game && typeof game.queueGarbage === 'function') game.queueGarbage(msg.n ?? 0); },
  result: (msg) => {
    netActive = false;
    if (game) game.over = true;
    const you = net ? net.you : null;
    const win = you !== null && msg.winner !== undefined && msg.winner === you;
    netFinishKind = win ? 'win' : 'lose'; // результат не затирается последующей перерисовкой/close
    netShow(resultText({ mode: 'net', outcome: netFinishKind }));
    netSetStatus('');
  },
  error: (msg) => {
    if (netFinishKind !== 'win' && netFinishKind !== 'lose') netFinishKind = msg.reason || 'bad_message';
    const t = resultText({ mode: 'net', outcome: netFinishKind });
    netShow(t);
    netSetStatus(t);
  },
  close: () => {
    netActive = false;
    if (game) game.over = true;
    if (!netFinishKind) { // close не перебивает явную причину (result или error room_full — D9)
      netFinishKind = 'close';
      netShow(resultText({ mode: 'net', outcome: 'close' }));
    }
    netSetStatus('Соединение с комнатой разорвано.');
  },
};

// Начало матча: общий поток фигур от seed (src/rng.js), свой Game, хуки фиксации.
function beginNetGame(seed) {
  if (!net) return;
  const s = menuSettings();
  const dim = net.matchDim ?? s.dim;
  const size = net.matchSize ?? s.size;
  const w = dim === 3 ? 6 : 10, h = dim === 3 ? 12 : 20, d = dim === 3 ? DEPTH_3D : 1;
  game = new Game({ size, dim, width: w, height: h, depth: d, gravityMs: 750,
    nextProvider: rngPieceProvider(seed, size, dim),
    onLock: () => { if (net && net.connected && !net.ended) net.sendState(gridSnapshot(game), game.score, game.lines, true, last); },
    onClear: (cleared) => { if (net && net.connected && !net.ended && cleared >= 2) net.sendCleared(cleared); } });
  netActive = true;
  netSentOver = false;
  opponent = null;
  if (appEl) appEl.dataset.mode = 'net';
  if (net) net.stateProvider = () => ({ grid: gridSnapshot(game), score: game ? game.score : 0, lines: game ? game.lines : 0 });
  wrap2.style.display = '';
  hud2.style.display = '';
  wrap2.classList.add('net');
  netSetStatus('Игра началась: фигуры общие от seed комнаты.');
  hint1.innerHTML = hintText(dim, 'net');
  hint2.innerHTML = 'Ожидание соперника…';
  showMsg(msgEl, msgText, '');
  setPauseGlyph(btnPause, false);
  setupBackButton();
  render();
}

// Подключение к комнате: вход по start_param/?room= или создание новой (8 символов).
function netStart() {
  netCleanup();
  const roomId = currentRoom() || createRoomId();
  if (!modeNet.checked) { mode = 'net'; modeNet.checked = true; saveSettings(menuSettings()); }
  if (appEl) appEl.dataset.mode = 'net';
  wrap2.style.display = '';
  hud2.style.display = '';
  wrap2.classList.add('net');
  netSetStatus(`Подключение к комнате ${roomId}…`);
  showMsg(msgEl, msgText, '');
  net = new NetClient({ roomId, name: isTelegram() ? 'telegram' : 'browser', size: menuSettings().size, dim: menuSettings().dim, handlers: netHandlers });
  const connected = net.connect();
  if (!connected) {
    netShow(NET_FINISH_TEXT.socket_error || 'Сетевая ошибка — не удалось подключиться к комнате.');
    netSetStatus('Не удалось подключиться к комнате.');
  }
  if (btnInvite) btnInvite.disabled = false;
  render();
}

// «Позвать друга»: в Telegram — openTelegramLink(share/url), вне — копирование ссылки.
function netInvite() {
  const roomId = net && net.roomId;
  if (!roomId) { netShow('Сначала создайте комнату или войдите в неё.'); return; }
  const ok = openInviteLink(roomId);
  netSetStatus(ok ? 'Приглашение открыто (или ссылка скопирована).' : 'Не удалось открыть приглашение — скопируйте ссылку комнаты вручную.');
}

function newGame() {
  netCleanup();
  wrap2.classList.remove('net');
  const s = menuSettings();
  saveSettings(s);
  mode = s.mode;
  if (appEl) appEl.dataset.mode = mode;           // лист 3: #app[data-mode] рядом с показом/скрытием wrap2
  recordAnnounced = false;                       // новая игра — рекорд проверяем заново в конце
  refreshBest(s.dim, s.size);                    // подтянуть рекорд из хранилища в кэш (ошибки глушатся)
  if (s.mode === 'net' || currentRoom()) { netStart(); return; }
  const w = s.dim === 3 ? 6 : 10, h = s.dim === 3 ? 12 : 20, d = s.dim === 3 ? DEPTH_3D : 1;
  game = s.mode === 'pvp'
    ? new Versus({ size: s.size, dim: s.dim, width: w, height: h, depth: d, gravityMs: 750 })
    : new Game({ size: s.size, dim: s.dim, width: w, height: h, depth: d, gravityMs: 750 });
  const two = isTwoBoards(mode);                 // лист 3: pvp/net — два стакана, соло — один
  wrap2.style.display = two ? '' : 'none';
  hud2.style.display = two ? '' : 'none';
  hint1.innerHTML = hintText(s.dim, s.mode);
  hint2.innerHTML = s.mode === 'pvp' ? 'Игрок 2: ' + (s.dim === 3
    ? '←/→ — x · ↑/↓ — глубина · numpad 8/2 и , / . — поворот y · numpad 7/1 и / — поворот x · numpad 0 — мягкое падение · Пробел — сброс'
    : '←/→ — влево/вправо · ↓ — мягкое падение · ↑ — сброс · numpad 7/1 и , / . — поворот') : '';
  showMsg(msgEl, msgText, '');
  setPauseGlyph(btnPause, false);
  paintGlyphs();      // лист 3: глифы поворота в мобильных кнопках (тот же рисунок)
  syncTouchDim();     // лист 3: состав кнопок 2D/3D
  setupBackButton(); // BackButton: в игре — пауза/выход в меню, в меню скрыт
  applyFit();         // D4: вписать стакан в вьюпорт (атрибуты + CSS 1:1)
  render();
}

function render() {
  if (!game) return;
  if (mode === 'pvp') {
    const g1 = game.game(1), g2 = game.game(2);
    if (g1.dim === 3) {
      const layout1 = arrowsVisible ? pieceArrows(g1.board, g1.piece, { view, cell: fitCell || ISO_CELL, w: cssSize(boardEl).w, h: cssSize(boardEl).h }) : null;
      const layout2 = arrowsVisible ? pieceArrows(g2.board, g2.piece, { view, cell: fitCell2 || ISO_CELL, w: cssSize(board2El).w, h: cssSize(board2El).h }) : null;
      arrowLayout = layout1;
      arrowLayout2 = layout2;
      drawBoard3d(ctx, g1.board, g1.piece, { view, cell: fitCell || ISO_CELL, arrowLayout: layout1, arrowsVisible, arrows: { highlight: pressedArrow } });
      drawBoard3d(ctx2, g2.board, g2.piece, { view, cell: fitCell2 || ISO_CELL, arrowLayout: layout2, arrowsVisible, arrows: { highlight: pressedArrow } });
      drawNext3d(nctx, g1.next, { view, cell: nextCell || ISO_CELL });
      drawNext3d(nctx2, g2.next, { view, cell: nextCell2 || ISO_CELL });
    } else {
      arrowLayout = arrowLayout2 = null;
      drawBoard(ctx, g1.board, g1.piece, fitCell || CELL);
      drawBoard(ctx2, g2.board, g2.piece, fitCell2 || CELL);
      drawNext(nctx, g1.next, nextCell || CELL);
      drawNext(nctx2, g2.next, nextCell2 || CELL);
    }
    drawHud(elScore, elLevel, elLines, g1);
    drawHud(elScore2, elLevel2, elLines2, g2);
    if (elBest) elBest.textContent = getBest(g1.dim, g1.size) ?? '—'; // рекорд пары, показ без записи
    if (elBest2) elBest2.textContent = getBest(g1.dim, g1.size) ?? '—';
    if (game.winner !== null) showMsg(msgEl, msgText, `Победил игрок ${game.winner} (${g1.dim === 3 ? '3D' : '2D'}). Enter — заново.`);
    else if (g1.paused) showMsg(msgEl, msgText, pauseText({ paused: g1.paused, menuOpen: menuEl ? menuEl.classList.contains('open') : false }));
    else showMsg(msgEl, msgText, '');
  } else if (mode === 'net') {
    const g = game;
    if (g) {
      if (g.dim === 3) {
        const layoutNet = arrowsVisible ? pieceArrows(g.board, g.piece, { view, cell: fitCell || ISO_CELL, w: cssSize(boardEl).w, h: cssSize(boardEl).h }) : null;
        arrowLayout = layoutNet;
        drawBoard3d(ctx, g.board, g.piece, { view, cell: fitCell || ISO_CELL, arrowLayout: layoutNet, arrowsVisible, arrows: { highlight: pressedArrow } });
        drawNext3d(nctx, g.next, { view, cell: nextCell || ISO_CELL });
      } else {
        arrowLayout = null;
        drawBoard(ctx, g.board, g.piece, fitCell || CELL);
        drawNext(nctx, g.next, nextCell || CELL);
      }
      drawHud(elScore, elLevel, elLines, g);
      if (elBest) elBest.textContent = getBest(g.dim, g.size) ?? '—';
      // стакан соперника вписан в #field2 тем же fitGlass (applyFit: fitCell2 по
      // clientWidth/clientHeight #field2); масштаб 0.55 и drawCells(…, CELL, …)
      // заменены на рисование вписанной клеткой (лист 4, п.3.1/R3).
      const c2 = cssSize(board2El); // лист 5: очистка в CSS-пикселях, не по буферу (board2El.width при dpr=2 — 2×CSS)
      ctx2.clearRect(0, 0, c2.w, c2.h);
      if (opponent && opponent.grid && opponent.grid.length) {
        drawCells(ctx2, opponent.grid, fitCell2 || CELL, '#c96');
      }
      if (elScore2) elScore2.textContent = opponent ? opponent.score : '—';
      if (elLines2) elLines2.textContent = opponent ? opponent.lines : '—';
      if (elLevel2) elLevel2.textContent = opponent ? String(1 + Math.floor((opponent.lines || 0) / 10)) : '—';
      if (elBest2) elBest2.textContent = '—';
      hint2.textContent = opponent ? `Соперник · счёт ${opponent.score} · линии ${opponent.lines}` : 'Ожидание соперника…';
      if (g.gameOver) showMsg(msgEl, msgText, resultText({ mode: 'net', outcome: netFinishKind }));
    }
  } else {
    const g = game;
    if (g.dim === 3) {
      const layoutSolo = arrowsVisible ? pieceArrows(g.board, g.piece, { view, cell: fitCell || ISO_CELL, w: cssSize(boardEl).w, h: cssSize(boardEl).h }) : null;
      arrowLayout = layoutSolo;
      drawBoard3d(ctx, g.board, g.piece, { view, cell: fitCell || ISO_CELL, arrowLayout: layoutSolo, arrowsVisible, arrows: { highlight: pressedArrow } });
      drawNext3d(nctx, g.next, { view, cell: nextCell || ISO_CELL });
    } else {
      arrowLayout = null;
      drawBoard(ctx, g.board, g.piece, fitCell || CELL);
      drawNext(nctx, g.next, nextCell || CELL);
    }
    drawHud(elScore, elLevel, elLines, g);
    if (elBest) elBest.textContent = getBest(g.dim, g.size) ?? '—'; // рекорд пары (dim,size), без записи
    if (g.gameOver) {
      if (!recordAnnounced) {
        recordAnnounced = true; // setBest один раз при переходе в gameOver, не каждый кадр
        const isNew = setBest(g.dim, g.size, g.score); // превышение → true и запись; ошибки глушатся
        showMsg(msgEl, msgText, `Игра окончена. Счёт: ${g.score}.${isNew ? ' Новый рекорд!' : ''} R — заново.`);
      }
    } else if (g.paused) showMsg(msgEl, msgText, pauseText({ paused: g.paused, menuOpen: menuEl ? menuEl.classList.contains('open') : false }));
    else showMsg(msgEl, msgText, '');
  }
}

function frame(now) {
  const dt = Math.min(100, now - last);
  last = now;
  if (game) {
    if (mode === 'pvp') { if (game.winner === null) game.tick(dt); }
    else if (mode === 'net') {
      if (netActive && !game.over) game.tick(dt);
      if (net) net.tick(now);                       // state не чаще 5 раз/с (после фиксации — force)
      if (netActive && game.gameOver && !netSentOver) {
        netSentOver = true;                         // стакан заполнен — сообщаем сопернику один раз
        if (net && net.connected && !net.ended) net.sendOver();
      }
    } else if (!game.over) game.tick(dt);
  }
  render();
  raf = requestAnimationFrame(frame);
}

// --- Клавиатура -----------------------------------------------------------

function pvpKeys(k, g1, g2) {
  // Игрок 1 — WASD (движение), R/F (+T/G в 3D) повороты, Shift/Пробел падение.
  // Движение и повороты — экранные направления: при виде 0 совпадают с
  // мировыми (как было), при повороте камеры пересчитываются в camera.js.
  if (k === 'a' || k === 'A') return camShift(g1, 'left');
  if (k === 'd' || k === 'D') return camShift(g1, 'right');
  if (k === 's' || k === 'S') return g1.softDrop();
  if (k === 'w' || k === 'W') return g1.hardDrop();
  if (g1.dim === 3) {
    if (k === 'r' || k === 'R') { pressedArrow = { axis: 'z', dir: 1 }; camTurn(g1, 'z', 1); }
    if (k === 'f' || k === 'F') { pressedArrow = { axis: 'z', dir: -1 }; camTurn(g1, 'z', -1); }
    if (k === 't' || k === 'T') { pressedArrow = { axis: 'x', dir: 1 }; camTurn(g1, 'x', 1); }
    if (k === 'g' || k === 'G') { pressedArrow = { axis: 'x', dir: -1 }; camTurn(g1, 'x', -1); }
  } else {
    if (k === 'r' || k === 'R') return g1.rotate(undefined, 1);
    if (k === 'f' || k === 'F') return g1.rotate(undefined, -1);
  }
  if (k === 'Shift') return g1.softDrop();
  if (k === ' ' || k === 'Spacebar') return g1.hardDrop();
  // Игрок 2 — стрелки (движение), numpad и `,./` — повороты.
  if (g2.dim === 3) {
    if (k === 'ArrowLeft') return camShift(g2, 'left');
    if (k === 'ArrowRight') return camShift(g2, 'right');
    if (k === 'ArrowUp') return camShift(g2, 'in');
    if (k === 'ArrowDown') return camShift(g2, 'out');
    if (k === '0' || k === 'Insert') return g2.softDrop(); // numpad 0
  } else {
    if (k === 'ArrowLeft') return g2.moveLeft();
    if (k === 'ArrowRight') return g2.moveRight();
    if (k === 'ArrowDown') return g2.softDrop();
    if (k === 'ArrowUp') return g2.hardDrop();
  }
  if (g2.dim === 3) {
    if (k === 'q' || k === 'Q') { pressedArrow = { axis: 'z', dir: 1 }; camTurn(g2, 'z', 1); }
    if (k === 'e' || k === 'E') { pressedArrow = { axis: 'z', dir: -1 }; camTurn(g2, 'z', -1); }
    if (k === 'Home' || k === '7' || k === ',') return camTurn(g2, 'y', 1);
    if (k === 'End' || k === '1' || k === '.') return camTurn(g2, 'y', -1);
    if (k === 'PageUp' || k === '9' || k === '/') return camTurn(g2, 'x', 1);
    if (k === 'PageDown' || k === '3' || k === 'Delete') return camTurn(g2, 'x', -1);
  } else {
    if (k === 'Home' || k === '7' || k === ',') return g2.rotate(undefined, 1);
    if (k === 'End' || k === '1' || k === '.') return g2.rotate(undefined, -1);
  }
  return false;
}

function onKey(e) {
  if (!game) return;
  const k = e.key;
  const handled = isHandledKey(k);
  if (!handled) return;
  e.preventDefault();
  if (k === 'z' || k === 'Z') { view = nextView(view, -1); render(); return; } // против часовой
  if (k === 'h' || k === 'H') { toggleArrows(); return; } // лист 2 (п.3.6): показать/скрыть стрелки
  if (k === 'c' || k === 'C') { view = nextView(view, 1); render(); return; }  // по часовой
  if (mode === 'pvp') {
    if (k === 'p' || k === 'P') { const p = game.pause(); setPauseGlyph(btnPause, p); return; }
    if (k === 'Enter') { newGame(); return; }
    if (game.winner !== null) return; // после победы — только рестарт
    if (game.players[0].paused) return; // в паузе только P/Enter/R
    pvpKeys(k, game.game(1), game.game(2));
  } else {
    // Лист 7: сетевой ПвП — те же клавиши управления своим стаканом, что в соло;
    // R/Enter — заново от того же seed комнаты (поток фигур остаётся общим).
    if (mode === 'net') {
      if (k === 'p' || k === 'P') { togglePause(); return; }
      if (k === 'r' || k === 'R' || k === 'Enter') { if (net && net.seed) beginNetGame(net.seed); else netStart(); return; }
    }
    if (game.gameOver && k !== 'r' && k !== 'R' && k !== 'Enter') return;
    if (k === 'r' || k === 'R' || k === 'Enter') { newGame(); return; }
    if (k === 'p' || k === 'P') { togglePause(); return; }
    if (game.paused) return; // в паузе только P/R/Enter
    if (game.dim === 3) {
      if (k === 'ArrowLeft') camShift(game, 'left');
      else if (k === 'ArrowRight') camShift(game, 'right');
      else if (k === 'ArrowUp') camShift(game, 'in');
      else if (k === 'ArrowDown') camShift(game, 'out');
      else if (k === 'Shift') game.softDrop();
      else if (k === 'q' || k === 'Q') { pressedArrow = { axis: 'x', dir: 1 }; camTurn(game, 'x', 1); }
      else if (k === 'a' || k === 'A') { pressedArrow = { axis: 'x', dir: -1 }; camTurn(game, 'x', -1); }
      else if (k === 'w' || k === 'W') { pressedArrow = { axis: 'y', dir: 1 }; camTurn(game, 'y', 1); }
      else if (k === 's' || k === 'S') { pressedArrow = { axis: 'y', dir: -1 }; camTurn(game, 'y', -1); }
      else if (k === 'e' || k === 'E') { pressedArrow = { axis: 'z', dir: 1 }; camTurn(game, 'z', 1); }
      else if (k === 'd' || k === 'D') { pressedArrow = { axis: 'z', dir: -1 }; camTurn(game, 'z', -1); }
      else if (k === ' ' || k === 'Spacebar') game.hardDrop();
    } else {
      if (k === 'ArrowLeft') game.moveLeft();
      else if (k === 'ArrowRight') game.moveRight();
      else if (k === 'ArrowDown') game.softDrop();
      else if (k === 'ArrowUp' || k === 'x' || k === 'X') game.rotate();
      else if (k === ' ' || k === 'Spacebar') game.hardDrop();
    }
  }
}

// Лист 2 (п.3.6, R2): переключить видимость стрелок поворота (H и #btnArrows).
// Стартовое значение — от matchMedia('(pointer:coarse)') (тач: скрыты, ПК:
// видны). render() при скрытых стрелках не рисует и держит arrowLayout = null;
// попадание по стрелкам (arrowClick) работает только когда они видны.
function toggleArrows() {
  arrowsVisible = !arrowsVisible;
  render();
}

function togglePause() {
  if (!game || game.gameOver) return;
  game.pause();
  showMsg(msgEl, msgText, pauseText({ paused: game.paused, menuOpen: menuEl ? menuEl.classList.contains('open') : false }));
  setPauseGlyph(btnPause, game.paused);
}

document.addEventListener('keydown', onKey);
document.addEventListener('keyup', (e) => {
  const k = (e.key || '').toLowerCase();
  if (isKeyupReset(k)) { pressedArrow = null; render(); }
});
btnNew.addEventListener('click', () => {
  if (menuEl) menuEl.classList.remove('open');   // лист 3: «Играть» закрывает меню
  newGame();
});
btnPause.addEventListener('click', togglePause);
if (btnArrows) btnArrows.addEventListener('click', toggleArrows); // лист 3: ↻ показать/скрыть стрелки
[dim2, dim3].forEach((el) => el.addEventListener('change', () => {
  saveSettings(menuSettings()); // лист E (D6): переключатель только сохраняет настройки, игра стартует по «Играть»
}));
[modeSolo, modePvp, modeNet].forEach((el) => el.addEventListener('change', () => {
  saveSettings(menuSettings()); // лист E (D6): переключатель только сохраняет настройки, игра стартует по «Играть»
}));
btnNetCreate.addEventListener('click', netStart);
btnInvite.addEventListener('click', netInvite);
sizeSel.addEventListener('change', () => saveSettings(menuSettings()));

// Лист 4 (п.3.1, R1/R3): размер поля измеряет браузер — ResizeObserver на
// #field1/#field2 (clientWidth/clientHeight .field). window resize больше не
// слушаем: изменение раскладки (поворот, клавиатура Telegram, режим pvp/net)
// меняет размер .field, observer это ловит. Игровой цикл продолжает работать.
const fitObserver = new ResizeObserver(() => { applyFit(); render(); });
if (field1El) fitObserver.observe(field1El);
if (field2El) fitObserver.observe(field2El);
// фолбэк для окружений без ResizeObserver (не падает, applyFit сам измерит поле)

applySettingsToMenu(readSettings());
if (btnInvite) btnInvite.disabled = true;
// Лист E (D6): под открытым меню игру не запускают падающей фигурой
// (redesign.md §2 «Меню»): создать игру и сразу поставить на паузу без
// сообщения «Пауза». Вход по комнате (?room=/start_param) — как раньше,
// сразу сетевой режим без меню (currentRoom() непуст → startPaused false).
if (startPaused({ open: menuEl ? menuEl.classList.contains('open') : true, room: currentRoom() })) {
  newGame();
  if (game && !game.over && game.pause) { game.pause(); setPauseGlyph(btnPause, true); }
} else {
  newGame();
}
bootstrapTelegram();   // ready/expand/disableVerticalSwipes, тема, safe area
// Лист 7 (решение 1, R11): ⛶ полный экран — видна, только если fullscreenSupported();
// клик → toggleFullscreen; ошибку fullscreenFailed (UNSUPPORTED) — одной строкой в
// netStatus (netSetStatus), игру не роняем (toggleFullscreen ловит исключения сам).
if (btnFullscreen) {
  btnFullscreen.style.display = fullscreenSupported() ? 'inline-flex' : 'none';
  btnFullscreen.addEventListener('click', () => toggleFullscreen((code) => netSetStatus(fullscreenErrorText(code))));
}
// Лист 7 (R12): события окна Telegram → обновить отступы и пересчитать раскладку
// тем же путём, что ResizeObserver (applyFit + render). viewportChanged — пересчёт
// только при isStateStable (событие приходит с {isStateStable}).
onFullscreenChanged(() => {
  if (btnFullscreen) btnFullscreen.style.display = fullscreenSupported() ? 'inline-flex' : 'none';
  applySafeArea();
  applyFit(); render();
});
// Лист 7 (R11): в Telegram requestFullscreen не бросает, а присылает fullscreenFailed
// (error=UNSUPPORTED/ALREADY_FULLSCREEN) — одной строкой в netStatus, игру не роняем.
onFullscreenFailed((ev) => { netSetStatus(fullscreenErrorText((ev && ev.error) || 'UNSUPPORTED')); });
onViewportChanged((ev) => { if (ev && ev.isStateStable === false) return; applySafeArea(); applyFit(); render(); });
onSafeAreaChanged(() => { applySafeArea(); applyFit(); render(); });
onContentSafeAreaChanged(() => { applySafeArea(); applyFit(); render(); });
applySafeArea(); // отступы #app из --tg-safe-area-inset-* / --tg-content-safe-area-inset-* (лист 7)
applyCanvasTheme(appliedThemeVars()); // D5: канвас берёт цвета темы (--t-bg/--t-bg-secondary/--t-text), запасные — прежние
wireTouch();           // жесты на стакане + экранные кнопки + меню
setupBackButton();     // в меню BackButton скрыт
last = performance.now();
raf = requestAnimationFrame(frame);
