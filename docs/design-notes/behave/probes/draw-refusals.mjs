// `node .../draw-refusals.mjs`: 60 refusals of the two lists, seed 20261230, with the lines around each.
import { readFileSync } from 'node:fs';
let seed = 20261230;
const next = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
const all = ['correct-stock', 'make-booking'].flatMap((act) => readFileSync(`docs/design-notes/behave/acts/${act}.tsv`, 'utf8').trim().split('\n').slice(1).map((l) => [act, ...l.split('\t')]));
for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
const wide = Number(process.argv[2] ?? 7);
all.slice(0, 60).forEach(([act, kind, value, by, at, where, code], n) => {
  const [file, line] = at.split(':'); const text = readFileSync(file, 'utf8').split('\n');
  console.log(`\n#${n + 1} ${act} ${kind.toUpperCase()} ${value} [${by}] ${at} in ${where}: ${code}`);
  console.log(text.slice(Math.max(0, +line - wide), +line + 2).map((l) => '   ' + l.trimEnd().slice(0, 150)).join('\n'));
});
