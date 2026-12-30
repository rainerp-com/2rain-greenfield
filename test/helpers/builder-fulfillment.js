"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fulfillRequest = fulfillRequest;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const builder_priced_receipt_js_1 = require("./builder-priced-receipt.js");
const ns = 'northstar.app:';
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
// Prepare stock and issue from the same request that supplies the invoice.
// Keep an independent, stored snapshot across billing, payment and retries.
async function fulfillRequest(world, pool, scope, source, recordId, requestLine, product, location, valued, books, 
// UI-GAPS-1: how the review names the product, location and request.
names = {
    product: 'Sample (UNIT-1)',
    location: 'Main (MAIN)',
    record: 'Order 1',
}, 
// COST-OBJECT-SOURCES-2: run just before the issue is confirmed; `held`
// when it makes the issue's journal wait (its books check is then the
// caller's).
hooks) {
    const { runtime } = world;
    const stock = (0, index_js_1.deriveLineStockIds)(ns + 'entity.' + source + '_lines');
    const post = async (operationId, id, check = false) => {
        const review = () => runtime.entry.run(manager, (view) => runtime.operationGateway.prepareIssueConfirmation(view, operationId, id, agent_world_js_1.COMPANY));
        if (books) {
            // Enrollment and account designation are not permission to use any
            // document route, including the return of an already approved issue.
            await strict_1.default.rejects(review, { code: 'INVENTORY_STOCK_ACTION_NOT_ENABLED' }, 'review accepted a document route before setup');
            await books.enable(operationId);
        }
        const reviewed = await review();
        if (books) {
            strict_1.default.match(reviewed.review.summary, /cost of sales/iu, 'review omitted cost of sales');
            strict_1.default.match(reviewed.review.summary, /inventory/iu, 'review omitted inventory');
        }
        if (check)
            strict_1.default.deepEqual(reviewed.review.rows.map((row) => row.slice(0, 5)), [[names.product, names.location, '6', 'EA', names.record]], 'review must identify the original request, product, location, quantity and unit');
        if (valued &&
            (operationId === stock.issueOperationId ||
                operationId === stock.returnOperationId)) {
            strict_1.default.deepEqual(reviewed.review.rows.map((row) => row.slice(5)), [
                [
                    'complete',
                    operationId === stock.issueOperationId ? 'CAD -15.00' : 'CAD 15.00',
                    '0/1',
                ],
            ], 'review must use the priced receipt, not the selling price');
        }
        const key = (0, node_crypto_1.randomUUID)();
        const submit = () => runtime.entry.run(manager, (view) => runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: reviewed.review.input,
            confirmationGrant: reviewed.grant,
            idempotencyKey: key,
        }, runtime.operationMediation.issueInvocation(view, 'UI')));
        const result = books && operationId === stock.returnOperationId
            ? await books.confirmReturn(submit)
            : await submit();
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        if (books) {
            strict_1.default.ok(result.trust?.invocationId);
            const replay = await submit();
            strict_1.default.equal(replay.outcome, 'succeeded', JSON.stringify(replay));
            strict_1.default.deepEqual(replay.trust, result.trust, 'retry posted a second stock transaction');
        }
    };
    const receipt = valued
        ? await (0, builder_priced_receipt_js_1.receivePricedStock)(world, product, location)
        : null;
    if (!valued) {
        const opening = (0, node_crypto_1.randomUUID)();
        const effective = new Date().toISOString();
        await world.create('inventory_transaction', {
            actor_id: 'fixture',
            effective_at: effective,
            recorded_at: effective,
            reason_code: 'SETUP',
            reason_narrative: 'Opening balance',
            source_id: opening,
            source_type: 'inventoryTransaction',
            state: ns + 'option.inventory_transaction_state_draft',
            type: ns + 'option.inventory_transaction_type_adjustment',
        }, {}, opening);
        await world.create('inventory_transaction_line', {
            item_id: product,
            to_location_id: location,
            line_number: '1',
            quantity: '10',
            unit_id: 'EA',
        }, { transaction: opening });
        const op = ns + 'operation.inventory_transaction_post';
        if (await runtime.entry.run(manager, async (view) => (0, semantic_operation_gateway_js_1.requiresIssueReview)(view, op)))
            await post(op, opening);
        else {
            const result = await world.invoke('inventory_transaction_post', {
                recordId: opening,
                expectedRevision: 1,
            });
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        }
    }
    const table = (entity) => 'north_star_module.' + (0, storage_js_1.physicalNameFor)('table', entity);
    const state = async (name, quantity) => {
        const field = (column) => (0, storage_js_1.physicalNameFor)('column', ns + 'field.' + name + '_' + column);
        return (await pool.query(`SELECT record_id AS id, ${field('item_id')} AS product, ${field('location_id')} AS location, trim_scale(${field(quantity)})::text AS quantity
  FROM ${table(ns + 'entity.' + name)}
  WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3
  ORDER BY ${field(quantity)},record_id`, scope)).rows;
    };
    const relation = (suffix) => (0, storage_js_1.physicalNameFor)('column', stock.slipLineEntityId.replace(':entity.', ':relation.') +
        '_' +
        suffix +
        '/target-record-id');
    const readStock = async () => ({
        lines: (await pool.query(`SELECT record_id AS id, ${relation('parent')} AS slip, ${relation('outgoing_requests_line')} AS origin FROM ${table(stock.slipLineEntityId)}
       WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 ORDER BY record_id`, scope)).rows,
        balances: await state('posted_stock_balance', 'posted_quantity'),
        movements: await state('inventory_movement', 'quantity_delta'),
        slips: (await pool.query(`SELECT record_id AS id,revision::int FROM ${table(stock.slipEntityId)} WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 ORDER BY record_id`, scope)).rows,
    });
    const expected = (quantity) => ({ product, location, quantity });
    const values = (rows) => rows.map(({ product, location, quantity }) => ({
        product,
        location,
        quantity,
    }));
    const before = await readStock();
    strict_1.default.deepEqual(values(before.balances), [expected('10')]);
    strict_1.default.deepEqual(values(before.movements), [expected('10')]);
    strict_1.default.deepEqual(before.slips, []);
    if (receipt) {
        // The valuation engine follows the posted movement to its receipt.
        // A company without stock journal enrollment need not have a receipt
        // entry in the accounting adapter's movement facts.
        const column = (key) => (0, storage_js_1.physicalNameFor)('column', ns + 'field.inventory_movement_' + key);
        const movement = await pool.query(`SELECT ${column('source_id')} AS source_record_id
       FROM ${table(ns + 'entity.inventory_movement')}
       WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND record_id=$4
         AND ${column('source_type')}='goodsReceipt' AND ${column('source_line')}=$5`, [...scope, before.movements[0].id, receipt.lineId]);
        strict_1.default.deepEqual(movement.rows, [{ source_record_id: receipt.recordId }], 'the opening stock did not come from the posted receipt');
    }
    const take = stock.takeOperationId.slice((ns + 'operation.').length);
    const draft = await world.invoke(take, { recordId });
    strict_1.default.equal(draft.outcome, 'succeeded', JSON.stringify(draft));
    const pending = await readStock();
    strict_1.default.deepEqual(pending.balances, before.balances);
    strict_1.default.deepEqual(pending.movements, before.movements);
    strict_1.default.equal(pending.slips.length, 1);
    const slip = pending.slips[0].id;
    strict_1.default.equal(pending.lines.length, 1);
    strict_1.default.equal(pending.lines[0].slip, slip);
    strict_1.default.equal(pending.lines[0].origin, requestLine);
    await books?.check('receipt', before.movements[0].id);
    await hooks?.beforeIssue?.();
    await post(stock.issueOperationId, slip, true);
    const issued = await readStock();
    strict_1.default.deepEqual(issued.lines, pending.lines);
    strict_1.default.deepEqual(values(issued.balances), [expected('4')]);
    strict_1.default.deepEqual(values(issued.movements), [expected('-6'), expected('10')]);
    strict_1.default.equal(issued.movements[1].id, before.movements[0].id);
    strict_1.default.deepEqual(issued.slips.map((s) => s.id), [slip]);
    if (!hooks?.held)
        await books?.check('issue', issued.movements[0].id);
    const frozen = async () => (await pool.query(`SELECT m.movement_id AS id, m.effect,m.disposition,m.reversal_of_movement_id AS original,
      m.source_record_id AS document,m.cost_object_record_id AS request,
      c.currency,c.minor_delta::text AS minor,c.unit_cost AS rate,
      m.basis_digest=g.reviewed->>'costDigest' AS confirmed
    FROM platform.inventory_movement_facts m
    JOIN platform.inventory_cost_components c USING(tenant_id,environment_id,company_id,movement_id)
    JOIN platform.inventory_document_grants g USING(tenant_id,environment_id,company_id,transaction_id)
    WHERE m.tenant_id=$1 AND m.environment_id=$2 AND m.company_id=$3
    ORDER BY m.effect`, scope)).rows;
    const expectedIssue = {
        id: issued.movements[0].id,
        effect: 'issue',
        disposition: 'complete',
        original: null,
        document: slip,
        request: recordId,
        currency: 'CAD',
        minor: '-1500',
        rate: { n: '5', d: '2' },
        confirmed: true,
    };
    const assertFulfilled = async () => {
        strict_1.default.deepEqual(await frozen(), valued ? [expectedIssue] : [], 'the stored issue must match the reviewed cost and original request');
        strict_1.default.deepEqual(await readStock(), issued, 'the posted quantities or their original records changed');
    };
    await strict_1.default.rejects(world.invoke(take, { recordId }), {
        code: 'LINE_STOCK_DRAFT_REFUSED',
        message: 'Nothing on this record is left to take from stock.',
    });
    await assertFulfilled();
    const returnStock = async () => {
        const result = await world.invoke(stock.putBackOperationId.slice((ns + 'operation.').length), { recordId: slip });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        const back = result.readBack?.recordId;
        strict_1.default.ok(back);
        await assertFulfilled();
        await post(stock.returnOperationId, back);
        const restored = await readStock();
        strict_1.default.deepEqual(values(restored.balances), [expected('10')]);
        strict_1.default.deepEqual(values(restored.movements), [
            expected('-6'),
            expected('6'),
            expected('10'),
        ]);
        strict_1.default.deepEqual(await frozen(), [
            expectedIssue,
            {
                ...expectedIssue,
                id: restored.movements[1].id,
                effect: 'return',
                original: expectedIssue.id,
                document: back,
                minor: '1500',
            },
        ], 'the confirmed return must restore the original cost');
        return books?.check('return', restored.movements[1].id);
    };
    return { assertFulfilled, returnStock };
}
