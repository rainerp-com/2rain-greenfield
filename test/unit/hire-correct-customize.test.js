"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * HIRE-CORRECT-1: `addBookingSlotTasks` with `dates` lets the dates of a live
 * booking be changed from the record that carries it. The form, the assistant
 * and the approver's text share one catalog and one sentence.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const node_test_1 = require("node:test");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const booking_binding_schema_js_1 = require("../../packages/canonical-model/src/booking-binding-schema.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const change_member_js_1 = require("../../packages/customization/src/change-member.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const booked_record_draft_js_1 = require("../../packages/customization/src/booked-record-draft.js");
const patch_js_1 = require("../../packages/customization/src/patch.js");
const staff_design_screen_js_1 = require("../../apps/web/src/staff-design-screen.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const NS = 'northstar.app';
const company = (0, three_in_one_setup_js_1.composeThreeInOne)();
const plain = company.authored;
const SLOT = `${NS}:slot.${three_in_one_setup_js_1.TYPES.rental}_unit`;
const [STARTS, ENDS] = ['starts_at', 'ends_at'].map((name) => `${NS}:field.${three_in_one_setup_js_1.TYPES.rental}_${name}`);
const allow = (follow = true) => (0, index_js_2.draftSlotDates)((0, index_js_2.slotDatesTargets)(plain), {
    action: 'allowDates',
    slotId: SLOT,
    ...(follow && { start: STARTS, end: ENDS }),
});
const attempt = (...more) => (0, index_js_2.applyCustomizationPatches)(company.base, [...company.changes.map((change) => change.patch), ...more], undefined, true);
const apply = (...more) => {
    const result = attempt(...more);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 500));
    return result.authored;
};
const pageActions = (app) => app.surfaces.find((s) => s.surfaceId === `${NS}:surface.${three_in_one_setup_js_1.TYPES.rental}_detail`).composition.actions;
const same = (a, b, but = []) => {
    for (const key of Object.keys(b))
        if (!but.includes(key))
            strict_1.default.deepEqual(a[key], b[key], key);
};
const minimum = (app) => {
    // The button that corrects the hours asks for a reader of its own; what is
    // asked here is the one of the Task beside it.
    const surfaces = app.surfaces.map(({ popupActions, ...rest }) => {
        void popupActions;
        return rest;
    });
    const authored = { ...app, surfaces, package: company.base.package };
    const release = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    return [...JSON.stringify(release).matchAll(/"minimumVersion":(\d+)/gu)].map((m) => Number(m[1]));
};
(0, node_test_1.test)('one button, and nothing else of the design changes; taken off, the design is byte for byte the one before', () => {
    const before = apply();
    const on = apply(allow());
    const added = pageActions(on).filter((a) => !pageActions(before).some((b) => b.actionId === a.actionId));
    strict_1.default.deepEqual(added.map((a) => a.actionId), [(0, index_js_2.slotDatesTaskId)(SLOT)]);
    strict_1.default.deepEqual(added[0].inputs[0].periodOf, {
        slotId: SLOT,
        record: { start: STARTS, end: ENDS },
    });
    // No operation and no right is made: Change hours has been there all along.
    same(on, before, ['surfaces']);
    const stop = (0, index_js_2.draftSlotDates)((0, index_js_2.slotDatesTargets)(on), {
        action: 'stopDates',
        slotId: SLOT,
    });
    strict_1.default.equal(JSON.stringify(apply(allow(), stop)), JSON.stringify(before), 'taking it off leaves something behind');
});
(0, node_test_1.test)('a program that would move the booking and leave the record may not read it; a design without the button asks for no newer one', () => {
    strict_1.default.ok(booking_binding_schema_js_1.BOOKING_CHANGES_SURFACE_READER <= reader_rungs_js_1.SURFACE_READER_MAXIMUM);
    const [without, withIt] = [minimum(apply()), minimum(apply(allow()))];
    strict_1.default.ok(withIt.includes(booking_binding_schema_js_1.BOOKING_CHANGES_SURFACE_READER));
    strict_1.default.ok(!without.includes(booking_binding_schema_js_1.BOOKING_CHANGES_SURFACE_READER));
});
(0, node_test_1.test)('only two different dates of the record can follow, and what cannot be is refused in words', () => {
    const targets = (0, index_js_2.slotDatesTargets)(plain);
    strict_1.default.deepEqual(targets[0].suggested, { start: STARTS, end: ENDS });
    for (const wrong of [
        { start: STARTS },
        { start: STARTS, end: STARTS },
        { start: STARTS, end: `${NS}:field.item_sku` },
    ])
        strict_1.default.throws(() => (0, index_js_2.draftSlotDates)(targets, {
            action: 'allowDates',
            slotId: SLOT,
            ...wrong,
        }), /Choose two different date-and-time fields of Rental orders, or neither: Starts at, Ends at\./u);
    strict_1.default.throws(() => (0, index_js_2.draftSlotDates)(targets, { action: 'stopDates', slotId: SLOT }), /cannot be changed today/u);
    // The member itself is refused twice too, for any door.
    const twice = attempt(allow(), allow());
    strict_1.default.notEqual(twice.status, 'applied');
    strict_1.default.match(twice.message, /can already be changed/u);
});
const targetsOf = (app) => (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(app));
(0, node_test_1.test)('the form and the assistant draft the same change', async () => {
    const drafted = [];
    const service = {
        status: () => Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 1,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            patches: [],
        }),
        history: () => Promise.resolve([]),
        list: () => Promise.resolve([]),
        release: () => Promise.resolve(plain),
        targets: () => Promise.resolve(targetsOf(plain)),
        draft: (patch) => {
            drafted.push(patch);
            return Promise.resolve({ status: 'refused', code: 'X', message: 'stop' });
        },
    };
    const screen = (form) => (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', form);
    const shown = JSON.stringify(await screen(null));
    strict_1.default.match(shown, /Change the dates of Fleet unit on a Rental orders/u);
    await screen({
        action: 'draft',
        kind: 'addBookingSlotTasks',
        slotId: SLOT,
        datesAction: 'allowDates',
        datesStart: STARTS,
        datesEnd: ENDS,
    });
    const answers = [
        {
            name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['addBookingSlotTasks'] },
        },
        {
            name: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
            input: {
                kind: 'addBookingSlotTasks',
                bookingSlotTasks: {
                    action: 'allowDates',
                    slotId: SLOT,
                    start: STARTS,
                    end: ENDS,
                },
            },
        },
    ];
    const model = {
        modelId: 'hire-correct-scripted',
        next: () => Promise.resolve({
            text: '',
            toolCalls: [{ id: 'call', ...answers.shift() }],
        }),
    };
    const ai = await (0, index_js_2.draftPatchFromRequest)(model, 'Let a rental be made longer or shorter', targetsOf(plain));
    strict_1.default.ok('status' in ai && ai.status === 'parsed', JSON.stringify(ai));
    const parsed = (0, index_js_2.parseCustomizationPatch)(drafted[0]);
    strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    strict_1.default.equal(JSON.stringify(ai.patch), JSON.stringify(parsed.patch));
    strict_1.default.equal(JSON.stringify(parsed.patch), JSON.stringify(allow()));
    strict_1.default.equal((0, change_member_js_1.changeMemberTitle)(allow()), 'Lets the dates of a booking be changed on its page');
});
(0, node_test_1.test)('the approver reads the sentence of the form, which dates follow, and what stops', () => {
    const said = (from, to) => JSON.stringify((0, render_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        storage: [],
        from: (0, index_js_1.normalizeApplicationPackage)(from),
        to: (0, index_js_1.normalizeApplicationPackage)(to),
    }));
    const [before, on, alone] = [apply(), apply(allow()), apply(allow(false))];
    const [target] = (0, index_js_2.slotDatesTargets)(before);
    const words = JSON.stringify((0, index_js_2.slotDatesWords)(target, target.suggested)).slice(1, -1);
    strict_1.default.ok(said(before, on).includes(words));
    strict_1.default.match(words, /“Starts at” and “Ends at” of the Rental orders change/u);
    strict_1.default.match(said(before, alone), /The Rental orders's own dates do not change with it/u);
    strict_1.default.match(said(on, before), /can no longer be changed on its page/u);
    strict_1.default.ok(!said(before, before).includes('change the dates'));
});
(0, node_test_1.test)('a design with the choice is read back only as drafted, and the signed-in Builder does not offer it', () => {
    const choice = {
        label: 'Visit',
        customer: { target: `${NS}:entity.party`, label: 'Customer' },
        booked: { newLabel: 'Tool' },
        stages: true,
        dates: true,
    };
    const change = (0, patch_js_1.preparePatchForRecording)((0, booked_record_draft_js_1.draftBookedRecord)(company.base, choice));
    strict_1.default.ok((0, booked_record_draft_js_1.matchesBookedRecord)(company.base, change));
    strict_1.default.ok(change.kind === 'changeSet');
    const made = (0, index_js_2.applyCustomizationPatches)(company.base, change.patches, undefined, true);
    strict_1.default.ok(made.status === 'applied', JSON.stringify(made).slice(0, 500));
    const [target] = (0, index_js_2.slotDatesTargets)(made.authored);
    strict_1.default.deepEqual(target.allowed.record, {
        start: `${NS}:field.custom_visit_starts_at`,
        end: `${NS}:field.custom_visit_ends_at`,
    });
    strict_1.default.match((0, booked_record_draft_js_1.bookedRecordSentences)(company.base, choice).join('\n'), /“Starts at” and “Ends at” of the Visit change with it/u);
    // BATCH-268: closed for a signed-in owner until a review of its own. The form
    // does not ask for it, a page that posts it is refused, and the worker takes
    // no such part from a ready form, as the database does not.
    const form = {
        previewBase: 'a'.repeat(64),
        ...Object.fromEntries((0, staff_design_screen_js_1.staffDesignControls)({ kind: 'bookedRecord', ...choice })),
    };
    strict_1.default.equal(Object.hasOwn(form, 'designDates'), false);
    strict_1.default.equal((0, staff_design_screen_js_1.staffDesignChoice)({ ...form, designDates: '1' }), null);
    strict_1.default.deepEqual(change.patches.filter((member) => !(0, staff_review_kinds_js_1.readyFormMember)(member)).length, 1, 'the worker takes a part the database refuses');
    strict_1.default.equal((0, staff_design_screen_js_1.staffDesignChoice)(form)?.kind, 'bookedRecord');
    const without = { ...choice };
    delete without.dates;
    const plainChange = (0, patch_js_1.preparePatchForRecording)((0, booked_record_draft_js_1.draftBookedRecord)(company.base, without));
    strict_1.default.ok(plainChange.kind === 'changeSet');
    strict_1.default.deepEqual(change.patches.filter((p) => !(p.kind === 'addBookingSlotTasks' && 'dates' in p.choices)), plainChange.patches);
});
