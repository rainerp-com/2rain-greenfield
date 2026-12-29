// postgres-suite: postgres-880 (estimate 120 s)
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
} from '../helpers/formula-world.js';
import { shop, roleReadsRelease } from '../helpers/role-reads-fixture.js';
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
  const release = roleReadsRelease(
    ...sets(heapTypes),
    ...sets(tableMembers(authored)),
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

  await t.test('nobody types what a formula works out', async () => {
    const [heap, fieldId] = outOf('CONCAT([Code], " ", [Count])');
    const record = ids.get(heap)!;
    await assert.rejects(
      w.act(w.ana, heap, 'update', record, { patch: { [fieldId]: 'mine' } }),
      { code: 'MODULE_FIELD_UNSUPPORTED' },
    );
  });

  await t.test('a second company has none of it', async () => {
    const id = ids.get(FIRST)!;
    assert.equal(await w.get(w.ana, FIRST, id, w.companyB), null);
    assert.deepEqual((await w.list(w.ana, FIRST, {}, w.companyB)).records, []);
  });
});
