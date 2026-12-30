"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-552 (estimate 230 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const move_approval_service_js_1 = require("../../packages/postgres-provider/src/move-approval-service.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const ns = 'northstar.app';
const field = (local, name) => `${ns}:field.${local}_${name}`;
const quantity = (value) => String(value)
    .replace(/(\.\d*?)0+$/u, '$1')
    .replace(/\.$/u, '');
(0, node_test_1.default)('X10 purchase approvals bind reviewed values and preserve receiving and trust on replay', { timeout: 450_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
        const read = (local, args = {}, actor = 'buyer') => f.app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, (view) => {
            const definition = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, `${ns}:query.${local}`);
            return f.app.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: definition.queryId,
                arguments: {
                    includeArchived: false,
                    ...args,
                    ...(definition.legalEntityScope
                        ? {
                            [definition.legalEntityScope.operand.parameterId]: f.scope,
                        }
                        : {}),
                },
            });
        });
        const get = async (local, id) => (await read(`${local}_get`, { recordId: id })).records[0];
        const order = await f.create('purchase_order', {
            supplier_party_id: f.customer,
            order_date: new Date().toISOString(),
            expected_date: null,
            currency: 'CAD',
            notes: null,
        });
        const line = await f.create('purchase_order_line', {
            line_number: '1',
            item_id: f.item,
            ordered_quantity: '5',
            unit_price: '12.5',
            tax_code_id: f.taxCode,
        }, { order: order.recordId });
        const otherLine = await f.create('purchase_order_line', {
            line_number: '2',
            item_id: f.item,
            ordered_quantity: '1',
            unit_price: '12.5',
        }, { order: order.recordId });
        const receive = async (amount) => {
            const receipt = await f.create('goods_receipt', {
                state: `${ns}:option.goods_receipt_state_draft`,
                kind: `${ns}:option.goods_receipt_kind_initial`,
                effective_at: new Date().toISOString(),
                location_id: f.location,
                reason_code: 'RECEIVE',
                reason_narrative: 'Receiving while amendment is pending',
            }, { order: order.recordId });
            await f.create('goods_receipt_line', {
                line_number: '1',
                item_id: f.item,
                quantity: amount,
                unit_id: 'EA',
                cost_status: `${ns}:option.goods_receipt_line_cost_status_absent`,
                unit_cost: null,
                currency: null,
                reversal_of_movement_id: null,
            }, { receipt: receipt.recordId, order_line: line.recordId });
            const result = await f.invoke('goods_receipt_post', {
                recordId: receipt.recordId,
                expectedRevision: receipt.revision,
            });
            strict_1.default.equal(result.outcome, 'succeeded');
        };
        const move = `${ns}:operation.purchase_order_release`;
        const change = `${ns}:operation.purchase_order_line_update`;
        const supplierReference = field('purchase_order', 'supplier_reference');
        const ordered = field('purchase_order_line', 'ordered_quantity');
        const runtime = f.app.runtime;
        const as = (actor, work) => runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=' + actor } }, work);
        const submit = (operationId, input) => as('buyer', (view) => runtime.recordApprovals.submit(view, operationId, input));
        const worklist = (actor) => as(actor, (view) => runtime.recordApprovals.worklist(view));
        const decide = (approvalId, decision, reason, actor = 'manager') => as(actor, (view) => runtime.recordApprovals.decide(view, approvalId, decision, reason));
        const placeInput = {
            recordId: order.recordId,
            expectedRevision: order.revision,
            arguments: { [supplierReference]: 'Reviewed supplier reference' },
        };
        const place = (input = placeInput, key = (0, node_crypto_1.randomUUID)()) => f.invoke('purchase_order_release', input, key);
        await strict_1.default.rejects(place(), {
            code: 'MODULE_MOVE_APPROVAL_REQUIRED',
        });
        const first = await submit(move, placeInput);
        await strict_1.default.rejects(submit(move, placeInput), {
            code: 'MODULE_MOVE_APPROVAL_ALREADY_REQUESTED',
        });
        strict_1.default.deepEqual(await worklist('buyer'), []);
        strict_1.default.equal(await decide(first, 'APPROVED', 'Buyer cannot approve', 'buyer'), 'notDecidable');
        const review = (await worklist('manager')).find((row) => row.approvalId === first);
        strict_1.default.deepEqual(review?.input, placeInput.arguments);
        strict_1.default.equal(await decide(first, 'DECLINED', 'Confirm supplier terms'), 'decided');
        const second = await submit(move, placeInput);
        const replacementPool = new pg_1.default.Pool({
            ...f.pool.options,
            user: 'north_star_runtime',
        });
        const replacementService = new move_approval_service_js_1.PostgresMoveApprovalService(replacementPool);
        const previousManager = (0, node_crypto_1.randomUUID)();
        const previousRole = (0, node_crypto_1.randomUUID)();
        await as('manager', async (view) => {
            await f.pool.query("INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, 'previous-manager')", [view.tenantId, view.environmentId, previousRole]);
            await f.pool.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
             SELECT tenant_id, environment_id, $1, decider_permission_id, decider_resource_id
             FROM platform.record_move_approvals WHERE approval_id = $2`, [previousRole, second]);
            await f.pool.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
             VALUES ($1, $2, $3, $4, $5, $6)`, [
                view.tenantId,
                view.environmentId,
                (0, node_crypto_1.randomUUID)(),
                previousManager,
                previousRole,
                f.scope,
            ]);
            const context = await new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
                tenantId: view.tenantId,
                environmentId: view.environmentId,
                principalId: previousManager,
            })).enter({});
            strict_1.default.equal(await replacementService.decide(view, context, {
                ...placeInput,
                operationId: move,
                approvalId: second,
                decision: 'APPROVED',
                reason: 'Supplier terms checked',
            }), 'decided');
        }).finally(() => replacementPool.end());
        strict_1.default.equal((await worklist('manager')).some((row) => row.approvalId === second), false);
        await strict_1.default.rejects(place({
            ...placeInput,
            arguments: { [supplierReference]: 'Substitution' },
        }), { code: 'MODULE_MOVE_APPROVAL_REQUIRED' });
        await f.pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp() WHERE role_id = $1', [previousRole]);
        await strict_1.default.rejects(place(), {
            code: 'MODULE_MOVE_APPROVAL_REQUIRED',
        });
        await strict_1.default.rejects(submit(move, placeInput), {
            code: 'MODULE_MOVE_APPROVAL_ALREADY_REQUESTED',
        });
        strict_1.default.equal((await worklist('buyer')).some((row) => row.approvalId === second), false);
        strict_1.default.equal((await worklist('manager')).find((row) => row.approvalId === second)
            ?.status, 'APPROVED', 'X30 worklist: an eligible manager could not see the revoked approval');
        strict_1.default.equal(await decide(second, 'APPROVED', 'Replacement manager checked'), 'decided');
        const placementKey = (0, node_crypto_1.randomUUID)();
        const placed = await place(placeInput, placementKey);
        strict_1.default.equal(placed.readBack?.values[supplierReference], 'Reviewed supplier reference');
        strict_1.default.deepEqual((await place(placeInput, placementKey)).trust, placed.trust);
        const currentOrder = await get('purchase_order', order.recordId);
        await strict_1.default.rejects(submit(move, {
            ...placeInput,
            expectedRevision: currentOrder.revision,
        }), {
            code: 'MODULE_OPERATION_PRECONDITION_REFUSED',
        });
        const storedDecision = async (id) => (await f.pool.query('SELECT status, requested_by, decided_by, decision_reason FROM platform.record_move_approvals WHERE approval_id=$1', [id])).rows[0];
        strict_1.default.deepEqual(await storedDecision(second), {
            status: 'CONSUMED',
            requested_by: runtime.identity.principalId,
            decided_by: await as('manager', (view) => Promise.resolve(view.principalId)),
            decision_reason: 'Replacement manager checked',
        });
        const propose = async (value, target = line.recordId) => {
            const current = await get('purchase_order_line', target);
            return submit(change, {
                recordId: target,
                expectedRevision: current.revision,
                patch: { [ordered]: value },
            });
        };
        const pending = await propose('8');
        const reviewedLine = async () => (await worklist('manager')).find((row) => row.approvalId === pending)
            ?.reviewedLine;
        const referenceLabels = await as('manager', async (view) => {
            const itemQuery = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, `${ns}:query.item_get`);
            const itemName = (await read('item_get', { recordId: f.item }, 'manager')).records[0]?.values[field('item', 'name')];
            const taxCode = (await read('tax_code_get', { recordId: f.taxCode }, 'manager')).records[0]?.values[field('tax_code', 'code')];
            strict_1.default.equal(typeof itemName, 'string');
            strict_1.default.equal(typeof taxCode, 'string');
            const keys = [
                view.tenantId,
                view.environmentId,
                itemQuery.permissionId,
            ];
            const revoked = await f.pool.query(`UPDATE platform.current_policy_permission_grants g
                SET revoked_at = clock_timestamp()
               FROM platform.current_policy_memberships m
              WHERE (m.tenant_id, m.environment_id, m.role_id) =
                    (g.tenant_id, g.environment_id, g.role_id)
                AND g.tenant_id = $1 AND g.environment_id = $2
                AND g.permission_id = $3 AND m.principal_id = $4
                AND g.revoked_at IS NULL AND m.revoked_at IS NULL
             RETURNING g.role_id`, [...keys, view.principalId]);
            strict_1.default.ok(revoked.rowCount);
            try {
                await strict_1.default.rejects(read('item_get', { recordId: f.item }, 'manager'), {
                    code: 'SEMANTIC_QUERY_POLICY_DENIED',
                });
                strict_1.default.deepEqual(await reviewedLine(), {
                    number: '1',
                    fieldLabels: { [ordered]: 'Quantity' },
                    references: [{ label: 'Tax code', value: taxCode }],
                }, 'an approver denied the product query must see only the readable reference');
            }
            finally {
                await f.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
                WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3
                  AND role_id = ANY($4::uuid[])`, [...keys, revoked.rows.map(({ role_id }) => role_id)]);
            }
            return [
                { label: 'Product', value: itemName },
                { label: 'Tax code', value: taxCode },
            ];
        });
        strict_1.default.deepEqual(await reviewedLine(), {
            number: '1',
            fieldLabels: { [ordered]: 'Quantity' },
            references: referenceLabels,
        });
        await strict_1.default.rejects(propose('9', otherLine.recordId), {
            code: 'MODULE_CHANGE_APPROVAL_ALREADY_PENDING',
        });
        strict_1.default.equal(quantity((await get('purchase_order_line', line.recordId)).values[ordered]), '5');
        await receive('2');
        strict_1.default.equal(await decide(pending, 'DECLINED', 'Keep the order unchanged'), 'decided');
        const below = await propose('1');
        await strict_1.default.rejects(decide(below, 'APPROVED', 'Below the receipt floor'), { code: 'RECEIPT_QUANTITY_OUT_OF_BOUNDS' }, 'X9 approved a quantity below received goods');
        strict_1.default.equal((await storedDecision(below)).status, 'PENDING');
        strict_1.default.equal(await decide(below, 'DECLINED', 'Two received'), 'decided');
        const valid = await propose('9');
        await receive('1');
        const approvalPool = new pg_1.default.Pool({
            ...f.pool.options,
            user: 'north_star_runtime',
        });
        const service = new move_approval_service_js_1.PostgresMoveApprovalService(approvalPool);
        try {
            const apply = () => as('manager', (view) => service.applyChange(view, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), {
                approvalId: valid,
                operationId: change,
                recordId: order.recordId,
                reason: 'Use the reviewed quantity',
            }, (id, input, key) => f.invoke(id.split(':operation.')[1], input, key, 'manager')));
            const accepted = await apply();
            strict_1.default.equal(accepted.outcome, 'decided');
            const receipt = accepted.result.trust;
            strict_1.default.ok(receipt?.changeDocumentId &&
                receipt.domainEventId &&
                receipt.invocationId &&
                receipt.outboxId);
            strict_1.default.deepEqual((await apply()).result
                .trust, receipt);
            strict_1.default.equal(quantity((await get('purchase_order_line', line.recordId)).values[ordered]), '9');
        }
        finally {
            await approvalPool.end();
        }
        const opts = f.pool.options;
        const editing = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl: `postgresql://${opts.user}@${opts.host}:${opts.port}/${opts.database}`,
            tenantSlug: 'order-entry',
        });
        try {
            const draft = await editing.service.draft({
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'requireApproval',
                        entity: `${ns}:entity.purchase_order`,
                        action: 'Release order',
                        required: false,
                    },
                    {
                        kind: 'requireApproval',
                        entity: `${ns}:entity.purchase_order_line`,
                        changes: true,
                        whileIn: ['Released'],
                        required: false,
                    },
                ],
            }, 'declarativeEditor');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await editing.service.approve(draft.patchId);
            await editing.service.activate(draft.patchId);
            const current = await get('purchase_order_line', line.recordId);
            await f.invoke('purchase_order_line_apply_amendment', {
                recordId: line.recordId,
                expectedRevision: current.revision,
                arguments: { [ordered]: '10' },
            });
            strict_1.default.equal(quantity((await get('purchase_order_line', line.recordId)).values[ordered]), '10');
        }
        finally {
            await editing.close();
        }
    }, 'demo', 0, 0, undefined, true);
});
