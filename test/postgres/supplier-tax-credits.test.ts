// postgres-suite: postgres-490 (estimate 200 s)
/**
 * SALES-TAX-T7A on PostgreSQL: credits for goods sent back give back the tax
 * their bill was issued with, line for line and to the cent, in parts, at once
 * and after a void. Every rate is invented (helpers/supplier-tax-world).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { atOnce } from '../helpers/sales-tax-world.js';
import {
  dayOf,
  T,
  withSupplierCredit,
} from '../helpers/supplier-credit-world.js';
import { supplierTaxApplication } from '../helpers/supplier-tax-design.js';
import { supplierTaxShop, TAX_A } from '../helpers/supplier-tax-world.js';

test(
  'SALES-TAX-T7A: goods billed with tax go back and are credited',
  { timeout: 900_000 },
  async (t) => {
    await withSupplierCredit(
      'supplier-tax-credits',
      async (w) => {
        const {
          op,
          taxes,
          supplier,
          bought,
          draft,
          moved,
          back,
          credit,
          refused,
        } = await supplierTaxShop(w);

        await t.test(
          'credits for goods sent back give back the tax of the bill, whatever the rate is now',
          async () => {
            const lot = await bought('3', '33.33');
            const bill = await draft(lot, '3', '33.33', '99.99', 'ONLY-A');
            assert.deepEqual(await moved(() => w.confirm(bill, op.issueBill)), {
              accrued_liability: 9999,
              payable: -10999,
              tax_recoverable: 1000,
            });
            const sent = await back(lot, '3');
            const one = await credit(sent, '1', '33.33');
            const review = await w.review(one, op.issueCredit);
            assert.match(review.review.summary, /Credits 1 of 3 sent back/u);
            assert.deepEqual(
              review.review.rows.map((row) => [row[0]!.slice(0, 4), row[2]]),
              [
                ['2000', ''],
                ['2100', ''],
                ['1300', 'Tax A'],
              ],
            );
            const parts: number[] = [];
            const give = async (id: string) => {
              const legs = await moved(() => w.confirm(id, op.issueCredit));
              parts.push(legs.tax_recoverable!);
              assert.deepEqual(legs, {
                accrued_liability: -3333,
                payable: 3333 - legs.tax_recoverable!,
                tax_recoverable: legs.tax_recoverable!,
              });
              return id;
            };
            await give(one);
            const middle = await give(await credit(sent, '1', '33.33'));
            await give(await credit(sent, '1', '33.33'));
            assert.deepEqual(
              parts,
              [-333, -334, -333],
              'three thirds of 10.00',
            );
            // One voided and given again: the same cents go and come.
            assert.deepEqual(await moved(() => w.voidIt(T.credit, middle)), {
              accrued_liability: 3333,
              payable: -3667,
              tax_recoverable: 334,
            });
            parts.length = 0;
            await give(await credit(sent, '1', '33.33'));
            assert.deepEqual(parts, [-334], 'a cent of the tax was lost');
            await w.agree('all credited');
          },
        );

        await t.test(
          'credited for less, the tax follows; for more than billed, refused',
          async () => {
            const lot = await bought('10', '5');
            await w.confirm(
              await draft(lot, '10', '5', '50', 'ONLY-A'),
              op.issueBill,
            );
            const sent = await back(lot, '4');
            assert.deepEqual(
              await moved(async () =>
                w.confirm(await credit(sent, '4', '18'), op.issueCredit),
              ),
              {
                accrued_liability: -2000,
                payable: 1980,
                purchase_price_variance: 200,
                tax_recoverable: -180,
              },
            );
            const rest = await back(lot, '6');
            assert.equal(
              await refused(
                w.review(await credit(rest, '6', '32.01'), op.issueCredit),
              ),
              'This credit would give back more “Tax A” than the bill of these goods has left. Lower the amounts, or look at the other credits for them. Nothing was issued.',
            );
            await w.confirm(await credit(rest, '6', '32'), op.issueCredit);
            await w.agree('two credits');
          },
        );

        await t.test(
          'goods of two bills with tax: one credit for each',
          async () => {
            const lot = await bought('2', '5', { quantity: '2', cost: '5' });
            const line = { quantity: '2', price: '5', amount: '10' };
            await w.confirm(
              await w.draftBill(lot, [{ ...line, code: 'ONLY-A', of: 0 }]),
              op.issueBill,
            );
            await w.confirm(
              await w.draftBill(lot, [{ ...line, code: 'NONE', of: 1 }]),
              op.issueBill,
            );
            const sent = await w.draftReturn(lot, [
              { line: 0, quantity: '2' },
              { line: 1, quantity: '2' },
            ]);
            await w.confirm(sent.id, op.sendBack);
            const taken = (at: number) => ({
              line: sent.lines[at]!,
              quantity: '2',
              amount: '10',
            });
            const both = await w.draftCredit(supplier, sent, [
              taken(0),
              taken(1),
            ]);
            assert.match(
              await refused(w.review(both, op.issueCredit)),
              /Enter one credit for the goods of each bill/u,
            );
            for (const [at, tax] of [
              [0, -100],
              [1, undefined],
            ] as const)
              assert.equal(
                (
                  await moved(async () =>
                    w.confirm(
                      await w.draftCredit(supplier, sent, [taken(at)]),
                      op.issueCredit,
                    ),
                  )
                ).tax_recoverable,
                tax,
              );
            await w.agree('each bill credited');
          },
        );

        await t.test(
          'two credits at once: the second counts the first, nothing waits for ever',
          async () => {
            const lot = await bought('3', '33.33');
            await w.confirm(
              await draft(lot, '3', '33.33', '99.99', 'ONLY-A'),
              op.issueBill,
            );
            const sent = await back(lot, '3');
            const before = await w.balances();
            const press = async () => {
              const id = await credit(sent, '1', '33.33');
              const reviewed = await w.review(id, op.issueCredit);
              return () => w.post(reviewed, op.issueCredit);
            };
            const [first, second] = [await press(), await press()];
            const [one, two, deadlocks] = await atOnce(
              w.pool,
              w.keys as [string, string, string],
              first,
              second,
            );
            assert.equal(one, 'done');
            assert.equal(deadlocks, 0, 'the two credits blocked each other');
            // Its tax is 3.34 now, not the 3.33 that was confirmed.
            assert.match(two, /previewChanged|totalChanged|changed/u);
            await (
              await press()
            )();
            await (
              await press()
            )();
            const after = await w.balances();
            assert.equal(
              Number(after.tax_recoverable ?? 0) -
                Number(before.tax_recoverable ?? 0),
              -1000,
              'two credits at once gave back another tax than the bill bore',
            );
            await w.agree('after two at once');
          },
        );

        await t.test(
          'a credit whose type lost its tax is refused, never without the tax',
          async () => {
            const lot = await bought('10', '5');
            await w.confirm(
              await draft(lot, '10', '5', '50', 'ONLY-A'),
              op.issueBill,
            );
            const sent = await back(lot, '4');
            const id = await credit(sent, '4', '20');
            // The binding of a release from before tax was turned on.
            const plan = (without: boolean) =>
              w.scoped<{ total: string }>(
                `WITH r AS (SELECT p.release_id FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($1,$2)),
                   b AS (SELECT CASE WHEN $5 THEN b - 'tax' ELSE b END AS binding FROM r, north_star_internal.open_item_post_binding(
                     r.release_id,$6,'northstar.openitem:capability.open_item_issue') b)
                 SELECT north_star_internal.open_item_post_plan(b.binding,$3,$4,north_star_internal.open_item_post_facts(b.binding,
                     north_star_internal.ledger_release_projection(r.release_id,'northstar.compiler:projection-family.storage-target'),$4,$3),
                   '[]')->>'total' AS total FROM r, b`,
                [...w.keys, id, without, op.issueCredit],
              );
            await assert.rejects(
              plan(true),
              /supplierCredit\.taxed/u,
              'the price would go back and the tax stay',
            );
          },
        );

        await t.test(
          'another account chosen for the tax: the credit gives back on the one the bill used',
          async () => {
            const lot = await bought('10', '5');
            await w.confirm(
              await draft(lot, '10', '5', '50', 'ONLY-A'),
              op.issueBill,
            );
            const sent = await back(lot, '10');
            await taxes.move(TAX_A, '1310');
            const id = await credit(sent, '10', '50');
            await w.confirm(id, op.issueCredit);
            assert.deepEqual(
              await taxes.entries(id),
              [['issue', '1300 tax-a C 500', '2000 D 5500', '2100 C 5000']],
              'the tax went back to an account the bill never used',
            );
            await w.voidIt(T.credit, id);
            assert.deepEqual((await taxes.entries(id))[1], [
              'void',
              '1300 tax-a D 500',
              '2000 C 5500',
              '2100 D 5000',
            ]);
            const again = await credit(sent, '10', '50');
            await w.pool.query(
              "UPDATE platform.ledger_accounts SET active=false WHERE account_code='1300'",
            );
            assert.match(
              await refused(w.review(again, op.issueCredit)),
              /was booked on 1300 1300, and that account is switched off/u,
            );
            await w.pool.query(
              "UPDATE platform.ledger_accounts SET active=true WHERE account_code='1300'",
            );
            await w.confirm(again, op.issueCredit);
            await w.agree('on the account of the bill');
          },
        );

        await t.test('a rate entered later changes no credit', async () => {
          const lot = await bought('10', '5');
          await w.confirm(
            await draft(lot, '10', '5', '50', 'ONLY-A'),
            op.issueBill,
          );
          const sent = await back(lot, '10');
          const tomorrow = dayOf(new Date(Date.now() + 86_400_000));
          await taxes.code('ONLY-A', [TAX_A], tomorrow, { [TAX_A]: '20' });
          assert.equal(
            (
              await moved(async () =>
                w.confirm(await credit(sent, '10', '50'), op.issueCredit),
              )
            ).tax_recoverable,
            -500,
          );
        });
      },
      true,
      supplierTaxApplication(),
    );
  },
);
