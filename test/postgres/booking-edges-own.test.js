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
// postgres-suite: postgres-234 (estimate 405 s)
/**
 * BOOKING-EDGES-1, round 5: that a record has a unit is a stored fact, and the
 * owner says what a step between two stopped stages does. The designs of
 * review round 4 as an owner makes them in Customize: repairs that take a unit
 * out of a stopped stage (with "Put back", with a plain "Reopen"), a hire that
 * checks its unit itself, a hire that is not collected, a standing order. And
 * the table: written with the move or not at all, over by a cancel, an archive
 * or another unit, and right when two people press at the same moment.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const NS = 'northstar.app';
const UNIT = three_in_one_setup_js_1.TYPES.unit;
const entity = (type) => `${NS}:entity.${type}`;
/** A record type with one unit, as an owner makes it: the first stage of the
 * first action is where a record begins. */
const type = (label, edges, cancels) => {
    const id = `custom_${label.toLowerCase().replaceAll(' ', '_')}`;
    return [
        {
            kind: 'addRecordType',
            label,
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'addLink',
            entity: entity(id),
            label: 'Unit',
            target: entity(UNIT),
            required: false,
        },
        {
            kind: 'declareLifecycle',
            entity: entity(id),
            initial: edges[0][1],
            states: [...new Set(edges.flatMap(([, from, to]) => [from, to]))].map((state) => ({ label: state, role: 'inProgress' })),
            transitions: edges.map(([action, from, to]) => ({
                label: action,
                from,
                to,
                ...(action === cancels ? { cancels: true } : {}),
            })),
        },
        ...edges.flatMap(([action, , , unit, keeps]) => unit
            ? [
                {
                    kind: 'addLinkedStep',
                    entity: entity(id),
                    action,
                    link: `${NS}:relation.${id}_unit`,
                    operation: (0, booking_edges_world_js_1.op)(`${UNIT}_action_${unit}`),
                    ...(keeps === 'keeps' ? { keeps: true } : {}),
                },
            ]
            : []),
    ];
};
const REPAIR = [
    ['Start work', 'New', 'In work', 'start_repair', 'keeps'],
    ['Work done', 'In work', 'Repaired'],
    ['Finish', 'Repaired', 'Finished', 'send_to_check', 'passes'],
];
const CHANGES = [
    {
        kind: 'extendLifecycle',
        entity: entity(UNIT),
        states: [
            { label: 'Needs repair', role: 'attention' },
            { label: 'Being prepared', role: 'inProgress' },
            { label: 'Out', role: 'inProgress' },
            { label: 'Awaiting check', role: 'attention' },
        ],
        transitions: [
            { label: 'Report a fault', from: 'Available', to: 'Needs repair' },
            { label: 'Start repair', from: 'Needs repair', to: 'In repair' },
            { label: 'Stop repair', from: 'In repair', to: 'Needs repair' },
            { label: 'Send to check', from: 'In repair', to: 'Awaiting check' },
            { label: 'Checked', from: 'Awaiting check', to: 'Available' },
            { label: 'Prepare', from: 'Available', to: 'Being prepared' },
            { label: 'Put away', from: 'Being prepared', to: 'Available' },
            { label: 'Hand out', from: 'Being prepared', to: 'Out' },
            { label: 'Hand out at once', from: 'Available', to: 'Out' },
            { label: 'Take to check', from: 'Out', to: 'Awaiting check' },
            { label: 'Take back', from: 'Out', to: 'Available' },
            { label: 'Fetch for repair', from: 'Out', to: 'In repair' },
        ],
    },
    ...type('Repairs plain', REPAIR),
    ...type('Repairs back', [
        ...REPAIR,
        ['Put back', 'In work', 'New', 'stop_repair', 'passes'],
    ]),
    ...type('Repairs again', [...REPAIR, ['Reopen', 'Finished', 'New']]),
    ...type('Hires', [
        ['Start hire', 'Agreed', 'On hire', 'hand_out_at_once'],
        ['End hire', 'On hire', 'Returned', 'take_to_check', 'keeps'],
        ['Check done', 'Returned', 'Finished', 'checked'],
        ['Call off', 'On hire', 'Called off'],
    ], 'Call off'),
    ...type('Breakdowns', [
        ['Fetch', 'Reported', 'In workshop', 'fetch_for_repair', 'keeps'],
        ['Give back', 'In workshop', 'Done', 'back_in_service'],
    ]),
    ...type('Hires prepared', [
        ['Prepare unit', 'Agreed', 'Prepared', 'prepare'],
        ['Start hire', 'Prepared', 'On hire', 'hand_out', 'keeps'],
        ['End hire', 'On hire', 'Closed', 'take_back'],
        ['Not collected', 'Prepared', 'Agreed', 'put_away'],
        ['Undo return', 'Closed', 'On hire', 'hand_out_at_once'],
    ]),
    ...type('Standing orders', [
        ['Prepare unit', 'Active', 'Prepared', 'prepare'],
        ['Start hire', 'Prepared', 'On hire', 'hand_out', 'keeps'],
        ['End hire', 'On hire', 'Active', 'take_back'],
        ['Close', 'Active', 'Closed'],
    ]),
];
const STOPPED = [
    'needs_repair',
    'in_repair',
    'being_prepared',
    'out',
    'awaiting_check',
];
let opened;
const shared = () => (opened ??= (0, booking_edges_world_js_1.edgesWorld)('booking-edges-own', (0, booking_edges_world_js_1.edgesRelease)(CHANGES, STOPPED, (0, booking_edges_world_js_1.withLinkChange)(['custom_hires_prepared', 'unit']))));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const refusal = (run) => run.then(() => null, (error) => error);
const unitOf = async (w, code) => (await (await w.setting(code)).unit(`Loader ${code}`)).recordId;
const record = async (w, of, name, unit) => (await w.world.create(of, { name }, { unit })).recordId;
async function press(w, of, id, action, outcome, why = `${of} ${action}`) {
    const reviewed = await w.review(of, id, action);
    const line = reviewed.review.moveLines?.[0];
    strict_1.default.equal(line?.outcome, outcome, `${why}: ${JSON.stringify(line)}`);
    await w.confirm(of, action, reviewed);
    return line;
}
/** The unit does not leave a stopped stage by hand. */
async function kept(w, unit, by, why) {
    const error = await refusal(w.move(UNIT, unit, by));
    strict_1.default.equal(error?.code, 'MODULE_RECORD_STILL_HELD', `${why}: ${String(error)}`);
}
/** The open rows of the table for this unit, as stored. */
async function rows(w, unit) {
    const admin = new pg_1.default.Pool({ connectionString: w.world.databaseUrl });
    try {
        return (await admin.query(`SELECT holder_id::text AS holder, let_go_at IS NULL AS open, taken_by AS by
           FROM platform.record_holds WHERE held_id=$1 ORDER BY taken_at, hold_id`, [unit])).rows;
    }
    finally {
        await admin.end();
    }
}
(0, node_test_1.default)('a repair that takes its unit from a stopped stage has it until it gives it up, whatever leads back to the first stage', async () => {
    const w = await shared();
    for (const [code, of] of [
        ['O1', 'custom_repairs_plain'],
        ['O2', 'custom_repairs_back'],
        ['O3', 'custom_repairs_again'],
    ]) {
        const unit = await unitOf(w, code);
        await w.move(UNIT, unit, 'report_a_fault');
        const repair = await record(w, of, `Repair ${code}`, unit);
        await press(w, of, repair, 'start_work', 'move');
        await kept(w, unit, 'back_in_service', `${of} is at work on it`);
        if (of === 'custom_repairs_back') {
            // Put back: nobody has it, and it can be started again.
            await press(w, of, repair, 'put_back', 'move');
            strict_1.default.equal(await w.state(UNIT, unit), 'needs_repair');
            await press(w, of, repair, 'start_work', 'move');
        }
        await w.move(of, repair, 'work_done');
        await kept(w, unit, 'back_in_service', `${of} has not finished`);
        await press(w, of, repair, 'finish', 'move');
        strict_1.default.equal(await w.state(UNIT, unit), 'awaiting_check');
        strict_1.default.equal(await refusal(w.move(UNIT, unit, 'checked')), null, 'a finished repair still has its unit');
        strict_1.default.equal(await w.state(UNIT, unit), 'available');
        if (of !== 'custom_repairs_again')
            continue;
        // Reopened by a plain action it has nothing, and starts like a new one.
        await w.move(of, repair, 'reopen');
        await w.move(UNIT, unit, 'report_a_fault');
        await press(w, of, repair, 'start_work', 'move');
        await kept(w, unit, 'back_in_service', 'reopened and at work again');
    }
});
(0, node_test_1.default)('a hire that checks its unit itself can end while the unit is in repair, and nobody is stuck', async () => {
    const w = await shared();
    const HIRE = 'custom_hires';
    const BREAK = 'custom_breakdowns';
    const unit = await unitOf(w, 'O4');
    const hire = await record(w, HIRE, 'Hire O4', unit);
    const broken = await record(w, BREAK, 'Breakdown O4', unit);
    await press(w, HIRE, hire, 'start_hire', 'move');
    // The repair takes it out of the hire, and reads who has it.
    const line = await press(w, BREAK, broken, 'fetch', 'move');
    strict_1.default.deepEqual(line.heldBy, [{ entityId: entity(HIRE), recordId: hire }], 'the review does not say who else has the unit');
    await press(w, HIRE, hire, 'end_hire', 'goesOn', 'the hire could not end');
    strict_1.default.equal(await w.state(HIRE, hire), 'returned');
    strict_1.default.equal(await w.state(UNIT, unit), 'in_repair');
    await press(w, BREAK, broken, 'give_back', 'stillHeld');
    strict_1.default.equal(await w.state(UNIT, unit), 'in_repair');
    await kept(w, unit, 'back_in_service', 'the hire has yet to check it');
    // The hire is the last one: its unit comes back from where it stands.
    await press(w, HIRE, hire, 'check_done', 'move', 'the hire could not finish');
    strict_1.default.equal(await w.state(UNIT, unit), 'available');
    strict_1.default.ok((await rows(w, unit)).every((row) => !row.open));
    // The same without a second record: sent to repair by hand meanwhile.
    const next = await record(w, HIRE, 'Hire O4 next', unit);
    await press(w, HIRE, next, 'start_hire', 'move');
    await w.move(UNIT, unit, 'fetch_for_repair');
    await press(w, HIRE, next, 'end_hire', 'goesOn');
    await press(w, HIRE, next, 'check_done', 'move');
    strict_1.default.equal(await w.state(UNIT, unit), 'available');
});
(0, node_test_1.default)('“Not collected”, an undone return and a standing order do what their owner expects', async () => {
    const w = await shared();
    const HIRE = 'custom_hires_prepared';
    const unit = await unitOf(w, 'O5');
    const hire = await record(w, HIRE, 'Hire O5', unit);
    await press(w, HIRE, hire, 'prepare_unit', 'move');
    await kept(w, unit, 'put_away', 'prepared for the hire');
    await press(w, HIRE, hire, 'not_collected', 'move');
    strict_1.default.equal(await w.state(UNIT, unit), 'available');
    await press(w, HIRE, hire, 'prepare_unit', 'move');
    await press(w, HIRE, hire, 'start_hire', 'move');
    await press(w, HIRE, hire, 'end_hire', 'move');
    await press(w, HIRE, hire, 'undo_return', 'move');
    await kept(w, unit, 'take_back', 'on hire again');
    await press(w, HIRE, hire, 'end_hire', 'move');
    // Out with another hire by then: it is not taken a second time.
    const other = await record(w, HIRE, 'Hire O5 other', unit);
    await press(w, HIRE, other, 'prepare_unit', 'move');
    await press(w, HIRE, other, 'start_hire', 'move');
    const again = (await w.review(HIRE, hire, 'undo_return')).review
        .moveLines[0];
    strict_1.default.equal(again.outcome, 'wrongState', 'one unit went on two hires');
    strict_1.default.deepEqual(again.heldBy, [{ entityId: entity(HIRE), recordId: other }]);
    await press(w, HIRE, other, 'end_hire', 'move');
    const ORDER = 'custom_standing_orders';
    const order = await record(w, ORDER, 'Standing O5', unit);
    for (let round = 0; round < 2; round += 1) {
        await press(w, ORDER, order, 'prepare_unit', 'move');
        await press(w, ORDER, order, 'start_hire', 'move');
        await kept(w, unit, 'take_back', 'out on the standing order');
        await press(w, ORDER, order, 'end_hire', 'move');
        strict_1.default.equal(await w.state(UNIT, unit), 'available');
    }
    await w.move(ORDER, order, 'close');
});
(0, node_test_1.default)('a prepared hire whose unit is changed to one that is out on another hire does not start', async () => {
    const w = await shared();
    const HIRE = 'custom_hires_prepared';
    const [first, second] = [await unitOf(w, 'O6'), await unitOf(w, 'O7')];
    const out = await record(w, HIRE, 'Hire O6 out', second);
    await press(w, HIRE, out, 'prepare_unit', 'move');
    await press(w, HIRE, out, 'start_hire', 'move');
    const hire = await record(w, HIRE, 'Hire O6', first);
    await press(w, HIRE, hire, 'prepare_unit', 'move');
    await w.relink(`${HIRE}_set_unit`, HIRE, hire, second);
    const line = (await w.review(HIRE, hire, 'start_hire')).review.moveLines[0];
    strict_1.default.equal(line.outcome, 'wrongState', 'one unit went on two hires');
    strict_1.default.deepEqual(line.heldBy, [{ entityId: entity(HIRE), recordId: out }]);
    // The first unit is nobody's now. Put away by hand, it stays nobody's when
    // the hire names it again.
    await w.move(UNIT, first, 'put_away');
    await w.relink(`${HIRE}_set_unit`, HIRE, hire, first);
    await w.move(UNIT, first, 'prepare');
    strict_1.default.equal(await refusal(w.move(UNIT, first, 'put_away')), null, 'a hold came back to life');
});
(0, node_test_1.default)('a cancelled and an archived record let go, and it is said where the unit is left', async () => {
    const w = await shared();
    const HIRE = 'custom_hires';
    for (const [code, end] of [
        ['O8', 'call_off'],
        ['O9', 'archive'],
    ]) {
        const unit = await unitOf(w, code);
        const hire = await record(w, HIRE, `Hire ${code}`, unit);
        await press(w, HIRE, hire, 'start_hire', 'move');
        const said = await w.warnings(HIRE, hire, end);
        strict_1.default.deepEqual(said, [
            `Fleet units Loader ${code} stays Out and this record no longer has it. Unless another record has it too, somebody who may brings it back by hand.`,
        ]);
        await w.world.invoke(`${HIRE}_${end === 'archive' ? end : `action_${end}`}`, {
            recordId: hire,
            expectedRevision: (await w.world.read(HIRE, hire)).revision,
        });
        strict_1.default.equal(await w.state(UNIT, unit), 'out');
        strict_1.default.deepEqual(await rows(w, unit), [{ holder: hire, open: false, by: (0, booking_edges_world_js_1.op)(`${HIRE}_action_start_hire`) }], 'an ended record still has its unit');
        await w.move(UNIT, unit, 'take_back');
    }
});
(0, node_test_1.default)('a hold is written with the move or not at all, and by nobody else', async () => {
    const w = await shared();
    const HIRE = 'custom_hires';
    const unit = await unitOf(w, 'P1');
    const hire = await record(w, HIRE, 'Hire P1', unit);
    const { release, tenantId, environmentId, principalId } = await w.world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve({
        release: view.release.releaseId,
        tenantId: view.tenantId,
        environmentId: view.environmentId,
        principalId: view.principalId,
    }));
    const url = new URL(w.world.databaseUrl);
    url.username = 'north_star_runtime';
    const client = new pg_1.default.Client({ connectionString: url.toString() });
    await client.connect();
    const write = async (role, governed) => {
        await client.query('BEGIN');
        try {
            for (const [name, value] of [
                ['tenant_id', tenantId],
                ['environment_id', environmentId],
                ['principal_id', principalId],
                ...(governed
                    ? [['creation_action', (0, booking_edges_world_js_1.op)(`${HIRE}_action_start_hire`)]]
                    : []),
            ])
                await client.query('SELECT set_config($1,$2,true)', [
                    `north_star.${name}`,
                    value,
                ]);
            if (role)
                await client.query(`SET LOCAL ROLE ${role}`);
            return await refusal(client.query('SELECT platform.record_hold_write($1,$2,$3,$4,$5,$6)', [
                release,
                'took',
                entity(HIRE),
                hire,
                `${NS}:relation.${HIRE}_unit`,
                (0, booking_edges_world_js_1.op)(`${HIRE}_action_start_hire`),
            ]));
        }
        finally {
            await client.query('ROLLBACK');
        }
    };
    try {
        strict_1.default.equal((await write('', false))?.message, 'recordHold.outsideWrite', 'a hold was written outside the move it is about');
        strict_1.default.equal(await write('', true), null);
        strict_1.default.equal((await write('north_star_module_runtime', true))?.code, '42501');
        strict_1.default.equal((await refusal(client.query('SELECT 1 FROM platform.record_holds')))
            ?.code, '42501');
    }
    finally {
        await client.end();
    }
    strict_1.default.deepEqual(await rows(w, unit), [], 'what was rolled back is still there');
    // A move that is refused after its step took the unit leaves nothing either:
    // the unit changed between the review and the yes.
    const early = await w.review(HIRE, hire, 'start_hire');
    await w.move(UNIT, unit, 'report_a_fault');
    strict_1.default.ok(await refusal(w.confirm(HIRE, 'start_hire', early)));
    strict_1.default.deepEqual(await rows(w, unit), []);
});
(0, node_test_1.default)('two people at the same moment: taking beside freeing, letting go beside letting go', async () => {
    const w = await shared();
    const JOB = 'custom_breakdowns';
    const seen = new Set();
    for (let round = 0; round < 6; round += 1) {
        const unit = await unitOf(w, `Q${String(round)}`);
        await w.move(UNIT, unit, 'hand_out_at_once');
        await w.move(UNIT, unit, 'fetch_for_repair');
        // It is in repair and nobody has it: a job takes it as it stands, while
        // somebody frees it by hand.
        const job = await record(w, JOB, `Job Q${String(round)}`, unit);
        const reviewed = await w.review(JOB, job, 'fetch');
        strict_1.default.equal(reviewed.review.moveLines?.[0]?.outcome, 'alreadyMoved');
        const [took, freed] = await Promise.all([
            refusal(w.confirm(JOB, 'fetch', reviewed)),
            refusal(w.move(UNIT, unit, 'back_in_service')),
        ]);
        strict_1.default.ok(took !== null || freed !== null, 'a unit was freed as it was taken');
        seen.add(took === null ? 'taken' : 'freed');
        if (took !== null)
            continue;
        // Two have it, and both let go at once: one has to look again.
        const other = await record(w, JOB, `Job Q${String(round)} other`, unit);
        const joined = await press(w, JOB, other, 'fetch', 'alreadyMoved');
        strict_1.default.deepEqual(joined.heldBy, [{ entityId: entity(JOB), recordId: job }]);
        const both = [
            await w.review(JOB, job, 'give_back'),
            await w.review(JOB, other, 'give_back'),
        ];
        const answers = await Promise.all(both.map((one) => refusal(w.confirm(JOB, 'give_back', one))));
        strict_1.default.equal(answers.filter((one) => one === null).length, 1);
        await press(w, JOB, answers[0] === null ? other : job, 'give_back', 'move');
        strict_1.default.equal(await w.state(UNIT, unit), 'available');
    }
    strict_1.default.ok(seen.size > 0);
});
