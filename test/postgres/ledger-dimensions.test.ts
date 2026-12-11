// postgres-suite: postgres-64 (estimate 90 s)
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { outcome } from '../helpers/billing-drafts-world.js';
import {
  CLASS,
  CLASS_LINK,
  DEPARTMENT,
  DEPARTMENT_LINK,
  manualDimensionsDefinition,
  UNIT,
  UNIT_LINK,
} from '../helpers/ledger-cost-object-fixture.js';
import { applicationFromFixture } from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

/** X21's writer as migration 0103 left it, installed beside the live one. */
function x21Writer(): string {
  const sql = readFileSync('db/migrations/0103_ledger_stock_gates.sql', 'utf8');
  const start = sql.indexOf(
    'CREATE OR REPLACE FUNCTION north_star_internal.ledger_write_entry(',
  );
  const end = sql.indexOf('RETURN entry; END $$;', start);
  assert.ok(start >= 0 && end > start);
  return sql
    .slice(start, end + 'RETURN entry; END $$;'.length)
    .replace(
      'north_star_internal.ledger_write_entry(',
      'north_star_internal.ledger_write_entry_x21(',
    );
}

test(
  'ME-3a: ledger lines carry up to four dimension kinds',
  { timeout: 1_200_000 },
  async (t) => {
    const slug = 'ledger-dimensions';
    await withEphemeralPostgres(
      slug,
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const app = await startComposedApplication({
          compiledApplication: applicationFromFixture(
            manualDimensionsDefinition(),
          ),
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
          const context = (on: PoolClient, principal: string) =>
            on.query(
              "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
              [tenantId, environmentId, principal],
            );
          await context(client, principalId);
          const released = (
            await client.query<{ release_id: string }>(
              'SELECT release_id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
              [tenantId, environmentId],
            )
          ).rows[0]!.release_id;
          // The observer reads the journal and nothing else.
          const role = randomUUID(),
            observer = randomUUID();
          await client.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
            [tenantId, environmentId, role, 'dimension_report'],
          );
          await client.query(
            "INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,'northstar.ledger:permission.journal_read','northstar.ledger:capability.journal')",
            [tenantId, environmentId, role],
          );
          for (const principal of [principalId, observer])
            await client.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)',
              [tenantId, environmentId, principal, role, COMPANY],
            );
          await client.query(
            'SELECT north_star_internal.ledger_provision_company($1)',
            [COMPANY],
          );
          await client.query(
            "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
            [COMPANY],
          );
          const expense = randomUUID(),
            cash = randomUUID();
          for (const [account, code, kind] of [
            [expense, '6000', 'expense'],
            [cash, '1000', 'cash'],
          ]) {
            await client.query(
              'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
              [COMPANY, account, code, 'northstar.ledger:role.' + kind, kind],
            );
          }
          const unit = randomUUID(),
            retail = randomUUID(),
            foreignClass = randomUUID(),
            sales = randomUUID(),
            ops = randomUUID(),
            otherCompany = randomUUID();
          await world.create('custom_unit', { name: 'Unit 17' }, {}, unit);
          await world.create('custom_class', { name: 'Retail' }, {}, retail);
          for (const [id, name] of [
            [sales, 'Sales'],
            [ops, 'Ops'],
          ] as const)
            assert.equal(
              await outcome(
                world.invoke('custom_department_create', {
                  recordId: id,
                  relations: {},
                  values: {
                    'northstar.app:field.custom_department_name': name,
                  },
                }),
              ),
              'succeeded',
            );
          assert.equal(
            await outcome(
              world.invoke('legal_entity_create', {
                recordId: otherCompany,
                relations: {},
                values: {
                  'northstar.app:field.legal_entity_name': 'Other',
                  'northstar.app:field.legal_entity_code': 'DIMB',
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
              world.invoke('custom_class_create', {
                recordId: foreignClass,
                legalEntityId: otherCompany,
                relations: {},
                values: { 'northstar.app:field.custom_class_name': 'Other' },
              }),
            ),
            'succeeded',
          );
          // O2: 300.00 split 100.00 Retail / Unit 17 / Sales and 200.00 Ops.
          const draft = randomUUID();
          await world.create(
            'bookkeeping_draft',
            {
              kind: 'northstar.app:option.bookkeeping_draft_kind_manual',
              currency: 'CAD',
              date: '2026-03-01',
              memo: 'Split',
            },
            {},
            draft,
          );
          for (const [i, account, side, amount, links] of [
            [
              1,
              '6000',
              'debit',
              '100',
              {
                [CLASS_LINK]: retail,
                [UNIT_LINK]: unit,
                [DEPARTMENT_LINK]: sales,
              },
            ],
            [2, '6000', 'debit', '200', { [DEPARTMENT_LINK]: ops }],
            [3, '1000', 'credit', '300', {}],
          ] as const) {
            assert.equal(
              await outcome(
                world.invoke('bookkeeping_draft_line_create', {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  relations: {
                    'northstar.app:relation.bookkeeping_draft_line_draft':
                      draft,
                    ...links,
                  },
                  values: {
                    'northstar.app:field.bookkeeping_draft_line_number':
                      String(i),
                    'northstar.app:field.bookkeeping_draft_line_account_code':
                      account,
                    'northstar.app:field.bookkeeping_draft_line_side':
                      'northstar.app:option.bookkeeping_draft_line_side_' +
                      side,
                    'northstar.app:field.bookkeeping_draft_line_amount': amount,
                  },
                }),
              ),
              'succeeded',
            );
          }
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
              assert.deepEqual(review.columns, [
                'Account',
                'Debit CAD',
                'Credit CAD',
                'Class',
                'Cost object',
                'Department',
              ]);
              assert.deepEqual(review.rows, [
                ['6000', '100.00', '', 'Retail', 'Unit 17', 'Sales'],
                ['6000', '200.00', '', 'Unassigned', 'Unassigned', 'Ops'],
                ['1000', '', '300.00', '', '', ''],
              ]);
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
          const entry = (
            await client.query<{ entry_id: string }>(
              'SELECT entry_id FROM platform.ledger_entries WHERE record_id=$1',
              [draft],
            )
          ).rows[0]!.entry_id;
          const member = (
            dimensionId: string,
            entityId: string,
            id: string,
          ) => ({
            dimensionId,
            entityId,
            recordId: id,
          });
          const stored = async (id: string) =>
            (
              await client.query<{
                set_id: string | null;
                members: unknown;
              }>(
                `SELECT l.dimension_set_id AS set_id, s.members FROM platform.ledger_lines l
                   LEFT JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
                     (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
                   WHERE l.entry_id=$1 ORDER BY l.line_number`,
                [id],
              )
            ).rows;
          const original = await stored(entry);
          const report = async () =>
            (
              await client.query(
                "SELECT platform.ledger_read_cost_object_pl($1,'2026-03-01','2026-03-01') AS report",
                [COMPANY],
              )
            ).rows[0]!.report;

          await t.test(
            'a three-kind manual journal stores one sorted set per line',
            async () => {
              assert.deepEqual(
                original.map((l) => l.members),
                [
                  [
                    member('class', CLASS, retail),
                    member('costObject', UNIT, unit),
                    member('department', DEPARTMENT, sales),
                  ],
                  [member('department', DEPARTMENT, ops)],
                  null,
                ],
                'a line lost a declared kind',
              );
              const balance = (
                await client.query<{ debit_total: string }>(
                  'SELECT debit_total FROM platform.ledger_balances WHERE account_id=$1',
                  [expense],
                )
              ).rows[0]!.debit_total;
              assert.equal(balance, '30000');
              // X21's cost-object P&L finds the cost object wherever it sorts.
              const pl = await report();
              assert.equal(
                pl.status,
                'available',
                'cost-object report lost the unit in a multi-kind set',
              );
              assert.deepEqual(
                pl.rows.map((r: { label: string; expenseMinor: string }) => [
                  r.label,
                  r.expenseMinor,
                ]),
                [
                  ['Unit 17', '10000'],
                  ['Unassigned', '20000'],
                ],
              );
            },
          );

          const write = async (
            on: PoolClient,
            fn: string,
            lines: readonly Record<string, unknown>[],
            commit = false,
            provenance: Record<string, unknown> = {
              operationReceiptId: randomUUID(),
              entryOrdinal: 1,
            },
          ) => {
            await on.query('BEGIN');
            try {
              const id = (
                await on.query<{ id: string }>(
                  `SELECT north_star_internal.${fn}($1,$2,'manual','{"civil":"2026-03-01"}','CAD',$3,$4,NULL) AS id`,
                  [released, COMPANY, JSON.stringify(lines), provenance],
                )
              ).rows[0]!.id;
              const digest = (
                await on.query<{ inputs_digest: string }>(
                  'SELECT inputs_digest FROM platform.ledger_entries WHERE entry_id=$1',
                  [id],
                )
              ).rows[0]!.inputs_digest;
              const sets = (
                await on.query<{ dimension_set_id: string | null }>(
                  'SELECT dimension_set_id FROM platform.ledger_lines WHERE entry_id=$1 ORDER BY line_number',
                  [id],
                )
              ).rows.map((r) => r.dimension_set_id);
              await on.query(commit ? 'COMMIT' : 'ROLLBACK');
              return { status: 'admitted', digest, sets };
            } catch (error) {
              await on.query('ROLLBACK');
              return { status: (error as Error).message };
            }
          };
          const costed = (id: string) => [
            {
              accountId: expense,
              side: 'D',
              amount: 4200,
              costObject: member('costObject', UNIT, id),
            },
            { accountId: cash, side: 'C', amount: 4200 },
          ];
          const tagged = (dimensions: unknown, account = expense) => [
            { accountId: account, side: 'D', amount: 500, dimensions },
            {
              accountId: account === expense ? cash : expense,
              side: 'C',
              amount: 500,
            },
          ];

          await t.test(
            'untagged and cost-object-only postings keep the X21 bytes',
            async () => {
              await client.query(x21Writer());
              try {
                const untagged = [
                  { accountId: expense, side: 'D', amount: 900 },
                  { accountId: cash, side: 'C', amount: 900 },
                ];
                const same = {
                  operationReceiptId: randomUUID(),
                  entryOrdinal: 1,
                };
                const before = await write(
                  client,
                  'ledger_write_entry_x21',
                  untagged,
                  false,
                  same,
                );
                const after = await write(
                  client,
                  'ledger_write_entry',
                  untagged,
                  false,
                  same,
                );
                assert.equal(before.status, 'admitted');
                assert.deepEqual(
                  after,
                  before,
                  'single-company digest changed',
                );
                // The X21 writer interns the one-member set; the live writer
                // reuses that very row and signs the same legs.
                const first = await write(
                  client,
                  'ledger_write_entry_x21',
                  costed(unit),
                  true,
                );
                assert.equal(first.status, 'admitted');
                const x21 = await write(
                  client,
                  'ledger_write_entry_x21',
                  costed(unit),
                  false,
                  same,
                );
                const live = await write(
                  client,
                  'ledger_write_entry',
                  costed(unit),
                  false,
                  same,
                );
                assert.deepEqual(live, x21, 'single-company digest changed');
                assert.deepEqual(live.sets, first.sets);
              } finally {
                await client.query(
                  'DROP FUNCTION north_star_internal.ledger_write_entry_x21(uuid,uuid,text,jsonb,text,jsonb,jsonb,uuid)',
                );
              }
            },
          );

          await t.test(
            'voiding a three-kind line returns every bucket to zero',
            async () => {
              // Target access is gone: the mirror copies, it never re-reads.
              await context(client, observer);
              let mirror: string;
              try {
                mirror = (
                  await client.query<{ id: string }>(
                    `SELECT north_star_internal.ledger_write_entry($1,$2,'posting','{"civil":"2026-03-02"}','CAD',NULL,$3,$4) AS id`,
                    [
                      released,
                      COMPANY,
                      {
                        reasonCode: 'openItem.void',
                        sourceTypeId: 'northstar.test:entity.reversal',
                        recordId: randomUUID(),
                        sourceHeaderRevision: 1,
                        sourceLineSetVersion: 0,
                        ruleId: 'northstar.test:rule.mirror',
                        ruleVersion: 1,
                      },
                      entry,
                    ],
                  )
                ).rows[0]!.id;
              } finally {
                await context(client, principalId);
              }

              assert.deepEqual(
                (await stored(mirror)).map((l) => l.set_id),
                original.map((l) => l.set_id),
              );
              const buckets = (
                await client.query<{ member: unknown; net: string }>(
                  `SELECT m AS member, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
                     FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets s
                       ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id),
                     jsonb_array_elements(s.members) m
                     WHERE l.entry_id = ANY($1::uuid[]) GROUP BY m ORDER BY m::text`,
                  [[entry, mirror]],
                )
              ).rows;
              assert.equal(buckets.length, 4, 'void lost a dimension bucket');
              assert.deepEqual(
                buckets.filter((b) => b.net !== '0'),
                [],
                'void left a dimension bucket open',
              );
            },
          );

          await t.test(
            'foreign, unknown and denied kinds answer as one refusal',
            async () => {
              const dimension = (id: string) => [member('class', CLASS, id)];
              const unknown = await write(
                client,
                'ledger_write_entry',
                tagged(dimension(randomUUID())),
              );
              assert.equal(unknown.status, 'ledger.dimensionUnavailable');
              assert.equal(
                (
                  await write(
                    client,
                    'ledger_write_entry',
                    tagged(dimension(foreignClass)),
                  )
                ).status,
                unknown.status,
                'foreign class disclosed or admitted',
              );
              assert.equal(
                (
                  await write(
                    client,
                    'ledger_write_entry',
                    tagged(dimension(retail)),
                  )
                ).status,
                'admitted',
              );
              // A tenant-shared department: any live row of the tenant, read
              // under the shared type's own get permission.
              const department = (id: string) => [
                member('department', DEPARTMENT, id),
              ];
              assert.equal(
                (
                  await write(
                    client,
                    'ledger_write_entry',
                    tagged(department(sales)),
                  )
                ).status,
                'admitted',
              );
              assert.equal(
                (
                  await write(
                    client,
                    'ledger_write_entry',
                    tagged(department(randomUUID())),
                  )
                ).status,
                unknown.status,
              );
              await context(client, observer);
              try {
                assert.equal(
                  (
                    await write(
                      client,
                      'ledger_write_entry',
                      tagged(dimension(retail)),
                    )
                  ).status,
                  unknown.status,
                  'denied class disclosed or admitted',
                );
                assert.equal(
                  (
                    await write(
                      client,
                      'ledger_write_entry',
                      tagged(department(sales)),
                    )
                  ).status,
                  unknown.status,
                  'denied department disclosed or admitted',
                );
              } finally {
                await context(client, principalId);
              }
            },
          );

          await t.test(
            'malformed member lists are refused by kind',
            async () => {
              const retailClass = member('class', CLASS, retail);
              const salesDepartment = member('department', DEPARTMENT, sales);
              for (const [dimensions, reason] of [
                [[salesDepartment, retailClass], 'unsorted'],
                [
                  [retailClass, member('class', CLASS, randomUUID())],
                  'two of one kind',
                ],
                [[member('costObject', UNIT, unit)], 'cost object in the list'],
                [[member('location', DEPARTMENT, sales)], 'undeclared kind'],
                [[], 'empty list'],
              ] as const)
                assert.equal(
                  (
                    await write(
                      client,
                      'ledger_write_entry',
                      tagged(dimensions),
                    )
                  ).status,
                  'ledger.dimensionKind',
                  reason,
                );
              assert.equal(
                (
                  await write(
                    client,
                    'ledger_write_entry',
                    tagged([salesDepartment], cash),
                  )
                ).status,
                'ledger.dimensionRole',
              );
              // Storage refuses an unsorted or five-member set on its own.
              for (const members of [
                [salesDepartment, retailClass],
                [
                  member('a', CLASS, retail),
                  member('b', CLASS, retail),
                  member('c', CLASS, retail),
                  member('d', CLASS, retail),
                  member('e', CLASS, retail),
                ],
              ])
                await assert.rejects(
                  client.query(
                    'INSERT INTO platform.ledger_dimension_sets(tenant_id,environment_id,company_id,members) VALUES($1,$2,$3,$4)',
                    [tenantId, environmentId, COMPANY, JSON.stringify(members)],
                  ),
                  /ledger_dimension_sets_members/u,
                );
            },
          );

          const departments = (
            await client.query<{ name: string }>(
              `SELECT format('north_star_module.%I',s->>'physicalTableName') AS name FROM jsonb_array_elements(
        north_star_internal.ledger_release_projection($1,'northstar.compiler:projection-family.storage-target')->'entities') s WHERE s->>'entityId'=$2`,
              [released, DEPARTMENT],
            )
          ).rows[0]!.name;
          await t.test(
            'a held shared target refuses the post without waiting',
            async () => {
              const locker = await pool.connect();
              try {
                await locker.query('BEGIN');
                await locker.query(
                  `SELECT FROM ${departments} WHERE record_id=$1 FOR UPDATE`,
                  [sales],
                );
                assert.match(
                  (
                    await write(
                      client,
                      'ledger_write_entry',
                      tagged([member('department', DEPARTMENT, sales)]),
                    )
                  ).status,
                  /could not obtain lock/u,
                  'authorized post ignored a locked target',
                );
                await context(client, observer);
                try {
                  assert.equal(
                    (
                      await write(
                        client,
                        'ledger_write_entry',
                        tagged([member('department', DEPARTMENT, sales)]),
                      )
                    ).status,
                    'ledger.dimensionUnavailable',
                    'denied lock disclosed',
                  );
                } finally {
                  await context(client, principalId);
                }
              } finally {
                await locker.query('ROLLBACK');
                locker.release();
              }
            },
          );

          await t.test(
            'opposite line orders intern the same new sets without deadlock',
            async () => {
              const one = randomUUID(),
                two = randomUUID();
              await world.create('custom_class', { name: 'One' }, {}, one);
              await world.create('custom_class', { name: 'Two' }, {}, two);
              const line = (id: string) => ({
                accountId: expense,
                side: 'D',
                amount: 100,
                dimensions: [
                  member('class', CLASS, id),
                  member('department', DEPARTMENT, ops),
                ],
              });
              const lines = (first: string, second: string) => [
                line(first),
                line(second),
                { accountId: cash, side: 'C', amount: 200 },
              ];
              const other = await pool.connect();
              try {
                await context(other, principalId);
                const [a, b] = await Promise.all([
                  write(client, 'ledger_write_entry', lines(one, two), true),
                  write(other, 'ledger_write_entry', lines(two, one), true),
                ]);
                assert.equal(a.status, 'admitted');
                assert.equal(b.status, 'admitted');
                assert.deepEqual(
                  a.sets?.slice(0, 2),
                  b.sets?.slice(0, 2).reverse(),
                );
              } finally {
                other.release();
              }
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
