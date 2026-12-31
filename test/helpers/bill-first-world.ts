/**
 * BILL-FIRST-1 on PostgreSQL: the made-up types of `bill-first-design`, one
 * company that keeps its stock in the books, each press through the gateways
 * the pages use.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { COMPANY } from '../agent/agent-world.js';
import { actualReceiptBooks } from './actual-receipt-books.js';
import { application, id, R } from './bill-first-design.js';
import type { Json } from './part-for-record-designs.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { dayOf, instantOf, prepare } from './supplier-credit-world.js';

export const DAY = 86_400_000;
export const ago = (days: number) => new Date(Date.now() - days * DAY);
export type BillFirstWorld = Awaited<ReturnType<typeof onTop>>;

export async function withBillFirst(
  slug: string,
  design: Json,
  run: (world: BillFirstWorld) => Promise<void>,
  /** CURRENCY-1: false for a company that keeps no stock in its books. */
  stockInBooks = true,
) {
  await withEphemeralPostgres(
    slug,
    async ({ connection, pool }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      const runtime = await createComposedApplicationRuntime({
        compiledApplication: application(design).compiled as never,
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
        const world = await prepare(
          runtime,
          pool,
          databaseUrl,
          String(connection.database),
          slug,
          false,
        );
        const books = await actualReceiptBooks(
          pool,
          world.scope,
          undefined,
          !stockInBooks,
        );
        await world.account('2000', 'payable');
        await run(await onTop(world, books));
      } finally {
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

async function onTop(
  w: Awaited<ReturnType<typeof prepare>>,
  books: Awaited<ReturnType<typeof actualReceiptBooks>>,
) {
  const supplierId = await w.supplier('ACME');
  const operation = {
    receive: id('operation', `${R.arrival}_action_receive_stock`),
    issue: id('operation', `${R.bill}_action_issue`),
  } as const;
  /** A paper with one line of 10 at 12.00, unless it says another. */
  const paper = async (
    itemId: string,
    {
      quantity = '10',
      price = '12',
      amount = '120',
      dated = dayOf(ago(1)),
      came = dayOf(ago(5)),
      of = supplierId,
      number = `P-${randomUUID()}`,
      ...more
    }: Record<string, string> = {},
    links: Record<string, string> = {},
  ) => {
    const record = await w.create(
      R.paper,
      { name: 'Paper', currency: 'CAD', number, dated, came_on: came },
      { location: w.location, supplier: of, ...links },
    );
    await w.create(
      `${R.paper}_lines`,
      {
        line_number: '1',
        description: 'Reeds',
        quantity,
        unit: 'EA',
        unit_price: price,
        amount,
        ...more,
      },
      { parent: record, product: itemId, place: w.location },
    );
    return record;
  };
  /** The IDs of every record of one type. */
  const all = async (type: string) =>
    (
      await w.pool.query<{ id: string }>(
        `SELECT record_id::text AS id FROM north_star_module.${physicalNameFor('table', id('entity', type))} ORDER BY 1`,
      )
    ).rows.map((row) => row.id);
  /** Presses a button that makes a record; its ID. */
  const make = async (type: string, record: string, made: string) => {
    const before = await all(made);
    const done = await w.world.invoke(
      `${type}_${made.replace(/^custom_/u, '')}_generate`,
      { recordId: record, expectedRevision: await w.revision(type, record) },
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    const news = (await all(made)).filter((one) => !before.includes(one));
    assert.equal(news.length, 1, 'one is made');
    return news[0]!;
  };
  const edit = async (
    type: string,
    record: string,
    values: Record<string, unknown>,
  ) => {
    const done = await w.world.invoke(`${type}_update`, {
      recordId: record,
      expectedRevision: await w.revision(type, record),
      patch: Object.fromEntries(
        Object.entries(values).map(([k, v]) => [
          id('field', `${type}_${k}`),
          v,
        ]),
      ) as never,
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  /** Every journal entry, oldest first: its day and what it moved, in cents. */
  const journal = async () =>
    (
      await w.pool.query<{ day: string; legs: string }>(
        `SELECT e.accounting_date::text AS day,
                string_agg(split_part(a.kind_role_id,'role.',2)||' '||CASE l.side WHEN 'D' THEN '' ELSE '-' END||l.amount::text,', ' ORDER BY l.side DESC,a.kind_role_id) AS legs
           FROM platform.ledger_entries e
           JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id)
           JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
          WHERE (e.tenant_id,e.environment_id,e.company_id)=($1,$2,$3)
          GROUP BY e.entry_id,e.accounting_date,e.entry_number ORDER BY e.entry_number`,
        w.keys,
      )
    ).rows.map(({ day, legs }) => `${day}: ${legs}`);
  /** What the presses on a record posted, as "How to undo it" reads it. */
  const undoOf = (type: string, record: string) =>
    w.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) =>
        w.runtime.operationGateway.readStepPostings(
          view,
          id('entity', type),
          record,
        ),
    );
  return {
    ...w,
    undoOf,
    books,
    supplierId,
    operation,
    paper,
    all,
    make,
    edit,
    journal,
    company: COMPANY,
    key: () => randomUUID(),
  };
}
export { dayOf, instantOf };
