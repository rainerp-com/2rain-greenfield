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
/**
 * BILLABLE-SOURCES-1 through Customize, without PostgreSQL: the `collect`
 * target of declareDocumentGeneration (a "Collect billable" button on a draft
 * invoice that gathers open billable records of several owner-built types).
 * What apply writes, that every accepted member compiles at the collect
 * reader rung, each refusal in its plain sentence, the preview, and the
 * half-even cent arithmetic. Time entries, part uses and deliveries are a
 * test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const document_generation_js_1 = require("../../packages/canonical-model/src/document-generation.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const billable_fixture_js_1 = require("../helpers/billable-fixture.js");
const b = billable_fixture_js_1.BILLABLE;
const f = b.field;
const code = 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID';
function apply(member, on) {
    return customization.applyCustomizationPatches(on, [
        customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse(member)),
    ]);
}
let types = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
for (const member of (0, billable_fixture_js_1.billableTypes)()) {
    const outcome = apply(member, types);
    strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
    types = outcome.authored;
}
const refusal = (member, on = types) => {
    const outcome = apply(member, on);
    return outcome.status === 'refused'
        ? `${outcome.code}: ${outcome.message}`
        : outcome.status;
};
const rows = (authored, key) => authored[key];
const target = (0, billable_fixture_js_1.collectBillable)().target;
const withSource = (index, patch, rest = {}) => (0, billable_fixture_js_1.collectBillable)({
    target: {
        ...target,
        sources: target.sources.map((s, k) => k === index ? { ...s, ...patch } : s),
    },
    ...rest,
});
(0, node_test_1.default)('collect writes a person-confirmed button on the invoice with its own grant, and compiles at the collect reader rung', () => {
    const outcome = apply((0, billable_fixture_js_1.collectBillable)(), types);
    strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
    const authored = outcome.authored;
    const action = rows(authored, 'operations').find((o) => o.operationId === b.operation);
    strict_1.default.ok(action, 'the collect operation is written');
    strict_1.default.equal(action.confirmation, 'humanRequired');
    strict_1.default.equal(action.readBack.targetId, 'northstar.app:query.custom_invoice_get', 'the press reads back the invoice it fills');
    strict_1.default.equal(action.permission.targetId, b.permission);
    strict_1.default.equal(action.effect.capability.targetId, document_generation_js_1.DOCGEN_CAPABILITY);
    const grant = rows(authored, 'permissions').find((p) => p.permissionId === b.permission);
    const create = rows(authored, 'permissions').find((p) => p.permissionId === 'northstar.app:permission.custom_invoice_create');
    strict_1.default.deepEqual({ ...grant, permissionId: create?.permissionId }, create, "the collect grant is a copy of the invoice's create grant: no wider grant");
    const [declared] = (0, document_generation_js_1.documentGenerationsOf)((0, index_js_1.normalizeApplicationPackage)(authored));
    strict_1.default.equal(declared?.target.kind, 'collect');
    strict_1.default.equal(declared?.target.kind === 'collect' && declared.target.sources.length, 3);
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, outcome.permissionBindings);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled));
    strict_1.default.ok(document_generation_js_1.DOCGEN_COLLECT_SURFACE_READER > document_generation_js_1.DOCGEN_BUILT_IN_SURFACE_READER);
});
(0, node_test_1.default)('each refusal is a plain sentence from the shared binder', () => {
    const cases = [
        [
            (0, billable_fixture_js_1.collectBillable)({ source: b.time }),
            /Put the collect button on an invoice type: a receivable with lines\./u,
        ],
        [
            (0, billable_fixture_js_1.collectBillable)({
                target: {
                    ...target,
                    period: { from: f('invoice_period_from'), to: f('invoice_name') },
                },
            }),
            /Choose two dates of Invoice for the period it collects\./u,
        ],
        [
            withSource(0, { counterparty: b.useClient }),
            /Choose a link of Time entry to the Invoice's customer\./u,
        ],
        [
            withSource(0, { states: [b.state('part_use_consumed')] }),
            /Choose states of Time entry that make it billable\./u,
        ],
        [
            withSource(0, { earned: f('time_entry_hours') }),
            /Choose a date of Time entry for the day it is earned\./u,
        ],
        [
            withSource(0, { quantity: { fieldId: f('time_entry_name') } }),
            /Choose a number of Time entry for the quantity billed\./u,
        ],
        [
            withSource(0, {
                quantity: {
                    start: f('time_entry_worked_on'),
                    end: f('time_entry_worked_on'),
                },
            }),
            /Choose a start and an end time of Time entry to measure the hours billed\./u,
        ],
        [
            withSource(1, { price: { via: b.useClient, fieldId: f('part_price') } }),
            /Choose a price of Part use: a number or an amount\./u,
        ],
        [
            withSource(0, { roleId: undefined }),
            /Invoice lines choose their account; choose a posting role for Time entry\./u,
        ],
        [
            withSource(0, { roleId: 'northstar.ledger:role.receivable' }),
            /Choose a posting role Invoice allows\./u,
        ],
        [
            withSource(0, { taxCode: { code: 'TEST-GST' } }),
            /Invoice is not taxed; leave the tax code out\./u,
        ],
        [
            withSource(1, { entity: b.time, counterparty: b.timeClient }),
            /Choose states of Time entry that make it billable\.|Time entry is collected twice; name it once\./u,
        ],
        [
            (0, billable_fixture_js_1.collectBillable)({ gate: { states: [b.state('invoice_open')] } }),
            /Collect billable only fills a draft Invoice\./u,
        ],
    ];
    for (const [member, expected] of cases) {
        const said = refusal(member);
        strict_1.default.ok(said.startsWith(`${code}: `), said);
        strict_1.default.match(said, expected);
    }
    // One collect button per invoice type.
    const once = apply((0, billable_fixture_js_1.collectBillable)(), types);
    strict_1.default.ok(once.status === 'applied');
    strict_1.default.match(refusal((0, billable_fixture_js_1.collectBillable)({ label: 'Collect again' }), once.authored), /^CUSTOMIZE_DUPLICATE_LABEL: /u);
});
(0, node_test_1.default)('the preview names each record type, its billable state, quantity x price, half-even rounding, once-only billing and the void', () => {
    const outcome = apply((0, billable_fixture_js_1.collectBillable)(), types);
    strict_1.default.ok(outcome.status === 'applied');
    const text = customization.renderReleaseDiff({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(types),
        to: (0, index_js_1.normalizeApplicationPackage)(outcome.authored),
        storage: [],
    }).text;
    strict_1.default.match(text, /Collect billable/u);
    strict_1.default.match(text, /Approved/u);
    strict_1.default.match(text, /“Hours” × “Rate”/u);
    strict_1.default.match(text, /“Price” of its “Part”/u);
    strict_1.default.match(text, /rounded half to even to the cent/u);
    strict_1.default.match(text, /billed once across every invoice/u);
    strict_1.default.match(text, /voiding its invoice frees it/u);
});
(0, node_test_1.default)('quantity x price is rounded half-even to the cent, exactly', () => {
    strict_1.default.equal((0, document_generation_js_1.billableCents)('1.25', '10.10'), 1262n, '12.625 → 12.62');
    strict_1.default.equal((0, document_generation_js_1.billableCents)('1.35', '10.10'), 1364n, '13.635 → 13.64');
    strict_1.default.equal((0, document_generation_js_1.billableCents)('3', '0.005'), 2n, '0.015 → 0.02');
    strict_1.default.equal((0, document_generation_js_1.billableCents)('1', '0.005'), 0n, '0.005 → 0.00');
    strict_1.default.equal((0, document_generation_js_1.billableCents)('2', '12.50'), 2500n);
    strict_1.default.equal((0, document_generation_js_1.billableCents)('-1.25', '10.10'), -1262n);
    // 1 h 30 min measured in microseconds at 40.00 an hour.
    strict_1.default.equal((0, document_generation_js_1.billableCents)('5400000000', '40.00', 3600000000n), 6000n, 'a measured hour and a half');
    // 1 min at 10.10 an hour: 0.168333… → 0.17.
    strict_1.default.equal((0, document_generation_js_1.billableCents)('60000000', '10.10', 3600000000n), 17n);
    strict_1.default.equal((0, document_generation_js_1.billableCents)('1e3', '1'), undefined);
    strict_1.default.equal((0, document_generation_js_1.billableCents)('1', ''), undefined);
});
(0, node_test_1.default)('a collected record is keyed by its type and ID only: billed once across invoice types', () => {
    const key = (0, document_generation_js_1.collectSupplyKey)(b.time, '00000000-0000-4000-8000-000000000001');
    strict_1.default.ok(key.startsWith((0, document_generation_js_1.collectSupplyKeyPrefix)(b.time)));
    strict_1.default.ok(!key.includes(b.invoice));
    strict_1.default.ok(!(0, document_generation_js_1.collectSupplyKey)(b.use, 'x').startsWith((0, document_generation_js_1.collectSupplyKeyPrefix)(b.time)));
});
(0, node_test_1.default)('a compiled package cannot declare a collect button a person does not confirm', () => {
    const outcome = apply((0, billable_fixture_js_1.collectBillable)(), types);
    strict_1.default.ok(outcome.status === 'applied');
    const authored = structuredClone(outcome.authored);
    const action = rows(authored, 'operations').find((o) => o.operationId === b.operation);
    action.confirmation = 'none';
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, outcome.permissionBindings);
    strict_1.default.notEqual(compiled.status, 'compiled', 'the shared binder refuses a collect press with confirmation none');
    strict_1.default.match(JSON.stringify(compiled), /Collect billable bills money; a person must confirm each press\./u, 'the shared binder refuses a collect press with confirmation none');
});
