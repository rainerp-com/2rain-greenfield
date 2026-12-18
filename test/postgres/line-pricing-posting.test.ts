// postgres-suite: postgres-102 (estimate 160 s)
/**
 * BILLING-RULES-REDO-1: pricing rules (no charge, percent off, amount off)
 * on owner-built documents with priced lines, one purchase (a payable bill)
 * and one sale (a receivable invoice), both made only of Customize changes
 * (test/helpers/line-pricing-fixture.ts). Installed as a test release with
 * explicit permissions; this exercises the operation gateway, the stored
 * line amounts the rules compute, the open-item issue and its journal.
 *
 * Claims (each with an expected-red control):
 * - the discounted amount is what posts (never the gross);
 * - rounding is once, half to even, at the currency's minor unit, and the
 *   stored lines, the document total and the journal agree to the cent;
 * - a rule never changes an issued document: its lines refuse edits, and a
 *   changed rule is refused while the line type holds records.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  createComposedApplicationRuntime,
  parseCompiledApplication,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  assertNoLiveRows,
  StoredComputationOnRowsRefusal,
  storedComputationTables,
} from '../../packages/postgres-provider/src/derived-value-admission.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
} from '../../packages/customization/src/index.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  change,
  field,
  ns,
  pricedApplication,
  pricedChanges,
  pricingChange,
  unpricedApplication,
  type PricedKind,
} from '../helpers/line-pricing-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { openCustomizeService } from '../../apps/api/src/composition-root.js';

const table = (type: string) =>
  'north_star_module.' + physicalNameFor('table', ns + 'entity.custom_' + type);
const column = (name: string) =>
  physicalNameFor('column', ns + 'field.custom_' + name);
const role = (name: string) => 'northstar.ledger:role.' + name;
const day = '2026-01-03';

/**
 * The lines every document carries, with the amount each must store. The
 * tie lines (5.125 and 0.125) round to the even cent; half up would give
 * 5.13 and 0.13.
 */
const LINES = [
  // 3 x 19.99 = 59.97, 12.5% off = 52.47375 -> 52.47
  {
    item: 'A',
    quantity: '3',
    unit_price: '19.99',
    percent_off: '12.5',
    amount: '52.47',
  },
  // 2 x 40.00 = 80.00, less 5.50 -> 74.50
  {
    item: 'B',
    quantity: '2',
    unit_price: '40',
    amount_off: '5.5',
    amount: '74.5',
  },
  // no charge: 0 whatever the price and discounts
  {
    item: 'C',
    quantity: '1',
    unit_price: '100',
    percent_off: '10',
    no_charge: true,
    amount: '0',
  },
  // 1 x 10.25, 50% off = 5.125 -> 5.12 (half to even)
  {
    item: 'D',
    quantity: '1',
    unit_price: '10.25',
    percent_off: '50',
    amount: '5.12',
  },
  // 4 x 2.50 = 10.00, 10% off = 9.00, less 0.25 -> 8.75
  {
    item: 'E',
    quantity: '4',
    unit_price: '2.5',
    percent_off: '10',
    amount_off: '0.25',
    amount: '8.75',
  },
  // 0.5 x 0.25 = 0.125, no discount -> 0.12 (rounded once, half to even)
  { item: 'F', quantity: '0.5', unit_price: '0.25', amount: '0.12' },
] as const;
const TOTAL = '140.96';
const CENTS = '14096';

test(
  'priced lines post their discounted, half-even amounts on a purchase and a sale, and an issued document never changes',
  { timeout: 900_000 },
  async () => {
    const compiledApplication = pricedApplication();
    await withEphemeralPostgres(
      'line-pricing-posting',
      async ({ pool, connection }) => {
        const runtime = await createComposedApplicationRuntime({
          compiledApplication,
          databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
          tenantSlug: 'line-pricing',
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
            ['2000', role('payable')],
            ['4000', role('revenue')],
            ['5000', role('expense')],
          ])
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
              [...scope, code, account],
            );
          const invoke = async (...args: Parameters<typeof world.invoke>) => {
            const result = await world.invoke(...args);
            assert.equal(
              result.outcome,
              'succeeded',
              args[0] + ' ' + JSON.stringify(result),
            );
            return result;
          };
          const party = randomUUID();
          await invoke('party_create', {
            recordId: party,
            values: {
              [ns + 'field.party_number']: 'P-1',
              [ns + 'field.party_name']: 'Counterparty A',
              [ns + 'field.party_contact_summary']: 'Agreed terms',
            },
          });
          const ledger = async () =>
            (
              await pool.query(
                `SELECT x.record_id AS id,x.currency_code AS currency,
                        l.role_id AS role,l.side,l.amount::text AS cents
                   FROM platform.ledger_entries x
                   JOIN platform.ledger_lines l USING(tenant_id,environment_id,entry_id)
                  WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3
                  ORDER BY x.entry_number,l.role_id`,
                scope,
              )
            ).rows;
          const storedLines = async (kind: PricedKind, parent: string) =>
            (
              await pool.query(
                `SELECT ${column(kind + '_lines_item')} AS item,
                        trim_scale(${column(kind + '_lines_amount')})::text AS amount
                   FROM ${table(kind + '_lines')}
                  WHERE tenant_id=$1 AND environment_id=$2
                    AND ${physicalNameFor('column', `${ns}relation.custom_${kind}_lines_parent/target-record-id`)}=$3
                    AND archived_at IS NULL
                  ORDER BY 1`,
                [scope[0], scope[1], parent],
              )
            ).rows as { item: string; amount: string | null }[];
          const header = async (kind: PricedKind, id: string) =>
            (
              await pool.query(
                `SELECT trim_scale(${column(kind + '_total')})::text AS total,
                        trim_scale(${column(kind + '_balance')})::text AS balance
                   FROM ${table(kind)}
                  WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
                [scope[0], scope[1], id],
              )
            ).rows[0] as { total: string | null; balance: string | null };

          for (const kind of ['priced_bill', 'priced_invoice'] as const) {
            const bill = kind === 'priced_bill';
            const document = await world.create(
              'custom_' + kind,
              { name: kind + '-1', document_date: day, currency: 'CAD' },
              { account: party },
            );
            const lines: Awaited<ReturnType<typeof world.create>>[] = [];
            for (const [index, entry] of LINES.entries()) {
              const values = Object.fromEntries(
                Object.entries(entry).filter(([name]) => name !== 'amount'),
              );
              lines.push(
                await world.create(
                  `custom_${kind}_lines`,
                  { line_number: String(index + 1), ...values },
                  { parent: document.recordId },
                ),
              );
            }
            // Every line stores its priced amount, computed on save.
            assert.deepEqual(
              await storedLines(kind, document.recordId),
              LINES.map(({ item, amount }) => ({ item, amount })),
              `${kind}: stored line amounts`,
            );
            // A percent over 100 leaves the amount blank (never clamped),
            // and the issue refuses that line by name; fixing it re-prices.
            const bad = await world.create(
              `custom_${kind}_lines`,
              {
                line_number: '9',
                item: 'G',
                quantity: '1',
                unit_price: '9.99',
                percent_off: '150',
              },
              { parent: document.recordId },
            );
            assert.deepEqual(
              (await storedLines(kind, document.recordId)).at(-1),
              { item: 'G', amount: null },
            );
            const op = `custom_${kind}_action_issue`;
            const unposted = await ledger();
            await assert.rejects(
              () =>
                world.invoke(op, {
                  recordId: document.recordId,
                  expectedRevision: document.revision,
                  arguments: {
                    total: TOTAL,
                    lineSetDigest: openItemLineSetDigest(
                      [...lines, bad].map((line) => ({
                        recordId: line.recordId,
                        revision: line.revision,
                      })),
                    ),
                  },
                }),
              /openItem\.lineAmountMissing/u,
            );
            assert.deepEqual(await ledger(), unposted);
            await invoke(`custom_${kind}_lines_update`, {
              recordId: bad.recordId,
              expectedRevision: bad.revision,
              patch: { [field(`${kind}_lines_percent_off`)]: '100' },
            });
            assert.deepEqual(
              (await storedLines(kind, document.recordId)).at(-1),
              { item: 'G', amount: '0' },
            );
            const fixed = await world.read(
              `custom_${kind}_lines`,
              bad.recordId,
            );
            const all = [...lines, fixed];
            // The posting review shows the discounted total, not the gross.
            const preview = await previewPosting(
              pool,
              world,
              op,
              document.recordId,
            );
            const before = await ledger();
            const key = { idempotencyKey: randomUUID() };
            const input = {
              recordId: document.recordId,
              expectedRevision: document.revision,
              arguments: {
                total: TOTAL,
                postingDigest: preview.postingDigest,
                lineSetDigest: openItemLineSetDigest(
                  all.map((line) => ({
                    recordId: line.recordId,
                    revision: line.revision,
                  })),
                ),
              },
            };
            await invoke(op, input, key);
            const legs = (await ledger()).slice(before.length);
            assert.deepEqual(
              legs.map((r) => [r.id, r.role, r.side, r.cents, r.currency]),
              bill
                ? [
                    [document.recordId, role('expense'), 'D', CENTS, 'CAD'],
                    [document.recordId, role('payable'), 'C', CENTS, 'CAD'],
                  ]
                : [
                    [document.recordId, role('receivable'), 'D', CENTS, 'CAD'],
                    [document.recordId, role('revenue'), 'C', CENTS, 'CAD'],
                  ],
              `${kind}: the journal posts the priced total`,
            );
            // Stored lines, the document total and the journal agree exactly.
            const stored = await storedLines(kind, document.recordId);
            const sumCents = stored.reduce(
              (sum, { amount }) =>
                sum + BigInt(Math.round(Number(amount) * 100)),
              0n,
            );
            assert.equal(String(sumCents), CENTS);
            assert.deepEqual(await header(kind, document.recordId), {
              total: TOTAL,
              balance: TOTAL,
            });
            // A retry posts nothing more.
            const posted = await ledger();
            await invoke(op, input, key);
            assert.deepEqual(await ledger(), posted, `${kind}: retry`);

            // An issued document's lines refuse every edit, so no rule
            // input (or rule) can re-price them.
            await assert.rejects(
              () =>
                world.invoke(`custom_${kind}_lines_update`, {
                  recordId: lines[0]!.recordId,
                  expectedRevision: lines[0]!.revision,
                  patch: { [field(`${kind}_lines_percent_off`)]: '50' },
                }),
              /precondition does not hold on the parent image/u,
            );
            assert.deepEqual(
              await storedLines(kind, document.recordId),
              stored,
            );
            assert.deepEqual(await header(kind, document.recordId), {
              total: TOTAL,
              balance: TOTAL,
            });
            assert.deepEqual(await ledger(), posted);
          }

          // A changed rule (percent off no longer applies) is refused while
          // the line types hold records, so it can never re-price an issued
          // document; the unchanged release is not refused.
          const live =
            parseCompiledApplication(compiledApplication).application;
          const changedRule = (() => {
            const result = applyCustomizationPatches(
              firstPartyAuthored,
              [
                ...pricedChanges(['priced_bill']),
                ...pricedChanges(['priced_invoice']).slice(0, 1),
                change(
                  pricingChange('priced_invoice', {
                    noChargeFieldId: field('priced_invoice_lines_no_charge'),
                    amountOffFieldId: field('priced_invoice_lines_amount_off'),
                  }),
                ),
              ],
              undefined,
              true,
            );
            assert.ok(result.status === 'applied');
            return parseCompiledApplication(
              rentalApplication(
                result.authored,
                customPermissionBindings(result.authored),
              ),
            ).application;
          })();
          const same =
            parseCompiledApplication(pricedApplication()).application;
          assert.deepEqual(storedComputationTables(live, same), []);
          const governed = storedComputationTables(live, changedRule);
          assert.deepEqual(
            [...new Set(governed.map(({ entityId }) => entityId))],
            [ns + 'entity.custom_priced_invoice_lines'],
            'a changed pricing rule is a changed stored computation',
          );
          await assert.rejects(
            () =>
              assertNoLiveRows(
                pool,
                { tenantId: scope[0]!, environmentId: scope[1]! },
                governed,
              ),
            (error: unknown) =>
              error instanceof StoredComputationOnRowsRefusal &&
              error.entityId === ns + 'entity.custom_priced_invoice_lines',
          );
        } finally {
          await runtime.close();
        }
      },
    );
  },
);

test(
  'an owner prices both documents through the Customize service: the preview names the rules, the change is approved and activated, and new lines are priced',
  { timeout: 900_000 },
  async () => {
    const compiledApplication = unpricedApplication();
    await withEphemeralPostgres(
      'line-pricing-customize',
      async ({ connection }) => {
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const runtime = await createComposedApplicationRuntime({
          compiledApplication,
          databaseUrl,
          tenantSlug: 'line-pricing-customize',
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
          const opened = await openCustomizeService({
            databaseUrl,
            tenantSlug: 'line-pricing-customize',
            compiledApplication: compiledApplication as never,
          });
          try {
            const service = opened.service;
            const drafted = await service.draft(
              {
                kind: 'changeSet',
                patches: [
                  pricingChange('priced_bill'),
                  pricingChange('priced_invoice'),
                ],
              },
              'visualBuilder',
            );
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            for (const phrase of [
              'Prices “Amount”',
              '0 when “No charge” is ticked',
              'less the percent in “Percent off” (0 to 100)',
              'less the amount in “Amount off”',
              'rounded once half to even',
            ])
              assert.ok(
                drafted.renderedDiff.includes(phrase),
                `the preview does not say ${phrase}: ${drafted.renderedDiff}`,
              );
            await service.approve(drafted.patchId);
            await service.activate(drafted.patchId);
          } finally {
            await opened.close();
          }
          const party = randomUUID();
          const created = await world.invoke('party_create', {
            recordId: party,
            values: {
              [ns + 'field.party_number']: 'P-2',
              [ns + 'field.party_name']: 'Counterparty B',
              [ns + 'field.party_contact_summary']: 'Agreed terms',
            },
          });
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          for (const kind of ['priced_bill', 'priced_invoice'] as const) {
            const document = await world.create(
              'custom_' + kind,
              { name: kind + '-2', document_date: day, currency: 'CAD' },
              { account: party },
            );
            const line = await world.create(
              `custom_${kind}_lines`,
              {
                line_number: '1',
                item: 'D',
                quantity: '1',
                unit_price: '10.25',
                percent_off: '50',
              },
              { parent: document.recordId },
            );
            const read = await world.read(
              `custom_${kind}_lines`,
              line.recordId,
            );
            assert.equal(
              Number(read.values[field(`${kind}_lines_amount`)]),
              5.12,
              `${kind}: the activated rule prices a new line`,
            );
          }
        } finally {
          await runtime.close();
        }
      },
    );
  },
);
