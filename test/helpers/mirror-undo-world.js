"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.undoRelease = undoRelease;
exports.mirrorUndoWorld = mirrorUndoWorld;
/**
 * LEDGER-ENTRIES-2: a company that keeps its stock in the books, where one
 * press takes a unit out at 9,400.00 and issues an invoice of 11,300.00, and
 * one later press takes both back. The later press stands for an operation of
 * the platform: it locks as the header of `planJournalMirrors` says, calls that
 * door, and runs the two undos by their own operations in one transaction.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const entry_plan_js_1 = require("../../packages/postgres-provider/src/entry-plan.js");
const issue_locks_js_1 = require("../../packages/postgres-provider/src/issue-locks.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const record_writer_transaction_js_1 = require("../../packages/postgres-provider/src/record-writer-transaction.js");
const step_locks_js_1 = require("../../packages/postgres-provider/src/step-locks.js");
const stock_serializer_js_1 = require("../../packages/postgres-provider/src/stock-serializer.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const builder_stock_books_js_1 = require("./builder-stock-books.js");
const docgen_fixture_js_1 = require("./docgen-fixture.js");
const inventory_valuation_fixture_js_1 = require("./inventory-valuation-fixture.js");
const step_posting_fixture_js_1 = require("./step-posting-fixture.js");
const step_posting_world_js_1 = require("./step-posting-world.js");
const VOID = `${agent_world_js_1.NS}:operation.custom_invoice_action_void`;
const PUT_BACK = `${agent_world_js_1.NS}:operation.custom_work_order_lines_stock_return_put_back`;
const BACK = `${agent_world_js_1.NS}:entity.custom_work_order_lines_stock_return`;
const ana = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** With a payment and a credit note of the invoice's own lines. `late`: parts
 * also come back while the job is closed. */
function undoRelease(late = false, 
/** What this company added besides; nothing, as a rule. */
more = (before) => before) {
    let before = (0, step_posting_fixture_js_1.postingBefore)([
        {
            kind: 'declareOpenItemPosting',
            entity: docgen_fixture_js_1.DOCGEN_BILL.invoice,
            defaultRoleId: 'northstar.ledger:role.revenue',
            allowedRoleIds: ['northstar.ledger:role.revenue'],
        },
    ], { costed: true, ways: true, untaxed: true, late });
    for (const [label, use, prefix, creditRole] of [
        ['Receipt', 'Receipt use', 'RC', undefined],
        ['Credit', 'Credit use', 'CN', record_members_js_1.CREDIT_INVOICE_LINES],
    ]) {
        const change = (0, index_js_1.draftSettlement)(before, label, {
            target: docgen_fixture_js_1.DOCGEN_BILL.invoice,
            applicationLabel: use,
            prefix,
            ...(creditRole && { creditRole }),
        });
        strict_1.default.ok(change, label);
        const result = (0, index_js_1.applyCustomizationPatches)(before, change.patches);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
        const { authored } = result;
        authored.package = before.package;
        before = authored;
    }
    before = more(before);
    return (0, step_posting_fixture_js_1.postingRelease)(before, [(0, step_posting_fixture_js_1.dateInvoice)(before)], (authored) => {
        const booked = (0, builder_stock_books_js_1.withReceiptBooks)(authored);
        // A move between two places, confirmed by a person, with no money moved.
        return {
            ...booked,
            operations: booked.operations.map((operation) => operation.operationId === `${agent_world_js_1.NS}:operation.inventory_transaction_post`
                ? {
                    ...operation,
                    stockBinding: {
                        bindingVersion: 'stockAccounting/v1',
                        familyId: `${agent_world_js_1.NS}:entity.inventory_transaction`,
                        effect: 'transfer',
                        assetRole: 'northstar.ledger:role.inventory_asset',
                        counterRole: 'northstar.ledger:role.inventory_asset',
                    },
                }
                : operation),
        };
    });
}
/** What a person's page is told, from the outside in. */
const words = (error) => {
    const said = [];
    let at = error;
    while (at) {
        said.push(`${String(at.code)} ${at.message}`);
        at = at.cause;
    }
    return said.join(' < ');
};
async function mirrorUndoWorld(name, late = false, more) {
    const s = await (0, step_posting_world_js_1.stepPostingWorld)(name, undoRelease(late, more));
    const { admin, company, world, table, relation } = s;
    await s.books();
    await s.costedStock();
    await s.addAccount('1050', 'undeposited_funds');
    await admin.query("UPDATE platform.ledger_accounts SET active=false WHERE account_code='4500'");
    const unit = await s.master('item', {
        [`${agent_world_js_1.NS}:field.item_sku`]: 'UNIT-1',
        [`${agent_world_js_1.NS}:field.item_name`]: 'Unit',
    });
    const supplier = (await admin.query(`SELECT record_id::text AS id FROM ${table(`${agent_world_js_1.NS}:entity.party`)} LIMIT 1`)).rows[0].id;
    await (0, inventory_valuation_fixture_js_1.seedInventoryValuation)({
        item: unit,
        location: s.van,
        customer: supplier,
        scope: company,
        invoke: world.invoke,
        create: (local, values, relations) => world.create(local, values, relations),
    }, {
        costs: ['9400', '9400', '9400'],
        effectiveAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
    });
    /** The company's day now: a document made after midnight has the new one. */
    const today = async () => (await admin.query("SELECT (now() AT TIME ZONE 'America/Edmonton')::date::text AS day")).rows[0].day;
    /** A job with one unit on it, charged at 11,300.00, not finished. */
    const open = async (label, item = unit) => {
        const id = await s.create('work_order', { name: label, currency: 'CAD', po_number: 'PO-1' }, { client: s.client, take_from: s.van });
        await s.create('work_order_lines', {
            line_number: '1',
            part: `${label} 1`,
            qty: '1',
            amount: '11300',
            done_on: '2026-01-05',
        }, { parent: id, item });
        return id;
    };
    /** Finish: the two entries in one press (LEDGER-ENTRIES-1). */
    const sell = async (label, item = unit) => {
        const id = await open(label, item);
        const prepared = await s.review('work_order', 'finish', id);
        strict_1.default.ok(prepared.grant, JSON.stringify(prepared.review));
        const done = await s.confirm('work_order', 'finish', prepared);
        strict_1.default.equal(done.outcome, 'done', done.why);
        return id;
    };
    const one = async (sql, args) => {
        const { rows } = await admin.query(sql, [...args]);
        strict_1.default.equal(rows.length, 1, sql);
        return rows[0].id;
    };
    const gateways = world.runtime;
    /** What the person reads before the one yes: the put-back is drafted, both
     * undos are reviewed. Nothing is posted. */
    const prepare = async (label, order) => {
        const slip = await one(`SELECT record_id::text AS id FROM ${table(step_posting_fixture_js_1.SLIP)} WHERE archived_at IS NULL
        AND ${relation(`${agent_world_js_1.NS}:relation.custom_work_order_lines_stock_slip_work_order`)}=$1`, [order]);
        const made = await world.invoke('custom_work_order_lines_stock_draft_put_back', { recordId: slip });
        strict_1.default.equal(made.outcome, 'succeeded');
        const back = await one(`SELECT r.record_id::text AS id FROM ${table(BACK)} r WHERE r.archived_at IS NULL AND to_jsonb(r)::text LIKE '%'||$1||'%'
        AND ${s.column(BACK, `${agent_world_js_1.NS}:derived_state_field.machine.custom_work_order_lines_stock_return`)} LIKE '%_ready'`, [slip]);
        return review(order, slip, back, await s.invoiceOf(label));
    };
    const review = async (order, slip, back, invoice) => {
        const shown = await gateways.entry.run(ana, (view) => gateways.operationGateway.prepareIssueConfirmation(view, PUT_BACK, back, company));
        return {
            order,
            slip,
            back,
            invoice,
            transaction: await one('SELECT DISTINCT transaction_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1', [slip]),
            attempt: (0, node_crypto_1.randomUUID)(),
            keys: [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()],
            voids: {
                input: {
                    recordId: invoice,
                    expectedRevision: await s.revisionOf('invoice', invoice),
                    arguments: {},
                },
            },
            puts: { input: shown.review.input, grant: shown.grant },
        };
    };
    /** A button that posts, reviewed; the press is given back. */
    const reviewed = async (operationId, recordId) => {
        const { review: shown, grant } = await gateways.entry.run(ana, (view) => gateways.operationGateway.prepareIssueConfirmation(view, operationId, recordId, company));
        return () => gateways.entry
            .run(ana, (view) => gateways.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: shown.input,
            confirmationGrant: grant,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
        }, gateways.operationMediation.issueInvocation(view, 'UI')))
            .then(() => 'done', words);
    };
    const action = (type, does) => `${agent_world_js_1.NS}:operation.custom_${type}_action_${does}`;
    /** Money received, not used yet; the press that uses it on an invoice. */
    const payment = async (invoice, amount) => {
        const receipt = await s.create('receipt', { name: 'Paid', currency: 'CAD', document_date: await today(), amount }, { customer: s.client });
        strict_1.default.equal(await (await reviewed(action('receipt', 'issue'), receipt))(), 'done');
        const expectedRevision = await s.revisionOf('receipt', receipt);
        const applicationId = (0, node_crypto_1.randomUUID)();
        return {
            use: () => world
                .invoke('custom_receipt_use_create', {
                recordId: receipt,
                expectedRevision,
                arguments: { lines: [{ applicationId, target: invoice, amount }] },
            })
                .then(() => 'done', words),
            release: async () => world.invoke('custom_receipt_use_archive', {
                recordId: receipt,
                expectedRevision: await s.revisionOf('receipt', receipt),
                arguments: { applicationIds: [applicationId] },
            }),
        };
    };
    /** A credit note of the invoice's one line; the press that issues it. */
    const credit = async (invoice, amount) => {
        const line = await one(`SELECT record_id::text AS id FROM ${table(`${agent_world_js_1.NS}:entity.custom_invoice_lines`)}
        WHERE ${relation(`${agent_world_js_1.NS}:relation.custom_invoice_lines_parent`)}=$1 AND archived_at IS NULL`, [invoice]);
        const id = await s.create('credit', { name: 'Less', currency: 'CAD', document_date: await today() }, { customer: s.client, invoice });
        await s.create('credit_lines', { line_number: '1', amount }, { parent: id, invoice_line: line });
        return { id, issue: await reviewed(action('credit', 'issue'), id) };
    };
    /** A waiting slip or put-back made to look prepared some days ago. */
    const age = (entityId, field, id, days) => {
        const at = s.column(entityId, `${agent_world_js_1.NS}:field.${field}`);
        return admin.query(`UPDATE ${table(entityId)} SET ${at}=now()-make_interval(days => $2) WHERE record_id=$1`, [id, days]);
    };
    const dateBack = (back, daysAgo) => age(BACK, 'custom_work_order_lines_stock_return_returned_at', back, daysAgo);
    /** What the books hold back of one stock transaction is posted now. */
    const release = async (sourceId) => {
        const client = await admin.connect();
        try {
            await client.query('BEGIN');
            await client.query(`SELECT set_config('north_star.tenant_id',tenant_id::text,true), set_config('north_star.environment_id',environment_id::text,true)
           FROM platform.active_release_pointers WHERE tenant_id=$1`, [s.tenant]);
            await client.query(`SELECT north_star_internal.stock_release_hold($1,transaction_id,now())
           FROM (SELECT DISTINCT transaction_id FROM platform.inventory_movement_facts WHERE source_record_id=$2) one`, [company, sourceId]);
            await client.query('COMMIT');
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
    };
    /** The same sale by its own buttons, the unit taken some days ago. */
    const sellByHand = async (label, daysAgo) => {
        const id = await open(label);
        const issue = await s.draftByHand(label, id);
        strict_1.default.equal(await issue(), 'done');
        await world.invoke('custom_work_order_lines_stock_draft_take', {
            recordId: id,
        });
        const slip = await one(`SELECT record_id::text AS id FROM ${table(step_posting_fixture_js_1.SLIP)} WHERE ${relation(`${agent_world_js_1.NS}:relation.custom_work_order_lines_stock_slip_work_order`)}=$1`, [id]);
        await age(step_posting_fixture_js_1.SLIP, 'custom_work_order_lines_stock_slip_taken_at', slip, daysAgo);
        strict_1.default.equal(await (await reviewed(step_posting_fixture_js_1.TAKE_SLIP, slip))(), 'done');
        return id;
    };
    const post = async (kind, values, relations) => {
        const draft = await world.create(kind, values, relations);
        const posted = await world.invoke(`${kind}_post`, {
            recordId: draft.recordId,
            expectedRevision: draft.revision,
        });
        strict_1.default.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
        return draft;
    };
    const option = (local) => `${agent_world_js_1.NS}:option.${local}`;
    /** One of a new part at 9,400.00, its order billed, paid and closed: once it
     * is sold nothing of it is open any more. */
    const buyOne = async (sku) => {
        const item = await s.master('item', {
            [`${agent_world_js_1.NS}:field.item_sku`]: sku,
            [`${agent_world_js_1.NS}:field.item_name`]: 'Unit that goes',
        });
        const at = new Date(Date.now() - 3 * 86_400_000).toISOString();
        const order = await world.create('purchase_order', { supplier_party_id: supplier, order_date: at, currency: 'CAD' }, {});
        const line = await world.create('purchase_order_line', {
            line_number: '1',
            item_id: item,
            ordered_quantity: '1',
            unit_price: '9400',
            tax_rate_percent: '0',
        }, { order: order.recordId });
        const press = async (does) => {
            const done = await world.invoke(`purchase_order_${does}`, {
                recordId: order.recordId,
                expectedRevision: (await world.read('purchase_order', order.recordId))
                    .revision,
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        await press('release');
        const receipt = await world.create('goods_receipt', {
            state: option('goods_receipt_state_draft'),
            kind: option('goods_receipt_kind_initial'),
            effective_at: at,
            location_id: s.van,
            reason_code: 'RECEIVE',
            reason_narrative: 'One unit',
        }, { order: order.recordId });
        await world.create('goods_receipt_line', {
            line_number: '1',
            item_id: item,
            quantity: '1',
            unit_id: 'EA',
            cost_status: option('goods_receipt_line_cost_status_known'),
            unit_cost: '9400',
            currency: 'CAD',
        }, { receipt: receipt.recordId, order_line: line.recordId });
        const came = await world.invoke('goods_receipt_post', {
            recordId: receipt.recordId,
            expectedRevision: receipt.revision,
        });
        strict_1.default.equal(came.outcome, 'succeeded', JSON.stringify(came));
        const bill = await post('vendor_bill', {
            state: option('vendor_bill_state_draft'),
            bill_date: at,
            supplier_total: '9400',
        }, { order: order.recordId });
        await post('vendor_payment', {
            state: option('vendor_payment_state_draft'),
            payment_date: at,
            amount: '9400',
            method: option('vendor_payment_method_cheque'),
        }, { bill: bill.recordId });
        await press('close');
        return item;
    };
    /** Two cards of one part made one, by the person's own preview and yes. */
    const mergeParts = async (duplicateId, keepId) => {
        const pair = { entityId: `${agent_world_js_1.NS}:entity.item`, duplicateId, keepId };
        const seen = await gateways.entry.run(ana, (view) => gateways.recordMerges.preview(view, pair));
        strict_1.default.ok(seen.kind === 'preview' && seen.confirmation, JSON.stringify(seen));
        const { confirmation } = seen;
        const answer = await gateways.entry.run(ana, (view) => gateways.recordMerges.confirm(view, {
            ...pair,
            ...confirmation,
            requestKey: (0, node_crypto_1.randomUUID)(),
        }));
        strict_1.default.equal(answer.kind, 'merged', JSON.stringify(answer));
    };
    let shelf;
    /** One unit goes to another place, with no money moved; its press. */
    const transfer = async () => {
        shelf ??= await s.master('location', {
            [`${agent_world_js_1.NS}:field.location_code`]: 'SHELF-2',
            [`${agent_world_js_1.NS}:field.location_name`]: 'Shelf two',
        });
        const id = (0, node_crypto_1.randomUUID)();
        const at = new Date().toISOString();
        await world.create('inventory_transaction', {
            actor_id: 'fixture',
            effective_at: at,
            recorded_at: at,
            reason_code: 'MOVE',
            reason_narrative: 'Moved elsewhere',
            source_id: id,
            source_type: 'inventoryTransaction',
            state: `${agent_world_js_1.NS}:option.inventory_transaction_state_draft`,
            type: `${agent_world_js_1.NS}:option.inventory_transaction_type_transfer`,
        }, {}, id);
        await world.create('inventory_transaction_line', {
            item_id: unit,
            from_location_id: s.van,
            to_location_id: shelf,
            line_number: '1',
            quantity: '1',
            unit_id: 'EA',
        }, { transaction: id });
        return reviewed(`${agent_world_js_1.NS}:operation.inventory_transaction_post`, id);
    };
    /** The two undos by their own buttons. */
    const byHand = {
        void: (invoice) => s
            .press('invoice', 'action_void', invoice, { arguments: {} })
            .then(() => 'done', words),
        back: (back) => reviewed(PUT_BACK, back).then((go) => go(), words),
    };
    const pool = gateways.recordTemplates
        .pool;
    /** Steps (1) to (3) of the door's header. */
    const lock = async (client, scope, undo, 
    /** The part the unit was merged into since. */
    leadsTo = []) => {
        await (0, stock_serializer_js_1.acquireStockIdentityLocks)(client, [unit, ...leadsTo].map((itemId) => ({
            ...{ tenantId: scope.tenantId, environmentId: scope.environmentId },
            legalEntityId: company,
            itemId,
            locationId: s.van,
        })));
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
            (0, issue_locks_js_1.counterpartyLockText)(scope, company, s.client),
        ]);
        await (0, module_runtime_interpreter_js_1.withModuleRuntimeRole)(client, () => (0, step_locks_js_1.lockStepRecords)(client, s.storage, scope, [
            { entityId: step_posting_fixture_js_1.ORDER, recordId: undo.order },
            { entityId: docgen_fixture_js_1.DOCGEN_BILL.invoice, recordId: undo.invoice },
            { entityId: step_posting_fixture_js_1.SLIP, recordId: undo.slip },
            { entityId: BACK, recordId: undo.back },
        ], [{ entityId: `${agent_world_js_1.NS}:entity.location`, recordId: s.van }]));
    };
    /** The one press. `door`: what stands where the door is called. */
    const undoBoth = (undo, { door = true, only, locks = lock, order = ['void', 'back'], between, } = {}) => gateways.entry
        .run(ana, (view) => {
        const context = (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view);
        const invoke = (operationId, input, key, grant) => gateways.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: key,
            confirmationGrant: grant,
        }, gateways.operationMediation.issueInvocation(view, 'UI'));
        return (0, record_writer_transaction_js_1.commitConfirmedSteps)(pool, context, undo.attempt, async () => {
            await (0, record_writer_transaction_js_1.withRecordWrite)(pool, context, async (client) => {
                await locks(client, context, undo);
                if (door)
                    await (0, entry_plan_js_1.planJournalMirrors)(client, context, view.release.releaseId, {
                        companyId: company,
                        invoices: [undo.invoice],
                        slips: [undo.transaction],
                    });
            });
            await between?.();
            for (const step of order) {
                if (only && step !== only)
                    continue;
                if (step === 'void')
                    await invoke(VOID, undo.voids.input, undo.keys[0], gateways.operationMediation.issueConfirmationGrant(view, VOID, undo.voids.input));
                else
                    await invoke(PUT_BACK, undo.puts.input, undo.keys[1], undo.puts.grant);
            }
        });
    })
        .then(() => 'done', words);
    /** Every entry by its number: what made it, its day, and its lines. */
    const journal = async () => (await admin.query(`SELECT x.entry_number::int AS n, x.reason_code AS reason, x.accounting_date::text AS day,
                (x.recorded_at AT TIME ZONE 'America/Edmonton')::date::text AS made,
                array_agg(a.account_code || ' ' || l.side || ' ' || l.amount ORDER BY a.account_code, l.side) AS lines
           FROM platform.ledger_entries x
           JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
           JOIN platform.ledger_accounts a ON a.account_id=l.account_id
          GROUP BY x.entry_number, x.reason_code, x.accounting_date, x.recorded_at ORDER BY x.entry_number`)).rows;
    /** The company's day at the moment the last entry was made: midnight may
     * have passed since the world was built. */
    const lastMade = async () => (await journal()).at(-1).made;
    /** What each account stands at, in cents, debit less credit. */
    const balances = async () => Object.fromEntries((await admin.query(`SELECT a.account_code AS code, sum(b.debit_total-b.credit_total)::text AS net FROM platform.ledger_balances b
             JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id) GROUP BY 1 ORDER BY 1`)).rows.map(({ code, net }) => [code, Number(net)]));
    /** The unit in the van: how many, and the cents all its movements stand for. */
    const stock = async () => (await admin.query(`SELECT sum(m.quantity_delta)::float8 AS units, sum(k.minor_delta)::float8 AS cents FROM platform.inventory_movement_facts m
           JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id) WHERE m.item_id=$1`, [unit])).rows[0];
    return {
        ...s,
        unit,
        today,
        open,
        sell,
        prepare,
        reviewAgain: (undo) => review(undo.order, undo.slip, undo.back, undo.invoice),
        reviewed,
        payment,
        credit,
        byHand,
        dateBack,
        release,
        sellByHand,
        transfer,
        lock,
        buyOne,
        mergeParts,
        undoBoth,
        journal,
        lastMade,
        balances,
        stock,
    };
}
