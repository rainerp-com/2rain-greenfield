"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-413 (estimate 177 s)
/**
 * ROLE-CHOICES-1: a person whose role takes stock without seeing its cost
 * takes parts onto a record and puts some back. The books hold the exact
 * cents; nothing the person is sent holds an amount, a coverage or a digest an
 * amount could be tried against.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const part_return_world_js_1 = require("../helpers/part-return-world.js");
const COST_SOURCES = [
    'inventory_movement',
    'goods_receipt',
    'goods_receipt_line',
    'vendor_bill',
    'vendor_bill_line',
    'purchase_order',
    'purchase_order_line',
];
const SHARED = ['item', 'item_alias', 'location'];
/** A person with one role in this company: everything the owner may do but the
 * books, the sources of a cost and the shared lists. Those only by a tick. */
async function technicianOf(w) {
    const { pool, runtime, scope, ns } = w;
    const TECHNICIAN = {
        headers: { cookie: 'northstar-demo-actor=buyer' },
    };
    const person = await runtime.entry.run(TECHNICIAN, (view) => Promise.resolve(view.principalId));
    const boss = await runtime.entry.run(w.manager, (view) => Promise.resolve(view.principalId));
    await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at = now()
            WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`, [scope.t, scope.e, person]);
    const role = (0, node_crypto_1.randomUUID)();
    await pool.query('INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, $4)', [scope.t, scope.e, role, 'technician']);
    await pool.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
           SELECT DISTINCT $1::uuid, $2::uuid, $3::uuid, g.permission_id, g.resource_id
             FROM platform.current_policy_memberships m
             JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
            WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $4)
              AND m.revoked_at IS NULL AND g.revoked_at IS NULL AND NOT (g.permission_id = ANY($5))
              -- Nor the books, where every cost stands.
              AND g.permission_id NOT LIKE 'northstar.ledger:%' AND g.permission_id NOT LIKE '%bookkeeping%'`, [
        scope.t,
        scope.e,
        role,
        boss,
        [...COST_SOURCES, ...SHARED].map((type) => `${ns}permission.${type}_read`),
    ]);
    const membership = (company, roleId = role) => pool.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
             VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`, [scope.t, scope.e, person, roleId, company]);
    await membership(agent_world_js_1.COMPANY);
    const grant = (permission, resource, to = role) => pool.query('INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1, $2, $3, $4, $5)', [scope.t, scope.e, to, permission, resource]);
    const review = (record, operationId) => runtime.entry.run(TECHNICIAN, (view) => runtime.operationGateway.prepareIssueConfirmation(view, operationId ?? w.f.operation.operationId, record, agent_world_js_1.COMPANY));
    const post = (reviewed, operationId = w.f.operation.operationId, key = (0, node_crypto_1.randomUUID)()) => runtime.entry.run(TECHNICIAN, (view) => runtime.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: reviewed.review.input,
        confirmationGrant: reviewed.grant,
        idempotencyKey: key,
    }, runtime.operationMediation.issueInvocation(view, 'UI')));
    const unavailable = (work, message) => strict_1.default.rejects(work, (error) => {
        strict_1.default.equal(error.code, 'INVENTORY_DOCUMENT_UNAVAILABLE', String(error));
        return true;
    }, message);
    const tickLists = async () => {
        for (const [permission, resource] of (0, index_js_1.roleChoiceGrants)({
            entities: SHARED.map((type) => ({ entityId: `${ns}entity.${type}` })),
        }, { applicationPermissions: [], choices: ['items', 'locations'] }))
            await grant(permission, resource);
    };
    const tickStock = () => grant(index_js_1.STOCK_COST_UNSEEN_PERMISSION_ID, index_js_1.STOCK_COST_UNSEEN_RESOURCE_ID);
    const cents = async (record) => (await pool.query(`SELECT sum(k.minor_delta)::text AS minor FROM platform.inventory_movement_facts m
           JOIN platform.inventory_cost_components k ON k.movement_id = m.movement_id
          WHERE m.source_record_id = $1`, [record])).rows[0].minor;
    return {
        TECHNICIAN,
        role,
        membership,
        grant,
        review,
        post,
        unavailable,
        tickLists,
        tickStock,
        cents,
    };
}
(0, node_test_1.default)('who takes stock without seeing its cost books it to the cent and is shown none', { timeout: 600_000 }, async (t) => (0, document_stock_world_js_1.withStockDocuments)('part', async (w) => {
    const p = await (0, part_return_world_js_1.partReturns)(w, true);
    const { pool, runtime, scope } = w;
    const { TECHNICIAN, role, membership, grant, review, post, unavailable, tickLists, tickStock, cents, } = await technicianOf(w);
    // 7 at 5.37 and 3 at 11.13: 70.98 for 10, 7.098 each.
    const item = await p.newItem();
    await p.receive(item, [
        ['7', '5.37'],
        ['3', '11.13'],
    ]);
    const slip = async (quantity) => w.draft(quantity, undefined, false, item);
    // 2839 as a figure, signed or not: a random ID may hold these digits.
    const NO_AMOUNT = /7\.098|28\.39|(?<![0-9a-f]|[0-9a-f]-)2839(?![0-9a-f])|7\.10|"710"/u;
    const first = await slip('4');
    await t.test('without the ticks the take is refused', async () => {
        await unavailable(review(first.id), 'no tick at all');
        await tickLists();
        await unavailable(review(first.id), 'the lists alone');
    });
    await t.test('the tick held in another company, or in it alone, gives nothing', async () => {
        const elsewhere = (0, node_crypto_1.randomUUID)();
        await pool.query('INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, $4)', [scope.t, scope.e, elsewhere, 'elsewhere']);
        await grant(index_js_1.STOCK_COST_UNSEEN_PERMISSION_ID, index_js_1.STOCK_COST_UNSEEN_RESOURCE_ID, elsewhere);
        await membership((0, node_crypto_1.randomUUID)(), elsewhere);
        await unavailable(review(first.id), 'ticked in another company');
    });
    await tickStock();
    let taken;
    await t.test('the take is reviewed without an amount and booked to the cent', async () => {
        const theirs = (taken = await review(first.id));
        const owners = await w.review(first.id);
        strict_1.default.match(JSON.stringify(owners.review.rows), /28\.39/u);
        strict_1.default.doesNotMatch(JSON.stringify(theirs.review), NO_AMOUNT);
        strict_1.default.match(theirs.review.summary, /not shown to you/u);
        strict_1.default.equal(theirs.review.columns.at(-1), 'Cost');
        strict_1.default.equal(theirs.review.rows[0].at(-1), 'Recorded, not shown to you');
        const digests = (reviewed) => reviewed.review.input.arguments;
        strict_1.default.equal(digests(theirs).figuresDigest, (0, node_crypto_1.createHash)('sha256')
            .update('unseen:' + digests(theirs).costDigest)
            .digest('hex'));
        strict_1.default.notEqual(digests(theirs).figuresDigest, digests(owners).figuresDigest, 'the figures can be guessed from their digest');
        const key = (0, node_crypto_1.randomUUID)();
        const done = await post(theirs, undefined, key);
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        strict_1.default.doesNotMatch(JSON.stringify(done), NO_AMOUNT);
        strict_1.default.equal(await cents(first.id), '-2839');
        const again = await post(theirs, undefined, key);
        strict_1.default.equal(again.outcome, 'succeeded', 'the retry');
        strict_1.default.equal(await cents(first.id), '-2839', 'booked once');
    });
    strict_1.default.ok(taken);
    await t.test('the posted slip tells the owner and not them', async () => {
        const read = (who) => runtime.entry.run(who, (view) => {
            const queryId = w.f.operation.readBack.targetId;
            const { operand } = (0, semantic_query_gateway_js_1.registeredQueryFromPinnedView)(view, queryId).legalEntityScope;
            return runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId,
                arguments: {
                    recordId: first.id,
                    [operand.parameterId]: agent_world_js_1.COMPANY,
                },
            });
        });
        const facts = async (who) => (await read(who)).records[0].postingFacts;
        strict_1.default.match(JSON.stringify(await facts(w.manager)), /2839/u);
        strict_1.default.equal(await facts(TECHNICIAN), undefined);
    });
    await t.test('and a part is put back, at its own cents', async () => {
        const returnOp = w.f.fullReturn.operation.operationId;
        const back = await w.createReturn(first.id, undefined, [
            { line: first.line, quantity: '1' },
        ]);
        const reviewed = await review(back, returnOp);
        strict_1.default.doesNotMatch(JSON.stringify(reviewed.review), NO_AMOUNT);
        strict_1.default.match(reviewed.review.summary, /Restore 1 of 4\. Its cost is recorded with it; the amount is not shown to you\./u);
        const done = await post(reviewed, returnOp);
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        strict_1.default.equal(await cents(back), '710');
        strict_1.default.deepEqual((await p.journal(back))
            .map(({ side, amount }) => [side, amount])
            .sort(), [
            ['C', '710'],
            ['D', '710'],
        ]);
    });
    await t.test('the tick is not the button', async () => {
        const buttons = [w.f.operation.permission.targetId];
        const set = (revoked) => pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = CASE WHEN $5 THEN now() END
                WHERE (tenant_id, environment_id, role_id) = ($1, $2, $3) AND permission_id = ANY($4)`, [scope.t, scope.e, role, buttons, revoked]);
        const slipToTake = await slip('1');
        await set(true);
        await strict_1.default.rejects(review(slipToTake.id), semantic_operation_gateway_js_1.SemanticOperationPolicyDeniedError, 'the tick alone takes stock');
        await set(false);
        strict_1.default.ok(await review(slipToTake.id));
    });
    await t.test('the tick taken away while a take is being confirmed: the press is judged at its commit', async () => {
        const third = await slip('1');
        const waiting = await review(third.id);
        const taker = await pool.connect();
        try {
            // Taken away, and not committed when the press begins.
            await taker.query('BEGIN');
            await taker.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
                  WHERE (tenant_id, environment_id, role_id, permission_id) = ($1, $2, $3, $4)`, [scope.t, scope.e, role, index_js_1.STOCK_COST_UNSEEN_PERMISSION_ID]);
            const pressed = post(waiting).then((result) => result.outcome, (error) => error);
            // It waits for the change of rights, seen in the database.
            for (let tries = 0;; tries += 1) {
                const { rows } = await pool.query("SELECT count(*)::int AS waits FROM pg_stat_activity WHERE wait_event_type = 'Lock'");
                if (rows[0].waits > 0)
                    break;
                strict_1.default.ok(tries < 200, 'the press never met the change');
                await new Promise((resolve) => setTimeout(resolve, 50));
            }
            await taker.query('COMMIT');
            strict_1.default.ok((await pressed) instanceof Error, 'the press went through on rights taken away before its commit');
            strict_1.default.equal(await cents(third.id), null, 'stock moved');
        }
        finally {
            taker.release();
        }
    });
    await t.test('and the next press is refused as well', async () => {
        const second = await slip('1');
        await unavailable(review(second.id), 'without the tick');
        strict_1.default.equal(await cents(second.id), null, 'nothing moved');
    });
}, true, 'enrol'));
(0, node_test_1.default)('who is not shown a cost is refused where it is missing, without a figure', { timeout: 600_000 }, async () => (0, document_stock_world_js_1.withStockDocuments)('part', async (w) => {
    const p = await (0, part_return_world_js_1.partReturns)(w, false);
    const them = await technicianOf(w);
    await them.tickLists();
    await them.tickStock();
    // Two came at a cost, one came with none.
    const item = await p.newItem();
    await p.receive(item, [
        ['2', '5.37'],
        ['1', null],
    ]);
    const { id } = await w.draft('3', undefined, false, item);
    const told = await them.review(id).then(({ review }) => strict_1.default.fail(JSON.stringify(review)), (error) => error);
    strict_1.default.equal(told.code, 'INVENTORY_STOCK_ACCOUNTING_REFUSED');
    strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(told), 'The cost of these goods is missing or not final yet, so they cannot be taken or put back here. Ask somebody who may see costs to do it.');
    strict_1.default.equal(await them.cents(id), null);
    // Somebody who may read it is told what is missing, and may go on.
    strict_1.default.match(JSON.stringify((await w.review(id)).review.rows), /partial|unknown/u);
}, true));
