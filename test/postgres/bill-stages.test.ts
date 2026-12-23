// postgres-suite: postgres-265 (estimate 100 s)
/**
 * BILL-LINES-STAGE-1 on PostgreSQL: in which stages a record's lines and its
 * clocked time are billed. Pressed by Ben Okafor, a buyer, not the owner.
 *
 * - "Jobs": the form's own order with lines, an invoice and clocked time. Its
 *   design names no stage: Cancelled (no action leaves it, meaning Blocked) is
 *   not billed, by "Bill lines" or by "Bill time"; Closed still is.
 * - "Orders": the owner ticked Open and Closed; Cancelled can be reopened.
 * - "Tasks": the owner ticked Open, Time approved and Closed for the lines, and
 *   time is billed once it is approved, both onto one invoice type; no action
 *   leaves Cancelled (review round 1).
 *
 * Jobs and orders are test words only.
 */
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  customPermissionBindings,
  draftLinkedDocument,
  draftLineBilling,
  lineBillingKey,
  lineBillingTargets,
} from '../../packages/customization/src/index.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  BEFORE_BUTTONS,
  BILL,
  JOB,
  timeBillingAuthored,
  timeButton,
} from '../helpers/time-billing-fixture.js';
import {
  field,
  TIME,
  timeBillingWorld,
  type Pressed,
} from '../helpers/time-billing-world.js';
import { outcome } from '../helpers/time-clock-world.js';

const ORDER = 'custom_orders';
const LINES = `${JOB}_customer_bill_generate`;
const ORDER_LINES = `${ORDER}_customer_bill_generate`;
const TASK = 'custom_tasks';
const TASK_LINES = `${TASK}_customer_bill_generate`;
const state = (local: string) => `${NS}:state.${local}`;
const BY_HAND =
  'To bill what is still owed, type an invoice for its customer by hand.';

function release() {
  const { authored } = timeBillingAuthored(BEFORE_BUTTONS, [
    (now) =>
      timeButton(now, JOB, {
        rate: JSON.stringify({
          via: `${NS}:relation.${JOB}_customer`,
          fieldId: `${NS}:field.custom_party_hourly_rate`,
        }),
        rounding: 'exact',
        detail: 'total',
        approvedStates: undefined,
      }),
    (now) =>
      draftLinkedDocument(
        now,
        `${NS}:entity.location`,
        'Orders',
        'exactDecimal',
        {
          linesLabel: 'Order lines',
          valueLabel: 'Quantity',
          columns: [{ label: 'Charge', format: 'money' }],
          headerReference: {
            label: 'Customer',
            target: `${NS}:entity.party`,
          },
          reference: { label: 'Product', target: `${NS}:entity.item` },
          stock: 'demandAndTake',
        },
      ),
    () => ({
      kind: 'extendLifecycle',
      entity: `${NS}:entity.${ORDER}`,
      states: [],
      transitions: [{ label: 'Reopen', from: 'Cancelled', to: 'Open' }],
    }),
    (now) => {
      const targets = lineBillingTargets(now).filter(
        (t) =>
          t.source === `${NS}:entity.${ORDER}` &&
          t.document === `${NS}:entity.${BILL}`,
      );
      assert.equal(targets.length, 1);
      return draftLineBilling(
        targets,
        lineBillingKey(targets[0]!),
        'Bill order',
        {},
        [state(`${ORDER}_closed`), state(`${ORDER}_open`)],
      ).member;
    },
    (now) =>
      draftLinkedDocument(
        now,
        `${NS}:entity.location`,
        'Tasks',
        'exactDecimal',
        {
          linesLabel: 'Task lines',
          valueLabel: 'Quantity',
          columns: [{ label: 'Charge', format: 'money' }],
          headerReference: {
            label: 'Customer',
            target: `${NS}:entity.party`,
          },
          reference: { label: 'Product', target: `${NS}:entity.item` },
          stock: 'demandAndTake',
          timeEntries: true,
        },
      ),
    () => ({
      kind: 'extendLifecycle',
      entity: `${NS}:entity.${TASK}`,
      states: [{ label: 'Time approved', role: 'inProgress' }],
      transitions: [
        { label: 'Approve time', from: 'Open', to: 'Time approved' },
        { label: 'Close approved', from: 'Time approved', to: 'Closed' },
        { label: 'Withdraw approval', from: 'Time approved', to: 'Open' },
      ],
    }),
    (now) => {
      const targets = lineBillingTargets(now).filter(
        (t) =>
          t.source === `${NS}:entity.${TASK}` &&
          t.document === `${NS}:entity.${BILL}`,
      );
      assert.equal(targets.length, 1);
      return draftLineBilling(
        targets,
        lineBillingKey(targets[0]!),
        'Bill lines',
        {},
        ['open', 'time_approved', 'closed'].map((s) => state(`${TASK}_${s}`)),
      ).member;
    },
    (now) =>
      timeButton(now, TASK, {
        rate: JSON.stringify({
          via: `${NS}:relation.${TASK}_customer`,
          fieldId: `${NS}:field.custom_party_hourly_rate`,
        }),
        rounding: 'exact',
        detail: 'total',
        approvedStates: [state(`${TASK}_time_approved`)],
      }),
  ]);
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
}

const open = async (databaseUrl: string, database: string) => {
  const tenantSlug = 'bill-stages';
  const compiled = release();
  const app = await startComposedApplication({
    compiledApplication: compiled,
    databaseUrl,
    tenantSlug,
    port: 0,
  });
  const s = await timeBillingWorld(
    tenantSlug,
    compiled,
    Object.assign(worldOver(app.runtime, database, databaseUrl, tenantSlug), {
      close: () => app.close(),
    }),
  );
  await s.invoke('party_update', {
    recordId: s.customer,
    expectedRevision: await s.revisionOf('party', s.customer),
    patch: { [field('custom_party_hourly_rate')]: '60' },
  });
  const { ben } = s.w;
  const press = (local: string, recordId: string, operation: string) =>
    s.press(local, recordId, ben, operation);
  /** Why the press was refused, or 'succeeded'. */
  const pressed = (local: string, recordId: string, operation: string) =>
    outcome(press(local, recordId, operation));
  const order = async (
    name: string,
    charges: readonly string[],
    type = ORDER,
  ) => {
    const recordId = await s.made(
      type,
      { name, currency: 'CAD' },
      { customer: s.customer, location: s.location },
    );
    for (const [at, charge] of charges.entries())
      await s.made(
        `${type}_lines`,
        {
          line_number: String(at + 1),
          description: `Part ${String(at + 1)}`,
          quantity: '1',
          charge,
        },
        { parent: recordId, product: s.product },
      );
    return recordId;
  };
  const words = (html: string) =>
    html
      .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gu, ' ')
      .replace(/<[^>]+>/gu, ' ')
      .replace(/&#39;/gu, "'")
      .replace(/&quot;/gu, '"')
      .replace(/\s+/gu, ' ');
  /** One page as sent, and as a person reads it. */
  const sent = async (
    local: string,
    recordId: string,
    body?: Record<string, string>,
  ) => {
    const page = new URL('/', app.baseUrl);
    page.searchParams.set('surface', `${NS}:surface.${local}_detail`);
    page.searchParams.set('record', recordId);
    page.searchParams.set(
      `${NS}:parameter.${local}_get_legal_entity_scope`,
      COMPANY,
    );
    const answer = await fetch(page, {
      redirect: 'manual',
      headers: {
        origin: page.origin,
        cookie: 'northstar-demo-actor=buyer',
      },
      ...(body && { method: 'POST', body: new URLSearchParams(body) }),
    });
    return answer.text();
  };
  const request = async (...asked: Parameters<typeof sent>) =>
    words(await sent(...asked));
  /** What Ben reads after he confirms Issue on the page he was shown. */
  const issued = async (documentId: string) => {
    const review = await sent(BILL, documentId, {
      operationId: `${NS}:operation.${BILL}_action_issue`,
      recordId: documentId,
      expectedRevision: String(await s.revisionOf(BILL, documentId)),
    });
    const fields = [...review.matchAll(/<input type="hidden"[^>]*>/gu)].map(
      ([tag]) =>
        ['name', 'value'].map((key) =>
          (new RegExp(`${key}="([^"]*)"`, 'u').exec(tag)?.[1] ?? '')
            .replace(/&quot;/gu, '"')
            .replace(/&amp;/gu, '&'),
        ),
    );
    assert.ok(fields.length, 'the review of Issue has no form');
    return request(BILL, documentId, Object.fromEntries(fields));
  };
  /** What Ben reads before he confirms a step of the record. */
  const confirming = async (local: string, recordId: string, action: string) =>
    request(local, recordId, {
      operationId: `${NS}:operation.${local}_action_${action}`,
      recordId,
      expectedRevision: String(await s.revisionOf(local, recordId)),
    });
  const task = async (name: string, charges: readonly string[]) => {
    const recordId = await order(name, charges, TASK);
    await s.move(TASK, recordId, 'open');
    return recordId;
  };
  /** The live lines of a table a record is the parent of. */
  const linesOf = (table: string, recordId: string) =>
    s.w.world.list(`${NS}:query.${table}_list`, {
      parentScope: { recordId, relationId: `${NS}:relation.${table}_parent` },
    });
  /** Somebody removes a record or a line by hand. */
  const archive = async (local: string, recordId: string) =>
    s.invoke(`${local}_archive`, {
      recordId,
      expectedRevision: await s.revisionOf(local, recordId),
    });
  /** Somebody takes the lines of an amount (all of them) off a draft. */
  const offDraft = async (documentId: string, amount?: number) => {
    for (const { recordId, values } of await linesOf(
      `${BILL}_lines`,
      documentId,
    ))
      if (
        amount === undefined ||
        Number(values[field(`${BILL}_lines_amount`)]) === amount
      )
        await archive(`${BILL}_lines`, recordId);
  };
  /** The draft gets the company's day, as Issue asks for one. */
  const dated = async (documentId: string) => {
    const { rows } = await s.w.admin.query<{ day: string }>(
      'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
      [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
    );
    await s.invoke(`${BILL}_update`, {
      recordId: documentId,
      expectedRevision: await s.revisionOf(BILL, documentId),
      patch: { [field(`${BILL}_document_date`)]: rows[0]!.day },
    });
  };
  return {
    s,
    press,
    pressed,
    order,
    task,
    archive,
    offDraft,
    dated,
    page: request,
    confirming,
    issued,
  };
};
let shared: ReturnType<typeof open> | undefined;
let finish: (() => void) | undefined;
let running: Promise<unknown> | undefined;
/** The file's one database and application, for all its tests. */
const shop = () =>
  (shared ??= new Promise((ready, failed) => {
    running = withEphemeralPostgres(
      'bill-stages',
      async ({ connection }) => {
        const database = String(connection.database);
        const x = await open(
          `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${database}`,
          database,
        );
        ready(x);
        await new Promise<void>((done) => (finish = done));
        await x.s.w.close();
      },
      LINEAGE_INSTALL_VOLUME,
    ).catch(failed);
  }));
after(async () => {
  finish?.();
  await running;
});

const suppliedLive = async (
  { s }: Awaited<ReturnType<typeof open>>,
  recordId: string,
) =>
  Number(
    (
      await s.w.admin.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM platform.open_item_supplied_lines
          WHERE released_at IS NULL AND supply_key LIKE '%' || $1 || '%'`,
        [recordId],
      )
    ).rows[0]!.n,
  );

test('a cancelled record whose design names no stage is not billed by its lines, and every place says so', async () => {
  const x = await shop();
  const { s } = x;
  const job = await s.job('Job C1');
  const before = await x.page(JOB, job);
  assert.doesNotMatch(before, /nothing more is billed/u);
  const warned = await x.confirming(JOB, job, 'cancel');
  assert.match(
    warned,
    /Not billed yet: CAD 45\.00 before tax\. After this “Bill lines” bills nothing more for this record\. Press “Bill lines” first if something is still owed\./u,
    'cancelling does not say what is not billed yet',
  );
  assert.match(
    warned,
    /After this “Bill time” bills nothing more for this record, time clocked on it included\./u,
  );
  assert.doesNotMatch(await x.confirming(JOB, job, 'close'), /bills nothing/u);
  await s.move(JOB, job, 'cancel');
  assert.match(
    await x.pressed(JOB, job, LINES),
    /Job C1 is Cancelled: nothing more is billed\. To bill what is still owed, type an invoice for its customer by hand\./u,
    'a cancelled record was billed by its lines',
  );
  assert.equal(await suppliedLive(x, job), 0);
  const page = await x.page(JOB, job);
  assert.ok(
    page.includes(`is Cancelled: nothing more is billed. ${BY_HAND}`),
    'the record page does not say that it is not billed',
  );
});

test('a finished record is billed as before', async () => {
  const x = await shop();
  const job = await x.s.job('Job F1');
  await x.s.move(JOB, job, 'close');
  assert.doesNotMatch(await x.page(JOB, job), /is billed|bill it once/u);
  assert.equal(
    (await x.press(JOB, job, LINES)).drafted,
    1,
    'a closed record is not billed any more',
  );
});

test('time clocked on a cancelled record is not billed', async () => {
  const x = await shop();
  const { s } = x;
  const job = await s.job('Job T1');
  await s.clocked(s.w.ben, JOB, job, '2025-01-06T16:00:00Z', 60);
  await s.move(JOB, job, 'cancel');
  assert.match(
    await x.pressed(JOB, job, TIME(JOB)),
    /Job T1 is Cancelled: nothing more is billed\./u,
    'time on a cancelled record was billed',
  );
  const other = await s.job('Job T2');
  await s.clocked(s.w.ben, JOB, other, '2025-01-07T16:00:00Z', 60);
  await s.move(JOB, other, 'close');
  assert.equal((await x.press(JOB, other, TIME(JOB))).drafted, 1);
});

test('a draft made before the cancellation stays, Issue names the record, and what was issued stays billed', async () => {
  const x = await shop();
  const { s } = x;
  const job = await s.job('Job D1');
  const { documentId } = await x.press(JOB, job, LINES);
  // Everything is drafted: nothing is lost, so the lines are not mentioned.
  assert.doesNotMatch(await x.confirming(JOB, job, 'cancel'), /“Bill lines”/u);
  const issuing = async () => x.confirming(BILL, documentId!, 'issue');
  assert.doesNotMatch(await issuing(), /made before that/u);
  await s.move(JOB, job, 'cancel');
  assert.match(
    await x.pressed(JOB, job, LINES),
    /Job D1 is Cancelled: nothing more is billed\./u,
  );
  assert.equal(await suppliedLive(x, job), 1, 'the press took a draft line');
  const { rows } = await s.w.admin.query<{ day: string }>(
    'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
    [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
  );
  await s.invoke(`${BILL}_update`, {
    recordId: documentId,
    expectedRevision: await s.revisionOf(BILL, documentId!),
    patch: { [field(`${BILL}_document_date`)]: rows[0]!.day },
  });
  assert.match(
    await issuing(),
    /Job D1 is Cancelled\. This draft was made before that\. Issue it only if the customer still owes it\./u,
    'Issue does not name the cancelled record',
  );
  assert.equal((await s.issue(documentId!, '45')).outcome, 'succeeded');
  assert.match(
    await x.pressed(JOB, job, LINES),
    /Job D1 is Cancelled: nothing more is billed\./u,
  );
  assert.equal(await suppliedLive(x, job), 1, 'what was issued is not billed');
});

test('the stages the owner chose decide, and the way back is named', async () => {
  const x = await shop();
  const { s } = x;
  const order = await x.order('Order 1', ['20', '0', '30.5']);
  const draft =
    'is Draft; bill it once it is Open or Closed. Press “Open” first.';
  assert.match(
    await x.pressed(ORDER, order, ORDER_LINES),
    new RegExp(`Order 1 ${draft.replace(/\./gu, '\\.')}`, 'u'),
    'a stage the owner did not choose was billed',
  );
  assert.ok((await x.page(ORDER, order)).includes(draft));
  await s.move(ORDER, order, 'open');
  // Cancelled can be reopened, so nothing is lost by cancelling.
  assert.doesNotMatch(
    await x.confirming(ORDER, order, 'cancel'),
    /bills nothing more/u,
  );
  const { documentId, drafted } = await x.press(ORDER, order, ORDER_LINES);
  assert.equal(drafted, 2);
  await s.move(ORDER, order, 'cancel');
  const cancelled =
    'is Cancelled; bill it once it is Open or Closed. Press “Reopen” first.';
  assert.ok((await x.page(ORDER, order)).includes(cancelled));
  const refused = await x.confirming(BILL, documentId!, 'issue');
  assert.ok(
    refused.includes(`Order 1 ${cancelled}`),
    `Issue does not say why: ${refused.slice(0, 600)}`,
  );
  // The press takes its lines off the draft, as such a limit always did.
  assert.equal((await x.press(ORDER, order, ORDER_LINES)).withdrawn, 2);
  await s.move(ORDER, order, 'reopen');
  assert.equal((await x.press(ORDER, order, ORDER_LINES)).drafted, 2);
});

test('Cancel and Bill lines at the same moment: the first one wins, in both orders', async () => {
  const x = await shop();
  const { s } = x;
  const table = `north_star_module.${physicalNameFor('table', `${NS}:entity.${JOB}`)}`;
  for (const first of ['cancel', 'bill'] as const) {
    const job = await s.job(`Job ${first} first`);
    const revision = await s.revisionOf(JOB, job);
    const holder = await s.w.admin.connect();
    const waiting = async (count: number) => {
      for (let tries = 0; tries < 200; tries += 1) {
        const { rows } = await s.w.admin.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'",
        );
        if (rows[0]!.n >= count) return;
        await new Promise((done) => setTimeout(done, 25));
      }
      assert.fail(`${String(count)} presses never met at the record`);
    };
    let bill: Promise<string> | undefined;
    let cancel: Promise<string> | undefined;
    const run = {
      bill: () =>
        (bill = outcome(
          s.w.invoke(s.w.ben.actor, LINES, {
            recordId: job,
            expectedRevision: revision,
          }),
        )),
      cancel: () =>
        (cancel = outcome(
          s.w.invoke(s.w.ana.actor, `${JOB}_action_cancel`, {
            recordId: job,
            expectedRevision: revision,
          }),
        )),
    };
    try {
      await holder.query('BEGIN');
      await holder.query(
        `SELECT 1 FROM ${table} WHERE record_id=$1 FOR UPDATE`,
        [job],
      );
      void run[first]();
      await waiting(1);
      void run[first === 'bill' ? 'cancel' : 'bill']();
      await waiting(2);
      await holder.query('COMMIT');
    } finally {
      holder.release();
    }
    assert.equal(await cancel, 'succeeded');
    if (first === 'bill') {
      assert.equal(await bill, 'succeeded');
      assert.equal(await suppliedLive(x, job), 1);
    } else {
      assert.match(
        (await bill)!,
        /Something changed while you were billing; try again\./u,
        'a record cancelled first was billed',
      );
      assert.equal(await suppliedLive(x, job), 0);
    }
  }
});

/** Written by the test: the page edits a line only in the first stage. */
const changeLines = ({ s }: Awaited<ReturnType<typeof open>>, job: string) =>
  s.w.admin.query(
    `UPDATE north_star_module.${physicalNameFor('table', `${NS}:entity.${JOB}_lines`)}
        SET revision=revision+1 WHERE tenant_id=$1 AND record_id IN (
          SELECT (sources->0->>'recordId')::uuid FROM platform.open_item_supplied_lines
           WHERE supply_key LIKE '%' || $2 || '%')`,
    [s.w.tenant, job],
  );

test('a cancelled record: a line changed after it was drafted goes from the draft, a true one stays', async () => {
  const x = await shop();
  const { s } = x;
  const job = await s.job('Job E1');
  const { documentId } = await x.press(JOB, job, LINES);
  assert.ok(documentId);
  await s.move(JOB, job, 'cancel');
  await changeLines(x, job);
  const pressed: Pressed = await x
    .press(JOB, job, LINES)
    .catch((error: unknown) =>
      assert.fail(
        `a changed line stays on a draft that Issue refuses: ${String(error)}`,
      ),
    );
  assert.deepEqual(
    [pressed.drafted, pressed.withdrawn],
    [0, 1],
    'a changed line stays on a draft that Issue refuses',
  );
  assert.match(
    pressed.notes.join(' '),
    /Removed Seal on Job E1 from its open invoice: it changed after it was drafted\. Job E1 is Cancelled: nothing more is billed\./u,
  );
});

test('Cancel names what is not drafted and the draft that can never be issued after it, and Issue then says so', async () => {
  const x = await shop();
  const { s } = x;
  // The design of the record's own "Test it yourself": no way back.
  const task = await x.task('Task A', ['45']);
  const { documentId } = await x.press(TASK, task, TASK_LINES);
  const drafted =
    /CAD 45\.00 before tax is on a draft invoice without a number yet, not issued\. Issue it first: after this it can never be issued\./u;
  const all = await x.confirming(TASK, task, 'cancel');
  assert.match(all, drafted, 'a draft that dies with the move is not named');
  assert.doesNotMatch(all, /Not billed yet/u);
  // Closed is a ticked stage: nothing is lost by closing.
  assert.doesNotMatch(
    await x.confirming(TASK, task, 'close'),
    /draft invoice|“Bill lines”/u,
  );
  // A second line that is on no draft: both are said, and only what works.
  const more = await x.task('Task A2', ['45', '10']);
  const part = await x.press(TASK, more, TASK_LINES);
  await x.offDraft(part.documentId!, 10);
  const both = await x.confirming(TASK, more, 'cancel');
  assert.match(both, drafted);
  assert.match(
    both,
    /Not billed yet: CAD 10\.00 before tax\. After this “Bill lines” bills nothing more for this record\. Press “Bill lines” and issue the invoice first if something is still owed\./u,
    'what is not drafted is not said beside the draft',
  );
  await x.dated(documentId!);
  assert.doesNotMatch(
    await x.confirming(BILL, documentId!, 'issue'),
    /Task A|no longer be issued/u,
  );
  await s.move(TASK, task, 'cancel');
  const never = `Task A is Cancelled. This draft can no longer be issued. ${BY_HAND}`;
  const dead = await x.confirming(BILL, documentId!, 'issue');
  assert.ok(
    dead.includes(never),
    `Issue does not say that it cannot be issued: ${dead.slice(0, 600)}`,
  );
  assert.doesNotMatch(dead, /Issue it only if/u);
  // And it is so: Confirm refuses it with the same words.
  const refused = await x.issued(documentId!);
  assert.ok(refused.includes(never), refused.slice(0, 900));
  assert.notEqual(await outcome(s.issue(documentId!, '45')), 'succeeded');
});

test('a move that a record can come back from says how long its draft has to wait', async () => {
  const x = await shop();
  const { s } = x;
  const order = await x.order('Order W', ['20']);
  await s.move(ORDER, order, 'open');
  await x.press(ORDER, order, ORDER_LINES);
  assert.match(
    await x.confirming(ORDER, order, 'cancel'),
    /CAD 20\.00 before tax is on a draft invoice without a number yet, not issued\. Issue it first: after this it cannot be issued until this record is Open or Closed again\./u,
  );
});

test('Issue asks only the button that made the draft: lines, time, and both', async () => {
  const x = await shop();
  const { s } = x;
  const issuing = async (documentId: string) =>
    x.confirming(BILL, documentId, 'issue');
  // Only lines, while its time is not billed yet: nothing is said of time.
  const one = await x.task('Task L', ['45']);
  const lines = await x.press(TASK, one, TASK_LINES);
  await x.dated(lines.documentId!);
  const good = await issuing(lines.documentId!);
  assert.doesNotMatch(
    good,
    /Task L|its time|cannot be issued/u,
    'a good draft is called impossible to issue',
  );
  assert.match(good, /Confirm/u);
  assert.doesNotMatch(
    await x.issued(lines.documentId!),
    /cannot be issued|not done/u,
  );
  assert.match(
    await x.page(BILL, lines.documentId!),
    /Open/u,
    'Confirm did not issue the good draft',
  );

  // Only time: billed while approved, held once the approval is withdrawn.
  const two = await x.task('Task T', []);
  await s.clocked(s.w.ben, TASK, two, '2025-02-03T16:00:00Z', 60);
  await s.move(TASK, two, 'approve_time');
  const time = await x.press(TASK, two, TIME(TASK));
  assert.equal(time.drafted, 1);
  await x.dated(time.documentId!);
  assert.doesNotMatch(await issuing(time.documentId!), /Task T/u);
  assert.match(
    await x.confirming(TASK, two, 'withdraw_approval'),
    /CAD 60\.00 before tax is on a draft invoice without a number yet, not issued\. Issue it first: after this it cannot be issued until this record is Time approved again\./u,
  );
  await s.move(TASK, two, 'withdraw_approval');
  const waits =
    /is Open; bill its time once it is Time approved\. Press “Approve time” first\. This draft cannot be issued before that\./u;
  assert.match(await issuing(time.documentId!), waits);
  assert.notEqual(
    await outcome(s.issue(time.documentId!, '60')),
    'succeeded',
    'the words refuse what Issue does not',
  );

  // Both on one draft: good while each may be, then held by its time alone.
  const three = await x.task('Task B', ['45']);
  await s.clocked(s.w.ben, TASK, three, '2025-02-04T16:00:00Z', 60);
  await s.move(TASK, three, 'approve_time');
  const first = await x.press(TASK, three, TASK_LINES);
  const second = await x.press(TASK, three, TIME(TASK));
  assert.equal(second.documentId, first.documentId);
  await x.dated(first.documentId!);
  assert.doesNotMatch(await issuing(first.documentId!), /Task B/u);
  await s.move(TASK, three, 'withdraw_approval');
  assert.match(await issuing(first.documentId!), waits);
  await s.move(TASK, three, 'approve_time');
  assert.equal((await s.issue(first.documentId!, '105')).outcome, 'succeeded');
});

const unbilledWords = (x: Awaited<ReturnType<typeof open>>) => ({
  warned: (local: string, recordId: string) =>
    x.confirming(local, recordId, 'cancel'),
  notBilled: (amount: string) =>
    new RegExp(`Not billed yet: CAD ${amount.replace('.', '\\.')} before`, 'u'),
});

test('Cancel counts as billed only what stands on a draft or an issued invoice now', async () => {
  const x = await shop();
  const { s } = x;
  const { warned, notBilled } = unbilledWords(x);
  // Without chosen stages: a line somebody took off the draft.
  const line = await s.job('Job R1');
  const one = await x.press(JOB, line, LINES);
  assert.doesNotMatch(await warned(JOB, line), /Not billed yet/u);
  await x.offDraft(one.documentId!);
  assert.match(
    await warned(JOB, line),
    notBilled('45.00'),
    'a line taken off the draft counts as billed',
  );
  // Changed since: Issue refuses it as drafted, and no press drafts it again.
  const changed = await s.job('Job R4');
  await x.press(JOB, changed, LINES);
  await changeLines(x, changed);
  assert.match(
    await warned(JOB, changed),
    notBilled('45.00'),
    'a line Issue refuses counts as billed',
  );
  // Chosen stages: a removed line is not billed, and is on no draft either.
  const task = await x.task('Task R', ['45', '10']);
  const four = await x.press(TASK, task, TASK_LINES);
  await x.offDraft(four.documentId!, 45);
  const both = await warned(TASK, task);
  assert.match(both, notBilled('45.00'));
  assert.match(both, /CAD 10\.00 before tax is on a draft invoice/u);
  // The press agrees: it drafts the removed line again, once.
  assert.equal((await x.press(TASK, task, TASK_LINES)).drafted, 1);
  const again = await warned(TASK, task);
  assert.doesNotMatch(again, /Not billed yet/u);
  assert.match(again, /CAD 55\.00 before tax is on a draft invoice/u);
});

test('Cancel does not count a removed draft or a voided invoice as billed', async () => {
  const x = await shop();
  const { s } = x;
  const { warned, notBilled } = unbilledWords(x);
  const whole = await s.job('Job R2');
  const two = await x.press(JOB, whole, LINES);
  await x.offDraft(two.documentId!);
  await x.archive(BILL, two.documentId!);
  assert.match(
    await warned(JOB, whole),
    notBilled('45.00'),
    'a removed draft counts as billed',
  );
  // Issued, then voided.
  const voided = await s.job('Job R3');
  const three = await x.press(JOB, voided, LINES);
  assert.equal((await s.issue(three.documentId!, '45')).outcome, 'succeeded');
  assert.doesNotMatch(await warned(JOB, voided), /Not billed yet/u);
  await s.invoke(`${BILL}_action_void`, {
    recordId: three.documentId,
    expectedRevision: await s.revisionOf(BILL, three.documentId!),
    arguments: {},
  });
  assert.match(await warned(JOB, voided), notBilled('45.00'));
});

test('who may not read the invoices is told that nothing more is billed, without an amount', async () => {
  const x = await shop();
  const { s } = x;
  const { w } = s;
  const job = await s.job('Job H1');
  const task = await x.task('Task H', ['45']);
  await x.press(TASK, task, TASK_LINES);
  const permission = `${NS}:permission.${BILL}_read`;
  const scope = [w.tenant, w.environment, permission];
  const taken = await w.admin.query<{ role_id: string }>(
    'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL RETURNING role_id::text',
    scope,
  );
  assert.ok(taken.rowCount);
  try {
    const warned = await x.confirming(JOB, job, 'cancel');
    assert.match(warned, /After this “Bill lines” bills nothing more/u);
    assert.doesNotMatch(
      warned,
      /Not billed yet/u,
      'an amount is shown to somebody who may not read the invoices',
    );
    const held = await x.confirming(TASK, task, 'cancel');
    assert.match(
      held,
      /This record is on a draft invoice that is not issued yet\. Issue it first: after this it can never be issued\./u,
    );
    assert.doesNotMatch(
      held,
      /45\.00/u,
      'the amount of a draft is shown to somebody who may not read it',
    );
  } finally {
    await w.admin.query(
      'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND role_id=ANY($4::uuid[])',
      [...scope, taken.rows.map((r) => r.role_id)],
    );
  }
});
