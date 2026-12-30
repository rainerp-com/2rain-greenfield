"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * RESOURCE-ALLOCATION-1: `limitBookingStates` widened with `release`. The
 * member writes `releaseOutsideStates` on the role's Hold only and takes it
 * off when the limit is opened; a release-less limit keeps its bytes; the
 * compiler admits the rule only on a limited unit or pool Hold; a release
 * declaring it asks for the release reader; the screen form and the drafter
 * draft the same member. The move refusal is in
 * test/postgres/resource-allocation-part-*.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const html_js_1 = require("../../apps/web/src/html.js");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const refusal_sentences_js_1 = require("../../packages/runtime/src/refusal-sentences.js");
const booking_rule_fixture_js_1 = require("../helpers/booking-rule-fixture.js");
const booking_states_fixture_js_1 = require("../helpers/booking-states-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const NS = 'northstar.app';
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const base = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
const f = (0, booking_states_fixture_js_1.statesFixture)(base);
const STATE_FIELD = `${NS}:derived_state_field.machine.custom_visit`;
const releasing = (authored) => (0, index_js_2.draftBookingStates)((0, index_js_2.bookingStatesTargets)(authored), {
    kind: 'limitBookingStates',
    bookingStates: {
        action: 'limit',
        slotId: booking_states_fixture_js_1.SLOT,
        states: ['Contract'],
        release: true,
    },
});
const [releaseLimit] = releasing(f.typed);
const released = (0, booking_states_fixture_js_1.applied)(base, [...f.chain, releaseLimit]);
const limited = (0, booking_states_fixture_js_1.applied)(base, [...f.chain, f.limit]);
const op = (d, verb) => d.operations.find((o) => o.booking?.slotId === booking_states_fixture_js_1.SLOT &&
    o.booking.operation === verb);
const normalized = (d) => (0, index_js_1.normalizeApplicationPackage)(d);
(0, node_test_1.default)('release writes releaseOutsideStates on the Hold only; a limit without it keeps its bytes', () => {
    strict_1.default.deepEqual(releaseLimit.choices, {
        stateField: STATE_FIELD,
        states: [(0, booking_states_fixture_js_1.STATE)('contract')],
        release: true,
    });
    strict_1.default.equal(op(released, 'hold').booking.releaseOutsideStates, true);
    for (const verb of ['confirm', 'cancel', 'changeInterval'])
        strict_1.default.equal(op(released, verb).booking.releaseOutsideStates, undefined, verb);
    // The existing limit's revision is the digest of the same two fields.
    strict_1.default.equal(f.limit.revision, (0, index_js_2.bookingStatesRevision)(booking_states_fixture_js_1.SLOT, {
        stateField: STATE_FIELD,
        states: [(0, booking_states_fixture_js_1.STATE)('contract')],
    }));
    strict_1.default.notEqual(releaseLimit.revision, f.limit.revision);
    strict_1.default.equal(op(limited, 'hold').booking.releaseOutsideStates, undefined);
});
(0, node_test_1.default)('opening a releasing limit takes the rule off; the bytes equal those before any limit', () => {
    const [open] = (0, booking_states_fixture_js_1.openAgain)(released);
    strict_1.default.equal(open.revision, releaseLimit.revision);
    const reopened = (0, booking_states_fixture_js_1.applied)(base, [...f.chain, releaseLimit, open]);
    strict_1.default.equal(op(reopened, 'hold').booking.releaseOutsideStates, undefined);
    strict_1.default.deepEqual(normalized(reopened).operations, normalized(f.typed).operations);
});
(0, node_test_1.default)('the compiler admits the rule only on a limited Hold', () => {
    strict_1.default.equal((0, index_js_1.bookingDeclarationProblem)(normalized(released)), undefined);
    // On Confirm: refused by name.
    const onConfirm = structuredClone(released);
    op(onConfirm, 'confirm').booking.releaseOutsideStates = true;
    strict_1.default.equal((0, index_js_1.bookingDeclarationProblem)(normalized(onConfirm)), String(op(released, 'confirm').operationId));
    // Without a state limit it names no states to leave: refused.
    const unlimited = structuredClone(f.typed);
    op(unlimited, 'hold').booking.releaseOutsideStates = true;
    strict_1.default.equal((0, index_js_1.bookingDeclarationProblem)(normalized(unlimited)), String(op(f.typed, 'hold').operationId));
});
(0, node_test_1.default)('the guard is read from the catalog; the release asks for the release reader', () => {
    strict_1.default.deepEqual((0, index_js_1.bookingReleaseGuards)(normalized(released), `${NS}:entity.custom_visit`), [
        {
            slotId: booking_states_fixture_js_1.SLOT,
            holdOperationId: String(op(released, 'hold').operationId),
            stateFieldId: STATE_FIELD,
            states: [(0, booking_states_fixture_js_1.STATE)('contract')],
        },
    ]);
    strict_1.default.deepEqual((0, index_js_1.bookingReleaseGuards)(normalized(limited), `${NS}:entity.custom_visit`), []);
    strict_1.default.deepEqual((0, index_js_1.bookingReleaseGuards)(normalized(released), `${NS}:entity.custom_other`), []);
    strict_1.default.deepEqual((0, document_posting_engines_js_1.postingOperationReaderFloors)(normalized(limited)), [
        index_js_1.BOOKING_STATE_LIMIT_OPERATION_READER,
    ]);
    // The floor is the highest rung declared: the release reader.
    strict_1.default.deepEqual((0, document_posting_engines_js_1.postingOperationReaderFloors)(normalized(released)), [
        index_js_1.BOOKING_RELEASE_OPERATION_READER,
    ]);
});
(0, node_test_1.default)('the sentences say the record cannot leave while the booking is live', () => {
    const t = (0, index_js_2.bookingStatesTargets)(released).find((x) => x.slotId === booking_states_fixture_js_1.SLOT);
    strict_1.default.equal(t.releases, true);
    strict_1.default.equal(t.canRelease, true);
    strict_1.default.match((0, index_js_2.bookingStatesSentence)(t), /The Visit cannot leave Contract while the booking is held, confirmed or in use\./u);
    const lines = (0, index_js_2.bookingStatesChangeSentences)(f.typed, released);
    strict_1.default.ok(lines.some((l) => /cannot move to another state while its Equipment booking/u.test(l)), lines.join('\n'));
    // Adding release to an existing limit is a change the preview names.
    strict_1.default.ok((0, index_js_2.bookingStatesChangeSentences)(limited, released).length > 0);
});
(0, node_test_1.default)('a releasing limit compiles through the sandbox', async () => {
    const compiled = (0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'));
    const result = await (0, index_js_2.compileInSandbox)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application'),
        base,
        chain: [...f.chain, releaseLimit],
        tip: (0, index_js_2.serializeRelease)((0, composed_application_runtime_js_1.parseCompiledApplication)(compiled).application),
    });
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result).slice(0, 1500));
});
(0, node_test_1.default)('the form and the drafter change only the release box on an existing limit (open and limit in one change)', () => {
    // The screen form passes no history; the opening is drafted from the
    // current limit's choices, so ticking or clearing the box alone applies.
    for (const [from, chain, release] of [
        [limited, [...f.chain, f.limit], true],
        [released, [...f.chain, releaseLimit], false],
    ]) {
        const members = (0, index_js_2.draftBookingStates)((0, index_js_2.bookingStatesTargets)(from), {
            kind: 'limitBookingStates',
            bookingStates: {
                action: 'limit',
                slotId: booking_states_fixture_js_1.SLOT,
                states: ['Contract'],
                release,
            },
        });
        strict_1.default.equal(members.length, 2);
        strict_1.default.equal(members[0].choices, null);
        const after = (0, booking_states_fixture_js_1.applied)(base, [...chain, ...members]);
        strict_1.default.equal(op(after, 'hold').booking.releaseOutsideStates, release ? true : undefined);
        const t = (0, index_js_2.bookingStatesTargets)(after).find((x) => x.slotId === booking_states_fixture_js_1.SLOT);
        strict_1.default.equal(t.releases, release);
        strict_1.default.deepEqual(t.current, [(0, booking_states_fixture_js_1.STATE)('contract')]);
    }
});
(0, node_test_1.default)('the approver is told every writer is covered, archive is refused, and rows already outside keep their booking', () => {
    const lines = (0, index_js_2.bookingStatesChangeSentences)(f.typed, released).join('\n');
    strict_1.default.match(lines, /whatever moves it \(a person, stock, posting, settlement or delivery\), and cannot be archived then/u);
    strict_1.default.match(lines, /A Visit already outside Contract with such a booking keeps it until it is cancelled or returned, and until then can move only back into Contract\./u);
    const t = (0, index_js_2.bookingStatesTargets)(released).find((x) => x.slotId === booking_states_fixture_js_1.SLOT);
    strict_1.default.match((0, index_js_2.bookingStatesSentence)(t), /It cannot be archived then either; one already outside them keeps its booking until it is cancelled or returned\./u);
});
// RESOURCE-ALLOCATION-1 (review fix): a named resource's plan through
// declareResourceBlock (widened): working calendar, days off, capacity and
// overbooking. The booking writer's enforcement is in
// test/postgres/resource-allocation-part-*.test.ts.
const EQUIPMENT = `${NS}:entity.custom_equipment`;
const planChain = [
    ...f.chain,
    {
        kind: 'addField',
        entity: EQUIPMENT,
        field: { label: 'Units', type: 'number' },
    },
    {
        kind: 'addRecordType',
        label: 'Equipment leave',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text' },
            { label: 'From', type: 'date' },
            { label: 'To', type: 'date' },
        ],
    },
    {
        kind: 'addLink',
        entity: `${NS}:entity.custom_equipment_leave`,
        label: 'Equipment',
        target: EQUIPMENT,
    },
];
const planBase = (0, booking_states_fixture_js_1.applied)(base, planChain);
const planOffers = (0, index_js_2.customizationTargets)(planBase).bookingRules;
const equipmentOffer = planOffers.blocks.find((b) => b.resourceEntity === EQUIPMENT);
const source = equipmentOffer.timeOffSources[0];
const fullPlan = {
    calendar: { days: [1, 2, 3, 4, 5], from: '08:00', to: '17:00' },
    timeOff: {
        entityId: source.entityId,
        relationId: source.relationId,
        fromFieldId: source.dates.find((d) => d.label === 'From').fieldId,
        toFieldId: source.dates.find((d) => d.label === 'To').fieldId,
    },
    capacityFieldId: equipmentOffer.capacityFields[0].fieldId,
    overbook: true,
};
const planMember = (0, index_js_2.draftResourceBlock)(planOffers, {
    kind: 'declareResourceBlock',
    resourceBlock: {
        action: 'declare',
        resourceEntity: EQUIPMENT,
        plan: fullPlan,
    },
});
const planned = (0, booking_states_fixture_js_1.applied)(base, [...planChain, planMember]);
(0, node_test_1.default)('the plan is offered for a named resource: a whole-number capacity field and a days-off record type with two dates', () => {
    strict_1.default.equal(equipmentOffer.canPlan, true);
    strict_1.default.deepEqual(equipmentOffer.capacityFields.map((x) => x.label), ['Units']);
    strict_1.default.equal(source.label, 'Equipment leave');
    strict_1.default.deepEqual(source.dates.map((d) => d.label), ['From', 'To']);
});
(0, node_test_1.default)('the plan rides every unit Hold of the resource; overbooking mints an Overbook action under its own permission that no role lists', () => {
    const hold = op(planned, 'hold');
    strict_1.default.deepEqual(hold.booking.resourcePlan, fullPlan);
    for (const verb of ['confirm', 'cancel', 'changeInterval'])
        strict_1.default.equal(op(planned, verb).booking.resourcePlan, undefined);
    const overbook = planned.operations.find((o) => o.operationId === `${String(hold.operationId)}_overbook`);
    strict_1.default.equal(overbook.booking.overbook, true);
    strict_1.default.equal(overbook.booking.operation, 'hold');
    strict_1.default.equal(overbook.confirmation, 'humanRequired');
    strict_1.default.equal(overbook.label, 'Overbook Equipment');
    const permissionId = overbook.permission.targetId;
    strict_1.default.notEqual(permissionId, hold.permission.targetId);
    strict_1.default.ok(planned.permissions.some((x) => x.permissionId === permissionId));
    // Granted to no role: no listed staff role names it ("all" is the owner's
    // every-permission role by definition).
    for (const role of planned.staffRoles)
        if (Array.isArray(role.applicationPermissions))
            strict_1.default.ok(!role.applicationPermissions.includes(permissionId));
    strict_1.default.equal((0, index_js_1.bookingDeclarationProblem)(normalized(planned)), undefined);
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(normalized(planned)).includes(index_js_1.BOOKING_PLAN_OPERATION_READER));
});
(0, node_test_1.default)('the compiler admits a plan only on a unit Hold, and an Overbook only with a capacity', () => {
    const onConfirm = structuredClone(planned);
    op(onConfirm, 'confirm').booking.resourcePlan = {
        capacityFieldId: fullPlan.capacityFieldId,
    };
    strict_1.default.equal((0, index_js_1.bookingDeclarationProblem)(normalized(onConfirm)), String(op(planned, 'confirm').operationId));
    const noCapacity = structuredClone(planned);
    const twin = noCapacity.operations.find((o) => o.booking?.overbook === true);
    twin.booking.resourcePlan = { calendar: fullPlan.calendar };
    strict_1.default.equal((0, index_js_1.bookingDeclarationProblem)(normalized(noCapacity)), String(twin.operationId));
});
(0, node_test_1.default)('the drafter refuses a plan the resource cannot use, in plain words', () => {
    strict_1.default.throws(() => (0, index_js_2.draftResourceBlock)(planOffers, {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: EQUIPMENT,
            plan: { overbook: true, calendar: fullPlan.calendar },
        },
    }), /overbooking needs a capacity/u);
    strict_1.default.throws(() => (0, index_js_2.draftResourceBlock)(planOffers, {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: EQUIPMENT,
            plan: { capacityFieldId: `${NS}:field.custom_equipment_name` },
        },
    }), /cannot use that plan/u);
    strict_1.default.throws(() => (0, index_js_2.draftResourceBlock)(planOffers, {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: EQUIPMENT,
            plan: { calendar: { days: [5, 1], from: '08:00', to: '17:00' } },
        },
    }), /each working day once/u);
    // Retire and declare again in one change: the plan can be changed.
    const retired = (0, index_js_2.draftResourceBlock)((0, index_js_2.customizationTargets)(planned).bookingRules, {
        kind: 'declareResourceBlock',
        resourceBlock: { action: 'retire', resourceEntity: EQUIPMENT },
    });
    const again = (0, booking_states_fixture_js_1.applied)(base, [...planChain, planMember, retired]);
    strict_1.default.equal(op(again, 'hold').booking.resourcePlan, undefined);
});
(0, node_test_1.default)('the AI drafter is shown the same plan choices', () => {
    const prompt = (0, index_js_2.draftingSystemPrompt)((0, index_js_2.customizationTargets)(planBase));
    strict_1.default.match(prompt, /"capacityFields":\[\{"fieldId":"[^"]+","label":"Units"\}\]/u);
    strict_1.default.match(prompt, /"timeOffSources":\[\{"entityId":"[^"]+custom_equipment_leave"/u);
});
(0, node_test_1.default)('a planned release compiles through the sandbox', async () => {
    const compiled = (0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'));
    const result = await (0, index_js_2.compileInSandbox)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application'),
        base,
        chain: [...planChain, planMember],
        tip: (0, index_js_2.serializeRelease)((0, composed_application_runtime_js_1.parseCompiledApplication)(compiled).application),
    });
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result).slice(0, 1500));
});
// RESOURCE-ALLOCATION-1 (review findings): the approver's sentences for a
// plan, its removal retiring the Overbook action, the form keeping a status
// block, and the refusal sentences of the plan's codes.
const sentences = (from, to) => (0, render_js_1.resourcePlanChangeSentences)(from, to);
const retirePlan = (from) => (0, index_js_2.draftResourceBlock)((0, index_js_2.customizationTargets)(from).bookingRules, {
    kind: 'declareResourceBlock',
    resourceBlock: { action: 'retire', resourceEntity: EQUIPMENT },
});
const twinOf = (d) => d.operations.find((o) => o.operationId === `${String(op(d, 'hold').operationId)}_overbook`);
(0, node_test_1.default)('the approver reads each part of an added plan in plain words, with labels', () => {
    const lines = sentences(planBase, planned);
    strict_1.default.deepEqual(lines, [
        'Sets when Equipment is available:',
        'Equipment can be booked Monday to Friday, 08:00 to 17:00 (business time zone); a booking that crosses closing time is refused.',
        'Days off are kept in “Equipment leave”: from “From” to “To”, whole days; a booking on a day off is refused.',
        'Up to the number in “Units” at once (blank means one).',
        'Adds the action Overbook Equipment under its own permission, Overbook Equipment. No role holds it, not even roles with every permission, until it is granted by name.',
        'Bookings already made keep their times; a booking changed or confirmed later is checked against the new plan.',
    ]);
    strict_1.default.ok(lines.every((l) => !l.includes('northstar.')));
    // Each part alone.
    for (const [part, expected] of [
        [
            { calendar: { days: [6, 7], from: '10:00', to: '24:00' } },
            /^Equipment can be booked Saturday and Sunday, 10:00 to midnight \(business time zone\)/u,
        ],
        [
            { calendar: { days: [1, 3, 5], from: '08:00', to: '12:00' } },
            /^Equipment can be booked Monday, Wednesday and Friday, 08:00 to 12:00/u,
        ],
        [
            { timeOff: fullPlan.timeOff },
            /^Days off are kept in “Equipment leave”: from “From” to “To”, whole days; a booking on a day off is refused\.$/u,
        ],
        [
            { capacityFieldId: fullPlan.capacityFieldId },
            /^Up to the number in “Units” at once \(blank means one\)\.$/u,
        ],
    ]) {
        const member = (0, index_js_2.draftResourceBlock)(planOffers, {
            kind: 'declareResourceBlock',
            resourceBlock: {
                action: 'declare',
                resourceEntity: EQUIPMENT,
                plan: part,
            },
        });
        const said = sentences(planBase, (0, booking_states_fixture_js_1.applied)(base, [...planChain, member]));
        strict_1.default.equal(said[0], 'Sets when Equipment is available:');
        strict_1.default.match(said[1], expected);
        strict_1.default.equal(said.length, 3, said.join('\n'));
        strict_1.default.ok(!said.some((l) => l.includes('Overbook')));
    }
});
(0, node_test_1.default)('a removed plan is said gone, its Overbook action retired (operation retired, never dropped)', () => {
    const again = (0, booking_states_fixture_js_1.applied)(base, [...planChain, planMember, retirePlan(planned)]);
    strict_1.default.deepEqual(sentences(planned, again), [
        'The working hours, days off and capacity of Equipment no longer apply. Equipment takes one booking at a time again.',
        'Retires the action Overbook Equipment; its permission, Overbook Equipment, no longer allows anything.',
        'Bookings already made keep their times.',
    ]);
    for (const verb of ['hold', 'confirm'])
        strict_1.default.equal(op(again, verb).booking.resourcePlan, undefined);
    const twin = twinOf(again);
    strict_1.default.equal(twin.lifecycle, 'retired');
    strict_1.default.equal(twin.booking.overbook, true);
    // The permission stays (a retired booking operation names an active owner
    // edit permission), granted to no role.
    const permissionId = twin.permission.targetId;
    strict_1.default.ok(again.permissions.some((x) => x.permissionId === permissionId));
    for (const role of again.staffRoles)
        if (Array.isArray(role.applicationPermissions))
            strict_1.default.ok(!role.applicationPermissions.includes(permissionId));
    strict_1.default.equal((0, index_js_1.bookingDeclarationProblem)(normalized(again)), undefined);
    // Declared again with overbooking: the same action comes back active.
    const back = (0, index_js_2.draftResourceBlock)((0, index_js_2.customizationTargets)(again).bookingRules, {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: EQUIPMENT,
            plan: fullPlan,
        },
    });
    const revived = (0, booking_states_fixture_js_1.applied)(base, [
        ...planChain,
        planMember,
        retirePlan(planned),
        back,
    ]);
    strict_1.default.notEqual(twinOf(revived).lifecycle, 'retired');
    strict_1.default.deepEqual(op(revived, 'hold').booking.resourcePlan, fullPlan);
    strict_1.default.equal(revived.operations.filter((o) => String(o.operationId).endsWith('_overbook')).length, 1);
    strict_1.default.equal((0, index_js_1.bookingDeclarationProblem)(normalized(revived)), undefined);
});
(0, node_test_1.default)('a changed plan says the new plan, what no longer applies, and the retired Overbook', () => {
    const next = {
        calendar: { days: [1, 2, 3, 4, 5, 6, 7], from: '06:00', to: '22:00' },
    };
    const members = (0, booking_rules_js_1.draftResourcePlanChange)((0, index_js_2.customizationTargets)(planned).bookingRules, EQUIPMENT, next);
    strict_1.default.equal(members.length, 2);
    strict_1.default.equal(members[0].choices, null);
    const changed = (0, booking_states_fixture_js_1.applied)(base, [...planChain, planMember, ...members]);
    strict_1.default.deepEqual(op(changed, 'hold').booking.resourcePlan, next);
    strict_1.default.equal(twinOf(changed).lifecycle, 'retired');
    strict_1.default.deepEqual(sentences(planned, changed), [
        'Changes when Equipment is available:',
        'Equipment can be booked every day, 06:00 to 22:00 (business time zone); a booking that crosses closing time is refused.',
        'The days off of Equipment no longer apply.',
        'Equipment takes one booking at a time again.',
        'Retires the action Overbook Equipment; its permission, Overbook Equipment, no longer allows anything.',
        'Bookings already made keep their times; a booking changed or confirmed later is checked against the new plan.',
    ]);
});
// A status block on the resource (Status is Down) declared before the plan.
const statusBlock = (0, index_js_2.draftResourceBlock)(planOffers, {
    kind: 'declareResourceBlock',
    resourceBlock: {
        action: 'declare',
        resourceEntity: EQUIPMENT,
        fieldId: booking_rule_fixture_js_1.statusId,
        values: [(0, booking_rule_fixture_js_1.statusValue)('down')],
    },
});
const blocked = (0, booking_states_fixture_js_1.applied)(base, [...planChain, statusBlock]);
const STATUS = { fieldId: booking_rule_fixture_js_1.statusId, values: [(0, booking_rule_fixture_js_1.statusValue)('down')] };
/** The resource's status block (on the operation anchoring it) and its plan. */
const blockedHold = (d) => ({
    resourceBlocks: d.operations
        .map((o) => o.booking)
        .find((b) => b?.resourceEntity === EQUIPMENT && b.resourceBlocks)
        ?.resourceBlocks,
    resourcePlan: op(d, 'hold').booking.resourcePlan,
});
(0, node_test_1.default)('the plan form keeps a status block: a plan is added beside it, and taking the plan off keeps it', () => {
    const add = (0, booking_rules_js_1.draftResourcePlanChange)((0, index_js_2.customizationTargets)(blocked).bookingRules, EQUIPMENT, fullPlan);
    strict_1.default.equal(add.length, 2);
    const withPlan = (0, booking_states_fixture_js_1.applied)(base, [...planChain, statusBlock, ...add]);
    strict_1.default.deepEqual(blockedHold(blocked).resourceBlocks, STATUS);
    strict_1.default.deepEqual(blockedHold(withPlan).resourceBlocks, STATUS);
    strict_1.default.deepEqual(blockedHold(withPlan).resourcePlan, fullPlan);
    strict_1.default.notEqual(twinOf(withPlan).lifecycle, 'retired');
    const current = (0, index_js_2.customizationTargets)(withPlan).bookingRules.blocks.find((b) => b.resourceEntity === EQUIPMENT).current;
    strict_1.default.deepEqual(current.predicate, STATUS);
    const off = (0, booking_rules_js_1.draftResourcePlanChange)((0, index_js_2.customizationTargets)(withPlan).bookingRules, EQUIPMENT, undefined);
    strict_1.default.equal(off.length, 2);
    strict_1.default.equal(off[1].choices.plan, undefined);
    const without = (0, booking_states_fixture_js_1.applied)(base, [...planChain, statusBlock, ...add, ...off]);
    strict_1.default.deepEqual(blockedHold(without).resourceBlocks, STATUS);
    strict_1.default.equal(blockedHold(without).resourcePlan, undefined);
    strict_1.default.equal(twinOf(without).lifecycle, 'retired');
    strict_1.default.equal((0, index_js_1.bookingDeclarationProblem)(normalized(without)), undefined);
    // The status block is unchanged, so the approver reads only the plan.
    const lines = (0, render_js_1.resourcePlanChangeSentences)(withPlan, without);
    strict_1.default.match(lines[0], /^The working hours, days off and capacity of Equipment no longer apply\./u);
    // A plan alone: taking it off retires the rule.
    const alone = (0, booking_rules_js_1.draftResourcePlanChange)((0, index_js_2.customizationTargets)(planned).bookingRules, EQUIPMENT, undefined);
    strict_1.default.equal(alone.length, 1);
    strict_1.default.equal(alone[0].choices, null);
});
/** A screen service that records what the plan form drafts. */
function planScreen(authored, drafted) {
    const service = {
        draft: (input) => {
            drafted.push(input);
            return Promise.resolve({
                canonicalDiffDigest: 'c'.repeat(64),
                patchId: '11111111-1111-4111-8111-111111111111',
                releaseId: 'r',
                releaseRoot: 'b'.repeat(64),
                renderedDigest: 'd'.repeat(64),
                renderedDiff: 'drafted',
                revisionId: 'v',
                reused: false,
                status: 'drafted',
            });
        },
        status: () => Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 1,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            patches: [],
        }),
        targets: () => Promise.resolve((0, index_js_2.customizationTargets)(authored)),
    };
    return {
        overview: () => (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', null),
        submit: (form) => (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
            action: 'draft',
            kind: 'declareResourceBlock',
            resourceEntity: EQUIPMENT,
            ...form,
        }),
    };
}
const formOf = (html) => {
    const start = html.indexOf(`data-resource-plan="${EQUIPMENT}"`);
    strict_1.default.ok(start > 0, 'the plan form is shown');
    return html.slice(start, html.indexOf('</form>', start));
};
const htmlOf = async (response) => {
    const r = (await response);
    return String(r.body ?? r.html ?? JSON.stringify(r));
};
(0, node_test_1.default)('the form says the current plan in the same sentences, fills it in and states the one-day and hand-over limits', async () => {
    const empty = formOf(await htmlOf(planScreen(planBase, []).overview()));
    for (const note of customize_screen_js_1.RESOURCE_PLAN_FORM_NOTES)
        strict_1.default.ok(empty.includes((0, html_js_1.escapeHtml)(note)), note);
    strict_1.default.match(empty, /not even roles with every permission, until you grant it by name/u);
    const form = formOf(await htmlOf(planScreen(planned, []).overview()));
    strict_1.default.ok(form.includes('Equipment can be booked Monday to Friday, 08:00 to 17:00 (business time zone); a booking that crosses closing time is refused.'));
    strict_1.default.ok(form.includes('Up to the number in “Units” at once (blank means one).'));
    strict_1.default.match(form, /name="day:1" checked/u);
    strict_1.default.doesNotMatch(form, /name="day:6" checked/u);
    strict_1.default.match(form, /name="from" value="08:00"/u);
    strict_1.default.match(form, /name="overbook" checked/u);
});
(0, node_test_1.default)('the form drafts a plan beside a status block, and its take-off keeps the block', async () => {
    const drafted = [];
    const s = planScreen(blocked, drafted);
    await s.submit({
        planAction: 'declare',
        'day:1': 'on',
        from: '08:00',
        to: '17:00',
        capacityFieldId: fullPlan.capacityFieldId,
    });
    const change = drafted.pop();
    strict_1.default.equal(change.kind, 'changeSet');
    strict_1.default.equal(change.patches[0].choices, null);
    const choices = change.patches[1].choices;
    strict_1.default.deepEqual(choices.predicate, STATUS);
    strict_1.default.deepEqual(choices.plan, {
        calendar: { days: [1], from: '08:00', to: '17:00' },
        capacityFieldId: fullPlan.capacityFieldId,
    });
    const withPlan = (0, booking_states_fixture_js_1.applied)(base, [
        ...planChain,
        statusBlock,
        ...change.patches,
    ]);
    const t = planScreen(withPlan, drafted);
    await t.submit({ planAction: 'retire' });
    const off = drafted.pop();
    strict_1.default.equal(off.kind, 'changeSet');
    strict_1.default.deepEqual(off.patches[1].choices.predicate, STATUS);
    strict_1.default.equal(off.patches[1].choices.plan, undefined);
});
(0, node_test_1.default)('the plan refusals have plain sentences', () => {
    const words = {
        unit: 'U-7',
        owner: 'Rental order',
        role: 'Equipment',
        zone: 'Europe/Berlin',
        pinnedDeadline: null,
        verb: 'hold',
    };
    const said = (code) => (0, refusal_sentences_js_1.bookingRefusal)(code, 'hold', words, 0);
    strict_1.default.deepEqual(said('booking.invalidResourceTimeOff'), {
        sentence: 'A day off of this resource ends before it starts; correct its dates.',
        returnsToEntry: false,
    });
    strict_1.default.match(said('booking.outsideWorkingCalendar').sentence, /^U-7 can be booked only inside its working hours, within one day/u);
    strict_1.default.equal(said('booking.outsideWorkingCalendar').returnsToEntry, true);
    strict_1.default.match(said('booking.resourceTimeOff').sentence, /^U-7 has a day off during these hours\./u);
    strict_1.default.equal(said('booking.resourceTimeOff').returnsToEntry, true);
    strict_1.default.match(said('booking.invalidResourcePlan').sentence, /working hours, days off or capacity set for U-7/u);
});
(0, node_test_1.default)('a plan added then taken off compiles through the sandbox; the approver reads the sentences, never IDs', async () => {
    const compiled = (0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'));
    const result = await (0, index_js_2.compileInSandbox)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application'),
        base,
        chain: [...planChain, planMember, retirePlan(planned)],
        tip: (0, index_js_2.serializeRelease)((0, composed_application_runtime_js_1.parseCompiledApplication)(compiled).application),
    });
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result).slice(0, 1500));
    if (result.status !== 'compiled')
        return;
    const [added, removed] = result.steps.slice(-2).map((s) => s.rendered.lines);
    strict_1.default.ok(added.includes('Sets when Equipment is available:'));
    strict_1.default.ok(added.includes('Adds the action Overbook Equipment under its own permission, Overbook Equipment. No role holds it, not even roles with every permission, until it is granted by name.'));
    strict_1.default.ok(removed.includes('Retires the action Overbook Equipment; its permission, Overbook Equipment, no longer allows anything.'));
    for (const line of [...added, ...removed])
        strict_1.default.doesNotMatch(line, /northstar\./u, line);
});
(0, node_test_1.default)('the role catalog mirror leaves an Overbook permission out of "all" and keeps it for a role that names it (ruling 3)', async () => {
    const { staffRoleGrants } = await import('../../packages/customization/src/learn-guide.js');
    const permission = (local) => ({
        kind: 'permissionDefinition',
        permissionId: `tenant.t1:permission.${local}`,
        resource: { targetId: 'tenant.t1:entity.vehicle' },
        lifecycle: 'active',
    });
    const definition = {
        permissions: [permission('hold'), permission('hold_overbook')],
        operations: [
            {
                operationId: 'tenant.t1:operation.hold',
                permission: { targetId: 'tenant.t1:permission.hold' },
                booking: { operation: 'hold' },
            },
            {
                operationId: 'tenant.t1:operation.hold_overbook',
                permission: { targetId: 'tenant.t1:permission.hold_overbook' },
                booking: { operation: 'hold', overbook: true },
            },
        ],
        staffRoles: [
            { roleKey: 'admin', label: 'Admin', applicationPermissions: 'all' },
            {
                roleKey: 'dispatch',
                label: 'Dispatch',
                applicationPermissions: ['tenant.t1:permission.hold_overbook'],
            },
        ],
    };
    const release = {
        normalizedDefinitionBytes: new TextEncoder().encode(JSON.stringify(definition)),
    };
    const held = (key) => staffRoleGrants(release, key).grants.map(([p]) => p);
    strict_1.default.ok(held('admin').includes('tenant.t1:permission.hold'));
    strict_1.default.equal(held('admin').includes('tenant.t1:permission.hold_overbook'), false, 'a role with every permission holds Overbook without being granted it by name');
    strict_1.default.ok(held('dispatch').includes('tenant.t1:permission.hold_overbook'));
});
