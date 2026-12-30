"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-296 (estimate 114 s)
/**
 * SERVICE-DUE-1 on PostgreSQL: a meter that never goes backwards without a
 * word, and what is due again worked out when it is read, against this file's
 * own arithmetic. Two people write one meter, and press one button, at once.
 *
 * Machines, plans and jobs are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const due_again_words_js_1 = require("../../packages/canonical-model/src/due-again-words.js");
const due_fixture_js_1 = require("../helpers/due-fixture.js");
const due_world_js_1 = require("../helpers/due-world.js");
const companyDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Edmonton' }).format(new Date());
const refusedWith = (words) => (error) => {
    strict_1.default.equal(error.code, 'MODULE_METER_READING_REFUSED', String(error));
    strict_1.default.match(error.message, words);
    return true;
};
(0, node_test_1.default)('what is due again and the meter it counts on', { timeout: 900_000 }, async (t) => {
    await (0, due_world_js_1.withDueWorld)('due-again', async (w) => {
        const { today } = w;
        const machine = (name) => w.add('machine', { name });
        const read = (m, day, hours, more = {}) => w.add('reading', { read_on: day, hours, ...more }, { machine: m.recordId });
        const plan = (m, values) => w.add('plan', values, { machine: m.recordId });
        const rowOf = async (p) => {
            const { rows } = await w.list({
                record: { entityId: due_fixture_js_1.DUE.plan, id: p.recordId },
            });
            strict_1.default.equal(rows.length, 1);
            return rows[0];
        };
        // Rows as they were stored before a reading was asked about: written
        // as a lower reading with a reason, and the reason taken off.
        const unasked = async (m, day, hours, written = day) => {
            const { table, column } = await w.tables();
            const row = await read(m, written, hours, { reason: 'x' });
            await w.admin.query(`UPDATE ${table(due_fixture_js_1.DUE.reading)} SET "${column(due_fixture_js_1.DUE.reading, due_fixture_js_1.DUE.field('reading_reason'))}" = NULL, "${column(due_fixture_js_1.DUE.reading, due_fixture_js_1.DUE.field('reading_read_on'))}" = $2::date WHERE record_id = $1`, [row.recordId, day]);
            return row;
        };
        await t.test('the day is the company day', async () => {
            strict_1.default.equal((await w.list()).today, companyDay());
        });
        await t.test('time and use, by hand in a table', async () => {
            const ago = (n) => (0, due_world_js_1.plusDays)(today, -n);
            const cases = [
                {
                    // 31 January 2024 plus one month: the last day of that February.
                    name: 'month end',
                    plan: { months: '1', last_done: '2024-01-31' },
                    want: { status: 'overdue', dueOn: '2024-02-29' },
                },
                {
                    name: 'twelve months from a leap day',
                    plan: { months: '12', last_done: '2024-02-29' },
                    want: { status: 'overdue', dueOn: '2025-02-28' },
                },
                {
                    name: 'done 20 days ago, every month: 8 to 11 days left',
                    plan: { months: '1', last_done: ago(20) },
                    want: { status: 'soon' },
                },
                {
                    name: 'done 5 days ago, every month: 23 days or more left',
                    plan: { months: '1', last_done: ago(5) },
                    want: { status: 'later' },
                },
                {
                    // 300 - 100 = 200 used; 250 - 200 = 50 left; at 300 + 50.
                    name: 'use, not yet',
                    plan: { every_hours: '250', last_done: ago(90), last_hours: '100' },
                    readings: [
                        [ago(90), '100'],
                        [ago(3), '300'],
                    ],
                    want: { status: 'later', used: '200', left: '50', dueAt: '350' },
                },
                {
                    // 325.5 - 100 = 225.5; 24.5 left, within 25.
                    name: 'use, soon',
                    plan: { every_hours: '250', last_done: ago(90), last_hours: '100' },
                    readings: [
                        [ago(90), '100'],
                        [ago(3), '325.5'],
                    ],
                    want: { status: 'soon', used: '225.5', left: '24.5', dueAt: '350' },
                },
                {
                    // Exactly reached is due now, not over.
                    name: 'use, reached',
                    plan: { every_hours: '250', last_done: ago(90), last_hours: '100' },
                    readings: [[ago(3), '350']],
                    want: { status: 'soon', used: '250', left: '0', dueAt: '350' },
                },
                {
                    name: 'use, over by 10',
                    plan: { every_hours: '250', last_done: ago(90), last_hours: '100' },
                    readings: [
                        [ago(90), '100'],
                        [ago(3), '360'],
                    ],
                    want: { status: 'overdue', used: '260', left: '-10', dueAt: '350' },
                },
                {
                    // 300 - 100, then a new meter from 0 to 40: 200 + 40 = 240.
                    name: 'a new meter starts anew and the use goes on',
                    plan: { every_hours: '250', last_done: ago(90), last_hours: '100' },
                    readings: [
                        [ago(90), '100'],
                        [ago(30), '300'],
                        [ago(29), '0', { new_meter: true }],
                        [ago(3), '40'],
                    ],
                    want: { status: 'soon', used: '240', left: '10', dueAt: '50' },
                },
                {
                    // 900 was a slip of the pen: 120 with a reason. 120 - 100 = 20.
                    name: 'a lower reading with a reason takes back',
                    plan: { every_hours: '250', last_done: ago(90), last_hours: '100' },
                    readings: [
                        [ago(90), '100'],
                        [ago(30), '900'],
                        [ago(29), '120', { reason: 'Typed wrong' }],
                    ],
                    want: { status: 'later', used: '20', left: '230', dueAt: '350' },
                },
                {
                    // 100 to 500 is 400, then 0, 3 and 40: 440 of 750.
                    name: 'a second reading on the day the meter is changed',
                    plan: { every_hours: '750', last_done: ago(90), last_hours: '100' },
                    readings: [
                        [ago(90), '100'],
                        [ago(31), '500'],
                        [ago(30), '0', { new_meter: true }],
                        [ago(30), '3'],
                        [ago(3), '40'],
                    ],
                    want: { status: 'later', used: '440', left: '310', dueAt: '350' },
                },
                {
                    // 900 stands for 90. The next reading says why it is lower, and
                    // much later the meter has passed 900: still not known.
                    name: 'a first figure typed too high',
                    plan: { every_hours: '250', last_done: ago(50), last_hours: '900' },
                    readings: [
                        [ago(40), '120'],
                        [ago(3), '950'],
                    ],
                    want: { status: 'unknown', used: null, gap: 'readingHigher' },
                },
                {
                    // Nothing read since: 0 used, whatever was read before.
                    name: 'last done after the last reading',
                    plan: { every_hours: '250', last_done: ago(5), last_hours: '180' },
                    readings: [[ago(90), '100']],
                    want: { status: 'later', used: '0', left: '250', dueAt: '430' },
                },
                {
                    // 180 at last done, then a new meter to 40: the old one's 100 of
                    // long before takes nothing away.
                    name: 'a new meter after the first figure',
                    plan: { every_hours: '250', last_done: ago(50), last_hours: '180' },
                    readings: [
                        [ago(90), '100'],
                        [ago(30), '0', { new_meter: true }],
                        [ago(3), '40'],
                    ],
                    want: { status: 'later', used: '40', left: '210', dueAt: '250' },
                },
                {
                    // The new meter began at 5, was typed 50, and 8 says why.
                    name: 'a new meter typed too high',
                    plan: { every_hours: '250', last_done: ago(90), last_hours: '100' },
                    readings: [
                        [ago(60), '300'],
                        [ago(30), '50', { new_meter: true }],
                        [ago(20), '8', { reason: 'It began at 5' }],
                        [ago(3), '60'],
                    ],
                    want: { status: 'unknown', used: null, gap: 'newMeterHigher' },
                },
                {
                    name: 'first figure and new meter on one day',
                    plan: { every_hours: '250', last_done: ago(30), last_hours: '300' },
                    readings: [
                        [ago(60), '100'],
                        [ago(30), '0', { new_meter: true }],
                    ],
                    want: { status: 'unknown', used: null, gap: 'newMeterThatDay' },
                },
                {
                    // An interval of 0 months is not "nothing filled in".
                    name: 'an interval nothing can be due after',
                    plan: {
                        months: '0',
                        every_hours: '250',
                        last_done: ago(5),
                        last_hours: '100',
                    },
                    readings: [[ago(3), '120']],
                    want: { status: 'unknown', used: '20', bad: 'Months 0' },
                },
                {
                    name: 'an interval out of range beside a use that is over',
                    plan: {
                        months: '10000',
                        every_hours: '250',
                        last_done: ago(5),
                        last_hours: '100',
                    },
                    readings: [[ago(3), '360']],
                    want: { status: 'overdue', used: '260', bad: 'Months 10000' },
                },
                {
                    // Last done between two readings, at 180: 300 - 180 = 120.
                    name: 'last done between two readings',
                    plan: { every_hours: '250', last_done: ago(50), last_hours: '180' },
                    readings: [
                        [ago(90), '100'],
                        [ago(3), '300'],
                    ],
                    want: { status: 'later', used: '120', left: '130', dueAt: '430' },
                },
                {
                    // Months say later, hours say over: whichever comes first.
                    name: 'whichever comes first',
                    plan: {
                        months: '6',
                        every_hours: '250',
                        last_done: ago(20),
                        last_hours: '100',
                    },
                    readings: [[ago(3), '400']],
                    want: { status: 'overdue', used: '300', left: '-50', dueAt: '350' },
                },
                {
                    name: 'never done',
                    plan: { months: '6' },
                    want: { status: 'unknown', dueOn: null, gap: 'neverDone' },
                },
                {
                    name: 'no interval',
                    plan: { last_done: ago(5) },
                    want: { status: 'unknown', dueOn: null, gap: 'noInterval' },
                },
                {
                    // The months alone would say "not due yet": the use is not known.
                    name: 'no reading is never shown as fine',
                    plan: {
                        months: '6',
                        every_hours: '250',
                        last_done: ago(5),
                        last_hours: '100',
                    },
                    want: { status: 'unknown', used: null, gap: 'noReading' },
                },
                {
                    name: 'no reading from when it was last done',
                    plan: { every_hours: '250', last_done: ago(5) },
                    readings: [[ago(3), '400']],
                    want: { status: 'unknown', used: null, gap: 'noReadingWhenDone' },
                },
            ];
            for (const one of cases) {
                const m = await machine(one.name);
                for (const [day, hours, more] of one.readings ?? [])
                    await read(m, day, hours, more);
                const row = await rowOf(await plan(m, one.plan));
                const got = {
                    status: row.status,
                    dueOn: row.dueOn,
                    used: row.use?.used ?? null,
                    left: row.use?.left ?? null,
                    dueAt: row.use?.dueAt ?? null,
                    gap: row.gap,
                    bad: row.badIntervals
                        .map(({ field, value }) => `${field} ${value}`)
                        .join(),
                };
                strict_1.default.deepEqual(Object.fromEntries(Object.keys(one.want).map((k) => [k, got[k]])), one.want, `${one.name}: ${JSON.stringify(row)}`);
            }
            // The counts are of everything, whatever is asked for.
            const all = await w.list();
            const tally = (status) => cases.filter((c) => c.want.status === status).length;
            strict_1.default.deepEqual(all.counts, {
                overdue: tally('overdue'),
                soon: tally('soon'),
                later: tally('later'),
                unknown: tally('unknown'),
            });
            strict_1.default.equal(all.rows.length, cases.length);
            strict_1.default.equal(all.rows[0].status, 'overdue');
            const over = await w.list({ show: ['overdue'] });
            strict_1.default.deepEqual(over.counts, all.counts);
            strict_1.default.equal(over.rows.length, tally('overdue'));
        });
        await t.test('a lower reading is refused without a reason', async () => {
            const m = await machine('Guarded');
            await read(m, (0, due_world_js_1.plusDays)(today, -10), '620');
            await strict_1.default.rejects(read(m, (0, due_world_js_1.plusDays)(today, -5), '602'), refusedWith(/620 on .*Say why in Reason, or say with New meter/u));
            // Another record type reads the same meter; its page names no figure of
            // a type this person may not be able to read.
            await strict_1.default.rejects(w.add('job', { done_on: today, hours: '602' }, { machine: m.recordId }), (error) => refusedWith(/last reading of Hours is higher/u)(error) &&
                !/620/u.test(error.message));
            // Behind a later one, it is refused the other way round.
            await strict_1.default.rejects(read(m, (0, due_world_js_1.plusDays)(today, -20), '700'), refusedWith(/later reading of Hours is lower/u));
            await strict_1.default.rejects(read(m, (0, due_world_js_1.plusDays)(today, 3), '700'), refusedWith(/in the future/u));
            await strict_1.default.rejects(w.add('reading', { hours: '700' }, { machine: m.recordId }), refusedWith(/Fill in Read on/u));
            const kept = await read(m, (0, due_world_js_1.plusDays)(today, -5), '602', {
                reason: 'Read wrong last time',
            });
            // Taking the reason away, or lowering it by an edit, is the same act.
            await strict_1.default.rejects(w.edit('reading', kept, { reason: null }), refusedWith(/higher/u));
            const next = await read(m, (0, due_world_js_1.plusDays)(today, -2), '640');
            await strict_1.default.rejects(w.edit('reading', next, { hours: '600' }), refusedWith(/higher/u));
            // Another field of an old record is not the reading.
            await w.edit('reading', next, { name: 'Weekly walk' });
        });
        await t.test('a day the order cannot tell is refused', async () => {
            // The old meter's 500, the new one's 0 and a service at 3, one day.
            const day = (0, due_world_js_1.plusDays)(today, -10);
            const m = await machine('One day');
            const closing = await read(m, day, '500');
            await strict_1.default.rejects(read(m, day, '0', { new_meter: true }), refusedWith(/another reading, .*old meter's last reading an earlier/u));
            // The way out: the old meter's last reading a day earlier.
            await w.edit('reading', closing, { read_on: (0, due_world_js_1.plusDays)(day, -1) });
            await read(m, day, '0', { new_meter: true });
            const p = await plan(m, { every_hours: '250' });
            const finish = async (hours, on = day) => {
                let job = await w.add('job', { done_on: on, hours }, { machine: m.recordId, plan: p.recordId });
                job = await w.press('custom_job_action_start', job);
                return w.press('custom_job_action_finish', job);
            };
            await finish('3');
            const row = await rowOf(p);
            strict_1.default.deepEqual([row.status, row.use?.used, row.use?.dueAt], ['later', '0', '253']);
            // 520 can be the old meter's or the new one's; 2 only the new one's.
            await strict_1.default.rejects(read(m, day, '520'), refusedWith(/began on a new meter, .*earlier day .* later one/u));
            await read(m, day, '2');
            await strict_1.default.rejects(read(m, day, '1', { new_meter: true }), refusedWith(/another reading/u));
            // The same day as it could have been stored before the meter was one:
            // it cannot be told, and that is said with the day.
            const { table, column } = await w.tables();
            await w.admin.query(`UPDATE ${table(due_fixture_js_1.DUE.reading)} SET "${column(due_fixture_js_1.DUE.reading, due_fixture_js_1.DUE.field('reading_read_on'))}" = $1::date WHERE record_id = $2`, [day, closing.recordId]);
            const doubt = await rowOf(p);
            strict_1.default.deepEqual([doubt.status, doubt.gap, doubt.gapAt?.day, doubt.use?.used], ['unknown', 'doubtfulDay', day, null], 'a day nobody can order was counted');
            // A lower one and its reason beside a higher one of the same day.
            const n = await machine('One day, twice');
            await read(n, (0, due_world_js_1.plusDays)(day, -5), '100');
            const slip = await read(n, day, '900');
            await strict_1.default.rejects(read(n, day, '120', { reason: 'Typed wrong' }), refusedWith(/no longer holds, clear it there\. Otherwise correct the wrong reading/u));
            await w.edit('reading', slip, { hours: '120' });
            // A new meter that begins above a reading stored after it.
            await read(n, (0, due_world_js_1.plusDays)(day, 4), '140');
            await strict_1.default.rejects(read(n, (0, due_world_js_1.plusDays)(day, 2), '150', { new_meter: true }), refusedWith(/later reading of Hours is lower.*later reading its/u));
        });
        await t.test('a reading too high on the finished job', async () => {
            const m = await machine('Slip when done');
            await read(m, (0, due_world_js_1.plusDays)(today, -60), '10');
            const p = await plan(m, { every_hours: '250' });
            let job = await w.add('job', { name: 'June', done_on: (0, due_world_js_1.plusDays)(today, -30), hours: '900' }, { machine: m.recordId, plan: p.recordId });
            job = await w.press('custom_job_action_start', job);
            job = await w.press('custom_job_action_finish', job);
            await read(m, (0, due_world_js_1.plusDays)(today, -20), '120', {
                reason: 'Typed wrong last time',
            });
            const unknown = async (at) => {
                const row = await rowOf(p);
                strict_1.default.deepEqual([row.status, row.gap, row.use?.used, row.gapAt?.title], ['unknown', 'readingHigher', null, 'June'], at);
            };
            await unknown('120 - 900 is below zero');
            // Once the meter has passed 900 the figure is above zero, and wrong.
            await read(m, (0, due_world_js_1.plusDays)(today, -2), '1000');
            await unknown('1000 - 900 is 100, really 910');
            await w.edit('job', job, { hours: '90' });
            const row = await rowOf(p);
            // 1000 - 90 = 910 of 250.
            strict_1.default.deepEqual([row.status, row.use?.used], ['overdue', '910']);
        });
        await t.test('a drop stored before the block is not counted', async () => {
            const done = async (m, hours) => {
                const p = await plan(m, { every_hours: '250' });
                let job = await w.add('job', { name: 'First', done_on: (0, due_world_js_1.plusDays)(today, -30), hours }, { machine: m.recordId, plan: p.recordId });
                job = await w.press('custom_job_action_start', job);
                await w.press('custom_job_action_finish', job);
                return p;
            };
            const says = async (p, day, at) => {
                const row = await rowOf(p);
                strict_1.default.deepEqual([row.status, row.gap, row.gapAt?.day, row.use?.used], ['unknown', 'lowerUnexplained', day, null], at);
            };
            // 100 at the job, 500, a new meter nobody spoke of at 3, then 40.
            const m = await machine('Changed unsaid');
            const p = await done(m, '100');
            await read(m, (0, due_world_js_1.plusDays)(today, -21), '500');
            const drop = await unasked(m, (0, due_world_js_1.plusDays)(today, -19), '3');
            await says(p, (0, due_world_js_1.plusDays)(today, -19), 'the drop itself');
            await read(m, (0, due_world_js_1.plusDays)(today, -15), '40');
            await says(p, (0, due_world_js_1.plusDays)(today, -19), '40 on the new meter');
            // Past the figure of the job: 140 - 100 is 40, really 400 + 137.
            await read(m, (0, due_world_js_1.plusDays)(today, -10), '140');
            await says(p, (0, due_world_js_1.plusDays)(today, -19), '140 is above the 100 of the job');
            // The way out it names: say that the meter is new.
            await w.edit('reading', drop, { new_meter: true });
            const told = await rowOf(p);
            strict_1.default.deepEqual([told.status, told.use?.used, told.use?.left], ['overdue', '537', '-287']);
            // 900 at the job for 90, then 120 without a word, then 1000.
            const n = await machine('Typed high unsaid');
            const q = await done(n, '900');
            await unasked(n, (0, due_world_js_1.plusDays)(today, -19), '120');
            await says(q, (0, due_world_js_1.plusDays)(today, -19), '120 after 900');
            await read(n, (0, due_world_js_1.plusDays)(today, -10), '1000');
            await says(q, (0, due_world_js_1.plusDays)(today, -19), '1000 - 900 is 100, really 910');
            // The plan line's own first figure, right, and the drop after it.
            const o = await machine('First figure and a drop');
            const r = await plan(o, {
                every_hours: '250',
                last_done: (0, due_world_js_1.plusDays)(today, -30),
                last_hours: '100',
            });
            await read(o, (0, due_world_js_1.plusDays)(today, -21), '500');
            await unasked(o, (0, due_world_js_1.plusDays)(today, -19), '103');
            await read(o, (0, due_world_js_1.plusDays)(today, -10), '140');
            await says(r, (0, due_world_js_1.plusDays)(today, -19), '140 - 100, really 437');
            // Before it was last done a drop changes nothing: 60 - 50 = 10.
            const u = await machine('Dropped before');
            await read(u, (0, due_world_js_1.plusDays)(today, -50), '500');
            await unasked(u, (0, due_world_js_1.plusDays)(today, -40), '45');
            const v = await done(u, '50');
            await read(u, (0, due_world_js_1.plusDays)(today, -10), '60');
            const fine = await rowOf(v);
            strict_1.default.deepEqual([fine.status, fine.use?.used], ['later', '10']);
            // On the very day: the job at 510 is the old meter's or the new one's.
            const x = await machine('Dropped that day');
            await read(x, (0, due_world_js_1.plusDays)(today, -50), '500');
            const y = await done(x, '510');
            await unasked(x, (0, due_world_js_1.plusDays)(today, -30), '3', (0, due_world_js_1.plusDays)(today, -40));
            await read(x, (0, due_world_js_1.plusDays)(today, -10), '520');
            await says(y, (0, due_world_js_1.plusDays)(today, -30), '520 - 510, really more');
            // The service itself is the drop. 500 on day 1; on day 10 back at
            // 505, a new meter in the shop, and finished at 3.
            const [day1, day9, day10, day12] = [-39, -31, -30, -28].map((n) => (0, due_world_js_1.plusDays)(today, n));
            const shop = async (name, hours, back) => {
                const machineOf = await machine(name);
                const planOf = await plan(machineOf, { every_hours: '250' });
                let job = await w.add('job', { name: 'Shop', done_on: day10, hours }, { machine: machineOf.recordId, plan: planOf.recordId });
                job = await w.press('custom_job_action_start', job);
                job = await w.press('custom_job_action_finish', job);
                await unasked(machineOf, day1, '500', (0, due_world_js_1.plusDays)(today, -20));
                const last = back
                    ? await unasked(machineOf, day10, back, (0, due_world_js_1.plusDays)(today, -19))
                    : null;
                return { machineOf, planOf, job, last };
            };
            const used = async (record) => {
                const row = await rowOf(record);
                return [row.status, row.gap, row.use?.used];
            };
            const a = await shop('New meter with the service', '3', '505');
            await says(a.planOf, day10, '505 - 3 on the day it was serviced');
            const named = (0, due_again_words_js_1.dueWords)(await rowOf(a.planOf)).notes[0];
            strict_1.default.equal(named, `The reading of “Shop” on ${day10} is lower than the one before it and does not say why, so the use since it was last done is not known. Say there that the meter is new, or why it is lower, or correct the wrong reading.`);
            await strict_1.default.rejects(read(a.machineOf, day12, '10'), refusedWith(/say with New meter that this is the first reading of a new meter\./u));
            // Whoever follows that refusal marks the wrong reading as the first.
            const tenth = await read(a.machineOf, day12, '10', {
                new_meter: true,
            });
            await says(a.planOf, day10, '10 marked new is not 502');
            // The way out of the page, and of the refusal it meets.
            await strict_1.default.rejects(w.edit('job', a.job, { new_meter: true }), refusedWith(/Give the old meter's last reading an earlier day/u));
            await w.edit('reading', a.last, { read_on: day9 });
            await says(a.planOf, day10, 'the 3 is not explained yet');
            await w.edit('job', a.job, { new_meter: true });
            // One change of the meter, said twice: the page names both days.
            const twice = await rowOf(a.planOf);
            strict_1.default.equal((0, due_again_words_js_1.dueWords)(twice).notes[0], `A new meter is said on ${day10} and again on ${day12}. If the meter was changed only once, take the mark off the later one.`, 'the later mark takes 7 away without a word');
            await w.edit('reading', tenth, { new_meter: false });
            strict_1.default.deepEqual(await used(a.planOf), ['later', null, '7']);
            strict_1.default.equal((await rowOf(a.planOf)).newMeterTwice, null);
            await read(a.machineOf, (0, due_world_js_1.plusDays)(today, -20), '40');
            strict_1.default.deepEqual(await used(a.planOf), ['later', null, '37']);
            // Alone on its day it needs the mark only.
            const b = await shop('Began with the service', '3');
            await says(b.planOf, day10, '3 after 500, nothing else that day');
            await w.edit('job', b.job, { new_meter: true });
            await read(b.machineOf, (0, due_world_js_1.plusDays)(today, -20), '40');
            strict_1.default.deepEqual(await used(b.planOf), ['later', null, '37']);
            // 45 typed for 545, then 560: 515 is wrong, really 15.
            const c = await shop('Service typed low', '45');
            await read(c.machineOf, (0, due_world_js_1.plusDays)(today, -20), '560');
            await says(c.planOf, day10, '560 - 45, really 15');
            await w.edit('job', c.job, { hours: '545' });
            strict_1.default.deepEqual(await used(c.planOf), ['later', null, '15']);
            // The same day said by a first figure on the plan line.
            const e = await machine('New meter, first figure');
            const f = await plan(e, {
                every_hours: '250',
                last_done: day10,
                last_hours: '3',
            });
            await read(e, day1, '500');
            const back = await read(e, day10, '505');
            const begun = await unasked(e, day10, '3', (0, due_world_js_1.plusDays)(today, -29));
            await says(f, day10, '505 - 3, a first figure');
            strict_1.default.match((0, due_again_words_js_1.dueWords)(await rowOf(f)).notes[0], /^A reading of .* Say there that the meter is new, or why/u);
            await w.edit('reading', back, { read_on: day9 });
            await w.edit('reading', begun, { new_meter: true });
            await read(e, day12, '10');
            // 505 before it: the 3 of the plan line is the new meter's.
            strict_1.default.deepEqual(await used(f), ['later', null, '7']);
            await w.edit('plan', f, { last_done: (0, due_world_js_1.plusDays)(today, -29) });
            strict_1.default.deepEqual(await used(f), ['later', null, '7']);
        });
        await t.test('a first figure that is itself a drop', async () => {
            // 500 on day 1; the meter is changed at the service of day 10, and
            // only the plan line says so: last done day 10, at 3.
            const [day1, day9, day10, day20, day40] = [-69, -61, -60, -50, -30].map((n) => (0, due_world_js_1.plusDays)(today, n));
            const start = async (name) => {
                const m = await machine(name);
                await read(m, day1, '500');
                return m;
            };
            const line = (m, name) => plan(m, {
                name,
                every_hours: '250',
                last_done: day10,
                last_hours: '3',
            });
            const shows = async (p) => {
                const row = await rowOf(p);
                return [row.status, row.gap, row.use?.used ?? null];
            };
            const unknown = ['unknown', 'startLower', null];
            const asked = `“Last hours” of “Oil” is 3 on ${day10}, already lower than the reading of Hours before it, so this reading is not the first one after that. First add a record in “Reading” with Read on ${day10} and Hours 3, and tick New meter if the meter was new then, or correct the wrong figure.`;
            const notFirst = (error) => {
                refusedWith(/./u)(error);
                strict_1.default.equal(error.message, asked);
                return true;
            };
            // The way out the page and the refusal both name.
            const follow = (m, day = day10) => read(m, day, '3', { new_meter: true });
            // Written through the check. 200 - 3 = 197; 440 - 3 = 437 of 250.
            const m = await start('Changed at the service');
            const p = await line(m, 'Oil');
            strict_1.default.deepEqual(await shows(p), unknown, '3 after 500');
            strict_1.default.equal((0, due_again_words_js_1.dueWords)(await rowOf(p)).notes[0], `“Last hours” of this record (3 on ${day10}) is lower than the reading before it, of ${day1}, so the use since then is not known. Add a record in “Reading” with Read on ${day10} and Hours 3, and tick New meter if the meter was new then, or correct the wrong figure.`);
            await strict_1.default.rejects(read(m, day40, '200'), notFirst);
            await strict_1.default.rejects(read(m, day40, '200', { new_meter: true }), notFirst);
            await follow(m);
            await read(m, day40, '200');
            strict_1.default.deepEqual(await shows(p), ['later', null, '197']);
            await read(m, (0, due_world_js_1.plusDays)(today, -1), '440');
            strict_1.default.deepEqual(await shows(p), ['overdue', null, '437']);
            // Stored before the block: 500, 120 on day 20, 240 on day 40.
            for (const day of [day10, day9]) {
                const n = await start(`Stored, told on ${day}`);
                const q = await line(n, 'Oil');
                const later = await unasked(n, day20, '120');
                await read(n, day40, '240');
                strict_1.default.deepEqual(await shows(q), unknown, '240 - 120, really 237');
                // Another line of that machine names the 120; marked, the use from
                // 3 to 120 would be lost there too.
                await strict_1.default.rejects(w.edit('reading', later, { new_meter: true }), notFirst);
                await follow(n, day);
                // 13 left, within 25.
                strict_1.default.deepEqual(await shows(q), ['soon', null, '237']);
            }
            // The later reading was marked before the plan line was written.
            const o = await start('Marked too late');
            const marked = await read(o, day40, '200', { new_meter: true });
            const r = await line(o, 'Oil');
            strict_1.default.deepEqual(await shows(r), unknown, '0 since, really 197');
            await follow(o);
            strict_1.default.match((0, due_again_words_js_1.dueWords)(await rowOf(r)).notes[0], new RegExp(`said on ${day10} and again on ${day40}.*off the later`, 'u'));
            await w.edit('reading', marked, { new_meter: false });
            strict_1.default.deepEqual(await shows(r), ['later', null, '197']);
            // The old meter's last reading is of the very day of the service.
            const x = await start('Read when it came in');
            const last = await read(x, day10, '505');
            const y = await line(x, 'Oil');
            strict_1.default.deepEqual(await shows(y), unknown, '505 and 3 on one day');
            await strict_1.default.rejects(follow(x), refusedWith(/Give the old meter's last reading an earlier day/u));
            await w.edit('reading', last, { read_on: day9 });
            await follow(x);
            await read(x, day40, '200');
            strict_1.default.deepEqual(await shows(y), ['later', null, '197']);
            // 60 typed for 560 on the plan line: corrected, 600 - 560 = 40.
            const c = await start('Typed low');
            const d = await plan(c, {
                every_hours: '250',
                last_done: day10,
                last_hours: '60',
            });
            await read(c, day40, '600');
            strict_1.default.deepEqual(await shows(d), unknown, '600 - 60 is 540, really 40');
            await w.edit('plan', d, { last_hours: '560' });
            strict_1.default.deepEqual(await shows(d), ['later', null, '40']);
        });
        await t.test('a first date still to come', async () => {
            const next = (0, due_world_js_1.plusDays)(today, 700);
            const m = await machine('Mistyped year');
            await strict_1.default.rejects(plan(m, { months: '6', last_done: next }), refusedWith(/^Last done is in the future\./u));
            const p = await plan(m, {
                months: '6',
                every_hours: '250',
                last_done: (0, due_world_js_1.plusDays)(today, -900),
                last_hours: '100',
            });
            await strict_1.default.rejects(w.edit('plan', p, { last_done: next }), refusedWith(/^Last done is in the future\./u));
            await read(m, (0, due_world_js_1.plusDays)(today, -3), '700');
            const stored = async (id) => {
                const { table, column } = await w.tables();
                await w.admin.query(`UPDATE ${table(due_fixture_js_1.DUE.plan)} SET "${column(due_fixture_js_1.DUE.plan, due_fixture_js_1.DUE.field('plan_last_done'))}" = $1::date WHERE record_id = $2`, [next, id]);
            };
            const says = async (at) => {
                const row = await rowOf(p);
                strict_1.default.deepEqual([row.status, row.gap, row.gapAt, row.dueOn, row.use?.used], [
                    'unknown',
                    'startToCome',
                    { title: null, field: 'Last done', value: null, day: next },
                    null,
                    null,
                ], at);
            };
            await stored(p.recordId);
            await says('stored before the block, nothing finished');
            // Correcting something else on it asks nothing about the date.
            const renamed = await w.edit('plan', p, {
                name: 'Grease',
                last_done: next,
            });
            let job = await w.add('job', { name: 'May', done_on: (0, due_world_js_1.plusDays)(today, -300), hours: '300' }, { machine: m.recordId, plan: p.recordId });
            job = await w.press('custom_job_action_start', job);
            await w.press('custom_job_action_finish', job);
            await says('a job finished since then');
            // Corrected, the job counts: 700 - 300 = 400 of 250.
            await w.edit('plan', renamed, { last_done: (0, due_world_js_1.plusDays)(today, -900) });
            const row = await rowOf(p);
            strict_1.default.deepEqual([row.status, row.use?.used], ['overdue', '400']);
        });
        await t.test('a finished job that is not counted is said', async () => {
            // The follow-up of the machine's plan has no meter here: a job without
            // a machine is no reading, so its day is not asked.
            const m = await machine('Undated');
            const p = await plan(m, {
                months: '6',
                last_done: (0, due_world_js_1.plusDays)(today, -9),
            });
            for (const [name, done_on] of [
                ['No day', null],
                ['Next week', (0, due_world_js_1.plusDays)(today, 7)],
            ]) {
                let job = await w.add('job', { name, ...(done_on && { done_on }) }, { plan: p.recordId });
                job = await w.press('custom_job_action_start', job);
                await w.press('custom_job_action_finish', job);
            }
            const row = await rowOf(p);
            strict_1.default.equal(row.lastDay, (0, due_world_js_1.plusDays)(today, -9));
            strict_1.default.deepEqual([row.notCounted?.title, row.notCounted?.day, row.notCounted?.more], ['No day', null, 1], 'a finished job was left out without a word');
        });
        await t.test('taking a reading away never hides a drop', async () => {
            const m = await machine('Neighbours');
            await read(m, (0, due_world_js_1.plusDays)(today, -10), '500');
            const fresh = await read(m, (0, due_world_js_1.plusDays)(today, -8), '0', {
                new_meter: true,
            });
            await read(m, (0, due_world_js_1.plusDays)(today, -6), '30');
            await strict_1.default.rejects(w.press('custom_reading_archive', fresh), refusedWith(/Without this reading/u));
            // Putting one back is asked like writing it.
            const n = await machine('Put back');
            await read(n, (0, due_world_js_1.plusDays)(today, -10), '100');
            const high = await read(n, (0, due_world_js_1.plusDays)(today, -8), '300');
            const away = await w.press('custom_reading_archive', high);
            await read(n, (0, due_world_js_1.plusDays)(today, -6), '200');
            await strict_1.default.rejects(w.press('custom_reading_restore', away), refusedWith(/later reading of Hours is lower/u));
        });
        await t.test('two people read one meter at once: one is asked why', async () => {
            // 100, then 150. One person corrects the first to 145, another the
            // second to 120: each is right against what is stored, both are not.
            const m = await machine('At once');
            const first = await read(m, (0, due_world_js_1.plusDays)(today, -9), '100');
            const second = await read(m, (0, due_world_js_1.plusDays)(today, -4), '150');
            const { table } = await w.tables();
            // The table is held so that nobody can store yet: both have asked what
            // stands beside theirs, or wait to ask, when it is let go.
            const holder = await w.admin.connect();
            try {
                await holder.query('BEGIN');
                await holder.query(`LOCK TABLE ${table(due_fixture_js_1.DUE.reading)} IN SHARE MODE`);
                // Until so many writers wait. The first one to wait stores first,
                // so what refuses the other never depends on who was quicker.
                const waiting = async (writers) => {
                    for (let tries = 0;; tries += 1) {
                        const { rows } = await w.admin.query('SELECT count(DISTINCT pid)::integer AS n FROM pg_locks WHERE NOT granted');
                        if (rows[0].n >= writers)
                            return;
                        strict_1.default.ok(tries < 400, 'two writers never came to wait');
                        await new Promise((done) => setTimeout(done, 25));
                    }
                };
                const one = w.edit('reading', first, { hours: '145' });
                await waiting(1);
                const other = w.edit('reading', second, { hours: '120' }, 'buyer');
                const both = Promise.allSettled([one, other]);
                await waiting(2);
                await holder.query('COMMIT');
                strict_1.default.deepEqual((await both).map((x) => x.status).sort(), ['fulfilled', 'rejected'], 'both readings of one meter were stored though one is lower');
            }
            finally {
                await holder.query('ROLLBACK').catch(() => undefined);
                holder.release();
            }
        });
        await t.test('one press, one follow-up, until it is finished', async () => {
            const m = await machine('Pressed');
            await read(m, (0, due_world_js_1.plusDays)(today, -40), '100');
            await read(m, (0, due_world_js_1.plusDays)(today, -4), '400');
            let p = await plan(m, {
                every_hours: '250',
                last_done: (0, due_world_js_1.plusDays)(today, -40),
                last_hours: '100',
            });
            strict_1.default.equal((await rowOf(p)).status, 'overdue');
            const press = (actor) => w.world.invoke('custom_plan_job_generate', { recordId: p.recordId, expectedRevision: p.revision }, { actor, idempotencyKey: (0, node_crypto_1.randomUUID)() });
            const both = await Promise.allSettled([
                press('manager'),
                press('buyer'),
            ]);
            strict_1.default.equal(both.filter((x) => x.status === 'fulfilled' && x.value.outcome === 'succeeded').length, 1, 'two presses at once made two follow-ups');
            const open = (await rowOf(p)).open;
            strict_1.default.ok(open, 'the row names the one in progress');
            await strict_1.default.rejects(press('manager'), /not finished yet/u);
            // The job carries the machine and the plan; it is finished with its day
            // and reading, and nothing is written on the plan.
            let job = await w.world.read('custom_job', open.id);
            job = await w.edit('job', job, { done_on: today, hours: '410' });
            strict_1.default.equal((await rowOf(p)).status, 'overdue', 'not done until finished');
            job = await w.press('custom_job_action_start', job);
            job = await w.press('custom_job_action_finish', job);
            const after = await rowOf(p);
            strict_1.default.deepEqual([
                after.status,
                after.lastDay,
                after.lastRecordId,
                after.use?.used,
                after.use?.dueAt,
                after.open,
            ], ['later', today, job.recordId, '0', '660', null]);
            strict_1.default.equal((await w.world.read('custom_plan', p.recordId)).revision, p.revision);
            // And again; a cancelled one lets go without counting as done.
            p = await w.edit('plan', p, { every_hours: '5' });
            strict_1.default.equal((await press('manager')).outcome, 'succeeded');
            const second = (await rowOf(p)).open;
            await w.press('custom_job_action_cancel', await w.world.read('custom_job', second.id));
            const cancelled = await rowOf(p);
            strict_1.default.equal(cancelled.open, null);
            strict_1.default.equal(cancelled.lastRecordId, job.recordId);
            strict_1.default.equal((await press('manager')).outcome, 'succeeded');
            // The machine's own page shows what is about it.
            const about = await w.list({
                record: { entityId: due_fixture_js_1.DUE.machine, id: m.recordId },
            });
            strict_1.default.deepEqual(about.rows.map((r) => r.record.id), [p.recordId]);
        });
        await t.test('another company sees and counts only its own', async () => {
            const second = await w.secondCompany();
            const before = await w.list();
            const m = await w.add('machine', { name: 'B' }, {}, { company: second });
            await w.add('plan', { months: '1', last_done: '2024-01-31' }, { machine: m.recordId }, { company: second });
            const theirs = await w.list({ company: second });
            strict_1.default.equal(theirs.rows.length, 1);
            strict_1.default.equal(theirs.counts.overdue, 1);
            strict_1.default.deepEqual((await w.list()).counts, before.counts);
            const crossed = await w.list({
                company: w.company,
                record: { entityId: due_fixture_js_1.DUE.machine, id: m.recordId },
            });
            strict_1.default.deepEqual(crossed.rows, [], 'a row crossed the company boundary');
        });
        await t.test('a person who may not open one list is told nothing', async () => {
            const changed = await w.admin.query(`UPDATE platform.current_policy_permission_grants g SET revoked_at = transaction_timestamp()
           FROM platform.current_policy_roles r
          WHERE (r.tenant_id, r.environment_id, r.role_id) = (g.tenant_id, g.environment_id, g.role_id)
            AND r.role_key = 'local-demo-full-release'
            AND g.permission_id = 'northstar.app:permission.custom_reading_read'`);
            strict_1.default.ok(changed.rowCount);
            strict_1.default.deepEqual(await w.due({}, 'buyer'), { kind: 'unavailable' });
        });
    });
});
