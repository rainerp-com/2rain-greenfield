"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-280 (estimate 105 s)
/**
 * QUANTITY-1, slice (c): cases the generated walk cannot make, by hand
 * figures, with the figures of today beside the one account. A FINDING is a
 * place where the two differ, with an example a person can follow.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const line_position_js_1 = require("../../apps/web/src/line-position.js");
const line_stock_position_read_js_1 = require("../../packages/postgres-provider/src/line-stock-position-read.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const line_account_beside_js_1 = require("../helpers/line-account-beside.js");
const taken_billing_fixture_js_1 = require("../helpers/taken-billing-fixture.js");
const taken_billing_world_js_1 = require("../helpers/taken-billing-world.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
(0, node_test_1.default)('QUANTITY-1: the account beside the page, case by case', async (t) => {
    // The lines also name their own unit, as an owner may choose for Take.
    const { authored: made } = (0, taken_billing_fixture_js_1.recorded)([(0, taken_billing_fixture_js_1.takenOrderChange)()], {
        kind: 'addField',
        entity: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}_lines`,
        field: { label: 'Unit', type: 'text' },
    });
    const authored = structuredClone(made);
    for (const { lineStock } of authored.operations)
        if (lineStock?.host.entity === `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`)
            lineStock.host.unit = `${taken_billing_fixture_js_1.NS}field.${taken_billing_fixture_js_1.ORDER}_lines_unit`;
    await (0, taken_billing_world_js_1.withTakenBilling)('line-account-cases', authored, async (company) => {
        const { runtime, reader, positions, pool, scope, table, link, master, order, ship, putBack, press, billLines, issue, ten, } = company;
        const beside = (recordId) => runtime.entry.run(MANAGER, (view) => (0, line_account_beside_js_1.besideOf)(view, reader, positions, agent_world_js_1.COMPANY, {
            entityId: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`,
            recordId,
        }));
        await t.test('a whole slip of two lines comes back', async () => {
            const four = { ...ten, quantity: '4', total: '20' };
            const sold = await order('Whole back', [ten, four]);
            const slip = await ship(sold.id);
            strict_1.default.deepEqual((0, line_account_beside_js_1.differences)(await beside(sold.id)), []);
            await putBack(slip);
            const both = await beside(sold.id);
            strict_1.default.deepEqual((0, line_account_beside_js_1.differences)(both), []);
            strict_1.default.deepEqual(both.accounts.map((a) => [
                a.taken.quantity,
                a.putBack.quantity,
                a.toTake.quantity,
                a.toBill.quantity,
            ]), [
                ['7', '7', '10', '0'],
                ['4', '4', '4', '0'],
            ]);
        });
        await t.test('no figure of a bill for who may not read bills', async () => {
            const sold = await order('Hidden bills', [ten]);
            await ship(sold.id);
            await press(sold.id);
            const figure = async (mayReadBills) => {
                const read = (0, line_stock_position_read_js_1.lineStockPositionRead)({
                    invoke: (view, request) => runtime.queryGateway.invoke(view, request),
                    previewEligibility: async (view, queryId, companyId) => !mayReadBills && queryId.includes(taken_billing_fixture_js_1.BILL)
                        ? 'ineligible'
                        : runtime.queryGateway.previewEligibility(view, queryId, companyId),
                }, reader);
                const [page] = await runtime.entry.run(MANAGER, (view) => read(view, agent_world_js_1.COMPANY, {
                    entityId: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`,
                    recordId: sold.id,
                }));
                strict_1.default.ok(page?.status === 'ready');
                return (0, line_position_js_1.linePositionWords)(page);
            };
            const told = await figure(true);
            strict_1.default.deepEqual(told.columns.slice(-2), [
                'Billed by button',
                'Still to bill by button',
            ]);
            strict_1.default.deepEqual(told.rows[0].cells.slice(-2), ['7', '0']);
            const hidden = await figure(false);
            strict_1.default.ok(!hidden.columns.some((c) => /bill/iu.test(c)), 'a bill figure was shown to somebody who may not read bills');
            strict_1.default.equal(hidden.rows[0].cells.length, 5);
        });
        await t.test('a removed draft leaves its goods to bill', async () => {
            const sold = await order('Removed draft', [ten]);
            await ship(sold.id);
            const { documentId } = await press(sold.id);
            const drafted = await beside(sold.id);
            strict_1.default.equal(drafted.accounts[0].toBill.quantity, '0');
            await pool.query(`UPDATE ${table(taken_billing_fixture_js_1.BILL)} SET archived_at=now(), revision=revision+1 WHERE tenant_id=$1 AND record_id=$2`, [scope[0], documentId]);
            const both = await beside(sold.id);
            strict_1.default.equal(both.accounts[0].toBill.quantity, '7');
            strict_1.default.deepEqual((0, line_account_beside_js_1.differences)(both), []);
        });
        await t.test('6 EA are out and the line is changed to BOX: words, and no figure', async () => {
            const sold = await order('In boxes', [{ ...ten, perSlip: '6' }]);
            await ship(sold.id);
            const page = async () => {
                const [found] = await runtime.entry.run(MANAGER, (view) => positions(view, agent_world_js_1.COMPANY, {
                    entityId: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`,
                    recordId: sold.id,
                }));
                return (0, line_position_js_1.linePositionWords)(found);
            };
            strict_1.default.equal((await page()).rows[0].cells.at(-1), '6');
            await company.editLine(sold.lines[0], { unit: 'BOX' });
            const changed = await page();
            strict_1.default.equal(changed.rows[0].cells.at(-1), '—', 'a figure that the button refuses is shown as still to bill');
            strict_1.default.match(changed.notes.join('\n'), /Line 1 · Sample: 6 EA were taken and are not billed, but the line is in BOX now/u);
            await strict_1.default.rejects(press(sold.id), /is in BOX, but EA were taken/u);
            // The way out it names: back to EA, and the button bills them.
            await company.editLine(sold.lines[0], { unit: 'EA' });
            strict_1.default.equal((await page()).rows[0].cells.at(-1), '6');
            const { documentId } = await press(sold.id);
            strict_1.default.equal((await company.shown(documentId))[0][1], '30.00');
        });
        await t.test('FINDING: 7 pumps are out and billed; then the line names a filter', async () => {
            const filter = await master('item', {
                sku: 'FILTER-1',
                name: 'Filter',
                base_unit: 'EA',
            });
            const sold = await order('Other item', [ten]);
            const slip = await ship(sold.id);
            const { documentId } = await press(sold.id);
            await issue(documentId, '35');
            strict_1.default.equal((await billLines(documentId)).length, 1);
            // As a lifecycle that leaves its lines open lets a person do.
            await pool.query(`UPDATE ${table(`${taken_billing_fixture_js_1.ORDER}_lines`)} SET revision=revision+1, ${link(`${taken_billing_fixture_js_1.ORDER}_lines_product`)}=$3 WHERE tenant_id=$1 AND record_id=$2`, [scope[0], sold.lines[0], filter]);
            const both = await beside(sold.id);
            // Before the switch: "billed: page 7, account 0", and the page asked
            // to void a bill of goods that are all still with the customer.
            strict_1.default.deepEqual((0, line_account_beside_js_1.differences)(both), []);
            const told = (await company.pageNotes(sold.id)).join(' ');
            strict_1.default.doesNotMatch(told, /came back|voided/u);
            strict_1.default.match(told, /removed or changed its item/u);
            const [a] = both.accounts;
            strict_1.default.deepEqual(a.apart, {
                out: '7',
                billed: '7',
                overBilled: '0',
            });
            strict_1.default.equal(a.overBilled.quantity, '0');
            // Now they do come back: that is said, of the item before.
            await putBack(slip);
            const after = (await company.pageNotes(sold.id)).join(' ');
            strict_1.default.match(after, /Line 1 · the item it named before: 7 billed by button, but only 0 still out, because goods came back/u);
        });
    });
});
