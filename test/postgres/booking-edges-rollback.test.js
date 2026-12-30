"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-446 (estimate 295 s)
/**
 * BOOKING-EDGES-1, round 5 (6): "Roll back the latest change" to a design in
 * which no action moves the unit leaves the holds unread, and coming back
 * finds none that is over: a hire that ended meanwhile and a unit that stood
 * free meanwhile. One that nothing happened to is as it was. The first day is
 * the same case: a hire that was out before has nothing until its next step.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app';
const UNIT = 'custom_loaders';
const HIRE = 'custom_hires';
const entity = (type) => `${NS}:entity.${type}`;
const named = (label) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
});
const lifecycle = (type, edges) => ({
    kind: 'declareLifecycle',
    entity: entity(type),
    initial: edges[0][1],
    states: [...new Set(edges.flatMap(([, from, to]) => [from, to]))].map((label) => ({ label, role: 'inProgress' })),
    transitions: edges.map(([label, from, to]) => ({ label, from, to })),
});
/** Loaders that a hire books; nothing on the hire moves them. */
function company() {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const patches = [
        named('Loaders'),
        named('Hires'),
        lifecycle(UNIT, [
            ['Hand out', 'Available', 'Out'],
            ['Take to check', 'Out', 'Awaiting check'],
            ['Checked', 'Awaiting check', 'Available'],
        ]),
        lifecycle(HIRE, [
            ['Start hire', 'Agreed', 'On hire'],
            ['End hire', 'On hire', 'Returned'],
            ['Check done', 'Returned', 'Finished'],
        ]),
        {
            kind: 'addLink',
            entity: entity(HIRE),
            label: 'Loader',
            target: entity(UNIT),
            required: false,
        },
    ];
    const authored = () => {
        const applied = customization.applyCustomizationPatches(base, patches);
        strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
        return applied.authored;
    };
    const resources = customization.bookableResourceTargets(authored());
    const resource = customization.draftBookableResource(resources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: entity(UNIT) },
    });
    const slot = customization.draftBookingSlot(resources, customization.bookingOwnerTargets(authored()), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: entity(HIRE),
            resourceEntityId: entity(UNIT),
            role: 'loader',
            roleLabel: 'Loader',
        },
    }, [resource]);
    patches.push(resource, slot);
    const design = authored();
    const machine = design.stateMachines.find((m) => m.entity.targetId === entity(UNIT));
    patches.push(customization.draftResourceBlock((0, booking_rules_js_1.bookingRuleTargets)(design), {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: entity(UNIT),
            fieldId: (0, booking_rules_js_1.lifecycleStateField)(String(machine.machineId)),
            values: ['out', 'awaiting_check'].map((state) => `${NS}:state.${UNIT}_${state}`),
        },
    }));
    return patches;
}
const step = (action, move, keeps = false) => ({
    kind: 'addLinkedStep',
    entity: entity(HIRE),
    action,
    link: `${NS}:relation.${HIRE}_loader`,
    operation: (0, booking_edges_world_js_1.op)(`${UNIT}_action_${move}`),
    ...(keeps ? { keeps: true } : {}),
});
const set = (patches) => ({ kind: 'changeSet', patches });
const STEPS = set([
    step('Start hire', 'hand_out'),
    step('End hire', 'take_to_check', true),
    step('Check done', 'checked'),
]);
(0, node_test_1.default)('a rollback leaves the holds unread, and coming back finds no stale one', { timeout: 1_200_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('booking-edges-rollback', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'booking-edges-rollback',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const ship = async (change) => {
                const drafted = await opened.service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await opened.service.approve(drafted.patchId);
                const live = await opened.service.activate(drafted.patchId);
                strict_1.default.equal(live.status, 'activated');
            };
            await ship(set(company()));
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database), options.databaseUrl, options.tenantSlug);
            const w = (0, booking_edges_world_js_1.edgesOver)(world);
            const make = async (name) => {
                const unit = (await world.create(UNIT, { name })).recordId;
                const hire = (await world.create(HIRE, { name: `Hire ${name}` }, { loader: unit })).recordId;
                return { unit, hire };
            };
            const press = async (id, action, outcome) => {
                const reviewed = await w.review(HIRE, id, action);
                strict_1.default.equal(reviewed.review.moveLines?.[0]?.outcome, outcome, `${action}: ${JSON.stringify(reviewed.review)}`);
                await w.confirm(HIRE, action, reviewed);
            };
            const byHand = (unit, move) => w.move(UNIT, unit, move).then(() => 'moved', (error) => String(error.code));
            // Day one: out before any action moved the unit.
            const early = await make('early');
            await w.move(UNIT, early.unit, 'hand_out');
            await w.move(HIRE, early.hire, 'start_hire');
            await ship(STEPS);
            await press(early.hire, 'end_hire', 'move');
            strict_1.default.equal(await byHand(early.unit, 'checked'), 'MODULE_RECORD_STILL_HELD');
            await press(early.hire, 'check_done', 'move');
            const [ended, freed, kept] = [
                await make('ended'),
                await make('freed'),
                await make('kept'),
            ];
            for (const one of [ended, freed, kept])
                await press(one.hire, 'start_hire', 'move');
            strict_1.default.equal((await opened.service.rollback()).status, 'rolledBack');
            // Nobody has a unit in this design: everything goes by hand.
            await w.move(HIRE, ended.hire, 'end_hire');
            await w.move(HIRE, ended.hire, 'check_done');
            strict_1.default.equal(await byHand(ended.unit, 'take_to_check'), 'moved');
            strict_1.default.equal(await byHand(freed.unit, 'take_to_check'), 'moved');
            strict_1.default.equal(await byHand(freed.unit, 'checked'), 'moved');
            strict_1.default.equal(await byHand(freed.unit, 'hand_out'), 'moved');
            strict_1.default.equal(await byHand(freed.unit, 'take_to_check'), 'moved');
            await ship(STEPS);
            const open = await pool.query('SELECT 1 FROM platform.record_holds WHERE let_go_at IS NULL');
            strict_1.default.equal(open.rowCount, 3, 'the rollback wrote to the holds');
            strict_1.default.equal(await byHand(ended.unit, 'checked'), 'moved', 'a hire that ended during the rollback still has its unit');
            strict_1.default.equal(await byHand(freed.unit, 'checked'), 'moved', 'a unit that stood free during the rollback is still held');
            await w.move(UNIT, kept.unit, 'take_to_check');
            strict_1.default.equal(await byHand(kept.unit, 'checked'), 'MODULE_RECORD_STILL_HELD', 'the rollback lost a hold nothing happened to');
            await press(kept.hire, 'end_hire', 'alreadyMoved');
            await press(kept.hire, 'check_done', 'move');
            // The hire whose unit was freed meanwhile can finish as well.
            strict_1.default.equal((await w.review(HIRE, freed.hire, 'end_hire')).review.moveLines?.[0]
                ?.outcome, 'wrongState');
            await w.move(UNIT, freed.unit, 'hand_out');
            await press(freed.hire, 'end_hire', 'move');
            await press(freed.hire, 'check_done', 'move');
            strict_1.default.equal(await byHand(freed.unit, 'hand_out'), 'moved');
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
