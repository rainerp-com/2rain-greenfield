// postgres-suite: postgres-862 (estimate 120 s)
/**
 * ACCRUE-1 on PostgreSQL: a bill that stays away for two months keeps standing in
 * the costs of each; what other parts of the books write themselves is never
 * expected here; a record of a made-up type without money is missed too; and a
 * draft that was made again counts once.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { NO_BILL_YET } from '../../packages/canonical-model/src/no-bill-yet-source.js';
import { monthWords } from '../../packages/canonical-model/src/monthly-books.js';
import { applied } from '../helpers/books-ask-design.js';
import {
  BILLS,
  dayIn,
  noBillYetWorld,
  lastDayIn,
  sixBills,
  withNoBillYet,
} from '../helpers/no-bill-yet-world.js';
import { firstOf } from '../helpers/monthly-books-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

const NS = 'northstar.app';
const kiln = (local: string) => `${NS}:field.custom_kiln_report_${local}`;
const KILN_REPORT = {
  kind: 'addRecordType',
  label: 'Kiln report',
  companyOwnership: 'entityOwned',
  fields: [
    { type: 'text', label: 'Name' },
    { type: 'date', label: 'Read on' },
  ],
};
const REPORTS = {
  kind: 'declareNoBillYet',
  label: 'Kiln reports',
  entity: `${NS}:entity.custom_kiln_report`,
  day: kiln('read_on'),
};

test(
  'what stays away is carried, what others book is left alone, and any record can be missed',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'no-bill-yet-carry',
      'bill',
      async (w) => {
        const x = await noBillYetWorld(w);
        const bill = sixBills(w);
        const key = (n: number) => firstOf(n).slice(0, 7);
        const owed = async (company: string) =>
          (await x.told(company)).filter(
            (row) => row.includes(' | 6000 | ') && !row.includes(lastDayIn(0)),
          );

        await t.test(
          'missing in two months: each month carries 410.00 of every bill that is owed at its end',
          async () => {
            const company = await w.company();
            // Six equal ones, so that each month's average is the same.
            await bill.six(company, 2, '410');
            const row = (month: number, end: number) =>
              `${monthWords(firstOf(month))} | ${lastDayIn(end)} | 6000 | Not here | 410.00`;
            assert.deepEqual(
              (await owed(company)).sort(),
              [row(-2, -2), row(-2, -1), row(-1, -1)].sort(),
            );
            for (let n = 0; n < 3; n += 1) {
              const { rowId } = await x.rowAt(company, 'missing');
              const done = await x
                .press(company, rowId, 'draftNoBillYet')
                .done({ account: '2300' });
              assert.equal(done.kind, 'done', JSON.stringify(done));
              const [made] = (done as { made: readonly { recordId: string }[] })
                .made;
              assert.equal(await x.post(made!.recordId, company), 'succeeded');
            }
            await x.turnBack();
            const cost = await x.costIn(company, '6000');
            assert.deepEqual(
              [cost[key(-2)], cost[key(-1)], cost[key(0)]],
              // The last month: 410.00 back, 410.00 again, and its own 410.00.
              [41_000, 82_000 - 41_000, -82_000],
            );
          },
        );

        await t.test(
          'without one list, each in turn: never another figure, and never a row gone without a word',
          async () => {
            const company = await w.company();
            await bill.six(company);
            assert.equal((await owed(company)).length, 1);
            const { asked } = await oneListAway({
              admin: w.pool,
              gateway: w.app.queryGateway,
              run: (work) =>
                w.app.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  (view) => work(view as never),
                ),
              company,
            });
            assert.ok(asked.includes('northstar.nobillyet:source.not_here'));
          },
        );

        await t.test(
          'the draft was archived: it can be made again, under another ID',
          async () => {
            const company = await w.company();
            await bill.six(company);
            const made: string[] = [];
            for (let n = 0; n < 2; n += 1) {
              const { rowId } = await x.rowAt(company, 'missing');
              const done = await x
                .press(company, rowId, 'draftNoBillYet')
                .done({ account: '2300' });
              made.push(
                (done as { made: readonly { recordId: string }[] }).made[0]!
                  .recordId,
              );
              if (n === 0) await x.archive(made[0]!);
            }
            assert.notEqual(made[0], made[1]);
            assert.equal(await x.post(made[1]!, company), 'succeeded');
          },
        );

        await t.test(
          'journals by hand and papers of goods are not expected',
          async () => {
            const company = await w.company();
            await w.pool.query(
              `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
               VALUES ($1,$2,$3,gen_random_uuid(),'1010','northstar.ledger:role.cash',true,'Bank')`,
              [...w.scope, company],
            );
            for (let n = -7; n < -1; n += 1) {
              const rent = await w.journal(
                company,
                [
                  ['6900', 'debit', '850'],
                  ['1010', 'credit', '850'],
                ],
                {},
                { date: dayIn(n) },
              );
              await rent.post();
            }
            assert.deepEqual(await owed(company), []);
            const goods = await w.company();
            await bill.six(goods);
            assert.equal((await owed(goods)).length, 1);
            // The account of these papers becomes one of goods.
            await w.pool.query(
              `INSERT INTO platform.ledger_origin_accounts SELECT tenant_id,environment_id,company_id,account_id
                 FROM platform.ledger_accounts WHERE company_id=$1 AND account_code='2000'`,
              [goods],
            );
            assert.deepEqual(await owed(goods), []);
          },
        );

        await t.test(
          'a report that comes every month and has no money is missed; nothing can be drafted for it',
          async () => {
            const company = await w.company();
            const other = await w.company();
            for (let n = -7; n < -1; n += 1) {
              const made = await w.world.invoke('custom_kiln_report_create', {
                recordId: randomUUID(),
                legalEntityId: company,
                values: {
                  [kiln('name')]: `Report ${String(n)}`,
                  [kiln('read_on')]: dayIn(n, '05'),
                },
                relations: {},
              });
              assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            }
            const { rows } = await x.list(company);
            const found = rows.find(({ values }) =>
              String(values[NO_BILL_YET.day]).startsWith(key(-1)),
            );
            assert.ok(found, JSON.stringify(rows));
            assert.equal(
              found.values[NO_BILL_YET.month],
              monthWords(firstOf(-1)),
            );
            assert.equal(found.values[NO_BILL_YET.amount] ?? null, null);
            assert.match(
              String(found.values[NO_BILL_YET.why]),
              /^It came in 6 of the 6 months before, the last one is of 5 /u,
            );
            const no = await x
              .press(company, found.rowId, 'draftNoBillYet')
              .read({ account: '2300' });
            assert.equal(no.kind, 'refused', JSON.stringify(no));
            assert.deepEqual(await x.told(other), []);
          },
        );
      },
      false,
      { volume: LINEAGE_INSTALL_VOLUME } as never,
      (authored) =>
        withNoBillYet(
          BILLS,
          REPORTS,
        )(applied(authored as never, [KILN_REPORT]) as never),
    );
  },
);
