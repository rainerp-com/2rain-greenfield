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
 * CLOCK-FIX-1: "Correct time", as the form, the assistant, the approver and
 * the compiler see it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const clock_stages_js_1 = require("../../packages/canonical-model/src/clock-stages.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const time_corrected_js_1 = require("../../packages/canonical-model/src/time-corrected.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const time_billing_fixture_js_1 = require("../helpers/time-billing-fixture.js");
const time_corrections_fixture_js_1 = require("../helpers/time-corrections-fixture.js");
const NS = 'northstar.app';
const entity = (local) => `${NS}:entity.${local}`;
const before = (0, time_billing_fixture_js_1.timeBillingAuthored)(undefined, time_corrections_fixture_js_1.correctionSteps.slice(0, 1))
    .authored;
const PATCH = {
    kind: 'declareTimeCorrections',
    entity: entity(time_billing_fixture_js_1.VISIT),
    credit: entity(time_corrections_fixture_js_1.CREDIT),
};
const run = (design, patch) => customization.applyCustomizationPatches(design, [
    customization.CustomizationPatchSchema.parse(patch),
]);
const applied = (design, patch) => {
    const outcome = run(design, patch);
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome).slice(0, 500));
    return outcome.authored;
};
const refused = (design, patch) => {
    const outcome = run(design, patch);
    strict_1.default.equal(outcome.status, 'refused');
    return outcome.message;
};
const after = applied(before, PATCH);
const normal = (design) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(design));
const targetsOf = (design) => customization.customizationTargets(normal(design));
const operation = (design) => design.operations.find((one) => one.operationId === `${NS}:operation.${(0, time_corrections_fixture_js_1.CORRECT)(time_billing_fixture_js_1.VISIT)}`);
(0, node_test_1.default)('the right is new, given by name only, and the owner’s seat is left out', () => {
    const right = after.permissions.find((one) => one.permissionId === (0, time_corrections_fixture_js_1.CORRECT_PERMISSION)(time_billing_fixture_js_1.VISIT));
    strict_1.default.equal(right.label, 'Correct Visits time');
    strict_1.default.equal(right.byNameOnly, true);
    strict_1.default.deepEqual(after.operationRoleNarrowings.filter((one) => one.operationId === operation(after).operationId), [{ operationId: operation(after).operationId, roleKey: 'staff-owner' }]);
    // Nothing but the block is added: each list keeps what it had, unchanged.
    for (const key of [
        'permissions',
        'operations',
        'queries',
        'entities',
        'fields',
    ])
        for (const [at, row] of before[key].entries())
            strict_1.default.equal(JSON.stringify(after[key][at]), JSON.stringify(row), `${key} ${String(at)} changed`);
    strict_1.default.equal(after.staffRoles?.length, before.staffRoles?.length, 'a role was given the right');
});
(0, node_test_1.default)('only a design with it asks for the new reader', () => {
    const floors = (design) => (0, document_posting_engines_js_1.postingOperationReaderFloors)(normal(design));
    strict_1.default.ok(floors(after).includes(clock_stages_js_1.CLOCK_STAGE_OPERATION_READER));
    strict_1.default.ok(!floors(before).includes(clock_stages_js_1.CLOCK_STAGE_OPERATION_READER));
    strict_1.default.equal(clock_stages_js_1.CORRECTED_TIME_SURFACE_READER, clock_stages_js_1.CLOCK_STAGE_OPERATION_READER);
});
(0, node_test_1.default)('the compiler refuses the right without its marks', () => {
    const said = (change) => {
        const design = structuredClone(after);
        change(design);
        return (0, index_js_1.timeClockDeclarationProblem)(normal(design))?.rule ?? '';
    };
    strict_1.default.equal(said(() => undefined), '');
    strict_1.default.match(said((design) => {
        for (const one of design.permissions)
            if (one.permissionId === (0, time_corrections_fixture_js_1.CORRECT_PERMISSION)(time_billing_fixture_js_1.VISIT))
                delete one.byNameOnly;
    }), /given by name only/u, 'a role with every permission could hold the right');
    strict_1.default.match(said((design) => {
        const left = design.operationRoleNarrowings.filter((one) => one.operationId !== operation(after).operationId);
        if (left.length)
            design.operationRoleNarrowings = left;
        else
            delete design.operationRoleNarrowings;
    }), /never through the owner’s seat/u, 'the owner’s seat could hold the right');
    strict_1.default.match(said((design) => {
        operation(design).permission = {
            ...operation(design).permission,
            targetId: `${NS}:permission.${time_billing_fixture_js_1.VISIT}_clock`,
        };
    }), /permission of its own/u, 'whoever clocks in could correct time');
});
(0, node_test_1.default)('what cannot be said is refused in words', () => {
    const kind = 'declareTimeCorrections';
    strict_1.default.match(refused(before, { kind, entity: entity('custom_billing_rates') }), /that has time entries/u);
    strict_1.default.match(refused(after, { kind, entity: entity(time_billing_fixture_js_1.VISIT) }), /can be corrected already/u);
    strict_1.default.match(refused(after, PATCH), /has no such button yet/u);
    strict_1.default.match(refused(before, { ...PATCH, credit: entity('custom_customer_bill') }), /take back lines of the invoice/u);
    // Without a credit note the block stands; its button can follow later.
    const alone = applied(before, { kind, entity: entity(time_billing_fixture_js_1.VISIT) });
    strict_1.default.deepEqual(targetsOf(alone).timeCorrectionsOffers.find((o) => o.entityId === entity(time_billing_fixture_js_1.VISIT)), {
        entityId: entity(time_billing_fixture_js_1.VISIT),
        label: 'Visits',
        declared: true,
        credits: [{ id: entity(time_corrections_fixture_js_1.CREDIT), label: 'Credit notes' }],
    });
    strict_1.default.equal(applied(alone, PATCH).operations.length, after.operations.length);
});
(0, node_test_1.default)('the approver reads the right by its name, who will hold it, and what follows', () => {
    const lines = (from, to) => JSON.stringify(customization.renderReleaseDiff({
        diff: { changes: [] },
        from: from,
        storage: [],
        to: to,
    }));
    const read = lines(before, after);
    for (const sentence of [
        'New permission, given by name only: “Correct Visits time”. Nobody holds it when this goes live.',
        'not a role with all permissions, and the owner does not hold it either',
        'can correct, add and remove time entries of Visits, in the companies they hold it in, each time with a reason',
        'It gives no pay rates, costs, invoices or approvals, and nothing on another record type.',
        'Only while a person is the only one who can give rights in a company may they give themselves a role that holds this right and nothing else; the history shows it.',
        'An issued invoice never changes',
        'Draft a credit for corrected time',
        'Nothing is issued, refunded or used by itself.',
    ])
        strict_1.default.ok(read.includes(JSON.stringify(sentence).slice(1, -1)), `${sentence}\n---\n${read}`);
});
(0, node_test_1.default)('the form and the assistant propose the same change', async () => {
    const targets = targetsOf(before);
    const offer = targets.timeCorrectionsOffers.find((one) => one.entityId === entity(time_billing_fixture_js_1.VISIT));
    const input = customization.changeKindFormInput(index_js_2.timeCorrectionsKind, offer, {
        credit: entity(time_corrections_fixture_js_1.CREDIT),
    });
    strict_1.default.deepEqual(input, PATCH);
    const [built] = customization.changeKindMembers(index_js_2.timeCorrectionsKind, input, targets);
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareTimeCorrections'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    let asked = 0;
    const drafted = await customization.draftPatchFromRequest({
        modelId: 'time-corrections',
        next: () => {
            const answer = answers[asked++];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
            });
        },
    }, 'Someone has to be able to fix a forgotten clock-out on a visit', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in drafted && drafted.status === 'parsed', JSON.stringify(drafted).slice(0, 400));
    strict_1.default.deepEqual(drafted.patch, built);
    // Calls are billed onto the same invoice; theirs is a change of its own.
    strict_1.default.ok(targets.timeCorrectionsOffers.some((o) => o.entityId === entity(time_billing_fixture_js_1.CALL)));
});
(0, node_test_1.default)('what a correction owes, to the cent, and once', () => {
    const at64 = { rate: '64', rounding: 'exact' };
    strict_1.default.equal((0, time_corrected_js_1.timeCents)([7200], at64), 12800n);
    strict_1.default.equal((0, time_corrected_js_1.timeCents)([5400], at64), 9600n);
    strict_1.default.equal((0, time_corrected_js_1.timeCents)([3300, 2100], at64), 9600n);
    // 1 h 5 min to the started quarter: 1.25 h; two entries are rounded apart.
    strict_1.default.equal((0, time_corrected_js_1.timeCents)([3900], { rate: '64', rounding: 'quarterHourUp' }), 8000n);
    strict_1.default.equal((0, time_corrected_js_1.timeCents)([60, 60], { rate: '64', rounding: 'quarterHourUp' }), 3200n);
    strict_1.default.equal((0, time_corrected_js_1.timeCents)([7200], {}), undefined);
    // [billed, given back by the button, credited by hand], oldest line first.
    const settle = (owed, ...lines) => {
        const { toBill, takes } = (0, time_corrected_js_1.settleTime)(owed, lines.map(([cents, back = 0n, other = 0n], at) => ({
            lineId: 'ABC'[at],
            cents,
            back,
            other,
        })));
        return [toBill, takes.map((one) => [one.lineId, one.cents])];
    };
    strict_1.default.deepEqual(settle(12800n, [12800n]), [0n, []]);
    strict_1.default.deepEqual(settle(9600n, [12800n]), [0n, [['A', 3200n]]]);
    strict_1.default.deepEqual(settle(9600n, [12800n, 3200n]), [0n, []]);
    // Given back 32.00, then 1:45 instead of 1:30: 16.00 more, once.
    strict_1.default.deepEqual(settle(11200n, [12800n, 3200n]), [1600n, []]);
    strict_1.default.deepEqual(settle(11200n, [12800n, 3200n], [1600n]), [0n, []]);
    // Then removed: 112.00, from each line no more than is left of it.
    strict_1.default.deepEqual(settle(0n, [12800n, 3200n], [1600n]), [
        0n,
        [
            ['B', 1600n],
            ['A', 9600n],
        ],
    ]);
    // 2:30 billed as 128.00 and 32.00. Without the first 128.00 is due again,
    // without the second 32.00.
    strict_1.default.deepEqual(settle(16000n, [3200n]), [12800n, []]);
    strict_1.default.deepEqual(settle(16000n, [12800n]), [3200n, []]);
    // 20.00 of goodwill lessens what goes back and is never billed again.
    strict_1.default.deepEqual(settle(9600n, [12800n, 0n, 2000n]), [
        0n,
        [['A', 1200n]],
    ]);
    strict_1.default.deepEqual(settle(12800n, [12800n, 0n, 2000n]), [0n, []]);
});
