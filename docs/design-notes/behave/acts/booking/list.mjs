#!/usr/bin/env node
/**
 * LIST-BOOKING-1: the list of one act, or of all, from `opened.tsv`.
 *   node docs/design-notes/behave/acts/booking/list.mjs [act ...]
 * `refusals.mjs` walks; every place it reaches was opened by hand once and stands in
 * `opened.tsv` with the acts it belongs to. A place reached for an act it does not belong to
 * reads "not this act" (the walk follows every branch of a CASE). A place with no row is `?`.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { refusalsOf } from '../../refusals.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const [, ...rows] = readFileSync(resolve(here, 'opened.tsv'), 'utf8').trimEnd().split('\n').map((l) => l.split('\t'));
const opened = new Map();
for (const [at, inside, code, kind, value, under, why, acts, by] of rows) {
  const key = `${at}|${code}`;
  opened.set(key, [...(opened.get(key) ?? []), { at, inside, code, kind, value, under, why, acts: acts.split(' '), by }]);
}
const mine = (row, act) => row.acts.includes('all') || row.acts.includes(act);
const wanted = process.argv.slice(2);
const acts = readdirSync(here).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((a) => !wanted.length || wanted.includes(a));
const other = (at) => (/0397/.test(at) ? 'a class command left the function before, or a branch of another command' : 'a branch of another command, or this act takes no such value and moves nothing');
const quote = (s) => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
for (const act of acts) {
  const file = resolve(here, `${act}.json`);
  const plan = JSON.parse(readFileSync(file, 'utf8'));
  const { list } = refusalsOf(plan);
  const out = [];
  const done = new Set();
  for (const one of list) {
    const key = `${one.at}|${one.code || one.says.replace(/[\t\n]+/gu, ' ')}`;
    done.add(key);
    const found = opened.get(key);
    const rowsHere = found?.filter((r) => mine(r, act)) ?? [];
    const place = one.in.split('.').at(-1);
    if (!found) out.push(['?', '', '', '', one.at, place, one.code || one.says]);
    else if (!rowsHere.length) out.push(['not this act', '', '', other(one.at), one.at, place, one.code || one.says]);
    for (const r of rowsHere) out.push([r.kind, r.value, r.under, r.why, r.at, place, r.code]);
    one.kind = (rowsHere.find((r) => r.kind === 'must') ?? rowsHere.find((r) => r.kind === 'set-up') ?? rowsHere[0])?.kind ?? 'not this act';
    one.value = rowsHere.find((r) => r.kind === one.kind)?.value;
  }
  for (const [key, found] of opened)
    if (!done.has(key)) for (const r of found) if (r.by !== 'script' && !r.acts.includes('all') && mine(r, act)) out.push([r.kind, r.value, r.under, r.why, r.at, r.inside, r.code]);
  out.sort((a, b) => a[4].localeCompare(b[4], 'en', { numeric: true }));
  writeFileSync(resolve(here, `${act}.tsv`), [['kind', 'value', 'under', 'why', 'at', 'in', 'code'], ...out].map((r) => r.join('\t')).join('\n') + '\n');
  // The same for `refusals.mjs`, which knows no place: function, code and what guards it.
  const byCode = Map.groupBy(list, (o) => `${o.in}|${o.code}`);
  plan.sorted = [];
  for (const group of byCode.values()) {
    const alike = new Set(group.map((o) => `${o.kind}|${o.value ?? ''}`)).size === 1;
    for (const o of alike ? [group[0]] : [...group].sort((a, b) => rank(a.kind) - rank(b.kind)))
      plan.sorted.push({ in: quote(o.in), ...(o.code && { code: quote(o.code) }), ...(!alike && o.guard && { guard: quote(o.guard) }), kind: o.kind, ...(o.value && { value: o.value }) });
  }
  writeFileSync(file, JSON.stringify(plan, null, 1) + '\n');
  const count = out.reduce((n, [k]) => ({ ...n, [k]: (n[k] ?? 0) + 1 }), {});
  console.log(`${act}: ${list.length} places`, count);
}
function rank(kind) {
  return ['must', 'set-up', 'moment', 'guard', 'not this act'].indexOf(kind);
}
