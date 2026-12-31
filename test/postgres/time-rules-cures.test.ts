// postgres-suite: postgres-684 (estimate 330 s)
/**
 * TIME-RULES-1 on PostgreSQL, through the pages: a picture that a person cannot
 * add, every approval that stands, and a rule that changes after a time ended.
 * The pictures here are really added, by the service a page adds them with.
 * "Glaze firings" and "Kiln loads" are record types no code names.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after } from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { documentDeadline } from '../../packages/runtime/src/document-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { wordsOf } from '../helpers/ask-boxes.js';
import { JOB, VISIT } from '../helpers/time-billing-fixture.js';
import { headers, outcome, type Person } from '../helpers/time-clock-world.js';
import {
  CORRECT,
  CORRECT_PERMISSION,
} from '../helpers/time-corrections-fixture.js';
import { named } from '../helpers/time-correctors.js';
import {
  FIRING,
  LOAD,
  PHOTO,
  POTTER,
  RESULT_OF,
  rulesRelease,
  SHEET,
} from '../helpers/time-rules-fixture.js';
import { rulesWorld, type RulesWorld } from '../helpers/time-rules-world.js';

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const HOUR = 3600;
const right = (local: string) => [CORRECT_PERMISSION(local), local] as const;
const said = { asks_1: 'Bowls', asks_2: RESULT_OF('even') };

async function opened() {
  const s: RulesWorld = await rulesWorld('time-rules-cures');
  const { w } = s;
  const database = {
    compiledApplication: rulesRelease(),
    databaseUrl: w.world.databaseUrl,
    tenantSlug: w.world.tenantSlug,
  };
  await w.admin.query(
    `ALTER DATABASE "${w.world.databaseName}" SET north_star.isolated_document_demo='on'`,
  );
  // A second process over the same release, which takes files.
  const files = await openComposedApplicationRuntime({
    ...database,
    documentDemoScanner: true,
  });
  /** A picture added on the page of a record, by this person. */
  const add = async (who: Person, recordId: string) => {
    const { linkId } = await files.entry.run(headers(who.actor), (view) => {
      const limit = documentDeadline();
      return files.documents!.upload(
        view,
        {
          surfaceId: `${NS}:surface.${FIRING}_detail`,
          recordId,
          companyId: COMPANY,
        },
        {
          retryKey: randomUUID(),
          fieldId: PHOTO,
          categoryId: null,
          fileName: 'kiln.png',
          contentType: 'image/png',
        },
        () => Promise.resolve(PIXEL),
        limit.signal,
        limit,
      );
    });
    // It was added by the clock of this test, as the time was.
    const client = await w.admin.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL session_replication_role='replica'");
      await client.query(
        'UPDATE platform.document_versions SET created_at=(SELECT instant FROM public.time_test_clock) WHERE tenant_id=$1 AND link_id=$2',
        [w.tenant, linkId],
      );
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  };
  return { s, w, files, add, database };
}
let shared: ReturnType<typeof opened> | undefined;
const shop = () => (shared ??= opened());
after(async () => {
  const world = await shared;
  await world?.files.close();
  await world?.s.stop();
});

test('who can add a picture is asked for it; a field that is full, no right to add files, and no file space hold nobody', async () => {
  const { s, w, add } = await shop();
  await w.settle();
  await w.clock('2025-03-04T13:30:00Z');
  const firing = await w.record(FIRING, 'Full kiln');
  await s.task(w.ben, FIRING, firing, 'clock_in');
  for (let at = 0; at < 4; at += 1) await add(w.ana, firing);
  await w.clock('2025-03-04T15:30:00Z');
  // One place is left, so the picture is asked for; Ben adds it and is done.
  const asked = await s.task(w.ben, FIRING, firing, 'clock_out', said);
  assert.match(
    asked.text,
    /add a picture to this record under “Kiln picture”/u,
  );
  await add(w.ben, firing);
  await s.task(w.ben, FIRING, firing, 'clock_out', said);
  const first = await s.one(FIRING, firing);
  assert.deepEqual([first.state, first.owed], ['closed', undefined]);
  assert.equal((first.said as Record<string, string>)[PHOTO], 'added');

  /** Clocks in and out with everything said but the picture. */
  const ends = async (cause: string, record: string, from: string) => {
    await w.clock(`${from}T13:30:00Z`);
    await s.task(w.ben, FIRING, record, 'clock_in');
    await w.clock(`${from}T14:30:00Z`);
    // What can be said is still asked for, and the picture is not named.
    const bare = await s.task(w.ben, FIRING, record, 'clock_out', {
      asks_2: RESULT_OF('even'),
    });
    assert.match(bare.text, /What came out/u);
    await s.task(w.ben, FIRING, record, 'clock_out', said);
    const last = (await w.entries('manager', FIRING, record)).at(-1)!;
    assert.deepEqual(
      [last.state, last.seconds, last.owed],
      ['closed', HOUR, [PHOTO]],
      `a clock was held: ${cause}`,
    );
    assert.match(
      (await s.page(w.ana, FIRING, record)).text,
      /To be filled in: Kiln picture|Kiln picture/u,
    );
  };
  // The writer names what is missing, and only what can be given.
  await assert.rejects(add(w.ben, firing), /full/u);
  await ends('the field is full', firing, '2025-03-05');

  const empty = await w.record(FIRING, 'No right to add');
  const grants = `platform.current_policy_permission_grants g
      SET revoked_at = CASE WHEN $4 THEN NULL ELSE statement_timestamp() END
     FROM platform.current_policy_memberships m
    WHERE (m.tenant_id,m.environment_id,m.role_id)=(g.tenant_id,g.environment_id,g.role_id)
      AND (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
      AND g.permission_id = '${NS}:permission.document_attach_${FIRING}'`;
  const mayAdd = (may: boolean) =>
    w.admin.query(`UPDATE ${grants}`, [
      w.tenant,
      w.environment,
      w.ben.principal,
      may,
    ]);
  assert.ok((await mayAdd(false)).rowCount, 'Ben had no such right');
  try {
    await assert.rejects(add(w.ben, empty));
    await ends('no right to add files', empty, '2025-03-06');
  } finally {
    await mayAdd(true);
  }

  // The file space: 100 MB for this company, all of it taken.
  const roomOf = (most: number | null) =>
    w.admin.query(
      `UPDATE platform.file_room SET most_bytes=$3::bigint, most_by=CASE WHEN $3::bigint IS NOT NULL THEN 'a test' END,
         most_since=CASE WHEN $3::bigint IS NOT NULL THEN now() END WHERE (tenant_id,environment_id)=($1,$2)`,
      [w.tenant, w.environment, most],
    );
  assert.equal((await roomOf(104857600)).rowCount, 1);
  const full = await w.record(FIRING, 'No file space');
  await w.admin.query(
    `INSERT INTO platform.document_blobs(tenant_id,environment_id,owner_scope,digest,content_type,bytes,unversioned_reserve)
       SELECT $1,$2,$3,encode(sha256(b),'hex'),'application/pdf',b,true
         FROM (SELECT decode(repeat(lpad(to_hex(n),2,'0'),20971520),'hex') AS b FROM generate_series(1,5) n) x`,
    [w.tenant, w.environment, COMPANY],
  );
  try {
    await assert.rejects(add(w.ben, full), /room for files is full/u);
    await ends('the file space is full', full, '2025-03-07');
  } finally {
    await roomOf(null);
    await w.admin.query(
      "UPDATE platform.document_blobs SET unversioned_reserve=false WHERE tenant_id=$1 AND content_type='application/pdf'",
      [w.tenant],
    );
  }
});

test('a field for papers alone holds nobody, and neither does a record that is somebody else’s for this person', async () => {
  const { s, w } = await shop();
  await w.settle();
  const job = await s.job('With a sheet');
  await s.clocked(w.ben, JOB, job, '2025-03-10T14:00:00Z', 60);
  assert.deepEqual((await s.one(JOB, job)).owed, [SHEET]);
  const load = await w.record(LOAD, 'Of somebody else');
  await s.clocked(w.ben, LOAD, load, '2025-03-10T16:00:00Z', 60);
  const answers = async () => {
    const client = await w.admin.connect();
    try {
      await client.query('BEGIN');
      for (const [key, value] of [
        ['tenant_id', w.tenant],
        ['environment_id', w.environment],
        ['principal_id', w.ben.principal],
      ])
        await client.query('SELECT set_config($1,$2,true)', [
          `north_star.${key!}`,
          value,
        ]);
      const { rows } = await client.query<{ can: boolean }>(
        `SELECT north_star_internal.time_can_answer($1,$2,$3,o.value,h,
                north_star_internal.booking_projection($1,$2,p.release_id,'storageTargetPayload')) AS can
             FROM platform.active_release_pointers p
             CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.booking_projection($1,$2,p.release_id,'operationCatalogPayload')->'operations') o
             JOIN platform.time_entry_heads h ON h.record_id=$4
            WHERE p.tenant_id=$1 AND o.value->>'operationId'='${NS}:operation.${LOAD}_clock_out'`,
        [w.tenant, w.environment, w.ben.principal, load],
      );
      return rows[0]!.can;
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  };
  assert.equal(await answers(), true);
  await s.role(w.ben, POTTER);
  try {
    assert.equal(await answers(), false);
  } finally {
    await s.role(w.ben, null);
  }
});

test('every approval that stands is offered by its period and taken back, however many were made since', async () => {
  const { s, w } = await shop();
  const drop = await named(w, w.ana, [right(VISIT)]);
  await w.settle();
  const visit = await s.visit('First week of many', '64');
  await s.clocked(w.ben, VISIT, visit, '2025-04-01T14:00:00Z', 120);
  await w.clock('2025-04-08T15:00:00Z');
  const typed = { period: '2025-03-31', 'people.0.person': w.ben.principal };
  const yes = await s.button(w.ana, 'approveHours', VISIT, 'list', typed);
  assert.equal((await yes.yes()).status, 200);
  // Since then: 230 people in the same week, 210 of them in later weeks too,
  // and 260 approvals of the first week that were taken back.
  const client = await w.admin.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL session_replication_role='replica'");
    await client.query(
      `CREATE TEMP TABLE others ON COMMIT DROP AS SELECT gen_random_uuid() AS id, n FROM generate_series(1,230) n`,
    );
    await client.query(
      `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
         SELECT $1,$2,id,sha256(id::text::bytea),'Person '||lpad(n::text,3,'0'),'attended','active' FROM others`,
      [w.tenant, w.environment],
    );
    const rows = (from: string, where: string, times = 1) =>
      client.query(
        `INSERT INTO platform.time_approvals
           SELECT a.tenant_id,a.environment_id,gen_random_uuid(),a.block_id,a.entity_id,a.company_id,o.id,$2::date,$2::date+6,1,3600,
                  a.approved_by,a.approved_at+interval '1 day',gen_random_uuid(),a.invocation_id
             FROM platform.time_approvals a, others o, generate_series(1,$3::int) again
            WHERE a.principal_id=$1 AND a.from_day='2025-03-31' AND ${where} RETURNING approval_id`,
        [w.ben.principal, from, times],
      );
    const taken = await rows('2025-03-31', 'o.n<=130', 2);
    await client.query(
      `INSERT INTO platform.time_approvals_back
         SELECT tenant_id,environment_id,approval_id,approved_by,approved_at,'Read again',gen_random_uuid(),invocation_id
           FROM platform.time_approvals WHERE approval_id=ANY($1)`,
      [taken.rows.map((one: { approval_id: string }) => one.approval_id)],
    );
    await rows('2025-03-31', 'o.n<=230');
    for (const from of ['2025-04-07', '2025-04-14'])
      await rows(from, 'o.n<=210');
    await client.query('COMMIT');
  } finally {
    client.release();
  }
  const { rows } = await w.admin.query<{ approval_id: string }>(
    'SELECT approval_id FROM platform.time_approvals WHERE tenant_id=$1 AND principal_id=$2',
    [w.tenant, w.ben.principal],
  );
  const approval = rows[0]!.approval_id;
  const open = await s.button(w.ana, 'takeHoursBack', VISIT, 'list', {});
  for (const week of ['2025-04-14', '2025-04-07', '2025-03-31'])
    assert.match(open.asked.html, new RegExp(`value="${week}/`, 'u'));
  // Of the old week every one is there, the oldest too.
  const old = '2025-03-31/2025-04-06';
  const listed = await s.button(w.ana, 'takeHoursBack', VISIT, 'list', {
    period: old,
  });
  assert.equal(
    wordsOf(listed.review.html, 'approval').length,
    231,
    'an approval that stands was cut from the list',
  );
  // Who is approved is not shown as open among many others.
  const again = await s.button(w.ana, 'approveHours', VISIT, 'list', typed);
  assert.match(again.review.text, /Ben Okafor 1 2\.00 h Approved/u);
  assert.match(
    again.review.text,
    /The hours of Ben Okafor are approved for this period already\./u,
  );
  assert.match(
    again.review.text,
    /Of the 260 approvals of this period that were taken back, the last 200 are shown\./u,
  );
  const back = await s.button(w.ana, 'takeHoursBack', VISIT, 'list', {
    period: old,
    approval,
    reason: 'The Tuesday was too long',
  });
  assert.match(back.review.text, /Ben Okafor/u);
  assert.equal((await back.yes()).status, 200);
  assert.equal((await s.one(VISIT, visit)).approved, undefined);
  await drop();
});

test('who sees only their own records approves and takes back no hours past the page either', async () => {
  const { s, w } = await shop();
  const drop = await named(w, w.ben, [right(LOAD)]);
  await w.settle();
  // A load that IS Ben's, so nothing but the hours of others is in question.
  const load = await s.made(
    LOAD,
    { name: 'His own' },
    { potter: w.ben.worker },
  );
  await s.clocked(w.ana, LOAD, load, '2025-04-22T14:00:00Z', 120);
  await w.clock('2025-04-29T15:00:00Z');
  const approve = () =>
    outcome(
      w.invoke(w.ben.actor, CORRECT(LOAD), {
        recordId: load,
        arguments: {
          act: 'approve',
          from: '2025-04-21',
          to: '2025-04-27',
          people: [
            { principalId: w.ana.principal, entries: 1, seconds: 2 * HOUR },
          ],
        },
      }),
    );
  const read = () =>
    outcome(
      w.asRuntime(w.ben.actor, (client, view) =>
        client.query('SELECT platform.time_periods($1,$2,$3,$4,$5)', [
          view.release.releaseId,
          `${NS}:entity.${LOAD}`,
          COMPANY,
          '2025-04-21',
          '2025-04-27',
        ]),
      ),
    );
  await s.role(w.ben, POTTER);
  try {
    assert.equal(
      await approve(),
      'timeClock.notYourHours',
      'hours of others were approved by who sees only their own records',
    );
    assert.equal(await read(), 'timeClock.readRefused');
  } finally {
    await s.role(w.ben, null);
  }
  assert.equal(await read(), 'succeeded');
  assert.equal(await approve(), 'succeeded');
  const { rows } = await w.admin.query<{ approval_id: string }>(
    'SELECT approval_id FROM platform.time_approvals WHERE tenant_id=$1 AND entity_id=$2',
    [w.tenant, `${NS}:entity.${LOAD}`],
  );
  const takeBack = () =>
    outcome(
      w.invoke(w.ben.actor, CORRECT(LOAD), {
        recordId: load,
        arguments: {
          act: 'takeBack',
          approvalId: rows[0]!.approval_id,
          reason: 'No',
        },
      }),
    );
  await s.role(w.ben, POTTER);
  try {
    assert.equal(await takeBack(), 'timeClock.notYourHours');
  } finally {
    await s.role(w.ben, null);
    await drop();
  }
});

test('a rule taken off, made stricter or a longer period later: an ended time keeps its break, a break that runs can end, and the week in the way is named and offered', async () => {
  const { s, w, database } = await shop();
  const drop = await named(w, w.ana, [right(VISIT), right(JOB)]);
  await w.settle();
  const visit = await s.visit('Before the change', '64');
  const job = await s.job('Costed before the change');
  const on = async (type: string, record: string) => ({
    record,
    entry: String((await s.one(type, record)).entryId),
  });
  // 08:00 to 16:00 in Denver, each without half an hour.
  await s.clocked(w.ben, VISIT, visit, '2025-05-06T14:00:00Z', 8 * 60);
  await s.clocked(w.ben, JOB, job, '2025-05-07T14:00:00Z', 8 * 60);
  assert.deepEqual(await s.seconds(VISIT, visit), [7.5 * HOUR]);
  assert.deepEqual(await s.seconds(JOB, job), [7.5 * HOUR]);
  // Another day drops a break people took; the page says so before the yes.
  const pressed = await s.visit('A long pause', '64');
  await w.clock('2025-05-08T14:00:00Z');
  await s.task(w.ben, VISIT, pressed, 'clock_in');
  await w.clock('2025-05-08T15:00:00Z');
  await s.task(w.ben, VISIT, pressed, 'break_start');
  await w.clock('2025-05-08T15:30:00Z');
  await s.task(w.ben, VISIT, pressed, 'break_end');
  await w.clock('2025-05-08T17:00:00Z');
  await s.task(w.ben, VISIT, pressed, 'clock_out');
  const moved = await s.button(
    w.ana,
    'correctTime',
    VISIT,
    await on(VISIT, pressed),
    {
      startedAt: '2025-05-05T08:00',
      endedAt: '2025-05-05T11:00',
      reason: 'It was Monday',
    },
  );
  assert.match(
    moved.review.text,
    /The break this person took lies outside the new times, all of it: 30 min of it is no longer taken off\. No break is left on this time\./u,
  );
  assert.match(moved.review.text, /\(3 h 0 min\)/u);
  // One week is approved, and Ana is on a break while the company changes all.
  await w.clock('2025-05-13T15:00:00Z');
  const week = await s.button(w.ana, 'approveHours', JOB, 'list', {});
  assert.equal(week.asked.status, 404, 'Jobs have no approval');
  const other = await s.visit('Approved before', '64');
  await s.clocked(w.ana, VISIT, other, '2025-05-13T16:00:00Z', 60);
  await w.clock('2025-05-20T14:00:00Z');
  const yes = await s.button(w.ana, 'approveHours', VISIT, 'list', {
    period: '2025-05-12',
    'people.0.person': w.ana.principal,
  });
  assert.equal((await yes.yes()).status, 200);
  const running = await s.visit('On a break', '64');
  await s.task(w.ana, VISIT, running, 'clock_in');
  await w.clock('2025-05-20T15:00:00Z');
  await s.task(w.ana, VISIT, running, 'break_start');

  const customize = await openCustomizeService(database);
  try {
    const change = await customize.service.draft(
      {
        kind: 'changeSet',
        patches: [
          {
            kind: 'declareClockAsks',
            entity: `${NS}:entity.${VISIT}`,
            approveEvery: 'month',
            approveFrom: '2025-01-01',
          },
          {
            kind: 'declareClockAsks',
            entity: `${NS}:entity.${JOB}`,
            atEnd: [SHEET],
            breakAfter: '5.00',
            breakOff: '1.00',
          },
        ],
      } as never,
      'visualBuilder',
    );
    assert.ok(change.status === 'drafted', JSON.stringify(change));
    await customize.service.approve(change.patchId);
    const live = await customize.service.activate(change.patchId);
    assert.equal(live.status, 'activated', JSON.stringify(live));
  } finally {
    await customize.close();
  }

  // Off the page now, and still ended from the top bar.
  const page = await s.page(w.ana, VISIT, running);
  assert.doesNotMatch(page.text, /End Break/u);
  assert.match(page.whole, /on a break since 09:00/u);
  assert.match(page.whole, /End the break/u);
  await w.clock('2025-05-20T15:30:00Z');
  const open = await s.one(VISIT, running);
  const bar = await s.send(w.ana, '/?timeClock=clockOut', {
    entryId: String(open.entryId),
    entryRevision: String(open.revision),
    breakOnly: 'yes',
  });
  assert.match(String(bar.cookie), /breakEnded/u);
  const goesOn = await s.one(VISIT, running);
  assert.deepEqual(
    [goesOn.state, goesOn.onBreakSince, goesOn.breakSeconds],
    ['open', undefined, HOUR / 2],
  );
  await w.clock('2025-05-20T22:00:00Z');
  await s.task(w.ana, VISIT, running, 'clock_out');
  // 8:00 to 16:00 with no rule: only the break she took.
  assert.deepEqual(await s.seconds(VISIT, running), [7.5 * HOUR]);

  // To 16:15: 7.75 h and never 8.25 h, on a rule that is gone.
  const longer = { startedAt: 'T08:00', endedAt: 'T16:15' };
  for (const [type, record, day, why] of [
    [VISIT, visit, '2025-05-06', 'a rule taken off gave its break back'],
    [JOB, job, '2025-05-07', 'a stricter rule took more off an old time'],
  ] as const) {
    const put = await s.button(
      w.ana,
      'correctTime',
      type,
      await on(type, record),
      {
        startedAt: day + longer.startedAt,
        endedAt: day + longer.endedAt,
        reason: 'He stayed longer',
      },
    );
    assert.match(
      put.review.text,
      /\(7 h 45 min\), without a break of 30 min/u,
      why,
    );
    assert.equal((await put.yes()).status, 200);
    assert.deepEqual(await s.seconds(type, record), [7.75 * HOUR], why);
  }
  // 7.75 h at 64.00 are 496.00.
  const bill = (await s.press(VISIT, visit)).documentId!;
  assert.deepEqual(
    (await s.lines(bill)).map(([, amount]) => Number(amount)),
    [496],
  );
  // Time that ends from now on goes by the rule of now.
  const later = await s.job('After the change');
  await s.clocked(w.ben, JOB, later, '2025-05-21T14:00:00Z', 8 * 60);
  assert.deepEqual(await s.seconds(JOB, later), [7 * HOUR]);

  // The month has an approved week in it: named, and offered to take back.
  await w.clock('2025-06-02T15:00:00Z');
  const month = { period: '2025-05-01', 'people.0.person': w.ana.principal };
  const stopped = await s.button(w.ana, 'approveHours', VISIT, 'list', month);
  assert.match(
    stopped.review.text,
    /Some days of this period are approved already: Ana Ruiz, 2025-05-12 to 2025-05-18\. Take that approval back first/u,
  );
  const everybody = await s.button(w.ana, 'approveHours', VISIT, 'list', {
    ...month,
    'people.0.person': 'everybody',
  });
  assert.match(
    everybody.review.text,
    /Left out, because some of their days are approved already: Ana Ruiz, 2025-05-12 to 2025-05-18/u,
  );
  const form = /<form method="post" data-step-instead[^>]*>.*?<\/form>/su.exec(
    stopped.review.html,
  )![0];
  const fields = Object.fromEntries(
    [...form.matchAll(/name="([^"]+)" value="([^"]*)"/gu)].map(
      ([, name, value]) => [name!, value!],
    ),
  );
  const offered = await s.send(w.ana, s.listPath(VISIT), fields);
  assert.match(
    offered.html,
    /<option value="2025-05-12\/2025-05-18" selected>/u,
  );
  assert.match(
    offered.html,
    /<option value="[0-9a-f-]{36}" selected>Ana Ruiz/u,
  );
  const back = await s.button(w.ana, 'takeHoursBack', VISIT, 'list', {
    period: fields['ask:period']!,
    approval: fields['ask:approval']!,
    reason: 'Months from now on',
  });
  assert.equal((await back.yes()).status, 200);
  const whole = await s.button(w.ana, 'approveHours', VISIT, 'list', month);
  assert.match(whole.review.text, /Ana Ruiz 2 8\.50 h/u);
  assert.equal((await whole.yes()).status, 200);
  await drop();
});
