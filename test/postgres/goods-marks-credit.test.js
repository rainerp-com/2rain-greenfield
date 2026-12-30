"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-601 (estimate 340 s)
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
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const goods_marks_world_js_1 = require("../helpers/goods-marks-world.js");
const supplier_credit_design_js_1 = require("../helpers/supplier-credit-design.js");
const supplier_credit_world_js_1 = require("../helpers/supplier-credit-world.js");
const supplier_tax_world_js_1 = require("../helpers/supplier-tax-world.js");
const NS = 'northstar.app:';
/** The owner's own change, made in the open business: it can be rolled back. */
const RESULT_BY_SHOP = {
    kind: 'declareResultMark',
    entity: goods_marks_world_js_1.SHOP,
    name: 'Shop',
    sources: [goods_marks_world_js_1.PLACE_SHOP],
};
function design() {
    const { base, patches } = (0, supplier_credit_design_js_1.supplierCreditDesign)();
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
                target: goods_marks_world_js_1.SHOP,
            },
        ].map((patch) => index_js_1.CustomizationPatchSchema.parse(patch)),
    ];
    const applied = (0, index_js_1.applyCustomizationPatches)(base, all, undefined, true);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied).slice(0, 600));
    return { compiled: (0, combined_business_js_1.installableRelease)(all) };
}
(0, node_test_1.default)('the price difference of a credit is the cost of the shop its goods came in for', { timeout: 1_200_000 }, async (t) => {
    const application = design();
    await (0, supplier_credit_world_js_1.withSupplierCredit)('goods-marks-credit', async (w) => {
        const customize = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl: w.databaseUrl,
            tenantSlug: 'goods-marks-credit',
            compiledApplication: application.compiled,
        });
        t.after(() => customize.close());
        const { service } = customize;
        const drafted = await service.draft(RESULT_BY_SHOP, 'visualBuilder');
        strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        await service.approve(drafted.patchId);
        const live = await service.activate(drafted.patchId);
        strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
        const { op, supplier } = await (0, supplier_tax_world_js_1.supplierTaxShop)(w);
        const made = async (type, values) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const result = await w.world.invoke(`${type}_create`, {
                recordId,
                values: Object.fromEntries(Object.entries(values).map(([k, v]) => [
                    `${NS}field.${type}_${k}`,
                    v,
                ])),
                relations: {},
            });
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return recordId;
        };
        const names = {
            North: await made('custom_shop', { name: 'North' }),
            South: await made('custom_shop', { name: 'South' }),
        };
        const plan = await w.scoped(`SELECT s->>'physicalTableName' AS tbl,r#>>'{relationColumn,physicalName}' AS col FROM platform.active_release_pointers p
             CROSS JOIN LATERAL north_star_internal.ledger_release_projection(p.release_id,'northstar.compiler:projection-family.storage-target') plan
             CROSS JOIN LATERAL jsonb_array_elements(plan->'relations') r
             JOIN LATERAL jsonb_array_elements(plan->'entities') s ON s->>'entityId'=r->>'sourceEntityId'
            WHERE r->>'relationId'=$1`, [goods_marks_world_js_1.PLACE_SHOP]);
        const belongs = (place, to) => w.pool.query(`UPDATE north_star_module."${plan[0].tbl}" SET "${plan[0].col}"=$2 WHERE record_id=$1`, [place, to]);
        const shelf = async (code, to) => {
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
        const byShop = () => (0, goods_marks_world_js_1.shopsInBooks)(w.pool, names);
        /** Ten in, five for each, billed and all sent back. */
        const back = async (sku) => {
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
        const credited = async (sent, amounts) => w.draftCredit(supplier, sent, sent.lines.map((line, k) => ({
            line,
            quantity: '5',
            amount: amounts[k],
        })));
        await t.test('10.00 and -10.00: the books show both, whole 0.00', async () => {
            const sent = await back('KIT-A');
            strict_1.default.deepEqual(await byShop(), {}, 'goods in and out are no cost');
            // The shelf is another shop's by now: the goods were North's.
            await belongs(north, names.South);
            const given = await credited(sent, ['90', '110']);
            const { review } = await w.review(given, op.issueCredit);
            const at = review.columns.indexOf('Shop');
            strict_1.default.ok(at > 0, 'the review does not name the shop');
            strict_1.default.deepEqual(review.rows.map((row) => row[at]).filter((cell) => cell !== ''), Object.entries(names)
                .sort(([, a], [, b]) => (a < b ? -1 : 1))
                .map(([name]) => name), 'the review names no shop for a price difference');
            await w.confirm(given, op.issueCredit);
            strict_1.default.deepEqual(await byShop(), { North: 1000, South: -1000 }, 'a price difference stands on the wrong shop');
            await w.agree('after the credit');
            await w.voidIt(supplier_credit_world_js_1.T.credit, given);
            strict_1.default.deepEqual(await byShop(), {}, 'a price difference stands on the wrong shop');
            await w.agree('after its void');
            await belongs(north, names.North);
        });
        await t.test('25.00 in all: 5.00 and 20.00', async () => {
            const given = await credited(await back('KIT-B'), ['95', '80']);
            await w.confirm(given, op.issueCredit);
            strict_1.default.deepEqual(await byShop(), { North: 500, South: 2000 }, 'a price difference stands on the wrong shop');
            await w.agree('after the second credit');
        });
        await t.test('the owner rolled the kind back: goods of North are credited, and undone', async () => {
            // Whatever the tests before left: the shelf is North's.
            await belongs(north, names.North);
            const lot = await w.buy(supplier, await w.item('KIT-C'), [
                { quantity: '5', cost: '20', place: north },
            ]);
            const line = { quantity: '5', price: '20', amount: '100' };
            await w.confirm(await w.draftBill(lot, [line]), op.issueBill);
            const before = await byShop();
            strict_1.default.equal((await service.rollback()).status, 'rolledBack');
            const sent = await w.draftReturn(lot, [{ quantity: '5' }]);
            await w.confirm(sent.id, op.sendBack);
            const given = await w.draftCredit(supplier, sent, [
                { line: sent.lines[0], quantity: '5', amount: '90' },
            ]);
            await w.confirm(given, op.issueCredit);
            strict_1.default.deepEqual(await byShop(), { ...before, North: (before.North ?? 0) + 1000 }, 'a price difference stands on the wrong shop');
            await w.agree('after the credit without the kind');
            await w.voidIt(supplier_credit_world_js_1.T.credit, given);
            strict_1.default.deepEqual(await byShop(), before, 'a price difference stands on the wrong shop');
            await w.agree('after its void without the kind');
        });
    }, true, application);
});
