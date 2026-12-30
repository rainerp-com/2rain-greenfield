"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * UNIT-STOCK-2: "Stock moved by <role>" in Customize. The form, the assistant's
 * drafter and the compiler agree on what a role may move; every refusal is a
 * sentence; removing the setting and making it again leaves the same release.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const link_set_js_1 = require("../../packages/canonical-model/src/link-set.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const catalog_js_1 = require("../../packages/operations-agent/src/catalog.js");
const booking_slot_stock_js_1 = require("../../packages/customization/src/booking-slot-stock.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const change_member_js_1 = require("../../packages/customization/src/change-member.js");
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const index_js_3 = require("../../packages/canonical-model/src/index.js");
const refusal_sentences_js_1 = require("../../packages/runtime/src/refusal-sentences.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const ns = 'northstar.app:';
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const [unit, visit, errand] = ['tool', 'visit', 'errand'].map((local) => `${ns}entity.custom_${local}`);
const at = (name) => `${ns}relation.custom_tool_${name}`;
const [item, home, away] = [at('stock_item'), at('kept_at'), at('out_at')];
/** LOT-SERIAL-2: its own number is its name, unless another field is chosen. */
const NAME = `${ns}field.custom_tool_name`;
const SLOT = `${ns}slot.custom_visit_tool`;
const MOVE = `${ns}operation.custom_visit_tool_move_stock`;
const record = (label, company = true) => ({
    kind: 'addRecordType',
    label,
    ...(company ? { companyOwnership: 'entityOwned' } : {}),
    fields: [{ label: 'Name', type: 'text' }],
});
const links = (required = true) => [
    ['Stock item', 'item'],
    ['Kept at', 'location'],
    ['Out at', 'location'],
].map(([label, target]) => ({
    kind: 'addLink',
    entity: unit,
    label,
    target: `${ns}entity.${target}`,
    required,
}));
const apply = (chain) => {
    const result = (0, index_js_1.applyCustomizationPatches)(base, chain, undefined, true);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 700));
    return result.authored;
};
const refusal = (chain) => {
    const result = (0, index_js_1.applyCustomizationPatches)(base, chain, undefined, true);
    strict_1.default.notEqual(result.status, 'applied', 'the change was accepted');
    return result.message;
};
/** The chain with one more role of `owner` booking the tool. */
const role = (chain, owner, name, fulfilment = 'tracked') => {
    const app = apply(chain);
    const resources = (0, index_js_1.bookableResourceTargets)(app);
    const declared = resources.find((r) => r.entityId === unit)?.declared
        ? []
        : [
            (0, index_js_1.draftBookableResource)(resources, {
                kind: 'declareBookableResource',
                bookableResource: { action: 'declare', entityId: unit },
            }),
        ];
    return [
        ...chain,
        ...declared,
        (0, index_js_1.draftBookingSlot)(resources, (0, index_js_1.bookingOwnerTargets)(app), {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: owner,
                resourceEntityId: unit,
                role: name.toLowerCase().replaceAll(' ', '_'),
                roleLabel: name,
                fulfilment,
            },
        }, declared),
    ];
};
const types = [record('Tool'), ...links(), record('Visit'), record('Errand')];
const chain = role(types, visit, 'Tool');
const LINK = {
    action: 'linkStock',
    slotId: SLOT,
    item,
    location: home,
    outLocation: away,
};
const linked = [
    ...chain,
    ...(0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(apply(chain)), LINK),
];
const release = (app, previous = (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')) => {
    const authored = { ...app, package: base.package };
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)(previous, authored, (0, index_js_1.customPermissionBindings)(authored));
};
const op = (app, id) => app.operations.find((o) => o.operationId === id);
const targetsOf = (app) => (0, index_js_1.customizationTargets)((0, index_js_3.normalizeApplicationPackage)(app));
(0, node_test_1.test)('a linked role declares its own stock operation and permission, and compiles', () => {
    const app = apply(linked);
    const start = `${ns}operation.custom_visit_tool_start`;
    const back = `${ns}operation.custom_visit_tool_return`;
    strict_1.default.deepEqual(op(app, MOVE).documentPosting, {
        bindingVersion: 'documentStock/v6',
        engine: 'northstar.inventory:capability.posting',
        effect: 'transfer',
        costing: 'quantityOnly',
        header: { entity: unit },
        roles: { item, location: home, outLocation: away, trackingNumber: NAME },
        options: {},
        custody: { slotId: SLOT, out: start, back },
    });
    for (const id of [start, back])
        strict_1.default.deepEqual(op(app, id).booking.stock, { operationId: MOVE });
    // Its own permission, on the booked record: handing over never means it.
    strict_1.default.notEqual(op(app, MOVE).permission.targetId, op(app, start).permission.targetId);
    strict_1.default.ok(release(app));
});
(0, node_test_1.test)('changing the links, removing them and making them again', () => {
    const targets = (0, index_js_1.slotStockTargets)(apply(linked));
    strict_1.default.deepEqual(targets[0].linked, {
        item,
        location: home,
        outLocation: away,
        trackingNumber: NAME,
    });
    const swapped = [
        ...linked,
        ...(0, index_js_1.draftSlotStock)(targets, { ...LINK, location: away, outLocation: home }),
    ];
    strict_1.default.deepEqual(op(apply(swapped), MOVE).documentPosting.roles, {
        item,
        location: away,
        outLocation: home,
        trackingNumber: NAME,
    });
    strict_1.default.match(refusal([...linked, ...(0, index_js_1.draftSlotStock)(targets, LINK)]), /already moves this stock between these places/u);
    const removed = [
        ...linked,
        ...(0, index_js_1.draftSlotStock)(targets, { action: 'unlinkStock', slotId: SLOT }),
    ];
    const app = apply(removed);
    strict_1.default.equal(op(app, MOVE).lifecycle, 'retired');
    strict_1.default.equal(op(app, `${ns}operation.custom_visit_tool_start`).booking.stock, undefined);
    // Over the live release that had it: no stored field may have to shrink,
    // even when no other action of the app moves stock.
    const live = release(apply(linked));
    strict_1.default.ok(release(app, live));
    const again = apply([
        ...removed,
        ...(0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(app), LINK),
    ]);
    strict_1.default.deepEqual(op(again, MOVE), op(apply(linked), MOVE));
    strict_1.default.throws(() => (0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(app), {
        action: 'unlinkStock',
        slotId: SLOT,
    }), /moves no stock, so there is nothing to remove/u);
});
(0, node_test_1.test)('every role that hands the same record over is linked with it; one left out is refused by the compiler', () => {
    const two = role(chain, errand, 'Loan');
    const targets = (0, index_js_1.slotStockTargets)(apply(two));
    const t = targets.find((x) => x.slotId === SLOT);
    strict_1.default.deepEqual(t.together.map((r) => r.role), ['Loan']);
    const members = (0, index_js_1.draftSlotStock)(targets, LINK);
    strict_1.default.equal(members.length, 2);
    strict_1.default.ok(release(apply([...two, ...members])));
    strict_1.default.throws(() => release(apply([...two, members[0]])), /Every role that hands this unit over moves its stock/u);
});
(0, node_test_1.test)('what cannot be linked says why, in the form and again when applied', () => {
    const sent = (on, stock) => {
        const choices = {
            stock: {
                operationId: MOVE,
                permissionId: MOVE.replace(':operation.', ':permission.'),
                item,
                location: home,
                outLocation: away,
                ...stock,
            },
        };
        return refusal([
            ...on,
            {
                kind: 'addBookingSlotTasks',
                slotId: SLOT,
                revision: (0, index_js_1.slotStockRevision)(SLOT, choices),
                choices,
            },
        ]);
    };
    const cases = [
        [
            role([record('Tool'), ...links().slice(1), record('Visit')], visit, 'Tool'),
            index_js_1.SLOT_STOCK_SENTENCES.item('Tool'),
        ],
        [
            role([record('Tool'), ...links().slice(0, 2), record('Visit')], visit, 'Tool'),
            index_js_1.SLOT_STOCK_SENTENCES.places('Tool'),
        ],
        [
            role([record('Tool', false), ...links(), record('Visit')], visit, 'Tool'),
            index_js_1.SLOT_STOCK_SENTENCES.company('Tool'),
        ],
    ];
    for (const [on, sentence] of cases) {
        const targets = (0, index_js_1.slotStockTargets)(apply(on));
        strict_1.default.equal(targets[0].problem, sentence);
        strict_1.default.throws(() => (0, index_js_1.draftSlotStock)(targets, LINK), { message: sentence });
        strict_1.default.ok(sent(on, {}).startsWith(sentence), sent(on, {}));
    }
    const scheduled = role(types, visit, 'Tool', 'scheduled');
    strict_1.default.deepEqual((0, index_js_1.slotStockTargets)(apply(scheduled)), []);
    strict_1.default.match(sent(scheduled, {}), /records neither/u);
    const targets = (0, index_js_1.slotStockTargets)(apply(chain));
    for (const [choice, words] of [
        [{ outLocation: home }, /Choose two different links/u],
        [{ item: home }, /says which item it is: Stock item/u],
        [{ location: item }, /links of Tool to Locations: Kept at, Out at/u],
    ]) {
        strict_1.default.throws(() => (0, index_js_1.draftSlotStock)(targets, { ...LINK, ...choice }), words);
        strict_1.default.match(sent(chain, choice), words);
    }
});
(0, node_test_1.test)('MOVE-IN-BOOKS-1: the place may be changed on a saved record, only where the owner says so', () => {
    const PLACE = `${ns}operation.custom_tool_kept_at_change_place`;
    const targets = (0, index_js_1.slotStockTargets)(apply(linked));
    // Without the choice nothing is made: the same members, the same bytes.
    strict_1.default.equal(op(apply(linked), PLACE), undefined);
    const chosen = [
        ...linked,
        ...(0, index_js_1.draftSlotStock)(targets, { ...LINK, placeChanges: true }),
    ];
    const app = apply(chosen);
    const made = op(app, PLACE);
    strict_1.default.equal(made.effect.relationId, home);
    strict_1.default.equal(made.confirmation, 'humanRequired');
    // No right of its own: whoever may edit the record.
    strict_1.default.equal(made.permission.targetId, op(app, `${ns}operation.custom_tool_update`).permission.targetId);
    strict_1.default.equal((0, index_js_1.slotStockTargets)(app)[0].linked.placeChanges, true);
    // A required link that is this place compiles, for a program that asks.
    const rung = (of) => (0, composed_application_runtime_js_1.parseCompiledApplication)(release(of)).application.compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === index_js_2.PROJECTION_FAMILY_IDS.operationCatalog).requiredRuntimeCapability.minimumVersion;
    strict_1.default.ok(rung(app) >= link_set_js_1.SET_STOCK_PLACE_OPERATION_READER, 'an older program would change the place and not ask about the stock');
    strict_1.default.ok(rung(apply(linked)) < link_set_js_1.SET_STOCK_PLACE_OPERATION_READER);
    const said = (from, to) => JSON.stringify((0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        storage: [],
        from: (0, index_js_3.normalizeApplicationPackage)(from),
        to: (0, index_js_3.normalizeApplicationPackage)(to),
    }));
    strict_1.default.match(said(apply(linked), app), /Whoever may edit a Tool may change its “Kept at” after it was saved/u);
    // Taken back, and taken off with the stock itself.
    const fixed = apply([
        ...chosen,
        ...(0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(app), LINK),
    ]);
    strict_1.default.equal(op(fixed, PLACE).lifecycle, 'retired');
    strict_1.default.match(said(app, fixed), /can no longer be changed/u);
    const unlinked = apply([
        ...chosen,
        ...(0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(app), {
            action: 'unlinkStock',
            slotId: SLOT,
        }),
    ]);
    strict_1.default.equal(op(unlinked, PLACE).lifecycle, 'retired');
    strict_1.default.ok(release(unlinked, release(app)));
    // Another link as the place: the first one is fixed again.
    const swapped = apply([
        ...chosen,
        ...(0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(app), {
            ...LINK,
            location: away,
            outLocation: home,
            placeChanges: true,
        }),
    ]);
    strict_1.default.equal(op(swapped, PLACE).lifecycle, 'retired');
    strict_1.default.ok(op(swapped, `${ns}operation.custom_tool_out_at_change_place`));
});
(0, node_test_1.test)('MOVE-IN-BOOKS-1: the assistant does not offer the change, which its card cannot explain', () => {
    const [choice] = (0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(apply(linked)), {
        ...LINK,
        placeChanges: true,
    });
    const { compiled } = (0, composed_application_runtime_js_1.parseCompiledApplication)(release(apply([...linked, choice]))).application;
    const payloads = compiled.bundle.artifacts.flatMap((artifact) => artifact.artifactKind === 'projectionChunk'
        ? [
            JSON.parse(new TextDecoder().decode(artifact.canonicalBytes)),
        ]
        : []);
    const payload = (kind) => ({
        payload: payloads.find((one) => one.kind === kind),
    });
    const offered = (0, catalog_js_1.pinnedCatalog)({
        projections: {
            agent: payload('agentDiscoveryPayload'),
            operation: payload('operationCatalogPayload'),
            query: payload('queryCatalogPayload'),
            surface: payload('surfaceManifestPayload'),
        },
    });
    const ids = offered.operations.map((o) => o.operationId);
    strict_1.default.ok(ids.includes(`${ns}operation.custom_tool_update`));
    strict_1.default.ok(!ids.includes(`${ns}operation.custom_tool_kept_at_change_place`));
});
(0, node_test_1.test)('MOVE-IN-BOOKS-1: one choice for a record that two roles hand over, and no other required link', () => {
    const two = role(chain, errand, 'Loan');
    const both = [...two, ...(0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(apply(two)), LINK)];
    const one = (0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(apply(both)), {
        ...LINK,
        placeChanges: true,
    });
    strict_1.default.equal(one.length, 1);
    strict_1.default.ok(release(apply([...both, ...one])));
    // The writer asks the stock for this link only, so no other one may move.
    const app = apply([...both, ...one]);
    const wrong = structuredClone(app);
    op(wrong, `${ns}operation.custom_tool_kept_at_change_place`).effect.relationId = item;
    strict_1.default.throws(() => release(wrong), /COMPILER_SET_RELATION_UNSUPPORTED/u);
});
(0, node_test_1.test)('MOVE-IN-BOOKS-1: a place that a booking rule chooses by gets no such operation', () => {
    const ruled = apply(linked);
    op(ruled, `${ns}operation.custom_visit_tool_start`).booking.resourceEligibility = { relationId: home };
    const [choice] = (0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(apply(linked)), {
        ...LINK,
        placeChanges: true,
    });
    const refused = (0, booking_slot_stock_js_1.applySlotStock)(ruled, SLOT, choice.choices, 'Tool');
    strict_1.default.match(String(refused?.sentence), /because a booking rule chooses by it/u);
});
(0, node_test_1.test)('MOVE-IN-BOOKS-1: the choice stays closed for a signed-in owner, alone and in a set', () => {
    const [choice] = (0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(apply(linked)), {
        ...LINK,
        placeChanges: true,
    });
    strict_1.default.equal((0, staff_review_kinds_js_1.holdsClosedPart)(choice), true);
    const [plain] = (0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(apply(chain)), LINK);
    strict_1.default.equal((0, staff_review_kinds_js_1.holdsClosedPart)(plain), false);
});
(0, node_test_1.test)('UNIT-LINK-LATER-1: a type already in use, whose links may be empty, is linked and says what an empty one means', async () => {
    // The links are added after the type and its booking exist, so the change
    // that makes them cannot require them.
    const existing = [
        ...role([record('Tool'), record('Visit')], visit, 'Tool'),
        ...links(false),
    ];
    const app = apply(existing);
    const targets = (0, index_js_1.slotStockTargets)(app);
    strict_1.default.equal(targets[0].problem, undefined);
    strict_1.default.deepEqual([...targets[0].items, ...targets[0].locations].map((l) => [
        l.label,
        l.mayBeEmpty,
    ]), [
        ['Stock item', true],
        ['Kept at', true],
        ['Out at', true],
    ]);
    const { drafted, page } = screen(app);
    const words = /A Tool with an empty “Stock item” or “Kept at” or “Out at” cannot be handed over until it is filled in\./u;
    strict_1.default.match((0, index_js_1.slotStockSentence)(targets[0]), words);
    await page({
        action: 'draft',
        kind: 'addBookingSlotTasks',
        slotId: SLOT,
        stockAction: 'linkStock',
        stockItem: item,
        stockLocation: home,
        stockOutLocation: away,
    });
    const members = (0, index_js_1.draftSlotStock)(targets, LINK);
    strict_1.default.deepEqual(drafted, members);
    const on = apply([...existing, ...members]);
    strict_1.default.ok(release(on));
    // Not a storage change: the links stay optional.
    for (const id of [item, home, away])
        strict_1.default.equal(on.relations.find((r) => r.relationId === id).required, false);
    const said = (from, to) => JSON.stringify((0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        storage: [],
        from: (0, index_js_3.normalizeApplicationPackage)(from),
        to: (0, index_js_3.normalizeApplicationPackage)(to),
    }));
    strict_1.default.match(said(app, on), words);
    strict_1.default.match(said(app, on), /A Tool already handed over when this goes live is not moved/u);
    // BATCH-253: the approver learns what it means for the units there are.
    const already = /Records of Tool that exist already and have one empty cannot be handed over at all for now: no page can fill it in on them yet\./u;
    strict_1.default.match((0, index_js_1.slotStockSentence)(targets[0]), already);
    strict_1.default.match(said(app, on), already);
    // Links that are never empty need no such warning.
    strict_1.default.doesNotMatch(said(apply(chain), apply(linked)), /with an empty/u);
});
(0, node_test_1.test)('UNIT-LINK-LATER-1: the assistant reads that a listed link may be left empty', () => {
    const guidance = (0, ai_draft_kinds_js_1.describeDrafterKind)('addBookingSlotTasks');
    strict_1.default.doesNotMatch(guidance, /must be required|listed required link/u);
    strict_1.default.match(guidance, /may be one a record can leave empty; such a record cannot be handed over/u);
    strict_1.default.match(guidance, /exists already a new link must be optional/u);
});
(0, node_test_1.test)('UNIT-LINK-LATER-1: each empty link has its own words for the person', () => {
    for (const [code, words] of [
        ['stockItemEmpty', /does not say which item it is in stock/u],
        ['stockLocationEmpty', /does not say where it sits when it is available/u],
        ['stockOutLocationEmpty', /does not say where it is when it is out/u],
    ]) {
        const said = (0, refusal_sentences_js_1.personFacingRefusal)(new Error(`booking.${code}`), {
            operation: 'start',
        });
        strict_1.default.match(String(said?.sentence), words);
        strict_1.default.match(String(said?.sentence), /Nothing was changed\./u);
    }
});
/** The screen over this application; `drafted` is what it sends on. */
function screen(app) {
    const drafted = [];
    const service = {
        status: () => Promise.resolve({ activeReleaseId: null, patches: [], releases: [] }),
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
(0, node_test_1.test)('the form and the assistant draft the same change', async () => {
    const app = apply(chain);
    const { drafted, page } = screen(app);
    await page({
        action: 'draft',
        kind: 'addBookingSlotTasks',
        slotId: SLOT,
        stockAction: 'linkStock',
        stockItem: item,
        stockLocation: home,
        stockOutLocation: away,
    });
    const answers = [
        {
            name: index_js_1.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['addBookingSlotTasks'] },
        },
        {
            name: index_js_1.DRAFT_CUSTOMIZATION_TOOL,
            input: { kind: 'addBookingSlotTasks', bookingSlotTasks: LINK },
        },
    ];
    const model = {
        modelId: 'unit-stock-scripted',
        next: () => Promise.resolve({
            text: '',
            toolCalls: [{ id: 'call', ...answers.shift() }],
        }),
    };
    const ai = await (0, index_js_1.draftPatchFromRequest)(model, 'Move stock', targetsOf(app));
    strict_1.default.ok('status' in ai && ai.status === 'parsed', JSON.stringify(ai));
    const parsed = (0, index_js_1.parseCustomizationPatch)(drafted[0]);
    strict_1.default.ok(parsed.status === 'parsed');
    strict_1.default.equal(JSON.stringify(ai.patch), JSON.stringify(parsed.patch));
    strict_1.default.deepEqual((0, change_member_js_1.changeMemberKindEffects)(parsed.patch), [
        'permission',
        'stock',
    ]);
});
(0, node_test_1.test)('the form for a booking makes the record bookable and adds a tracked role', async () => {
    const { drafted, page } = screen(apply(types));
    await page({
        action: 'draft',
        kind: 'declareBookingSlot',
        bookOwner: visit,
        bookResource: unit,
        roleLabel: 'Tool',
        tracked: 'on',
        lateDays: '0',
    });
    strict_1.default.deepEqual(drafted[0], {
        kind: 'changeSet',
        patches: chain.slice(types.length),
    });
});
(0, node_test_1.test)('a reviewer reads what the change moves, and what it stops', () => {
    const said = (from, to) => (0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        storage: [],
        from: (0, index_js_3.normalizeApplicationPackage)(from),
        to: (0, index_js_3.normalizeApplicationPackage)(to),
    });
    const [plain, on] = [apply(chain), apply(linked)];
    const text = JSON.stringify(said(plain, on));
    strict_1.default.match(text, /“Hand over Tool” also moves one of the Tool's “/u);
    strict_1.default.match(text, /The value of stock does not change/u);
    // A first link waits for nothing, and says what happens to a unit already out.
    strict_1.default.doesNotMatch(text, /cannot go live|old setting/u);
    strict_1.default.match(text, /A Tool already handed over when this goes live is not moved: stock keeps counting it where it was, and its return moves no stock\./u);
    const swapped = apply([
        ...linked,
        ...(0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(on), {
            ...LINK,
            location: away,
            outLocation: home,
        }),
    ]);
    const changed = JSON.stringify(said(on, swapped));
    strict_1.default.match(changed, /This cannot go live while such a Tool is handed over under the old setting\./u);
    strict_1.default.doesNotMatch(changed, /already handed over when this goes live/u);
    strict_1.default.match(JSON.stringify(said(on, plain)), /no longer move stock\. This cannot go live while a Tool is handed over/u);
});
(0, node_test_1.test)('the Builder design "Bookings that move stock" makes the whole booking, compiles, and is read back only as drafted', () => {
    const names = {
        record: 'Tool',
        itemLink: 'Stock item',
        homeLink: 'Kept at',
        outLink: 'Out at',
    };
    const design = (0, index_js_1.draftStockedBooking)(base, 'Visit', names);
    strict_1.default.ok(design?.kind === 'changeSet');
    strict_1.default.deepEqual(design.patches.map((p) => p.kind), [
        'addRecordType',
        'addLink',
        'addLink',
        'addLink',
        'addRecordType',
        'declareBookableResource',
        'declareBookingSlot',
        'addBookingSlotTasks',
    ]);
    const app = apply(design.patches);
    strict_1.default.ok(release(app));
    strict_1.default.deepEqual(op(app, MOVE).documentPosting.roles, {
        item,
        location: home,
        outLocation: away,
        trackingNumber: NAME,
    });
    // Signed as drafted, and nothing else: another place, a dropped stock
    // setting or an extra member is not this design.
    const saved = (0, index_js_1.preparePatchForRecording)(design);
    strict_1.default.ok(saved.kind === 'changeSet');
    strict_1.default.ok((0, index_js_1.matchesLinkedDocument)(base, saved));
    const last = saved.patches.at(-1);
    const swapped = structuredClone(last);
    [swapped.choices.stock.location, swapped.choices.stock.outLocation] = [
        away,
        home,
    ];
    for (const patches of [
        [...saved.patches.slice(0, -1), swapped],
        saved.patches.slice(0, -1),
        [...saved.patches, last],
    ])
        strict_1.default.equal((0, index_js_1.matchesLinkedDocument)(base, { ...saved, patches }), false, 'another change passed as the design');
    // BOOKING-TIMES-1: the owner also says how late a move may be recorded. The
    // number is the role's own, is read back with the design, and leaves every
    // other byte as it was; none is the design as it was before.
    const late = (0, index_js_1.draftStockedBooking)(base, 'Visit', { ...names, lateDays: 3 });
    strict_1.default.ok(late?.kind === 'changeSet');
    const slotOf = (patches) => patches[6].choices;
    strict_1.default.equal(slotOf(late.patches).maxBackdateDays, 3);
    strict_1.default.equal(slotOf(design.patches).maxBackdateDays, 0);
    strict_1.default.ok((0, index_js_1.matchesLinkedDocument)(base, (0, index_js_1.preparePatchForRecording)(late)));
    strict_1.default.deepEqual((0, index_js_1.draftStockedBooking)(base, 'Visit', { ...names, lateDays: 0 }), design);
    strict_1.default.equal((0, index_js_1.draftStockedBooking)(base, 'Visit', { ...names, lateDays: 32 }), null);
    // Names that are blank, too long, repeated or taken make no design.
    for (const [label, wrong] of [
        [' ', {}],
        ['x'.repeat(81), {}],
        ['Tool', {}],
        ['Visit', { homeLink: 'Out at' }],
        ['Visit', { itemLink: '' }],
    ])
        strict_1.default.equal((0, index_js_1.draftStockedBooking)(base, label, { ...names, ...wrong }), null);
    strict_1.default.equal((0, index_js_1.draftStockedBooking)(app, 'Errand', names), null);
});
