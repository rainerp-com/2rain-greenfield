"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PAUSE-RENT-1: `addBookingSlotTasks` with `downTime` lets a person record that
 * the booked record of a tracked role did not work. The form, the drafter and
 * the approver's text share one catalog and one sentence; it makes no right.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const billing_pauses_js_1 = require("../../packages/canonical-model/src/billing-pauses.js");
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const booked_record_draft_js_1 = require("../../packages/customization/src/booked-record-draft.js");
const change_member_js_1 = require("../../packages/customization/src/change-member.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const ns = 'northstar.app:';
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const SLOT = `${ns}slot.custom_visit_tool`;
const IDS = (0, index_js_2.slotPauseIds)(SLOT);
const TASKS = Object.values(IDS).map((id) => id.replace(':operation.', ':action.'));
const attempt = (chain) => (0, index_js_2.applyCustomizationPatches)(base, chain, undefined, true);
const apply = (chain) => {
    const result = attempt(chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 700));
    return result.authored;
};
const members = (change) => change.kind === 'changeSet' ? change.patches : [change];
const visits = (stock = false) => members((0, booked_record_draft_js_1.draftBookedRecord)(base, {
    label: 'Visit',
    customer: { target: `${ns}entity.party`, label: 'Customer' },
    booked: { newLabel: 'Tool' },
    ...(stock && {
        stock: {
            itemLink: 'Stock item',
            homeLink: 'Kept at',
            outLink: 'Out at',
        },
    }),
}));
const tracked = visits();
const choose = (chain, action = 'recordDownTime') => [
    ...chain,
    (0, index_js_2.draftSlotPause)((0, index_js_2.slotPauseTargets)(apply(chain)), { action, slotId: SLOT }),
];
const STOP = (0, index_js_2.slotStopIds)(SLOT);
const allowStop = (chain, action = 'allowChargeStop') => [
    ...chain,
    (0, index_js_2.draftSlotStop)((0, index_js_2.slotStopTargets)(apply(chain)), { action, slotId: SLOT }),
];
const rule = (chain, by) => [
    ...chain,
    ...members((0, index_js_2.draftPriceRule)(apply(chain), {
        record: `${ns}entity.custom_visit`,
        name: 'Daily',
        unit: 'day',
        schedule: 'end',
        currency: 'CAD',
        customer: `${ns}relation.custom_visit_customer`,
        currencyField: `${ns}field.custom_visit_currency`,
        start: `${ns}field.custom_visit_starts_at`,
        end: `${ns}field.custom_visit_ends_at`,
        zone: 'America/Edmonton',
        ...(by !== 'dates' && {
            slot: SLOT,
            early: by === 'use' ? 'actualEnd' : 'agreedEnd',
        }),
        invoice: { newLabel: 'Visit invoice', prefix: 'VI' },
    })),
];
const op = (app, id) => app.operations.find((o) => o.operationId === id);
const page = (app) => app.surfaces.find((s) => s.surfaceId === `${ns}surface.custom_visit_detail`).composition.actions;
const release = (app) => {
    const authored = { ...app, package: base.package };
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
};
(0, node_test_1.test)('it adds three Tasks under rights that exist, and compiles', () => {
    const [before, app] = [apply(tracked), apply(choose(tracked))];
    const start = op(app, `${ns}operation.custom_visit_tool_start`);
    strict_1.default.deepEqual(app.permissions, before.permissions, 'a right was made');
    const booking = (id) => op(app, id).booking;
    const records = { records: 'pauses' };
    strict_1.default.deepEqual(booking(IDS.pauseOperationId), {
        ...start.booking,
        operation: 'pause',
        ...records,
    });
    strict_1.default.deepEqual(booking(IDS.resumeOperationId), {
        ...start.booking,
        operation: 'resume',
        ...records,
    });
    strict_1.default.deepEqual(booking(IDS.undoOperationId), {
        ...start.booking,
        operation: 'correctActuals',
        ...records,
    });
    for (const id of [IDS.pauseOperationId, IDS.resumeOperationId])
        strict_1.default.deepEqual(op(app, id).permission, start.permission);
    strict_1.default.equal(op(app, IDS.undoOperationId).permission.targetId, start.booking.stewardPermission);
    for (const id of Object.values(IDS))
        strict_1.default.equal(op(app, id).confirmation, 'humanRequired');
    strict_1.default.deepEqual(page(app)
        .slice(-3)
        .map((a) => a.label), ['Tool is down', 'Tool works again', 'Take off down time of Tool']);
    // An older runtime would refuse the new key unnamed.
    strict_1.default.ok(JSON.stringify(release(app)).includes(`"minimumVersion":${String(booking_js_1.BOOKING_PAUSE_OPERATION_READER)}`));
    strict_1.default.ok(booking_js_1.BOOKING_PAUSE_OPERATION_READER <= reader_rungs_js_1.OPERATION_READER_MAXIMUM);
});
(0, node_test_1.test)('nothing else of the design changes', () => {
    const [before, after] = [apply(tracked), apply(choose(tracked))];
    const mine = Object.values(IDS);
    strict_1.default.deepEqual(after.operations.filter((o) => !mine.includes(o.operationId)), before.operations);
    strict_1.default.deepEqual(page(after).slice(0, -3), page(before));
    for (const key of ['entities', 'queries', 'fields', 'relations'])
        strict_1.default.deepEqual(after[key], before[key], key);
});
(0, node_test_1.test)('a role whose units are stock can record it, and its stock stays with the hand-over', () => {
    const app = apply(choose(visits(true)));
    strict_1.default.ok(op(app, `${ns}operation.custom_visit_tool_start`).booking.stock);
    for (const id of Object.values(IDS))
        strict_1.default.equal(op(app, id).booking.stock, undefined);
    strict_1.default.ok(release(app));
});
(0, node_test_1.test)('taken off, the Tasks go; chosen again, the same IDs come back', () => {
    const off = apply(choose(choose(tracked), 'stopDownTime'));
    for (const id of Object.values(IDS))
        strict_1.default.equal(op(off, id).lifecycle, 'retired');
    strict_1.default.ok(!page(off).some((a) => TASKS.includes(a.actionId)));
    strict_1.default.ok(release(off));
    const again = apply(choose(choose(choose(tracked), 'stopDownTime')));
    strict_1.default.deepEqual(again.operations.filter((o) => Object.values(IDS).includes(o.operationId)), apply(choose(tracked)).operations.filter((o) => Object.values(IDS).includes(o.operationId)));
    strict_1.default.ok(release(again));
});
(0, node_test_1.test)('beside a rule that charges the time out it goes live, whichever came first', () => {
    for (const chain of [
        choose(rule(tracked, 'use')),
        rule(choose(tracked), 'use'),
    ])
        strict_1.default.ok(release(apply(chain)));
});
(0, node_test_1.test)('a rule that charges the agreed dates and down time are refused together, whichever came first', () => {
    const dated = rule(tracked, 'dates');
    const [target] = (0, index_js_2.slotPauseTargets)(apply(dated));
    strict_1.default.match(target.problem ?? '', /“Daily” charges a Visit by its agreed dates or in advance/u);
    strict_1.default.throws(() => choose(dated), /would still be charged/u);
    // The member itself, for any door.
    const member = choose(tracked).at(-1);
    const first = attempt([...dated, member]);
    strict_1.default.notEqual(first.status, 'applied');
    strict_1.default.match(first.message, /would still be charged/u);
    const bound = rule(tracked, 'dates').slice(tracked.length);
    const second = attempt([...tracked, member, ...bound]);
    strict_1.default.notEqual(second.status, 'applied');
    strict_1.default.match(second.message, /records when its booked record did not work/u);
    // And the compiler, for a definition no door made.
    const forged = apply(dated);
    const plain = apply(choose(tracked));
    for (const id of Object.values(IDS))
        forged.operations.push(op(plain, id));
    strict_1.default.throws(() => release(forged), /billed by the time it was out/u);
});
(0, node_test_1.test)('time billed in advance never sees a pause either: refused by the same check', () => {
    const app = apply(rule(tracked, 'use'));
    strict_1.default.deepEqual((0, billing_pauses_js_1.pausesUnseenBy)(app, `${ns}entity.custom_visit`), []);
    const plan = app.billingPlans.find((p) => p.id === 'Daily');
    for (const c of plan.components)
        if (c.kind === 'time')
            c.timing = { when: 'advance' };
    strict_1.default.deepEqual((0, billing_pauses_js_1.pausesUnseenBy)(app, `${ns}entity.custom_visit`), ['Daily']);
});
(0, node_test_1.test)('what cannot be recorded is refused in words', () => {
    strict_1.default.throws(() => (0, index_js_2.draftSlotPause)([], { action: 'recordDownTime', slotId: SLOT }), /No booking role tracks hand-over and return yet/u);
    const on = (0, index_js_2.slotPauseTargets)(apply(choose(tracked)));
    strict_1.default.throws(() => (0, index_js_2.draftSlotPause)(on, { action: 'recordDownTime', slotId: SLOT }), /already recorded/u);
    strict_1.default.throws(() => choose(tracked, 'stopDownTime'), /nothing to remove/u);
    const twice = attempt([...choose(tracked), choose(tracked).at(-1)]);
    strict_1.default.notEqual(twice.status, 'applied');
    strict_1.default.match(twice.message, /already recorded/u);
});
(0, node_test_1.test)('the sentence says what is charged, how late, and whose right it is', () => {
    const [target] = (0, index_js_2.slotPauseTargets)(apply(tracked));
    const words = (0, index_js_2.slotPauseSentence)(target);
    strict_1.default.match(words, /That time is not charged by the price rules that charge/u);
    strict_1.default.match(words, /up to 2 days late by whoever may hand over/u);
    strict_1.default.match(words, /up to 31 days late by whoever also has “Correct Visit hand-overs and returns”/u);
    strict_1.default.match(words, /An invoice that is issued already does not change/u);
    strict_1.default.match(words, /Both rights exist already, and nobody gets a new one\./u);
    strict_1.default.equal((0, change_member_js_1.changeMemberTitle)(choose(tracked).at(-1)), 'Records when a booked record did not work, and does not charge it');
});
const targetsOf = (app) => (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(app));
(0, node_test_1.test)('the form and the assistant draft the same change', async () => {
    const app = apply(tracked);
    const drafted = [];
    const service = {
        history: () => Promise.resolve([]),
        list: () => Promise.resolve([]),
        release: () => Promise.resolve(app),
        targets: () => Promise.resolve(targetsOf(app)),
        draft: (patch) => {
            drafted.push(patch);
            return Promise.resolve({ status: 'refused', code: 'X', message: 'stop' });
        },
    };
    await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
        action: 'draft',
        kind: 'addBookingSlotTasks',
        slotId: SLOT,
        downTimeAction: 'recordDownTime',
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
                bookingSlotTasks: { action: 'recordDownTime', slotId: SLOT },
            },
        },
    ];
    const model = {
        modelId: 'pause-rent-scripted',
        next: () => Promise.resolve({
            text: '',
            toolCalls: [{ id: 'call', ...answers.shift() }],
        }),
    };
    const ai = await (0, index_js_2.draftPatchFromRequest)(model, 'Do not charge the time a tool did not work', targetsOf(app));
    strict_1.default.ok('status' in ai && ai.status === 'parsed', JSON.stringify(ai));
    const parsed = (0, index_js_2.parseCustomizationPatch)(drafted[0]);
    strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    strict_1.default.equal(JSON.stringify(ai.patch), JSON.stringify(parsed.patch));
    strict_1.default.deepEqual(parsed.patch, choose(tracked).at(-1));
});
(0, node_test_1.test)('the approver reads the same sentence the form shows, and what stops', () => {
    const said = (from, to) => JSON.stringify((0, render_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        storage: [],
        from: (0, index_js_1.normalizeApplicationPackage)(from),
        to: (0, index_js_1.normalizeApplicationPackage)(to),
    }));
    const [plain, on] = [apply(tracked), apply(choose(tracked))];
    const [target] = (0, index_js_2.slotPauseTargets)(plain);
    const sentence = JSON.stringify((0, index_js_2.slotPauseSentence)(target)).slice(1, -1);
    strict_1.default.ok(said(plain, on).includes(sentence), said(plain, on));
    strict_1.default.match(said(on, plain), /Nobody can record any more/u);
    strict_1.default.ok(!said(plain, plain).includes('did not work'));
});
(0, node_test_1.test)('the charge can stop before the return: two Tasks, no right, the same bytes elsewhere, and off again', () => {
    const [before, app] = [apply(tracked), apply(allowStop(tracked))];
    const start = op(app, `${ns}operation.custom_visit_tool_start`);
    strict_1.default.deepEqual(app.permissions, before.permissions, 'a right was made');
    for (const [id, operation] of [
        [STOP.stopOperationId, 'pause'],
        [STOP.goOnOperationId, 'resume'],
    ]) {
        strict_1.default.deepEqual(op(app, id).booking, {
            ...start.booking,
            operation,
            records: 'chargeStops',
        });
        strict_1.default.deepEqual(op(app, id).permission, start.permission);
    }
    const mine = Object.values(STOP);
    strict_1.default.deepEqual(app.operations.filter((o) => !mine.includes(o.operationId)), before.operations);
    strict_1.default.deepEqual(page(app).slice(0, -2), page(before));
    strict_1.default.ok(release(app));
    strict_1.default.ok(release(apply(allowStop(choose(visits(true))))));
    const off = apply(allowStop(allowStop(tracked), 'removeChargeStop'));
    strict_1.default.deepEqual(page(off), page(before));
    strict_1.default.ok(release(off));
    strict_1.default.ok(release(apply(allowStop(allowStop(allowStop(tracked), 'removeChargeStop')))));
});
(0, node_test_1.test)('a stop beside a rule that charges to the agreed end is refused, whichever came first; down time beside it is not', () => {
    const agreed = rule(tracked, 'agreedEnd');
    strict_1.default.ok(release(apply(choose(agreed))));
    strict_1.default.throws(() => allowStop(agreed), /charges a Visit to the agreed end/u);
    const member = allowStop(tracked).at(-1);
    const first = attempt([...agreed, member]);
    strict_1.default.match(first.message, /to the agreed end/u);
    const second = attempt([...tracked, member, ...agreed.slice(tracked.length)]);
    strict_1.default.match(second.message, /can stop before the return\. This rule charges to the agreed end/u);
    const forged = apply(agreed);
    const plain = apply(allowStop(tracked));
    for (const id of Object.values(STOP))
        forged.operations.push(op(plain, id));
    strict_1.default.throws(() => release(forged), /is not charged for time after it/u);
    strict_1.default.ok(release(apply(allowStop(rule(tracked, 'use')))));
});
(0, node_test_1.test)('the form, the assistant and the approver share the stop', async () => {
    const app = apply(tracked);
    const drafted = [];
    const service = {
        history: () => Promise.resolve([]),
        list: () => Promise.resolve([]),
        release: () => Promise.resolve(app),
        targets: () => Promise.resolve(targetsOf(app)),
        draft: (patch) => {
            drafted.push(patch);
            return Promise.resolve({ status: 'refused', code: 'X', message: 'stop' });
        },
    };
    await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
        action: 'draft',
        kind: 'addBookingSlotTasks',
        slotId: SLOT,
        chargeStopAction: 'allowChargeStop',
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
                bookingSlotTasks: { action: 'allowChargeStop', slotId: SLOT },
            },
        },
    ];
    const ai = await (0, index_js_2.draftPatchFromRequest)({
        modelId: 'charge-stop-scripted',
        next: () => Promise.resolve({
            text: '',
            toolCalls: [{ id: 'call', ...answers.shift() }],
        }),
    }, 'Stop charging when the customer is done, before we fetch the tool', targetsOf(app));
    strict_1.default.ok('status' in ai && ai.status === 'parsed', JSON.stringify(ai));
    const parsed = (0, index_js_2.parseCustomizationPatch)(drafted[0]);
    strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    strict_1.default.equal(JSON.stringify(ai.patch), JSON.stringify(parsed.patch));
    strict_1.default.deepEqual(parsed.patch, allowStop(tracked).at(-1));
    const [target] = (0, index_js_2.slotStopTargets)(app);
    const text = JSON.stringify((0, render_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        storage: [],
        from: (0, index_js_1.normalizeApplicationPackage)(app),
        to: (0, index_js_1.normalizeApplicationPackage)(apply(allowStop(tracked))),
    }));
    strict_1.default.ok(text.includes(JSON.stringify((0, index_js_2.slotStopSentence)(target)).slice(1, -1)), text);
});
