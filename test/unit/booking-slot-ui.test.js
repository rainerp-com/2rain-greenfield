"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKING-SLOT-UI slice 1 (docs/design-notes/BOOKING-SLOT-UI.md §4, U): the
 * Tasks Customize writes, the bookings read it mints, and the generic Task
 * pieces (T1 interval, T3 booking values, T6 refusal sentences).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const booking_task_js_1 = require("../../apps/web/src/booking-task.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const surface_composition_js_2 = require("../../packages/canonical-model/src/surface-composition.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const booking_slot_js_1 = require("../../packages/customization/src/booking-slot.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const NS = 'northstar.app';
const ent = (local) => `${NS}:entity.custom_${local}`;
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const base = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application;
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application');
const compile = (chain) => (0, index_js_2.compileInSandbox)({
    acknowledgement,
    base,
    chain,
    tip: (0, index_js_2.serializeRelease)(tip),
});
const named = (label, fields = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
function authored(chain) {
    const result = (0, index_js_2.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    return result.authored;
}
function roleChain(types, owner, roles) {
    const chain = types.map((t) => named(t));
    const done = [...chain];
    const resources = new Map();
    for (const [resource, role, label] of roles) {
        if (!resources.has(resource)) {
            const declared = (0, index_js_2.draftBookableResource)((0, index_js_2.bookableResourceTargets)(authored(done)), {
                kind: 'declareBookableResource',
                bookableResource: { action: 'declare', entityId: ent(resource) },
            });
            resources.set(resource, declared);
            done.push(declared);
        }
        const a = authored(done);
        done.push((0, index_js_2.draftBookingSlot)((0, index_js_2.bookableResourceTargets)(a), (0, index_js_2.bookingOwnerTargets)(a), {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: ent(owner),
                resourceEntityId: ent(resource),
                role,
                roleLabel: label,
            },
        }, [...resources.values()]));
    }
    return done;
}
const rental = roleChain(['Equipment', 'Rental order'], 'rental_order', [
    ['equipment', 'equipment', 'Equipment'],
]);
const pageOf = (d, owner) => d.surfaces.find((s) => s.surfaceId === `${NS}:surface.custom_${owner}_detail`).composition;
const SLOT = `${NS}:slot.custom_rental_order_equipment`;
const tasksOf = (composition) => (composition?.actions ?? []).filter((a) => String(a.actionId).startsWith(`${NS}:action.custom_rental_order_equipment_`));
(0, node_test_1.default)('bookings query permission is the minted read, distinct from the owner read', () => {
    const d = authored(rental);
    const query = d.queries.find((q) => q.queryId === `${NS}:query.custom_rental_order_bookings`);
    const owner = d.queries.find((q) => q.queryId === `${NS}:query.custom_rental_order_get`);
    const permission = query.permission.targetId;
    strict_1.default.equal(permission, `${NS}:permission.custom_rental_order_bookings`, 'the bookings read is served under another permission');
    strict_1.default.notEqual(permission, owner.permission.targetId, 'the bookings read shares the owner read permission');
    const minted = d.permissions.find((p) => p.permissionId === permission);
    strict_1.default.equal(minted.action, 'read');
    strict_1.default.equal(minted.resource.targetId, ent('rental_order'));
    strict_1.default.equal(minted.label, 'See Rental order bookings');
    strict_1.default.equal(query.tier, 'q2');
    strict_1.default.deepEqual(query.readModel, {
        capability: {
            kind: 'capabilityReference',
            targetId: index_js_1.BOOKING_USAGE_CAPABILITY,
            schemaVersion: 'v6',
        },
        binding: index_js_1.BOOKING_USAGE_BINDING,
        queries: {
            owner: {
                kind: 'queryReference',
                targetId: `${NS}:query.custom_rental_order_get`,
                schemaVersion: 'v6',
            },
        },
        resultFields: { usage: `${NS}:metric.custom_rental_order_bookings` },
    });
});
(0, node_test_1.default)('record page offers Hold Task, no bare Hold command', () => {
    const d = authored(rental);
    const tasks = tasksOf(pageOf(d, 'rental_order'));
    strict_1.default.deepEqual(tasks.map((t) => t.label), ['Hold Equipment', 'Confirm Equipment', 'Cancel Equipment']);
    const hold = tasks[0];
    strict_1.default.deepEqual(hold.inputs.map((i) => [i.label, i.type, i.required]), [
        ['When', 'interval', true],
        ['Which Equipment', 'reference', true],
    ]);
    strict_1.default.deepEqual(hold.steps[0].bindings.map((b) => b.path.join('.')).sort(), [
        'arguments.interval',
        'arguments.quantity',
        'arguments.resourceId',
        'expectedRevision',
        'recordId',
    ]);
    // Confirm and Cancel take the booking from the bookings read, never typed.
    for (const t of tasks.slice(1))
        for (const path of ['bookingId', 'bookingRevision'])
            strict_1.default.equal(t.steps[0].bindings.find((b) => b.path[1] === path)?.value.source, 'booking');
    // DEFECT 2's skip is permanent: no Task is a bare command of the page.
    const model = (0, index_js_1.normalizeApplicationPackage)(d);
    (0, surface_composition_js_2.validateSurfaceCompositions)(model);
});
(0, node_test_1.default)('a booking value names an active slot of the page’s record type', () => {
    const d = structuredClone(authored(rental));
    const confirm = tasksOf(pageOf(d, 'rental_order'))[1];
    confirm.conditions[0].value.slotId =
        `${NS}:slot.custom_rental_order_missing`;
    strict_1.default.throws(() => (0, surface_composition_js_2.validateSurfaceCompositions)((0, index_js_1.normalizeApplicationPackage)(d)), /CANON_SCHEMA_INVALID/u);
});
(0, node_test_1.default)('a Task whose booking values name two roles, or not the role of its first step, is refused', () => {
    const d = structuredClone(authored(roleChain(['Van', 'Installer', 'Service visit'], 'service_visit', [
        ['van', 'van', 'Van'],
        ['installer', 'installer_1', 'First installer'],
    ])));
    const tasksIn = (model) => (pageOf(model, 'service_visit')?.actions ?? []).filter((a) => /_(van|installer_1)_(hold|confirm|cancel)$/u.test(String(a.actionId)));
    const tasks = tasksIn(d);
    const slotOf = (task) => task.conditions[0].value.slotId;
    const van = tasks[1];
    const installer = tasks[4];
    strict_1.default.equal(tasks.length, 6);
    strict_1.default.notEqual(slotOf(van), slotOf(installer));
    const refuses = (model) => {
        let thrown;
        try {
            (0, surface_composition_js_2.validateSurfaceCompositions)((0, index_js_1.normalizeApplicationPackage)(model));
        }
        catch (error) {
            thrown = error;
        }
        strict_1.default.ok(thrown, 'a Task that books one role while reading another was accepted');
        strict_1.default.match(JSON.stringify(thrown.diagnostics), /reads the bookings of one role, the role its first step books/u);
    };
    // One role on the condition, another on the step's binding.
    const mixed = structuredClone(d);
    const mixedVan = tasksIn(mixed)[1];
    mixedVan.conditions[0].value.slotId =
        slotOf(installer);
    refuses(mixed);
    // Every booking value names the other role than the step's operation.
    const other = structuredClone(d);
    const otherVan = tasksIn(other)[1];
    for (const value of [
        ...otherVan.conditions.map((c) => c.value),
        ...otherVan.steps.flatMap((s) => s.bindings.map((b) => b.value)),
    ])
        if (value.source === 'booking')
            value.slotId = slotOf(installer);
    refuses(other);
});
(0, node_test_1.default)('tasks per role for rental, repair, distribution, logistics, handyman; labels follow renamed roles', () => {
    const cases = [
        roleChain(['Excavator', 'Hire'], 'hire', [
            ['excavator', 'unit', 'Excavator'],
        ]),
        roleChain(['Bay', 'Repair job'], 'repair_job', [
            ['bay', 'bay', 'Workshop bay'],
        ]),
        roleChain(['Dock', 'Shipment'], 'shipment', [
            ['dock', 'dock', 'Loading dock'],
        ]),
        roleChain(['Truck', 'Trip'], 'trip', [['truck', 'truck', 'Truck']]),
        roleChain(['Van', 'Installer', 'Service visit'], 'service_visit', [
            ['van', 'van', 'Van'],
            ['installer', 'installer_1', 'First installer'],
            ['installer', 'installer_2', 'Second installer'],
        ]),
    ];
    const labels = cases.map((chain) => {
        const owner = chain.at(-1).choices.owner.entityId.split('custom_')[1];
        return pageOf(authored(chain), owner).actions.map((a) => a.label);
    });
    strict_1.default.deepEqual(labels, [
        ['Hold Excavator', 'Confirm Excavator', 'Cancel Excavator'],
        ['Hold Workshop bay', 'Confirm Workshop bay', 'Cancel Workshop bay'],
        ['Hold Loading dock', 'Confirm Loading dock', 'Cancel Loading dock'],
        ['Hold Truck', 'Confirm Truck', 'Cancel Truck'],
        [
            'Hold Van',
            'Confirm Van',
            'Cancel Van',
            'Hold First installer',
            'Confirm First installer',
            'Cancel First installer',
            'Hold Second installer',
            'Confirm Second installer',
            'Cancel Second installer',
        ],
    ]);
    // Three roles share one bookings read on the owner.
    const visit = authored(cases[4]);
    strict_1.default.equal(visit.queries.filter((q) => String(q.queryId).endsWith('custom_service_visit_bookings')).length, 1);
});
(0, node_test_1.default)('a booking.slot/v1 chain recorded on base 79fdcdac3 replays to the digest generated there', () => {
    const recorded = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json'), 'utf8'));
    strict_1.default.equal(recorded.base, '79fdcdac3');
    const slot = recorded.chain.at(-1);
    strict_1.default.equal('taskIds' in slot.choices, false, 'not a v1 patch');
    const canonical = (value) => Array.isArray(value)
        ? value.map(canonical)
        : value && typeof value === 'object'
            ? Object.fromEntries(Object.keys(value)
                .sort()
                .map((key) => [key, canonical(value[key])]))
            : value;
    strict_1.default.equal((0, node_crypto_1.createHash)('sha256')
        .update(JSON.stringify(canonical(authored(recorded.chain))))
        .digest('hex'), recorded.digest, 'the authored package of a v1 chain moved from what base generated');
});
(0, node_test_1.default)('a booking.slot/v2 chain recorded on base 79fdcdac3 replays to its own bytes and revision', () => {
    const recorded = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json'), 'utf8'));
    strict_1.default.equal(recorded.base, '79fdcdac3');
    const slot = recorded.chain.at(-1);
    strict_1.default.ok('taskIds' in slot.choices && 'bookings' in slot.choices);
    strict_1.default.equal('changeInterval' in slot.choices.operationIds, false, 'not a v2 patch');
    // The revision recorded in the fixture is the one the v2 domain derives.
    strict_1.default.equal(slot.slotRevision, 'northstar.app:revision.bs_9bd18c82078ebf7ce985a0c17556770125205f53f22d1123398d96f161867009');
    strict_1.default.equal((0, booking_slot_js_1.slotRevision)(slot.slotId, slot.choices), slot.slotRevision);
    const canonical = (value) => Array.isArray(value)
        ? value.map(canonical)
        : value && typeof value === 'object'
            ? Object.fromEntries(Object.keys(value)
                .sort()
                .map((key) => [key, canonical(value[key])]))
            : value;
    strict_1.default.equal((0, node_crypto_1.createHash)('sha256')
        .update(JSON.stringify(canonical(authored(recorded.chain))))
        .digest('hex'), recorded.digest, 'the authored package of a v2 chain moved from what was recorded');
});
(0, node_test_1.default)('a booking.slot/v1 patch replays to its bytes with no Tasks; addBookingSlotTasks adds them', async () => {
    const v2 = rental.at(-1);
    const choices = { ...v2.choices };
    delete choices.taskIds;
    delete choices.bookings;
    // BOOKING-SLOT-2: the drafter records booking.slot/v3 (Change hours); a
    // v1 role had Hold, Confirm and Cancel only.
    choices.operationIds = Object.fromEntries(Object.entries(choices.operationIds).filter(([verb]) => verb !== 'changeInterval'));
    const v1 = booking_slot_js_1.BookingSlotPatch.parse({
        ...v2,
        choices,
        slotRevision: (0, booking_slot_js_1.slotRevision)(v2.slotId, choices),
    });
    strict_1.default.notEqual(v1.slotRevision, v2.slotRevision);
    const withoutTasks = authored([...rental.slice(0, -1), v1]);
    strict_1.default.deepEqual(tasksOf(pageOf(withoutTasks, 'rental_order')), []);
    strict_1.default.equal(withoutTasks.queries.some((q) => String(q.queryId).endsWith('_bookings')), false);
    const add = (0, booking_slot_js_1.draftBookingSlotTasks)([v1], {
        kind: 'addBookingSlotTasks',
        bookingSlotTasks: { action: 'add', slotId: v1.slotId },
    });
    const chain = [...rental.slice(0, -1), v1, add];
    const after = authored(chain);
    strict_1.default.deepEqual(tasksOf(pageOf(after, 'rental_order')).map((t) => t.label), ['Hold Equipment', 'Confirm Equipment', 'Cancel Equipment']);
    // The same Tasks and read as a v2 role writes.
    strict_1.default.deepEqual(tasksOf(pageOf(after, 'rental_order')), tasksOf(pageOf(authored(rental), 'rental_order')));
    const compiled = await compile(chain);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 1500));
});
const lifecycleOn = (entity) => ({
    kind: 'declareLifecycle',
    entity,
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Reserved' }],
    transitions: [{ from: 'Draft', label: 'Reserve', to: 'Reserved' }],
});
(0, node_test_1.default)('lifecycle on the owner type compiles', async () => {
    // Role first, then a lifecycle on the owner; and the lifecycle first.
    const after = [...rental, lifecycleOn(ent('rental_order'))];
    const types = rental.slice(0, 2);
    const first = roleChain(['Equipment', 'Rental order'], 'rental_order', [
        ['equipment', 'equipment', 'Equipment'],
    ]).slice(2);
    const before = [...types, lifecycleOn(ent('rental_order')), ...first];
    for (const chain of [after, before]) {
        const d = authored(chain);
        // Only plain q0 reads grow a state column; the bookings read is skipped.
        const bookings = d.queries.find((q) => q.queryId === `${NS}:query.custom_rental_order_bookings`);
        strict_1.default.ok(bookings.readModel);
        const compiled = await compile(chain);
        strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 1500));
    }
});
// ---- the generic Task pieces ----
const live = (state, title = 'U-7', groupId = null) => ({
    status: 'ready',
    zone: 'Europe/Berlin',
    slots: new Map([
        [
            SLOT,
            {
                bookingId: 'b-1',
                revision: 1,
                slotId: SLOT,
                groupId,
                state,
                agreed: {
                    start: '2031-03-04T08:00:00+00:00',
                    end: '2031-03-04T11:00:00+00:00',
                },
                resourceId: title ? 'r-7' : null,
                deadline: '2031-03-04T07:15:00+00:00',
            },
        ],
    ]),
    titles: new Map(title ? [['b-1', title]] : []),
});
const none = {
    status: 'ready',
    zone: 'Europe/Berlin',
    slots: new Map(),
    titles: new Map(),
};
function pageData(bookings) {
    return {
        record: { recordId: 'o-1', revision: 3, values: {} },
        fields: { record: {}, cells: {} },
        fieldsFailed: false,
        children: [],
        selections: {},
        selected: null,
        selectedDatasetId: null,
        url: '/',
        scope: 'c-1',
        offeredActionIds: new Set(),
        ...(bookings ? { bookings } : {}),
    };
}
const offered = (bookings) => tasksOf(pageOf(authored(rental), 'rental_order'))
    .filter((t) => (0, surface_composition_js_1.taskConditionsHold)(t, pageData(bookings)))
    .map((t) => t.label);
(0, node_test_1.default)('without the bookings read no Hold, Book, Confirm or Cancel is offered and the page says so, with the sentence for its cause', () => {
    strict_1.default.deepEqual(offered(none), ['Hold Equipment']);
    strict_1.default.deepEqual(offered(live('hold')), [
        'Confirm Equipment',
        'Cancel Equipment',
    ]);
    strict_1.default.deepEqual(offered(live('confirmed')), ['Cancel Equipment']);
    strict_1.default.deepEqual(offered(live('inUse')), []);
    strict_1.default.deepEqual(offered(live('hold', 'U-7', 'g-1')), []);
    const composition = pageOf(authored(rental), 'rental_order');
    for (const [cause, sentence] of [
        ['permission', "You cannot see this Rental order's bookings."],
        [
            'usageLimit',
            'This Rental order has more booking records than can be shown here, so booking is switched off on this page. Ask your administrator.',
        ],
        [
            'failed',
            "This Rental order's bookings could not be read just now. Try again.",
        ],
    ]) {
        const unavailable = { status: 'unavailable', cause };
        strict_1.default.deepEqual(offered(unavailable), [], 'an unreadable bookings read offered a booking Task');
        strict_1.default.ok((0, booking_task_js_1.bookingNotices)({}, composition, unavailable, 'Rental order')
            .map((n) => n.sentence)
            .includes(sentence), cause);
    }
    // A page that never read the bookings offers none either.
    strict_1.default.deepEqual(offered(undefined), []);
});
(0, node_test_1.default)('a usage-limit answer says so and not "You cannot see"', () => {
    const cause = (0, booking_task_js_1.bookingReadCause)(new Error('booking.usageLimit'));
    strict_1.default.equal(cause, 'usageLimit');
    const page = (0, booking_task_js_1.bookingNotices)({}, pageOf(authored(rental), 'rental_order'), { status: 'unavailable', cause }, 'Rental order')
        .map((n) => n.sentence)
        .join(' ');
    strict_1.default.match(page, /more booking records than can be shown here/u);
    strict_1.default.doesNotMatch(page, /You cannot see/u);
    strict_1.default.equal((0, booking_task_js_1.bookingReadCause)(new semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError(`${NS}:query.x`, {
        release: { releaseId: 'r', contentHash: 'h' },
    })), 'permission');
    strict_1.default.equal((0, booking_task_js_1.bookingReadCause)(new Error('connection reset')), 'failed');
});
(0, node_test_1.default)('confirm review without a readable unit title does not render', () => {
    const shown = (0, booking_task_js_1.bookingReview)(live('hold'), SLOT, 'Equipment');
    strict_1.default.ok('unit' in shown);
    strict_1.default.deepEqual([shown.unit, shown.hours, shown.held], ['U-7', '2031-03-04 09:00 – 2031-03-04 12:00', 'held until 08:15']);
    strict_1.default.equal(shown.deadline, '2031-03-04T07:15:00+00:00');
    const hidden = (0, booking_task_js_1.bookingReview)(live('hold', null), SLOT, 'Equipment');
    strict_1.default.deepEqual(hidden, {
        refusal: 'You cannot see which Equipment this booking holds, so it cannot be confirmed here.',
    }, 'a booking was offered for confirmation without its unit');
    for (const [operation, word] of [
        ['start', 'handed over'],
        ['return', 'returned'],
    ])
        strict_1.default.equal((0, booking_task_js_1.bookingReview)(live('hold', null), SLOT, 'Equipment', operation).refusal, `You cannot see which Equipment this booking holds, so it cannot be ${word} here.`);
    strict_1.default.throws(() => (0, booking_task_js_1.bookingValue)(live('hold', null), SLOT, 'resource'));
});
(0, node_test_1.default)('daylight-saving overlap asks which offset', () => {
    // 02:30 happens twice in Berlin on 26 Oct 2031.
    const asked = (0, booking_task_js_1.resolveInterval)({
        start: '2031-10-26T02:30',
        end: '2031-10-26T05:00',
        startOffset: '',
        endOffset: '',
    }, 'Europe/Berlin');
    strict_1.default.equal(asked.kind, 'problem', 'an overlap was resolved silently');
    strict_1.default.ok(asked.kind === 'problem');
    strict_1.default.match(asked.problem, /^Which 02:30\?/u);
    strict_1.default.deepEqual(asked.offsets.start, [7200, 3600]);
    const chosen = (0, booking_task_js_1.resolveInterval)({
        start: '2031-10-26T02:30',
        end: '2031-10-26T05:00',
        startOffset: '3600',
        endOffset: '',
    }, 'Europe/Berlin');
    strict_1.default.deepEqual(chosen, {
        kind: 'value',
        value: JSON.stringify({
            kind: 'time',
            start: '2031-10-26T02:30',
            end: '2031-10-26T05:00',
            startOffsetSeconds: 3600,
        }),
    });
    strict_1.default.equal((0, booking_task_js_1.shownInterval)(chosen.kind === 'value' ? chosen.value : '', 'Europe/Berlin'), '2031-10-26 02:30 (UTC+01:00) – 2031-10-26 05:00 (Europe/Berlin)');
    // A gap is named; End must follow Start; an ordinary day needs no offset.
    const gap = (0, booking_task_js_1.resolveInterval)({
        start: '2031-03-30T02:30',
        end: '2031-03-30T05:00',
        startOffset: '',
        endOffset: '',
    }, 'Europe/Berlin');
    strict_1.default.ok(gap.kind === 'problem' &&
        /02:30 does not exist on that day in Europe\/Berlin/u.test(gap.problem));
    const backwards = (0, booking_task_js_1.resolveInterval)({
        start: '2031-03-04T12:00',
        end: '2031-03-04T09:00',
        startOffset: '',
        endOffset: '',
    }, 'Europe/Berlin');
    strict_1.default.ok(backwards.kind === 'problem' &&
        backwards.problem === 'End must be after Start.');
    strict_1.default.deepEqual((0, booking_task_js_1.resolveInterval)({
        start: '2031-03-04T09:00',
        end: '2031-03-04T12:00',
        startOffset: '',
        endOffset: '',
    }, 'Europe/Berlin'), {
        kind: 'value',
        value: '{"kind":"time","start":"2031-03-04T09:00","end":"2031-03-04T12:00"}',
    });
});
const words = {
    unit: 'U-7',
    owner: 'Rental order',
    role: 'Equipment',
    zone: 'Europe/Berlin',
    pinnedDeadline: '2031-03-04T07:15:00+00:00',
    verb: 'confirm',
};
(0, node_test_1.default)('every booking refusal has a plain sentence', () => {
    const codes = [
        ...Object.keys(booking_task_js_1.BOOKING_REFUSALS),
        'booking.closed',
        'booking.endpointUnavailable',
    ];
    for (const code of codes)
        for (const operation of ['hold', 'confirm', 'cancel']) {
            const refusal = (0, booking_task_js_1.bookingRefusal)(code, operation, words, Date.now());
            strict_1.default.ok(refusal, code);
            strict_1.default.doesNotMatch(refusal.sentence, /booking\.[A-Za-z]|\{|\}/u, code);
        }
    // Confirm after expiry says the hold ran out (the deadline pinned at review).
    strict_1.default.equal((0, booking_task_js_1.bookingRefusal)('booking.closed', 'confirm', words, Date.parse('2031-03-04T07:16:00Z'))?.sentence, 'The hold on U-7 ran out at 08:15. Hold it again.');
    strict_1.default.equal((0, booking_task_js_1.bookingRefusal)('booking.closed', 'confirm', words, Date.parse('2031-03-04T07:00:00Z'))?.sentence, 'This booking was already closed by someone else. Nothing was changed.');
    // Another order's booking (BOOKING-SLOT-1 test P's answer) has its own sentence.
    strict_1.default.equal((0, booking_task_js_1.bookingRefusal)('booking.endpointUnavailable', 'cancel', words, 0)?.sentence, "This booking is not this Rental order's, or it can no longer be found. Nothing was changed; reload the Rental order.");
    strict_1.default.equal((0, booking_task_js_1.bookingRefusal)('booking.noLongerAvailable', 'hold', words, 0)
        ?.returnsToEntry, true);
    strict_1.default.equal((0, booking_task_js_1.bookingCode)(Object.assign(new Error('wrapped'), {
        cause: new Error('booking.closed'),
    })), 'booking.closed');
});
(0, node_test_1.default)('a moved start on a handed-over booking names the hand-over (BOOKING-START-GUARD-1)', () => {
    const refusal = Object.assign(new Error('booking.startHandedOver'), {
        handedOverAt: '2031-03-04T08:30:00.000Z',
    });
    const at = (0, booking_task_js_1.bookingHandedOverAt)(Object.assign(new Error('wrapped'), { cause: refusal }));
    strict_1.default.equal(at, '2031-03-04T08:30:00.000Z');
    strict_1.default.equal((0, booking_task_js_1.bookingRefusal)((0, booking_task_js_1.bookingCode)(refusal), 'changeInterval', { ...words, handedOverAt: at }, 0)?.sentence, 'This booking was handed over on 2031-03-04 09:30; its start can no longer change. To change when it actually went out, correct the hand-over.');
    // Without the instant (the database's refusal alone) the sentence stands.
    strict_1.default.equal((0, booking_task_js_1.bookingRefusal)('booking.startHandedOver', 'changeInterval', words, 0)
        ?.sentence, 'This booking was handed over; its start can no longer change. To change when it actually went out, correct the hand-over.');
    strict_1.default.equal((0, booking_task_js_1.bookingHandedOverAt)(new Error('booking.closed')), null);
});
(0, node_test_1.default)("a non-booking Task's refused step keeps 'Retry same request'", () => {
    // T6 reads only booking codes with a sentence; every other refusal keeps
    // the Task's ordinary refusal and its retry (surface-composition.ts).
    strict_1.default.equal((0, booking_task_js_1.bookingCode)(new Error('SEMANTIC_OPERATION_INPUT_INVALID')), null);
    strict_1.default.equal((0, booking_task_js_1.bookingCode)(new Error('stock.insufficient')), null);
    strict_1.default.equal((0, booking_task_js_1.bookingRefusal)('booking.somethingNew', 'hold', words, 0), null);
    const source = (0, node_fs_1.readFileSync)('apps/web/src/surface-composition.ts', 'utf8');
    strict_1.default.match(source, /value="retry">Retry same request<\/button>/u);
});
(0, node_test_1.default)('BOOKING-TIMES-1: a stated time is one instant of the business zone, read back from that instant', () => {
    const zone = 'Europe/Berlin';
    const at = (0, booking_task_js_1.resolveWhen)('2031-03-04T09:00', '', zone);
    strict_1.default.deepEqual(at, { kind: 'value', instant: '2031-03-04T08:00:00.000Z' });
    strict_1.default.equal((0, booking_task_js_1.whenWords)('start', '2031-03-04T08:00:00.000Z', zone), 'Handed over on Tuesday 4 March 2031 at 09:00 (Europe/Berlin).');
    // 02:30 happens twice on 26 October 2031: asked, never guessed, and the
    // confirmation says which one was chosen.
    const twice = (0, booking_task_js_1.resolveWhen)('2031-10-26T02:30', '', zone);
    strict_1.default.ok(twice.kind === 'problem');
    strict_1.default.match(twice.problem, /^Which 02:30\?/u);
    for (const [offset, instant, label] of [
        ['7200', '2031-10-26T00:30:00.000Z', 'UTC+02:00'],
        ['3600', '2031-10-26T01:30:00.000Z', 'UTC+01:00'],
    ]) {
        strict_1.default.deepEqual((0, booking_task_js_1.resolveWhen)('2031-10-26T02:30', offset, zone), {
            kind: 'value',
            instant,
        });
        strict_1.default.equal((0, booking_task_js_1.whenWords)('return', instant, zone), `Came back on Sunday 26 October 2031 at 02:30 ${label} (Europe/Berlin).`);
    }
    // An offset left over from such a time does not move another one.
    strict_1.default.deepEqual((0, booking_task_js_1.resolveWhen)('2031-03-04T09:00', '7200', zone), at);
    const gap = (0, booking_task_js_1.resolveWhen)('2031-03-30T02:30', '', zone);
    strict_1.default.ok(gap.kind === 'problem' && /does not exist/u.test(gap.problem));
    strict_1.default.equal((0, booking_task_js_1.resolveWhen)('soon', '', zone).kind, 'problem');
    strict_1.default.equal((0, booking_task_js_1.resolveWhen)('2031-03-04T09:00', '', null).kind, 'problem');
    strict_1.default.deepEqual((0, booking_task_js_1.resolveWhen)('', '', zone), { kind: 'empty' });
    strict_1.default.equal((0, booking_task_js_1.whenWords)('return', null, zone), 'Came back at the moment this is confirmed.');
});
(0, node_test_1.default)('BOOKING-TIMES-1: the time is asked only where it is sent whole and shown back', () => {
    const booking = {
        bindingVersion: 'booking.fulfilment/v1',
        kind: 'unit',
        operation: 'start',
    };
    const step = {
        stepId: 'one',
        operation: { targetId: 'x:operation.out' },
        bindings: [
            {
                path: ['arguments', 'reason'],
                value: { source: 'input', inputId: 'x:input.note' },
            },
        ],
    };
    const asked = (over = {}, bound = {}) => (0, booking_task_js_1.statableMove)({ steps: [step], ...over }, { ...booking, ...bound });
    strict_1.default.deepEqual(asked(), {
        stepId: 'one',
        operation: 'start',
        noteInputId: 'x:input.note',
    });
    strict_1.default.equal(asked({}, { operation: 'return', kind: 'pool' })?.operation, 'return');
    const timed = {
        path: ['arguments', 'effectiveAt'],
        value: { source: 'input', inputId: 'x:input.at' },
    };
    for (const [over, bound] of [
        [{ steps: [step, step] }],
        [{ steps: [{ ...step, each: 'lines' }] }],
        [{ steps: [{ ...step, bindings: [] }] }],
        [{ steps: [{ ...step, bindings: [...step.bindings, timed] }] }],
        [{ presentation: { task: {} } }],
        [{}, { kind: 'class' }],
        [{}, { operation: 'swap' }],
        [{}, { bindingVersion: 'booking.kit/v1' }],
    ])
        strict_1.default.equal(asked(over, bound), null, JSON.stringify([over, bound]));
});
(0, node_test_1.default)('BOOKING-TIMES-1: only a refusal of a stated time returns to the field', () => {
    const words = {
        unit: 'U-7',
        owner: 'visit',
        role: 'Van',
        zone: null,
        pinnedDeadline: null,
        verb: 'return',
    };
    const of = (code, stated) => (0, booking_task_js_1.bookingRefusal)(code, 'return', { ...words, stated }, 0);
    for (const code of [
        'booking.effectiveTimeOutsideBound',
        'booking.inconsistentTimeline',
        'booking.historicalOverlap',
        'booking.stockPeriodClosed',
        'booking.stockShortThen',
        'booking.beforeBooksStart',
        'booking.invalidEffectiveTime',
        'booking.invalidStart',
    ]) {
        strict_1.default.ok(of(code, true).besideTime, code);
        strict_1.default.ok(of(code, true).returnsToEntry, code);
        strict_1.default.equal(of(code, false).besideTime, undefined, code);
        strict_1.default.equal(of(code, false).returnsToEntry, false, code);
    }
    strict_1.default.equal(of('booking.capacityTaken', true).besideTime, undefined);
});
