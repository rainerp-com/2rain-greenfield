"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.oneThing = oneThing;
exports.oneSerial = oneSerial;
exports.theirMachine = theirMachine;
exports.meter = meter;
exports.whose = whose;
exports.bands = bands;
exports.estimates = estimates;
exports.dueFirst = dueFirst;
exports.closestRule = closestRule;
exports.declined = declined;
exports.personTasks = personTasks;
exports.numbers = numbers;
/**
 * PROOF-2, SCENARIOS-REPAIR.md: the scenarios about records, each with the
 * scenario's own figures and its undo, over `proof2-repair-records.ts`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const agent_world_js_1 = require("../agent/agent-world.js");
const proof2_repair_records_js_1 = require("./proof2-repair-records.js");
const proof_names_js_1 = require("./proof-names.js");
const proof2_repair_world_js_1 = require("./proof2-repair-world.js");
const has = (sentence) => new RegExp(sentence.replaceAll('.', '\\.'), 'u');
/** S3 */
async function oneThing(w) {
    const id = await w.create(proof2_repair_records_js_1.MACHINE, { number: 'M-3', plate: 'KX 204' });
    // Undo: archived, gone from the list, and back.
    const { revision } = await w.world.read(proof2_repair_records_js_1.MACHINE, id);
    strict_1.default.equal(await w.archive(proof2_repair_records_js_1.MACHINE, id), 'succeeded');
    const listed = async () => (await w.all(proof2_repair_records_js_1.MACHINE)).some((one) => one.recordId === id);
    strict_1.default.equal(await listed(), false);
    strict_1.default.equal(await w.restore(proof2_repair_records_js_1.MACHINE, id, revision + 1), 'succeeded');
    strict_1.default.equal(await listed(), true);
}
/** S4 */
async function oneSerial(w) {
    const [birch, oak] = [await w.party('Birch S4'), await w.party('Oak S4')];
    const add = (serial, more, links) => w.create(proof2_repair_records_js_1.MACHINE, { number: 'M-4', serial, ...more }, links);
    const first = await add('ZT-88', {}, { customer: birch });
    const TAKEN = /“?"?Serial"? already has this value on another active record/u;
    for (const [more, links] of [
        [{}, { customer: birch }],
        [{}, { customer: oak }],
        [{ one_of_ours: true }, {}],
    ])
        strict_1.default.match(await (0, proof2_repair_world_js_1.said)(add('zt-88', more, links)), TAKEN);
    const count = async () => (await w.all(proof2_repair_records_js_1.MACHINE)).filter((one) => /^zt-88$/iu.test(String(one.values[(0, proof_names_js_1.field)(`${proof2_repair_records_js_1.MACHINE}_serial`)]))).length;
    strict_1.default.equal(await count(), 1);
    // Undo, written down: archived, its serial is free; then it stays archived.
    const revision = await w.revision(proof2_repair_records_js_1.MACHINE, first);
    strict_1.default.equal(await w.archive(proof2_repair_records_js_1.MACHINE, first), 'succeeded');
    await add('zt-88', {}, { customer: oak });
    strict_1.default.match(await w.restore(proof2_repair_records_js_1.MACHINE, first, revision + 1), TAKEN);
    strict_1.default.equal(await count(), 1);
}
/** A customer with the number the office gives it. */
async function account(w, name, number) {
    const id = await w.party(name);
    await w.press('party_update', {
        ...(await w.onRecord('party', id)),
        patch: { [(0, proof_names_js_1.field)('custom_party_account_number')]: String(number) },
    });
    return id;
}
/** S5 */
async function theirMachine(w) {
    const [birch, oak] = [
        await account(w, 'Birch S5', 51),
        await account(w, 'Oak S5', 52),
    ];
    const mower = await w.create(proof2_repair_records_js_1.MACHINE, { number: 'M-5', owner_number: '51' }, { customer: birch });
    const visit = (customer, number) => w.create(proof2_repair_records_js_1.VISIT, { name: 'Mower', account: number }, { customer, machine: mower });
    for (const number of ['51', '52'])
        strict_1.default.match(await (0, proof2_repair_world_js_1.said)(visit(oak, number)), has(proof2_repair_records_js_1.NOT_THEIRS));
    const id = await visit(birch, '51');
    strict_1.default.equal(await w.value(proof2_repair_records_js_1.VISIT, id, 'account'), '51');
    // The customer of a saved record is changed by nothing: no press takes it.
    strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.edit(proof2_repair_records_js_1.VISIT, id, { name: 'Mower' }, { customer: oak })), /MODULE_INPUT_MALFORMED/u);
    strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.edit(proof2_repair_records_js_1.VISIT, id, { account: '52' })), has(proof2_repair_records_js_1.NOT_THEIRS));
}
/** S6 */
async function meter(w) {
    const { today } = await due(w, '');
    const m = await w.create(proof2_repair_records_js_1.MACHINE, {
        number: 'M-6',
        own_hours: '1000',
        last_service: plus(today, -60),
        hours_at_last_service: '0',
    });
    const read = (back, hours, reason) => w.create(proof2_repair_records_js_1.READING, {
        name: hours,
        read_on: plus(today, -back),
        hours,
        ...(reason && { reason }),
    }, { machine: m });
    const now = async () => (await due(w, m)).row.use.reading;
    await read(20, '410');
    strict_1.default.match(await (0, proof2_repair_world_js_1.said)(read(10, '398')), /MODULE_METER_READING_REFUSED The last reading of Hours is higher than this one: 410 on .*Say why in Reason\./u);
    strict_1.default.equal(await now(), '410');
    const lower = await read(10, '398', 'typed wrong last time');
    strict_1.default.equal(await now(), '398');
    // A day before the 410: judged by its own day, the figure of now stays.
    await read(25, '405');
    strict_1.default.equal(await now(), '398');
    strict_1.default.equal(await w.archive(proof2_repair_records_js_1.READING, lower), 'succeeded');
    strict_1.default.equal(await now(), '410');
}
/** What the Due page says of one machine, and which day it is. */
async function due(w, about) {
    const answer = (await w.due());
    const row = answer.rows.find(({ record }) => record.id === about);
    return { today: answer.today, row: row };
}
/** S7: that such a job is not billed is in `proof2-repair-own-days.ts`. */
async function whose(w) {
    strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.create(proof2_repair_records_js_1.JOB, { name: 'S7' })), has(proof2_repair_records_js_1.WHOSE));
    await w.create(proof2_repair_records_js_1.JOB, { name: 'S7 ours', for_ourselves: true });
}
/** S10 */
async function bands(w) {
    const job = async (first) => w.create(proof2_repair_records_js_1.PRICED, {
        name: 'Bands',
        first_band: first,
        second_band: '1.3',
        third_band: '1.2',
    });
    const old = await job('1.5');
    let n = 0;
    const line = (parent, cost, list, typed) => w.create(`${proof2_repair_records_js_1.PRICED}_lines`, {
        line_number: String((n += 1)),
        part: 'Part',
        quantity: '2',
        cost,
        ...(list && { list_price: list }),
        ...(typed && { typed_price: typed }),
    }, { parent });
    const reads = async (id) => [
        await w.value(`${proof2_repair_records_js_1.PRICED}_lines`, id, 'unit_price'),
        await w.value(`${proof2_repair_records_js_1.PRICED}_lines`, id, 'amount'),
    ];
    const rows = [];
    for (const [cost, list, typed, unit, two] of [
        ['8.25', undefined, undefined, '12.375', '24.75'],
        ['8.25', '14', undefined, '14.000', '28.00'],
        ['8.25', '11', undefined, '12.375', '24.75'],
        ['8.25', '14', '13', '13.000', '26.00'],
        ['20', undefined, undefined, '26.000', '52.00'],
        ['80', undefined, undefined, '96.000', '192.00'],
    ]) {
        const id = await line(old, cost, list, typed);
        rows.push(id);
        strict_1.default.deepEqual(await reads(id), [unit, two], `${cost} ${list ?? ''} ${typed ?? ''}`);
    }
    // The band is the job's own: a new job has 60 %, the old one keeps 50 %.
    const later = await job('1.6');
    strict_1.default.deepEqual(await reads(await line(later, '8.25')), ['13.200', '26.40']);
    strict_1.default.deepEqual(await reads(await line(old, '8.25')), ['12.375', '24.75']);
    await w.edit(`${proof2_repair_records_js_1.PRICED}_lines`, rows[3], { typed_price: null });
    strict_1.default.deepEqual(await reads(rows[3]), ['14.000', '28.00']);
}
/** S16, S17 */
async function estimates(w) {
    const birch = await account(w, 'Birch S16', 16);
    const estimate = async (name) => {
        const id = await w.create(proof2_repair_records_js_1.ESTIMATE, { name, account: '16' }, { customer: birch });
        for (const [k, [work, quantity, hours, amount]] of [
            ['Filter', '3', '0', '54'],
            ['Labour', '2.5', '2.5', '160'],
            ['Other', '1', '0', '40'],
        ].entries())
            await w.create(`${proof2_repair_records_js_1.ESTIMATE}_lines`, { line_number: String(k + 1), work, quantity, hours, amount }, { parent: id });
        return id;
    };
    const id = await estimate('S16');
    strict_1.default.deepEqual([
        await w.value(proof2_repair_records_js_1.ESTIMATE, id, 'agreed_amount'),
        await w.value(proof2_repair_records_js_1.ESTIMATE, id, 'quoted_hours'),
    ], ['254.00', '2.50']);
    const seven = await w.create(`${proof2_repair_records_js_1.ESTIMATE}_lines`, {
        line_number: '9',
        work: 'Seven',
        quantity: '7',
        hours: '0',
        amount: '100',
    }, { parent: await estimate('Seven') });
    strict_1.default.equal(await w.value(`${proof2_repair_records_js_1.ESTIMATE}_lines`, seven, 'unit_price'), '14.286');
    strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.edit(proof2_repair_records_js_1.ESTIMATE, id, { agreed_amount: '9' })), /outside its writable set/u);
    // It is a paper: nothing on it takes stock, completes or bills.
    const actions = w.authored.operations
        .map(({ operationId }) => operationId.split('operation.')[1])
        .filter((one) => one.startsWith(`${proof2_repair_records_js_1.ESTIMATE}_`));
    strict_1.default.deepEqual(actions.filter((one) => !/_(?:create|update|archive|restore)$/u.test(one)), [`${proof2_repair_records_js_1.ESTIMATE}_action_accept`, `${proof2_repair_records_js_1.ESTIMATE}_action_reject`]);
    const jobsOf = async (name) => (await w.all(proof2_repair_records_js_1.JOB)).filter((one) => one.values[(0, proof_names_js_1.field)(`${proof2_repair_records_js_1.JOB}_name`)] === name);
    await w.move(proof2_repair_records_js_1.ESTIMATE, id, 'accept');
    const [job, ...more] = await jobsOf('S16');
    strict_1.default.ok(job && !more.length, 'one job');
    strict_1.default.deepEqual([
        await w.value(proof2_repair_records_js_1.JOB, job.recordId, 'agreed_amount'),
        await w.value(proof2_repair_records_js_1.JOB, job.recordId, 'quoted_hours'),
        await w.state(proof2_repair_records_js_1.JOB, job.recordId),
    ], ['254.00', '2.50', 'draft']);
    const copied = async () => (await w.linesOf(`${proof2_repair_records_js_1.JOB}_lines`, job.recordId))
        .map(({ values }) => ['work', 'quantity', 'amount']
        .map((one) => String(values[(0, proof_names_js_1.field)(`${proof2_repair_records_js_1.JOB}_lines_${one}`)]))
        .join(' '))
        .sort();
    strict_1.default.deepEqual(await copied(), [
        'Filter 3.00 54.00',
        'Labour 2.50 160.00',
        'Other 1.00 40.00',
    ]);
    const NOT_NOW = /MODULE_OPERATION_PRECONDITION_REFUSED/u;
    strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.move(proof2_repair_records_js_1.ESTIMATE, id, 'accept')), NOT_NOW);
    strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.edit(proof2_repair_records_js_1.ESTIMATE, id, { name: 'Other' })), NOT_NOW);
    strict_1.default.equal((await jobsOf('S16')).length, 1);
    const lineOf = async (type, parent) => (await w.linesOf(type, parent)).find(({ values }) => values[(0, proof_names_js_1.field)(`${type}_work`)] === 'Filter').recordId;
    await w.edit(`${proof2_repair_records_js_1.JOB}_lines`, await lineOf(`${proof2_repair_records_js_1.JOB}_lines`, job.recordId), {
        quantity: '4',
    });
    const quoted = await lineOf(`${proof2_repair_records_js_1.ESTIMATE}_lines`, id);
    strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.edit(`${proof2_repair_records_js_1.ESTIMATE}_lines`, quoted, { quantity: '9' })), NOT_NOW);
    strict_1.default.deepEqual([
        await w.value(`${proof2_repair_records_js_1.ESTIMATE}_lines`, quoted, 'quantity'),
        await w.value(proof2_repair_records_js_1.ESTIMATE, id, 'agreed_amount'),
    ], ['3.00', '254.00']);
    // Undo: the job is cancelled.
    await w.move(proof2_repair_records_js_1.JOB, job.recordId, 'cancel');
    strict_1.default.equal(await w.state(proof2_repair_records_js_1.JOB, job.recordId), 'cancelled');
    // 101 lines: refused in words, and no job with 100 of them.
    const long = await w.create(proof2_repair_records_js_1.ESTIMATE, { name: 'Long', account: '16' }, { customer: birch });
    for (let k = 1; k <= 101; k += 1)
        await w.create(`${proof2_repair_records_js_1.ESTIMATE}_lines`, {
            line_number: String(k),
            work: 'Work',
            quantity: '1',
            hours: '0',
            amount: '1',
        }, { parent: long });
    strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.move(proof2_repair_records_js_1.ESTIMATE, long, 'accept')), /There are more than 100 lines to copy\. Nothing was changed\./u);
    strict_1.default.deepEqual([(await jobsOf('Long')).length, await w.state(proof2_repair_records_js_1.ESTIMATE, long)], [0, 'draft']);
}
const plus = (day, days, months = 0) => {
    const at = new Date(`${day}T12:00:00Z`);
    at.setUTCMonth(at.getUTCMonth() + months);
    return new Date(at.getTime() + days * 86_400_000).toISOString().slice(0, 10);
};
/**
 * S39, on the days of the scenario moved to today: last done 52 days before
 * the reading (10 August and 1 October), and 4 months and a day before it.
 */
async function dueFirst(w) {
    const { today } = await due(w, '');
    const machine = async (last, hours, name = hours) => {
        const id = await w.create(proof2_repair_records_js_1.MACHINE, {
            number: `S39 ${name}`,
            own_hours: '200',
            last_service: last,
            hours_at_last_service: '1040',
        });
        await w.create(proof2_repair_records_js_1.READING, { name: 'R', read_on: today, hours }, { machine: id });
        return id;
    };
    const says = async (id) => {
        const { row } = await due(w, id);
        return [row.status, row.use.left, row.use.dueAt, row.dueOn];
    };
    const august = plus(today, -52);
    const inTime = plus(august, 0, 4);
    for (const [hours, status, left] of [
        ['1215', 'later', '25'],
        ['1222', 'soon', '18'],
        ['1241', 'overdue', '-1'],
    ])
        strict_1.default.deepEqual(await says(await machine(august, hours)), [
            status,
            left,
            '1240',
            inTime,
        ]);
    const older = plus(plus(today, -1), 0, -4);
    const byDate = await machine(older, '1100');
    strict_1.default.deepEqual((await says(byDate)).slice(0, 2), ['overdue', '140']);
    // Done today at 1,246: next at 1,446 or in four months.
    const done = await machine(august, '1241', 'done');
    const service = await w.create(proof2_repair_records_js_1.SERVICE, { name: 'Service' }, { machine: done });
    strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.move(proof2_repair_records_js_1.SERVICE, service, 'finish')), has(proof2_repair_records_js_1.HOURS_NEEDED));
    await w.edit(proof2_repair_records_js_1.SERVICE, service, { done_on: today, hours: '1246' });
    await w.move(proof2_repair_records_js_1.SERVICE, service, 'finish');
    const after = (await due(w, done)).row;
    strict_1.default.deepEqual([after.status, after.use.dueAt, after.dueOn], ['later', '1446', plus(today, 0, 4)]);
    // Undo: opened again, it is due as before.
    await w.move(proof2_repair_records_js_1.SERVICE, service, 'reopen');
    strict_1.default.deepEqual((await says(done)).slice(2), ['1240', inTime]);
}
/** S40 */
async function closestRule(w) {
    const { today } = await due(w, '');
    const press = await w.create(proof2_repair_records_js_1.KIND, { name: 'Press', every_hours: '200' });
    const last = { last_service: plus(today, -10), hours_at_last_service: '500' };
    const machine = (number, more) => w.create(proof2_repair_records_js_1.MACHINE, { number, ...more }, { kind: press });
    const at = async (id) => (await due(w, id)).row.use?.dueAt;
    const two = await machine('Press 2', last);
    const three = await machine('Press 3', { ...last, own_hours: '150' });
    for (const id of [two, three])
        await w.create(proof2_repair_records_js_1.READING, { name: 'R', read_on: today, hours: '510' }, { machine: id });
    strict_1.default.deepEqual([await at(two), await at(three)], ['700', '650']);
    const four = await machine('Press 4', {});
    const none = (await due(w, four)).row;
    strict_1.default.deepEqual([none.status, none.gap], ['unknown', 'neverDone']);
    await w.edit(proof2_repair_records_js_1.MACHINE, three, { own_hours: null });
    strict_1.default.equal(await at(three), '700');
}
/** S18; who may press it is asked in the workshop with its staff. */
async function declined(w) {
    const birch = await account(w, 'Birch S18', 18);
    const id = await w.create(proof2_repair_records_js_1.ESTIMATE, { name: 'S18', account: '18' }, { customer: birch });
    strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.move(proof2_repair_records_js_1.ESTIMATE, id, 'reject')), /“Reason” on S18 is empty\. Write it there first\. Nothing was changed\./u);
    await w.edit(proof2_repair_records_js_1.ESTIMATE, id, { reason: 'too dear' });
    await w.move(proof2_repair_records_js_1.ESTIMATE, id, 'reject');
    strict_1.default.equal(await w.state(proof2_repair_records_js_1.ESTIMATE, id), 'rejected');
    strict_1.default.equal(await w.value(proof2_repair_records_js_1.ESTIMATE, id, 'reason'), 'too dear');
    strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.move(proof2_repair_records_js_1.ESTIMATE, id, 'accept')), /MODULE_OPERATION_PRECONDITION_REFUSED/u);
}
/** S20: each person's own list, open tasks only, by day and order. */
async function personTasks(w) {
    const [ana, ben] = [
        await w.seat('manager', 'Ana'),
        await w.seat('buyer', 'Ben'),
    ];
    const birch = await account(w, 'Birch S20', 20);
    const job = async (name) => w.create(proof2_repair_records_js_1.JOB, { name, account: '20' }, { customer: birch });
    const open = await job('S20');
    await w.move(proof2_repair_records_js_1.JOB, open, 'open_job');
    const task = (name, on, order, person) => w.create(proof2_repair_records_js_1.TASK, { name, day: on, order }, { job: open, person });
    await task('Weld', '2026-12-21', '2', ana);
    const drain = await task('Drain', '2026-12-21', '1', ana);
    await task('Early', '2026-12-20', '9', ana);
    await task('Paint', '2026-12-21', '1', ben);
    const list = async (actor) => (await w.page(`${proof2_repair_records_js_1.TASK}_list`, {
        [`${proof_names_js_1.N}parameter.${proof2_repair_records_js_1.TASK}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
        view: `${proof_names_js_1.N}list_view.custom_${proof2_repair_records_js_1.TASK}_list_my_open_tasks`,
    }, actor))
        .match(/\b(?:Weld|Drain|Early|Paint|Draft job's)\b/gu)
        // A row says its name twice: as its title and as its link.
        ?.filter((name, k, names) => name !== names[k - 1]);
    strict_1.default.deepEqual(await list(), ['Early', 'Drain', 'Weld']);
    strict_1.default.deepEqual(await list('buyer'), ['Paint']);
    await w.move(proof2_repair_records_js_1.TASK, drain, 'finish');
    strict_1.default.deepEqual(await list(), ['Early', 'Weld']);
    await w.move(proof2_repair_records_js_1.TASK, drain, 'open_again');
    strict_1.default.deepEqual(await list(), ['Early', 'Drain', 'Weld']);
    // The stage of the job is no part of the list: a Draft job's task is on it.
    await w.create(proof2_repair_records_js_1.TASK, { name: "Draft job's", day: '2026-12-22', order: '1' }, { job: await job('S20 draft'), person: ana });
    strict_1.default.deepEqual(await list(), ['Early', 'Drain', 'Weld', "Draft job's"]);
}
/** S8: two estimates at one moment, the job a yes makes, and an archived one. */
async function numbers(w) {
    const birch = await account(w, 'Birch S8', 8);
    const estimate = (name) => w.create(proof2_repair_records_js_1.ESTIMATE, { name, account: '8' }, { customer: birch });
    const number = async (id) => String(await w.value(proof2_repair_records_js_1.ESTIMATE, id, 'estimate_number'));
    const first = await Promise.all([estimate('S8 a'), estimate('S8 b')]);
    const given = (await Promise.all(first.map(number))).sort();
    strict_1.default.ok(given.every((one) => /^E-\d{4}$/u.test(one)));
    const [low, high] = given.map((one) => Number(one.slice(2)));
    strict_1.default.equal(high, low + 1, 'two at once: one number after the other');
    // The yes to the second makes a job with a number of its own.
    await w.move(proof2_repair_records_js_1.ESTIMATE, first[1], 'accept');
    const jobs = (await w.all(proof2_repair_records_js_1.JOB)).filter((one) => one.values[(0, proof_names_js_1.field)(`${proof2_repair_records_js_1.JOB}_name`)] === 'S8 b');
    strict_1.default.equal(jobs.length, 1);
    strict_1.default.match(String(jobs[0].values[(0, proof_names_js_1.field)(`${proof2_repair_records_js_1.JOB}_job_number`)]), /^J-\d{4}$/u);
    // An archived one keeps its number: it is not used again.
    const last = await estimate('S8 c');
    strict_1.default.equal(await w.archive(proof2_repair_records_js_1.ESTIMATE, last), 'succeeded');
    strict_1.default.equal(Number((await number(await estimate('S8 d'))).slice(2)), high + 2);
}
