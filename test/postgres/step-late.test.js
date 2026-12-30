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
// postgres-suite: postgres-580 (estimate 200 s)
/**
 * FIRST-PAGE-1 on PostgreSQL: what is late, by the amounts of the design, and by
 * the rights of who looks.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const first_page_fixture_js_1 = require("../helpers/first-page-fixture.js");
const first_page_world_js_1 = require("../helpers/first-page-world.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
let w;
(0, node_test_1.before)(async () => {
    w = await (0, first_page_world_js_1.firstPageWorld)('step-late');
});
const clear = (local) => w.clear(local);
(0, node_test_1.default)('two working days: the design’s table, day by day', async () => {
    await w.round('Began Monday 7', '2026-12-07');
    const at = async (day) => {
        await w.today(day);
        const { late, dueToday } = await w.lateList(w.ana);
        return { late: (0, first_page_world_js_1.told)(late), today: (0, first_page_world_js_1.told)(dueToday) };
    };
    const nothing = { late: [], today: [] };
    strict_1.default.deepEqual(await at('2026-12-08'), nothing);
    strict_1.default.deepEqual(await at('2026-12-09'), {
        late: [],
        today: ['Began Monday 7: 2026-12-09, 0'],
    });
    strict_1.default.deepEqual(await at('2026-12-10'), {
        late: ['Began Monday 7: 2026-12-09, 1'],
        today: [],
    });
    // A holiday between moves it, as soon as it is entered.
    const holiday = await w.made(first_page_fixture_js_1.CLOSED, { name: 'Fair', from: '2026-12-08' });
    strict_1.default.deepEqual(await at('2026-12-10'), {
        late: [],
        today: ['Began Monday 7: 2026-12-10, 0'],
    });
    strict_1.default.deepEqual(await at('2026-12-11'), {
        late: ['Began Monday 7: 2026-12-10, 1'],
        today: [],
    });
    // And back, when it is taken away again.
    await w.act(w.ana, first_page_fixture_js_1.CLOSED, 'archive', holiday);
    strict_1.default.deepEqual((await at('2026-12-10')).late, [
        'Began Monday 7: 2026-12-09, 1',
    ]);
    await clear(first_page_world_js_1.ROUND);
    await w.round('Began Thursday 10', '2026-12-10');
    await w.round('Began Saturday 5', '2026-12-05');
    strict_1.default.deepEqual(await at('2026-12-12'), {
        late: ['Began Saturday 5: 2026-12-08, 4'],
        today: [],
    });
    strict_1.default.deepEqual(await at('2026-12-15'), {
        late: [
            'Began Saturday 5: 2026-12-08, 7',
            'Began Thursday 10: 2026-12-14, 1',
        ],
        today: [],
    });
    await clear(first_page_world_js_1.ROUND);
});
(0, node_test_1.default)('leaving the stage ends it, coming back begins it again', async () => {
    await w.today('2026-12-10');
    const id = await w.round('Twice', '2026-12-01');
    strict_1.default.deepEqual((0, first_page_world_js_1.told)((await w.lateList(w.ana)).late), [
        'Twice: 2026-12-03, 7',
    ]);
    const move = async (verb, day) => {
        await w.act(w.ana, first_page_world_js_1.ROUND, `action_${verb}`, id);
        await w.changedOn(first_page_world_js_1.ROUND, id, day, true);
    };
    // On the road it has a day of its own: one calendar day after it left.
    await move('leave', '2026-12-09');
    const road = await w.lateList(w.ana);
    strict_1.default.deepEqual([(0, first_page_world_js_1.told)(road.late), (0, first_page_world_js_1.told)(road.dueToday)], [[], ['Twice: 2026-12-10, 0']]);
    strict_1.default.equal(road.dueToday[0]?.stage, 'On the road');
    await move('turn_round', '2026-12-07');
    const [row] = (await w.lateList(w.ana)).late;
    strict_1.default.deepEqual([row?.began, row?.dueOn, row?.daysLate], ['2026-12-07', '2026-12-09', 1]);
    // Another change of the record does not begin it again.
    await w.act(w.ana, first_page_world_js_1.ROUND, 'update', id, {
        patch: { [(0, role_reads_fixture_js_1.field)(`${first_page_world_js_1.ROUND}_leaves`)]: '2026-12-24' },
    });
    await w.changedOn(first_page_world_js_1.ROUND, id, '2026-12-10', true);
    strict_1.default.equal((await w.lateList(w.ana)).late[0]?.began, '2026-12-07');
    await clear(first_page_world_js_1.ROUND);
});
(0, node_test_1.default)('a stage no change tells of is not guessed at', async () => {
    // As a writer leaves it that moves a record without saying so in a change:
    // a stage beside the one a new record starts in.
    const id = await w.round('Moved unsaid', '2026-12-01');
    await w.act(w.ana, first_page_world_js_1.ROUND, 'action_leave', id);
    const client = await w.admin.connect();
    try {
        await client.query("SET session_replication_role = 'replica'");
        await client.query(`UPDATE platform.trust_business_change_documents
            SET changes = replace(changes::text, 'state_field', 'unsaid_field')::jsonb
        WHERE record_type = $1 AND record_id = $2`, [(0, role_reads_fixture_js_1.entity)(first_page_world_js_1.ROUND), id]);
    }
    finally {
        await client.query("SET session_replication_role = 'origin'");
        client.release();
    }
    const { late, unknown } = await w.lateList(w.ana);
    strict_1.default.deepEqual((0, first_page_world_js_1.told)(late), []);
    strict_1.default.deepEqual(unknown.map(({ title, gap }) => [title, gap]), [['Moved unsaid', 'noBegin']]);
    await clear(first_page_world_js_1.ROUND);
});
(0, node_test_1.default)('by a date: the oldest first, today apart, an empty date is said', async () => {
    await w.today('2026-12-10');
    const job = (name, promised, technician = w.ben.worker) => w.made(first_page_world_js_1.JOB, { name, value: '1', ...(promised && { promised }) }, { technician });
    await job('Wednesday', '2026-12-09');
    await job('November', '2026-11-30');
    await job('Today', '2026-12-10');
    await job('Tomorrow', '2026-12-11');
    await job('No date');
    await job('Of Ana', '2026-12-01', w.ana.worker);
    const done = await job('Done', '2026-12-01');
    await w.act(w.ana, first_page_world_js_1.JOB, 'action_finish', done);
    const answer = await w.lateList(w.ana);
    strict_1.default.deepEqual((0, first_page_world_js_1.told)(answer.late), [
        'November: 2026-11-30, 10',
        'Of Ana: 2026-12-01, 9',
        'Wednesday: 2026-12-09, 1',
    ]);
    strict_1.default.deepEqual((0, first_page_world_js_1.told)(answer.dueToday), ['Today: 2026-12-10, 0']);
    strict_1.default.deepEqual(answer.unknown.map(({ title, gap, fieldLabel }) => [
        title,
        gap,
        fieldLabel,
    ]), [['No date', 'noDate', 'Promised']]);
    strict_1.default.deepEqual(answer.counts, { late: 3, today: 1, unknown: 1 });
});
(0, node_test_1.default)('a technician meets their own late jobs and nothing of anybody else’s', async () => {
    await w.round('Late round', '2026-12-01');
    await w.holdsOnly(w.ben, { key: first_page_world_js_1.TECHNICIAN, may: first_page_world_js_1.technicianMay });
    const own = await w.lateList(w.ben);
    strict_1.default.deepEqual((0, first_page_world_js_1.told)(own.late), [
        'November: 2026-11-30, 10',
        'Wednesday: 2026-12-09, 1',
    ]);
    strict_1.default.deepEqual(own.counts, { late: 2, today: 1, unknown: 1 });
    strict_1.default.equal(own.withheld, true, 'the rounds are not named, only that something is left out');
    strict_1.default.doesNotMatch(JSON.stringify(own), /Of Ana|Late round|Rounds/u);
});
(0, node_test_1.default)('who may not open the closed days is told no day worked out from them', async () => {
    const but = (part) => (id) => !id.includes(`:permission.${part}`);
    await w.holdsOnly(w.ben, { key: first_page_world_js_1.OFFICE, may: but(first_page_fixture_js_1.CLOSED) });
    const answer = await w.lateList(w.ben);
    strict_1.default.equal(answer.withheld, true);
    strict_1.default.doesNotMatch(JSON.stringify(answer), /Late round/u);
    await w.holdsOnly(w.ben, { key: first_page_world_js_1.OFFICE, may: () => true });
    const whole = await w.lateList(w.ben);
    strict_1.default.equal(whole.withheld, false);
    strict_1.default.match(JSON.stringify(whole), /Late round/u);
    await w.holdsOnly(w.ben, {
        key: first_page_world_js_1.OFFICE,
        may: (id) => !/:permission\.custom_/u.test(id),
    });
    strict_1.default.equal((await w.late(w.ben)).kind, 'unavailable');
});
(0, node_test_1.default)('a date hidden from the role leaves its rule out, and no day is told', async () => {
    await w.holdsOnly(w.ben, { key: first_page_fixture_js_1.HELPER, may: () => true });
    const answer = await w.lateList(w.ben);
    strict_1.default.equal(answer.withheld, true);
    strict_1.default.match(JSON.stringify(answer), /Late round/u);
    strict_1.default.doesNotMatch(JSON.stringify(answer), /November|Wednesday|No date|Promised|2026-11-30/u);
});
(0, node_test_1.default)('a role held in one company is no role in another', async () => {
    await w.holdsOnly(w.ben, { key: first_page_fixture_js_1.HELPER, may: () => true });
    await w.alsoHolds(w.ben, first_page_world_js_1.OFFICE, w.companyB);
    const held = (company) => w.run(w.ben.actor, (view) => w.world.runtime.heldRoles.read(view, company));
    strict_1.default.deepEqual(await held(w.companyB), [first_page_fixture_js_1.HELPER, first_page_world_js_1.OFFICE]);
    strict_1.default.deepEqual(await held(first_page_world_js_1.COMPANY), [first_page_fixture_js_1.HELPER]);
});
(0, node_test_1.default)('another company has its own, and an unknown one nothing', async () => {
    strict_1.default.deepEqual((await w.lateList(w.ana, w.companyB)).counts, {
        late: 0,
        today: 0,
        unknown: 0,
    });
    strict_1.default.equal((await w.late(w.ana, 'nonsense')).kind, 'unavailable');
    const other = await w.made(first_page_world_js_1.ROUND, { name: 'Of company B' }, {}, w.ana, w.companyB);
    await w.changedOn(first_page_world_js_1.ROUND, other, '2026-12-01');
    const { late } = await w.lateList(w.ana, w.companyB);
    strict_1.default.deepEqual((0, first_page_world_js_1.told)(late), ['Of company B: 2026-12-03, 7']);
    // A day this company is closed moves nothing in the other one.
    await w.made(first_page_fixture_js_1.CLOSED, {
        name: 'Ours',
        from: '2026-12-02',
        until: '2026-12-04',
    });
    strict_1.default.deepEqual((0, first_page_world_js_1.told)((await w.lateList(w.ana, w.companyB)).late), [
        'Of company B: 2026-12-03, 7',
    ]);
    strict_1.default.match((0, first_page_world_js_1.told)((await w.lateList(w.ana)).late).join('\n'), /Late round: 2026-12-08, 2/u);
    strict_1.default.doesNotMatch(JSON.stringify(await w.lateList(w.ana)), /Of company B/u);
});
(0, node_test_1.default)('without one list, each in turn, no other day', async () => {
    const { asked } = await (0, one_list_away_js_1.oneListAway)({
        admin: w.admin,
        gateway: w.world.runtime.queryGateway,
        run: (work) => w.run(w.ana.actor, (view) => work(view)),
        company: first_page_world_js_1.COMPANY,
    });
    strict_1.default.deepEqual(asked, ['northstar.steps:source.due']);
});
