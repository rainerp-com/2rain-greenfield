// postgres-suite: postgres-109 (estimate 39 s)
// JOB-PROFITABILITY-1: a record declared as a cost object shows revenue, cost
// by account group, margin and the postings behind them on its own get, tied
// to the ledger, in its own company only, with immutable links.
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { postDueReversals } from '../../packages/postgres-provider/src/ledger-scheduled-reversals.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { outcome } from '../helpers/billing-drafts-world.js';
import {
  manualRepairDefinition,
  UNIT,
  UNIT_LINK,
} from '../helpers/ledger-cost-object-fixture.js';
import { applicationFromFixture } from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'a cost-object record reports its profitability from its own postings',
  { timeout: 1_200_000 },
  async (t) => {
    const slug = 'record-profitability';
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
          const released = (
            await client.query<{ release_id: string }>(
              'SELECT release_id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
              [tenantId, environmentId],
            )
          ).rows[0]!.release_id;
          const role = randomUUID();
          await client.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
            [tenantId, environmentId, role, 'profitability_report'],
          );
          await client.query(
            "INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,'northstar.ledger:permission.journal_read','northstar.ledger:capability.journal')",
            [tenantId, environmentId, role],
          );
          await client.query(
            'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)',
            [tenantId, environmentId, principalId, role, COMPANY],
          );
          await client.query(
            'SELECT north_star_internal.ledger_provision_company($1)',
            [COMPANY],
          );
          await client.query(
            "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
            [COMPANY],
          );
          const account: Record<string, string> = {};
          for (const [code, kind] of [
            ['1000', 'cash'],
            ['4000', 'revenue'],
            ['5000', 'cost_of_sales'],
            ['6000', 'expense'],
          ] as const) {
            account[code] = randomUUID();
            await client.query(
              'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
              [
                COMPANY,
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
          const member = (id: string) => ({
            dimensionId: 'costObject',
            entityId: UNIT,
            recordId: id,
          });
          const entries: string[] = [];
          const write = async (
            lines: {
              code: string;
              side: 'D' | 'C';
              amount: number;
              on?: string;
            }[],
          ) => {
            const { rows } = await client.query<{ entry: string }>(
              `SELECT north_star_internal.ledger_write_entry($1,$2,'manual','{"civil":"2026-03-01"}','CAD',$3,$4,NULL) AS entry`,
              [
                released,
                COMPANY,
                JSON.stringify(
                  lines.map((l) => ({
                    accountId: account[l.code],
                    side: l.side,
                    amount: l.amount,
                    ...(l.on ? { costObject: member(l.on) } : {}),
                  })),
                ),
                { operationReceiptId: randomUUID(), entryOrdinal: 1 },
              ],
            );
            entries.push(rows[0]!.entry);
          };
          // Revenue and cost of sales on Unit 17; an expense on Unit 18 and an
          // unassigned expense, neither of which belongs to Unit 17.
          await write([
            { code: '1000', side: 'D', amount: 100000 },
            { code: '4000', side: 'C', amount: 100000, on: unit },
          ]);
          await write([
            { code: '5000', side: 'D', amount: 40000, on: unit },
            { code: '1000', side: 'C', amount: 40000 },
          ]);
          await write([
            { code: '6000', side: 'D', amount: 5000, on: otherUnit },
            { code: '1000', side: 'C', amount: 5000 },
          ]);
          await write([
            { code: '6000', side: 'D', amount: 2500 },
            { code: '1000', side: 'C', amount: 2500 },
          ]);
          // A reviewed manual journal on Unit 17 that reverses automatically.
          const draft = randomUUID();
          await world.create(
            'bookkeeping_draft',
            {
              kind: 'northstar.app:option.bookkeeping_draft_kind_manual',
              currency: 'CAD',
              date: '2026-03-01',
              reverse_on: '2026-03-03',
              memo: 'Repair',
            },
            {},
            draft,
          );
          for (const [i, code, side] of [
            [1, '6000', 'debit'],
            [2, '1000', 'credit'],
          ] as const)
            assert.equal(
              await outcome(
                world.invoke('bookkeeping_draft_line_create', {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  relations: {
                    'northstar.app:relation.bookkeeping_draft_line_draft':
                      draft,
                    ...(i === 1 ? { [UNIT_LINK]: unit } : {}),
                  },
                  values: {
                    'northstar.app:field.bookkeeping_draft_line_number':
                      String(i),
                    'northstar.app:field.bookkeeping_draft_line_account_code':
                      code,
                    'northstar.app:field.bookkeeping_draft_line_side':
                      'northstar.app:option.bookkeeping_draft_line_side_' +
                      side,
                    'northstar.app:field.bookkeeping_draft_line_amount': '350',
                  },
                }),
              ),
              'succeeded',
            );
          assert.equal(
            await outcome(
              world.invoke('bookkeeping_draft_ready', {
                recordId: draft,
                expectedRevision: (await world.read('bookkeeping_draft', draft))
                  .revision,
              }),
            ),
            'succeeded',
          );
          await app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (view) => {
              const operationId =
                'northstar.app:operation.bookkeeping_draft_post';
              const { grant, review } =
                await app.runtime.operationGateway.prepareIssueConfirmation(
                  view,
                  operationId,
                  draft,
                  COMPANY,
                );
              assert.equal(
                await outcome(
                  app.runtime.operationGateway.invoke(
                    view,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId,
                      input: review.input,
                      idempotencyKey: randomUUID(),
                      confirmationGrant: grant,
                    },
                    app.runtime.operationMediation.issueInvocation(view, 'UI'),
                  ),
                ),
                'succeeded',
              );
            },
          );
          const reviewed = (
            await client.query<{ entry_id: string }>(
              'SELECT entry_id FROM platform.ledger_entries WHERE record_id=$1',
              [draft],
            )
          ).rows[0]!.entry_id;
          const queryId = (
            await client.query<{ query_id: string }>(
              `SELECT d#>>'{read,queryId}' AS query_id FROM jsonb_array_elements(north_star_internal.ledger_release_projection($1,
                'northstar.compiler:projection-family.query-catalog')#>'{ledgerCostObjects,types}') d WHERE d->>'entityId'=$2`,
              [released, UNIT],
            )
          ).rows[0]!.query_id;
          // The same function the released get calls, on this connection, so a
          // rolled-back fault is visible to it.
          const direct = async () =>
            (
              await client.query(
                'SELECT north_star_internal.ledger_record_pl($1,$2,$3,$4,$5) AS pl',
                [released, COMPANY, UNIT, unit, queryId],
              )
            ).rows[0]!.pl;
          const linked = async (entry: string) =>
            (
              await client.query<{ linked: boolean }>(
                'SELECT dimension_set_id IS NOT NULL AS linked FROM platform.ledger_lines WHERE entry_id=$1 ORDER BY line_number',
                [entry],
              )
            ).rows.map((r) => r.linked);
          const before = {
            totals: [
              {
                currency: 'CAD',
                revenue: '1000.00',
                parts: '0.00',
                otherCost: '750.00',
                cost: '750.00',
                margin: '250.00',
              },
            ],
            accounts: [
              {
                currency: 'CAD',
                class: 'income',
                group: 'northstar.ledger:role.revenue',
                accountCode: '4000',
                accountLabel: 'revenue',
                amount: '1000.00',
              },
              {
                currency: 'CAD',
                class: 'expense',
                group: 'northstar.ledger:role.cost_of_sales',
                accountCode: '5000',
                accountLabel: 'cost_of_sales',
                amount: '400.00',
              },
              {
                currency: 'CAD',
                class: 'expense',
                group: 'northstar.ledger:role.expense',
                accountCode: '6000',
                accountLabel: 'expense',
                amount: '350.00',
              },
            ],
          };

          await t.test(
            'revenue, cost by account group and margin tie to the ledger',
            async () => {
              assert.deepEqual(
                [
                  ...(await linked(entries[0]!)),
                  ...(await linked(entries[1]!)),
                  ...(await linked(reviewed)),
                ],
                [false, true, true, false, true, false],
                'a posted journal line lost its dimension link',
              );
              const pl = (await world.read('custom_unit', unit))
                .costObjectProfitAndLoss;
              assert.equal(
                pl?.status,
                'available',
                'record breakdown differs from the ledger',
              );
              assert.deepEqual(
                { totals: pl.totals, accounts: pl.accounts },
                before,
                'record breakdown differs from the ledger',
              );
              assert.deepEqual(
                pl.postings?.map((p) => [
                  p.accountCode,
                  p.side,
                  p.amount,
                  p.entryId,
                ]),
                [
                  ['4000', 'credit', '1000.00', entries[0]],
                  ['5000', 'debit', '400.00', entries[1]],
                  ['6000', 'debit', '350.00', reviewed],
                ],
                'drill-down postings differ from the record figures',
              );
              assert.equal(pl.postingsTruncated, false);
              assert.deepEqual(pl.months, [
                {
                  month: '2026-03-01',
                  currency: 'CAD',
                  income: '1000.00',
                  expense: '750.00',
                },
              ]);
              // The company report must tie to ledger_balances first.
              await client.query('BEGIN');
              try {
                await client.query(
                  'UPDATE platform.ledger_balances SET credit_total=credit_total+1 WHERE account_id=$1',
                  [account['4000']],
                );
                assert.deepEqual(
                  await direct(),
                  { status: 'withheld' },
                  'record breakdown disclosed a ledger discrepancy',
                );
              } finally {
                await client.query('ROLLBACK');
              }
            },
          );

          await t.test(
            "another company's postings never reach the record",
            async () => {
              const other = randomUUID(),
                otherExpense = randomUUID(),
                otherCash = randomUUID(),
                set = randomUUID(),
                entry = randomUUID();
              const baseline = await direct();
              await client.query('BEGIN');
              try {
                // Forge what no writer can: another company's line carrying
                // this record's member. Triggers and keys are off for the forge.
                await client.query(
                  "SET LOCAL session_replication_role = 'replica'",
                );
                // CURRENCY-1: a company without books is told by no report at all.
                await client.query(
                  `INSERT INTO platform.ledger_companies SELECT (jsonb_populate_record(NULL::platform.ledger_companies,
                       to_jsonb(c) || jsonb_build_object('company_id',$2::uuid))).*
                     FROM platform.ledger_companies c WHERE c.company_id=$1`,
                  [COMPANY, other],
                );
                await client.query(
                  `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label)
                   VALUES ($1,$2,$3,$4,'6000','northstar.ledger:role.expense','expense'),
                          ($1,$2,$3,$5,'1000','northstar.ledger:role.cash','cash')`,
                  [tenantId, environmentId, other, otherExpense, otherCash],
                );
                await client.query(
                  'INSERT INTO platform.ledger_dimension_sets(tenant_id,environment_id,company_id,set_id,members) VALUES ($1,$2,$3,$4,$5)',
                  [
                    tenantId,
                    environmentId,
                    other,
                    set,
                    JSON.stringify([member(unit)]),
                  ],
                );
                await client.query(
                  `INSERT INTO platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code,accounting_date,
                     recorded_at,entry_kind,operation_receipt_id,entry_ordinal,entry_number,inputs_digest)
                   VALUES ($1,$2,$3,$4,'CAD','2026-03-01',now(),'manual',gen_random_uuid(),1,1,repeat('0',64))`,
                  [tenantId, environmentId, entry, other],
                );
                await client.query(
                  `INSERT INTO platform.ledger_lines(tenant_id,environment_id,entry_id,line_number,company_id,account_id,role_id,side,
                     currency_code,amount,dimension_set_id)
                   VALUES ($1,$2,$3,1,$4,$5,'northstar.ledger:role.expense','D','CAD',99900,$6),
                          ($1,$2,$3,2,$4,$7,'northstar.ledger:role.cash','C','CAD',99900,NULL)`,
                  [
                    tenantId,
                    environmentId,
                    entry,
                    other,
                    otherExpense,
                    set,
                    otherCash,
                  ],
                );
                await client.query(
                  "SET LOCAL session_replication_role = 'origin'",
                );
                assert.deepEqual(
                  await direct(),
                  baseline,
                  "another company's postings reached the record",
                );
              } finally {
                await client.query('ROLLBACK');
              }
            },
          );

          await t.test(
            'a posted dimension link cannot be changed',
            async () => {
              for (const statement of [
                'UPDATE platform.ledger_lines SET dimension_set_id=NULL WHERE entry_id=$1',
                'DELETE FROM platform.ledger_lines WHERE entry_id=$1',
              ]) {
                await client.query('BEGIN');
                try {
                  await assert.rejects(
                    client.query(statement, [entries[1]]),
                    /ledger\.appendOnly/u,
                    'a posted dimension link was changed',
                  );
                } finally {
                  await client.query('ROLLBACK');
                }
              }
              await client.query('BEGIN');
              try {
                await assert.rejects(
                  client.query(
                    `UPDATE platform.ledger_dimension_sets SET members=$1 WHERE members=$2`,
                    [
                      JSON.stringify([member(otherUnit)]),
                      JSON.stringify([member(unit)]),
                    ],
                  ),
                  /ledger\.appendOnly/u,
                  'a stored dimension set was changed',
                );
              } finally {
                await client.query('ROLLBACK');
              }
            },
          );

          await t.test(
            "an archived other record does not blank this record's figures",
            async () => {
              const baseline = await direct();
              assert.equal(baseline?.status, 'available');
              // Nothing here is an invoice or bill, so the screen must say
              // the margin covers journals only.
              assert.deepEqual(
                baseline.sources,
                ['journal'],
                'the record page does not say what its margin counts',
              );
              const target = (
                await client.query<{ tbl: string; col: string }>(
                  `SELECT s->>'physicalTableName' AS tbl,s#>>'{archive,archivedAtColumn}' AS col
                     FROM jsonb_array_elements(north_star_internal.ledger_release_projection($1,
                       'northstar.compiler:projection-family.storage-target')->'entities') s WHERE s->>'entityId'=$2`,
                  [released, UNIT],
                )
              ).rows[0]!;
              await client.query('BEGIN');
              try {
                await client.query(
                  "SET LOCAL session_replication_role = 'replica'",
                );
                await client.query(
                  `UPDATE north_star_module.${pg.escapeIdentifier(target.tbl)} SET ${pg.escapeIdentifier(target.col)}=now() WHERE record_id=$1`,
                  [otherUnit],
                );
                await client.query(
                  "SET LOCAL session_replication_role = 'origin'",
                );
                // The company-wide report still withholds for an archived
                // member; the record's own page must not inherit that.
                assert.equal(
                  (
                    await client.query(
                      "SELECT platform.ledger_read_cost_object_pl($1,'0001-01-01','9999-12-01')->>'status' AS s",
                      [COMPANY],
                    )
                  ).rows[0]!.s,
                  'withheld',
                );
                assert.deepEqual(
                  await direct(),
                  baseline,
                  "another record's archive blanked this record's figures",
                );
              } finally {
                await client.query('ROLLBACK');
              }
            },
          );

          await t.test(
            'a line naming the record outside income and expense withholds the figures',
            async () => {
              const set = (
                await client.query<{ set_id: string }>(
                  'SELECT set_id FROM platform.ledger_dimension_sets WHERE company_id=$1 AND members @> $2',
                  [COMPANY, JSON.stringify([member(unit)])],
                )
              ).rows[0]?.set_id;
              assert.ok(set, 'the record has no stored dimension set');
              const entry = randomUUID();
              await client.query('BEGIN');
              try {
                // Forge what no writer can: a cash line naming the record,
                // with ledger_balances moved to match so the tie still holds
                // and only the completeness check can notice.
                await client.query(
                  "SET LOCAL session_replication_role = 'replica'",
                );
                await client.query(
                  `INSERT INTO platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code,accounting_date,
                     recorded_at,entry_kind,operation_receipt_id,entry_ordinal,entry_number,inputs_digest)
                   VALUES ($1,$2,$3,$4,'CAD','2026-03-01',now(),'manual',gen_random_uuid(),1,900001,repeat('0',64))`,
                  [tenantId, environmentId, entry, COMPANY],
                );
                await client.query(
                  `INSERT INTO platform.ledger_lines(tenant_id,environment_id,entry_id,line_number,company_id,account_id,role_id,side,
                     currency_code,amount,dimension_set_id)
                   VALUES ($1,$2,$3,1,$4,$5,'northstar.ledger:role.cash','D','CAD',77700,$6),
                          ($1,$2,$3,2,$4,$7,'northstar.ledger:role.revenue','C','CAD',77700,NULL)`,
                  [
                    tenantId,
                    environmentId,
                    entry,
                    COMPANY,
                    account['1000'],
                    set,
                    account['4000'],
                  ],
                );
                for (const [code, column] of [
                  ['1000', 'debit_total'],
                  ['4000', 'credit_total'],
                ] as const)
                  assert.equal(
                    (
                      await client.query(
                        `UPDATE platform.ledger_balances SET ${column}=${column}+77700,home_${column}=home_${column}+77700
                           WHERE company_id=$1 AND account_id=$2 AND accounting_month='2026-03-01' AND currency_code='CAD'`,
                        [COMPANY, account[code]],
                      )
                    ).rowCount,
                    1,
                  );
                await client.query(
                  "SET LOCAL session_replication_role = 'origin'",
                );
                assert.deepEqual(
                  await direct(),
                  { status: 'withheld' },
                  'a line naming the record was left out of its figures',
                );
              } finally {
                await client.query('ROLLBACK');
              }
            },
          );

          await t.test(
            'the scheduled reversal nets the record and keeps both postings',
            async () => {
              const worker = new pg.Pool({
                ...c,
                user: 'north_star_workflow_worker',
                max: 1,
              });
              let reversal: string | undefined;
              try {
                const posted = await postDueReversals(worker, {
                  tenant_id: tenantId,
                  environment_id: environmentId,
                });
                reversal = posted.find(
                  (o) => o.originalEntryId === reviewed,
                )?.entryId;
              } finally {
                await worker.end();
              }
              const sets = async (id: string) =>
                (
                  await client.query<{ set: string | null }>(
                    'SELECT dimension_set_id AS set FROM platform.ledger_lines WHERE entry_id=$1 ORDER BY line_number',
                    [id],
                  )
                ).rows.map((r) => r.set);
              assert.ok(reversal, 'the reviewed post did not reverse');
              assert.deepEqual(
                await sets(reversal),
                await sets(reviewed),
                "the reversal lost the record's dimension link",
              );
              const pl = (await world.read('custom_unit', unit))
                .costObjectProfitAndLoss;
              assert.deepEqual(
                pl?.status === 'available' ? pl.totals : pl,
                [
                  {
                    currency: 'CAD',
                    revenue: '1000.00',
                    parts: '0.00',
                    otherCost: '400.00',
                    cost: '400.00',
                    margin: '600.00',
                  },
                ],
                'the reversal did not net the record',
              );
              assert.ok(pl?.status === 'available');
              assert.deepEqual(
                pl.postings
                  ?.slice(-2)
                  .map((p) => [p.entryId, p.accountCode, p.side, p.amount]),
                [
                  [reviewed, '6000', 'debit', '350.00'],
                  [reversal, '6000', 'credit', '350.00'],
                ],
                'the reversal replaced the original posting',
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
