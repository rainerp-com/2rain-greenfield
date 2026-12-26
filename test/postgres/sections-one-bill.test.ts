// postgres-suite: postgres-579 (estimate 200 s)
/**
 * SECTIONS-ONE-BILL-1 on PostgreSQL: work agreed in sections, as PROOF-2 sets
 * it up with the changes of Customize. What is billed in shares stands on one
 * draft for each customer, and one press makes the work order of every section
 * with the tasks the section's own button copies. Every press goes through the
 * operation its page sends.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { shareDraftKey } from '../../packages/postgres-provider/src/docgen-open-drafts.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  BILL,
  CONTRACT_STEPS,
  DEAL,
  WORK,
} from '../helpers/proof2-make-contract.js';
import {
  office,
  refused,
  type Priced,
  type Task,
} from '../helpers/proof2-make-deal.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { N, entity } from '../helpers/proof-names.js';

type Office = ReturnType<typeof office>;
const task = (name: string, planned: string, person: string): Task => ({
  task: name,
  planned,
  person,
  note: `Note of ${name}`,
});
const THREE: readonly Priced[] = [
  {
    name: 'North',
    agreed: '8000',
    tasks: [task('Weld', '8.4', 'Ana'), task('Grind', '1.25', 'Ben')],
  },
  { name: 'South', agreed: '2000', tasks: [task('Paint', '3', 'Ana')] },
  { name: 'Notes', agreed: '100' },
];
/** Agreed, and each section in work, so that it can be billed. */
async function working(o: Office, name: string, sections: readonly Priced[]) {
  const deal = await o.deal(name, sections);
  await o.move(DEAL, deal.id, 'agree');
  for (const { id } of deal.sections) await o.startByHand(deal.id, id);
  return deal;
}
const names = (rows: readonly { readonly values: object }[]) =>
  rows
    .map((row) =>
      String((row.values as Record<string, unknown>)[`${N}field.${WORK}_name`]),
    )
    .sort();

test(
  'sections of one customer: one draft, and one press for the work orders',
  {
    timeout: 1_200_000,
  },
  (t) =>
    withMakeWorld('sections-one-bill', CONTRACT_STEPS, async (w) => {
      await w.books();
      const customer = await w.party('Customer A');
      const a = office(w, customer);
      const b = office(w, await w.party('Customer B'));

      await t.test(
        '2,400.00 and 1,500.00 make one draft of 3,900.00, 700.00 more makes 4,600.00, and pressed again nothing',
        async () => {
          const deal = await working(a, 'One', [
            { name: 'A', agreed: '2400' },
            { name: 'B', agreed: '1500' },
            { name: 'C', agreed: '700' },
          ]);
          const [one, two, three] = deal.sections;
          const first = await a.billUpTo(one!, '100');
          assert.equal(first.notes?.length ?? 0, 0, 'a draft of its own');
          const second = await a.billUpTo(two!, '100');
          assert.equal(second.documentId, first.documentId);
          assert.equal(await a.drafted(first.documentId), '3900.00');
          assert.match(
            String(second.notes),
            /It stands on the draft bill .*of CAD 3900\.00.*\. CAD 2400\.00 of that bills other records that belong together with One B: whoever issues it issues that too\./u,
          );
          // A second job of the same customer has a draft of its own, and so has
          // another customer's.
          const job = await working(a, 'Two', [
            { name: 'A', agreed: '5' },
            { name: 'B', agreed: '6' },
          ]);
          const own = [];
          for (const section of job.sections)
            own.push((await a.billUpTo(section, '100')).documentId);
          assert.equal(new Set(own).size, 1);
          assert.notEqual(
            own[0],
            first.documentId,
            'two jobs of one customer stand on one draft',
          );
          assert.equal(await a.drafted(own[0]!), '11.00');
          const other = await working(b, 'Other', [
            { name: 'A', agreed: '50' },
          ]);
          const theirs = await b.billUpTo(other.sections[0]!, '100');
          assert.notEqual(theirs.documentId, first.documentId);
          assert.equal(await b.drafted(theirs.documentId), '50.00');
          assert.doesNotMatch(
            String(await a.shown(BILL, first.documentId, 'name')),
            /2,?400|3,?900/u,
            'the name of the draft keeps the amount of the first section',
          );
          const third = await a.billUpTo(three!, '100');
          assert.equal(third.documentId, first.documentId);
          for (const section of deal.sections)
            assert.match(
              await refused(a.billUpTo(section, '100')),
              /Nothing new to bill/u,
            );
          assert.equal(await a.drafted(first.documentId), '4600.00');

          const net = await a.since();
          await a.issue(first.documentId);
          assert.deepEqual(await net(), {
            receivable: '4600.00',
            revenue: '-4600.00',
          });
          // An issued bill takes nothing more: the next share starts a draft.
          const later = await working(a, 'Later', [
            { name: 'A', agreed: '10' },
          ]);
          const next = await a.billUpTo(later.sections[0]!, '100');
          assert.notEqual(next.documentId, first.documentId);
          assert.equal(await a.drafted(next.documentId), '10.00');
          await a.issue(next.documentId);

          // Undo: the three are due again, once, and on one draft again.
          assert.equal(await a.voided(BILL, first.documentId), 'succeeded');
          const again = new Set<string>();
          for (const section of deal.sections)
            again.add((await a.billUpTo(section, '100')).documentId);
          assert.equal(again.size, 1);
          assert.equal(await a.drafted([...again][0]!), '4600.00');
          await a.issue([...again][0]!);
        },
      );

      await t.test(
        'two people bill two sections at the same moment: one draft',
        async () => {
          const customer = await w.party('Customer P');
          const a = office(w, customer);
          const deal = await working(a, 'Race', [
            { name: 'A', agreed: '100' },
            { name: 'B', agreed: '20' },
            { name: 'C', agreed: '3' },
          ]);
          const { rows: of } = await w.pool.query<{ t: string; e: string }>(
            'SELECT tenant_id::text AS t, environment_id::text AS e FROM platform.ledger_companies LIMIT 1',
          );
          const holder = await w.pool.connect();
          const pressing: ReturnType<Office['billUpTo']>[] = [];
          try {
            // The key is held until all three presses stand before it.
            await holder.query(
              'SELECT pg_advisory_lock(hashtextextended($1,0))',
              [
                shareDraftKey(
                  [of[0]!.t, of[0]!.e],
                  COMPANY,
                  entity(BILL),
                  customer,
                  'CAD',
                  JSON.stringify([deal.id]),
                ),
              ],
            );
            const { rows: mine } = await holder.query<{ pid: number }>(
              'SELECT pg_backend_pid() AS pid',
            );
            for (const section of deal.sections)
              pressing.push(a.billUpTo(section, '100'));
            void Promise.allSettled(pressing);
            const until = performance.now() + 20_000;
            for (;;) {
              const { rows } = await w.pool.query<{ waiting: number }>(
                `SELECT count(*)::int AS waiting FROM pg_locks k JOIN pg_locks h
         ON (h.locktype,h.classid,h.objid,h.objsubid)=(k.locktype,k.classid,k.objid,k.objsubid)
       WHERE k.locktype='advisory' AND NOT k.granted AND h.granted AND h.pid=$1`,
                [mine[0]!.pid],
              );
              if (rows[0]!.waiting === deal.sections.length) break;
              assert.ok(
                performance.now() < until,
                'the presses do not wait for one another before they look for the draft',
              );
              await new Promise((done) => setTimeout(done, 25));
            }
          } finally {
            await holder.query('SELECT pg_advisory_unlock_all()');
            holder.release();
          }
          const made = await Promise.all(pressing);
          assert.equal(
            new Set(made.map(({ documentId }) => documentId)).size,
            1,
            'presses at the same moment made more than one draft',
          );
          assert.equal(await a.drafted(made[0]!.documentId), '123.00');
          await a.issue(made[0]!.documentId);
        },
      );

      await t.test(
        'a draft that a person typed is not joined; a share taken off it leaves the others',
        async () => {
          const customer = await w.party('Customer T');
          const a = office(w, customer);
          const typed = await w.create(
            BILL,
            { name: 'By hand', currency: 'CAD' },
            { customer },
          );
          const deal = await working(a, 'Apart', [
            { name: 'A', agreed: '100' },
            { name: 'B', agreed: '40' },
          ]);
          const [one, two] = deal.sections;
          const first = await a.billUpTo(one!, '100');
          assert.notEqual(first.documentId, typed, 'a typed draft was joined');
          await a.billUpTo(two!, '50');
          assert.equal(await a.drafted(first.documentId), '120.00');
          // Another percent drafts the same share again, on the same draft.
          await a.billUpTo(two!, '100');
          assert.equal(await a.drafted(first.documentId), '140.00');
          await a.issue(first.documentId);
        },
      );

      await t.test(
        'one press makes two work orders with 2 and 1 tasks, says which section gets none, and names them before the yes',
        async () => {
          const deal = await a.deal('Work', THREE);
          await a.move(DEAL, deal.id, 'agree');
          const made = (await a.makeWorks(deal.id)).capabilityResult as {
            raised: readonly string[];
            notes: readonly string[];
          };
          assert.equal(made.raised.length, 2);
          assert.deepEqual(made.notes, [
            'Made 2, one for each linked record.',
            'Nothing is made for Work Notes: there are no lines to copy.',
          ]);
          const tasks: Record<string, readonly string[]> = {};
          for (const { recordId, values } of await a.worksOf('Work '))
            tasks[String(values[`${N}field.${WORK}_name`])] = (
              await a.linesOf(WORK, recordId)
            )
              .map(({ values: line }) =>
                ['task', 'planned', 'person', 'note']
                  .map((key) => String(line[`${N}field.${WORK}_lines_${key}`]))
                  .join(' | '),
              )
              .sort();
          assert.deepEqual(tasks, {
            'Work North': [
              'Grind | 1.25 | Ben | Note of Grind',
              'Weld | 8.40 | Ana | Note of Weld',
            ],
            'Work South': ['Paint | 3.00 | Ana | Note of Paint'],
          });
          // Undo: cancelled, the press works again, and once.
          for (const { recordId } of await a.worksOf('Work ')) {
            await a.edit(WORK, recordId, { reason: 'Drawing withdrawn' });
            await a.move(WORK, recordId, 'cancel');
          }
          const said = await Promise.all(
            [0, 1].map(() => refused(a.makeWorks(deal.id))),
          );
          assert.equal(
            said.filter((one) => one === 'done').length,
            1,
            String(said),
          );
          const live = (await a.worksOf('Work ')).filter(
            (row) => a.stateOf(row) !== 'cancelled',
          );
          assert.deepEqual(names(live), ['Work North', 'Work South']);
          assert.equal(
            (await a.linesOf(WORK, live[0]!.recordId)).length +
              (await a.linesOf(WORK, live[1]!.recordId)).length,
            3,
            'the new work orders have no tasks',
          );
          assert.match(
            await refused(a.makeWorks(deal.id)),
            /there is nothing to make/u,
          );
        },
      );

      await t.test(
        'only one of two is cancelled: that one is made again, by either button, and a finished one still counts',
        async () => {
          const deal = await a.deal('Half', THREE.slice(0, 2));
          await a.move(DEAL, deal.id, 'agree');
          await a.makeWorks(deal.id);
          const [north, south] = deal.sections;
          const works = await a.worksOf('Half ');
          const of = (name: string) =>
            works.find(
              (row) => String(row.values[`${N}field.${WORK}_name`]) === name,
            )!.recordId;
          await a.edit(WORK, of('Half North'), { reason: 'Again' });
          await a.move(WORK, of('Half North'), 'cancel');
          await a.move(WORK, of('Half South'), 'start');
          for (const line of await a.linesOf(WORK, of('Half South')))
            await a.edit(`${WORK}_lines`, line.recordId, {
              status: `${N}option.${WORK}_lines_status_done`,
            });
          await a.move(WORK, of('Half South'), 'finish');
          assert.match(
            await refused(a.makeWork(south!.id)),
            /this record already raised one/u,
          );
          await a.makeWork(north!.id);
          assert.match(
            await refused(a.makeWorks(deal.id)),
            /there is nothing to make/u,
          );
          assert.equal((await a.worksOf('Half ')).length, 3);
        },
      );
    }),
);
