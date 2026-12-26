// postgres-suite: postgres-303 (estimate 118 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg, { type PoolClient } from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { worldOver } from '../agent/agent-world.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// INTERCOMPANY-REVERSAL-ASSET-1. An intercompany step's "to" account may be a
// fixed-asset account (0189 ledger_intercompany_account takes any account of
// the to-company), and the step and its reversal are manual entries with no
// reverses_entry_id (0185/0189 ledger_intercompany_write_pair). The register
// (fixed_asset_entry_stands) and the journal guard (fixed_asset_source_guard)
// must still know the pair, through the intercompany transaction and reversal
// tables. Two companies of one tenant are live legal-entity records of the
// composed application (the engine refuses any other); the intercompany
// definers are called as the owner with a trusted principal, as
// ledger-intercompany.test.ts calls them; the register runs as
// north_star_runtime under a published role, as fixed-assets.test.ts runs it.

const role = (name: string) => `northstar.ledger:role.${name}`;
const JOURNAL = 'northstar.ledger:capability.journal';
const BOOKS = 'northstar.ledger:capability.books';
const ASSETS = 'northstar.ledger:capability.fixed_assets';
const permission = (name: string) => `northstar.ledger:permission.${name}`;
const ENTITY = 'example.office:entity.equipment';

interface Company {
  id: string;
  cash: string;
  dueFrom: string;
  dueTo: string;
  equipment: string;
  accumulated: string;
  expense: string;
  disposal: string;
}
interface Step {
  transactionId: string;
  fromEntryId: string;
  toEntryId: string;
}

test(
  'intercompany reversal and the fixed-asset register',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'intercompany-reversal-asset',
      async ({ pool, connection }) => {
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const slug = 'ic-reversal-asset';
        const app = await startComposedApplication({
          databaseUrl,
          port: 0,
          tenantSlug: slug,
        });
        const world = worldOver(app.runtime, slug, databaseUrl, slug);
        const runtime = new pg.Pool({
          ...connection,
          user: 'north_star_runtime',
          max: 3,
        });
        const admin = await pool.connect();
        const second = await pool.connect();
        try {
          const pin = (
            await admin.query<{
              tenant: string;
              environment: string;
              release: string;
            }>(
              `SELECT p.tenant_id AS tenant, p.environment_id AS environment, p.release_id AS release
               FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id = p.tenant_id WHERE tn.slug = $1`,
              [slug],
            )
          ).rows[0]!;
          const { tenant, environment } = pin;
          const RELEASE = pin.release;
          for (const session of [admin, second])
            await session.query(
              "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
              [tenant, environment],
            );
          let codes = 0;
          const company = async (): Promise<Company> => {
            const id = randomUUID();
            codes += 1;
            const made = await world.invoke('legal_entity_create', {
              recordId: id,
              relations: {},
              values: {
                'northstar.app:field.legal_entity_name': `IC asset company ${codes}`,
                'northstar.app:field.legal_entity_code': `ICA${codes}`,
                'northstar.app:field.legal_entity_is_default': false,
                'northstar.app:field.legal_entity_status':
                  'northstar.app:option.legal_entity_status_active',
              },
            });
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            const c: Company = {
              id,
              cash: randomUUID(),
              dueFrom: randomUUID(),
              dueTo: randomUUID(),
              equipment: randomUUID(),
              accumulated: randomUUID(),
              expense: randomUUID(),
              disposal: randomUUID(),
            };
            await admin.query(
              'SELECT north_star_internal.ledger_provision_company($1)',
              [c.id],
            );
            await admin.query(
              "SELECT north_star_internal.ledger_set_books_start($1,'2026-01-01')",
              [c.id],
            );
            for (const [account, code, kind] of [
              [c.cash, '1000', 'cash'],
              [c.equipment, '1500', 'fixed_asset'],
              [c.accumulated, '1590', 'accumulated_depreciation'],
              [c.dueFrom, '1910', 'other_current_asset'],
              [c.dueTo, '2510', 'other_current_liability'],
              [c.expense, '6100', 'expense'],
              [c.disposal, '6900', 'other_expense'],
            ] as const)
              await admin.query(
                'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
                [c.id, account, code, role(kind), `Account ${code}`],
              );
            return c;
          };
          const a = await company();
          const b = await company();

          // The owner: unscoped intercompany, journal and fixed-asset grants.
          const owner = randomUUID();
          const policy = randomUUID();
          await admin.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
            [tenant, environment, policy, `ica_${policy.slice(0, 8)}`],
          );
          for (const [p, resource] of [
            [permission('intercompany_post'), JOURNAL],
            [permission('journal_read'), JOURNAL],
            [permission('books_configure'), BOOKS],
            [permission('assets_configure'), ASSETS],
            [permission('assets_depreciate'), ASSETS],
            [permission('assets_dispose'), ASSETS],
          ] as const)
            await admin.query(
              'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
              [tenant, environment, policy, p, resource],
            );
          await admin.query(
            'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
            [tenant, environment, owner, policy],
          );

          /** `sql` on `session` as the owner role, the owner as principal. */
          const as = async <T extends pg.QueryResultRow>(
            session: PoolClient,
            sql: string,
            params: unknown[],
          ) => {
            await session.query(
              "SELECT set_config('north_star.principal_id',$1,false)",
              [owner],
            );
            return session.query<T>(sql, params);
          };
          const settled = (pending: Promise<unknown>) =>
            pending.then(
              () => 'admitted',
              (error: unknown) => String((error as Error).message),
            );
          for (const [x, y] of [
            [a, b],
            [b, a],
          ] as const)
            await as(
              admin,
              'SELECT north_star_internal.ledger_intercompany_designate($1,$2,$3,$4,$5)',
              [x.id, y.id, x.dueFrom, x.dueTo, randomUUID()],
            );

          /** One step A -> B: A credits `fromAccount`, B debits `toAccount`. */
          const post = async (
            amount: number,
            toAccount = b.equipment,
            fromAccount = a.cash,
          ) =>
            (
              await as<{ r: Step }>(
                admin,
                'SELECT north_star_internal.ledger_intercompany_post($1,$2,$3,$4) AS r',
                [
                  RELEASE,
                  randomUUID(),
                  JSON.stringify({
                    fromCompany: a.id,
                    toCompany: b.id,
                    currency: 'CAD',
                    amount,
                    date: '2026-02-10',
                    fromAccount,
                    toAccount,
                  }),
                  randomUUID(),
                ],
              )
            ).rows[0]!.r;
          const reverse = async (
            transaction: string,
            session: PoolClient = admin,
          ) =>
            (
              await as<{ r: Step }>(
                session,
                'SELECT north_star_internal.ledger_intercompany_reverse($1,$2,$3,$4) AS r',
                [RELEASE, transaction, '2026-03-05', randomUUID()],
              )
            ).rows[0]!.r;
          const onRuntime = async <T>(
            work: (client: PoolClient) => Promise<T>,
          ): Promise<T> => {
            const client = await runtime.connect();
            try {
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
                [tenant, environment, owner],
              );
              return await work(client);
            } finally {
              client.release();
            }
          };
          const terms = (c: Company, entry: string, line = 1) => ({
            entityId: ENTITY,
            recordId: randomUUID(),
            sourceEntryId: entry,
            sourceLineNumber: line,
            residual: '0',
            inService: '2026-03-15',
            lifeMonths: 12,
            method: 'straightLine',
            accumulatedAccountId: c.accumulated,
            expenseAccountId: c.expense,
            disposalAccountId: c.disposal,
          });
          const registerOn = (
            client: PoolClient,
            c: Company,
            asset: string,
            body: object,
          ) =>
            client.query('SELECT platform.fixed_asset_register($1,$2,$3)', [
              c.id,
              asset,
              JSON.stringify(body),
            ]);
          const register = (c: Company, asset: string, body: object) =>
            onRuntime((client) => registerOn(client, c, asset, body));
          const assets = async (entry: string) =>
            Number(
              (
                await admin.query<{ n: string }>(
                  'SELECT count(*) AS n FROM platform.fixed_assets WHERE (tenant_id,environment_id,source_entry_id)=($1,$2,$3)',
                  [tenant, environment, entry],
                )
              ).rows[0]!.n,
            );
          const reversed = async (transaction: string) =>
            Number(
              (
                await admin.query<{ n: string }>(
                  'SELECT count(*) AS n FROM platform.ledger_intercompany_reversals WHERE (tenant_id,environment_id,transaction_id)=($1,$2,$3)',
                  [tenant, environment, transaction],
                )
              ).rows[0]!.n,
            );
          const entries = async () =>
            Number(
              (
                await admin.query<{ n: string }>(
                  'SELECT count(*) AS n FROM platform.ledger_entries WHERE (tenant_id,environment_id)=($1,$2)',
                  [tenant, environment],
                )
              ).rows[0]!.n,
            );
          /**
           * Whether `pid` came to wait on a lock (the other session holds it)
           * within about five seconds; asserted after the outcome, so a run
           * that never overlapped fails by its harm first.
           */
          const blocked = async (pid: number) => {
            for (let i = 0; i < 200; i += 1) {
              const row = (
                await pool.query<{ waiting: boolean }>(
                  "SELECT wait_event_type = 'Lock' AS waiting FROM pg_stat_activity WHERE pid = $1",
                  [pid],
                )
              ).rows[0];
              if (row?.waiting) return true;
              await new Promise((resolve) => setTimeout(resolve, 25));
            }
            return false;
          };
          const pidOf = async (session: PoolClient) =>
            (
              await session.query<{ pid: number }>(
                'SELECT pg_backend_pid() AS pid',
              )
            ).rows[0]!.pid;

          await t.test(
            'a reversed step cannot be registered as an asset',
            async () => {
              const step = await post(40_000);
              await reverse(step.transactionId);
              assert.match(
                await settled(
                  register(b, randomUUID(), terms(b, step.toEntryId)),
                ),
                /fixedAsset\.costLineRefused/u,
                'the cost of a reversed step was put in service',
              );
              assert.equal(await assets(step.toEntryId), 0);
            },
          );

          await t.test(
            'the reversal of a step is a mirror and cannot be registered',
            async () => {
              // A credits its equipment (a transfer out, line 2); the
              // reversal mirrors it line by line: line 2 debits equipment.
              const step = await post(30_000, b.expense, a.equipment);
              const back = await reverse(step.transactionId);
              assert.match(
                await settled(
                  register(a, randomUUID(), terms(a, back.fromEntryId, 2)),
                ),
                /fixedAsset\.costLineRefused/u,
                'the mirror of a step was put in service',
              );
              assert.equal(await assets(back.fromEntryId), 0);
            },
          );

          await t.test(
            'a step that still stands is registered in its own company only',
            async () => {
              const step = await post(24_000);
              assert.match(
                await settled(
                  register(a, randomUUID(), terms(a, step.toEntryId)),
                ),
                /fixedAsset\.costLineRefused/u,
                "company A registered company B's line",
              );
              const asset = randomUUID();
              await register(b, asset, terms(b, step.toEntryId));
              assert.equal(await assets(step.toEntryId), 1);
            },
          );

          await t.test(
            'reversing a step whose line is an asset in service is refused with what to do; after disposal it is refused too',
            async () => {
              const step = await post(36_000);
              const asset = randomUUID();
              await register(b, asset, terms(b, step.toEntryId));
              const before = await entries();
              const refusal = await settled(reverse(step.transactionId));
              assert.match(
                refusal,
                /fixedAsset\.sourceCapitalized: .*Withdraw that asset first/u,
                'a step whose cost is an asset in service was reversed',
              );
              // The sentence names neither company nor asset.
              for (const hidden of [a.id, b.id, asset, 'ICA1', 'ICA2'])
                assert.ok(!refusal.includes(hidden), refusal);
              assert.equal(await entries(), before, 'one side was written');
              assert.equal(await reversed(step.transactionId), 0);
              await onRuntime((client) =>
                client.query('SELECT platform.fixed_asset_dispose($1,$2,$3)', [
                  b.id,
                  asset,
                  JSON.stringify({
                    date: '2026-03-20',
                    proceeds: '0',
                    expectedGain: '-36000',
                  }),
                ]),
              );
              const again = await settled(reverse(step.transactionId));
              assert.match(
                again,
                /fixedAsset\.sourceDisposed: .*journal entry instead\./u,
                'the cost of a scrapped asset left the books a second time',
              );
              assert.doesNotMatch(again, /[Ww]ithdraw/u);
              assert.equal(await reversed(step.transactionId), 0);
            },
          );

          await t.test(
            'race: a registration that commits first refuses the reversal waiting on it',
            async () => {
              const step = await post(18_000);
              const client = await runtime.connect();
              try {
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
                  [tenant, environment, owner],
                );
                await client.query('BEGIN');
                await registerOn(
                  client,
                  b,
                  randomUUID(),
                  terms(b, step.toEntryId),
                );
                const pid = await pidOf(second);
                const reversal = settled(reverse(step.transactionId, second));
                const waited = await blocked(pid);
                await client.query('COMMIT');
                assert.match(
                  await reversal,
                  /fixedAsset\.sourceCapitalized/u,
                  'the reversal committed over a registered asset',
                );
                assert.ok(
                  waited,
                  'the reversal never waited on the registration',
                );
              } finally {
                await client.query('ROLLBACK').catch(() => undefined);
                client.release();
              }
              assert.equal(await assets(step.toEntryId), 1);
              assert.equal(await reversed(step.transactionId), 0);
            },
          );

          await t.test(
            'race: a reversal that commits first refuses the registration waiting on it',
            async () => {
              const step = await post(12_000);
              await as(second, 'BEGIN', []);
              let open = true;
              try {
                await reverse(step.transactionId, second);
                const client = await runtime.connect();
                try {
                  await client.query(
                    "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
                    [tenant, environment, owner],
                  );
                  const pid = await pidOf(client);
                  const registration = settled(
                    registerOn(
                      client,
                      b,
                      randomUUID(),
                      terms(b, step.toEntryId),
                    ),
                  );
                  const waited = await blocked(pid);
                  await second.query('COMMIT');
                  open = false;
                  assert.match(
                    await registration,
                    /fixedAsset\.costLineRefused/u,
                    'a reversed step was registered',
                  );
                  assert.ok(
                    waited,
                    'the registration never waited on the reversal',
                  );
                } finally {
                  client.release();
                }
              } finally {
                if (open) await second.query('ROLLBACK');
              }
              assert.equal(await reversed(step.transactionId), 1);
              assert.equal(await assets(step.toEntryId), 0);
            },
          );
        } finally {
          admin.release();
          second.release();
          await runtime.end();
          await app.close();
        }
      },
    );
  },
);
