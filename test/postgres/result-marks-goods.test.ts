// postgres-suite: postgres-555 (estimate 190 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { resultMarkSources } from '../../packages/customization/src/apply/declare-result-mark.js';
import { installableRelease } from '../helpers/combined-business.js';
import { supplierCreditDesign } from '../helpers/supplier-credit-design.js';
import { T, withSupplierCredit } from '../helpers/supplier-credit-world.js';
import { supplierTaxShop } from '../helpers/supplier-tax-world.js';

const NS = 'northstar.app:';
/** The supplier design with its costs kept apart by supplier: a kind every bill
 * names already, so no list and no link is added for the test. */
function design() {
  const { base, authored, patches, bills } = supplierCreditDesign();
  const papers = resultMarkSources(authored);
  const own = papers.filter((s) => s.scope === 'header');
  const list = own.find(
    (s) => s.paper === bills && /supplier/iu.test(s.id),
  )?.list;
  assert.ok(list, 'a supplier bill can say whose cost it is');
  assert.equal(
    papers.some((s) => s.paper === `${NS}entity.${T.credit}`),
    false,
    'a credit for goods sent back is offered a mark it cannot book',
  );
  const all = [
    ...patches,
    CustomizationPatchSchema.parse({
      kind: 'declareResultMark',
      entity: list,
      name: 'Supplier',
      sources: own.filter((s) => s.list === list).map((s) => s.id),
    }),
  ];
  const applied = applyCustomizationPatches(base, all, undefined, true);
  assert.ok(
    applied.status === 'applied',
    JSON.stringify(applied).slice(0, 600),
  );
  return { compiled: installableRelease(all) };
}

// SHOP-RESULT-1A, H5: a bill that clears received goods stands on balance
// accounts. What the bill names passes its lines by; it is not refused.
test(
  'a bill for received goods that names a kind is booked as before, without a mark',
  { timeout: 900_000 },
  async () => {
    await withSupplierCredit(
      'result-marks-goods',
      async (w) => {
        const { op, bought, draft, moved, back, credit } =
          await supplierTaxShop(w);
        const marked = async () =>
          Number(
            (
              await w.pool.query<{ n: string }>(
                'SELECT count(*) AS n FROM platform.ledger_lines WHERE dimension_set_id IS NOT NULL',
              )
            ).rows[0]!.n,
          );
        const lot = await bought('10', '5');
        const bill = await draft(lot, '10', '5', '50', undefined);
        const { review } = await w.review(bill, op.issueBill);
        assert.equal(review.columns.at(-1), 'Supplier');
        assert.deepEqual(
          [...new Set(review.rows.map((row) => row.at(-1)))],
          [''],
          'the goods of a bill are shown with a mark',
        );
        assert.deepEqual(
          await moved(() => w.confirm(bill, op.issueBill)),
          { accrued_liability: 5000, payable: -5000 },
          'a goods bill that names a kind was booked otherwise',
        );
        await w.agree('after the bill');
        // Goods back for less than they cost: the difference is slice 2's.
        const sent = await back(lot, '4');
        const given = await credit(sent, '4', '18');
        assert.deepEqual(await moved(() => w.confirm(given, op.issueCredit)), {
          accrued_liability: -2000,
          payable: 1800,
          purchase_price_variance: 200,
        });
        assert.equal(await marked(), 0, 'a balance line took a mark');
        await w.voidIt(T.credit, given);
        const other = await draft(
          await bought('2', '5'),
          '2',
          '5',
          '10',
          undefined,
        );
        await w.confirm(other, op.issueBill);
        assert.deepEqual(
          await moved(() => w.voidIt(T.bill, other)),
          { accrued_liability: -1000, payable: 1000 },
          'the void of a goods bill is not its mirror',
        );
        await w.agree('after both voids');
        assert.equal(await marked(), 0);
      },
      true,
      design(),
    );
  },
);
