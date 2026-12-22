// postgres-suite: postgres-202 (estimate 120 s)
/**
 * PRICED-SUPPLY-1 on PostgreSQL: Bill puts order lines onto an invoice that
 * prices its own lines, by one press through the operation gateway, and issue
 * posts them. Everything is made of Customize changes
 * (test/helpers/priced-supply-fixture.ts), installed as a test release with
 * explicit permissions.
 *
 * Claims (each with an expected-red control):
 * - a discount is taken once: the invoice stores, totals and posts the
 *   discounted amount, from a priced order and from one with typed amounts;
 * - the discount stays readable on the invoice line;
 * - an amount that does not agree with the invoice's own pricing is refused
 *   and nothing is drafted;
 * - a discounted line is refused on a taxed invoice; one without is billed;
 * - a press names a line, a record or an amount only to a person who may read
 *   that type, when it is said and again when it is shown later.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { Pool } from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { submitCompositionAction } from '../../apps/web/src/surface-composition.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';
import { BUSINESS_CALENDAR, COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { field, ns } from '../helpers/line-pricing-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
  type EphemeralPostgres,
} from '../helpers/postgres.js';
import {
  BILLABLE,
  billableTypes,
  collectBillable,
} from '../helpers/billable-fixture.js';
import { supplyApplication } from '../helpers/priced-supply-fixture.js';

const table = (type: string) =>
  'north_star_module.' + physicalNameFor('table', ns + 'entity.custom_' + type);
const column = (name: string) =>
  physicalNameFor('column', ns + 'field.custom_' + name);
const parentColumn = (type: string) =>
  physicalNameFor(
    'column',
    `${ns}relation.custom_${type}_lines_parent/target-record-id`,
  );
const role = (name: string) => 'northstar.ledger:role.' + name;

/** quantity x price, the typed gross, and what the rules leave. */
const LINES = [
  // 2 x 50.00 = 100.00, 10% off = 90.00
  {
    item: 'A',
    quantity: '2',
    unit_price: '50',
    percent_off: '10',
    gross: '100',
    net: '90',
  },
  // 3 x 19.99 = 59.97, 12.5% off = 52.47375 -> 52.47
  {
    item: 'B',
    quantity: '3',
    unit_price: '19.99',
    percent_off: '12.5',
    gross: '59.97',
    net: '52.47',
  },
  // 2 x 40.00 = 80.00, less 5.50 = 74.50
  {
    item: 'C',
    quantity: '2',
    unit_price: '40',
    amount_off: '5.5',
    gross: '80',
    net: '74.5',
  },
  // 1 x 10.25, 50% off = 5.125 -> 5.12 (half to even)
  {
    item: 'D',
    quantity: '1',
    unit_price: '10.25',
    percent_off: '50',
    gross: '10.25',
    net: '5.12',
  },
  // no charge: 0, so it is not billed
  {
    item: 'E',
    quantity: '1',
    unit_price: '7',
    no_charge: true,
    gross: '7',
    net: '0',
  },
  // no discount
  { item: 'F', quantity: '1', unit_price: '20', gross: '20', net: '20' },
] as const;
const TOTAL = '242.09';

type Runtime = Awaited<ReturnType<typeof createComposedApplicationRuntime>>;

/** Books, two accounts, one customer, and the presses the tests make. */
async function openSupplyWorld(pool: Pool, runtime: Runtime, database: string) {
  const world = worldOver(runtime, database);
  const scope = await runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    async (view) => [view.tenantId, view.environmentId, COMPANY],
  );
  await pool.query(
    "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
    scope,
  );
  await pool.query(
    'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
    scope,
  );
  for (const [code, account] of [
    ['1200', role('receivable')],
    ['4000', role('revenue')],
  ])
    await pool.query(
      'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
      [...scope, code, account],
    );
  // A billed line is earned on the day of the press, in the calendar
  // the company keeps, so the invoice is dated that day.
  const day = (
    await pool.query<{ day: string }>(
      'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
      [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
    )
  ).rows[0]!.day;
  const party = randomUUID();
  const created = await world.invoke('party_create', {
    recordId: party,
    values: {
      [ns + 'field.party_number']: 'P-1',
      [ns + 'field.party_name']: 'Counterparty A',
      [ns + 'field.party_contact_summary']: 'Agreed terms',
    },
  });
  assert.equal(created.outcome, 'succeeded', JSON.stringify(created));

  /** An order with these lines; a plain order's Amount is typed. */
  const order = async (
    kind: 'priced_order' | 'plain_order' | 'named_order' | 'cost_order',
    entries: readonly Record<string, unknown>[],
  ) => {
    const head = await world.create(
      'custom_' + kind,
      { name: `${kind} ${randomUUID().slice(0, 4)}`, currency: 'CAD' },
      { account: party },
    );
    const lines = [];
    for (const [index, entry] of entries.entries()) {
      const { gross } = entry;
      const values = Object.fromEntries(
        Object.entries(entry).filter(
          ([name]) => name !== 'gross' && name !== 'net',
        ),
      );
      lines.push(
        await world.create(
          `custom_${kind}_lines`,
          {
            line_number: String(index + 1),
            ...values,
            ...(kind !== 'priced_order' && { amount: gross }),
          } as never,
          { parent: head.recordId },
        ),
      );
    }
    return { ...head, lines };
  };
  const press = async (
    from: string,
    to: string,
    head: { recordId: string; revision: number },
  ) => {
    const result = await world.invoke(`custom_${from}_${to}_generate`, {
      recordId: head.recordId,
      expectedRevision: head.revision,
    });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result.capabilityResult as unknown as {
      documentId: string;
      drafted: number;
      withdrawn: number;
      notes: string[];
    };
  };
  const invoiceLines = async (type: string, id: string) =>
    (
      await pool.query<{
        id: string;
        revision: number;
        item: string;
        amount: string;
        percent_off: string | null;
        amount_off: string | null;
      }>(
        `SELECT record_id::text AS id, revision::int AS revision,
                    ${column(type + '_lines_item')} AS item,
                    trim_scale(${column(type + '_lines_amount')})::text AS amount,
                    trim_scale(${column(type + '_lines_percent_off')})::text AS percent_off,
                    trim_scale(${column(type + '_lines_amount_off')})::text AS amount_off
               FROM ${table(type + '_lines')}
              WHERE tenant_id=$1 AND environment_id=$2 AND ${parentColumn(type)}=$3
                AND archived_at IS NULL ORDER BY 3`,
        [scope[0], scope[1], id],
      )
    ).rows;
  const drafts = async (type: string) =>
    Number(
      (
        await pool.query<{ n: string }>(
          `SELECT count(*)::text AS n FROM ${table(type)} WHERE tenant_id=$1`,
          [scope[0]],
        )
      ).rows[0]!.n,
    );
  const revisionOf = async (type: string, id: string) =>
    Number(
      (
        await pool.query<{ r: string }>(
          `SELECT revision::text AS r FROM ${table(type)} WHERE tenant_id=$1 AND record_id=$2`,
          [scope[0], id],
        )
      ).rows[0]!.r,
    );
  const journal = async (id: string) =>
    (
      await pool.query<{ role: string; side: string; cents: string }>(
        `SELECT l.role_id AS role, l.side, l.amount::text AS cents
               FROM platform.ledger_entries x
               JOIN platform.ledger_lines l USING(tenant_id,environment_id,entry_id)
              WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.record_id=$3
              ORDER BY l.role_id`,
        [scope[0], scope[1], id],
      )
    ).rows.map((r) => [r.role, r.side, r.cents]);

  /** Press the record page's own Bill button; the page the person sees. */
  const pressPage = async (
    from: string,
    to: string,
    head: { recordId: string },
  ): Promise<string> => {
    const operationId = `${ns}operation.custom_${from}_${to}_generate`;
    const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
    const gateways = {
      queryGateway: runtime.queryGateway,
      operationGateway: runtime.operationGateway,
      operationMediation: runtime.operationMediation,
    };
    let token = '';
    const post = (submission: Record<string, string>) =>
      runtime.entry.run(manager, async (view) => {
        const surface = readCompiledSurfaceManifest(view).surfaces.find(
          (s) =>
            s.surfaceRole === 'record' &&
            s.composition?.actions.some((a) =>
              a.steps.some((x) => x.operation.targetId === operationId),
            ),
        )!;
        const action = surface.composition!.actions.find((a) =>
          a.steps.some((x) => x.operation.targetId === operationId),
        )!;
        const url = `/?surface=${encodeURIComponent(surface.surfaceId)}&record=${head.recordId}&${encodeURIComponent(`${ns}parameter.custom_${from}_get_legal_entity_scope`)}=${COMPANY}`;
        const { html } = await submitCompositionAction(
          view,
          surface,
          url,
          {
            compositionAction: action.actionId,
            ...(token && { taskToken: token }),
            ...submission,
          },
          gateways,
          (html, _data, statusCode) => ({ html, statusCode }),
        );
        token = /name="taskToken" value="([^"]+)"/u.exec(html)?.[1] ?? token;
        return html;
      });
    await post({});
    const review = await post({ taskStage: 'prepare' });
    const preparedId = /name="preparedId" value="([^"]+)"/u.exec(review)?.[1];
    assert.ok(preparedId, review.slice(-1500));
    return post({ taskStage: 'confirm', preparedId });
  };
  /** Issue at this total, dated the day of the press. */
  const issue = async (type: string, id: string, total: string) => {
    const dated = await world.invoke(`custom_${type}_update`, {
      recordId: id,
      expectedRevision: await revisionOf(type, id),
      patch: { [field(`${type}_document_date`)]: day },
    });
    assert.equal(dated.outcome, 'succeeded', JSON.stringify(dated));
    const op = `custom_${type}_action_issue`;
    const lines = await invoiceLines(type, id);
    return world.invoke(op, {
      recordId: id,
      expectedRevision: await revisionOf(type, id),
      arguments: {
        total,
        postingDigest: (await previewPosting(pool, world, op, id))
          .postingDigest,
        lineSetDigest: openItemLineSetDigest(
          lines.map((l) => ({ recordId: l.id, revision: l.revision })),
        ),
      },
    });
  };
  return {
    pool,
    world,
    scope,
    day,
    order,
    press,
    pressPage,
    issue,
    invoiceLines,
    drafts,
    revisionOf,
    journal,
  };
}

/** The composed application with the supply record types, books and one customer. */
async function withSupplyWorld(
  label: string,
  run: (
    w: Awaited<ReturnType<typeof openSupplyWorld>>,
    runtime: Runtime,
  ) => Promise<void>,
  more: readonly unknown[] = [],
) {
  const compiledApplication = supplyApplication(more);
  const database = async ({ pool, connection }: EphemeralPostgres) => {
    const runtime = await createComposedApplicationRuntime({
      compiledApplication,
      databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
      tenantSlug: label,
      migrationsDirectory,
      inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
      localDemoIdentity: true,
      queryPolicyNarrowing: 'none',
      capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
      providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
      writeInvariants: INVENTORY_WRITE_INVARIANTS,
    });
    try {
      await run(
        await openSupplyWorld(pool, runtime, String(connection.database)),
        runtime,
      );
    } finally {
      await runtime.close();
    }
  };
  await (more.length
    ? withEphemeralPostgres(label, database, LINEAGE_INSTALL_VOLUME)
    : withEphemeralPostgres(label, database));
}

test(
  'Bill takes a discount once onto a priced invoice, and the journal equals the page',
  { timeout: 900_000 },
  () =>
    withSupplyWorld(
      'priced-supply',
      async ({
        pool,
        world,
        day,
        order,
        press,
        invoiceLines,
        drafts,
        revisionOf,
        journal,
        issue,
      }) => {
        // The install seeds example rows; only new ones are this test's.
        const refusing = ['short_invoice', 'taxed_invoice', 'taxed_priced'];
        const counts = () => Promise.all(refusing.map(drafts));
        const seeded = await counts();

        // One priced source (its Amount is after discount) and one whose
        // Amount is typed before discount: the same invoice either way.
        for (const kind of ['priced_order', 'plain_order'] as const) {
          const head = await order(kind, LINES);
          const billed = await press(kind, 'priced_invoice', head);
          const invoice = billed.documentId;
          const stored = await invoiceLines('priced_invoice', invoice);
          assert.deepEqual(
            stored.map(({ item, amount }) => [item, amount]),
            LINES.filter((l) => l.item !== 'E').map((l) => [l.item, l.net]),
            `${kind}: each billed line stores its discounted amount`,
          );
          assert.equal(billed.drafted, 5);
          assert.match(
            billed.notes.join(' '),
            /E on .* is 0\.00 and was not billed\./u,
          );
          assert.deepEqual(
            stored.map((l) => [l.percent_off, l.amount_off]),
            [
              ['10', null],
              ['12.5', null],
              [null, '5.5'],
              ['50', null],
              [null, null],
            ],
            `${kind}: the discount stays on the line`,
          );
          // A second press bills nothing again.
          await assert.rejects(
            () => press(kind, 'priced_invoice', head),
            /Nothing new to bill/u,
          );
          const dated = await world.invoke('custom_priced_invoice_update', {
            recordId: invoice,
            expectedRevision: await revisionOf('priced_invoice', invoice),
            patch: { [field('priced_invoice_document_date')]: day },
          });
          assert.equal(dated.outcome, 'succeeded', JSON.stringify(dated));
          const op = 'custom_priced_invoice_action_issue';
          const input = {
            recordId: invoice,
            expectedRevision: await revisionOf('priced_invoice', invoice),
            arguments: {
              total: TOTAL,
              postingDigest: (await previewPosting(pool, world, op, invoice))
                .postingDigest,
              lineSetDigest: openItemLineSetDigest(
                stored.map((l) => ({ recordId: l.id, revision: l.revision })),
              ),
            },
          };
          const key = { idempotencyKey: randomUUID() };
          const issued = await world.invoke(op, input, key);
          assert.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
          const posted = [
            [role('receivable'), 'D', '24209'],
            [role('revenue'), 'C', '24209'],
          ];
          assert.deepEqual(
            await journal(invoice),
            posted,
            `${kind}: the journal equals the page`,
          );
          await world.invoke(op, input, key);
          assert.deepEqual(await journal(invoice), posted, `${kind}: retry`);
        }

        // Our supplier's discount is on Cost, not on Amount: the customer is
        // billed, and the journal posts, 2 x 50.00 = 100.00.
        const bought = await order('cost_order', [
          {
            item: 'A',
            quantity: '2',
            unit_price: '50',
            buying_price: '30',
            buying_discount: '10',
            gross: '100',
          },
        ]);
        const sold = await press('cost_order', 'priced_invoice', bought);
        assert.deepEqual(
          (await invoiceLines('priced_invoice', sold.documentId)).map((l) => [
            l.amount,
            l.percent_off,
          ]),
          [['100', null]],
          "the supplier's discount never reaches the customer",
        );
        const full100 = await issue('priced_invoice', sold.documentId, '100');
        assert.equal(full100.outcome, 'succeeded', JSON.stringify(full100));
        assert.deepEqual(await journal(sold.documentId), [
          [role('receivable'), 'D', '10000'],
          [role('revenue'), 'C', '10000'],
        ]);

        // Short invoice: the discount columns are not copied, so a
        // discounted line does not agree and nothing is drafted.
        const discounted = await order('priced_order', [LINES[0]]);
        await assert.rejects(
          () => press('priced_order', 'short_invoice', discounted),
          /is 90(\.0+)? after its discount, but the pricing of the document it is billed on gives 100;/u,
          'a missed discount is refused',
        );
        // A typed amount with the discount already off is refused as well.
        const typed = await order('plain_order', [
          { ...LINES[0], gross: '90' },
        ]);
        await assert.rejects(
          () => press('plain_order', 'priced_invoice', typed),
          /give 100 before any discount/u,
        );

        // Tax on a discount is not decided: refused from either side.
        await assert.rejects(
          () => press('priced_order', 'taxed_invoice', discounted),
          /has a discount, and how tax applies to a discount is not decided yet/u,
          'a priced order line on a taxed invoice',
        );
        const plain = await order('plain_order', [LINES[0]]);
        await assert.rejects(
          () => press('plain_order', 'taxed_priced', plain),
          /has a discount, and how tax applies to a discount is not decided yet/u,
          'a discount copied onto a taxed priced invoice',
        );
        assert.deepEqual(
          await counts(),
          seeded,
          'a refused press drafts nothing',
        );
        // Without a discount the taxed invoices are billed as before.
        const full = await order('priced_order', [LINES[5]]);
        const onTaxed = await press('priced_order', 'taxed_invoice', full);
        const fullPlain = await order('plain_order', [LINES[5]]);
        const onPriced = await press('plain_order', 'taxed_priced', fullPlain);
        for (const [type, id] of [
          ['taxed_invoice', onTaxed.documentId],
          ['taxed_priced', onPriced.documentId],
        ] as const)
          assert.deepEqual(
            (await invoiceLines(type, id)).map((l) => l.amount),
            ['20'],
          );
      },
    ),
);

/** The words of a page, without its tags. */
const words = (html: string) =>
  html
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&(?:quot|#34);/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/\s+/gu, ' ');
const said = (html: string) => {
  const notes = /<ul data-task-notes>(.*?)<\/ul>/su.exec(html);
  return notes ? words(notes[1]!) : '';
};

test(
  'a press never takes a line off a draft without saying so, on the page and in the receipt',
  { timeout: 900_000 },
  () =>
    withSupplyWorld('priced-supply-notes', async (w) => {
      const { pool, world, scope, order, press, pressPage, issue } = w;
      const line = async (
        kind: string,
        at: { recordId: string },
        values: Record<string, unknown>,
      ) => {
        const revision = await w.revisionOf(kind + '_lines', at.recordId);
        const saved = await world.invoke(`custom_${kind}_lines_update`, {
          recordId: at.recordId,
          expectedRevision: revision,
          patch: Object.fromEntries(
            Object.entries(values).map(([name, value]) => [
              field(`${kind}_lines_${name}`),
              value,
            ]),
          ) as never,
        });
        assert.equal(saved.outcome, 'succeeded', JSON.stringify(saved));
      };
      const now = async (type: string, id: string) =>
        (await w.invoiceLines(type, id)).map((l) => [l.item, l.amount]);
      const again = async (kind: string, head: { recordId: string }) => ({
        ...head,
        revision: await w.revisionOf(kind, head.recordId),
      });
      const A = { item: 'A', quantity: '1', unit_price: '20', gross: '20' };
      const B = { item: 'B', quantity: '2', unit_price: '50', gross: '100' };

      // 1. The price is corrected and the typed Amount is left: the new line
      // is refused, the drafted one stays, and the invoice cannot issue.
      {
        const head = await order('plain_order', [
          A,
          { ...B, percent_off: '10' },
        ]);
        const bill = await press('plain_order', 'priced_invoice', head);
        const drafted = [
          ['A', '20'],
          ['B', '90'],
        ];
        assert.deepEqual(await now('priced_invoice', bill.documentId), drafted);
        await line('plain_order', head.lines[1]!, { unit_price: '60' });
        const page = await pressPage('plain_order', 'priced_invoice', head);
        assert.deepEqual(
          await now('priced_invoice', bill.documentId),
          drafted,
          'a refused line stays on its draft',
        );
        assert.match(
          words(page),
          /B on .* is 100(\.0+)?, but its quantity and price give 120 before any discount/u,
          'the page names the line and the reason',
        );
        assert.match(
          words(page),
          /B on .* stays on its open invoice as it was/u,
        );
        assert.doesNotMatch(page, /: done/u);
        await assert.rejects(
          () => issue('priced_invoice', bill.documentId, '110'),
          /lineSourceChanged/u,
          'an invoice with a kept line never issues',
        );
        // Corrected: the same button bills it again, once.
        await line('plain_order', head.lines[1]!, { amount: '120' });
        const fixed = await pressPage('plain_order', 'priced_invoice', head);
        assert.match(fixed, /: done</u);
        assert.deepEqual(await now('priced_invoice', bill.documentId), [
          ['A', '20'],
          ['B', '108'],
        ]);
      }

      // 2. A discount given after a taxed draft was made (review defect 1).
      {
        const head = await order('priced_order', [A, B]);
        const bill = await press('priced_order', 'taxed_invoice', head);
        await line('priced_order', head.lines[1]!, { percent_off: '10' });
        const page = await pressPage(
          'priced_order',
          'taxed_invoice',
          await again('priced_order', head),
        );
        assert.match(
          words(page),
          /B on .* has a discount, and how tax applies/u,
        );
        assert.deepEqual(await now('taxed_invoice', bill.documentId), [
          ['A', '20'],
          ['B', '100'],
        ]);
      }

      // 3. One line removed, one refused: the removal is written and both are
      // said on the page, which does not read "done"; a repeat says the same.
      {
        const head = await order('plain_order', [A, B]);
        const bill = await press('plain_order', 'priced_invoice', head);
        const gone = head.lines[0]!;
        const archived = await world.invoke(
          'custom_plain_order_lines_archive',
          {
            recordId: gone.recordId,
            expectedRevision: gone.revision,
          },
        );
        assert.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
        await line('plain_order', head.lines[1]!, { unit_price: '60' });
        const page = await pressPage('plain_order', 'priced_invoice', head);
        assert.match(
          said(page),
          /Removed a line of .* from its open invoice\./u,
          'the page says which line went',
        );
        assert.match(said(page), /B on .* give 120 before any discount/u);
        assert.match(
          said(page),
          /B on .* stays on its open invoice as it was/u,
        );
        assert.doesNotMatch(page, /: done/u, 'nothing drafted is never "done"');
        assert.match(words(page), /: nothing new was drafted/u);
        assert.deepEqual(await now('priced_invoice', bill.documentId), [
          ['B', '100'],
        ]);
        const stored = await pool.query<{ notes: string[] }>(
          `SELECT mutation_result->'notes' AS notes FROM platform.semantic_operation_receipts
            WHERE tenant_id=$1 AND action_id=$2 ORDER BY recorded_at DESC LIMIT 1`,
          [
            scope[0],
            ns + 'operation.custom_plain_order_priced_invoice_generate',
          ],
        );
        assert.equal(stored.rows[0]!.notes.length, 3, 'the receipt keeps them');
      }

      // 4. A line that now comes to 0.00 leaves the draft, and is named.
      {
        const head = await order('plain_order', [A, B]);
        const bill = await press('plain_order', 'priced_invoice', head);
        await line('plain_order', head.lines[1]!, { no_charge: true });
        const page = await pressPage('plain_order', 'priced_invoice', head);
        assert.match(
          said(page),
          /B on .* is 0\.00 and was not billed; its earlier line was taken off the open invoice\./u,
        );
        assert.doesNotMatch(page, /: done/u);
        assert.deepEqual(await now('priced_invoice', bill.documentId), [
          ['A', '20'],
        ]);
      }

      // A column nobody named as a discount: billed as the approved text says.
      {
        const head = await order('named_order', [
          { ...B, rebate_percent: '10' },
        ]);
        const bill = await press('named_order', 'priced_invoice', head);
        assert.deepEqual(await now('priced_invoice', bill.documentId), [
          ['B', '100'],
        ]);
      }

      // 5. Issue does not compare the button's rules, so a line drafted under
      // earlier rules is not kept beside a refusal: it goes, and is named.
      {
        const head = await order('plain_order', [B]);
        const bill = await press('plain_order', 'priced_invoice', head);
        const [drafted] = await w.invoiceLines(
          'priced_invoice',
          bill.documentId,
        );
        const admin = await pool.connect();
        try {
          await admin.query('SET session_replication_role = replica');
          await admin.query(
            "UPDATE platform.open_item_supplied_lines SET declaration_digest=repeat('0',64) WHERE line_id=$1",
            [drafted!.id],
          );
        } finally {
          await admin.query('RESET session_replication_role');
          admin.release();
        }
        await world.create(
          'custom_plain_order_lines',
          {
            line_number: '2',
            item: 'C',
            quantity: '1',
            unit_price: '5',
            amount: '4',
          },
          { parent: head.recordId },
        );
        const page = await pressPage('plain_order', 'priced_invoice', head);
        assert.match(
          said(page),
          /B on .* was taken off its open invoice, because the rules of this button changed since it was drafted\./u,
          'a line drafted under earlier rules goes, and is named',
        );
        assert.deepEqual(await now('priced_invoice', bill.documentId), []);
      }
    }),
);

test(
  'a press names a line or a record only to a person who may read that type',
  { timeout: 900_000 },
  () =>
    withSupplyWorld(
      'priced-supply-readers',
      async (w, runtime) => {
        const { pool, world, scope, day, order } = w;
        /** Takes a read right away from everybody; gives it back. */
        const withoutRead = async (type: string, run: () => Promise<void>) => {
          const grants = (
            await pool.query<Record<string, unknown>>(
              `DELETE FROM platform.current_policy_permission_grants
                WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 RETURNING *`,
              [scope[0], scope[1], `${ns}permission.custom_${type}_read`],
            )
          ).rows;
          assert.ok(grants.length, `${type} had a read right to take away`);
          try {
            await run();
          } finally {
            for (const grant of grants)
              await pool.query(
                `INSERT INTO platform.current_policy_permission_grants
                 SELECT * FROM jsonb_populate_record(NULL::platform.current_policy_permission_grants, $1)`,
                [JSON.stringify(grant)],
              );
          }
        };
        const invoke = async (
          operation: string,
          head: { recordId: string; revision: number },
          idempotencyKey = randomUUID(),
        ) => {
          try {
            const result = await world.invoke(
              operation,
              { recordId: head.recordId, expectedRevision: head.revision },
              { idempotencyKey },
            );
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return JSON.stringify(result.capabilityResult);
          } catch (error) {
            return (error as Error).message;
          }
        };
        const stored = async (action: string) =>
          JSON.stringify(
            (
              await pool.query(
                `SELECT mutation_result FROM platform.semantic_operation_receipts
                  WHERE tenant_id=$1 AND action_id=$2 ORDER BY recorded_at DESC LIMIT 1`,
                [scope[0], `${ns}operation.${action}`],
              )
            ).rows[0],
          );

        // Bill, by a person who may read the order but not its lines.
        const bill = 'custom_plain_order_priced_invoice_generate';
        const A = { item: 'Open work', quantity: '1', unit_price: '20' };
        const secret = {
          item: 'Secret work',
          quantity: '2',
          unit_price: '50',
          gross: '90',
        };
        const free = { ...secret, gross: '100', no_charge: true };
        const named = /Secret work|\b(?:90|100|0\.00)\b/u;
        const wrong = await order('plain_order', [secret]);
        const partly = await order('plain_order', [
          { ...A, gross: '20' },
          free,
        ]);
        await withoutRead('plain_order_lines', async () => {
          const refused = await invoke(bill, wrong);
          assert.doesNotMatch(refused, named, 'a refusal names no hidden line');
          assert.match(
            refused,
            /A line of this record cannot be billed as it stands\. Ask someone who may read the lines of this record\./u,
          );
          const said = await invoke(bill, partly);
          assert.match(said, /"drafted":1/u);
          assert.match(said, /A line of this record was not billed\./u);
          assert.doesNotMatch(said, named, 'a note names no hidden line');
          assert.doesNotMatch(
            await stored(bill),
            named,
            'nor does the receipt',
          );
        });
        // A right taken away after the press: the stored note is not shown.
        {
          const head = await order('plain_order', [
            { ...A, gross: '20' },
            free,
          ]);
          const key = randomUUID();
          assert.match(await invoke(bill, head, key), /Secret work on /u);
          await withoutRead('plain_order_lines', async () => {
            const again = await invoke(bill, head, key);
            assert.match(again, /A line of this record was not billed\./u);
            assert.doesNotMatch(
              again,
              named,
              'a repeated press shows a stored note only to a reader',
            );
          });
          assert.match(await invoke(bill, head, key), /Secret work on /u);
        }

        // The assistant tells the same, and asks again when it is repeated.
        {
          const head = await order('plain_order', [
            { ...A, gross: '20' },
            free,
          ]);
          const agent = new OperationsAgentSession({
            immediateEdits: firstPartyImmediateEdits(),
            autoApproveReversible: true,
            runtime,
            personHeaders: { cookie: 'northstar-demo-actor=manager' },
            companyId: COMPANY,
            businessCalendar: BUSINESS_CALENDAR,
            approve: () => Promise.resolve(true),
          });
          const call = async (tool: string, input: unknown) => {
            const answer = await agent.call(tool, input);
            const text = JSON.stringify(answer.content);
            assert.equal(answer.isError, false, text);
            return text;
          };
          await call('erp_discover', {
            mode: 'resolve',
            canonicalIds: [`${ns}entity.custom_plain_order`],
            search: String(head.values[field('plain_order_name')]),
          });
          const planned = await call('erp_plan', {
            intents: [
              {
                operationId: `${ns}operation.${bill}`,
                target: { recordId: head.recordId },
              },
            ],
          });
          const planId = /"planId":"([^"]+)"/u.exec(planned)?.[1];
          assert.ok(planId, planned);
          const execute = () =>
            call('erp_execute', { planId, executionIdempotencyKey: 'once' });
          assert.match(await execute(), /Secret work on /u);
          await withoutRead('plain_order_lines', async () => {
            const again = await execute();
            assert.match(again, /A line of this record was not billed\./u);
            assert.doesNotMatch(
              again,
              /Secret work/u,
              'the assistant repeats a note only to a reader',
            );
          });
        }

        // Collect, by a person who may read the invoice but not time entries.
        const f = BILLABLE.field;
        const client = await world.invoke('custom_client_create', {
          recordId: randomUUID(),
          values: { [f('client_name')]: 'Acme' },
          relations: {},
        });
        const acme = client.readBack!.recordId;
        const billable = async (
          type: 'time_entry' | 'delivery',
          name: string,
          values: Record<string, string>,
        ) => {
          const made = await world.create(
            `custom_${type}`,
            { name, currency: 'CAD', ...values },
            { client: acme },
          );
          const moved = await world.invoke(
            `custom_${type}_action_${type === 'delivery' ? 'deliver' : 'approve'}`,
            { recordId: made.recordId, expectedRevision: made.revision },
          );
          assert.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
        };
        const invoice = () =>
          world.create(
            'custom_invoice',
            {
              name: 'Statement',
              currency: 'CAD',
              period_from: day,
              period_to: day,
            },
            { client: acme },
          );
        await billable('delivery', 'Van', {
          qty: '1',
          rate: '10',
          delivered_on: day,
        });
        await billable('time_entry', 'Sam Lee private', {
          hours: '0',
          rate: '40',
          worked_on: day,
        });
        const collect = 'custom_invoice_collect_generate';
        const person = /Sam Lee|Kim Roy|0\.00/u;
        const first = await invoice();
        await withoutRead('time_entry', async () => {
          const page = words(await w.pressPage('invoice', 'collect', first));
          assert.match(page, /: done, with notes/u);
          assert.match(page, /A record of this customer was not billed\./u);
          assert.doesNotMatch(page, person, 'the page names no hidden record');
          assert.doesNotMatch(await stored(collect), person);
        });
        // One without a price stops the press; the refusal names nobody.
        await billable('time_entry', 'Kim Roy private', {
          hours: '2',
          worked_on: day,
        });
        await withoutRead('time_entry', async () => {
          const refused = words(
            await w.pressPage('invoice', 'collect', await invoice()),
          );
          assert.match(
            refused,
            /A record of this customer cannot be billed as it stands\./u,
          );
          assert.doesNotMatch(refused, person, 'nor does a refusal');
        });
        // A reader is told which one.
        assert.match(
          words(await w.pressPage('invoice', 'collect', await invoice())),
          /Kim Roy private \(time entry\) has no price/u,
        );
      },
      [...billableTypes(), collectBillable()],
    ),
);
