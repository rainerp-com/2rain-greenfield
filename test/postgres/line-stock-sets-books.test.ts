// postgres-suite: postgres-890 (estimate 300 s)
/**
 * SETS-1 on PostgreSQL, in a workshop with stock in its books: 5 sets of a
 * frame at 20.00 and 2 wheels at 5.00, sold for one price. The books are those
 * of the parts sold one by one; their cost stands on the line that was sold, to
 * the cent, also when a wheel comes back. How many sets are sold is worked out
 * from the order.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { declareCostPlanChoice } from '../helpers/parts-by-section-choice.js';
import { BUILD_STEPS, JOB, PART } from '../helpers/proof2-make-build.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { refused, workshop } from '../helpers/proof2-make-world.js';
import { entity, field, relation } from '../helpers/proof-names.js';
import { listChange, structureMember } from '../helpers/structure-fixture.js';
import { link, set, type Step } from '../helpers/three-in-one-setup.js';

const PRICE = `${JOB}_prices`;
const QUIB = 'custom_quib';
/** The charge of a part may stay empty: nobody types the parts of a set. */
const mayStayEmpty = (draft: unknown) =>
  JSON.parse(
    JSON.stringify(draft, (_, value: Record<string, unknown> | null) =>
      value?.label === 'Charge' ? { ...value, required: false } : value,
    ),
  ) as ReturnType<Step['draft']>;
const STEPS: readonly Step[] = [
  ...BUILD_STEPS.map((step) =>
    step.name === 'Work orders'
      ? {
          ...step,
          draft: (authored: Parameters<Step['draft']>[0]) =>
            mayStayEmpty(step.draft(authored)),
        }
      : step,
  ),
  {
    name: 'Parts lists, and a price that names one',
    draft: () =>
      set([
        ...listChange({ label: 'Quib' }).patches,
        structureMember({}, { label: 'Quib' }),
        link(entity(PRICE), 'Quib', entity(QUIB), false),
        ...(['Each time', 'Sets'] as const).map((label) => ({
          kind: 'addField',
          entity: entity(PRICE),
          field: { label, type: 'decimal', scale: 2 },
        })),
        {
          kind: 'addField',
          entity: entity(JOB),
          field: { label: 'Times', type: 'decimal', scale: 2 },
        },
      ]),
  },
  {
    name: 'How many sets a price stands for, from the order',
    draft: () => ({
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity(PRICE),
      value: {
        kind: 'derived',
        fieldId: field(`${PRICE}_sets`),
        expression: {
          kind: 'arithmetic',
          operator: 'multiply',
          left: { kind: 'field', fieldId: field(`${PRICE}_each_time`) },
          right: {
            kind: 'path',
            relationIds: [relation(`${PRICE}_parent`)],
            fieldId: field(`${JOB}_times`),
          },
        },
      },
    }),
  },
  {
    name: 'A price can stand for a set',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(JOB),
      states: [],
      transitions: [],
      stock: {
        lines: relation(`${PART}_parent`),
        sets: {
          thing: relation(`${PRICE}_quib`),
          quantity: field(`${PRICE}_sets`),
        },
      },
    }),
  },
  {
    name: 'The parts of a line count for the price they are a part of',
    draft: (authored) => declareCostPlanChoice(authored, entity(JOB)),
  },
];

test('SETS-1: what a set cost stands on its line, and the books agree', (t) =>
  withMakeWorld('line-stock-sets-books', STEPS, async (company) => {
    const w = await workshop(company);
    await w.enableAll();
    const frame = await w.item('FRAME');
    const wheel = await w.item('WHEEL');
    await (
      await w.buy([
        [frame, '10', '20'],
        [wheel, '30', '5'],
      ])
    ).receive();
    const quib = await w.create(QUIB, { name: 'Cart' });
    for (const [n, item, qty] of [
      ['1', frame, '1'],
      ['2', wheel, '2'],
    ] as const)
      await w.create(
        `${QUIB}_lines`,
        { line_number: n, qty },
        { parent: quib, item },
      );
    const job = await w.job('W-1', [], { times: '1' }, {}, false);
    const price = await w.create(
      PRICE,
      { line_number: '1', section: 'Carts', agreed: '500', each_time: '1' },
      { parent: job.id, quib },
    );
    const costs = async () => {
      const { partsFor } = await w.world.read(JOB, job.id);
      assert.ok(partsFor?.status === 'available', JSON.stringify(partsFor));
      return partsFor.parts.map(({ record, amount }) => [record, amount]);
    };
    let slip = '';

    await t.test('worked out from the order, the parts follow it', async () => {
      const now = async () => {
        const rows = await w.world.list(`northstar.app:query.${PART}_list`, {
          parentScope: {
            recordId: job.id,
            relationId: relation(`${PART}_parent`),
          },
        });
        return rows
          .map(({ values }) => Number(values[field(`${PART}_needed`)]))
          .sort((a, b) => a - b);
      };
      assert.deepEqual(await now(), [1, 2]);
      const done = await w.world.invoke(`${JOB}_update`, {
        recordId: job.id,
        expectedRevision: await company.revision(JOB, job.id),
        patch: { [field(`${JOB}_times`)]: '5' },
      });
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      assert.deepEqual(await now(), [5, 10]);
    });

    await t.test('5 frames and 10 wheels: 150.00, on the line', async () => {
      await company.move(JOB, job.id, 'open');
      const gained = await w.since();
      slip = await w.take(job.id);
      assert.match(await refused(w.take(job.id)), /left to take/u);
      assert.deepEqual(
        [await w.shelf(frame), await w.shelf(wheel)],
        ['5 / 100.00', '20 / 100.00'],
      );
      assert.deepEqual(await costs(), [[price, '150.00']]);
      const books = Object.values(await gained());
      assert.deepEqual(books.sort(), ['-150.00', '150.00']);
    });

    await t.test('a wheel comes back: 145.00', async () => {
      const gained = await w.since();
      await w.putBack(slip, ['0', '1']);
      assert.deepEqual(await costs(), [[price, '145.00']]);
      assert.deepEqual(Object.values(await gained()).sort(), ['-5.00', '5.00']);
      assert.equal(await w.shelf(wheel), '21 / 105.00');
      const page = await w.page(JOB, job.id);
      assert.match(page, /CAD 145\.00/u);
    });
  }));
