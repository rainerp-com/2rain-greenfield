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
// postgres-suite: postgres-185 (estimate 42 s)
/**
 * DAILY-STEP (migration 0255): "every day, for each record where X is due, do Y",
 * on real logins and tables. Built switched off: X, Y and every run here are the
 * test's own. Each world has two companies and two owners.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const daily_items_js_1 = require("../../packages/postgres-provider/src/daily-items.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const daily_work_js_1 = require("../../packages/runtime/src/daily-work.js");
const daily_step_js_1 = require("../helpers/daily-step.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const postgres_js_1 = require("../helpers/postgres.js");
let database;
let finish = () => undefined;
let finished = Promise.resolve();
(0, node_test_1.before)(() => {
    database = new Promise((resolve, reject) => {
        finished = (0, postgres_js_1.withEphemeralPostgres)('daily-step', async (opened) => {
            const client = await opened.pool.connect();
            try {
                await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)('db/migrations'));
            }
            finally {
                client.release();
            }
            await (0, daily_step_js_1.installDailyEffects)(opened.pool);
            const runtime = new pg_1.default.Pool({
                ...opened.connection,
                user: 'north_star_runtime',
            });
            const worker = new pg_1.default.Pool({
                ...opened.connection,
                user: 'north_star_workflow_worker',
            });
            resolve({ ...opened, runtime, worker });
            await new Promise((done) => {
                finish = done;
            });
            await Promise.all([runtime.end(), worker.end()]);
        }).catch(reject);
    });
});
(0, node_test_1.after)(async () => {
    finish();
    await finished;
});
async function withWorld(work) {
    const { pool, runtime, worker, connection } = await database;
    const w = await (0, daily_step_js_1.dailyWorld)(pool, runtime, worker, connection);
    try {
        await work(w);
    }
    finally {
        await w.desk.close();
    }
}
const DAY = '2027-05-03';
const NEXT = '2027-05-04';
const outcomeOf = (work) => work.then(() => 'ok', (error) => (error instanceof Error ? error.message : 'error'));
/** `act`, with `then` run once the record's own write is committed. */
const afterRecord = (act, record, then) => async (view, request) => {
    const done = await act(view, request);
    if (request.input.recordId === record)
        await then();
    return done;
};
const lostConnection = () => Object.assign(new Error('Connection terminated unexpectedly'), {
    code: 'ECONNRESET',
});
(0, node_test_1.default)('the run lists, each record is done once, and two workers never do one twice', () => withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const work = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(60), { page: 25 });
    await w.list(work, scheduleId, DAY);
    strict_1.default.deepEqual(await w.tally(scheduleId), { waiting: 60 });
    strict_1.default.equal((await w.effects()).length, 0, 'the run itself only lists');
    const passes = await Promise.all([w.drain(work), w.drain(work)]);
    strict_1.default.equal(passes[0].done + passes[1].done, 60);
    strict_1.default.ok(passes[0].done > 0 && passes[1].done > 0, 'both workers worked');
    strict_1.default.deepEqual(await w.tally(scheduleId), { done: 60 });
    strict_1.default.equal((await w.effects()).length, 60);
    strict_1.default.ok((await w.items(scheduleId)).every((i) => i.attempts === 1));
}));
(0, node_test_1.default)('the same day twice, and another day with the same cause, do nothing twice', () => withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const work = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(5));
    await w.list(work, scheduleId, DAY);
    // The next day is listed while the first day's items still wait.
    await w.list(work, scheduleId, NEXT);
    strict_1.default.deepEqual(await w.tally(scheduleId), { waiting: 5 }, 'one unfinished item per record and step, across all days');
    await w.drain(work);
    await w.list(work, scheduleId, DAY);
    strict_1.default.deepEqual(await w.tally(scheduleId), { done: 5 });
    const third = '2027-05-05';
    await w.list(work, scheduleId, third);
    await w.drain(work);
    strict_1.default.deepEqual(await w.tally(scheduleId), { done: 10 });
    strict_1.default.equal((await w.effects()).length, 5, 'the same cause, one effect');
    // A new cause is new work.
    const again = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(5, 'reached it again'));
    await w.list(again, scheduleId, '2027-05-06');
    await w.drain(again);
    strict_1.default.equal((await w.effects()).length, 10);
}));
(0, node_test_1.default)('a crash after the commit and before the item is closed finds its receipt', () => withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    let revision = 1;
    const work = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(3), {
        prepare: async ({ recordId }) => ({ input: { recordId, revision } }),
    });
    await w.list(work, scheduleId, DAY);
    await strict_1.default.rejects(w.drain(work, afterRecord(w.act(), (0, daily_step_js_1.recordNo)(2), async () => {
        throw lostConnection();
    })), AggregateError);
    strict_1.default.deepEqual(await w.tally(scheduleId), { done: 2, claimed: 1 });
    strict_1.default.equal((await w.effects()).length, 3);
    // The record moved on meanwhile; the retry still sends what was first tried.
    revision = 2;
    await w.expire(scheduleId);
    const sent = [];
    const act = w.act();
    await w.drain(work, async (view, request) => {
        sent.push(request.input);
        return act(view, request);
    });
    strict_1.default.deepEqual(sent, [{ recordId: (0, daily_step_js_1.recordNo)(2), revision: 1 }]);
    strict_1.default.deepEqual(await w.tally(scheduleId), { done: 3 });
    strict_1.default.equal((await w.effects()).length, 3, 'nothing was done twice');
}));
(0, node_test_1.default)('a lease that runs out in the middle carries no write, and three are the most', () => withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const work = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(1));
    await w.list(work, scheduleId, DAY);
    const act = w.act();
    let refused = '';
    await w.drain(work, async (view, request) => {
        await w.expire(scheduleId);
        strict_1.default.equal(await outcomeOf(act(view, { ...request, idempotencyKey: (0, node_crypto_1.randomUUID)() })), 'standing.notOpen', 'a lease that ran out carries no write');
        // Another worker takes it, does it and closes it.
        await w.drain(work);
        refused = await outcomeOf(act(view, { ...request, idempotencyKey: (0, node_crypto_1.randomUUID)() }));
        throw new Error(refused);
    });
    strict_1.default.equal(refused, 'standing.notOpen', 'the first worker writes nothing');
    strict_1.default.deepEqual(await w.tally(scheduleId), { done: 1 });
    strict_1.default.equal((await w.effects()).length, 1);
    const again = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(1, 'another cause'));
    await w.list(again, scheduleId, NEXT);
    for (let attempt = 0; attempt < 3; attempt += 1) {
        await strict_1.default.rejects(w.drain(again, async () => {
            throw lostConnection();
        }));
        await w.expire(scheduleId);
    }
    await w.drain(again);
    const last = (await w.items(scheduleId)).at(-1);
    strict_1.default.equal(last.state, 'failed');
    strict_1.default.equal(last.reason, 'It was tried three times and never finished. It may have been done all the same: look at the record before you do it by hand.');
}));
(0, node_test_1.default)('500 records with 3 failing: the other 497 are done, and each failure says why', () => withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const bad = new Set([(0, daily_step_js_1.recordNo)(7), (0, daily_step_js_1.recordNo)(250), (0, daily_step_js_1.recordNo)(500)]);
    const work = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(500), {
        prepare: async ({ recordId }) => {
            if (bad.has(recordId))
                throw Object.assign(new Error('private words of the record'), {
                    code: 'NOTE_HAS_NO_PRICE',
                });
            return { input: { recordId } };
        },
    });
    await w.list(work, scheduleId, DAY);
    const report = await w.drain(work);
    strict_1.default.deepEqual(report, {
        done: 497,
        nothing: 0,
        failed: 3,
        stopped: 0,
        stoppedBy: 'idle',
    });
    strict_1.default.equal((await w.effects()).length, 497);
    const failed = (await w.items(scheduleId)).filter(({ state }) => state === 'failed');
    strict_1.default.deepEqual(new Set(failed.map(({ record }) => record)), bad);
    strict_1.default.ok(failed.every(({ reason }) => reason === 'The app refused this step (NOTE_HAS_NO_PRICE).'), 'in words, without the text of the record');
    strict_1.default.equal(await w.scheduleState(scheduleId), 'active');
}));
(0, node_test_1.default)('a right lost between record 7 and 8 stops the rest of that company only', () => withWorld(async (w) => {
    const here = await w.daily(w.west);
    const there = await w.daily(w.east);
    const work = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(12));
    await w.list(work, here.scheduleId, DAY);
    await w.list(work, there.scheduleId, DAY);
    // West's record 7 is done; then Ann loses West.
    const act = w.act();
    const seen = [];
    await w.drain(work, async (view, request) => {
        const done = await act(view, request);
        const { rows } = await w.admin.query('SELECT company_id=$2 AS west FROM platform.standing_robots WHERE principal_id=$1', [w.contextOf(view).principalId, w.west]);
        if (rows[0].west)
            seen.push((0, daily_step_js_1.recordNo)(seen.length + 1));
        if (rows[0].west && seen.length === 7)
            await w.admin.query('UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND legal_entity_id=$2', [w.ann.principalId, w.west]);
        return done;
    });
    strict_1.default.deepEqual(await w.tally(here.scheduleId), { done: 7, stopped: 5 });
    const rows = await w.items(here.scheduleId);
    strict_1.default.ok(rows.slice(0, 7).every(({ state }) => state === 'done'));
    strict_1.default.deepEqual(new Set(rows.slice(7).map(({ reason }) => reason)), new Set([
        'Stopped: the owner this work was done for no longer has access to this company.',
    ]));
    strict_1.default.equal((await w.effects(w.west)).length, 7, 'finished work stays');
    strict_1.default.equal(await w.scheduleState(here.scheduleId), 'suspended: standing.company');
    strict_1.default.deepEqual(await w.tally(there.scheduleId), { done: 12 });
    strict_1.default.equal(await w.scheduleState(there.scheduleId), 'active', 'the other company goes on');
    // The right comes back; nothing starts again by itself.
    await w.admin.query('UPDATE platform.current_policy_memberships SET revoked_at=NULL WHERE principal_id=$1', [w.ann.principalId]);
    strict_1.default.equal((await w.drain(work)).done, 0);
}));
(0, node_test_1.default)('a lost seat or account, and an owner’s Stop in the middle, stop what is left', () => withWorld(async (w) => {
    const cases = [
        [
            'suspended: standing.owner',
            'Stopped: an owner took back the permission for this work.',
            (authority) => w.authorities.end(w.bob.context, authority),
        ],
        [
            'suspended: standing.seat',
            'Stopped: the person this work was done for is no longer an owner.',
            () => w.admin.query('UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND legal_entity_id IS NULL', [w.ann.principalId]),
        ],
        [
            'suspended: standing.account',
            'Stopped: the account of the owner this work was done for is not active.',
            () => w.admin.query("UPDATE platform.staff_accounts SET status='inactive' WHERE principal_id=$1", [w.ann.principalId]),
        ],
    ];
    for (const [state, words, lose] of cases) {
        const { scheduleId, authority } = await w.daily();
        const work = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(4, state));
        await w.list(work, scheduleId, DAY);
        await w.drain(work, afterRecord(w.act(), (0, daily_step_js_1.recordNo)(2), () => lose(authority)));
        strict_1.default.deepEqual(await w.tally(scheduleId), { done: 2, stopped: 2 }, `${state}: the record under way keeps its result`);
        strict_1.default.equal((await w.items(scheduleId))[3].reason, words);
        strict_1.default.equal(await w.scheduleState(scheduleId), state);
        await w.admin.query(`UPDATE platform.current_policy_memberships SET revoked_at=NULL WHERE principal_id=$1`, [w.ann.principalId]);
    }
}));
(0, node_test_1.default)('a pause stops what waits, and the work under way is the last of its lease', () => withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const work = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(3));
    await w.list(work, scheduleId, DAY);
    const act = w.act();
    let after = '';
    await w.drain(work, async (view, request) => {
        await w.schedules.pause(w.ann.context, w.west, scheduleId);
        await w.schedules.resume(w.ann.context, w.west, scheduleId);
        after = await outcomeOf(act(view, request));
        throw new Error(after);
    });
    strict_1.default.equal(after, 'standing.notOpen', 'a quick resume revives nothing');
    strict_1.default.equal((await w.effects()).length, 0);
    const rows = await w.items(scheduleId);
    strict_1.default.deepEqual(rows.slice(1).map(({ state, reason }) => [state, reason]), Array(2).fill(['stopped', 'Stopped: the schedule was paused.']), 'a pause stops what waits, however short it was');
    strict_1.default.deepEqual(await w.tally(scheduleId), { stopped: 3 });
    strict_1.default.equal(await w.scheduleState(scheduleId), 'active');
    // Ended by its owner: the same.
    const ended = await w.daily();
    const other = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(2, 'ended'));
    await w.list(other, ended.scheduleId, DAY);
    await w.schedules.end(w.ann.context, w.west, ended.scheduleId);
    strict_1.default.deepEqual(await w.tally(ended.scheduleId), { stopped: 2 });
}));
(0, node_test_1.default)('a schedule edited while it runs finishes what was agreed; the next day needs a new yes', () => withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const payloads = [];
    const work = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(4), {
        prepare: async ({ recordId, payload }) => {
            payloads.push(payload);
            return { input: { recordId } };
        },
    });
    await w.list(work, scheduleId, DAY);
    await w.drain(work, afterRecord(w.act(), (0, daily_step_js_1.recordNo)(2), () => w.save(w.west, scheduleId, 1)));
    strict_1.default.deepEqual(await w.tally(scheduleId), { done: 4 });
    strict_1.default.deepEqual(payloads, Array(4).fill({ revision: 0 }), 'as it was signed, to the end');
    await w.list(work, scheduleId, NEXT);
    const withheld = (await w.schedules.occurrences(w.ann.context, w.west, scheduleId))[0];
    strict_1.default.equal(withheld.state, 'withheld');
    strict_1.default.equal(withheld.outcome.reason, 'changed');
    strict_1.default.equal(await w.scheduleState(scheduleId), 'active', 'nothing was lost, so nothing is paused');
    await w.sign(w.west, scheduleId, w.ann, [daily_step_js_1.TOUCH], 2);
    await w.list(work, scheduleId, '2027-05-05');
    await w.drain(work);
    strict_1.default.deepEqual(await w.tally(scheduleId), { done: 8 });
}));
(0, node_test_1.default)('an item writes in its own company and does its own step, whatever else is allowed', () => withWorld(async (w) => {
    const { scheduleId } = await w.daily(w.west, [daily_step_js_1.TOUCH, daily_step_js_1.OTHER]);
    const work = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(2));
    await w.list(work, scheduleId, DAY);
    const seen = [];
    await w.drain(work, async (view, request) => {
        const act = (row) => outcomeOf(w.act(row)(view, { ...request, idempotencyKey: (0, node_crypto_1.randomUUID)() }));
        if (seen.length === 0) {
            seen.push(await act({ company: w.east }));
            seen.push(await act({ action: daily_step_js_1.OTHER.operation }));
            seen.push(await act({}));
        }
        return { succeeded: true, result: {} };
    });
    strict_1.default.deepEqual(seen, [
        'standing.otherCompany',
        'standing.otherStep',
        'ok',
    ]);
    strict_1.default.equal((await w.effects(w.east)).length, 0);
}));
(0, node_test_1.default)('a list is taken only for a listed step, in order, with a cause, under the run’s own lease', () => withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const outcome = async () => {
        const { state, outcome: said } = (await w.schedules.occurrences(w.ann.context, w.west, scheduleId))[0];
        return `${state}: ${said.reason}`;
    };
    await w.list((0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(1), { operationId: daily_step_js_1.OTHER.operation }), scheduleId, DAY);
    strict_1.default.match(await outcome(), /^failed: /u);
    const backwards = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(2).reverse());
    await w.list(backwards, scheduleId, NEXT);
    strict_1.default.match(await outcome(), /^failed: .*dueOutOfOrder/u);
    await w.list((0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(1, '')), scheduleId, '2027-05-05');
    strict_1.default.match(await outcome(), /^failed: .*dueWithoutCause/u);
    strict_1.default.deepEqual(await w.tally(scheduleId), {});
    // Without a yes nothing is read and nothing is listed, and it is not paused.
    const unsigned = (0, node_crypto_1.randomUUID)();
    await w.save(w.west, unsigned, 0);
    const days = [];
    await w.list((0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(1), { days }), unsigned, DAY);
    strict_1.default.deepEqual(days, []);
    strict_1.default.equal(await w.scheduleState(unsigned), 'active');
}));
(0, node_test_1.default)('a run cut off in the middle goes on after the last record it listed', () => withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const asked = [];
    let cut = true;
    const base = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(50), { page: 20 });
    const work = {
        ...base,
        due: {
            async read(question) {
                asked.push(question.after);
                if (cut && question.after === (0, daily_step_js_1.recordNo)(40))
                    throw lostConnection();
                return base.due.read(question);
            },
        },
    };
    await strict_1.default.rejects(w.list(work, scheduleId, DAY), AggregateError);
    strict_1.default.deepEqual(await w.tally(scheduleId), { waiting: 40 });
    cut = false;
    asked.length = 0;
    await w.admin.query("UPDATE platform.schedule_occurrences SET lease_until=clock_timestamp()-interval '1 second' WHERE schedule_id=$1", [scheduleId]);
    await w.list(work, scheduleId, NEXT);
    strict_1.default.equal(asked[0], (0, daily_step_js_1.recordNo)(40));
    const [first] = (await w.schedules.occurrences(w.ann.context, w.west, scheduleId)).filter(({ occurrenceKey }) => occurrenceKey === DAY);
    strict_1.default.deepEqual(first.outcome, { listed: 50, already: 0 });
}));
(0, node_test_1.default)('a long list goes on over many turns and is never a failed day', () => withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const places = [];
    // 300 records to look at, 10 at a time; only the last two are due. One page a turn.
    const work = {
        ...(0, daily_step_js_1.testDailyWork)(() => []),
        due: {
            async read({ after }) {
                places.push(after);
                const from = after === null ? 0 : Number(after.slice(-12));
                const upTo = from + 10;
                return {
                    due: (0, daily_step_js_1.dueRecords)(300).slice(Math.max(from, 298), upTo),
                    next: upTo < 300 ? (0, daily_step_js_1.recordNo)(upTo) : null,
                };
            },
        },
    };
    await w.list(work, scheduleId, DAY, { sliceMs: 0 });
    strict_1.default.equal(new Set(places).size, places.length, 'what was looked at is never looked at again');
    strict_1.default.equal(places.length, 30, 'a run that got further has not used up an attempt');
    const [run] = await w.schedules.occurrences(w.ann.context, w.west, scheduleId);
    strict_1.default.equal(run.state, 'done', 'a long list is not a failed day');
    strict_1.default.deepEqual(run.outcome, { listed: 2, already: 0 });
    // Cut off again and again, each time further on: still no failed day.
    let left = 6;
    const cut = {
        ...work,
        due: {
            async read(question) {
                const page = await work.due.read(question);
                if (places.length % 2 === 0 && left > 0) {
                    left -= 1;
                    throw lostConnection();
                }
                return page;
            },
        },
    };
    places.length = 0;
    await w.list(cut, scheduleId, NEXT).catch(() => undefined);
    for (let turn = 0; turn < 8; turn += 1) {
        await w.admin.query("UPDATE platform.schedule_occurrences SET lease_until=clock_timestamp()-interval '1 second' WHERE schedule_id=$1 AND state='claimed'", [scheduleId]);
        await w
            .list(cut, scheduleId, `2028-01-${String(turn + 10)}`)
            .catch(() => undefined);
    }
    strict_1.default.equal(left, 0, 'it was cut off six times');
    const second = (await w.schedules.occurrences(w.ann.context, w.west, scheduleId)).find(({ occurrenceKey }) => occurrenceKey === NEXT);
    strict_1.default.equal(second.state, 'done');
    strict_1.default.deepEqual(second.outcome, { listed: 0, already: 2 });
}));
(0, node_test_1.default)('a run answers only under its own live lease', () => withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const port = w.port();
    const seen = [];
    const base = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(1));
    const work = {
        ...base,
        due: {
            async read(question) {
                const run = {
                    scope: w.scope,
                    companyId: w.west,
                    scheduleId,
                    occurrenceKey: DAY,
                };
                const stranger = { ...run, leaseToken: (0, node_crypto_1.randomUUID)() };
                seen.push(await outcomeOf(port.list(stranger, daily_step_js_1.TOUCH.operation, [], null)), await port.lapse(stranger, false));
                await port.rest(stranger);
                return base.due.read(question);
            },
        },
    };
    await w.list(work, scheduleId, DAY);
    strict_1.default.deepEqual(seen, ['daily.notOpen', 'lease'], 'a stranger’s lease lists nothing and decides nothing');
    strict_1.default.deepEqual(await w.tally(scheduleId), { waiting: 1 });
}));
(0, node_test_1.default)('the input first tried is kept, names no other record, and its write holds the item', () => withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const work = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(2));
    await w.list(work, scheduleId, DAY);
    const port = w.port();
    const item = (await port.claim(w.scope, null));
    const own = { recordId: item.recordId, revision: 1 };
    const key = (0, daily_work_js_1.dailyRequestKey)(item);
    strict_1.default.equal(await outcomeOf(port.request(item, { recordId: (0, daily_step_js_1.recordNo)(2) }, key)), 'daily.otherRecord', 'the database refuses an input that names another record');
    strict_1.default.deepEqual(await port.request(item, own, key), own);
    strict_1.default.equal(await port
        .request(item, { ...own, revision: 2 }, (0, node_crypto_1.randomUUID)())
        .then((kept) => JSON.stringify(kept), String), JSON.stringify(own), 'the input first tried is the one that is kept');
    // While the write is under way nobody else ends or claims the item.
    const context = await new request_context_js_2.AuthenticatedRequestEntryAdapter(() => (0, daily_items_js_1.dailyWorkIdentity)(w.worker, item)).enter({});
    const touched = await (0, request_context_js_1.withTrustedRequestTransaction)(w.runtime, context, async (client) => {
        await w.audit(client, context);
        const other = await w.admin.connect();
        try {
            await other.query("SET lock_timeout='300ms'");
            return await outcomeOf(other.query("UPDATE platform.daily_items SET lease_until=clock_timestamp()-interval '1 second' WHERE item_id=$1", [item.itemId]));
        }
        finally {
            await other.query('RESET lock_timeout');
            other.release();
        }
    });
    strict_1.default.equal(touched, 'canceling statement due to lock timeout', 'a write under way holds its item');
}));
(0, node_test_1.default)('a stop while the answer is unknown says that the step may have been done', () => withWorld(async (w) => {
    const reasonAfter = async (error) => {
        const { scheduleId, authority } = await w.daily();
        const work = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(1, error.message));
        await w.list(work, scheduleId, DAY);
        await w.drain(work, async () => {
            await w.authorities.end(w.ann.context, authority);
            throw error;
        });
        const [item] = await w.items(scheduleId);
        strict_1.default.equal(item.state, 'stopped');
        return item.reason;
    };
    const plain = 'Stopped: an owner took back the permission for this work.';
    strict_1.default.equal(await reasonAfter(Object.assign(new Error('deadlock'), { code: '40P01' })), plain, 'the write was undone, so nothing is in doubt');
    strict_1.default.equal(await reasonAfter(new Error('nobody knows')), `${plain} It may have been done all the same: look at the record before you do it by hand.`);
}));
(0, node_test_1.default)('an AI employee that is switched off stops the work it was given', () => withWorld(async (w) => {
    const rae = (0, node_crypto_1.randomUUID)();
    await w.admin.query(`INSERT INTO platform.ai_employee_accounts(tenant_id,environment_id,principal_id,display_name,created_by) VALUES($1,$2,$3,'Rae',$4)`, [w.scope.tenantId, w.scope.environmentId, rae, w.ann.principalId]);
    const scheduleId = (0, node_crypto_1.randomUUID)();
    await w.save(w.west, scheduleId, 0);
    const authority = await w.authorities.prepare(w.ann.context, {
        companyId: w.west,
        scheduleId,
        scheduleRevision: 1,
        allowed: [daily_step_js_1.TOUCH],
        aiEmployeeId: rae,
    });
    await w.desk.sign(w.ann, w.west, authority);
    const work = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(3));
    await w.list(work, scheduleId, DAY);
    let done = 0;
    await w
        .drain(work, async (view) => {
        strict_1.default.equal(w.contextOf(view).principalId, rae);
        done += 1;
        await w.admin.query('UPDATE platform.ai_employee_accounts SET stopped=true WHERE principal_id=$1', [rae]);
        return { succeeded: true, result: {} };
    })
        .catch(() => undefined);
    strict_1.default.equal(done, 1, 'nothing more is done once it is switched off');
    strict_1.default.deepEqual(await w.tally(scheduleId), { done: 1, stopped: 2 }, 'a switched-off AI employee stops what is left');
    strict_1.default.equal((await w.items(scheduleId))[2].reason, 'Stopped: the AI employee this work was given to is switched off.');
    strict_1.default.equal(await w.scheduleState(scheduleId), 'suspended: standing.executor');
}));
(0, node_test_1.default)('its owner can tell a missed run, one that found nothing and a paused one apart', () => withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const read = async (now = new Date()) => (0, daily_work_js_1.dailyRunLines)((await w.schedules.list(w.ann.context, w.west)).find((s) => s.scheduleId === scheduleId), await w.schedules.occurrences(w.ann.context, w.west, scheduleId), now).map(({ day, state }) => `${day} ${state}`);
    await w.list((0, daily_step_js_1.testDailyWork)(() => []), scheduleId, '2027-05-01');
    strict_1.default.deepEqual(await read(), ['2027-05-01 foundNothing']);
    await w.list((0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(2)), scheduleId, '2027-05-02');
    // Nobody came for two days: the worker was off. The next pass covers it once.
    await w.admin.query(`INSERT INTO platform.schedule_occurrences(tenant_id,environment_id,company_id,schedule_id,occurrence_key,due_at,schedule_revision,state,skip_reason,finished_at)
       SELECT tenant_id,environment_id,company_id,schedule_id,'2027-05-03',now(),1,'skipped','superseded',now() FROM platform.schedules WHERE schedule_id=$1`, [scheduleId]);
    strict_1.default.deepEqual(await read(), [
        '2027-05-03 missed',
        '2027-05-02 listed',
        '2027-05-01 foundNothing',
    ]);
    const later = new Date(Date.now() + 3 * 86_400_000);
    strict_1.default.equal((await read(later))[0], '2027-05-03 missed', 'a run nobody made is missed too');
    await w.schedules.pause(w.ann.context, w.west, scheduleId);
    strict_1.default.equal((await read(later))[0], '2027-05-03 paused');
}));
(0, node_test_1.default)('a run commits no write without its audit row, and no call that cannot name it', () => withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const work = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(1));
    await w.list(work, scheduleId, DAY);
    await w.drain(work, async (view) => {
        const context = w.contextOf(view);
        const insert = (client) => client.query("INSERT INTO public.daily_test_effects VALUES (gen_random_uuid(),$1,gen_random_uuid(),'{}')", [w.west]);
        strict_1.default.equal(await outcomeOf((0, request_context_js_1.withTrustedRequestTransaction)(w.runtime, context, insert)), 'scheduled work wrote without an audit row: public.daily_test_effects');
        // An audit row that was taken back is no audit row.
        strict_1.default.match(await outcomeOf((0, request_context_js_1.withTrustedRequestTransaction)(w.runtime, context, async (client) => {
            await client.query('SAVEPOINT s');
            await w.audit(client, context);
            await client.query('ROLLBACK TO SAVEPOINT s');
            await insert(client);
        })), /^scheduled work wrote without an audit row/u, 'an audit row that was taken back vouches for no write');
        // Nor is the row of a refusal, which may only stand alone.
        const refusal = (client) => w.audit(client, context, { outcome: 'FAILED' });
        strict_1.default.equal(await outcomeOf((0, request_context_js_1.withTrustedRequestTransaction)(w.runtime, context, refusal)), 'ok');
        strict_1.default.equal(await outcomeOf((0, request_context_js_1.withTrustedRequestTransaction)(w.runtime, context, async (client) => {
            await refusal(client);
            await insert(client);
        })), 'scheduled work wrote without an audit row: public.daily_test_effects', 'a refusal’s row vouches for no write');
        strict_1.default.equal((await w.effects()).length, 0);
        // A read that locks is no write, and a person's write is not asked.
        const lock = (client) => client.query('SELECT platform.lock_current_policy_epoch($1,$2)', [
            w.scope.tenantId,
            w.scope.environmentId,
        ]);
        strict_1.default.equal(await outcomeOf((0, request_context_js_1.withTrustedRequestTransaction)(w.runtime, context, lock)), 'ok');
        strict_1.default.equal(await outcomeOf((0, request_context_js_1.withTrustedRequestTransaction)(w.runtime, w.ann.context, insert)), 'ok');
        strict_1.default.equal(await outcomeOf((0, request_context_js_1.callTrustedDefiner)(w.runtime, context, 'SELECT $1,$2,$3,$4,$5', [])), 'a trusted definer call carries no standing authority');
        return { succeeded: true, result: {} };
    });
}));
(0, node_test_1.default)('the change document repeats the run’s attribution and names no other', () => withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    await w.list((0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(1)), scheduleId, DAY);
    const robot = (await w.admin.query('SELECT principal_id AS id FROM platform.standing_robots WHERE schedule_id=$1', [scheduleId])).rows[0].id;
    const written = (row) => outcomeOf(w.admin.query(`INSERT INTO platform.trust_business_change_documents OVERRIDING USER VALUE
           SELECT (jsonb_populate_record(NULL::platform.trust_business_change_documents, $1::jsonb)).*`, [
        JSON.stringify({
            tenant_id: w.scope.tenantId,
            environment_id: w.scope.environmentId,
            execution_principal_id: robot,
            execution_principal_kind: 'AUTOMATION',
            initiating_human_id: w.ann.principalId,
            ...row,
        }),
    ]));
    for (const [name, row] of Object.entries({
        'as a person': { execution_principal_kind: 'HUMAN' },
        'as the one who began it': { initiating_human_id: robot },
        'as the one who approved it': { approving_human_id: robot },
        'as the one it acts for': { delegating_principal_id: robot },
        'with an approving person': { approving_human_id: w.ann.principalId },
    }))
        strict_1.default.equal(await written(row), 'standing.attribution', name);
    strict_1.default.doesNotMatch(await written({}), /standing/u);
}));
(0, node_test_1.default)('a finished item never moves, and the table is out of every login’s reach', () => withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const work = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(1));
    await w.list(work, scheduleId, DAY);
    await w.drain(work);
    for (const [sql, refused] of [
        [
            "UPDATE platform.daily_items SET state='waiting', finished_at=NULL",
            'daily.itemFinal',
        ],
        ['DELETE FROM platform.daily_items', 'schedule.deleteRefused'],
    ])
        strict_1.default.equal(await outcomeOf(w.admin.query(`${sql} WHERE schedule_id=$1`, [scheduleId])), refused);
    const { rows } = await w.admin.query(`SELECT r.rolname||' '||p AS held FROM pg_roles r, unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
        WHERE r.rolname LIKE 'north_star_%' AND NOT r.rolsuper AND has_table_privilege(r.oid,'platform.daily_items',p)`);
    strict_1.default.deepEqual(rows, [], 'no login has any right on the table');
    // Exactly these functions, for exactly the worker login.
    const granted = await w.admin.query(`SELECT p.proname AS name, string_agg(r.rolname, ',' ORDER BY r.rolname) AS to
         FROM pg_proc p JOIN pg_roles r ON r.rolname LIKE 'north_star_%' AND NOT r.rolsuper AND has_function_privilege(r.oid,p.oid,'EXECUTE')
        WHERE p.pronamespace IN ('platform'::regnamespace,'north_star_internal'::regnamespace)
          AND (p.proname LIKE 'daily\\_%' OR p.proname IN ('standing_work_leased','standing_occurrence_leased','standing_step_guard','standing_receipt_guard','standing_write_recorded'))
        GROUP BY p.proname ORDER BY 1`);
    strict_1.default.deepEqual(granted.rows, [
        'daily_item_authority',
        'daily_item_claim',
        'daily_item_finish',
        'daily_item_lapse',
        'daily_item_request',
        'daily_items_list',
        'daily_items_signed_in_store',
        'daily_run_lapse',
        'daily_run_rest',
    ].map((name) => ({ name, to: 'north_star_workflow_worker' })));
}));
(0, node_test_1.default)('another item’s lease, a stale token and an unleased item carry nothing', () => withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const work = (0, daily_step_js_1.testDailyWork)(() => (0, daily_step_js_1.dueRecords)(2));
    await w.list(work, scheduleId, DAY);
    const port = w.port();
    const first = (await port.claim(w.scope, null));
    strict_1.default.equal(first.recordId, (0, daily_step_js_1.recordNo)(1), 'in a fixed order');
    strict_1.default.ok(await (0, daily_items_js_1.dailyWorkIdentity)(w.worker, first));
    const waiting = (await w.items(scheduleId))[1];
    for (const wrong of [
        { ...first, leaseToken: (0, node_crypto_1.randomUUID)() },
        { ...first, itemId: waiting.item },
    ])
        strict_1.default.equal(await (0, daily_items_js_1.dailyWorkIdentity)(w.worker, wrong), null, 'only the current token of a leased item names anybody');
    strict_1.default.equal(await port.finish({ ...first, leaseToken: (0, node_crypto_1.randomUUID)() }, { state: 'done', reason: null, result: null }), null, 'a stale token cannot say how an item ended');
    strict_1.default.equal(await port.lapse(first, false), null, 'its authority stands');
    // The stop a pause leaves behind is taken away: its state alone refuses too.
    const move = (sql) => w.admin.query(sql, [scheduleId]);
    await w.admin.query('ALTER TABLE platform.schedules DISABLE TRIGGER daily_items_follow_schedule');
    await move("UPDATE platform.schedules SET state='paused' WHERE schedule_id=$1");
    strict_1.default.equal(await (0, daily_items_js_1.dailyWorkIdentity)(w.worker, first), null, 'a paused schedule carries no item');
    await move("UPDATE platform.schedules SET state='active' WHERE schedule_id=$1");
    await w.admin.query('ALTER TABLE platform.schedules ENABLE TRIGGER daily_items_follow_schedule');
    // Under another yes the same lease is nobody's, even when it is named.
    const held = (await (0, daily_items_js_1.dailyWorkIdentity)(w.worker, first));
    const newer = await w.sign(w.west, scheduleId);
    const named = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
        ...held,
        standing: { ...held.standing, authorityId: newer },
    })).enter({});
    strict_1.default.equal(await outcomeOf((0, request_context_js_1.withTrustedRequestTransaction)(w.runtime, named, async (client) => {
        await w.audit(client, named);
    })), 'standing.notOpen', 'a newer yes does not carry an older item');
    strict_1.default.equal(await (0, daily_items_js_1.dailyWorkIdentity)(w.worker, first), null);
    strict_1.default.equal(await port.lapse(first, false), 'replaced');
    strict_1.default.deepEqual(await w.tally(scheduleId), { stopped: 2 });
    strict_1.default.equal(await w.scheduleState(scheduleId), 'active', 'the newer yes stands, so nothing is paused');
}));
(0, node_test_1.default)('the request key names what is done and why, and the gateway takes it', () => {
    const item = {
        companyId: (0, node_crypto_1.randomUUID)(),
        step: daily_step_js_1.TOUCH.operation,
        recordId: (0, daily_step_js_1.recordNo)(1),
        because: 'x',
    };
    strict_1.default.equal((0, daily_work_js_1.dailyRequestKey)({ ...item, day: NEXT }), (0, daily_work_js_1.dailyRequestKey)({ ...item, day: DAY }), 'never the day');
    const keys = new Set([
        (0, daily_work_js_1.dailyRequestKey)(item),
        (0, daily_work_js_1.dailyRequestKey)({ ...item, because: 'y' }),
        (0, daily_work_js_1.dailyRequestKey)({ ...item, recordId: (0, daily_step_js_1.recordNo)(2) }),
        (0, daily_work_js_1.dailyRequestKey)({ ...item, step: daily_step_js_1.OTHER.operation }),
        (0, daily_work_js_1.dailyRequestKey)({ ...item, companyId: (0, node_crypto_1.randomUUID)() }),
    ]);
    strict_1.default.equal(keys.size, 5);
    for (const key of keys)
        strict_1.default.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u);
});
(0, node_test_1.default)('switched on by hand, the host still refuses a store people sign in to', async () => {
    const { pool: admin, connection } = await database;
    const url = (user) => `postgresql://${user}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
    const env = {
        NORTH_STAR_DAILY_RUN: 'on',
        NORTH_STAR_DAILY_RUN_WORKER_DATABASE_URL: url('north_star_workflow_worker'),
        NORTH_STAR_DAILY_RUN_RUNTIME_DATABASE_URL: url('north_star_runtime'),
    };
    const start = (extra = {}) => (0, daily_items_js_1.startDailyRun)((0, daily_items_js_1.dailyRunConfig)({ ...env, ...extra }), () => ({
        works: [],
        act: async () => ({ succeeded: true, result: {} }),
        policy: undefined,
        recurrence: () => null,
    }), () => undefined).then(async (host) => {
        await host.close();
        return 'started';
    }, String);
    const mode = (wanted) => admin.query(`INSERT INTO north_star_internal.staff_store_mode(mode) VALUES ($1) ON CONFLICT (singleton) DO UPDATE SET mode=$1`, [wanted]);
    const refused = 'DailyWorkRefusal: daily.signInItem1Open';
    strict_1.default.equal(await start(), refused, 'a store that never said');
    await mode('pilot');
    strict_1.default.equal(await start(), refused);
    strict_1.default.equal(await start({ NORTH_STAR_DAILY_RUN_SIGN_IN_ITEM_1: 'yes' }), refused, 'only the exact word');
    strict_1.default.equal(await start({ NORTH_STAR_DAILY_RUN_SIGN_IN_ITEM_1: 'closed' }), 'started');
    await mode('demo');
    strict_1.default.equal(await start(), 'started');
});
