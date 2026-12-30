"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.won = exports.holdOn = exports.settle = exports.WRITERS = exports.viewOf = exports.refusedRelease = exports.CANCELLED = exports.OPEN = exports.STATE_FIELD = exports.live = exports.move = exports.commandIn = exports.holdIn = exports.field = exports.fresh = exports.running = exports.release = exports.worlds = exports.fixture = exports.recordType = exports.interval = exports.day = exports.PAIRS = exports.entity = exports.id = void 0;
exports.applied = applied;
exports.allocationChain = allocationChain;
exports.allocationRelease = allocationRelease;
exports.confirmedOrder = confirmedOrder;
exports.ownerTable = ownerTable;
exports.waiters = waiters;
exports.raceTwo = raceTwo;
/**
 * CI-SPEED-1: the shared world of ../postgres/resource-allocation.test.ts's parts,
 * moved here unchanged when the file was split by top-level test
 * (scripts/split-test-file.mjs). Importing it registers the suite's hooks.
 */
/**
 * RESOURCE-ALLOCATION-1 (docs/execution/packets/RESOURCE-ALLOCATION-1.md): one
 * allocation block for every owner-built resource. Three unrelated record
 * pairs are built only from Customize members (declareBookableResource,
 * declareBookingSlot, declareResourceEligibility, declareLifecycle,
 * limitBookingStates): a rental asset on a rental order, a technician on a
 * work order (matched by skill), a vehicle on a delivery. They share one
 * availability engine and one set of booking rows. The work order's
 * technician role is limited to Open with `release`, so a cancelled work
 * order keeps no technician. Controls: test/evidence/RESOURCE-ALLOCATION-1.expected-red.json.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const index_js_1 = require("../../packages/customization/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const id = (local) => `${agent_world_js_1.NS}:${local}`;
exports.id = id;
const entity = (local) => (0, exports.id)(`entity.custom_${local}`);
exports.entity = entity;
exports.PAIRS = [
    { owner: 'rental_order', resource: 'asset', role: 'asset' },
    { owner: 'work_order', resource: 'technician', role: 'technician' },
    { owner: 'delivery', resource: 'vehicle', role: 'vehicle' },
];
exports.day = '2031-05-06';
const interval = (start, end) => ({
    kind: 'time',
    start: `${exports.day}T${start}`,
    end: `${exports.day}T${end}`,
});
exports.interval = interval;
function applied(base, chain) {
    const result = (0, index_js_1.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? null : result).slice(0, 800));
    return result.authored;
}
const recordType = (label, extra = [], typed = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text' },
        ...extra.map((l) => ({ label: l, type: 'text' })),
        ...typed,
    ],
});
exports.recordType = recordType;
/** The application: three pairs through the same members, nothing else. */
function allocationChain(base) {
    const types = [
        (0, exports.recordType)('Asset'),
        (0, exports.recordType)('Technician', ['Skill']),
        (0, exports.recordType)('Vehicle', [], [{ label: 'Capacity', type: 'number' }]),
        // Days off: an owner-built record linking a technician, from and to dates.
        (0, exports.recordType)('Time off', [], [
            { label: 'From', type: 'date' },
            { label: 'To', type: 'date' },
        ]),
        {
            kind: 'addLink',
            entity: (0, exports.entity)('time_off'),
            label: 'Technician',
            target: (0, exports.entity)('technician'),
        },
        (0, exports.recordType)('Rental order'),
        (0, exports.recordType)('Work order', ['Skill']),
        (0, exports.recordType)('Delivery'),
        {
            kind: 'declareLifecycle',
            entity: (0, exports.entity)('work_order'),
            initial: 'Open',
            states: [{ label: 'Open' }, { label: 'Cancelled' }],
            transitions: [
                { label: 'Cancel', from: 'Open', to: 'Cancelled' },
                { label: 'Reopen', from: 'Cancelled', to: 'Open' },
            ],
        },
    ];
    const typed = applied(base, types);
    const chain = [...types];
    const resources = [];
    for (const pair of exports.PAIRS) {
        const resource = (0, index_js_1.draftBookableResource)((0, index_js_1.bookableResourceTargets)(typed), {
            kind: 'declareBookableResource',
            bookableResource: {
                action: 'declare',
                entityId: (0, exports.entity)(pair.resource),
            },
        });
        resources.push(resource);
    }
    const withResources = applied(base, [...chain, ...resources]);
    const slots = [];
    for (const [i, pair] of exports.PAIRS.entries())
        slots.push((0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(withResources), (0, index_js_1.bookingOwnerTargets)(withResources), {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: (0, exports.entity)(pair.owner),
                resourceEntityId: (0, exports.entity)(pair.resource),
                role: pair.role,
                roleLabel: pair.resource[0].toUpperCase() + pair.resource.slice(1),
            },
        }, [resources[i]]));
    chain.push(...resources, ...slots);
    const booked = applied(base, chain);
    // Skills: a technician is eligible only when its Skill matches the work's.
    const eligibility = (0, index_js_1.draftResourceEligibility)((0, index_js_1.customizationTargets)(booked).bookingRules, {
        kind: 'declareResourceEligibility',
        eligibility: {
            action: 'declare',
            holdOperationId: (0, exports.id)('operation.custom_work_order_technician_hold'),
            condition: {
                source: 'candidate',
                required: true,
                workFields: [(0, exports.id)('field.custom_work_order_skill')],
                fieldId: (0, exports.id)('field.custom_technician_skill'),
            },
        },
    });
    chain.push(eligibility);
    const ruled = applied(base, chain);
    // The business's policy: a technician is held while the work order is Open
    // and must be given back before it is cancelled.
    chain.push(...(0, index_js_1.draftBookingStates)((0, index_js_1.bookingStatesTargets)(ruled), {
        kind: 'limitBookingStates',
        bookingStates: {
            action: 'limit',
            slotId: (0, exports.id)('slot.custom_work_order_technician'),
            states: ['Open'],
            release: true,
        },
    }));
    // RESOURCE-ALLOCATION-1 (review fix): each resource's plan, drafted by the
    // same function the Customize form and the AI drafter use. A technician
    // works Monday to Friday 08:00-17:00 and has days off; a vehicle takes as
    // many deliveries at once as its Capacity says, and may be overbooked
    // through its own action.
    const planned = applied(base, chain);
    const offers = (0, index_js_1.customizationTargets)(planned).bookingRules;
    const off = offers.blocks
        .find((b) => b.resourceEntity === (0, exports.entity)('technician'))
        .timeOffSources.find((x) => x.entityId === (0, exports.entity)('time_off'));
    chain.push((0, index_js_1.draftResourceBlock)(offers, {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: (0, exports.entity)('technician'),
            plan: {
                calendar: { days: [1, 2, 3, 4, 5], from: '08:00', to: '17:00' },
                timeOff: {
                    entityId: off.entityId,
                    relationId: off.relationId,
                    fromFieldId: off.dates.find((d) => d.label === 'From').fieldId,
                    toFieldId: off.dates.find((d) => d.label === 'To').fieldId,
                },
            },
        },
    }), (0, index_js_1.draftResourceBlock)(offers, {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: (0, exports.entity)('vehicle'),
            plan: {
                capacityFieldId: offers.blocks.find((b) => b.resourceEntity === (0, exports.entity)('vehicle')).capacityFields[0].fieldId,
                overbook: true,
            },
        },
    }));
    // Review fix (defect 1): a Technician role added AFTER the plan, on another
    // record type. Its Hold carries no plan of its own; the plan binds the
    // technician, so the booking writer reads it from the resource.
    chain.push((0, exports.recordType)('Inspection'));
    const later = applied(base, chain);
    chain.push((0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(later), (0, index_js_1.bookingOwnerTargets)(later), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: (0, exports.entity)('inspection'),
            resourceEntityId: (0, exports.entity)('technician'),
            role: 'technician',
            roleLabel: 'Technician',
        },
    }, []));
    return chain;
}
function allocationRelease() {
    if (!exports.fixture) {
        const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
        const authored = applied(base, allocationChain(base));
        authored.package = base.package;
        exports.fixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    }
    return exports.fixture;
}
(0, node_test_1.before)(async () => {
    await new Promise((ready, failed) => {
        exports.running = (0, agent_world_js_1.withAgentWorlds)('resource-allocation', async (w) => {
            exports.worlds = w;
            ready();
            await new Promise((done) => (exports.release = done));
        }).catch(failed);
    });
});
(0, node_test_1.after)(async () => {
    (0, exports.release)?.();
    await exports.running;
});
const fresh = (name) => exports.worlds.fresh(name, allocationRelease());
exports.fresh = fresh;
const field = (local, name) => (0, exports.id)(`field.custom_${local}_${name}`);
exports.field = field;
const holdIn = async (w, owner, role, recordId, resourceId, start, end) => (await w.invoke(`custom_${owner}_${role}_hold`, {
    recordId,
    expectedRevision: (await w.read(`custom_${owner}`, recordId)).revision,
    arguments: { resourceId, quantity: '1', interval: (0, exports.interval)(start, end) },
})).capabilityResult;
exports.holdIn = holdIn;
const commandIn = async (w, owner, role, verb, recordId, booking) => w.invoke(`custom_${owner}_${role}_${verb}`, {
    recordId,
    expectedRevision: (await w.read(`custom_${owner}`, recordId)).revision,
    arguments: {
        bookingId: booking.bookingId,
        bookingRevision: booking.revision,
        ...(verb === 'cancel' ? { reason: null } : {}),
    },
});
exports.commandIn = commandIn;
const move = async (w, recordId, verb) => w.invoke(`custom_work_order_action_${verb}`, {
    recordId,
    expectedRevision: (await w.read('custom_work_order', recordId)).revision,
});
exports.move = move;
const live = (admin, recordId) => admin
    .query(`SELECT count(*)::int AS n FROM platform.booking_commitments c
         JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE o.record_id=$1 AND c.state IN ('hold','confirmed','inUse')`, [recordId])
    .then((r) => r.rows[0].n);
exports.live = live;
exports.STATE_FIELD = (0, exports.id)('derived_state_field.machine.custom_work_order');
exports.OPEN = (0, exports.id)('state.custom_work_order_open');
exports.CANCELLED = (0, exports.id)('state.custom_work_order_cancelled');
const refusedRelease = (error) => /bookingReleaseRequired|Cancel or return the booking/u.test(JSON.stringify(error, Object.getOwnPropertyNames(error)));
exports.refusedRelease = refusedRelease;
/** A work order with technician Sam held and confirmed 09:00-12:00. */
async function confirmedOrder(w) {
    const tech = await w.create('custom_technician', {
        name: 'Sam',
        skill: 'Electrical',
    });
    const order = await w.create('custom_work_order', {
        name: 'Rewire',
        skill: 'Electrical',
    });
    const held = await (0, exports.holdIn)(w, 'work_order', 'technician', order.recordId, tech.recordId, '09:00', '12:00');
    strict_1.default.equal((await (0, exports.commandIn)(w, 'work_order', 'technician', 'confirm', order.recordId, held)).outcome, 'succeeded');
    return { tech, order, booking: { bookingId: held.bookingId, revision: 2 } };
}
const viewOf = (w) => w.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => view);
exports.viewOf = viewOf;
/**
 * The writers of a lifecycle state column (the census in
 * test/architecture/record-state-writers.test.ts): each calls the single
 * state writer's check under the row lock. A capability writer's definition
 * differs only in its effect, so each is the work order's Cancel with that
 * writer's capability effect declaring the same move.
 */
exports.WRITERS = [
    'document stock (document-stock.ts)',
    'line stock (line-stock-draft.ts)',
    'fulfilment (fulfillment-lifecycle.ts)',
    'purchasing (purchasing-order-lifecycle.ts)',
    'posting (open-item-capability-executor.ts)',
    'settlement (settlement-capability-executor.ts)',
];
/** The work order's physical table, found by the record it holds. */
async function ownerTable(admin, recordId) {
    const { rows } = await admin.query(`SELECT table_name FROM information_schema.columns
      WHERE table_schema='north_star_module' AND column_name='record_id'`);
    for (const { table_name } of rows) {
        const found = await admin.query(`SELECT 1 FROM north_star_module.${JSON.stringify(table_name)} WHERE record_id=$1`, [recordId]);
        if (found.rowCount)
            return table_name;
    }
    throw new Error('no work order table');
}
/** Waits until `n` sessions of this world wait on a lock. */
async function waiters(admin, database, n) {
    for (let i = 0; i < 400; i++) {
        const { rows } = await admin.query(`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=$1 AND wait_event_type='Lock'`, [database]);
        if (rows[0].n >= n)
            return;
        await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`fewer than ${n} sessions waited`);
}
const settle = (p) => p.then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }));
exports.settle = settle;
const holdOn = async (w, owner, local, recordId, resourceId, date, start, end) => (await w.invoke(local, {
    recordId,
    expectedRevision: (await w.read(`custom_${owner}`, recordId)).revision,
    arguments: {
        resourceId,
        quantity: '1',
        interval: {
            kind: 'time',
            start: `${date}T${start}`,
            end: `${date}T${end}`,
        },
    },
})).capabilityResult;
exports.holdOn = holdOn;
/** Two holds of the same resource queued behind its diary row, then released together. */
async function raceTwo(w, admin, resourceId, a, b) {
    const gate = await admin.connect();
    try {
        await gate.query('BEGIN');
        const locked = await gate.query(`SELECT 1 FROM platform.booking_resources WHERE record_id=$1 FOR UPDATE`, [resourceId]);
        strict_1.default.equal(locked.rowCount, 1);
        const x = (0, exports.settle)(a());
        await waiters(admin, w.databaseName, 1);
        const y = (0, exports.settle)(b());
        await waiters(admin, w.databaseName, 2);
        await gate.query('COMMIT');
        return await Promise.all([x, y]);
    }
    finally {
        await gate.query('ROLLBACK').catch(() => undefined);
        gate.release();
    }
}
const won = (r) => r.ok && r.value.outcome === 'succeeded';
exports.won = won;
