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
// postgres-suite: postgres-268 (estimate 383 s)
/**
 * SANDBOXED-LOGIC-2 on PostgreSQL, end to end: an owner-built record type is
 * added through Customize; the scripted assistant drafts a calculation used
 * on it (a calculated price) and the form drafts a second (a guard and a
 * default); a different person approves each (the examples run again and
 * the stored program must be what the code compiles to); then a real record
 * is created and updated through the product's operation path and its
 * stored charge is the block's value, re-validated as its money field. A
 * false guard and a hostile block (an endless loop on one input, an
 * out-of-bounds value on another) refuse the save and store nothing.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const logic_block_fixture_js_1 = require("../helpers/logic-block-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app';
const ENTITY = `${NS}:entity.custom_rental`;
const f = (slug) => `${NS}:field.custom_rental_${slug}`;
const RENTAL_TYPE = {
    kind: 'addRecordType',
    label: 'Rental',
    fields: [
        { label: 'Customer', type: 'text', required: true },
        { label: 'First day', type: 'date' },
        { label: 'Days', type: 'number' },
        {
            label: 'Day rate',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
        },
        {
            label: 'Weekend rate',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
        },
        { label: 'Minimum days', type: 'number' },
        { label: 'Discount', type: 'number' },
        {
            label: 'Charge',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
        },
        {
            label: 'Deposit',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
        },
        { label: 'Reference', type: 'text' },
    ],
};
const PRICED = index_js_1.LogicBlockDefinitionSchema.parse({
    ...logic_block_fixture_js_1.RENTAL_CHARGE,
    uses: [
        {
            entityId: ENTITY,
            inputs: [
                { port: 'start', fieldId: f('first_day') },
                { port: 'days', fieldId: f('days') },
                { port: 'dayRate', fieldId: f('day_rate'), decimals: 2 },
                { port: 'weekendRate', fieldId: f('weekend_rate'), decimals: 2 },
                { port: 'minimumDays', fieldId: f('minimum_days') },
                { port: 'discountPercent', fieldId: f('discount') },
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
            guards: [],
        },
    ],
});
const LIMITS = {
    logicBlockId: 'rental-limits',
    label: 'Rental limits',
    description: 'At most 60 days; the reference defaults to R- and the days.',
    inputs: [{ key: 'days', label: 'Days', type: 'integer' }],
    outputs: [
        { key: 'allowed', label: 'Allowed', type: 'boolean' },
        { key: 'reference', label: 'Reference', type: 'text' },
    ],
    body: "return { allowed: input.days <= 60, reference: 'R-' + String(input.days) };",
    examples: [
        {
            label: 'Three days',
            input: { days: 3 },
            output: { allowed: true, reference: 'R-3' },
        },
    ],
    uses: [
        {
            entityId: ENTITY,
            inputs: [{ port: 'days', fieldId: f('days') }],
            sets: [{ port: 'reference', fieldId: f('reference'), when: 'whenEmpty' }],
            guards: [{ port: 'allowed', message: 'A rental is at most 60 days.' }],
        },
    ],
};
/** Passes its example, then misbehaves on inputs the example never tried. */
const HOSTILE = {
    logicBlockId: 'rental-deposit',
    label: 'Rental deposit',
    description: 'A deposit of ten dollars a day.',
    inputs: [{ key: 'days', label: 'Days', type: 'integer' }],
    outputs: [{ key: 'deposit', label: 'Deposit (cents)', type: 'integer' }],
    body: 'if (input.days === 7) { while (true) {} }\nreturn { deposit: input.days === 5 ? 9007199254740991 : input.days * 1000 };',
    examples: [
        { label: 'One day', input: { days: 1 }, output: { deposit: 1000 } },
    ],
    uses: [
        {
            entityId: ENTITY,
            inputs: [{ port: 'days', fieldId: f('days') }],
            sets: [
                {
                    port: 'deposit',
                    fieldId: f('deposit'),
                    when: 'always',
                    decimals: 2,
                    maximum: 10_000_000,
                },
            ],
            guards: [],
        },
    ],
};
(0, node_test_1.default)('an assistant-drafted, independently approved calculation prices a real record, a guard refuses, and a hostile block is contained', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('logic-block-record', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'logic-block-record',
            compiledApplication: customization_fixture_js_1.compiledApplication,
        };
        const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            ...options,
            draftingProvider: () => Promise.resolve((0, drafting_kind_choice_js_1.scriptedDrafter)([
                () => ({
                    toolCalls: [
                        {
                            name: customization.DRAFT_CUSTOMIZATION_TOOL,
                            input: { kind: 'saveLogicBlock', block: PRICED },
                        },
                    ],
                }),
            ])),
        });
        const service = opened.service;
        const live = async (patchId) => {
            await service.approve(patchId);
            const activation = await service.activate(patchId);
            strict_1.default.equal(activation.status, 'activated', JSON.stringify(activation));
        };
        const save = async (change) => {
            const draft = await service.draft(change, 'visualBuilder');
            strict_1.default.equal(draft.status, 'drafted', JSON.stringify(draft));
            await live(draft.patchId);
        };
        const invoke = (operation, input) => runtime.entry.run({ headers: { authorization: 'local' } }, (view) => runtime.operationGateway.invoke(view, {
            confirmationGrant: null,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            input,
            operationId: `${NS}:operation.custom_rental_${operation}`,
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        }, runtime.operationMediation.issueInvocation(view, 'UI')));
        const create = (values) => invoke('create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: {
                [f('customer')]: 'Avery',
                [f('first_day')]: '2027-01-01',
                [f('days')]: '3',
                [f('day_rate')]: '100',
                [f('weekend_rate')]: '150',
                [f('minimum_days')]: '1',
                [f('discount')]: '0',
                ...values,
            },
        });
        const stored = (result) => result
            .readBack?.values ?? {};
        const count = async () => Number((await pool.query('SELECT count(*) AS n FROM platform.trust_business_change_documents')).rows[0]?.n);
        try {
            await save(RENTAL_TYPE);
            // The assistant drafts the calculation and where it is used; the
            // reviewer reads the use, and approval re-runs the examples.
            const drafted = await service.draftFromRequest('Price each rental from our weekend rates, minimum days and customer discount.');
            strict_1.default.equal(drafted.status, 'drafted', JSON.stringify(drafted));
            const { patchId, renderedDiff } = drafted;
            strict_1.default.match(renderedDiff, /sets Charge \(northstar\.app:field\.custom_rental_charge\) from charge on every save/u);
            await live(patchId);
            // The form drafts the guard and the default.
            const form = customization.logicBlockFromForm({
                id: LIMITS.logicBlockId,
                label: LIMITS.label,
                description: LIMITS.description,
                inputs: 'days | integer | Days',
                outputs: 'allowed | boolean | Allowed\nreference | text | Reference',
                body: LIMITS.body,
                examples: `Three days | {"days":3} | {"allowed":true,"reference":"R-3"}`,
                uses: JSON.stringify(LIMITS.uses),
            });
            strict_1.default.notEqual(typeof form, 'string', String(form));
            await save(form);
            // A real record: the stored charge is the block's value as its
            // money field stores it; what was typed into it does not count.
            const first = await create({ [f('charge')]: '1' });
            strict_1.default.equal(first.outcome, 'succeeded');
            strict_1.default.equal(stored(first)[f('charge')], '400.00');
            strict_1.default.equal(stored(first)[f('reference')], 'R-3');
            // An update recomputes it.
            const recordId = first
                .readBack.recordId;
            const updated = await invoke('update', {
                recordId,
                expectedRevision: 1,
                patch: { [f('discount')]: '15' },
            });
            strict_1.default.equal(stored(updated)[f('charge')], '340.00');
            strict_1.default.equal(stored(updated)[f('reference')], 'R-3');
            // A false guard refuses the save; nothing is stored.
            const before = await count();
            await strict_1.default.rejects(() => create({ [f('days')]: '61' }), {
                code: 'MODULE_LOGIC_GUARD_REFUSED',
                message: 'A rental is at most 60 days.',
            });
            strict_1.default.equal(await count(), before);
            // A hostile block passes its example and is approved; on the inputs
            // it misbehaves on, the save is refused and nothing is stored.
            await save({ kind: 'saveLogicBlock', block: HOSTILE });
            strict_1.default.equal(stored(await create({ [f('days')]: '2' }))[f('deposit')], '20.00');
            const settled = await count();
            await strict_1.default.rejects(() => create({ [f('days')]: '7' }), {
                code: 'MODULE_LOGIC_BLOCK_REFUSED',
            });
            await strict_1.default.rejects(() => create({ [f('days')]: '5' }), {
                code: 'MODULE_LOGIC_VALUE_INVALID',
            });
            strict_1.default.equal(await count(), settled);
        }
        finally {
            await opened.close();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
