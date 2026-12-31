// postgres-suite: postgres-911 (estimate 130 s)
/**
 * OUTSIDE-1-A1 on PostgreSQL: a rule that is asked only of some records takes
 * nothing away from the others. The check for running clocks stays with those
 * the rule leaves out; and what a stage was reached with stays behind a bill
 * where the rule asked for it. A made-up company; no code names its types.
 */
// First: the made-up design below reads the application while it loads.
import '../helpers/use-books-design.js';

import assert from 'node:assert/strict';
import test from 'node:test';

import { compares, money, someLine } from '../helpers/asked-when-design.js';
import {
  AGREED,
  REPAIR,
  STANDS_STEPS,
} from '../helpers/billed-stands-fixture.js';
import { standsWorld } from '../helpers/billed-stands-world.js';
import { entity, field, relation } from '../helpers/proof-names.js';
import { DEAL, SECTION, WORK } from '../helpers/proof2-make-contract.js';
import { refused } from '../helpers/proof2-make-deal.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import type { Step } from '../helpers/three-in-one-setup.js';

const START = `${SECTION} Start work waits`;
/** The rule of the section, asked only where its project is worth over 1,000. */
const DEAR_PROJECT = compares(
  {
    kind: 'path',
    schemaVersion: 'v6',
    relationIds: [relation(`${SECTION}_project`)],
    fieldId: field(`${DEAL}_total_on_paper`),
  },
  'greaterThan',
  money('1000'),
);
const STEPS: readonly Step[] = [
  ...STANDS_STEPS.map((step) =>
    step.name.startsWith(START)
      ? {
          ...step,
          draft: (authored: Parameters<Step['draft']>[0]) => ({
            ...(step.draft(authored) as object),
            askedWhen: DEAR_PROJECT,
          }),
        }
      : step,
  ),
  {
    name: 'Nobody is clocked in, asked only above 1,000',
    draft: () => ({
      kind: 'guardMove',
      entity: entity(REPAIR),
      action: 'Cancel',
      requires: { kind: 'clocksStopped' },
      askedWhen: someLine(
        compares(
          {
            kind: 'field',
            schemaVersion: 'v6',
            fieldId: field(`${AGREED}_agreed`),
            select: 'value',
          },
          'greaterThan',
          money('1000'),
        ),
        relation(`${AGREED}_parent`),
      ),
    }),
  },
];

test(
  'a rule of some leaves the others what they had',
  {
    timeout: 1_200_000,
  },
  (t) => {
    assert.equal(
      STANDS_STEPS.filter(({ name }) => name.startsWith(START)).length,
      1,
    );
    return withMakeWorld('asked-kept', STEPS, async (w) => {
      const o = await standsWorld(w);

      await t.test(
        'a job the rule leaves out is not finished with a clock running',
        async () => {
          for (const agreed of ['500', '1500']) {
            const { id } = await o.repair(`Job ${agreed}`, [], agreed);
            await o.move(REPAIR, id, 'open');
            const { entryId, revision } = (
              await w.press(`${REPAIR}_clock_in`, { recordId: id })
            ).capabilityResult as { entryId: string; revision: number };
            assert.match(
              await o.go(id, 'cancel'),
              /clocked in/u,
              `OUTSIDE-1-A1 clock ${agreed}`,
            );
            assert.equal(await o.state(REPAIR, id), 'open');
            await w.press(`${REPAIR}_clock_out`, {
              recordId: id,
              arguments: { entryId, entryRevision: revision },
            });
            assert.equal(await o.go(id, 'cancel'), 'done');
          }
        },
      );

      /** A project worth so much, its section in work, and its work order. */
      const working = async (name: string, worth: string | null) => {
        const deal = await o.deal(name, [{ name: 'North', agreed: '8000' }]);
        if (worth !== null)
          await o.edit(DEAL, deal.id, { total_on_paper: worth });
        await o.move(DEAL, deal.id, 'agree');
        const section = deal.sections[0]!;
        const work = await o.startByHand(deal.id, section.id);
        await o.edit(WORK, work, { reason: 'Drawing withdrawn' });
        const bill = (await o.billUpTo(section, '40')).documentId;
        return { section, work, bill };
      };

      await t.test(
        'the work behind a bill stays where the rule asked for it, or nobody can tell',
        async () => {
          for (const worth of ['5000', null]) {
            const one = await working(`Kept ${String(worth)}`, worth);
            await o.issue(one.bill);
            assert.match(
              await refused(o.move(WORK, one.work, 'cancel')),
              /issued bill/u,
              `OUTSIDE-1-A1 behind ${String(worth)}`,
            );
          }
          const small = await working('Free', '500');
          await o.issue(small.bill);
          assert.equal(
            await refused(o.move(WORK, small.work, 'cancel')),
            'done',
            'OUTSIDE-1-A1 behind 500',
          );
        },
      );

      await t.test(
        'nor is a bill issued once that work is called off',
        async () => {
          const large = await working('Gone 5000', '5000');
          assert.equal(
            await refused(o.move(WORK, large.work, 'cancel')),
            'done',
          );
          await assert.rejects(o.issue(large.bill), 'OUTSIDE-1-A1 gone 5000');
          const small = await working('Gone 500', '500');
          assert.equal(
            await refused(o.move(WORK, small.work, 'cancel')),
            'done',
          );
          await o.issue(small.bill);
        },
      );

      await t.test('without work only the small one starts', async () => {
        for (const [worth, starts] of [
          ['1000', true],
          ['1000.01', false],
        ] as const) {
          const deal = await o.deal(`Start ${worth}`, [
            { name: 'North', agreed: '8000' },
          ]);
          await o.edit(DEAL, deal.id, { total_on_paper: worth });
          await o.move(DEAL, deal.id, 'agree');
          const said = await refused(
            o.move(SECTION, deal.sections[0]!.id, 'start_work'),
          );
          assert.equal(said === 'done', starts, said);
        }
      });
    });
  },
);
