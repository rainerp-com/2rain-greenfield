// postgres-suite: postgres-518 (estimate 215 s)
/**
 * HOURS-TO-BILL-1 on PostgreSQL: the time people clocked on a record becomes
 * lines of a customer invoice at a SELLING rate, once each. The application
 * is `test/helpers/time-billing-fixture.ts`: Jobs (a rate per person, each
 * entry up to the next quarter hour, only approved time) and Visits (the
 * visit's own rate, exactly as clocked, one line without names).
 *
 * The product has no action that changes an ended time entry, so
 * the correction below is written by the test as the next revision.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';

import { NS } from '../agent/agent-world.js';
import {
  BILL,
  CALL,
  JOB,
  timeBillingRelease,
  VISIT,
} from '../helpers/time-billing-fixture.js';
import {
  field,
  TIME,
  timeBillingWorld,
  type Pressed,
} from '../helpers/time-billing-world.js';
import { outcome, type TimeWorld } from '../helpers/time-clock-world.js';
import { onPoolOfOne } from '../helpers/pool-of-one.js';

let shared: ReturnType<typeof timeBillingWorld> | undefined;
const shop = () =>
  (shared ??= timeBillingWorld('time-billing', timeBillingRelease()));

/** Writes the next revision of an ended entry, as a correction would. */
async function correct(w: TimeWorld, entryId: string, minutes: number) {
  await w.admin.query(
    `INSERT INTO platform.time_entry_revisions
     SELECT (jsonb_populate_record(v, jsonb_build_object('revision',v.revision+1,
              'ended_at',v.started_at+make_interval(mins=>$2),'seconds',$2*60))).*
       FROM platform.time_entry_revisions v JOIN platform.time_entry_heads h USING (tenant_id,environment_id,entry_id,revision)
      WHERE v.entry_id=$1`,
    [entryId, minutes],
  );
  await w.admin.query(
    'UPDATE platform.time_entry_heads SET revision=revision+1, ended_at=started_at+make_interval(mins=>$2) WHERE entry_id=$1',
    [entryId, minutes],
  );
}

/** The demo has two sign-ins; this makes one entry a further person's. */
async function workedBy(w: TimeWorld, entryId: string, name: string) {
  const person = randomUUID();
  await w.admin.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,$5,'attended','active')`,
    [w.tenant, w.environment, person, randomBytes(32), name],
  );
  const client = await w.admin.connect();
  try {
    await client.query('BEGIN');
    // Stored entries never change; only this arrangement passes that guard.
    await client.query("SET LOCAL session_replication_role = 'replica'");
    for (const table of ['time_entry_revisions', 'time_entry_heads'])
      await client.query(
        `UPDATE platform.${table} SET principal_id=$2 WHERE entry_id=$1`,
        [entryId, person],
      );
    await client.query('COMMIT');
  } finally {
    client.release();
  }
}

test('only approved time is billed, per person, at the selling rate, each entry up to the next quarter hour', async () => {
  const s = await shop();
  const { ana, ben } = s.w;
  const job = await s.job('Job 1');
  await s.clocked(ben, JOB, job, '2025-01-06T16:00:00Z', 65);
  await s.clocked(ana, JOB, job, '2025-01-07T16:00:00Z', 30);
  assert.match(
    await s.refusedPress(JOB, job),
    /Job 1 is Open; bill its time once it is Time approved\./u,
    'time nobody approved was billed',
  );
  await s.move(JOB, job, 'approve_time');

  const pressed = await onPoolOfOne('billing time', () => s.press(JOB, job));
  assert.equal(pressed.drafted, 2);
  // 65 min is billed as 75: 1.25 x 80. 30 min: 50.005, half to even.
  assert.deepEqual(
    await s.lines(pressed.documentId!),
    [
      ['Ana Ruiz, 30 min at CAD 100.01 an hour, 7 Jan 2025', '50.00'],
      ['Ben Okafor, 1 h 15 min at CAD 80.00 an hour, 6 Jan 2025', '100.00'],
    ],
    'the hours, the rounding or the rate on the invoice are wrong',
  );
  assert.match(
    await s.refusedPress(JOB, job),
    /No new time to bill on Job 1\./u,
    'hours were billed twice',
  );
});

test('the lines and the time of one record go onto one draft, whichever is pressed first, and both count as invoiced from it', async () => {
  const s = await shop();
  const { ben } = s.w;
  const buttons = [TIME(JOB), `${JOB}_customer_bill_generate`];
  for (const [name, day, order] of [
    ['Time first', '2025-02-03', buttons],
    ['Lines first', '2025-02-04', [...buttons].reverse()],
  ] as const) {
    const job = await s.job(name);
    await s.clocked(ben, JOB, job, `${day}T16:00:00Z`, 60);
    await s.move(JOB, job, 'approve_time');
    const first = await s.press(JOB, job, s.w.ana, order[0]);
    const second = await s.press(JOB, job, s.w.ana, order[1]);
    assert.equal(second.documentId, first.documentId, 'two invoices for a job');
    const invoiced = await s.invoicedFrom(JOB, job);
    assert.deepEqual(
      invoiced?.status === 'ready' && invoiced.totals,
      [
        {
          currency: 'CAD',
          invoiced: '0.00',
          draft: '125.00',
          credited: '0.00',
          booked: '0.00',
        },
      ],
      'the time billed is not counted on its record',
    );
  }
});

test('time is billed once until its invoice is voided; a correction afterwards is named, never billed by itself', async () => {
  const s = await shop();
  const { w } = s;
  const visit = await s.visit('Visit 1', '80');
  const first = await s.clocked(
    w.ben,
    VISIT,
    visit,
    '2025-03-03T16:00:00Z',
    65,
  );
  const { documentId } = await s.press(VISIT, visit);
  assert.ok(documentId);
  // 65 min exactly: 86.67, not a rounded quarter hour and not 1.08 h.
  assert.deepEqual(
    await s.lines(documentId),
    [['1 h 5 min at CAD 80.00 an hour, 3 Mar 2025', '86.67']],
    'time billed exactly was rounded, or rounded twice',
  );

  // More time, then another rate: the draft follows, as one line.
  await s.clocked(w.ana, VISIT, visit, '2025-03-05T16:00:00Z', 20);
  assert.equal((await s.press(VISIT, visit)).documentId, documentId);
  assert.deepEqual(
    await s.lines(documentId),
    [['1 h 25 min at CAD 80.00 an hour, 3 Mar 2025 to 5 Mar 2025', '113.33']],
    'time added to a draft is billed twice, lost or rounded again',
  );
  await s.invoke(`${VISIT}_update`, {
    recordId: visit,
    expectedRevision: await s.revisionOf(VISIT, visit),
    patch: { [field(`${VISIT}_rate`)]: '90' },
  });
  await s.press(VISIT, visit);
  assert.deepEqual(await s.lines(documentId), [
    ['1 h 25 min at CAD 90.00 an hour, 3 Mar 2025 to 5 Mar 2025', '127.50'],
  ]);

  // The visit may change while its invoice is open; the hours do not.
  await s.invoke(`${VISIT}_update`, {
    recordId: visit,
    expectedRevision: await s.revisionOf(VISIT, visit),
    patch: { [field(`${VISIT}_name`)]: 'Visit one' },
  });
  const issued = await onPoolOfOne('issuing an invoice', () =>
    s.issue(documentId, '127.5'),
  );
  assert.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
  const invoiced = await s.invoicedFrom(VISIT, visit);
  assert.deepEqual(invoiced?.status === 'ready' && invoiced.totals, [
    {
      currency: 'CAD',
      invoiced: '127.50',
      draft: '0.00',
      credited: '0.00',
      booked: '0.00',
    },
  ]);
  assert.match(
    await s.refusedPress(VISIT, visit),
    /No new time to bill on Visit one\./u,
    'issued hours were billed again',
  );

  // CLOCK-FIX-1: an ended entry can be corrected, added or removed now, so
  // issuing compares the entries a line billed (clock-corrections.test.ts).
  const { rows: causes } = await w.admin.query<{ rule: string }>(
    "SELECT pg_get_constraintdef(oid) AS rule FROM pg_constraint WHERE conrelid='platform.time_entry_revisions'::regclass AND contype='c' AND conname LIKE '%cause%'",
  );
  assert.deepEqual(
    [
      ...new Set(
        causes.flatMap(
          ({ rule }) => rule.match(/clockIn|clockOut|correct|void|add/gu) ?? [],
        ),
      ),
    ].sort(),
    ['add', 'clockIn', 'clockOut', 'correct', 'void'],
    'an entry changes in another way: make issuing an invoice compare it',
  );
  await correct(w, first, 95);
  const more = await s.press(VISIT, visit);
  assert.notEqual(more.documentId, documentId);
  assert.deepEqual(
    await s.lines(more.documentId!),
    [
      [
        'Corrected time of 3 Mar 2025 to 5 Mar 2025: 1 h 55 min at CAD 90.00 an hour, less what was invoiced',
        '45.00',
      ],
    ],
    'the half hour a correction added after billing is not billed once',
  );

  await s.invoke(`${BILL}_action_void`, {
    recordId: documentId,
    expectedRevision: await s.revisionOf(BILL, documentId),
    arguments: {},
  });
  const again = await s.press(VISIT, visit);
  assert.notEqual(again.documentId, documentId);
  assert.deepEqual(
    await s.lines(again.documentId!),
    [['1 h 55 min at CAD 90.00 an hour, 3 Mar 2025 to 5 Mar 2025', '172.50']],
    'a voided invoice did not free its hours',
  );
});

test('two presses at once bill the time once', async () => {
  const s = await shop();
  const visit = await s.visit('Visit 2', '60');
  await s.clocked(s.w.ben, VISIT, visit, '2025-04-07T16:00:00Z', 60);
  const said = await Promise.all(
    [1, 2].map(() => outcome(s.press(VISIT, visit))),
  );
  assert.equal(
    said.filter((one) => one === 'succeeded').length,
    1,
    said.join(' | '),
  );
  const invoiced = await s.invoicedFrom(VISIT, visit);
  assert.deepEqual(
    invoiced?.status === 'ready' && invoiced.totals,
    [
      {
        currency: 'CAD',
        invoiced: '0.00',
        draft: '60.00',
        credited: '0.00',
        booked: '0.00',
      },
    ],
    'two presses billed the same hours twice',
  );
});

test('somebody who may not see the time of a record cannot bill it, and learns nothing of it', async () => {
  const s = await shop();
  const { w } = s;
  const visit = await s.visit('Visit 3', '60');
  await s.clocked(w.ben, VISIT, visit, '2025-05-05T16:00:00Z', 60);
  // A press that leaves a note about the time, repeated below.
  const other = await s.visit('Visit 4', '60');
  await s.clocked(w.ana, VISIT, other, '2025-05-06T16:00:00Z', 60);
  const running = await w.clockIn(w.ben, VISIT, other);
  const asked = {
    recordId: other,
    expectedRevision: await s.revisionOf(VISIT, other),
  };
  const key = randomUUID();
  const notes = async () =>
    (
      (await w.invoke(w.ana.actor, TIME(VISIT), asked, key))
        .capabilityResult as unknown as Pressed
    ).notes;
  const told = ['One clock is still running; its time is not billed yet.'];
  assert.deepEqual(await notes(), told);
  const permission = `${NS}:permission.${VISIT}_time_entries`;
  const taken = await w.admin.query<{ role_id: string }>(
    'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL RETURNING role_id::text',
    [w.tenant, w.environment, permission],
  );
  assert.ok(taken.rowCount);
  try {
    assert.match(
      await s.refusedPress(VISIT, visit),
      /You may not see the time on this record, so you cannot bill it\./u,
      'hidden time was billed',
    );
    assert.deepEqual(
      await notes(),
      [
        'Some time of this record is not billed yet. Ask someone who may see the time on this record.',
      ],
      'a stored note tells about time its reader may not see',
    );
  } finally {
    await w.admin.query(
      'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND role_id=ANY($4::uuid[])',
      [w.tenant, w.environment, permission, taken.rows.map((r) => r.role_id)],
    );
  }
  assert.deepEqual(await notes(), told);
  await w.clock('2025-05-06T17:30:00Z');
  await w.clockOut(w.ben, VISIT, other, String(running.entryId), 1);
  assert.equal((await s.press(VISIT, visit)).drafted, 1);
});

test('a rate kept on the customer sells each person’s time as one line', async () => {
  const s = await shop();
  const { ana, ben } = s.w;
  const call = await s.call('Call 1', '64');
  await s.clocked(ben, CALL, call, '2025-05-12T16:00:00Z', 60);
  await s.clocked(ana, CALL, call, '2025-05-13T16:00:00Z', 60);
  await s.clocked(ben, CALL, call, '2025-05-14T16:00:00Z', 60);
  const pressed = await s.press(CALL, call);
  assert.deepEqual(await s.lines(pressed.documentId!), [
    ['Ana Ruiz, 1 h at CAD 64.00 an hour, 13 May 2025', '64.00'],
    [
      'Ben Okafor, 2 h at CAD 64.00 an hour, 12 May 2025 to 14 May 2025',
      '128.00',
    ],
  ]);
});

test('time of a person without a selling rate is refused by name; neither their pay rate nor another company’s rate stands in', async () => {
  const s = await shop();
  const { ana } = s.w;
  // Ana's sign-in now stands for a new record, which no rate names.
  await s.w.link(ana);
  const job = await s.job('Job 8');
  await s.invoke(`${JOB}_set_rate`, {
    recordId: job,
    arguments: {
      workerRecordId: ana.worker,
      effectiveFrom: '2025-01-01',
      rate: '36',
      currency: 'CAD',
    },
  });
  await s.rateRow(ana, '5', s.w.companyB);
  await s.clocked(ana, JOB, job, '2025-06-02T16:00:00Z', 60);
  await s.move(JOB, job, 'approve_time');
  const said = await outcome(s.press(JOB, job));
  assert.match(
    said,
    /For the time of Ana Ruiz on Job 8, no selling rate is set; nothing was billed\./u,
    'time without a selling rate was billed',
  );
  assert.doesNotMatch(said, /36/u, 'the refusal shows the pay rate');
});

test('four people without a selling rate are all named in one refusal the page can show', async () => {
  const s = await shop();
  const { w } = s;
  const job = await s.job(`Job 10 ${'of the northern depot'.repeat(2)}`);
  const names = ['Avery', 'Blake', 'Casey', 'Devon'].map(
    (name) => `${name} ${'Longname-'.repeat(4)}Sample`,
  );
  for (const [at, name] of names.entries()) {
    await w.link(w.ben);
    const entry = await s.clocked(
      w.ben,
      JOB,
      job,
      `2025-06-0${String(at + 3)}T16:00:00Z`,
      60,
    );
    await workedBy(w, entry, name);
  }
  await s.move(JOB, job, 'approve_time');
  const page = await s.pressPage(JOB, job);
  for (const name of names)
    assert.ok(page.includes(name), `the page does not say whose rate: ${page}`);
  assert.match(page, /no selling rate is set; nothing was billed\./u);
});

test('approval withdrawn after drafting: the invoice waits, the next press takes the line off, a new approval bills it again', async () => {
  const s = await shop();
  const { w } = s;
  await w.link(w.ben);
  await s.rateRow(w.ben, '80');
  const job = await s.job('Job 11');
  await s.clocked(w.ben, JOB, job, '2025-06-16T16:00:00Z', 60);
  await s.move(JOB, job, 'approve_time');
  const { documentId } = await s.press(JOB, job);
  await s.move(JOB, job, 'withdraw_approval');
  assert.notEqual(
    await outcome(s.issue(documentId!, '80')),
    'succeeded',
    'time whose approval was withdrawn was invoiced',
  );
  // Move the head of a real clock onto the line, then to another type with
  // the same ID. This fixture has clocks on visits and none on invoice lines.
  const [line] = await s.lineRecords(documentId!);
  assert.ok(line);
  const other = await s.visit('Another kind of work', '80');
  const clock = await w.clockIn(w.ana, VISIT, other);
  const point = (local: string, record: string) =>
    w.admin.query(
      `UPDATE platform.time_entry_heads SET entity_id=$1,record_id=$2
      WHERE (tenant_id,environment_id,entry_id)=($3,$4,$5)`,
      [`${NS}:entity.${local}`, record, w.tenant, w.environment, clock.entryId],
    );
  const withdraw = async () => {
    try {
      await point(`${BILL}_lines`, line.recordId);
      assert.match(
        await s.refusedPress(JOB, job),
        /merge\.runningClock|[Cc]locked in/u,
        'an open clock did not protect the withdrawn line',
      );
      assert.deepEqual(
        await s.lineRecords(documentId!),
        [line],
        'a refused withdrawal changed the draft',
      );
      await point(VISIT, line.recordId);
      return await s.press(JOB, job);
    } finally {
      await point(VISIT, other);
      await w.clock('2025-06-16T17:10:00Z');
      await w.clockOut(w.ana, VISIT, other, String(clock.entryId), 1);
    }
  };
  const removed = await withdraw();
  assert.deepEqual(
    [removed.drafted, removed.withdrawn, removed.notes],
    [
      0,
      1,
      [
        'Removed 1 line of time from an open invoice of Job 11.',
        'Job 11 is Open; bill its time once it is Time approved.',
      ],
    ],
  );
  assert.deepEqual(await s.lines(documentId!), []);
  await s.move(JOB, job, 'approve_time');
  const again = await s.press(JOB, job);
  assert.deepEqual(await s.lines(again.documentId!), [
    ['Ben Okafor, 1 h at CAD 80.00 an hour, 16 Jun 2025', '80.00'],
  ]);
  const issued = await s.issue(again.documentId!, '80');
  assert.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
});

test('STANDING-YES-1: hours and lines are free again once the draft that billed them is archived, lines first', async () => {
  const s = await shop();
  const job = await s.job('Put away');
  await s.clocked(s.w.ben, JOB, job, '2025-06-18T16:00:00Z', 60);
  await s.move(JOB, job, 'approve_time');
  const press = async () => {
    await s.press(JOB, job);
    return (await s.press(JOB, job, s.w.ana, `${JOB}_customer_bill_generate`))
      .documentId!;
  };
  const archive = (type: string, recordId: string, expectedRevision: number) =>
    s.invoke(`${type}_archive`, { recordId, expectedRevision });
  const first = await press();
  const was = await s.lines(first);
  assert.deepEqual(was, [
    ['Ben Okafor, 1 h at CAD 80.00 an hour, 18 Jun 2025', '80.00'],
    ['Seal', '45.00'],
  ]);
  // The draft stays while lines are on it.
  assert.match(
    await outcome(archive(BILL, first, await s.revisionOf(BILL, first))),
    /active dependent records/u,
  );
  for (const { recordId, revision } of await s.lineRecords(first))
    await archive(`${BILL}_lines`, recordId, Number(revision));
  await archive(BILL, first, await s.revisionOf(BILL, first));
  const again = await press();
  assert.notEqual(again, first);
  assert.deepEqual(await s.lines(again), was, 'lost with the draft');
});

test('INVOICE-WORDS-1: the words of a time line may be corrected and stay; its amount may not', async () => {
  const s = await shop();
  const visit = await s.visit('Visit 9', '80');
  await s.clocked(s.w.ben, VISIT, visit, '2025-06-20T16:00:00Z', 60);
  const { documentId } = await s.press(VISIT, visit);
  assert.ok(documentId);
  const edit = async (patch: Record<string, string>) => {
    const [line] = await s.lineRecords(documentId);
    await s.invoke(`${BILL}_lines_update`, {
      recordId: line!.recordId,
      expectedRevision: line!.revision,
      patch: Object.fromEntries(
        Object.entries(patch).map(([k, v]) => [field(`${BILL}_lines_${k}`), v]),
      ),
    });
  };
  await edit({ item: 'One hour at the hall' });
  assert.match(
    await s.refusedPress(VISIT, visit),
    /No new time to bill on Visit 9\./u,
    'corrected words made a time line stale',
  );
  assert.deepEqual(await s.lines(documentId), [
    ['One hour at the hall', '80.00'],
  ]);
  await edit({ amount: '60' });
  assert.match(
    await outcome(s.issue(documentId, '60')),
    /openItem\.lineSourceChanged/u,
    'an amount changed by hand was issued',
  );
  await s.press(VISIT, visit);
  await edit({ item: 'One hour at the hall' });
  const issued = await s.issue(documentId, '80');
  assert.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
  assert.deepEqual(await s.lines(documentId), [
    ['One hour at the hall', '80.00'],
  ]);
});

test('time clocked after the record was approved is left out, and the page of the press says so', async () => {
  const s = await shop();
  const { ben } = s.w;
  const job = await s.job('Job 9');
  await s.clocked(ben, JOB, job, '2025-06-23T16:00:00Z', 60);
  await s.move(JOB, job, 'approve_time');
  await s.clocked(ben, JOB, job, '2040-01-06T16:00:00Z', 60);
  const page = await s.pressPage(JOB, job);
  const invoiced = await s.invoicedFrom(JOB, job);
  assert.deepEqual(
    invoiced?.status === 'ready' && invoiced.totals,
    [
      {
        currency: 'CAD',
        invoiced: '0.00',
        draft: '80.00',
        credited: '0.00',
        booked: '0.00',
      },
    ],
    'time clocked after the approval was billed',
  );
  assert.match(
    page,
    /Bill time: done, with notes 1 time entry is not approved: it did not end before Job 9 was approved\./u,
    'the page does not say that time was left out',
  );
});

test('INVOICE-WORDS-1: words typed for one day never stay on time of another day, nor vanish unsaid', async () => {
  const s = await shop();
  const visit = await s.visit('Visit 10', '80');
  const first = await s.clocked(
    s.w.ben,
    VISIT,
    visit,
    '2040-01-10T16:00:00Z',
    60,
  );
  const { documentId } = await s.press(VISIT, visit);
  assert.ok(documentId);
  const type = async (item: string) => {
    const [line] = await s.lineRecords(documentId);
    await s.invoke(`${BILL}_lines_update`, {
      recordId: line!.recordId,
      expectedRevision: line!.revision,
      patch: { [field(`${BILL}_lines_item`)]: item },
    });
  };
  const told = (words: string) =>
    `Words typed on the draft were not kept, because their lines were drafted anew from what is billed now: “${words}”. Read the new words, and type yours again if they still fit.`;
  await type('Tuesday at the hall');
  // The same hour, a day later.
  await s.w.admin.query(
    `INSERT INTO platform.time_entry_revisions
     SELECT (jsonb_populate_record(v, jsonb_build_object('revision',v.revision+1,
              'started_at',v.started_at+interval '1 day','ended_at',v.ended_at+interval '1 day','work_day',v.work_day+1))).*
       FROM platform.time_entry_revisions v JOIN platform.time_entry_heads h USING (tenant_id,environment_id,entry_id,revision)
      WHERE v.entry_id=$1`,
    [first],
  );
  await s.w.admin.query(
    "UPDATE platform.time_entry_heads SET revision=revision+1, started_at=started_at+interval '1 day', ended_at=ended_at+interval '1 day' WHERE entry_id=$1",
    [first],
  );
  const moved = await s.press(VISIT, visit);
  const [[fresh, amount]] = (await s.lines(documentId)) as [[string, string]];
  assert.match(fresh, /11 Jan 2040/u);
  assert.equal(amount, '80.00');
  assert.ok(
    moved.notes.includes(told('Tuesday at the hall')),
    moved.notes.join(),
  );
  // More time joins the line: it is another line now, and says so.
  await type('Tuesday at the hall');
  await s.clocked(s.w.ben, VISIT, visit, '2040-01-12T16:00:00Z', 60);
  const more = await s.press(VISIT, visit);
  assert.ok(
    more.notes.includes(told('Tuesday at the hall')),
    more.notes.join(),
  );
});
