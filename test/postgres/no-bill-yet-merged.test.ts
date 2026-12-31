// postgres-suite: postgres-869 (estimate 70 s)
/**
 * ACCRUE-1 on PostgreSQL: a supplier that was merged into another. Its bills,
 * what was said of it and what was drafted for it count for the one that stayed,
 * so its month is not missed a second time. And a bill in another currency than
 * usual is named beside what is missing.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { NO_BILL_YET } from '../../packages/canonical-model/src/no-bill-yet-source.js';
import { runMerge } from '../../packages/postgres-provider/src/record-merge-state.js';
import {
  BILLS,
  dayIn,
  noBillYetWorld,
  sixBills,
  withNoBillYet,
} from '../helpers/no-bill-yet-world.js';
import { firstOf } from '../helpers/monthly-books-world.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

const NS = 'northstar.app';
const ACCOUNT = `${NS}:entity.custom_account`;
const ITS_ACCOUNT = `${NS}:relation.custom_fee_note_account`;

test(
  'a supplier that was merged into another is expected once',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'no-bill-yet-merged',
      'bill',
      async (w) => {
        const x = await noBillYetWorld(w);
        const bill = sixBills(w);
        const last = firstOf(-1).slice(0, 7);
        const supplier = async (name: string) => {
          const recordId = randomUUID();
          const made = await w.world.invoke('custom_account_create', {
            recordId,
            values: { [`${NS}:field.custom_account_name`]: name },
            relations: {},
          });
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
          return recordId;
        };
        /** As the merge archives the one that goes, without its questions. */
        const merge = async (from: string, into: string) => {
          const done = await runMerge(
            {
              entityId: ACCOUNT,
              recordId: from,
              into,
              stockTransactionId: null,
              prepare: () => Promise.resolve(),
              checked: false,
            },
            () =>
              w.world.invoke('custom_account_archive', {
                recordId: from,
                expectedRevision: 1,
              }),
          );
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };

        await t.test(
          'the bill of last month came under the one that stayed: the other one misses nothing',
          async () => {
            const company = await w.company();
            const [old, kept] = [
              await supplier('Moss'),
              await supplier('Moss Ltd'),
            ];
            await bill.six(company, 1, undefined, { [ITS_ACCOUNT]: old });
            await bill.bill(company, dayIn(-1), '432', { [ITS_ACCOUNT]: kept });
            assert.deepEqual(await x.at(company, -1), ['Not here 410.00']);
            await merge(old, kept);
            assert.deepEqual(
              await x.at(company, -1),
              [],
              'the supplier that was merged away misses its bill',
            );
            assert.equal((await x.costIn(company, '6000'))[last], 43_200);
          },
        );

        await t.test(
          'what was posted for the one that went is there once, under the name of the one that stayed, and its bill can take it out',
          async () => {
            const company = await w.company();
            const [old, kept] = [
              await supplier('Fern'),
              await supplier('Fern Ltd'),
            ];
            await bill.six(company, 1, undefined, { [ITS_ACCOUNT]: old });
            const draft = await x.draft(company);
            assert.equal(await x.post(draft, company), 'succeeded');
            await merge(old, kept);
            const row = await x.rowAt(company, 'stands');
            assert.equal(row.values[NO_BILL_YET.with], 'Fern Ltd');
            assert.deepEqual(await x.at(company, -1), [
              'Posted for now 410.00',
            ]);
            await bill.bill(company, dayIn(-1), '432', { [ITS_ACCOUNT]: kept });
            const opposite = await x.draft(company, 'both');
            assert.equal(await x.post(opposite, company), 'succeeded');
            assert.equal((await x.costIn(company, '6000'))[last], 43_200);
          },
        );

        await t.test(
          'the usual supplier bills in another currency this time: the row says so',
          async () => {
            const company = await w.company();
            await bill.six(company);
            await useOtherCurrencies(w.pool, company, {
              USD: [[dayIn(-1), '1.35']],
            });
            await bill.bill(
              company,
              dayIn(-1),
              '300',
              {},
              { [`${NS}:field.custom_fee_note_currency`]: 'USD' },
            );
            assert.deepEqual(await x.at(company, -1), ['Not here 410.00']);
            assert.match(
              await x.noteAt(company, 'missing'),
              /USD 300\.00 came in this month in another currency/u,
            );
          },
        );
      },
      false,
      { volume: LINEAGE_INSTALL_VOLUME } as never,
      withNoBillYet(BILLS),
    );
  },
);
