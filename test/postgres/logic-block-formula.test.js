"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-92 (estimate 569 s)
/**
 * SANDBOXED-LOGIC-2 second review, N1 on PostgreSQL (orchestrator ruling):
 * an owner-built Rental has Days, Day rate and Charge, where Charge is the
 * platform's formula Days x Day rate. An approved block sets Day rate on
 * every save (100.00, or 80.00 from 7 days) and refuses more than 60 days.
 * After the block runs, the platform re-derives Charge from the block's rate,
 * on create, on an edit and on a move with arguments, so the stored Charge is
 * never the one computed from the rate before the block. A calculation that
 * reads a value calculated from a calculation's own result is refused when
 * drafted (approval's re-check is held by the architecture test). A
 * move without arguments runs no calculation (none can read the state), and
 * a record stored before the block keeps its values until it is next written.
 * Each assertion names the check whose removal reds it
 * (test/evidence/SANDBOXED-LOGIC-2.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app';
const ENTITY = `${NS}:entity.custom_rental`;
const f = (slug) => `${NS}:field.custom_rental_${slug}`;
const STATE = `${NS}:derived_state_field.machine.custom_rental`;
const cad = { kind: 'fixed', code: 'CAD' };
const RENTAL_TYPE = {
    kind: 'addRecordType',
    label: 'Rental',
    fields: [
        { label: 'Customer', type: 'text', required: true },
        { label: 'Days', type: 'decimal', scale: 0 },
        { label: 'Day rate', type: 'money', currency: cad },
        { label: 'Charge', type: 'money', currency: cad },
        { label: 'Notes', type: 'text' },
    ],
};
const LIFECYCLE = {
    kind: 'declareLifecycle',
    entity: ENTITY,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Extended' }, { label: 'Closed' }],
    transitions: [
        { label: 'Extend', from: 'Open', to: 'Extended' },
        { label: 'Close', from: 'Open', to: 'Closed' },
    ],
};
const CHARGE_FORMULA = {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: ENTITY,
    value: {
        kind: 'derived',
        fieldId: f('charge'),
        expression: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { kind: 'field', fieldId: f('days') },
            right: { kind: 'field', fieldId: f('day_rate') },
        },
    },
};
/** The review's tiered rate: 100.00 a day, 80.00 from seven days. */
const tiered = (daysFrom) => ({
    kind: 'saveLogicBlock',
    block: {
        logicBlockId: 'tiered-day-rate',
        label: 'Tiered day rate',
        description: 'The day rate is 80.00 from seven days, otherwise 100.00; a rental is at most 60 days.',
        inputs: [{ key: 'days', label: 'Days', type: 'integer' }],
        outputs: [
            { key: 'rate', label: 'Day rate (cents)', type: 'integer' },
            { key: 'allowed', label: 'Allowed', type: 'boolean' },
        ],
        body: 'return { rate: input.days >= 7 ? 8000 : 10000, allowed: input.days <= 60 };',
        examples: [
            {
                label: 'Three days',
                input: { days: 3 },
                output: { rate: 10000, allowed: true },
            },
            {
                label: 'Ten days',
                input: { days: 10 },
                output: { rate: 8000, allowed: true },
            },
            {
                label: 'Ninety days',
                input: { days: 90 },
                output: { rate: 8000, allowed: false },
            },
        ],
        uses: [
            {
                entityId: ENTITY,
                inputs: [{ port: 'days', ...daysFrom }],
                sets: [
                    {
                        port: 'rate',
                        fieldId: f('day_rate'),
                        when: 'always',
                        decimals: 2,
                    },
                ],
                guards: [{ port: 'allowed', message: 'A rental is at most 60 days.' }],
            },
        ],
    },
});
const N1 = 'a formula reading a field a calculation sets was not re-derived after it';
(0, node_test_1.default)('the platform re-derives its formulas after a calculation sets a field they read (create, edit, move with arguments), and refuses a calculation that reads its own result', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('logic-block-formula', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'logic-block-formula',
            compiledApplication: customization_fixture_js_1.compiledApplication,
        };
        const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        const service = opened.service;
        const draft = async (change) => (await service.draft(change, 'visualBuilder'));
        const save = async (change) => {
            const drafted = await draft(change);
            strict_1.default.equal(drafted.status, 'drafted', JSON.stringify(drafted));
            await service.approve(drafted.patchId);
            const activation = await service.activate(drafted.patchId);
            strict_1.default.equal(activation.status, 'activated', JSON.stringify(activation));
        };
        const refusal = async (change) => {
            const drafted = await draft(change);
            return drafted.status === 'refused'
                ? `${String(drafted.code)}: ${String(drafted.message)}`
                : JSON.stringify(drafted);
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
        const succeeded = (receipt) => {
            const { outcome, readBack } = receipt;
            strict_1.default.equal(outcome, 'succeeded', JSON.stringify(receipt));
            strict_1.default.ok(readBack);
            return readBack;
        };
        const create = async (days, dayRate) => succeeded(await invoke('create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: {
                [f('customer')]: 'Avery',
                [f('days')]: days,
                [f('day_rate')]: dayRate,
            },
        }));
        const lastChanges = async (recordId) => JSON.stringify((await pool.query(`SELECT changes FROM platform.trust_business_change_documents
                  WHERE record_id = $1 ORDER BY revision DESC LIMIT 1`, [recordId])).rows[0]?.changes ?? null);
        try {
            await save(RENTAL_TYPE);
            await save(LIFECYCLE);
            // Extend carries Days (declared by an approval, then taken off).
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
            await save(CHARGE_FORMULA);
            // L2: stored before any calculation is approved; it keeps its
            // values until it is next written.
            const before = await create('90', '100');
            strict_1.default.equal(before.values[f('charge')], '9000.00');
            // A calculation reading Charge (calculated from the Day rate it
            // sets) is refused while drafted, by label.
            strict_1.default.match(await refusal(tiered({ fieldId: f('charge'), decimals: 2 })), /^CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED: .*“Tiered day rate” reads “Charge”, which the platform calculates from “Day rate”, a field “Tiered day rate” sets/u, 'a calculation reading a value calculated from its own result was drafted');
            // The state is not a field a calculation can read, so a move
            // without arguments never needs one.
            strict_1.default.match(await refusal(tiered({ fieldId: STATE })), /^CUSTOMIZE_TARGET_NOT_FOUND: /u);
            await save(tiered({ fieldId: f('days') }));
            // Create: Charge is Days x the block's rate, not the typed one.
            const created = await create('3', '50');
            strict_1.default.equal(created.values[f('day_rate')], '100.00');
            strict_1.default.equal(created.values[f('charge')], '300.00', N1);
            // Edit Days 3 -> 10 with Notes (a two-field edit that omits Day
            // rate): the block sets 80.00 and Charge is re-derived from it.
            const edited = succeeded(await invoke('update', {
                recordId: created.recordId,
                expectedRevision: created.revision,
                patch: { [f('days')]: '10', [f('notes')]: 'long' },
            }));
            strict_1.default.equal(edited.values[f('day_rate')], '80.00');
            strict_1.default.equal(edited.values[f('charge')], '800.00', N1);
            const editChanges = await lastChanges(created.recordId);
            strict_1.default.ok(editChanges.includes((0, module_runtime_interpreter_js_1.auditFieldId)(f('day_rate'))));
            strict_1.default.ok(editChanges.includes((0, module_runtime_interpreter_js_1.auditFieldId)(f('charge'))));
            // An unrelated edit keeps the right Charge and leaves it out.
            const noted = succeeded(await invoke('update', {
                recordId: created.recordId,
                expectedRevision: edited.revision,
                patch: { [f('notes')]: 'still long' },
            }));
            strict_1.default.equal(noted.values[f('charge')], '800.00');
            strict_1.default.ok(!(await lastChanges(created.recordId)).includes((0, module_runtime_interpreter_js_1.auditFieldId)(f('charge'))));
            // A move with arguments: Extend 10 -> 5 days puts the rate back to
            // 100.00 and re-derives Charge; the audit classifies the rate the
            // block set although Extend's own field list omits it.
            const long = await create('10', '100');
            strict_1.default.equal(long.values[f('charge')], '800.00', N1);
            const extended = succeeded(await invoke('action_extend', {
                recordId: long.recordId,
                expectedRevision: long.revision,
                arguments: { [f('days')]: '5' },
            }));
            strict_1.default.equal(extended.values[f('day_rate')], '100.00');
            strict_1.default.equal(extended.values[f('charge')], '500.00', N1);
            strict_1.default.ok((await lastChanges(long.recordId)).includes((0, module_runtime_interpreter_js_1.auditFieldId)(f('day_rate'))));
            // A move without arguments runs no calculation: the record stored
            // before the block (90 days) closes, and keeps its values.
            const closed = succeeded(await invoke('action_close', {
                recordId: before.recordId,
                expectedRevision: before.revision,
            }));
            strict_1.default.equal(closed.values[STATE], `${NS}:state.custom_rental_closed`);
            strict_1.default.equal(closed.values[f('day_rate')], '100.00');
            strict_1.default.equal(closed.values[f('charge')], '9000.00');
        }
        finally {
            await opened.close();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
