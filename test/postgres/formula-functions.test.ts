// postgres-suite: postgres-773 (estimate 210 s)
/**
 * FORMULAS-1 on PostgreSQL: the fifty everyday functions, three cases each, in
 * calculated fields and in values worked out at the look, on types a company
 * made. The names belong to this test alone.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { FORMULA_TABLE, PEBBLES, RECORD } from '../helpers/formula-table.js';
import {
  CASES,
  FIRST,
  heapField,
  HEAPS,
  heapTypes,
  pickerOf,
  tableMembers,
  targetsOf,
} from '../helpers/formula-world.js';
import { formulaValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { hide, shop, roleReadsRelease } from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';

const canonical = (value: unknown) =>
  typeof value === 'string' && /^-?\d+\.\d+$/u.test(value)
    ? value.replace(/\.?0+$/u, '')
    : value;
const sets = (patches: readonly unknown[]) =>
  Array.from({ length: Math.ceil(patches.length / 90) }, (_, at) => ({
    kind: 'changeSet',
    patches: patches.slice(at * 90, at * 90 + 90),
  }));

test('the functions of Excel in calculated fields', async (t) => {
  const { authored, said } = shop(...sets(heapTypes));
  assert.equal(said, null);
  const target = targetsOf(authored)!.find(({ entityId }) =>
    entityId.endsWith(`.${FIRST}`),
  )!;
  const release = roleReadsRelease(
    ...sets(heapTypes),
    ...sets(tableMembers(authored)),
    // A record is saved only where these formulas answer yes.
    formulaValidationDraft(target, {
      formula: 'or(isblank([Digits]), len([Digits]) <= 6)',
      message: 'At most six digits.',
    }),
    formulaValidationDraft(target, {
      formula: 'or(isblank([Someday]), [Someday] >= today())',
      message: 'Not a day that is over.',
    }),
    // Ben is not shown what a heap counts.
    hide(FIRST, heapField(FIRST, 'Count')),
  );
  const w = await roleReadsWorldOf('formula-functions', release);
  const optionOf = (heap: string, label: string) =>
    pickerOf(authored, heap)
      .flatMap(({ options }) => options ?? [])
      .find((option) => option.label === label)!.id;
  /** What a person types: an empty value is not sent. */
  const typed = (heap: string, more: Record<string, unknown> = {}) =>
    Object.fromEntries(
      Object.entries({ Name: 'First heap', ...RECORD, ...more }).flatMap(
        ([label, value]) =>
          value === null
            ? []
            : [
                [
                  label.toLowerCase(),
                  label === 'Grade' ? optionOf(heap, String(value)) : value,
                ],
              ],
      ),
    );
  const ids = new Map<string, string>();
  for (const heap of HEAPS) ids.set(heap, await w.made(heap, typed(heap)));
  for (const [at, pebble] of PEBBLES.entries())
    await w.made(
      `${FIRST}_lines`,
      {
        line_number: String(at + 1),
        colour: pebble.Colour,
        weight: pebble.Weight,
      },
      { parent: ids.get(FIRST)! },
    );

  await t.test('three cases of each', async () => {
    const wrong: string[] = [];
    for (const heap of HEAPS) {
      const record = await w.get(w.ana, heap, ids.get(heap)!);
      for (const one of CASES.filter((entry) => entry.heap === heap)) {
        const got = canonical(record!.values[heapField(heap, one.out)]) ?? null;
        if (got !== one.answer)
          wrong.push(
            `${one.name}: ${one.formula}: ${JSON.stringify(got)}, not ${JSON.stringify(one.answer)}`,
          );
      }
    }
    assert.deepEqual(wrong, []);
    assert.equal(CASES.length, FORMULA_TABLE.length * 3);
  });

  const inFirst = (label: string) => heapField(FIRST, label);
  const outOf = (formula: string) => {
    const found = CASES.find((one) => one.formula === formula)!;
    return [found.heap, heapField(found.heap, found.out)] as const;
  };

  await t.test(
    'a choice is told by a formula, and follows a change',
    async () => {
      const id = ids.get(FIRST)!;
      const told = async () =>
        (await w.get(w.ana, FIRST, id))!.values[inFirst('Told')];
      assert.equal(await told(), optionOf(FIRST, 'Large'));
      const done = await w.act(w.ana, FIRST, 'update', id, {
        patch: { [inFirst('Count')]: '4' },
      });
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      assert.equal(await told(), optionOf(FIRST, 'Small'));
    },
  );

  await t.test(
    'BATCH-290: what is new in a formula waits in the real sign-in',
    async () => {
      const closed = async (member: unknown) =>
        (
          await w.admin.query<{ closed: boolean }>(
            'SELECT north_star_internal.staff_member_closed_part($1::jsonb) AS closed',
            [JSON.stringify(member)],
          )
        ).rows[0]!.closed;
      const field = { kind: 'field', fieldId: heapField(FIRST, 'Count') };
      const value = (expression: object, more: object = {}) => ({
        kind: 'addDerivedValue',
        value: { kind: 'derived', expression, ...more },
      });
      // What could be made before may still be drafted, as it was typed too.
      const twice = {
        kind: 'arithmetic',
        operator: 'multiply',
        left: field,
        right: { kind: 'decimalLiteral', value: '2' },
      };
      assert.equal(await closed(value(twice, { typed: '[Count] * 2' })), false);
      const call = { kind: 'call', name: 'abs', args: [field] };
      for (const expression of [
        call,
        { ...twice, left: call },
        { ...twice, left: { ...field, emptyIs: '0' } },
        { kind: 'round', operand: twice, rounding: 'awayFromZero' },
      ])
        assert.equal(
          await closed(value(expression)),
          true,
          JSON.stringify(expression),
        );
      assert.equal(await closed(value(twice, { gives: 'text' })), true);
      const rule = formulaValidationDraft(target, {
        formula: '[Count] > 0',
        message: 'Count them.',
      });
      assert.equal(await closed(rule), true);
      assert.equal(
        await closed({
          kind: 'addValidation',
          validation: { check: 'required', fieldId: field.fieldId },
        }),
        false,
      );
    },
  );

  await t.test('nobody types what a formula works out', async () => {
    const [heap, fieldId] = outOf('CONCAT([Code], " ", [Count])');
    const record = ids.get(heap)!;
    await assert.rejects(
      w.act(w.ana, heap, 'update', record, { patch: { [fieldId]: 'mine' } }),
      { code: 'MODULE_FIELD_UNSUPPORTED' },
    );
  });

  await t.test(
    'a rule asks a formula when a record is made and changed',
    async () => {
      const id = ids.get(FIRST)!;
      const change = (patch: Record<string, unknown>) =>
        w.act(w.ana, FIRST, 'update', id, {
          patch: Object.fromEntries(
            Object.entries(patch).map(([label, value]) => [
              inFirst(label),
              value,
            ]),
          ),
        });
      const refused = (message: string) => (error: unknown) => {
        const { code, message: words } = error as {
          code: string;
          message: string;
        };
        assert.deepEqual([code, words], ['MODULE_VALIDATION_REFUSED', message]);
        return true;
      };
      await assert.rejects(
        change({ Digits: '1234567' }),
        refused('At most six digits.'),
      );
      await assert.rejects(
        w.made(FIRST, typed(FIRST, { Digits: '1234567' })),
        refused('At most six digits.'),
      );
      await assert.rejects(
        change({ Someday: '2020-01-01' }),
        refused('Not a day that is over.'),
      );
      assert.equal(
        (await change({ Someday: '2999-01-01' })).outcome,
        'succeeded',
      );
      assert.equal((await change({ Digits: '12.50' })).outcome, 'succeeded');
    },
  );

  await t.test(
    'who is not shown a value is not told it by a formula',
    async () => {
      const id = ids.get(FIRST)!;
      const mine = (await w.get(w.ana, FIRST, id))!.values;
      const his = (await w.get(w.ben, FIRST, id))!;
      const reads = CASES.filter(
        ({ heap, formula }) => heap === FIRST && formula.includes('[Count]'),
      );
      assert.ok(reads.length > 3);
      assert.ok(Object.hasOwn(mine, inFirst('Count')));
      for (const { out, formula } of [{ out: 'Count', formula: '' }, ...reads])
        assert.equal(
          his.values[inFirst(out)] ?? null,
          null,
          `${out} ${formula} is told`,
        );
      // What reads something else is his to see.
      const other = CASES.find(({ name }) => name === 'TODAY')!;
      assert.equal(typeof his.values[inFirst(other.out)], 'boolean');
    },
  );

  await t.test('a second company has none of it', async () => {
    const id = ids.get(FIRST)!;
    assert.equal(await w.get(w.ana, FIRST, id, w.companyB), null);
    assert.deepEqual((await w.list(w.ana, FIRST, {}, w.companyB)).records, []);
  });
});
