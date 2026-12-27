/**
 * LOST-UNIT-1B: the company of `lost-unit-design.ts` opened on PostgreSQL: with
 * its books, one unit at 9,400.00 in stock, and prices of 25.00 an hour, 100.00
 * a day, 400.00 a week, 1,000.00 a month and 25.00 for a delivery.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import pg from 'pg';

import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { BookingOwnerLiveSchema } from '../../packages/canonical-model/src/booking-binding-schema.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { openingStock } from '../agent/arrange.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  edgesOver,
  edgesRelease,
  edgesWorld,
  op,
} from './booking-edges-world.js';
import { enrolBuilderBooks, withReceiptBooks } from './builder-stock-books.js';
import { setClosedThroughAsOwner } from './ledger-closed-through-fixture.js';
import { seedInventoryValuation } from './inventory-valuation-fixture.js';
import { SAYS_STEPS } from './says-steps.js';
import { composeLost, type CustomizationPatch } from './lost-unit-design.js';
import { TYPES, type Step } from './three-in-one-setup.js';
import {
  LOST_AHEAD_STEPS,
  LOST_BARE_STEPS,
  LOST_DATES_STEPS,
  LOST_STEPS,
  LOST_TAXED_STEPS,
  LOST_TOLD_STEPS,
} from './lost-unit-design.js';

const RENTAL = TYPES.rental;
const as = (actor: string) => ({
  headers: { cookie: `northstar-demo-actor=${actor}` },
});
export const REPORT = op(`${RENTAL}_action_report_lost`);
export const UNDO = op(`${RENTAL}_action_undo_report_lost`);
/** A wall time some days from today, as the company counts its days: another
 * day than elsewhere for some hours of each. */
export const at = (days: number, time = '09:00') => {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Edmonton',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const day = new Date(Date.parse(`${today}T00:00Z`) + days * 86_400_000);
  return `${day.toISOString().slice(0, 10)}T${time}`;
};

export interface LostOptions {
  /** `LOST_BARE_STEPS`, in a company that keeps no stock in its books. */
  readonly bare?: true;
  /** With it: `LOST_DATES_STEPS`. */
  readonly dates?: true;
  /** With it: `LOST_AHEAD_STEPS`. */
  readonly ahead?: true;
  /** `LOST_TOLD_STEPS`. */
  readonly told?: true;
  /** `LOST_TAXED_STEPS`. */
  readonly taxed?: true;
  /** Without the step of the undo: the owner adds it on the page. */
  readonly undoLeft?: true;
  /** BATCH-276: a company of these steps, with stock in its books. */
  readonly steps?: readonly Step[];
  /** LOST-SAYS-1: `SAYS_STEPS`, where a job's parts move at cost as well. */
  readonly says?: true;
  /** With them: what a day and a week cost, where the rule has no more. */
  readonly daily?: true;
  /** RENT-STOPS-1: more changes beside them. */
  readonly more?: (authored: unknown) => readonly CustomizationPatch[];
  /** STAGE-BILLS-1: another price of a day. */
  readonly day?: string;
}
export function lostRelease(options: LostOptions = {}) {
  const company = composeLost(
    options.steps ??
      (options.says ? SAYS_STEPS : undefined) ??
      (options.ahead
        ? LOST_AHEAD_STEPS
        : options.dates
          ? LOST_DATES_STEPS
          : options.bare
            ? LOST_BARE_STEPS
            : options.undoLeft
              ? LOST_STEPS.slice(0, -1)
              : options.told
                ? LOST_TOLD_STEPS
                : options.taxed
                  ? LOST_TAXED_STEPS
                  : LOST_STEPS),
  );
  return {
    company,
    release: edgesRelease(
      options.more?.(company.authored) ?? [],
      undefined,
      (authored) => Object.assign(authored, withReceiptBooks(authored)),
      company,
    ),
  };
}

export async function lostWorld(name: string, options: LostOptions = {}) {
  const { company, release } = lostRelease(options);
  const { world } = await edgesWorld(name, release);
  return lostOver(world, { company, options });
}

/** The same over a world that stands; `made`: what it was set up with. */
export async function lostOver(
  world: Awaited<ReturnType<typeof edgesWorld>>['world'],
  {
    company,
    options = {},
    made,
  }: {
    readonly company: Pick<ReturnType<typeof composeLost>, 'authored'>;
    readonly options?: LostOptions;
    readonly made?: {
      readonly item: string;
      readonly kept: string;
      readonly out: string;
      readonly customer: string;
      readonly uncosted?: string;
    };
  },
) {
  const w = { world, ...edgesOver(world) };
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  admin.on('error', () => undefined);
  const scope = (
    await admin.query<{ t: string; e: string }>(
      'SELECT tenant_id::text AS t,environment_id::text AS e FROM platform.active_release_pointers LIMIT 1',
    )
  ).rows[0]!;
  const scoped = async (sql: string, args: readonly unknown[]) => {
    const client = await admin.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        [scope.t, scope.e],
      );
      const result = await client.query(sql, [...args]);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  const account = async (code: string) =>
    (
      await admin.query<{ id: string }>(
        'SELECT account_id::text AS id FROM platform.ledger_accounts WHERE company_id=$1 AND account_code=$2',
        [COMPANY, code],
      )
    ).rows[0]!.id;
  /** FIXTURE: a hire of weeks is told in one test, so stock may be written down
   * as late as that. A release opens only on its own 7 days. */
  const backdate = async (days: number) => {
    const wide = await admin.connect();
    await wide.query('SET session_replication_role=replica');
    await wide.query(
      'UPDATE platform.inventory_posting_configurations SET maximum_backdate_days=$1',
      [days],
    );
    await wide.query('RESET session_replication_role');
    wide.release();
  };
  await backdate(90);
  const set = await w.setting(made ? `S${randomUUID().slice(0, 6)}` : 'LOST');
  let uncosted = made?.uncosted;
  if (!made) {
    await scoped('SELECT north_star_internal.ledger_provision_company($1)', [
      COMPANY,
    ]);
    await scoped(
      "SELECT north_star_internal.ledger_set_books_start($1,'2020-01-01')",
      [COMPANY],
    );
    for (const [code, role] of [
      ['1050', 'undeposited_funds'],
      ['1100', 'receivable'],
      ['1200', 'inventory_asset'],
      ['2150', 'accrued_liability'],
      ['4000', 'revenue'],
      ['5000', 'cost_of_sales'],
    ])
      await scoped(
        'SELECT north_star_internal.ledger_put_account($1,gen_random_uuid(),$2,$3,$2,true)',
        [COMPANY, code, `northstar.ledger:role.${role}`],
      );
    const slipsOf = (type: string) =>
      (company.authored.operations as Record<string, unknown>[])
        .map((one) => one.lineStock as Record<string, never> | undefined)
        .find(
          (one) =>
            (one as unknown as { host: { entity: string } } | undefined)?.host
              .entity === `${NS}:entity.${type}`,
        ) as unknown as {
        slip: { issueOperation: string };
        return: { returnOperation: string };
      };
    const slipOps = [
      slipsOf(RENTAL),
      ...(options.says ? [slipsOf(TYPES.job)] : []),
    ];
    if (options.bare) {
      // One item whose cost nobody knows; the books would not take it.
      uncosted = (await w.setting('UNKNOWN')).item;
      await openingStock(world, uncosted, set.kept, '1');
    } else {
      const enrolled = await enrolBuilderBooks(
        admin,
        [scope.t, scope.e, COMPANY],
        false,
        'receipt',
        {
          asset: await account('1200'),
          clearing: await account('2150'),
          expense: await account('5000'),
        },
      );
      for (const { slip, return: back } of slipOps) {
        await enrolled.enable(slip.issueOperation);
        await enrolled.enable(back.returnOperation);
      }
    }
  }
  const make = { ...set, ...(made as Partial<typeof set>) };
  const revision = async (type: string, recordId: string) =>
    (await world.read(type, recordId)).revision;
  const receive = (costs: readonly string[], item = make.item) =>
    seedInventoryValuation(
      {
        item,
        location: make.kept,
        customer: make.customer,
        scope: COMPANY,
        invoke: world.invoke,
        create: (local, values, relations) =>
          world.create(local, values, relations),
      },
      {
        costs,
        effectiveAt: new Date(Date.now() - 40 * 86_400_000).toISOString(),
      },
    );
  if (!made) {
    // Prices, published once from an order made for it.
    const { recordId: priced } = await make.rental('Prices', at(1), at(2));
    for (const plan of company.authored.billingPlans as unknown as {
      readonly id: string;
      readonly bindings: {
        readonly termsFieldId: string;
        readonly publishOperationId: string;
      };
    }[]) {
      await world.invoke(`${RENTAL}_update`, {
        recordId: priced,
        expectedRevision: await revision(RENTAL, priced),
        patch: {
          [plan.bindings.termsFieldId]: JSON.stringify({
            schemaVersion: 'northstar.billing-rate-table/v1',
            version: `prices ${plan.id}`,
            currency: 'CAD',
            selector: { kind: 'base' },
            planDigest: compileRatePlan(plan as never).digest,
            effectiveFrom: '2020-01-01T00:00:00.000Z',
            values: plan.id.startsWith('Time')
              ? options.dates
                ? { price: '100.00' }
                : {
                    day: options.day ?? '100.00',
                    week: '400.00',
                    ...(!options.bare &&
                      !options.daily && { hour: '25.00', month: '1000.00' }),
                  }
              : { price: plan.id === 'Rent ahead' ? '900.00' : '25.00' },
          }),
        },
      });
      await world.invoke(plan.bindings.publishOperationId.split('.').at(-1)!, {
        recordId: priced,
        expectedRevision: await revision(RENTAL, priced),
      });
    }
    await admin.query(
      "SET session_replication_role=replica; UPDATE platform.billing_rate_tables SET published_at='2026-01-02'; RESET session_replication_role",
    );
  }
  const table = async (type: string) => {
    const { rows } = await admin.query<{ name: string }>(
      `SELECT ent->>'physicalTableName' AS name FROM platform.active_release_pointers p,
          jsonb_array_elements(north_star_internal.inventory_stock_plan(p.tenant_id,p.environment_id,p.release_id)->'entities') ent
        WHERE ent->>'entityId'=$1 LIMIT 1`,
      [`${NS}:entity.${type}`],
    );
    return `north_star_module.${pg.escapeIdentifier(rows[0]!.name)}`;
  };
  /** The booking of an order in one of its roles, the live one first. */
  const booking = async (rental: string, role = 'unit') =>
    (
      await admin.query<{ id: string; state: string; revision: number }>(
        `SELECT f.booking_id::text AS id,f.state,f.revision FROM platform.booking_commitments f
           JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
          WHERE o.record_id=$1 AND f.slot_id=$2 ORDER BY f.state='cancelled',upper(f.agreed_interval) DESC LIMIT 1`,
        [rental, `${NS}:slot.${RENTAL}_${role}`],
      )
    ).rows[0]!;
  const press = async (
    rental: string,
    verb: string,
    args: Record<string, ImmutableJsonValue>,
  ) =>
    world.invoke(`${RENTAL}_unit_${verb}`, {
      recordId: rental,
      expectedRevision: await revision(RENTAL, rental),
      arguments: args,
    });
  /** Hand over or Return, reviewed first, now or at a stated moment. */
  const moveUnit = async (
    rental: string,
    verb: 'start' | 'return',
    effectiveAt?: string,
  ) => {
    const b = await booking(rental);
    const reviewed = options.bare
      ? undefined
      : await world.runtime.entry.run(as('manager'), (view) =>
          world.runtime.operationGateway.previewUnitStock(
            view,
            op(`${RENTAL}_unit_${verb}`),
            rental,
            b.id,
            COMPANY,
          ),
        );
    return press(rental, verb, {
      bookingId: b.id,
      bookingRevision: b.revision,
      reason: effectiveAt ? 'Written down late.' : null,
      ...(effectiveAt && { effectiveAt }),
      ...reviewed?.arguments,
    });
  };
  const unit = async (
    label: string,
    price: string | null = '11300',
    more: Record<string, string> = {},
  ) => {
    const { recordId } = await world.create(
      TYPES.unit,
      { name: label, ...(price === null ? {} : { replacement_price: price }) },
      {
        stock_item: make.item,
        kept_at: make.kept,
        out_at: make.out,
        ...more,
      },
    );
    return recordId;
  };
  /** FIXTURE: `run` with the booking engine's clock some days back. */
  const daysBack = async <T>(days: number, run: () => Promise<T>) => {
    const { rows } = await admin.query<{ sql: string }>(
      "SELECT pg_get_functiondef('north_star_internal.booking_now()'::regprocedure) AS sql",
    );
    await admin.query(
      `CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp()-interval '${String(days)} days' $$`,
    );
    try {
      return await run();
    } finally {
      await admin.query(rows[0]!.sql);
    }
  };
  const instant = async (civil: string) =>
    (
      await admin.query<{ at: Date }>(
        `SELECT ($1::timestamp AT TIME ZONE time_zone) AS at FROM platform.inventory_tenant_calendars LIMIT 1`,
        [civil],
      )
    ).rows[0]!.at.toISOString();
  /** A hire of `unit` that went out at a wall time some days ago. */
  const out = async (
    label: string,
    unitId: string,
    daysAgo: number,
    until = 5,
    currency = 'CAD',
    /** Another booking of the unit, made before this one went out. */
    next?: { readonly rental: string; readonly from: number; until: number },
    wall = '09:00',
    /** Fields of the order that are filled before it is agreed. */
    fields: Readonly<Record<string, string>> = {},
    /** What else is done to the order before that. */
    before?: (rental: string) => Promise<unknown>,
  ) => {
    const [starts, ends] = [at(-daysAgo, wall), at(until, wall)];
    const rental = await w.agreedRental(
      {
        ...make,
        rental: async (name, from, to) => {
          const made = await make.rental(name, from, to, {
            customer: make.customer,
          });
          const patch = {
            ...fields,
            ...(currency === 'CAD' ? {} : { currency }),
          };
          if (Object.keys(patch).length)
            await world.invoke(`${RENTAL}_update`, {
              recordId: made.recordId,
              expectedRevision: made.revision,
              patch: Object.fromEntries(
                Object.entries(patch).map(([name, value]) => [
                  `${NS}:field.${RENTAL}_${name}`,
                  value,
                ]),
              ),
            });
          await before?.(made.recordId);
          return world.read(RENTAL, made.recordId);
        },
      },
      label,
      starts,
      ends,
    );
    await daysBack(daysAgo + 1, async () => {
      await w.book(rental, unitId, starts, ends);
      if (next)
        await w.book(next.rental, unitId, at(next.from), at(next.until));
    });
    // With another booking waiting it was written down on the day itself.
    if (next) await daysBack(daysAgo - 0.5, () => moveUnit(rental, 'start'));
    else await moveUnit(rental, 'start', await instant(starts));
    return rental;
  };
  const day = (days: number) => at(days).slice(0, 10);
  const review = (
    operationId: string,
    recordId: string,
    given?: Record<string, ImmutableJsonValue>,
    actor = 'manager',
    company: string = COMPANY,
  ) =>
    world.runtime.entry.run(as(actor), (view) =>
      world.runtime.operationGateway.prepareMoveReview(
        view,
        world.runtime.operationMediation.issueInvocation(view, 'UI'),
        operationId,
        recordId,
        company,
        given,
      ),
    );
  const confirm = (
    operationId: string,
    reviewed: Awaited<ReturnType<typeof review>>,
    idempotencyKey: string = randomUUID(),
    actor = 'manager',
  ) =>
    world.runtime.entry.run(as(actor), (view) =>
      world.runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: reviewed.input ?? null,
          idempotencyKey,
          confirmationGrant: reviewed.grant ?? null,
        },
        world.runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
  const lostOn = (date: string) => ({
    [`${NS}:field.${RENTAL}_lost_on`]: date,
  });
  /** Every word a review says, its refusal included. */
  const said = (reviewed: Awaited<ReturnType<typeof review>>): string => {
    const lines = reviewed.review.actionLines ?? [];
    return [
      ...lines.flatMap((line) => [
        ...(line.notes ?? []),
        line.figures?.summary ?? '',
        ...(line.figures?.rows.map((row) => row.join(' | ')) ?? []),
        line.outcome === 'run'
          ? ''
          : `${line.outcome}: ${plainRefusalSentence(line.refusal) ?? String((line.refusal as Error | undefined)?.message)}`,
      ]),
      String((reviewed.review as { stopped?: Error }).stopped?.message ?? ''),
    ]
      .filter(Boolean)
      .join('\n');
  };
  const report = async (rental: string, date: string, key?: string) => {
    const reviewed = await review(REPORT, rental, lostOn(date));
    assert.ok(reviewed.grant, said(reviewed));
    const done = await confirm(REPORT, reviewed, key);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done).slice(0, 900));
    return reviewed;
  };
  const undo = async (rental: string, key?: string) => {
    const reviewed = await review(UNDO, rental);
    assert.ok(reviewed.grant, said(reviewed));
    const done = await confirm(UNDO, reviewed, key);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done).slice(0, 900));
    return reviewed;
  };
  /** A posting button, reviewed and pressed. */
  const post = async (type: string, recordId: string, verb = 'issue') => {
    const operationId = op(`${type}_action_${verb}`);
    const shown = await world.runtime.entry.run(as('manager'), (view) =>
      world.runtime.operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        recordId,
        COMPANY,
      ),
    );
    const done = await confirm(operationId, {
      input: shown.review.input,
      grant: shown.grant,
    } as never);
    assert.equal(done.outcome, 'succeeded');
  };
  /** Another unit goes out in its place, some days ago at 09:00. */
  const exchange = async (rental: string, unitId: string, daysAgo: number) => {
    const b = await booking(rental);
    return press(rental, 'exchange', {
      bookingId: b.id,
      bookingRevision: b.revision,
      replacementResourceId: unitId,
      effectiveAt: await instant(at(-daysAgo)),
      reason: 'Written down late.',
    });
  };
  /** A document date on a draft invoice, which the books need. */
  const date = async (invoice: string) =>
    world.invoke(`${TYPES.invoice}_update`, {
      recordId: invoice,
      expectedRevision: await revision(TYPES.invoice, invoice),
      patch: { [`${NS}:field.${TYPES.invoice}_document_date`]: day(0) },
    });
  /** A second unit booked by the order, in its role of a spare. */
  const spare = async (
    rental: string,
    unitId: string,
    start: string,
    end: string,
    /** Or the one that nobody hands over. */
    role: 'spare' | 'helper' = 'spare',
  ) => {
    const pressed = async (verb: string, args: Record<string, unknown>) =>
      (
        await world.invoke(`${RENTAL}_${role}_${verb}`, {
          recordId: rental,
          expectedRevision: await revision(RENTAL, rental),
          arguments: args as Record<string, ImmutableJsonValue>,
        })
      ).capabilityResult as { bookingId: string; revision: number };
    const held = await pressed('hold', {
      resourceId: unitId,
      quantity: '1',
      interval: { kind: 'time', start, end },
    });
    await pressed('confirm', {
      bookingId: held.bookingId,
      bookingRevision: held.revision,
    });
    /** It goes out, or comes back, at a wall time that is past. */
    return async (verb: 'start' | 'return', civil: string) => {
      const b = await booking(rental, role);
      await pressed(verb, {
        bookingId: b.id,
        bookingRevision: b.revision,
        reason: 'Written down late.',
        effectiveAt: await instant(civil),
      });
    };
  };
  /** Which units the live bookings of a record have that are lost. */
  const marked = async (recordId: string) => {
    const { bookings, lapsed } = await live(recordId);
    return [...bookings, ...(lapsed ?? [])].flatMap(
      ({ unitLost, resourceId }) => (unitLost ? [resourceId] : []),
    );
  };
  const live = (recordId: string) =>
    world.runtime.entry.run(as('manager'), async (view) => {
      const query = registeredSemanticQueryFromPinnedView(
        view,
        `${NS}:query.${RENTAL}_bookings`,
      )!;
      const { records } = await world.runtime.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          recordId,
          usage: { live: true },
          ...(query.legalEntityScope && {
            [query.legalEntityScope.operand.parameterId]:
              query.legalEntityScope.cardinality === 'exactlyOne'
                ? COMPANY
                : [COMPANY],
          }),
        },
      });
      return BookingOwnerLiveSchema.parse(
        Object.values(records[0]!.values).find(
          (value) =>
            !!value && typeof value === 'object' && 'bookings' in value,
        ),
      );
    });
  const numberOf = async (type: string, recordId: string) =>
    String(
      (await world.read(type, recordId)).values[`${NS}:field.${type}_number`],
    );
  const newItem = async (sku = `SKU-${randomUUID().slice(0, 8)}`) =>
    (await w.setting(sku)).item;
  const generate = async (rental: string) =>
    world.invoke(`${RENTAL}_billing_generate`, {
      recordId: rental,
      expectedRevision: await revision(RENTAL, rental),
    });
  /** Money received and used on an invoice. */
  const pay = async (invoice: string, amount: string) => {
    const { recordId } = await world.create(
      TYPES.payment,
      { name: 'Paid', currency: 'CAD', document_date: day(0), amount },
      { customer: make.customer },
    );
    await post(TYPES.payment, recordId);
    const applicationId = randomUUID();
    await world.invoke('custom_customer_payment_uses_create', {
      recordId,
      expectedRevision: await revision(TYPES.payment, recordId),
      arguments: { lines: [{ applicationId, target: invoice, amount }] },
    });
    return {
      number: await numberOf(TYPES.payment, recordId),
      release: async () =>
        world.invoke('custom_customer_payment_uses_archive', {
          recordId,
          expectedRevision: await revision(TYPES.payment, recordId),
          arguments: { applicationIds: [applicationId] },
        }),
    };
  };
  /** A credit note of one line of an invoice, issued. */
  const credit = async (invoice: string, line: string, amount: string) => {
    const { recordId } = await world.create(
      TYPES.credit,
      { name: 'Less', currency: 'CAD', document_date: day(0) },
      { customer: make.customer, invoice },
    );
    await world.create(
      `${TYPES.credit}_lines`,
      { line_number: '1', amount },
      { parent: recordId, invoice_line: line },
    );
    await post(TYPES.credit, recordId);
    return recordId;
  };
  /** An issued credit used on an invoice, some time after it was given. */
  const useCredit = async (recordId: string, invoice: string, amount: string) =>
    world.invoke('custom_credit_uses_create', {
      recordId,
      expectedRevision: await revision(TYPES.credit, recordId),
      arguments: {
        lines: [{ applicationId: randomUUID(), target: invoice, amount }],
      },
    });
  /** The live invoices that are not among those known: each with its lines. */
  const bills = async (known: ReadonlySet<unknown> = new Set()) => {
    const column = (name: string) =>
      pg.escapeIdentifier(
        physicalNameFor(
          'column',
          `${NS}:${name}${name.startsWith('relation.') ? '/target-record-id' : ''}`,
        ),
      );
    const type = TYPES.invoice;
    const { rows } = await admin.query<{
      id: string;
      number: string | null;
      state: string;
      total: string;
      lines: { id: string; amount: string; note: string }[];
    }>(
      `SELECT h.record_id::text AS id,h.${column(`field.${type}_number`)} AS number,
              regexp_replace(h.${column(`derived_state_field.machine.${type}`)},'^.*_','') AS state,
              h.${column(`field.${type}_total`)}::text AS total,
              (SELECT coalesce(jsonb_agg(jsonb_build_object('id',l.record_id,'amount',l.${column(`field.${type}_lines_amount`)}::text,'note',to_jsonb(l)::text)
                  ORDER BY l.${column(`field.${type}_lines_amount`)} DESC),'[]') FROM ${await table(`${type}_lines`)} l
                WHERE l.${column(`relation.${type}_lines_parent`)}=h.record_id AND l.archived_at IS NULL) AS lines
         FROM ${await table(type)} h WHERE h.archived_at IS NULL ORDER BY h.${column(`field.${type}_number`)} NULLS LAST`,
    );
    return rows.filter(({ id }) => !known.has(id));
  };
  /** Every journal entry by its number, with its lines by account. */
  const journal = async () =>
    (
      await admin.query<{
        n: number;
        reason: string;
        day: string;
        lines: string[];
      }>(
        `SELECT x.entry_number::int AS n,x.reason_code AS reason,x.accounting_date::text AS day,
                array_agg(a.account_code||' '||l.side||' '||l.amount ORDER BY a.account_code,l.side,l.amount) AS lines
           FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
           JOIN platform.ledger_accounts a ON a.account_id=l.account_id
          GROUP BY 1,2,3 ORDER BY 1`,
      )
    ).rows;
  /** How many of the unit's item stock counts at home and out. */
  const stock = async (item = make.item) =>
    Object.fromEntries(
      await Promise.all(
        (
          [
            ['home', make.kept],
            ['out', make.out],
          ] as const
        ).map(async ([place, location]) => [
          place,
          Number(
            (
              await admin.query<{ n: string }>(
                'SELECT coalesce(sum(quantity_delta),0)::text AS n FROM platform.inventory_movement_facts WHERE item_id=$1 AND location_id=$2',
                [item, location],
              )
            ).rows[0]!.n,
          ),
        ]),
      ),
    ) as { home: number; out: number };
  return {
    ...w,
    admin,
    make,
    receive,
    unit,
    out,
    day,
    booking,
    moveUnit,
    press,
    review,
    confirm,
    lostOn,
    said,
    report,
    undo,
    bills,
    generate,
    marked,
    backdate,
    uncosted: uncosted ?? '',
    /** The company's books are closed through this day. */
    closed: (through: string | null) =>
      setClosedThroughAsOwner(
        admin,
        'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
        [COMPANY, through],
      ),
    exchange,
    daysBack,
    instant,
    spare,
    date,
    live,
    numberOf,
    newItem,
    pay,
    credit,
    useCredit,
    post,
    journal,
    stock,
    table,
    revision,
    account,
    scoped,
    company: COMPANY,
    close: async () => {
      await admin.end();
      await world.close();
    },
  };
}
export type LostWorld = Awaited<ReturnType<typeof lostWorld>>;
