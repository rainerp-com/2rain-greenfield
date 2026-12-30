"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * HIRE-CORRECT-1: `addBookingSlotTasks` with `corrections` lets what was
 * recorded of a hand-over or a return be put right on the page of the record
 * that books. The form, the assistant and the approver's text share one catalog
 * and one sentence, and no right is made.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const node_test_1 = require("node:test");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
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
const IDS = (0, index_js_2.slotCorrectionsIds)(SLOT);
const allow = () => (0, index_js_2.draftSlotCorrections)((0, index_js_2.slotCorrectionsTargets)(plain), {
    action: 'allowCorrections',
    slotId: SLOT,
});
const stop = (app) => (0, index_js_2.draftSlotCorrections)((0, index_js_2.slotCorrectionsTargets)(app), {
    action: 'stopCorrections',
    slotId: SLOT,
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
/** What the operations' own part of the release asks of a program; the page's
 * part asks for its own and is not read here. */
const minimum = (app) => {
    const authored = { ...app, package: company.base.package };
    const release = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    return release.applications.flatMap((application) => application.releaseManifest.projections
        .filter((p) => p.familyId === protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog)
        .map((p) => p.requiredRuntimeCapability.minimumVersion));
};
const bookingOf = (app, operationId) => app.operations.find((op) => op.operationId === operationId);
(0, node_test_1.test)('three buttons and one operation under the right that exists already; the role that moves stock corrects it too', () => {
    const [before, on] = [apply(), apply(allow())];
    const added = pageActions(on).filter((a) => !pageActions(before).some((b) => b.actionId === a.actionId));
    strict_1.default.deepEqual(added.map((a) => a.actionId), Object.values(IDS.taskIds));
    const start = bookingOf(on, `${NS}:operation.${three_in_one_setup_js_1.TYPES.rental}_unit_start`);
    const correct = bookingOf(on, IDS.operationId);
    strict_1.default.equal(correct.booking.operation, 'correctActuals');
    strict_1.default.equal(correct.permission.targetId, start.booking.stewardPermission);
    strict_1.default.deepEqual(correct.booking.stock, start.booking.stock);
    strict_1.default.ok(start.booking.stock);
    // No right is made, and nothing else of the design changes.
    same(on, before, ['operations', 'surfaces', 'package']);
    strict_1.default.deepEqual(on.operations.filter((op) => op !== correct), before.operations);
});
(0, node_test_1.test)('taken off, the page is the one before and the operation is retired without its stock; put back, it is the same', () => {
    const on = apply(allow());
    const off = apply(allow(), stop(on));
    strict_1.default.deepEqual(pageActions(off), pageActions(apply()));
    const retired = bookingOf(off, IDS.operationId);
    strict_1.default.deepEqual([retired.lifecycle, retired.booking.stock], ['retired', undefined]);
    strict_1.default.deepEqual(pageActions(apply(allow(), stop(on), allow())), pageActions(on));
    const twice = attempt(allow(), allow());
    strict_1.default.notEqual(twice.status, 'applied');
    strict_1.default.match(twice.message, /can already be corrected/u);
});
(0, node_test_1.test)('a program that would correct the booking alone may not run it; a design without the choice asks for no newer one', () => {
    strict_1.default.ok(booking_js_1.BOOKING_CORRECTION_OPERATION_READER <= reader_rungs_js_1.OPERATION_READER_MAXIMUM);
    const [without, withIt] = [minimum(apply()), minimum(apply(allow()))];
    strict_1.default.ok(withIt.includes(booking_js_1.BOOKING_CORRECTION_OPERATION_READER));
    strict_1.default.ok(!without.includes(booking_js_1.BOOKING_CORRECTION_OPERATION_READER));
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
    strict_1.default.match(shown, /Correct hand-overs and returns of Fleet unit on a Rental orders/u);
    await screen({
        action: 'draft',
        kind: 'addBookingSlotTasks',
        slotId: SLOT,
        correctionsAction: 'allowCorrections',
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
                    action: 'allowCorrections',
                    slotId: SLOT,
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
    const ai = await (0, index_js_2.draftPatchFromRequest)(model, 'A hand-over pressed by mistake must be undone', targetsOf(plain));
    strict_1.default.ok('status' in ai && ai.status === 'parsed', JSON.stringify(ai));
    const parsed = (0, index_js_2.parseCustomizationPatch)(drafted[0]);
    strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    strict_1.default.equal(JSON.stringify(ai.patch), JSON.stringify(parsed.patch));
    strict_1.default.equal(JSON.stringify(parsed.patch), JSON.stringify(allow()));
    strict_1.default.equal((0, change_member_js_1.changeMemberTitle)(allow()), 'Lets a recorded hand-over or return be corrected');
});
(0, node_test_1.test)('the approver reads the form’s sentence with the name of the right and that it now moves stock and rent', () => {
    const said = (from, to) => JSON.stringify((0, render_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        storage: [],
        from: (0, index_js_1.normalizeApplicationPackage)(from),
        to: (0, index_js_1.normalizeApplicationPackage)(to),
    }));
    const [before, on] = [apply(), apply(allow())];
    const [target] = (0, index_js_2.slotCorrectionsTargets)(before);
    const words = JSON.stringify((0, index_js_2.slotCorrectionsSentence)(target)).slice(1, -1);
    strict_1.default.ok(said(before, on).includes(words));
    strict_1.default.match(words, /It uses the right “Correct Rental orders hand-overs and returns”, which exists already and now moves stock and changes what is billed; no new right is made\./u);
    strict_1.default.match(words, /up to 31 days after what is corrected/u);
    strict_1.default.match(said(on, before), /can no longer be put right on its page/u);
    strict_1.default.ok(!said(before, before).includes('put right'));
});
(0, node_test_1.test)('a design with the choice is read back only as drafted, and the signed-in Builder does not offer it', () => {
    const choice = {
        label: 'Visit',
        customer: { target: `${NS}:entity.party`, label: 'Customer' },
        booked: { newLabel: 'Tool' },
        stages: true,
        corrections: true,
    };
    const change = (0, patch_js_1.preparePatchForRecording)((0, booked_record_draft_js_1.draftBookedRecord)(company.base, choice));
    strict_1.default.ok((0, booked_record_draft_js_1.matchesBookedRecord)(company.base, change));
    strict_1.default.ok(change.kind === 'changeSet');
    const made = (0, index_js_2.applyCustomizationPatches)(company.base, change.patches, undefined, true);
    strict_1.default.ok(made.status === 'applied', JSON.stringify(made).slice(0, 500));
    const [target] = (0, index_js_2.slotCorrectionsTargets)(made.authored);
    strict_1.default.equal(target.allowed, true);
    strict_1.default.ok((0, booked_record_draft_js_1.bookedRecordSentences)(company.base, choice).includes((0, index_js_2.slotCorrectionsSentence)(target)), 'the form says something else than the approver reads');
    // BATCH-268: closed for a signed-in owner until a review of its own. The form
    // does not ask for it, a page that posts it is refused, and the worker takes
    // no such part from a ready form, as the database does not.
    const form = {
        previewBase: 'a'.repeat(64),
        ...Object.fromEntries((0, staff_design_screen_js_1.staffDesignControls)({ kind: 'bookedRecord', ...choice })),
    };
    strict_1.default.equal(Object.hasOwn(form, 'designCorrections'), false);
    strict_1.default.equal((0, staff_design_screen_js_1.staffDesignChoice)({ ...form, designCorrections: '1' }), null);
    strict_1.default.deepEqual(change.patches.filter((member) => !(0, staff_review_kinds_js_1.readyFormMember)(member)).length, 1, 'the worker takes a part the database refuses');
    strict_1.default.equal((0, staff_design_screen_js_1.staffDesignChoice)(form)?.kind, 'bookedRecord');
});
