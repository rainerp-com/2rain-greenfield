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
// postgres-suite: postgres-701 (estimate 200 s)
/**
 * TIME-RULES-1 on PostgreSQL, through the pages: a reason that never stops the
 * work, and hours that are approved for a week. The clocks are Denver's; weeks
 * begin on Monday. "Glaze firings" is a record type no code names.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const time_billing_fixture_js_1 = require("../helpers/time-billing-fixture.js");
const time_corrections_fixture_js_1 = require("../helpers/time-corrections-fixture.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const time_correctors_js_1 = require("../helpers/time-correctors.js");
const time_rules_fixture_js_1 = require("../helpers/time-rules-fixture.js");
const time_rules_world_js_1 = require("../helpers/time-rules-world.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
let shared;
const shop = () => (shared ??= (0, time_rules_world_js_1.rulesWorld)('time-rules-approved'));
(0, node_test_1.after)(async () => (await shared)?.stop());
const right = (local) => [(0, time_corrections_fixture_js_1.CORRECT_PERMISSION)(local), local];
const HOUR = 3600;
const answers = { asks_1: 'Bowls', asks_2: (0, time_rules_fixture_js_1.RESULT_OF)('even') };
(0, node_test_1.default)('a late start and hours over the plan ask for a reason, stop nothing, and are asked once', async () => {
    const s = await shop();
    const { w } = s;
    await w.settle();
    const firing = await s.made(time_rules_fixture_js_1.FIRING, { name: 'Late and long', planned_hours: '3' }, {});
    await w.clock('2025-04-07T13:40:00Z'); // 07:40
    await s.task(w.ben, time_rules_fixture_js_1.FIRING, firing, 'clock_in');
    const late = await s.one(time_rules_fixture_js_1.FIRING, firing);
    strict_1.default.deepEqual([late.state, late.owed], ['open', ['$late']]);
    // Asked at the clock, on whatever page that person is.
    strict_1.default.match((await s.page(w.ben, time_rules_fixture_js_1.FIRING, firing)).whole, /To be filled in: What kept you\?/u);
    await s.picture(w.ben, firing);
    await w.clock('2025-04-07T15:40:00Z');
    await s.task(w.ben, time_rules_fixture_js_1.FIRING, firing, 'clock_out', {
        ...answers,
        asks_late: 'The road was closed',
    });
    const first = await s.one(time_rules_fixture_js_1.FIRING, firing);
    strict_1.default.equal(first.state, 'closed');
    strict_1.default.equal(first.owed, undefined);
    strict_1.default.equal(first.said.$late, 'The road was closed');
    strict_1.default.match((await s.page(w.ana, time_rules_fixture_js_1.FIRING, firing)).text, /What kept you\?: The road was closed/u);
    // Back at 10:00: not the first clock of the day, so nobody is late.
    await w.clock('2025-04-07T16:00:00Z');
    await s.task(w.ben, time_rules_fixture_js_1.FIRING, firing, 'clock_in');
    // 2:00 and 1:30 are more than the 3:00 planned; without a word it ends too.
    await w.clock('2025-04-07T17:30:00Z');
    await s.picture(w.ben, firing);
    await s.task(w.ben, time_rules_fixture_js_1.FIRING, firing, 'clock_out', answers);
    // The plan was passed once; the next one is not asked.
    await w.clock('2025-04-07T18:00:00Z');
    await s.task(w.ben, time_rules_fixture_js_1.FIRING, firing, 'clock_in');
    await w.clock('2025-04-07T19:00:00Z');
    await s.picture(w.ben, firing);
    await s.task(w.ben, time_rules_fixture_js_1.FIRING, firing, 'clock_out', answers);
    const rows = await w.entries('manager', time_rules_fixture_js_1.FIRING, firing);
    strict_1.default.deepEqual(rows.map((one) => [one.state, one.seconds, one.owed ?? []]), [
        ['closed', 2 * HOUR, []],
        ['closed', 1.5 * HOUR, ['$over']],
        ['closed', HOUR, []],
    ]);
    // On time exactly at the minute is not late.
    const early = await w.record(time_rules_fixture_js_1.FIRING, 'On time');
    await w.clock('2025-04-08T13:00:30Z');
    await s.task(w.ana, time_rules_fixture_js_1.FIRING, early, 'clock_in');
    strict_1.default.equal((await s.one(time_rules_fixture_js_1.FIRING, early)).owed, undefined);
    await s.picture(w.ana, early);
    await s.task(w.ana, time_rules_fixture_js_1.FIRING, early, 'clock_out', answers);
});
(0, node_test_1.default)('a week is approved: nothing of it is added, changed or taken off, the refusal says who and when, and taking it back needs a reason', async () => {
    const s = await shop();
    const { w } = s;
    await w.settle();
    const visit = await s.visit('Approved week', '64');
    // Monday 6:00 less a break of 0:30, Sunday 23:00 to Monday 01:00 of the next.
    await s.clocked(w.ben, time_billing_fixture_js_1.VISIT, visit, '2025-05-05T14:00:00Z', 360);
    await s.clocked(w.ana, time_billing_fixture_js_1.VISIT, visit, '2025-05-06T14:00:00Z', 60);
    await s.clocked(w.ben, time_billing_fixture_js_1.VISIT, visit, '2025-05-12T05:00:00Z', 120);
    const typed = { period: '2025-05-05' };
    // Without the right there is no such button, whatever is sent.
    strict_1.default.equal((await s.button(w.ana, 'approveHours', time_billing_fixture_js_1.VISIT, 'list', typed)).asked.status, 403);
    const drop = await (0, time_correctors_js_1.named)(w, w.ana, [right(time_billing_fixture_js_1.VISIT)]);
    // The week is not over on its Sunday.
    await w.clock('2025-05-11T20:00:00Z');
    const early = await s.button(w.ana, 'approveHours', time_billing_fixture_js_1.VISIT, 'list', typed);
    strict_1.default.doesNotMatch(early.asked.html, /value="2025-05-05"/u);
    await w.clock('2025-05-13T15:00:00Z');
    const approve = await s.button(w.ana, 'approveHours', time_billing_fixture_js_1.VISIT, 'list', {
        ...typed,
        'people.0.person': w.ben.principal,
    });
    // 5.50 h and 2.00 h of Ben; Ana was not chosen.
    strict_1.default.match(approve.review.text, /Ben Okafor 2 7\.50 h/u);
    strict_1.default.doesNotMatch(approve.review.text, /Ana Ruiz 1/u);
    strict_1.default.doesNotMatch(approve.review.text, /CAD|64\.00/u);
    const done = await approve.yes();
    strict_1.default.match(done.text, /Ben Okafor 7\.50 h/u);
    // The same yes again approves nothing twice.
    await approve.yes();
    const { rows: kept } = await w.admin.query('SELECT from_day::text AS from, to_day::text AS to, entries, seconds::int FROM platform.time_approvals WHERE tenant_id=$1', [w.tenant]);
    strict_1.default.deepEqual(kept, [
        { from: '2025-05-05', to: '2025-05-11', entries: 2, seconds: 7.5 * HOUR },
    ]);
    const mine = (await w.entries('manager', time_billing_fixture_js_1.VISIT, visit)).find((one) => one.principalId === w.ben.principal);
    const on = { record: visit, entry: String(mine.entryId) };
    const who = /Ana Ruiz approved the hours of that period on 2025-05-13 at 09:00/u;
    for (const [act, more] of [
        [
            'correctTime',
            {
                startedAt: '2025-05-05T08:00',
                endedAt: '2025-05-05T09:00',
                reason: 'No',
            },
        ],
        ['removeTime', { reason: 'No' }],
        ['putBreakBack', { reason: 'No' }],
    ])
        strict_1.default.match((await s.button(w.ana, act, time_billing_fixture_js_1.VISIT, on, more)).review.text, who, act);
    // The writer refuses by itself: added, changed, moved into the week, taken off.
    const writes = (args) => (0, time_clock_world_js_1.outcome)(w.invoke(w.ana.actor, (0, time_corrections_fixture_js_1.CORRECT)(time_billing_fixture_js_1.VISIT), {
        recordId: visit,
        arguments: { reason: 'No', ...args },
    }));
    const entry = { entryId: mine.entryId, entryRevision: mine.revision };
    const day = (time) => `2025-05-07T${time}`;
    for (const args of [
        {
            act: 'add',
            workerRecordId: w.ben.worker,
            startedAt: day('08:00'),
            endedAt: day('09:00'),
        },
        {
            act: 'correct',
            ...entry,
            startedAt: '2025-05-05T08:00',
            endedAt: '2025-05-05T10:00',
        },
        { act: 'remove', ...entry },
        { act: 'breakBack', ...entry },
    ])
        strict_1.default.equal(await writes(args), 'timeClock.hoursApproved', `an approved hour was changed: ${args.act}`);
    // Added on its own page, the refusal says who and when as well.
    const added = await s.task(w.ana, time_billing_fixture_js_1.VISIT, visit, 'add_time', {
        person: w.ben.worker,
        from: day('08:00'),
        to: day('09:00'),
        reason: 'Forgot',
    });
    strict_1.default.match(added.text, /Ana Ruiz approved the hours of that period/u);
    // Ana's own hours of that week, and Ben's of the next, are open.
    await s.clocked(w.ben, time_billing_fixture_js_1.VISIT, visit, '2025-05-13T16:00:00Z', 60);
    await w.clock('2025-05-14T15:00:00Z');
    const next = (await w.entries('manager', time_billing_fixture_js_1.VISIT, visit)).at(-1);
    strict_1.default.equal(await writes({
        act: 'correct',
        entryId: next.entryId,
        entryRevision: next.revision,
        startedAt: day('10:00'),
        endedAt: day('11:00'),
    }), 'timeClock.hoursApproved', 'an hour was moved into an approved week');
    // Billed as today: approved hours go on a bill.
    strict_1.default.ok((await s.press(time_billing_fixture_js_1.VISIT, visit)).documentId);
    // Taken back with a reason, and both stay readable.
    const { rows: ids } = await w.admin.query('SELECT approval_id FROM platform.time_approvals WHERE tenant_id=$1', [w.tenant]);
    const approval = ids[0].approval_id;
    const period = '2025-05-05/2025-05-11';
    const bare = await s.button(w.ana, 'takeHoursBack', time_billing_fixture_js_1.VISIT, 'list', {
        period,
        approval,
    });
    strict_1.default.match(bare.review.text, /Reason/u);
    strict_1.default.doesNotMatch(bare.review.html, /data-step-review/u);
    const back = await s.button(w.ana, 'takeHoursBack', time_billing_fixture_js_1.VISIT, 'list', {
        period,
        approval,
        reason: 'A day was missing',
    });
    strict_1.default.equal((await back.yes()).status, 200);
    strict_1.default.equal(await writes({ act: 'breakBack', ...entry }), 'succeeded');
    const again = await s.button(w.ana, 'approveHours', time_billing_fixture_js_1.VISIT, 'list', {
        ...typed,
        'people.0.person': 'everybody',
    });
    strict_1.default.match(again.review.text, /Ben Okafor 2 8\.00 h/u);
    strict_1.default.match(again.review.text, /Ana Ruiz, 2025-05-14 09:00: A day was missing/u);
    await drop();
});
(0, node_test_1.default)('a clock that runs since that week is left out and named; hours that change before the yes are read again', async () => {
    const s = await shop();
    const { w } = s;
    const drop = await (0, time_correctors_js_1.named)(w, w.ana, [right(time_billing_fixture_js_1.VISIT)]);
    await w.settle();
    const visit = await s.visit('Still running', '64');
    await s.clocked(w.ana, time_billing_fixture_js_1.VISIT, visit, '2025-06-03T14:00:00Z', 60);
    await w.clock('2025-06-08T15:00:00Z'); // Sunday
    await w.clockIn(w.ben, time_billing_fixture_js_1.VISIT, visit);
    await w.clock('2025-06-09T15:00:00Z');
    const typed = { period: '2025-06-02', 'people.0.person': 'everybody' };
    const seen = await s.button(w.ana, 'approveHours', time_billing_fixture_js_1.VISIT, 'list', typed);
    strict_1.default.match(seen.review.text, /still running: Ben Okafor/u);
    // By hand, past the page: the writer looks at the clocks itself.
    const approve = (people) => (0, time_clock_world_js_1.outcome)(w.invoke(w.ana.actor, (0, time_corrections_fixture_js_1.CORRECT)(time_billing_fixture_js_1.VISIT), {
        recordId: visit,
        arguments: {
            act: 'approve',
            from: '2025-06-02',
            to: '2025-06-08',
            people,
        },
    }));
    strict_1.default.equal(await approve([{ principalId: w.ben.principal, entries: 0, seconds: 0 }]), 'timeClock.clockRuns');
    const [mine] = await w.entries('manager', time_billing_fixture_js_1.VISIT, visit);
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.invoke(w.ana.actor, (0, time_corrections_fixture_js_1.CORRECT)(time_billing_fixture_js_1.VISIT), {
        recordId: visit,
        arguments: {
            act: 'correct',
            reason: 'Longer',
            entryId: mine.entryId,
            entryRevision: mine.revision,
            startedAt: '2025-06-03T08:00',
            endedAt: '2025-06-03T10:00',
        },
    })), 'succeeded');
    strict_1.default.doesNotMatch((await seen.yes()).text, /Approved from/u);
    strict_1.default.equal(await approve([
        { principalId: w.ana.principal, entries: 1, seconds: HOUR },
    ]), 'timeClock.hoursChanged', 'other hours were approved than were read');
    // Other days than the company's week are no period.
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.invoke(w.ana.actor, (0, time_corrections_fixture_js_1.CORRECT)(time_billing_fixture_js_1.VISIT), {
        recordId: visit,
        arguments: {
            act: 'approve',
            from: '2025-06-03',
            to: '2025-06-03',
            people: [
                { principalId: w.ana.principal, entries: 1, seconds: 2 * HOUR },
            ],
        },
    })), 'timeClock.inputRefused');
    // An approval and a correction at one moment: one comes after the other.
    const [entry] = await w.entries('manager', time_billing_fixture_js_1.VISIT, visit);
    const both = await Promise.all([
        approve([{ principalId: w.ana.principal, entries: 1, seconds: 2 * HOUR }]),
        (0, time_clock_world_js_1.outcome)(w.invoke(w.ana.actor, (0, time_corrections_fixture_js_1.CORRECT)(time_billing_fixture_js_1.VISIT), {
            recordId: visit,
            arguments: {
                act: 'remove',
                reason: 'Not hers',
                entryId: entry.entryId,
                entryRevision: entry.revision,
            },
        })),
    ]);
    strict_1.default.equal(both.filter((one) => one === 'succeeded').length, 1, JSON.stringify(both));
    await w.settle();
    await drop();
});
(0, node_test_1.default)('two companies: hours are approved in one and stay open in the other, and nobody approves where they may not correct', async () => {
    const s = await shop();
    const { w } = s;
    const drop = await (0, time_correctors_js_1.named)(w, w.ana, [right(time_rules_fixture_js_1.FIRING)]);
    await w.settle();
    const here = await w.record(time_rules_fixture_js_1.FIRING, 'Here');
    const there = await w.record(time_rules_fixture_js_1.FIRING, 'There', w.companyB);
    for (const [record, start] of [
        [here, '2025-07-01T12:00:00Z'],
        [there, '2025-07-02T12:00:00Z'],
    ]) {
        await w.clock(start);
        const { entryId } = await w.clockIn(w.ben, time_rules_fixture_js_1.FIRING, record);
        await w.clock(start.replace('T12', 'T14'));
        // Ben answers nothing here: the clock is ended by his archived record's way.
        const { revision } = await w.world.read(time_rules_fixture_js_1.FIRING, record).catch(() => ({
            revision: null,
        }));
        void revision;
        await w.admin.query(`INSERT INTO platform.document_blobs(tenant_id,environment_id,owner_scope,digest,content_type,bytes)
         VALUES($1,$2,$3,encode(sha256($4::bytea),'hex'),'image/png',$4) ON CONFLICT DO NOTHING`, [
            w.tenant,
            w.environment,
            record === here ? agent_world_js_1.COMPANY : w.companyB,
            Buffer.from(record),
        ]);
        await w.admin.query(`INSERT INTO platform.document_versions(tenant_id,environment_id,link_id,version_id,upload_id,owner_scope,digest,entity_id,record_id,
           record_revision,field_id,file_name,actor_id,release_id,scan_policy_version)
         SELECT $1,$2,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),$3,encode(sha256($4::bytea),'hex'),$5,$6,1,$7,'k.png',$8,p.release_id,'test'
           FROM platform.active_release_pointers p WHERE p.tenant_id=$1`, [
            w.tenant,
            w.environment,
            record === here ? agent_world_js_1.COMPANY : w.companyB,
            Buffer.from(record),
            `northstar.app:entity.${time_rules_fixture_js_1.FIRING}`,
            record,
            `northstar.app:field.${time_rules_fixture_js_1.FIRING}_kiln_picture`,
            w.ben.principal,
        ]);
        const ended = await w.invoke(w.ben.actor, `${time_rules_fixture_js_1.FIRING}_clock_out`, {
            recordId: record,
            arguments: {
                entryId,
                entryRevision: 1,
                answers: { [time_rules_fixture_js_1.DONE]: 'Tiles', [time_rules_fixture_js_1.RESULT]: (0, time_rules_fixture_js_1.RESULT_OF)('cracked') },
            },
        });
        strict_1.default.equal(ended.outcome, 'succeeded');
    }
    await w.clock('2025-07-08T15:00:00Z');
    const typed = { period: '2025-06-30', 'people.0.person': 'everybody' };
    const seen = await s.button(w.ana, 'approveHours', time_rules_fixture_js_1.FIRING, 'list', typed);
    strict_1.default.match(seen.review.text, /Ben Okafor 1 2\.00 h/u, 'hours of the other company were approved too');
    strict_1.default.equal((await seen.yes()).status, 200);
    const [mine] = await w.entries('manager', time_rules_fixture_js_1.FIRING, here);
    const [other] = await w.entries('manager', time_rules_fixture_js_1.FIRING, there, w.companyB);
    strict_1.default.ok(mine.approved);
    strict_1.default.equal(other.approved, undefined, 'the other company was approved too');
    // Named in the first company only: in the second the button is not there.
    const denied = await s.button(w.ana, 'approveHours', time_rules_fixture_js_1.FIRING, 'list', typed, w.companyB);
    strict_1.default.equal(denied.asked.status, 403);
    strict_1.default.equal((await (0, time_clock_world_js_1.outcome)(w.invoke(w.ana.actor, (0, time_corrections_fixture_js_1.CORRECT)(time_rules_fixture_js_1.FIRING), {
        recordId: there,
        arguments: {
            act: 'approve',
            from: '2025-06-30',
            to: '2025-07-06',
            people: [
                { principalId: w.ben.principal, entries: 1, seconds: 2 * HOUR },
            ],
        },
    }))) === 'succeeded', false, 'hours were approved in a company without the right to correct there');
    await drop();
});
(0, node_test_1.default)('who sees only their own records approves nobody’s hours and reads none of them', async () => {
    const s = await shop();
    const { w } = s;
    const drop = await (0, time_correctors_js_1.named)(w, w.ben, [right(time_rules_fixture_js_1.LOAD)]);
    await w.settle();
    const load = await w.record(time_rules_fixture_js_1.LOAD, 'Of somebody else');
    await s.clocked(w.ana, time_rules_fixture_js_1.LOAD, load, '2025-07-01T14:00:00Z', 120);
    await w.clock('2025-07-08T15:00:00Z');
    const typed = { period: '2025-06-30', 'people.0.person': 'everybody' };
    const press = () => s.button(w.ben, 'approveHours', time_rules_fixture_js_1.LOAD, 'list', typed);
    // With the right alone the form is there.
    strict_1.default.match((await press()).review.text, /Ana Ruiz 1 2\.00 h/u);
    await s.role(w.ben, time_rules_fixture_js_1.POTTER);
    try {
        const kept = await press();
        strict_1.default.equal(kept.asked.status, 403, 'the hours of everybody were read by who sees only their own records');
        strict_1.default.doesNotMatch(kept.asked.text + kept.review.text, / h\b.*Entries|2\.00 h/u);
    }
    finally {
        await s.role(w.ben, null);
        await drop();
    }
});
(0, node_test_1.default)('a list over clocked time tells the break, the answers and who approved, and takes the break off its days', async () => {
    const s = await shop();
    const { w } = s;
    await w.settle();
    const firing = await w.record(time_rules_fixture_js_1.FIRING, 'Told in a list');
    // A list goes back some months from today, so this week is one to come.
    await w.clock('2031-06-02T12:30:00Z'); // 06:30
    await s.task(w.ben, time_rules_fixture_js_1.FIRING, firing, 'clock_in');
    // Taken while that clock runs, or it does not end the time.
    await s.picture(w.ben, firing, '2031-06-02T13:00:00Z');
    await w.clock('2031-06-02T18:30:00Z');
    await s.task(w.ben, time_rules_fixture_js_1.FIRING, firing, 'clock_out', answers);
    const read = (list, who = w.ana, label = 'Everybody') => w.run(who.actor, async (view) => {
        const { rows, totals } = await (0, source_lists_js_1.readSourceView)(w.world.runtime.queryGateway, view, `${agent_world_js_1.NS}:surface.custom_${list}_list`, label, agent_world_js_1.COMPANY);
        const of = rows.filter(({ values }) => values[index_js_1.TIME.day] === '2031-06-02');
        return {
            totals,
            rows: of.map(({ text }) => [index_js_1.TIME.hours, index_js_1.TIME.break, index_js_1.TIME.answers, index_js_1.TIME.owed, index_js_1.TIME.approved].map((column) => text[column] ?? '')),
        };
    });
    const said = 'Glaze: Even · Kiln picture: added · What came out: Bowls';
    // Six hours less the half one the rule takes off after five.
    strict_1.default.deepEqual((await read('time')).rows, [
        ['5.5 h', '0.5 h', said, '', ''],
    ]);
    const drop = await (0, time_correctors_js_1.named)(w, w.ana, [right(time_rules_fixture_js_1.FIRING)]);
    await w.clock('2031-06-09T15:00:00Z');
    const approve = await s.button(w.ana, 'approveHours', time_rules_fixture_js_1.FIRING, 'list', {
        period: '2031-06-02',
        'people.0.person': w.ben.principal,
    });
    strict_1.default.equal((await approve.yes()).status, 200);
    const told = ['5.5 h', '0.5 h', said, '', 'Ana Ruiz, 2031-06-09 09:00'];
    strict_1.default.deepEqual((await read('time')).rows, [told]);
    strict_1.default.deepEqual((await read('time', w.ben, 'Mine')).rows, [told]);
    // The record's own Time list says it in the same words, its hours to the cent.
    const page = (await s.page(w.ana, time_rules_fixture_js_1.FIRING, firing)).text;
    for (const one of ['5.50 h', '0.50 h', said, told[4]])
        strict_1.default.ok(page.includes(one), `${one} is not in ${page.slice(0, 3000)}`);
    strict_1.default.deepEqual((await read('time_by_day')).rows, [
        ['5.5 h', '0.5 h', '', '', ''],
    ]);
    await drop();
});
