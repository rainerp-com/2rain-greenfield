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
// postgres-suite: postgres-205 (estimate 422 s)
/**
 * GREEN-TAG-1 (review round 3) with BOOKING-EDGES-1's stored holds: the record
 * a step opens about a unit has that unit from then on. It needs no step of
 * its own for it; finished, cancelled or archived it lets go, and it passes the
 * unit on when it opens a further record. Nobody is stuck: every record can
 * finish and every unit can become free.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const record_holds_js_1 = require("../../packages/postgres-provider/src/record-holds.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const booking_edges_exchange_js_1 = require("../helpers/booking-edges-exchange.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const returned_unit_setup_js_1 = require("../helpers/returned-unit-setup.js");
const returned_unit_world_js_1 = require("../helpers/returned-unit-world.js");
let opened;
const shared = () => (opened ??= (0, returned_unit_world_js_1.returnedUnitWorld)('returned-unit-holds', (0, booking_edges_world_js_1.edgesRelease)([], undefined, undefined, (0, returned_unit_setup_js_1.composeSecondStop)())));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const why = (run) => run.then(() => null, (error) => error.message);
/** A unit of a kind with one question, back from a customer and in check. */
async function inCheck(code) {
    const w = await shared();
    const make = await w.setting(code);
    const kind = await w.kind(`Kind ${code}`, [['Brakes hold', true]]);
    const unit = (await make.unit(`Loader ${code}`, { kind })).recordId;
    const name = `Rental ${code}`;
    const { rental, booking } = await w.rentOut(make, unit, name);
    const { opened: check } = await w.press(rental, 'return', booking);
    strict_1.default.ok(check);
    const { CHECK, TYPES } = w;
    return {
        w,
        make,
        unit,
        name,
        check,
        /** Who has the unit now, by the stored rows. */
        has: async () => (await (0, booking_edges_exchange_js_1.holds)(w, unit)).filter((row) => !row.until).map((r) => r.holder),
        byHand: () => why(w.move(TYPES.unit, unit, 'back_in_service')),
        toWorkshop: async () => (await w.move(CHECK, check, 'hand_to_the_workshop')).opened.recordId,
    };
}
const passes = (code) => `The Jobs record it opens then has Fleet units Loader ${code}, and this record no longer has it.`;
const stays = (code) => `Fleet units Loader ${code} stays In repair and this record no longer has it. Unless another record has it too, somebody who may brings it back by hand.`;
(0, node_test_1.default)('a record opened without a step of its own has the unit from the same moment, and lets go when it is finished', async () => {
    const one = await inCheck('H1');
    const { w, unit, name, check } = one;
    const { CHECK, TYPES } = w;
    strict_1.default.deepEqual(await one.has(), [check]);
    strict_1.default.deepEqual(await w.warnings(CHECK, check, 'hand_to_the_workshop'), [
        passes('H1'),
    ]);
    const job = await one.toWorkshop();
    strict_1.default.equal(await w.state(CHECK, check), 'with_the_workshop');
    strict_1.default.equal(await w.state(TYPES.job, job), 'open');
    strict_1.default.deepEqual(await one.has(), [job], 'the opened record does not have the unit');
    const [was, is] = (await (0, booking_edges_exchange_js_1.holds)(w, unit)).slice(-2);
    strict_1.default.deepEqual([was.holder, is.source], [check, 'opened']);
    strict_1.default.equal(was.until, is.from, 'the unit was nobody’s for a moment');
    strict_1.default.match((await one.byHand()) ?? 'freed', new RegExp(`Jobs ${name} still holds it`, 'u'));
    // Given up without any step: the unit stays, nobody has it, and it comes back.
    strict_1.default.deepEqual(await w.warnings(TYPES.job, job, 'give_up'), [stays('H1')]);
    await w.move(TYPES.job, job, 'give_up');
    strict_1.default.deepEqual(await one.has(), [], 'a finished record keeps its unit for ever');
    strict_1.default.equal(await one.byHand(), null);
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'available');
});
(0, node_test_1.default)('its own moves keep the hold, its own step brings the unit back, and archived it lets go', async () => {
    const one = await inCheck('H2');
    const { w, unit } = one;
    const { TYPES } = w;
    const job = await one.toWorkshop();
    const press = async (action) => w.confirm(TYPES.job, action, await w.review(TYPES.job, job, action));
    // It has the unit already where its step would take it.
    await press('take_unit_in');
    strict_1.default.deepEqual(await one.has(), [job]);
    await press('return_unit_to_service');
    strict_1.default.deepEqual(await one.has(), []);
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'available');
    const two = await inCheck('H3');
    const other = await two.toWorkshop();
    const { revision } = await w.world.read(TYPES.job, other);
    strict_1.default.deepEqual(await two.has(), [other]);
    await w.world.invoke(`${TYPES.job}_archive`, {
        recordId: other,
        expectedRevision: revision,
    });
    strict_1.default.deepEqual(await two.has(), []);
    strict_1.default.equal(await two.byHand(), null);
});
(0, node_test_1.default)('a record that opens a further one passes the unit on although it is not finished, and one without any step on the unit has it until it is', async () => {
    const one = await inCheck('H7');
    const { w, name, unit } = one;
    const { TYPES } = w;
    const job = await one.toWorkshop();
    strict_1.default.deepEqual(await w.warnings(TYPES.job, job, 'ask_for_a_second_look'), [
        'The Second looks record it opens then has Fleet units Loader H7, and this record no longer has it.',
    ]);
    const look = (await w.move(TYPES.job, job, 'ask_for_a_second_look')).opened
        .recordId;
    strict_1.default.equal(await w.state(TYPES.job, job), 'second_look');
    strict_1.default.deepEqual(await one.has(), [look], 'the record that passed the unit on still has it');
    // Its own moves are told to its hold, though none has a step on the unit.
    await w.move(returned_unit_setup_js_1.LOOK, look, 'look');
    strict_1.default.match((await one.byHand()) ?? 'the unit was freed while a record has it', new RegExp(`Second looks ${name} still holds it`, 'u'));
    await w.move(returned_unit_setup_js_1.LOOK, look, 'seen');
    strict_1.default.deepEqual(await one.has(), []);
    strict_1.default.equal(await one.byHand(), null);
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'available');
    // The job goes on without it, and may take it again.
    await w.move(TYPES.job, job, 'go_on');
    await w.confirm(TYPES.job, 'take_unit_in', await w.review(TYPES.job, job, 'take_unit_in'));
    strict_1.default.deepEqual(await one.has(), [job]);
});
(0, node_test_1.default)('a unit another job has when it comes back: said before the yes, named only to who may read it, free when all let go', async () => {
    const w = await shared();
    const { CHECK, TYPES } = w;
    const make = await w.setting('H4');
    const kind = await w.kind('Kind H4', [['Brakes hold', true]]);
    const unit = (await make.unit('Loader H4', { kind })).recordId;
    const { rental, booking } = await w.rentOut(make, unit, 'Rental H4');
    // It broke down at the customer's: a job took it while it is out.
    const first = (await make.job('Job H4', unit)).recordId;
    await w.move(TYPES.job, first, 'open');
    const press = async (type, record, action) => w.confirm(type, action, await w.review(type, record, action));
    await press(TYPES.job, first, 'take_unit_in');
    const back = (0, booking_edges_world_js_1.op)(`${TYPES.rental}_unit_return`);
    const said = () => w.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => w.world.runtime.operationGateway.previewMoveWarnings(view, back, rental, agent_world_js_1.COMPANY));
    const takes = (who) => `The Unit checks record it opens takes Fleet units Loader H4, which is not free. ${who} still holds it: it comes back when every one of them has let it go.`;
    strict_1.default.deepEqual(await said(), [takes('Jobs Job H4')]);
    await w.without(`${TYPES.job}_read`, async () => {
        strict_1.default.deepEqual(await said(), [takes('Another record you cannot see')], 'a record was named to somebody who may not read it');
    });
    const plan = await w.asked(TYPES.rental, rental, back, { yes: false });
    strict_1.default.ok(plan.shown[0].reasons?.includes(takes('Jobs Job H4')), JSON.stringify(plan.shown));
    const { opened: check } = await w.press(rental, 'return', booking);
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'in_repair');
    strict_1.default.deepEqual(await w.warnings(CHECK, check, 'hand_to_the_workshop'), [
        `${passes('H4')} Jobs Job H4 still holds it: it comes back when every one of them has let it go.`,
    ]);
    await w.move(CHECK, check, 'hand_to_the_workshop');
    const [second] = await w.named(TYPES.job, 'Rental H4');
    const now = async () => (await (0, booking_edges_exchange_js_1.holds)(w, unit)).filter((r) => !r.until).map((r) => r.holder);
    strict_1.default.deepEqual(await now(), [first, second.recordId]);
    // Each can finish, and the unit is free with the last one.
    await press(TYPES.job, first, 'return_unit_to_service');
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'in_repair');
    await press(TYPES.job, second.recordId, 'take_unit_in');
    await press(TYPES.job, second.recordId, 'return_unit_to_service');
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'available');
});
(0, node_test_1.default)('a check that lets the unit out with a note passes nothing on, also when another record keeps it in', async () => {
    const one = await inCheck('H5');
    const { w, make, unit, check } = one;
    const { CHECK, LINES, TYPES } = w;
    const other = (await make.job('Job H5', unit)).recordId;
    const press = async (type, record, action) => w.confirm(type, action, await w.review(type, record, action));
    await w.move(TYPES.job, other, 'open');
    await press(TYPES.job, other, 'take_unit_in');
    await w.answer(LINES, check, ['pass']);
    await press(CHECK, check, 'usable_with_a_note');
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'in_repair');
    strict_1.default.deepEqual(await one.has(), [other], 'a repair that holds nothing holds the unit');
    await press(TYPES.job, other, 'return_unit_to_service');
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'available');
});
(0, node_test_1.default)('the program and the database name the same links, and a customer’s answer that finishes an opened record lets go', async () => {
    const one = await inCheck('H6');
    const { w, unit } = one;
    const { CHECK, TYPES } = w;
    const job = await one.toWorkshop();
    const [release, links] = await w.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => Promise.resolve([
        view.release.releaseId,
        (0, record_holds_js_1.holdLinks)((0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload)).map((l) => [l.entityId, l.relationId, l.opened === true]),
    ]));
    const admin = new pg_1.default.Client({ connectionString: w.world.databaseUrl });
    await admin.connect();
    try {
        await admin.query('BEGIN');
        const scope = (await admin.query('SELECT tenant_id::text AS t, environment_id::text AS e FROM platform.record_holds LIMIT 1')).rows[0];
        const app = (await admin.query('SELECT platform.document_app($1,$2,$3) AS app', [scope.t, scope.e, release])).rows[0].app;
        const stored = await admin.query('SELECT jsonb_build_array(holder_type, link, opened) AS row FROM north_star_internal.record_hold_links($1)', [JSON.stringify(app)]);
        const sorted = (rows) => rows.map((row) => JSON.stringify(row)).sort();
        strict_1.default.deepEqual(sorted(stored.rows.map((r) => r.row)), sorted(links));
        strict_1.default.ok(links.some(([type, , made]) => type?.toString().endsWith(CHECK) && made));
        const answered = async () => {
            await admin.query(`SELECT north_star_internal.record_hold_answered($1,$2,$3,
           north_star_internal.booking_projection($1,$2,$4,'storageTargetPayload'),$5,$6,$7)`, [
                scope.t,
                scope.e,
                JSON.stringify(app),
                release,
                `northstar.app:entity.${TYPES.job}`,
                job,
                (0, booking_edges_world_js_1.op)(`${TYPES.job}_action_give_up`),
            ]);
            return (await admin.query('SELECT 1 FROM platform.record_holds WHERE held_id=$1 AND holder_id=$2 AND let_go_at IS NULL', [unit, job])).rowCount;
        };
        strict_1.default.equal(await answered(), 1, 'it let go before it was finished');
        await admin.query('SET LOCAL session_replication_role = replica');
        const { rows } = await admin.query(`SELECT format('%I', value->>'physicalTableName') AS at,
              (SELECT format('%I', c->>'physicalName') FROM jsonb_array_elements(value->'columns') c
                WHERE c->>'canonicalFieldId' LIKE '%:derived_state_field.%') AS field
         FROM jsonb_array_elements(north_star_internal.booking_projection($1,$2,$3,'storageTargetPayload')->'entities')
        WHERE value->>'entityId' = $4`, [scope.t, scope.e, release, `northstar.app:entity.${TYPES.job}`]);
        await admin.query(`UPDATE north_star_module.${rows[0].at} SET ${rows[0].field}=$2 WHERE record_id=$1`, [job, `northstar.app:state.${TYPES.job}_given_up`]);
        strict_1.default.equal(await answered(), 0, 'a record its customer finished keeps the unit');
    }
    finally {
        await admin.query('ROLLBACK').catch(() => undefined);
        await admin.end();
    }
});
