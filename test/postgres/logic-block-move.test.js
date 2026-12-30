"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-238 (estimate 403 s)
/**
 * SANDBOXED-LOGIC-2 on PostgreSQL, a move with arguments: an owner-built
 * Rental type is added through Customize with a lifecycle whose Extend move
 * carries the argument Days (declared by an approval, which is then taken
 * off; the move keeps its argument). An approved block computes the charge
 * from the days and the day rate on every save and guards "A rental is at
 * most 60 days." Extending a rental through the product's operation path
 * stores the new days and recomputes the charge; extending another to 90
 * days is refused by the guard and stores nothing.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app';
const ENTITY = `${NS}:entity.custom_rental`;
const f = (slug) => `${NS}:field.custom_rental_${slug}`;
const money = { kind: 'fixed', code: 'CAD' };
const RENTAL_TYPE = {
    kind: 'addRecordType',
    label: 'Rental',
    fields: [
        { label: 'Customer', type: 'text', required: true },
        { label: 'Days', type: 'number' },
        { label: 'Day rate', type: 'money', currency: money },
        { label: 'Charge', type: 'money', currency: money },
    ],
};
const LIFECYCLE = {
    kind: 'declareLifecycle',
    entity: ENTITY,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Extended' }],
    transitions: [{ label: 'Extend', from: 'Open', to: 'Extended' }],
};
/** The charge is the days at the day rate; a rental is at most 60 days. */
const EXTENDED_CHARGE = {
    logicBlockId: 'rental-extended-charge',
    label: 'Rental charge and limit',
    description: 'Charges every day at the day rate; a rental is at most 60 days.',
    inputs: [
        { key: 'days', label: 'Days', type: 'integer' },
        { key: 'dayRate', label: 'Day rate (cents)', type: 'integer' },
    ],
    outputs: [
        { key: 'charge', label: 'Charge (cents)', type: 'integer' },
        { key: 'allowed', label: 'Allowed', type: 'boolean' },
    ],
    body: 'return { charge: input.days * input.dayRate, allowed: input.days <= 60 };',
    examples: [
        {
            label: 'Three days at 100.00',
            input: { days: 3, dayRate: 10000 },
            output: { charge: 30000, allowed: true },
        },
        {
            label: 'Ninety days is too long',
            input: { days: 90, dayRate: 100 },
            output: { charge: 9000, allowed: false },
        },
    ],
    uses: [
        {
            entityId: ENTITY,
            inputs: [
                { port: 'days', fieldId: f('days') },
                { port: 'dayRate', fieldId: f('day_rate'), decimals: 2 },
            ],
            sets: [
                {
                    port: 'charge',
                    fieldId: f('charge'),
                    when: 'always',
                    decimals: 2,
                    minimum: 0,
                },
            ],
            guards: [{ port: 'allowed', message: 'A rental is at most 60 days.' }],
        },
    ],
};
(0, node_test_1.default)('a move with arguments recomputes a calculated field and meets its guard (Extend sets Days to 90, 60-day guard)', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('logic-block-move', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'logic-block-move',
            compiledApplication: customization_fixture_js_1.compiledApplication,
        };
        const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        const service = opened.service;
        const save = async (change) => {
            const draft = await service.draft(change, 'visualBuilder');
            strict_1.default.equal(draft.status, 'drafted', JSON.stringify(draft));
            const { patchId } = draft;
            await service.approve(patchId);
            const activation = await service.activate(patchId);
            strict_1.default.equal(activation.status, 'activated', JSON.stringify(activation));
        };
        const invoke = (operation, input) => runtime.entry.run({ headers: { authorization: 'local' } }, (view) => {
            const operationId = `${NS}:operation.custom_rental_${operation}`;
            const definition = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((candidate) => candidate.operationId === operationId);
            strict_1.default.ok(definition, `no operation ${operationId}`);
            return runtime.operationGateway.invoke(view, {
                confirmationGrant: definition.confirmation === 'humanRequired'
                    ? runtime.operationMediation.issueConfirmationGrant(view, operationId, input)
                    : null,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                input,
                operationId,
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            }, runtime.operationMediation.issueInvocation(view, 'UI'));
        });
        const create = async () => {
            const created = (await invoke('create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: {
                    [f('customer')]: 'Avery',
                    [f('days')]: '3',
                    [f('day_rate')]: '100',
                },
            }));
            strict_1.default.equal(created.outcome, 'succeeded');
            strict_1.default.ok(created.readBack);
            return created.readBack;
        };
        const extend = (record, days) => invoke('action_extend', {
            recordId: record.recordId,
            expectedRevision: record.revision,
            arguments: { [f('days')]: days },
        });
        const table = `north_star_module."${(0, storage_js_1.physicalNameFor)('table', ENTITY)}"`;
        const rowOf = async (recordId) => (await pool.query(`SELECT to_jsonb(r) AS row FROM ${table} r WHERE record_id = $1`, [recordId])).rows[0]?.row;
        const count = async () => Number((await pool.query('SELECT count(*) AS n FROM platform.trust_business_change_documents')).rows[0]?.n);
        try {
            await save(RENTAL_TYPE);
            await save(LIFECYCLE);
            // The approval declares the argument; taking the approval off
            // keeps it, so Extend is an ordinary move that carries Days.
            await save({
                kind: 'requireApproval',
                entity: ENTITY,
                action: 'Extend',
                argumentFields: [f('days')],
            });
            await save({
                kind: 'requireApproval',
                entity: ENTITY,
                action: 'Extend',
                required: false,
            });
            await save({ kind: 'saveLogicBlock', block: EXTENDED_CHARGE });
            // The block prices the record on create.
            const first = await create();
            strict_1.default.equal(first.values[f('charge')], '300.00');
            // Extend with Days = 10 stores the days and recomputes the charge.
            const extended = await extend(first, '10');
            strict_1.default.equal(extended.outcome, 'succeeded');
            strict_1.default.equal(Number(extended.readBack?.values[f('days')]), 10);
            strict_1.default.equal(extended.readBack?.values[f('charge')], '1000.00', 'the move did not recompute the calculated field');
            strict_1.default.equal(extended.readBack?.values[`${NS}:derived_state_field.machine.custom_rental`], `${NS}:state.custom_rental_extended`);
            // Extend with Days = 90 meets the guard; nothing is stored.
            const second = await create();
            const rowBefore = await rowOf(second.recordId);
            strict_1.default.ok(rowBefore);
            const before = await count();
            await strict_1.default.rejects(() => extend(second, '90'), {
                code: 'MODULE_LOGIC_GUARD_REFUSED',
                message: 'A rental is at most 60 days.',
            }, 'a move with arguments skipped the guard');
            strict_1.default.deepEqual(await rowOf(second.recordId), rowBefore, 'a move with arguments skipped the guard');
            strict_1.default.equal(await count(), before, 'a move with arguments skipped the guard');
        }
        finally {
            await opened.close();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
