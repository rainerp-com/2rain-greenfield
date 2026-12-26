/**
 * PAIRS-1, step 3: the company of `part-pairs-company.ts` with the parts that
 * touch money, stock and bookings on one installed release. Each action below
 * is pressed on one order (or its job), says exactly what it adds to the
 * figures, and takes it back. Two that work together add up.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { BillingPlanSchema } from '../../packages/canonical-model/src/billing.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { unpostedMoveSentence } from '../../packages/canonical-model/src/posting-entrances.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
} from '../../packages/customization/src/apply.js';
import type { CustomizationPatch } from '../../packages/customization/src/patch.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { enrolBuilderBooks, withReceiptBooks } from './builder-stock-books.js';
import { seedInventoryValuation } from './inventory-valuation-fixture.js';
import { BILL, JOB, ORDER, shipped, UNIT } from './part-pairs-company.js';
import { partOf, tryParts } from './part-pairs-run.js';
import { headers, timeWorld } from './time-clock-world.js';

type Row = Record<string, unknown>;
type Values = Record<string, ImmutableJsonValue>;
const LINES = `${ORDER}_lines`;

/** Every part of the installed release, in the order an owner adds them. */
export const LIVE_PARTS = [
  'stage.plain',
  'cost.order',
  'stock.cost',
  'books.bill',
  'raise.bill',
  'booking.tracked',
  'booking.stock',
  'time.job',
  'raise.once',
  'owed.payment',
  'calc.amount',
  'calc.total',
  'books.order',
  'price.once',
  'owed.credit',
  'step.unit',
  'raise.billTime',
] as const;

export function releaseOf(ids: readonly string[]) {
  const tried = tryParts(ids.map(partOf));
  assert.equal(tried.stage, 'worked', `${tried.at ?? ''}: ${tried.said ?? ''}`);
  return releaseFrom(tried.authored!);
}
function releaseFrom(design: Row) {
  // The built-in receipt also books its cost, as a company in stock
  // accounting needs.
  const authored = withReceiptBooks(design) as Row;
  authored.package = shipped().package;
  return {
    authored,
    release: nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    ),
  };
}
export const pairsRelease = () => releaseOf(LIVE_PARTS);

/** LINK-SET-LATER S3: the same company, and changes made after its parts. */
export function pairsReleaseWith(
  more: readonly CustomizationPatch[],
  parts: readonly string[] = [],
) {
  const tried = tryParts([...LIVE_PARTS, ...parts].map(partOf));
  assert.equal(tried.stage, 'worked', `${tried.at ?? ''}: ${tried.said ?? ''}`);
  const applied = applyCustomizationPatches(tried.authored!, more);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return releaseFrom(applied.authored as Row);
}

/**
 * One unit and two records that may book it, an order and a job, in a company
 * whose units are booked from Monday to Friday, 08:00 to 17:00. `book` answers
 * 'booked' or the refusal's code.
 */
export async function hoursWorld(name: string, parts: readonly string[]) {
  const time = await timeWorld(name, releaseOf(parts).release);
  const { world } = time;
  const made = async (kind: string, values: Values) => {
    const recordId = randomUUID();
    await world.invoke(`${kind}_create`, {
      recordId,
      values: Object.fromEntries(
        Object.entries(values).map(([key, value]) => [
          `${NS}:field.${kind}_${key}`,
          value,
        ]),
      ),
      relations: {},
    });
    return recordId;
  };
  const place = (code: string, label: string) =>
    made('location', {
      code,
      name: label,
      type: `${NS}:option.warehouse`,
    });
  const customer = await made('party', { name: 'Customer', number: 'C-PAIRS' });
  const [yard, out] = [
    await place('P-YARD', 'Yard'),
    await place('P-OUT', 'Out'),
  ];
  const item = await made('item', {
    sku: 'P-UNIT',
    name: 'Unit',
    description: null,
    base_unit: 'EA',
    price_cad: '25',
  });
  const unit = (
    await world.create(
      UNIT,
      { name: 'Unit one', places: '1' },
      { stock_item: item, kept_at: yard, out_at: out },
    )
  ).recordId;
  const at = (day: string) => ({
    schemaVersion: 'northstar.date-time-value/v1',
    civil: `${day}T09:00`,
    zone: 'America/Edmonton',
  });
  const hosts = {
    order: async () =>
      (
        await world.create(
          ORDER,
          {
            name: 'Order',
            currency: 'CAD',
            day: '2031-03-02',
            fee: '7',
            priority: `${NS}:option.${ORDER}_priority_normal`,
            starts_at: at('2031-03-02'),
            ends_at: at('2031-03-03'),
          },
          { customer },
        )
      ).recordId,
    job: async () =>
      (await world.create(JOB, { name: 'Job', currency: 'CAD' }, { customer }))
        .recordId,
  };
  const book = async (
    from: keyof typeof hosts,
    start: string,
    end: string,
  ): Promise<string> => {
    const [local, role] = from === 'order' ? [ORDER, 'unit'] : [JOB, 'helper'];
    const recordId = await hosts[from]();
    try {
      const result = await world.invoke(`${local}_${role}_hold`, {
        recordId,
        expectedRevision: (await world.read(local, recordId)).revision,
        arguments: {
          resourceId: unit,
          quantity: '1',
          interval: { kind: 'time', start, end },
        },
      });
      return result.outcome === 'succeeded' ? 'booked' : result.outcome;
    } catch (error) {
      return said(error);
    }
  };
  return { book };
}

/** The price an order carries for a plan of one release, ready to publish. */
const proposalOf = (authored: Row, id: string, amount: string) => {
  const plan = BillingPlanSchema.parse(
    (authored.billingPlans as Row[]).find((p) => p.id === id),
  );
  return JSON.stringify({
    schemaVersion: 'northstar.billing-rate-table/v1',
    version: 'a',
    currency: 'CAD',
    selector: { kind: 'base' },
    planDigest: compileRatePlan(plan).digest,
    effectiveFrom: '2020-01-01T00:00:00.000Z',
    values: { [plan.slots[0]!.id]: amount },
  });
};
const said = (error: unknown) => {
  const { code, details } = error as {
    code?: string;
    details?: { reason?: string };
  };
  return [code, details?.reason, (error as Error).message]
    .filter(Boolean)
    .join(' ');
};

const moment = (day: string) => ({
  schemaVersion: 'northstar.date-time-value/v1',
  civil: `${day}T09:00`,
  zone: 'America/Edmonton',
});
/** One order on a small release, and a press on it. */
async function orderOn(name: string, release: unknown, more: Values = {}) {
  const time = await timeWorld(name, release);
  const { world } = time;
  const customer = randomUUID();
  await world.invoke('party_create', {
    recordId: customer,
    values: {
      [`${NS}:field.party_name`]: 'Customer',
      [`${NS}:field.party_number`]: 'C-PAIRS',
    },
    relations: {},
  });
  const { recordId } = await world.create(
    ORDER,
    {
      name: 'Order',
      currency: 'CAD',
      day: '2026-03-02',
      fee: '7',
      priority: `${NS}:option.${ORDER}_priority_normal`,
      starts_at: moment('2026-03-02'),
      ends_at: moment('2026-03-03'),
      ...more,
    },
    { customer },
  );
  const press = async (action: string) => {
    try {
      const { outcome } = await world.invoke(`${ORDER}_${action}`, {
        recordId,
        expectedRevision: (await world.read(ORDER, recordId)).revision,
      });
      return outcome;
    } catch (error) {
      return said(error);
    }
  };
  const stage = async () =>
    String(
      (await world.read(ORDER, recordId)).values[
        `${NS}:derived_state_field.machine.${ORDER}`
      ],
    ).slice(`${NS}:state.${ORDER}_`.length);
  return { ...time, recordId, press, stage };
}

/**
 * An app from before JOB-RIGHT-1: an order posts its fee when it is agreed, and
 * a second action into the same stage was accepted. Such a design is applied
 * again as it was recorded. What the action says and does, and how many
 * journal entries there are.
 */
export async function secondWayIn(name: string) {
  const { authored: before } = tryParts(
    ['stage.plain', 'books.order'].map(partOf),
  );
  const applied = applyCustomizationPatches(
    before!,
    [SECOND_WAY],
    undefined,
    false,
    undefined,
    undefined,
    undefined,
    true,
  );
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const on = await orderOn(
    name,
    releaseFrom((applied as { authored: Row }).authored).release,
  );
  const entries = async () =>
    (
      await on.admin.query(
        'SELECT FROM platform.ledger_entries WHERE tenant_id=$1 AND record_id=$2',
        [on.tenant, on.recordId],
      )
    ).rowCount;
  const says = (action: string) =>
    on.run('manager', (view) =>
      Promise.resolve(
        unpostedMoveSentence(
          view.projections.query.payload,
          view.projections.operation.payload,
          `${NS}:operation.${ORDER}_action_${action}`,
        ),
      ),
    );
  return {
    says: await says('agree_by_phone'),
    agreeSays: await says('agree'),
    phone: await on.press('action_agree_by_phone'),
    stage: await on.stage(),
    entries: await entries(),
    reopen: await on.press('action_reopen'),
    after: await on.stage(),
  };
}
const SECOND_WAY = {
  kind: 'extendLifecycle',
  entity: `${NS}:entity.${ORDER}`,
  states: [],
  transitions: [{ label: 'Agree by phone', from: 'Draft', to: 'Agreed' }],
} as const satisfies CustomizationPatch;

/**
 * The fee of an order published from the order after it was agreed, on a
 * release whose stages came before or after the price rule: 'succeeded', or
 * the refusal.
 */
export async function priceAfterAgreed(name: string, parts: readonly string[]) {
  const { authored, release } = releaseOf(parts);
  const on = await orderOn(name, release, {
    delivery_fee_billing_proposal: proposalOf(authored, 'Delivery fee', '25'),
  });
  assert.equal(await on.press('action_agree'), 'succeeded');
  assert.equal(await on.stage(), 'agreed');
  return on.press('delivery_fee_billing_publish');
}

/** What the company holds: net per account role, stock, and the order's own. */
export type Figures = Readonly<Record<string, number>>;
export const plus = (one: Figures, other: Figures): Figures => {
  const all: Record<string, number> = {};
  for (const key of new Set([...Object.keys(one), ...Object.keys(other)])) {
    // Cents, so that no figure is compared in binary fractions.
    const sum =
      (Math.round((one[key] ?? 0) * 100) +
        Math.round((other[key] ?? 0) * 100)) /
      100;
    if (sum) all[key] = sum;
  }
  return all;
};

export interface Case {
  readonly order: string;
  readonly job: string;
  readonly unit: string;
  readonly unitItem: string;
  readonly yard: string;
  readonly out: string;
  readonly customer: string;
  readonly memory: Map<string, string>;
}
export interface Action {
  readonly id: string;
  /** The part of LIVE_PARTS it presses. */
  readonly parts: readonly string[];
  readonly touches: readonly ('money' | 'stock' | 'booking' | 'record')[];
  readonly adds: Figures;
  press(on: Case): Promise<void>;
  undo(on: Case): Promise<void>;
}

export async function partPairsWorld(name: string) {
  const { authored, release } = pairsRelease();
  return worldOn(authored, await timeWorld(name, release));
}

export async function worldOn(
  authored: Row,
  time: Awaited<ReturnType<typeof timeWorld>>,
) {
  await time.link(time.ana);
  const { world, admin, tenant, environment } = time;
  const at = [tenant, environment];
  const plan = JSON.parse(
    (
      await admin.query<{ plan: string }>(
        `SELECT convert_from(blob.canonical_bytes,'UTF8') AS plan
           FROM platform.active_release_pointers p
           JOIN platform.tenant_release_projection_links projection USING (tenant_id,environment_id,release_id)
           JOIN platform.tenant_release_chunk_links chunk USING (tenant_id,environment_id,release_id,projection_instance_id)
           JOIN platform.release_artifact_blobs blob ON blob.content_hash=chunk.chunk_hash AND blob.artifact_kind='projectionChunk'
          WHERE p.tenant_id=$1 AND projection.projection_family_id='northstar.compiler:projection-family.storage-target'`,
        [tenant],
      )
    ).rows[0]!.plan,
  ) as {
    entities: {
      entityId: string;
      physicalTableName: string;
      columns: { canonicalFieldId: string; physicalName: string }[];
    }[];
    relations: {
      relationId: string;
      relationColumn: { physicalName: string };
    }[];
  };
  const entityOf = (local: string) =>
    plan.entities.find((e) => e.entityId === `${NS}:entity.${local}`)!;
  const table = (local: string) =>
    `north_star_module."${entityOf(local).physicalTableName}"`;
  const column = (local: string, fieldId: string) =>
    `"${entityOf(local).columns.find((c) => c.canonicalFieldId === fieldId)!.physicalName}"`;
  const relation = (local: string) =>
    `"${plan.relations.find((r) => r.relationId === `${NS}:relation.${local}`)!.relationColumn.physicalName}"`;
  const stage = (local: string) =>
    column(local, `${NS}:derived_state_field.machine.${local}`);
  const one = async (sql: string, args: readonly unknown[]) => {
    const { rows } = await admin.query<{ id: string }>(sql, [...args]);
    return rows.map(({ id }) => id);
  };

  const revision = async (local: string, id: string) =>
    Number(
      (
        await admin.query<{ revision: string }>(
          `SELECT revision::text FROM ${table(local)} WHERE record_id=$1`,
          [id],
        )
      ).rows[0]!.revision,
    );
  const press = async (
    local: string,
    action: string,
    recordId: string,
    more: Values = {},
  ) => {
    const made = await world.invoke(`${local}_${action}`, {
      recordId,
      expectedRevision: await revision(local, recordId),
      ...more,
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return made;
  };
  const person = headers('manager');
  const { entry, operationGateway, operationMediation } = world.runtime;
  /** What a person reads before Confirm, and the Confirm. */
  const confirm = async (local: string, recordId: string) => {
    const operationId = `${NS}:operation.${local}`;
    const { review, grant } = await entry.run(person, (view) =>
      operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        recordId,
        COMPANY,
      ),
    );
    await entry.run(person, (view) =>
      operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: review.input,
          confirmationGrant: grant,
          idempotencyKey: randomUUID(),
        },
        operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    return review;
  };
  const plain = async (local: string, action: string, id: string) => {
    await press(local, `action_${action}`, id);
  };
  /** An action that does a step on a linked record: read, then confirmed. */
  const move = async (local: string, action: string, recordId: string) => {
    const operationId = `${NS}:operation.${local}_action_${action}`;
    const prepared = await entry.run(person, (view) =>
      operationGateway.prepareMoveReview(
        view,
        operationMediation.issueInvocation(view, 'UI'),
        operationId,
        recordId,
        COMPANY,
      ),
    );
    assert.ok(prepared.grant, JSON.stringify(prepared));
    await entry.run(person, (view) =>
      operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: prepared.input ?? null,
          idempotencyKey: randomUUID(),
          confirmationGrant: prepared.grant ?? null,
        },
        operationMediation.issueInvocation(view, 'UI'),
      ),
    );
  };

  // ---- The company: books, stock at cost, one price ------------------------
  await admin.query(
    `INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01') ON CONFLICT DO NOTHING`,
    [...at, COMPANY],
  );
  await admin.query(
    'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
    [...at, COMPANY],
  );
  const accounts: Record<string, string> = {};
  for (const [code, role] of [
    ['1000', 'undeposited_funds'],
    ['1100', 'receivable'],
    ['1200', 'inventory_asset'],
    ['1300', 'prepaid_expense'],
    ['2150', 'accrued_liability'],
    ['4000', 'revenue'],
    ['5000', 'cost_of_sales'],
    ['6000', 'expense'],
  ] as const) {
    const [there] = await one(
      'SELECT account_id::text AS id FROM platform.ledger_accounts WHERE company_id=$1 AND account_code=$2',
      [COMPANY, code],
    );
    accounts[role] = there ?? randomUUID();
    if (!there)
      await admin.query(
        'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$5)',
        [...at, COMPANY, accounts[role], code, `northstar.ledger:role.${role}`],
      );
  }
  await admin.query(
    'INSERT INTO platform.ledger_account_maps(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
    [...at, COMPANY],
  );
  // The owner names the two accounts an order's own posting uses.
  for (const role of ['expense', 'prepaid_expense'])
    await admin.query(
      'INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
      [...at, COMPANY, `northstar.ledger:role.${role}`, accounts[role]],
    );
  const master = async (kind: string, values: Values) => {
    const recordId = randomUUID();
    const made = await world.invoke(`${kind}_create`, {
      recordId,
      values: Object.fromEntries(
        Object.entries(values).map(([key, value]) => [
          `${NS}:field.${kind}_${key}`,
          value,
        ]),
      ),
      relations: {},
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
  };
  const place = (label: string) =>
    master('location', {
      code: `L-${randomUUID().slice(0, 8)}`,
      name: label,
      type: `${NS}:option.warehouse`,
    });
  const item = (label: string) =>
    master('item', {
      sku: `I-${randomUUID().slice(0, 8)}`,
      name: label,
      description: null,
      base_unit: 'EA',
      price_cad: '25',
    });
  const party = () =>
    master('party', {
      name: `Customer ${randomUUID().slice(0, 6)}`,
      number: `C-${randomUUID().slice(0, 8)}`,
    });
  const shelf = await place('Shelf');
  const part = await item('Part');
  const books = await enrolBuilderBooks(
    admin,
    [tenant, environment, COMPANY],
    false,
    'receipt',
    {
      asset: accounts.inventory_asset!,
      clearing: accounts.accrued_liability!,
      expense: accounts.cost_of_sales!,
    },
  );
  await books.enable(`${NS}:operation.${LINES}_stock_slip_take`);
  await books.enable(`${NS}:operation.${LINES}_stock_return_put_back`);
  /** Received at these prices, ten each. */
  const receive = async (
    what: string,
    where: string,
    costs: readonly string[],
  ) =>
    seedInventoryValuation(
      {
        item: what,
        location: where,
        customer: await party(),
        scope: COMPANY,
        invoke: world.invoke,
        create: (local, values, relations) =>
          world.create(local, values, relations),
      },
      { costs },
    );
  // Every part leaves the shelf at 10.00.
  for (let lot = 0; lot < 1; lot += 1) await receive(part, shelf, ['5', '15']);

  // The company's own day: by UTC a bill of the evening is dated tomorrow.
  const day = (shift = 0) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Edmonton' }).format(
      new Date(Date.now() + shift * 86_400_000),
    );
  const civil = (shift: number) => ({
    schemaVersion: 'northstar.date-time-value/v1',
    civil: `${day(shift)}T09:00`,
    zone: 'America/Edmonton',
  });
  const order = async (customer: string, more: Values = {}) => {
    const id = (
      await world.create(
        ORDER,
        {
          name: `Order ${randomUUID().slice(0, 6)}`,
          currency: 'CAD',
          day: day(),
          fee: '7',
          priority: `${NS}:option.${ORDER}_priority_normal`,
          starts_at: civil(-3),
          ends_at: civil(-1),
          ...more,
        },
        { customer },
      )
    ).recordId;
    return id;
  };
  const holder = await order(await party(), {
    delivery_fee_billing_proposal: proposalOf(authored, 'Delivery fee', '25'),
  });
  await press(ORDER, 'delivery_fee_billing_publish', holder);

  // ---- What a person reads of all of it ------------------------------------
  const figures = async (on: Case): Promise<Figures> => {
    const out: Record<string, number> = {};
    for (const { role, net } of (
      await admin.query<{ role: string; net: string }>(
        `SELECT replace(l.role_id,'northstar.ledger:role.','') AS role,
                (sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)/100.0)::text AS net
           FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
          WHERE x.tenant_id=$1 GROUP BY 1`,
        [tenant],
      )
    ).rows)
      out[role] = Number(net);
    const balance = 'posted_stock_balance';
    const cell = (local: string) =>
      column(balance, `${NS}:field.${balance}_${local}`);
    const onHand = async (of: string, where: string) =>
      Number(
        (
          await admin.query<{ n: string }>(
            `SELECT coalesce(sum(${cell('posted_quantity')}),0)::text AS n FROM ${table(balance)}
              WHERE ${cell('item_id')}::text=$1 AND ${cell('location_id')}::text=$2`,
            [of, where],
          )
        ).rows[0]!.n,
      );
    out['parts on the shelf'] = await onHand(part, shelf);
    out['unit in the yard'] = await onHand(on.unitItem, on.yard);
    out['unit out'] = await onHand(on.unitItem, on.out);
    const count = async (sql: string, args: readonly unknown[]) =>
      (await one(`SELECT 'x' AS id FROM ${sql}`, args)).length;
    out['orders agreed'] = await count(
      `${table(ORDER)} WHERE record_id=$1 AND ${stage(ORDER)} LIKE '%_agreed'`,
      [on.order],
    );
    out['units in repair'] = await count(
      `${table(UNIT)} WHERE record_id=$1 AND ${stage(UNIT)} LIKE '%_in_repair'`,
      [on.unit],
    );
    out['units booked out'] = await count(
      `platform.booking_commitments WHERE booking_id=$1 AND state='inUse'`,
      [on.memory.get('booking') ?? null],
    );
    out['jobs of the order'] = await count(
      `${table(JOB)} WHERE ${relation(`${JOB}_order`)}=$1 AND archived_at IS NULL`,
      [on.order],
    );
    out['open on bills'] =
      Math.round(
        100 *
          Number(
            (
              await admin.query<{ n: string }>(
                `SELECT coalesce(sum(${column(BILL, `${NS}:field.${BILL}_balance`)}),0)::text AS n FROM ${table(BILL)}
                  WHERE ${relation(`${BILL}_customer`)}=$1 AND ${stage(BILL)} NOT LIKE '%_void' AND ${stage(BILL)} NOT LIKE '%_draft'`,
                [on.customer],
              )
            ).rows[0]!.n,
          ),
      ) / 100;
    // What the order's page adds up from its lines.
    const { values } = await world.read(ORDER, on.order);
    out['lines total'] = Number(values[`${NS}:field.${ORDER}_lines_total`]);
    return plus(out, {});
  };

  /** One customer, one order with two lines, its job, a unit in the yard. */
  const start = async (): Promise<Case> => {
    const customer = await party();
    const id = await order(customer);
    for (const [index, [quantity, price]] of [
      ['2', '9.1'],
      ['1', '3.33'],
    ].entries())
      await world.create(
        LINES,
        {
          line_number: String(index + 1),
          description: `Line ${String(index + 1)}`,
          quantity: quantity!,
          unit: 'EA',
          price: price!,
        },
        { parent: id, product: part, take_from: shelf },
      );
    const yard = await place('Yard');
    const outside = await place('Out');
    const unitItem = await item('Unit');
    const unit = (
      await world.create(
        UNIT,
        { name: `U-${randomUUID().slice(0, 6)}`, places: '1' },
        { stock_item: unitItem, kept_at: yard, out_at: outside },
      )
    ).recordId;
    await receive(unitItem, yard, ['100']);
    const job = (
      await world.create(
        JOB,
        {
          name: 'Job',
          currency: 'CAD',
          rate: '30',
          day: day(),
        },
        { customer, unit },
      )
    ).recordId;
    return {
      order: id,
      job,
      unit,
      unitItem,
      yard,
      out: outside,
      customer,
      memory: new Map(),
    };
  };

  /** The one bill of a customer that waits, dated and issued. */
  const issueDraft = async (customer: string) => {
    const drafts = await one(
      `SELECT record_id::text AS id FROM ${table(BILL)} WHERE ${relation(`${BILL}_customer`)}=$1
          AND archived_at IS NULL AND ${stage(BILL)} LIKE '%_draft'`,
      [customer],
    );
    assert.equal(drafts.length, 1, 'one bill waits');
    await press(BILL, 'update', drafts[0]!, {
      patch: { [`${NS}:field.${BILL}_document_date`]: day() },
    });
    await confirm(`${BILL}_action_issue`, drafts[0]!);
    return drafts[0]!;
  };
  const voids = async (local: string, id: string) => {
    await press(local, 'action_void', id, { arguments: {} });
  };
  /** A bill by hand of one line, issued. */
  const byHand = async (customer: string, amount: string) => {
    const id = (
      await world.create(
        BILL,
        { name: 'By hand', currency: 'CAD', document_date: day() },
        { customer },
      )
    ).recordId;
    await world.create(
      `${BILL}_lines`,
      { line_number: '1', what: 'Work', amount },
      { parent: id },
    );
    await confirm(`${BILL}_action_issue`, id);
    return id;
  };

  const owed = (amount: number): Figures => ({
    receivable: amount,
    revenue: -amount,
    'open on bills': amount,
  });
  const PAYMENT = 'custom_payments';
  const CREDIT = 'custom_credit_notes';
  const used = async (verb: string, payment: string, given: Values) => {
    const made = await world.invoke(`custom_payment_uses_${verb}`, {
      recordId: payment,
      expectedRevision: await revision(PAYMENT, payment),
      arguments: given,
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  };
  let clocked = Date.now() - 20 * 86_400_000;
  /** The slip or return that a button prepares, by what was there before. */
  const prepared = async (local: string, prepare: () => Promise<unknown>) => {
    const ready = () =>
      one(
        `SELECT record_id::text AS id FROM ${table(local)} WHERE archived_at IS NULL AND ${stage(local)} LIKE '%_ready'`,
        [],
      );
    const before = await ready();
    await prepare();
    const made = (await ready()).filter((id) => !before.includes(id));
    assert.equal(made.length, 1, `one ${local} is prepared`);
    return made[0]!;
  };
  const actions: Action[] = [
    {
      id: 'bill',
      parts: ['raise.bill', 'books.bill'],
      touches: ['money'],
      // 2 x 9.10 and 1 x 3.33
      adds: owed(21.53),
      async press(on) {
        await press(ORDER, 'bills_generate', on.order);
        on.memory.set('bill', await issueDraft(on.customer));
      },
      undo: (on) => voids(BILL, on.memory.get('bill')!),
    },
    {
      id: 'take',
      parts: ['stock.cost'],
      touches: ['stock', 'money'],
      adds: {
        'parts on the shelf': -3,
        inventory_asset: -30,
        cost_of_sales: 30,
      },
      async press(on) {
        const slip = `${LINES}_stock_slip`;
        const id = await prepared(slip, () =>
          world.invoke(`${LINES}_stock_draft_take`, { recordId: on.order }),
        );
        await confirm(`${slip}_take`, id);
        on.memory.set('slip', id);
      },
      async undo(on) {
        const back = `${LINES}_stock_return`;
        const id = await prepared(back, () =>
          world.invoke(`${LINES}_stock_draft_put_back`, {
            recordId: on.memory.get('slip')!,
          }),
        );
        await confirm(`${back}_put_back`, id);
      },
    },
    {
      id: 'handOver',
      parts: ['booking.tracked', 'booking.stock'],
      touches: ['booking', 'stock'],
      adds: { 'unit in the yard': -1, 'unit out': 1, 'units booked out': 1 },
      async press(on) {
        const book = async (verb: string, args: Values) => {
          const reviewed =
            verb === 'start'
              ? await entry.run(person, (view) =>
                  operationGateway.previewUnitStock(
                    view,
                    `${NS}:operation.${ORDER}_unit_start`,
                    on.order,
                    String(args.bookingId),
                    COMPANY,
                  ),
                )
              : null;
          return (
            await press(ORDER, `unit_${verb}`, on.order, {
              arguments: { ...args, ...reviewed?.arguments },
            })
          ).capabilityResult as { bookingId: string; revision: number };
        };
        const held = await book('hold', {
          resourceId: on.unit,
          quantity: '1',
          interval: { kind: 'now', end: `${day(2)}T09:00` },
        });
        const sure = await book('confirm', {
          bookingId: held.bookingId,
          bookingRevision: held.revision,
        });
        const gone = await book('start', {
          bookingId: held.bookingId,
          bookingRevision: sure.revision,
          reason: null,
        });
        on.memory.set('booking', held.bookingId);
        on.memory.set('bookingRevision', String(gone.revision));
      },
      async undo(on) {
        const bookingId = on.memory.get('booking')!;
        const reviewed = await entry.run(person, (view) =>
          operationGateway.previewUnitStock(
            view,
            `${NS}:operation.${ORDER}_unit_return`,
            on.order,
            bookingId,
            COMPANY,
          ),
        );
        await press(ORDER, 'unit_return', on.order, {
          arguments: {
            bookingId,
            bookingRevision: Number(on.memory.get('bookingRevision')),
            reason: null,
            ...reviewed?.arguments,
          },
        });
      },
    },
    {
      id: 'agree',
      parts: ['stage.plain', 'books.order'],
      touches: ['money'],
      adds: { expense: 7, prepaid_expense: -7, 'orders agreed': 1 },
      press: (on) => plain(ORDER, 'agree', on.order),
      undo: (on) => plain(ORDER, 'reopen', on.order),
    },
    {
      id: 'makeJob',
      parts: ['raise.once'],
      touches: ['record'],
      adds: { 'jobs of the order': 1 },
      press: async (on) => {
        await press(ORDER, 'jobs_generate', on.order);
      },
      async undo(on) {
        const [made] = await one(
          `SELECT record_id::text AS id FROM ${table(JOB)} WHERE ${relation(`${JOB}_order`)}=$1 AND archived_at IS NULL`,
          [on.order],
        );
        await press(JOB, 'archive', made!);
      },
    },
    {
      id: 'repair',
      parts: ['step.unit'],
      touches: ['booking'],
      adds: { 'units in repair': 1 },
      press: (on) => move(JOB, 'start', on.job),
      async undo(on) {
        await plain(UNIT, 'back_in_service', on.unit);
        await plain(JOB, 'put_back', on.job);
      },
    },
    {
      id: 'fee',
      parts: ['price.once'],
      touches: ['money'],
      adds: owed(25),
      async press(on) {
        await press(ORDER, 'billing_generate', on.order);
        on.memory.set('fee', await issueDraft(on.customer));
      },
      undo: (on) => voids(BILL, on.memory.get('fee')!),
    },
    {
      id: 'pay',
      parts: ['owed.payment'],
      touches: ['money'],
      // A bill by hand of 40.00, paid in full.
      adds: { undeposited_funds: 40, revenue: -40 },
      async press(on) {
        const bill = await byHand(on.customer, '40');
        on.memory.set('paid', bill);
        const payment = (
          await world.create(
            PAYMENT,
            {
              name: 'Payment',
              currency: 'CAD',
              amount: '40',
              document_date: day(),
            },
            { customer: on.customer },
          )
        ).recordId;
        await confirm(`${PAYMENT}_action_issue`, payment);
        const applicationId = randomUUID();
        await used('create', payment, {
          lines: [{ applicationId, target: bill, amount: '40.00' }],
        });
        on.memory.set('payment', payment);
        on.memory.set('use', applicationId);
      },
      async undo(on) {
        const payment = on.memory.get('payment')!;
        await used('archive', payment, {
          applicationIds: [on.memory.get('use')!],
        });
        await voids(PAYMENT, payment);
        await voids(BILL, on.memory.get('paid')!);
      },
    },
    {
      id: 'billTime',
      parts: ['time.job', 'raise.billTime'],
      touches: ['money'],
      // Two hours at 30.00
      adds: owed(60),
      async press(on) {
        // Each stretch lies after the one before it.
        clocked += 3 * 3_600_000;
        const from = clocked;
        await time.clock(new Date(from).toISOString());
        const opened = await time.clockIn(time.ana, JOB, on.job);
        await time.clock(new Date(from + 2 * 3_600_000).toISOString());
        await time.clockOut(
          time.ana,
          JOB,
          on.job,
          String(opened.entryId),
          Number(opened.entryRevision ?? 1),
        );
        await time.clock(null);
        await press(JOB, 'bills_time_generate', on.job);
        on.memory.set('time', await issueDraft(on.customer));
      },
      undo: (on) => voids(BILL, on.memory.get('time')!),
    },
    {
      id: 'credit',
      parts: ['owed.credit'],
      touches: ['money'],
      // A bill by hand of 50.00, half of it credited.
      adds: { receivable: 25, revenue: -25, 'open on bills': 50 },
      async press(on) {
        const bill = await byHand(on.customer, '50');
        on.memory.set('credited', bill);
        const [line] = await one(
          `SELECT record_id::text AS id FROM ${table(`${BILL}_lines`)} WHERE ${relation(`${BILL}_lines_parent`)}=$1`,
          [bill],
        );
        const note = (
          await world.create(
            CREDIT,
            { name: 'Credit', currency: 'CAD', document_date: day() },
            { customer: on.customer, invoice: bill },
          )
        ).recordId;
        await world.create(
          `${CREDIT}_lines`,
          { line_number: '1', item: 'Back', amount: '25' },
          { parent: note, invoice_line: line! },
        );
        await confirm(`${CREDIT}_action_issue`, note);
        on.memory.set('note', note);
      },
      async undo(on) {
        await voids(CREDIT, on.memory.get('note')!);
        await voids(BILL, on.memory.get('credited')!);
      },
    },
  ];
  return {
    time,
    world,
    admin,
    start,
    figures,
    actions,
    table,
    relation,
    issueDraft,
    press,
  };
}
