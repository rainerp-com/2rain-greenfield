// postgres-suite: postgres-208 (estimate 150 s)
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
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import type { RecordInvoiced } from '../../packages/canonical-model/src/record-invoiced.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import {
  BILL,
  CALL,
  JOB,
  RATES,
  timeBillingRelease,
  VISIT,
} from '../helpers/time-billing-fixture.js';
import {
  headers,
  outcome,
  timeWorld,
  type Person,
  type TimeWorld,
} from '../helpers/time-clock-world.js';

interface Pressed {
  readonly documentId: string | null;
  readonly drafted: number;
  readonly withdrawn: number;
  readonly notes: readonly string[];
}
const TIME = (local: string) => `${local}_customer_bill_time_generate`;
const field = (local: string) => `${NS}:field.${local}`;

let shared: ReturnType<typeof open> | undefined;
const shop = () => (shared ??= open());
async function open() {
  const w = await timeWorld('time-billing', timeBillingRelease());
  await w.link(w.ana);
  await w.link(w.ben);
  const { world, admin } = w;
  const scope = [w.tenant, w.environment, COMPANY];
  await admin.query(
    "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01') ON CONFLICT DO NOTHING",
    scope,
  );
  await admin.query(
    'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
    scope,
  );
  for (const [code, role] of [
    ['1100', 'receivable'],
    ['4000', 'revenue'],
  ])
    await admin.query(
      `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
       SELECT $1,$2,$3,gen_random_uuid(),$4,$5,true,$4
        WHERE NOT EXISTS (SELECT FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id,kind_role_id)=($1,$2,$3,$5))`,
      [...scope, code, 'northstar.ledger:role.' + role],
    );
  const invoke = async (
    local: string,
    input: Record<string, unknown>,
    who: Person = w.ana,
  ) => {
    const result = await w.invoke(who.actor, local, input);
    assert.equal(result.outcome, 'succeeded', local + JSON.stringify(result));
    return result;
  };
  const made = async (
    local: string,
    values: Record<string, unknown>,
    relations: Record<string, string> = {},
    company: string = COMPANY,
  ) => {
    const recordId = randomUUID();
    await invoke(`${local}_create`, {
      recordId,
      ...(local.startsWith('custom_') && { legalEntityId: company }),
      values: Object.fromEntries(
        Object.entries(values).map(([k, v]) => [field(`${local}_${k}`), v]),
      ),
      relations: Object.fromEntries(
        Object.entries(relations).map(([k, v]) => [
          `${NS}:relation.${local}_${k}`,
          v,
        ]),
      ),
    });
    return recordId;
  };
  const customer = await made('party', { number: 'C-77', name: 'Account A' });
  const location = await made('location', {
    code: 'BENCH',
    name: 'Bench',
    type: `${NS}:option.warehouse`,
  });
  const product = await made('item', {
    sku: 'UNIT-77',
    name: 'Sample',
    base_unit: 'EA',
  });
  let last = 0;
  /** Clocks one entry; the server clock only moves forward. */
  const clocked = async (
    who: Person,
    local: string,
    recordId: string,
    start: string,
    minutes: number,
  ) => {
    const from = Date.parse(start);
    assert.ok(from >= last, 'the clock only moves forward');
    last = from + minutes * 60_000;
    await w.clock(new Date(from).toISOString());
    const opened = await w.clockIn(who, local, recordId);
    assert.equal(opened.state, 'open', JSON.stringify(opened));
    await w.clock(new Date(last).toISOString());
    const closed = await w.clockOut(
      who,
      local,
      recordId,
      String(opened.entryId),
      1,
    );
    assert.equal(closed.state, 'closed', JSON.stringify(closed));
    return String(opened.entryId);
  };
  const revisionOf = async (local: string, recordId: string) =>
    Number((await world.read(local, recordId)).revision);
  const press = async (
    local: string,
    recordId: string,
    who: Person = w.ana,
    operation = TIME(local),
  ): Promise<Pressed> => {
    const result = await w.invoke(who.actor, operation, {
      recordId,
      expectedRevision: await revisionOf(local, recordId),
    });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result.capabilityResult as unknown as Pressed;
  };
  const refusedPress = async (
    local: string,
    recordId: string,
    who: Person = w.ana,
  ) => {
    const said = await outcome(press(local, recordId, who));
    assert.notEqual(said, 'succeeded', 'the press drafted something');
    return said;
  };
  /** The invoice's live lines: what each says and its amount. */
  const lines = async (invoice: string) =>
    (
      await world.list(`${NS}:query.${BILL}_lines_list`, {
        parentScope: {
          recordId: invoice,
          relationId: `${NS}:relation.${BILL}_lines_parent`,
        },
      })
    )
      .map(({ values }) => [
        String(values[field(`${BILL}_lines_item`)] ?? ''),
        String(values[field(`${BILL}_lines_amount`)]),
      ])
      .sort();
  const move = async (local: string, recordId: string, action: string) =>
    invoke(`${local}_action_${action}`, {
      recordId,
      expectedRevision: await revisionOf(local, recordId),
    });
  const issue = async (invoice: string, total: string) => {
    const { rows } = await admin.query<{ day: string }>(
      'SELECT current_date::text AS day',
    );
    const dated = await invoke(`${BILL}_update`, {
      recordId: invoice,
      expectedRevision: await revisionOf(BILL, invoice),
      patch: { [field(`${BILL}_document_date`)]: rows[0]!.day },
    });
    const set = await world.list(`${NS}:query.${BILL}_lines_list`, {
      parentScope: {
        recordId: invoice,
        relationId: `${NS}:relation.${BILL}_lines_parent`,
      },
    });
    const { postingDigest } = await previewPosting(
      admin,
      world,
      `${BILL}_action_issue`,
      invoice,
    );
    return w.invoke(w.ana.actor, `${BILL}_action_issue`, {
      recordId: invoice,
      expectedRevision: dated.readBack!.revision,
      arguments: {
        total,
        postingDigest,
        lineSetDigest: openItemLineSetDigest(
          set.map(({ recordId, revision }) => ({ recordId, revision })),
        ),
      },
    });
  };
  const invoicedFrom = (local: string, recordId: string) =>
    world.runtime.entry.run(headers('manager'), (view) =>
      world.runtime.recordInvoiced(view, COMPANY, {
        entityId: `${NS}:entity.${local}`,
        recordId,
      }),
    ) as Promise<RecordInvoiced | null>;
  const job = async (name: string) => {
    const recordId = await made(
      JOB,
      { name, currency: 'CAD' },
      { customer, location },
    );
    await made(
      `${JOB}_lines`,
      {
        line_number: '1',
        description: 'Seal',
        quantity: '1',
        charge: '45',
      },
      { parent: recordId, product },
    );
    await move(JOB, recordId, 'open');
    return recordId;
  };
  const visit = (name: string, rate: string | null) =>
    made(
      VISIT,
      { name, currency: 'CAD', ...(rate !== null && { rate }) },
      { customer },
    );
  const call = async (name: string, hourly: string) => {
    const of = await made('party', { number: `C-${name}`, name });
    await invoke('party_update', {
      recordId: of,
      expectedRevision: await revisionOf('party', of),
      patch: { [field('custom_party_hourly_rate')]: hourly },
    });
    return made(CALL, { name, currency: 'CAD' }, { customer: of });
  };
  const rateRow = (who: Person, rate: string, company?: string) =>
    made(
      RATES,
      { name: `${who.name} ${rate}`, rate },
      { person: who.worker },
      company,
    );
  await rateRow(w.ben, '80');
  await rateRow(w.ana, '100.01');
  return {
    w,
    invoke,
    clocked,
    press,
    refusedPress,
    lines,
    move,
    issue,
    invoicedFrom,
    job,
    visit,
    call,
    rateRow,
    revisionOf,
  };
}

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

  const pressed = await s.press(JOB, job);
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
      [{ currency: 'CAD', invoiced: '0.00', draft: '125.00' }],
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
  const issued = await s.issue(documentId, '127.5');
  assert.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
  const invoiced = await s.invoicedFrom(VISIT, visit);
  assert.deepEqual(invoiced?.status === 'ready' && invoiced.totals, [
    { currency: 'CAD', invoiced: '127.50', draft: '0.00' },
  ]);
  assert.match(
    await s.refusedPress(VISIT, visit),
    /No new time to bill on Visit one\./u,
    'issued hours were billed again',
  );

  // Nothing in the product changes an ended entry yet, so a draft cannot go
  // out with hours that moved. When a correction arrives, issuing must compare
  // the entries a line billed (its `sources`) first: then change this line.
  const { rows: causes } = await w.admin.query<{ rule: string }>(
    "SELECT pg_get_constraintdef(oid) AS rule FROM pg_constraint WHERE conrelid='platform.time_entry_revisions'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%cause%'",
  );
  assert.deepEqual(
    causes.flatMap(({ rule }) => rule.match(/clock\w+|correct|void|add/gu)),
    ['clockIn', 'clockOut'],
    'time can be corrected now: make issuing an invoice compare its entries',
  );
  await correct(w, first, 95);
  const named = await s.refusedPress(VISIT, visit);
  assert.match(
    named,
    /Time of 3 Mar 2025 changed after it was invoiced: 1 h 5 min was billed, it is now 1 h 35 min\. Void that invoice, or correct it by hand\./u,
    'a correction after billing is not named',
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
    [{ currency: 'CAD', invoiced: '0.00', draft: '60.00' }],
    'two presses billed the same hours twice',
  );
});

test('somebody who may not see the time of a record cannot bill it, and learns nothing of it', async () => {
  const s = await shop();
  const { w } = s;
  const visit = await s.visit('Visit 3', '60');
  await s.clocked(w.ben, VISIT, visit, '2025-05-05T16:00:00Z', 60);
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
  } finally {
    await w.admin.query(
      'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND role_id=ANY($4::uuid[])',
      [w.tenant, w.environment, permission, taken.rows.map((r) => r.role_id)],
    );
  }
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

test('time clocked after the record was approved is left out and named', async () => {
  const s = await shop();
  const { ben } = s.w;
  const job = await s.job('Job 9');
  await s.clocked(ben, JOB, job, '2025-06-09T16:00:00Z', 60);
  await s.move(JOB, job, 'approve_time');
  await s.clocked(ben, JOB, job, '2040-01-06T16:00:00Z', 60);
  const pressed = await s.press(JOB, job);
  assert.deepEqual(
    await s.lines(pressed.documentId!),
    [['Ben Okafor, 1 h at CAD 80.00 an hour, 9 Jun 2025', '80.00']],
    'time clocked after the approval was billed',
  );
  assert.deepEqual(pressed.notes, [
    '1 time entry is not approved: it was clocked after Job 9 was approved.',
  ]);
});
