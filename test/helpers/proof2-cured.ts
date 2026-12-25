/**
 * PROOF-2, the scenarios of SCENARIOS-REPAIR.md that batch 270 cures: recorded
 * time put right (S2 c to e, S24), a clock only where work goes on (S21), the
 * whole day beside the job (S22), and a credit line by line on a taxed invoice
 * (S2 g). Each change is one of Customize's own (rule 17); every figure is the
 * scenario's.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import { draftSettlement } from '../../packages/customization/src/index.js';
import { BILL, CREDIT, JOB, JOB_STEPS } from './proof-jobs.js';
import { N, ZONE, entity, type Json } from './proof-names.js';
import { day, type Workshop } from './proof2-repair-shop.js';
import { ordered, TAXED, taxed, withTax } from './proof2-repair-stock-steps.js';
import { recordType, type Step } from './three-in-one-setup.js';

const DAY = 'custom_work_day';
export const TAX_BACK = 'custom_tax_credits';
export const correctTime: Step = {
  name: 'Correct time, and a credit for it',
  draft: () => ({
    kind: 'declareTimeCorrections',
    entity: entity(JOB),
    credit: entity(CREDIT),
  }),
};
export const CURED_STEPS: readonly Step[] = [
  ...JOB_STEPS,
  ordered,
  taxed,
  withTax,
  {
    name: 'Credits of a taxed bill, line by line',
    draft: (authored) =>
      draftSettlement(authored, 'Tax credits', {
        target: entity(TAXED),
        applicationLabel: 'Tax credit uses',
        prefix: 'TC',
        creditRole: CREDIT_INVOICE_LINES,
      }),
  },
  correctTime,
  {
    name: 'A clock starts only on an open job',
    draft: () => ({
      kind: 'declareClockStages',
      entity: entity(JOB),
      of: entity(JOB),
      states: [`${N}state.${JOB}_open`],
    }),
  },
  {
    name: 'Work days',
    draft: () =>
      recordType('Work day', [{ label: 'Name', type: 'text', required: true }]),
  },
  {
    name: 'The clock of a whole day',
    draft: () => ({ kind: 'declareDayClock', entity: entity(DAY) }),
  },
];

/** A moment on the company's own clock, to the minute, as a form sends it. */
const civil = (at: number) =>
  new Date(at)
    .toLocaleString('sv-SE', { timeZone: ZONE })
    .replace(' ', 'T')
    .slice(0, 16);
const MINUTE = 60_000;

export async function corrected(w: Workshop) {
  const { pool } = w;
  const who = await w.app.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    ({ tenantId, environmentId, principalId }) =>
      Promise.resolve({ tenantId, environmentId, principalId }),
  );
  // Named for it, as a published role that is given to them does.
  const role = randomUUID();
  const at = [who.tenantId, who.environmentId, role];
  await pool.query(
    'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
    [...at, `time-corrector-${role}`],
  );
  await pool.query(
    'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)',
    [...at, `${N}permission.${JOB}_correct_time`, entity(JOB)],
  );
  await pool.query(
    'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$4,$3,$5)',
    [...at, who.principalId, w.company],
  );
  // Their sign-in is linked to the worker since before the days used here.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL session_replication_role='replica'");
    await client.query(
      "UPDATE platform.staff_record_links SET linked_at='2026-01-01T00:00:00Z' WHERE tenant_id=$1 AND unlinked_at IS NULL",
      [who.tenantId],
    );
    await client.query('COMMIT');
  } finally {
    client.release();
  }

  const entries = async (id: string) =>
    (
      await pool.query<{
        id: string;
        revision: number;
        from: Date;
        to: Date;
        state: string;
      }>(
        `SELECT entry_id::text AS id, revision::int AS revision, started_at AS "from", ended_at AS "to", state
           FROM platform.time_entry_heads WHERE record_id=$1 ORDER BY started_at`,
        [id],
      )
    ).rows;
  const put = (id: string, asked: Json) =>
    w.press(`${JOB}_correct_time`, { recordId: id, arguments: asked });
  /** The one entry of a job, so many minutes long from where it began. */
  const lasts = async (id: string, minutes: number, more: Json = {}) => {
    const [entry] = await entries(id);
    const from = Math.ceil(entry!.from.getTime() / MINUTE) * MINUTE;
    return put(id, {
      act: 'correct',
      entryId: entry!.id,
      entryRevision: entry!.revision,
      startedAt: civil(from),
      endedAt: civil(from + minutes * MINUTE),
      reason: 'Went home earlier',
      ...more,
    });
  };
  const labour = async (id: string) =>
    /Labour \(not posted\) CAD ([\d,.]+)/u.exec(
      await w.recordPage(JOB, id),
    )?.[1] ?? '0.00';
  const owed = async () => Number((await w.ledger())['1100'] ?? 0);
  let jobs = 0;
  /** 5 hoses at 11.00 and three hours at 64.00: 247.00 on a draft. */
  const tractor = async () => {
    const hose = await w.item(`Hose ${String((jobs += 1))}`);
    await w.buy(hose, '10', '4');
    const { id } = await w.job(`Tractor ${String(jobs)}`, [
      { item: hose, needed: '5', price: '11' },
    ]);
    await w.take(id);
    await w.clocked(id, 180);
    await w.move(JOB, id, 'complete');
    const { draft } = await w.bill(id);
    assert.equal(await w.totalOf(BILL, draft!), '247.00');
    return { id, bill: draft! };
  };
  const back = (w.authored.operations as { operationId: string }[])
    .map(({ operationId }) => operationId.split('operation.')[1]!)
    .find((one) => /^custom_jobs_.*time_back.*generate$/u.test(one))!;
  assert.ok(back, 'no button gives corrected time back');

  /** S2 c: half an hour was forgotten. */
  const forgotten = async () => {
    const { id, bill } = await tractor();
    await w.issue(BILL, bill);
    const before = await owed();
    const [entry] = await entries(id);
    // Long before anybody clocked in this company.
    const from = entry!.from.getTime() - 48 * 60 * MINUTE;
    await put(id, {
      act: 'add',
      workerRecordId: w.ana,
      startedAt: civil(from),
      endedAt: civil(from + 30 * MINUTE),
      reason: 'Forgot to clock in',
    });
    assert.equal(await labour(id), '105.00');
    const second = (await w.bill(id)).draft!;
    assert.equal(await w.totalOf(BILL, second), '32.00');
    assert.equal(await w.issue(BILL, second), '32.00');
    assert.match(await w.said(w.button(id, w.TIME)), /No new time to bill/u);
    assert.equal((await owed()) - before, 32);
    assert.match(await w.recordPage(JOB, id), /Forgot to clock in/u);
    // Undo: void it, and the half hour can be billed again.
    assert.equal(await w.voided(BILL, second), 'done');
    assert.equal((await owed()) - before, 0);
    const again = (await w.bill(id)).draft!;
    assert.equal(await w.totalOf(BILL, again), '32.00');
  };
  /** S2 d: half an hour too much. */
  const tooMuch = async () => {
    const start = await owed();
    const { id, bill } = await tractor();
    await w.issue(BILL, bill);
    await lasts(id, 150);
    assert.equal(await labour(id), '75.00');
    assert.match(
      await w.said(w.button(id, w.TIME)),
      /3 h was billed, it is now 2 h 30 min\..* CAD 32\.00 was billed too much/u,
    );
    const { drafted } = (await w.press(back, await w.onRecord(JOB, id)))
      .capabilityResult as unknown as { drafted: string[] };
    assert.equal(drafted.length, 1);
    assert.equal(await w.issue(CREDIT, drafted[0]!), '32.00');
    assert.equal((await owed()) - start, 215);
  };
  /** S2 e: the invoice is still a draft. */
  const stillDraft = async () => {
    const { id, bill } = await tractor();
    await lasts(id, 150);
    assert.match(
      await w.said(w.issue(BILL, bill)),
      /openItem\.lineSourceChanged/u,
    );
    await w.bill(id);
    assert.equal(await w.totalOf(BILL, bill), '215.00');
    assert.equal(await w.issue(BILL, bill), '215.00');
  };
  /** S24. */
  const clock = async () => {
    const { id } = await w.job('S24', []);
    await w.clocked(id, 180);
    const other = await w.job('S24 other', []);
    await w.clocked(other.id, 60);
    const spent = async () =>
      (await entries(id))
        .filter((one) => one.state === 'closed')
        .reduce(
          (sum, one) => sum + (one.to.getTime() - one.from.getTime()) / 3.6e6,
          0,
        );
    await lasts(id, 150);
    assert.equal(await spent(), 2.5);
    assert.match(await w.said(lasts(id, 150, { reason: '' })), /reason/iu);
    assert.notEqual(await w.said(lasts(id, 24 * 60 * 40)), 'done');
    // Over the hour on the other job, which began a minute after this one.
    assert.match(
      await w.said(lasts(id, 200)),
      /overlap|over other|same time/iu,
    );
    assert.equal(await spent(), 2.5);
    await lasts(id, 180, { reason: 'She did stay' });
    assert.equal(await spent(), 3);
    const [entry] = await entries(id);
    await put(id, {
      act: 'remove',
      entryId: entry!.id,
      entryRevision: entry!.revision,
      reason: 'Another person’s time',
    });
    assert.equal(await spent(), 0);
    const page = await w.recordPage(JOB, id);
    for (const reason of [
      'Went home earlier',
      'She did stay',
      'Another person’s time',
    ])
      assert.ok(page.includes(reason), reason);
  };
  /** S21, target: a clock on a job nobody works on. */
  const stages = async () => {
    const draft = await w.job('S21 draft', [], { open: false });
    const gone = await w.job('S21 gone', []);
    await w.move(JOB, gone.id, 'cancel');
    const closed = await w.job('S21 closed', []);
    await w.move(JOB, closed.id, 'close');
    for (const { id } of [draft, gone, closed]) {
      assert.match(await w.said(w.clockIn(id)), /timeClock\./u);
      assert.equal(await w.stopClock(id), 0, 'a clock was started');
    }
  };
  /** S22: 7:00 to 15:30, and two hours of it on the job. */
  const wholeDay = async () => {
    const { id } = await w.job('S22', []);
    const today = await w.create(DAY, { name: 'Ana' });
    const whole = await w.clockIn(today, DAY);
    await w.clocked(id, 120);
    const [job] = await entries(id);
    assert.equal((job!.to.getTime() - job!.from.getTime()) / MINUTE, 120);
    assert.equal((await entries(today))[0]!.state, 'open');
    const [open] = await entries(today);
    const gone = (job!.to.getTime() - open!.from.getTime()) / MINUTE;
    await w.clockOut(today, whole, 510 - gone, DAY);
    const [done] = await entries(today);
    assert.equal((done!.to.getTime() - done!.from.getTime()) / MINUTE, 510);
  };
  return { forgotten, tooMuch, stillDraft, clock, stages, wholeDay };
}

/** An invented tax at three rates, and a code of nothing, in the catalog. */
async function rates(w: Workshop) {
  const { pool } = w;
  const { rows } = await pool.query<{ t: string; e: string }>(
    'SELECT tenant_id::text AS t, environment_id::text AS e FROM platform.ledger_companies LIMIT 1',
  );
  const scope = [rows[0]!.t, rows[0]!.e];
  const receipt = async (action: string) => {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
       VALUES ($1,$2,$3,$4,$5,repeat('c',64),'{}')`,
      [...scope, id, randomUUID(), action],
    );
    return id;
  };
  await pool.query(
    "INSERT INTO platform.tax_places(tenant_id,environment_id,jurisdiction_id,label) VALUES ($1,$2,'place-1','Place 1')",
    scope,
  );
  for (const [code, rate] of [
    ['FIVE', '5'],
    ['TEN', '10'],
    ['TWELVE', '12'],
    ['NONE', null],
  ] as const)
    await pool.query('SELECT north_star_internal.tax_put_code($1,$2,$3,$4)', [
      ...scope,
      JSON.stringify({
        code,
        label: `${code} (invented)`,
        active: true,
        version: {
          effectiveFrom: '2020-01-01',
          components: rate
            ? [
                {
                  componentId: `tax-${rate}`,
                  jurisdictionId: 'place-1',
                  label: `Tax ${rate}`,
                  ratePercent: rate,
                  recoverablePercent: '0',
                },
              ]
            : [],
        },
      }),
      await receipt('putCode'),
    ]);
  await pool.query(
    `INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
       registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,'place-1','NO-31','2020-01-01',$4)`,
    [...scope, w.company, await receipt('putRegistration')],
  );
  await pool.query(
    'INSERT INTO platform.ledger_account_maps(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
    [...scope, w.company],
  );
  for (const rate of ['5', '10', '12'])
    await pool.query(
      `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,qualifier,currency_code,account_id)
       SELECT $1,$2,$3,'northstar.ledger:role.tax_payable',$4,NULL,account_id
         FROM platform.ledger_accounts WHERE company_id=$3 AND account_code='2100'`,
      [...scope, w.company, `tax-${rate}`],
    );
}
/** HIRE S34 by lines that name their code, and REPAIR S2 g. */
export async function byLine(w: Workshop) {
  await rates(w);
  const bill = async (
    name: string,
    lines: readonly (readonly [amount: string, code: string | null])[],
  ) => {
    const id = await w.create(
      TAXED,
      { name, currency: 'CAD', document_date: day() },
      { customer: w.customer },
    );
    const made: string[] = [];
    for (const [k, [amount, code]] of lines.entries())
      made.push(
        await w.create(
          `${TAXED}_lines`,
          {
            line_number: String(k + 1),
            item: 'Work',
            amount,
            ...(code && { tax_code: code }),
          },
          { parent: id },
        ),
      );
    return { id, lines: made };
  };
  const figures = async (type: string, id: string) => [
    await w.value(type, id, 'tax'),
    await w.value(type, id, 'total'),
  ];
  for (const [code, tax, total] of [
    ['FIVE', '13.50', '305.10'],
    ['NONE', '0.00', '291.60'],
    ['TWELVE', '32.40', '324.00'],
  ] as const) {
    const { id } = await bill(`S34 ${code}`, [
      ['270', code],
      ['21.6', 'NONE'],
    ]);
    await w.post(`${TAXED}_action_issue`, id);
    assert.deepEqual(await figures(TAXED, id), [tax, total]);
    // Undo: the tax goes back with the invoice.
    assert.equal(await w.voided(TAXED, id), 'done');
  }
  const bare = await bill('S34 without', [
    ['270', 'FIVE'],
    ['21.6', null],
  ]);
  assert.match(
    await w.said(w.post(`${TAXED}_action_issue`, bare.id)),
    /openItem\.lineTaxCodeMissing/u,
  );

  // S2 g: 247.00 and 10 %, and one hose of 11.00 came back.
  const start = Number((await w.ledger())['1100'] ?? 0);
  const sold = await bill('S2 g', [
    ['55', 'TEN'],
    ['192', 'TEN'],
  ]);
  await w.post(`${TAXED}_action_issue`, sold.id);
  assert.deepEqual(await figures(TAXED, sold.id), ['24.70', '271.70']);
  const credit = await w.create(
    TAX_BACK,
    { name: 'One hose', currency: 'CAD', document_date: day() },
    { customer: w.customer, invoice: sold.id },
  );
  await w.create(
    `${TAX_BACK}_lines`,
    { line_number: '1', item: 'Hose', amount: '11' },
    { parent: credit, invoice_line: sold.lines[0]! },
  );
  await w.post(`${TAX_BACK}_action_issue`, credit);
  assert.deepEqual(await figures(TAX_BACK, credit), ['1.10', '12.10']);
  assert.equal(
    (Number((await w.ledger())['1100']) - start).toFixed(2),
    '259.60',
  );
}
