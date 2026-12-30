"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RUN_ROLE = void 0;
exports.journalRun = journalRun;
/**
 * JOURNAL-READY-1: the daily run over the journals of monthly-books-world.ts, as
 * its host runs it: the schedule store, the items, the product's own due reader and
 * step, and the application's own press. Only an owner's passkey is a fixture.
 */
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const daily_items_js_1 = require("../../packages/postgres-provider/src/daily-items.js");
const repeating_journal_run_js_1 = require("../../packages/postgres-provider/src/repeating-journal-run.js");
const schedules_js_1 = require("../../packages/postgres-provider/src/schedules.js");
const standing_authority_js_1 = require("../../packages/postgres-provider/src/standing-authority.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const daily_work_js_1 = require("../../packages/runtime/src/daily-work.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const schedule_work_js_1 = require("../../packages/runtime/src/schedule-work.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const standing_authority_js_2 = require("./standing-authority.js");
exports.RUN_ROLE = 'local-demo-full-release';
async function journalRun({ app, pool }) {
    const { host, port, database } = pool.options;
    const connection = { host, port, database };
    const login = (user) => new pg_1.default.Pool({ ...connection, user, max: 6 });
    const runtime = login('north_star_runtime');
    const worker = login('north_star_workflow_worker');
    const { tenantId, environmentId } = app.runtime.identity;
    const scope = { tenantId, environmentId };
    const desk = (0, standing_authority_js_2.decisionDesk)(connection, scope);
    const journals = app.runtime.repeatingJournals;
    const view = (run) => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, run);
    /** A request of one signed-in person. */
    const as = (person, run) => new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
        ...scope,
        principalId: person.principalId,
    })), new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtime), new current_policy_js_1.PostgresCurrentPolicyGateway(runtime, [])).run({}, run);
    const owner = async (company = agent_world_js_1.COMPANY) => {
        const person = await (0, standing_authority_js_2.signedIn)(pool, scope);
        await (0, standing_authority_js_2.giveRole)(pool, scope, person.principalId, exports.RUN_ROLE, company);
        return person;
    };
    /** The owner's schedule and permission; `more` is what a careless list adds. */
    const setUp = async (by, { company = agent_world_js_1.COMPANY, signed = true, more = [], } = {}) => {
        const scheduleId = (0, node_crypto_1.randomUUID)();
        const authority = await view((v) => (0, repeating_journal_run_js_1.setUpRepeatingJournals)(runtime, by.context, v, {
            runRights: async (at) => {
                const rights = await journals.runRights(at);
                return (rights && { ...rights, allowed: [...rights.allowed, ...more] });
            },
        }, { companyId: company, scheduleId, at: '05:00', start: '2026-01-01' }));
        if (signed)
            await desk.sign(by, company, authority);
        return { scheduleId, authority };
    };
    const items = {
        ...(0, daily_items_js_1.postgresDailyItemsPort)(runtime, worker, new current_policy_js_1.PostgresCurrentPolicyGateway(runtime, [])),
        scopes: async () => [scope],
    };
    let days = 0;
    /** The next day of one schedule falls due, and one pass lists it. */
    const list = async (scheduleId, 
    /** What a test does as the run while it only lists. */
    listing) => {
        const work = (0, repeating_journal_run_js_1.repeatingJournalsWork)(journals);
        days += 1;
        const day = new Date(Date.UTC(2027, 0, days)).toISOString().slice(0, 10);
        await pool.query(`UPDATE platform.schedules SET next_key=$2::date, next_due_at=clock_timestamp()-interval '1 minute',
              armed_at=clock_timestamp()-interval '1 day' WHERE schedule_id=$1`, [scheduleId, day]);
        await (0, schedule_work_js_1.runSchedulePass)({ ...(0, schedules_js_1.postgresScheduleWorkPort)(worker), scopes: async () => [scope] }, {
            kinds: [
                (0, daily_work_js_1.dailyListing)({
                    ...work,
                    due: {
                        async read(question) {
                            await listing?.(question.view);
                            return work.due.read(question);
                        },
                    },
                }, items, daily_items_js_1.dailyRefusalWords),
            ],
            recurrence: daily_items_js_1.calendarDays,
            passBudgetMs: 60_000,
        });
        return day;
    };
    const drain = (through = (same) => same) => (0, daily_work_js_1.drainDailyItems)(items, {
        works: [(0, repeating_journal_run_js_1.repeatingJournalsWork)(through(journals))],
        act: (0, daily_items_js_1.dailyAct)(app.runtime.operationGateway, app.runtime.operationMediation),
        words: daily_items_js_1.dailyRefusalWords,
        passBudgetMs: 60_000,
    }).catch((error) => {
        const chain = (e) => e instanceof Error
            ? `${e.name} ${String(e.code)}: ${e.message}${e.cause ? ` <- ${chain(e.cause)}` : ''}`
            : String(e);
        if (error instanceof AggregateError)
            error.message += `: ${error.errors.map(chain).join('; ')}`;
        throw error;
    });
    return {
        scope,
        runtime,
        worker,
        desk,
        journals,
        view,
        as,
        owner,
        end: (by, authority) => new standing_authority_js_1.PostgresStandingAuthorities(runtime).end(by.context, authority),
        setUp,
        items,
        list,
        drain,
        /** One whole day of one schedule. */
        async run(scheduleId) {
            const day = await list(scheduleId);
            return { day, ...(await drain()) };
        },
        /** One item as its worker holds it: a run that is under way. */
        claim: () => items.claim(scope, null),
        async itemsOf(scheduleId) {
            return (await pool.query(`SELECT record_id::text AS record, state, reason FROM platform.daily_items
            WHERE schedule_id=$1 ORDER BY occurrence_key, finished_at, record_id`, [scheduleId])).rows;
        },
        async close() {
            await desk.close();
            await Promise.all([runtime.end(), worker.end()]);
        },
    };
}
