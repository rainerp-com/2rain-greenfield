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
 * - a discounted line is refused on a taxed invoice; one without is billed.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { field, ns } from '../helpers/line-pricing-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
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

test(
  'Bill takes a discount once onto a priced invoice, and the journal equals the page',
  { timeout: 900_000 },
  async () => {
    const compiledApplication = supplyApplication();
    await withEphemeralPostgres(
      'priced-supply',
      async ({ pool, connection }) => {
        const runtime = await createComposedApplicationRuntime({
          compiledApplication,
          databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
          tenantSlug: 'priced-supply',
          migrationsDirectory,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          localDemoIdentity: true,
          queryPolicyNarrowing: 'none',
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
        });
        try {
          const world = worldOver(runtime, String(connection.database));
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
            kind: 'priced_order' | 'plain_order',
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
                    ...(kind === 'plain_order' && { amount: gross }),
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

          // Short invoice: the discount columns are not copied, so a
          // discounted line does not agree and nothing is drafted.
          const discounted = await order('priced_order', [LINES[0]]);
          await assert.rejects(
            () => press('priced_order', 'short_invoice', discounted),
            /is 90(\.0+)? after its discount, but the invoice's own pricing gives 100;/u,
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
          const onPriced = await press(
            'plain_order',
            'taxed_priced',
            fullPlain,
          );
          for (const [type, id] of [
            ['taxed_invoice', onTaxed.documentId],
            ['taxed_priced', onPriced.documentId],
          ] as const)
            assert.deepEqual(
              (await invoiceLines(type, id)).map((l) => l.amount),
              ['20'],
            );
        } finally {
          await runtime.close();
        }
      },
    );
  },
);
