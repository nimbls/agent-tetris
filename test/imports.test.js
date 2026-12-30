// Тест импортов src/*.js (D11): каждый именованный импорт из относительного
// модуля (`import { a, b as c } from './x.js'`) есть среди экспортов этого модуля.
// Экспорты цели берутся через import(); если модуль не загружается в node
// (например, точка входа main.js трогает DOM при загрузке и падает на первом
// же import) — разбором `export` в тексте файла. Статический разбор импортов
// тоже по тексту: import() сам по себе не даёт имён привязок до выполнения
// модуля, а упавший модуль не даёт ничего.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const srcDir = join(here, '..', 'src');

const srcFiles = readdirSync(srcDir)
  .filter((f) => f.endsWith('.js'))
  .sort()
  .map((f) => join(srcDir, f));

// --- статический разбор имён, привязанных в `import { ... } from './x.js'` ---
// ловим: `a`, `b as c` (в экспортах цели ищется исходное имя `b`), многострочные
// списки не трогаем — в src/*.js каждый список в одной строке.
function importedNames(text) {
  const out = [];
  for (const line of text.split('\n')) {
    const m = line.match(/^import\s*{([^}]*)}\s*from\s*['"](\.\/[^'"]+)['"]/);
    if (!m) continue;
    const spec = m[1];
    const mod = m[2];
    for (const part of spec.split(',')) {
      const name = part.trim().replace(/\s+as\s+.*$/, '');
      if (name) out.push([name, mod]);
    }
  }
  return out;
}

// --- экспорты модуля: import() с фолбэком на текстовый разбор export ---
const exportCache = new Map();

async function exportsOf(file) {
  if (exportCache.has(file)) return exportCache.get(file);
  let names = null;
  try {
    const mod = await import(`file://${file}`);
    names = Object.keys(mod).filter((n) => n !== 'default');
  } catch {
    names = null;
  }
  if (!names) {
    const text = readFileSync(file, 'utf8');
    names = [];
    for (const line of text.split('\n')) {
      const s = line.trimStart();
      if (!s.startsWith('export')) continue;
      // export const/let/var/function/class NAME ...
      let m = s.match(/^export\s+(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/);
      if (m) { names.push(m[1]); continue; }
      // export { a, b as c } / export { a, b as c } from './x.js'
      m = s.match(/^export\s*{([^}]*)}/);
      if (m) {
        for (const part of m[1].split(',')) {
          const trimmed = part.trim();
          const as = trimmed.match(/^([A-Za-z_$][\w$]*)\s+as\s+/);
          names.push(as ? as[1] : trimmed);
        }
        continue;
      }
    }
  }
  exportCache.set(file, names);
  return names;
}

async function collect() {
  const claims = []; // [importerFile, importedName, targetFile]
  for (const file of srcFiles) {
    const text = readFileSync(file, 'utf8');
    for (const [name, mod] of importedNames(text)) {
      const target = join(srcDir, mod.replace(/^\.\//, ''));
      claims.push([file, name, target]);
    }
  }
  return claims;
}

test('D11: каждый именованный импорт из относительного модуля есть в экспортах цели', async () => {
  const claims = await collect();
  const failures = [];
  for (const [importer, name, target] of claims) {
    const names = await exportsOf(target);
    if (!names.includes(name)) {
      failures.push(`${importer.split('/').pop()}: импорт '${name}' из '${target.split('/').pop()}' — нет среди экспортов [${names.join(', ')}]`);
    }
  }
  assert.deepEqual(failures, [], 'импорты без экспортов');
});

test('D11: сам тест видит все src/*.js и все относительные импорты (санити)', async () => {
  const claims = await collect();
  assert.ok(claims.length >= 20, `ожидалось >=20 именованных импортов, найдено ${claims.length}`);
  const targets = new Set(claims.map(([, , t]) => t));
  assert.ok(targets.size >= 10, `ожидалось >=10 модулей-целей, найдено ${targets.size}`);
});
