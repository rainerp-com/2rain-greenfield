/**
 * APP-SIZE-1, cure 4: the counts of a design no longer end a company at 55
 * record types of its own. The two byte limits are the owner's and stand as
 * they are, so they are what a company meets next, in words.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  composeSteps,
  recordType,
  set,
} from '../helpers/three-in-one-setup.js';

const own = (count: number) =>
  normalizeApplicationPackage(
    composeSteps([
      {
        name: `${String(count)} record types`,
        draft: () =>
          set(
            Array.from({ length: count }, (_, n) =>
              recordType(`Type ${String(n)}`, [
                { label: 'Name', type: 'text', required: true },
              ]),
            ),
          ),
      },
    ]).authored as never,
  );

test('a company builds more than 55 record types of its own beside the shipped ones', () => {
  const design = own(100);
  assert.equal(
    design.entities.filter(({ entityId }) =>
      entityId.includes(':entity.custom_'),
    ).length,
    100,
  );
});

test('the counts end where they are said to, each in words', () => {
  const shipped = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown[]>;
  for (const [family, maximum] of [
    ['modules', 192],
    ['surfaces', 768],
    ['operations', 1_536],
  ] as const) {
    // The smallest one there is, so that the bytes do not end it first.
    const small = shipped[family]!.reduce((least, one) =>
      JSON.stringify(one).length < JSON.stringify(least).length ? one : least,
    );
    const rules = (count: number) => {
      try {
        normalizeApplicationPackage({
          ...shipped,
          [family]: Array.from({ length: count }, () => small),
        } as never);
      } catch (error) {
        return (
          error as { diagnostics: readonly { rule: string }[] }
        ).diagnostics.map(({ rule }) => rule);
      }
      return [];
    };
    const said = `${family} count must not exceed ${String(maximum)}`;
    assert.ok(!rules(maximum).includes(said), family);
    assert.deepEqual(rules(maximum + 1), [said]);
  }
});
