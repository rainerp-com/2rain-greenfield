// postgres-suite: postgres-864 (estimate 110 s)
/**
 * ACCRUE-1 on PostgreSQL: 12 hours of finished outside work without a bill are
 * proposed from the record of the work, less what a bill took; a paper that says
 * its days gives each month its part; and one thing that is known in two ways is
 * asked for once. The work, its supplier and the bill are made-up types.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { EXPECTED } from '../../packages/canonical-model/src/expected-source.js';
import { applied } from '../helpers/books-ask-design.js';
import {
  BILLS,
  dayIn,
  expectedWorld,
  lastDayIn,
  sixBills,
  withExpected,
} from '../helpers/expected-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { firstOf, today } from '../helpers/monthly-books-world.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

const NS = 'northstar.app';
const WORK = `${NS}:entity.custom_glaze_job`;
const NOTE = `${NS}:entity.custom_fee_note`;
const glaze = (local: string) => `${NS}:field.custom_glaze_job_${local}`;
const note = (local: string) => `${NS}:field.custom_fee_note_${local}`;
const NAMES = `${NS}:relation.custom_fee_note_lines_glaze_job`;
const DONE_BY = `${NS}:relation.custom_glaze_job_done_by`;
const DESIGN = [
  {
    kind: 'addRecordType',
    label: 'Glaze job',
    companyOwnership: 'entityOwned',
    fields: [
      { type: 'text', label: 'Name' },
      { type: 'date', label: 'Finished on' },
      { type: 'decimal', label: 'Hours', scale: 2 },
      {
        type: 'money',
        label: 'Rate',
        currency: { kind: 'fixed', code: 'CAD' },
      },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: WORK,
    initial: 'Planned',
    states: ['Planned', 'Done', 'Dropped'].map((label) => ({ label })),
    transitions: [
      { label: 'Finish', from: 'Planned', to: 'Done' },
      { label: 'Drop', from: 'Done', to: 'Dropped', cancels: true },
    ],
  },
  {
    kind: 'addLink',
    entity: WORK,
    label: 'Done by',
    target: `${NS}:entity.custom_account`,
  },
  {
    kind: 'addLink',
    entity: `${NS}:entity.custom_fee_note_lines`,
    label: 'Glaze job',
    target: WORK,
  },
  {
    kind: 'addField',
    entity: NOTE,
    field: { type: 'date', label: 'From day' },
  },
  { kind: 'addField', entity: NOTE, field: { type: 'date', label: 'To day' } },
];
const RULES = [
  BILLS,
  {
    kind: 'declareExpected',
    label: 'Outside work',
    entity: WORK,
    day: glaze('finished_on'),
    party: DONE_BY,
    quantity: glaze('hours'),
    price: glaze('rate'),
    billed: NAMES,
    // Dropped is called off: naming it makes nothing owed.
    stages: ['done', 'dropped'].map(
      (stage) => `${NS}:state.custom_glaze_job_${stage}`,
    ),
  },
  {
    kind: 'declareExpected',
    label: 'Bills by their days',
    entity: NOTE,
    firstDay: note('from_day'),
    lastDay: note('to_day'),
  },
];

test(
  'finished work without a bill, and a paper that says its days, are owed at the end of each month, once',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'expected-done',
      'bill',
      async (w) => {
        const x = expectedWorld(w);
        const bill = sixBills(w);
        const key = (n: number) => firstOf(n).slice(0, 7);
        const open = async (since = -1) => {
          const company = await w.company();
          await w.pool.query(
            `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
             VALUES ($1,$2,$3,gen_random_uuid(),'2300','northstar.ledger:role.accrued_liability',true,'Costs owed')`,
            [...w.scope, company],
          );
          await setClosedThroughAsOwner(
            w.pool,
            'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
            [company, lastDayIn(since - 1)],
          );
          return company;
        };
        const work = async (
          company: string,
          day: string | null,
          hours = '12',
          moves: readonly ('finish' | 'drop')[] = ['finish'],
        ) => {
          const recordId = randomUUID();
          const made = await w.world.invoke('custom_glaze_job_create', {
            recordId,
            legalEntityId: company,
            values: {
              [glaze('name')]: 'Blue tiles',
              ...(day && { [glaze('finished_on')]: day }),
              [glaze('hours')]: hours,
              [glaze('rate')]: '95',
            },
            relations: { [DONE_BY]: w.party },
          });
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
          for (const [i, move] of moves.entries()) {
            const moved = await w.world.invoke(
              `custom_glaze_job_action_${move}`,
              { recordId, expectedRevision: i + 1 },
            );
            assert.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
          }
          return recordId;
        };
        const named = async (
          company: string,
          day: string,
          amount: string,
          job: string,
        ) =>
          (
            await w.document('fee_note', company, day, [
              { amount, links: { [NAMES]: job } },
            ])
          ).issue(amount);
        const rows = async (company: string) =>
          (await x.told(company)).filter(
            (row) => !row.includes(` ${lastDayIn(0)} `),
          );
        const drafted = async (company: string, answers = {}) => {
          const { rowId } = await x.rowAt(company, 'missing');
          const done = await x
            .press(company, rowId, 'draftExpected')
            .done({ account: '2300', ...answers });
          assert.equal(done.kind, 'done', JSON.stringify(done));
          return (done as { made: readonly { recordId: string }[] }).made[0]!
            .recordId;
        };

        await t.test(
          '12 hours at 95.00 without a bill: 1,140.00 on the account a person names once',
          async () => {
            const company = await open();
            const other = await open();
            await work(company, null);
            assert.deepEqual(await rows(company), [], 'it is not finished');
            const job = await work(company, dayIn(-1, '12'));
            const [row, ...more] = (await x.list(company)).rows;
            assert.equal(more.length, 0);
            assert.equal(row!.values[EXPECTED.amount], '1140.00');
            assert.match(
              String(row!.values[EXPECTED.why]),
              /^“Blue tiles” was finished on 12 .*: 12 at CAD 95\.00, before tax\. No paper that names it is in the books on /u,
            );
            const unsaid = await x
              .press(company, row!.rowId, 'draftExpected')
              .read({ account: '2300' });
            assert.match(
              JSON.stringify(unsaid),
              /Choose the account of the cost/u,
            );
            const draft = await drafted(company, { cost: '6000' });
            // The bill of the next month stops nothing.
            await named(company, today(), '1140', job);
            assert.equal(await x.post(draft, company), 'succeeded');
            await x.turnBack();
            const cost = await x.costIn(company, '6000');
            assert.deepEqual([cost[key(-1)], cost[key(0)]], [114_000, 0]);
            assert.deepEqual(await rows(other), []);
            // The account is known now; another job asks no more for it.
            await work(company, dayIn(-1, '20'), '2');
            await drafted(company);
          },
        );

        await t.test(
          'work in a stage the company did not choose is not owed, nor is work that is called off',
          async () => {
            const company = await open();
            await work(company, dayIn(-1, '12'), '12', []);
            assert.deepEqual(await rows(company), [], 'it is only planned');
            await work(company, dayIn(-1, '13'), '12', ['finish', 'drop']);
            assert.deepEqual(await rows(company), [], 'it is called off');
            await work(company, dayIn(-1, '14'), '2');
            assert.match((await rows(company)).join(), /Not here \| 190\.00$/u);
          },
        );

        await t.test(
          'a bill took a part of it: what is left is owed; the rest came and it is gone',
          async () => {
            const company = await open();
            const job = await work(company, dayIn(-1, '12'));
            await named(company, dayIn(-1, '20'), '475', job);
            assert.match((await rows(company)).join(), /Not here \| 665\.00$/u);
            await named(company, dayIn(-1, '21'), '665', job);
            assert.deepEqual(await rows(company), []);
          },
        );

        await t.test(
          'a paper of three months dated in the last: the months before it carry their days',
          async () => {
            const company = await open(-2);
            const paper = await w.document(
              'fee_note',
              company,
              today(),
              [{ amount: '900' }],
              undefined,
              undefined,
              {},
              {
                [note('from_day')]: firstOf(-2),
                [note('to_day')]: lastDayIn(0),
              },
            );
            await paper.issue('900');
            const days = (n: number) => Number(lastDayIn(n).slice(8));
            const all = days(-2) + days(-1) + days(0);
            const part = (n: number) => Math.floor((90_000 * n) / all);
            const [first, second] = [part(days(-2)), part(days(-2) + days(-1))];
            const { rows: found } = await x.list(company);
            assert.deepEqual(
              found.map(({ values }) => Number(values[EXPECTED.amount]) * 100),
              [first, second],
            );
            for (let n = 0; n < 2; n += 1)
              assert.equal(
                await x.post(await drafted(company), company),
                'succeeded',
              );
            await x.turnBack();
            const cost = await x.costIn(company, '6000');
            assert.deepEqual(
              [cost[key(-2)], cost[key(-1)], cost[key(0)]],
              [first, second - first, 90_000 - second],
            );
          },
        );

        await t.test(
          'the same supplier bills every month and finished work too: one row, and one draft',
          async () => {
            const company = await w.company();
            await bill.six(company);
            assert.match((await rows(company)).join(), /410\.00/u);
            await work(company, dayIn(-1, '12'));
            const both = (await x.list(company)).rows.filter(
              ({ values }) => values[EXPECTED.day] === lastDayIn(-1),
            );
            assert.deepEqual(
              both.map(({ values }) => values[EXPECTED.amount]),
              ['1140.00'],
            );
            const draft = await drafted(company, { cost: '6000' });
            assert.equal(await x.post(draft, company), 'succeeded');
            assert.deepEqual(
              (await rows(company)).map((row) => row.split(' | ').slice(3)),
              [['Posted for now', '1140.00']],
            );
          },
        );
      },
      false,
      { volume: LINEAGE_INSTALL_VOLUME } as never,
      (authored) =>
        withExpected(...RULES)(applied(authored as never, DESIGN) as never),
    );
  },
);
