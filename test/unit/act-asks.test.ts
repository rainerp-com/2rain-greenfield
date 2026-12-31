/** STANDING-YES-1A: what an act asks, as boxes, and what is filled in as the act
 * takes it. The fields are made up; only their kinds count. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  actAsks,
  askedValues,
} from '../../packages/postgres-provider/src/act-asks.js';
import type { RegisteredOperationDefinition } from '../../packages/runtime/src/semantic-operation-gateway.js';

const view = {
  projections: { surface: { payload: { surfaces: [] } } },
} as never;
const asking = (
  fieldKind: string,
  bounds: object = {},
  kind = 'transitionStateEffect',
) =>
  ({
    effect: { kind },
    inputContract: {
      fields: [
        {
          fieldId: 'northstar.app:field.custom_glorp',
          fieldKind,
          required: true,
          enumOptionIds: ['northstar.app:option.custom_a'],
          bounds: {
            maximumLength: null,
            precision: null,
            scale: null,
            ...bounds,
          },
        },
      ],
    },
  }) as unknown as RegisteredOperationDefinition;
const taken = (definition: RegisteredOperationDefinition, said: string) => {
  const asks = actAsks(view, definition)!;
  const found = askedValues(definition, asks, { value1: said });
  return 'values' in found ? Object.values(found.values)[0] : found.says;
};

test('a number is taken as the act takes it, or refused in words', () => {
  const loss = asking('exactDecimalFieldType', { precision: 5, scale: 2 });
  for (const [said, is] of [
    ['12.5', '12.5'],
    ['012.50', '12.5'],
    ['0', '0'],
    ['-0.00', '0'],
    ['-3.10', '-3.1'],
    ['999.99', '999.99'],
  ] as const)
    assert.equal(taken(loss, said), is, said);
  for (const wrong of ['1000', '1.234', 'abc', '1,5', '1e3'])
    assert.match(String(taken(loss, wrong)), /at most 3 figures before/u);
  const count = asking('integerFieldType', { precision: 9 });
  assert.equal(taken(count, '007'), '7');
  assert.match(String(taken(count, '7.5')), /whole number/u);
});

test('an amount and a quantity have a box, which says in what they are', () => {
  const said = {
    projections: {
      surface: {
        payload: {
          surfaces: [],
          logicalFieldBindings: [
            {
              fieldId: 'northstar.app:field.custom_glorp',
              currency: { kind: 'fixed', currencyCode: 'EUR' },
            },
          ],
        },
      },
    },
  } as never;
  for (const kind of ['moneyFieldType', 'quantityFieldType']) {
    const act = asking(kind, { precision: 9, scale: 2 });
    assert.equal(taken(act, '1250.50'), '1250.5');
    assert.match(String(taken(act, '1,250')), /at most 7 figures before/u);
    assert.match(actAsks(said, act)![0]!.ask.label, /\(EUR\)$/u);
  }
});

test('a line that is longer than any number is refused at once', () => {
  const loss = asking('exactDecimalFieldType', { precision: 5, scale: 2 });
  const began = performance.now();
  for (const long of [
    '0'.repeat(200_000),
    `${'0'.repeat(100_000)}.${'0'.repeat(100_000)}x`,
    `1.${'0'.repeat(200_000)}`,
  ])
    assert.match(String(taken(loss, long)), /at most 3 figures before/u);
  assert.ok(performance.now() - began < 200);
});

test('a choice is one of its own, and what is left empty is not sent', () => {
  const cause = asking('enumFieldType');
  assert.equal(
    taken(cause, 'northstar.app:option.custom_a'),
    'northstar.app:option.custom_a',
  );
  assert.match(String(taken(cause, 'other')), /from the list/u);
  assert.equal(taken(cause, ''), undefined);
  assert.equal(taken(asking('booleanFieldType'), 'no'), false);
});

test('an edit asks nobody, and a kind without a box is said, never skipped', () => {
  assert.deepEqual(
    actAsks(view, asking('textFieldType', {}, 'updateRecordEffect')),
    [],
  );
  assert.equal(actAsks(view, asking('addressFieldType')), null);
});
