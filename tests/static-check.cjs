// Dependency-free source checks for index.html: syntax, markup and CSS structure.
// Run: node tests/static-check.cjs
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const src = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
const failures = [];
const lineOf = offset => src.slice(0, offset).split('\n').length;
const check = (ok, message) => { if (!ok) failures.push(message); };

// 1. charset must be declared within the first 1024 bytes.
const charsetAt = Buffer.from(src).indexOf('<meta charset');
check(charsetAt >= 0 && charsetAt < 1024, 'meta charset must be in the first 1024 bytes (found at byte ' + charsetAt + ')');

// 2. Inline scripts compile; JSON-LD parses.
for (const m of src.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
  const attrs = m[1], code = m[2], line = lineOf(m.index);
  if (/\bsrc=/.test(attrs)) continue;
  try {
    if (/application\/ld\+json/.test(attrs)) JSON.parse(code);
    else new vm.Script(code, { filename: 'index.html:' + line });
  } catch (err) { failures.push('script at line ' + line + ': ' + err.message); }
}

// 3. Static markup: unique ids, single style block.
const markup = src.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
const ids = [...markup.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
const dupIds = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
check(!dupIds.length, 'duplicate ids: ' + dupIds.join(', '));
check((src.match(/<style\b/g) || []).length === 1, 'exactly one <style> block expected');

// 4. CSS structure.
const styleOpen = src.indexOf('<style>') + 7, css = src.slice(styleOpen, src.indexOf('</style>'));
function parseRules(text) {
  const rules = [], stack = [];
  let i = 0;
  const skip = () => { for (;;) { while (/\s/.test(text[i] || '')) i++; if (text.startsWith('/*', i)) i = text.indexOf('*/', i + 2) + 2; else break; } };
  const readUntil = stops => { let out = '', quote = null, depth = 0;
    while (i < text.length) { const c = text[i];
      if (quote) { out += c; if (c === quote) quote = null; i++; continue; }
      if (c === '"' || c === "'") { quote = c; out += c; i++; continue; }
      if (text.startsWith('/*', i)) { i = text.indexOf('*/', i + 2) + 2; continue; }
      if (c === '(') depth++; else if (c === ')') depth--;
      if (!depth && stops.includes(c)) break;
      out += c; i++; }
    return out; };
  for (;;) { skip(); if (i >= text.length) break;
    if (text[i] === '}') { stack.pop(); i++; continue; }
    const start = i, head = readUntil('{;}').trim();
    if (text[i] === ';') { i++; continue; }
    if (text[i] !== '{') break;
    i++;
    if (/^@(media|supports|container|layer)\b/.test(head)) { stack.push(head.replace(/\s+/g, '')); continue; }
    if (head.startsWith('@')) { let d = 1; while (i < text.length && d) { if (text[i] === '{') d++; else if (text[i] === '}') d--; i++; } continue; }
    const body = readUntil('}'); i++;
    rules.push({ sel: head.replace(/\s+/g, ' '), ctx: stack.join(' > '), body, line: lineOf(styleOpen + start) });
  }
  return rules;
}
const declsOf = body => body.split(/;(?![^(]*\))/).map(d => d.trim()).filter(Boolean)
  .map(d => ({ prop: d.slice(0, d.indexOf(':')).trim().toLowerCase(), val: d.slice(d.indexOf(':') + 1).trim() }));
const rules = parseRules(css);
check(rules.length > 500, 'CSS parser found too few rules (' + rules.length + ')');

// Empty rules are dead code.
rules.filter(r => !r.body.trim()).forEach(r => failures.push('empty CSS rule "' + r.sel + '" at line ' + r.line));

// Re-declaring a property for the same selector in the same @media/@container context later in the file
// silently overrides the earlier value. Edit the existing rule instead of appending a new one.
// Allowed: later values that are progressive-enhancement fallbacks (dvh, container units, color-mix ...).
const FALLBACK = /\d(dvh|svh|lvh|dvw|svw|lvw|cqw|cqh|cqi|cqb|cqmin|cqmax)\b|color-mix\(|oklch\(|oklab\(|light-dark\(/i;
const groups = new Map();
for (const r of rules) { const key = r.ctx + '||' + r.sel; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(r); }
for (const [key, list] of groups) for (let a = 0; a < list.length - 1; a++) for (const d of declsOf(list[a].body)) {
  const later = list.slice(a + 1).find(r => declsOf(r.body).some(e => e.prop === d.prop && !FALLBACK.test(e.val)));
  if (later) failures.push('"' + list[a].sel + '"' + (list[a].ctx ? ' in ' + list[a].ctx : '') + ': ' + d.prop + ' at line ' + list[a].line + ' is overridden at line ' + later.line);
}

console.log('STATIC rules=' + rules.length + ' selectorGroups=' + groups.size + ' failures=' + failures.length);
failures.slice(0, 50).forEach(f => console.log('  - ' + f));
assert.equal(failures.length, 0, 'static checks failed');
