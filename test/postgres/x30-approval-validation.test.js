"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-371 (estimate 321 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const formula_validation_js_1 = require("../../packages/canonical-model/src/formula-validation.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const move_approval_service_js_1 = require("../../packages/postgres-provider/src/move-approval-service.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app';
(0, node_test_1.default)('X30 validates approved moves against the stored company', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('x30-approval-validation', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'x30-approval-validation',
        };
        // G13 fix round 4: a rule reads a total only in a composition that
        // states it narrows nothing; this fixture deployment says so
        // (startRuntime), where an unconfigured server fails closed.
        const runtime = await (0, customization_fixture_js_1.startRuntime)(options.databaseUrl, options.tenantSlug);
        const app = { runtime, close: () => runtime.close() };
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            user: 'north_star_runtime',
        });
        try {
            const { service } = opened;
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const activate = async (patches) => {
                const draft = await service.draft((patches.length === 1
                    ? patches[0]
                    : { kind: 'changeSet', patches }), 'declarativeEditor');
                strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
                await service.approve(draft.patchId);
                await service.activate(draft.patchId);
            };
            const approvals = new move_approval_service_js_1.PostgresMoveApprovalService(runtimePool);
            const managerView = (work) => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, work);
            const [tenantId, environmentId, managerId] = await managerView(async (view) => [
                view.tenantId,
                view.environmentId,
                view.principalId,
            ]);
            const contextFor = (principalId) => new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
                tenantId,
                environmentId,
                principalId,
            })).enter({});
            const otherCompany = (0, node_crypto_1.randomUUID)();
            const company = await world.invoke('legal_entity_create', {
                recordId: otherCompany,
                values: {
                    [`${NS}:field.legal_entity_code`]: 'X30-B',
                    [`${NS}:field.legal_entity_name`]: 'Second company',
                    [`${NS}:field.legal_entity_is_default`]: false,
                    [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
                },
            });
            strict_1.default.equal(company.outcome, 'succeeded');
            const releaseOrder = `${NS}:operation.custom_validation_order_action_release`;
            const approvalDate = `${NS}:field.custom_validation_order_approval_date`;
            const allowance = `${NS}:field.custom_validation_order_approval_allowance`;
            const lineCount = `${NS}:field.custom_validation_order_approval_line_count`;
            const updateOrder = `${NS}:operation.custom_validation_order_update`;
            const validationOrder = `${NS}:entity.custom_validation_order`;
            const orderRelation = `${NS}:relation.custom_validation_order_lines_parent`;
            await activate([
                {
                    kind: 'addRecordType',
                    label: 'Validation order',
                    companyOwnership: 'entityOwned',
                    fields: [
                        { label: 'Name', type: 'text' },
                        { label: 'Approval date', type: 'date' },
                        { label: 'Approval allowance', type: 'number' },
                    ],
                },
                {
                    kind: 'addLineTable',
                    entity: validationOrder,
                    label: 'Validation lines',
                    fields: [{ label: 'Part', type: 'text' }],
                },
                {
                    kind: 'declareLifecycle',
                    entity: validationOrder,
                    initial: 'Draft',
                    states: [{ label: 'Draft' }, { label: 'Released' }],
                    transitions: [
                        { label: 'Release', from: 'Draft', to: 'Released' },
                    ],
                },
                {
                    kind: 'requireApproval',
                    entity: validationOrder,
                    action: 'Release',
                    argumentFields: [allowance],
                },
                {
                    kind: 'addDerivedValue',
                    schemaVersion: formula_validation_js_1.VALIDATION_NODE_VERSION,
                    entity: validationOrder,
                    value: {
                        kind: 'total',
                        label: 'Approval line count',
                        relationId: orderRelation,
                        operator: 'count',
                    },
                },
            ]);
            const decider = (0, node_crypto_1.randomUUID)();
            const roleId = (0, node_crypto_1.randomUUID)();
            await pool.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
               VALUES ($1, $2, $3, 'x30-validation-decider')`, [tenantId, environmentId, roleId]);
            await pool.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
               VALUES ($1, $2, $3, $4, $5)`, [
                tenantId,
                environmentId,
                roleId,
                `${NS}:permission.custom_validation_order_approve_release`,
                validationOrder,
            ]);
            await pool.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id)
               VALUES ($1, $2, $3, $4, $5)`, [tenantId, environmentId, (0, node_crypto_1.randomUUID)(), decider, roleId]);
            const node = (value) => ({
                schemaVersion: formula_validation_js_1.VALIDATION_NODE_VERSION,
                ...value,
            });
            const operand = (fieldId) => node({ kind: 'field', fieldId, select: 'value' });
            const addValidation = (operationId, anchor, right, message) => activate([
                {
                    kind: 'addValidation',
                    rule: node({
                        kind: 'validationRule',
                        ruleId: `${NS}:rule.${anchor.split(':field.')[1]}_guard`,
                        targetId: validationOrder,
                        boundOperationIds: [operationId],
                        trigger: node({ kind: 'afterDefaultsOrChangedFields' }),
                        absence: node({ kind: 'validationThreeValued' }),
                        effect: 'refuse',
                        existingRecords: 'grandfather',
                        message,
                        fieldAnchors: [anchor],
                        predicate: node({
                            kind: 'comparison',
                            operator: 'greaterThanOrEqual',
                            left: operand(anchor),
                            right,
                        }),
                    }),
                },
            ]);
            const approveMatchingOrders = async (dates, counts, argumentsToApprove) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const lineIds = Array.from({ length: Math.max(...counts) }, () => (0, node_crypto_1.randomUUID)());
                for (const [companyId, date, count] of [
                    [otherCompany, dates[0], counts[0]],
                    [agent_world_js_1.COMPANY, dates[1], counts[1]],
                ]) {
                    const created = await world.invoke('custom_validation_order_create', {
                        recordId,
                        legalEntityId: companyId,
                        values: {
                            [`${NS}:field.custom_validation_order_name`]: 'Scoped validation',
                            [approvalDate]: date,
                            [allowance]: '3',
                        },
                    });
                    strict_1.default.equal(created.outcome, 'succeeded');
                    for (const [index, lineId] of lineIds.slice(0, count).entries()) {
                        const line = await world.invoke('custom_validation_order_lines_create', {
                            recordId: lineId,
                            legalEntityId: companyId,
                            values: {
                                [`${NS}:field.custom_validation_order_lines_part`]: 'Valve',
                                [`${NS}:field.custom_validation_order_lines_line_number`]: String(index + 1),
                            },
                            relations: { [orderRelation]: recordId },
                        });
                        strict_1.default.equal(line.outcome, 'succeeded');
                    }
                    const input = {
                        recordId,
                        expectedRevision: created.readBack.revision,
                        ...(argumentsToApprove
                            ? { arguments: argumentsToApprove }
                            : {}),
                    };
                    await managerView(async (view) => {
                        const selection = {
                            ...input,
                            operationId: releaseOrder,
                            companyId,
                        };
                        const approvalId = await approvals.request(view, await contextFor(managerId), selection);
                        strict_1.default.equal(await approvals.decide(view, await contextFor(decider), {
                            ...selection,
                            approvalId,
                            decision: 'APPROVED',
                        }), 'decided');
                    });
                }
                return (companyId) => managerView(async (view) => {
                    const runtime = app.runtime;
                    const input = {
                        recordId,
                        expectedRevision: 1,
                        ...(argumentsToApprove
                            ? { arguments: argumentsToApprove }
                            : {}),
                    };
                    const definition = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((operation) => operation.operationId === releaseOrder);
                    return runtime.operationGateway.invoke(view, {
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId: releaseOrder,
                        input,
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                        confirmationGrant: definition.confirmation === 'humanRequired'
                            ? runtime.operationMediation.issueConfirmationGrant(view, releaseOrder, input)
                            : null,
                    }, runtime.operationMediation.issueInvocation(view, 'UI', companyId));
                });
            };
            await t.test('an approved move validates its own company date when record IDs match', async () => {
                const message = 'Check the order approval date.';
                await addValidation(releaseOrder, approvalDate, node({
                    kind: 'literal',
                    scalar: { kind: 'date', value: '2027-02-01' },
                }), message);
                const release = await approveMatchingOrders(['2027-01-01', '2027-03-01'], [0, 0]);
                await strict_1.default.rejects(release(otherCompany), {
                    code: 'MODULE_TRANSITION_GUARD_REFUSED',
                    message,
                });
                strict_1.default.equal((await release(agent_world_js_1.COMPANY)).outcome, 'succeeded');
            });
            await t.test('an approved move validates its own company total when record IDs match', async () => {
                const message = 'The allowance must cover the order lines.';
                await addValidation(updateOrder, allowance, operand(lineCount), message);
                const release = await approveMatchingOrders(['2027-03-01', '2027-03-01'], [2, 1], { [allowance]: '1' });
                await strict_1.default.rejects(release(otherCompany), {
                    code: 'MODULE_VALIDATION_REFUSED',
                    message,
                });
                strict_1.default.equal((await release(agent_world_js_1.COMPANY)).outcome, 'succeeded');
            });
            // X30 merge ruling 1.5, T2-T4: one owner resolver for every
            // non-create effect. Every twin sits at its shadow's revision.
            const orderName = `${NS}:field.custom_validation_order_name`;
            const orderTable = `north_star_module."${(0, storage_js_1.physicalNameFor)('table', validationOrder)}"`;
            const attempt = async (local, input, options = {}) => {
                try {
                    const result = await world.invoke(local, input, options);
                    return `accepted:${String(result.outcome)}`;
                }
                catch (error) {
                    return String(error.code ?? error);
                }
            };
            const rowsOf = async (recordId) => Object.fromEntries((await pool.query(`SELECT legal_entity_id, to_jsonb(o) AS row FROM ${orderTable} o WHERE record_id = $1`, [recordId])).rows.map((row) => [row.legal_entity_id, row.row]));
            /** One record ID in A and B; with `archivedA`, A is archived before B exists. */
            const twin = async (archivedA = false) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const make = async (companyId) => {
                    const created = await world.invoke('custom_validation_order_create', {
                        recordId,
                        legalEntityId: companyId,
                        values: {
                            [orderName]: 'Reused ID',
                            [approvalDate]: '2027-03-01',
                            [allowance]: '3',
                        },
                    });
                    strict_1.default.equal(created.outcome, 'succeeded');
                    return created.readBack.revision;
                };
                const revisionA = await make(agent_world_js_1.COMPANY);
                if (archivedA) {
                    const archived = await world.invoke('custom_validation_order_archive', { recordId, expectedRevision: revisionA });
                    strict_1.default.equal(archived.outcome, 'succeeded');
                }
                const revisionB = await make(otherCompany);
                return { recordId, revisionB };
            };
            await t.test('an edit by ID reaches only the unique live row', async () => {
                // (i) Two live rows: neither is the target.
                const both = await twin();
                const before = await rowsOf(both.recordId);
                strict_1.default.equal(await attempt('custom_validation_order_update', {
                    recordId: both.recordId,
                    expectedRevision: both.revisionB,
                    patch: { [orderName]: 'Ambiguous edit' },
                }), 'MODULE_RECORD_NOT_FOUND', 'X30 merge unique live: an ambiguous edit was accepted');
                strict_1.default.deepEqual(await rowsOf(both.recordId), before);
                // (ii) A archived, B live: B is the target.
                const shadowed = await twin(true);
                const archivedA = (await rowsOf(shadowed.recordId))[agent_world_js_1.COMPANY];
                strict_1.default.equal(await attempt('custom_validation_order_update', {
                    recordId: shadowed.recordId,
                    expectedRevision: shadowed.revisionB,
                    patch: { [orderName]: 'Live edit' },
                }), 'accepted:succeeded', 'X30 merge unique live: the sole live row was not edited');
                const after = await rowsOf(shadowed.recordId);
                strict_1.default.deepEqual(after[agent_world_js_1.COMPANY], archivedA);
                strict_1.default.equal(Object.values(after[otherCompany] ?? {}).includes('Live edit'), true);
            });
            await t.test('a replayed edit is not disclosed across a reused ID', async () => {
                const buyerId = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, async (view) => view.principalId);
                // The buyer's own roles (which grant this record type) are
                // confined to B; its authority in A comes from one membership
                // in A that is revoked before the replay.
                const confined = await pool.query(`UPDATE platform.current_policy_memberships SET legal_entity_id = $4
                  WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3
                    AND revoked_at IS NULL`, [tenantId, environmentId, buyerId, otherCompany]);
                strict_1.default.ok(confined.rowCount);
                const managerGrants = await pool.query(`SELECT DISTINCT g.permission_id
                   FROM platform.current_policy_memberships m
                   JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
                  WHERE m.tenant_id = $1 AND m.environment_id = $2 AND m.principal_id = $3
                    AND g.resource_id = $4 AND m.revoked_at IS NULL AND g.revoked_at IS NULL`, [tenantId, environmentId, managerId, validationOrder]);
                const editor = (0, node_crypto_1.randomUUID)();
                await pool.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
                   VALUES ($1, $2, $3, 'x30-merge-replay-editor')`, [tenantId, environmentId, editor]);
                for (const { permission_id } of managerGrants.rows)
                    await pool.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
                     VALUES ($1, $2, $3, $4, $5)`, [
                        tenantId,
                        environmentId,
                        editor,
                        permission_id,
                        validationOrder,
                    ]);
                const membershipIn = async (legalEntity) => {
                    const membershipId = (0, node_crypto_1.randomUUID)();
                    await pool.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
                     VALUES ($1, $2, $3, $4, $5, $6)`, [
                        tenantId,
                        environmentId,
                        membershipId,
                        buyerId,
                        editor,
                        legalEntity,
                    ]);
                    return membershipId;
                };
                const inA = await membershipIn(agent_world_js_1.COMPANY);
                const shadowed = await twin(true);
                const key = (0, node_crypto_1.randomUUID)();
                const edit = {
                    recordId: shadowed.recordId,
                    expectedRevision: shadowed.revisionB,
                    patch: { [orderName]: 'Buyer edit' },
                };
                strict_1.default.equal(await attempt('custom_validation_order_update', edit, {
                    actor: 'buyer',
                    idempotencyKey: key,
                }), 'accepted:succeeded');
                await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
                  WHERE tenant_id = $1 AND environment_id = $2 AND membership_id = $3`, [tenantId, environmentId, inA]);
                strict_1.default.notEqual(await attempt('custom_validation_order_update', edit, {
                    actor: 'buyer',
                    idempotencyKey: key,
                }), 'accepted:succeeded', 'X30 merge replay owners: the replay disclosed the image past another owner');
            });
            await t.test('a move, archive or restore by ID refuses on a same-ID collision, and a pinned move validates only its own company', async () => {
                // (i) An unpinned archive with two rows names no target.
                const both = await twin();
                const before = await rowsOf(both.recordId);
                const archived = await attempt('custom_validation_order_archive', {
                    recordId: both.recordId,
                    expectedRevision: both.revisionB,
                });
                strict_1.default.equal(archived, 'MODULE_RECORD_NOT_FOUND', `X30 merge non-update collision: an ambiguous archive was accepted (${archived})`);
                strict_1.default.deepEqual(await rowsOf(both.recordId), before);
                // (ii) A declared move with arguments, pinned to A, where A's
                // and B's line counts differ for the allowance validation.
                const release = await approveMatchingOrders(['2027-03-01', '2027-03-01'], [3, 1], { [allowance]: '1' });
                const outcome = await release(agent_world_js_1.COMPANY).then((result) => `accepted:${String(result.outcome)}`, (error) => String(error.code ?? error));
                strict_1.default.equal(outcome, 'accepted:succeeded', `X30 merge transition scope: the pinned approved move did not run (${outcome})`);
            });
        }
        finally {
            await runtimePool.end();
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
