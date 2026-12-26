// postgres-suite: postgres-560 (estimate 340 s)
/**
 * SHOP-RESULT-2, trap (d): the price difference of a supplier's credit belongs to
 * the shop its goods came in for, and the void of the credit takes exactly that
 * back. Ten are bought at 20.00, five for each shop:
 *
 * | the supplier credits         | North | South  | whole |
 * | 90.00 and 110.00 for 5 and 5 | 10.00 | -10.00 |  0.00 |
 * | undone                       |  0.00 |   0.00 |  0.00 |
 * | 95.00 and 80.00              |  5.00 |  20.00 | 25.00 |
 *
 * And after the owner rolled "Result by: Shop" back, for goods that came in for
 * North at 100.00 before: 90.00 credited is 10.00 for North, undone 0.00.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  PLACE_SHOP,
  SHOP,
  shopsInBooks,
} from '../helpers/goods-marks-world.js';
import { supplierCreditDesign } from '../helpers/supplier-credit-design.js';
import { T, withSupplierCredit } from '../helpers/supplier-credit-world.js';
import { supplierTaxShop } from '../helpers/supplier-tax-world.js';

const NS = 'northstar.app:';
/** The owner's own change, made in the open business: it can be rolled back. */
const RESULT_BY_SHOP = {
  kind: 'declareResultMark',
  entity: SHOP,
  name: 'Shop',
  sources: [PLACE_SHOP],
};
function design() {
  const { base, patches } = supplierCreditDesign();
  const all = [
    ...patches,
    ...[
      {
        kind: 'addRecordType',
        label: 'Shop',
        companyOwnership: 'tenantShared',
        fields: [{ type: 'text', label: 'Name' }],
      },
      {
        kind: 'addLink',
        entity: `${NS}entity.location`,
        label: 'Shop',
        target: SHOP,
      },
    ].map((patch) => CustomizationPatchSchema.parse(patch)),
  ];
  const applied = applyCustomizationPatches(base, all, undefined, true);
  assert.ok(
    applied.status === 'applied',
    JSON.stringify(applied).slice(0, 600),
  );
  return { compiled: installableRelease(all) };
}

test(
  'the price difference of a credit is the cost of the shop its goods came in for',
  { timeout: 1_200_000 },
  async (t) => {
    const application = design();
    await withSupplierCredit(
      'goods-marks-credit',
      async (w) => {
        const customize = await openCustomizeService({
          databaseUrl: w.databaseUrl,
          tenantSlug: 'goods-marks-credit',
          compiledApplication: application.compiled,
        });
        t.after(() => customize.close());
        const { service } = customize;
        const drafted = await service.draft(RESULT_BY_SHOP, 'visualBuilder');
        assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        await service.approve(drafted.patchId);
        const live = await service.activate(drafted.patchId);
        assert.equal(live.status, 'activated', JSON.stringify(live));
        const { op, supplier } = await supplierTaxShop(w);
        const made = async (type: string, values: Record<string, string>) => {
          const recordId = randomUUID();
          const result = await w.world.invoke(`${type}_create`, {
            recordId,
            values: Object.fromEntries(
              Object.entries(values).map(([k, v]) => [
                `${NS}field.${type}_${k}`,
                v,
              ]),
            ),
            relations: {},
          });
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          return recordId;
        };
        const names = {
          North: await made('custom_shop', { name: 'North' }),
          South: await made('custom_shop', { name: 'South' }),
        };
        const plan = await w.scoped<{ tbl: string; col: string }>(
          `SELECT s->>'physicalTableName' AS tbl,r#>>'{relationColumn,physicalName}' AS col FROM platform.active_release_pointers p
             CROSS JOIN LATERAL north_star_internal.ledger_release_projection(p.release_id,'northstar.compiler:projection-family.storage-target') plan
             CROSS JOIN LATERAL jsonb_array_elements(plan->'relations') r
             JOIN LATERAL jsonb_array_elements(plan->'entities') s ON s->>'entityId'=r->>'sourceEntityId'
            WHERE r->>'relationId'=$1`,
          [PLACE_SHOP],
        );
        const belongs = (place: string, to: string) =>
          w.pool.query(
            `UPDATE north_star_module."${plan[0]!.tbl}" SET "${plan[0]!.col}"=$2 WHERE record_id=$1`,
            [place, to],
          );
        const shelf = async (code: string, to: string) => {
          const id = await made('location', {
            code,
            name: code,
            type: `${NS}option.warehouse`,
          });
          await belongs(id, to);
          return id;
        };
        const north = await shelf('NORTH', names.North);
        const south = await shelf('SOUTH', names.South);
        const byShop = () => shopsInBooks(w.pool, names);
        /** Ten in, five for each, billed and all sent back. */
        const back = async (sku: string) => {
          const lot = await w.buy(supplier, await w.item(sku), [
            { quantity: '5', cost: '20', place: north },
            { quantity: '5', cost: '20', place: south },
          ]);
          const line = { quantity: '5', price: '20', amount: '100' };
          await w.confirm(await w.draftBill(lot, [line, line]), op.issueBill);
          const sent = await w.draftReturn(lot, [
            { line: 0, quantity: '5' },
            { line: 1, quantity: '5' },
          ]);
          await w.confirm(sent.id, op.sendBack);
          return sent;
        };
        const credited = async (
          sent: Awaited<ReturnType<typeof back>>,
          amounts: readonly [string, string],
        ) =>
          w.draftCredit(
            supplier,
            sent,
            sent.lines.map((line, k) => ({
              line,
              quantity: '5',
              amount: amounts[k]!,
            })),
          );

        await t.test(
          '10.00 and -10.00: the books show both, whole 0.00',
          async () => {
            const sent = await back('KIT-A');
            assert.deepEqual(
              await byShop(),
              {},
              'goods in and out are no cost',
            );
            // The shelf is another shop's by now: the goods were North's.
            await belongs(north, names.South);
            const given = await credited(sent, ['90', '110']);
            const { review } = await w.review(given, op.issueCredit);
            const at = review.columns.indexOf('Shop');
            assert.ok(at > 0, 'the review does not name the shop');
            assert.deepEqual(
              review.rows.map((row) => row[at]).filter((cell) => cell !== ''),
              Object.entries(names)
                .sort(([, a], [, b]) => (a < b ? -1 : 1))
                .map(([name]) => name),
              'the review names no shop for a price difference',
            );
            await w.confirm(given, op.issueCredit);
            assert.deepEqual(
              await byShop(),
              { North: 1000, South: -1000 },
              'a price difference stands on the wrong shop',
            );
            await w.agree('after the credit');
            await w.voidIt(T.credit, given);
            assert.deepEqual(
              await byShop(),
              {},
              'a price difference stands on the wrong shop',
            );
            await w.agree('after its void');
            await belongs(north, names.North);
          },
        );

        await t.test('25.00 in all: 5.00 and 20.00', async () => {
          const given = await credited(await back('KIT-B'), ['95', '80']);
          await w.confirm(given, op.issueCredit);
          assert.deepEqual(
            await byShop(),
            { North: 500, South: 2000 },
            'a price difference stands on the wrong shop',
          );
          await w.agree('after the second credit');
        });

        await t.test(
          'the owner rolled the kind back: goods of North are credited, and undone',
          async () => {
            // Whatever the tests before left: the shelf is North's.
            await belongs(north, names.North);
            const lot = await w.buy(supplier, await w.item('KIT-C'), [
              { quantity: '5', cost: '20', place: north },
            ]);
            const line = { quantity: '5', price: '20', amount: '100' };
            await w.confirm(await w.draftBill(lot, [line]), op.issueBill);
            const before = await byShop();
            assert.equal((await service.rollback()).status, 'rolledBack');
            const sent = await w.draftReturn(lot, [{ quantity: '5' }]);
            await w.confirm(sent.id, op.sendBack);
            const given = await w.draftCredit(supplier, sent, [
              { line: sent.lines[0]!, quantity: '5', amount: '90' },
            ]);
            await w.confirm(given, op.issueCredit);
            assert.deepEqual(
              await byShop(),
              { ...before, North: (before.North ?? 0) + 1000 },
              'a price difference stands on the wrong shop',
            );
            await w.agree('after the credit without the kind');
            await w.voidIt(T.credit, given);
            assert.deepEqual(
              await byShop(),
              before,
              'a price difference stands on the wrong shop',
            );
            await w.agree('after its void without the kind');
          },
        );
      },
      true,
      application,
    );
  },
);
