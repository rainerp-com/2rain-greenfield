// postgres-suite: postgres-647 (estimate 138 s)
/**
 * SALES-TAX-T7A on PostgreSQL: a supplier's cost bill with tax, ours and as the
 * supplier printed it. Every rate is invented (helpers/supplier-tax-world).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { documentTaxRefusal } from '../../apps/web/src/document-tax-refusals.js';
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
import { supplierTaxes, TAX_A } from '../helpers/supplier-tax-world.js';

const NS = 'northstar.app:';
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const NOTE = 'custom_fee_note';
const CREDIT = 'custom_credit_note';
const role = (name: string) => 'northstar.ledger:role.' + name;
interface Line {
  readonly amount: string;
  readonly code?: string;
  readonly cost?: string;
}

test(
  'SALES-TAX-T7A: a cost bill with tax, as reckoned and as printed',
  { timeout: 900_000 },
  async (t) => {
    const slug = 'supplier-tax-cost';
    await withEphemeralPostgres(
      slug,
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await createComposedApplicationRuntime({
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
          compiledApplication: openItemApplication({
            tax: 'payable',
            posting: true,
            printedTax: 2,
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
          const at = await runtime.entry.run(manager, (view) =>
            Promise.resolve([view.tenantId, view.environmentId, COMPANY]),
          );
          const scope = at as [string, string, string];
          await pool.query(
            "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
            scope,
          );
          await pool.query(
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
            scope,
          );
          for (const [code, kind] of [
            ['2000', 'payable'],
            ['6000', 'expense'],
            ['6900', 'other_expense'],
          ] as const)
            await pool.query(
              'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,$4)',
              [...scope, code, role(kind)],
            );
          const taxes = await supplierTaxes(pool, scope);
          const supplier = randomUUID();
          const made = async (work: Promise<unknown>) =>
            assert.equal(await outcome(work as never), 'succeeded');
          await made(
            world.invoke('custom_account_create', {
              recordId: supplier,
              relations: {},
              values: { [`${NS}field.custom_account_name`]: 'Supplier' },
            }),
          );
          const bill = async (
            lines: readonly Line[],
            printed?: string,
            type = NOTE,
          ) => {
            const field = (suffix: string) => `${NS}field.${type}_${suffix}`;
            const id = randomUUID();
            await made(
              world.invoke(`${type}_create`, {
                recordId: id,
                legalEntityId: COMPANY,
                values: {
                  [field('name')]: 'Bill',
                  [field('currency')]: 'CAD',
                  [field('document_date')]: '2026-03-15',
                  ...(type === CREDIT && {
                    [field('tax_point')]: '2026-03-15',
                  }),
                  ...(printed !== undefined && {
                    [field('tax_as_printed')]: printed,
                  }),
                },
                relations: { [`${NS}relation.${type}_account`]: supplier },
              }),
            );
            const ids: { recordId: string; revision: number }[] = [];
            for (const line of lines) {
              const recordId = randomUUID();
              await made(
                world.invoke(`${type}_lines_create`, {
                  recordId,
                  legalEntityId: COMPANY,
                  values: {
                    [field('lines_line_number')]: String(ids.length + 1),
                    [field('lines_item')]: role(line.cost ?? 'expense'),
                    [field('lines_amount')]: line.amount,
                    [field('lines_tax_code')]: line.code ?? 'BOTH',
                  },
                  relations: { [`${NS}relation.${type}_lines_parent`]: id },
                }),
              );
              ids.push({ recordId, revision: 1 });
            }
            const preview = () =>
              previewPosting(pool, world, `${type}_action_issue`, id, COMPANY);
            return {
              id,
              preview,
              review: async () =>
                (
                  await runtime.entry.run(manager, (view) =>
                    runtime.operationGateway.prepareIssueConfirmation(
                      view,
                      `${NS}operation.${type}_action_issue`,
                      id,
                      COMPANY,
                    ),
                  )
                ).review,
              issue: async (total: string, digest?: string) =>
                outcome(
                  world.invoke(`${type}_action_issue`, {
                    recordId: id,
                    expectedRevision: 1,
                    arguments: {
                      total,
                      postingDigest: digest ?? (await preview()).postingDigest,
                      lineSetDigest: openItemLineSetDigest(ids),
                    },
                  }),
                ),
              void: () =>
                outcome(
                  world.invoke(`${type}_action_void`, {
                    recordId: id,
                    expectedRevision: 2,
                    arguments: {},
                  }),
                ),
            };
          };
          const said = async (lines: readonly Line[], printed: string) => {
            const { review, id } = await bill(lines, printed);
            const words = await review().then(
              () => assert.fail(`“${printed}” was accepted`),
              documentTaxRefusal,
            );
            assert.deepEqual(await taxes.entries(id), []);
            return words;
          };
          const fifty = [{ amount: '50' }];

          await t.test('no account for the tax: told in words', async () => {
            const { review } = await bill(fifty);
            await assert.rejects(review(), (error) => {
              assert.match(
                String(documentTaxRefusal(error)),
                /No account is set up for a tax on this document/u,
              );
              return true;
            });
            await taxes.account('1300', [TAX_A, 'tax-h', 'tax-n', 'tax-c']);
          });

          await t.test(
            '50.00 with A claimed and B not: owed 57.00, cost 52.00, A paid 5.00; void takes all back',
            async () => {
              const one = await bill(fifty);
              assert.equal(await one.issue('57.00'), 'succeeded');
              const issued = ['1300 tax-a D 500', '2000 C 5700', '6000 D 5200'];
              assert.deepEqual(await taxes.entries(one.id), [
                ['issue', ...issued],
              ]);
              assert.deepEqual(await taxes.evidence(one.id), [
                'tax-a 5.00 5.00',
                'tax-b 2.00 0.00',
              ]);
              assert.equal(await one.void(), 'succeeded');
              assert.deepEqual(await taxes.entries(one.id), [
                ['issue', ...issued],
                ['void', '1300 tax-a C 500', '2000 D 5700', '6000 C 5200'],
              ]);
            },
          );

          await t.test(
            'the supplier prints 5.01: owed 57.01, cost 52.00, A paid 5.01',
            async () => {
              const one = await bill(fifty, 'Tax A 5.01');
              const review = await one.review();
              // A person reads that first; whoever acts without a reader stops there.
              const other =
                'Tax A is CAD 5.01 as printed; our own figure is 5.00. You can still confirm.';
              assert.ok(review.summary.includes(other), review.summary);
              assert.deepEqual(review.warnings, [other]);
              assert.equal(await one.issue('57.01'), 'succeeded');
              assert.deepEqual(
                await taxes.entries(one.id),
                [['issue', '1300 tax-a D 501', '2000 C 5701', '6000 D 5200']],
                'the printed tax is not what is owed and claimed',
              );
              assert.deepEqual(await taxes.evidence(one.id), [
                'tax-a 5.01 5.01 5.00',
                'tax-b 2.00 0.00',
              ]);
              assert.equal(await one.void(), 'succeeded');
              assert.deepEqual((await taxes.entries(one.id))[1], [
                'void',
                '1300 tax-a C 501',
                '2000 D 5701',
                '6000 C 5200',
              ]);
            },
          );

          await t.test(
            'a printed tax that is not claimed is cost to the cent, over many lines too',
            async () => {
              const one = await bill(
                [
                  { amount: '16.67' },
                  { amount: '16.67', cost: 'other_expense' },
                  { amount: '16.66' },
                ],
                'tax b: 2.02, Tax A 4.99',
              );
              assert.equal(await one.issue('57.01'), 'succeeded');
              const [[, tax, owed, cost, other]] = (await taxes.entries(
                one.id,
              )) as [string[]];
              assert.deepEqual(
                [tax, owed],
                ['1300 tax-a D 499', '2000 C 5701'],
              );
              const cents = (leg?: string) => Number(leg!.split(' ').at(-1));
              assert.equal(cents(cost) + cents(other), 5202);
              assert.ok(cents(other) === 1734 || cents(other) === 1735);
            },
          );

          await t.test(
            'a tax claimed by half keeps its share of the printed figure',
            async () => {
              const one = await bill(
                [{ amount: '50', code: 'ONLY-H' }],
                'Tax H 5.02',
              );
              assert.equal(await one.issue('55.02'), 'succeeded');
              assert.deepEqual(await taxes.entries(one.id), [
                ['issue', '1300 tax-h D 251', '2000 C 5502', '6000 D 5251'],
              ]);
            },
          );

          await t.test('our own figure typed again moves no cent', async () => {
            for (const printed of [undefined, 'Tax H 5.01']) {
              const one = await bill(
                [{ amount: '50.05', code: 'ONLY-H' }],
                printed,
              );
              assert.equal((await one.review()).warnings, undefined);
              assert.equal(await one.issue('55.06'), 'succeeded');
              assert.deepEqual(
                await taxes.entries(one.id),
                [['issue', '1300 tax-h D 250', '2000 C 5506', '6000 D 5256']],
                'typing our own figure changed what is claimed',
              );
            }
          });

          await t.test(
            'a tax whose name holds a comma and a semicolon can be typed too',
            async () => {
              const one = await bill(
                [{ amount: '50', code: 'ONLY-C' }, { amount: '50' }],
                'tax c, special; part 2 5.01, Tax A 5.02; Tax B 2.00',
              );
              assert.equal(await one.issue('112.03'), 'succeeded');
              assert.deepEqual(await taxes.evidence(one.id), [
                'tax-a 5.02 5.02 5.00',
                'tax-b 2.00 0.00 2.00',
                'tax-c 5.01 5.01 5.00',
              ]);
            },
          );

          await t.test(
            'a typed credit takes the printed cent back',
            async () => {
              const one = await bill(fifty, 'Tax A 5.01', CREDIT);
              assert.equal(await one.issue('57.01'), 'succeeded');
              assert.deepEqual(await taxes.entries(one.id), [
                ['issue', '1300 tax-a C 501', '2000 D 5701', '6000 C 5200'],
              ]);
            },
          );

          await t.test(
            'no tax number for the place: nothing claimed, all of it cost',
            async () => {
              for (const [printed, cents] of [
                [undefined, 5500],
                ['Tax N 5.01', 5501],
              ] as const) {
                const one = await bill(
                  [{ amount: '50', code: 'ONLY-N' }],
                  printed,
                );
                assert.equal(
                  await one.issue((cents / 100).toFixed(2)),
                  'succeeded',
                );
                assert.deepEqual(
                  await taxes.entries(one.id),
                  [
                    [
                      'issue',
                      `2000 C ${String(cents)}`,
                      `6000 D ${String(cents)}`,
                    ],
                  ],
                  'tax was claimed without a tax number',
                );
              }
            },
          );

          await t.test(
            'above the limit, or not to be read: refused in words',
            async () => {
              assert.equal(
                await said(fifty, 'Tax A 5.03'),
                '“Tax A”: 5.03 is typed as printed and our own figure is 5.00. They may differ by at most 0.02. Check the figure, the amounts and the tax codes of the lines. Nothing was issued.',
              );
              assert.match(
                String(await said(fifty, 'Tax A 4.97')),
                /4\.97 is typed/u,
              );
              for (const text of ['5.01', 'Tax A 5,01', 'Tax A 5.011', 'none'])
                assert.match(
                  String(await said(fifty, text)),
                  /cannot be read|is no tax on this document/u,
                  text,
                );
              assert.match(
                String(await said(fifty, 'Tax H 5.00')),
                /“Tax H” .* is no tax on this document/u,
              );
              assert.match(
                String(await said(fifty, 'Tax A 5.00; tax  a 5.01')),
                /twice/u,
              );
            },
          );

          await t.test(
            'a printed tax typed after the review is not what was confirmed',
            async () => {
              const one = await bill(fifty);
              const { postingDigest } = await one.preview();
              await made(
                world.invoke(`${NOTE}_update`, {
                  recordId: one.id,
                  expectedRevision: 1,
                  patch: {
                    [`${NS}field.${NOTE}_tax_as_printed`]: 'Tax A 5.02',
                  },
                }),
              );
              assert.notEqual(
                await one.issue('57.00', postingDigest),
                'succeeded',
              );
              assert.deepEqual(await taxes.entries(one.id), []);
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
