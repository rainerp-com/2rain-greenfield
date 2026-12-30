"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-244 (estimate 400 s)
/**
 * TAKEN-LINE-1 (PROOF-2: REPAIR S30, S35, MAKE 23) in Chromium, on a business
 * whose owner lets open jobs and open orders be changed. A person opens a job
 * with 2 of 5 on the shelf, is told why a line with parts out stays, and at
 * Close reads what is still on order and chooses: keep it, or take it off.
 * Worked out by hand: ordered 5, received 3, so 2 to come; taken off, the
 * order asks for 3.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const postgres_js_1 = require("../helpers/postgres.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const STOCK = (0, index_js_1.deriveLineStockIds)((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.JOB}_lines`));
(0, node_test_1.default)('TAKEN-LINE-1: a job is closed by clicking, and what is still to come is kept or taken off the order', { timeout: 900_000 }, async () => {
    const jobs = (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.withoutOrderingFor)(true), {
        kind: 'extendLifecycle',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        states: [],
        transitions: [],
        editableIn: ['Open'],
    });
    // A sent order is fixed; “Change again” opens its lines.
    const base = (0, part_for_record_designs_js_1.changed)(jobs, {
        kind: 'extendLifecycle',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER),
        states: [{ label: 'Sent', role: 'inProgress' }],
        transitions: [
            { label: 'Send', from: 'Open', to: 'Sent' },
            { label: 'Change again', from: 'Sent', to: 'Open' },
            { label: 'Close sent', from: 'Sent', to: 'Closed' },
        ],
        editableIn: ['Open'],
    });
    await (0, postgres_js_1.withEphemeralPostgres)('taken-line-clicks', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)(base, (0, part_for_record_designs_js_1.orderingChange)(base), 'taken-line-clicks', connection, pool);
        let browser;
        try {
            const installed = [
                test_1.chromium.executablePath(),
                '/opt/pw-browsers/chromium',
                '/usr/bin/google-chrome',
            ].find((path) => (0, node_fs_1.existsSync)(path));
            browser = await test_1.chromium.launch({
                ...(installed ? { executablePath: installed } : {}),
            });
            const context = await browser.newContext();
            await context.addCookies([
                { name: 'northstar-demo-actor', value: 'manager', url: w.origin },
            ]);
            const o = (0, owner_clicks_js_1.ownerClicks)(await context.newPage(), w.origin, w.origin);
            const visit = (type, recordId) => o.visit(`${w.origin}/?${new URLSearchParams({
                surface: `${part_for_record_designs_js_1.ns}surface.${type}_detail`,
                record: recordId,
                [`${part_for_record_designs_js_1.ns}parameter.${type}_get_legal_entity_scope`]: w.scope[2],
            }).toString()}`);
            /** What an order's line asks for now; null when it was removed. */
            const asks = async (line) => {
                const lines = w.table((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.ORDER}_lines`));
                const { rows } = await pool.query(`SELECT CASE WHEN archived_at IS NULL THEN trim_scale(${lines.column((0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_requested`))})::text END AS n
                 FROM ${lines.name} WHERE record_id = $1`, [line]);
                return rows[0].n;
            };
            const came = async (name, order, item, quantity) => w.receive(await w.arrival(name, order.recordId, [
                { item, quantity, origin: order.lines[0], cost: '1' },
            ]));
            // MAKE 23: 2 on the shelf of 5 needed. The page says both figures.
            const valve = await w.item('VALVE');
            const shelf = await w.order('Shelf', [
                { item: valve, quantity: '2' },
            ]);
            await came('Truck 1', shelf, valve, '2');
            const job = await w.job('Job 35', [[valve, '5']], true);
            await visit(part_for_record_designs_js_1.JOB, job.recordId);
            await o.press('Open');
            await o.press('Confirm Open');
            await visit(part_for_record_designs_js_1.JOB, job.recordId);
            strict_1.default.match(await o.text(), /Line 1 · Sample VALVE: 2 EA here and held for this record\. Nobody else can take it\. Line 1 · Sample VALVE: 3 EA still to order\./u);
            // S30: the 2 are taken; the form does not lower the line below them.
            const slip = w.succeeded(await w.press(STOCK.takeOperationId, {
                recordId: job.recordId,
                quantities: [{ lineId: job.lines[0], quantity: '2' }],
            }));
            await w.confirmTake(slip.recordId);
            await visit(part_for_record_designs_js_1.JOB, job.recordId);
            await o.press('Edit');
            await o.fill('Line 1 needed', '1');
            await o.press('Save draft');
            strict_1.default.match(await o.text(), /Line 1 · VALVE: 2 EA taken from stock and not put back, so this line cannot be lowered to 1\. First press “Prepare return” on the slip Job 35\/1\./u, 'the form lowers a line below what is out, or does not say why not');
            // S35: 5 more ordered for a second job, 3 came.
            const seal = await w.item('SEAL');
            const two = await w.job('Job 36', [[seal, '5']]);
            const order = await w.order('PO-1', [
                { item: seal, quantity: '5', for: two.lines[0] },
            ]);
            await came('Truck 2', order, seal, '3');
            await visit(part_for_record_designs_js_1.JOB, two.recordId);
            await o.press('Close');
            strict_1.default.match(await o.text(), /Still on order for this record: line 1 · Sample SEAL, 2 EA on PO-1\. Unless it is taken off the order, it stays there, and what arrives after this is not kept for this record\./u, 'what is still to come is not said before the yes');
            strict_1.default.match(await o.text(), /What is still on order Keep it on the order\. What arrives is free stock\. Take it off the order: PO-1, line 1 goes from 5 EA to 3 EA, what is here of it\./u);
            await o.tick('Take it off the order: PO-1, line 1 goes from 5 EA to 3 EA, what is here of it.');
            await o.press('Confirm Close');
            strict_1.default.match(await o.text(), /PO-1, line 1 now orders 3 EA, what is here of it\. 2 EA taken off\./u);
            strict_1.default.equal(await asks(order.lines[0]), '3', 'what was taken off is still ordered');
            strict_1.default.equal(await w.heldFor(two.lines[0]), 0);
            // Kept, as it is chosen beforehand; another order is sent already.
            const three = await w.job('Job 37', [
                [seal, '9'],
                [valve, '4'],
            ]);
            const kept = await w.order('PO-2', [
                { item: seal, quantity: '6', for: three.lines[0] },
            ]);
            const sent = await w.order('PO-3', [
                { item: valve, quantity: '4', for: three.lines[1] },
            ]);
            await w.move(part_for_record_designs_js_1.ORDER, sent.recordId, 'send');
            await visit(part_for_record_designs_js_1.JOB, three.recordId);
            await o.press('Cancel');
            strict_1.default.match(await o.text(), /Take it off the order: PO-2, line 1 is removed\. PO-3, line 1 stays on the order: the order is Sent, and its lines cannot be changed there\. “Change again” on the order opens them\./u);
            await o.press('Confirm Cancel');
            strict_1.default.deepEqual([await asks(kept.lines[0]), await asks(sent.lines[0])], ['6', '4'], 'an order was changed though nobody chose it');
            // Nothing of it came: the order's line goes.
            const four = await w.job('Job 38', [[seal, '9']]);
            const none = await w.order('PO-4', [
                { item: seal, quantity: '6', for: four.lines[0] },
            ]);
            await visit(part_for_record_designs_js_1.JOB, four.recordId);
            await o.press('Cancel');
            await o.tick('Take it off the order: PO-4, line 1 is removed.');
            // 1 arrives between the page and the yes: that is not what was read.
            await came('Truck 3', none, seal, '1');
            await o.press('Confirm Cancel');
            strict_1.default.match(await o.text(), /PO-4, line 1 was not changed: it is not as it was when you confirmed\. Look at the order\./u);
            strict_1.default.equal(await asks(none.lines[0]), '6');
            const five = await w.job('Job 39', [[seal, '9']]);
            const gone = await w.order('PO-5', [
                { item: seal, quantity: '5', for: five.lines[0] },
            ]);
            await visit(part_for_record_designs_js_1.JOB, five.recordId);
            await o.press('Cancel');
            await o.tick('Take it off the order: PO-5, line 1 is removed.');
            await o.press('Confirm Cancel');
            strict_1.default.match(await o.text(), /PO-5, line 1 was taken off the order\./u);
            strict_1.default.equal(await asks(gone.lines[0]), null);
            // A job with nothing on order is not asked.
            const plain = await w.job('Job 40', [[seal, '1']]);
            await visit(part_for_record_designs_js_1.JOB, plain.recordId);
            await o.press('Close');
            strict_1.default.doesNotMatch(await o.text(), /on order/u);
        }
        finally {
            await browser?.close();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
