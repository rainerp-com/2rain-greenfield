"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-175 (estimate 450 s)
/**
 * SANDBOXED-LOGIC-2 review fixes on PostgreSQL, through Customize: a
 * calculation that would set a field the platform computes (a derived value)
 * or one only a create writes, recalculated on every write, is refused while
 * it is drafted, naming the field by its label (S2, owner ruling 2); a use
 * whose port cannot meet its field is refused at apply (S5); an empty
 * optional input gives the block null instead of refusing the save (owner
 * ruling 1); and an edit of an unrelated field does not put an unchanged
 * calculated value into the change document (S3). Each assertion names the
 * check whose removal reds it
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
const cad = { kind: 'fixed', code: 'CAD' };
const RENTAL_TYPE = {
    kind: 'addRecordType',
    label: 'Rental',
    fields: [
        { label: 'Customer', type: 'text', required: true },
        { label: 'First day', type: 'date' },
        { label: 'Days', type: 'number' },
        { label: 'Day rate', type: 'money', currency: cad },
        { label: 'Discount', type: 'number' },
        { label: 'Charge', type: 'money', currency: cad },
        { label: 'Deposit', type: 'money', currency: cad },
        { label: 'Reference', type: 'text' },
    ],
};
/** Days x rate, less an optional percentage; an empty discount is none. */
const price = (sets, rateDecimals = 2) => ({
    kind: 'saveLogicBlock',
    block: {
        logicBlockId: 'rental-price',
        label: 'Rental price',
        description: 'Days times the day rate, less the discount when one is set.',
        inputs: [
            { key: 'days', label: 'Days', type: 'integer' },
            { key: 'rate', label: 'Day rate (cents)', type: 'integer' },
            { key: 'discount', label: 'Discount %', type: 'integer', optional: true },
        ],
        outputs: [{ key: 'charge', label: 'Charge (cents)', type: 'integer' }],
        body: 'const gross = input.days * input.rate;\nreturn { charge: input.discount === null ? gross : gross - Math.floor((gross * input.discount + 50) / 100) };',
        examples: [
            {
                label: 'No discount set',
                input: { days: 3, rate: 10000, discount: null },
                output: { charge: 30000 },
            },
            {
                label: 'Ten percent',
                input: { days: 3, rate: 10000, discount: 10 },
                output: { charge: 27000 },
            },
        ],
        uses: [
            {
                entityId: ENTITY,
                inputs: [
                    { port: 'days', fieldId: f('days') },
                    { port: 'rate', fieldId: f('day_rate'), decimals: rateDecimals },
                    { port: 'discount', fieldId: f('discount') },
                ],
                sets,
                guards: [],
            },
        ],
    },
});
const START = {
    kind: 'saveLogicBlock',
    block: {
        logicBlockId: 'rental-start',
        label: 'Rental start',
        description: 'Every rental starts on the first of January 2027.',
        inputs: [{ key: 'days', label: 'Days', type: 'integer' }],
        outputs: [{ key: 'start', label: 'Start', type: 'date' }],
        body: "return { start: '2027-01-01' };",
        examples: [
            { label: 'Any', input: { days: 1 }, output: { start: '2027-01-01' } },
        ],
        uses: [
            {
                entityId: ENTITY,
                inputs: [{ port: 'days', fieldId: f('days') }],
                sets: [{ port: 'start', fieldId: f('first_day'), when: 'always' }],
                guards: [],
            },
        ],
    },
};
(0, node_test_1.default)('a calculation may not target a platform-computed or create-only field, an empty optional input is null, and an unchanged value stays out of the change', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('logic-block-targets', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'logic-block-targets',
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
        const refusedDraft = async (change) => {
            const draft = (await service.draft(change, 'visualBuilder'));
            return draft.status === 'refused'
                ? `${String(draft.code)}: ${String(draft.message)}`
                : JSON.stringify(draft);
        };
        const invoke = (operation, input) => runtime.entry.run({ headers: { authorization: 'local' } }, (view) => runtime.operationGateway.invoke(view, {
            confirmationGrant: null,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            input,
            operationId: `${NS}:operation.custom_rental_${operation}`,
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        }, runtime.operationMediation.issueInvocation(view, 'UI')));
        const stored = (result) => result
            .readBack?.values ?? {};
        const lastChangedFields = async (recordId) => {
            const { rows } = await pool.query(`SELECT changes FROM platform.trust_business_change_documents
              WHERE record_id = $1 ORDER BY revision DESC LIMIT 1`, [recordId]);
            return JSON.stringify(rows[0]?.changes ?? null);
        };
        try {
            await save(RENTAL_TYPE);
            // The platform computes Deposit (twice the day rate) and writes
            // First day only on create.
            await save({
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: ENTITY,
                value: {
                    kind: 'derived',
                    fieldId: f('deposit'),
                    expression: {
                        kind: 'arithmetic',
                        operator: 'multiply',
                        left: { kind: 'field', fieldId: f('day_rate') },
                        right: { kind: 'decimalLiteral', value: '2' },
                    },
                },
            });
            await save({
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: ENTITY,
                value: { kind: 'createOnly', fieldId: f('first_day') },
            });
            // Owner ruling 2: refused while drafted, by the field's label.
            strict_1.default.match(await refusedDraft(price([
                {
                    port: 'charge',
                    fieldId: f('deposit'),
                    when: 'always',
                    decimals: 2,
                },
            ])), /^CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED: .*cannot set “Deposit”: it is calculated by the platform from other fields\./u, 'a calculation targeting a platform-computed field was drafted');
            strict_1.default.match(await refusedDraft(START), /^CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED: .*cannot set “First day”: it can only be set when a record is created/u, 'a calculation recalculating a create-only field was drafted');
            // Review S5: a port that cannot meet its field is refused at apply.
            strict_1.default.match(await refusedDraft(price([
                {
                    port: 'charge',
                    fieldId: f('charge'),
                    when: 'always',
                    decimals: 2,
                },
            ], 0)), /^CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED: .*Day rate \(cents\) reads “Day rate” with 0 decimal places, but the field holds 2/u);
            // A calculation on an ordinary field is drafted, approved, live.
            await save(price([
                {
                    port: 'charge',
                    fieldId: f('charge'),
                    when: 'always',
                    decimals: 2,
                },
            ]));
            // Owner ruling 1: Discount left empty gives the block null.
            const created = await invoke('create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: {
                    [f('customer')]: 'Avery',
                    [f('first_day')]: '2027-01-01',
                    [f('days')]: '3',
                    [f('day_rate')]: '100',
                },
            });
            strict_1.default.equal(stored(created)[f('charge')], '300.00', 'an empty optional input refused the save instead of giving null');
            strict_1.default.equal(stored(created)[f('deposit')], '200.00');
            const recordId = created
                .readBack.recordId;
            // Review S3: an edit of another field leaves Charge out of the
            // change document; an edit of an input puts it in.
            await invoke('update', {
                recordId,
                expectedRevision: 1,
                patch: { [f('reference')]: 'R-1' },
            });
            const unrelated = await lastChangedFields(recordId);
            strict_1.default.ok(unrelated.includes((0, module_runtime_interpreter_js_1.auditFieldId)(f('reference'))));
            strict_1.default.ok(!unrelated.includes((0, module_runtime_interpreter_js_1.auditFieldId)(f('charge'))), 'an unchanged calculated value joined the change document');
            const discounted = await invoke('update', {
                recordId,
                expectedRevision: 2,
                patch: { [f('discount')]: '10' },
            });
            strict_1.default.equal(stored(discounted)[f('charge')], '270.00');
            strict_1.default.ok((await lastChangedFields(recordId)).includes((0, module_runtime_interpreter_js_1.auditFieldId)(f('charge'))));
        }
        finally {
            await opened.close();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
