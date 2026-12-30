"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-460 (estimate 193 s)
/**
 * TIME-CLOCK slice 1 (docs/design-notes/TIME-CLOCK.md §13, confirming read
 * A1-A5). One world for the ordinary path and the controls that only need
 * state; the destructive fixtures (no calendar, no rules) run last on it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const my_time_js_1 = require("../helpers/my-time.js");
const time_clock_fixture_js_1 = require("../helpers/time-clock-fixture.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const T = (hhmmss, day = '2031-03-04') => `${day}T${hhmmss}Z`;
async function waitForLockWaiters(w, count) {
    for (let i = 0; i < 400; i += 1) {
        const { rows } = await w.admin.query(`SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname=current_database() AND wait_event_type='Lock'`);
        if (rows[0].n >= count)
            return;
        await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error('the two writers never met at the held point');
}
/** Holds the injected clock shut until released: writers pause inside time_now(). */
async function holdClock(w) {
    const client = await w.admin.connect();
    await client.query('SELECT pg_advisory_lock(4242)');
    await w.admin.query('UPDATE public.time_test_clock SET gate=true');
    return async () => {
        await w.admin.query('UPDATE public.time_test_clock SET gate=false');
        await client.query('SELECT pg_advisory_unlock(4242)');
        client.release();
    };
}
/**
 * Moves the person to a new non-owner role: every grant of the demo role except
 * the custom permissions, plus exactly the `minted` ones. Returns the role and a
 * restore that puts the person back on the demo membership.
 */
async function memberOfRole(w, who, roleKey, minted) {
    const role = (0, node_crypto_1.randomUUID)();
    await w.admin.query(`INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)`, [w.tenant, w.environment, role, roleKey]);
    await w.admin.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT g.tenant_id,g.environment_id,$3,g.permission_id,g.resource_id
         FROM platform.current_policy_permission_grants g
         JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$4) AND m.revoked_at IS NULL AND g.revoked_at IS NULL
          AND (g.permission_id NOT LIKE 'northstar.app:permission.custom\\_%' OR g.permission_id = ANY($5))`, [w.tenant, w.environment, role, who.principal, minted]);
    await w.admin.query(`UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`, [w.tenant, w.environment, who.principal]);
    await w.admin.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`, [w.tenant, w.environment, who.principal, role, agent_world_js_1.COMPANY]);
    return {
        role,
        restore: async () => {
            await w.admin.query(`UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
            WHERE (tenant_id,environment_id,principal_id,role_id)=($1,$2,$3,$4) AND revoked_at IS NULL`, [w.tenant, w.environment, who.principal, role]);
            await (0, time_clock_world_js_1.memberships)(w, who, [null]);
        },
    };
}
let shared;
/**
 * One world for the file, made by whichever test runs first. Every test is
 * self-contained on it (its own records, clocked out at the end), so an
 * expected-red run that selects one test sees only that test's failure.
 */
function world() {
    shared ??= (async () => {
        const w = await (0, time_clock_world_js_1.timeWorld)('time-clock', (0, time_clock_fixture_js_1.timeClockListsRelease)());
        const { ana, ben } = w;
        await w.link(ana);
        await w.link(ben);
        let minute = 0;
        /** A strictly later server instant on each call. */
        const tick = async (minutes = 1) => {
            minute += minutes;
            const at = new Date(Date.parse(T('06:00:00')) + minute * 60_000);
            await w.clock(at.toISOString());
            return at.toISOString();
        };
        const jump = async (instant) => {
            minute = Math.max(minute, (Date.parse(instant) - Date.parse(T('06:00:00'))) / 60_000);
            await tick(0);
        };
        const r1 = await w.record(time_clock_world_js_1.REPAIR, 'RO-1042');
        const r2 = await w.record(time_clock_world_js_1.REPAIR, 'RO-1043');
        const d1 = await w.record(time_clock_world_js_1.DELIVERY, 'DEL-7');
        return { w, ana, ben, tick, jump, r1, r2, d1 };
    })();
    return shared;
}
(0, node_test_1.default)('A1 / C20: a person removed from the company still clocks out of their own entry through the serving runtime, and the reply reads nothing from the record', async () => {
    const { w, ben, tick } = await world();
    await w.settle();
    await (0, time_clock_world_js_1.memberships)(w, ben, [w.companyB]);
    const order = await w.record(time_clock_world_js_1.REPAIR, 'RO-B-1', w.companyB);
    await tick();
    const opened = await w.clockIn(ben, time_clock_world_js_1.REPAIR, order);
    strict_1.default.equal(opened.state, 'open');
    strict_1.default.equal(opened.personName, 'Ben Okafor');
    // Ben leaves company B. The record page's Task path now refuses him:
    // the gateway requires the operation permission in the record's company.
    await (0, time_clock_world_js_1.memberships)(w, ben, [agent_world_js_1.COMPANY]);
    strict_1.default.notEqual(await (0, time_clock_world_js_1.outcome)(w.invoke(ben.actor, (0, time_clock_world_js_1.op)(time_clock_world_js_1.REPAIR, 'clock_out'), {
        recordId: order,
        arguments: { entryId: opened.entryId, entryRevision: 1 },
    })), 'succeeded', 'the gateway admitted a clock-out the person may no longer make there');
    const mine = await w.run(ben.actor, (view) => w.world.runtime.timeClock.myOpenEntries(view));
    strict_1.default.equal(mine.name, 'Ben Okafor');
    strict_1.default.equal(mine.entries.length, 1);
    strict_1.default.equal(mine.entries[0].entryId, opened.entryId);
    strict_1.default.equal(mine.entries[0].title, null, 'an unreadable record was titled');
    const at = await tick(30);
    const closed = await w.run(ben.actor, (view) => w.world.runtime.timeClock.ownClockOut(view, {
        entryId: String(opened.entryId),
        entryRevision: 1,
    }));
    strict_1.default.ok(!('refused' in closed), `own clock-out refused: ${JSON.stringify(closed)}`);
    strict_1.default.equal(closed.entryId, opened.entryId);
    strict_1.default.equal(closed.endedAt && new Date(closed.endedAt).toISOString(), at);
    strict_1.default.equal(closed.seconds, 1800);
    strict_1.default.deepEqual(Object.keys(closed).toSorted(), [
        'endedAt',
        'entryId',
        'invocationId',
        'personName',
        'revision',
        'seconds',
        'startedAt',
        'state',
        'workDay',
    ], 'the own clock-out reply carries a field that could come from the record');
    const trust = await w.admin.query(`SELECT i.action_id, i.execution_principal_kind, c.change_document_id, v.domain_event_id, o.outbox_id
         FROM platform.trust_action_invocations i
         JOIN platform.trust_business_change_documents c USING (tenant_id,environment_id,invocation_id)
         JOIN platform.trust_domain_events v ON v.invocation_id=i.invocation_id
         JOIN platform.trust_outbox o ON o.invocation_id=i.invocation_id
        WHERE i.invocation_id=$1`, [closed.invocationId]);
    strict_1.default.equal(trust.rowCount, 1, 'own clock-out wrote no trust rows');
    strict_1.default.equal(trust.rows[0].action_id, `${agent_world_js_1.NS}:operation.${time_clock_world_js_1.REPAIR}_clock_out`);
    strict_1.default.equal(trust.rows[0].execution_principal_kind, 'HUMAN');
    await (0, time_clock_world_js_1.memberships)(w, ben, [null]);
});
(0, node_test_1.default)('pinning: a minted custom_ permission granted to a non-owner role lets a technician clock in', async () => {
    const { w, ben, tick } = await world();
    await w.settle();
    const role = (0, node_crypto_1.randomUUID)();
    await w.admin.query(`INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'technician')`, [w.tenant, w.environment, role]);
    const minted = [
        (0, time_clock_world_js_1.CLOCK_PERMISSION)(time_clock_world_js_1.REPAIR),
        (0, time_clock_world_js_1.ENTRIES_PERMISSION)(time_clock_world_js_1.REPAIR),
        `${agent_world_js_1.NS}:permission.${time_clock_world_js_1.REPAIR}_read`,
    ];
    await w.admin.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT g.tenant_id,g.environment_id,$3,g.permission_id,g.resource_id
         FROM platform.current_policy_permission_grants g
         JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$4) AND m.revoked_at IS NULL AND g.revoked_at IS NULL
          AND (g.permission_id NOT LIKE 'northstar.app:permission.custom\\_%' OR g.permission_id = ANY($5))`, [w.tenant, w.environment, role, ben.principal, minted]);
    await w.admin.query(`UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`, [w.tenant, w.environment, ben.principal]);
    await w.admin.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`, [w.tenant, w.environment, ben.principal, role, agent_world_js_1.COMPANY]);
    const order = await w.record(time_clock_world_js_1.REPAIR, 'RO-TECH');
    await tick();
    const opened = await w.clockIn(ben, time_clock_world_js_1.REPAIR, order);
    strict_1.default.equal(opened.state, 'open');
    await tick(5);
    await w.clockOut(ben, time_clock_world_js_1.REPAIR, order, String(opened.entryId), 1);
    await w.admin.query(`UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
        WHERE (tenant_id,environment_id,principal_id,role_id)=($1,$2,$3,$4)`, [w.tenant, w.environment, ben.principal, role]);
    await (0, time_clock_world_js_1.memberships)(w, ben, [null]);
});
(0, node_test_1.default)('C1: clock instants are server instants; any other key refuses', async () => {
    const { w, ana, tick, r1 } = await world();
    await w.settle();
    const at = await tick();
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.invoke(ana.actor, (0, time_clock_world_js_1.op)(time_clock_world_js_1.REPAIR, 'clock_in'), {
        recordId: r1,
        arguments: { startedAt: T('05:00:00') },
    })), 'timeClock.inputRefused', 'a client-stated instant was not refused');
    const opened = await w.clockIn(ana, time_clock_world_js_1.REPAIR, r1);
    strict_1.default.equal(new Date(String(opened.startedAt)).toISOString(), at);
    await tick(10);
    const closed = await w.clockOut(ana, time_clock_world_js_1.REPAIR, r1, String(opened.entryId), 1);
    strict_1.default.equal(closed.seconds, 600);
});
(0, node_test_1.default)("C3: only the entry's person clocks it out", async () => {
    const { w, ana, ben, tick, r1 } = await world();
    await w.settle();
    await tick();
    const opened = await w.clockIn(ana, time_clock_world_js_1.REPAIR, r1);
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.invoke(ben.actor, (0, time_clock_world_js_1.op)(time_clock_world_js_1.REPAIR, 'clock_out'), {
        recordId: r1,
        arguments: { entryId: opened.entryId, entryRevision: 1 },
    })), 'timeClock.notYourEntry', "Ben clocked out Ana's entry");
    const head = (await w.heads()).find((h) => h.entry_id === opened.entryId);
    strict_1.default.equal(head.state, 'open', "Ben closed Ana's entry");
    await tick();
    await w.clockOut(ana, time_clock_world_js_1.REPAIR, r1, String(opened.entryId), 1);
});
(0, node_test_1.default)('an entryRevision beyond the integer range is a refusal, not a server error', async () => {
    const { w, ana, tick, r1 } = await world();
    await w.settle();
    await tick();
    const opened = await w.clockIn(ana, time_clock_world_js_1.REPAIR, r1);
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.invoke(ana.actor, (0, time_clock_world_js_1.op)(time_clock_world_js_1.REPAIR, 'clock_out'), {
        recordId: r1,
        arguments: { entryId: opened.entryId, entryRevision: 99_999_999_999 },
    })), 'timeClock.inputRefused', 'an out-of-range revision was not a refusal');
    await tick();
    await w.clockOut(ana, time_clock_world_js_1.REPAIR, r1, String(opened.entryId), 1);
});
(0, node_test_1.default)('the same record id under two types is two places: open here keys on the type too', async () => {
    const { w, ana, tick } = await world();
    await w.settle();
    const shared = (0, node_crypto_1.randomUUID)();
    await w.record(time_clock_world_js_1.REPAIR, 'RO-SHARED', agent_world_js_1.COMPANY, shared);
    await w.record(time_clock_world_js_1.DELIVERY, 'DEL-SHARED', agent_world_js_1.COMPANY, shared);
    await tick();
    const first = await w.clockIn(ana, time_clock_world_js_1.REPAIR, shared);
    strict_1.default.equal(first.state, 'open');
    await tick();
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.clockIn(ana, time_clock_world_js_1.DELIVERY, shared)), 'timeClock.alreadyClockedIn', 'a Delivery with the same id was taken for the Repair order');
    await tick();
    await w.clockOut(ana, time_clock_world_js_1.REPAIR, shared, String(first.entryId), 1);
});
(0, node_test_1.default)('C18: a clock-out closes only an entry of its own record and block', async () => {
    const { w, ana, tick, r1, d1 } = await world();
    await w.settle();
    await tick();
    const opened = await w.clockIn(ana, time_clock_world_js_1.DELIVERY, d1);
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.invoke(ana.actor, (0, time_clock_world_js_1.op)(time_clock_world_js_1.REPAIR, 'clock_out'), {
        recordId: r1,
        arguments: { entryId: opened.entryId, entryRevision: 1 },
    })), 'timeClock.notThisRecord', 'a Repair order clock-out closed a Delivery entry');
    strict_1.default.equal((await w.heads()).find((h) => h.entry_id === opened.entryId).state, 'open');
    await tick();
    await w.clockOut(ana, time_clock_world_js_1.DELIVERY, d1, String(opened.entryId), 1);
});
(0, node_test_1.default)('refuse: one open clock per person, a plain refusal naming the other entry; the same record twice refuses', async () => {
    const { w, ana, tick, r1, r2 } = await world();
    await w.settle();
    await tick();
    const opened = await w.clockIn(ana, time_clock_world_js_1.REPAIR, r1);
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.invoke(ana.actor, (0, time_clock_world_js_1.op)(time_clock_world_js_1.REPAIR, 'clock_in'), { recordId: r2 })), 'timeClock.alreadyClockedIn');
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.invoke(ana.actor, (0, time_clock_world_js_1.op)(time_clock_world_js_1.REPAIR, 'clock_in'), { recordId: r1 })), 'timeClock.alreadyHere');
    await tick();
    await w.clockOut(ana, time_clock_world_js_1.REPAIR, r1, String(opened.entryId), 1);
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.invoke(ana.actor, (0, time_clock_world_js_1.op)(time_clock_world_js_1.REPAIR, 'clock_out'), {
        recordId: r1,
        arguments: { entryId: opened.entryId, entryRevision: 1 },
    })), 'timeClock.alreadyClockedOut');
});
(0, node_test_1.default)('C2: one open clock per person under refuse, even when two clock-ins meet at the same point', async () => {
    const { w, ana, tick, r2, d1 } = await world();
    await w.settle();
    // The person's row exists first, so only its FOR UPDATE can serialize these
    // two writers on two different records (an insert would serialize them).
    await tick();
    const warm = await w.clockIn(ana, time_clock_world_js_1.REPAIR, r2);
    await tick();
    await w.clockOut(ana, time_clock_world_js_1.REPAIR, r2, String(warm.entryId), 1);
    const release = await holdClock(w);
    await tick();
    const first = (0, time_clock_world_js_1.outcome)(w.clockIn(ana, time_clock_world_js_1.REPAIR, r2));
    const second = (0, time_clock_world_js_1.outcome)(w.clockIn(ana, time_clock_world_js_1.DELIVERY, d1));
    await waitForLockWaiters(w, 2);
    await release();
    const results = [await first, await second].toSorted();
    strict_1.default.deepEqual(results, ['succeeded', 'timeClock.alreadyClockedIn'], 'two open entries for one person');
    const open = (await w.heads()).filter((h) => h.principal_id === ana.principal && h.state === 'open');
    strict_1.default.equal(open.length, 1);
    await tick();
    await w.clockOut(ana, open[0].entity_id === `${agent_world_js_1.NS}:entity.${time_clock_world_js_1.REPAIR}` ? time_clock_world_js_1.REPAIR : time_clock_world_js_1.DELIVERY, String(open[0].record_id), String(open[0].entry_id), 1);
});
(0, node_test_1.default)('C10: a replay returns the first result and entry; a double tap waits for the first and replays it', async () => {
    const { w, ana, tick, r1, r2 } = await world();
    await w.settle();
    await tick();
    const key = (0, node_crypto_1.randomUUID)();
    const opened = await w.clockIn(ana, time_clock_world_js_1.REPAIR, r1, key);
    const replay = await w.clockIn(ana, time_clock_world_js_1.REPAIR, r1, key);
    strict_1.default.equal(replay.entryId, opened.entryId);
    strict_1.default.equal(replay.startedAt, opened.startedAt);
    await tick();
    await w.clockOut(ana, time_clock_world_js_1.REPAIR, r1, String(opened.entryId), 1);
    // Two connections with one request key, held inside the first writer.
    const doubleKey = (0, node_crypto_1.randomUUID)();
    const release = await holdClock(w);
    await tick();
    const first = w.clockIn(ana, time_clock_world_js_1.REPAIR, r2, doubleKey);
    const second = w.clockIn(ana, time_clock_world_js_1.REPAIR, r2, doubleKey);
    await waitForLockWaiters(w, 2);
    await release();
    const [a, b] = await Promise.all([first, second]);
    strict_1.default.equal(a.entryId, b.entryId, 'a double tap answered something other than the first clock-in');
    await tick();
    await w.clockOut(ana, time_clock_world_js_1.REPAIR, r2, String(a.entryId), 1);
});
(0, node_test_1.default)('C11: a clock stepping back never gives a negative duration or interleaved entries', async () => {
    const { w, ana, tick, r1 } = await world();
    await w.settle();
    const start = await tick(10);
    const opened = await w.clockIn(ana, time_clock_world_js_1.REPAIR, r1);
    await w.clock(new Date(Date.parse(start) - 2000).toISOString());
    const closed = await w
        .clockOut(ana, time_clock_world_js_1.REPAIR, r1, String(opened.entryId), 1)
        .catch((error) => ({ failed: error.message, seconds: null }));
    strict_1.default.equal(closed.seconds, 0, 'a clock-out ended before its start');
    const end = await tick(5);
    const again = await w.clockIn(ana, time_clock_world_js_1.REPAIR, r1);
    await tick();
    const done = await w.clockOut(ana, time_clock_world_js_1.REPAIR, r1, String(again.entryId), 1);
    await w.clock(new Date(Date.parse(String(done.endedAt)) - 2000).toISOString());
    const third = await w.clockIn(ana, time_clock_world_js_1.REPAIR, r1);
    strict_1.default.ok(Date.parse(String(third.startedAt)) >= Date.parse(String(done.endedAt)), 'an entry started before the previous end');
    void end;
    await tick();
    await w.clockOut(ana, time_clock_world_js_1.REPAIR, r1, String(third.entryId), 1);
});
(0, node_test_1.default)('C7: an unlinked person writes nothing', async () => {
    const { w, ana, ben, tick, r1 } = await world();
    await w.settle();
    await w.admin.query(`UPDATE platform.staff_record_links SET unlinked_at=clock_timestamp(), unlinked_by=$3
      WHERE (tenant_id,principal_id)=($1,$2) AND unlinked_at IS NULL`, [w.tenant, ben.principal, ana.principal]);
    const before = (await w.heads()).length;
    await tick();
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.invoke(ben.actor, (0, time_clock_world_js_1.op)(time_clock_world_js_1.REPAIR, 'clock_in'), { recordId: r1 })), 'worker.notLinked', 'an unlinked person was not refused worker.notLinked');
    strict_1.default.equal((await w.heads()).length, before);
    await w.link(ben);
});
(0, node_test_1.default)('C9 and A5: the Time list reads heads only; a clock-closed entry past the limit is marked', async () => {
    const { w, ana, ben, tick } = await world();
    await w.settle();
    const order = await w.record(time_clock_world_js_1.REPAIR, 'RO-LIST');
    await tick();
    const opened = await w.clockIn(ana, time_clock_world_js_1.REPAIR, order);
    await tick(13 * 60);
    await w.clockOut(ana, time_clock_world_js_1.REPAIR, order, String(opened.entryId), 1);
    await tick();
    const benOpen = await w.clockIn(ben, time_clock_world_js_1.REPAIR, order);
    await tick(12 * 60 + 5);
    const rows = await w.entries(ana.actor, time_clock_world_js_1.REPAIR, order);
    strict_1.default.equal(rows.length, 2, 'a closed entry was listed once per revision');
    const anaRow = rows.find((r) => r.entryId === opened.entryId);
    strict_1.default.deepEqual(anaRow.marks, ['Closed after 13 h 0 min'], 'a late clock-out carries no mark');
    strict_1.default.equal(anaRow.seconds, 13 * 3600);
    const benRow = rows.find((r) => r.entryId === benOpen.entryId);
    strict_1.default.deepEqual(benRow.marks, ['Open too long']);
    await tick();
    await w.clockOut(ben, time_clock_world_js_1.REPAIR, order, String(benOpen.entryId), 1);
});
(0, node_test_1.default)("C14: the indicator shows only the viewer's own entries", async () => {
    const { w, ana, ben, tick, r1 } = await world();
    await w.settle();
    await tick();
    const opened = await w.clockIn(ana, time_clock_world_js_1.REPAIR, r1);
    const anaMine = await w.run(ana.actor, (v) => w.world.runtime.timeClock.myOpenEntries(v));
    strict_1.default.equal(anaMine.entries.length, 1);
    strict_1.default.equal(anaMine.entries[0].title, 'RO-1042');
    const benMine = await w.run(ben.actor, (v) => w.world.runtime.timeClock.myOpenEntries(v));
    strict_1.default.deepEqual(benMine.entries, [], "Ben sees Ana's clock");
    // Ana stops her clock from the indicator.
    await tick();
    const closed = await w.run(ana.actor, (v) => w.world.runtime.timeClock.ownClockOut(v, {
        entryId: String(opened.entryId),
        entryRevision: 1,
    }));
    strict_1.default.ok(!('refused' in closed));
    // Ben cannot use the indicator path on Ana's entry.
    await tick();
    const again = await w.clockIn(ana, time_clock_world_js_1.REPAIR, r1);
    const stolen = await w.run(ben.actor, (v) => w.world.runtime.timeClock.ownClockOut(v, {
        entryId: String(again.entryId),
        entryRevision: 1,
    }));
    strict_1.default.deepEqual(stolen, { refused: 'timeClock.notYourEntry' });
    await tick();
    await w.clockOut(ana, time_clock_world_js_1.REPAIR, r1, String(again.entryId), 1);
});
(0, node_test_1.default)('C4: a reader in company A never reads company B entries', async () => {
    const { w, ana, tick, r1 } = await world();
    await w.settle();
    await tick();
    const opened = await w.clockIn(ana, time_clock_world_js_1.REPAIR, r1);
    await tick();
    await w.clockOut(ana, time_clock_world_js_1.REPAIR, r1, String(opened.entryId), 1);
    // Through the serving query, as the page reads it: company A sees its entry.
    const before = await w.entries(ana.actor, time_clock_world_js_1.REPAIR, r1, agent_world_js_1.COMPANY);
    strict_1.default.equal(before.length >= 1, true, 'the company A reader saw no time');
    // The entry's company is company B (a stale head or a record that moved).
    await w.admin.query('UPDATE platform.time_entry_heads SET company_id=$1 WHERE (tenant_id,environment_id,entry_id)=($2,$3,$4)', [w.companyB, w.tenant, w.environment, opened.entryId]);
    const rows = await w.entries(ana.actor, time_clock_world_js_1.REPAIR, r1, agent_world_js_1.COMPANY);
    await w.admin.query('UPDATE platform.time_entry_heads SET company_id=$1 WHERE (tenant_id,environment_id,entry_id)=($2,$3,$4)', [agent_world_js_1.COMPANY, w.tenant, w.environment, opened.entryId]);
    strict_1.default.equal(rows.some((row) => row.entryId === opened.entryId), false, 'a company A reader saw company B time');
});
(0, node_test_1.default)('C4b: the time permission alone reads no record field; with the record read it lists', async () => {
    const { w, ana, ben, tick } = await world();
    await w.settle();
    const order = await w.record(time_clock_world_js_1.REPAIR, 'RO-PAYROLL');
    await tick();
    const opened = await w.clockIn(ana, time_clock_world_js_1.REPAIR, order);
    await tick();
    await w.clockOut(ana, time_clock_world_js_1.REPAIR, order, String(opened.entryId), 1);
    const readPermission = `${agent_world_js_1.NS}:permission.${time_clock_world_js_1.REPAIR}_read`;
    const timeOnly = await memberOfRole(w, ben, 'payroll-time-only', [
        (0, time_clock_world_js_1.ENTRIES_PERMISSION)(time_clock_world_js_1.REPAIR),
    ]);
    const refused = await (0, time_clock_world_js_1.outcome)(w.entries(ben.actor, time_clock_world_js_1.REPAIR, order));
    await timeOnly.restore();
    strict_1.default.notEqual(refused, 'succeeded', 'a role holding only the time permission read the record');
    const both = await memberOfRole(w, ben, 'payroll-time-and-record', [
        (0, time_clock_world_js_1.ENTRIES_PERMISSION)(time_clock_world_js_1.REPAIR),
        readPermission,
    ]);
    const rows = await w.entries(ben.actor, time_clock_world_js_1.REPAIR, order);
    await both.restore();
    strict_1.default.equal(rows.length, 1, 'the role holding both permissions saw no time');
});
(0, node_test_1.default)('A2: a same-key retry after the clock permission is revoked is refused, not replayed', async () => {
    const { w, ben, tick } = await world();
    await w.settle();
    const minted = [
        (0, time_clock_world_js_1.CLOCK_PERMISSION)(time_clock_world_js_1.REPAIR),
        (0, time_clock_world_js_1.ENTRIES_PERMISSION)(time_clock_world_js_1.REPAIR),
        `${agent_world_js_1.NS}:permission.${time_clock_world_js_1.REPAIR}_read`,
    ];
    const member = await memberOfRole(w, ben, 'technician-then-revoked', minted);
    const order = await w.record(time_clock_world_js_1.REPAIR, 'RO-REVOKED');
    await tick();
    const key = (0, node_crypto_1.randomUUID)();
    const opened = await w.clockIn(ben, time_clock_world_js_1.REPAIR, order, key);
    strict_1.default.equal(opened.state, 'open');
    // The retry goes straight to the writer, past the gateway's own check.
    const retry = () => w.asRuntimeWrite(ben.actor, async (client, view) => {
        const { rows: epoch } = await client.query('SELECT platform.lock_current_policy_epoch($1,$2) AS epoch', [w.tenant, w.environment]);
        return (await client.query('SELECT platform.time_apply($1,$2,$3,$4,$5,$6) AS result', [
            view.release.releaseId,
            view.pointer.fence,
            `${agent_world_js_1.NS}:operation.${(0, time_clock_world_js_1.op)(time_clock_world_js_1.REPAIR, 'clock_in')}`,
            key,
            { recordId: order },
            {
                executionPrincipal: {
                    principalId: view.principalId,
                    kind: 'HUMAN',
                },
                requestId: view.requestId,
                channel: 'UI',
                policyVersion: `northstar.current-policy/${epoch[0].epoch}`,
            },
        ])).rows[0].result;
    });
    const replayed = await retry();
    strict_1.default.equal(replayed.entryId, opened.entryId, 'the direct retry did not replay while the permission was held');
    await w.admin.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp()
      WHERE (tenant_id,environment_id,role_id,permission_id)=($1,$2,$3,$4) AND revoked_at IS NULL`, [w.tenant, w.environment, member.role, (0, time_clock_world_js_1.CLOCK_PERMISSION)(time_clock_world_js_1.REPAIR)]);
    const after = await retry();
    await member.restore();
    strict_1.default.deepEqual(after, { refused: 'timeClock.endpointUnavailable' }, 'a same-key retry after revocation was replayed');
    await tick();
    await w.clockOut(ben, time_clock_world_js_1.REPAIR, order, String(opened.entryId), 1);
});
/** Clocks the person in and out on the record with a note; answers the entry. */
async function noted(w, tick, who, order, note) {
    await tick();
    const opened = await w.clockIn(who, time_clock_world_js_1.REPAIR, order);
    await tick();
    await w.invoke(who.actor, (0, time_clock_world_js_1.op)(time_clock_world_js_1.REPAIR, 'clock_out'), {
        recordId: order,
        arguments: {
            entryId: opened.entryId,
            entryRevision: 1,
            ...(note === undefined ? {} : { note }),
        },
    });
    return String(opened.entryId);
}
(0, node_test_1.default)('TIME-NOTES-1: each entry is read with the note typed at its own clock out, from the page or from the top bar', async () => {
    const { w, ana, ben, tick } = await world();
    await w.settle();
    const order = await w.record(time_clock_world_js_1.REPAIR, 'RO-NOTES');
    const first = await noted(w, tick, ana, order, 'Replaced the seal');
    const silent = await noted(w, tick, ana, order);
    const second = await noted(w, tick, ben, order, 'Tested under load');
    await tick();
    const fourth = await w.clockIn(ana, time_clock_world_js_1.REPAIR, order);
    await tick();
    const closed = await w.run(ana.actor, (view) => w.world.runtime.timeClock.ownClockOut(view, {
        entryId: String(fourth.entryId),
        entryRevision: 1,
        note: 'Closed from the top bar',
    }));
    strict_1.default.ok(!('refused' in closed));
    await tick();
    const open = await w.clockIn(ben, time_clock_world_js_1.REPAIR, order);
    const rows = await w.entries(ana.actor, time_clock_world_js_1.REPAIR, order);
    strict_1.default.deepEqual(rows.map((row) => [row.entryId, row.personName, row.note]), [
        [first, 'Ana Ruiz', 'Replaced the seal'],
        [silent, 'Ana Ruiz', null],
        [second, 'Ben Okafor', 'Tested under load'],
        [fourth.entryId, 'Ana Ruiz', 'Closed from the top bar'],
        [open.entryId, 'Ben Okafor', null],
    ], 'a note was read on the wrong entry');
    await tick();
    await w.clockOut(ben, time_clock_world_js_1.REPAIR, order, String(open.entryId), 1);
});
(0, node_test_1.default)('TIME-NOTES-1: a person who may open the record but not see its time never reads a note', async () => {
    const { w, ana, ben, tick } = await world();
    await w.settle();
    const order = await w.record(time_clock_world_js_1.REPAIR, 'RO-NOTES-HIDDEN');
    await noted(w, tick, ana, order, 'Private to time readers');
    const recordOnly = await memberOfRole(w, ben, 'record-without-time', [
        `${agent_world_js_1.NS}:permission.${time_clock_world_js_1.REPAIR}_read`,
    ]);
    const served = await (0, time_clock_world_js_1.outcome)(w.entries(ben.actor, time_clock_world_js_1.REPAIR, order));
    // Past the gateway: SQL refuses on its own.
    const direct = await (0, time_clock_world_js_1.outcome)(w.asRuntime(ben.actor, (client, view) => client.query('SELECT platform.time_entries_for_record($1,$2,$3,$4,$5)', [
        view.release.releaseId,
        (0, time_clock_world_js_1.ENTRIES_PERMISSION)(time_clock_world_js_1.REPAIR),
        `${agent_world_js_1.NS}:entity.${time_clock_world_js_1.REPAIR}`,
        order,
        agent_world_js_1.COMPANY,
    ])));
    await recordOnly.restore();
    strict_1.default.notEqual(served, 'succeeded', 'the page read gave a note away');
    strict_1.default.equal(direct, 'timeClock.readRefused', 'a person without the time permission read a note');
});
(0, node_test_1.default)('TIME-NOTES-1: a reader in company A never reads a note of company B', async () => {
    const { w, ana, tick } = await world();
    await w.settle();
    const order = await w.record(time_clock_world_js_1.REPAIR, 'RO-NOTES-A');
    const kept = await noted(w, tick, ana, order, 'Company A note');
    const moved = await noted(w, tick, ana, order, 'Company B note');
    const company = (value) => w.admin.query('UPDATE platform.time_entry_heads SET company_id=$1 WHERE (tenant_id,environment_id,entry_id)=($2,$3,$4)', [value, w.tenant, w.environment, moved]);
    await company(w.companyB);
    const rows = await w.entries(ana.actor, time_clock_world_js_1.REPAIR, order, agent_world_js_1.COMPANY);
    await company(agent_world_js_1.COMPANY);
    strict_1.default.deepEqual(rows.map((row) => [row.entryId, row.note]), [[kept, 'Company A note']], 'a company A reader read a company B note');
});
/** The page server on the world's runtime, for the pages a person opens. */
async function pages(w) {
    const { runtime } = w.world;
    const server = (0, app_server_js_1.createSurfaceRuntimeServer)(runtime.entry, {
        operationGateway: runtime.operationGateway,
        operationMediation: runtime.operationMediation,
        queryGateway: runtime.queryGateway,
        timeClock: runtime.timeClock,
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const base = `http://127.0.0.1:${String(server.address().port)}`;
    return {
        open: async (who, path, company) => {
            const first = await fetch(new URL(path, base), (0, time_clock_world_js_1.headers)(who.actor));
            const at = new URL(first.url);
            // A list over an engine is read in one company, as the page asks.
            if (company)
                for (const type of [time_clock_world_js_1.REPAIR, time_clock_world_js_1.DELIVERY])
                    at.searchParams.set(`${agent_world_js_1.NS}:parameter.${type}_list_legal_entity_scope`, company);
            const response = company ? await fetch(at, (0, time_clock_world_js_1.headers)(who.actor)) : first;
            const html = await response.text();
            strict_1.default.equal(response.status, 200, html.slice(0, 2_000));
            return html;
        },
        close: () => {
            server.closeAllConnections();
            return new Promise((resolve) => server.close(() => resolve()));
        },
    };
}
(0, node_test_1.default)("TIME-NOTES-1: My time lists the viewer's own entries across record types and companies, and only those", async () => {
    const { w, ana, ben, tick } = await world();
    await w.settle();
    const order = await w.record(time_clock_world_js_1.REPAIR, 'RO-MINE');
    const elsewhere = await w.record(time_clock_world_js_1.REPAIR, 'RO-MINE-B', w.companyB);
    const delivery = await w.record(time_clock_world_js_1.DELIVERY, 'DEL-MINE');
    const first = await noted(w, tick, ben, order, 'Ben fixed <it>');
    await noted(w, tick, ana, order, 'Not Ben but Ana');
    const second = await noted(w, tick, ben, elsewhere, 'Ben in company B');
    await tick();
    const open = await w.clockIn(ben, time_clock_world_js_1.DELIVERY, delivery);
    const mine = await w.run(ben.actor, (view) => (0, my_time_js_1.myTime)(w.world.runtime, view, {
        companies: [agent_world_js_1.COMPANY, w.companyB],
        days: false,
    }));
    strict_1.default.ok(mine.rows.every((row) => row.mine && row.note !== 'Not Ben but Ana'), 'My time listed an entry of another person');
    strict_1.default.deepEqual(mine.rows
        .filter(({ entryId }) => [open.entryId, first, second].includes(entryId))
        .map((row) => [row.entryId, row.title, row.note]), [
        [open.entryId, 'DEL-MINE', null],
        [first, 'RO-MINE', 'Ben fixed <it>'],
        // One company at a time.
        [second, 'RO-MINE-B', 'Ben in company B'],
    ], 'My time listed something other than the entries of the viewer');
    // The page itself, then the record's Time list through the page's own link.
    const served = await pages(w);
    try {
        // The address of before leads to the company's list.
        const page = await served.open(ben, '/?myTime', agent_world_js_1.COMPANY);
        strict_1.default.match(page, /<a href="\/\?myTime">My time<\/a>/u);
        strict_1.default.match(page, /Ben fixed &lt;it&gt;/u);
        strict_1.default.doesNotMatch(page, /Not Ben but Ana/u);
        const link = /<a [^>]*href="([^"]+)"[^>]*>RO-MINE<\/a>/u.exec(page);
        strict_1.default.ok(link, 'My time does not link the record');
        const record = await served.open(ben, link[1].replaceAll('&amp;', '&'));
        const list = (0, record_part_pages_js_1.knownHtml)(record, 'northstar.time:source.entries');
        strict_1.default.match(list, /Ben Okafor.*Ben fixed &lt;it&gt;/su);
        strict_1.default.match(list, /Ana Ruiz.*Not Ben but Ana/su);
    }
    finally {
        await served.close();
    }
    await tick();
    await w.clockOut(ben, time_clock_world_js_1.DELIVERY, delivery, String(open.entryId), 1);
});
(0, node_test_1.default)('TIME-NOTES-1: My time leaves out, and counts, own entries whose record or time the viewer may not read', async () => {
    const { w, ben, tick } = await world();
    await w.settle();
    const order = await w.record(time_clock_world_js_1.REPAIR, 'RO-LEFT-OUT');
    const other = await w.record(time_clock_world_js_1.REPAIR, 'RO-LEFT-OUT-B', w.companyB);
    const kept = await noted(w, tick, ben, order, 'Still readable');
    await noted(w, tick, ben, other, 'Company Ben left');
    const read = () => w.run(ben.actor, (view) => (0, my_time_js_1.myTime)(w.world.runtime, view, {
        companies: [agent_world_js_1.COMPANY, w.companyB],
        days: false,
    }));
    const all = await read();
    strict_1.default.equal(all.partly, false);
    const member = await memberOfRole(w, ben, 'left-company-b', [
        (0, time_clock_world_js_1.ENTRIES_PERMISSION)(time_clock_world_js_1.REPAIR),
        `${agent_world_js_1.NS}:permission.${time_clock_world_js_1.REPAIR}_read`,
    ]);
    const left = await read();
    await member.restore();
    const noTime = await memberOfRole(w, ben, 'my-time-without-time', [
        `${agent_world_js_1.NS}:permission.${time_clock_world_js_1.REPAIR}_read`,
    ]);
    const none = await read();
    await noTime.restore();
    strict_1.default.equal(left.rows[0].entryId, kept);
    strict_1.default.equal(left.rows.some((row) => row.note === 'Company Ben left'), false, 'My time read a note in a company the viewer has left');
    strict_1.default.equal(left.partly, true, 'what is left out is not said');
    strict_1.default.ok(left.rows.length < all.rows.length);
    strict_1.default.deepEqual([none.rows, none.partly], [[], true], 'My time gave time to a person without the time permission');
});
(0, node_test_1.default)('BATCH-253: My time says of an entry that its record is archived, and only to a person who may read that time', async () => {
    const { w, ana, ben, tick } = await world();
    await w.settle();
    const order = await w.record(time_clock_world_js_1.REPAIR, 'RO-MINE-ARCHIVED');
    await noted(w, tick, ben, order, 'Before it was archived');
    const read = () => w.run(ben.actor, (view) => (0, my_time_js_1.myTime)(w.world.runtime, view, { days: false }));
    const before = await read();
    const current = await w.world.read(time_clock_world_js_1.REPAIR, order);
    const done = await w.invoke(ana.actor, `${time_clock_world_js_1.REPAIR}_archive`, {
        recordId: order,
        expectedRevision: current.revision,
    });
    strict_1.default.equal(done.outcome, 'succeeded');
    const after = await read();
    const archived = ({ rows }) => rows
        .filter(({ marks }) => marks.includes('On an archived record'))
        .map(({ recordId }) => recordId);
    strict_1.default.ok(!archived(before).includes(order));
    strict_1.default.ok(archived(after).includes(order), 'nothing says why it is old');
    strict_1.default.equal(after.rows.length, before.rows.length, 'an entry went missing');
    const served = await pages(w);
    try {
        const page = await served.open(ben, '/?myTime', agent_world_js_1.COMPANY);
        strict_1.default.match(page, /On an archived record/u);
        strict_1.default.doesNotMatch(page, /Not everything is shown to you/u);
    }
    finally {
        await served.close();
    }
    const noTime = await memberOfRole(w, ben, 'archived-without-time', [
        `${agent_world_js_1.NS}:permission.${time_clock_world_js_1.REPAIR}_read`,
    ]);
    const none = await read();
    await noTime.restore();
    strict_1.default.deepEqual(none.rows, [], 'a person without the time permission was told which records are archived');
});
(0, node_test_1.default)("C26: the entry's company is the record's company, for a person in two companies", async () => {
    const { w, ben, tick } = await world();
    await w.settle();
    await (0, time_clock_world_js_1.memberships)(w, ben, [agent_world_js_1.COMPANY, w.companyB]);
    const order = await w.record(time_clock_world_js_1.REPAIR, 'RO-B-3', w.companyB);
    await tick();
    const opened = await w.clockIn(ben, time_clock_world_js_1.REPAIR, order);
    const head = (await w.heads()).find((h) => h.entry_id === opened.entryId);
    strict_1.default.equal(head.company_id, w.companyB, 'the entry took its company from the person');
    await tick();
    await w.clockOut(ben, time_clock_world_js_1.REPAIR, order, String(opened.entryId), 1);
    await (0, time_clock_world_js_1.memberships)(w, ben, [null]);
});
(0, node_test_1.default)('C27: the worker on an entry stays the one linked at its start after a relink', async () => {
    const { w, ana, ben, tick } = await world();
    await w.settle();
    const order = await w.record(time_clock_world_js_1.REPAIR, 'RO-RELINK');
    const first = ben.worker;
    await tick();
    const opened = await w.clockIn(ben, time_clock_world_js_1.REPAIR, order);
    await tick();
    await w.clockOut(ben, time_clock_world_js_1.REPAIR, order, String(opened.entryId), 1);
    const second = await w.link(ben);
    strict_1.default.notEqual(first, second);
    const rows = await w.entries(ana.actor, time_clock_world_js_1.REPAIR, order);
    strict_1.default.equal(rows[0].workerRecordId, first, 'a relink rewrote the worker on an old entry');
});
(0, node_test_1.default)('C13: an archived record refuses clock in; clock out still works', async () => {
    const { w, ana, tick } = await world();
    await w.settle();
    const order = await w.record(time_clock_world_js_1.REPAIR, 'RO-ARCH');
    await tick();
    const opened = await w.clockIn(ana, time_clock_world_js_1.REPAIR, order);
    const current = await w.world.read(time_clock_world_js_1.REPAIR, order);
    const archived = await w.invoke(ana.actor, `${time_clock_world_js_1.REPAIR}_archive`, {
        recordId: order,
        expectedRevision: current.revision,
    });
    strict_1.default.equal(archived.outcome, 'succeeded');
    await tick();
    const closed = await w.run(ana.actor, (v) => w.world.runtime.timeClock.ownClockOut(v, {
        entryId: String(opened.entryId),
        entryRevision: 1,
    }));
    strict_1.default.ok(!('refused' in closed), `an archived record trapped an open clock: ${JSON.stringify(closed)}`);
    await tick();
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.invoke(ana.actor, (0, time_clock_world_js_1.op)(time_clock_world_js_1.REPAIR, 'clock_in'), { recordId: order })), 'timeClock.recordArchived', 'an archived record took a clock-in');
});
(0, node_test_1.default)('C5: revisions are append-only, even for the table owner', async () => {
    const { w } = await world();
    await w.settle();
    await strict_1.default.rejects(w.admin.query(`UPDATE platform.time_entry_revisions SET note='rewritten' WHERE tenant_id=$1`, [w.tenant]), /timeClock\.historyImmutable/u, 'the table owner rewrote a revision');
    await strict_1.default.rejects(w.admin.query('DELETE FROM platform.time_entry_heads WHERE tenant_id=$1', [
        w.tenant,
    ]), /timeClock\.historyImmutable/u);
});
(0, node_test_1.default)('C6: the work day is the company business day of the start', async () => {
    const { w, ana, jump } = await world();
    await w.settle();
    const zoned = async (zone, boundary, company) => {
        const calendar = (0, node_crypto_1.randomUUID)();
        await w.admin.query(`INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES($1,$2,$3,$4)`, [calendar, w.tenant, w.environment, company]);
        await w.admin.query(`INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary)
       VALUES($1,$2,1,'2000-01-01T00:00:00Z',$3,$4)`, [w.tenant, calendar, zone, boundary]);
    };
    // Auckland 08:00 on 5 March 2032 (NZDT) is 19:00 UTC on 4 March.
    await zoned('Pacific/Auckland', '00:00', agent_world_js_1.COMPANY);
    // Los Angeles (PDT) with a 04:00 boundary: 02:00 local on 20 March 2032 belongs to 19 March.
    await zoned('America/Los_Angeles', '04:00', w.companyB);
    const order = await w.record(time_clock_world_js_1.REPAIR, 'RO-NZ');
    await w.clock('2032-03-04T19:00:00Z');
    const nz = await w.clockIn(ana, time_clock_world_js_1.REPAIR, order);
    strict_1.default.equal(nz.workDay, '2032-03-05', 'an entry was dated by the UTC date');
    await w.clock('2032-03-04T19:30:00Z');
    await w.clockOut(ana, time_clock_world_js_1.REPAIR, order, String(nz.entryId), 1);
    const west = await w.record(time_clock_world_js_1.REPAIR, 'RO-LA', w.companyB);
    await w.clock('2032-03-20T09:00:00Z');
    const la = await w.clockIn(ana, time_clock_world_js_1.REPAIR, west);
    strict_1.default.equal(la.workDay, '2032-03-19', 'an entry was dated by the UTC date');
    await w.clock('2032-03-20T09:30:00Z');
    await w.clockOut(ana, time_clock_world_js_1.REPAIR, west, String(la.entryId), 1);
    await jump('2032-03-20T10:00:00Z');
});
(0, node_test_1.default)('C24: no declared calendar refuses; nothing is dated in UTC', async () => {
    const { w, ana, tick, r1 } = await world();
    await w.settle();
    const client = await w.admin.connect();
    try {
        await client.query('SET session_replication_role = replica');
        await client.query('DELETE FROM platform.business_calendar_versions WHERE tenant_id=$1', [w.tenant]);
        await client.query('DELETE FROM platform.business_calendars WHERE tenant_id=$1', [w.tenant]);
    }
    finally {
        await client.query('RESET session_replication_role');
        client.release();
    }
    const before = (await w.heads()).length;
    await tick();
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.invoke(ana.actor, (0, time_clock_world_js_1.op)(time_clock_world_js_1.REPAIR, 'clock_in'), { recordId: r1 })), 'timeClock.calendarUndeclared', 'an entry was dated without a calendar');
    strict_1.default.equal((await w.heads()).length, before);
});
(0, node_test_1.default)('C23: a pinned release with no rules member (written past the compiler) clocks nobody in', async () => {
    const { w, ana, tick, r1 } = await world();
    await w.settle();
    const client = await w.admin.connect();
    try {
        await client.query('SET session_replication_role = replica');
        const changed = await client.query(`UPDATE platform.release_artifact_blobs
          SET canonical_bytes=convert_to(((convert_from(canonical_bytes,'UTF8')::jsonb) - 'timeClockRules')::text,'UTF8'),
              byte_length=octet_length(convert_to(((convert_from(canonical_bytes,'UTF8')::jsonb) - 'timeClockRules')::text,'UTF8'))
        WHERE artifact_kind='projectionChunk' AND convert_from(canonical_bytes,'UTF8')::jsonb ? 'timeClockRules'`);
        strict_1.default.ok((changed.rowCount ?? 0) >= 1, 'the fixture found no rules member to remove');
    }
    finally {
        await client.query('RESET session_replication_role');
        client.release();
    }
    await tick();
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.invoke(ana.actor, (0, time_clock_world_js_1.op)(time_clock_world_js_1.REPAIR, 'clock_in'), { recordId: r1 })), 'timeClock.rulesUndeclared', 'a release with no rules clocked someone in');
});
