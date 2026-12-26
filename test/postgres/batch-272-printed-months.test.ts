// postgres-suite: postgres-318 (estimate 90 s)
/**
 * BATCH-272: a supplier's bill with the tax its paper prints (SALES-TAX-T7A),
 * one line over twelve months and one at once, both for one job (JOB-MARK-1).
 * Invented: tax A 10 % and claimed back, tax B 4 % and not; 2 cents of limit.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withJobMonths } from '../helpers/job-months-world.js';
import { atOnce } from '../helpers/sales-tax-world.js';
import { supplierTaxes, TAX_A, TAX_B } from '../helpers/supplier-tax-world.js';

test(
  'BATCH-272: printed tax on a bill with a line over months and a line at once, for one job',
  { timeout: 1_200_000 },
  async (t) => {
    await withJobMonths(
      'batch-272-printed-months',
      'bill',
      async (w) => {
        const owner = await w.company();
        const [tenant, environment] = w.scope as [string, string];
        const taxes = await supplierTaxes(w.pool, [tenant, environment, owner]);
        await taxes.account('1300', [TAX_A]);
        await taxes.account('1310', [TAX_B]);
        const J = await w.job(owner, 'Repair 17');
        /** 1,200.00 for twelve months and 100.00 at once, both for J. */
        const billed = (dated: string, atOnce: string, printed: string) =>
          w.document(
            'fee_note',
            owner,
            '2025-01-10',
            [
              {
                amount: '1200',
                from: '2025-01-01',
                months: 12,
                job: J,
                code: dated,
              },
              { amount: '100', job: J, code: atOnce },
            ],
            undefined,
            printed,
          );

        await t.test(
          'the printed cent is owed and claimed; neither the months nor the job take a cent of tax',
          async () => {
            const bill = await billed('ONLY-A', 'ONLY-A', 'Tax A 130.01');
            assert.equal(await w.said(bill.issue('1430.01')), 'admitted');
            assert.deepEqual(
              await w.books(owner, { J }),
              {
                '1300 -': 13_001,
                '1400 -': 120_000,
                '2000 -': -143_001,
                '6000 J': 10_000,
              },
              'the printed tax or the job is on a wrong line',
            );
            await w.runAll(owner, 12);
            assert.deepEqual(await w.books(owner, { J }), {
              '1300 -': 13_001,
              '2000 -': -143_001,
              '6000 J': 130_000,
            });
          },
        );

        await t.test(
          'tax nobody claims back on the line at once is a cost of the job, the printed cent too',
          async () => {
            const before = await w.books(owner, { J });
            const bill = await billed(
              'ONLY-A',
              'BOTH',
              'Tax A 130.00; Tax B 4.01',
            );
            assert.equal(await w.said(bill.issue('1434.01')), 'admitted');
            const after = await w.books(owner, { J });
            const moved = Object.fromEntries(
              Object.keys(after).map((name) => [
                name,
                after[name]! - (before[name] ?? 0),
              ]),
            );
            assert.deepEqual(
              moved,
              {
                '1300 -': 13_000,
                '1400 -': 120_000,
                '2000 -': -143_401,
                '6000 J': 10_401,
              },
              'the tax that is not claimed back left the job',
            );
          },
        );

        await t.test(
          'the same tax on the line over months is refused in words, and nothing is issued',
          async () => {
            const before = await w.books(owner, { J });
            const bill = await billed('BOTH', 'ONLY-A', 'Tax B 48.00');
            const said = await w.said(bill.preview());
            assert.match(said, /tax/iu, said);
            assert.doesNotMatch(
              said,
              /^recognition\.|admitted/u,
              'a person reads a bare code',
            );
            assert.deepEqual(await w.books(owner, { J }), before);
          },
        );

        await t.test(
          'a new rate waits for the bill that is being issued with the old one, and is then refused',
          async () => {
            const bill = await billed('ONLY-A', 'ONLY-A', 'Tax A 130.01');
            assert.deepEqual(
              await atOnce(
                w.pool,
                [tenant, environment, owner],
                () => bill.issue('1430.01'),
                () =>
                  taxes.code('ONLY-A', [TAX_A], '2025-01-01', {
                    [TAX_A]: '20',
                  }),
              ),
              ['done', 'tax.versionBeforeAssessed', 0],
            );
            assert.deepEqual(await taxes.evidence(bill.recordId), [
              'tax-a 130.01 130.01 130.00',
            ]);
          },
        );
      },
      2,
    );
  },
);
