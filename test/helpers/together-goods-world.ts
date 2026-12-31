/**
 * TOGETHER-1, slice 2: goods in the books of two companies of one owner, moved
 * by the actions the pages use: ordered, received at a cost, taken out for an
 * order, billed by what was taken, and a bill whose cost is added to stock. The
 * record types are those the tests made in Customize.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { PoolClient } from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import {
  deriveLineStockIds,
  draftLinkedDocument,
  draftLineBilling,
  draftRecordAdditions,
  lineBillingKey,
  takenBillingTargets,
} from '../../packages/customization/src/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksAuthored, NS, type Json } from './monthly-books-designs.js';
import {
  BILL,
  INVOICE,
  today,
  type OwnBillsWorld,
} from './own-company-bills-world.js';
import {
  operatorDesignatesCostOfSales,
  operatorDesignatesStockAccounts,
  operatorEnablesStockBooksRoute,
} from './stock-operator-fixture.js';

const BUY = 'custom_purchase_orders';
const ARRIVAL = 'custom_goods_receipts';
/** Made up in Customize; no code names it. */
const SELL = 'custom_quay_orders';
const STOCK = deriveLineStockIds(`${NS}:entity.${SELL}_lines`);
const RECEIVE = `${NS}:operation.${ARRIVAL}_action_receive_stock`;
const BILL_TAKEN = 'Bill what was taken';
const SENT = 'custom_sent_back';
const SEND = `${NS}:operation.${SENT}_action_move_goods`;
/** What a company adds so that goods of an arrival can go back, and part of what
 * was taken for an order can come home. */
export const goodsGoBack = (before: readonly Json[]): readonly Json[] =>
  [
    [
      ARRIVAL,
      { goodsBack: { label: 'Sent back', againLabel: 'Taken in again' } },
    ],
    [SELL, { partReturns: true }],
  ].reduce<Json[]>(
    (made, [type, choice]) => [
      ...made,
      draftRecordAdditions(
        booksAuthored([...before, ...made] as never),
        `${NS}:entity.${String(type)}`,
        choice as never,
      ) as unknown as Json,
    ],
    [],
  );

/** As a person chooses them on the forms: a bill's cost may join the goods, and
 * an order is billed by what was taken. */
export const goodsDesign = (before: readonly Json[]): readonly Json[] => {
  const cost: Json = {
    kind: 'declareStockCosts',
    entity: `${NS}:entity.${BILL}`,
  };
  const orders = draftLinkedDocument(
    booksAuthored(before as never),
    `${NS}:entity.location`,
    'Quay orders',
    'exactDecimal',
    {
      linesLabel: 'Entries',
      valueLabel: 'Pieces',
      stock: 'demandAndTakeWithCost',
      reference: { label: 'Product', target: `${NS}:entity.item` },
      headerReference: { label: 'Buyer', target: `${NS}:entity.party` },
      columns: [
        { label: 'A piece', format: 'money' },
        { label: 'Charge', format: 'money' },
      ],
    } as never,
  ) as unknown as Json;
  const listed = takenBillingTargets(
    booksAuthored([...before, cost, orders] as never),
  ).filter(
    (one) =>
      one.document === `${NS}:entity.${INVOICE}` &&
      one.amount === `${NS}:field.${SELL}_lines_a_piece`,
  );
  assert.equal(listed.length, 1, JSON.stringify(listed.map((l) => l.amount)));
  return [
    cost,
    orders,
    draftLineBilling(listed, lineBillingKey(listed[0]!), BILL_TAKEN)
      .member as unknown as Json,
  ];
};

export async function goodsBooks(
  w: OwnBillsWorld,
  companies: readonly string[],
  { goBack = false } = {},
) {
  const { pool, app } = w;
  const scoped = async <T>(run: (db: PoolClient) => Promise<T>): Promise<T> => {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [w.tenantId, w.environmentId, await w.as(async (v) => v.principalId)],
      );
      const answer = await run(db);
      await db.query('COMMIT');
      return answer;
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  };
  for (const company of companies) {
    if (company !== COMPANY) {
      const s = COMPOSED_APPLICATION_INVENTORY_SCOPE;
      await pool.query(
        `SELECT platform.provision_inventory_scope($1,$2,$3,$4,$4,$5,$6,
           (SELECT contract_release_root FROM platform.inventory_posting_configurations WHERE legal_entity_id=$7),
           $8::smallint,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
        [
          w.tenantId,
          w.environmentId,
          company,
          `CO-${company.slice(0, 6)}`,
          'UTC',
          '00:00',
          COMPANY,
          s.configurationVersion,
          s.negativeStock,
          s.maximumBackdateDays,
          s.adjustmentReasonRequirement,
          s.transferReasonRequirement,
          s.countReasonRequirement,
          s.correctionReasonRequirement,
          s.rebaselineReasonRequirement,
          s.adjustmentApprovalThreshold,
          s.transferApprovalThreshold,
          s.countApprovalThreshold,
          s.correctionApprovalThreshold,
          s.rebaselineApprovalThreshold,
        ],
      );
    }
    for (const [code, kind, label] of [
      ['1200', 'inventory_asset', 'Goods'],
      ['2100', 'accrued_liability', 'Arrived, not billed'],
      ['5000', 'cost_of_sales', 'Cost of goods'],
    ] as const) {
      const id = randomUUID();
      w.accounts.set(`${company} ${code}`, id);
      await w.asOwner(
        'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
        [company, id, code, `northstar.ledger:role.${kind}`, label],
      );
    }
    const at = (code: string) => w.accounts.get(`${company} ${code}`)!;
    await scoped(async (db) => {
      await operatorDesignatesStockAccounts(
        db,
        company,
        at('1200'),
        at('2100'),
      );
      await operatorDesignatesCostOfSales(db, company, at('5000'));
      for (const operation of [
        RECEIVE,
        STOCK.issueOperationId,
        STOCK.returnOperationId,
        ...(goBack ? [SEND] : []),
      ])
        await operatorEnablesStockBooksRoute(db, company, operation);
    });
  }
  const location = randomUUID();
  await w.succeeded('location_create', {
    recordId: location,
    relations: {},
    values: {
      [`${NS}:field.location_code`]: 'PIER',
      [`${NS}:field.location_name`]: 'Pier',
      [`${NS}:field.location_type`]: `${NS}:option.warehouse`,
    },
  });
  const item = async (name: string) => {
    const recordId = randomUUID();
    await w.succeeded('item_create', {
      recordId,
      relations: {},
      values: {
        [`${NS}:field.item_sku`]: name.toUpperCase(),
        [`${NS}:field.item_name`]: name,
        [`${NS}:field.item_base_unit`]: 'EA',
      },
    });
    return recordId;
  };
  const create = async (
    type: string,
    company: string,
    values: Readonly<Record<string, ImmutableJsonValue>>,
    links: Readonly<Record<string, string>>,
  ) => {
    const recordId = randomUUID();
    const of = (
      kind: string,
      all: Readonly<Record<string, ImmutableJsonValue>>,
    ) =>
      Object.fromEntries(
        Object.entries(all).map(([k, v]) => [`${NS}:${kind}.${type}_${k}`, v]),
      );
    await w.succeeded(`${type}_create`, {
      recordId,
      legalEntityId: company,
      values: of('field', values),
      relations: of('relation', links),
    });
    return recordId;
  };
  const revision = async (type: string, recordId: string) =>
    (
      await pool.query<{ r: number }>(
        `SELECT revision::int AS r FROM ${w.table(`${NS}:entity.${type}`).name} WHERE record_id=$1`,
        [recordId],
      )
    ).rows[0]!.r;
  const move = async (type: string, recordId: string, action: string) =>
    w.succeeded(`${type}_action_${action}`, {
      recordId,
      expectedRevision: await revision(type, recordId),
    });
  /** What the page shows before the yes, and then the yes. */
  const confirm = (operationId: string, recordId: string, company: string) =>
    w.as(async (view) => {
      const { operationGateway: gateway, operationMediation } = app.runtime;
      const { review, grant } = await gateway.prepareIssueConfirmation(
        view,
        operationId,
        recordId,
        company,
      );
      const done = await gateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: review.input,
          confirmationGrant: grant,
          idempotencyKey: randomUUID(),
        },
        operationMediation.issueInvocation(view, 'UI'),
      );
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    });
  /** Ordered and arrived at this cost of one piece. */
  const arrive = async (
    company: string,
    supplier: string,
    product: string,
    quantity: string,
    cost: string,
  ) => {
    const order = await create(
      BUY,
      company,
      { name: 'Order', currency: 'CAD' },
      { location, supplier },
    );
    const origin = await create(
      `${BUY}_lines`,
      company,
      {
        line_number: '1',
        description: 'Goods',
        ordered: quantity,
        unit: 'EA',
        unit_price: cost,
        amount: '0',
      },
      { parent: order, product },
    );
    await move(BUY, order, 'open');
    const recordId = await create(
      ARRIVAL,
      company,
      {
        name: 'Arrival',
        currency: 'CAD',
        received_at: {
          schemaVersion: 'northstar.date-time-value/v1',
          // These companies keep their calendar in UTC.
          civil: new Date(Date.now() - 1_000).toISOString().slice(0, -1),
        },
      },
      { location, purchase_order: order },
    );
    await create(
      `${ARRIVAL}_lines`,
      company,
      {
        line_number: '1',
        description: 'Goods',
        received: quantity,
        unit: 'EA',
        unit_cost: cost,
      },
      { parent: recordId, product, stock_location: location, origin },
    );
    await move(ARRIVAL, recordId, 'mark_ready');
    await confirm(RECEIVE, recordId, company);
    return recordId;
  };
  /** Sold and taken out of stock; the order, to be billed. */
  const sell = async (
    company: string,
    customer: string,
    product: string,
    quantity: string,
    price: string,
  ) => {
    const order = await create(
      SELL,
      company,
      { name: 'Sale', currency: 'CAD' },
      { location, buyer: customer },
    );
    await create(
      `${SELL}_lines`,
      company,
      {
        line_number: '1',
        description: 'Goods',
        pieces: quantity,
        a_piece: price,
        charge: String(Number(quantity) * Number(price)),
      },
      { parent: order, product },
    );
    await move(SELL, order, 'open');
    await w.succeeded(STOCK.takeOperationId.split(':operation.')[1]!, {
      recordId: order,
    });
    const slips = w.table(STOCK.slipEntityId);
    const { rows } = await pool.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${slips.name} s WHERE to_jsonb(s)::text LIKE '%'||$1||'%'`,
      [order],
    );
    assert.equal(rows.length, 1);
    await confirm(STOCK.issueOperationId, rows[0]!.id, company);
    return order;
  };
  /** What was taken, on an invoice that is issued. */
  const bill = async (company: string, order: string) =>
    w
      .as(async (view) => {
        const { documentGenerations } = view.projections.surface.payload as {
          documentGenerations: { label: string; operationId: string }[];
        };
        const { operationId } = documentGenerations.find(
          (one) => one.label === BILL_TAKEN,
        )!;
        const input = {
          recordId: order,
          expectedRevision: await revision(SELL, order),
        };
        const { operationGateway, operationMediation } = app.runtime;
        const done = await operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: randomUUID(),
            confirmationGrant: operationMediation.issueConfirmationGrant(
              view,
              operationId,
              input,
            ),
          },
          operationMediation.issueInvocation(view, 'UI', company),
        );
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        const { documentId } = done.capabilityResult as { documentId: string };
        return documentId;
      })
      .then(async (recordId) => {
        await w.succeeded(`${INVOICE}_update`, {
          recordId,
          expectedRevision: await revision(INVOICE, recordId),
          patch: { [w.id('field', `${INVOICE}_document_date`)]: today() },
        });
        await w.issue(INVOICE, recordId, undefined, company);
        return recordId;
      });
  /** "Add cost to stock" on an issued bill, for the goods of one arrival. */
  const addToStock = (
    company: string,
    paper: string,
    amount: string,
    arrival: string,
  ) =>
    scoped(async (db) => {
      const { rows } = await db.query<{ id: string }>(
        'SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1',
        [arrival],
      );
      const of = [
        company,
        `${NS}:entity.${BILL}`,
        paper,
        JSON.stringify({ amount, split: 'quantity', receipts: rows[0]!.id }),
      ];
      const { plan } = (
        await db.query<{ plan: { digest: string } }>(
          'SELECT north_star_internal.stock_cost_plan($1,$2,$3,$4,$5) AS plan',
          [w.releaseId, ...of],
        )
      ).rows[0]!;
      await db.query(
        'SELECT north_star_internal.stock_cost_add($1,$2,$3,$4,$5,$6,$7,$8)',
        [w.releaseId, 'test:operation.add', ...of, plan.digest, randomUUID()],
      );
    });
  /** The same taken out of stock again, by the way the bill's own page has. */
  const undoCost = (company: string, paper: string) =>
    scoped(async (db) => {
      const { rows } = await db.query<{ id: string }>(
        'SELECT a.addition_id::text AS id FROM platform.stock_cost_additions a WHERE a.source_record_id=$1 AND a.undoes IS NULL',
        [paper],
      );
      const of = [company, `${NS}:entity.${BILL}`, paper, rows.at(-1)!.id];
      const { plan } = (
        await db.query<{ plan: { digest: string } }>(
          'SELECT north_star_internal.stock_cost_undo_plan($1,$2,$3,$4) AS plan',
          of,
        )
      ).rows[0]!;
      await db.query(
        'SELECT north_star_internal.stock_cost_undo($1,$2,$3,$4,$5,$6,$7,$8)',
        [w.releaseId, 'test:operation.undo', ...of, plan.digest, randomUUID()],
      );
    });
  const linesOf = async (type: string, link: string, recordId: string) => {
    const lines = w.table(`${NS}:entity.${type}`);
    const { rows } = await pool.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${lines.name} WHERE ${lines.column(`${NS}:relation.${type}_${link}`)}=$1 AND archived_at IS NULL`,
      [recordId],
    );
    return rows.map(({ id }) => id);
  };
  /** Goods of an arrival go back to whoever sent them. */
  const sendBack = async (
    company: string,
    arrival: string,
    quantity: string,
  ) => {
    const [line] = await linesOf(`${ARRIVAL}_lines`, 'parent', arrival);
    const { rows } = await pool.query<{ origin: string }>(
      `SELECT ${w.table(`${NS}:entity.${ARRIVAL}_lines`).column(`${NS}:relation.${ARRIVAL}_lines_origin`)}::text AS origin
         FROM ${w.table(`${NS}:entity.${ARRIVAL}_lines`).name} WHERE record_id=$1`,
      [line],
    );
    const recordId = await create(
      SENT,
      company,
      {
        name: 'Return',
        sent_back_at: {
          schemaVersion: 'northstar.date-time-value/v1',
          civil: new Date(Date.now() - 500).toISOString().slice(0, -1),
        },
      },
      { arrival },
    );
    await create(
      `${SENT}_lines`,
      company,
      { line_number: '1', description: 'Goods', quantity, unit: 'EA' },
      { parent: recordId, arrival_line: line!, order_line: rows[0]!.origin },
    );
    await move(SENT, recordId, 'mark_ready');
    await confirm(SEND, recordId, company);
  };
  /** What was taken for an order comes home, or a part of it. */
  const comesHome = async (
    company: string,
    order: string,
    quantity: string,
  ) => {
    const slips = w.table(STOCK.slipEntityId);
    const { rows } = await pool.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${slips.name} s WHERE to_jsonb(s)::text LIKE '%'||$1||'%'`,
      [order],
    );
    const { rows: taken } = await pool.query<{ line: string }>(
      'SELECT source_line_id::text AS line FROM platform.inventory_movement_facts WHERE source_record_id=$1',
      [rows[0]!.id],
    );
    const drafted = await w.succeeded(
      STOCK.putBackOperationId.split(':operation.')[1]!,
      {
        recordId: rows[0]!.id,
        quantities: [{ lineId: taken[0]!.line, quantity }],
        sendAgain: false,
      },
    );
    const back = drafted.readBack!.recordId;
    await confirm(STOCK.returnOperationId, back, company);
  };
  return {
    item,
    arrive,
    sell,
    bill,
    addToStock,
    undoCost,
    sendBack,
    comesHome,
    linesOf,
  };
}
