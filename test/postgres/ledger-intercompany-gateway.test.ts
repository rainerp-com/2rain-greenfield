// postgres-suite: postgres-440 (estimate 124 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { worldOver } from '../agent/agent-world.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { supplierTaxes, TAX_A } from '../helpers/supplier-tax-world.js';

// INTERCOMPANY-2: the whole path through the product's own gateway, on
// records the owner built through it. Two companies are created with the
// legal-entity create operation; their books start, accounts and
// intercompany designations are set with the company page's confirmed Tasks;
// the step is previewed, confirmed with the preview code, posted, replayed,
// reversed and read back consolidated. Each apply consumes the person's
// single-use grant, and each success leaves one SUCCEEDED trust invocation
// with its change document: the audit row. The local demo's full role does
// not hold the intercompany permission; only the manager (the owner) does.

const NS = 'northstar.app:';
const POST = `${NS}operation.bookkeeping_intercompany_post`;
const REVERSE = `${NS}operation.bookkeeping_intercompany_reverse`;
const DESIGNATE = `${NS}operation.bookkeeping_intercompany_designate`;

test(
  'ledger intercompany through the gateway: designate, preview, confirm, post, reverse, consolidate',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'ledger-intercompany-gateway',
      async ({ pool, connection: c }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const slug = 'ledger-ic-gateway';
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
          const epoch = async () =>
            (
              await pool.query<{ v: string }>(
                `SELECT 'northstar.current-policy/' || coalesce((SELECT policy_version::text
                 FROM platform.current_policy_epochs WHERE (tenant_id, environment_id) = ($1,$2)), '0') AS v`,
                [tenant, environment],
              )
            ).rows[0]!.v;
          const manager = (
            await pool.query<{ principal: string }>(
              `SELECT m.principal_id::text AS principal FROM platform.current_policy_memberships m
               JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
               WHERE (m.tenant_id, m.environment_id) = ($1,$2) AND r.role_key = 'local-demo-manager'
                 AND m.revoked_at IS NULL AND r.revoked_at IS NULL LIMIT 1`,
              [tenant, environment],
            )
          ).rows[0]!.principal;
          const master = (
            await pool.query<{ tableName: string; column: string }>(
              `SELECT v->>'physicalTableName' AS "tableName", v#>>'{optimisticRevision,column}' AS column
               FROM platform.tenant_release_projection_links projection
               JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
               JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash AND blob.artifact_kind = 'projectionChunk'
               CROSS JOIN jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'entities') v
               WHERE (projection.tenant_id, projection.environment_id, projection.release_id) = ($1,$2,$3)
                 AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'
                 AND v ? 'legalEntityMaster'`,
              [tenant, environment, pin.release],
            )
          ).rows[0]!;
          const revisionOf = async (company: string) =>
            Number(
              (
                await pool.query<{ revision: string }>(
                  `SELECT ${JSON.stringify(master.column)}::text AS revision FROM north_star_module.${JSON.stringify(master.tableName)}
                   WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
                  [tenant, environment, company],
                )
              ).rows[0]!.revision,
            );
          const settled = (pending: Promise<{ outcome: string }>) =>
            pending.then(
              (result) => result.outcome,
              (error: unknown) => String((error as Error).message),
            );
          /** One company Task through the gateway, confirmed by the actor. */
          const task = async (
            local: string,
            company: string,
            args: Record<string, string>,
            options: {
              actor?: 'buyer' | 'manager';
              idempotencyKey?: string;
            } = {},
          ) =>
            settled(
              world.invoke(
                local,
                {
                  recordId: company,
                  expectedRevision: await revisionOf(company),
                  arguments: args,
                },
                options,
              ),
            );
          const entries = async (company: string) =>
            Number(
              (
                await pool.query<{ n: string }>(
                  'SELECT count(*) AS n FROM platform.ledger_entries WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)',
                  [tenant, environment, company],
                )
              ).rows[0]!.n,
            );
          /** Successful trust invocations (audit rows) of `operation`, with their change documents. */
          const audited = async (operation: string) =>
            (
              await pool.query<{ invocation: string; record: string }>(
                `SELECT i.invocation_id::text AS invocation, d.record_id::text AS record
                 FROM platform.ledger_approval_grants g
                 JOIN platform.trust_action_invocations i
                   ON (i.tenant_id,i.environment_id,i.invocation_id)=(g.tenant_id,g.environment_id,g.invocation_id)
                 JOIN platform.trust_business_change_documents d
                   ON (d.tenant_id,d.environment_id,d.change_document_id)=(i.tenant_id,i.environment_id,i.change_document_id)
                 WHERE (g.tenant_id,g.environment_id,g.operation_id)=($1,$2,$3) AND i.outcome='SUCCEEDED'
                 ORDER BY g.consumed_at`,
                [tenant, environment, operation],
              )
            ).rows;
          /** A read as the runtime role with the manager as principal. */
          const asManager = async <T extends pg.QueryResultRow>(
            sql: string,
            params: unknown[],
          ) => {
            const client = await runtime.connect();
            try {
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
                [tenant, environment, manager],
              );
              return (await client.query<T>(sql, params)).rows;
            } finally {
              client.release();
            }
          };

          // Two companies the owner builds through the product.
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
              await task('bookkeeping_books_start_set', id, {
                date: '2026-01-01',
                expectedPrior: '',
              }),
              'succeeded',
            );
            for (const [code2, kind, label] of [
              ['1000', 'cash', 'Cash'],
              ['1910', 'other_current_asset', 'Owed by partner'],
              ['2510', 'other_current_liability', 'Owed to partner'],
              ['6000', 'expense', 'Expense'],
            ] as const)
              assert.equal(
                await task('bookkeeping_account_put', id, {
                  code: code2,
                  kind,
                  label,
                  active: 'yes',
                  expectedLabel: '',
                  expectedActive: '',
                }),
                'succeeded',
                `account ${code2} was not put`,
              );
            return id;
          };
          const a = await company('ICGA');
          const b = await company('ICGB');
          const step = {
            counterpartyCode: 'ICGB',
            currency: 'CAD',
            amount: '123.45',
            date: '2026-02-10',
            fromAccountCode: '1000',
            toAccountCode: '6000',
          };
          const preview = async (args: Record<string, string>) =>
            (
              await asManager<{
                r: { previewDigest: string; rows: string[][] };
              }>(
                'SELECT platform.ledger_intercompany_review($1,$2,$3,$4,$5) AS r',
                [
                  pin.release,
                  pin.fence,
                  await epoch(),
                  a,
                  JSON.stringify(args),
                ],
              )
            )[0]!.r;

          // ACCOUNTING-WIRING-2 (slice 2 control): the intercompany binding
          // names accounts by code in the designating company only; an
          // account that exists only in the partner company is refused by
          // name and nothing is bound.
          await t.test(
            "another company's account cannot be bound in a designation",
            async () => {
              for (const [code2, kind] of [
                ['1920', 'other_current_asset'],
                ['2520', 'other_current_liability'],
              ] as const)
                assert.equal(
                  await task('bookkeeping_account_put', b, {
                    code: code2,
                    kind,
                    label: `Partner only ${code2}`,
                    active: 'yes',
                    expectedLabel: '',
                    expectedActive: '',
                  }),
                  'succeeded',
                );
              const crossed = await task(
                'bookkeeping_intercompany_designate',
                a,
                {
                  counterpartyCode: 'ICGB',
                  dueFromCode: '1920',
                  dueToCode: '2520',
                },
              );
              assert.match(
                crossed,
                /ledger\.intercompanyAccountUnknown/u,
                `another company's account was bound or resolved: ${crossed}`,
              );
              const bound = await pool.query<{ n: number }>(
                `SELECT count(*)::int AS n FROM platform.ledger_intercompany_accounts
                  WHERE (tenant_id, environment_id, company_id) = ($1,$2,$3)`,
                [tenant, environment, a],
              );
              assert.equal(
                bound.rows[0]!.n,
                0,
                "another company's account was bound",
              );
              // Review L6: the engine guard on its own. Called directly with
              // the partner company's accounts (right kinds, active), it
              // refuses and binds nothing in company A.
              const partner = await pool.query<{ id: string }>(
                `SELECT account_id::text AS id FROM platform.ledger_accounts
                  WHERE (tenant_id, environment_id, company_id) = ($1,$2,$3) AND account_code = ANY($4::text[])
                  ORDER BY account_code`,
                [tenant, environment, b, ['1920', '2520']],
              );
              const client = await pool.connect();
              try {
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
                  [tenant, environment, manager],
                );
                await client.query('BEGIN');
                const engine = await client
                  .query(
                    'SELECT north_star_internal.ledger_intercompany_designate($1,$2,$3,$4,gen_random_uuid())',
                    [a, b, partner.rows[0]!.id, partner.rows[1]!.id],
                  )
                  .then(
                    () => 'admitted',
                    (error: unknown) => String((error as Error).message),
                  );
                if (engine === 'admitted') {
                  const inside = await client.query<{ n: number }>(
                    `SELECT count(*)::int AS n FROM platform.ledger_intercompany_accounts
                      WHERE (tenant_id, environment_id, company_id) = ($1,$2,$3)`,
                    [tenant, environment, a],
                  );
                  assert.equal(
                    inside.rows[0]!.n,
                    0,
                    "the engine bound another company's account",
                  );
                }
                assert.match(engine, /ledger\.intercompanyAccountKind/u);
                await client.query('ROLLBACK');
                // The last guard, the table's own keys: a row naming company
                // B's accounts for company A, written straight to storage
                // (resolver and engine bypassed), is refused.
                await client.query('BEGIN');
                const stored = await client
                  .query(
                    `INSERT INTO platform.ledger_intercompany_accounts (tenant_id, environment_id, company_id,
                       counterparty_company_id, due_from_account_id, due_to_account_id, designated_by, invocation_id)
                     VALUES ($1,$2,$3,$4,$5,$6,$7,gen_random_uuid())`,
                    [
                      tenant,
                      environment,
                      a,
                      b,
                      partner.rows[0]!.id,
                      partner.rows[1]!.id,
                      manager,
                    ],
                  )
                  .then(
                    () => 'admitted',
                    (error: unknown) => String((error as Error).message),
                  );
                const inside = await client
                  .query<{ n: number }>(
                    `SELECT count(*)::int AS n FROM platform.ledger_intercompany_accounts
                      WHERE (tenant_id, environment_id, company_id) = ($1,$2,$3)`,
                    [tenant, environment, a],
                  )
                  .then(
                    (r) => r.rows[0]!.n,
                    () => 0,
                  );
                assert.equal(
                  inside,
                  0,
                  "the storage bound another company's account",
                );
                assert.match(stored, /foreign key constraint/u);
              } finally {
                await client.query('ROLLBACK').catch(() => undefined);
                client.release();
              }
            },
          );

          // Review L5: a person who may post intercompany in company A only
          // learns nothing of company B: a real partner code with a made-up
          // account, with a real account, and a company code nobody has all
          // read alike (ledger.unavailable), and the partner's code does not
          // resolve for them at all.
          await t.test(
            "a person permitted in one company learns nothing of the other's codes",
            async () => {
              const role = randomUUID();
              await pool.query(
                'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
                [tenant, environment, role, `ic_one_${role.slice(0, 8)}`],
              );
              await pool.query(
                `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
                 SELECT DISTINCT g.tenant_id, g.environment_id, $3::uuid, g.permission_id, g.resource_id
                   FROM platform.current_policy_permission_grants g
                   JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
                  WHERE (g.tenant_id, g.environment_id) = ($1,$2) AND r.role_key = 'local-demo-manager'
                    AND g.revoked_at IS NULL AND r.revoked_at IS NULL`,
                [tenant, environment, role],
              );
              const oneCompany = randomUUID();
              await pool.query(
                'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
                [tenant, environment, oneCompany, role, a],
              );
              // A second person: the same rights in company A, and journal
              // read (no intercompany_post) in company B, so B's code
              // resolves for them and only the step's own check stands.
              const reader = randomUUID();
              await pool.query(
                'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
                [tenant, environment, reader, `ic_read_${reader.slice(0, 8)}`],
              );
              await pool.query(
                'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
                [
                  tenant,
                  environment,
                  reader,
                  'northstar.ledger:permission.journal_read',
                  'northstar.ledger:capability.journal',
                ],
              );
              const readsPartner = randomUUID();
              for (const [member, scope] of [
                [role, a],
                [reader, b],
              ] as const)
                await pool.query(
                  'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
                  [tenant, environment, readsPartner, member, scope],
                );
              const client = await runtime.connect();
              const owned = await pool.connect();
              const as = async (principal: string) => {
                for (const c of [client, owned])
                  await c.query(
                    "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
                    [tenant, environment, principal],
                  );
              };
              try {
                const reviewed = async (args: Record<string, string>) =>
                  client
                    .query(
                      'SELECT platform.ledger_intercompany_review($1,$2,$3,$4,$5) AS r',
                      [
                        pin.release,
                        pin.fence,
                        await epoch(),
                        a,
                        JSON.stringify(args),
                      ],
                    )
                    .then(
                      () => 'admitted',
                      (error: unknown) => String((error as Error).message),
                    );
                for (const principal of [oneCompany, readsPartner]) {
                  await as(principal);
                  const outcomes = [
                    await reviewed({ ...step, toAccountCode: 'NOPE' }),
                    await reviewed(step),
                    await reviewed({ ...step, counterpartyCode: 'NOSUCH' }),
                  ];
                  assert.deepEqual(
                    outcomes,
                    [
                      'ledger.unavailable',
                      'ledger.unavailable',
                      'ledger.unavailable',
                    ],
                    `a one-company person learned whether a partner account code exists: ${outcomes.join(', ')}`,
                  );
                }
                await as(oneCompany);
                const resolved = async (code: string) =>
                  (
                    await owned.query<{ id: string | null }>(
                      'SELECT north_star_internal.ledger_intercompany_company($1)::text AS id',
                      [code],
                    )
                  ).rows[0]!.id;
                assert.deepEqual(
                  [await resolved('ICGB'), await resolved('NOSUCH')],
                  [null, null],
                  'a person without access learned whether a company code exists',
                );
                assert.equal(await resolved('ICGA'), a);
              } finally {
                client.release();
                owned.release();
                // Later subtests count who holds the intercompany permission.
                await pool.query(
                  'UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp() WHERE (tenant_id, environment_id) = ($1,$2) AND role_id = ANY($3::uuid[])',
                  [tenant, environment, [role, reader]],
                );
              }
            },
          );

          await t.test(
            'designation through the confirmed Task, one audit row each',
            async () => {
              for (const [x, partner] of [
                [a, 'ICGB'],
                [b, 'ICGA'],
              ] as const)
                assert.equal(
                  await task('bookkeeping_intercompany_designate', x, {
                    counterpartyCode: partner,
                    dueFromCode: '1910',
                    dueToCode: '2510',
                  }),
                  'succeeded',
                );
              const rows = await audited(DESIGNATE);
              assert.deepEqual(
                rows.map((r) => r.record).sort(),
                [a, b].sort(),
                'a designation did not leave its audit row',
              );
              const stored = await pool.query<{ invocation: string }>(
                `SELECT invocation_id::text AS invocation FROM platform.ledger_intercompany_accounts
                 WHERE (tenant_id, environment_id) = ($1,$2) ORDER BY designated_at`,
                [tenant, environment],
              );
              assert.deepEqual(
                stored.rows.map((r) => r.invocation),
                rows.map((r) => r.invocation),
                'a designation row does not carry the invocation of its audit row',
              );
            },
          );

          let stepId = '';
          const stepKey = randomUUID();
          await t.test(
            'preview, then confirm with the preview code: both companies post once, with the audit row as receipt',
            async () => {
              const shown = await preview(step);
              assert.deepEqual(
                shown.rows.map((r) => r.slice(1)),
                [
                  ['1910', '12345', ''],
                  ['1000', '', '12345'],
                  ['6000', '12345', ''],
                  ['2510', '', '12345'],
                ],
              );
              const before = [await entries(a), await entries(b)];
              const key = stepKey;
              assert.equal(
                await task(
                  'bookkeeping_intercompany_post',
                  a,
                  { ...step, previewDigest: shown.previewDigest },
                  { idempotencyKey: key },
                ),
                'succeeded',
              );
              assert.deepEqual(
                [await entries(a), await entries(b)],
                [before[0]! + 1, before[1]! + 1],
              );
              const [row] = await audited(POST);
              assert.ok(row, 'the post left no audit row');
              assert.equal(row.record, a);
              const linked = await pool.query<{
                company: string;
                step: string;
              }>(
                `SELECT company_id::text AS company, operation_receipt_id::text AS step FROM platform.ledger_entries
                 WHERE (tenant_id,environment_id) = ($1,$2) AND reason_code = 'intercompany.post'`,
                [tenant, environment],
              );
              assert.deepEqual(
                linked.rows.map((r) => [r.company, r.step]).sort(),
                [
                  [a, row.invocation],
                  [b, row.invocation],
                ].sort(),
                'the entries do not carry the audited invocation as their receipt',
              );
              const stored = await pool.query<{ step: string }>(
                `SELECT transaction_id::text AS step FROM platform.ledger_intercompany_transactions
                 WHERE (tenant_id, environment_id, request_key) = ($1,$2,$3)`,
                [tenant, environment, key],
              );
              assert.equal(stored.rows[0]?.step, row.invocation);
              // A retry of the same confirmed request posts nothing more.
              await task(
                'bookkeeping_intercompany_post',
                a,
                { ...step, previewDigest: shown.previewDigest },
                { idempotencyKey: key },
              );
              assert.deepEqual(
                [await entries(a), await entries(b)],
                [before[0]! + 1, before[1]! + 1],
                'a retried confirmation posted twice',
              );
              assert.equal((await audited(POST)).length, 1);
            },
          );

          await t.test(
            'a confirmation of anything but the previewed lines refuses and writes nothing',
            async () => {
              const shown = await preview(step);
              const before = [await entries(a), await entries(b)];
              assert.match(
                await task('bookkeeping_intercompany_post', a, {
                  ...step,
                  amount: '123.46',
                  previewDigest: shown.previewDigest,
                }),
                /ledger\.previewChanged/u,
                'a step posted with an amount other than the one previewed',
              );
              assert.deepEqual(
                [await entries(a), await entries(b)],
                before,
                'a refused step wrote an entry',
              );
            },
          );

          await t.test(
            'the consolidated read eliminates the matched step per direction',
            async () => {
              const rows = await asManager<{
                row_kind: string;
                debit: string;
                credit: string;
              }>(
                'SELECT * FROM platform.ledger_read_consolidated_trial_balance($1::uuid[],$2,$3,$4,$5,$6)',
                [
                  [a, b],
                  'CAD',
                  '2026-12-01',
                  pin.release,
                  pin.fence,
                  await epoch(),
                ],
              );
              assert.equal(
                rows.filter((r) => r.row_kind === 'difference').length,
                0,
              );
              assert.equal(
                rows.filter((r) => r.row_kind === 'elimination').length,
                2,
              );
            },
          );

          await t.test(
            'reverse through the confirmed Task on the partner company, once, with its audit row',
            async () => {
              stepId = (
                await pool.query<{ step: string }>(
                  `SELECT transaction_id::text AS step FROM platform.ledger_intercompany_transactions
                   WHERE (tenant_id, environment_id, request_key) = ($1,$2,$3)`,
                  [tenant, environment, stepKey],
                )
              ).rows[0]!.step;
              assert.match(
                await task('bookkeeping_intercompany_reverse', b, {
                  transactionId: stepId,
                  date: '2026-02-09',
                }),
                /ledger\.reversalBeforeOriginal/u,
              );
              const before = [await entries(a), await entries(b)];
              assert.equal(
                await task('bookkeeping_intercompany_reverse', b, {
                  transactionId: stepId,
                  date: '2026-03-01',
                }),
                'succeeded',
              );
              assert.deepEqual(
                [await entries(a), await entries(b)],
                [before[0]! + 1, before[1]! + 1],
              );
              const [row] = await audited(REVERSE);
              assert.ok(row, 'the reversal left no audit row');
              const stored = await pool.query<{ invocation: string }>(
                `SELECT invocation_id::text AS invocation FROM platform.ledger_intercompany_reversals
                 WHERE (tenant_id, environment_id, transaction_id) = ($1,$2,$3)`,
                [tenant, environment, stepId],
              );
              assert.equal(stored.rows[0]?.invocation, row.invocation);
              // A second reversal writes nothing more.
              await task('bookkeeping_intercompany_reverse', b, {
                transactionId: stepId,
                date: '2026-03-02',
              });
              assert.deepEqual(
                [await entries(a), await entries(b)],
                [before[0]! + 1, before[1]! + 1],
                'a step was reversed twice',
              );
            },
          );

          await t.test(
            'the engine permission reaches the owner only: the full role holds no intercompany_post grant',
            async () => {
              const holders = await pool.query<{ role: string }>(
                `SELECT DISTINCT r.role_key AS role FROM platform.current_policy_permission_grants g
                 JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
                 WHERE (g.tenant_id, g.environment_id) = ($1,$2) AND g.revoked_at IS NULL
                   AND g.permission_id IN ('northstar.ledger:permission.intercompany_post',
                     'northstar.app:permission.bookkeeping_intercompany_post',
                     'northstar.app:permission.bookkeeping_intercompany_reverse')`,
                [tenant, environment],
              );
              assert.deepEqual(
                holders.rows.map((r) => r.role),
                ['local-demo-manager'],
                'a role other than the owner holds the intercompany permission',
              );
              const shown = await preview(step);
              // The full role (not the owner) is not granted the permission.
              const buyerPost = await task(
                'bookkeeping_intercompany_post',
                a,
                { ...step, previewDigest: shown.previewDigest },
                { actor: 'buyer' },
              );
              assert.match(
                buyerPost,
                /current policy denied operation/u,
                'the local demo full role posted an intercompany step',
              );
              assert.match(
                await task(
                  'bookkeeping_intercompany_reverse',
                  b,
                  { transactionId: stepId, date: '2026-03-01' },
                  { actor: 'buyer' },
                ),
                /current policy denied operation/u,
                'the local demo full role reversed an intercompany step',
              );
            },
          );
          // ACCOUNTING-WIRING-2: the owner's page path. The post Task's
          // review step shows both companies' lines and fills the preview
          // code from the preview read; a code typed that is not the plan's
          // is refused before confirmation.
          await t.test(
            'the post Task on the company page shows the preview and fills its code',
            async () => {
              const cookie = 'northstar-demo-actor=manager';
              const page = `${app.baseUrl}/?${new URLSearchParams({
                surface: `${NS}surface.legal_entity_detail`,
                record: a,
              }).toString()}`;
              const visit = async (form?: URLSearchParams) => {
                const response = await fetch(page, {
                  redirect: 'manual',
                  headers: {
                    cookie,
                    ...(form && {
                      'content-type': 'application/x-www-form-urlencoded',
                    }),
                  },
                  ...(form && { method: 'POST', body: form.toString() }),
                });
                return { status: response.status, html: await response.text() };
              };
              const formWith = (html: string, marker: string) => {
                const forms = [
                  ...html.matchAll(/<form\b[^>]*>.*?<\/form>/gsu),
                ].filter((m) => m[0].includes(marker));
                assert.equal(
                  forms.length,
                  1,
                  'expected one form with ' + marker,
                );
                return forms[0]![0];
              };
              const decoded = (v: string) =>
                v
                  .replaceAll('&quot;', '"')
                  .replaceAll('&#39;', "'")
                  .replaceAll('&lt;', '<')
                  .replaceAll('&gt;', '>')
                  .replaceAll('&amp;', '&');
              const fieldsOf = (form: string) => {
                const fields = new URLSearchParams();
                for (const input of form.matchAll(/<input\b[^>]*>/gu)) {
                  const name = /\bname="([^"]+)"/u.exec(input[0])?.[1];
                  if (name === undefined) continue;
                  fields.set(
                    decoded(name),
                    decoded(/\bvalue="([^"]*)"/u.exec(input[0])?.[1] ?? ''),
                  );
                }
                return fields;
              };
              const action = `${NS}action.bookkeeping_intercompany_post`;
              const input = (name: string) =>
                `${NS}input.bookkeeping_intercompany_post_${name}`;
              const typedStep = {
                counterparty_code: 'ICGB',
                currency: 'CAD',
                amount: '7.00',
                date: '2026-02-12',
                from_account_code: '1000',
                to_account_code: '6000',
              };
              const prepare = async (code: string) => {
                const opened = await visit();
                assert.equal(
                  opened.status,
                  200,
                  'the company page did not load',
                );
                const task = await visit(
                  fieldsOf(
                    formWith(
                      opened.html,
                      `name="compositionAction" value="${action}"`,
                    ),
                  ),
                );
                assert.equal(task.status, 200, 'the post Task did not open');
                const typed = fieldsOf(formWith(task.html, 'name="taskToken"'));
                for (const [name, value] of Object.entries(typedStep))
                  typed.set(input(name), value);
                typed.set(input('preview_digest'), code);
                typed.set('taskStage', 'prepare');
                return visit(typed);
              };
              // SALES-TAX-T7A: the partner's account is chosen for a tax.
              await supplierTaxes(pool, [tenant, environment, b]);
              const bound = [tenant, environment, b, TAX_A];
              await pool.query(
                `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,qualifier,account_id)
                 SELECT tenant_id,environment_id,company_id,'northstar.ledger:role.tax_payable',$4,account_id FROM platform.ledger_accounts
                  WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,'6000')`,
                bound,
              );
              const taxed = await prepare('');
              await pool.query(
                `DELETE FROM platform.ledger_account_bindings
                  WHERE (tenant_id,environment_id,company_id,qualifier)=($1,$2,$3,$4)`,
                bound,
              );
              assert.match(
                decoded(taxed.html),
                /is the account of a sales tax.*Book it by hand with a journal in each company, and name the tax/u,
              );
              assert.doesNotMatch(taxed.html, /name="preparedId"/u);
              const wrong = await prepare('0'.repeat(64));
              assert.match(
                decoded(wrong.html),
                /The preview code you typed is not the code of this plan/u,
              );
              assert.doesNotMatch(wrong.html, /name="preparedId"/u);
              const before = [await entries(a), await entries(b)];
              const reviewed = await prepare('');
              assert.ok(
                decoded(reviewed.html).includes(
                  'this company account 1910 debit 700, account 1000 credit 700; partner company account 6000 debit 700, account 2510 credit 700',
                ),
                'the post review does not show both companies\u2019 lines',
              );
              const confirm = fieldsOf(
                formWith(reviewed.html, 'name="preparedId"'),
              );
              confirm.set('taskStage', 'confirm');
              const done = await visit(confirm);
              assert.equal(done.status, 200, done.html.slice(0, 400));
              assert.deepEqual(
                [await entries(a), await entries(b)],
                [before[0]! + 1, before[1]! + 1],
                'the reviewed step did not post once in both companies',
              );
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
