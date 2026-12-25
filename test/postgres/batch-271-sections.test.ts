// postgres-suite: postgres-465 (estimate 200 s)
/**
 * BATCH-271, joined tests on PostgreSQL: what one piece calls "belongs to" is
 * what the other one calls so. SECTIONS-ONE-BILL-1 puts the shares of records
 * that belong together on one draft; BILLED-STANDS-1 holds a record by the
 * bills of what belongs to it. And the total "billed so far" of a section
 * (MADE-PLAN-1) says what the panel of its own page says.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  draftMadeTotal,
  madeTotalOffers,
} from '../../packages/customization/src/index.js';
import {
  FREE_STEPS,
  LOANER,
  REPAIR,
  STANDS_STEPS,
} from '../helpers/billed-stands-fixture.js';
import { standsWorld } from '../helpers/billed-stands-world.js';
import { BILL, DEAL, SECTION, WORK } from '../helpers/proof2-make-contract.js';
import { refused } from '../helpers/proof2-make-deal.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { recordTables } from '../helpers/sections-tables.js';
import { entity, field, type Step } from '../helpers/three-in-one-setup.js';

/** The currency of a section is set once: its total is read in it. */
const settled: Step = {
  name: 'The currency of a section stays',
  draft: () => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity(SECTION),
    value: { kind: 'createOnly', fieldId: field(`${SECTION}_currency`) },
  }),
};
const totals: Step = {
  name: 'Sections show what was billed so far',
  draft: (authored) => {
    const change = draftMadeTotal(
      madeTotalOffers(normalizeApplicationPackage(authored as never)),
      {
        entityId: entity(SECTION),
        madeEntityId: entity(BILL),
        measure: 'amount',
        label: 'Invoiced up to now',
      },
    );
    assert.ok(change, 'the total of what its button billed is not offered');
    return change as ReturnType<Step['draft']>;
  },
};

test('a section moved to another job', { timeout: 1_200_000 }, (t) =>
  withMakeWorld(
    'batch-271-sections',
    [...STANDS_STEPS, settled, totals],
    async (w) => {
      const o = await standsWorld(w);
      /** Agreed, each section in work by a work order of the section alone. */
      const working = async (
        name: string,
        sections: readonly { name: string; agreed: string }[],
      ) => {
        const deal = await o.deal(name, sections);
        await o.move(DEAL, deal.id, 'agree');
        for (const { id } of deal.sections) {
          await o.create(WORK, { name: 'Alone' }, { section: id });
          await o.move(SECTION, id, 'start_work');
        }
        return deal;
      };
      await t.test(
        'its bill holds the job it is a part of now, and its next share stands on that job’s draft',
        async () => {
          const a = await working('Job A', [
            { name: 'North', agreed: '8000' },
            { name: 'South', agreed: '2000' },
          ]);
          const b = await working('Job B', [{ name: 'East', agreed: '500' }]);
          const [north, south] = a.sections;
          const bill = await o.issue(
            (await o.billUpTo(south!, '40')).documentId,
          );
          /** The total on the section's page, and what the panel there says. */
          const billed = async (id: string) => {
            const page = await w.page(SECTION, id);
            return [
              /Invoiced up to now (?:CAD )?([\d,]+\.\d\d)/u.exec(page)?.[1],
              /Billed so far .*?([\d,]+\.\d\d)/u.exec(page)?.[1],
            ];
          };
          const same = (amount: string) => [amount, amount];
          const differ = 'the total and the panel of a section differ';
          assert.deepEqual(await billed(south!.id), same('800.00'), differ);
          assert.deepEqual(await billed(north!.id), same('0.00'), differ);
          const sections = (await recordTables(w.pool))(SECTION);
          await w.pool.query(
            `UPDATE ${sections.name} SET ${sections.link('project')}=$1 WHERE record_id=$2`,
            [b.id, south!.id],
          );
          const said = await refused(o.move(DEAL, b.id, 'back_to_quote'));
          assert.notEqual(said, 'done', 'a job with 800.00 billed is a quote');
          assert.ok(said.includes(await o.number(bill)), said);
          const mine = (await o.billUpTo(north!, '10')).documentId;
          const next = (await o.billUpTo(south!, '100')).documentId;
          const east = (await o.billUpTo(b.sections[0]!, '100')).documentId;
          assert.equal(next, east, 'the parts of one job stand on two drafts');
          assert.notEqual(mine, next, 'two jobs stand on one draft');
          assert.deepEqual(
            [await o.draftTotal(mine), await o.draftTotal(next)],
            ['800.00', '1700.00'],
          );
          await o.issue(next);
          // Moved, and billed with the parts of the other job: still its own.
          assert.deepEqual(await billed(south!.id), same('2,000.00'), differ);
          assert.deepEqual(
            await billed(b.sections[0]!.id),
            same('500.00'),
            differ,
          );
          assert.equal(
            await refused(o.move(DEAL, a.id, 'back_to_quote')),
            'done',
            'the job it left is held by its bill',
          );
          // Moved while its share stands on a draft: it keeps that draft, and
          // the note no longer says that the two belong together.
          const c = await working('Job C', [
            { name: 'Left', agreed: '1000' },
            { name: 'Right', agreed: '1000' },
          ]);
          const [left, right] = c.sections;
          const first = (await o.billUpTo(left!, '40')).documentId;
          const beside = await o.billUpTo(right!, '40');
          assert.equal(beside.documentId, first);
          assert.match(
            JSON.stringify(beside.notes),
            /CAD 400\.00 of that bills other records that belong together with/u,
          );
          await w.pool.query(
            `UPDATE ${sections.name} SET ${sections.link('project')}=$1 WHERE record_id=$2`,
            [a.id, right!.id],
          );
          const moved = await o.billUpTo(right!, '100');
          assert.equal(moved.documentId, first);
          assert.equal(await o.draftTotal(first), '1400.00');
          assert.match(
            JSON.stringify(moved.notes),
            /CAD 400\.00 of that bills other records that do not all belong together with/u,
            'a moved section is said to belong together with the job it left',
          );
        },
      );
    },
  ),
);

test('two jobs for one machine', { timeout: 1_200_000 }, (t) =>
  withMakeWorld('batch-271-machine', FREE_STEPS, async (w) => {
    const o = await standsWorld(w);
    await t.test(
      'the machine is only lent to them: each has a draft of its own',
      async () => {
        const loaner = await o.create(LOANER, { name: 'Loaner' });
        const drafts: string[] = [];
        for (const [name, agreed] of [
          ['Fix 1', '150'],
          ['Fix 2', '250'],
        ] as const) {
          const job = await o.repair(name, [], agreed, { loaner });
          await o.move(REPAIR, job.id, 'open');
          drafts.push((await o.billAgreed(job, '40')).documentId);
        }
        assert.notEqual(
          drafts[0],
          drafts[1],
          'two jobs for one machine stand on one draft',
        );
        assert.deepEqual(
          await Promise.all(drafts.map((draft) => o.draftTotal(draft))),
          ['60.00', '100.00'],
        );
      },
    );
  }),
);
