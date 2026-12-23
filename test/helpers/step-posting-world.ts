/**
 * STEPS-2 (b), (c): a company with ten parts in the van and work orders to
 * finish, on the release of `step-posting-fixture.ts`. Ana presses.
 */
import { randomUUID } from 'node:crypto';

import {
  renderSurfaceRuntimeWithData,
  submitSurfaceRuntimeIntent,
} from '../../apps/web/src/surface-runtime.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { composedApplicationSeed } from '../../packages/domain/src/app/seed.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { stepEdgesWorld } from './step-edges-world.js';
import {
  DOCUMENT_DATE,
  ISSUE,
  postingRelease,
  SLIP,
  TAKE_SLIP,
} from './step-posting-fixture.js';
import { enrolBuilderBooks } from './builder-stock-books.js';
import { seedInventoryValuation } from './inventory-valuation-fixture.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';

type Values = Record<string, ImmutableJsonValue>;

const PUT_BACK_SLIP = `${NS}:operation.custom_work_order_lines_stock_return_put_back`;

/** What a person reads of a page. */
export const textOf = (html: string) =>
  html
    .replace(/<(script|style)[^>]*>.*?<\/\1>/gsu, '')
    .replace(/<[^>]+>/gu, ' ')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&')
    .replace(/\s+/gu, ' ');

export async function stepPostingWorld(
  name: string,
  release: ReturnType<typeof postingRelease> = postingRelease(),
) {
  const s = await stepEdgesWorld(name, release);
  const { world, admin } = s;
  const seed = composedApplicationSeed('distributor');
  const master = async (kind: string, values: Values = {}) => {
    const recordId = randomUUID();
    const seeded = seed.find(
      (row) => row.operationId === `${NS}:operation.${kind}_create`,
    )!;
    await world.invoke(`${kind}_create`, {
      recordId,
      values: { ...(seeded.values as Values), ...values },
      relations: {},
    });
    return recordId;
  };
  const item = await master('item', {
    [`${NS}:field.item_sku`]: 'FILTER-1',
    [`${NS}:field.item_name`]: 'Filter',
  });
  const van = await master('location', {
    [`${NS}:field.location_code`]: 'VAN-1',
    [`${NS}:field.location_name`]: 'Van one',
  });
  const unit = String(
    (await world.read('item', item)).values[`${NS}:field.item_base_unit`],
  );
  /** Puts parts into the van. */
  const stock = async (quantity: string) => {
    const id = randomUUID();
    const at = new Date().toISOString();
    await world.create(
      'inventory_transaction',
      {
        actor_id: 'fixture',
        effective_at: at,
        recorded_at: at,
        reason_code: 'SETUP',
        reason_narrative: 'Opening balance',
        source_id: id,
        source_type: 'inventoryTransaction',
        state: `${NS}:option.inventory_transaction_state_draft`,
        type: `${NS}:option.inventory_transaction_type_adjustment`,
      },
      {},
      id,
    );
    await world.create(
      'inventory_transaction_line',
      {
        item_id: item,
        to_location_id: van,
        line_number: '1',
        quantity,
        unit_id: unit,
      },
      { transaction: id },
    );
    await world.invoke('inventory_transaction_post', {
      recordId: id,
      expectedRevision: 1,
    });
  };
  const client = (
    await world.invoke('custom_client_create', {
      recordId: randomUUID(),
      relations: {},
      values: { [`${NS}:field.custom_client_name`]: 'Acme' },
    })
  ).readBack!.recordId;
  /** A work order with one line for each quantity and amount. */
  const order = async (
    label: string,
    lines: readonly (readonly [qty: string, amount: string])[],
    more: Values = {},
  ) => {
    const id = await s.create(
      'work_order',
      { name: label, currency: 'CAD', po_number: 'PO-1' },
      { client, take_from: van },
    );
    const lineIds: string[] = [];
    for (const [at, [qty, amount]] of lines.entries())
      lineIds.push(
        await s.create(
          'work_order_lines',
          {
            line_number: String(at + 1),
            part: `${label} ${String(at + 1)}`,
            qty,
            amount,
            done_on: '2026-01-05',
            ...more,
          },
          { parent: id, item },
        ),
      );
    return { id, lineIds };
  };
  // The physical names, from the release's own storage plan.
  const plan = JSON.parse(
    (
      await admin.query<{ plan: string }>(
        `SELECT convert_from(blob.canonical_bytes,'UTF8') AS plan
           FROM platform.active_release_pointers p
           JOIN platform.tenant_release_projection_links projection USING (tenant_id,environment_id,release_id)
           JOIN platform.tenant_release_chunk_links chunk USING (tenant_id,environment_id,release_id,projection_instance_id)
           JOIN platform.release_artifact_blobs blob ON blob.content_hash=chunk.chunk_hash AND blob.artifact_kind='projectionChunk'
          WHERE p.tenant_id=$1 AND projection.projection_family_id='northstar.compiler:projection-family.storage-target'`,
        [s.tenant],
      )
    ).rows[0]!.plan,
  ) as {
    entities: {
      entityId: string;
      physicalTableName: string;
      columns: { canonicalFieldId: string; physicalName: string }[];
    }[];
    documentStock?: {
      operations: { operationId: string; reads: { queryId: string }[] }[];
    };
    relations: {
      relationId: string;
      relationColumn: { physicalName: string };
    }[];
  };
  /** What the review of a stock document reads, as the release lists it. */
  const stockReads = (operationId: string) =>
    plan
      .documentStock!.operations.find((one) => one.operationId === operationId)!
      .reads.map(({ queryId }) => queryId);
  const table = (entityId: string) =>
    `north_star_module."${plan.entities.find((e) => e.entityId === entityId)!.physicalTableName}"`;
  const column = (entityId: string, fieldId: string) =>
    `"${
      plan.entities
        .find((e) => e.entityId === entityId)!
        .columns.find((c) => c.canonicalFieldId === fieldId)!.physicalName
    }"`;
  const relation = (relationId: string) =>
    `"${plan.relations.find((r) => r.relationId === relationId)!.relationColumn.physicalName}"`;
  const onHand = async () =>
    Number(
      (
        await admin.query<{ n: string }>(
          `SELECT coalesce(sum(${column(`${NS}:entity.posted_stock_balance`, `${NS}:field.posted_stock_balance_posted_quantity`)}),0)::text AS n
             FROM ${table(`${NS}:entity.posted_stock_balance`)}
            WHERE ${column(`${NS}:entity.posted_stock_balance`, `${NS}:field.posted_stock_balance_item_id`)}::text=$1`,
          [item],
        )
      ).rows[0]!.n,
    );
  const INVOICE = `${NS}:entity.custom_invoice`;
  const invoiceField = (local: string) =>
    column(INVOICE, `${NS}:field.custom_invoice_${local}`);
  const INVOICE_LINES = `${NS}:entity.custom_invoice_lines`;
  /** The live invoices with a line of this order: [number, total, stage]. */
  const invoices = async (label: string) =>
    (
      await admin.query<{ number: string; total: string; state: string }>(
        `SELECT i.${invoiceField('number')} AS number, trim_scale(i.${invoiceField('total')})::text AS total,
                split_part(i.${column(INVOICE, `${NS}:derived_state_field.machine.custom_invoice`)},'custom_invoice_',2) AS state
           FROM ${table(INVOICE)} i
          WHERE i.archived_at IS NULL AND EXISTS (SELECT FROM ${table(INVOICE_LINES)} l
            WHERE l.${relation(`${NS}:relation.custom_invoice_lines_parent`)}=i.record_id AND l.archived_at IS NULL
              AND l.${column(INVOICE_LINES, `${NS}:field.custom_invoice_lines_item`)} LIKE $1)
          ORDER BY 1`,
        [`${label} %`],
      )
    ).rows.map((row) => [row.number, row.total, row.state]);
  const slips = async (orderId: string) =>
    (
      await admin.query<{ state: string }>(
        `SELECT split_part(${column(SLIP, `${NS}:derived_state_field.machine.custom_work_order_lines_stock_slip`)},'stock_slip_',2) AS state
           FROM ${table(SLIP)} WHERE archived_at IS NULL
            AND ${relation(`${NS}:relation.custom_work_order_lines_stock_slip_work_order`)}=$1`,
        [orderId],
      )
    ).rows.map(({ state }) => state);
  /** Everything one finished order leaves behind. */
  const left = async (label: string, id: string) => ({
    stage: await s.stateOf('work_order', id),
    slips: await slips(id),
    invoices: await invoices(label),
    onHand: await onHand(),
  });
  /** The company's books, one account for each role, and one 5 % tax. */
  const books = async () => {
    const { rows } = await admin.query<{ environment: string }>(
      'SELECT environment_id::text AS environment FROM platform.active_release_pointers WHERE tenant_id=$1',
      [s.tenant],
    );
    const at = [s.tenant, rows[0]!.environment];
    const receipt = async (action: string) => {
      const id = randomUUID();
      await admin.query(
        `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
         VALUES ($1,$2,$3,$4,$5,repeat('c',64),'{}')`,
        [...at, id, randomUUID(), action],
      );
      return id;
    };
    await admin.query('SELECT north_star_internal.tax_put_code($1,$2,$3,$4)', [
      ...at,
      JSON.stringify({
        code: 'TEST-GST',
        label: 'TEST-GST (fixture)',
        active: true,
        version: {
          effectiveFrom: '2026-01-01',
          components: [
            {
              componentId: 'ca.gst',
              jurisdictionId: 'ca',
              label: 'ca.gst',
              ratePercent: '5',
              recoverablePercent: '100',
            },
          ],
        },
      }),
      await receipt('putCode'),
    ]);
    await admin.query(
      `INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
         registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,'ca','RT-0001','2026-01-01',$4)`,
      [...at, COMPANY, await receipt('putRegistration')],
    );
    await admin.query(
      `INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')
         ON CONFLICT DO NOTHING`,
      [...at, COMPANY],
    );
    await admin.query(
      'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
      [...at, COMPANY],
    );
    const taxAccount = randomUUID();
    for (const [code, kind] of [
      ['1100', 'receivable'],
      ['4000', 'revenue'],
      ['4500', 'other_income'],
      ['2100', 'tax_payable'],
    ] as const)
      await admin.query(
        'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$5)',
        [
          ...at,
          COMPANY,
          kind === 'tax_payable' ? taxAccount : randomUUID(),
          code,
          `northstar.ledger:role.${kind}`,
        ],
      );
    await admin.query(
      'INSERT INTO platform.ledger_account_maps(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
      [...at, COMPANY],
    );
    await admin.query(
      `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,qualifier,currency_code,account_id)
       VALUES ($1,$2,$3,'northstar.ledger:role.tax_payable','ca.gst',NULL,$4)`,
      [...at, COMPANY, taxAccount],
    );
  };
  /** One more account of a role, which then stands for it alone. */
  const addAccount = (code: string, role: string) =>
    admin.query(
      `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
       SELECT tenant_id,environment_id,company_id,gen_random_uuid(),$1,$2,true,$1 FROM platform.ledger_companies WHERE company_id=$3`,
      [code, `northstar.ledger:role.${role}`, COMPANY],
    );
  /** The company keeps its stock in the books, each slip at its cost, with
   * parts received at a price; `books` has run. */
  const costedStock = async () => {
    await addAccount('1200', 'inventory_asset');
    await addAccount('2150', 'accrued_liability');
    await addAccount('5000', 'cost_of_sales');
    const { rows } = await admin.query<{ code: string; id: string }>(
      `SELECT account_code AS code, account_id::text AS id FROM platform.ledger_accounts WHERE company_id=$1`,
      [COMPANY],
    );
    const account = (code: string) => rows.find((row) => row.code === code)!.id;
    const environment = await admin.query<{ id: string }>(
      'SELECT environment_id::text AS id FROM platform.active_release_pointers WHERE tenant_id=$1',
      [s.tenant],
    );
    const enrolled = await enrolBuilderBooks(
      admin,
      [s.tenant, environment.rows[0]!.id, COMPANY],
      false,
      'receipt',
      {
        asset: account('1200'),
        clearing: account('2150'),
        expense: account('5000'),
      },
    );
    await enrolled.enable(TAKE_SLIP);
    await enrolled.enable(PUT_BACK_SLIP);
    const supplier = await admin.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${table(`${NS}:entity.party`)} LIMIT 1`,
    );
    await seedInventoryValuation({
      item,
      location: van,
      customer: supplier.rows[0]!.id,
      scope: COMPANY,
      invoke: world.invoke,
      create: (local, values, relations) =>
        world.create(local, values, relations),
    });
  };
  /** The invoice with a line of this order, draft or issued, not void. */
  const invoiceOf = async (label: string) => {
    const { rows } = await admin.query<{ id: string }>(
      `SELECT DISTINCT i.record_id::text AS id FROM ${table(INVOICE)} i
         JOIN ${table(INVOICE_LINES)} l ON l.${relation(`${NS}:relation.custom_invoice_lines_parent`)}=i.record_id
        WHERE l.${column(INVOICE_LINES, `${NS}:field.custom_invoice_lines_item`)} LIKE $1 AND l.archived_at IS NULL
          AND i.${column(INVOICE, `${NS}:derived_state_field.machine.custom_invoice`)} NOT LIKE '%_void'`,
      [`${label} %`],
    );
    return rows[0]!.id;
  };
  /** Bill by hand, on its own button; then these cells of the draft. */
  const billByHand = async (
    label: string,
    orderId: string,
    patch: Values = { [DOCUMENT_DATE]: '2026-01-05' },
  ) => {
    await s.press('work_order', 'invoice_generate', orderId);
    const id = await invoiceOf(label);
    if (Object.keys(patch).length)
      await s.press('invoice', 'update', id, { patch });
    return id;
  };
  /** The same work by its own buttons: billed and dated; the press that issues
   * it, reviewed, is given back. */
  const draftByHand = async (label: string, orderId: string) => {
    const id = await billByHand(label, orderId);
    const { entry, operationGateway, operationMediation } = world.runtime;
    const ana = { headers: { cookie: 'northstar-demo-actor=manager' } };
    const { review, grant } = await entry.run(ana, (view) =>
      operationGateway.prepareIssueConfirmation(view, ISSUE, id, COMPANY),
    );
    return () =>
      entry
        .run(ana, (view) =>
          operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId: ISSUE,
              input: review.input,
              confirmationGrant: grant,
              idempotencyKey: randomUUID(),
            },
            operationMediation.issueInvocation(view, 'UI'),
          ),
        )
        .then(
          () => 'done',
          (error: unknown) => `${String((error as { code?: string }).code)}`,
        );
  };
  /** The page of an order: the review its Finish opens, its yes, the record. */
  const page = async (
    recordId: string,
    action = 'finish',
    more: Record<string, string> = {},
    /** The application as it runs now, when a later release is live. */
    runtime = world.runtime,
  ) => {
    const url = `/?surface=${encodeURIComponent(`${NS}:surface.custom_work_order_detail`)}&record=${recordId}&${encodeURIComponent(`${NS}:parameter.custom_work_order_get_legal_entity_scope`)}=${COMPANY}`;
    const { entry, queryGateway, operationGateway, operationMediation } =
      runtime;
    const gateways = {
      queryGateway,
      operationGateway,
      operationMediation,
      recordApprovals: runtime.recordApprovals,
    };
    const ana = { headers: { cookie: 'northstar-demo-actor=manager' } };
    const press = (fields: Record<string, string>) =>
      entry.run(ana, (view) =>
        submitSurfaceRuntimeIntent(view, url, fields, gateways),
      );
    const shown = await press({
      operationId: `${NS}:operation.custom_work_order_action_${action}`,
      ...more,
      recordId,
      expectedRevision: String(
        (await world.read('custom_work_order', recordId)).revision,
      ),
      idempotencyKey: randomUUID(),
    });
    return {
      html: shown.html,
      text: textOf(shown.html),
      confirm: () =>
        press(
          Object.fromEntries(
            Array.from(
              shown.html.matchAll(
                /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
              ),
              (m) => [m[1]!, m[2]!.replaceAll('&quot;', '"')],
            ),
          ),
        ),
      record: () =>
        entry.run(ana, (view) =>
          renderSurfaceRuntimeWithData(view, url, gateways),
        ),
    };
  };
  /** The record's own page, nothing pressed. */
  const pageOf = (recordId: string) => {
    const { entry, queryGateway, operationGateway, operationMediation } =
      world.runtime;
    return entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) =>
        renderSurfaceRuntimeWithData(
          view,
          `/?surface=${encodeURIComponent(`${NS}:surface.custom_work_order_detail`)}&record=${recordId}&${encodeURIComponent(`${NS}:parameter.custom_work_order_get_legal_entity_scope`)}=${COMPANY}`,
          { queryGateway, operationGateway, operationMediation },
        ),
    );
  };
  const BACK = `${NS}:entity.custom_work_order_lines_stock_return`;
  /** The one of its type that waits for Confirm. */
  const waits = (entityId: string) => {
    const local = entityId.split('.').at(-1)!;
    return `${column(entityId, `${NS}:derived_state_field.machine.${local}`)} LIKE '%_ready'`;
  };
  /** Confirm on a slip or a return: reviewed, then posted. */
  const confirmStock = async (operationId: string, recordId: string) => {
    const { entry, operationGateway, operationMediation } = world.runtime;
    const ana = { headers: { cookie: 'northstar-demo-actor=manager' } };
    const { review, grant } = await entry.run(ana, (view) =>
      operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        recordId,
        COMPANY,
      ),
    );
    await entry.run(ana, (view) =>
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
  };
  /** Every slip of an order comes back whole, by the buttons of its page. */
  const putBack = async (orderId: string) => {
    const { rows } = await admin.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${table(SLIP)}
        WHERE ${relation(`${NS}:relation.custom_work_order_lines_stock_slip_work_order`)}=$1 AND archived_at IS NULL`,
      [orderId],
    );
    for (const { id } of rows) {
      await world.invoke('custom_work_order_lines_stock_draft_put_back', {
        recordId: id,
      });
      const { rows: made } = await admin.query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${table(BACK)} WHERE ${waits(BACK)}`,
      );
      await confirmStock(PUT_BACK_SLIP, made[0]!.id);
    }
  };
  /** Take, and Confirm on the slip, by their own buttons. */
  const takeByHand = async (orderId: string) => {
    await world.invoke('custom_work_order_lines_stock_draft_take', {
      recordId: orderId,
    });
    const { rows } = await admin.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${table(SLIP)}
        WHERE ${relation(`${NS}:relation.custom_work_order_lines_stock_slip_work_order`)}=$1 AND archived_at IS NULL
          AND ${waits(SLIP)}`,
      [orderId],
    );
    await confirmStock(TAKE_SLIP, rows[0]!.id);
  };
  const revoke = (operation: string) =>
    admin.query(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
        WHERE permission_id LIKE '%' || $1 AND revoked_at IS NULL`,
      [operation],
    );
  return {
    ...s,
    master,
    item,
    van,
    client,
    company: COMPANY,
    stock,
    newOrder: order,
    onHand,
    invoices,
    slips,
    left,
    revoke,
    books,
    addAccount,
    costedStock,
    billByHand,
    draftByHand,
    invoiceOf,
    page,
    pageOf,
    putBack,
    takeByHand,
    stockReads,
    storage: plan,
    table,
    column,
    relation,
  };
}
