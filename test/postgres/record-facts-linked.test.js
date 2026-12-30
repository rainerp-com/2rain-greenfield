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
// postgres-suite: postgres-370 (estimate 321 s)
/**
 * FACTS-1 on the configured company: a job closes only when every visit that
 * links to it is finished, also when a visit is reopened or added at the same
 * moment, and a purchase order only when its receipts counted everything. What
 * is open is named only to a person who may read it.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const my_time_js_1 = require("../helpers/my-time.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const record_facts_setup_js_1 = require("../helpers/record-facts-setup.js");
const open = () => (0, booking_edges_world_js_1.edgesWorld)('record-facts-linked', (0, booking_edges_world_js_1.edgesRelease)([], undefined, undefined, (0, record_facts_setup_js_1.composeFacts)([
    ...record_facts_setup_js_1.FACT_STEPS,
    {
        name: 'the list of clocked time',
        draft: (0, source_lists_js_1.readyList)(index_js_1.TIME_SOURCES.entries),
    },
])));
let opened;
const shared = () => (opened ??= open());
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const refusal = (run) => run.then(() => null, (error) => error.message);
const refused = (fact) => `Close is not possible now. ${fact} Nothing was changed.`;
/** A job that is open, with so many planned visits. */
async function jobWith(code, visits) {
    const w = await shared();
    const { job } = w.TYPES;
    const make = await w.setting(code);
    const record = (await make.job(`Job ${code}`)).recordId;
    await w.move(job, record, 'open');
    const made = [];
    for (let n = 1; n <= visits; n += 1)
        made.push((await w.world.create(record_facts_setup_js_1.VISIT, { name: `Visit ${code}-${String(n)}` }, { job: record })).recordId);
    return {
        w,
        make,
        record,
        visits: made,
        close: () => refusal(w.move(job, record, 'close')),
        state: () => w.state(job, record),
    };
}
/** `run` while another connection holds an unfinished change. */
async function during(databaseUrl, sql, values, run) {
    const other = new pg_1.default.Client({ connectionString: databaseUrl });
    await other.connect();
    try {
        await other.query('BEGIN');
        const { rowCount } = await other.query(sql, [...values]);
        strict_1.default.equal(rowCount, 1);
        await run();
    }
    finally {
        await other.query('ROLLBACK');
        await other.end();
    }
}
/** The table one record is stored in; its name says nothing about the type. */
async function tableOf(databaseUrl, recordId) {
    const admin = new pg_1.default.Client({ connectionString: databaseUrl });
    await admin.connect();
    try {
        const { rows } = await admin.query(`SELECT table_name AS name,
              string_agg('"' || column_name || '"', ', ') AS columns
         FROM information_schema.columns
        WHERE table_schema = 'north_star_module' AND is_generated = 'NEVER'
        GROUP BY table_name
       HAVING bool_or(column_name = 'record_id')`);
        for (const { name, columns } of rows) {
            const table = `north_star_module."${name}"`;
            const found = await admin.query(`SELECT 1 FROM ${table} WHERE record_id = $1`, [recordId]);
            if (found.rowCount)
                return { table, columns };
        }
        throw new Error('the record is stored nowhere');
    }
    finally {
        await admin.end();
    }
}
(0, node_test_1.default)('a job with an open visit does not close; it does when every visit is finished', async () => {
    const { w, visits, close, state } = await jobWith('V1', 2);
    await w.move(record_facts_setup_js_1.VISIT, visits[0], 'finish');
    const answer = await close();
    strict_1.default.equal(await state(), 'open', 'the job closed while one visit is still open');
    strict_1.default.equal(answer, refused('Visits Visit V1-2 is Planned. Every Visits record that links to Job V1 must be Finished or Cancelled.'));
    await w.move(record_facts_setup_js_1.VISIT, visits[1], 'cancel');
    strict_1.default.equal(await close(), null);
    strict_1.default.equal(await state(), 'closed');
    // Nothing links to this one, and the rule lets it go.
    const plain = await jobWith('V2', 0);
    strict_1.default.equal(await plain.close(), null);
});
(0, node_test_1.default)('who may not read the visits is told no name, number, stage or type', async () => {
    const { w, close, state, visits } = await jobWith('V3', 2);
    strict_1.default.equal(await w.without(`${record_facts_setup_js_1.VISIT}_read`, close), refused('Job V3 waits for something you cannot see.'), 'a visit was told to a person who may not read visits');
    strict_1.default.equal(await state(), 'open');
    for (const visit of visits)
        await w.move(record_facts_setup_js_1.VISIT, visit, 'finish');
    strict_1.default.equal(await w.without(`${record_facts_setup_js_1.VISIT}_read`, close), null);
});
(0, node_test_1.default)('a visit reopened, or added, at the same moment does not slip past the rule', async () => {
    const { w, record, visits, close, state } = await jobWith('V4', 1);
    const visit = visits[0];
    await w.move(record_facts_setup_js_1.VISIT, visit, 'finish');
    const url = w.world.databaseUrl;
    const { table, columns } = await tableOf(url, visit);
    const busy = /^Something that belongs to Job V4 is being changed by somebody else at this moment\. Nothing was changed\. Try again\.$/u;
    await during(url, `UPDATE ${table} SET revision = revision WHERE record_id = $1`, [visit], async () => {
        const answer = await close();
        strict_1.default.equal(await state(), 'open', 'the job closed while its visit was being reopened');
        strict_1.default.match(String(answer), busy);
    });
    // A new visit, not committed yet, that nobody else can see.
    await during(url, `INSERT INTO ${table} (${columns})
     SELECT ${columns} FROM (
       SELECT (jsonb_populate_record(v, jsonb_build_object('record_id', gen_random_uuid()))).*
         FROM ${table} v WHERE record_id = $1) copy`, [visit], async () => {
        const answer = await close();
        strict_1.default.equal(await state(), 'open', 'the job closed while a visit was being added to it');
        strict_1.default.match(String(answer), busy);
    });
    strict_1.default.equal(await close(), null);
    strict_1.default.equal(await w.state(w.TYPES.job, record), 'closed');
});
(0, node_test_1.default)('a warning names the open job, and the unit goes to repair all the same', async () => {
    const w = await shared();
    const { job, unit } = w.TYPES;
    const make = await w.setting('V5');
    const loader = (await make.unit('Loader V5')).recordId;
    const warned = () => w.warnings(unit, loader, 'send_to_repair');
    strict_1.default.deepEqual(await warned(), []);
    const record = (await make.job('Job V5', loader)).recordId;
    await w.move(job, record, 'open');
    strict_1.default.deepEqual(await warned(), [
        'Jobs Job V5 is Open. Every Jobs record that links to Loader V5 must be Closed.',
    ]);
    strict_1.default.deepEqual(await w.without(`${job}_read`, warned), [
        'Loader V5 waits for something you cannot see.',
    ]);
    await w.move(unit, loader, 'send_to_repair');
    strict_1.default.equal(await w.state(unit, loader), 'in_repair');
});
(0, node_test_1.default)('an order closes only when its receipts counted everything, and what is left is a figure for who may read it', async () => {
    const w = await shared();
    const make = await w.setting('P1');
    const at = { location: make.place };
    const order = (await w.world.create(record_facts_setup_js_1.PURCHASE, { name: 'Order P1', currency: 'CAD' }, { ...at, supplier: make.customer })).recordId;
    const line = async (number, ordered) => (await w.world.create(`${record_facts_setup_js_1.PURCHASE}_lines`, {
        line_number: number,
        description: `Goods ${number}`,
        ordered,
        unit: 'EA',
        unit_price: '1',
        amount: ordered,
    }, { parent: order, product: make.item })).recordId;
    const [first, second] = [await line('1', '5'), await line('2', '3')];
    await w.move(record_facts_setup_js_1.PURCHASE, order, 'open');
    const receive = async (name, origin, received) => {
        const receipt = (await w.world.create(record_facts_setup_js_1.RECEIPT, {
            name,
            currency: 'CAD',
            received_at: {
                schemaVersion: 'northstar.date-time-value/v1',
                civil: '2026-06-01T09:00',
            },
        }, { ...at, purchase_order: order })).recordId;
        await w.world.create(`${record_facts_setup_js_1.RECEIPT}_lines`, {
            line_number: '1',
            description: name,
            received,
            unit_cost: '1',
            unit: 'EA',
        }, {
            parent: receipt,
            product: make.item,
            stock_location: make.place,
            origin,
        });
        await w.move(record_facts_setup_js_1.RECEIPT, receipt, 'mark_ready');
        return receipt;
    };
    const close = () => refusal(w.move(record_facts_setup_js_1.PURCHASE, order, 'close'));
    await receive('Delivery 1', first, '5');
    await receive('Delivery 2', second, '1');
    const answer = await close();
    strict_1.default.equal(await w.state(record_facts_setup_js_1.PURCHASE, order), 'open', 'the order closed with goods still to come');
    strict_1.default.equal(answer, refused('Order P1 is not counted in full by Goods receipts: line 2 has 2 EA left.'));
    strict_1.default.equal(await w.without(`${record_facts_setup_js_1.RECEIPT}_lines_read`, close), refused('You may not see everything that decides whether Order P1 is counted in full. Ask somebody who may.'), 'without the right to read the receipts the order closed, or a figure was told');
    const last = await receive('Delivery 3', second, '2');
    // Taken back, it is open again.
    await w.move(record_facts_setup_js_1.RECEIPT, last, 'reopen');
    strict_1.default.equal(await close(), refused('Order P1 is not counted in full by Goods receipts: line 2 has 2 EA left.'));
    await w.move(record_facts_setup_js_1.RECEIPT, last, 'mark_ready');
    // Not known is never "nothing left": without the reads it still stops.
    strict_1.default.match(String(await w.without(`${record_facts_setup_js_1.RECEIPT}_read`, close)), /You may not see everything/u);
    strict_1.default.equal(await close(), null);
    strict_1.default.equal(await w.state(record_facts_setup_js_1.PURCHASE, order), 'closed');
});
(0, node_test_1.default)('a clock left running on a closed job is said on the job and in the person’s own list', async () => {
    const { w, record, close } = await jobWith('T1', 0);
    const { job } = w.TYPES;
    const t = await (0, time_clock_world_js_1.timeWorld)('record-facts-time', undefined, w.world);
    await t.link(t.ana);
    await t.clockIn(t.ana, job, record);
    const marks = async () => (await t.entries('manager', job, record)).map((entry) => entry.marks);
    strict_1.default.deepEqual(await marks(), [[]]);
    // HAS-NOW-1 (batch 263): a job does not close while somebody is clocked in
    // on it; one its person forgot for a day does not hold it back. No clock
    // starts on one that is closed (LOOSE-ENDS-271).
    strict_1.default.match(String(await close()), /while someone is still clocked in on this record/u, 'the job closed with a running clock');
    await t.clock(new Date(Date.now() + 25 * 3_600_000).toISOString());
    strict_1.default.equal(await close(), null);
    await t.clock(null);
    strict_1.default.deepEqual((await marks()).flat(), ['Still running on a finished record'], 'a clock runs on a closed job and nothing says so');
    const mine = await t.run('manager', (view) => (0, my_time_js_1.myTime)(w.world.runtime, view, { days: false }));
    strict_1.default.deepEqual(mine.rows
        .filter((row) => row.recordId === record)
        .flatMap((row) => row.marks), ['Still running on a finished record']);
    // The last test: it closes the world with its own connections.
    await t.close();
});
