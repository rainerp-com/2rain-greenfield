// postgres-suite: postgres-353 (estimate 150 s)
/**
 * BATCH-272: the supplier's tax (SALES-TAX-T7A) in the tax report (T8), on one
 * application: a printed tax, a credit after another account was chosen for the
 * tax, and lines by hand that say "claimed back" or "payment". Every rate, name
 * and number is invented: tax A 10 %, tax B 4 %.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { postDueReversals } from '../../packages/postgres-provider/src/ledger-scheduled-reversals.js';
import type { TaxReportFigure } from '../../packages/postgres-provider/src/tax-report.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  dayOf,
  T,
  withSupplierCredit,
} from '../helpers/supplier-credit-world.js';
import { supplierTaxApplication } from '../helpers/supplier-tax-design.js';
import { supplierTaxShop, TAX_A } from '../helpers/supplier-tax-world.js';

const NS = 'northstar.app:';
const HEAD = 'bookkeeping_draft';
const LINE = 'bookkeeping_draft_line';
const MARCH = { from: '2026-03-01', through: '2026-03-31' };

test(
  'BATCH-272: the tax of suppliers and the tax report',
  { timeout: 900_000 },
  async (t) => {
    await withSupplierCredit(
      'batch-272-joined',
      async (w) => {
        const shop = await supplierTaxShop(w);
        const { op, taxes } = shop;
        await taxes.account('2300', [TAX_A], 'tax_payable');
        await w.account('1000', 'cash');
        const read = async (
          period: { from: string; through: string } | undefined,
          behind?: TaxReportFigure,
        ) => {
          const answer = await w.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              w.runtime.taxReport.read(view, {
                company: COMPANY,
                ...(period ?? { from: dayOf(), through: dayOf() }),
                ...(behind && { behind }),
              }),
          );
          assert.ok(answer.kind === 'report', JSON.stringify(answer));
          return answer;
        };
        const taxA = async (period?: typeof MARCH) => {
          const row = (await read(period)).taxes.find((r) => r.tax === TAX_A);
          return row && [row.claimed, row.claimedByHand, row.difference];
        };
        const accounts = async (period?: typeof MARCH) => {
          const report = await read(period);
          assert.equal(report.ties, true, JSON.stringify(report.broken));
          return report.accounts.map((r) => [
            r.code,
            r.bills,
            r.hand,
            r.movement,
          ]);
        };
        /** A journal by hand: account, side, amount, and what the tax line is. */
        const byHand = async (
          lines: readonly (readonly [
            account: string,
            side: 'debit' | 'credit',
            amount: string,
            use?: 'claimed_back' | 'payment',
          ])[],
        ) => {
          const id = randomUUID();
          const tax = `${NS}field.custom_${LINE}_tax`;
          const done = async (work: Promise<{ outcome: string }>) =>
            assert.equal((await work).outcome, 'succeeded');
          await done(
            w.world.invoke(HEAD + '_create', {
              recordId: id,
              legalEntityId: COMPANY,
              relations: {},
              values: {
                [`${NS}field.${HEAD}_kind`]: `${NS}option.${HEAD}_kind_manual`,
                [`${NS}field.${HEAD}_currency`]: 'CAD',
                [`${NS}field.${HEAD}_date`]: '2026-03-20',
              },
            }),
          );
          for (const [i, [account, side, amount, use]] of lines.entries())
            await done(
              w.world.invoke(LINE + '_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                relations: { [`${NS}relation.${LINE}_draft`]: id },
                values: {
                  [`${NS}field.${LINE}_number`]: String(i + 1),
                  [`${NS}field.${LINE}_account_code`]: account,
                  [`${NS}field.${LINE}_side`]: `${NS}option.${LINE}_side_${side}`,
                  [`${NS}field.${LINE}_amount`]: amount,
                  ...(use && {
                    [tax]: 'Tax A',
                    [`${tax}_use`]: `${NS}option.custom_${LINE}_tax_use_${use}`,
                  }),
                },
              }),
            );
          await done(
            w.world.invoke(HEAD + '_ready', {
              recordId: id,
              expectedRevision: 1,
            }),
          );
          await done(
            w.world.invoke(HEAD + '_post', {
              recordId: id,
              expectedRevision: 2,
            }),
          );
          return id;
        };

        await t.test(
          'a tax as the supplier printed it is the one the report shows, and it ties',
          async () => {
            const lot = await shop.bought('10', '5');
            await w.confirm(
              await shop.draft(lot, '10', '5', '50', 'ONLY-A', 'Tax A 5.01'),
              op.issueBill,
            );
            assert.deepEqual(await taxA(), ['5.01', '0.00', '-5.01']);
            assert.deepEqual(await accounts(), [
              ['1300', '5.01', '0.00', '5.01'],
            ]);
          },
        );

        await t.test(
          'billed on 1300, the account is 1320 now, and the goods are credited: 1300 is back and 1320 untouched',
          async () => {
            const lot = await shop.bought('10', '5');
            await w.confirm(
              await shop.draft(lot, '10', '5', '50', 'ONLY-A'),
              op.issueBill,
            );
            assert.deepEqual(await accounts(), [
              ['1300', '10.01', '0.00', '10.01'],
            ]);
            const sent = await shop.back(lot, '10');
            await taxes.move(TAX_A, '1320');
            const credit = await shop.credit(sent, '10', '50');
            await w.confirm(credit, op.issueCredit);
            assert.deepEqual(
              await accounts(),
              [['1300', '5.01', '0.00', '5.01']],
              'the credit did not go to the account of its bill',
            );
            await w.voidIt(T.credit, credit);
            assert.deepEqual(await accounts(), [
              ['1300', '10.01', '0.00', '10.01'],
            ]);
          },
        );

        await t.test(
          'claimed back by hand has its own figure; a payment has none; neither is in the difference',
          async () => {
            assert.equal(await taxA(MARCH), undefined);
            await byHand([
              ['1300', 'debit', '3', 'claimed_back'],
              ['1000', 'credit', '3'],
            ]);
            await byHand([
              ['2300', 'debit', '2', 'payment'],
              ['1000', 'credit', '2'],
            ]);
            assert.deepEqual(
              await taxA(MARCH),
              ['0.00', '3.00', '0.00'],
              'tax claimed back by hand is not told from a payment',
            );
            assert.deepEqual(await accounts(MARCH), [
              ['1300', '0.00', '3.00', '3.00'],
              ['2300', '0.00', '-2.00', '-2.00'],
            ]);
            const { behind } = await read(MARCH, {
              figure: 'claimedByHand',
              currency: 'CAD',
              tax: TAX_A,
              account: null,
            });
            assert.deepEqual(
              [behind!.sum, behind!.rows.map((r) => [r.origin, r.amount])],
              ['3.00', [['hand', '3.00']]],
            );
          },
        );

        await t.test(
          'the reversal of such an entry takes the figure back on its own day',
          async () => {
            const id = await byHand([
              ['1000', 'credit', '4'],
              ['1300', 'debit', '4', 'claimed_back'],
            ]);
            // Its reversal is due, as a journal with a "Reverse on" date leaves it.
            await w.pool.query(
              `INSERT INTO platform.ledger_scheduled_reversals (tenant_id,environment_id,company_id,original_entry_id,currency_code,reverse_on,state)
               SELECT tenant_id,environment_id,company_id,entry_id,'CAD','2026-04-01','due' FROM platform.ledger_entries WHERE record_id=$1`,
              [id],
            );
            const APRIL = { from: '2026-04-01', through: '2026-04-30' };
            assert.deepEqual(
              await taxA(MARCH),
              ['0.00', '7.00', '0.00'],
              'a payment stands among the tax claimed back',
            );
            const worker = new pg.Pool({
              ...w.pool.options,
              user: 'north_star_workflow_worker',
              max: 1,
            });
            try {
              const [tenant_id, environment_id] = w.keys as [string, string];
              const posted = await postDueReversals(worker, {
                tenant_id,
                environment_id,
              });
              assert.equal(posted.length, 1, JSON.stringify(posted));
            } finally {
              await worker.end();
            }
            assert.deepEqual(
              await taxA(APRIL),
              ['0.00', '-4.00', '0.00'],
              'a reversal does not mean what its entry meant',
            );
            await accounts(APRIL);
          },
        );
      },
      true,
      supplierTaxApplication(),
    );
  },
);
