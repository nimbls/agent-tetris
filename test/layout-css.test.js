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
