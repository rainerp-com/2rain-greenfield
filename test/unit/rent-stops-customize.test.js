"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * RENT-STOPS-1: `addBookingSlotTasks` with `moments` lets a person record that
 * what is booked was collected, and put a stop and a collection right. The form,
 * the drafter and the approver's text share one catalog and one sentence; it
 * makes no right. And a follow rule that goes by the stop of such a role.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const booked_record_draft_js_1 = require("../../packages/customization/src/booked-record-draft.js");
const booking_slot_moments_js_1 = require("../../packages/customization/src/booking-slot-moments.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const booking_binding_schema_js_1 = require("../../packages/canonical-model/src/booking-binding-schema.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const stop_jobs_js_1 = require("../helpers/stop-jobs.js");
const ns = 'northstar.app:';
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const SLOT = `${ns}slot.custom_visit_tool`;
const IDS = (0, booking_slot_moments_js_1.slotMomentsIds)(SLOT);
const attempt = (chain) => (0, index_js_2.applyCustomizationPatches)(base, chain, undefined, true);
const apply = (chain) => {
    const result = attempt(chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 700));
    return result.authored;
};
const refusal = (chain) => {
    const result = attempt(chain);
    strict_1.default.notEqual(result.status, 'applied');
    return result.message;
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
const allow = (chain, names = {}) => [
    ...chain,
    (0, booking_slot_moments_js_1.draftSlotMoments)((0, booking_slot_moments_js_1.slotMomentsTargets)(apply(chain)), {
        action: 'allowCollection',
        slotId: SLOT,
        ...names,
    }),
];
const remove = (chain) => [
    ...chain,
    (0, booking_slot_moments_js_1.draftSlotMoments)((0, booking_slot_moments_js_1.slotMomentsTargets)(apply(chain)), {
        action: 'removeCollection',
        slotId: SLOT,
    }),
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
const targetsOf = (app) => (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(app));
(0, node_test_1.test)('it adds two operations under rights that exist, and touches nothing else', () => {
    const [before, app] = [apply(tracked), apply(allow(tracked))];
    const at = (verb) => op(app, `${ns}operation.custom_visit_tool_${verb}`);
    strict_1.default.deepEqual(app.permissions, before.permissions, 'a right was made');
    // Whoever may record the return says that it is on its way.
    strict_1.default.deepEqual(op(app, IDS.collectOperationId).permission, at('return').permission);
    strict_1.default.equal(op(app, IDS.correctOperationId).permission.targetId, at('start').booking.stewardPermission);
    const mine = Object.values(IDS);
    for (const id of mine) {
        strict_1.default.equal(op(app, id).confirmation, 'humanRequired');
        strict_1.default.equal(op(app, id).booking.records, 'moments');
    }
    strict_1.default.deepEqual(app.operations.filter((o) => !mine.includes(o.operationId)), before.operations);
    strict_1.default.deepEqual(page(app)
        .slice(0, page(before).length)
        .map((a) => a.actionId), page(before).map((a) => a.actionId));
    for (const key of ['entities', 'queries', 'fields', 'relations'])
        strict_1.default.deepEqual(app[key], before[key], key);
    strict_1.default.ok(JSON.stringify(release(app)).includes(`"minimumVersion":${String(index_js_1.BOOKING_MOMENTS_OPERATION_READER)}`));
    // Left alone, a design has the bytes it had, and an older reader reads it.
    strict_1.default.ok(!JSON.stringify(release(before)).includes('"records":"moments"'));
    strict_1.default.ok(!JSON.stringify(release(before)).includes(`"minimumVersion":${String(index_js_1.BOOKING_MOMENTS_OPERATION_READER)}`));
});
(0, node_test_1.test)('units that are stock have it too; taken off and chosen again, the same comes back', () => {
    const stock = apply(allow(visits(true)));
    for (const id of Object.values(IDS))
        strict_1.default.equal(op(stock, id).booking.stock, undefined);
    strict_1.default.ok(release(stock));
    const off = apply(remove(allow(tracked)));
    strict_1.default.deepEqual(page(off), page(apply(tracked)));
    for (const id of Object.values(IDS))
        strict_1.default.equal(op(off, id).lifecycle, 'retired');
    strict_1.default.ok(release(off));
    const again = apply(allow(remove(allow(tracked))));
    strict_1.default.deepEqual(page(again), page(apply(allow(tracked))));
    strict_1.default.ok(release(again));
});
(0, node_test_1.test)('a rule that does not charge by the use is refused beside it, whichever came first', () => {
    for (const by of ['dates', 'agreedEnd']) {
        const ruled = rule(tracked, by);
        strict_1.default.throws(() => allow(ruled), /“Daily”/u, by);
        const member = allow(tracked).at(-1);
        strict_1.default.match(refusal([...ruled, member]), /“Daily”/u, by);
        const bound = ruled.slice(tracked.length);
        strict_1.default.match(refusal([...tracked, member, ...bound]), /Visit/u, by);
        // The compiler, for a definition no door made.
        const forged = apply(ruled);
        for (const id of Object.values(IDS))
            forged.operations.push(op(apply(allow(tracked)), id));
        strict_1.default.throws(() => release(forged));
    }
    for (const chain of [
        allow(rule(tracked, 'use')),
        rule(allow(tracked), 'use'),
    ])
        strict_1.default.ok(release(apply(chain)));
});
(0, node_test_1.test)('what cannot be chosen is refused in words', () => {
    strict_1.default.throws(() => (0, booking_slot_moments_js_1.draftSlotMoments)([], { action: 'allowCollection', slotId: SLOT }), /No booking role tracks hand-over and return yet/u);
    strict_1.default.throws(() => allow(allow(tracked)), /can already be collected/u);
    strict_1.default.throws(() => remove(tracked), /nothing to remove/u);
});
(0, node_test_1.test)('the sentence names the order, whose rights they are and the company’s own places', () => {
    const own = { placeOut: 'On site', placeHome: 'Workshop' };
    const app = apply(allow(tracked, own));
    const [target] = (0, booking_slot_moments_js_1.slotMomentsTargets)(app);
    strict_1.default.deepEqual(target.allowed, (0, booking_binding_schema_js_1.bookingPlaceNames)({ places: { out: 'On site', home: 'Workshop' } }));
    const words = (0, booking_slot_moments_js_1.slotMomentsSentence)(target, target.allowed);
    strict_1.default.match(words, /“On site”, “On its way back” or “Workshop”/u);
    strict_1.default.match(words, /The order is out, stopped, collected, back/u);
    strict_1.default.match(words, /Whoever may record its return may record it\./u);
    strict_1.default.match(words, /“Correct Visit hand-overs and returns”/u);
    strict_1.default.match(words, /Nobody gets a new right/u);
    const said = (from, to) => JSON.stringify((0, render_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        storage: [],
        from: (0, index_js_1.normalizeApplicationPackage)(from),
        to: (0, index_js_1.normalizeApplicationPackage)(to),
    }));
    const plain = apply(tracked);
    strict_1.default.ok(said(plain, app).includes(JSON.stringify(words).slice(1, -1)));
    strict_1.default.match(said(app, plain), /Nobody can record any more/u);
    strict_1.default.ok(!said(plain, plain).includes('on its way back'));
});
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
        momentsAction: 'allowCollection',
        placeOut: 'On site',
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
                    action: 'allowCollection',
                    slotId: SLOT,
                    placeOut: 'On site',
                },
            },
        },
    ];
    const model = {
        modelId: 'rent-stops-scripted',
        next: () => Promise.resolve({
            text: '',
            toolCalls: [{ id: 'call', ...answers.shift() }],
        }),
    };
    const ai = await (0, index_js_2.draftPatchFromRequest)(model, 'A driver fetches the tool before it is back', targetsOf(app));
    strict_1.default.ok('status' in ai && ai.status === 'parsed', JSON.stringify(ai));
    const read = (0, index_js_2.parseCustomizationPatch)(drafted[0]);
    strict_1.default.ok(read.status === 'parsed', JSON.stringify(read));
    strict_1.default.equal(JSON.stringify(ai.patch), JSON.stringify(read.patch));
    strict_1.default.deepEqual(read.patch, allow(tracked, { placeOut: 'On site' }).at(-1));
});
(0, node_test_1.test)('a rule goes by the stop only of what can be stopped, and one stop makes one job of a type', () => {
    const loans = members((0, booked_record_draft_js_1.draftBookedRecord)(base, {
        label: 'Loan',
        customer: { target: `${ns}entity.party`, label: 'Customer' },
        booked: { newLabel: 'Machine' },
    }));
    const slot = `${ns}slot.custom_loan_machine`;
    const jobs = (0, stop_jobs_js_1.stopJobs)('loan', slot);
    const chain = [
        ...loans,
        (0, index_js_2.draftSlotStop)((0, index_js_2.slotStopTargets)(apply(loans)), {
            action: 'allowChargeStop',
            slotId: slot,
        }),
        ...jobs,
    ];
    const app = apply(chain);
    strict_1.default.deepEqual(app.recordFollowers.map((one) => one.date.stopOf), [slot, slot]);
    strict_1.default.ok(release(app));
    strict_1.default.match(refusal([...loans, ...jobs]), /whose charge can stop before its return\. Let it stop first\./u);
    // A second button of the same type, told apart by a choice, by the same stop.
    const way = (option) => (0, record_follows_fixture_js_1.id)('option', `fetch_way_${option}`);
    const twice = (0, stop_jobs_js_1.parsed)([
        {
            kind: 'addField',
            entity: (0, record_follows_fixture_js_1.id)('entity', 'fetch'),
            field: { label: 'Way', type: 'choice', options: ['Out', 'Back'] },
        },
        (0, record_follows_fixture_js_1.button)('Fetch once more', 'loan', 'fetch', undefined, {
            mark: {
                field: (0, record_follows_fixture_js_1.id)('field', 'fetch_way'),
                option: way('back'),
                first: way('out'),
            },
        }, 'hire'),
    ]);
    strict_1.default.ok(apply([...chain, ...twice]));
    const second = (0, stop_jobs_js_1.parsed)([
        {
            ...(0, stop_jobs_js_1.stopRule)('loan', 'fetch', { stopOf: slot }),
            madeBy: (0, record_follows_fixture_js_1.id)('operation', 'loan_fetch_as_custom_fetch_way_back_generate'),
        },
    ]);
    strict_1.default.match(refusal([...chain, ...twice, ...second]), /^Each stop already has a Fetch \(Back\) of the same type\. Two would send somebody twice for one thing/u);
});
