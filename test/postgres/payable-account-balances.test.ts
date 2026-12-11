// postgres-suite: postgres-73 (estimate 150 s)
/**
 * ACCT-AP-AGING-1: what the business owes each supplier, by aging band, and
 * what it paid each supplier in a period, read-only, per company, behind its
 * own permission, and reconciled to the accounts-payable control account.
 * Fix round 1: the payments-in-a-period table stays inside its company, and
 * an issued payment with no document date withholds it with a count.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { escapeIdentifier } from 'pg';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import {
  openItemDetailQueryId,
  type OpenItemAccountsResult,
} from '../../packages/canonical-model/src/open-item-detail.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { outcome, previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import {
  payableAccountFixture,
  payableSurface,
} from '../helpers/payable-account-fixture.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  installableOpenItems,
  receipt as receiptField,
  RECEIPT,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app:';
const role = (name: string) => 'northstar.ledger:role.' + name;
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

test(
  'ACCT-AP-AGING-1 supplier balances reconcile to the payables control account',
  { timeout: 1_800_000 },
  async (t) => {
    const slug = 'payable-account-balances';
    await withEphemeralPostgres(
      slug,
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const books = payableAccountFixture({ posting: true });
        const runtime = await createComposedApplicationRuntime({
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
          compiledApplication: installableOpenItems(
            books.authored,
            books.bindings,
          ),
          databaseUrl,
          tenantSlug: slug,
          migrationsDirectory,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          localDemoIdentity: true,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
        });
        try {
          const world = worldOver(
            runtime,
            String(connection.database),
            databaseUrl,
            slug,
          );
          const { tenantId, environmentId, principalId } =
            await runtime.entry.run(manager, async (view) => ({
              tenantId: view.tenantId,
              environmentId: view.environmentId,
              principalId: view.principalId,
            }));
          const scope = [tenantId, environmentId];
          const second = randomUUID();
          assert.equal(
            await outcome(
              world.invoke('legal_entity_create', {
                recordId: second,
                relations: {},
                values: {
                  [`${NS}field.legal_entity_name`]: 'Second company',
                  [`${NS}field.legal_entity_code`]: 'APB',
                  [`${NS}field.legal_entity_is_default`]: false,
                  [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
                },
              }),
            ),
            'succeeded',
          );
          const supplier = async (name: string) => {
            const id = randomUUID();
            assert.equal(
              await outcome(
                world.invoke('custom_account_create', {
                  recordId: id,
                  relations: {},
                  values: { [`${NS}field.custom_account_name`]: name },
                }),
              ),
              'succeeded',
            );
            return id;
          };
          const maple = await supplier('Maple Supply');
          const birch = await supplier('Birch Freight');
          // Tax codes, a GST registration for the first company and a
          // chart for both (as G12-S3's payable posting test).
          const receipt = async (action: string) => {
            const id = randomUUID();
            await pool.query(
              `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
               VALUES ($1,$2,$3,$4,$5,repeat('c',64),'{}')`,
              [...scope, id, principalId, action],
            );
            return id;
          };
          await pool.query(
            'SELECT north_star_internal.tax_put_code($1,$2,$3,$4)',
            [
              ...scope,
              JSON.stringify({
                code: 'TEST-GST-PST',
                label: 'TEST-GST-PST',
                active: true,
                version: {
                  effectiveFrom: '2020-01-01',
                  components: [
                    {
                      componentId: 'ca.gst',
                      jurisdictionId: 'ca',
                      label: 'GST',
                      ratePercent: '5',
                      recoverablePercent: '100',
                    },
                    {
                      componentId: 'ca-bc.pst',
                      jurisdictionId: 'ca-bc',
                      label: 'PST',
                      ratePercent: '7',
                      recoverablePercent: '0',
                    },
                  ],
                },
              }),
              await receipt('putCode'),
            ],
          );
          await pool.query(
            `INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
             registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,'ca','GST-01','2020-01-01',$4)`,
            [...scope, COMPANY, await receipt('putRegistration')],
          );
          for (const company of [COMPANY, second]) {
            await pool.query(
              "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
              [...scope, company],
            );
            await pool.query(
              'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES($1,$2,$3)',
              [...scope, company],
            );
            for (const [code, kind] of [
              ['1050', 'undeposited_funds'],
              ['1300', 'tax_recoverable'],
              ['2000', 'payable'],
              ['6000', 'expense'],
              ['6900', 'other_expense'],
            ] as const)
              await pool.query(
                'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label) VALUES($1,$2,$3,gen_random_uuid(),$4,$5,$4)',
                [...scope, company, code, role(kind)],
              );
          }
          await pool.query(
            `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,account_id,role_id,qualifier)
             SELECT tenant_id,environment_id,company_id,account_id,kind_role_id,'ca.gst' FROM platform.ledger_accounts
             WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,'1300')`,
            [...scope, COMPANY],
          );
          const run = (company: string = COMPANY) =>
            runtime.entry.run(manager, (view) =>
              runtime.queryGateway.invokeOpenItemDetail(
                view,
                openItemDetailQueryId(payableSurface),
                company,
              ),
            );
          const empty = await run();
          assert.ok(empty.kind === 'accounts', JSON.stringify(empty));
          const today = empty.horizon.businessDate;
          const shift = (days: number) =>
            new Date(Date.parse(today) + days * 86_400_000)
              .toISOString()
              .slice(0, 10);

          type Kind = 'fee_note' | 'credit_note' | 'receipt';
          /** Draft and optionally issue one supplier document. */
          const document = async (
            kind: Kind,
            party: string,
            options: {
              company?: string;
              lines?: readonly [string, string][];
              amount?: string;
              due?: string;
              day?: string;
              issue?: boolean;
              total: string;
            },
          ) => {
            const company = options.company ?? COMPANY;
            const field = (suffix: string) =>
              `${NS}field.custom_${kind}_${suffix}`;
            const id = randomUUID();
            assert.equal(
              await outcome(
                world.invoke(`custom_${kind}_create`, {
                  recordId: id,
                  legalEntityId: company,
                  values: {
                    [field('name')]: 'Supplier document',
                    [field('currency')]: 'CAD',
                    [field('document_date')]: options.day ?? '2026-03-15',
                    ...(kind === 'credit_note' && {
                      [field('tax_point')]: '2026-03-15',
                    }),
                    ...(options.due && { [field('due_date')]: options.due }),
                    ...(options.amount && {
                      [field('amount')]: options.amount,
                    }),
                  },
                  relations: {
                    [`${NS}relation.custom_${kind}_account`]: party,
                  },
                }),
              ),
              'succeeded',
            );
            const lines: { recordId: string; revision: number }[] = [];
            for (const [cost, amount] of options.lines ?? []) {
              const recordId = randomUUID();
              assert.equal(
                await outcome(
                  world.invoke(`custom_${kind}_lines_create`, {
                    recordId,
                    legalEntityId: company,
                    values: {
                      [field('lines_line_number')]: String(lines.length + 1),
                      [field('lines_item')]: role(cost),
                      [field('lines_amount')]: amount,
                      [field('lines_tax_code')]: 'TEST-GST-PST',
                    },
                    relations: {
                      [`${NS}relation.custom_${kind}_lines_parent`]: id,
                    },
                  }),
                ),
                'succeeded',
              );
              lines.push({ recordId, revision: 1 });
            }
            if (options.issue === false) return id;
            const action = `custom_${kind}_action_issue`;
            const preview = await previewPosting(
              pool,
              world,
              action,
              id,
              company,
            );
            assert.equal(
              await outcome(
                world.invoke(action, {
                  recordId: id,
                  expectedRevision: 1,
                  arguments: {
                    postingDigest: preview.postingDigest,
                    total: options.total,
                    ...(lines.length && {
                      lineSetDigest: openItemLineSetDigest(lines),
                    }),
                  },
                }),
              ),
              'succeeded',
            );
            return id;
          };
          const bill = (
            party: string,
            due: string,
            company: string = COMPANY,
          ) =>
            document('fee_note', party, {
              company,
              due,
              total: '112.00',
              lines: [
                ['expense', '60'],
                ['other_expense', '40'],
              ],
            });

          // First company: Maple's overdue bill (112.00, due 45 days ago),
          // a supplier credit (11.20) and a payment of 50.00 of which 30.00
          // pays the bill. Birch: a bill not yet due, a payment issued then
          // voided, and a draft payment. Second company: one Maple bill and
          // a 7.00 Maple payment dated inside November (fix round 1: the
          // payments read must keep it out of the first company's table).
          const mapleBill = await bill(maple, shift(-45));
          await bill(birch, shift(10));
          await document('credit_note', maple, {
            lines: [['expense', '10']],
            total: '11.20',
          });
          const paid = await document('receipt', maple, {
            amount: '50',
            total: '50.00',
            day: '2026-11-15',
          });
          const head = await world.read('custom_receipt', paid);
          assert.equal(
            await outcome(
              world.invoke('custom_receipt_application_create', {
                recordId: paid,
                expectedRevision: head.revision,
                arguments: {
                  lines: [
                    {
                      applicationId: randomUUID(),
                      target: mapleBill,
                      amount: '30.00',
                    },
                  ],
                },
              }),
            ),
            'succeeded',
          );
          const voided = await document('receipt', birch, {
            amount: '40',
            total: '40.00',
            day: '2026-11-20',
          });
          assert.equal(
            await outcome(
              world.invoke('custom_receipt_action_void', {
                recordId: voided,
                expectedRevision: (await world.read('custom_receipt', voided))
                  .revision,
                arguments: {},
              }),
            ),
            'succeeded',
          );
          await document('receipt', birch, {
            amount: '25',
            total: '25.00',
            day: '2026-11-21',
            issue: false,
          });
          await bill(maple, shift(-5), second);
          await document('receipt', maple, {
            company: second,
            amount: '7',
            total: '7.00',
            day: '2026-11-10',
          });

          /** The payables control balance (credit minus debit), in cents. */
          const control = async (company: string) =>
            (
              await pool.query<{ cents: string }>(
                `SELECT COALESCE(sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END),0)::text AS cents
                   FROM platform.ledger_lines l
                   JOIN platform.ledger_accounts a USING(tenant_id,environment_id,company_id,account_id)
                  WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3)
                    AND a.kind_role_id='northstar.ledger:role.payable'`,
                [...scope, company],
              )
            ).rows[0]!.cents;
          const cents = (amount: string | null) =>
            String(Math.round(Number(amount) * 100));
          const accounts = (result: OpenItemAccountsResult) => {
            assert.ok(result.kind === 'accounts', JSON.stringify(result));
            return Object.fromEntries(
              result.accounts.map((a) => [
                a.partyTitle,
                {
                  open: a.debit,
                  unapplied: a.credit,
                  net: a.net,
                  overdue: a.overdue,
                  bands: Object.fromEntries(
                    a.bands
                      .filter((b) => b.value !== '0.00')
                      .map((b) => [b.bandId ?? 'undated', b.value]),
                  ),
                },
              ]),
            );
          };
          const counts = async () =>
            (
              await pool.query(
                `SELECT (SELECT count(*) FROM platform.ledger_entries) AS entries,
                        (SELECT count(*) FROM platform.ledger_lines) AS lines`,
              )
            ).rows;

          await t.test(
            'what the business owes each supplier, by aging band, without writing',
            async () => {
              const before = await counts();
              assert.deepEqual(
                accounts(await run()),
                {
                  'Birch Freight': {
                    open: '112.00',
                    unapplied: '0.00',
                    net: '112.00',
                    overdue: '0.00',
                    bands: { not_due: '112.00' },
                  },
                  'Maple Supply': {
                    open: '82.00',
                    unapplied: '31.20',
                    net: '50.80',
                    overdue: '82.00',
                    bands: { d31_60: '82.00' },
                  },
                },
                'the supplier balances or their bands are wrong',
              );
              assert.deepEqual(await counts(), before, 'the read wrote');
            },
          );

          await t.test(
            'the supplier balances reconcile to the payables control account',
            async () => {
              for (const company of [COMPANY, second]) {
                const result = await run(company);
                assert.ok(result.kind === 'accounts');
                const owed = result.accounts.reduce(
                  (sum, a) => sum + BigInt(cents(a.net)),
                  0n,
                );
                assert.equal(
                  String(owed),
                  await control(company),
                  'supplier balances differ from the payables control account',
                );
              }
              assert.equal(await control(COMPANY), '16280');
            },
          );

          await t.test(
            'one company never shows another company’s bills',
            async () => {
              assert.deepEqual(
                accounts(await run(second)),
                {
                  'Maple Supply': {
                    open: '112.00',
                    unapplied: '7.00',
                    net: '105.00',
                    overdue: '112.00',
                    bands: { d0_30: '112.00' },
                  },
                },
                'another company’s bills reached this company',
              );
              const scoped = await pool.query(
                'UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL',
                [...scope, principalId, COMPANY],
              );
              assert.ok(scoped.rowCount);
              try {
                assert.deepEqual(
                  await run(second),
                  { kind: 'unavailable' },
                  'a first-company clerk read the second company',
                );
                assert.equal((await run()).kind, 'accounts');
              } finally {
                await pool.query(
                  'UPDATE platform.current_policy_memberships SET legal_entity_id=NULL WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL',
                  [...scope, principalId],
                );
              }
            },
          );

          const periodRead = async (
            from: string,
            until: string,
            company: string = COMPANY,
          ) => {
            const result = await runtime.entry.run(manager, (view) =>
              runtime.queryGateway.invokeOpenItemDetail(
                view,
                openItemDetailQueryId(payableSurface),
                company,
                null,
                { from, until },
              ),
            );
            assert.ok(result.kind === 'accounts', JSON.stringify(result));
            return result.payments;
          };
          const paymentsIn = async (
            from: string,
            until: string,
            company: string = COMPANY,
          ) => {
            const payments = await periodRead(from, until, company);
            assert.ok(payments?.kind === 'payments', JSON.stringify(payments));
            return payments.rows.map((r) => [
              r.partyTitle,
              r.currency,
              r.paid,
              r.documents,
            ]);
          };
          await t.test(
            'payments made to each supplier in a period count issued, unvoided payments by payment date',
            async () => {
              assert.deepEqual(
                await paymentsIn('2026-11-01', '2026-12-01'),
                [['Maple Supply', 'CAD', '50.00', 1]],
                'the voided and draft Birch payments must not count; the unapplied 20.00 must',
              );
              assert.deepEqual(
                await paymentsIn('2026-11-16', '2026-12-01'),
                [],
              );
              assert.deepEqual(
                await paymentsIn('2026-11-15', '2026-11-16'),
                [['Maple Supply', 'CAD', '50.00', 1]],
                'a payment dated on the From day must count',
              );
              assert.deepEqual(
                await paymentsIn('2026-11-01', '2026-11-15'),
                [],
                'a payment dated on the Up to day must not count',
              );
              assert.deepEqual(
                await runtime.entry.run(manager, (view) =>
                  runtime.queryGateway.invokeOpenItemDetail(
                    view,
                    openItemDetailQueryId(payableSurface),
                    COMPANY,
                    null,
                    { from: '2026-12-01', until: '2026-11-01' },
                  ),
                ),
                { kind: 'unavailable' },
              );
            },
          );

          await t.test(
            'one company’s payments never reach another company’s period table',
            async () => {
              assert.deepEqual(
                await paymentsIn('2026-11-01', '2026-12-01'),
                [['Maple Supply', 'CAD', '50.00', 1]],
                'another company’s payments reached this company',
              );
              assert.deepEqual(
                await paymentsIn('2026-11-01', '2026-12-01', second),
                [['Maple Supply', 'CAD', '7.00', 1]],
                'another company’s payments reached this company',
              );
            },
          );

          await t.test(
            'an issued payment with no document date is counted, never silently left out',
            async () => {
              // A payment type that does not post can be issued without a
              // document date; store the first company's Maple payment so.
              const rel =
                'north_star_module.' +
                escapeIdentifier(physicalNameFor('table', RECEIPT));
              const day = escapeIdentifier(
                physicalNameFor('column', receiptField('document_date')),
              );
              const undated = await pool.query(
                `UPDATE ${rel} SET ${day}=NULL WHERE legal_entity_id=$1 AND record_id=$2`,
                [COMPANY, paid],
              );
              assert.equal(undated.rowCount, 1);
              try {
                assert.deepEqual(
                  await periodRead('2026-11-01', '2026-12-01'),
                  { kind: 'undated', documents: 1 },
                  'an issued payment with no date was silently left out',
                );
                assert.deepEqual(
                  await paymentsIn('2026-11-01', '2026-12-01', second),
                  [['Maple Supply', 'CAD', '7.00', 1]],
                  'another company’s undated payment withheld this table',
                );
              } finally {
                const restored = await pool.query(
                  `UPDATE ${rel} SET ${day}='2026-11-15' WHERE legal_entity_id=$1 AND record_id=$2`,
                  [COMPANY, paid],
                );
                assert.equal(restored.rowCount, 1);
              }
            },
          );

          await t.test(
            'the supplier balances are visible only with their permission',
            async () => {
              const revoked = await pool.query(
                'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL',
                [...scope, openItemDetailQueryId(payableSurface)],
              );
              assert.ok(revoked.rowCount, 'the page has its own permission');
              assert.deepEqual(
                await run(),
                { kind: 'unavailable' },
                'supplier balances were read without their permission',
              );
            },
          );
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
