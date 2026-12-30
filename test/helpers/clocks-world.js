"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.field = exports.at = void 0;
exports.clocksWorld = clocksWorld;
/** CLOCKS-1: a time world in Denver, whose people were linked long before. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const time_totals_js_1 = require("../../packages/canonical-model/src/time-totals.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const time_clock_world_js_1 = require("./time-clock-world.js");
const time_totals_fixture_js_1 = require("./time-totals-fixture.js");
async function clocksWorld(name, release) {
    const w = await (0, time_clock_world_js_1.timeWorld)(name, release);
    await w.link(w.ana);
    await w.link(w.ben);
    const client = await w.admin.connect();
    try {
        await client.query('BEGIN');
        // A link is append-only, so the test turns its guard off once.
        await client.query("SET LOCAL session_replication_role='replica'");
        await client.query("UPDATE platform.staff_record_links SET linked_at='2024-01-01T00:00:00Z' WHERE tenant_id=$1 AND unlinked_at IS NULL", [w.tenant]);
        const calendar = (0, node_crypto_1.randomUUID)();
        await client.query('INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES($1,$2,$3,$4)', [calendar, w.tenant, w.environment, agent_world_js_1.COMPANY]);
        await client.query("INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary) VALUES($1,$2,1,'2000-01-01T00:00:00Z','America/Denver','00:00')", [w.tenant, calendar]);
        await client.query('COMMIT');
    }
    finally {
        client.release();
    }
    const readIn = async (view, local, recordId) => {
        const result = await w.world.runtime.queryGateway.invoke(view, {
            schemaVersion: 'northstar.semantic-query-request/v1',
            queryId: (0, time_totals_fixture_js_1.GET)(local),
            arguments: { recordId, [(0, time_totals_fixture_js_1.GET_SCOPE)(local)]: agent_world_js_1.COMPANY },
        });
        const record = result.records[0];
        return {
            record,
            ended: record.values,
            shown: (0, time_totals_js_1.withRunningClocks)(record).values,
        };
    };
    const entryRows = async (who) => (await w.admin.query(`SELECT entry_id, revision, state, is_day, record_id,
                to_char(started_at AT TIME ZONE 'America/Denver','YYYY-MM-DD HH24:MI') AS from,
                to_char(ended_at AT TIME ZONE 'America/Denver','YYYY-MM-DD HH24:MI') AS to
           FROM platform.time_entry_heads
          WHERE (tenant_id,principal_id)=($1,$2) AND state<>'void' ORDER BY started_at, is_day DESC`, [w.tenant, who.principal])).rows;
    return {
        w,
        entryRows,
        /** The person's days that began on or after this day, from and to. */
        days: async (who, since) => (await entryRows(who))
            .filter((one) => one.is_day && one.from >= since)
            .map(({ from, to }) => [from, to]),
        /** Ends the person's open clock of this sort through their own clock. */
        stop: async (who, day, jobToo = false) => {
            const open = (await entryRows(who)).find((one) => one.state === 'open' && one.is_day === day);
            strict_1.default.ok(open, 'no such clock runs');
            return w.run(who.actor, (view) => w.world.runtime.timeClock.ownClockOut(view, {
                entryId: open.entry_id,
                entryRevision: open.revision,
                ...(jobToo && { jobToo }),
            }));
        },
        /** A record as the pages show it, and what has ended. */
        read: (actor, local, recordId) => w.run(actor, (view) => readIn(view, local, recordId)),
        /** The same inside a request of the caller's. */
        readIn,
        /** Names work on a record while clocking in. */
        name: (who, local, on, text, key) => w.invoke(who.actor, `${local}_clock_in`, { named: { on, text } }, key),
        correct: async (who, local, recordId, act, asked) => {
            const done = await w.invoke(who.actor, `${local}_correct_time`, {
                recordId,
                arguments: { act, reason: 'Wrong button', ...asked },
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        },
    };
}
/** An instant of Denver's summer (six hours behind) or winter (seven). */
const at = (day, time, offset = '-06:00') => new Date(`${day}T${time}:00${offset}`).toISOString();
exports.at = at;
const field = (local, name) => `${agent_world_js_1.NS}:field.${local}_${name}`;
exports.field = field;
