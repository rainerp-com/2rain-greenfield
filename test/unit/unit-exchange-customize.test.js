"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * UNIT-EXCHANGE-1: `addBookingSlotTasks` with `exchange` lets the booked record
 * of a tracked role be changed for another one. The form, the drafter and the
 * approver's text share one catalog and one sentence.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const permission_by_name_js_1 = require("../../packages/canonical-model/src/permission-by-name.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const change_member_js_1 = require("../../packages/customization/src/change-member.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const booked_record_draft_js_1 = require("../../packages/customization/src/booked-record-draft.js");
const stocked_booking_draft_js_1 = require("../../packages/customization/src/stocked-booking-draft.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const patch_js_1 = require("../../packages/customization/src/patch.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const staff_design_screen_js_1 = require("../../apps/web/src/staff-design-screen.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const ns = 'northstar.app:';
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const [visit, tool] = ['custom_visit', 'custom_tool'].map((local) => `${ns}entity.${local}`);
const SLOT = `${ns}slot.custom_visit_tool`;
const IDS = (0, index_js_1.slotExchangeIds)(SLOT);
const record = (label) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
});
const attempt = (chain) => (0, index_js_1.applyCustomizationPatches)(base, chain, undefined, true);
const apply = (chain) => {
    const result = attempt(chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 500));
    return result.authored;
};
const role = (chain, fulfilment) => {
    const app = apply(chain);
    const resources = (0, index_js_1.bookableResourceTargets)(app);
    const declared = (0, index_js_1.draftBookableResource)(resources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: tool },
    });
    return [
        ...chain,
        declared,
        (0, index_js_1.draftBookingSlot)(resources, (0, index_js_1.bookingOwnerTargets)(app), {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: visit,
                resourceEntityId: tool,
                role: 'tool',
                roleLabel: 'Tool',
                fulfilment,
            },
        }, [declared]),
    ];
};
const links = [
    ['Stock item', 'item'],
    ['Kept at', 'location'],
    ['Out at', 'location'],
].map(([label, target]) => ({
    kind: 'addLink',
    entity: tool,
    label,
    target: `${ns}entity.${target}`,
    required: true,
}));
const types = [record('Tool'), ...links, record('Visit')];
const tracked = role(types, 'tracked');
const allow = (chain) => [
    ...chain,
    (0, index_js_1.draftSlotExchange)((0, index_js_1.slotExchangeTargets)(apply(chain)), {
        action: 'allowExchange',
        slotId: SLOT,
    }),
];
const stop = (chain) => [
    ...chain,
    (0, index_js_1.draftSlotExchange)((0, index_js_1.slotExchangeTargets)(apply(chain)), {
        action: 'stopExchange',
        slotId: SLOT,
    }),
];
const stock = (chain, action = 'linkStock') => {
    const at = (name) => `${ns}relation.custom_tool_${name}`;
    return [
        ...chain,
        ...(0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(apply(chain)), action === 'unlinkStock'
            ? { action, slotId: SLOT }
            : {
                action,
                slotId: SLOT,
                item: at('stock_item'),
                location: at('kept_at'),
                outLocation: at('out_at'),
            }),
    ];
};
const op = (app, id = IDS.operationId) => app.operations.find((o) => o.operationId === id);
const page = (app) => app.surfaces.find((s) => s.surfaceId === `${ns}surface.custom_visit_detail`).composition.actions;
const release = (app) => {
    const authored = { ...app, package: base.package };
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
};
(0, node_test_1.test)('allowing the exchange adds one Task, one operation and one right nobody gets by default, and compiles', () => {
    const app = apply(allow(tracked));
    const start = op(app, `${ns}operation.custom_visit_tool_start`);
    strict_1.default.deepEqual(op(app).booking, { ...start.booking, operation: 'swap' });
    strict_1.default.equal(op(app).confirmation, 'humanRequired');
    strict_1.default.equal(op(app).permission.targetId, IDS.permissionId);
    strict_1.default.notEqual(op(app).permission.targetId, start.permission.targetId);
    strict_1.default.ok((0, permission_by_name_js_1.byNameOnlyPermissions)(app).has(IDS.permissionId));
    strict_1.default.equal(page(app).at(-1).label, 'Exchange Tool');
    strict_1.default.ok(release(app));
});
(0, node_test_1.test)('nothing else of the design changes, and a design without it keeps its bytes', () => {
    const [before, after] = [apply(tracked), apply(allow(tracked))];
    for (const key of ['operations', 'permissions']) {
        const id = key === 'operations' ? 'operationId' : 'permissionId';
        const mine = Object.values(IDS);
        strict_1.default.deepEqual(after[key].filter((r) => !mine.includes(r[id])), before[key]);
    }
    strict_1.default.deepEqual(page(after).slice(0, -1), page(before));
    strict_1.default.deepEqual(after.entities, before.entities);
    strict_1.default.deepEqual(after.queries, before.queries);
});
(0, node_test_1.test)('it moves stock exactly when its role does, whichever was chosen first', () => {
    const first = apply(stock(allow(tracked)));
    const last = apply(allow(stock(tracked)));
    for (const app of [first, last]) {
        strict_1.default.ok(op(app).booking.stock);
        strict_1.default.deepEqual(op(app).booking.stock, op(app, `${ns}operation.custom_visit_tool_start`).booking.stock);
        // A runtime that would send the booking alone must not read it.
        const compiled = JSON.stringify(release(app));
        strict_1.default.ok(compiled.includes(`"minimumVersion":${String(booking_js_1.BOOKING_EXCHANGE_OPERATION_READER)}`));
    }
    strict_1.default.ok(booking_js_1.BOOKING_EXCHANGE_OPERATION_READER <= reader_rungs_js_1.OPERATION_READER_MAXIMUM);
    const unlinked = apply(stock(stock(allow(tracked)), 'unlinkStock'));
    strict_1.default.equal(op(unlinked).booking.stock, undefined);
});
(0, node_test_1.test)('allowed, linked to stock, stopped and unlinked: every step compiles, and allowed again it follows the role', () => {
    const linked = stock(allow(tracked));
    const stopped = stop(linked);
    strict_1.default.equal(op(apply(stopped)).booking.stock, undefined);
    strict_1.default.ok(release(apply(stopped)));
    const unlinked = stock(stopped, 'unlinkStock');
    strict_1.default.ok(release(apply(unlinked)));
    strict_1.default.equal(op(apply(allow(unlinked))).booking.stock, undefined);
    const again = apply(allow(stopped));
    strict_1.default.ok(op(again).booking.stock);
    strict_1.default.ok(release(again));
});
(0, node_test_1.test)('taken off, the Task goes; allowed again, the same IDs come back', () => {
    const off = apply(stop(allow(tracked)));
    strict_1.default.equal(op(off).lifecycle, 'retired');
    strict_1.default.ok(!page(off).some((a) => a.actionId === IDS.taskId));
    strict_1.default.ok(release(off));
    const again = apply(allow(stop(allow(tracked))));
    strict_1.default.notEqual(op(again).lifecycle, 'retired');
    strict_1.default.equal(page(again).filter((a) => a.actionId === IDS.taskId).length, 1);
    strict_1.default.equal(again.permissions.filter((p) => p.permissionId === IDS.permissionId).length, 1);
});
(0, node_test_1.test)('what cannot be exchanged is refused in words', () => {
    const scheduled = apply(role(types, 'scheduled'));
    strict_1.default.deepEqual((0, index_js_1.slotExchangeTargets)(scheduled), []);
    strict_1.default.throws(() => (0, index_js_1.draftSlotExchange)([], { action: 'allowExchange', slotId: SLOT }), /No booking role tracks hand-over and return yet/u);
    const allowed = (0, index_js_1.slotExchangeTargets)(apply(allow(tracked)));
    strict_1.default.throws(() => (0, index_js_1.draftSlotExchange)(allowed, { action: 'allowExchange', slotId: SLOT }), /can already be exchanged/u);
    strict_1.default.throws(() => (0, index_js_1.draftSlotExchange)((0, index_js_1.slotExchangeTargets)(apply(tracked)), {
        action: 'stopExchange',
        slotId: SLOT,
    }), /cannot be exchanged today/u);
    // The member itself is refused twice too, for any door.
    const twice = [...allow(tracked), allow(tracked).at(-1)];
    const result = attempt(twice);
    strict_1.default.notEqual(result.status, 'applied');
    strict_1.default.match(result.message, /can already be exchanged/u);
});
(0, node_test_1.test)('the sentence says what changes, what does not and who gets the right', () => {
    const [plain] = (0, index_js_1.slotExchangeTargets)(apply(tracked));
    const [moves] = (0, index_js_1.slotExchangeTargets)(apply(stock(tracked)));
    strict_1.default.match((0, index_js_1.slotExchangeSentence)(plain), /given by name only/u);
    strict_1.default.match((0, index_js_1.slotExchangeSentence)(plain), /price .* do not change/u);
    strict_1.default.doesNotMatch((0, index_js_1.slotExchangeSentence)(plain), /in stock/u);
    strict_1.default.match((0, index_js_1.slotExchangeSentence)(moves), /both or neither/u);
    strict_1.default.equal((0, change_member_js_1.changeMemberTitle)(allow(tracked).at(-1)), 'Lets a booked record be exchanged for another');
});
/** The Customize screen over one app, keeping what a form drafts. */
function screen(app) {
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
    return {
        drafted,
        page: (form) => (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', form),
    };
}
const targetsOf = (app) => (0, index_js_1.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(app));
(0, node_test_1.test)('the form and the assistant draft the same change', async () => {
    const { drafted, page } = screen(apply(tracked));
    await page({
        action: 'draft',
        kind: 'addBookingSlotTasks',
        slotId: SLOT,
        exchangeAction: 'allowExchange',
    });
    const answers = [
        {
            name: index_js_1.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['addBookingSlotTasks'] },
        },
        {
            name: index_js_1.DRAFT_CUSTOMIZATION_TOOL,
            input: {
                kind: 'addBookingSlotTasks',
                bookingSlotTasks: { action: 'allowExchange', slotId: SLOT },
            },
        },
    ];
    const model = {
        modelId: 'unit-exchange-scripted',
        next: () => Promise.resolve({
            text: '',
            toolCalls: [{ id: 'call', ...answers.shift() }],
        }),
    };
    const ai = await (0, index_js_1.draftPatchFromRequest)(model, 'Let a broken tool be exchanged', targetsOf(apply(tracked)));
    strict_1.default.ok('status' in ai && ai.status === 'parsed', JSON.stringify(ai));
    const parsed = (0, index_js_1.parseCustomizationPatch)(drafted[0]);
    strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    strict_1.default.equal(JSON.stringify(ai.patch), JSON.stringify(parsed.patch));
    strict_1.default.deepEqual(parsed.patch, allow(tracked).at(-1));
});
(0, node_test_1.test)('the approver reads the same sentence the form shows, and what stops', () => {
    const said = (from, to) => JSON.stringify((0, render_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        storage: [],
        from: (0, index_js_2.normalizeApplicationPackage)(from),
        to: (0, index_js_2.normalizeApplicationPackage)(to),
    }));
    const [plain, on] = [apply(tracked), apply(allow(tracked))];
    const [target] = (0, index_js_1.slotExchangeTargets)(plain);
    const sentence = JSON.stringify((0, index_js_1.slotExchangeSentence)(target)).slice(1, -1);
    strict_1.default.ok(said(plain, on).includes(sentence), said(plain, on));
    strict_1.default.match(said(on, plain), /can no longer be exchanged/u);
    strict_1.default.ok(!said(plain, plain).includes('exchanged'));
});
(0, node_test_1.test)('the Builder designs carry the choice, and each is read back only as drafted', () => {
    const names = {
        record: 'Tool',
        itemLink: 'Stock item',
        homeLink: 'Kept at',
        outLink: 'Out at',
    };
    const without = (0, stocked_booking_draft_js_1.draftStockedBooking)(base, 'Visit', names);
    const design = (0, stocked_booking_draft_js_1.draftStockedBooking)(base, 'Visit', {
        ...names,
        exchange: true,
    });
    strict_1.default.ok(design?.kind === 'changeSet' && without?.kind === 'changeSet');
    // Left out, the design keeps its members and its bytes.
    strict_1.default.deepEqual(design.patches.slice(0, -1), without.patches);
    strict_1.default.deepEqual((0, stocked_booking_draft_js_1.stockedBookingTerms)(design.patches), {
        label: 'Visit',
        choice: { ...names, exchange: true },
    });
    strict_1.default.ok(op(apply(design.patches)).booking.stock);
    const saved = (0, patch_js_1.preparePatchForRecording)(design);
    strict_1.default.ok((0, linked_document_draft_js_1.matchesLinkedDocument)(base, saved));
    strict_1.default.ok((0, linked_document_draft_js_1.matchesLinkedDocument)(base, (0, patch_js_1.preparePatchForRecording)(without)));
    // Turned round into a removal, or said twice, it is not this design.
    strict_1.default.ok(saved.kind === 'changeSet');
    strict_1.default.ok(!(0, linked_document_draft_js_1.matchesLinkedDocument)(base, {
        ...saved,
        patches: [...saved.patches, saved.patches.at(-1)],
    }));
    const booked = {
        label: 'Visit',
        customer: { target: `${ns}entity.party`, label: 'Customer' },
        booked: { newLabel: 'Tool' },
    };
    for (const choice of [booked, { ...booked, exchange: true }]) {
        const change = (0, patch_js_1.preparePatchForRecording)((0, booked_record_draft_js_1.draftBookedRecord)(base, choice));
        strict_1.default.ok((0, booked_record_draft_js_1.matchesBookedRecord)(base, change), JSON.stringify(choice));
        strict_1.default.ok(change.kind === 'changeSet');
        strict_1.default.equal(change.patches.some((p) => p.kind === 'addBookingSlotTasks'), 'exchange' in choice);
    }
});
(0, node_test_1.test)('BATCH-259: a booked record with stock, stages and amounts can allow the exchange too', () => {
    const choice = {
        label: 'Visit',
        customer: { target: `${ns}entity.party`, label: 'Customer' },
        booked: { newLabel: 'Tool' },
        stock: { itemLink: 'Stock item', homeLink: 'Kept at', outLink: 'Out at' },
        stages: true,
        amounts: ['Agreed price'],
        exchange: true,
    };
    const change = (0, patch_js_1.preparePatchForRecording)((0, booked_record_draft_js_1.draftBookedRecord)(base, choice));
    strict_1.default.ok((0, booked_record_draft_js_1.matchesBookedRecord)(base, change));
    strict_1.default.ok(change.kind === 'changeSet');
    const made = apply(change.patches);
    const swap = op(made);
    strict_1.default.ok(swap.booking.stock, 'its exchange moves stock as its hand-over');
    // It breaks down after the stages in which a booking may be made.
    strict_1.default.equal(swap.precondition, undefined);
    release(made);
    const words = (0, booked_record_draft_js_1.bookedRecordSentences)(base, choice).join('\n');
    strict_1.default.match(words, /in stock the first one goes back to where it left from/u);
    strict_1.default.doesNotMatch(words, /This does not move stock/u);
    // The signed-in form asks for exactly this, and reads it back.
    const form = {
        previewBase: 'a'.repeat(64),
        ...Object.fromEntries((0, staff_design_screen_js_1.staffDesignControls)({ kind: 'bookedRecord', ...choice })),
    };
    strict_1.default.deepEqual((0, staff_design_screen_js_1.staffDesignChoice)(form), {
        kind: 'bookedRecord',
        ...choice,
    });
});
(0, node_test_1.test)('BATCH-258: one form makes stages, stock and the exchange together, and reads them back', () => {
    const choice = {
        label: 'Long hires',
        customer: { target: `${ns}entity.party`, label: 'Customer' },
        booked: { newLabel: 'Machines' },
        stock: {
            itemLink: 'Stock item',
            homeLink: 'Kept at',
            outLink: 'Out at',
        },
        stages: true,
        exchange: true,
    };
    const change = (0, patch_js_1.preparePatchForRecording)((0, booked_record_draft_js_1.draftBookedRecord)(base, choice));
    strict_1.default.ok((0, booked_record_draft_js_1.matchesBookedRecord)(base, change), 'the saved change is not ours');
    const app = apply([change]);
    const moves = app.operations.filter((o) => o.booking?.slotId === `${ns}slot.custom_long_hires_machines`);
    const exchange = moves.find((o) => o.booking.operation === 'swap');
    const start = moves.find((o) => o.booking.operation === 'start');
    // It moves the stock the hand-over moves.
    strict_1.default.ok(start.booking.stock);
    strict_1.default.deepEqual(exchange.booking.stock, start.booking.stock);
    strict_1.default.ok(release(app));
});
