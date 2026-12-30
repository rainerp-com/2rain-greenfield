"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-inventory-counts
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const stock_count_route_js_1 = require("../../packages/postgres-provider/src/stock-count-route.js");
const trusted_actor_envelope_js_1 = require("../../packages/postgres-provider/src/trust/trusted-actor-envelope.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const stock_counts_suite_js_1 = require("../helpers/stock-counts-suite.js");
(0, node_test_1.default)('STOCK-COUNTS: a blind counter can enter counts but cannot read the book or supervise', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const count = (0, stock_counts_suite_js_1.counts)(fixture);
        const created = await count.create(fixture.location, { mode: 'blind' });
        const started = await count.command('start', created.recordId, created.revision);
        const parent = (0, stock_counts_suite_js_1.countLinesOf)(created.recordId);
        const lineIn = (rows) => {
            const line = rows.find((row) => row.values[(0, stock_counts_suite_js_1.lineField)('item_id')] === fixture.item);
            strict_1.default.ok(line);
            return line;
        };
        strict_1.default.ok((await (0, stock_counts_suite_js_1.listed)(fixture, 'posted_stock_balance_list')).records.length);
        const before = lineIn((await (0, stock_counts_suite_js_1.listed)(fixture, 'stock_count_count_lines', parent)).records);
        strict_1.default.equal(before.values[`${stock_counts_suite_js_1.ns}:metric.count_book`], null, 'the blind projection hides the book even when stock read is granted');
        const buyer = await (0, stock_counts_suite_js_1.buyerPolicy)(fixture);
        await buyer.scope(fixture.scope);
        await buyer.only([
            semantic_query_gateway_js_1.QUERY_BOUNDARY_PERMISSION_ID,
            semantic_operation_gateway_js_1.OPERATION_BOUNDARY_PERMISSION_ID,
            request_runtime_view_js_1.LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
            ...[
                'stock_count_read',
                'stock_count_line_read',
                'stock_count_line_update',
            ].map((name) => `${stock_counts_suite_js_1.ns}:permission.${name}`),
        ]);
        const line = lineIn((await (0, stock_counts_suite_js_1.listed)(fixture, 'stock_count_count_lines', parent)).records);
        strict_1.default.equal(line.values[`${stock_counts_suite_js_1.ns}:metric.count_book`], null);
        strict_1.default.equal(line.values[`${stock_counts_suite_js_1.ns}:metric.count_variance`], null);
        const saved = await count.enter(line, '2');
        strict_1.default.equal((0, stock_counts_suite_js_1.canonical)(saved.readBack?.values[(0, stock_counts_suite_js_1.lineField)('physical_quantity')]), '2');
        for (const query of [
            'posted_stock_balance_list',
            'item_stock_positions',
        ]) {
            await strict_1.default.rejects((0, stock_counts_suite_js_1.listed)(fixture, query, query === 'item_stock_positions'
                ? {
                    fieldFilters: [
                        {
                            fieldId: `${stock_counts_suite_js_1.ns}:field.posted_stock_balance_item_id`,
                            value: fixture.item,
                        },
                    ],
                }
                : {}), (error) => error instanceof semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError &&
                error.queryId === `${stock_counts_suite_js_1.ns}:query.${query}`);
        }
        const revision = started.readBack.revision;
        await strict_1.default.rejects(count.command('review', created.recordId, revision), semantic_operation_gateway_js_1.SemanticOperationPolicyDeniedError);
        const manager = (action, expectedRevision) => fixture.invoke(`stock_count_${action}`, { recordId: created.recordId, expectedRevision }, (0, node_crypto_1.randomUUID)(), 'manager');
        for (const other of (await (0, stock_counts_suite_js_1.listed)(fixture, 'stock_count_count_lines', parent)).records)
            if (other.recordId !== line.recordId)
                await count.enter(other, '0');
        const reviewed = await manager('review', revision);
        await strict_1.default.rejects(count.command('reopen', created.recordId, reviewed.readBack.revision), semantic_operation_gateway_js_1.SemanticOperationPolicyDeniedError);
        await manager('reopen', reviewed.readBack.revision);
        const recount = lineIn((await (0, stock_counts_suite_js_1.listed)(fixture, 'stock_count_line_list', parent)).records);
        for (const field of [
            'expected_quantity',
            'counted_quantity',
            'variance_quantity',
        ])
            strict_1.default.equal((0, stock_counts_suite_js_1.canonical)(recount.values[(0, stock_counts_suite_js_1.lineField)(field)]), '0');
        strict_1.default.equal((0, stock_counts_suite_js_1.canonical)(recount.values[(0, stock_counts_suite_js_1.lineField)('physical_quantity')]), '2');
    });
});
(0, node_test_1.default)('STOCK-COUNTS: commands and count-line reads use the stored company within one tenant and environment', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const other = await fixture.create('legal_entity', {
            code: 'COUNT-B',
            name: 'Count company B',
            is_default: false,
            status: `${stock_counts_suite_js_1.ns}:option.legal_entity_status_active`,
        }, {}, false);
        const count = (0, stock_counts_suite_js_1.counts)(fixture);
        const otherCompany = (0, stock_counts_suite_js_1.counts)(fixture, other.recordId);
        const foreign = await otherCompany.create(fixture.location, {
            type: 'opening',
        });
        await otherCompany.found(foreign.recordId, fixture.item, '1', '4');
        const home = await count.create(fixture.location);
        const readForeign = await (0, stock_counts_suite_js_1.storage)(fixture, other.recordId);
        const before = await readForeign.stored(foreign.recordId);
        strict_1.default.equal((await (0, stock_counts_suite_js_1.listed)(fixture, 'stock_count_count_lines', (0, stock_counts_suite_js_1.countLinesOf)(foreign.recordId), other.recordId)).records.length, 1);
        const buyer = await (0, stock_counts_suite_js_1.buyerPolicy)(fixture);
        strict_1.default.equal((await buyer.scope(fixture.scope)).rowCount, 1);
        await strict_1.default.rejects(count.command('start', foreign.recordId, foreign.revision), (0, stock_counts_suite_js_1.commandDenied)('start'));
        await strict_1.default.rejects((0, stock_counts_suite_js_1.listed)(fixture, 'stock_count_count_lines', (0, stock_counts_suite_js_1.countLinesOf)(foreign.recordId), other.recordId), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
        // Even using an authorized scope cannot return the foreign count's lines.
        strict_1.default.deepEqual((await (0, stock_counts_suite_js_1.listed)(fixture, 'stock_count_count_lines', (0, stock_counts_suite_js_1.countLinesOf)(foreign.recordId))).records, []);
        strict_1.default.equal((await count.command('start', home.recordId, home.revision)).outcome, 'succeeded');
        strict_1.default.ok((await (0, stock_counts_suite_js_1.listed)(fixture, 'stock_count_count_lines', (0, stock_counts_suite_js_1.countLinesOf)(home.recordId))).records.length);
        strict_1.default.deepEqual(await readForeign.stored(foreign.recordId), before);
        // Isolate execution's locked-row check from the gateway's earlier decision.
        // The stored owner is B while the authorization handed to the route is A.
        const runtime = fixture.app.runtime;
        const binding = (0, stock_count_route_js_1.stockCountBinding)(await (0, governed_storage_target_js_1.governedStorageTarget)());
        strict_1.default.ok(binding);
        const { user, host, port, database } = fixture.pool.options;
        const runtimePool = (0, composed_application_runtime_js_1.rolePool)(`postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`, 'north_star_runtime', 1);
        try {
            await runtime.entry.run({ headers: {} }, async (view) => {
                const context = (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view);
                const input = {
                    expectedRevision: foreign.revision,
                    recordId: foreign.recordId,
                };
                const definition = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((operation) => operation.operationId === `${stock_counts_suite_js_1.ns}:operation.stock_count_start`);
                strict_1.default.equal(definition?.effect.kind, 'registeredCapabilityEffect');
                const readBackDefinition = (0, semantic_query_gateway_js_1.registeredQueryFromPinnedView)(view, `${stock_counts_suite_js_1.ns}:query.stock_count_get`);
                strict_1.default.ok(readBackDefinition);
                const actorIssuer = new trusted_actor_envelope_js_1.TrustedActorEnvelopeIssuer({
                    async resolve() {
                        return {
                            approvingHumanId: null,
                            delegation: null,
                            executionPrincipal: {
                                kind: 'HUMAN',
                                principalId: context.principalId,
                            },
                            initiatingHumanId: context.principalId,
                            subject: null,
                        };
                    },
                });
                await strict_1.default.rejects((0, stock_count_route_js_1.executeStockCountChange)({
                    actorIssuer,
                    currentInstant: () => new Date().toISOString(),
                    pool: runtimePool,
                    projection: () => {
                        throw new Error('Start uses the resolved storage binding');
                    },
                    queryGateway: runtime.queryGateway,
                    releaseId: view.release.releaseId,
                    releaseContentHash: view.release.contentHash,
                }, binding, {
                    authorization: {
                        decisionInput: { legalEntityId: fixture.scope },
                        legalEntityReadScopeIds: [fixture.scope],
                        readBackArguments: { recordId: input.recordId },
                    },
                    channel: 'UI',
                    context,
                    definition: definition,
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    input,
                    inputDigest: 'a'.repeat(64),
                    policyVersion: view.entryPolicyVersion,
                    policyEvaluatorVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION,
                    readBackDefinition,
                    view,
                }, 'start', input, fixture.scope), (0, stock_counts_suite_js_1.refusal)('INVENTORY_POSTING_INPUT_INVALID', /the count scope changed after authorization/u), 'the route must recheck the company under the row lock');
            });
        }
        finally {
            await runtimePool.end();
        }
        strict_1.default.deepEqual(await readForeign.stored(foreign.recordId), before);
    });
});
for (const [scenario, second, message] of [
    [
        'a repeated product',
        'duplicate',
        /counts a product another line already counts/u,
    ],
    [
        'a negative physical quantity',
        'negative',
        /a physical count is never negative/u,
    ],
]) {
    (0, node_test_1.default)(`STOCK-COUNTS: Review refuses ${scenario}`, { timeout: 300_000 }, async () => {
        await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
            const count = (0, stock_counts_suite_js_1.counts)(fixture);
            const read = await (0, stock_counts_suite_js_1.storage)(fixture);
            const created = await count.create(fixture.location, {
                type: 'opening',
            });
            const started = await count.command('start', created.recordId, created.revision);
            if (second === 'duplicate') {
                await count.found(created.recordId, fixture.item, '1', '2');
                await count.found(created.recordId, fixture.item, '2', '1');
            }
            else {
                await count.found(created.recordId, fixture.item, '1', '-1');
            }
            const before = await read.lines(created.recordId);
            await strict_1.default.rejects(count.command('review', created.recordId, started.readBack.revision), (0, stock_counts_suite_js_1.refusal)('INVENTORY_POSTING_INPUT_INVALID', message), `Review must refuse ${scenario}`);
            strict_1.default.equal((await read.stored(created.recordId))?.state, (0, stock_counts_suite_js_1.state)('counting'));
            strict_1.default.deepEqual(await read.lines(created.recordId), before);
        });
    });
}
(0, node_test_1.default)('STOCK-COUNTS: reversal Review refuses a movement missing from the original lines', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const count = (0, stock_counts_suite_js_1.counts)(fixture);
        const read = await (0, stock_counts_suite_js_1.storage)(fixture);
        const original = await count.create(stock_counts_suite_js_1.VANCOUVER_WAREHOUSE, {
            type: 'opening',
        });
        const started = await count.command('start', original.recordId, original.revision);
        const line = await count.found(original.recordId, fixture.item, '1', '2');
        const reviewed = await count.command('review', original.recordId, started.readBack.revision);
        await count.command('post', original.recordId, reviewed.readBack.revision);
        strict_1.default.equal((await read.movements(original.recordId)).length, 1);
        // Simulate an incomplete original read-back without changing its ledger.
        const binding = (0, stock_count_route_js_1.stockCountBinding)(await (0, governed_storage_target_js_1.governedStorageTarget)());
        strict_1.default.ok(binding);
        const archived = await fixture.pool.query(`UPDATE ${(0, fulfillment_js_1.fulfillmentTable)(binding.line)}
          SET ${binding.line.archive.archivedAtColumn} = now()
        WHERE tenant_id = $1 AND environment_id = $2 AND ${binding.legalEntityColumn} = $3
          AND ${binding.line.recordIdentity.column} = $4`, [
            fixture.app.runtime.identity.tenantId,
            fixture.app.runtime.identity.environmentId,
            fixture.scope,
            line.recordId,
        ]);
        strict_1.default.equal(archived.rowCount, 1);
        const reversal = await count.create(stock_counts_suite_js_1.VANCOUVER_WAREHOUSE, {
            kind: 'reversal',
            state: 'counting',
            supersedes: original.recordId,
        });
        await strict_1.default.rejects(count.command('review', reversal.recordId, reversal.revision), (0, stock_counts_suite_js_1.refusal)('INVENTORY_POSTING_INPUT_INVALID', /the reversed count does not read back as it posted/u), 'reversal must cover every original movement');
        strict_1.default.equal((await read.stored(reversal.recordId))?.state, (0, stock_counts_suite_js_1.state)('counting'));
        strict_1.default.deepEqual(await read.lines(reversal.recordId), []);
    });
});
(0, node_test_1.default)('STOCK-COUNTS: each transition refuses when its own permission is absent', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const count = (0, stock_counts_suite_js_1.counts)(fixture);
        const read = await (0, stock_counts_suite_js_1.storage)(fixture);
        const buyer = await (0, stock_counts_suite_js_1.buyerPolicy)(fixture);
        const created = await count.create(fixture.location, { type: 'opening' });
        const attempt = async (action, revision, id = created.recordId) => {
            const before = {
                header: await read.stored(id),
                lines: await read.lines(id),
                movements: await read.movements(id),
            };
            strict_1.default.equal((await buyer.revoke(action, true)).rowCount, 1);
            await strict_1.default.rejects(count.command(action, id, revision), (0, stock_counts_suite_js_1.commandDenied)(action), `missing ${action} grant must refuse`);
            strict_1.default.deepEqual({
                header: await read.stored(id),
                lines: await read.lines(id),
                movements: await read.movements(id),
            }, before);
            strict_1.default.equal((await buyer.revoke(action, false)).rowCount, 1);
            return count.command(action, id, revision);
        };
        const started = await attempt('start', created.revision);
        await count.found(created.recordId, fixture.item, '1', '2');
        const reviewed = await attempt('review', started.readBack.revision);
        const reopened = await attempt('reopen', reviewed.readBack.revision);
        const readyToPost = await count.command('review', created.recordId, reopened.readBack.revision);
        await attempt('post', readyToPost.readBack.revision);
        const draft = await count.create(fixture.location);
        await attempt('cancel', draft.revision, draft.recordId);
    });
});
