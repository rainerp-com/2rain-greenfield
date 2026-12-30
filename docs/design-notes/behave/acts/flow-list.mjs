#!/usr/bin/env node
/**
 * LIST-FLOW-1: joins what `refusals.mjs` finds with what a hand opened.
 *   node docs/design-notes/behave/acts/flow-list.mjs <engine> [act ...]   writes the .json `sorted`, `byHand` and the .tsv
 *   node docs/design-notes/behave/acts/flow-list.mjs --draw <engine> [seed] [told]   30 of its refusals with the lines around, unsorted
 * `<engine>/opened.txt` holds each refusal once, whoever reaches it:
 *   kind | file:line[,line] | value | note                 one the script finds
 *   + acts | kind | file:line | in | code | value | note   one the script cannot see (an answer, a status, a CHECK)
 *   ~ kind | file | words | value | note                   all in that file whose function, code or words hold `words`
 * `moment-guard` and the like are not kinds; a doubt stands in the note.
 */
import { execFile } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../../..');
const [, , ...args] = process.argv;
if (args[0] === '--draw') {
  let seed = Number(args[2] ?? 20261230);
  const next = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  const all = new Map();
  for (const f of readdirSync(resolve(here, args[1])).filter((n) => n.endsWith('.tsv')))
    for (const l of readFileSync(resolve(here, args[1], f), 'utf8').trim().split('\n').slice(1)) {
      const c = l.split('\t');
      // A third word leaves out what is only the stored design, a table or column that is always there.
      if (args[3] && c[6]?.startsWith('the stored design')) continue;
      all.set(`${c[3]} ${c[5]}`, [f, ...c]);
    }
  const list = [...all.values()];
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  list.slice(0, 30).forEach(([act, , , , at, where, code], n) => {
    const [file, line] = at.split(':');
    const text = readFileSync(resolve(root, file), 'utf8').split('\n');
    console.log(`\n#${n + 1} ${act} ${at} in ${where}: ${code}`);
    console.log(text.slice(Math.max(0, +line - 9), +line + 2).map((l) => `   ${l.trimEnd().slice(0, 170)}`).join('\n'));
  });
  process.exit(0);
}
const [engine, ...only] = args;
const dir = resolve(here, engine);
const opened = new Map();
const hand = [];
const alike = [];
for (const [n, raw] of readFileSync(resolve(dir, 'opened.txt'), 'utf8').split('\n').entries()) {
  if (!raw.trim() || raw.startsWith('#')) continue;
  const c = raw.replace(/^\+/u, '').split(/ \|(?= |$)/u).map((x) => x.trim());
  if (raw.startsWith('+')) {
    const [acts, kind, at, where, code, value = '', note = ''] = c;
    hand.push({ acts: acts.split(','), kind, at, in: where, code, value, note });
    continue;
  }
  if (raw.startsWith('~')) {
    const [kind, file, words, value = '', note = ''] = raw.slice(1).split(/ \|(?= |$)/u).map((x) => x.trim());
    alike.push({ kind, file, words: new RegExp(words, 'u'), value, note, used: 0 });
    continue;
  }
  const [kind, at, value = '', note = ''] = c;
  if (!at) throw new Error(`opened.txt:${n + 1}`);
  const [file, lines] = at.split(':');
  for (const line of lines.split(',')) opened.set(`${file}:${line}`, { kind, value, note, used: 0 });
}
const files = new Map();
const add = (d) => { for (const e of readdirSync(resolve(root, d))) files.set(e, `${d}/${e}`); };
for (const d of ['db/migrations', 'packages/canonical-model/src', 'packages/customization/src', 'packages/compiler/src', 'packages/runtime/src', 'apps/api/src', 'packages/postgres-provider/src']) add(d);
const full = (at) => { const [f, l] = at.split(':'); if (!files.has(f)) throw new Error(`no file ${f}`); return `${files.get(f)}:${l}`; };
const quote = (t) => t.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
const names = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((a) => !only.length || only.includes(a));
let left = 0;
await Promise.all(names.map((act) => new Promise((done) => {
  const path = resolve(dir, `${act}.json`);
  execFile('node', [resolve(here, '../refusals.mjs'), path, '--json'], { maxBuffer: 1 << 28 }, (error, out) => {
    if (error) throw error;
    const list = JSON.parse(out.slice(0, out.lastIndexOf('\n]') + 2));
    const rows = [];
    const sorted = new Map();
    for (const o of list) {
      const key = `${o.at.split('/').at(-1)}`;
      const hit = opened.get(key) ?? alike.find((a) => new RegExp(`^(?:${a.file})$`, 'u').test(key.split(':')[0]) && a.words.test(`${o.in} ${o.code} ${o.says} ${o.guard}`));
      if (!hit) { left += 1; console.log(`left ${engine}/${act} ${key} ${o.in} ${o.code || o.says}`); }
      else hit.used += 1;
      const by = !hit ? '' : hit.kind === o.sorted ? 'script, a hand agrees' : o.sorted ? 'hand, against the script' : 'hand';
      rows.push([hit?.kind ?? '?', hit?.value ?? '', by, o.at, o.in.split('.').at(-1), o.code || o.says, hit?.note ?? '']);
      if (hit) {
        const rule = { in: quote(o.in), ...(o.code && { code: quote(o.code) }), ...(o.says && { says: `^${quote(o.says)}$` }), ...(o.guard && { guard: `^${quote(o.guard)}$` }), kind: hit.kind, ...(hit.value && { value: hit.value }) };
        const { kind, value, ...at } = rule;
        const same = JSON.stringify(at);
        const was = sorted.get(same);
        if (was && (was.kind !== kind || was.value !== rule.value)) console.log(`the script cannot tell apart: ${engine}/${act} ${key}`);
        sorted.set(same, was ?? rule);
      }
    }
    const mine = hand.filter((h) => h.acts.includes(act) || h.acts.includes('*'));
    for (const h of mine) rows.push([h.kind, h.value, 'hand, the script does not see it', full(h.at), h.in, h.code, h.note]);
    rows.sort((a, b) => a[3].localeCompare(b[3], 'en', { numeric: true }));
    writeFileSync(resolve(dir, `${act}.tsv`), ['kind\tvalue\tsorted by\tat\tin\tcode\tnote', ...rows.map((r) => r.join('\t').replace(/\n/gu, ' '))].join('\n') + '\n');
    const json = JSON.parse(readFileSync(path, 'utf8'));
    json.sorted = [...sorted.values()];
    json.byHand = mine.map(({ acts: _, at, ...h }) => ({ at: full(at), ...h }));
    writeFileSync(path, JSON.stringify(json, null, 2) + '\n');
    const count = (k) => rows.filter((r) => r[0] === k).length;
    const wrong = rows.filter((r) => r[2] === 'hand, against the script').length;
    const agreed = rows.filter((r) => r[2] === 'script, a hand agrees').length;
    console.log(`${engine}/${act}: ${rows.length} refusals (${mine.length} the script does not see); must ${count('must')}, set-up ${count('set-up')}, moment ${count('moment')}, guard ${count('guard')}; the script alone sorted ${wrong + agreed}, wrong ${wrong}`);
    done();
  });
})));
if (left) console.log(`${left} not opened`);
if (!only.length) for (const [at, h] of opened) if (!h.used) console.log(`never reached: ${at}`);
