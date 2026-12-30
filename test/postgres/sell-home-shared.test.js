"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-642 (estimate 150 s)
/**
 * SELL-HOME-1: a van that two companies share. What one company's trip has is
 * never named to the other, before the yes and at the press; it is refused all
 * the same. Its times are told also where no company's calendar can say them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const proof2_repair_world_js_1 = require("../helpers/proof2-repair-world.js");
const sell_home_steps_js_1 = require("../helpers/sell-home-steps.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const VAN = 'custom_vans';
const TRIP = 'custom_trips';
const named = { label: 'Name', type: 'text', required: true };
const steps = [
    {
        name: 'Vans that every company uses, and trips of one company',
        draft: () => (0, three_in_one_setup_js_1.set)([
            {
                kind: 'addRecordType',
                label: 'Vans',
                companyOwnership: 'tenantShared',
                fields: [named],
            },
            {
                kind: 'declareLifecycle',
                entity: (0, proof_names_js_1.entity)(VAN),
                initial: 'In use',
                states: [
                    { label: 'In use' },
                    { label: 'Retired', role: 'blocked' },
                    { label: 'Noted' },
                ],
                transitions: [
                    { label: 'Retire', from: 'In use', to: 'Retired' },
                    { label: 'Note', from: 'In use', to: 'Noted' },
                ],
            },
            (0, three_in_one_setup_js_1.recordType)('Trips', [named]),
        ]),
    },
    {
        name: 'A trip books a van',
        draft: (authored) => {
            const resources = (0, index_js_1.bookableResourceTargets)(authored);
            const resource = (0, index_js_1.draftBookableResource)(resources, {
                kind: 'declareBookableResource',
                bookableResource: { action: 'declare', entityId: (0, proof_names_js_1.entity)(VAN) },
            });
            return (0, three_in_one_setup_js_1.set)([
                resource,
                (0, index_js_1.draftBookingSlot)(resources, (0, index_js_1.bookingOwnerTargets)(authored), {
                    kind: 'declareBookingSlot',
                    bookingSlot: {
                        action: 'declare',
                        ownerEntityId: (0, proof_names_js_1.entity)(TRIP),
                        resourceEntityId: (0, proof_names_js_1.entity)(VAN),
                        role: 'van',
                        roleLabel: 'Van',
                        fulfilment: 'tracked',
                        maxBackdateDays: 31,
                    },
                }, [resource]),
            ]);
        },
    },
    {
        name: 'Retired only while free',
        draft: () => (0, sell_home_steps_js_1.free)('Retire', undefined, undefined, VAN),
    },
    {
        name: 'The older rule, as a warning',
        draft: () => ({
            kind: 'guardMove',
            entity: (0, proof_names_js_1.entity)(VAN),
            action: 'Note',
            requires: { kind: 'notBooked' },
            otherwise: 'warn',
        }),
    },
];
(0, node_test_1.default)('a van two companies share', { timeout: 600_000 }, (t) => (0, proof2_repair_world_js_1.withRepairWorld)('sell-home-shared', steps, async (w) => {
    const north = w.over(await w.secondCompany('North', 'NORTH'));
    const { runtime } = w.app;
    const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
    const van = async (name) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await w.press(`${VAN}_create`, {
            recordId,
            values: { [(0, proof_names_js_1.field)(`${VAN}_name`)]: name },
        });
        return recordId;
    };
    const day = (n) => `${new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)}T09:00`;
    /** A trip of the company that holds the van. */
    const held = async (of, name, resourceId, interval) => {
        const trip = await of.create(TRIP, { name });
        const done = await of.press(`${TRIP}_van_hold`, {
            ...(await of.onRecord(TRIP, trip)),
            arguments: { resourceId, quantity: '1', interval },
        });
        return done.capabilityResult;
    };
    const op = (action) => `${proof_names_js_1.N}operation.${VAN}_action_${action}`;
    const stop = (id, company) => runtime.entry.run(manager, (view) => runtime.operationGateway.previewMoveStop(view, op('retire'), id, company));
    const warned = async (action, id, company) => (await runtime.entry.run(manager, (view) => runtime.operationGateway.previewMoveWarnings(view, op(action), id, company))).join(' ');
    const retire = async (id) => (0, proof_hire_stock_js_1.refusal)(w.press(`${VAN}_action_retire`, {
        recordId: id,
        expectedRevision: await w.revision(VAN, id),
    }));
    await t.test('what another company has it for is named to nobody here', async () => {
        const id = await van('Van 1');
        await held(north, 'Secret trip', id, {
            kind: 'time',
            start: day(3),
            end: day(4),
        });
        const own = await stop(id, north.company);
        strict_1.default.match(String(own), /Trips Secret trip, held, /u);
        for (const said of [
            await stop(id, agent_world_js_1.COMPANY),
            await retire(id),
            await warned('note', id, agent_world_js_1.COMPANY),
        ]) {
            strict_1.default.doesNotMatch(String(said), /Secret trip|\d{4}-\d\d-\d\d/u, 'a trip of the other company was named');
            strict_1.default.match(String(said), /not shown to you|You cannot see/u);
        }
    });
    await t.test('booked from now: refused in words, without a company', async () => {
        const id = await van('Van 2');
        await held(north, 'Now', id, { kind: 'now', end: day(1) });
        strict_1.default.match(await retire(id), /MODULE_TRANSITION_GUARD_REFUSED .*Van 2 is not free: a record that is not shown to you/u);
    });
    await t.test('a time out of service is said and stops nothing', async () => {
        const id = await van('Van 3');
        const { bookingId } = await held(w, 'Garage', id, {
            kind: 'time',
            start: day(3),
            end: day(4),
        });
        // No change of Customize records such a time yet: the engine's own row.
        const db = await w.pool.connect();
        try {
            await db.query("SET session_replication_role='replica'");
            const { rowCount } = await db.query(`UPDATE platform.booking_commitments SET state='confirmed',binding=jsonb_set(binding,'{operation}','"recordOutage"') WHERE booking_id=$1`, [bookingId]);
            strict_1.default.equal(rowCount, 1);
        }
        finally {
            await db.query("SET session_replication_role='origin'");
            db.release();
        }
        strict_1.default.match(await warned('retire', id, null), /Van 3 is recorded as out of service: \d{4}-\d\d-\d\d \d\d:\d\d(?: UTC)? to \d{4}-\d\d-\d\d \d\d:\d\d(?: UTC)?\./u);
        strict_1.default.equal(await retire(id), 'done');
    });
}));
