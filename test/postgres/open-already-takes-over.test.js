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
// postgres-suite: postgres-236 (estimate 405 s)
/**
 * BATCH-262, GREEN-TAG-1 with SERVICE-DUE-1: a step would open a job for a
 * unit whose last job is still open. No second job is made, and the open one
 * has the unit from the moment the check lets it go: a unit in repair is never
 * without the record that says so. Where another record has the unit too, it
 * stays with that one, and the page says so before the yes.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_edges_exchange_js_1 = require("../helpers/booking-edges-exchange.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const returned_unit_setup_js_1 = require("../helpers/returned-unit-setup.js");
const returned_unit_world_js_1 = require("../helpers/returned-unit-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const entity = (type) => `${agent_world_js_1.NS}:entity.${type}`;
/** A unit is looked at once a year; closing a job on it is that look. */
const YEARLY = [
    ...[
        [three_in_one_setup_js_1.TYPES.unit, 'Last looked at'],
        [three_in_one_setup_js_1.TYPES.job, 'Looked at on'],
    ].map(([type, label]) => ({
        kind: 'addField',
        entity: entity(type),
        field: { label, type: 'date', required: false },
    })),
    {
        kind: 'declareDue',
        entity: entity(three_in_one_setup_js_1.TYPES.unit),
        followUp: `${agent_world_js_1.NS}:relation.${three_in_one_setup_js_1.TYPES.job}_fleet_unit`,
        label: 'Yearly look',
        every: '365',
        unit: 'day',
        soonDays: '30',
        doneStates: [`${agent_world_js_1.NS}:state.${three_in_one_setup_js_1.TYPES.job}_closed`],
        doneDay: `${agent_world_js_1.NS}:field.${three_in_one_setup_js_1.TYPES.job}_looked_at_on`,
        startDay: `${agent_world_js_1.NS}:field.${three_in_one_setup_js_1.TYPES.unit}_last_looked_at`,
    },
];
/** And a check a person makes by hand, whose one action takes the unit out of
 * booking by its own step and opens a job. */
function company() {
    const composed = (0, returned_unit_setup_js_1.composeSecondStop)();
    const more = [
        ...YEARLY,
        {
            kind: 'extendLifecycle',
            entity: entity(returned_unit_setup_js_1.CHECK_TYPES.check),
            states: [],
            transitions: [{ label: 'Failed', from: 'New', to: 'Not usable' }],
        },
        {
            kind: 'addLinkedStep',
            entity: entity(returned_unit_setup_js_1.CHECK_TYPES.check),
            action: 'Failed',
            link: `${agent_world_js_1.NS}:relation.${returned_unit_setup_js_1.CHECK_TYPES.check}_fleet_unit`,
            operation: `${agent_world_js_1.NS}:operation.${three_in_one_setup_js_1.TYPES.unit}_action_send_to_repair`,
        },
    ];
    const applied = (0, index_js_1.applyCustomizationPatches)(composed.base, [
        ...composed.changes.map((change) => change.patch),
        ...more,
    ]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const opens = (0, returned_unit_setup_js_1.opening)({
        from: returned_unit_setup_js_1.CHECK_TYPES.check,
        action: 'Failed',
        opens: three_in_one_setup_js_1.TYPES.job,
        copies: {
            Name: 'Name',
            Customer: 'Customer',
            Currency: 'Currency',
            Location: 'Location',
            'Fleet unit': 'Fleet unit',
        },
    }).draft(applied.authored);
    return (0, booking_edges_world_js_1.edgesRelease)([...more, opens], undefined, undefined, composed);
}
let opened;
const shared = () => (opened ??= (0, returned_unit_world_js_1.returnedUnitWorld)('open-already-takes-over', company()));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
/** A returned unit in its check, and a job on it that was open before. */
async function openBefore(code) {
    const w = await shared();
    const make = await w.setting(code);
    const kind = await w.kind(`Kind ${code}`, [['Brakes hold', true]]);
    const unit = (await make.unit(`Loader ${code}`, { kind })).recordId;
    const name = `Rental ${code}`;
    const { rental, booking } = await w.rentOut(make, unit, name);
    const job = (await make.job(`Job ${code}`, unit)).recordId;
    const { opened: check } = await w.press(rental, 'return', booking);
    strict_1.default.ok(check);
    return {
        w,
        make,
        unit,
        job,
        check,
        links: {
            fleet_unit: unit,
            rental_order: rental,
            customer: make.customer,
            location: make.place,
        },
        has: async () => (await (0, booking_edges_exchange_js_1.holds)(w, unit)).filter((row) => !row.until).map((r) => r.holder),
        jobs: async () => (await w.world.list(`${agent_world_js_1.NS}:query.${three_in_one_setup_js_1.TYPES.job}_list`)).length,
        byHand: () => w.move(three_in_one_setup_js_1.TYPES.unit, unit, 'back_in_service').then(() => null, (error) => error.message),
    };
}
(0, node_test_1.default)('a job that is open already has the unit from the moment the check lets it go, and no second one is made', async () => {
    const one = await openBefore('A1');
    const { w, unit, job, check } = one;
    strict_1.default.deepEqual(await one.has(), [check]);
    const before = await one.jobs();
    strict_1.default.deepEqual(await w.warnings(w.CHECK, check, 'hand_to_the_workshop'), [
        'It opens no other Jobs record: Jobs Job A1 is open already.',
        'That Jobs record then has Fleet units Loader A1, and this record no longer has it.',
    ]);
    const result = await w.move(w.CHECK, check, 'hand_to_the_workshop');
    strict_1.default.equal(result.opened?.recordId, job, 'the step names the open job');
    strict_1.default.equal(await one.jobs(), before, 'a second job was made');
    strict_1.default.deepEqual(await one.has(), [job], 'a unit in repair is held by nobody');
    const [was, is] = (await (0, booking_edges_exchange_js_1.holds)(w, unit)).slice(-2);
    strict_1.default.equal(was.until, is.from, 'the unit was nobody’s for a moment');
    strict_1.default.match((await one.byHand()) ?? 'freed', /Jobs Job A1 still holds it/u);
    // Its own work ends it, as with a job the step had opened.
    await w.move(three_in_one_setup_js_1.TYPES.job, job, 'open');
    await w.move(three_in_one_setup_js_1.TYPES.job, job, 'give_up');
    strict_1.default.deepEqual(await one.has(), []);
    strict_1.default.equal(await one.byHand(), null);
});
(0, node_test_1.default)('where another record has the unit too, the open job does not take it, and the page says who has it', async () => {
    const one = await openBefore('A2');
    const { w, check } = one;
    const second = (await w.world.create(w.CHECK, { name: 'Second check A2', currency: 'CAD' }, one.links)).recordId;
    await w.confirm(w.CHECK, 'start_check', await w.review(w.CHECK, second, 'start_check'));
    strict_1.default.deepEqual((await one.has()).sort(), [check, second].sort());
    const [, said] = await w.warnings(w.CHECK, check, 'hand_to_the_workshop');
    strict_1.default.match(said ?? '', /^This record no longer has Fleet units Loader A2, and the Jobs record that is open already does not take it\..*Second check A2/u);
    await w.move(w.CHECK, check, 'hand_to_the_workshop');
    strict_1.default.deepEqual(await one.has(), [second], 'the open job took a unit another record has');
});
/** A free unit, a job on it that is open already, and a check made by hand. */
async function byHandCheck(code) {
    const w = await shared();
    const make = await w.setting(code);
    const kind = await w.kind(`Kind ${code}`, [['Brakes hold', true]]);
    const unit = (await make.unit(`Loader ${code}`, { kind })).recordId;
    const start = Date.now() + 40 * 24 * 3_600_000;
    const day = (offset) => `${new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Edmonton', dateStyle: 'short' }).format(new Date(start + offset * 24 * 3_600_000))}T08:00`;
    const rental = await w.agreedRental(make, `Rental ${code}`, day(0), day(1));
    const check = async (name) => (await w.world.create(w.CHECK, { name, currency: 'CAD' }, {
        fleet_unit: unit,
        rental_order: rental,
        customer: make.customer,
        location: make.place,
    })).recordId;
    return {
        w,
        unit,
        check,
        job: (await make.job(`Job ${code}`, unit)).recordId,
        has: async () => (await (0, booking_edges_exchange_js_1.holds)(w, unit))
            .filter((row) => !row.until)
            .map((r) => r.holder)
            .sort(),
        says: (id) => w.warnings(w.CHECK, id, 'failed'),
        fails: async (id) => w.confirm(w.CHECK, 'failed', await w.review(w.CHECK, id, 'failed')),
    };
}
(0, node_test_1.default)('a check whose own step puts the unit into repair gives it to the job that is open already', async () => {
    const { w, unit, job, check, has, says, fails } = await byHandCheck('B1');
    const failed = await check('Check B1');
    strict_1.default.deepEqual(await says(failed), [
        'It opens no other Jobs record: Jobs Job B1 is open already.',
        'That Jobs record then has Fleet units Loader B1, and this record no longer has it.',
    ]);
    const result = await fails(failed);
    strict_1.default.equal(result.opened?.recordId, job);
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'in_repair');
    strict_1.default.deepEqual(await has(), [job], 'a finished check keeps the unit, and the open job has nothing');
    await w.move(three_in_one_setup_js_1.TYPES.job, job, 'open');
    await w.move(three_in_one_setup_js_1.TYPES.job, job, 'give_up');
    strict_1.default.deepEqual(await has(), []);
    await w.move(three_in_one_setup_js_1.TYPES.unit, unit, 'back_in_service');
});
(0, node_test_1.default)('where the open job has the unit by its own step only the check lets go; where a third record has it the check keeps it and says so', async () => {
    const one = await byHandCheck('B2');
    await one.w.confirm(three_in_one_setup_js_1.TYPES.job, 'open_with_the_unit_in', await one.w.review(three_in_one_setup_js_1.TYPES.job, one.job, 'open_with_the_unit_in'));
    const failed = await one.check('Check B2');
    await one.fails(failed);
    strict_1.default.deepEqual(await one.has(), [one.job], 'the job lost the unit it had, or the finished check keeps it');
    const two = await byHandCheck('B3');
    const third = await two.check('Third B3');
    await two.w.confirm(two.w.CHECK, 'start_check', await two.w.review(two.w.CHECK, third, 'start_check'));
    const last = await two.check('Check B3');
    strict_1.default.match((await two.says(last))[1] ?? '', /^This record then has Fleet units Loader B3, and the Jobs record that is open already does not take it\..*Third B3/u);
    await two.fails(last);
    strict_1.default.deepEqual(await two.has(), [last, third].sort());
});
(0, node_test_1.default)('a step that opens a job waits for the key of a due job before it holds any row, as the button does', async () => {
    const { w, unit, check, fails } = await byHandCheck('B4');
    const failed = await check('Check B4');
    const admin = new pg_1.default.Pool({ connectionString: w.world.databaseUrl });
    const other = await admin.connect();
    try {
        const { rows } = await admin.query(`SELECT concat_ws('|', 'northstar.due:' || r.tenant_id, r.environment_id, $3::text, $2::text, $1::text) AS text
         FROM platform.record_creation_occurrences r WHERE r.record_id=$1::uuid LIMIT 1`, [unit, `${agent_world_js_1.NS}:relation.${three_in_one_setup_js_1.TYPES.job}_fleet_unit`, agent_world_js_1.COMPANY]);
        strict_1.default.equal(rows.length, 1, 'the unit has no scope');
        await other.query('BEGIN');
        await other.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
            rows[0].text,
        ]);
        const pressed = fails(failed);
        let waits = 0;
        for (let i = 0; i < 100 && !waits; i += 1) {
            await new Promise((resolve) => setTimeout(resolve, 50));
            waits = (await admin.query(`SELECT count(*)::int AS n FROM pg_locks l JOIN pg_stat_activity a USING (pid)
            WHERE NOT l.granted AND l.locktype='advisory' AND a.datname=current_database()`)).rows[0].n;
        }
        strict_1.default.equal(waits, 1, 'the step did not wait for the key');
        // Whoever holds the key can take the rows: nobody waits in a ring.
        const { rows: tables } = await admin.query(`SELECT DISTINCT table_name AS name FROM information_schema.columns
        WHERE table_schema='north_star_module' AND column_name='record_id'`);
        let free = 0;
        for (const { name } of tables) {
            const found = await other.query(`SELECT 1 FROM north_star_module."${name}" WHERE record_id=ANY($1::uuid[]) FOR UPDATE NOWAIT`, [[unit, failed]]);
            free += found.rowCount ?? 0;
        }
        await other.query('ROLLBACK');
        await pressed;
        strict_1.default.equal(free, 2, 'the step held a row while it waited for the key');
    }
    finally {
        await other.query('ROLLBACK').catch(() => undefined);
        other.release();
        await admin.end();
    }
});
