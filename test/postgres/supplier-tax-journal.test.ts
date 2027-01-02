// postgres-suite: postgres-681 (estimate 121 s)
/**
 * SALES-TAX-T7A on PostgreSQL: a journal typed by hand on the account of a tax
 * names that tax and says claimed back or payment. An account nobody chose for
 * a tax works as before.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { ledgerRefusalSentence } from '../../apps/web/src/ledger-refusals.js';
import { COMPANY } from '../agent/agent-world.js';
import { withSupplierCredit } from '../helpers/supplier-credit-world.js';
import { supplierTaxApplication } from '../helpers/supplier-tax-design.js';
import { supplierTaxes, TAX_A, TAX_B } from '../helpers/supplier-tax-world.js';

const NS = 'northstar.app:';
const HEAD = 'bookkeeping_draft';
const LINE = 'bookkeeping_draft_line';
interface Typed {
  readonly account: string;
  readonly side: 'debit' | 'credit';
  readonly amount: string;
  readonly tax?: string;
  readonly use?: 'claimed_back' | 'payment';
}

test(
  'SALES-TAX-T7A: a journal by hand on the account of a tax',
  { timeout: 900_000 },
  async (t) => {
    await withSupplierCredit(
      'supplier-tax-journal',
      async (w) => {
        const taxes = await supplierTaxes(
          w.pool,
          w.keys as [string, string, string],
        );
        await taxes.account('1300', [TAX_A]);
        await taxes.account('2300', [TAX_A, TAX_B], 'tax_payable');
        // A tax account by kind that nobody chose for a tax.
        await taxes.account('2390', [], 'tax_payable');
        await w.account('1000', 'cash');
        const tax = `${NS}field.custom_${LINE}_tax`;
        const journal = async (lines: readonly Typed[], reverseOn?: string) => {
          const id = randomUUID();
          const made = await w.world.invoke(HEAD + '_create', {
            recordId: id,
            legalEntityId: COMPANY,
            relations: {},
            values: {
              [`${NS}field.${HEAD}_kind`]: `${NS}option.${HEAD}_kind_manual`,
              [`${NS}field.${HEAD}_currency`]: 'CAD',
              [`${NS}field.${HEAD}_date`]: '2026-03-20',
              ...(reverseOn && {
                [`${NS}field.${HEAD}_reverse_on`]: reverseOn,
              }),
            },
          });
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
          for (const [i, line] of lines.entries()) {
            const added = await w.world.invoke(LINE + '_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              relations: { [`${NS}relation.${LINE}_draft`]: id },
              values: {
                [`${NS}field.${LINE}_number`]: String(i + 1),
                [`${NS}field.${LINE}_account_code`]: line.account,
                [`${NS}field.${LINE}_side`]: `${NS}option.${LINE}_side_${line.side}`,
                [`${NS}field.${LINE}_amount`]: line.amount,
                ...(line.tax && { [tax]: line.tax }),
                ...(line.use && {
                  [`${tax}_use`]: `${NS}option.custom_${LINE}_tax_use_${line.use}`,
                }),
              },
            });
            assert.equal(added.outcome, 'succeeded', JSON.stringify(added));
          }
          const ready = await w.world.invoke(HEAD + '_ready', {
            recordId: id,
            expectedRevision: 1,
          });
          assert.equal(ready.outcome, 'succeeded', JSON.stringify(ready));
          const post = () =>
            w.world.invoke(HEAD + '_post', {
              recordId: id,
              expectedRevision: 2,
            });
          return { id, post };
        };
        const uses = async (id: string) =>
          (
            await w.pool.query<{ row: string }>(
              `SELECT concat_ws(' ',h.line_number,h.component_id,h.tax_use) AS row FROM platform.ledger_hand_tax_lines h
                 JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
                WHERE x.record_id=$1 ORDER BY h.line_number`,
              [id],
            )
          ).rows.map(({ row }) => row);
        const refused = async (lines: readonly Typed[]) => {
          const { id, post } = await journal(lines);
          const said = await post().then(
            (result) => assert.fail(JSON.stringify(result)),
            ledgerRefusalSentence,
          );
          assert.deepEqual(await taxes.entries(id), []);
          return said;
        };
        const cash = { account: '1000', side: 'credit', amount: '2' } as const;

        await t.test('2.00 paid on tax A, and 3.00 claimed back', async () => {
          const paid = await journal([
            {
              account: '2300',
              side: 'debit',
              amount: '2',
              tax: ' tax  a',
              use: 'payment',
            },
            cash,
          ]);
          assert.equal((await paid.post()).outcome, 'succeeded');
          assert.deepEqual(
            await taxes.entries(paid.id),
            [['hand', '1000 C 200', '2300 tax-a D 200']],
            'the line does not say which tax it is about',
          );
          assert.deepEqual(await uses(paid.id), ['1 tax-a payment']);
          const claimed = await journal([
            { account: '1000', side: 'debit', amount: '3' },
            {
              account: '1300',
              side: 'credit',
              amount: '3',
              tax: 'Tax A',
              use: 'claimed_back',
            },
          ]);
          assert.equal((await claimed.post()).outcome, 'succeeded');
          assert.deepEqual(await uses(claimed.id), ['2 tax-a claimedBack']);
          await assert.rejects(
            w.pool.query('DELETE FROM platform.ledger_hand_tax_lines'),
            /ledger\./u,
          );
        });

        await t.test('what is missing is said in words', async () => {
          const line = { account: '2300', side: 'debit', amount: '2' } as const;
          for (const lines of [
            [line, cash],
            [{ ...line, tax: 'Tax A' }, cash],
            [{ ...line, use: 'payment' }, cash],
          ] as const)
            assert.match(
              String(await refused(lines)),
              /is the account of a sales tax.*fill in Tax and Tax is/u,
            );
          assert.match(
            String(
              await refused([
                { ...line, account: '1300', tax: 'Tax B', use: 'payment' },
                cash,
              ]),
            ),
            /not chosen for the tax this line names/u,
          );
          assert.match(
            String(
              await refused([
                { ...line, account: '2390', tax: 'Tax A', use: 'payment' },
                cash,
              ]),
            ),
            /no tax account/u,
          );
        });

        await t.test(
          'the balance of a tax moved to its new account keeps the total of the tax',
          async () => {
            const total = async () =>
              (
                await w.pool.query<{ cents: string }>(
                  `SELECT sum(CASE side WHEN 'D' THEN amount ELSE -amount END)::text AS cents FROM platform.ledger_lines
                    WHERE qualifier=$1 AND role_id LIKE '%tax_recoverable'`,
                  [TAX_A],
                )
              ).rows[0]!.cents;
            // 5.00 of tax A stand on 1300 before the change.
            const booked = await journal([
              {
                account: '1300',
                side: 'debit',
                amount: '5',
                tax: 'Tax A',
                use: 'claimed_back',
              },
              { account: '1000', side: 'credit', amount: '5' },
            ]);
            assert.equal((await booked.post()).outcome, 'succeeded');
            const before = await total();
            await taxes.move(TAX_A, '1310');
            const named = { tax: 'Tax A', use: 'payment' } as const;
            const to = { account: '1310', side: 'debit', amount: '5' } as const;
            const from = {
              account: '1300',
              side: 'credit',
              amount: '5',
            } as const;
            assert.match(
              String(await refused([{ ...to, ...named }, from])),
              /fill in Tax and Tax is/u,
              'an account that was a tax account took a line without its tax',
            );
            const moved = await journal([
              { ...to, ...named },
              { ...from, ...named },
            ]);
            assert.equal((await moved.post()).outcome, 'succeeded');
            assert.deepEqual(await taxes.entries(moved.id), [
              ['hand', '1300 tax-a C 500', '1310 tax-a D 500'],
            ]);
            assert.equal(await total(), before);
          },
        );

        await t.test(
          'an account once chosen for a tax that holds nothing yet still asks for the tax',
          async () => {
            // Put account wrote its receipt; since then the tax moved on.
            await taxes.account('1320', []);
            const chosen = await w.pool.query(
              `INSERT INTO platform.ledger_account_map_receipts
               SELECT m.tenant_id,m.environment_id,m.company_id,900,
                 (SELECT g.grant_id FROM platform.ledger_approval_grants g WHERE (g.tenant_id,g.environment_id)=(m.tenant_id,m.environment_id) LIMIT 1),
                 'northstar.ledger:role.tax_recoverable',$2,NULL,NULL,a.account_id
                 FROM platform.ledger_account_maps m JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id)
                WHERE m.company_id=$1 AND a.account_code='1320'`,
              [COMPANY, TAX_A],
            );
            assert.equal(chosen.rowCount, 1);
            const line = {
              account: '1320',
              side: 'debit',
              amount: '2',
            } as const;
            assert.match(
              String(await refused([line, cash])),
              /fill in Tax and Tax is/u,
            );
          },
        );

        await t.test('any other account works as before', async () => {
          const { id, post } = await journal([
            { account: '2390', side: 'debit', amount: '2' },
            cash,
          ]);
          assert.equal((await post()).outcome, 'succeeded');
          assert.deepEqual(await taxes.entries(id), [
            ['hand', '1000 C 200', '2390 D 200'],
          ]);
          assert.deepEqual(await uses(id), []);
        });
      },
      true,
      supplierTaxApplication(),
    );
  },
);
