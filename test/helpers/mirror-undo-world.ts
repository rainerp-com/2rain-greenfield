/**
 * LEDGER-ENTRIES-2: a company that keeps its stock in the books, where one
 * press takes a unit out at 9,400.00 and issues an invoice of 11,300.00, and
 * one later press takes both back. The later press stands for an operation of
 * the platform: it locks as the header of `planJournalMirrors` says, calls that
 * door, and runs the two undos by their own operations in one transaction.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  applyCustomizationPatches,
  draftSettlement,
} from '../../packages/customization/src/index.js';
import { planJournalMirrors } from '../../packages/postgres-provider/src/entry-plan.js';
import { counterpartyLockText } from '../../packages/postgres-provider/src/issue-locks.js';
import { withModuleRuntimeRole } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import {
  commitConfirmedSteps,
  withRecordWrite,
} from '../../packages/postgres-provider/src/record-writer-transaction.js';
import { lockStepRecords } from '../../packages/postgres-provider/src/step-locks.js';
import { acquireStockIdentityLocks } from '../../packages/postgres-provider/src/stock-serializer.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
} from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { NS } from '../agent/agent-world.js';
import { withReceiptBooks } from './builder-stock-books.js';
import { DOCGEN_BILL } from './docgen-fixture.js';
import { seedInventoryValuation } from './inventory-valuation-fixture.js';
import {
  dateInvoice,
  ORDER,
  postingBefore,
  postingRelease,
  SLIP,
  TAKE_SLIP,
} from './step-posting-fixture.js';
import { stepPostingWorld } from './step-posting-world.js';

type Row = Record<string, unknown>;
const VOID = `${NS}:operation.custom_invoice_action_void`;
const PUT_BACK = `${NS}:operation.custom_work_order_lines_stock_return_put_back`;
const BACK = `${NS}:entity.custom_work_order_lines_stock_return`;
const ana = { headers: { cookie: 'northstar-demo-actor=manager' } };

/** With a payment and a credit note of the invoice's own lines. `late`: parts
 * also come back while the job is closed. */
export function undoRelease(
  late = false,
  /** What this company added besides; nothing, as a rule. */
  more: (before: Row) => Row = (before) => before,
) {
  let before = postingBefore(
    [
      {
        kind: 'declareOpenItemPosting',
        entity: DOCGEN_BILL.invoice,
        defaultRoleId: 'northstar.ledger:role.revenue',
        allowedRoleIds: ['northstar.ledger:role.revenue'],
      },
    ],
    { costed: true, ways: true, untaxed: true, late },
  );
  for (const [label, use, prefix, creditRole] of [
    ['Receipt', 'Receipt use', 'RC', undefined],
    ['Credit', 'Credit use', 'CN', CREDIT_INVOICE_LINES],
  ] as const) {
    const change = draftSettlement(before, label, {
      target: DOCGEN_BILL.invoice,
      applicationLabel: use,
      prefix,
      ...(creditRole && { creditRole }),
    });
    assert.ok(change, label);
    const result = applyCustomizationPatches(before, change.patches as never);
    assert.equal(
      result.status,
      'applied',
      JSON.stringify(result).slice(0, 900),
    );
    const { authored } = result as { authored: Row };
    authored.package = before.package;
    before = authored;
  }
  before = more(before) as typeof before;
  return postingRelease(before, [dateInvoice(before)], (authored) => {
    const booked = withReceiptBooks(authored) as {
      operations: { operationId: string }[];
    };
    // A move between two places, confirmed by a person, with no money moved.
    return {
      ...booked,
      operations: booked.operations.map((operation) =>
        operation.operationId === `${NS}:operation.inventory_transaction_post`
          ? {
              ...operation,
              stockBinding: {
                bindingVersion: 'stockAccounting/v1',
                familyId: `${NS}:entity.inventory_transaction`,
                effect: 'transfer',
                assetRole: 'northstar.ledger:role.inventory_asset',
                counterRole: 'northstar.ledger:role.inventory_asset',
              },
            }
          : operation,
      ),
    };
  });
}

export interface Undo {
  readonly order: string;
  readonly invoice: string;
  readonly slip: string;
  readonly back: string;
  /** The stock transaction of the slip. */
  readonly transaction: string;
  readonly attempt: string;
  readonly keys: readonly [string, string];
  readonly voids: { readonly input: ImmutableJsonValue };
  readonly puts: { readonly input: ImmutableJsonValue; readonly grant: string };
}

/** What a person's page is told, from the outside in. */
const words = (error: unknown): string => {
  const said: string[] = [];
  let at = error as { code?: string; message: string; cause?: unknown };
  while (at) {
    said.push(`${String(at.code)} ${at.message}`);
    at = at.cause as typeof at;
  }
  return said.join(' < ');
};

export async function mirrorUndoWorld(
  name: string,
  late = false,
  more?: (before: Row) => Row,
) {
  const s = await stepPostingWorld(name, undoRelease(late, more));
  const { admin, company, world, table, relation } = s;
  await s.books();
  await s.costedStock();
  await s.addAccount('1050', 'undeposited_funds');
  await admin.query(
    "UPDATE platform.ledger_accounts SET active=false WHERE account_code='4500'",
  );
  const unit = await s.master('item', {
    [`${NS}:field.item_sku`]: 'UNIT-1',
    [`${NS}:field.item_name`]: 'Unit',
  });
  const supplier = (
    await admin.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${table(`${NS}:entity.party`)} LIMIT 1`,
    )
  ).rows[0]!.id;
  await seedInventoryValuation(
    {
      item: unit,
      location: s.van,
      customer: supplier,
      scope: company,
      invoke: world.invoke,
      create: (local, values, relations) =>
        world.create(local, values, relations),
    },
    {
      costs: ['9400', '9400', '9400'],
      effectiveAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
    },
  );
  /** The company's day now: a document made after midnight has the new one. */
  const today = async () =>
    (
      await admin.query<{ day: string }>(
        "SELECT (now() AT TIME ZONE 'America/Edmonton')::date::text AS day",
      )
    ).rows[0]!.day;
  /** A job with one unit on it, charged at 11,300.00, not finished. */
  const open = async (label: string, item = unit) => {
    const id = await s.create(
      'work_order',
      { name: label, currency: 'CAD', po_number: 'PO-1' },
      { client: s.client, take_from: s.van },
    );
    await s.create(
      'work_order_lines',
      {
        line_number: '1',
        part: `${label} 1`,
        qty: '1',
        amount: '11300',
        done_on: '2026-01-05',
      },
      { parent: id, item },
    );
    return id;
  };
  /** Finish: the two entries in one press (LEDGER-ENTRIES-1). */
  const sell = async (label: string, item = unit) => {
    const id = await open(label, item);
    const prepared = await s.review('work_order', 'finish', id);
    assert.ok(prepared.grant, JSON.stringify(prepared.review));
    const done = await s.confirm('work_order', 'finish', prepared);
    assert.equal(done.outcome, 'done', done.why);
    return id;
  };
  const one = async (sql: string, args: readonly unknown[]) => {
    const { rows } = await admin.query<{ id: string }>(sql, [...args]);
    assert.equal(rows.length, 1, sql);
    return rows[0]!.id;
  };
  const gateways = world.runtime;
  /** What the person reads before the one yes: the put-back is drafted, both
   * undos are reviewed. Nothing is posted. */
  const prepare = async (label: string, order: string): Promise<Undo> => {
    const slip = await one(
      `SELECT record_id::text AS id FROM ${table(SLIP)} WHERE archived_at IS NULL
        AND ${relation(`${NS}:relation.custom_work_order_lines_stock_slip_work_order`)}=$1`,
      [order],
    );
    const made = await world.invoke(
      'custom_work_order_lines_stock_draft_put_back',
      { recordId: slip },
    );
    assert.equal(made.outcome, 'succeeded');
    const back = await one(
      `SELECT r.record_id::text AS id FROM ${table(BACK)} r WHERE r.archived_at IS NULL AND to_jsonb(r)::text LIKE '%'||$1||'%'
        AND ${s.column(BACK, `${NS}:derived_state_field.machine.custom_work_order_lines_stock_return`)} LIKE '%_ready'`,
      [slip],
    );
    return review(order, slip, back, await s.invoiceOf(label));
  };
  const review = async (
    order: string,
    slip: string,
    back: string,
    invoice: string,
  ): Promise<Undo> => {
    const shown = await gateways.entry.run(ana, (view) =>
      gateways.operationGateway.prepareIssueConfirmation(
        view,
        PUT_BACK,
        back,
        company,
      ),
    );
    return {
      order,
      slip,
      back,
      invoice,
      transaction: await one(
        'SELECT DISTINCT transaction_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1',
        [slip],
      ),
      attempt: randomUUID(),
      keys: [randomUUID(), randomUUID()],
      voids: {
        input: {
          recordId: invoice,
          expectedRevision: await s.revisionOf('invoice', invoice),
          arguments: {},
        },
      },
      puts: { input: shown.review.input, grant: shown.grant },
    };
  };
  /** A button that posts, reviewed; the press is given back. */
  const reviewed = async (operationId: string, recordId: string) => {
    const { review: shown, grant } = await gateways.entry.run(ana, (view) =>
      gateways.operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        recordId,
        company,
      ),
    );
    return () =>
      gateways.entry
        .run(ana, (view) =>
          gateways.operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input: shown.input,
              confirmationGrant: grant,
              idempotencyKey: randomUUID(),
            },
            gateways.operationMediation.issueInvocation(view, 'UI'),
          ),
        )
        .then(() => 'done', words);
  };
  const action = (type: string, does: string) =>
    `${NS}:operation.custom_${type}_action_${does}`;
  /** Money received, not used yet; the press that uses it on an invoice. */
  const payment = async (invoice: string, amount: string) => {
    const receipt = await s.create(
      'receipt',
      { name: 'Paid', currency: 'CAD', document_date: await today(), amount },
      { customer: s.client },
    );
    assert.equal(
      await (
        await reviewed(action('receipt', 'issue'), receipt)
      )(),
      'done',
    );
    const expectedRevision = await s.revisionOf('receipt', receipt);
    const applicationId = randomUUID();
    return {
      use: () =>
        world
          .invoke('custom_receipt_use_create', {
            recordId: receipt,
            expectedRevision,
            arguments: { lines: [{ applicationId, target: invoice, amount }] },
          })
          .then(() => 'done', words),
      release: async () =>
        world.invoke('custom_receipt_use_archive', {
          recordId: receipt,
          expectedRevision: await s.revisionOf('receipt', receipt),
          arguments: { applicationIds: [applicationId] },
        }),
    };
  };
  /** A credit note of the invoice's one line; the press that issues it. */
  const credit = async (invoice: string, amount: string) => {
    const line = await one(
      `SELECT record_id::text AS id FROM ${table(`${NS}:entity.custom_invoice_lines`)}
        WHERE ${relation(`${NS}:relation.custom_invoice_lines_parent`)}=$1 AND archived_at IS NULL`,
      [invoice],
    );
    const id = await s.create(
      'credit',
      { name: 'Less', currency: 'CAD', document_date: await today() },
      { customer: s.client, invoice },
    );
    await s.create(
      'credit_lines',
      { line_number: '1', amount },
      { parent: id, invoice_line: line },
    );
    return { id, issue: await reviewed(action('credit', 'issue'), id) };
  };
  /** A waiting slip or put-back made to look prepared some days ago. */
  const age = (entityId: string, field: string, id: string, days: number) => {
    const at = s.column(entityId, `${NS}:field.${field}`);
    return admin.query(
      `UPDATE ${table(entityId)} SET ${at}=now()-make_interval(days => $2) WHERE record_id=$1`,
      [id, days],
    );
  };
  const dateBack = (back: string, daysAgo: number) =>
    age(
      BACK,
      'custom_work_order_lines_stock_return_returned_at',
      back,
      daysAgo,
    );
  /** What the books hold back of one stock transaction is posted now. */
  const release = async (sourceId: string) => {
    const client = await admin.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `SELECT set_config('north_star.tenant_id',tenant_id::text,true), set_config('north_star.environment_id',environment_id::text,true)
           FROM platform.active_release_pointers WHERE tenant_id=$1`,
        [s.tenant],
      );
      await client.query(
        `SELECT north_star_internal.stock_release_hold($1,transaction_id,now())
           FROM (SELECT DISTINCT transaction_id FROM platform.inventory_movement_facts WHERE source_record_id=$2) one`,
        [company, sourceId],
      );
      await client.query('COMMIT');
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  };
  /** The same sale by its own buttons, the unit taken some days ago. */
  const sellByHand = async (label: string, daysAgo: number) => {
    const id = await open(label);
    const issue = await s.draftByHand(label, id);
    assert.equal(await issue(), 'done');
    await world.invoke('custom_work_order_lines_stock_draft_take', {
      recordId: id,
    });
    const slip = await one(
      `SELECT record_id::text AS id FROM ${table(SLIP)} WHERE ${relation(`${NS}:relation.custom_work_order_lines_stock_slip_work_order`)}=$1`,
      [id],
    );
    await age(
      SLIP,
      'custom_work_order_lines_stock_slip_taken_at',
      slip,
      daysAgo,
    );
    assert.equal(await (await reviewed(TAKE_SLIP, slip))(), 'done');
    return id;
  };
  const post = async (
    kind: string,
    values: Record<string, string>,
    relations: Record<string, string>,
  ) => {
    const draft = await world.create(kind, values, relations);
    const posted = await world.invoke(`${kind}_post`, {
      recordId: draft.recordId,
      expectedRevision: draft.revision,
    });
    assert.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
    return draft;
  };
  const option = (local: string) => `${NS}:option.${local}`;
  /** One of a new part at 9,400.00, its order billed, paid and closed: once it
   * is sold nothing of it is open any more. */
  const buyOne = async (sku: string) => {
    const item = await s.master('item', {
      [`${NS}:field.item_sku`]: sku,
      [`${NS}:field.item_name`]: 'Unit that goes',
    });
    const at = new Date(Date.now() - 3 * 86_400_000).toISOString();
    const order = await world.create(
      'purchase_order',
      { supplier_party_id: supplier, order_date: at, currency: 'CAD' },
      {},
    );
    const line = await world.create(
      'purchase_order_line',
      {
        line_number: '1',
        item_id: item,
        ordered_quantity: '1',
        unit_price: '9400',
        tax_rate_percent: '0',
      },
      { order: order.recordId },
    );
    const press = async (does: string) => {
      const done = await world.invoke(`purchase_order_${does}`, {
        recordId: order.recordId,
        expectedRevision: (await world.read('purchase_order', order.recordId))
          .revision,
      });
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    await press('release');
    const receipt = await world.create(
      'goods_receipt',
      {
        state: option('goods_receipt_state_draft'),
        kind: option('goods_receipt_kind_initial'),
        effective_at: at,
        location_id: s.van,
        reason_code: 'RECEIVE',
        reason_narrative: 'One unit',
      },
      { order: order.recordId },
    );
    await world.create(
      'goods_receipt_line',
      {
        line_number: '1',
        item_id: item,
        quantity: '1',
        unit_id: 'EA',
        cost_status: option('goods_receipt_line_cost_status_known'),
        unit_cost: '9400',
        currency: 'CAD',
      },
      { receipt: receipt.recordId, order_line: line.recordId },
    );
    const came = await world.invoke('goods_receipt_post', {
      recordId: receipt.recordId,
      expectedRevision: receipt.revision,
    });
    assert.equal(came.outcome, 'succeeded', JSON.stringify(came));
    const bill = await post(
      'vendor_bill',
      {
        state: option('vendor_bill_state_draft'),
        bill_date: at,
        supplier_total: '9400',
      },
      { order: order.recordId },
    );
    await post(
      'vendor_payment',
      {
        state: option('vendor_payment_state_draft'),
        payment_date: at,
        amount: '9400',
        method: option('vendor_payment_method_cheque'),
      },
      { bill: bill.recordId },
    );
    await press('close');
    return item;
  };
  /** Two cards of one part made one, by the person's own preview and yes. */
  const mergeParts = async (duplicateId: string, keepId: string) => {
    const pair = { entityId: `${NS}:entity.item`, duplicateId, keepId };
    const seen = await gateways.entry.run(ana, (view) =>
      gateways.recordMerges.preview(view, pair),
    );
    assert.ok(
      seen.kind === 'preview' && seen.confirmation,
      JSON.stringify(seen),
    );
    const { confirmation } = seen;
    const answer = await gateways.entry.run(ana, (view) =>
      gateways.recordMerges.confirm(view, {
        ...pair,
        ...confirmation,
        requestKey: randomUUID(),
      }),
    );
    assert.equal(answer.kind, 'merged', JSON.stringify(answer));
  };
  let shelf: string | undefined;
  /** One unit goes to another place, with no money moved; its press. */
  const transfer = async () => {
    shelf ??= await s.master('location', {
      [`${NS}:field.location_code`]: 'SHELF-2',
      [`${NS}:field.location_name`]: 'Shelf two',
    });
    const id = randomUUID();
    const at = new Date().toISOString();
    await world.create(
      'inventory_transaction',
      {
        actor_id: 'fixture',
        effective_at: at,
        recorded_at: at,
        reason_code: 'MOVE',
        reason_narrative: 'Moved elsewhere',
        source_id: id,
        source_type: 'inventoryTransaction',
        state: `${NS}:option.inventory_transaction_state_draft`,
        type: `${NS}:option.inventory_transaction_type_transfer`,
      },
      {},
      id,
    );
    await world.create(
      'inventory_transaction_line',
      {
        item_id: unit,
        from_location_id: s.van,
        to_location_id: shelf,
        line_number: '1',
        quantity: '1',
        unit_id: 'EA',
      },
      { transaction: id },
    );
    return reviewed(`${NS}:operation.inventory_transaction_post`, id);
  };
  /** The two undos by their own buttons. */
  const byHand = {
    void: (invoice: string) =>
      s
        .press('invoice', 'action_void', invoice, { arguments: {} })
        .then(() => 'done', words),
    back: (back: string) => reviewed(PUT_BACK, back).then((go) => go(), words),
  };
  const pool = (gateways.recordTemplates as unknown as { readonly pool: Pool })
    .pool;
  /** Steps (1) to (3) of the door's header. */
  const lock = async (
    client: PoolClient,
    scope: { readonly tenantId: string; readonly environmentId: string },
    undo: Undo,
    /** The part the unit was merged into since. */
    leadsTo: readonly string[] = [],
  ) => {
    await acquireStockIdentityLocks(
      client,
      [unit, ...leadsTo].map((itemId) => ({
        ...{ tenantId: scope.tenantId, environmentId: scope.environmentId },
        legalEntityId: company,
        itemId,
        locationId: s.van,
      })),
    );
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      counterpartyLockText(scope, company, s.client),
    ]);
    await withModuleRuntimeRole(client, () =>
      lockStepRecords(
        client,
        s.storage as unknown as Parameters<typeof lockStepRecords>[1],
        scope,
        [
          { entityId: ORDER, recordId: undo.order },
          { entityId: DOCGEN_BILL.invoice, recordId: undo.invoice },
          { entityId: SLIP, recordId: undo.slip },
          { entityId: BACK, recordId: undo.back },
        ],
        [{ entityId: `${NS}:entity.location`, recordId: s.van }],
      ),
    );
  };
  /** The one press. `door`: what stands where the door is called. */
  const undoBoth = (
    undo: Undo,
    {
      door = true,
      only,
      locks = lock,
      order = ['void', 'back'],
      between,
    }: {
      readonly door?: boolean;
      readonly only?: 'void' | 'back';
      readonly locks?: typeof lock;
      readonly order?: readonly ('void' | 'back')[];
      /** Between the door and the first undo. */
      readonly between?: () => Promise<unknown>;
    } = {},
  ): Promise<string> =>
    gateways.entry
      .run(ana, (view) => {
        const context = trustedContextForRequestRuntimeView(view);
        const invoke = (
          operationId: string,
          input: ImmutableJsonValue,
          key: string,
          grant: string,
        ) =>
          gateways.operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input,
              idempotencyKey: key,
              confirmationGrant: grant,
            },
            gateways.operationMediation.issueInvocation(view, 'UI'),
          );
        return commitConfirmedSteps(pool, context, undo.attempt, async () => {
          await withRecordWrite(pool, context, async (client) => {
            await locks(client, context, undo);
            if (door)
              await planJournalMirrors(
                client,
                context,
                view.release.releaseId,
                {
                  companyId: company,
                  invoices: [undo.invoice],
                  slips: [undo.transaction],
                },
              );
          });
          await between?.();
          for (const step of order) {
            if (only && step !== only) continue;
            if (step === 'void')
              await invoke(
                VOID,
                undo.voids.input,
                undo.keys[0],
                gateways.operationMediation.issueConfirmationGrant(
                  view,
                  VOID,
                  undo.voids.input,
                ),
              );
            else
              await invoke(
                PUT_BACK,
                undo.puts.input,
                undo.keys[1],
                undo.puts.grant,
              );
          }
        });
      })
      .then(() => 'done', words);
  /** Every entry by its number: what made it, its day, and its lines. */
  const journal = async () =>
    (
      await admin.query<{
        n: number;
        reason: string;
        day: string;
        /** The company's day at the moment the entry was made. */
        made: string;
        lines: string[];
      }>(
        `SELECT x.entry_number::int AS n, x.reason_code AS reason, x.accounting_date::text AS day,
                (x.recorded_at AT TIME ZONE 'America/Edmonton')::date::text AS made,
                array_agg(a.account_code || ' ' || l.side || ' ' || l.amount ORDER BY a.account_code, l.side) AS lines
           FROM platform.ledger_entries x
           JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
           JOIN platform.ledger_accounts a ON a.account_id=l.account_id
          GROUP BY x.entry_number, x.reason_code, x.accounting_date, x.recorded_at ORDER BY x.entry_number`,
      )
    ).rows;
  /** The company's day at the moment the last entry was made: midnight may
   * have passed since the world was built. */
  const lastMade = async () => (await journal()).at(-1)!.made;
  /** What each account stands at, in cents, debit less credit. */
  const balances = async () =>
    Object.fromEntries(
      (
        await admin.query<{ code: string; net: string }>(
          `SELECT a.account_code AS code, sum(b.debit_total-b.credit_total)::text AS net FROM platform.ledger_balances b
             JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id) GROUP BY 1 ORDER BY 1`,
        )
      ).rows.map(({ code, net }) => [code, Number(net)]),
    );
  /** The unit in the van: how many, and the cents all its movements stand for. */
  const stock = async () =>
    (
      await admin.query<{ units: number; cents: number }>(
        `SELECT sum(m.quantity_delta)::float8 AS units, sum(k.minor_delta)::float8 AS cents FROM platform.inventory_movement_facts m
           JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id) WHERE m.item_id=$1`,
        [unit],
      )
    ).rows[0]!;
  return {
    ...s,
    unit,
    today,
    open,
    sell,
    prepare,
    reviewAgain: (undo: Undo) =>
      review(undo.order, undo.slip, undo.back, undo.invoice),
    reviewed,
    payment,
    credit,
    byHand,
    dateBack,
    release,
    sellByHand,
    transfer,
    lock,
    buyOne,
    mergeParts,
    undoBoth,
    journal,
    lastMade,
    balances,
    stock,
  };
}
