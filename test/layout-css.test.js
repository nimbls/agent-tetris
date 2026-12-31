// Лист A (D1, D8 часть): index.html — grid-area у #bar/#wrap1/#wrap2 и
// box-sizing: border-box у #bar. index.html читается как текст (без DOM).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, '..', 'index.html'), 'utf8');

const rule = (sel, prop) => new RegExp(`${sel}\\s*\\{[^}]*${prop}\\s*:`, 's').test(html);

test('D1: #bar имеет grid-area: bar', () => {
  assert.ok(rule('#bar', 'grid-area'), 'index.html: #bar без grid-area');
  assert.ok(/grid-area\s*:\s*bar\b/.test(html), 'index.html: #bar grid-area не bar');
});

test('D1: #wrap1 имеет grid-area: w1', () => {
  assert.ok(rule('#wrap1', 'grid-area'), 'index.html: #wrap1 без grid-area');
  assert.ok(/grid-area\s*:\s*w1\b/.test(html), 'index.html: #wrap1 grid-area не w1');
});

test('D1: #wrap2 имеет grid-area: w2', () => {
  assert.ok(rule('#wrap2', 'grid-area'), 'index.html: #wrap2 без grid-area');
  assert.ok(/grid-area\s*:\s*w2\b/.test(html), 'index.html: #wrap2 grid-area не w2');
});

test('D1: #app[data-mode="solo"] — одна колонка 1fr (w1 на всю ширину)', () => {
  assert.ok(/#app\[data-mode="solo"\]\s*\{[^}]*grid-template\s*:/.test(html), 'index.html: #app[data-mode="solo"] без grid-template');
  assert.ok(/grid-template\s*:[^;]*\/\s*1fr\b/.test(html), 'index.html: solo-колонки не 1fr');
});

test('D4: в @media (max-width:599px),(max-aspect-ratio:3/4) подпись «Следующая фигура:» и .keys скрыты, HUD nowrap', () => {
  // «в том же @media» — блок с правилом .wrap { grid-template: "hud" ... } (лист 3, узкое окно).
  const mediaRe = /@media\s*\(max-width:\s*599px\),\s*\(max-aspect-ratio:\s*3\/4\)\s*\{/g;
  let block = null;
  let m;
  while ((m = mediaRe.exec(html)) !== null) {
    let depth = 0, end = m.index;
    for (let i = html.indexOf('{', m.index); i < html.length; i++) {
      const c = html[i];
      if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    const candidate = html.slice(m.index, end + 1);
    if (/grid-template:\s*"hud"/.test(candidate)) { block = candidate; break; }
  }
  assert.ok(block, 'index.html: @media (max-width:599px),(max-aspect-ratio:3/4) с .wrap "hud" не найден');
  assert.ok(/#hud\s*\.hint,\s*#hud2\s*\.hint\s*\{\s*display:\s*none;?\s*\}/.test(block), '@media: #hud .hint/#hud2 .hint не скрыты (подпись «Следующая фигура:» остаётся)');
  assert.ok(/\.keys\s*\{\s*display:\s*none;?\s*\}/.test(block), '@media: .keys не скрыт (блок «Клавиши» остаётся)');
  assert.ok(/flex-wrap:\s*nowrap/.test(block), '@media: HUD не flex-wrap: nowrap (строки переносятся)');
  assert.ok(/font-size:\s*11px/.test(block), '@media: HUD без мелкого шрифта');
  assert.ok(/#hud\s+canvas,\s*#hud2\s+canvas\s*\{[^}]*max-height:\s*44px/.test(block), '@media: канвас «следующая» не ограничен 44px (полоса >52px)');
});

test('D8 (часть): #bar имеет box-sizing: border-box', () => {
  assert.ok(rule('#bar', 'box-sizing'), 'index.html: #bar без box-sizing');
  assert.ok(/box-sizing\s*:\s*border-box\b/.test(html), 'index.html: #bar box-sizing не border-box');
});


// Лист A (D11, D4а, D4б, D4в, D10 часть): index.html — только CSS в <style>.
test('D11: #field1/#field2 имеют grid-area: field (полоса: поле в 1fr, не auto)', () => {
  assert.ok(/#field1,\s*#field2\s*\{\s*grid-area\s*:\s*field\s*;/.test(html), 'index.html: #field1/#field2 без grid-area: field');
  assert.ok(/#hud,\s*#hud2\s*\{\s*grid-area\s*:\s*hud\s*;/.test(html), 'index.html: #hud/#hud2 без grid-area: hud');
});

test('D11: #hud/#hud2 имеют grid-area: hud (HUD в auto, не растягивается в 1fr)', () => {
  assert.ok(/#hud,\s*#hud2\s*\{\s*grid-area\s*:\s*hud\s*;/.test(html), 'index.html: #hud/#hud2 grid-area не hud');
});

test('D4(а): вложенный .wrap внутри #hud/#hud2 без отступа и рамки (полоса не выше 52px)', () => {
  assert.ok(/#hud\s*>\s*\.wrap,\s*#hud2\s*>\s*\.wrap\s*\{\s*padding\s*:\s*0\s*;\s*border\s*:\s*0\s*;/.test(html), 'index.html: #hud > .wrap без padding:0/border:0');
  assert.ok(/#hud\s*>\s*\.wrap,\s*#hud2\s*>\s*\.wrap\s*\{[^}]*background\s*:\s*none\s*;[^}]*display\s*:\s*block/.test(html), 'index.html: #hud > .wrap без background:none/display:block');
});

test('D4(б): в ПвП подпись «Следующая фигура:», #hint2 и .keys скрыты, HUD nowrap 11px, канвас 44px', () => {
  const pvp = html.match(/\[data-mode="pvp"\]\s*#hud\s*\.hint,\s*\[data-mode="pvp"\]\s*#hud2\s*\.hint[\s\S]*?display\s*:\s*none\s*;[\s\S]*?\}/);
  assert.ok(/\[data-mode="pvp"\]\s*#hud\s*\.hint,\s*\[data-mode="pvp"\]\s*#hud2\s*\.hint,\s*\[data-mode="pvp"\]\s*#hint2,\s*\[data-mode="pvp"\]\s*\.keys\s*\{\s*display\s*:\s*none\s*;/.test(html), 'index.html: в ПвП .hint/#hint2/.keys не скрыты (HUD 192px)');
  assert.ok(/\[data-mode="pvp"\]\s*\.keys\s*\{\s*display\s*:\s*none\s*;/.test(html), 'index.html: [data-mode="pvp"] .keys без display: none');
  assert.ok(/\[data-mode="pvp"\]\s*#hud,\s*\[data-mode="pvp"\]\s*#hud2\s*\{\s*display\s*:\s*flex\s*;\s*flex-wrap\s*:\s*nowrap\s*;\s*gap\s*:\s*2px\s+14px\s*;\s*align-items\s*:\s*center\s*;\s*font-size\s*:\s*11px\s*;/.test(html), 'index.html: ПвП HUD не flex nowrap 11px');
  assert.ok(/\[data-mode="pvp"\]\s*#hud\s+canvas,\s*\[data-mode="pvp"\]\s*#hud2\s+canvas\s*\{\s*max-height\s*:\s*44px\s*;\s*width\s*:\s*auto\s*;/.test(html), 'index.html: ПвП канвас «следующая» не ограничен 44px');
});

test('D4(в): стаканы ПвП равной ширины — селектор #app[data-mode="pvp"] с grid-template-columns: 1fr 1fr', () => {
  assert.ok(/#app\[data-mode="pvp"\]\s*\{\s*grid-template-columns\s*:\s*1fr\s+1fr\s*;/.test(html), 'index.html: #app[data-mode="pvp"] без grid-template-columns: 1fr 1fr (слабее #app 1fr auto)');
  assert.ok(!(/\n\s*\[data-mode="pvp"\]\s*\{\s*grid-template-columns\s*:\s*1fr\s+1fr\s*;/.test(html)), 'index.html: остался слабый селектор [data-mode="pvp"] для колонок');
});

test('D10 (часть CSS): #menu z-index больше 10 (меню поверх #msg с «Пауза»)', () => {
  const m = html.match(/#menu\s*\{\s*z-index\s*:\s*(\d+)\s*;\s*\}/);
  assert.ok(m, 'index.html: отдельное правило #menu { z-index } не найдено');
  assert.ok(Number(m[1]) > 10, `index.html: z-index #menu = ${m[1]}, нужно > 10`);
});
