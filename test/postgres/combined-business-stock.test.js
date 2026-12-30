"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-384 (estimate 166 s)
/**
 * COMBINED-BUSINESS-1, operating shard: stock and repair. The combined
 * rental, repair and distribution application (all fifteen publishable
 * changes installed; each is published through review and activation in its
 * own publishing shard, combined-business-publish-*) buys stock, sells
 * it, and runs one repair job that takes a part off stock and bills labour
 * and parts; then stock and the ledger are reconciled. Every step the
 * combined business cannot do through owner-configurable blocks is observed
 * as a named gap (test/helpers/combined-business-gaps.ts), never worked
 * around.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const combined_business_gaps_js_1 = require("../helpers/combined-business-gaps.js");
const combined_business_world_js_1 = require("../helpers/combined-business-world.js");
const fld = (local) => `${agent_world_js_1.NS}:field.custom_${local}`;
const rel = (local) => `${agent_world_js_1.NS}:relation.custom_${local}`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const SLIP_TAKE = `${agent_world_js_1.NS}:operation.custom_repair_order_lines_stock_slip_take`;
/** Ledger rows of this tenant, read as the fixture superuser. */
async function ledger(w) {
    const tenant = w.app.runtime.identity.tenantId;
    const { rows } = await w.database.pool.query(`SELECT x.entry_id::text AS entry, x.record_id::text AS record, x.reason_code AS reason,
            l.role_id AS role, l.side, l.amount::text AS amount
       FROM platform.ledger_entries x
       JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
      WHERE x.tenant_id = $1
      ORDER BY x.entry_id, l.line_number`, [tenant]);
    return rows;
}
/** Stock movements and posted balances of this tenant (the released lists). */
async function stockFigures(w) {
    const movements = await w.world.list((0, arrange_js_1.q)('inventory_movement_list'));
    const balances = await w.world.list((0, arrange_js_1.q)('posted_stock_balance_list'));
    const key = (item, location) => `${String(item)}@${String(location)}`;
    const moved = new Map();
    for (const m of movements) {
        const k = key(m.values[`${agent_world_js_1.NS}:field.inventory_movement_item_id`], m.values[`${agent_world_js_1.NS}:field.inventory_movement_location_id`]);
        moved.set(k, (moved.get(k) ?? 0) +
            Number(m.values[`${agent_world_js_1.NS}:field.inventory_movement_quantity_delta`]));
    }
    const posted = new Map();
    for (const b of balances) {
        const k = key(b.values[`${agent_world_js_1.NS}:field.posted_stock_balance_item_id`], b.values[`${agent_world_js_1.NS}:field.posted_stock_balance_location_id`]);
        posted.set(k, (posted.get(k) ?? 0) +
            Number(b.values[`${agent_world_js_1.NS}:field.posted_stock_balance_posted_quantity`]));
    }
    return { movements, moved, posted };
}
(0, node_test_1.default)('the combined business buys, sells and repairs, and its stock and ledger reconcile', { timeout: 470_000 }, async (t) => {
    const batches = (0, combined_business_world_js_1.combinedBatches)().length;
    await (0, combined_business_world_js_1.withCombinedBusiness)('combined-stock', { from: batches, to: batches }, async (w) => {
        const { world } = w;
        const { notebook: item, calgary: here, cascade, lethbridge } = (0, arrange_js_1.ids)();
        const observed = new Set();
        const startOnHand = await (0, arrange_js_1.onHand)(world, item, here);
        const startMovements = (await stockFigures(w)).movements.length;
        const startLedger = (await ledger(w)).length;
        await t.test('purchase: 7 received into stock', async () => {
            const po = await (0, arrange_js_1.purchaseOrder)(world, cascade, [{ item, quantity: '7', price: '3.25' }], true, here);
            const receipt = await world.create('goods_receipt', {
                state: `${agent_world_js_1.NS}:option.goods_receipt_state_draft`,
                kind: `${agent_world_js_1.NS}:option.goods_receipt_kind_initial`,
                effective_at: new Date().toISOString(),
                location_id: here,
                reason_code: 'RECEIVE',
                reason_narrative: 'Received in full',
            }, { order: po.recordId });
            await world.create('goods_receipt_line', {
                line_number: '1',
                item_id: item,
                quantity: '7',
                unit_id: 'EA',
                cost_status: `${agent_world_js_1.NS}:option.goods_receipt_line_cost_status_known`,
                unit_cost: '3.25',
                currency: 'CAD',
            }, { receipt: receipt.recordId, order_line: po.lines[0] });
            const current = await world.read('goods_receipt', receipt.recordId);
            const posted = await world.invoke('goods_receipt_post', {
                recordId: receipt.recordId,
                expectedRevision: current.revision,
            });
            strict_1.default.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
            strict_1.default.equal(await (0, arrange_js_1.onHand)(world, item, here), startOnHand + 7);
            // G04: the receipt moved stock and wrote no journal.
            strict_1.default.equal((await ledger(w)).length, startLedger);
            observed.add('G04-stock-books');
        });
        await t.test('sale: 3 shipped and invoiced', async () => {
            const so = await (0, arrange_js_1.salesOrder)(world, lethbridge, [
                { item, quantity: '3', price: '12.5' },
            ]);
            await (0, arrange_js_1.ship)(world, so, item, '3', here);
            strict_1.default.equal(await (0, arrange_js_1.onHand)(world, item, here), startOnHand + 4);
            const inv = await (0, arrange_js_1.invoice)(world, so.recordId);
            strict_1.default.equal(inv.total, '37.5');
            // G05: the first-party invoice reaches no ledger entry.
            strict_1.default.equal((await ledger(w)).length, startLedger);
            observed.add('G05-sale-invoice-books');
        });
        await t.test('repair: a part off stock and labour billed on the invoice', async () => {
            // G09: the repair business's Job has no "take stock" operation.
            const live = await w.app.runtime.entry.run(MANAGER, async (view) => JSON.stringify(view.projections.operation.payload));
            strict_1.default.ok(!live.includes('custom_job_lines_stock_draft_take'));
            strict_1.default.ok(live.includes('custom_repair_order_lines_stock_draft_take'));
            observed.add('G09-job-stock');
            // The employee (G03: the full-release demo role) opens the job.
            const employee = { actor: 'buyer' };
            const order = (0, node_crypto_1.randomUUID)();
            const created = await world.invoke('custom_repair_order_create', {
                recordId: order,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [fld('repair_order_name')]: 'Pump overhaul',
                    [fld('repair_order_currency')]: 'CAD',
                },
                relations: {
                    [rel('repair_order_customer')]: lethbridge,
                    [rel('repair_order_take_from')]: here,
                },
            }, employee);
            strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
            observed.add('G03-employee-role');
            const line = async (n, values, itemId) => {
                const r = await world.invoke('custom_repair_order_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [fld('repair_order_lines_line_number')]: n,
                        ...values,
                    },
                    relations: {
                        [rel('repair_order_lines_parent')]: order,
                        ...(itemId
                            ? { [rel('repair_order_lines_item')]: itemId }
                            : {}),
                    },
                }, employee);
                strict_1.default.equal(r.outcome, 'succeeded', JSON.stringify(r));
            };
            await line('1', {
                [fld('repair_order_lines_part')]: 'Notebook as a part',
                [fld('repair_order_lines_qty')]: '2',
                [fld('repair_order_lines_amount')]: '25',
            }, item);
            // G08: labour is an amount typed on the line, not hours x rate.
            await line('2', {
                [fld('repair_order_lines_part')]: 'Labour',
                [fld('repair_order_lines_hours')]: '1.5',
                [fld('repair_order_lines_amount')]: '90',
            });
            observed.add('G08-labour-rate');
            // Take the part: one slip, confirmed through the kernel's review.
            const take = await world.invoke('custom_repair_order_lines_stock_draft_take', { recordId: order }, employee);
            strict_1.default.equal(take.outcome, 'succeeded', JSON.stringify(take));
            const slips = await world.list((0, arrange_js_1.q)('custom_repair_order_lines_stock_slip_list'));
            strict_1.default.equal(slips.length, 1);
            const slip = slips[0].recordId;
            const reviewed = await w.app.runtime.entry.run(MANAGER, (view) => w.app.runtime.operationGateway.prepareIssueConfirmation(view, SLIP_TAKE, slip, agent_world_js_1.COMPANY));
            const confirmed = await w.app.runtime.entry.run(MANAGER, (view) => w.app.runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: SLIP_TAKE,
                input: reviewed.review.input,
                confirmationGrant: reviewed.grant,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
            }, w.app.runtime.operationMediation.issueInvocation(view, 'UI')));
            strict_1.default.equal(confirmed.outcome, 'succeeded', JSON.stringify(confirmed));
            strict_1.default.equal(await (0, arrange_js_1.onHand)(world, item, here), startOnHand + 2);
            // G07: the take moved quantity only; no journal.
            strict_1.default.equal((await ledger(w)).length, startLedger);
            observed.add('G07-part-cost');
            // Bill the repair lines onto an invoice draft.
            const repair = await world.read('custom_repair_order', order);
            const billed = await world.invoke('custom_repair_order_invoice_generate', {
                recordId: order,
                expectedRevision: repair.revision,
            });
            strict_1.default.equal(billed.outcome, 'succeeded', JSON.stringify(billed));
            const draft = billed.capabilityResult
                .documentId;
            strict_1.default.ok(draft);
            // G06: the books, started by the demo manager (owner) through the
            // bookkeeping operations.
            const company = await world.read('legal_entity', agent_world_js_1.COMPANY);
            const started = await world.invoke('bookkeeping_books_start_set', {
                recordId: agent_world_js_1.COMPANY,
                expectedRevision: company.revision,
                arguments: { date: '2026-01-01', expectedPrior: '' },
            });
            strict_1.default.equal(started.outcome, 'succeeded', JSON.stringify(started));
            const chart = await world.invoke('bookkeeping_chart_setup', {
                recordId: agent_world_js_1.COMPANY,
                expectedRevision: (await world.read('legal_entity', agent_world_js_1.COMPANY))
                    .revision,
                arguments: {
                    starter: 'canada',
                    version: '1',
                    jurisdiction: 'CA-BC',
                },
            });
            strict_1.default.equal(chart.outcome, 'succeeded', JSON.stringify(chart));
            // The lines were earned on the press day, the company's civil
            // day (America/Edmonton); the invoice is dated that day.
            const day = new Intl.DateTimeFormat('en-CA', {
                timeZone: 'America/Edmonton',
            }).format(new Date());
            const invoiceRecord = await world.read('custom_invoice', draft);
            const dated = await world.invoke('custom_invoice_update', {
                recordId: draft,
                expectedRevision: invoiceRecord.revision,
                patch: { [fld('invoice_document_date')]: day },
            });
            strict_1.default.equal(dated.outcome, 'succeeded', JSON.stringify(dated));
            const lines = await world.list((0, arrange_js_1.q)('custom_invoice_lines_list'), {
                parentScope: {
                    recordId: draft,
                    relationId: rel('invoice_lines_parent'),
                },
            });
            // The invoice carries exactly the billed parts and labour.
            strict_1.default.deepEqual(lines
                .map((l) => (0, arrange_js_1.canonical)(String(l.values[fld('invoice_lines_amount')])))
                .sort(), ['25', '90']);
            const issued = await world.invoke('custom_invoice_action_issue', {
                recordId: draft,
                expectedRevision: (await world.read('custom_invoice', draft))
                    .revision,
                arguments: {
                    total: '115',
                    postingDigest: (await (0, billing_drafts_world_js_1.previewPosting)(w.database.pool, world, 'custom_invoice_action_issue', draft)).postingDigest,
                    lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)(lines.map((l) => ({
                        recordId: l.recordId,
                        revision: l.revision,
                    }))),
                },
            });
            strict_1.default.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
            const journal = (await ledger(w)).filter((r) => r.record === draft);
            strict_1.default.deepEqual(journal.map((r) => [r.role, r.side, r.amount]).sort(), [
                ['northstar.ledger:role.receivable', 'D', '11500'],
                ['northstar.ledger:role.revenue', 'C', '11500'],
            ]);
            observed.add('G06-books-setup');
        });
        await t.test('reconcile: stock on hand equals movements; the trial balance balances', async () => {
            const { movements, moved, posted } = await stockFigures(w);
            strict_1.default.equal(movements.length, startMovements + 3);
            strict_1.default.deepEqual([...posted].filter(([, n]) => n !== 0).sort(), [...moved].filter(([, n]) => n !== 0).sort());
            strict_1.default.equal((0, arrange_js_1.canonical)(String(await (0, arrange_js_1.onHand)(world, item, here))), String(startOnHand + 2));
            const rows = await ledger(w);
            const sum = (side) => rows
                .filter((r) => r.side === side)
                .reduce((a, r) => a + BigInt(r.amount), 0n);
            strict_1.default.equal(sum('D'), sum('C'));
            // G04 again: no stock movement of this shard has a journal entry.
            const journaled = new Set(rows.map((r) => r.record));
            strict_1.default.ok(movements.every((m) => !journaled.has(m.recordId) &&
                !journaled.has(String(m.values[`${agent_world_js_1.NS}:field.inventory_movement_source_id`]))));
        });
        strict_1.default.deepEqual([...observed].sort(), combined_business_gaps_js_1.COMBINED_BUSINESS_GAPS.filter((g) => g.seenIn === 'postgres/combined-business-stock.test.ts')
            .map((g) => g.id)
            .sort());
    });
});
