// postgres-suite: postgres-87 (estimate 90 s)
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { escapeIdentifier, type PoolClient } from 'pg';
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
    )
    .split('\n')
    .map((line) => {
      // FX-LANDING-1: the X21 writer predates FX-1's home columns (0185).
      // These tests write home-currency entries only, where FX-1 stores rate 1
      // and home amount = amount; the replayed writer stores exactly that, so
      // what is compared (the inputs digest and the legs) is unchanged.
      for (const [from, to] of X21_HOME_COLUMNS)
        if (line.trimEnd().endsWith(from))
          return line.slice(0, line.lastIndexOf(from)) + to;
      return line;
    })
    .join('\n')
    .replace(
      "currency, (a->>'amount')::bigint, CASE WHEN",
      "currency, (a->>'amount')::bigint, (a->>'amount')::bigint, CASE WHEN",
    );
}

const X21_HOME_COLUMNS: readonly (readonly [string, string])[] = [
  [
    'debit_total, credit_total, recorded_horizon)',
    'debit_total, credit_total, recorded_horizon, home_debit_total, home_credit_total)',
  ],
  [
    "FILTER (WHERE a->>'side' = 'C'), 0), recorded",
    "FILTER (WHERE a->>'side' = 'C'), 0), recorded, coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'D'), 0), coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'C'), 0)",
  ],
  [
    'recorded_horizon = greatest(b.recorded_horizon, EXCLUDED.recorded_horizon);',
    'recorded_horizon = greatest(b.recorded_horizon, EXCLUDED.recorded_horizon), home_debit_total = b.home_debit_total + EXCLUDED.home_debit_total, home_credit_total = b.home_credit_total + EXCLUDED.home_credit_total;',
  ],
  [
    'entry_number, inputs_digest)',
    'entry_number, inputs_digest, home_currency, rate)',
  ],
  ['entry_no, digest);', 'entry_no, digest, currency, 1);'],
  [
    'currency_code, amount, dimension_set_id)',
    'currency_code, amount, home_amount, dimension_set_id)',
  ],
];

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
          type DraftLine = readonly [
            number,
            string,
            string,
            string,
            Readonly<Record<string, string>>,
          ];
          /** A ready manual draft; returns its ID and its line record IDs. */
          const readyDraft = async (draftLines: readonly DraftLine[]) => {
            const id = randomUUID();
            await world.create(
              'bookkeeping_draft',
              {
                kind: 'northstar.app:option.bookkeeping_draft_kind_manual',
                currency: 'CAD',
                date: '2026-03-01',
                memo: 'Split',
              },
              {},
              id,
            );
            const lineIds: string[] = [];
            for (const [i, account, side, amount, links] of draftLines) {
              const lineId = randomUUID();
              lineIds.push(lineId);
              assert.equal(
                await outcome(
                  world.invoke('bookkeeping_draft_line_create', {
                    recordId: lineId,
                    legalEntityId: COMPANY,
                    relations: {
                      'northstar.app:relation.bookkeeping_draft_line_draft': id,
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
                      'northstar.app:field.bookkeeping_draft_line_amount':
                        amount,
                    },
                  }),
                ),
                'succeeded',
              );
            }
            assert.equal(
              await outcome(
                world.invoke('bookkeeping_draft_ready', {
                  recordId: id,
                  expectedRevision: (await world.read('bookkeeping_draft', id))
                    .revision,
                }),
              ),
              'succeeded',
            );
            return { id, lineIds };
          };
          // O2: 300.00 split 100.00 Retail / Unit 17 / Sales and 200.00 Ops.
          const { id: draft } = await readyDraft([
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
          ]);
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
            'TRAIN-7: the merged writer posts a dimension and signs it through ledger_entry_digest',
            async () => {
              // ME-3a (0145) and INV-BOOKS-RECEIVE (0146) both replaced the
              // writer from 0103; 0146 is re-cut from 0145. One post through
              // the live writer exercises both: the dimension member reaches
              // the 5-argument ledger_dimension_target_sql read and interns a
              // set, and the stored digest is the one shared derivation,
              // ledger_entry_digest, with the dimension inside it.
              const provenance = {
                operationReceiptId: randomUUID(),
                entryOrdinal: 1,
              };
              const lines = tagged([member('class', CLASS, retail)]);
              const posted = await write(
                client,
                'ledger_write_entry',
                lines,
                false,
                provenance,
              );
              assert.equal(
                posted.status,
                'admitted',
                'the merged writer refused a dimension',
              );
              assert.ok(
                posted.sets?.[0],
                'the merged writer stored no dimension set for the tagged line',
              );
              const shared = async (with_: readonly unknown[]) =>
                (
                  await client.query<{ d: string }>(
                    `SELECT north_star_internal.ledger_entry_digest($1,'manual','CAD','2026-03-01',$2::jsonb,$3::jsonb) AS d`,
                    [COMPANY, JSON.stringify(with_), provenance],
                  )
                ).rows[0]!.d;
              assert.equal(
                posted.digest,
                await shared(lines),
                'the merged writer signed without ledger_entry_digest',
              );
              assert.notEqual(
                posted.digest,
                await shared(
                  lines.map((line) =>
                    Object.fromEntries(
                      Object.entries(line).filter(
                        ([key]) => key !== 'dimensions',
                      ),
                    ),
                  ),
                ),
                'the merged digest left out the dimensions',
              );
              const live = (
                await client.query<{ body: string }>(
                  "SELECT pg_get_functiondef('north_star_internal.ledger_write_entry'::regproc) AS body",
                )
              ).rows[0]!.body;
              assert.match(
                live,
                /ledger_dimension_target_sql\(dimension_catalog,storage,company,member->>'dimensionId',member->>'entityId'\)/u,
                'the live writer lost the 5-argument dimension target call',
              );
              assert.match(
                live,
                /digest := north_star_internal\.ledger_entry_digest\(company, kind, currency, entry_day, lines, provenance\)/u,
                'the live writer lost the ledger_entry_digest call',
              );
            },
          );

          await t.test(
            'TRAIN-10: the merged writer keeps ME-3a, INV-BOOKS-RECEIVE, REVERSE-1 and OO-1',
            async () => {
              // Writer order ME-3a (0145) -> INV-BOOKS-RECEIVE (0146) ->
              // REVERSE-1 (0154) -> OO-1 (0155): each re-cut from the one
              // before. One transaction through the live writer exercises all
              // four: a scheduled reversal mirrors the three-kind journal with
              // its stored dimension sets (ME-3a) and a digest from
              // ledger_entry_digest (INV-BOOKS-RECEIVE); a reversal without
              // its obligation is refused (REVERSE-1); an opening entry off
              // the cut-over day is refused (OO-1).
              await client.query('BEGIN');
              try {
                await client.query(
                  `INSERT INTO platform.ledger_scheduled_reversals
                     (tenant_id,environment_id,company_id,original_entry_id,currency_code,reverse_on,state)
                   VALUES ($1,$2,$3,$4,'CAD','2026-03-05','due')`,
                  [tenantId, environmentId, COMPANY, entry],
                );
                const reverse = (day: string) =>
                  client.query<{ id: string }>(
                    `SELECT north_star_internal.ledger_write_entry($1,$2,'reversal',$3,'CAD',NULL,$4,$5) AS id`,
                    [
                      released,
                      COMPANY,
                      { civil: day },
                      { reversesEntryId: entry },
                      entry,
                    ],
                  );
                await client.query('SAVEPOINT unscheduled');
                await assert.rejects(
                  reverse('2026-03-06'),
                  /ledger\.reversalUnscheduled/u,
                  'the merged writer posted a reversal no obligation names',
                );
                await client.query('ROLLBACK TO SAVEPOINT unscheduled');
                await client.query(
                  "SELECT set_config('north_star.ledger_entry_written','',true)",
                );
                const id = (await reverse('2026-03-05')).rows[0]!.id;
                const mirror = await client.query<{
                  reverses_entry_id: string;
                  entry_kind: string;
                  inputs_digest: string;
                  entry_date: string;
                }>(
                  "SELECT reverses_entry_id, entry_kind, inputs_digest, to_char(accounting_date,'YYYY-MM-DD') AS entry_date FROM platform.ledger_entries WHERE entry_id=$1",
                  [id],
                );
                assert.equal(mirror.rows[0]?.reverses_entry_id, entry);
                assert.equal(mirror.rows[0]?.entry_kind, 'reversal');
                assert.deepEqual(
                  (await stored(id)).map((l) => l.set_id),
                  original.map((l) => l.set_id),
                  'the reversal lost the original dimension sets (ME-3a)',
                );
                const sides = await client.query<{ side: string }>(
                  'SELECT side FROM platform.ledger_lines WHERE entry_id=$1 ORDER BY line_number',
                  [id],
                );
                const originalSides = await client.query<{ side: string }>(
                  'SELECT side FROM platform.ledger_lines WHERE entry_id=$1 ORDER BY line_number',
                  [entry],
                );
                assert.deepEqual(
                  sides.rows.map((r) => r.side),
                  originalSides.rows.map((r) => (r.side === 'D' ? 'C' : 'D')),
                  'the reversal did not swap every side',
                );
                const lines = (
                  await client.query<{ lines: unknown }>(
                    `SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
                        'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ||
                        CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END
                        ORDER BY l.line_number) AS lines
                       FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
                         ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
                      WHERE l.entry_id=$1`,
                    [entry],
                  )
                ).rows[0]!.lines;
                const digest = (
                  await client.query<{ d: string }>(
                    `SELECT north_star_internal.ledger_entry_digest($1,'reversal','CAD','2026-03-05',$2::jsonb,$3::jsonb) AS d`,
                    [
                      COMPANY,
                      JSON.stringify(lines),
                      { reversesEntryId: entry },
                    ],
                  )
                ).rows[0]!.d;
                assert.equal(
                  mirror.rows[0]?.inputs_digest,
                  digest,
                  'the reversal was signed without ledger_entry_digest (INV-BOOKS-RECEIVE)',
                );
              } finally {
                await client.query('ROLLBACK');
              }
              await client.query('BEGIN');
              try {
                await assert.rejects(
                  client.query(
                    `SELECT north_star_internal.ledger_write_entry($1,$2,'opening','{"civil":"2026-03-01"}','CAD',$3,$4,NULL)`,
                    [
                      released,
                      COMPANY,
                      JSON.stringify([
                        { accountId: expense, side: 'D', amount: 100 },
                        { accountId: cash, side: 'C', amount: 100 },
                      ]),
                      { operationReceiptId: randomUUID(), entryOrdinal: 1 },
                    ],
                  ),
                  /ledger\.openingDateRefused: 2025-12-31/u,
                  'the merged writer lost the opening cut-over date (OO-1)',
                );
              } finally {
                await client.query('ROLLBACK');
              }
            },
          );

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
              const voidProvenance = {
                reasonCode: 'openItem.void',
                sourceTypeId: 'northstar.test:entity.reversal',
                recordId: randomUUID(),
                sourceHeaderRevision: 1,
                sourceLineSetVersion: 0,
                ruleId: 'northstar.test:rule.mirror',
                ruleVersion: 1,
              };
              await context(client, observer);
              let mirror: string;
              try {
                mirror = (
                  await client.query<{ id: string }>(
                    `SELECT north_star_internal.ledger_write_entry($1,$2,'posting','{"civil":"2026-03-02"}','CAD',NULL,$3,$4) AS id`,
                    [released, COMPANY, voidProvenance, entry],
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
              // Amendment 9: the mirror's legs and digest carry every member.
              // The expected legs are built here from the members this test
              // posted, never from the writer's own split.
              const legs = (
                await client.query<{
                  account_id: string;
                  role_id: string;
                  qualifier: string | null;
                  side: string;
                  amount: string;
                }>(
                  'SELECT account_id,role_id,qualifier,side,amount::text FROM platform.ledger_lines WHERE entry_id=$1 ORDER BY line_number',
                  [entry],
                )
              ).rows.map((l, i) => ({
                n: i + 1,
                accountId: l.account_id,
                roleId: l.role_id,
                qualifier: l.qualifier,
                side: l.side === 'D' ? 'C' : 'D',
                amount: Number(l.amount),
              }));
              const tags: readonly Record<string, unknown>[] = [
                {
                  costObject: member('costObject', UNIT, unit),
                  dimensions: [
                    member('class', CLASS, retail),
                    member('department', DEPARTMENT, sales),
                  ],
                },
                { dimensions: [member('department', DEPARTMENT, ops)] },
                {},
              ];
              const digestOf = async (lines: readonly unknown[]) =>
                (
                  await client.query<{ d: string }>(
                    `SELECT encode(sha256(convert_to(jsonb_build_object('company',$1::uuid,'kind','posting','currency','CAD',
                       'accountingDate','2026-03-02','lines',$2::jsonb,'provenance',$3::jsonb)::text,'UTF8')),'hex') AS d`,
                    [COMPANY, JSON.stringify(lines), voidProvenance],
                  )
                ).rows[0]!.d;
              const signed = (
                await client.query<{ inputs_digest: string }>(
                  'SELECT inputs_digest FROM platform.ledger_entries WHERE entry_id=$1',
                  [mirror],
                )
              ).rows[0]!.inputs_digest;
              assert.notEqual(
                signed,
                await digestOf(legs),
                'the void digest left out every member',
              );
              assert.equal(
                signed,
                await digestOf(legs.map((l, i) => ({ ...l, ...tags[i] }))),
                'the void digest lost a dimension member',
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
                [
                  [member('class', DEPARTMENT, sales)],
                  'class bound to the department type',
                ],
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
                'a cash line with a dimension was not refused as ledger.dimensionRole',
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
                  'storage admitted an unsorted or five-member set',
                );
            },
          );

          const storageOf = async (entityId: string) =>
            (
              await client.query<{ name: string; archived: string }>(
                `SELECT format('north_star_module.%I',s->>'physicalTableName') AS name, s#>>'{archive,archivedAtColumn}' AS archived
                   FROM jsonb_array_elements(north_star_internal.ledger_release_projection($1,
                     'northstar.compiler:projection-family.storage-target')->'entities') s WHERE s->>'entityId'=$2`,
                [released, entityId],
              )
            ).rows[0]!;
          await t.test(
            'archived class and department targets are refused',
            async () => {
              const closedClass = randomUUID(),
                closedDepartment = randomUUID();
              await world.create(
                'custom_class',
                { name: 'Closed' },
                {},
                closedClass,
              );
              assert.equal(
                await outcome(
                  world.invoke('custom_department_create', {
                    recordId: closedDepartment,
                    relations: {},
                    values: {
                      'northstar.app:field.custom_department_name': 'Closed',
                    },
                  }),
                ),
                'succeeded',
              );
              for (const [entityId, id] of [
                [CLASS, closedClass],
                [DEPARTMENT, closedDepartment],
              ] as const) {
                const table = await storageOf(entityId);
                await client.query(
                  `UPDATE ${table.name} SET ${escapeIdentifier(table.archived)}=clock_timestamp() WHERE record_id=$1`,
                  [id],
                );
              }
              assert.equal(
                (
                  await write(
                    client,
                    'ledger_write_entry',
                    tagged([member('class', CLASS, closedClass)]),
                  )
                ).status,
                'ledger.dimensionUnavailable',
                'an archived class was admitted',
              );
              assert.equal(
                (
                  await write(
                    client,
                    'ledger_write_entry',
                    tagged([
                      member('department', DEPARTMENT, closedDepartment),
                    ]),
                  )
                ).status,
                'ledger.dimensionUnavailable',
                'an archived department was admitted',
              );
            },
          );

          await t.test(
            'a kind is checked against its own type, never a namesake',
            async () => {
              // The compiler refuses two kinds sharing one dimension ID; the
              // kernel does not depend on it. Both orders of a catalog where
              // "class" names Unit and Class read only the Class table.
              const projected = (
                await client.query<{
                  dimensions: { kinds: Record<string, unknown>[] };
                  costs: { types: { entityId: string; read: unknown }[] };
                }>(
                  `SELECT c->'ledgerDimensions' AS dimensions, c->'ledgerCostObjects' AS costs FROM
                     north_star_internal.ledger_release_projection($1,'northstar.compiler:projection-family.query-catalog') c`,
                  [released],
                )
              ).rows[0]!;
              const classKind = projected.dimensions.kinds.find(
                (k) => k.dimensionId === 'class',
              )!;
              const namesake = {
                ...classKind,
                entityId: UNIT,
                shared: false,
                read: projected.costs.types.find((k) => k.entityId === UNIT)!
                  .read,
              };
              // Under a dimension-ID-only key both entities get one SQL text,
              // whichever row the planner meets first, and one answer is wrong.
              for (const kinds of [
                [namesake, classKind],
                [classKind, namesake],
              ])
                for (const [entityId, expected] of [
                  [CLASS, [['Retail'], []]],
                  [UNIT, [[], ['Unit 17']]],
                ] as const) {
                  const sql = (
                    await client.query<{ sql: string | null }>(
                      `SELECT north_star_internal.ledger_dimension_target_sql(jsonb_build_object('kinds',$1::jsonb),
                         north_star_internal.ledger_release_projection($2,'northstar.compiler:projection-family.storage-target'),
                         $3,'class',$4) AS sql`,
                      [JSON.stringify(kinds), released, COMPANY, entityId],
                    )
                  ).rows[0]!.sql;
                  assert.ok(sql, 'a class kind lost its target read');
                  const label = async (id: string) =>
                    (
                      await client.query<Record<string, string>>(sql, [
                        tenantId,
                        environmentId,
                        COMPANY,
                        id,
                      ])
                    ).rows.map((r) => Object.values(r)[0]);
                  assert.deepEqual(
                    [await label(retail), await label(unit)],
                    expected,
                    'a class tag was checked against a namesake kind',
                  );
                }
            },
          );

          await t.test('the posting digest covers every member', async () => {
            const { id: changed, lineIds } = await readyDraft([
              [1, '6000', 'debit', '50', { [DEPARTMENT_LINK]: ops }],
              [2, '1000', 'credit', '50', {}],
            ]);
            const link = (
              await client.query<{ name: string; col: string }>(
                `SELECT format('north_star_module.%I',s->>'physicalTableName') AS name, r#>>'{relationColumn,physicalName}' AS col
                     FROM jsonb_array_elements(north_star_internal.ledger_release_projection($1,
                       'northstar.compiler:projection-family.storage-target')->'relations') r
                     JOIN jsonb_array_elements(north_star_internal.ledger_release_projection($1,
                       'northstar.compiler:projection-family.storage-target')->'entities') s ON s->>'entityId'=r->>'sourceEntityId'
                     WHERE r->>'relationId'=$2`,
                [released, DEPARTMENT_LINK],
              )
            ).rows[0]!;
            await app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              async (view) => {
                const operationId =
                  'northstar.app:operation.bookkeeping_draft_post';
                const { grant, review } =
                  await app.runtime.operationGateway.prepareIssueConfirmation(
                    view,
                    operationId,
                    changed,
                    COMPANY,
                  );
                assert.deepEqual(review.rows[0], [
                  '6000',
                  '50.00',
                  '',
                  'Unassigned',
                  'Unassigned',
                  'Ops',
                ]);
                // Ops becomes Sales after the review: only the posting
                // digest sees it (the header revision does not move).
                await client.query(
                  `UPDATE ${link.name} SET ${escapeIdentifier(link.col)}=$1 WHERE record_id=$2`,
                  [sales, lineIds[0]],
                );
                assert.match(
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
                      app.runtime.operationMediation.issueInvocation(
                        view,
                        'UI',
                      ),
                    ),
                  ),
                  /previewChanged/u,
                  'a changed department kept the reviewed digest',
                );
              },
            );
          });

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
              // The race is forced: the first writer stops right after it
              // interns its first new set (a test trigger waits on an
              // advisory lock the gate holds) until the second writer is
              // seen blocked on that set; then both run on. Interning in
              // line order instead of member order deadlocks here.
              await client.query(`CREATE FUNCTION north_star_internal.me3a_hold() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
                IF current_setting('me3a.hold', true) = 'on' THEN
                  PERFORM set_config('me3a.hold', 'off', false);
                  PERFORM pg_advisory_xact_lock_shared(3141); END IF;
                RETURN NULL; END $$`);
              await client.query(
                'CREATE TRIGGER me3a_hold AFTER INSERT ON platform.ledger_dimension_sets FOR EACH ROW EXECUTE FUNCTION north_star_internal.me3a_hold()',
              );
              const other = await pool.connect(),
                gate = await pool.connect();
              const pidOf = async (on: PoolClient) =>
                (
                  await on.query<{ pid: number }>(
                    'SELECT pg_backend_pid() AS pid',
                  )
                ).rows[0]!.pid;
              const waitFor = async (
                pid: number,
                events: readonly string[],
              ) => {
                for (let attempt = 0; attempt < 400; attempt += 1) {
                  const event = (
                    await gate.query<{ wait_event: string | null }>(
                      'SELECT wait_event FROM pg_stat_activity WHERE pid=$1',
                      [pid],
                    )
                  ).rows[0]?.wait_event;
                  if (event && events.includes(event)) return;
                  await new Promise((resolve) => setTimeout(resolve, 25));
                }
                assert.fail(
                  `backend ${pid} never waited on ${events.join('/')}`,
                );
              };
              try {
                await context(other, principalId);
                const clientPid = await pidOf(client),
                  otherPid = await pidOf(other);
                await gate.query('SELECT pg_advisory_lock(3141)');
                await client.query("SELECT set_config('me3a.hold','on',false)");
                const first = write(
                  client,
                  'ledger_write_entry',
                  lines(one, two),
                  true,
                );
                await waitFor(clientPid, ['advisory']);
                const second = write(
                  other,
                  'ledger_write_entry',
                  lines(two, one),
                  true,
                );
                await waitFor(otherPid, ['transactionid', 'speculative token']);
                await gate.query('SELECT pg_advisory_unlock(3141)');
                const [a, b] = await Promise.all([first, second]);
                assert.deepEqual(
                  [a.status, b.status],
                  ['admitted', 'admitted'],
                  'interning deadlocked',
                );
                assert.deepEqual(
                  a.sets?.slice(0, 2),
                  b.sets?.slice(0, 2).reverse(),
                );
              } finally {
                await gate.query('SELECT pg_advisory_unlock_all()');
                await client.query(
                  "SELECT set_config('me3a.hold','off',false)",
                );
                await client.query(
                  'DROP TRIGGER me3a_hold ON platform.ledger_dimension_sets',
                );
                await client.query(
                  'DROP FUNCTION north_star_internal.me3a_hold()',
                );
                gate.release();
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
