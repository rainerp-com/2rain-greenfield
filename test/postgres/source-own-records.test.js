"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-753 (estimate 90 s)
/**
 * SOURCES-MORE-1 on PostgreSQL, the core: a technician who sees only their own
 * jobs. A list over an engine gives them neither the time nor the request on
 * somebody else's job, and no sum, count or tab that tells it. Who asked never
 * decides, and another company's job stands in no list of this one.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const N = 'northstar.app:';
const ENTRIES = `${N}surface.custom_time_list`;
const DAYS = `${N}surface.custom_time_by_day_list`;
const WAITING = `${N}surface.custom_approvals_list`;
(0, node_test_1.default)('a list over an engine keeps a person to their own jobs', async (t) => {
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('source-own-records', (0, role_reads_fixture_js_1.releaseWithGiving)(...role_reads_fixture_js_1.jobApprovals, role_reads_fixture_js_1.ownJobs, role_reads_fixture_js_1.clockOnJobs, (0, source_lists_js_1.readyList)(index_js_1.TIME_SOURCES.entries), (0, source_lists_js_1.readyList)(index_js_1.TIME_SOURCES.days), (0, source_lists_js_1.readyList)(index_js_1.APPROVAL_SOURCES.waiting)));
    const job = (name, technician, company = role_reads_world_js_1.COMPANY) => w.made(role_reads_fixture_js_1.JOB, { name, value: '10' }, { technician }, w.ana, company);
    const [alpha, bravo, elsewhere] = [
        await job('Alpha', w.ben.worker),
        await job('Bravo', w.ana.worker),
        await job('Elsewhere', w.ana.worker, w.companyB),
    ];
    const at = (time) => w.clock(`2031-03-04T${time}:00Z`);
    const clocked = async (who, on, from, to) => {
        await at(from);
        await w.clockIn(who, role_reads_fixture_js_1.JOB, on);
        await at(to);
        await w.settle();
    };
    // Ana: 2 h on Ben's job, 3 h on her own, 1 h in the other company. Ben: 1 h.
    await clocked(w.ana, alpha, '08:00', '10:00');
    await clocked(w.ana, bravo, '10:00', '13:00');
    await clocked(w.ana, elsewhere, '13:00', '14:00');
    await clocked(w.ben, alpha, '14:00', '15:00');
    const read = (who, list, label, company = role_reads_world_js_1.COMPANY) => w.run(who.actor, (view) => (0, source_lists_js_1.readSourceView)(w.world.runtime.queryGateway, view, list, label, company));
    const hours = ({ totals }) => totals[0].sums.map(({ value }) => value);
    await t.test('the time on somebody else’s job is in no row and no sum', async () => {
        const all = await read(w.ana, ENTRIES, 'Everybody');
        strict_1.default.deepEqual([all.total, hours(all)], [3, ['6']]);
        const his = await read(w.ben, ENTRIES, 'Everybody');
        strict_1.default.deepEqual(his.rows.map(({ text }) => text[index_js_1.TIME.title]), ['Alpha', 'Alpha'], 'the time on a job that is not his is listed');
        strict_1.default.deepEqual([his.total, hours(his)], [2, ['3']]);
    });
    await t.test('nor in the sum of a day, which says that it is not all', async () => {
        const days = async (who) => (await read(who, DAYS, 'Everybody')).rows
            .map(({ text }) => [
            text[index_js_1.TIME.person],
            text[index_js_1.TIME.hours],
            text[index_js_1.TIME.leftOut] ? 'not all' : 'all',
        ])
            .sort();
        strict_1.default.deepEqual(await days(w.ben), [
            ['Ana Ruiz', '2 h', 'not all'],
            ['Ben Okafor', '1 h', 'all'],
        ], 'a day holds the time on a job that is not his');
        // Hers is not whole either: an hour of it was in the other company.
        strict_1.default.deepEqual(await days(w.ana), [
            ['Ana Ruiz', '5 h', 'not all'],
            ['Ben Okafor', '1 h', 'all'],
        ]);
    });
    await t.test('another company has its own', async () => {
        const there = await read(w.ana, ENTRIES, 'Everybody', w.companyB);
        strict_1.default.deepEqual(there.rows.map(({ text }) => text[index_js_1.TIME.title]), ['Elsewhere'], 'a job of another company is listed');
    });
    const ask = (who, recordId) => w.run(who.actor, (view) => w.world.runtime.recordApprovals.submit(view, `${N}operation.${role_reads_fixture_js_1.JOB}_action_finish`, { recordId, expectedRevision: 1 }, role_reads_world_js_1.COMPANY));
    await ask(w.ana, alpha);
    await ask(w.ana, bravo);
    await t.test('a request on somebody else’s job is not told', async () => {
        const his = await read(w.ben, WAITING, 'All that wait');
        strict_1.default.deepEqual(his.rows.map(({ text }) => text[index_js_1.APPROVALS.title]), ['Alpha'], 'a request on a job that is not his is listed');
        strict_1.default.equal(his.total, 1);
        strict_1.default.equal((await read(w.ben, WAITING, 'Mine to decide')).total, 1);
    });
    await t.test('who asked never decides', async () => {
        const hers = await read(w.ana, WAITING, 'All that wait');
        strict_1.default.deepEqual(hers.rows.map(({ text }) => [
            text[index_js_1.APPROVALS.title],
            text[index_js_1.APPROVALS.mine],
        ]), [
            ['Alpha', 'No'],
            ['Bravo', 'No'],
        ], 'who asked is offered the decision');
    });
});
