// postgres-suite: postgres-40 (estimate 145 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { outcome, previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { openItemApplication } from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const gst = 'ca.gst';
const pst = 'ca-bc.pst';
const role = (name: string) => 'northstar.ledger:role.' + name;
type Kind = 'fee_note' | 'credit_note';
type PurchaseLine = {
  cost: string;
  amount: string;
  id?: string;
  code?: string;
};
const purchase: PurchaseLine[] = [
  { cost: 'expense', amount: '60' },
  { cost: 'other_expense', amount: '40' },
];

test(
  'G12-S3 supplier documents post frozen input tax',
  { timeout: 1_800_000 },
  async (t) => {
    const slug = 'open-item-payable-posting';
    await withEphemeralPostgres(
      slug,
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await createComposedApplicationRuntime({
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
          compiledApplication: openItemApplication({
            tax: 'payable',
            posting: true,
          }),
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
            await runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              async (view) => ({
                tenantId: view.tenantId,
                environmentId: view.environmentId,
                principalId: view.principalId,
              }),
            );
          const scope = [tenantId, environmentId];
          const second = randomUUID();
          const party = randomUUID();
          assert.equal(
            await outcome(
              world.invoke('legal_entity_create', {
                recordId: second,
                relations: {},
                values: {
                  'northstar.app:field.legal_entity_name': 'Second company',
                  'northstar.app:field.legal_entity_code': 'APB',
                  'northstar.app:field.legal_entity_is_default': false,
                  'northstar.app:field.legal_entity_status':
                    'northstar.app:option.legal_entity_status_active',
                },
              }),
            ),
            'succeeded',
          );
          assert.equal(
            await outcome(
              world.invoke('custom_account_create', {
                recordId: party,
                relations: {},
                values: {
                  'northstar.app:field.custom_account_name': 'Supplier',
                },
              }),
            ),
            'succeeded',
          );
          const receipt = async (action: string) => {
            const id = randomUUID();
            await pool.query(
              `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
          VALUES ($1,$2,$3,$4,$5,repeat('c',64),'{}')`,
              [...scope, id, principalId, action],
            );
            return id;
          };
          const components = [
            {
              componentId: gst,
              jurisdictionId: 'ca',
              label: 'GST',
              ratePercent: '5',
              recoverablePercent: '100',
            },
            {
              componentId: pst,
              jurisdictionId: 'ca-bc',
              label: 'PST',
              ratePercent: '7',
              recoverablePercent: '0',
            },
          ];
          for (const [code, parts] of [
            ['TEST-GST-PST', components],
            ['TEST-PST', [components[1]]],
          ] as const)
            await pool.query(
              'SELECT north_star_internal.tax_put_code($1,$2,$3,$4)',
              [
                ...scope,
                JSON.stringify({
                  code,
                  label: code,
                  active: true,
                  version: { effectiveFrom: '2020-01-01', components: parts },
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
              "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start,home_currency,home_currency_source) VALUES ($1,$2,$3,'2000-01-01','CAD','default')",
              [...scope, company],
            );
            await pool.query(
              'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES($1,$2,$3)',
              [...scope, company],
            );
            for (const [code, kind] of [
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
          const bindRecovery = (qualifier: string | null) =>
            pool.query(
              `INSERT INTO platform.ledger_account_bindings
        (tenant_id,environment_id,company_id,account_id,role_id,qualifier)
        SELECT tenant_id,environment_id,company_id,account_id,kind_role_id,$4 FROM platform.ledger_accounts
        WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,'1300')`,
              [...scope, COMPANY, qualifier],
            );
          const draft = async (
            kind: Kind = 'fee_note',
            company: string = COMPANY,
            lines = purchase,
          ) => {
            const id = randomUUID();
            const field = (suffix: string) =>
              `northstar.app:field.custom_${kind}_${suffix}`;
            assert.equal(
              await outcome(
                world.invoke(`custom_${kind}_create`, {
                  recordId: id,
                  legalEntityId: company,
                  values: {
                    [field('name')]: 'Supplier document',
                    [field('currency')]: 'CAD',
                    [field('document_date')]:
                      kind === 'credit_note' ? '2026-04-01' : '2026-03-15',
                    ...(kind === 'credit_note' && {
                      [field('tax_point')]: '2026-03-15',
                    }),
                  },
                  relations: {
                    [`northstar.app:relation.custom_${kind}_account`]: party,
                  },
                }),
              ),
              'succeeded',
            );
            const ids: { recordId: string; revision: number }[] = [];
            for (const line of lines) {
              const recordId = line.id ?? randomUUID();
              assert.equal(
                await outcome(
                  world.invoke(`custom_${kind}_lines_create`, {
                    recordId,
                    legalEntityId: company,
                    values: {
                      [field('lines_line_number')]: String(ids.length + 1),
                      [field('lines_item')]: role(line.cost),
                      [field('lines_amount')]: line.amount,
                      [field('lines_tax_code')]: line.code ?? 'TEST-GST-PST',
                    },
                    relations: {
                      [`northstar.app:relation.custom_${kind}_lines_parent`]:
                        id,
                    },
                  }),
                ),
                'succeeded',
              );
              ids.push({ recordId, revision: 1 });
            }
            const action = `custom_${kind}_action_issue`;
            return {
              id,
              preview: () => previewPosting(pool, world, action, id, company),
              issue: (digest: string, total = '112.00') =>
                outcome(
                  world.invoke(action, {
                    recordId: id,
                    expectedRevision: 1,
                    arguments: {
                      postingDigest: digest,
                      total,
                      lineSetDigest: openItemLineSetDigest(ids),
                    },
                  }),
                ),
              void: () =>
                outcome(
                  world.invoke(`custom_${kind}_action_void`, {
                    recordId: id,
                    expectedRevision: 2,
                    arguments: {},
                  }),
                ),
            };
          };
          const journal = async (
            id: string,
            company: string = COMPANY,
            reason = 'openItem.issue',
          ) =>
            (
              await pool.query<{
                account_code: string;
                qualifier: string | null;
                side: string;
                amount: string;
              }>(
                `SELECT a.account_code,l.qualifier,l.side,l.amount::text FROM platform.ledger_entries x
           JOIN platform.ledger_lines l USING(tenant_id,environment_id,company_id,entry_id)
           JOIN platform.ledger_accounts a USING(tenant_id,environment_id,company_id,account_id)
           WHERE (x.tenant_id,x.environment_id,x.record_id,x.company_id,x.reason_code)=($1,$2,$3,$4,$5) ORDER BY l.line_number`,
                [...scope, id, company, reason],
              )
            ).rows.map((r) => [r.account_code, r.qualifier, r.side, r.amount]);
          const assertRolledBack = async (id: string) => {
            const result = await pool.query(
              `SELECT
          (SELECT count(*)::int FROM platform.ledger_entries WHERE record_id=$1) AS entries,
          (SELECT count(*)::int FROM platform.open_item_issued_numbers WHERE record_id=$1) AS numbers,
          (SELECT count(*)::int FROM platform.document_tax_assessments WHERE record_id=$1) AS assessments`,
              [id],
            );
            assert.deepEqual(result.rows, [
              { entries: 0, numbers: 0, assessments: 0 },
            ]);
          };
          // Only an unqualified default exists initially. Exercise issue even when preview refuses.
          await bindRecovery(null);
          await t.test(
            'a recoverable claim requires its exact component binding',
            async () => {
              const doc = await draft();
              const refusal =
                /ledger\.unmappedRole: northstar\.ledger:role\.tax_recoverable ca\.gst/u;
              await assert.rejects(
                doc.preview(),
                refusal,
                'unqualified input tax received GST',
              );
              assert.match(
                await doc.issue('0'.repeat(64)),
                refusal,
                'unqualified input tax received GST',
              );
              await assertRolledBack(doc.id);
            },
          );
          await bindRecovery(gst);
          await t.test(
            'the registered supplier bill and credit post opposite legs and both voids mirror their issue',
            async () => {
              for (const kind of ['fee_note', 'credit_note'] as const) {
                const doc = await draft(kind);
                assert.equal(
                  await doc.issue((await doc.preview()).postingDigest),
                  'succeeded',
                );
                const counter = kind === 'fee_note' ? 'D' : 'C';
                const control = kind === 'fee_note' ? 'C' : 'D';
                const issued = await journal(doc.id);
                assert.deepEqual(
                  issued,
                  [
                    ['6000', null, counter, '6420'],
                    ['6900', null, counter, '4280'],
                    ['2000', null, control, '11200'],
                    ['1300', gst, counter, '500'],
                  ],
                  'incorrect supplier journal legs',
                );
                assert.equal(await doc.void(), 'succeeded');
                assert.deepEqual(
                  await journal(doc.id, COMPANY, 'openItem.void'),
                  issued.map(([code, q, side, amount]) => [
                    code,
                    q,
                    side === 'D' ? 'C' : 'D',
                    amount,
                  ]),
                );
              }
            },
          );
          await t.test(
            'the unregistered company expenses both taxes without binding recovery',
            async () => {
              const doc = await draft('fee_note', second);
              assert.equal(
                await doc.issue((await doc.preview()).postingDigest),
                'succeeded',
              );
              assert.deepEqual(
                await journal(doc.id, second),
                [
                  ['6000', null, 'D', '6720'],
                  ['6900', null, 'D', '4480'],
                  ['2000', null, 'C', '11200'],
                ],
                'incorrect unregistered supplier journal legs',
              );
            },
          );
          await t.test(
            'two residual PST cents reach the costs of the lowest line UUIDs',
            async () => {
              const [a, b, c] = [
                randomUUID(),
                randomUUID(),
                randomUUID(),
              ].sort();
              const doc = await draft('fee_note', COMPANY, [
                {
                  id: c!,
                  cost: 'other_expense',
                  amount: '0.1',
                  code: 'TEST-PST',
                },
                { id: b!, cost: 'expense', amount: '0.1', code: 'TEST-PST' },
                { id: a!, cost: 'expense', amount: '0.1', code: 'TEST-PST' },
              ]);
              assert.equal(
                await doc.issue((await doc.preview()).postingDigest, '0.32'),
                'succeeded',
                'stored residual cents did not post',
              );
              assert.deepEqual(
                await journal(doc.id),
                [
                  ['6000', null, 'D', '22'],
                  ['6900', null, 'D', '10'],
                  ['2000', null, 'C', '32'],
                ],
                'incorrect residual supplier journal legs',
              );
              const split = await pool.query(
                `SELECT p.line_id,p.non_recoverable::text FROM platform.document_tax_assessments a
          JOIN platform.document_tax_line_components p USING(tenant_id,environment_id,assessment_id)
          WHERE a.record_id=$1 AND p.component_id=$2 ORDER BY p.line_id`,
                [doc.id, pst],
              );
              assert.deepEqual(
                split.rows.map((r) => [r.line_id, r.non_recoverable]),
                [
                  [a, '0.01'],
                  [b, '0.01'],
                  [c, '0.00'],
                ],
              );
            },
          );
          await t.test(
            'issue reads the stored split even when the component total agrees',
            async () => {
              const doc = await draft();
              const { postingDigest } = await doc.preview();
              // Swap the two stored PST shares, preserving the assessment's component total.
              await pool.query(`CREATE FUNCTION public.swap_purchase_cost() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN IF NEW.component_id='ca-bc.pst' THEN NEW.non_recoverable:=7-NEW.non_recoverable; END IF; RETURN NEW; END $$;
          CREATE TRIGGER swap_purchase_cost BEFORE INSERT ON platform.document_tax_line_components FOR EACH ROW EXECUTE FUNCTION public.swap_purchase_cost()`);
              try {
                assert.match(
                  await doc.issue(postingDigest),
                  /openItemPost\.previewChanged/u,
                  'issue recomputed the confirmed split instead of reading the assessment',
                );
                await assertRolledBack(doc.id);
              } finally {
                await pool.query(
                  'DROP FUNCTION public.swap_purchase_cost() CASCADE',
                );
              }
            },
          );
          await t.test(
            'historical NULL on a fully recoverable component refuses the entire issue',
            async () => {
              const doc = await draft();
              const { postingDigest } = await doc.preview();
              // The owner simulates pre-0085 evidence after assessment and before the poster reads it.
              await pool.query(`ALTER TABLE platform.document_tax_line_components DISABLE TRIGGER document_tax_line_components_append_only;
          CREATE FUNCTION public.null_purchase_allocation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
          BEGIN UPDATE platform.document_tax_line_components p SET non_recoverable=NULL FROM platform.document_tax_assessments a
            WHERE (a.tenant_id,a.environment_id,a.record_id)=(NEW.tenant_id,NEW.environment_id,NEW.record_id)
            AND (p.tenant_id,p.environment_id,p.assessment_id)=(a.tenant_id,a.environment_id,a.assessment_id) AND p.component_id='ca.gst';
            RETURN NEW; END $$;
          CREATE TRIGGER null_purchase_allocation AFTER INSERT ON platform.open_item_issued_numbers FOR EACH ROW EXECUTE FUNCTION public.null_purchase_allocation()`);
              try {
                assert.match(
                  await doc.issue(postingDigest),
                  /openItemPost\.allocationMissing/u,
                  'historical missing allocation was read as zero',
                );
                await assertRolledBack(doc.id);
              } finally {
                await pool.query(`DROP FUNCTION public.null_purchase_allocation() CASCADE;
          ALTER TABLE platform.document_tax_line_components ENABLE TRIGGER document_tax_line_components_append_only`);
              }
            },
          );
          await t.test(
            'a company-scoped issuer can post only its own supplier bill',
            async () => {
              const own = await draft();
              const foreign = await draft('fee_note', second);
              const confirmed = (await foreign.preview()).postingDigest;
              await pool.query(
                'UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL',
                [...scope, principalId, COMPANY],
              );
              await assert.rejects(foreign.preview(), /ledger\.unavailable/u);
              assert.notEqual(await foreign.issue(confirmed), 'succeeded');
              await assertRolledBack(foreign.id);
              assert.equal(
                await own.issue((await own.preview()).postingDigest),
                'succeeded',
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
