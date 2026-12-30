#!/usr/bin/env node
/** LIST-BOOKING-1: 30 places of `opened.tsv` by a fixed seed, with the code and not the kind, to sort again unseen. */
import { readFileSync } from 'node:fs';
const [, ...rows] = readFileSync(new URL('opened.tsv', import.meta.url), 'utf8').trimEnd().split('\n').map((l) => l.split('\t'));
const places = rows.filter((r) => r[8] === 'script');
let seed = Number(process.argv[2] ?? 20261230);
const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const drawn = new Set();
while (drawn.size < 30) drawn.add(Math.floor(next() * places.length));
for (const [i, n] of [...drawn].entries()) {
  const [at, inside, code] = places[n];
  const [file, line] = at.split(':');
  const text = readFileSync(file, 'utf8').split('\n').slice(Number(line) - 3, Number(line) + 1).map((l) => l.trim().slice(0, 210)).join(' / ');
  console.log(`${i + 1}. ${at} ${inside} ${code}\n   ${text}`);
}
