"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.typeOf = exports.REQUIRED = void 0;
exports.withAmounts = withAmounts;
/**
 * APPROVE-BY-AMOUNT-1: a company whose claims (lines that add up), notes (one
 * amount) and purchase orders are approved by amount: up to 1,000.00 nobody,
 * above it a lead (an Admin for orders), above 10,000.00 the owner too; a note
 * above 2,000.00 an Admin after the lead. The buyer asks and presses.
 *
 * Disclosed fixture setup: as named-approver.test.ts: staff accounts and
 * sessions are rows; people get their roles by the owner's signed decision.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const design_in_use_js_1 = require("./design-in-use.js");
const postgres_js_1 = require("./postgres.js");
const staff_role_assignment_js_1 = require("./staff-role-assignment.js");
const CLAIM = `${agent_world_js_1.NS}:entity.custom_claim`;
const NOTE = `${agent_world_js_1.NS}:entity.custom_note`;
/** The shipped order where the test runs on the frozen design, else its own. */
const SHIPPED = (0, design_in_use_js_1.composedApplicationDefinition)().entities.some(({ entityId }) => entityId === `${agent_world_js_1.NS}:entity.purchase_order`);
const ORDERED = SHIPPED ? 'purchase_order' : 'custom_order';
const ORDER = `${agent_world_js_1.NS}:entity.${ORDERED}`;
const permission = (local) => `${agent_world_js_1.NS}:permission.${local}`;
const field = (local) => `${agent_world_js_1.NS}:field.${local}`;
exports.REQUIRED = 'MODULE_MOVE_APPROVAL_REQUIRED';
const cad = { type: 'money', currency: { kind: 'fixed', code: 'CAD' } };
/** An order of the company's own making, released as the shipped one was. */
const ownOrder = [
    {
        kind: 'addRecordType',
        label: 'Order',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
    },
    {
        kind: 'declareLifecycle',
        entity: ORDER,
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Released' }],
        transitions: [{ label: 'Release order', from: 'Draft', to: 'Released' }],
    },
    {
        kind: 'addLineTable',
        entity: ORDER,
        label: 'Lines',
        fields: [
            { label: 'What', type: 'text' },
            { label: 'Amount', ...cad, required: true },
        ],
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: ORDER,
        value: {
            kind: 'total',
            label: 'Total',
            relationId: `${agent_world_js_1.NS}:relation.custom_order_lines_parent`,
            operator: 'sum',
            aggregandFieldId: field('custom_order_lines_amount'),
        },
    },
];
/** The record type of what is asked, by its local name. */
const typeOf = ({ operation }) => operation === 'custom_claim_action_agree'
    ? 'custom_claim'
    : operation === 'custom_note_action_sign'
        ? 'custom_note'
        : ORDERED;
exports.typeOf = typeOf;
async function withAmounts(name, blind, work) {
    await (0, postgres_js_1.withEphemeralPostgres)(name, async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: name,
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 6,
            user: 'north_star_runtime',
        });
        try {
            const { service } = opened;
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const publish = async (patches) => {
                const drafted = await service.draft((patches.length === 1
                    ? patches[0]
                    : { kind: 'changeSet', patches }), 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await service.approve(drafted.patchId);
                const live = await service.activate(drafted.patchId);
                strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
            };
            const role = (roleKey, label, applicationPermissions) => ({
                kind: 'saveStaffRole',
                role: { roleKey, label, applicationPermissions },
            });
            const viewAs = (actor, run) => app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, run);
            const [tenantId, environmentId] = await viewAs('manager', async (view) => [view.tenantId, view.environmentId]);
            await publish([
                {
                    kind: 'addRecordType',
                    label: 'Claim',
                    companyOwnership: 'entityOwned',
                    fields: [{ label: 'Name', type: 'text' }],
                },
                {
                    kind: 'declareLifecycle',
                    entity: CLAIM,
                    initial: 'Draft',
                    states: [{ label: 'Draft' }, { label: 'Agreed' }],
                    transitions: [{ label: 'Agree', from: 'Draft', to: 'Agreed' }],
                },
                {
                    kind: 'addLineTable',
                    entity: CLAIM,
                    label: 'Lines',
                    fields: [
                        { label: 'What', type: 'text' },
                        { label: 'Amount', ...cad, required: true },
                    ],
                },
                {
                    kind: 'addDerivedValue',
                    schemaVersion: 'v6',
                    entity: CLAIM,
                    value: {
                        kind: 'total',
                        label: 'Total',
                        relationId: `${agent_world_js_1.NS}:relation.custom_claim_lines_parent`,
                        operator: 'sum',
                        aggregandFieldId: field('custom_claim_lines_amount'),
                    },
                },
                {
                    kind: 'addRecordType',
                    label: 'Note',
                    companyOwnership: 'entityOwned',
                    fields: [
                        { label: 'Name', type: 'text' },
                        { label: 'Amount', ...cad },
                    ],
                },
                {
                    kind: 'declareLifecycle',
                    entity: NOTE,
                    initial: 'Draft',
                    states: [{ label: 'Draft' }, { label: 'Signed' }],
                    transitions: [{ label: 'Sign', from: 'Draft', to: 'Signed' }],
                },
                ...(SHIPPED ? [] : ownOrder),
                { kind: 'requireApproval', entity: CLAIM, action: 'Agree' },
                { kind: 'requireApproval', entity: NOTE, action: 'Sign' },
                { kind: 'requireApproval', entity: ORDER, action: 'Release order' },
            ]);
            // Everything a lead needs but the right to read a claim's lines.
            const narrow = [
                permission('custom_claim_approve_agree'),
                permission('custom_claim_read'),
                permission('custom_note_approve_sign'),
                permission('custom_note_read'),
                permission('legal_entity_read'),
            ];
            // Once they may read them, a lead may also press the action, so may ask.
            const wide = [
                ...narrow,
                permission('custom_claim_lines_read'),
                permission('custom_claim_action_agree'),
            ];
            await publish([role('lead', 'Lead', blind ? narrow : wide)]);
            const lead = { kind: 'role', roleKey: 'lead' };
            const steps = [
                { above: '1000.00', approver: lead },
                { above: '10000.00', approver: { kind: 'owner' } },
            ];
            await publish([
                {
                    kind: 'requireApproval',
                    entity: CLAIM,
                    action: 'Agree',
                    amount: { fieldId: field('custom_claim_total') },
                    steps,
                },
                {
                    kind: 'requireApproval',
                    entity: ORDER,
                    action: 'Release order',
                    amount: SHIPPED
                        ? { currencyCode: 'CAD' }
                        : { fieldId: field('custom_order_total') },
                    // The author holds no right to approve orders, so cannot give it.
                    steps: [
                        {
                            above: '1000.00',
                            approver: { kind: 'role', roleKey: 'admin' },
                        },
                        steps[1],
                    ],
                },
                {
                    kind: 'requireApproval',
                    entity: NOTE,
                    action: 'Sign',
                    amount: { fieldId: field('custom_note_amount') },
                    steps: [
                        { above: '1000.00', approver: lead },
                        {
                            above: '2000.00',
                            approver: { kind: 'role', roleKey: 'admin' },
                        },
                    ],
                },
            ]);
            const line = async (recordId, amount, at = '1') => {
                const made = await world.invoke('custom_claim_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [field('custom_claim_lines_line_number')]: at,
                        [field('custom_claim_lines_amount')]: amount,
                    },
                    relations: {
                        [`${agent_world_js_1.NS}:relation.custom_claim_lines_parent`]: recordId,
                    },
                });
                strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
            };
            const claim = async (...amounts) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const made = await world.invoke('custom_claim_create', {
                    recordId,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: { [field('custom_claim_name')]: 'C' },
                });
                strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
                for (const [at, amount] of amounts.entries())
                    await line(recordId, amount, String(at + 1));
                return { recordId, operation: 'custom_claim_action_agree' };
            };
            const note = async (amount) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const made = await world.invoke('custom_note_create', {
                    recordId,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [field('custom_note_name')]: 'N',
                        [field('custom_note_amount')]: amount,
                    },
                });
                strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
                return { recordId, operation: 'custom_note_action_sign' };
            };
            const order = async (quantity, price, currency = 'CAD') => {
                if (!SHIPPED) {
                    const { recordId } = await world.create('custom_order', {
                        name: 'O',
                    });
                    await world.create('custom_order_lines', {
                        line_number: '1',
                        amount: String(Number(quantity) * Number(price)),
                    }, { parent: recordId });
                    return { recordId, operation: 'custom_order_action_release_order' };
                }
                const made = await world.create('purchase_order', {
                    supplier_party_id: '71000000-0000-4000-8000-000000000001',
                    order_date: '2026-01-01T00:00:00.000Z',
                    expected_date: null,
                    currency,
                    notes: null,
                });
                await world.create('purchase_order_line', {
                    line_number: '1',
                    item_id: '71000000-0000-4000-8000-000000000011',
                    ordered_quantity: quantity,
                    unit_price: price,
                }, { order: made.recordId });
                return {
                    recordId: made.recordId,
                    operation: 'purchase_order_release',
                };
            };
            const setNote = async (asked, amount) => {
                const made = await world.invoke('custom_note_update', {
                    ...(await inputOf(asked)),
                    patch: { [field('custom_note_amount')]: amount },
                });
                strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
            };
            const orderLines = async (asked, count, price) => {
                const numbers = Array.from({ length: count }, (_, at) => at + 2);
                const next = async () => {
                    for (let at = numbers.shift(); at; at = numbers.shift())
                        await world.create('purchase_order_line', {
                            line_number: String(at),
                            item_id: '71000000-0000-4000-8000-000000000011',
                            ordered_quantity: '1',
                            unit_price: price,
                        }, { order: asked.recordId });
                };
                await Promise.all([next(), next(), next(), next()]);
            };
            const list = (who) => who((view) => app.runtime.recordApprovals.worklist(view));
            const inputOf = async (asked) => ({
                recordId: asked.recordId,
                expectedRevision: (await world.read((0, exports.typeOf)(asked), asked.recordId))
                    .revision,
            });
            const code = (error) => String(error.code ?? error);
            /** The buyer presses the action. */
            const press = async (asked) => {
                const input = await inputOf(asked);
                return viewAs('buyer', async (view) => {
                    const operationId = `${agent_world_js_1.NS}:operation.${asked.operation}`;
                    const definition = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((one) => one.operationId === operationId);
                    return app.runtime.operationGateway.invoke(view, {
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId,
                        input,
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                        confirmationGrant: definition.confirmation === 'humanRequired'
                            ? app.runtime.operationMediation.issueConfirmationGrant(view, operationId, input)
                            : null,
                    }, app.runtime.operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY));
                }).then((result) => String(result.outcome), code);
            };
            const buyer = (work) => viewAs('buyer', work);
            const ask = async (asked, who = buyer) => {
                const input = await inputOf(asked);
                return who((view) => app.runtime.recordApprovals.submit(view, `${agent_world_js_1.NS}:operation.${asked.operation}`, input, agent_world_js_1.COMPANY));
            };
            const decide = (who, approvalId, decision = 'APPROVED') => who((view) => app.runtime.recordApprovals.decide(view, approvalId, decision, 'I checked it'));
            const history = async (asked, who) => who((view) => app.runtime.recordApprovals.history(view, {
                entityId: `${agent_world_js_1.NS}:entity.${(0, exports.typeOf)(asked)}`,
                recordId: asked.recordId,
                companyId: agent_world_js_1.COMPANY,
            }));
            /** The open request of this record that waits now. */
            const waiting = async (asked) => (await pool.query(`SELECT approval_id::text AS id, approver_role_key AS role
                   FROM platform.record_move_approvals
                  WHERE record_id = $1 AND status = 'PENDING' ORDER BY requested_at DESC`, [asked.recordId])).rows;
            const said = async (asked) => (await pool.query(`SELECT d.decided_as AS "as", d.approver_role_key AS role
                   FROM platform.record_move_approval_decisions d
                   JOIN platform.record_move_approvals a USING (tenant_id, environment_id, approval_id)
                  WHERE a.record_id = $1 AND d.decision = 'APPROVED' ORDER BY d.recorded_at`, [asked.recordId])).rows.map((row) => `${row.role}:${row.as}`);
            await (0, staff_role_assignment_js_1.withStaffOwner)(pool, connection, { tenantId, environmentId }, async ({ erpHandle, account, give, owner: ownerId }) => {
                const views = new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool);
                const policy = new current_policy_js_1.PostgresCurrentPolicyGateway(runtimePool, []);
                const ownerEntry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter((0, request_context_js_1.staffRequestEntry)(runtimePool, () => ({
                    tenantId,
                    environmentId,
                    digest: (0, staff_protocol_js_1.digest)(erpHandle),
                    foreground: true,
                })), views, policy);
                const owner = (work) => ownerEntry.run({}, work);
                const person = (principalId) => {
                    const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
                        tenantId,
                        environmentId,
                        principalId,
                    })), views, policy);
                    return (work) => entry.run({}, work);
                };
                const lea = await account('Lea Lead');
                const leo = await account('Leo Lead');
                const dee = await account('Dee Admin');
                const dan = await account('Dan Admin');
                const ada = await account('Ada Admin');
                await give(ada, 'Admin');
                /** Who approves the first step of this record type. */
                const first = (asked) => person((0, exports.typeOf)(asked) === ORDERED ? ada : lea);
                await give(lea, 'Lead');
                await give(dee, 'Admin');
                await give(dan, 'Admin');
                const run = {
                    lea: person(lea),
                    leo: person(leo),
                    ada: person(ada),
                    dee: person(dee),
                    dan: person(dan),
                };
                if (!blind)
                    await give(leo, 'Lead');
                await work({
                    pool,
                    service,
                    app,
                    scope: [tenantId, environmentId],
                    owner,
                    people: run,
                    person,
                    account,
                    leoIs: (role) => give(leo, role),
                    nowIs: (who, role) => give({ lea, leo, ada, dee, dan }[who], role),
                    async alsoHolds(who, role, during) {
                        const membership = (0, node_crypto_1.randomUUID)();
                        const held = await pool.query(`INSERT INTO platform.current_policy_memberships
                     (tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
                   SELECT r.tenant_id,r.environment_id,$3,$4,r.role_id,$5
                     FROM platform.current_policy_roles r
                    WHERE (r.tenant_id,r.environment_id)=($1,$2) AND r.revoked_at IS NULL
                      AND r.role_key='staff-business:'||$6||':'||r.role_id::text
                      AND EXISTS (SELECT FROM platform.current_policy_permission_grants g
                        WHERE (g.tenant_id,g.environment_id,g.role_id)=(r.tenant_id,r.environment_id,r.role_id)
                          AND g.revoked_at IS NULL)
                    ORDER BY r.created_at DESC LIMIT 1`, [
                            tenantId,
                            environmentId,
                            membership,
                            who === 'owner' ? ownerId : ada,
                            agent_world_js_1.COMPANY,
                            role,
                        ]);
                        strict_1.default.equal(held.rowCount, 1, `no staff role ${role}`);
                        try {
                            await during();
                        }
                        finally {
                            await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
                      WHERE membership_id=$1`, [membership]);
                        }
                    },
                    publish,
                    setNote,
                    orderLines,
                    list,
                    async widen() {
                        await publish([role('lead', 'Lead', wide)]);
                        await give(lea, 'Lead');
                        await give(leo, 'Lead');
                    },
                    first,
                    claim,
                    note,
                    order,
                    line,
                    press,
                    ask,
                    decide,
                    history,
                    waiting,
                    said,
                });
            });
        }
        finally {
            await runtimePool.end();
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
