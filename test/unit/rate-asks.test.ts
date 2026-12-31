/**
 * MADE-COST-1: "Pay rates" in Customize may let a rate be for work. The change
 * writes what a rate may name, the page asks it, and a rate that leads to a
 * person is marked by where its link leads.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  compiledRateAsks,
  hasRateAsks,
  RATE_ASKS_OPERATION_READER,
  rateAskFields,
  rateAsksOf,
  withRateAsks,
} from '../../packages/canonical-model/src/rate-asks.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import { labourCostOffers } from '../../packages/customization/src/change-kinds/declare-labour-cost.js';
import {
  KILN_LINK,
  loadsAuthored,
  LOAD,
  POTTER_LINK,
  RATES,
  RATES_FOR_WORK,
  WORK,
} from '../helpers/rate-asks-fixture.js';

type Row = Record<string, unknown>;
const NAME = 'northstar.app:field.custom_kiln_loads_name';
const TYPE = `northstar.app:entity.${LOAD}`;
const taskOf = (authored: Row) => {
  const page = (authored.surfaces as Row[]).find(
    ({ surfaceId }) => surfaceId === `northstar.app:surface.${LOAD}_detail`,
  )!;
  const composition = withRateAsks(authored, page.composition) as Row;
  return (composition.actions as Row[]).find(({ actionId }) =>
    String(actionId).endsWith('_set_rate'),
  )!;
};
const floors = (design: Row) =>
  postingOperationReaderFloors(normalizeApplicationPackage(design) as never);
const plain = loadsAuthored([RATES]);
const work = loadsAuthored();

test('without the choice a rate names a person, and the release needs no newer server', () => {
  assert.equal(hasRateAsks(plain.authored), false);
  assert.equal(rateAsksOf(plain.authored, TYPE), null);
  const [person] = taskOf(plain.authored).inputs as Row[];
  assert.deepEqual([person!.label, person!.required], ['Person', true]);
  assert.ok(!floors(plain.authored).includes(RATE_ASKS_OPERATION_READER));
});

test('with it the person may be left out, and the page asks each thing a rate may name', () => {
  const task = taskOf(work.authored);
  assert.deepEqual(
    (task.inputs as Row[]).map(({ label, required }) => [label, required]),
    [
      ['Person (empty: whoever does the work)', false],
      ['From date (YYYY-MM-DD)', true],
      ['Rate per hour', true],
      ['Currency (for example CAD)', true],
      ['Only for this Kiln (empty: for every one)', false],
      ['Only for this Potter (empty: for every one)', false],
      ['Only for this Work (empty: for every one)', false],
    ],
  );
  assert.deepEqual(
    ((task.steps as Row[])[0]!.bindings as { path: string[] }[])
      .map(({ path }) => path[1])
      .filter((name) => name?.startsWith('about:')),
    [KILN_LINK, POTTER_LINK, WORK].map((id) => `about:${id}`),
  );
  assert.ok(floors(work.authored).includes(RATE_ASKS_OPERATION_READER));
});

test('a link that leads to a person marks the rate as theirs, by its target', () => {
  const { by } = compiledRateAsks(work.authored, {
    entityId: TYPE,
    by: [...rateAsksOf(work.authored, TYPE)!],
  });
  assert.deepEqual(
    by.map(({ fieldId, person }) => [fieldId, person === true]),
    [
      [WORK, false],
      [KILN_LINK, false],
      [POTTER_LINK, true],
    ],
  );
  // COST-RATE-1: and whatever it names of a record that is a person.
  const near = rateAskFields(work.authored, TYPE).filter(
    ({ through }) => through !== undefined,
  );
  assert.deepEqual(
    [KILN_LINK, POTTER_LINK].map((link) => [
      ...new Set(
        near
          .filter(({ through }) => through === link)
          .map(({ person }) => person === true),
      ),
    ]),
    [[false], [true]],
    'something of a person’s record is taken for a rate of work',
  );
});

test('a type with rates is offered again; it changes what they may name, never whose they are', () => {
  const [offer] = labourCostOffers(plain.authored);
  assert.equal(offer!.declared, true);
  assert.deepEqual(
    offer!.work.slice(0, 4).map(({ id }) => id),
    [NAME, WORK, KILN_LINK, POTTER_LINK],
  );
  const after = (patch: unknown, from = plain) =>
    applyCustomizationPatches(from.base, [
      ...from.patches,
      patch as never,
    ]) as unknown as { status: string; message?: string; authored: Row };
  const widened = after(RATES_FOR_WORK);
  assert.equal(widened.status, 'applied', JSON.stringify(widened));
  assert.deepEqual(
    taskOf(widened.authored).inputs,
    taskOf(work.authored).inputs,
    'widened later, the page is the one that was made so at once',
  );
  assert.deepEqual(taskOf(after(RATES, work).authored), taskOf(plain.authored));
  for (const [patch, said] of [
    [RATES, /already has pay rates/u],
    [
      { ...RATES_FOR_WORK, worker: 'northstar.app:entity.location' },
      /linked to as workers|cannot be changed/u,
    ],
    [{ ...RATES, by: [WORK] }, /Say first/u],
    [{ ...RATES_FOR_WORK, by: [WORK, WORK] }, /each once/u],
    [
      {
        ...RATES_FOR_WORK,
        by: ['northstar.app:field.custom_kiln_loads_nothing'],
      },
      /Work, Kiln, Potter, Kiln: Name/u,
    ],
  ] as const) {
    const refused = after(patch);
    assert.equal(refused.status, 'refused', JSON.stringify(patch));
    assert.match(String(refused.message), said);
  }
});
