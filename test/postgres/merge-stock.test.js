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
// postgres-suite: postgres-330 (estimate 133 s)
/**
 * MERGE-RECORDS-1, slice 1b on real PostgreSQL, in a company without stock
 * accounting: all stock of a duplicate part moves at its exact cost in one
 * posting with the archive, once, whoever presses and however often; and the
 * refusals that keep a wrong quantity or value from moving.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const pg_1 = require("pg");
const agent_world_js_1 = require("../agent/agent-world.js");
const frozen_cost_book_js_1 = require("../../packages/postgres-provider/src/frozen-cost-book.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const inventory_valuation_fixture_js_1 = require("../helpers/inventory-valuation-fixture.js");
const ITEM = 'northstar.app:entity.item';
let w;
let supplier;
let release = () => { };
let closed = Promise.resolve();
(0, node_test_1.before)(async () => {
    await new Promise((ready, failed) => {
        closed = (0, document_stock_world_js_1.withStockDocuments)('part', async (world) => {
            w = world;
            supplier = await w.master('party');
            await w.world.invoke('party_role_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: {
                    [w.ns + 'field.party_role_kind']: w.ns + 'option.supplier',
                    [w.ns + 'field.party_role_status']: w.ns + 'option.active',
                },
                relations: { [w.ns + 'relation.party_role_party']: supplier },
            });
            ready();
            await new Promise((done) => {
                release = done;
            });
        }, true);
        closed.catch(failed);
    });
}, { timeout: 300_000 });
(0, node_test_1.after)(async () => {
    release();
    await closed;
});
const newItem = async (sku, unit = 'EA') => {
    const recordId = (0, node_crypto_1.randomUUID)();
    const made = await w.world.invoke('item_create', {
        recordId,
        values: {
            [w.ns + 'field.item_sku']: sku,
            [w.ns + 'field.item_name']: 'Part ' + sku,
            [w.ns + 'field.item_base_unit']: unit,
        },
        relations: {},
    });
    strict_1.default.equal(made.outcome, 'succeeded');
    return recordId;
};
/** Bought, received, billed and paid: 10 for each cost, in its own closed
 * order. `billed` false leaves the received goods without a bill. */
const receive = async (item, costs, billed = true) => {
    const seeded = await (0, inventory_valuation_fixture_js_1.seedInventoryValuation)({
        item,
        location: w.location,
        customer: supplier,
        scope: agent_world_js_1.COMPANY,
        invoke: w.world.invoke,
        create: (local, values, relations) => w.world.create(local, local === 'purchase_order'
            ? { ...values, freight_amount: null, other_fee_amount: null }
            : local === 'purchase_order_line'
                ? { ...values, tax_rate_percent: '0' }
                : values, relations),
    }, { costs: [...costs] });
    for (const { order } of seeded.receipts) {
        if (billed)
            await payBill(order.recordId);
        await closeOrder(order.recordId);
    }
    return seeded.receipts.map(({ order }) => order.recordId);
};
/** The supplier's bill for all that came, posted and paid. */
const payBill = async (order) => {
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
        supplier_total: '990',
    }, { order });
    await post('payment', {
        state: w.ns + 'option.vendor_payment_state_draft',
        payment_date: at,
        amount: '990',
        method: w.ns + 'option.vendor_payment_method_cheque',
    }, { bill });
};
const closeOrder = async (recordId) => {
    const { rows } = await w.pool.query(`SELECT revision::text FROM ${w.table(w.ns + 'entity.purchase_order')} WHERE record_id=$1`, [recordId]);
    const done = await w.world.invoke('purchase_order_close', {
        recordId,
        expectedRevision: Number(rows[0].revision),
    });
    strict_1.default.equal(done.outcome, 'succeeded');
};
const merges = () => w.runtime.recordMerges;
const preview = (pair) => w.runtime.entry.run(w.manager, (view) => merges().preview(view, pair));
const ready = async (pair) => {
    const answer = await preview(pair);
    strict_1.default.ok(answer.kind === 'preview' && answer.confirmation, JSON.stringify(answer));
    return answer;
};
const confirm = (pair, seen, requestKey = (0, node_crypto_1.randomUUID)()) => w.runtime.entry.run(w.manager, (view) => merges().confirm(view, { ...pair, ...seen.confirmation, requestKey }));
const pairOf = (duplicateId, keepId) => ({
    entityId: ITEM,
    duplicateId,
    keepId,
});
const column = (entity, field) => '"' +
    w.f.storage.entities
        .find((e) => e.entityId === w.ns + 'entity.' + entity)
        .columns.find((c) => c.canonicalFieldId === w.ns + 'field.' + field)
        .physicalName +
    '"';
const onHand = async (item) => {
    const { rows } = await w.pool.query(`SELECT trim_scale(coalesce(sum(${column('inventory_movement', 'inventory_movement_quantity_delta')}),0))::text AS quantity
       FROM ${w.table(w.ns + 'entity.inventory_movement')}
      WHERE ${column('inventory_movement', 'inventory_movement_item_id')}::text=$1`, [item]);
    return rows[0].quantity;
};
const facts = async (item) => (await w.pool.query(`SELECT m.effect,trim_scale(m.quantity_delta)::text AS quantity,k.minor_delta::text AS minor
         FROM platform.inventory_movement_facts m
         JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE m.item_id=$1 ORDER BY m.recorded_at,m.effect DESC`, [item])).rows.map((r) => [r.effect, r.quantity, r.minor]);
const archived = async (item) => (await w.pool.query(`SELECT archived_at IS NOT NULL AS archived FROM ${w.table(ITEM)} WHERE record_id=$1`, [item])).rows[0].archived;
(0, node_test_1.default)('all stock moves at its exact cost, and the archive with it', async () => {
    const [old, kept] = [await newItem('MS-1-OLD'), await newItem('MS-1')];
    await receive(old, ['1.3335']);
    await receive(kept, ['8']);
    const pair = pairOf(old, kept);
    const seen = await ready(pair);
    strict_1.default.deepEqual(seen.stock, {
        quantity: '10',
        unitId: 'EA',
        locations: 1,
        values: ['CAD 13.34'],
        uncosted: '0',
    });
    const key = (0, node_crypto_1.randomUUID)();
    const done = await confirm(pair, seen, key);
    strict_1.default.ok(done.kind === 'merged' && done.stockMoved, JSON.stringify(done));
    strict_1.default.deepEqual([await onHand(old), await onHand(kept), await archived(old)], ['0', '20', true]);
    strict_1.default.deepEqual(await facts(old), [['mergeOut', '-10', '-1334']]);
    strict_1.default.deepEqual(await facts(kept), [['mergeIn', '10', '1334']]);
    // The same press again and a new one move nothing more.
    strict_1.default.equal((await confirm(pair, seen, key)).kind, 'merged');
    strict_1.default.equal((await confirm(pair, seen)).kind, 'merged');
    strict_1.default.equal(await onHand(kept), '20');
    // Its stock is gone, so the duplicate cannot be restored.
    const { rows } = await w.pool.query(`SELECT revision::text FROM ${w.table(ITEM)} WHERE record_id=$1`, [old]);
    await strict_1.default.rejects(w.world.invoke('item_restore', {
        recordId: old,
        expectedRevision: Number(rows[0].revision),
    }), /its stock moved to the record that stayed/u);
});
(0, node_test_1.default)('two people who merge the same part at once move its stock once', async () => {
    const [old, kept] = [await newItem('MS-2-OLD'), await newItem('MS-2')];
    await receive(old, ['3']);
    const pair = pairOf(old, kept);
    const seen = [await ready(pair), await ready(pair)];
    const answers = await Promise.all(seen.map((one) => confirm(pair, one).catch((error) => error)));
    strict_1.default.ok(answers.some((a) => a.kind === 'merged'), JSON.stringify(answers));
    strict_1.default.deepEqual([await onHand(old), await onHand(kept)], ['0', '10']);
    strict_1.default.deepEqual(await facts(kept), [['mergeIn', '10', '3000']]);
});
(0, node_test_1.default)('stock that arrives after the preview must be looked at again', async () => {
    const [old, kept] = [await newItem('MS-3-OLD'), await newItem('MS-3')];
    await receive(old, ['3']);
    const pair = pairOf(old, kept);
    const seen = await ready(pair);
    await receive(old, ['4']);
    strict_1.default.deepEqual(await confirm(pair, seen), {
        kind: 'refused',
        reason: 'changed',
    });
    strict_1.default.deepEqual([await onHand(old), await onHand(kept)], ['20', '0']);
});
(0, node_test_1.default)('no stock moves when the archive does not happen', async () => {
    const [old, kept] = [await newItem('MS-4-OLD'), await newItem('MS-4')];
    await receive(old, ['3']);
    const pair = pairOf(old, kept);
    const seen = await ready(pair);
    const gateway = w.runtime.operationGateway;
    // The archive is skipped behind the posting's back: the database itself
    // refuses to commit half a merge.
    gateway.invoke = () => Promise.resolve({ outcome: 'succeeded' });
    try {
        const answer = await confirm(pair, seen).catch((error) => error);
        strict_1.default.notEqual(answer.kind, 'merged');
    }
    finally {
        delete gateway.invoke;
    }
    strict_1.default.deepEqual([await onHand(old), await onHand(kept), await archived(old)], ['10', '0', false]);
    strict_1.default.equal((await confirm(pair, await ready(pair))).kind, 'merged');
});
(0, node_test_1.default)('goods received and not billed yet keep the part where it is', async () => {
    const [old, kept] = [await newItem('MS-4B-OLD'), await newItem('MS-4B')];
    const [order] = await receive(old, ['3'], false);
    const pair = pairOf(old, kept);
    const seen = await preview(pair);
    strict_1.default.ok(seen.kind === 'preview', JSON.stringify(seen));
    strict_1.default.deepEqual(seen.blockers.map((g) => [g.entityId, g.shown.map((s) => s.recordId)]), [[w.ns + 'entity.purchase_order', [order]]], 'a closed order whose goods were never billed was taken for finished');
    await payBill(order);
    strict_1.default.equal((await confirm(pair, await ready(pair))).kind, 'merged');
});
(0, node_test_1.default)('goods that come back under a merged part go on to the one that stayed, at what they cost', async () => {
    const [old, kept] = [await newItem('MS-4C-OLD'), await newItem('MS-4C')];
    await receive(old, ['1.335']);
    const issue = await w.draft('3', undefined, false, old);
    strict_1.default.equal((await w.post(await w.review(issue.id))).outcome, 'succeeded');
    const putBack = w.f.fullReturn.operation.operationId;
    // One of the three comes back before the merge: a third of the 4.01 that
    // left is 1.34 to the cent.
    const early = await w.review(await w.createReturn(issue.id, undefined, [
        { line: issue.line, quantity: '1' },
    ]), putBack);
    await w.post(early, (0, node_crypto_1.randomUUID)(), early.grant, putBack);
    const pair = pairOf(old, kept);
    const seen = await ready(pair);
    strict_1.default.deepEqual(seen.laterReturns, { land: true, refused: true, sendBack: false, inBooks: false }, 'the preview says nothing true of later returns');
    strict_1.default.equal((await confirm(pair, seen)).kind, 'merged');
    // 13.35 came, 4.01 left, 1.34 of it is back: 10.68 for the eight left.
    strict_1.default.deepEqual(await facts(old), [
        ['issue', '-3', '-401'],
        ['return', '1', '134'],
        ['mergeOut', '-8', '-1068'],
    ]);
    strict_1.default.deepEqual(await facts(kept), [['mergeIn', '8', '1068']]);
    const reviewed = await w.review(await w.createReturn(issue.id, undefined, [
        { line: issue.line, quantity: '2' },
    ]), putBack);
    await w.post(reviewed, (0, node_crypto_1.randomUUID)(), reviewed.grant, putBack);
    // The last part of the 4.01 is the rest of it: 2.67.
    strict_1.default.deepEqual([await onHand(old), await onHand(kept)], ['0', '10'], 'two pieces came back to a part nobody can use, merge or restore');
    strict_1.default.deepEqual((await facts(old)).slice(3), [
        ['return', '2', '267'],
        ['mergeOut', '-2', '-267'],
    ]);
    strict_1.default.deepEqual(await facts(kept), [
        ['mergeIn', '8', '1068'],
        ['mergeIn', '2', '267'],
    ]);
});
const guardsOf = async (pair) => {
    const answer = await preview(pair);
    strict_1.default.ok(answer.kind === 'preview', JSON.stringify(answer));
    strict_1.default.equal(answer.confirmation, null);
    return answer;
};
(0, node_test_1.default)('parts kept in different units are never merged', async () => {
    const pair = pairOf(await newItem('MS-5-OLD', 'BOX'), await newItem('MS-5'));
    strict_1.default.deepEqual((await guardsOf(pair)).guards, ['stockUnit']);
});
(0, node_test_1.default)('an unfinished count of either part refuses the merge by name', async () => {
    const [old, kept] = [await newItem('MS-6-OLD'), await newItem('MS-6')];
    await receive(old, ['3']);
    const at = new Date().toISOString();
    for (const [index, item] of [old, kept].entries()) {
        const count = (0, node_crypto_1.randomUUID)();
        await w.world.create('stock_count', {
            kind: w.ns + 'option.stock_count_kind_initial',
            state: w.ns + 'option.stock_count_state_draft',
            location_id: w.location,
            counted_at: at,
            reason_code: 'PHYSICAL_COUNT',
            reason_narrative: 'Cycle count',
            count_type: w.ns + 'option.stock_count_count_type_cycle',
            counting_mode: w.ns + 'option.stock_count_counting_mode_open',
        }, {}, count);
        await w.world.create('stock_count_line', {
            line_number: '1',
            item_id: item,
            unit_id: 'EA',
            physical_quantity: '10',
            expected_quantity: '0',
            counted_quantity: '0',
            variance_quantity: '0',
        }, { session: count });
        const answer = await guardsOf(pairOf(old, kept));
        strict_1.default.ok(answer.blockers.some((g) => g.entityId === w.ns + 'entity.stock_count' && g.count > index), JSON.stringify(answer.blockers));
    }
});
(0, node_test_1.default)('stock without the right to post it stays where it is', async () => {
    const [old, kept] = [await newItem('MS-7-OLD'), await newItem('MS-7')];
    await receive(old, ['3']);
    const pair = pairOf(old, kept);
    const seen = await ready(pair);
    const grant = (sql) => w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${sql}
        WHERE permission_id=$1`, [w.ns + 'permission.inventory_transaction_post']);
    await grant('transaction_timestamp()');
    try {
        strict_1.default.deepEqual((await guardsOf(pair)).guards, ['stockRight']);
        const answer = await confirm(pair, seen);
        strict_1.default.ok(answer.kind === 'preview' && answer.confirmation === null);
    }
    finally {
        await grant('NULL');
    }
    strict_1.default.deepEqual([await onHand(old), await onHand(kept)], ['10', '0']);
});
/** Counted in at a location, with no cost. */
const adjustIn = async (item, location, quantity) => {
    const stock = (0, node_crypto_1.randomUUID)();
    const at = new Date().toISOString();
    await w.world.create('inventory_transaction', {
        actor_id: 'fixture',
        effective_at: at,
        recorded_at: at,
        reason_code: 'SETUP',
        reason_narrative: 'Opening balance',
        source_id: stock,
        source_type: 'inventoryTransaction',
        state: w.ns + 'option.inventory_transaction_state_draft',
        type: w.ns + 'option.inventory_transaction_type_adjustment',
    }, {}, stock);
    await w.world.create('inventory_transaction_line', {
        item_id: item,
        to_location_id: location,
        line_number: '1',
        quantity,
        unit_id: 'EA',
    }, { transaction: stock });
    const done = await w.world.invoke('inventory_transaction_post', {
        recordId: stock,
        expectedRevision: 1,
    });
    strict_1.default.equal(done.outcome, 'succeeded');
};
(0, node_test_1.default)('every location keeps its quantity, and stock without a cost arrives without one', async () => {
    const [old, kept] = [await newItem('MS-8-OLD'), await newItem('MS-8')];
    const second = (0, node_crypto_1.randomUUID)();
    const made = await w.world.invoke('location_create', {
        recordId: second,
        values: {
            [w.ns + 'field.location_code']: 'MS-LOC',
            [w.ns + 'field.location_name']: 'Second shelf',
            [w.ns + 'field.location_type']: w.ns + 'option.location_type_storage',
            [w.ns + 'field.location_status']: w.ns + 'option.location_status_usable',
        },
        relations: {},
    });
    strict_1.default.equal(made.outcome, 'succeeded');
    await receive(old, ['3']);
    await adjustIn(old, second, '4');
    const pair = pairOf(old, kept);
    const seen = await ready(pair);
    strict_1.default.deepEqual(seen.stock, {
        quantity: '14',
        unitId: 'EA',
        locations: 2,
        values: ['CAD 30.00'],
        uncosted: '4',
    });
    strict_1.default.equal((await confirm(pair, seen)).kind, 'merged');
    const { rows } = await w.pool.query(`SELECT m.location_id::text AS location,trim_scale(m.quantity_delta)::text AS quantity,k.minor_delta::text AS minor,
            round((m.unvalued_quantity_delta->>'n')::numeric/(m.unvalued_quantity_delta->>'d')::numeric,6)::text AS uncosted
       FROM platform.inventory_movement_facts m
       JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      WHERE m.item_id=$1 AND m.effect='mergeIn' ORDER BY m.quantity_delta`, [kept]);
    strict_1.default.deepEqual(rows.map((r) => [r.location, r.quantity, r.minor, r.uncosted]), [
        [second, '4', '857', '1.142857'],
        [w.location, '10', '2143', '2.857143'],
    ]);
});
(0, node_test_1.default)('what a merge moved is valued only for a person who may read every cost behind it', async () => {
    const [old, kept] = [await newItem('MS-9-OLD'), await newItem('MS-9')];
    await receive(old, ['3']);
    await receive(w.item, ['3']);
    const issue = await w.draft('1');
    strict_1.default.equal((await w.post(await w.review(issue.id))).outcome, 'succeeded');
    const back = await w.createReturn(issue.id);
    const putBack = w.f.fullReturn.operation.operationId;
    const reviewed = await w.review(back, putBack);
    await w.post(reviewed, (0, node_crypto_1.randomUUID)(), reviewed.grant, putBack);
    const pair = pairOf(old, kept);
    strict_1.default.equal((await confirm(pair, await ready(pair))).kind, 'merged');
    const { rows } = await w.pool.query("SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE item_id=$1 AND effect='mergeIn'", [kept]);
    const moved = rows[0].id;
    const address = new URL(w.databaseUrl);
    const login = new pg_1.Pool({
        database: address.pathname.slice(1),
        host: address.hostname,
        port: Number(address.port),
        user: 'north_star_runtime',
    });
    const costOf = () => w.runtime.entry.run(w.manager, async (view) => {
        const book = await (0, frozen_cost_book_js_1.readFrozenCostBook)(login, view, agent_world_js_1.COMPANY, [
            {
                id: moved,
                item: kept,
                unit: 'EA',
                quantity: '10',
                effectiveAt: '',
                recordedAt: '',
                sourceType: 'documentStock',
                sourceId: '',
                sourceLine: '',
                role: 'adjustment',
                reversal: null,
            },
        ]);
        return (book && {
            stored: book.stored.has(moved),
            hidden: book.withheldItems?.has(kept),
        });
    });
    strict_1.default.deepEqual(await costOf(), { stored: true, hidden: false });
    // Put back is one of the actions its cost may come from.
    const read = `${w.ns}permission.${w.f.fullReturn.name}_read`;
    const set = (sql) => w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${sql} WHERE permission_id=$1 RETURNING 1`, [read]);
    strict_1.default.ok((await set('transaction_timestamp()')).rowCount);
    try {
        strict_1.default.deepEqual(await costOf(), { stored: false, hidden: true });
    }
    finally {
        await set('NULL');
        await login.end();
    }
});
(0, node_test_1.default)('an owner-built document that is still a draft does not merge away', async () => {
    // A finished one is merged by the same block in merge-owed.test.ts.
    const entityId = w.f.block.header.entity;
    const [old, kept] = [await w.createHeader(), await w.createHeader()];
    const pair = { entityId, duplicateId: old, keepId: kept };
    const { blockers } = await guardsOf(pair);
    strict_1.default.deepEqual(blockers.map((g) => [g.entityId, g.count]), [[entityId, 1]]);
});
