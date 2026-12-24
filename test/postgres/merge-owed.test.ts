// postgres-suite: postgres-248 (estimate 200 s)
/**
 * MERGE-RECORDS-1, review round 1, on PostgreSQL with record types an owner
 * built: a record in its last stage is not finished while something on it can
 * still be billed. A merge that went through would leave that money, or the
 * line, on a customer nobody can bill any more, without a word.
 *
 * Deliveries, jobs and invoices are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';

import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { fulfillmentTable } from '../../packages/postgres-provider/src/fulfillment.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import {
  BILLABLE,
  billableTypes,
  collectBillable,
} from '../helpers/billable-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import type { Pool } from 'pg';

const b = BILLABLE;
const f = b.field;
const NS = 'northstar.app:';
const JOB = `${NS}entity.custom_job`;
const JOB_LINE = `${NS}entity.custom_job_lines`;
const JOB_CLIENT = `${NS}relation.custom_job_client`;
const JOB_PARENT = `${NS}relation.custom_job_lines_parent`;
const JOB_PART = `${NS}relation.custom_job_lines_part`;
/** A business day: in the company's own time zone, never the server's. */
const day = (offset: number) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone,
  }).format(new Date(Date.now() + offset * 86_400_000));

/** A job whose lines have a stage of their own and are billed by a button
 * that asks for no stage of the job. */
const jobTypes = [
  {
    kind: 'addRecordType',
    label: 'Job',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
    ],
  },
  {
    kind: 'addLink',
    entity: JOB,
    label: 'Client',
    target: b.client,
    required: true,
  },
  {
    kind: 'declareLifecycle',
    entity: JOB,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Closed' }],
    transitions: [{ label: 'Close', from: 'Open', to: 'Closed' }],
  },
  {
    kind: 'addLineTable',
    entity: JOB,
    label: 'Lines',
    fields: [
      { label: 'Item', type: 'text' },
      {
        label: 'Amount',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
      },
    ],
  },
  { kind: 'addLink', entity: JOB_LINE, label: 'Part', target: b.part },
  {
    kind: 'declareLifecycle',
    entity: JOB_LINE,
    initial: 'To fit',
    states: [{ label: 'To fit' }, { label: 'Fitted' }],
    transitions: [{ label: 'Fit', from: 'To fit', to: 'Fitted' }],
  },
];
const billJob = {
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Bill job',
  source: JOB,
  target: {
    kind: 'bill',
    document: b.invoice,
    counterparty: JOB_CLIENT,
    currency: { fieldId: f('job_currency') },
    lines: {
      kind: 'relation',
      relation: JOB_PARENT,
      amount: f('job_lines_amount'),
      role: { roleId: 'northstar.ledger:role.revenue' },
      copy: [{ from: f('job_lines_item'), to: f('invoice_lines_item') }],
    },
    earned: { kind: 'pressDay' },
  },
};

/** Two changes in all: the customer, the part and the invoice; then what is
 * billed onto it (a delivery by Collect, a job by its own button). */
const changes = () => {
  const [masters, sources] = billableTypes();
  const collect = collectBillable() as {
    target: { sources: { entity: string }[] };
  };
  const delivery = sources.patches.findIndex(
    (p) => (p as { label?: string }).label === 'Delivery',
  );
  return [
    masters,
    {
      kind: 'changeSet',
      patches: [
        ...sources.patches.slice(delivery),
        {
          ...collect,
          target: {
            ...collect.target,
            sources: collect.target.sources.filter(
              (s) => s.entity === b.delivery,
            ),
          },
        },
        ...jobTypes,
        billJob,
      ],
    },
  ];
};

type App = Awaited<ReturnType<typeof startComposedApplication>>;
let app: App;
let pool: Pool;
let world: ReturnType<typeof worldOver>;
let storage: StorageTargetPayloadV1;
let release = () => {};
let closed: Promise<void> = Promise.resolve();
before(
  async () => {
    await new Promise<void>((ready, failed) => {
      closed = withEphemeralPostgres(
        'merge-owed',
        async ({ connection, pool: owner }) => {
          pool = owner;
          const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'merge-owed',
          };
          app = await startComposedApplication({ ...options, port: 0 });
          const opened = await openCustomizeService(options);
          try {
            for (const change of changes()) {
              const drafted = await opened.service.draft(
                change,
                'visualBuilder',
              );
              assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
              await opened.service.approve(drafted.patchId);
              const live = await opened.service.activate(drafted.patchId);
              assert.equal(live.status, 'activated');
            }
            world = worldOver(app.runtime, String(connection.database));
            await startBooks();
            storage = (
              await pool.query<{ plan: StorageTargetPayloadV1 }>(
                `SELECT convert_from(blob.canonical_bytes,'UTF8')::jsonb AS plan
                   FROM platform.active_release_pointers p
                   JOIN platform.tenant_release_projection_links l USING (tenant_id,environment_id,release_id)
                   JOIN platform.tenant_release_chunk_links c USING (tenant_id,environment_id,release_id,projection_instance_id)
                   JOIN platform.release_artifact_blobs blob ON blob.content_hash=c.chunk_hash AND blob.artifact_kind='projectionChunk'
                  WHERE p.tenant_id=$1 AND l.projection_family_id='northstar.compiler:projection-family.storage-target'`,
                [app.runtime.identity.tenantId],
              )
            ).rows[0]!.plan;
            ready();
            await new Promise<void>((done) => {
              release = done;
            });
          } finally {
            await opened.close();
            await app.close();
          }
        },
        LINEAGE_INSTALL_VOLUME,
      );
      closed.catch(failed);
    });
  },
  { timeout: 600_000 },
);
after(async () => {
  release();
  await closed;
});

async function startBooks() {
  const { tenantId, environmentId } = app.runtime.identity;
  await pool.query(
    "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
    [tenantId, environmentId, COMPANY],
  );
  await pool.query(
    'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
    [tenantId, environmentId, COMPANY],
  );
  for (const [code, kind] of [
    ['1100', 'receivable'],
    ['4000', 'revenue'],
    ['4500', 'other_income'],
  ] as const)
    await pool.query(
      'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$5)',
      [
        tenantId,
        environmentId,
        COMPANY,
        randomUUID(),
        code,
        `northstar.ledger:role.${kind}`,
      ],
    );
}

const entityOf = (entityId: string) =>
  storage.entities.find((e) => e.entityId === entityId)!;
const table = (entityId: string) => fulfillmentTable(entityOf(entityId));
const revision = async (entityId: string, recordId: string) =>
  Number(
    (
      await pool.query<{ revision: string }>(
        `SELECT revision::text FROM ${table(entityId)} WHERE record_id=$1`,
        [recordId],
      )
    ).rows[0]!.revision,
  );
const create = async (
  local: string,
  values: Record<string, string>,
  relations: Record<string, string> = {},
  company = true,
) => {
  const recordId = randomUUID();
  const made = await world.invoke(`custom_${local}_create`, {
    recordId,
    ...(company && { legalEntityId: COMPANY }),
    values: Object.fromEntries(
      Object.entries(values).map(([k, v]) => [f(`${local}_${k}`), v]),
    ),
    relations,
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  return recordId;
};
const move = async (local: string, recordId: string, action: string) => {
  const moved = await world.invoke(`custom_${local}_action_${action}`, {
    recordId,
    expectedRevision: await revision(`${NS}entity.custom_${local}`, recordId),
  });
  assert.equal(moved.outcome, 'succeeded');
};
const client = (name: string) => create('client', { name }, {}, false);
const part = (name: string) => create('part', { name, price: '1' }, {}, false);
const delivery = async (who: string, name: string) => {
  const id = await create(
    'delivery',
    { name, currency: 'CAD', qty: '5', rate: '100', delivered_on: day(-3) },
    { [b.deliveryClient]: who },
  );
  await move('delivery', id, 'deliver');
  return id;
};
const job = async (
  who: string,
  name: string,
  amount: string,
  close: boolean,
  fitted?: string,
) => {
  const id = await create(
    'job',
    { name, currency: 'CAD' },
    { [JOB_CLIENT]: who },
  );
  const line = await create(
    'job_lines',
    { item: 'Work', amount, line_number: '1' },
    { [JOB_PARENT]: id, ...(fitted && { [JOB_PART]: fitted }) },
  );
  await move('job_lines', line, 'fit');
  if (close) await move('job', id, 'close');
  return id;
};
const press = async (local: string, recordId: string, button: string) => {
  const result = await world.invoke(`custom_${local}_${button}_generate`, {
    recordId,
    expectedRevision: await revision(`${NS}entity.custom_${local}`, recordId),
  });
  return result.capabilityResult as { documentId: string; drafted: number };
};
const invoiceLines = async (invoiceId: string) => {
  const parent = storage.relations.find(
    (r) => r.relationId === b.invoiceLinesParent,
  )!.relationColumn.physicalName;
  return (
    await pool.query<{ recordId: string; revision: number }>(
      `SELECT record_id::text AS "recordId", revision::int AS revision FROM ${table(b.invoiceLines)}
        WHERE "${parent}"=$1 AND archived_at IS NULL`,
      [invoiceId],
    )
  ).rows;
};
const issue = async (invoiceId: string, total: string) => {
  const dated = await world.invoke('custom_invoice_update', {
    recordId: invoiceId,
    expectedRevision: await revision(b.invoice, invoiceId),
    patch: { [f('invoice_document_date')]: day(0) },
  });
  assert.equal(dated.outcome, 'succeeded');
  const issued = await world.invoke('custom_invoice_action_issue', {
    recordId: invoiceId,
    expectedRevision: await revision(b.invoice, invoiceId),
    arguments: {
      total,
      postingDigest: (
        await previewPosting(
          pool,
          world,
          'custom_invoice_action_issue',
          invoiceId,
        )
      ).postingDigest,
      lineSetDigest: openItemLineSetDigest(await invoiceLines(invoiceId)),
    },
  });
  assert.equal(issued.outcome, 'succeeded');
};
const preview = async (
  entityId: string,
  duplicateId: string,
  keepId: string,
) => {
  const answer = await app.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    (view: RequestRuntimeView) =>
      app.runtime.recordMerges.preview(view, { entityId, duplicateId, keepId }),
  );
  assert.ok(answer.kind === 'preview', JSON.stringify(answer));
  return answer;
};
/** What stands in the way: type and record, or nothing. */
const inTheWay = async (entityId: string, one: string, other: string) => {
  const { blockers, guards, confirmation } = await preview(
    entityId,
    one,
    other,
  );
  assert.deepEqual(guards, []);
  assert.equal(confirmation === null, blockers.length > 0);
  return blockers
    .flatMap((group) => group.shown.map((s) => [group.entityId, s.recordId]))
    .sort();
};

test('a delivery that is delivered but not billed is named, until its invoice is issued', async () => {
  const [old, kept] = [await client('Alder'), await client('Alder Ltd')];
  const delivered = await delivery(old, 'Pump x5');
  assert.deepEqual(
    await inTheWay(b.client, old, kept),
    [[b.delivery, delivered]],
    '500.00 delivered and not billed was taken for finished',
  );
  const invoice = await create(
    'invoice',
    {
      name: 'June',
      currency: 'CAD',
      period_from: day(-20),
      period_to: day(-1),
    },
    { [b.invoiceClient]: old },
  );
  assert.equal((await press('invoice', invoice, 'collect')).drafted, 1);
  // On a draft it is not billed yet, and the draft can still be withdrawn.
  assert.deepEqual(
    await inTheWay(b.client, old, kept),
    [
      [b.delivery, delivered],
      [b.invoice, invoice],
    ].sort(),
  );
  await issue(invoice, '500');
  assert.deepEqual(await inTheWay(b.client, old, kept), [[b.invoice, invoice]]);
});

test('a closed job whose lines are not billed is named, and one with nothing to bill is not', async () => {
  const [old, kept] = [await client('Birch'), await client('Birch Ltd')];
  await job(old, 'Free visit', '0', true);
  assert.deepEqual(await inTheWay(b.client, old, kept), []);
  const owed = await job(old, 'Repair', '120', true);
  assert.deepEqual(
    await inTheWay(b.client, old, kept),
    [[JOB, owed]],
    'a closed job that was never billed was taken for finished',
  );
  const { documentId } = await press('job', owed, 'invoice');
  await issue(documentId, '120');
  assert.deepEqual(await inTheWay(b.client, old, kept), [
    [b.invoice, documentId],
  ]);
});

test('an open or unbilled record does not merge away with its own lines', async () => {
  const who = await client('Cedar');
  const kept = await job(who, 'Kept job', '0', true);
  const open = await job(who, 'Open job', '0', false);
  assert.deepEqual(
    await inTheWay(JOB, open, kept),
    [[JOB, open]],
    'an open job merged away with its lines',
  );
  const unbilled = await job(who, 'Unbilled job', '80', true);
  assert.deepEqual(
    await inTheWay(JOB, unbilled, kept),
    [[JOB, unbilled]],
    'a job with 80.00 to bill merged away',
  );
  await move('job', open, 'close');
  assert.deepEqual(await inTheWay(JOB, open, kept), []);
  // A clock on one of its own lines, stored as the clock stores it, counts.
  const parent = storage.relations.find((r) => r.relationId === JOB_PARENT)!
    .relationColumn.physicalName;
  const clocks = await pool.connect();
  try {
    await clocks.query("SET session_replication_role='replica'");
    await clocks.query(
      `INSERT INTO platform.time_entry_heads(tenant_id,environment_id,entry_id,revision,state,principal_id,block_id,entity_id,record_id,company_id,started_at)
     SELECT tenant_id,environment_id,entry_id,revision,state,principal_id,'b',$1,record_id,$2,clock_timestamp()
       FROM (SELECT tenant_id,environment_id,record_id,gen_random_uuid() AS entry_id,1 AS revision,'open' AS state,gen_random_uuid() AS principal_id
         FROM ${table(JOB_LINE)} WHERE "${parent}"=$3) line`,
      [JOB_LINE, COMPANY, open],
    );
    assert.deepEqual(
      await inTheWay(JOB, open, kept),
      [[JOB, open]],
      'a clock that runs on its own line was not seen',
    );
    await clocks.query('DELETE FROM platform.time_entry_heads');
  } finally {
    await clocks.query('RESET session_replication_role');
    clocks.release();
  }
  const { lines } = await preview(JOB, open, kept);
  assert.deepEqual(
    lines.map((one) => one.count),
    [1],
    'the lines that stay behind are not said',
  );
  const { confirmation } = await preview(JOB, open, kept);
  const merged = await app.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    (view: RequestRuntimeView) =>
      app.runtime.recordMerges.confirm(view, {
        entityId: JOB,
        duplicateId: open,
        keepId: kept,
        ...confirmation!,
        requestKey: randomUUID(),
      }),
  );
  assert.equal(merged.kind, 'merged', JSON.stringify(merged));
});

test('a line in its last stage never hides the open record it is on', async () => {
  const [old, kept] = [await part('Seal old'), await part('Seal')];
  const who = await client('Dogwood');
  const open = await job(who, 'Fitting', '0', false, old);
  assert.deepEqual(
    await inTheWay(b.part, old, kept),
    [[JOB, open]],
    'the stage of a line hid its open job',
  );
  await move('job', open, 'close');
  assert.deepEqual(await inTheWay(b.part, old, kept), []);
});

test('billing never drafts an invoice for a customer who is being archived at the same moment', async () => {
  const who = await client('Elm');
  const owed = await job(who, 'Late bill', '60', true);
  const other = await pool.connect();
  const drafts = async () =>
    (
      await pool.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM ${table(b.invoice)} WHERE "${
          storage.relations.find((r) => r.relationId === b.invoiceClient)!
            .relationColumn.physicalName
        }"=$1`,
        [who],
      )
    ).rows[0]!.n;
  try {
    // What the archive of a merge does, held open on its own connection.
    await other.query('BEGIN');
    await other.query(
      `UPDATE ${table(b.client)} SET archived_at=clock_timestamp(), revision=revision+1 WHERE record_id=$1`,
      [who],
    );
    const { rows } = await other.query<{ pid: number }>(
      'SELECT pg_backend_pid() AS pid',
    );
    const pressed = press('job', owed, 'invoice').then(
      () => 'drafted',
      (error: unknown) => (error as Error).message,
    );
    await waitsFor(pool, rows[0]!.pid, pressed);
    await other.query('COMMIT');
    assert.match(
      await pressed,
      /archived or merged into another one, so nothing was drafted/u,
    );
  } finally {
    await other.query('ROLLBACK').catch(() => undefined);
    other.release();
  }
  assert.equal(await drafts(), 0, 'a live draft names an archived customer');
});

test('INVOICE-WORDS-1: a merge and a press that drafts its lines again never wait for each other in a circle', async () => {
  const kept = await client('Fir Ltd');
  for (const first of ['press', 'merge'] as const) {
    const who = await client(`Fir ${first}`);
    const { confirmation } = await preview(b.client, who, kept);
    const owed = await job(who, 'Repair', '60', true);
    const { documentId } = await press('job', owed, 'invoice');
    // Its line moved on: the press takes the old one off, with its words.
    await pool.query(
      `UPDATE ${table(JOB_LINE)} SET revision=revision+1 WHERE "${
        storage.relations.find((r) => r.relationId === JOB_PARENT)!
          .relationColumn.physicalName
      }"=$1`,
      [owed],
    );
    const other = await pool.connect();
    const run = {
      press: () =>
        press('job', owed, 'invoice').then(
          ({ drafted }) => `drafted ${String(drafted)}`,
          (error: unknown) => (error as Error).message,
        ),
      merge: () =>
        app.runtime.entry
          .run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view: RequestRuntimeView) =>
              app.runtime.recordMerges.confirm(view, {
                entityId: b.client,
                duplicateId: who,
                keepId: kept,
                ...confirmation!,
                requestKey: randomUUID(),
              }),
          )
          .then(
            ({ kind }) => kind,
            (error: unknown) => (error as Error).message,
          ),
    };
    /** Until this many wait, or the last one ended without waiting. */
    const waiting = async (people: number, last: Promise<unknown>) => {
      let done = false;
      void last.then(() => {
        done = true;
      });
      for (let tries = 0; tries < 200 && !done; tries++) {
        const { rows } = await pool.query<{ n: number }>(
          'SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND cardinality(pg_blocking_pids(pid)) > 0',
        );
        if (rows[0]!.n >= people) return;
        await new Promise((next) => setTimeout(next, 50));
      }
    };
    const second = first === 'press' ? 'merge' : 'press';
    try {
      // Both arrive while somebody else holds the customer.
      await other.query('BEGIN');
      await other.query(
        `SELECT 1 FROM ${table(b.client)} WHERE record_id=$1 FOR UPDATE`,
        [who],
      );
      const one = run[first]();
      await waiting(1, one);
      const two = run[second]();
      await waiting(2, two);
      await other.query('COMMIT');
      const answers = { [first]: await one, [second]: await two };
      assert.equal(answers.press, 'drafted 1', JSON.stringify(answers));
      assert.equal(
        answers.merge,
        'preview',
        'a customer with an open draft was merged away',
      );
    } finally {
      await other.query('ROLLBACK').catch(() => undefined);
      other.release();
    }
    assert.equal((await invoiceLines(documentId)).length, 1);
    assert.deepEqual(
      (
        await pool.query<{ gone: boolean }>(
          `SELECT archived_at IS NOT NULL AS gone FROM ${table(b.client)} WHERE record_id=$1`,
          [who],
        )
      ).rows,
      [{ gone: false }],
    );
  }
});

/** Until somebody waits for `pid`, or the press ended without waiting. */
async function waitsFor(db: Pool, pid: number, ended: Promise<unknown>) {
  let done = false;
  void ended.then(() => {
    done = true;
  });
  for (let tries = 0; tries < 200 && !done; tries++) {
    const { rowCount } = await db.query(
      'SELECT 1 FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))',
      [pid],
    );
    if (rowCount) return;
    await new Promise((next) => setTimeout(next, 50));
  }
}
