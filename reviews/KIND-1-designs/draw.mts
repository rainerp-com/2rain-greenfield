/** Draws twenty statements of KIND-1 by chance: ten needs, ten quiet keys.
 * `node --import tsx reviews/KIND-1-designs/draw.mts`, from the root. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import '../../packages/canonical-model/src/config-blocks.js';
import { configBlocks } from '../../packages/canonical-model/src/config-contract.js';

const SEED = '3a890a2e195ae19d7714551c60a3367b1a9a1bf2';
const folder = 'packages/canonical-model/src/';
const mine = new Set([
  ...['looked up', 'catalogPricing', 'line fill', 'count', 'outsideViews'],
  ...['outsidePages', 'page button', 'task of a page', 'document form'],
  ...['only once', 'kept lines', 'login of a record'],
]);
// Every place in the new files where a need, a finding or a kept value is made.
const needs = ['found', 'buttons', 'keys'].flatMap((name) => {
  const file = `config-blocks-${name}.ts`;
  return readFileSync(folder + file, 'utf8')
    .split('\n')
    .flatMap((line, at) =>
      /(?<!const )\b(needOf|ask|add|written|needOn|open\.push|keeps\.push)\($/u.test(
        line.trim(),
      ) || /\b(written|open\.push|keeps\.push)\(/u.test(line)
        ? [`${file}:${String(at + 1)} ${line.trim()}`]
        : [],
    );
});
// Every key of a quiet entry, by its reason.
const quiet = configBlocks()
  .filter(({ block }) => mine.has(block))
  .flatMap(({ block, quiet: all = {} }) =>
    Object.entries(all).flatMap(([because, keys]) =>
      Object.entries(keys).flatMap(([place, text]) => {
        const at: string[] = [place];
        let last = '';
        const found: string[] = [];
        for (const [token] of text.matchAll(/[^\s()]+|[()]/gu)) {
          if (token === '(') at.push(last);
          else if (token === ')') at.pop();
          else {
            last = token;
            found.push(`${block} | ${because} | ${[...at, token].join('.')}`);
          }
        }
        return found;
      }),
    ),
  );
const drawn = (all: readonly string[], many: number) =>
  all
    .map((one) => ({
      one,
      by: createHash('sha256').update(`${SEED} ${one}`).digest('hex'),
    }))
    .sort((a, b) => (a.by < b.by ? -1 : 1))
    .slice(0, many)
    .map(({ one }) => one);
for (const [name, all] of Object.entries({ needs, quiet })) {
  console.log(`${name}: ${String(all.length)}`);
  for (const one of drawn(all, 10)) console.log(`  ${one}`);
}
