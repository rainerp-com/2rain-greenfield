// postgres-suite: postgres-289 (estimate 145 s)
/**
 * WORK-LOG slice 1 (docs/design-notes/WORK-LOG.md §12, §13; confirming read
 * amendments 2-5, 8, 10, 11). One world for the file; every test is
 * self-contained on it (its own record), and the destructive fixtures (no
 * calendar, no rules) run last.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY, NS } from '../agent/agent-world.js';
import {
  DELIVERY,
  ENTRIES_PERMISSION,
  memberships,
  op,
  outcome,
  REPAIR,
  WRITE_PERMISSION,
  workLogWorld,
  type WorkLogWorld,
} from '../helpers/work-log-world.js';

const T = (hhmmss: string, day = '2031-03-04') => `${day}T${hhmmss}Z`;
const found = `${NS}:category.${REPAIR}_found`;
const did = `${NS}:category.${REPAIR}_did`;

async function waitForLockWaiters(w: WorkLogWorld, count: number) {
  for (let i = 0; i < 400; i += 1) {
    const { rows } = await w.admin.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname=current_database() AND wait_event_type='Lock'`,
    );
    if (rows[0]!.n >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('the two writers never met at the held point');
}

/** Holds the injected clock shut until released: writers pause inside worklog_now(). */
async function holdClock(w: WorkLogWorld) {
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
async function memberOfRole(
  w: WorkLogWorld,
  who: WorkLogWorld['ben'],
  roleKey: string,
  minted: readonly string[],
  company: string = COMPANY,
) {
  const role = randomUUID();
  await w.admin.query(
    `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)`,
    [w.tenant, w.environment, role, roleKey],
  );
  await w.admin.query(
    `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT g.tenant_id,g.environment_id,$3,g.permission_id,g.resource_id
         FROM platform.current_policy_permission_grants g
         JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$4) AND m.revoked_at IS NULL AND g.revoked_at IS NULL
          AND (g.permission_id NOT LIKE 'northstar.app:permission.custom\\_%' OR g.permission_id = ANY($5))`,
    [w.tenant, w.environment, role, who.principal, minted],
  );
  await w.admin.query(
    `UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
    [w.tenant, w.environment, who.principal],
  );
  await w.admin.query(
    `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`,
    [w.tenant, w.environment, who.principal, role, company],
  );
  return {
    role,
    restore: async () => {
      await w.admin.query(
        `UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
            WHERE (tenant_id,environment_id,principal_id,role_id)=($1,$2,$3,$4) AND revoked_at IS NULL`,
        [w.tenant, w.environment, who.principal, role],
      );
      await memberships(w, who, [null]);
    },
  };
}

/** The writer called directly as the serving runtime, past the gateway. */
async function direct(
  w: WorkLogWorld,
  who: WorkLogWorld['ana'],
  local: string,
  input: Record<string, unknown>,
  key: string,
  actor: { channel?: string; kind?: string } = {},
) {
  return w.asRuntimeWrite(who.actor, async (client, view) => {
    const { rows: epoch } = await client.query<{ epoch: string }>(
      'SELECT platform.lock_current_policy_epoch($1,$2) AS epoch',
      [w.tenant, w.environment],
    );
    return (
      await client.query<{ result: Record<string, unknown> }>(
        'SELECT platform.worklog_apply($1,$2,$3,$4,$5,$6) AS result',
        [
          view.release.releaseId,
          view.pointer.fence,
          `${NS}:operation.${op(local)}`,
          key,
          input,
          {
            executionPrincipal: {
              principalId: view.principalId,
              kind: actor.kind ?? 'HUMAN',
            },
            requestId: view.requestId,
            channel: actor.channel ?? 'UI',
            policyVersion: `northstar.current-policy/${epoch[0]!.epoch}`,
          },
        ],
      )
    ).rows[0]!.result;
  });
}

let shared:
  | Promise<{
      w: WorkLogWorld;
      ana: WorkLogWorld['ana'];
      ben: WorkLogWorld['ben'];
      tick: (minutes?: number) => Promise<string>;
    }>
  | undefined;
function world() {
  shared ??= (async () => {
    const w = await workLogWorld('work-log');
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

test('add: the server stamps who and when, the company is the record’s, and the log reads newest first', async () => {
  const { w, ana, tick } = await world();
  const order = await w.record(REPAIR, 'RO-1042');
  const at = await tick();
  const added = await w.add(ana, REPAIR, order, {
    categoryId: found,
    body: 'Main boom cylinder seal leaking, rod scored about 4 mm.',
  });
  assert.equal(added.authorName, 'Ana Ruiz');
  assert.equal(added.categoryLabel, 'Found');
  assert.equal(added.entryNo, 1);
  assert.equal(added.channel, 'person');
  assert.equal(new Date(String(added.recordedAt)).toISOString(), at);
  await tick();
  await w.add(ana, REPAIR, order, {
    categoryId: did,
    body: 'Removed cylinder.',
  });
  const rows = await w.entries(ana.actor, REPAIR, order);
  assert.deepEqual(
    rows.map((row) => row.entryNo),
    [2, 1],
  );
  assert.equal(rows[1]!.categoryLabel, 'Found');
  assert.match(
    String(rows[1]!.whenText),
    /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}, \d\d:\d\d$/u,
  );
  const stored = (await w.entryRows()).find(
    (r) => r.entry_id === added.entryId,
  )!;
  assert.equal(stored.company_id, COMPANY);
  assert.equal(stored.author_principal_id, ana.principal);
  assert.equal(stored.worker_record_id, ana.worker);
});

test('W1: the author and the time are the server’s; any other key refuses', async () => {
  const { w, ana, ben, tick } = await world();
  const order = await w.record(REPAIR, 'RO-W1');
  await tick();
  for (const extra of [
    { recordedAt: T('05:00:00') },
    { authorPrincipalId: ben.principal },
    { photoLinkIds: [] },
  ])
    assert.equal(
      await outcome(
        w.add(ana, REPAIR, order, { body: 'x', categoryId: found, ...extra }),
      ),
      'workLog.inputRefused',
      `a client-stated ${Object.keys(extra)[0]} was not refused`,
    );
  const at = await tick();
  const added = await w.add(ana, REPAIR, order, {
    body: 'Seal kit ordered',
    categoryId: did,
  });
  assert.equal(new Date(String(added.recordedAt)).toISOString(), at);
  const stored = (await w.entryRows()).find(
    (r) => r.entry_id === added.entryId,
  )!;
  assert.equal(stored.author_principal_id, ana.principal);
});

test('W2: entries are append-only, even for the table owner', async () => {
  const { w, ana, tick } = await world();
  const order = await w.record(REPAIR, 'RO-W2');
  await tick();
  await w.add(ana, REPAIR, order, { body: 'First', categoryId: found });
  await assert.rejects(
    w.admin.query(
      `UPDATE platform.work_log_entries SET body='rewritten' WHERE tenant_id=$1`,
      [w.tenant],
    ),
    /workLog\.historyImmutable/u,
    'the table owner rewrote an entry',
  );
  await assert.rejects(
    w.admin.query('DELETE FROM platform.work_log_entries WHERE tenant_id=$1', [
      w.tenant,
    ]),
    /workLog\.historyImmutable/u,
  );
});

test('W6: a reader in company A never reads company B entries', async () => {
  const { w, ana, ben, tick } = await world();
  await memberships(w, ben, [COMPANY, w.companyB]);
  const order = await w.record(REPAIR, 'RO-B-1', w.companyB);
  await tick();
  const added = await w.add(ben, REPAIR, order, {
    body: 'Company B story',
    categoryId: found,
  });
  // Ana holds the log read permission in company A. Ask for B's record under A.
  const rows = await w.asRuntime(
    ana.actor,
    async (client, view) =>
      (
        await client.query<{ entries: Record<string, unknown>[] }>(
          'SELECT platform.work_log_for_record($1,$2,$3,$4,$5) AS entries',
          [
            view.release.releaseId,
            ENTRIES_PERMISSION(REPAIR),
            `${NS}:entity.${REPAIR}`,
            order,
            [COMPANY],
          ],
        )
      ).rows[0]!.entries,
  );
  assert.equal(
    rows.some((row) => row.entryId === added.entryId),
    false,
    'a company A reader saw company B entries',
  );
  await memberships(w, ben, [null]);
});

test('W7: the worker on an entry is the one linked at write, after a relink', async () => {
  const { w, ana, ben, tick } = await world();
  const order = await w.record(REPAIR, 'RO-W7');
  const first = ben.worker;
  await tick();
  const added = await w.add(ben, REPAIR, order, {
    body: 'Linked at write',
    categoryId: did,
  });
  // Ben is unlinked: his log row must still show the worker he wrote as.
  await w.admin.query(
    `UPDATE platform.staff_record_links SET unlinked_at=clock_timestamp(), unlinked_by=$4
      WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND unlinked_at IS NULL`,
    [w.tenant, w.environment, ben.principal, ana.principal],
  );
  const rows = await w.entries(ana.actor, REPAIR, order);
  assert.equal(
    rows.find((row) => row.entryId === added.entryId)!.workerLinked,
    true,
    'an unlink rewrote the worker on an old entry',
  );
  const second = await w.link(ben);
  assert.notEqual(first, second);
  const stored = (await w.entryRows()).find(
    (r) => r.entry_id === added.entryId,
  )!;
  assert.equal(
    stored.worker_record_id,
    first,
    'a relink rewrote the worker on an old entry',
  );
});

test('W8: a block for linked workers writes nothing for an unlinked person', async () => {
  const { w, ben, tick } = await world();
  const delivery = await w.record(DELIVERY, 'DEL-W8');
  await w.admin.query(
    `UPDATE platform.staff_record_links SET unlinked_at=clock_timestamp(), unlinked_by=$4
      WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND unlinked_at IS NULL`,
    [w.tenant, w.environment, ben.principal, ben.principal],
  );
  await tick();
  const before = (await w.entryRows()).length;
  assert.equal(
    await outcome(w.add(ben, DELIVERY, delivery, { body: 'Left at the gate' })),
    'worker.notLinked',
    'an unlinked person wrote to a linked-workers log',
  );
  assert.equal((await w.entryRows()).length, before);
  await w.link(ben);
  const written = await w.add(ben, DELIVERY, delivery, {
    body: 'Left at the gate',
  });
  assert.equal(written.categoryLabel, null);
});

test('categories: required, declared, and the label is copied as written', async () => {
  const { w, ana, tick } = await world();
  const order = await w.record(REPAIR, 'RO-CAT');
  const delivery = await w.record(DELIVERY, 'DEL-CAT');
  await tick();
  assert.equal(
    await outcome(w.add(ana, REPAIR, order, { body: 'No kind' })),
    'workLog.categoryRequired',
  );
  assert.equal(
    await outcome(
      w.add(ana, REPAIR, order, {
        body: 'Odd kind',
        categoryId: `${NS}:category.nope`,
      }),
    ),
    'workLog.categoryUnknown',
  );
  assert.equal(
    await outcome(
      w.add(ana, DELIVERY, delivery, { body: 'A kind', categoryId: found }),
    ),
    'workLog.categoryUnknown',
    'a block without kinds took a kind',
  );
});

test('W10: nothing reaches the customer role, and the trust rows and receipts carry no entry text', async () => {
  const { w, ana, tick } = await world();
  const order = await w.record(REPAIR, 'RO-W10');
  await tick();
  const secret = 'hydraulic seal ZZ-4417 customer owes';
  const added = await w.add(ana, REPAIR, order, {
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
      const { rows } = await w.admin.query<{ ok: boolean }>(
        `SELECT has_table_privilege($1,$2,'SELECT') OR has_table_privilege($1,$2,'INSERT') AS ok`,
        [role, `platform.${table}`],
      );
      assert.equal(rows[0]!.ok, false, `${role} holds a privilege on ${table}`);
    }
    for (const fn of [
      'platform.work_log_for_record(uuid,text,text,uuid,uuid[])',
      'platform.worklog_apply(uuid,bigint,text,uuid,jsonb,jsonb)',
    ]) {
      const { rows } = await w.admin.query<{ ok: boolean }>(
        `SELECT has_function_privilege($1,$2,'EXECUTE') AS ok`,
        [role, fn],
      );
      assert.equal(rows[0]!.ok, false, `${role} may execute ${fn}`);
    }
  }
  const stored = (await w.entryRows()).find(
    (r) => r.entry_id === added.entryId,
  )!;
  const { rows } = await w.admin.query<{ text: string }>(
    `SELECT concat_ws(' ',
        (SELECT string_agg(payload::text,' ') FROM platform.trust_domain_events WHERE invocation_id=$1),
        (SELECT string_agg(changes::text,' ') FROM platform.trust_business_change_documents WHERE invocation_id=$1),
        (SELECT string_agg(result::text||input_digest,' ') FROM platform.work_log_receipts WHERE receipt_id=$1),
        (SELECT string_agg(mutation_result::text,' ') FROM platform.semantic_operation_receipts WHERE invocation_id=$1)) AS text`,
    [stored.invocation_id],
  );
  assert.ok(rows[0]!.text.length > 100, 'no trust rows were found');
  assert.equal(
    rows[0]!.text.includes('ZZ-4417'),
    false,
    'the entry text was copied into a trust row or a receipt',
  );
});

test('W12: a replay returns the first entry; a key never crosses to another person or input', async () => {
  const { w, ana, ben, tick } = await world();
  const order = await w.record(REPAIR, 'RO-W12');
  await tick();
  const key = randomUUID();
  const first = await w.add(
    ana,
    REPAIR,
    order,
    { body: 'Once', categoryId: found },
    key,
  );
  const replay = await w.add(
    ana,
    REPAIR,
    order,
    { body: 'Once', categoryId: found },
    key,
  );
  assert.equal(replay.entryId, first.entryId);
  assert.equal(replay.recordedAt, first.recordedAt);
  // Ben replays Ana's key straight at the writer.
  const crossed = await direct(
    w,
    ben,
    REPAIR,
    { recordId: order, body: 'Once', categoryId: found },
    key,
  );
  assert.deepEqual(
    crossed,
    { refused: 'workLog.requestKeyConflict' },
    "a replay by another person returned the first person's result",
  );
  const changed = await direct(
    w,
    ana,
    REPAIR,
    { recordId: order, body: 'Twice', categoryId: found },
    key,
  );
  assert.deepEqual(changed, { refused: 'workLog.requestKeyConflict' });
  assert.equal(
    (await w.entryRows()).filter((r) => r.record_id === order).length,
    1,
  );
});

test('W28: a double tap returns one entry and one result, never a raw key error', async () => {
  const { w, ana, tick } = await world();
  const order = await w.record(REPAIR, 'RO-W28');
  await tick();
  const key = randomUUID();
  const release = await holdClock(w);
  const first = w.add(
    ana,
    REPAIR,
    order,
    { body: 'Double tap', categoryId: found },
    key,
  );
  const second = w.add(
    ana,
    REPAIR,
    order,
    { body: 'Double tap', categoryId: found },
    key,
  );
  await waitForLockWaiters(w, 2);
  await release();
  const settled = await Promise.allSettled([first, second]);
  assert.equal(
    settled.every((s) => s.status === 'fulfilled'),
    true,
    `a double tap returned a raw error: ${JSON.stringify(settled.filter((s) => s.status === 'rejected'))}`,
  );
  const [a, b] = settled.map(
    (s) => (s as PromiseFulfilledResult<Record<string, unknown>>).value,
  );
  assert.equal(
    a!.entryId,
    b!.entryId,
    'a double tap answered something other than the first entry',
  );
  assert.equal(
    (await w.entryRows()).filter((r) => r.record_id === order).length,
    1,
  );
});

test('W13: an archived record refuses new entries', async () => {
  const { w, ana, tick } = await world();
  const order = await w.record(REPAIR, 'RO-ARCH');
  await tick();
  await w.add(ana, REPAIR, order, { body: 'Before', categoryId: found });
  const current = await w.world.read(REPAIR, order);
  const archived = await w.invoke(ana.actor, `${REPAIR}_archive`, {
    recordId: order,
    expectedRevision: current.revision,
  });
  assert.equal(archived.outcome, 'succeeded');
  assert.equal(
    await outcome(
      w.add(ana, REPAIR, order, { body: 'After', categoryId: found }),
    ),
    'workLog.recordArchived',
    'an archived record took an entry',
  );
});

test('W14: the stored time is the raw server instant and the order is the entry number', async () => {
  const { w, ana, tick } = await world();
  const order = await w.record(REPAIR, 'RO-W14');
  const later = await tick(30);
  const one = await w.add(ana, REPAIR, order, {
    body: 'Seven',
    categoryId: found,
  });
  // The host clock steps back two seconds: #2 shows an earlier time and still sorts after.
  const back = new Date(Date.parse(later) - 2000).toISOString();
  await w.clock(back);
  const two = await w.add(ana, REPAIR, order, {
    body: 'Eight',
    categoryId: did,
  });
  assert.equal(new Date(String(one.recordedAt)).toISOString(), later);
  assert.equal(
    new Date(String(two.recordedAt)).toISOString(),
    back,
    'the stored time was floored to an earlier entry’s instant',
  );
  const rows = await w.entries(ana.actor, REPAIR, order);
  assert.deepEqual(
    rows.map((row) => row.entryNo),
    [2, 1],
    'the log was ordered by time, not by entry number',
  );
});

test('W17: only a person writes', async () => {
  const { w, ben, tick } = await world();
  const order = await w.record(REPAIR, 'RO-W17');
  await tick();
  const refused = await direct(
    w,
    ben,
    REPAIR,
    { recordId: order, body: 'From a workflow', categoryId: found },
    randomUUID(),
    { kind: 'AUTOMATION' },
  );
  assert.deepEqual(
    refused,
    { refused: 'workLog.humanOnly' },
    'an automation wrote an entry',
  );
});

test('W20: the entry’s company is the record’s, for a person in two companies', async () => {
  const { w, ben, tick } = await world();
  await memberships(w, ben, [COMPANY, w.companyB]);
  const order = await w.record(REPAIR, 'RO-B-3', w.companyB);
  await tick();
  const added = await w.add(ben, REPAIR, order, {
    body: 'B side',
    categoryId: found,
  });
  const stored = (await w.entryRows()).find(
    (r) => r.entry_id === added.entryId,
  )!;
  assert.equal(
    stored.company_id,
    w.companyB,
    'the entry took its company from the person',
  );
  await memberships(w, ben, [null]);
});

test('W21: write and read are enforced in SQL, in the record’s company', async () => {
  const { w, ben, tick } = await world();
  await tick();
  // Write without the log's read permission: the gateway and the writer both refuse.
  const member = await memberOfRole(w, ben, 'technician-no-log-read', [
    WRITE_PERMISSION(REPAIR),
    `${NS}:permission.${REPAIR}_read`,
  ]);
  const order = await w.record(REPAIR, 'RO-W21');
  const before = (await w.entryRows()).length;
  assert.equal(
    await outcome(
      w.add(ben, REPAIR, order, {
        body: 'Through the gateway',
        categoryId: found,
      }),
    ),
    'workLog.notPermitted',
    'a holder of write without the log read permission wrote an entry (through the gateway)',
  );
  const written = await direct(
    w,
    ben,
    REPAIR,
    { recordId: order, body: 'Straight at the writer', categoryId: found },
    randomUUID(),
  );
  assert.deepEqual(
    written,
    { refused: 'workLog.notPermitted' },
    'a holder of write without the log read permission wrote an entry',
  );
  assert.equal((await w.entryRows()).length, before);
  await member.restore();
  // In another company only: a record of company A is out of reach.
  const other = await memberOfRole(
    w,
    ben,
    'technician-company-b',
    [
      WRITE_PERMISSION(REPAIR),
      ENTRIES_PERMISSION(REPAIR),
      `${NS}:permission.${REPAIR}_read`,
    ],
    w.companyB,
  );
  const elsewhere = await direct(
    w,
    ben,
    REPAIR,
    { recordId: order, body: 'Wrong company', categoryId: found },
    randomUUID(),
  );
  assert.deepEqual(
    elsewhere,
    { refused: 'workLog.notPermitted' },
    'a holder in another company wrote',
  );
  await other.restore();
});

test('amendment 4: a same-key retry after the write permission is revoked is refused, not replayed', async () => {
  const { w, ben, tick } = await world();
  const minted = [
    WRITE_PERMISSION(REPAIR),
    ENTRIES_PERMISSION(REPAIR),
    `${NS}:permission.${REPAIR}_read`,
  ];
  const member = await memberOfRole(w, ben, 'technician-then-revoked', minted);
  const order = await w.record(REPAIR, 'RO-REVOKED');
  await tick();
  const key = randomUUID();
  const input = { recordId: order, body: 'Retry me', categoryId: found };
  const opened = await direct(w, ben, REPAIR, input, key);
  assert.equal(typeof opened.entryId, 'string');
  const replayed = await direct(w, ben, REPAIR, input, key);
  assert.equal(replayed.entryId, opened.entryId);
  await w.admin.query(
    `UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp()
      WHERE (tenant_id,environment_id,role_id,permission_id)=($1,$2,$3,$4) AND revoked_at IS NULL`,
    [w.tenant, w.environment, member.role, WRITE_PERMISSION(REPAIR)],
  );
  const after = await direct(w, ben, REPAIR, input, key);
  await member.restore();
  assert.deepEqual(
    after,
    { refused: 'workLog.notPermitted' },
    'a same-key retry after revocation was replayed',
  );
});

test('W24: the channel the entry was written through is stored; any channel but the person’s screen and the assistant refuses', async () => {
  const { w, ana, tick } = await world();
  const order = await w.record(REPAIR, 'RO-W24');
  await tick();
  const via = async (channel: string) =>
    direct(
      w,
      ana,
      REPAIR,
      { recordId: order, body: `Via ${channel}`, categoryId: found },
      randomUUID(),
      { channel },
    );
  assert.equal((await via('UI')).channel, 'person');
  assert.equal((await via('AGENT')).channel, 'assistant');
  assert.deepEqual(
    await via('API'),
    { refused: 'workLog.channelRefused' },
    'an API call was stored as typed by the person',
  );
  assert.deepEqual(await via('IMPORT'), { refused: 'workLog.channelRefused' });
});

test('W6b: a caller scoped to two companies reads the record’s own company, not the first', async () => {
  const { w, ben, tick } = await world();
  await memberships(w, ben, [COMPANY, w.companyB]);
  const order = await w.record(REPAIR, 'RO-B-4', w.companyB);
  await tick();
  const added = await w.add(ben, REPAIR, order, {
    body: 'Second company',
    categoryId: found,
  });
  const rows = await w.asRuntime(
    ben.actor,
    async (client, view) =>
      (
        await client.query<{ entries: Record<string, unknown>[] }>(
          'SELECT platform.work_log_for_record($1,$2,$3,$4,$5) AS entries',
          [
            view.release.releaseId,
            ENTRIES_PERMISSION(REPAIR),
            `${NS}:entity.${REPAIR}`,
            order,
            [COMPANY, w.companyB],
          ],
        )
      ).rows[0]!.entries,
  );
  assert.deepEqual(
    rows.map((row) => row.entryId),
    [added.entryId],
  );
  await memberships(w, ben, [null]);
});

test('W29: text is plain text; control and bidirectional characters refuse, CRLF and tab are kept', async () => {
  const { w, ana, tick } = await world();
  const order = await w.record(REPAIR, 'RO-W29');
  await tick();
  for (const body of [
    'x\u202eWithdrawn by Ben',
    'bell\u0007',
    'iso\u2066late',
    '   ',
    '\n\n',
    ' \t \r\n ',
  ])
    assert.equal(
      await outcome(w.add(ana, REPAIR, order, { body, categoryId: found })),
      'workLog.textInvalid',
      `text ${JSON.stringify(body)} was accepted`,
    );
  assert.equal(
    await outcome(
      w.add(ana, REPAIR, order, { body: 'a'.repeat(4001), categoryId: found }),
    ),
    'workLog.textTooLong',
  );
  const listed = await w.add(ana, REPAIR, order, {
    body: '1\tSeal kit\r\n2\tRod\rdone <img src=x onerror=1>',
    categoryId: found,
  });
  const stored = (await w.entryRows()).find(
    (r) => r.entry_id === listed.entryId,
  )!;
  assert.equal(stored.body, '1\tSeal kit\n2\tRod\ndone <img src=x onerror=1>');
});

test('W25: no declared calendar refuses; an old entry keeps the zone it was written in', async () => {
  const { w, ana, tick } = await world();
  const order = await w.record(REPAIR, 'RO-W25');
  await tick();
  const written = await w.add(ana, REPAIR, order, {
    body: 'Dated',
    categoryId: found,
  });
  const before = (await w.entries(ana.actor, REPAIR, order)).find(
    (r) => r.entryId === written.entryId,
  )!;
  const client = await w.admin.connect();
  try {
    await client.query('SET session_replication_role = replica');
    await client.query(
      'DELETE FROM platform.business_calendar_versions WHERE tenant_id=$1',
      [w.tenant],
    );
    await client.query(
      'DELETE FROM platform.business_calendars WHERE tenant_id=$1',
      [w.tenant],
    );
  } finally {
    await client.query('RESET session_replication_role');
    client.release();
  }
  await tick();
  const count = (await w.entryRows()).length;
  assert.equal(
    await outcome(
      w.add(ana, REPAIR, order, { body: 'No calendar', categoryId: found }),
    ),
    'workLog.calendarMissing',
    'an entry was dated without a calendar',
  );
  assert.equal((await w.entryRows()).length, count);
  const after = (await w.entries(ana.actor, REPAIR, order)).find(
    (r) => r.entryId === written.entryId,
  )!;
  assert.equal(
    after.whenText,
    before.whenText,
    'an old entry changed its zone with the calendar',
  );
  assert.equal(after.zone, before.zone);
});

test('W15: a pinned release with no rules on the binding (written past the compiler) writes nothing', async () => {
  const { w, ana, tick } = await world();
  const order = await w.record(REPAIR, 'RO-W15');
  await tick();
  const client = await w.admin.connect();
  try {
    await client.query('SET session_replication_role = replica');
    const blobs = await client.query(
      `SELECT 1 FROM platform.release_artifact_blobs
        WHERE artifact_kind='projectionChunk' AND convert_from(canonical_bytes,'UTF8') LIKE '%worklog.entry/v1%'`,
    );
    assert.ok(
      blobs.rows.length >= 1,
      'the fixture found no work-log operations to strip',
    );
    const changed = await client.query(
      `UPDATE platform.release_artifact_blobs b SET canonical_bytes=convert_to(stripped.text,'UTF8'),
              byte_length=octet_length(convert_to(stripped.text,'UTF8'))
         FROM (SELECT canonical_bytes AS old, (SELECT jsonb_set(j,'{operations}',
                 (SELECT jsonb_agg(CASE WHEN o ? 'workLog' THEN jsonb_set(o,'{workLog}',(o->'workLog') - 'rules') ELSE o END)
                    FROM jsonb_array_elements(j->'operations') o))::text
               FROM (SELECT convert_from(canonical_bytes,'UTF8')::jsonb AS j) q) AS text
                 FROM platform.release_artifact_blobs
                WHERE artifact_kind='projectionChunk' AND convert_from(canonical_bytes,'UTF8') LIKE '%worklog.entry/v1%') stripped
        WHERE b.artifact_kind='projectionChunk' AND b.canonical_bytes=stripped.old`,
    );
    assert.ok((changed.rowCount ?? 0) >= 1, 'no rules were removed');
  } finally {
    await client.query('RESET session_replication_role');
    client.release();
  }
  const refused = await direct(
    w,
    ana,
    REPAIR,
    { recordId: order, body: 'No rules', categoryId: found },
    randomUUID(),
  );
  assert.deepEqual(
    refused,
    { refused: 'workLog.rulesUndeclared' },
    'a release with no rules took an entry',
  );
});
