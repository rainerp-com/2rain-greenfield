"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-545 (estimate 231 s)
/**
 * MERGE-RECORDS-1, review round 3, on PostgreSQL in a company whose stock is
 * in the books: goods that went out as a part that was merged away since come
 * back. They land on the old part exactly as every return does, and in the
 * same transaction go on to the part that stayed, with exactly what they cost.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const approval_answers_js_1 = require("../../packages/postgres-provider/src/approval-answers.js");
const record_merge_js_1 = require("../../apps/web/src/record-merge.js");
const record_merge_words_js_1 = require("../../packages/postgres-provider/src/record-merge-words.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const part_return_world_js_1 = require("../helpers/part-return-world.js");
const stock_books_fixture_js_1 = require("../helpers/stock-books-fixture.js");
const ITEM = 'northstar.app:entity.item';
let w;
let p;
let release = () => { };
let closed = Promise.resolve();
(0, node_test_1.before)(async () => {
    await new Promise((ready, failed) => {
        closed = (0, document_stock_world_js_1.withStockDocuments)('part', async (world) => {
            w = world;
            p = await (0, part_return_world_js_1.partReturns)(w, true);
            ready();
            await new Promise((done) => {
                release = done;
            });
        }, true, 'enrol');
        closed.catch(failed);
    });
}, { timeout: 300_000 });
(0, node_test_1.after)(async () => {
    release();
    await closed;
});
const revision = async (entityId, recordId) => Number((await w.pool.query(`SELECT revision::text FROM ${w.table(entityId)} WHERE record_id=$1`, [recordId])).rows[0].revision);
/** Received, billed by the supplier, paid, and the order closed. */
const buy = async (item, costs) => {
    const received = await p.receive(item, costs);
    const { order } = received;
    const total = String(costs.reduce((sum, [q]) => sum + Number(q), 0));
    const post = async (kind, values, relations) => {
        const draft = await w.world.create('vendor_' + kind, values, relations);
        const posted = await w.world.invoke('vendor_' + kind + '_post', {
            recordId: draft.recordId,
            expectedRevision: draft.revision,
        });
        strict_1.default.equal(posted.outcome, 'succeeded');
        return draft.recordId;
    };
    const at = new Date().toISOString();
    const bill = await post('bill', {
        state: w.ns + 'option.vendor_bill_state_draft',
        bill_date: at,
        supplier_total: total,
    }, { order });
    await post('payment', {
        state: w.ns + 'option.vendor_payment_state_draft',
        payment_date: at,
        amount: total,
        method: w.ns + 'option.vendor_payment_method_cheque',
    }, { bill });
    const done = await w.world.invoke('purchase_order_close', {
        recordId: order,
        expectedRevision: await revision(w.ns + 'entity.purchase_order', order),
    });
    strict_1.default.equal(done.outcome, 'succeeded');
    return received;
};
const pairOf = (duplicateId, keepId) => ({
    entityId: ITEM,
    duplicateId,
    keepId,
});
const preview = (pair) => w.runtime.entry.run(w.manager, (view) => w.runtime.recordMerges.preview(view, pair));
const merge = async (duplicateId, keepId) => {
    const pair = pairOf(duplicateId, keepId);
    const seen = await preview(pair);
    strict_1.default.ok(seen.kind === 'preview' && seen.confirmation, JSON.stringify(seen));
    const answer = await w.runtime.entry.run(w.manager, (view) => w.runtime.recordMerges.confirm(view, {
        ...pair,
        ...seen.confirmation,
        requestKey: (0, node_crypto_1.randomUUID)(),
    }));
    strict_1.default.equal(answer.kind, 'merged', JSON.stringify(answer));
    return seen;
};
const onHand = async (item) => {
    const { rows } = await w.pool.query(`SELECT trim_scale(coalesce(sum(m.quantity_delta),0))::text AS quantity,coalesce(sum(k.minor_delta),0)::text AS minor
       FROM platform.inventory_movement_facts m
       LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      WHERE m.item_id=$1`, [item]);
    return [rows[0].quantity, rows[0].minor];
};
const facts = async (item) => (await w.pool.query(`SELECT m.effect,trim_scale(m.quantity_delta)::text AS quantity,k.minor_delta::text AS minor
         FROM platform.inventory_movement_facts m
         JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE m.item_id=$1 ORDER BY m.effective_at,m.recorded_at,m.effect DESC`, [item])).rows.map((r) => [r.effect, r.quantity, r.minor]);
(0, node_test_1.default)('a part and then the rest come back under the old part and go on to the one that stayed, to the cent', async () => {
    const [old, kept] = [await p.newItem(), await p.newItem()];
    // 10 for 13.34: three of them are 4.00, and 4.00 / 3 is not whole cents.
    await buy(old, [['10', '1.3335']]);
    await buy(kept, [['5', '8']]);
    const slip = await p.take(old, '3');
    await p.take(old, '7');
    await merge(old, kept);
    const before = await p.agrees('after the merge');
    const back = await p.putBack(slip, '1');
    strict_1.default.deepEqual([await onHand(old), await onHand(kept)], [
        ['0', '0'],
        ['6', String(4000 + 133)],
    ], 'what came back is not on the part that stayed at what it cost');
    // The return itself is today's: cost of sales gets back its own cents.
    strict_1.default.deepEqual((await p.journal(back.id)).map((l) => [l.account, l.side, l.amount]), [
        ['cost', 'C', '133'],
        ['asset', 'D', '133'],
    ]);
    const after = await p.agrees('after goods came back under a merged part');
    strict_1.default.equal(BigInt(after.asset_minor) - BigInt(before.asset_minor), 133n);
    await p.putBack(slip);
    strict_1.default.deepEqual(await facts(old), [
        ['receipt', '10', '1334'],
        ['issue', '-3', '-400'],
        ['issue', '-7', '-934'],
        ['return', '1', '133'],
        ['mergeOut', '-1', '-133'],
        ['return', '2', '267'],
        ['mergeOut', '-2', '-267'],
    ]);
    strict_1.default.deepEqual((await facts(kept)).slice(1), [
        ['mergeIn', '1', '133'],
        ['mergeIn', '2', '267'],
    ]);
    strict_1.default.deepEqual(await onHand(old), ['0', '0']);
    await p.agrees('after everything is back');
    // What came back is ordinary stock of the part that stayed.
    await p.take(kept, '8');
    strict_1.default.deepEqual(await onHand(kept), ['0', '0']);
    await p.agrees('after all of it left again');
});
const recordUrl = (surface, recordId) => new URL(`http://localhost/?${new URLSearchParams({ surface, record: recordId }).toString()}`);
(0, node_test_1.default)('the person reads where the goods come in before they confirm', async () => {
    const [old, kept] = [await p.newItem(), await p.newItem()];
    await buy(old, [['2', '5']]);
    const slip = await p.take(old, '2');
    const [oldName, keptName] = await Promise.all([old, kept].map(async (id) => {
        const { values } = await w.world.read('item', id);
        return `${String(values[w.ns + 'field.item_name'])} (${String(values[w.ns + 'field.item_sku'])})`;
    }));
    const plain = await p.reviewBack(slip, []);
    strict_1.default.doesNotMatch(plain.review.summary, /merged into/u);
    const document = {
        entityId: w.f.fullReturn.block.header.entity,
        recordId: plain.review.input.recordId,
        company: agent_world_js_1.COMPANY,
    };
    const landing = async () => (await w.runtime.entry.run(w.manager, (view) => w.runtime.recordMerges.landing(view, [document]))).get(document.recordId);
    strict_1.default.equal(await landing(), undefined, 'nothing was merged yet');
    await merge(old, kept);
    // Read before the merge, pressed after it: the person never read where the
    // goods go, so nothing moves until they have.
    const books = await p.reconcile();
    await strict_1.default.rejects(p.confirm(plain), /The reviewed document changed/u, 'a confirmation from before the merge brought goods into another part');
    strict_1.default.deepEqual([await onHand(old), await onHand(kept), await p.reconcile()], [['0', '0'], ['0', '0'], books]);
    // Its page and whoever approves it say where they go.
    strict_1.default.deepEqual(await landing(), [{ from: oldName, into: keptName }]);
    const pages = await w.runtime.entry.run(w.manager, async (view) => {
        const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((one) => one.surfaceRole === 'record' &&
            (0, surface_runtime_js_1.returnShown)(view, recordUrl(one.surfaceId, document.recordId)));
        const plainPage = { statusCode: 200, html: '<main><h1>Return</h1></main>' };
        const shown = surface &&
            (0, surface_runtime_js_1.returnShown)(view, recordUrl(surface.surfaceId, document.recordId));
        return {
            shown: shown && { ...shown, company: agent_world_js_1.COMPANY },
            page: await (0, surface_runtime_js_1.withLandingNotice)(view, plainPage, document, w.runtime.recordMerges),
            approvals: JSON.stringify(await (0, approval_answers_js_1.approvalCard)({
                queryGateway: w.runtime.queryGateway,
                operationGateway: w.runtime.operationGateway,
                landing: (of, documents) => w.runtime.recordMerges.landing(of, documents),
            })(view, {
                approvalId: (0, node_crypto_1.randomUUID)(),
                kind: 'move',
                recordId: document.recordId,
                recordType: document.entityId,
                companyId: agent_world_js_1.COMPANY,
                operationId: w.f.fullReturn.operation.operationId,
                requestedBy: 'somebody',
                input: null,
                status: 'PENDING',
                decidedBy: null,
                decisionReason: null,
            })),
        };
    });
    strict_1.default.deepEqual(pages.shown, document, 'its page does not know it');
    strict_1.default.ok(pages.page.html.includes('data-lands-as'));
    for (const told of [pages.page.html, pages.approvals])
        strict_1.default.ok(told.includes('When they are put back, they come in as'), 'whoever opens or approves the return does not read where it lands');
    strict_1.default.match((0, record_merge_js_1.landingWords)((await landing())), /was merged into .+ after these goods went out\. When they are put back, they come in as /u);
    const again = await w.review(document.recordId, w.f.fullReturn.operation.operationId);
    strict_1.default.equal((await p.confirm(again)).outcome, 'succeeded');
    strict_1.default.deepEqual([await onHand(old), await onHand(kept)], [
        ['0', '0'],
        ['2', '1000'],
    ]);
    strict_1.default.equal(await landing(), undefined, 'a posted return still says it');
    const { review } = again;
    strict_1.default.ok(review.summary.includes(`${oldName} comes in as ${keptName}, the item it was merged into.`), review.summary);
});
(0, node_test_1.default)('goods of a part without stock at the merge still go on, along a chain, and then nothing is restored', async () => {
    const [first, second, third] = [
        await p.newItem(),
        await p.newItem(),
        await p.newItem(),
    ];
    await buy(first, [['3', '5']]);
    const slip = await p.take(first, '3');
    await merge(first, second);
    await merge(second, third);
    await p.putBack(slip, '1');
    strict_1.default.deepEqual([await onHand(first), await onHand(second), await onHand(third)], [
        ['0', '0'],
        ['0', '0'],
        ['1', '500'],
    ]);
    await p.agrees('after a return along a chain');
    await strict_1.default.rejects(w.world.invoke('item_restore', {
        recordId: first,
        expectedRevision: await revision(ITEM, first),
    }), /its stock moved to the record that stayed/u, 'a part whose goods went on was restored');
});
(0, node_test_1.default)('in the books, no refusal and no preview names a stock adjustment, which such a company refuses', async () => {
    const [old, kept] = [await p.newItem(), await p.newItem()];
    const { receipt, orderLines, order } = await buy(old, [['2', '5']]);
    await p.take(old, '2');
    const seen = await merge(old, kept);
    strict_1.default.deepEqual(seen.laterReturns, {
        land: true,
        refused: true,
        sendBack: false,
        inBooks: true,
    });
    const said = (0, record_merge_words_js_1.mergeEffects)(seen).filter((effect) => /put back later|no longer be returned/u.test(effect));
    strict_1.default.equal(said.length, 2);
    strict_1.default.match(said[0], /come in as .+, at exactly what they cost/u);
    strict_1.default.match(said[1], /cannot be recorded in stock again here/u);
    strict_1.default.doesNotMatch(said.join(' '), /with a stock adjustment/u);
    const { rows } = await w.pool.query('SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1', [receipt]);
    const back = await w.world.create('goods_receipt', {
        state: w.ns + 'option.goods_receipt_state_draft',
        kind: w.ns + 'option.goods_receipt_kind_reversal',
        effective_at: new Date().toISOString(),
        location_id: w.location,
        reason_code: 'REVERSE',
        reason_narrative: 'Merge proof',
    }, { order, supersedes: receipt });
    await strict_1.default.rejects(w.world.create('goods_receipt_line', {
        line_number: '1',
        item_id: old,
        quantity: '-2',
        unit_id: 'EA',
        cost_status: w.ns + 'option.goods_receipt_line_cost_status_known',
        unit_cost: '5',
        currency: 'CAD',
        reversal_of_movement_id: rows[0].id,
    }, { receipt: back.recordId, order_line: orderLines[0] }), /keeps its stock in the books, which accept no stock adjustment/u);
});
(0, node_test_1.default)('two people who bring the same goods back at once bring them once', async () => {
    const [old, kept] = [await p.newItem(), await p.newItem()];
    await buy(old, [['4', '5']]);
    const slip = await p.take(old, '4');
    await merge(old, kept);
    const lines = [{ line: slip.line, quantity: '3' }];
    const reviews = [
        await p.reviewBack(slip, lines),
        await p.reviewBack(slip, lines),
    ];
    const key = (0, node_crypto_1.randomUUID)();
    const race = await Promise.allSettled(reviews.map((r, at) => p.confirm(r, at ? (0, node_crypto_1.randomUUID)() : key)));
    strict_1.default.deepEqual(race.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
    // The same press again answers with what it did, and carries nothing twice.
    if (race[0].status === 'fulfilled')
        await p.confirm(reviews[0], key);
    strict_1.default.deepEqual([await onHand(old), await onHand(kept)], [
        ['0', '0'],
        ['3', '1500'],
    ]);
});
(0, node_test_1.default)('a return and a merge of the part it leads to, at once, never strand the goods', async () => {
    const [old, kept, last] = [
        await p.newItem(),
        await p.newItem(),
        await p.newItem(),
    ];
    await buy(old, [['2', '5']]);
    const slip = await p.take(old, '2');
    await merge(old, kept);
    const reviewed = await p.reviewBack(slip, []);
    const seen = await preview(pairOf(kept, last));
    strict_1.default.ok(seen.kind === 'preview' && seen.confirmation);
    const [returned, merged] = await Promise.allSettled([
        p.confirm(reviewed),
        w.runtime.entry.run(w.manager, (view) => w.runtime.recordMerges.confirm(view, {
            ...pairOf(kept, last),
            ...seen.confirmation,
            requestKey: (0, node_crypto_1.randomUUID)(),
        })),
    ]);
    const done = merged.status === 'fulfilled' &&
        merged.value.kind === 'merged';
    strict_1.default.ok(returned.status === 'fulfilled' || done, 'neither of them posted');
    const total = async () => {
        const held = [await onHand(old), await onHand(kept), await onHand(last)];
        strict_1.default.deepEqual(held[0], ['0', '0']);
        if (done)
            strict_1.default.deepEqual(held[1], ['0', '0']);
        return held.reduce((sum, [quantity]) => sum + Number(quantity), 0);
    };
    strict_1.default.equal(await total(), returned.status === 'fulfilled' ? 2 : 0);
    if (returned.status === 'rejected') {
        await p.putBack(slip);
        strict_1.default.equal(await total(), 2);
    }
    await p.agrees('after a return beside a merge');
});
(0, node_test_1.default)('a return that waits for a merge to commit is asked to be read again, and then lands', async () => {
    const [old, kept] = [await p.newItem(), await p.newItem()];
    await buy(old, [['2', '5']]);
    // Nothing is on hand: the merge takes no stock lock the return could meet.
    const slip = await p.take(old, '2');
    const reviewed = await p.reviewBack(slip, []);
    const pair = pairOf(old, kept);
    const seen = await preview(pair);
    strict_1.default.ok(seen.kind === 'preview' && seen.confirmation);
    const holder = await w.pool.connect();
    const waiting = async (pid) => {
        for (let tries = 0; tries < 200; tries++) {
            const { rows } = await w.pool.query('SELECT count(*)::int AS n FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid))>0 AND pid<>$1', [pid]);
            if (rows[0].n)
                return rows[0].n;
            await new Promise((next) => setTimeout(next, 25));
        }
        return 0;
    };
    try {
        await holder.query('BEGIN');
        await holder.query(`SELECT 1 FROM ${w.table(ITEM)} WHERE record_id=$1 FOR UPDATE`, [old]);
        const { rows } = await holder.query('SELECT pg_backend_pid() AS pid');
        const merging = w.runtime.entry.run(w.manager, (view) => w.runtime.recordMerges.confirm(view, {
            ...pair,
            ...seen.confirmation,
            requestKey: (0, node_crypto_1.randomUUID)(),
        }));
        strict_1.default.ok(await waiting(rows[0].pid), 'the merge did not wait');
        const returning = p.confirm(reviewed).then(() => 'returned', (error) => String(error));
        await new Promise((next) => setTimeout(next, 700));
        await holder.query('COMMIT');
        strict_1.default.equal((await merging).kind, 'merged');
        strict_1.default.match(await returning, /The reviewed document changed/u, 'a return beside a merge was told that its goods cannot come back');
    }
    finally {
        await holder.query('ROLLBACK').catch(() => undefined);
        holder.release();
    }
    strict_1.default.deepEqual([await onHand(old), await onHand(kept)], [
        ['0', '0'],
        ['0', '0'],
    ]);
    const again = await w.review(reviewed.review.input.recordId, w.f.fullReturn.operation.operationId);
    await p.confirm(again);
    strict_1.default.deepEqual([await onHand(old), await onHand(kept)], [
        ['0', '0'],
        ['2', '1000'],
    ]);
    await p.agrees('after a return that met a merge');
});
(0, node_test_1.default)('goods bought in another currency than the part that stayed are refused in words, and nothing moves', async () => {
    const [old, kept] = [await p.newItem(), await p.newItem()];
    await buy(old, [['2', '5']]);
    const slip = await p.take(old, '2');
    await merge(old, kept);
    const { rows } = await w.pool.query(`SELECT record_id::text AS id FROM ${w.table(w.ns + 'entity.party')}`);
    const usd = await (0, stock_books_fixture_js_1.stockReceipts)({ ...w, item: kept }, rows[0].id).receive([{ quantity: '1', unitCost: '4', currency: 'USD' }], agent_world_js_1.COMPANY);
    strict_1.default.equal(usd.result.outcome, 'succeeded');
    const books = await p.reconcile();
    await strict_1.default.rejects(p.putBack(slip, '1'), /could not be taken in there: the two items were bought in different currencies/u);
    strict_1.default.deepEqual([await onHand(old), await onHand(kept), await p.reconcile()], [['0', '0'], ['1', '400'], books], 'a refused return left something behind');
});
