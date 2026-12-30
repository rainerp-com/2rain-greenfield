"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-462 (estimate 195 s)
/**
 * WORK-LOG slice 1 (docs/design-notes/WORK-LOG.md §12, §13; confirming read
 * amendments 2-5, 8, 10, 11). One world for the file; every test is
 * self-contained on it (its own record), and the destructive fixtures (no
 * calendar, no rules) run last.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const work_log_world_js_1 = require("../helpers/work-log-world.js");
const T = (hhmmss, day = '2031-03-04') => `${day}T${hhmmss}Z`;
const found = `${agent_world_js_1.NS}:category.${work_log_world_js_1.REPAIR}_found`;
const did = `${agent_world_js_1.NS}:category.${work_log_world_js_1.REPAIR}_did`;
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
/** Holds the injected clock shut until released: writers pause inside worklog_now(). */
async function holdClock(w) {
    const client = await w.admin.connect();
    await client.query('SELECT pg_advisory_lock(4242)');
    await w.admin.query('UPDATE public.worklog_test_clock SET gate=true');
    return async () => {
        await w.admin.query('UPDATE public.worklog_test_clock SET gate=false');
        await client.query('SELECT pg_advisory_unlock(4242)');
        client.release();
    };
}
/**
 * Moves the person to a new non-owner role: every grant of the demo role except
 * the custom permissions, plus exactly the `minted` ones. Returns the role and a
 * restore that puts the person back on the demo membership.
 */
async function memberOfRole(w, who, roleKey, minted, company = agent_world_js_1.COMPANY) {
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
       VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`, [w.tenant, w.environment, who.principal, role, company]);
    return {
        role,
        restore: async () => {
            await w.admin.query(`UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
            WHERE (tenant_id,environment_id,principal_id,role_id)=($1,$2,$3,$4) AND revoked_at IS NULL`, [w.tenant, w.environment, who.principal, role]);
            await (0, work_log_world_js_1.memberships)(w, who, [null]);
        },
    };
}
/** The writer called directly as the serving runtime, past the gateway. */
async function direct(w, who, local, input, key, actor = {}) {
    return w.asRuntimeWrite(who.actor, async (client, view) => {
        const { rows: epoch } = await client.query('SELECT platform.lock_current_policy_epoch($1,$2) AS epoch', [w.tenant, w.environment]);
        return (await client.query('SELECT platform.worklog_apply($1,$2,$3,$4,$5,$6) AS result', [
            view.release.releaseId,
            view.pointer.fence,
            `${agent_world_js_1.NS}:operation.${(0, work_log_world_js_1.op)(local)}`,
            key,
            input,
            {
                executionPrincipal: {
                    principalId: view.principalId,
                    kind: actor.kind ?? 'HUMAN',
                },
                requestId: view.requestId,
                channel: actor.channel ?? 'UI',
                policyVersion: `northstar.current-policy/${epoch[0].epoch}`,
            },
        ])).rows[0].result;
    });
}
let shared;
function world() {
    shared ??= (async () => {
        const w = await (0, work_log_world_js_1.workLogWorld)('work-log');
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
        return { w, ana, ben, tick };
    })();
    return shared;
}
(0, node_test_1.default)('add: the server stamps who and when, the company is the record’s, and the log reads newest first', async () => {
    const { w, ana, tick } = await world();
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-1042');
    const at = await tick();
    const added = await w.add(ana, work_log_world_js_1.REPAIR, order, {
        categoryId: found,
        body: 'Main boom cylinder seal leaking, rod scored about 4 mm.',
    });
    strict_1.default.equal(added.authorName, 'Ana Ruiz');
    strict_1.default.equal(added.categoryLabel, 'Found');
    strict_1.default.equal(added.entryNo, 1);
    strict_1.default.equal(added.channel, 'person');
    strict_1.default.equal(new Date(String(added.recordedAt)).toISOString(), at);
    await tick();
    await w.add(ana, work_log_world_js_1.REPAIR, order, {
        categoryId: did,
        body: 'Removed cylinder.',
    });
    const rows = await w.entries(ana.actor, work_log_world_js_1.REPAIR, order);
    strict_1.default.deepEqual(rows.map((row) => row.entryNo), [2, 1]);
    strict_1.default.equal(rows[1].categoryLabel, 'Found');
    strict_1.default.match(String(rows[1].whenText), /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}, \d\d:\d\d$/u);
    const stored = (await w.entryRows()).find((r) => r.entry_id === added.entryId);
    strict_1.default.equal(stored.company_id, agent_world_js_1.COMPANY);
    strict_1.default.equal(stored.author_principal_id, ana.principal);
    strict_1.default.equal(stored.worker_record_id, ana.worker);
});
(0, node_test_1.default)('W1: the author and the time are the server’s; any other key refuses', async () => {
    const { w, ana, ben, tick } = await world();
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-W1');
    await tick();
    for (const extra of [
        { recordedAt: T('05:00:00') },
        { authorPrincipalId: ben.principal },
        { photoLinkIds: [] },
    ])
        strict_1.default.equal(await (0, work_log_world_js_1.outcome)(w.add(ana, work_log_world_js_1.REPAIR, order, { body: 'x', categoryId: found, ...extra })), 'workLog.inputRefused', `a client-stated ${Object.keys(extra)[0]} was not refused`);
    const at = await tick();
    const added = await w.add(ana, work_log_world_js_1.REPAIR, order, {
        body: 'Seal kit ordered',
        categoryId: did,
    });
    strict_1.default.equal(new Date(String(added.recordedAt)).toISOString(), at);
    const stored = (await w.entryRows()).find((r) => r.entry_id === added.entryId);
    strict_1.default.equal(stored.author_principal_id, ana.principal);
});
(0, node_test_1.default)('W2: entries are append-only, even for the table owner', async () => {
    const { w, ana, tick } = await world();
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-W2');
    await tick();
    await w.add(ana, work_log_world_js_1.REPAIR, order, { body: 'First', categoryId: found });
    await strict_1.default.rejects(w.admin.query(`UPDATE platform.work_log_entries SET body='rewritten' WHERE tenant_id=$1`, [w.tenant]), /workLog\.historyImmutable/u, 'the table owner rewrote an entry');
    await strict_1.default.rejects(w.admin.query('DELETE FROM platform.work_log_entries WHERE tenant_id=$1', [
        w.tenant,
    ]), /workLog\.historyImmutable/u);
});
(0, node_test_1.default)('W6: a reader in company A never reads company B entries', async () => {
    const { w, ana, ben, tick } = await world();
    await (0, work_log_world_js_1.memberships)(w, ben, [agent_world_js_1.COMPANY, w.companyB]);
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-B-1', w.companyB);
    await tick();
    const added = await w.add(ben, work_log_world_js_1.REPAIR, order, {
        body: 'Company B story',
        categoryId: found,
    });
    // Ana holds the log read permission in company A. Ask for B's record under A.
    const rows = await w.asRuntime(ana.actor, async (client, view) => (await client.query('SELECT platform.work_log_for_record($1,$2,$3,$4,$5) AS entries', [
        view.release.releaseId,
        (0, work_log_world_js_1.ENTRIES_PERMISSION)(work_log_world_js_1.REPAIR),
        `${agent_world_js_1.NS}:entity.${work_log_world_js_1.REPAIR}`,
        order,
        [agent_world_js_1.COMPANY],
    ])).rows[0].entries);
    strict_1.default.equal(rows.some((row) => row.entryId === added.entryId), false, 'a company A reader saw company B entries');
    await (0, work_log_world_js_1.memberships)(w, ben, [null]);
});
(0, node_test_1.default)('W7: the worker on an entry is the one linked at write, after a relink', async () => {
    const { w, ana, ben, tick } = await world();
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-W7');
    const first = ben.worker;
    await tick();
    const added = await w.add(ben, work_log_world_js_1.REPAIR, order, {
        body: 'Linked at write',
        categoryId: did,
    });
    // Ben is unlinked: his log row must still show the worker he wrote as.
    await w.admin.query(`UPDATE platform.staff_record_links SET unlinked_at=clock_timestamp(), unlinked_by=$4
      WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND unlinked_at IS NULL`, [w.tenant, w.environment, ben.principal, ana.principal]);
    const rows = await w.entries(ana.actor, work_log_world_js_1.REPAIR, order);
    strict_1.default.equal(rows.find((row) => row.entryId === added.entryId).workerLinked, true, 'an unlink rewrote the worker on an old entry');
    const second = await w.link(ben);
    strict_1.default.notEqual(first, second);
    const stored = (await w.entryRows()).find((r) => r.entry_id === added.entryId);
    strict_1.default.equal(stored.worker_record_id, first, 'a relink rewrote the worker on an old entry');
});
(0, node_test_1.default)('W8: a block for linked workers writes nothing for an unlinked person', async () => {
    const { w, ben, tick } = await world();
    const delivery = await w.record(work_log_world_js_1.DELIVERY, 'DEL-W8');
    await w.admin.query(`UPDATE platform.staff_record_links SET unlinked_at=clock_timestamp(), unlinked_by=$4
      WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND unlinked_at IS NULL`, [w.tenant, w.environment, ben.principal, ben.principal]);
    await tick();
    const before = (await w.entryRows()).length;
    strict_1.default.equal(await (0, work_log_world_js_1.outcome)(w.add(ben, work_log_world_js_1.DELIVERY, delivery, { body: 'Left at the gate' })), 'worker.notLinked', 'an unlinked person wrote to a linked-workers log');
    strict_1.default.equal((await w.entryRows()).length, before);
    await w.link(ben);
    const written = await w.add(ben, work_log_world_js_1.DELIVERY, delivery, {
        body: 'Left at the gate',
    });
    strict_1.default.equal(written.categoryLabel, null);
});
(0, node_test_1.default)('categories: required, declared, and the label is copied as written', async () => {
    const { w, ana, tick } = await world();
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-CAT');
    const delivery = await w.record(work_log_world_js_1.DELIVERY, 'DEL-CAT');
    await tick();
    strict_1.default.equal(await (0, work_log_world_js_1.outcome)(w.add(ana, work_log_world_js_1.REPAIR, order, { body: 'No kind' })), 'workLog.categoryRequired');
    strict_1.default.equal(await (0, work_log_world_js_1.outcome)(w.add(ana, work_log_world_js_1.REPAIR, order, {
        body: 'Odd kind',
        categoryId: `${agent_world_js_1.NS}:category.nope`,
    })), 'workLog.categoryUnknown');
    strict_1.default.equal(await (0, work_log_world_js_1.outcome)(w.add(ana, work_log_world_js_1.DELIVERY, delivery, { body: 'A kind', categoryId: found })), 'workLog.categoryUnknown', 'a block without kinds took a kind');
});
(0, node_test_1.default)('W10: nothing reaches the customer role, and the trust rows and receipts carry no entry text', async () => {
    const { w, ana, tick } = await world();
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-W10');
    await tick();
    const secret = 'hydraulic seal ZZ-4417 customer owes';
    const added = await w.add(ana, work_log_world_js_1.REPAIR, order, {
        body: secret,
        categoryId: found,
    });
    const roles = [
        'north_star_contact',
        'north_star_workflow_worker',
        'north_star_workflow_verifier',
    ];
    for (const role of roles) {
        for (const table of [
            'work_log_entries',
            'work_log_records',
            'work_log_receipts',
        ]) {
            const { rows } = await w.admin.query(`SELECT has_table_privilege($1,$2,'SELECT') OR has_table_privilege($1,$2,'INSERT') AS ok`, [role, `platform.${table}`]);
            strict_1.default.equal(rows[0].ok, false, `${role} holds a privilege on ${table}`);
        }
        for (const fn of [
            'platform.work_log_for_record(uuid,text,text,uuid,uuid[])',
            'platform.worklog_apply(uuid,bigint,text,uuid,jsonb,jsonb)',
        ]) {
            const { rows } = await w.admin.query(`SELECT has_function_privilege($1,$2,'EXECUTE') AS ok`, [role, fn]);
            strict_1.default.equal(rows[0].ok, false, `${role} may execute ${fn}`);
        }
    }
    const stored = (await w.entryRows()).find((r) => r.entry_id === added.entryId);
    const { rows } = await w.admin.query(`SELECT concat_ws(' ',
        (SELECT string_agg(payload::text,' ') FROM platform.trust_domain_events WHERE invocation_id=$1),
        (SELECT string_agg(changes::text,' ') FROM platform.trust_business_change_documents WHERE invocation_id=$1),
        (SELECT string_agg(result::text||input_digest,' ') FROM platform.work_log_receipts WHERE receipt_id=$1),
        (SELECT string_agg(mutation_result::text,' ') FROM platform.semantic_operation_receipts WHERE invocation_id=$1)) AS text`, [stored.invocation_id]);
    strict_1.default.ok(rows[0].text.length > 100, 'no trust rows were found');
    strict_1.default.equal(rows[0].text.includes('ZZ-4417'), false, 'the entry text was copied into a trust row or a receipt');
});
(0, node_test_1.default)('W12: a replay returns the first entry; a key never crosses to another person or input', async () => {
    const { w, ana, ben, tick } = await world();
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-W12');
    await tick();
    const key = (0, node_crypto_1.randomUUID)();
    const first = await w.add(ana, work_log_world_js_1.REPAIR, order, { body: 'Once', categoryId: found }, key);
    const replay = await w.add(ana, work_log_world_js_1.REPAIR, order, { body: 'Once', categoryId: found }, key);
    strict_1.default.equal(replay.entryId, first.entryId);
    strict_1.default.equal(replay.recordedAt, first.recordedAt);
    // Ben replays Ana's key straight at the writer.
    const crossed = await direct(w, ben, work_log_world_js_1.REPAIR, { recordId: order, body: 'Once', categoryId: found }, key);
    strict_1.default.deepEqual(crossed, { refused: 'workLog.requestKeyConflict' }, "a replay by another person returned the first person's result");
    const changed = await direct(w, ana, work_log_world_js_1.REPAIR, { recordId: order, body: 'Twice', categoryId: found }, key);
    strict_1.default.deepEqual(changed, { refused: 'workLog.requestKeyConflict' });
    strict_1.default.equal((await w.entryRows()).filter((r) => r.record_id === order).length, 1);
});
(0, node_test_1.default)('W28: a double tap returns one entry and one result, never a raw key error', async () => {
    const { w, ana, tick } = await world();
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-W28');
    await tick();
    const key = (0, node_crypto_1.randomUUID)();
    const release = await holdClock(w);
    const first = w.add(ana, work_log_world_js_1.REPAIR, order, { body: 'Double tap', categoryId: found }, key);
    const second = w.add(ana, work_log_world_js_1.REPAIR, order, { body: 'Double tap', categoryId: found }, key);
    await waitForLockWaiters(w, 2);
    await release();
    const settled = await Promise.allSettled([first, second]);
    strict_1.default.equal(settled.every((s) => s.status === 'fulfilled'), true, `a double tap returned a raw error: ${JSON.stringify(settled.filter((s) => s.status === 'rejected'))}`);
    const [a, b] = settled.map((s) => s.value);
    strict_1.default.equal(a.entryId, b.entryId, 'a double tap answered something other than the first entry');
    strict_1.default.equal((await w.entryRows()).filter((r) => r.record_id === order).length, 1);
});
(0, node_test_1.default)('W13: an archived record refuses new entries', async () => {
    const { w, ana, tick } = await world();
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-ARCH');
    await tick();
    await w.add(ana, work_log_world_js_1.REPAIR, order, { body: 'Before', categoryId: found });
    const current = await w.world.read(work_log_world_js_1.REPAIR, order);
    const archived = await w.invoke(ana.actor, `${work_log_world_js_1.REPAIR}_archive`, {
        recordId: order,
        expectedRevision: current.revision,
    });
    strict_1.default.equal(archived.outcome, 'succeeded');
    strict_1.default.equal(await (0, work_log_world_js_1.outcome)(w.add(ana, work_log_world_js_1.REPAIR, order, { body: 'After', categoryId: found })), 'workLog.recordArchived', 'an archived record took an entry');
});
(0, node_test_1.default)('W14: the stored time is the raw server instant and the order is the entry number', async () => {
    const { w, ana, tick } = await world();
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-W14');
    const later = await tick(30);
    const one = await w.add(ana, work_log_world_js_1.REPAIR, order, {
        body: 'Seven',
        categoryId: found,
    });
    // The host clock steps back two seconds: #2 shows an earlier time and still sorts after.
    const back = new Date(Date.parse(later) - 2000).toISOString();
    await w.clock(back);
    const two = await w.add(ana, work_log_world_js_1.REPAIR, order, {
        body: 'Eight',
        categoryId: did,
    });
    strict_1.default.equal(new Date(String(one.recordedAt)).toISOString(), later);
    strict_1.default.equal(new Date(String(two.recordedAt)).toISOString(), back, 'the stored time was floored to an earlier entry’s instant');
    const rows = await w.entries(ana.actor, work_log_world_js_1.REPAIR, order);
    strict_1.default.deepEqual(rows.map((row) => row.entryNo), [2, 1], 'the log was ordered by time, not by entry number');
});
(0, node_test_1.default)('W17: only a person writes', async () => {
    const { w, ben, tick } = await world();
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-W17');
    await tick();
    const refused = await direct(w, ben, work_log_world_js_1.REPAIR, { recordId: order, body: 'From a workflow', categoryId: found }, (0, node_crypto_1.randomUUID)(), { kind: 'AUTOMATION' });
    strict_1.default.deepEqual(refused, { refused: 'workLog.humanOnly' }, 'an automation wrote an entry');
});
(0, node_test_1.default)('W20: the entry’s company is the record’s, for a person in two companies', async () => {
    const { w, ben, tick } = await world();
    await (0, work_log_world_js_1.memberships)(w, ben, [agent_world_js_1.COMPANY, w.companyB]);
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-B-3', w.companyB);
    await tick();
    const added = await w.add(ben, work_log_world_js_1.REPAIR, order, {
        body: 'B side',
        categoryId: found,
    });
    const stored = (await w.entryRows()).find((r) => r.entry_id === added.entryId);
    strict_1.default.equal(stored.company_id, w.companyB, 'the entry took its company from the person');
    await (0, work_log_world_js_1.memberships)(w, ben, [null]);
});
(0, node_test_1.default)('W21: write and read are enforced in SQL, in the record’s company', async () => {
    const { w, ben, tick } = await world();
    await tick();
    // Write without the log's read permission: the gateway and the writer both refuse.
    const member = await memberOfRole(w, ben, 'technician-no-log-read', [
        (0, work_log_world_js_1.WRITE_PERMISSION)(work_log_world_js_1.REPAIR),
        `${agent_world_js_1.NS}:permission.${work_log_world_js_1.REPAIR}_read`,
    ]);
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-W21');
    const before = (await w.entryRows()).length;
    strict_1.default.equal(await (0, work_log_world_js_1.outcome)(w.add(ben, work_log_world_js_1.REPAIR, order, {
        body: 'Through the gateway',
        categoryId: found,
    })), 'workLog.notPermitted', 'a holder of write without the log read permission wrote an entry (through the gateway)');
    const written = await direct(w, ben, work_log_world_js_1.REPAIR, { recordId: order, body: 'Straight at the writer', categoryId: found }, (0, node_crypto_1.randomUUID)());
    strict_1.default.deepEqual(written, { refused: 'workLog.notPermitted' }, 'a holder of write without the log read permission wrote an entry');
    strict_1.default.equal((await w.entryRows()).length, before);
    await member.restore();
    // In another company only: a record of company A is out of reach.
    const other = await memberOfRole(w, ben, 'technician-company-b', [
        (0, work_log_world_js_1.WRITE_PERMISSION)(work_log_world_js_1.REPAIR),
        (0, work_log_world_js_1.ENTRIES_PERMISSION)(work_log_world_js_1.REPAIR),
        `${agent_world_js_1.NS}:permission.${work_log_world_js_1.REPAIR}_read`,
    ], w.companyB);
    const elsewhere = await direct(w, ben, work_log_world_js_1.REPAIR, { recordId: order, body: 'Wrong company', categoryId: found }, (0, node_crypto_1.randomUUID)());
    strict_1.default.deepEqual(elsewhere, { refused: 'workLog.notPermitted' }, 'a holder in another company wrote');
    await other.restore();
});
(0, node_test_1.default)('amendment 4: a same-key retry after the write permission is revoked is refused, not replayed', async () => {
    const { w, ben, tick } = await world();
    const minted = [
        (0, work_log_world_js_1.WRITE_PERMISSION)(work_log_world_js_1.REPAIR),
        (0, work_log_world_js_1.ENTRIES_PERMISSION)(work_log_world_js_1.REPAIR),
        `${agent_world_js_1.NS}:permission.${work_log_world_js_1.REPAIR}_read`,
    ];
    const member = await memberOfRole(w, ben, 'technician-then-revoked', minted);
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-REVOKED');
    await tick();
    const key = (0, node_crypto_1.randomUUID)();
    const input = { recordId: order, body: 'Retry me', categoryId: found };
    const opened = await direct(w, ben, work_log_world_js_1.REPAIR, input, key);
    strict_1.default.equal(typeof opened.entryId, 'string');
    const replayed = await direct(w, ben, work_log_world_js_1.REPAIR, input, key);
    strict_1.default.equal(replayed.entryId, opened.entryId);
    await w.admin.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp()
      WHERE (tenant_id,environment_id,role_id,permission_id)=($1,$2,$3,$4) AND revoked_at IS NULL`, [w.tenant, w.environment, member.role, (0, work_log_world_js_1.WRITE_PERMISSION)(work_log_world_js_1.REPAIR)]);
    const after = await direct(w, ben, work_log_world_js_1.REPAIR, input, key);
    await member.restore();
    strict_1.default.deepEqual(after, { refused: 'workLog.notPermitted' }, 'a same-key retry after revocation was replayed');
});
(0, node_test_1.default)('W24: the channel the entry was written through is stored; any channel but the person’s screen and the assistant refuses', async () => {
    const { w, ana, tick } = await world();
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-W24');
    await tick();
    const via = async (channel) => direct(w, ana, work_log_world_js_1.REPAIR, { recordId: order, body: `Via ${channel}`, categoryId: found }, (0, node_crypto_1.randomUUID)(), { channel });
    strict_1.default.equal((await via('UI')).channel, 'person');
    strict_1.default.equal((await via('AGENT')).channel, 'assistant');
    strict_1.default.deepEqual(await via('API'), { refused: 'workLog.channelRefused' }, 'an API call was stored as typed by the person');
    strict_1.default.deepEqual(await via('IMPORT'), { refused: 'workLog.channelRefused' });
});
(0, node_test_1.default)('W6b: a caller scoped to two companies reads the record’s own company, not the first', async () => {
    const { w, ben, tick } = await world();
    await (0, work_log_world_js_1.memberships)(w, ben, [agent_world_js_1.COMPANY, w.companyB]);
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-B-4', w.companyB);
    await tick();
    const added = await w.add(ben, work_log_world_js_1.REPAIR, order, {
        body: 'Second company',
        categoryId: found,
    });
    const rows = await w.asRuntime(ben.actor, async (client, view) => (await client.query('SELECT platform.work_log_for_record($1,$2,$3,$4,$5) AS entries', [
        view.release.releaseId,
        (0, work_log_world_js_1.ENTRIES_PERMISSION)(work_log_world_js_1.REPAIR),
        `${agent_world_js_1.NS}:entity.${work_log_world_js_1.REPAIR}`,
        order,
        [agent_world_js_1.COMPANY, w.companyB],
    ])).rows[0].entries);
    strict_1.default.deepEqual(rows.map((row) => row.entryId), [added.entryId]);
    await (0, work_log_world_js_1.memberships)(w, ben, [null]);
});
(0, node_test_1.default)('W29: text is plain text; control and bidirectional characters refuse, CRLF and tab are kept', async () => {
    const { w, ana, tick } = await world();
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-W29');
    await tick();
    for (const body of [
        'x\u202eWithdrawn by Ben',
        'bell\u0007',
        'iso\u2066late',
        '   ',
        '\n\n',
        ' \t \r\n ',
    ])
        strict_1.default.equal(await (0, work_log_world_js_1.outcome)(w.add(ana, work_log_world_js_1.REPAIR, order, { body, categoryId: found })), 'workLog.textInvalid', `text ${JSON.stringify(body)} was accepted`);
    strict_1.default.equal(await (0, work_log_world_js_1.outcome)(w.add(ana, work_log_world_js_1.REPAIR, order, { body: 'a'.repeat(4001), categoryId: found })), 'workLog.textTooLong');
    const listed = await w.add(ana, work_log_world_js_1.REPAIR, order, {
        body: '1\tSeal kit\r\n2\tRod\rdone <img src=x onerror=1>',
        categoryId: found,
    });
    const stored = (await w.entryRows()).find((r) => r.entry_id === listed.entryId);
    strict_1.default.equal(stored.body, '1\tSeal kit\n2\tRod\ndone <img src=x onerror=1>');
});
(0, node_test_1.default)('W25: no declared calendar refuses; an old entry keeps the zone it was written in', async () => {
    const { w, ana, tick } = await world();
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-W25');
    await tick();
    const written = await w.add(ana, work_log_world_js_1.REPAIR, order, {
        body: 'Dated',
        categoryId: found,
    });
    const before = (await w.entries(ana.actor, work_log_world_js_1.REPAIR, order)).find((r) => r.entryId === written.entryId);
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
    await tick();
    const count = (await w.entryRows()).length;
    strict_1.default.equal(await (0, work_log_world_js_1.outcome)(w.add(ana, work_log_world_js_1.REPAIR, order, { body: 'No calendar', categoryId: found })), 'workLog.calendarMissing', 'an entry was dated without a calendar');
    strict_1.default.equal((await w.entryRows()).length, count);
    const after = (await w.entries(ana.actor, work_log_world_js_1.REPAIR, order)).find((r) => r.entryId === written.entryId);
    strict_1.default.equal(after.whenText, before.whenText, 'an old entry changed its zone with the calendar');
    strict_1.default.equal(after.zone, before.zone);
});
(0, node_test_1.default)('W15: a pinned release with no rules on the binding (written past the compiler) writes nothing', async () => {
    const { w, ana, tick } = await world();
    const order = await w.record(work_log_world_js_1.REPAIR, 'RO-W15');
    await tick();
    const client = await w.admin.connect();
    try {
        await client.query('SET session_replication_role = replica');
        const blobs = await client.query(`SELECT 1 FROM platform.release_artifact_blobs
        WHERE artifact_kind='projectionChunk' AND convert_from(canonical_bytes,'UTF8') LIKE '%worklog.entry/v1%'`);
        strict_1.default.ok(blobs.rows.length >= 1, 'the fixture found no work-log operations to strip');
        const changed = await client.query(`UPDATE platform.release_artifact_blobs b SET canonical_bytes=convert_to(stripped.text,'UTF8'),
              byte_length=octet_length(convert_to(stripped.text,'UTF8'))
         FROM (SELECT canonical_bytes AS old, (SELECT jsonb_set(j,'{operations}',
                 (SELECT jsonb_agg(CASE WHEN o ? 'workLog' THEN jsonb_set(o,'{workLog}',(o->'workLog') - 'rules') ELSE o END)
                    FROM jsonb_array_elements(j->'operations') o))::text
               FROM (SELECT convert_from(canonical_bytes,'UTF8')::jsonb AS j) q) AS text
                 FROM platform.release_artifact_blobs
                WHERE artifact_kind='projectionChunk' AND convert_from(canonical_bytes,'UTF8') LIKE '%worklog.entry/v1%') stripped
        WHERE b.artifact_kind='projectionChunk' AND b.canonical_bytes=stripped.old`);
        strict_1.default.ok((changed.rowCount ?? 0) >= 1, 'no rules were removed');
    }
    finally {
        await client.query('RESET session_replication_role');
        client.release();
    }
    const refused = await direct(w, ana, work_log_world_js_1.REPAIR, { recordId: order, body: 'No rules', categoryId: found }, (0, node_crypto_1.randomUUID)());
    strict_1.default.deepEqual(refused, { refused: 'workLog.rulesUndeclared' }, 'a release with no rules took an entry');
});
