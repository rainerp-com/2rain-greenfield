"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * WRITTEN-AT-APPLY-1, test (b), what is taken off or replaced: a removal must
 * take off what the declaration it names put there. While the whole chain was
 * made again, the declaration was simply passed over; from the stored release
 * only the removal itself is applied. Every kind with a removal or a later
 * revision that passes an earlier change over: made, taken off, made again,
 * in changes of their own and in one set.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const report_revision_js_1 = require("../../packages/customization/src/report-revision.js");
const booking_rule_fixture_js_1 = require("../helpers/booking-rule-fixture.js");
const change_kind_cases_js_1 = require("../helpers/change-kind-cases.js");
const stored_start_js_1 = require("../helpers/stored-start.js");
/** A set holds two changes at least; one alone is published as it is. */
const set = (...patches) => patches.length > 1
    ? { kind: 'changeSet', patches: [...patches] }
    : patches[0];
const note = (label) => ({
    kind: 'addField',
    entity: booking_rule_fixture_js_1.equipmentId,
    field: { type: 'text', label },
    screens: 'record',
});
function designOf(chain) {
    const made = (0, index_js_2.applyCustomizationPatches)(change_kind_cases_js_1.changeKindBase, (0, stored_start_js_1.recordedChanges)(chain));
    strict_1.default.ok(made.status === 'applied', JSON.stringify(made).slice(0, 600));
    return made.authored;
}
/** A chain, each change drafted on the design of the ones before it. */
function grown(start, ...drafts) {
    const chain = [...start];
    for (const draft of drafts)
        chain.push(draft(designOf(chain)));
    return (0, stored_start_js_1.recordedChanges)(chain);
}
const rules = (design) => (0, index_js_2.customizationTargets)(design).bookingRules;
const block = (draft) => (design) => (0, index_js_2.draftResourceBlock)(rules(design), draft);
const noBlock = block({
    kind: 'declareResourceBlock',
    resourceBlock: { action: 'retire', resourceEntity: booking_rule_fixture_js_1.equipmentId },
});
const eligible = (draft) => (design) => (0, index_js_2.draftResourceEligibility)(rules(design), draft);
const notEligible = eligible({
    kind: 'declareResourceEligibility',
    eligibility: { action: 'retire', holdOperationId: booking_rule_fixture_js_1.holdId },
});
const booked = (0, booking_rule_fixture_js_1.bookingRuleChain)(change_kind_cases_js_1.changeKindBase);
const units = {
    kind: 'addField',
    entity: booking_rule_fixture_js_1.equipmentId,
    field: { type: 'number', label: 'Units' },
};
const plan = (more) => (design) => set(...(0, booking_rules_js_1.draftResourcePlanChange)(rules(design), booking_rule_fixture_js_1.equipmentId, {
    capacityFieldId: booking_rule_fixture_js_1.equipmentId
        .replace(':entity.', ':field.')
        .concat('_units'),
    ...more,
}));
const noPlan = (design) => set(...(0, booking_rules_js_1.draftResourcePlanChange)(rules(design), booking_rule_fixture_js_1.equipmentId, undefined), note('Afterwards'));
/** A restriction for the role Office on an action, or taking it off again. */
const restricted = (kind, operationId) => () => ({
    kind,
    target: { kind: 'operation', id: operationId },
    roleKey: 'office',
});
const pairs = {
    'a status that stops bookings': () => grown(booked, block(booking_rule_fixture_js_1.bookingRuleDrafts.RB01), noBlock, block(booking_rule_fixture_js_1.bookingRuleDrafts.RB02), (design) => set(...(0, booking_rules_js_1.draftResourceStatusChange)(rules(design), booking_rule_fixture_js_1.equipmentId, {
        fieldId: booking_rule_fixture_js_1.statusId,
        values: [(0, booking_rule_fixture_js_1.statusValue)('held')],
    })), noBlock),
    'a status field made after the unit was booked': () => {
        const condition = {
            kind: 'addField',
            entity: booking_rule_fixture_js_1.equipmentId,
            field: {
                type: 'choice',
                label: 'Condition',
                options: ['Sound', 'Worn'],
                required: true,
            },
            screens: 'record',
        };
        const field = booking_rule_fixture_js_1.equipmentId.replace(':entity.', ':field.') + '_condition';
        const worn = block({
            kind: 'declareResourceBlock',
            resourceBlock: {
                action: 'declare',
                resourceEntity: booking_rule_fixture_js_1.equipmentId,
                fieldId: field,
                values: [field.replace(':field.', ':option.') + '_worn'],
            },
        });
        return grown([...booked, condition], worn, noBlock, block(booking_rule_fixture_js_1.bookingRuleDrafts.RB01), noBlock, worn);
    },
    'the stage of a lifecycle made after the unit was booked': () => {
        const stage = booking_rule_fixture_js_1.equipmentId.replace(':entity.', ':derived_state_field.machine.');
        const down = block({
            kind: 'declareResourceBlock',
            resourceBlock: {
                action: 'declare',
                resourceEntity: booking_rule_fixture_js_1.equipmentId,
                fieldId: stage,
                values: [booking_rule_fixture_js_1.equipmentId.replace(':entity.', ':state.') + '_repair'],
            },
        });
        return grown([
            ...booked,
            {
                kind: 'declareLifecycle',
                entity: booking_rule_fixture_js_1.equipmentId,
                initial: 'Yard',
                states: [{ label: 'Yard' }, { label: 'Repair' }],
                transitions: [
                    { label: 'Send to repair', from: 'Yard', to: 'Repair' },
                    { label: 'Bring back', from: 'Repair', to: 'Yard' },
                ],
            },
        ], down, noBlock, down);
    },
    'who may be booked for what': () => grown(booked, eligible(booking_rule_fixture_js_1.bookingRuleDrafts.RE01), notEligible, eligible(booking_rule_fixture_js_1.bookingRuleDrafts.RE02), block(booking_rule_fixture_js_1.bookingRuleDrafts.RB01), notEligible, noBlock),
    'a plan with overbooking, changed and taken off in sets': () => grown([...booked, units], plan({ overbook: true }), plan({
        overbook: true,
        calendar: { days: [1, 2, 3], from: '08:00', to: '17:00' },
    }), noPlan, plan({ overbook: true }), plan({}), noBlock),
    'a restriction on overbooking, and then a changed plan': () => grown([...booked, units], plan({ overbook: true }), restricted('narrowPermission', booking_rule_fixture_js_1.holdId + '_overbook'), plan({
        overbook: true,
        calendar: { days: [1, 2, 3], from: '08:00', to: '17:00' },
    })),
    'a plan beside a status and a condition': () => grown([...booked, units], eligible(booking_rule_fixture_js_1.bookingRuleDrafts.RE01), block(booking_rule_fixture_js_1.bookingRuleDrafts.RB01), plan({ overbook: true }), noPlan, notEligible, noBlock),
    'a reservable class': () => {
        const { change } = change_kind_cases_js_1.changeKindCases
            .declareBookingClass;
        const off = (design) => (0, index_js_2.draftBookingClass)((0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(design))
            .bookingClasses, {
            kind: 'declareBookingClass',
            bookingClass: { action: 'retire', classEntity: booking_rule_fixture_js_1.equipmentId },
        });
        const type = {
            kind: 'addRecordType',
            label: 'Equipment',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Status', type: 'choice', options: ['Ready', 'Held'] },
            ],
        };
        return grown([type, change], off, () => change, (design) => set(off(design), change, note('Afterwards')), off);
    },
};
for (const [name, chain] of Object.entries(pairs))
    (0, node_test_1.default)(`${name}: made, taken off and made again gives the same design from the stored release`, () => {
        (0, stored_start_js_1.assertSameBothWays)(name, change_kind_cases_js_1.changeKindBase, chain());
    });
(0, node_test_1.default)('the owner takes a plan off, and nobody can overbook any more', () => {
    const chain = grown([...booked, units], plan({ overbook: true }), noPlan);
    const before = designOf(chain.slice(0, -1));
    const after = (0, stored_start_js_1.appliedToStored)((0, index_js_1.normalizeApplicationPackage)(before), chain);
    strict_1.default.ok(after.status === 'applied', JSON.stringify(after).slice(0, 600));
    const operations = after.authored.operations;
    const overbook = operations.filter(({ booking }) => booking?.overbook);
    strict_1.default.equal(overbook.length, 1);
    strict_1.default.equal(overbook[0].lifecycle, 'retired', 'people go on overbooking after the plan was taken off');
    strict_1.default.ok(operations.every(({ booking }) => booking?.overbook ||
        !booking?.resourcePlan));
});
(0, node_test_1.default)('a removal that takes nothing off is refused in words, never done', () => {
    const chain = grown(booked, block(booking_rule_fixture_js_1.bookingRuleDrafts.RB01), noBlock);
    // The rule is not in the design the removal is given.
    const refused = (0, stored_start_js_1.appliedToStored)((0, index_js_1.normalizeApplicationPackage)(designOf(booked)), chain);
    strict_1.default.ok(refused.status === 'refused', 'a removal that took nothing off was done');
    strict_1.default.match(refused.message, /does not take it out/u);
});
(0, node_test_1.default)('a later revision of a view, a report or an arrangement stands in for the one before it', () => {
    const seen = [];
    for (const [kind, example] of Object.entries(change_kind_cases_js_1.changeKindCases)) {
        const change = example.change;
        // A paper and an arrangement are never passed over: each stands alone.
        if (!('revisionId' in change) ||
            kind === 'addDocumentTemplateRevision' ||
            kind === 'addLayoutRevision')
            continue;
        const next = (from, state) => ({
            ...from,
            revisionId: (0, node_crypto_1.randomUUID)(),
            ...('predecessorDigest' in from
                ? { predecessorDigest: (0, report_revision_js_1.predecessorOf)(from) }
                : { predecessor: from.revisionId }),
            ...('lifecycle' in from && { lifecycle: state }),
            ...('status' in from &&
                (from.status !== 'trial' || state === 'retired') && { status: state }),
        });
        const second = next(change, 'active');
        const third = next(second, 'retired');
        const chain = [...(example.prefix ?? []), change, second, third];
        const parsed = (0, stored_start_js_1.recordedChanges)(chain);
        const whole = (0, index_js_2.applyCustomizationPatches)(example.source ?? change_kind_cases_js_1.changeKindBase, parsed);
        strict_1.default.ok(whole.status === 'applied', `${kind}: ${JSON.stringify(whole).slice(0, 500)}`);
        (0, stored_start_js_1.assertSameBothWays)(kind, example.source ?? change_kind_cases_js_1.changeKindBase, parsed);
        seen.push(kind);
    }
    strict_1.default.ok(seen.length >= 10, seen.join());
});
// What stands on what is taken off (code review, point 1).
const own = (local) => 'northstar.app:' + local;
const typeId = own('entity.custom_equipment_type');
const orderId = own('entity.custom_rental_order');
const named = (label, fields = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Zone', type: 'text' },
        ...fields,
    ],
});
const classes = (design) => (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(design)).bookingClasses;
const classOff = (design) => (0, index_js_2.draftBookingClass)(classes(design), {
    kind: 'declareBookingClass',
    bookingClass: { action: 'retire', classEntity: typeId },
});
/** Units reserved by their type on an order that has stages. */
const reservedByType = () => grown([
    named('Equipment type'),
    named('Equipment', [
        {
            label: 'Status',
            type: 'choice',
            required: true,
            options: ['Ready', 'Down'],
        },
    ]),
    named('Rental order'),
    {
        kind: 'declareLifecycle',
        entity: orderId,
        initial: 'Quote',
        states: [{ label: 'Quote' }, { label: 'Reserved' }],
        transitions: [
            { label: 'Reserve', from: 'Quote', to: 'Reserved' },
            { label: 'Reopen', from: 'Reserved', to: 'Quote' },
        ],
    },
], (design) => (0, index_js_2.draftBookingClass)(classes(design), {
    kind: 'declareBookingClass',
    bookingClass: {
        action: 'declare',
        resource: { entityId: typeId },
        member: { entityId: booking_rule_fixture_js_1.equipmentId },
        owner: { entityId: orderId },
    },
}));
const stages = (design) => (0, index_js_2.customizationTargets)(design).bookingStates;
const reserved = (design) => stages(design).find(({ ownerEntity }) => ownerEntity === orderId).slotId;
const limit = (bookingStates) => (design) => (0, index_js_2.draftBookingStates)(stages(design), {
    kind: 'limitBookingStates',
    bookingStates: { ...bookingStates, slotId: reserved(design) },
})[0];
(0, node_test_1.default)('a restriction lifted and then the class taken off gives the same design both ways', () => {
    const chain = reservedByType();
    const { choices } = chain.at(-1);
    const { hold } = choices.operationIds;
    (0, stored_start_js_1.assertSameBothWays)('a restriction on a class', change_kind_cases_js_1.changeKindBase, grown(chain, restricted('narrowPermission', hold), restricted('unNarrowPermission', hold), classOff));
});
/** Each kind that can be taken off again: written on the class, taken off. */
const onTheClass = {
    declareResourceBlock: [
        block(booking_rule_fixture_js_1.bookingRuleDrafts.RB01),
        noBlock,
        /^The booking of Equipment type carries the rule that blocks Equipment\. Remove that rule first/u,
    ],
    limitBookingStates: [
        limit({ action: 'limit', states: ['Reserved'] }),
        limit({ action: 'open' }),
        /still stands on what this change takes off\. Take that off first\.$/u,
    ],
};
/** Kinds that can be taken off and never write on what another one made. */
const writesNothingOnAnother = [
    // Its own Hold only, and a class offers none (asked below).
    'declareResourceEligibility',
    'declareBookableResource',
    'declareBookingClass',
    'declareBookingSet',
];
(0, node_test_1.default)('every kind that can be taken off is asked what it writes on another, and what it drops whole', () => {
    const removable = [];
    const drops = [];
    for (const [kind, example] of Object.entries(change_kind_cases_js_1.changeKindCases)) {
        const change = example.change;
        const removal = {
            ...change,
            choices: null,
            // A set is taken off as the revision after the one it names.
            ...('predecessor' in change && { predecessor: change.setRevision }),
        };
        if (!change.choices || !index_js_2.CustomizationPatchSchema.safeParse(removal).success)
            continue;
        removable.push(kind);
        const chain = (0, stored_start_js_1.recordedChanges)([...(example.prefix ?? []), change, removal]);
        const from = example.source ?? change_kind_cases_js_1.changeKindBase;
        const [before, after] = [chain.slice(0, -1), chain].map((changes) => {
            const made = (0, index_js_2.applyCustomizationPatches)(from, changes);
            strict_1.default.ok(made.status === 'applied', `${kind}: ${JSON.stringify(made)}`);
            return new Set(made.authored.operations.map(({ operationId }) => operationId));
        });
        if ([...before].some((one) => !after.has(one)))
            drops.push(kind);
    }
    strict_1.default.deepEqual(removable.sort(), [...Object.keys(onTheClass), ...writesNothingOnAnother].sort());
    strict_1.default.deepEqual(rules(designOf(reservedByType())).eligibility, []);
    // Another kind that drops parts whole needs its own chain below.
    strict_1.default.deepEqual(drops, ['declareBookingClass']);
});
for (const [kind, [on, off, said]] of Object.entries(onTheClass))
    (0, node_test_1.default)(`a class is not taken off while a later change stands on it: ${kind}`, () => {
        const chain = grown(reservedByType(), on);
        const both = (last) => {
            const changes = (0, stored_start_js_1.recordedChanges)([...chain, last]);
            return [
                (0, stored_start_js_1.appliedToStored)((0, index_js_1.normalizeApplicationPackage)(designOf(chain)), changes),
                (0, index_js_2.applyCustomizationPatches)(change_kind_cases_js_1.changeKindBase, changes),
            ];
        };
        const [stored, whole] = both(classOff(designOf(chain)));
        strict_1.default.ok(stored.status === 'refused', 'the class was taken off with what stands on it');
        strict_1.default.match(stored.message, said);
        strict_1.default.equal(whole.status, 'refused');
        // That first and then the class: in two changes, and in one.
        const design = designOf(chain);
        (0, stored_start_js_1.assertSameBothWays)(kind, change_kind_cases_js_1.changeKindBase, grown(chain, off, classOff));
        (0, stored_start_js_1.assertSameBothWays)(kind, change_kind_cases_js_1.changeKindBase, grown(chain, () => set(off(design), classOff(design))));
    });
