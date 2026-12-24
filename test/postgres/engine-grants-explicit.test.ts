// postgres-suite: postgres-446 (estimate 115 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { worldOver } from '../agent/agent-world.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// ENGINE-GRANTS-EXPLICIT-1 (INTERCOMPANY-2 ruling 5, BANK-RECONCILIATION-1):
// the shipped all-permissions Admin role receives no intercompany or bank
// authority. Through the product's operation gateway, a person holding
// exactly the published role catalog's grants is refused each of the ten
// actions with nothing written; a role that names one permission is admitted
// to that one only; the owner seat is admitted; and a role that names a
// permission derives the same grants with or without migration 0201's flag.

const NS = 'northstar.app:';
const L = 'northstar.ledger:';
const APP = {
  icPost: `${NS}permission.bookkeeping_intercompany_post`,
  icReverse: `${NS}permission.bookkeeping_intercompany_reverse`,
  deposit: `${NS}permission.bookkeeping_bank_deposit`,
  reconcile: `${NS}permission.bookkeeping_bank_reconcile`,
  unreconcile: `${NS}permission.bookkeeping_bank_unreconcile`,
};
const ENGINE = {
  intercompany: `${L}permission.intercompany_post`,
  deposit: `${L}permission.bank_deposit`,
  reconcile: `${L}permission.bank_reconcile`,
  unreconcile: `${L}permission.bank_unreconcile`,
};
const INTERCOMPANY = [APP.icPost, APP.icReverse, ENGINE.intercompany];
const BANK = [
  APP.deposit,
  APP.reconcile,
  APP.unreconcile,
  ENGINE.deposit,
  ENGINE.reconcile,
  ENGINE.unreconcile,
];
// A naming role also reads the company its Tasks target (none of the ten).
const READ = `${NS}permission.legal_entity_read`;
const FLAGGED = [
  'ledger_intercompany_post',
  'ledger_intercompany_reverse',
  'bank_deposit',
  'bank_deposit_void',
  'bank_statement',
  'bank_match',
  'bank_line_post',
  'bank_complete',
  'bank_reopen',
  'bank_discard',
].map((capability) => `${L}capability.${capability}`);

type Grants = [string, string][];

test(
  'intercompany and bank authority are explicit-only: Admin is refused, a naming role and the owner seat are admitted',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'engine-grants-explicit',
      async ({ pool, connection: c }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const slug = 'engine-grants-explicit';
        const app = await startComposedApplication({
          databaseUrl,
          port: 0,
          tenantSlug: slug,
        });
        const runtime = new pg.Pool({
          ...c,
          user: 'north_star_runtime',
          max: 2,
        });
        try {
          const world = worldOver(app.runtime, slug, databaseUrl, slug);
          const pin = (
            await pool.query<{
              tenant: string;
              environment: string;
              release: string;
              fence: string;
            }>(
              `SELECT p.tenant_id AS tenant, p.environment_id AS environment, p.release_id AS release, p.fence::text AS fence
               FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id = p.tenant_id WHERE tn.slug = $1`,
              [slug],
            )
          ).rows[0]!;
          const { tenant, environment } = pin;
          const principalOf = (actor: 'buyer' | 'manager') =>
            app.runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${actor}` } },
              (view) => Promise.resolve(view.principalId),
            );
          const manager = await principalOf('manager');
          // The person under test: the demo's "buyer" principal, whose roles
          // each scenario replaces with exactly the grants it names.
          const person = await principalOf('buyer');
          const holdOnly = async (label: string, grants: Grants) => {
            await pool.query(
              `UPDATE platform.current_policy_memberships SET revoked_at = now()
                WHERE (tenant_id, environment_id, principal_id) = ($1,$2,$3) AND revoked_at IS NULL`,
              [tenant, environment, person],
            );
            const role = randomUUID();
            await pool.query(
              'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
              [tenant, environment, role, label],
            );
            for (const [permission, resource] of grants)
              await pool.query(
                'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
                [tenant, environment, role, permission, resource],
              );
            await pool.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
              [tenant, environment, person, role],
            );
            return role;
          };
          /** The published-role grants for a selection of the verified design. */
          const selected = async (
            selection: 'all' | string[],
            client: pg.Pool | pg.PoolClient = pool,
            manage = false,
          ) =>
            (
              await client.query<{ grants: Grants }>(
                `SELECT north_star_internal.staff_selected_grants(app.definition,$3::jsonb,$4) AS grants
                   FROM north_star_internal.staff_verified_app($1,$2) app`,
                [tenant, environment, JSON.stringify(selection), manage],
              )
            ).rows[0]!.grants;
          const adminRow = async () =>
            (
              await pool.query<{ grants: Grants }>(
                `SELECT grants FROM north_star_internal.staff_role_catalog($1,$2) WHERE role_key = 'admin'`,
                [tenant, environment],
              )
            ).rows[0]!.grants;

          const revisionOf = async (company: string) =>
            (
              await app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                (view) =>
                  app.runtime.queryGateway.invoke(view, {
                    schemaVersion: 'northstar.semantic-query-request/v1',
                    queryId: `${NS}query.legal_entity_get`,
                    arguments: { recordId: company },
                  } as never),
              )
            ).records[0]!.revision;
          /** One company Task through the gateway; the outcome or the refusal. */
          const task = async (
            local: string,
            company: string,
            args: Record<string, string>,
            actor: 'buyer' | 'manager' = 'buyer',
          ) =>
            world
              .invoke(
                local,
                {
                  recordId: company,
                  expectedRevision: await revisionOf(company),
                  arguments: args,
                },
                { actor },
              )
              .then(
                (result) =>
                  result.outcome === 'succeeded'
                    ? 'succeeded'
                    : JSON.stringify(result),
                (error: unknown) =>
                  [error, (error as { cause?: unknown }).cause]
                    .filter(Boolean)
                    .map((e) => String((e as Error).message))
                    .join(' <- '),
              );
          /** What any of the ten actions could write. */
          const written = async () =>
            (
              await pool.query<{ counts: Record<string, string> }>(
                `SELECT jsonb_build_object(
                   'entries', (SELECT count(*) FROM platform.ledger_entries WHERE (tenant_id,environment_id)=($1,$2)),
                   'intercompany', (SELECT count(*) FROM platform.ledger_intercompany_transactions WHERE (tenant_id,environment_id)=($1,$2)),
                   'deposits', (SELECT count(*) FROM platform.bank_deposits WHERE (tenant_id,environment_id)=($1,$2)),
                   'reconciliations', (SELECT count(*) || '/' || coalesce(string_agg(state, ',' ORDER BY reconciliation_id), '')
                      FROM platform.bank_reconciliations WHERE (tenant_id,environment_id)=($1,$2)),
                   'events', (SELECT count(*) FROM platform.bank_reconciliation_events WHERE (tenant_id,environment_id)=($1,$2)),
                   'grants', (SELECT count(*) FROM platform.ledger_approval_grants WHERE (tenant_id,environment_id)=($1,$2)),
                   'succeeded', (SELECT count(*) FROM platform.trust_action_invocations
                      WHERE (tenant_id,environment_id)=($1,$2) AND outcome = 'SUCCEEDED')) AS counts`,
                [tenant, environment],
              )
            ).rows[0]!.counts;
          const refused = (outcome: string) =>
            outcome !== 'succeeded' &&
            /current policy denied|no operation/u.test(outcome);

          // Two companies and their books, built by the owner (the demo
          // manager) through the product; bank accounts and one posted
          // receipt through the ledger's own internal functions, as a receipt
          // document's post would.
          const company = async (code: string) => {
            const id = randomUUID();
            const made = await world.invoke('legal_entity_create', {
              recordId: id,
              relations: {},
              values: {
                [NS + 'field.legal_entity_name']: `Company ${code}`,
                [NS + 'field.legal_entity_code']: code,
                [NS + 'field.legal_entity_is_default']: false,
                [NS + 'field.legal_entity_status']:
                  NS + 'option.legal_entity_status_active',
              },
            });
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            assert.equal(
              await task(
                'bookkeeping_books_start_set',
                id,
                { date: '2026-01-01', expectedPrior: '' },
                'manager',
              ),
              'succeeded',
            );
            for (const [account, kind, label] of [
              ['1000', 'cash', 'Cash'],
              ['1910', 'other_current_asset', 'Owed by partner'],
              ['2510', 'other_current_liability', 'Owed to partner'],
              ['6000', 'expense', 'Expense'],
            ] as const)
              assert.equal(
                await task(
                  'bookkeeping_account_put',
                  id,
                  {
                    code: account,
                    kind,
                    label,
                    active: 'yes',
                    expectedLabel: '',
                    expectedActive: '',
                  },
                  'manager',
                ),
                'succeeded',
              );
            return id;
          };
          const a = await company('EGA');
          const b = await company('EGB');
          for (const [x, partner] of [
            [a, 'EGB'],
            [b, 'EGA'],
          ] as const)
            assert.equal(
              await task(
                'bookkeeping_intercompany_designate',
                x,
                {
                  counterpartyCode: partner,
                  dueFromCode: '1910',
                  dueToCode: '2510',
                },
                'manager',
              ),
              'succeeded',
            );
          const trusted = async <T>(
            work: (client: pg.PoolClient) => Promise<T>,
          ): Promise<T> => {
            const client = await pool.connect();
            try {
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
                [tenant, environment],
              );
              return await work(client);
            } finally {
              await client.query('ROLLBACK').catch(() => undefined);
              client.release();
            }
          };
          const accounts = {
            bank: randomUUID(),
            undeposited: randomUUID(),
            revenue: randomUUID(),
          };
          await trusted(async (client) => {
            for (const [account, code, role] of [
              [accounts.bank, 'B1000', 'cash'],
              [accounts.undeposited, 'B1050', 'undeposited_funds'],
              [accounts.revenue, 'B4000', 'revenue'],
            ] as const)
              await client.query(
                'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
                [a, account, code, `${L}role.${role}`, `Account ${code}`],
              );
          });
          const receipt = await trusted(async (client) => {
            await client.query('BEGIN');
            const id = (
              await client.query<{ id: string }>(
                'SELECT north_star_internal.ledger_write_entry($1,$2,$3,$4,$5,$6,$7,$8) AS id',
                [
                  pin.release,
                  a,
                  'posting',
                  JSON.stringify({ civil: '2026-03-02' }),
                  'CAD',
                  JSON.stringify([
                    {
                      accountId: accounts.undeposited,
                      roleId: `${L}role.undeposited_funds`,
                      side: 'D',
                      amount: 1000,
                    },
                    {
                      accountId: accounts.revenue,
                      roleId: `${L}role.revenue`,
                      side: 'C',
                      amount: 1000,
                    },
                  ]),
                  JSON.stringify({
                    sourceTypeId: `${NS}entity.test_receipt`,
                    recordId: randomUUID(),
                    sourceHeaderRevision: 1,
                    sourceLineSetVersion: 1,
                    ruleId: 'test.receipt',
                    ruleVersion: 1,
                    reasonCode: 'openItem.issue',
                  }),
                  null,
                ],
              )
            ).rows[0]!.id;
            await client.query('COMMIT');
            return (
              await client.query<{ n: string }>(
                'SELECT entry_number::text AS n FROM platform.ledger_entries WHERE entry_id = $1',
                [id],
              )
            ).rows[0]!.n;
          });

          const epoch = async () =>
            (
              await pool.query<{ v: string }>(
                `SELECT 'northstar.current-policy/' || coalesce((SELECT policy_version::text
                 FROM platform.current_policy_epochs WHERE (tenant_id, environment_id) = ($1,$2)), '0') AS v`,
                [tenant, environment],
              )
            ).rows[0]!.v;
          const step = {
            counterpartyCode: 'EGB',
            currency: 'CAD',
            amount: '12.50',
            date: '2026-02-10',
            fromAccountCode: '1000',
            toAccountCode: '6000',
          };
          /** The intercompany preview code, read as the owner (the manager). */
          const previewDigest = async () => {
            const client = await runtime.connect();
            try {
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
                [tenant, environment, manager],
              );
              return (
                await client.query<{ r: { previewDigest: string } }>(
                  'SELECT platform.ledger_intercompany_review($1,$2,$3,$4,$5) AS r',
                  [
                    pin.release,
                    pin.fence,
                    await epoch(),
                    a,
                    JSON.stringify(step),
                  ],
                )
              ).rows[0]!.r.previewDigest;
            } finally {
              client.release();
            }
          };
          const statement = {
            bankAccountId: 'B1000',
            currency: 'CAD',
            periodStart: '2026-03-01',
            periodEnd: '2026-03-31',
            openingBalance: '0',
            closingBalance: '10.00',
            statementCsv: 'Date,Amount,Description\n2026-03-08,10.00,Deposit\n',
          };
          const intercompanyActions = async (): Promise<
            [[string, string], [string, string]]
          > => [
            [
              'post',
              await task('bookkeeping_intercompany_post', a, {
                ...step,
                previewDigest: await previewDigest(),
              }),
            ],
            [
              'reverse',
              await task('bookkeeping_intercompany_reverse', a, {
                transactionId: randomUUID(),
                date: '2026-02-11',
              }),
            ],
          ];
          const bankActions = async (): Promise<[string, string][]> => {
            const out: [string, string][] = [];
            for (const [local, args] of [
              [
                'deposit',
                {
                  date: '2026-03-05',
                  bankAccountId: 'B1000',
                  receipts: receipt,
                  expectedTotal: '10.00',
                },
              ],
              [
                'deposit_void',
                { depositId: '1', date: '2026-03-06', reason: 'Slip lost' },
              ],
              ['statement', statement],
              ['match', { bankAccountId: 'B1000', pairs: '1=1', unmatch: '' }],
              [
                'line_post',
                {
                  bankAccountId: 'B1000',
                  statementLine: '1',
                  accountId: 'B4000',
                },
              ],
              ['complete', { bankAccountId: 'B1000' }],
              ['reopen', { bankAccountId: 'B1000', reason: 'Recheck' }],
              ['discard', { bankAccountId: 'B1000', reason: 'Wrong file' }],
            ] as const)
              out.push([
                local,
                await task(`bookkeeping_bank_${local}`, a, { ...args }),
              ]);
            return out;
          };

          await t.test(
            'an Admin holder is refused intercompany post and reverse, and nothing is written',
            async () => {
              const admin = await adminRow();
              assert.deepEqual(
                admin.filter(([permission]) =>
                  INTERCOMPANY.includes(permission),
                ),
                [],
                'Admin received intercompany authority through "all"',
              );
              assert.deepEqual(
                await selected('all', pool, true),
                admin,
                'the Admin catalog row differs from the "all" selection',
              );
              await holdOnly('test-admin-ic', admin);
              const before = await written();
              for (const [action, outcome] of await intercompanyActions())
                assert.ok(
                  refused(outcome),
                  `an Admin holder was not refused intercompany ${action}: ${outcome}`,
                );
              assert.deepEqual(
                await written(),
                before,
                'a refused action wrote',
              );
            },
          );

          await t.test(
            'an Admin holder is refused the eight bank steps, and nothing is written',
            async () => {
              const admin = await adminRow();
              assert.deepEqual(
                admin.filter(([permission]) => BANK.includes(permission)),
                [],
                'Admin received bank authority through "all"',
              );
              await holdOnly('test-admin-bank', admin);
              const before = await written();
              for (const [action, outcome] of await bankActions())
                assert.ok(
                  refused(outcome),
                  `an Admin holder was not refused bank ${action}: ${outcome}`,
                );
              assert.deepEqual(
                await written(),
                before,
                'a refused action wrote',
              );
            },
          );

          await t.test(
            'a role naming one permission is admitted to that one only',
            async () => {
              // Intercompany post, named alone.
              const icGrants = await selected([READ, APP.icPost]);
              assert.ok(
                icGrants.some(([p]) => p === ENGINE.intercompany),
                'the named role lacks its engine grant',
              );
              await holdOnly('test-named-ic-post', icGrants);
              const before = await written();
              const [[, posted], [, reversed]] = await intercompanyActions();
              assert.equal(posted, 'succeeded', 'the named post was refused');
              assert.ok(refused(reversed), 'reverse admitted: ' + reversed);
              for (const [action, outcome] of await bankActions())
                assert.ok(
                  refused(outcome),
                  `the intercompany role was admitted to bank ${action}: ${outcome}`,
                );
              const after = await written();
              assert.equal(
                Number(after.entries),
                Number(before.entries) + 2,
                'the post did not write one entry in each company',
              );
              assert.equal(
                Number(after.intercompany),
                Number(before.intercompany) + 1,
              );
              assert.equal(after.deposits, before.deposits);

              // Bank reconcile, named alone.
              await holdOnly(
                'test-named-reconcile',
                await selected([READ, APP.reconcile]),
              );
              const outcomes = Object.fromEntries(await bankActions());
              assert.ok(refused(outcomes.deposit!), outcomes.deposit);
              assert.ok(refused(outcomes.deposit_void!), outcomes.deposit_void);
              assert.ok(refused(outcomes.reopen!), outcomes.reopen);
              assert.equal(
                outcomes.statement,
                'succeeded',
                'the named statement was refused',
              );
              // Past both permission checks, the ledger refuses on the facts.
              for (const action of ['match', 'line_post', 'complete'])
                assert.ok(
                  !refused(outcomes[action]!) &&
                    /bank\./u.test(outcomes[action]!),
                  `${action}: ${outcomes[action]}`,
                );
              assert.equal(outcomes.discard, 'succeeded');
              for (const [action, outcome] of await intercompanyActions())
                assert.ok(
                  refused(outcome),
                  `the reconcile role was admitted to intercompany ${action}: ${outcome}`,
                );
              assert.equal((await written()).deposits, before.deposits);
            },
          );

          await t.test('the owner seat is admitted', async () => {
            const role = await holdOnly('staff-owner', []);
            await pool.query(
              'SELECT north_star_internal.staff_owner_seat_sync($1,$2)',
              [tenant, environment],
            );
            const seat = (
              await pool.query<{ permission: string }>(
                `SELECT permission_id AS permission FROM platform.current_policy_permission_grants
                  WHERE (tenant_id,environment_id,role_id)=($1,$2,$3) AND revoked_at IS NULL`,
                [tenant, environment, role],
              )
            ).rows.map((r) => r.permission);
            for (const permission of [...INTERCOMPANY, ...BANK])
              assert.ok(
                seat.includes(permission),
                'the owner seat lacks ' + permission,
              );
            const before = await written();
            const [[, posted]] = await intercompanyActions();
            assert.equal(posted, 'succeeded', 'the owner was refused the post');
            const deposited = await task('bookkeeping_bank_deposit', a, {
              date: '2026-03-05',
              bankAccountId: 'B1000',
              receipts: receipt,
              expectedTotal: '10.00',
            });
            assert.equal(
              deposited,
              'succeeded',
              'the owner was refused a deposit',
            );
            const after = await written();
            assert.equal(Number(after.deposits), Number(before.deposits) + 1);
            assert.equal(
              Number(after.intercompany),
              Number(before.intercompany) + 1,
            );
          });

          await t.test(
            'a role that names a permission derives the same grants before and after migration 0201',
            async () => {
              const definition = await pool.query<{ selection: string[] }>(
                `SELECT role->'applicationPermissions' AS selection
                   FROM north_star_internal.staff_verified_app($1,$2) app,
                        jsonb_array_elements(app.definition->'staffRoles') role
                  WHERE jsonb_typeof(role->'applicationPermissions') = 'array'`,
                [tenant, environment],
              );
              const selections: ('all' | string[])[] = [
                ...definition.rows.map((r) => r.selection),
                ...Object.values(APP).map((permission) => [permission]),
                Object.values(APP),
                [READ, ...Object.values(APP)],
                ...Object.values(APP).map((permission) => [READ, permission]),
              ];
              const after = await Promise.all(
                selections.map((selection) => selected(selection)),
              );
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                // The catalog as it stood before 0201.
                const restored = await client.query(
                  `UPDATE platform.capability_engine_grants SET explicit_only = false
                    WHERE binding = '' AND capability_id = ANY($1::text[])`,
                  [FLAGGED],
                );
                assert.equal(restored.rowCount, 11);
                for (const [index, selection] of selections.entries())
                  assert.deepEqual(
                    await selected(selection, client),
                    after[index],
                    'a named role lost a grant: ' + JSON.stringify(selection),
                  );
                // Before 0201, "all" carried every one of them.
                const all = await selected('all', client);
                for (const permission of [...INTERCOMPANY, ...BANK])
                  assert.ok(
                    all.some(([p]) => p === permission),
                    permission,
                  );
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            },
          );
        } finally {
          await runtime.end();
          await app.close();
        }
      },
    );
  },
);
