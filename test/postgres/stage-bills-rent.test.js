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
// postgres-suite: postgres-624 (estimate 280 s)
/**
 * STAGE-BILLS-1 on PostgreSQL, the rent of a hire: 270.00 that was issued before
 * a total was agreed stops the total by its number; the daily run prepares no
 * rent beside a total; a job that is done after the order was closed frees what
 * waited for it; and "Close" against "Generate charges" bills everything once.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const lost_unit_world_js_1 = require("../helpers/lost-unit-world.js");
const let_go_js_1 = require("../helpers/let-go.js");
const prepared_bills_js_1 = require("../helpers/prepared-bills.js");
const stage_bills_hire_days_js_1 = require("../helpers/stage-bills-hire-days.js");
const stage_bills_hire_js_1 = require("../helpers/stage-bills-hire.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
let opened;
const world = () => (opened ??= (0, lost_unit_world_js_1.lostWorld)('stage-bills-rent', {
    steps: stage_bills_hire_js_1.RENT_STEPS,
    bare: true,
    daily: true,
    day: '90.00',
}));
(0, node_test_1.after)(async () => {
    await (await opened)?.admin.end();
});
/** The column a field or a link of a type is stored in. */
const column = (name) => pg_1.default.escapeIdentifier((0, storage_js_1.physicalNameFor)('column', `northstar.app:${name}${name.startsWith('relation.') ? '/target-record-id' : ''}`));
(0, node_test_1.default)('270.00 of rent issued before 200.00 was agreed: refused by its number', async () => {
    const w = await world();
    const before = await (0, stage_bills_hire_days_js_1.known)(w);
    const { hire, back } = await (0, stage_bills_hire_days_js_1.hired)(w, 'Rent before', [
        'The whole hire',
        '200',
        'ordinary',
    ]);
    await back();
    await w.generate(hire);
    const [rent] = await w.bills(before);
    await w.date(rent.id);
    await w.post(three_in_one_setup_js_1.TYPES.invoice, rent.id);
    // FIXTURE: an order without an approval is changed on its own page; here the
    // line is marked in its table.
    const kind = column(`field.${stage_bills_hire_js_1.EXTRAS}_kind`);
    const marked = await w.admin.query(`UPDATE ${await w.table(stage_bills_hire_js_1.EXTRAS)} SET ${kind}=$1
      WHERE ${kind}=$2 AND ${column(`relation.${stage_bills_hire_js_1.EXTRAS}_parent`)}=$3`, [(0, stage_bills_hire_js_1.is)('agreed_total'), (0, stage_bills_hire_js_1.is)('ordinary'), hire]);
    strict_1.default.equal(marked.rowCount, 1);
    const reviewed = await w.review(stage_bills_hire_days_js_1.CLOSE, hire);
    strict_1.default.equal(reviewed.grant ?? null, null);
    strict_1.default.match(w.said(reviewed), /a part of that is billed on \S+ already\. Void \S+ first/u);
    await (0, let_go_js_1.voided)(w.world, three_in_one_setup_js_1.TYPES.invoice, rent.id);
    const now = await (0, stage_bills_hire_days_js_1.known)(w);
    await (0, stage_bills_hire_days_js_1.press)(w, stage_bills_hire_days_js_1.CLOSE, hire);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, now), [['200.00']]);
});
(0, node_test_1.default)('the daily run prepares no rent beside an agreed total', async () => {
    const w = await world();
    const before = await (0, stage_bills_hire_days_js_1.known)(w);
    const agreed = await (0, stage_bills_hire_days_js_1.hired)(w, 'Daily agreed', [
        'The whole hire',
        '200',
        'agreed_total',
    ]);
    const plain = await (0, stage_bills_hire_days_js_1.hired)(w, 'Daily plain', ['Delivery', '45']);
    await agreed.back();
    await plain.back();
    const { hostname, port, pathname, username, password } = new URL(w.world.databaseUrl);
    const pool = new pg_1.default.Pool({
        host: hostname,
        port: Number(port),
        database: pathname.slice(1),
        user: decodeURIComponent(username),
        password: decodeURIComponent(password),
    });
    const p = await (0, prepared_bills_js_1.preparing)({
        app: { runtime: w.world.runtime },
        pool,
    });
    try {
        const { scheduleId } = await p.setUp(await p.owner(), stage_bills_hire_js_1.HIRE);
        await p.run(scheduleId);
        // The same run made the draft of the other one: 270.00 of rent.
        strict_1.default.deepEqual((await p.standing(plain.hire)).map(({ cents, run }) => [cents, run]), [['27000', true]]);
        strict_1.default.deepEqual(await p.standing(agreed.hire), []);
        strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), [['270.00']]);
    }
    finally {
        await p.close();
        await pool.end();
    }
});
(0, node_test_1.default)('the linked job is done after the order was closed: then it is billed', async () => {
    const w = await world();
    const before = await (0, stage_bills_hire_days_js_1.known)(w);
    const hire = await (0, stage_bills_hire_days_js_1.unbooked)(w, 'Cleaned later', ['Cleaning', '80', 'after_the_job'], ['Delivery', '45']);
    // FIXTURE: the link is set in its table, as an order still in Quote does it.
    const { recordId: job } = await w.world.create(three_in_one_setup_js_1.TYPES.job, { name: 'Clean it', currency: 'CAD' }, { customer: w.make.customer, location: w.make.kept });
    await w.admin.query(`UPDATE ${await w.table(stage_bills_hire_js_1.HIRE)} SET ${column(`relation.${stage_bills_hire_js_1.HIRE}_cleaning_job`)}=$1 WHERE record_id=$2`, [job, hire]);
    strict_1.default.match(await (0, stage_bills_hire_days_js_1.press)(w, stage_bills_hire_days_js_1.CLOSE, hire), /Cleaning on Cleaned later \(CAD 80\.00\) waits: .*it waits for is “Closed”/u);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), [['45.00']]);
    const step = async (action) => w.world.invoke(`${three_in_one_setup_js_1.TYPES.job}_action_${action}`, {
        recordId: job,
        expectedRevision: await w.revision(three_in_one_setup_js_1.TYPES.job, job),
    });
    await step('open');
    await step('close');
    await (0, stage_bills_hire_days_js_1.billExtras)(w, hire);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), [['80.00', '45.00']]);
});
(0, node_test_1.default)('several units: billed when none is planned or out any more', async () => {
    const w = await world();
    const now = async (...hires) => (await w.scoped('SELECT platform.bookings_of_records($1::uuid[]) AS now', [
        hires,
    ])).rows[0].now;
    const out = await (0, stage_bills_hire_days_js_1.hired)(w, 'Still out');
    const home = await (0, stage_bills_hire_days_js_1.hired)(w, 'Home');
    const planned = await (0, stage_bills_hire_days_js_1.unbooked)(w, 'Planned');
    const unit = await w.unit('Pump planned', null);
    const none = await (0, stage_bills_hire_days_js_1.unbooked)(w, 'Nothing');
    await w.book(planned, unit, (0, lost_unit_world_js_1.at)(3), (0, lost_unit_world_js_1.at)(5));
    await home.back();
    const all = [out.hire, home.hire, planned];
    strict_1.default.equal(await now(none), 'none');
    strict_1.default.equal(await now(home.hire), 'over');
    strict_1.default.equal(await now(...all), 'open');
    const booking = await w.booking(planned);
    await w.press(planned, 'cancel', {
        bookingId: booking.id,
        bookingRevision: booking.revision,
        reason: 'Called off',
    });
    strict_1.default.equal(await now(...all), 'open', 'one of three is still out');
    await out.back();
    strict_1.default.equal(await now(...all), 'over');
});
(0, node_test_1.default)('“Close” against “Generate charges” and “Bill extras”: billed once', async () => {
    const w = await world();
    const outcome = async (run) => {
        try {
            await run;
            return 'done';
        }
        catch (error) {
            const said = [];
            for (let one = error; one; one = one.cause)
                said.push(`${String(one.code)} ${String(one)}`);
            strict_1.default.doesNotMatch(said.join('\n'), /40P01|deadlock/iu);
            return said.join('\n');
        }
    };
    for (const total of [false, true])
        for (let round = 0; round < 6; round += 1) {
            const before = await (0, stage_bills_hire_days_js_1.known)(w);
            const { hire, back } = await (0, stage_bills_hire_days_js_1.hired)(w, `Race ${String(total)} ${String(round)}`, ['Delivery', '45', 'extra'], ...(total ? [['The whole hire', '200', 'agreed_total']] : []));
            await back();
            const reviewed = await w.review(stage_bills_hire_days_js_1.CLOSE, hire);
            strict_1.default.ok(reviewed.grant, w.said(reviewed));
            const runs = [
                () => w.confirm(stage_bills_hire_days_js_1.CLOSE, reviewed),
                () => (round % 3 === 2 ? (0, stage_bills_hire_days_js_1.billExtras)(w, hire) : w.generate(hire)),
            ];
            if (round % 2)
                runs.reverse();
            const first = outcome(runs[0]());
            await new Promise((resolve) => setTimeout(resolve, round * 10));
            const results = await Promise.all([first, outcome(runs[1]())]);
            const { values } = await w.world.read(stage_bills_hire_js_1.HIRE, hire);
            if (JSON.stringify(values).includes(`state.${stage_bills_hire_js_1.HIRE}_agreed`))
                await (0, stage_bills_hire_days_js_1.press)(w, stage_bills_hire_days_js_1.CLOSE, hire);
            strict_1.default.deepEqual((await (0, stage_bills_hire_days_js_1.amounts)(w, before)).flat().sort(), total ? ['200.00', '45.00'] : ['270.00', '45.00'], results.join('\n---\n'));
        }
});
