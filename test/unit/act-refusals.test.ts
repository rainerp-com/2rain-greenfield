/**
 * BEHAVE-1, the back door: the lists of refusals are those of the code, every
 * must in them is declared, and the acts made of blocks refuse for a missing
 * value in one place only. It reads the code itself, so it takes half a minute.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import type { ActContract } from '../../packages/canonical-model/src/act-behavior.js';
import { MAKE_BOOKING_TODAY } from '../../packages/postgres-provider/src/booking-make-behavior.js';
import { CORRECT_STOCK_TODAY } from '../../packages/postgres-provider/src/stock-correct-behavior.js';

interface Refusal {
  readonly at: string;
  readonly in: string;
  readonly code: string;
  readonly guard: string;
  readonly says: string;
  readonly kind: string | null;
  readonly sorted: string | null;
  readonly value?: string;
}
const folder = resolve('docs/design-notes/behave');
const actOf = (name: string): unknown =>
  JSON.parse(readFileSync(resolve(folder, `acts/${name}.json`), 'utf8'));

test('the refusals of both acts', async (t) => {
  const { refusalsOf, listOf } = (await import(
    pathToFileURL(resolve(folder, 'refusals.mjs')).href
  )) as {
    refusalsOf: (act: unknown) => { readonly list: readonly Refusal[] };
    listOf: (answer: unknown) => string;
  };
  const musts = (act: ActContract) =>
    [...act.always, ...act.choices.flatMap((c) => c.answers)].flatMap((b) => [
      ...(b.needs ?? []),
      ...(b.refuses ?? []),
    ]);
  for (const [name, act] of [
    ['correct-stock', CORRECT_STOCK_TODAY],
    ['make-booking', MAKE_BOOKING_TODAY],
  ] as const)
    await t.test(
      `${name}: the list is the code, all of it is sorted, and every must in it is declared`,
      () => {
        const answer = refusalsOf(actOf(name));
        // Its place moves with every edit above it; what it is does not.
        const still = (text: string) =>
          text
            .replaceAll(/:\d+\t/gu, '\t')
            .split('\n')
            .sort();
        assert.deepEqual(
          still(listOf(answer)),
          still(readFileSync(resolve(folder, `acts/${name}.tsv`), 'utf8')),
          'a refusal is in no list: sort it in the act file, then run refusals.mjs --tsv',
        );
        assert.deepEqual(
          answer.list.filter((r) => !r.kind || (r.kind === 'must' && !r.value)),
          [],
        );
        const declared = new Set<string>(musts(act).map((r) => r.value));
        const inCode = new Set(
          answer.list
            .filter((r) => r.kind === 'must')
            .flatMap((r) => r.value!.split('/')),
        );
        assert.deepEqual(
          [...inCode].filter((v) => !declared.has(v)),
          [],
        );
      },
    );
  for (const name of ['correct-stock-blocks', 'make-booking-blocks'])
    await t.test(
      `${name}: a missing value is refused in one place only`,
      () => {
        const { list } = refusalsOf(actOf(name));
        // All the ways the act can refuse by itself; Post and the diary have their
        // own lists above.
        assert.ok(list.length >= 8 && list.length <= 12, String(list.length));
        const absent =
          /(?:^|[^!\w])missing\(|[=]== (?:null|undefined)|\.trim\(/u;
        const asks = list.filter(
          (r) =>
            absent.test(r.guard) ||
            `${r.says}${r.guard}`.includes('is not filled in'),
        );
        const elsewhere = asks.filter(
          (r) => r.in !== 'demand' && !r.says.startsWith('demandFirst('),
        );
        assert.ok(asks.some((r) => r.in === 'demand'));
        assert.deepEqual(elsewhere, []);
      },
    );
});
