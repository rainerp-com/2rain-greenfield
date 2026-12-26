// postgres-suite: postgres-577 (estimate 79 s)
// JOB-PROFITABILITY-2 (FIN-STATEMENTS): the income statement and balance sheet
// beside the period before, as outputs of the released journal inquiry: the
// same figures as the trial balance, one company only, and an income
// statement narrowed to one cost-object record.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { RecordInquirySchema } from '../../packages/runtime/src/record-inquiry.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import {
  manualRepairDefinition,
  UNIT,
} from '../helpers/ledger-cost-object-fixture.js';
import { applicationFromFixture } from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app:';

test(
  'income statement and balance sheet beside the prior period',
  { timeout: 1_200_000 },
  async (t) => {
    const slug = 'ledger-statements';
    await withEphemeralPostgres(
      slug,
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const app = await startComposedApplication({
          compiledApplication: applicationFromFixture(manualRepairDefinition()),
          port: 0,
          tenantSlug: slug,
          databaseUrl,
        });
        const client = await pool.connect();
        try {
          const world = worldOver(app.runtime, slug, databaseUrl, slug);
          const { tenantId, environmentId, principalId } =
            await app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              async (view) => ({
                tenantId: view.tenantId,
                environmentId: view.environmentId,
                principalId: view.principalId,
              }),
            );
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
            [tenantId, environmentId, principalId],
          );
          await seedBusinessCalendar(client, {
            tenantId,
            timeZone: 'UTC',
            boundary: '00:00',
          });
          const released = (
            await client.query<{ release_id: string }>(
              'SELECT release_id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
              [tenantId, environmentId],
            )
          ).rows[0]!.release_id;
          const second = randomUUID();
          assert.equal(
            (
              await world.invoke('legal_entity_create', {
                recordId: second,
                relations: {},
                values: {
                  [ns + 'field.legal_entity_code']: 'FSB',
                  [ns + 'field.legal_entity_name']: 'Second company',
                  [ns + 'field.legal_entity_is_default']: false,
                  [ns + 'field.legal_entity_status']:
                    ns + 'option.legal_entity_status_active',
                },
              })
            ).outcome,
            'succeeded',
          );
          const role = randomUUID();
          await client.query(
            "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'statements')",
            [tenantId, environmentId, role],
          );
          await client.query(
            "INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,'northstar.ledger:permission.journal_read','northstar.ledger:capability.journal')",
            [tenantId, environmentId, role],
          );
          for (const company of [COMPANY, second])
            await client.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)',
              [tenantId, environmentId, principalId, role, company],
            );
          // The same account IDs in both companies, so only the company
          // predicate keeps the second company's lines out.
          const account: Record<string, string> = {};
          for (const code of ['1000', '3000', '4000', '6000'])
            account[code] = randomUUID();
          for (const company of [COMPANY, second]) {
            await client.query(
              'SELECT north_star_internal.ledger_provision_company($1)',
              [company],
            );
            await client.query(
              "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
              [company],
            );
            for (const [code, kind] of [
              ['1000', 'cash'],
              ['3000', 'owner_equity'],
              ['4000', 'revenue'],
              ['6000', 'expense'],
            ] as const)
              await client.query(
                'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
                [
                  company,
                  account[code],
                  code,
                  'northstar.ledger:role.' + kind,
                  kind,
                ],
              );
          }
          const unit = randomUUID(),
            otherUnit = randomUUID();
          await world.create('custom_unit', { name: 'Unit 17' }, {}, unit);
          await world.create('custom_unit', { name: 'Unit 18' }, {}, otherUnit);
          const write = async (
            company: string,
            day: string,
            lines: [string, 'D' | 'C', number, string?][],
          ) =>
            client.query(
              `SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)`,
              [
                released,
                company,
                JSON.stringify({ civil: day }),
                JSON.stringify(
                  lines.map(([code, side, amount, on]) => ({
                    accountId: account[code],
                    side,
                    amount,
                    ...(on
                      ? {
                          costObject: {
                            dimensionId: 'costObject',
                            entityId: UNIT,
                            recordId: on,
                          },
                        }
                      : {}),
                  })),
                ),
                { operationReceiptId: randomUUID(), entryOrdinal: 1 },
              ],
            );
          await write(COMPANY, '2026-01-10', [
            ['1000', 'D', 100000],
            ['3000', 'C', 100000],
          ]);
          await write(COMPANY, '2026-02-05', [
            ['1000', 'D', 50000],
            ['4000', 'C', 50000, unit],
          ]);
          await write(COMPANY, '2026-02-20', [
            ['6000', 'D', 20000, unit],
            ['1000', 'C', 20000],
          ]);
          await write(COMPANY, '2026-03-05', [
            ['1000', 'D', 30000],
            ['4000', 'C', 30000],
          ]);
          await write(COMPANY, '2026-03-15', [
            ['6000', 'D', 5000, otherUnit],
            ['1000', 'C', 5000],
          ]);
          // The second company's books must never reach the first's.
          await write(second, '2026-03-10', [
            ['1000', 'D', 999900],
            ['4000', 'C', 999900],
          ]);
          const report = async (
            local: string,
            inquiry: Record<string, string>,
          ) =>
            app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              async (view) => {
                const result = await app.runtime.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: ns + 'query.' + local,
                  arguments: {
                    recordId: COMPANY,
                    [ns + 'parameter.' + local + '_legal_entity_scope']:
                      COMPANY,
                    inquiry,
                  },
                });
                if (result.outcome !== 'exact') return null;
                return RecordInquirySchema.parse(
                  result.records[0]!.values[ns + 'metric.' + local],
                );
              },
            );
          const cells = (table: { rows: { cells: string[] }[] } | undefined) =>
            table?.rows.map((r) => r.cells);

          await t.test(
            'the income statement compares the period with the one before',
            async () => {
              const is = await report('bookkeeping_income_statement', {
                from: '2026-03-01',
                asOf: '2026-03-31',
              });
              assert.ok(is, 'the income statement was hidden');
              assert.equal(is.title, 'Income statement');
              assert.deepEqual(is.tables[0]!.columns.slice(4), [
                '2026-03-01 to 2026-03-31',
                '2026-01-29 to 2026-02-28',
                'Change',
              ]);
              assert.deepEqual(
                cells(is.tables[0]),
                [
                  [
                    'CAD',
                    'Income',
                    '4000',
                    'revenue',
                    '300.00',
                    '500.00',
                    '-200.00',
                  ],
                  [
                    'CAD',
                    'Operating expenses',
                    '6000',
                    'expense',
                    '50.00',
                    '200.00',
                    '-150.00',
                  ],
                ],
                "another company's postings reached the statement",
              );
              assert.deepEqual(cells(is.tables[1]), [
                ['CAD', 'Income', '300.00', '500.00', '-200.00'],
                ['CAD', 'Operating expenses', '50.00', '200.00', '-150.00'],
                ['CAD', 'Result', '250.00', '300.00', '-50.00'],
              ]);
              assert.equal(
                is.tables[0]!.rows[0]!.drill?.queryId,
                ns + 'query.bookkeeping_gl_detail',
              );
            },
          );

          await t.test(
            'an income statement narrowed to one record counts only its lines',
            async () => {
              const narrowed = await report('bookkeeping_income_statement', {
                from: '2026-02-01',
                asOf: '2026-03-31',
                record: unit,
              });
              assert.ok(narrowed);
              assert.deepEqual(
                cells(narrowed.tables[1]),
                [
                  ['CAD', 'Income', '500.00', '0.00', '500.00'],
                  ['CAD', 'Operating expenses', '200.00', '0.00', '200.00'],
                  ['CAD', 'Result', '300.00', '0.00', '300.00'],
                ],
                'the record filter let other lines in',
              );
              assert.ok(
                narrowed.notes.includes(
                  'Only postings that name Unit 17 are counted',
                ),
              );
              // Unknown or not a cost object: hidden, never unfiltered.
              assert.equal(
                await report('bookkeeping_income_statement', {
                  record: randomUUID(),
                }),
                null,
              );
              assert.equal(
                await report('bookkeeping_balance_sheet', { record: unit }),
                null,
              );
            },
          );

          await t.test(
            'the balance sheet balances and agrees with the trial balance',
            async () => {
              const bs = await report('bookkeeping_balance_sheet', {
                from: '2026-03-01',
                asOf: '2026-03-31',
              });
              assert.ok(bs, 'the balance sheet was hidden');
              assert.deepEqual(
                cells(bs.tables[0]),
                [
                  [
                    'CAD',
                    'Current assets',
                    '1000',
                    'cash',
                    '1550.00',
                    '1300.00',
                    '250.00',
                  ],
                  [
                    'CAD',
                    'Equity',
                    '3000',
                    'owner_equity',
                    '1000.00',
                    '1000.00',
                    '0.00',
                  ],
                  [
                    'CAD',
                    'Equity',
                    '',
                    'Earnings not yet closed',
                    '550.00',
                    '300.00',
                    '250.00',
                  ],
                ],
                'balance sheet figures differ from the ledger',
              );
              assert.deepEqual(
                cells(bs.tables[1]),
                [
                  ['CAD', 'Current assets', '1550.00', '1300.00', ''],
                  ['CAD', 'Assets', '1550.00', '1300.00', ''],
                  ['CAD', 'Equity', '1550.00', '1300.00', ''],
                  ['CAD', 'Liabilities and equity', '1550.00', '1300.00', ''],
                  ['CAD', 'Difference', '0.00', '0.00', 'Balanced'],
                ],
                'the balance sheet does not balance',
              );
              const tb = await report('bookkeeping_trial_balance', {
                asOf: '2026-03-31',
              });
              assert.deepEqual(
                cells(tb?.tables[0])?.find((r) => r[1] === '1000'),
                ['CAD', '1000', 'cash', 'asset', '1550.00', '0.00'],
                'the balance sheet disagrees with the trial balance',
              );
            },
          );
        } finally {
          client.release();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
