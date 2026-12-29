// postgres-suite: postgres-331 (estimate 345 s)
/**
 * MERGE-RECORDS-1, review round 3, on PostgreSQL with record types an owner
 * drafts by the two rental forms: "nothing is due yet" is not billed. A record
 * closed while its unit is out, or while its time still runs, keeps its
 * customer from being merged away and says when it is billed next; the
 * billing and booking engines answer, with a price rule and without one.
 *
 * Hires and tools are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test, { after, before } from 'node:test';

import pg, { type Pool } from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  applyCustomizationPatches,
  draftBookedRecord,
  draftPriceRule,
  draftSettlement,
  type CustomizationPatch,
  type PriceRuleChoice,
} from '../../packages/customization/src/index.js';
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { buttonStep } from '../helpers/as-saved.js';
import { engineHttp, placedButton } from '../helpers/engine-press.js';
import { hireInvoices } from '../helpers/hire-invoices.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { pageText } from '../helpers/visible-text.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app:';
const PARTY = `${NS}entity.party`;
const ZONE = 'America/Edmonton';
const HOUR = 3_600_000;
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

/** One record type for each way of billing time, and one without a rule. */
const TYPES = {
  days28: { label: 'Hires', schedule: 'days28' },
  days7: { label: 'Short hires', schedule: 'days7' },
  month: { label: 'Long hires', schedule: 'month' },
  card: { label: 'Card hires', schedule: 'days28', card: true },
  /** The booked form with its own stages: Quote to Closed, or Cancelled. */
  staged: { label: 'Contract hires', schedule: 'days28', staged: true },
  /** Charged from the agreed start, also when it goes out earlier. */
  early: { label: 'Early hires', schedule: 'days28', early: true },
  free: { label: 'Loans', schedule: null },
} as const;
type Kind = keyof typeof TYPES;
const localOf = (kind: Kind) =>
  'custom_' + TYPES[kind].label.toLowerCase().replace(' ', '_');

const slotOf = (kind: Kind) =>
  TYPES[kind].label.toLowerCase().replace(' ', '_') + '_tools';

const parts = (at: number) =>
  Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(at))
      .map((x) => [x.type, x.value]),
  );
/** The civil day `offset` days from today in the billing zone. */
const day = (offset: number, months = 0) => {
  const p = parts(Date.now());
  const at = new Date(
    Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) + offset),
  );
  if (months) {
    const date = at.getUTCDate();
    at.setUTCDate(1);
    at.setUTCMonth(at.getUTCMonth() + months + 1, 0);
    at.setUTCDate(Math.min(date, at.getUTCDate()));
  }
  return at.toISOString().slice(0, 10);
};
const long = (civil: string) =>
  new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(civil + 'T00:00:00Z'));
const words = pageText;

let app: Awaited<ReturnType<typeof startComposedApplication>>;
let pool: Pool;
let world: ReturnType<typeof worldOver>;
let databaseUrl: string;
let invoices: ReturnType<typeof hireInvoices> | undefined;
let release = () => {};
let closed: Promise<void> = Promise.resolve();

function design(): readonly CustomizationPatch[] {
  let authored = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const members: CustomizationPatch[] = [];
  const add = (change: CustomizationPatch) => {
    const applied = applyCustomizationPatches(
      authored,
      [change],
      undefined,
      true,
    );
    assert.ok(applied.status === 'applied', JSON.stringify(applied));
    authored = applied.authored as Row;
    members.push(...(change.kind === 'changeSet' ? change.patches : [change]));
  };
  for (const [index, kind] of (Object.keys(TYPES) as Kind[]).entries()) {
    const type = TYPES[kind];
    const local = localOf(kind);
    add(
      draftBookedRecord(authored, {
        label: type.label,
        customer: { target: PARTY, label: 'Customer' },
        booked: { newLabel: `${type.label} tools` },
        ...('staged' in type && { stages: true as const }),
      }),
    );
    if (!('staged' in type))
      add({
        kind: 'declareLifecycle',
        entity: `${NS}entity.${local}`,
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Closed' }],
        transitions: [{ label: 'Close', from: 'Open', to: 'Closed' }],
      } as CustomizationPatch);
    if (type.schedule === null) continue;
    add(
      draftPriceRule(authored, {
        record: `${NS}entity.${local}`,
        name: `${type.label} rates`,
        unit: 'day',
        ...('card' in type && { also: ['week', 'fourWeek'] }),
        schedule: type.schedule,
        currency: 'CAD',
        customer: `${NS}relation.${local}_customer`,
        currencyField: `${NS}field.${local}_currency`,
        start: `${NS}field.${local}_starts_at`,
        end: `${NS}field.${local}_ends_at`,
        zone: ZONE,
        slot: `${NS}slot.${local}_${slotOf(kind)}`,
        early: 'actualEnd',
        ...('early' in type && { earlyStart: 'agreedStart' as const }),
        invoice:
          index === 0
            ? { newLabel: 'Hire invoice', prefix: 'HI' }
            : { target: NS + 'entity.custom_hire_invoice' },
      } satisfies PriceRuleChoice),
    );
  }
  add(
    draftSettlement(authored, 'Hire credit', {
      target: NS + 'entity.custom_hire_invoice',
      applicationLabel: 'Use hire credit',
      prefix: 'HC',
      creditRole: CREDIT_INVOICE_LINES,
    }) as CustomizationPatch,
  );
  // BUTTON-ACTS-2: a person merges by the button of the duplicate's own page.
  add(
    buttonStep('party', 'mergeDuplicate').draft(authored) as CustomizationPatch,
  );
  return members;
}

before(
  async () => {
    await new Promise<void>((ready, failed) => {
      closed = withEphemeralPostgres(
        'merge-running',
        async ({ connection, pool: owner }) => {
          pool = owner;
          const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'merge-running',
          };
          databaseUrl = options.databaseUrl;
          app = await startComposedApplication({ ...options, port: 0 });
          const opened = await openCustomizeService(options);
          try {
            const change = await opened.service.draft(
              { kind: 'changeSet', patches: design() },
              'visualBuilder',
            );
            assert.ok(change.status === 'drafted', JSON.stringify(change));
            await opened.service.approve(change.patchId);
            const live = await opened.service.activate(change.patchId);
            assert.equal(live.status, 'activated');
            world = worldOver(app.runtime, String(connection.database));
            // Booking's decision clock, held by the test.
            await pool.query(
              'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
            );
            await pool.query(
              'INSERT INTO public.booking_test_clock VALUES (now())',
            );
            await pool.query(
              'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
            );
            for (const kind of Object.keys(TYPES) as Kind[])
              if (TYPES[kind].schedule) await publish(kind);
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

const create = async (
  operation: string,
  input: Record<string, ImmutableJsonValue>,
) => {
  const result = await world.invoke(operation, {
    recordId: randomUUID(),
    ...input,
  });
  assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
  return result.readBack!.recordId;
};
let parties = 0;
const party = (name: string) =>
  create('party_create', {
    relations: {},
    values: {
      [`${NS}field.party_number`]: `C-${String(++parties)}`,
      [`${NS}field.party_name`]: name,
    },
  });
const clock = (civil: string, offset = 0) =>
  pool.query(
    "UPDATE public.booking_test_clock SET instant=($1::timestamp AT TIME ZONE $2)+$3*interval '1 millisecond'",
    [civil, ZONE, offset],
  );

const clockBack = () =>
  pool.query('UPDATE public.booking_test_clock SET instant=now()');

/** One hire of `who`, from `starts` days from today, agreed for some days. */
const hire = async (
  kind: Kind,
  who: string,
  starts: number,
  agreed: number,
) => {
  const local = localOf(kind);
  const tools = slotOf(kind);
  const at = (offset: number) => day(offset) + 'T00:00';
  const value = (civil: string) => ({
    schemaVersion: 'northstar.date-time-value/v1',
    civil,
    zone: ZONE,
  });
  const recordId = await create(`${local}_create`, {
    legalEntityId: COMPANY,
    values: {
      [`${NS}field.${local}_name`]: 'Hire',
      [`${NS}field.${local}_currency`]: 'CAD',
      [`${NS}field.${local}_starts_at`]: value(at(starts)),
      [`${NS}field.${local}_ends_at`]: value(at(starts + agreed)),
    },
    relations: { [`${NS}relation.${local}_customer`]: who },
  });
  const press = async (operation: string, args?: Row) => {
    const result = await world.invoke(`${local}_${operation}`, {
      recordId,
      expectedRevision: (await world.read(local, recordId)).revision,
      ...(args && { arguments: args as never }),
    });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result.capabilityResult as { bookingId: string; revision: number };
  };
  const ref = (b: { bookingId: string; revision: number }) => ({
    bookingId: b.bookingId,
    bookingRevision: b.revision,
  });
  let booked: { bookingId: string; revision: number };
  return {
    recordId,
    local,
    close: () => press('action_close'),
    act: (action: string) => press(`action_${action}`),
    /** `ahead`: booked and handed over so many hours before it starts. */
    async book(ahead = 0) {
      const unit = await create(`custom_${tools}_create`, {
        legalEntityId: COMPANY,
        relations: {},
        values: { [`${NS}field.custom_${tools}_name`]: 'One' },
      });
      await clock(at(starts), -(ahead + 1) * HOUR);
      const from = ahead
        ? `${day(starts - 1)}T${String(24 - ahead).padStart(2, '0')}:00`
        : at(starts);
      const held = await press(`${tools}_hold`, {
        resourceId: unit,
        quantity: '1',
        interval: { kind: 'time', start: from, end: at(starts + agreed) },
      });
      booked = await press(`${tools}_confirm`, ref(held));
    },
    async handOver(ahead = 0) {
      await clock(at(starts), -ahead * HOUR);
      booked = await press(`${tools}_start`, { ...ref(booked), reason: null });
    },
    async back(offset: number, ahead = 0) {
      await clock(at(offset), -ahead * HOUR);
      await press(`${tools}_return`, { ...ref(booked), reason: null });
    },
    async cancel() {
      await press(`${tools}_cancel`, ref(booked));
    },
    generate: () => press('billing_generate'),
    /** Quote to Contracted, with the approval its first step asks for. */
    async contract() {
      const operationId = `${NS}operation.${local}_action_approve`;
      const login = new URL(databaseUrl);
      login.username = 'north_star_runtime';
      const own = new pg.Pool({ connectionString: login.href });
      try {
        const approvals = new PostgresMoveApprovalService(own);
        const entered = async (view: RequestRuntimeView) => {
          const { tenantId, environmentId, principalId } =
            trustedContextForRequestRuntimeView(view);
          return new AuthenticatedRequestEntryAdapter(() =>
            Promise.resolve({ tenantId, environmentId, principalId }),
          ).enter({});
        };
        const { revision } = await world.read(local, recordId);
        // Asked by one person, answered by another.
        const buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };
        const approvalId = await app.runtime.entry.run(buyer, async (view) =>
          approvals.request(view, await entered(view), {
            operationId,
            recordId,
            expectedRevision: revision,
          }),
        );
        assert.equal(
          await app.runtime.entry.run(manager, async (view) =>
            approvals.decide(view, await entered(view), {
              operationId,
              recordId,
              approvalId,
              decision: 'APPROVED',
            }),
          ),
          'decided',
        );
      } finally {
        await own.end();
      }
      await press('action_approve');
      await press('action_contract');
    },
    /** The draft of its last Generate, issued as it stands. */
    async issue(total: string) {
      const { rows } = await pool.query<{ invoice: string; line: string }>(
        `SELECT s.document_id::text AS invoice, l.line_id::text AS line
           FROM platform.billing_charge_lines l
           JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
          WHERE s.service_record=$1 ORDER BY s.created_at DESC`,
        [recordId],
      );
      assert.equal(rows.length, 1, 'the hire was billed once, with one line');
      await (
        await (invoices ??= hireInvoices({ app, pool, world } as never))
      ).issue(rows[0]!, day(0), total);
      return rows[0]!;
    },
  };
};

/** The prices of one rule, published from a record's own page. */
async function publish(kind: Kind) {
  const on = await hire(kind, await party(`Prices ${kind}`), -40, 1);
  const url = new URL('/', app.baseUrl);
  url.searchParams.set('surface', `${NS}surface.${on.local}_detail`);
  url.searchParams.set('record', on.recordId);
  url.searchParams.set(
    `${NS}parameter.${on.local}_get_legal_entity_scope`,
    COMPANY,
  );
  const form = (html: string, marker: string) => {
    const found = [...html.matchAll(/<form[\s\S]*?<\/form>/gu)]
      .map((m) => m[0])
      .find((f) => f.includes(marker));
    assert.ok(found, `no form with ${marker}: ${words(html).slice(0, 1200)}`);
    return Object.fromEntries(
      [...found.matchAll(/<input[^>]*name="([^"]+)"[^>]*>/gu)].map((m) => [
        m[1]!,
        /value="([^"]*)"/u.exec(m[0])?.[1]?.replace(/&quot;/gu, '"') ?? '',
      ]),
    );
  };
  const post = (values: Record<string, string>) =>
    fetch(url, {
      method: 'POST',
      redirect: 'manual',
      headers: { ...manager.headers, origin: url.origin },
      body: new URLSearchParams(values),
    });
  const priced = new URL(url);
  priced.searchParams.set('prices', '1');
  const page = await (await fetch(priced, manager)).text();
  const amounts = 'card' in TYPES[kind] ? ['100', '500', '1500'] : ['100'];
  const shown = await (
    await post({
      ...form(page, 'name="priceAmount0"'),
      ...Object.fromEntries(
        amounts.map((amount, k) => [`priceAmount${String(k)}`, amount]),
      ),
      priceFrom: '2026-01-01',
    })
  ).text();
  const done = await post(form(shown, 'confirmationGrant'));
  assert.equal(done.status, 303, words(await done.text()));
}

const pairOf = (duplicateId: string, keepId: string, entityId = PARTY) => ({
  entityId,
  duplicateId,
  keepId,
});
const preview = async (pair: ReturnType<typeof pairOf>) => {
  const answer = await app.runtime.entry.run(manager, (view) =>
    app.runtime.recordMerges.preview(view, pair),
  );
  assert.ok(answer.kind === 'preview', JSON.stringify(answer));
  assert.equal(
    answer.confirmation === null,
    answer.blockers.length + answer.guards.length > 0,
  );
  return answer;
};
/** What stands in the way of merging `one`, and why. */
const inTheWay = async (one: string, other: string, entityId = PARTY) =>
  (await preview(pairOf(one, other, entityId))).blockers.flatMap((group) =>
    group.shown.map((s) => ({
      record: s.recordId,
      why: (s.why ?? []).map((w) => (w.day ? [w.kind, w.day] : [w.kind])),
    })),
  );
/** What the button of the duplicate's page says before any yes. */
const pageOf = async (duplicateId: string, keepId: string) => {
  const { html } = await engineHttp(app.baseUrl, manager.headers).review(
    `/?${new URLSearchParams({ surface: `${NS}surface.party_detail`, record: duplicateId }).toString()}`,
    placedButton('mergeDuplicate', 'party', 'detail'),
    { other: keepId, stays: 'other' },
  );
  return words(html);
};

test('a hire closed on day 20 of its first 28 days, with its unit out, is named with the day it is billed', async () => {
  const [old, kept] = [await party('Alder'), await party('Alder Ltd')];
  const on = await hire('days28', old, -20, 10);
  await on.book();
  // Closing refuses while a unit is out (HAS-NOW-1); handed over afterwards,
  // or closed before that rule, a closed hire still has one.
  await on.close();
  await on.handOver();
  assert.deepEqual(
    await inTheWay(old, kept),
    [{ record: on.recordId, why: [['out'], ['runs', day(8)]] }],
    '2,000.00 of running time was taken for billed',
  );
  assert.ok(
    (await pageOf(old, kept)).includes(
      `what it booked is still out; its time still runs, and it is billed again on ${long(day(8))}`,
    ),
    await pageOf(old, kept),
  );
  // The hire itself does not merge away either.
  const other = await hire('days28', kept, -60, 1);
  await other.close();
  assert.deepEqual(
    (await inTheWay(on.recordId, other.recordId, `${NS}entity.${on.local}`))[0]
      ?.why,
    [['runs', day(8)]],
    'a hire with running time merged away',
  );
  // Back and billed: only the invoice, which is not paid, is left.
  await on.back(0);
  assert.deepEqual(await inTheWay(old, kept), [
    { record: on.recordId, why: [['unbilled']] },
  ]);
  await on.generate();
  const left = await inTheWay(old, kept);
  assert.deepEqual(
    left.map((one) => one.why),
    [[]],
  );
  assert.ok(left.every((one) => one.record !== on.recordId));
});

for (const [kind, name, next] of [
  ['days7', 'every seven days', () => day(1)],
  ['month', 'every month', () => day(-20, 1)],
  ['card', 'by several prices every 28 days', () => day(8)],
] as const)
  test(`a closed hire billed ${name} blocks while its time runs`, async () => {
    const [old, kept] = [await party(kind), await party(kind + ' Ltd')];
    const on = await hire(kind, old, -20, 10);
    await on.book();
    // Closing refuses while a unit is out (HAS-NOW-1); handed over afterwards,
    // or closed before that rule, a closed hire still has one.
    await on.close();
    await on.handOver();
    // Every period that has ended is billed; the running one is not.
    if (kind === 'days7') {
      await on.generate();
      await on.generate();
    }
    const named = (await inTheWay(old, kept)).find(
      (one) => one.record === on.recordId,
    );
    assert.deepEqual(
      named?.why,
      [['out'], ['runs', next()]],
      'time that is not due yet was taken for billed',
    );
  });

test('a cancelled quote owes nothing more: its customer merges away', async () => {
  const [old, kept] = [await party('Hazel'), await party('Hazel Ltd')];
  const on = await hire('staged', old, -20, 10);
  assert.equal((await inTheWay(old, kept)).length, 1, 'a quote is open');
  await on.act('cancel_quote');
  assert.deepEqual(
    await inTheWay(old, kept),
    [],
    'a cancelled quote blocks its customer for ever',
  );
  assert.ok((await preview(pairOf(old, kept))).confirmation);
});

/** Contracted for 60 days from day -40, out, its first 28 days issued. */
const issuedContract = async (who: string) => {
  const on = await hire('staged', who, -40, 60);
  await on.contract();
  await on.book();
  await on.handOver();
  await clockBack();
  await on.generate();
  const billed = await on.issue('2800');
  /** A credit note for a part of that invoice, issued today. */
  const credit = async (amount: string) =>
    (await (await invoices!).credit(who, billed, amount, day(0))).issue();
  return { on, invoice: billed.invoice, credit };
};
/**
 * BILLED-STANDS-1: a contract with an issued invoice is not cancelled any more.
 * One that was cancelled before that rule still stands so, and its customer is
 * still owed what it was: the refusal first, then FIXTURE: its stage as the
 * older release left it.
 */
const cancelledBefore = async (on: Awaited<ReturnType<typeof hire>>) => {
  await assert.rejects(
    on.act('cancel_contract'),
    /issued hire invoice HI-\d+ stands on this record .*Nothing was changed/u,
    'a contract with an issued invoice was cancelled',
  );
  const { rows } = await pool.query<{ name: string; state: string }>(
    `SELECT e->>'physicalTableName' AS name, coalesce(
        (SELECT c->>'physicalName' FROM jsonb_array_elements(e->'columns') c
          WHERE c->'defaultValue'->>'value' LIKE $2),
        e->'derivedStateFields'->0->>'physicalName') AS state
       FROM platform.active_release_pointers p,
            jsonb_array_elements(platform.document_storage(p.tenant_id,p.environment_id)->'entities') e
      WHERE e->>'entityId'=$1`,
    [`${NS}entity.${on.local}`, `${NS}state.${on.local}\\_%`],
  );
  const [table, state] = [rows[0]!.name, rows[0]!.state].map((name) =>
    pg.escapeIdentifier(name),
  );
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('SET LOCAL session_replication_role = replica');
    const written = await db.query(
      `UPDATE north_star_module.${table!} SET ${state!}=$1, revision=revision+1 WHERE record_id=$2`,
      [`${NS}state.${on.local}_cancelled`, on.recordId],
    );
    assert.equal(written.rowCount, 1);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
};
const whyOf = async (one: string, other: string, record: string) =>
  (await inTheWay(one, other)).find((held) => held.record === record)?.why;

test('a contract that was billed too much and then cancelled still has to be credited', async () => {
  const [old, kept] = [await party('Rowan'), await party('Rowan Ltd')];
  const { on, invoice } = await issuedContract(old);
  // Back after 10 days: 1,000.00 is due of the 2,800.00 issued.
  await on.back(-30);
  await cancelledBefore(on);
  assert.deepEqual(
    await whyOf(old, kept, on.recordId),
    [['overBilled']],
    'a cancelled contract hides the credit its customer is owed',
  );
  assert.match(await pageOf(old, kept), /has to be credited/u);
  // As the same hire says when it is closed.
  const [other, stays] = [await party('Willow'), await party('Willow Ltd')];
  const closed = (await issuedContract(other)).on;
  await closed.back(-30);
  await closed.act('close');
  assert.deepEqual(await whyOf(other, stays, closed.recordId), [
    ['overBilled'],
  ]);
  // The invoice itself is a document that is not paid: a reason of its own.
  assert.ok(
    (await inTheWay(old, kept)).some(({ record }) => record === invoice),
  );
});

test('a contract that was billed too much is finished once the credit is given, cancelled or closed', async () => {
  for (const [name, end] of [
    ['Alder tree', 'cancel_contract'],
    ['Elder tree', 'close'],
  ] as const) {
    const [old, kept] = [await party(name), await party(name + ' Ltd')];
    const { on, credit } = await issuedContract(old);
    // Back after 10 days: 1,000.00 is due of the 2,800.00 issued.
    await on.back(-30);
    if (end === 'close') await on.act(end);
    else await cancelledBefore(on);
    const why = () => whyOf(old, kept, on.recordId);
    assert.deepEqual(await why(), [['overBilled']]);
    await credit('1000');
    assert.deepEqual(
      await why(),
      [['overBilled']],
      `${end}: 800.00 that is still owed to the customer is hidden`,
    );
    await credit('800');
    assert.equal(
      await why(),
      undefined,
      `${end}: a credit that was given is said to be owed for ever`,
    );
  }
});

test('a cancelled contract that was billed what it owes, and one never billed, are finished', async () => {
  const [old, kept] = [await party('Aspen'), await party('Aspen Ltd')];
  const { on } = await issuedContract(old);
  await on.back(-12);
  await cancelledBefore(on);
  assert.equal(
    await whyOf(old, kept, on.recordId),
    undefined,
    'a cancelled contract billed at its price blocks its customer for ever',
  );
  const [other, stays] = [await party('Poplar'), await party('Poplar Ltd')];
  const never = await hire('staged', other, -20, 10);
  await never.contract();
  await never.book();
  await never.cancel();
  await never.act('cancel_contract');
  assert.deepEqual(
    await inTheWay(other, stays),
    [],
    'a cancelled contract that was never billed blocks its customer for ever',
  );
});

test('a hire that was back before its agreed start owes nothing under a rule that charges from it', async () => {
  const [old, kept] = [await party('Larch'), await party('Larch Ltd')];
  const on = await hire('early', old, -20, 10);
  await on.book(5);
  await on.handOver(5);
  await on.back(-20, 2);
  await on.close();
  assert.deepEqual(
    await inTheWay(old, kept),
    [],
    'a hire that was back before its start blocks its customer for ever',
  );
  assert.ok((await preview(pairOf(old, kept))).confirmation);
});

test('an agreed end that is still ahead keeps a hire open, also before its unit goes out', async () => {
  const [old, kept] = [await party('Cedar'), await party('Cedar Ltd')];
  const on = await hire('days28', old, 5, 10);
  await on.close();
  assert.deepEqual(await inTheWay(old, kept), [
    { record: on.recordId, why: [['runs', day(15)]] },
  ]);
});

test('without any price rule, a closed record with a booking or a unit out is named', async () => {
  const [old, kept] = [await party('Birch'), await party('Birch Ltd')];
  const on = await hire('free', old, -20, 10);
  const why = async () => (await inTheWay(old, kept)).map((one) => one.why);
  await on.close();
  assert.deepEqual(await why(), []);
  await on.book();
  assert.deepEqual(await why(), [[['booked']]]);
  await on.handOver();
  assert.deepEqual(
    await why(),
    [[['out']]],
    'a unit that is still out was not seen on a closed record',
  );
  await on.back(-1);
  assert.deepEqual(await why(), []);
  const pair = pairOf(old, kept);
  const { confirmation } = await preview(pair);
  const merged = await app.runtime.entry.run(manager, (view) =>
    app.runtime.recordMerges.confirm(view, {
      ...pair,
      ...confirmation!,
      requestKey: randomUUID(),
    }),
  );
  assert.equal(merged.kind, 'merged', JSON.stringify(merged));
});

test('a booking made after the preview refuses the confirmation', async () => {
  const [old, kept] = [await party('Elm'), await party('Elm Ltd')];
  const on = await hire('free', old, -20, 10);
  await on.close();
  const pair = pairOf(old, kept);
  const { confirmation } = await preview(pair);
  await on.book();
  const answer = await app.runtime.entry.run(manager, (view) =>
    app.runtime.recordMerges.confirm(view, {
      ...pair,
      ...confirmation!,
      requestKey: randomUUID(),
    }),
  );
  assert.ok(answer.kind === 'preview' && answer.confirmation === null);
});

test('a customer link that still opens, and a running clock, keep a finished record’s customer', async () => {
  const [old, kept] = [await party('Fir'), await party('Fir Ltd')];
  const on = await hire('free', old, -20, 10);
  await on.close();
  const why = async () => (await inTheWay(old, kept)).map((one) => one.why);
  assert.deepEqual(await why(), []);
  // Rows as the two engines store them, without the people behind them.
  const client = await pool.connect();
  try {
    await client.query("SET session_replication_role='replica'");
    await client.query(
      `WITH p AS (SELECT * FROM platform.active_release_pointers WHERE tenant_id=$1),
        realm AS (INSERT INTO platform.contact_realms SELECT tenant_id,environment_id,'https://x.test','x.test',gen_random_uuid() FROM p RETURNING *),
        account AS (INSERT INTO platform.contact_accounts(tenant_id,environment_id,company_id,contact_type,contact_id,user_handle)
          SELECT tenant_id,environment_id,$2,'none',gen_random_uuid(),decode(repeat('ab',32),'hex') FROM p RETURNING *)
       INSERT INTO platform.contact_grants(tenant_id,environment_id,company_id,account_id,generation,restore_generation,definition_id,entity_id,
         record_id,version_id,digest,issuer_id,release_id,fence,key_id,audience,issued_at,expires_at)
       SELECT p.tenant_id,p.environment_id,$2,account.account_id,1,realm.restore_generation,'d',$3,$4,gen_random_uuid(),'d',
         gen_random_uuid(),p.release_id,p.fence,'k','a',clock_timestamp(),clock_timestamp()+interval '1 hour' FROM p,realm,account`,
      [
        app.runtime.identity.tenantId,
        COMPANY,
        `${NS}entity.${on.local}`,
        on.recordId,
      ],
    );
    assert.deepEqual(
      await why(),
      [[['link']]],
      'a customer link that still opens was not seen',
    );
    await client.query(
      'UPDATE platform.contact_grants SET revoked_at=clock_timestamp()',
    );
    assert.deepEqual(await why(), []);
    await client.query(
      `INSERT INTO platform.time_entry_heads(tenant_id,environment_id,entry_id,revision,state,principal_id,block_id,entity_id,record_id,company_id,started_at)
       SELECT tenant_id,environment_id,gen_random_uuid(),1,'open',gen_random_uuid(),'b',$2,$3,$4,clock_timestamp()
         FROM platform.active_release_pointers WHERE tenant_id=$1`,
      [
        app.runtime.identity.tenantId,
        `${NS}entity.${on.local}`,
        on.recordId,
        COMPANY,
      ],
    );
    assert.deepEqual(await why(), [[['clock']]]);
  } finally {
    await client.query('RESET session_replication_role');
    client.release();
  }
});
