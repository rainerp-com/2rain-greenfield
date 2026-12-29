/**
 * SUPPLIER-CREDIT-1 on PostgreSQL without a browser: the finished design
 * (`supplier-credit-design`), one company whose books keep stock, and each step
 * through the same gateways the pages use: created, moved, reviewed, confirmed.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import pg, { type Pool } from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { composedApplicationSeed } from '../../packages/domain/src/app/seed.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { goodsSentBack } from '../../packages/postgres-provider/src/staff-charge-sources.js';
import { billedReturns } from '../../packages/postgres-provider/src/supplier-credits-waiting.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { actualReceiptBooks } from './actual-receipt-books.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from './stock-tracking-owner.js';
import { supplierCreditApplication } from './supplier-credit-design.js';

const NS = 'northstar.app:';
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
export const T = {
  order: 'custom_purchase_orders',
  receipt: 'custom_goods_receipts',
  bill: 'custom_supplier_bills',
  payment: 'custom_supplier_payments',
  sent: 'custom_sent_back_to_supplier',
  again: 'custom_taken_in_again',
  credit: 'custom_supplier_credit',
  plain: 'custom_agreed_credit',
  sale: 'custom_sales_orders',
} as const;
type Values = Record<string, ImmutableJsonValue>;

export const instantOf = (value: Date): ImmutableJsonValue => ({
  schemaVersion: 'northstar.date-time-value/v1',
  // The scope's company keeps its calendar in this zone.
  civil: new Date(
    new Date(
      value.toLocaleString('en-US', {
        timeZone: COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone,
      }) + ' UTC',
    ).valueOf() + value.getMilliseconds(),
  )
    .toISOString()
    .slice(0, -1),
});
export const dayOf = (value = new Date()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone,
  }).format(value);

export type CreditWorld = Awaited<ReturnType<typeof prepare>>;

export async function withSupplierCredit(
  slug: string,
  run: (world: CreditWorld) => Promise<void>,
  books = true,
  /** SALES-TAX-T7A: the same design with more changes on top of it. */
  { compiled }: { compiled: unknown } = supplierCreditApplication(),
) {
  await withEphemeralPostgres(
    slug,
    async ({ connection, pool }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      const runtime = await createComposedApplicationRuntime({
        compiledApplication: compiled as ReturnType<
          typeof supplierCreditApplication
        >['compiled'],
        databaseUrl,
        tenantSlug: slug,
        migrationsDirectory: resolve('db/migrations'),
        localDemoIdentity: true,
        inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
      });
      try {
        await run(
          await prepare(
            runtime,
            pool,
            databaseUrl,
            String(connection.database),
            slug,
            books,
          ),
        );
      } finally {
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

export async function prepare(
  runtime: Awaited<ReturnType<typeof createComposedApplicationRuntime>>,
  pool: Pool,
  databaseUrl: string,
  database: string,
  slug: string,
  books: boolean,
  /** The application brought the seed's own records already. */
  seeded = false,
  /** COST-HOME-1: the place the business has already. */
  at?: string,
) {
  const world = worldOver(runtime, database, databaseUrl, slug);
  const scope = (
    await pool.query<{ t: string; e: string }>(
      'SELECT tenant_id AS t,environment_id AS e FROM platform.active_release_pointers LIMIT 1',
    )
  ).rows[0]!;
  const keys = [scope.t, scope.e, COMPANY];
  /** A statement as the database's own functions run it, rolled back or kept. */
  const scoped = async <R extends object>(
    sql: string,
    values: unknown[] = [],
    keep = false,
  ) => {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        keys.slice(0, 2),
      );
      const { rows } = await db.query<R>(sql, values);
      await db.query(keep ? 'COMMIT' : 'ROLLBACK');
      return rows;
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  };
  const seed = composedApplicationSeed('distributor');
  const master = async (kind: string, values: Values = {}) => {
    const record = seed.find(
      (r) => r.operationId === `${NS}operation.${kind}_create`,
    )!;
    const recordId = Object.keys(values).length
      ? randomUUID()
      : record.recordId;
    const made = await world.invoke(kind + '_create', {
      recordId,
      values: { ...(record.values as Values), ...values },
      relations: {},
    });
    assert.equal(made.outcome, 'succeeded', kind);
    return recordId;
  };
  const location = at
    ? at
    : seeded
      ? seed.find((r) => r.operationId === `${NS}operation.location_create`)!
          .recordId
      : await master('location');
  /** LOT-SERIAL-2: `by` follows it by lot ('batch') or serial number. */
  const item = (sku: string, by?: 'batch' | 'unit') =>
    master('item', {
      [`${NS}field.item_sku`]: sku,
      [`${NS}field.item_name`]: sku,
      [`${NS}field.item_base_unit`]: 'EA',
      ...(by && {
        [`${NS}field.item_tracking`]: `${NS}option.item_tracking_${by}`,
      }),
    });
  const followNumbers = async () => {
    const at = { tenantId: scope.t, environmentId: scope.e };
    await switchStockTracking(
      pool,
      at,
      await seatStaffAccount(pool, at, 'staff-owner'),
      COMPANY,
    );
  };
  const supplier = (name: string) =>
    master('party', {
      [`${NS}field.party_number`]: name,
      [`${NS}field.party_name`]: name,
    });
  const setup = books ? await actualReceiptBooks(pool, scope) : undefined;
  const account = async (code: string, role: string) => {
    const id = randomUUID();
    await scoped(
      'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)',
      [COMPANY, id, code, 'northstar.ledger:role.' + role],
      true,
    );
    return id;
  };
  const operation = {
    receive: `${NS}operation.${T.receipt}_action_receive_stock`,
    sendBack: `${NS}operation.${T.sent}_action_move_goods`,
    takeBack: `${NS}operation.${T.again}_action_move_goods`,
    issueBill: `${NS}operation.${T.bill}_action_issue`,
    issueCredit: `${NS}operation.${T.credit}_action_issue`,
    issuePlain: `${NS}operation.${T.plain}_action_issue`,
    takeOut: `${NS}operation.${T.sale}_lines_stock_slip_take`,
    putBack: `${NS}operation.${T.sale}_lines_stock_return_put_back`,
  } as const;
  if (setup) {
    await account('2000', 'payable');
    for (const op of ['receive', 'sendBack', 'takeBack'] as const)
      await setup.enable(operation[op]);
  }

  const succeeded = <R extends { outcome: string }>(
    result: R,
    what: string,
  ) => {
    assert.equal(result.outcome, 'succeeded', what + JSON.stringify(result));
    return result;
  };
  const create = async (
    type: string,
    values: Values,
    links: Values,
    recordId: string = randomUUID(),
  ) => {
    succeeded(
      await world.invoke(type + '_create', {
        recordId,
        legalEntityId: COMPANY,
        values: Object.fromEntries(
          Object.entries(values).map(([k, v]) => [
            `${NS}field.${type}_${k}`,
            v,
          ]),
        ),
        relations: Object.fromEntries(
          Object.entries(links).map(([k, v]) => [
            `${NS}relation.${type}_${k}`,
            v,
          ]),
        ),
      }),
      type,
    );
    return recordId;
  };
  const revision = async (type: string, id: string) =>
    Number(
      (
        await pool.query<{ r: string }>(
          `SELECT revision::text AS r FROM north_star_module.${physicalNameFor('table', `${NS}entity.${type}`)} WHERE record_id=$1`,
          [id],
        )
      ).rows[0]!.r,
    );
  const move = async (type: string, id: string, action: string) =>
    succeeded(
      await world.invoke(`${type}_action_${action}`, {
        recordId: id,
        expectedRevision: await revision(type, id),
      }),
      action,
    );
  const review = (record: string, op: string) =>
    runtime.entry.run(manager, (view) =>
      runtime.operationGateway.prepareIssueConfirmation(
        view,
        op,
        record,
        COMPANY,
      ),
    );
  /** BILL-FIRST-1: the review of an action, with what its list does. */
  const look = (record: string, op: string) =>
    runtime.entry.run(manager, (view) =>
      runtime.operationGateway.prepareMoveReview(
        view,
        runtime.operationMediation.issueInvocation(view, 'UI'),
        op,
        record,
        COMPANY,
      ),
    );
  type Looked = Awaited<ReturnType<typeof look>>;
  /** The yes to it; the same key is the same press. */
  const say = (looked: Looked, op: string, key: string = randomUUID()) =>
    runtime.entry.run(manager, (view) =>
      runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: op,
          input: looked.input ?? null,
          confirmationGrant: looked.grant ?? null,
          idempotencyKey: key,
        },
        runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
  type Review = Awaited<ReturnType<typeof review>>;
  const post = (reviewed: Review, op: string, key: string = randomUUID()) =>
    runtime.entry.run(manager, (view) =>
      runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: op,
          input: reviewed.review.input,
          confirmationGrant: reviewed.grant,
          idempotencyKey: key,
        },
        runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
  const confirm = async (record: string, op: string) => {
    const reviewed = await review(record, op);
    succeeded(await post(reviewed, op), op);
    return reviewed.review;
  };

  /** A bill or a credit withdrawn, confirmed as its page confirms it. */
  const voidIt = async (type: string, id: string) =>
    succeeded(
      await world.invoke(type + '_action_void', {
        recordId: id,
        expectedRevision: await revision(type, id),
        arguments: {},
      }),
      'void',
    );

  /** Ordered and arrived: one line, or several of one item. */
  const buy = async (
    supplierId: string,
    itemId: string,
    lines: readonly {
      quantity: string;
      cost: string;
      number?: string;
      /** SHOP-RESULT-2: another place than the usual one. */
      place?: string;
      /** TAX-IN-COST-1: another item than the first one, and the arrival
       * line's own ID, where the order of two of them decides. */
      item?: string;
      id?: string;
    }[],
    at = new Date(Date.now() - 86_400_000),
  ) => {
    const order = await create(
      T.order,
      { name: 'Order', currency: 'CAD' },
      { location, supplier: supplierId },
    );
    const orderLines: string[] = [];
    for (const [i, line] of lines.entries())
      orderLines.push(
        await create(
          T.order + '_lines',
          {
            line_number: String(i + 1),
            description: 'Goods',
            ordered: line.quantity,
            unit: 'EA',
            unit_price: line.cost,
            amount: '0',
          },
          { parent: order, product: line.item ?? itemId },
        ),
      );
    await move(T.order, order, 'open');
    const receipt = await create(
      T.receipt,
      { name: 'Delivery', currency: 'CAD', received_at: instantOf(at) },
      { location, purchase_order: order },
    );
    const received: string[] = [];
    for (const [i, line] of lines.entries())
      received.push(
        await create(
          T.receipt + '_lines',
          {
            line_number: String(i + 1),
            description: 'Goods',
            received: line.quantity,
            unit: 'EA',
            unit_cost: line.cost,
            ...(line.number && { lot_or_serial: line.number }),
          },
          {
            parent: receipt,
            product: line.item ?? itemId,
            stock_location: line.place ?? location,
            origin: orderLines[i]!,
          },
          line.id,
        ),
      );
    await move(T.receipt, receipt, 'mark_ready');
    await confirm(receipt, operation.receive);
    return { order, orderLines, receipt, lines: received, supplierId, itemId };
  };
  type Bought = Awaited<ReturnType<typeof buy>>;
  const draftBill = async (
    bought: Bought,
    lines: readonly {
      quantity: string;
      price: string;
      amount: string;
      /** SALES-TAX-T7A: its tax code, and the arrival line it bills. */
      code?: string;
      /** BILL-ACCOUNT-1: the account the line says. */
      account?: string;
      of?: number;
      item?: string;
    }[],
    header: Values = {},
  ) => {
    const bill = await create(
      T.bill,
      { name: 'Bill', currency: 'CAD', document_date: dayOf(), ...header },
      { supplier: bought.supplierId },
    );
    for (const [i, line] of lines.entries())
      await create(
        T.bill + '_lines',
        {
          line_number: String(i + 1),
          billed: line.quantity,
          unit: 'EA',
          price: line.price,
          amount: line.amount,
          ...(line.code && { tax_code: line.code }),
          ...(line.account && { account_number: line.account }),
        },
        {
          parent: bill,
          request: bought.orderLines[line.of ?? i]!,
          delivery: bought.lines[line.of ?? i]!,
          product: line.item ?? bought.itemId,
        },
      );
    return bill;
  };
  /** A ready return of lines of one arrival. */
  const draftReturn = async (
    bought: Bought,
    lines: readonly { line?: number; quantity: string; orderLine?: string }[],
    at = new Date(),
  ) => {
    const id = await create(
      T.sent,
      { name: 'Return', sent_back_at: instantOf(at) },
      { arrival: bought.receipt },
    );
    const own: string[] = [];
    for (const [i, { line = 0, quantity, orderLine }] of lines.entries())
      own.push(
        await create(
          T.sent + '_lines',
          {
            line_number: String(i + 1),
            description: 'Goods',
            quantity,
            unit: 'EA',
          },
          {
            parent: id,
            arrival_line: bought.lines[line]!,
            order_line: orderLine ?? bought.orderLines[line]!,
          },
        ),
      );
    await move(T.sent, id, 'mark_ready');
    return { id, lines: own };
  };
  type Sent = Awaited<ReturnType<typeof draftReturn>>;
  const draftAgain = async (sent: Sent, bought: Bought, quantity: string) => {
    const id = await create(
      T.again,
      { name: 'Again', taken_in_at: instantOf(new Date()) },
      { return: sent.id },
    );
    await create(
      T.again + '_lines',
      { line_number: '1', description: 'Goods', quantity, unit: 'EA' },
      {
        parent: id,
        return_line: sent.lines[0]!,
        order_line: bought.orderLines[0]!,
      },
    );
    await move(T.again, id, 'mark_ready');
    return id;
  };
  const draftCredit = async (
    supplierId: string,
    sent: { id: string },
    lines: readonly { line: string; quantity: string; amount: string }[],
    day = dayOf(),
    currency = 'CAD',
  ) => {
    const id = await create(
      T.credit,
      { name: 'Credit', currency, document_date: day },
      { supplier: supplierId, goods_sent_back: sent.id },
    );
    for (const [i, line] of lines.entries())
      await create(
        T.credit + '_lines',
        {
          line_number: String(i + 1),
          quantity: line.quantity,
          amount: line.amount,
        },
        { parent: id, line_sent_back: line.line },
      );
    return id;
  };

  /** An ordinary typed credit: an amount against Expense, no goods. */
  const plainCredit = async (supplierId: string, amount: string) => {
    const id = await create(
      T.plain,
      { name: 'Agreed', currency: 'CAD', document_date: dayOf() },
      { supplier: supplierId },
    );
    await create(
      T.plain + '_lines',
      { line_number: '1', item: 'Goods used', amount },
      { parent: id },
    );
    return id;
  };
  /** Sold and taken from stock, at the average stock holds. */
  const takeOut = async (itemId: string, quantity: string) => {
    const order = await create(
      T.sale,
      { name: 'Sale', currency: 'CAD' },
      { location, customer: await supplier('C-' + randomUUID().slice(0, 8)) },
    );
    await create(
      T.sale + '_lines',
      {
        line_number: '1',
        description: 'Goods',
        ordered: quantity,
        unit_price: '1',
        amount: quantity,
      },
      { parent: order, product: itemId },
    );
    await move(T.sale, order, 'open');
    await takeOf(order);
    return order;
  };
  /** What the order still owes, taken; refused when it owes nothing. */
  const takeOf = async (order: string) => {
    const drafted = succeeded(
      await world.invoke(T.sale + '_lines_stock_draft_take', {
        recordId: order,
      }),
      'take',
    );
    const slip = drafted.readBack!.recordId;
    await confirm(slip, operation.takeOut);
    slips.set(order, slip);
    return slip;
  };
  /** The one confirmed slip of a sales order. */
  const slips = new Map<string, string>();
  const slipOf = (order: string) => slips.get(order)!;
  /** A customer's whole slip comes back. */
  const putBack = async (slip: string) => {
    const drafted = succeeded(
      await world.invoke(T.sale + '_lines_stock_draft_put_back', {
        recordId: slip,
      }),
      'put back',
    );
    return confirm(drafted.readBack!.recordId, operation.putBack);
  };
  /** "Returned, credit expected" as a record's page reads it. */
  const waiting = (entity: string, recordId: string) =>
    runtime.entry.run(manager, async (view) =>
      runtime.creditsWaiting(view, COMPANY, {
        entityId: `${NS}entity.${entity}`,
        recordId,
      }),
    );

  /** What a bill's page leaves out of an arrival line as "sent back". */
  const offTheBill = async (line: string) => {
    const login = new URL(databaseUrl);
    login.username = 'north_star_runtime';
    const own = new pg.Pool({ connectionString: login.href, max: 1 });
    const read = runtime.entry.run(manager, (view) => {
      const arrival = {
        entityId: `${NS}entity.${T.receipt}_lines`,
        recordId: line,
      };
      return goodsSentBack(
        runtime.queryGateway,
        view,
        COMPANY,
        arrival,
        'EA',
        () => billedReturns(own, view, COMPANY, arrival),
      );
    });
    return read.finally(() => own.end());
  };

  /** Every account's balance in cents, debit above zero, zero left out. */
  const balances = async () =>
    Object.fromEntries(
      (
        await pool.query<{ role: string; net: string }>(
          `SELECT split_part(a.kind_role_id,'role.',2) AS role,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
             FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING(tenant_id,environment_id,company_id,account_id)
            WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) GROUP BY 1
            HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)<>0 ORDER BY 1`,
          keys,
        )
      ).rows.map((r) => [r.role, r.net]),
    );
  /** Stock value and the clearing account explained, to the cent. */
  const agree = async (why: string) => {
    assert.deepEqual(
      await scoped(
        'SELECT difference,first_movement FROM north_star_internal.stock_books_reconcile($1)',
        [COMPANY],
      ),
      [{ difference: '0', first_movement: null }],
      why + ': stock and books disagree',
    );
    const [row] = await scoped<{
      difference: string;
      unmatched_count: string;
      expected_minor: string;
      credit_expected_minor: string;
    }>('SELECT * FROM north_star_internal.bill_clearing_reconcile($1)', [
      COMPANY,
    ]);
    assert.ok(row, why);
    assert.deepEqual(
      [row.difference, row.unmatched_count],
      ['0', '0'],
      why + ': received-not-billed does not reconcile ' + JSON.stringify(row),
    );
    return row.credit_expected_minor;
  };
  return {
    pool,
    databaseUrl,
    keys,
    scope,
    runtime,
    world,
    manager,
    scoped,
    location,
    account,
    item,
    supplier,
    operation,
    create,
    move,
    review,
    post,
    look,
    say,
    confirm,
    voidIt,
    revision,
    buy,
    draftBill,
    draftReturn,
    draftAgain,
    draftCredit,
    plainCredit,
    takeOut,
    takeOf,
    slipOf,
    putBack,
    followNumbers,
    waiting,
    offTheBill,
    balances,
    agree,
    setup,
  };
}
