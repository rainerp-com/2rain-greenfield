// postgres-suite: postgres-65 (estimate 140 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg, { type PoolClient } from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { RecordInquirySchema } from '../../packages/runtime/src/record-inquiry.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// CLOSE-2: the close readiness checklist (GL-CLOSE-FX design section 6,
// design-read amendment 7; CLOSE-1 review items 7, 12, 14 as ruled). The
// SQL tests attest a grant and call the apply as north_star_runtime in a
// rolled-back transaction, as ledger-close.test.ts does. The posting
// coverage count is ACCT-DOC-COVERAGE's; it is replaced by a fixture that
// answers "nothing missing" for every window, so only the readiness block
// decides here. Checks a test registers are deleted after it.

const NS = 'northstar.app:';
const CLOSE = `${NS}operation.bookkeeping_books_close`;
const REOPEN = `${NS}operation.bookkeeping_books_reopen`;
const ITEM_PUT = `${NS}operation.bookkeeping_close_item_put`;
const CHECKLIST = 'bookkeeping_close_checklist';
const GATE = 'northstar.ledger:capability.ledger_books_close';
const BOOKS = 'northstar.ledger:capability.books';
const CLOSE_GRANT = ['northstar.ledger:permission.books_close', BOOKS] as const;
const PREPARE_GRANT = [
  'northstar.ledger:permission.books_close_prepare',
  BOOKS,
] as const;
const READ = [
  'northstar.ledger:permission.journal_read',
  'northstar.ledger:capability.journal',
] as const;
const CAPABILITY: Record<string, string> = {
  [CLOSE]: GATE,
  [REOPEN]: 'northstar.ledger:capability.ledger_books_reopen',
  [ITEM_PUT]: 'northstar.ledger:capability.ledger_close_item_put',
};
const APPLY: Record<string, string> = {
  [CLOSE]: 'platform.ledger_apply_books_close',
  [REOPEN]: 'platform.ledger_apply_books_reopen',
  [ITEM_PUT]: 'platform.ledger_apply_close_item_put',
};

test(
  'close readiness: declared checks decide the books close, person items are evidence, the checklist reads it all',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'close-readiness',
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const tenantSlug = 'close-readiness';
        const app = await startComposedApplication({
          databaseUrl,
          port: 0,
          tenantSlug,
        });
        const runtime = new pg.Pool({
          ...c,
          user: 'north_star_runtime',
          max: 3,
        });
        const issuer = new pg.Pool({
          ...c,
          user: 'north_star_approval_issuer',
          max: 1,
        });
        const owner = new pg.Pool({ ...c, max: 2 });
        try {
          const world = worldOver(
            app.runtime,
            tenantSlug,
            databaseUrl,
            tenantSlug,
          );
          const { tenant, environment } = (
            await pool.query<{ tenant: string; environment: string }>(
              `SELECT p.tenant_id AS tenant, p.environment_id AS environment
               FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id = p.tenant_id
              WHERE tn.slug = $1`,
              [tenantSlug],
            )
          ).rows[0]!;
          const pointer = async () =>
            (
              await pool.query<{ release: string; fence: string }>(
                'SELECT release_id AS release, fence::text AS fence FROM platform.active_release_pointers WHERE (tenant_id, environment_id) = ($1,$2)',
                [tenant, environment],
              )
            ).rows[0]!;
          const policyVersion = async () =>
            (
              await pool.query<{ version: string }>(
                `SELECT 'northstar.current-policy/' || coalesce((SELECT policy_version::text
                 FROM platform.current_policy_epochs WHERE (tenant_id, environment_id) = ($1,$2)), '0') AS version`,
                [tenant, environment],
              )
            ).rows[0]!.version;
          const master = (
            await pool.query<{ tableName: string; column: string }>(
              `SELECT v->>'physicalTableName' AS "tableName", v#>>'{optimisticRevision,column}' AS column
               FROM platform.active_release_pointers p
               JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
               JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
               JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                 AND blob.artifact_kind = 'projectionChunk'
               CROSS JOIN jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'entities') v
              WHERE (p.tenant_id, p.environment_id) = ($1,$2)
                AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'
                AND v ? 'legalEntityMaster'`,
              [tenant, environment],
            )
          ).rows[0]!;
          const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;
          const revisionOf = async (company: string) =>
            Number(
              (
                await pool.query<{ revision: string }>(
                  `SELECT ${quoted(master.column)}::text AS revision
                   FROM north_star_module.${quoted(master.tableName)}
                  WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
                  [tenant, environment, company],
                )
              ).rows[0]!.revision,
            );
          const policyRole = async (
            grants: readonly (readonly [string, string])[],
          ) => {
            const id = randomUUID();
            await pool.query(
              'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
              [tenant, environment, id, `ready_${id.slice(0, 8)}`],
            );
            for (const [permission, resource] of grants)
              await pool.query(
                'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
                [tenant, environment, id, permission, resource],
              );
            return id;
          };
          /** A member, tenant-wide (company null) or of one company. */
          const member = async (
            grants: readonly (readonly [string, string])[],
            company: string | null = null,
          ) => {
            const principal = randomUUID();
            await pool.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
              [
                tenant,
                environment,
                principal,
                await policyRole(grants),
                company,
              ],
            );
            return principal;
          };
          const closer = await member([CLOSE_GRANT, READ]);
          const preparer = await member([PREPARE_GRANT, READ]);

          const trusted = async <T>(
            work: (client: PoolClient) => Promise<T>,
          ): Promise<T> => {
            const client = await owner.connect();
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
          let codes = 0;
          const company = async (booksStart: string) => {
            const id = randomUUID();
            const made = await world.invoke('legal_entity_create', {
              recordId: id,
              relations: {},
              values: {
                [NS + 'field.legal_entity_name']: `Ready company ${++codes}`,
                [NS + 'field.legal_entity_code']: `READY${codes}`,
                [NS + 'field.legal_entity_is_default']: false,
                [NS + 'field.legal_entity_status']:
                  NS + 'option.legal_entity_status_active',
              },
            });
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            await books(id, booksStart);
            return id;
          };
          const books = (id: string, booksStart: string) =>
            trusted(async (client) => {
              await client.query(
                'SELECT north_star_internal.ledger_provision_company($1)',
                [id],
              );
              await client.query(
                'SELECT north_star_internal.ledger_set_books_start($1,$2)',
                [id, booksStart],
              );
            });

          // Coverage: every window answers "nothing missing" (the count is
          // ACCT-DOC-COVERAGE's; CLOSE-1's tests prove Close's use of it).
          await pool.query(
            `CREATE OR REPLACE FUNCTION platform.ledger_posting_coverage(company uuid, released uuid, pinned_fence bigint,
               epoch text, from_day date, to_day date, seek jsonb, page_size integer)
             RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
               SELECT jsonb_build_object('kind','coverage','meta','{}'::jsonb,'totals','[]'::jsonb,
                 'missing','[]'::jsonb,'rows','[]'::jsonb)
                WHERE platform.ledger_report_access($1, $2, $3, $4) IS TRUE
             $$`,
          );

          // Stand-in checks: their answers come from this table, by key.
          await pool.query(
            'CREATE TABLE public.readiness_fixture (company uuid, key text, answer jsonb, PRIMARY KEY (company, key))',
          );
          await pool.query(
            `CREATE FUNCTION public.readiness_fixture_check(company uuid, released uuid, from_day date, through date, key text)
             RETURNS jsonb LANGUAGE sql STABLE AS $$
               SELECT coalesce((SELECT f.answer FROM public.readiness_fixture f WHERE (f.company, f.key) = ($1, $5)),
                 '{"status":"pass","count":0,"exceptions":[]}'::jsonb) $$`,
          );
          const registered: string[] = [];
          const register = async (
            key: string,
            mode: 'required' | 'acknowledgeable' | 'shown',
            order: number,
          ) => {
            await pool.query(
              `CREATE FUNCTION public.readiness_check_${key}(company uuid, released uuid, from_day date, through date)
               RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT public.readiness_fixture_check($1, $2, $3, $4, '${key}') $$`,
            );
            await pool.query(
              `INSERT INTO platform.readiness_checks (gate_id, check_key, owner_engine, label, order_key, mode, timing, refusal, reader)
               VALUES ($1, $2, 'northstar.test', $3, $4, $5, 'locked', 'test.' || $2 || 'Fails', $6::regprocedure)`,
              [
                GATE,
                key,
                `Test check ${key}`,
                order,
                mode,
                `public.readiness_check_${key}(uuid,uuid,date,date)`,
              ],
            );
            registered.push(key);
          };
          const unregister = async () => {
            for (const key of registered.splice(0)) {
              await pool.query(
                'DELETE FROM platform.readiness_checks WHERE (gate_id, check_key) = ($1, $2)',
                [GATE, key],
              );
              await pool.query(
                `DROP FUNCTION public.readiness_check_${key}(uuid,uuid,date,date)`,
              );
            }
          };
          const answer = (
            id: string,
            key: string,
            value: Record<string, unknown>,
          ) =>
            pool.query(
              `INSERT INTO public.readiness_fixture VALUES ($1,$2,$3)
               ON CONFLICT (company, key) DO UPDATE SET answer = excluded.answer`,
              [id, key, JSON.stringify(value)],
            );
          const failing = (exceptions: unknown[]) => ({
            status: 'fail',
            count: exceptions.length,
            exceptions,
          });

          const as = async <T>(
            who: string,
            work: (client: PoolClient) => Promise<T>,
            via: pg.Pool = runtime,
          ): Promise<T> => {
            const client = await via.connect();
            try {
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
                [tenant, environment, who],
              );
              return await work(client);
            } finally {
              await client.query('ROLLBACK').catch(() => undefined);
              client.release();
            }
          };
          const settled = (pending: Promise<unknown>) =>
            pending.then(
              () => 'admitted',
              (error: unknown) => String((error as Error).message),
            );
          interface Call {
            who: string;
            company: string;
            operation: string;
            args: Record<string, unknown>;
          }
          /** One attested apply in an open transaction of `client`. */
          const applyIn = async (client: PoolClient, call: Call) => {
            const current = await pointer();
            const policy = await policyVersion();
            const key = randomUUID();
            const grant = randomUUID();
            const input = {
              arguments: call.args,
              expectedRevision: await revisionOf(call.company),
              recordId: call.company,
            };
            await issuer.query(
              'SELECT platform.ledger_attest_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
              [
                grant,
                CAPABILITY[call.operation],
                tenant,
                environment,
                call.who,
                call.who,
                current.release,
                current.fence,
                call.operation,
                key,
                JSON.stringify(input),
                'UI',
              ],
            );
            return settled(
              client.query(
                `SELECT ${APPLY[call.operation]}($1,$2,$3,$4,$5,$6,$7,$8)`,
                [
                  grant,
                  current.release,
                  current.fence,
                  call.operation,
                  key,
                  'UI',
                  policy,
                  JSON.stringify(input),
                ],
              ),
            );
          };
          /** One attested apply, rolled back: 'admitted' or the refusal. */
          const tryApply = (call: Call) =>
            as(call.who, async (client) => {
              await client.query('BEGIN');
              return applyIn(client, call);
            });
          /**
           * One attested apply inside the caller's open transaction, as
           * `who`, behind a savepoint: a refusal undoes only itself.
           */
          const step = async (client: PoolClient, call: Call) => {
            await client.query(
              "SELECT set_config('north_star.principal_id',$1,false)",
              [call.who],
            );
            await client.query('SAVEPOINT step');
            const outcome = await applyIn(client, call);
            await client.query(
              outcome === 'admitted'
                ? 'RELEASE SAVEPOINT step'
                : 'ROLLBACK TO SAVEPOINT step',
            );
            return outcome;
          };
          /** The close review read inside the caller's transaction. */
          const reviewIn = async (
            client: PoolClient,
            id: string,
            through: string,
          ) => {
            const current = await pointer();
            return (
              await client.query<{ review: Record<string, unknown> | null }>(
                'SELECT platform.ledger_close_review($1,$2,$3,$4,$5) AS review',
                [
                  id,
                  current.release,
                  current.fence,
                  await policyVersion(),
                  through,
                ],
              )
            ).rows[0]!.review;
          };
          const close = (
            id: string,
            args: Record<string, unknown>,
            who = closer,
          ) => tryApply({ who, company: id, operation: CLOSE, args });
          const review = async (who: string, id: string, through: string) => {
            const current = await pointer();
            const policy = await policyVersion();
            return as(
              who,
              async (client) =>
                (
                  await client.query<{
                    review: Record<string, unknown> | null;
                  }>(
                    'SELECT platform.ledger_close_review($1,$2,$3,$4,$5) AS review',
                    [id, current.release, current.fence, policy, through],
                  )
                ).rows[0]!.review,
            );
          };

          await t.test(
            'a failing required check refuses by its name, an unread check never passes, and acknowledgeable failures need their exact digest, which the audit row keeps',
            async () => {
              const id = await company('2025-01-01');
              await register('mustPass', 'required', 910);
              await register('mayAccept', 'acknowledgeable', 920);
              await register('onlyShown', 'shown', 930);
              try {
                const args = { date: '2025-01-31', expectedPrior: '' };
                assert.equal(
                  await close(id, args),
                  'admitted',
                  'close refused with every registered check passing',
                );
                await answer(id, 'onlyShown', failing(['x']));
                assert.equal(
                  await close(id, args),
                  'admitted',
                  'a shown check refused close',
                );
                await answer(id, 'mustPass', failing(['a', 'b']));
                const required = await close(id, args);
                assert.match(
                  required,
                  /test\.mustPassFails: 2/u,
                  `close admitted a failing required check: ${required}`,
                );
                await answer(id, 'mustPass', {
                  status: 'pass',
                  count: 0,
                  exceptions: [],
                });
                // An answer off the contract (count and list disagree) is unknown.
                await answer(id, 'mayAccept', {
                  status: 'fail',
                  count: 3,
                  exceptions: ['k1'],
                });
                const unread = await close(id, args);
                assert.match(
                  unread,
                  /readiness\.checkUnknown: mayAccept/u,
                  `close took a check it could not read as passed: ${unread}`,
                );
                await answer(id, 'mayAccept', failing(['k1', 'k2']));
                const unacknowledged = await close(id, args);
                assert.match(
                  unacknowledged,
                  /readiness\.exceptionsChanged: 1 failing, digest [0-9a-f]{64}/u,
                  `close admitted an unacknowledged failing check: ${unacknowledged}`,
                );
                const digest = /digest ([0-9a-f]{64})/u.exec(
                  unacknowledged,
                )![1]!;
                const read = await review(closer, id, '2025-01-31');
                assert.equal(
                  read?.checksDigest,
                  digest,
                  'the close review shows another checks digest than close checks',
                );
                const kept = await as(
                  closer,
                  async (client) => {
                    await client.query('BEGIN');
                    const applied = await applyIn(client, {
                      who: closer,
                      company: id,
                      operation: CLOSE,
                      args: { ...args, acknowledgedChecks: digest },
                    });
                    const row =
                      applied === 'admitted'
                        ? (
                            await client.query<{
                              digest: string;
                              exceptions: unknown;
                            }>(
                              `SELECT checks_digest AS digest, check_exceptions AS exceptions FROM platform.boundary_lock_events
                                WHERE (tenant_id,environment_id,scope_id,transaction_id)=($1,$2,$3,pg_current_xact_id())`,
                              [tenant, environment, id],
                            )
                          ).rows[0]
                        : undefined;
                    return { applied, row };
                  },
                  owner,
                );
                assert.equal(
                  kept.applied,
                  'admitted',
                  `the acknowledged check exceptions did not close: ${kept.applied}`,
                );
                assert.deepEqual(
                  kept.row,
                  {
                    digest,
                    exceptions: [
                      { key: 'mayAccept', exceptions: ['k1', 'k2'] },
                    ],
                  },
                  'the close did not keep the acknowledged check exceptions on its audit row',
                );
                await answer(id, 'mayAccept', failing(['k1', 'k2', 'k3']));
                assert.match(
                  await close(id, { ...args, acknowledgedChecks: digest }),
                  /readiness\.exceptionsChanged: 1 failing/u,
                  'close admitted a digest of another exception set',
                );
              } finally {
                await unregister();
              }
            },
          );

          await t.test(
            'a ticked person item never waives a declared check',
            async () => {
              const id = await company('2025-01-01');
              await register('mustPassToo', 'required', 940);
              try {
                await answer(id, 'mustPassToo', failing(['z']));
                const outcome = await as(preparer, async (client) => {
                  await client.query('BEGIN');
                  const put = await step(client, {
                    who: preparer,
                    company: id,
                    operation: ITEM_PUT,
                    args: {
                      through: '2025-01-31',
                      label: 'Bank reconciled',
                      done: 'yes',
                      note: 'All accounts',
                    },
                  });
                  const closed = await step(client, {
                    who: closer,
                    company: id,
                    operation: CLOSE,
                    args: { date: '2025-01-31', expectedPrior: '' },
                  });
                  return { put, closed };
                });
                assert.equal(outcome.put, 'admitted', outcome.put);
                assert.match(
                  outcome.closed,
                  /test\.mustPassTooFails: 1/u,
                  `a ticked person item let close past a failing check: ${outcome.closed}`,
                );
              } finally {
                await unregister();
              }
            },
          );

          await t.test(
            'close checklist items are versioned per period under their own permission and company, and append-only',
            async () => {
              const id = await company('2025-01-01');
              const other = await company('2025-01-01');
              const first = {
                through: '2025-02-28',
                label: 'Supplier statements reviewed',
              };
              const put = (
                who: string,
                args: Record<string, unknown>,
                target = id,
              ) =>
                tryApply({ who, company: target, operation: ITEM_PUT, args });
              // Close alone does not grant preparing the checklist.
              assert.match(
                await put(closer, first),
                /ledger\.unavailable/u,
                'a closer without the prepare permission put an item',
              );
              const scoped = await member([PREPARE_GRANT, READ], id);
              assert.match(
                await put(scoped, first, other),
                /ledger\.unavailable/u,
                'a preparer of one company put an item on another company',
              );
              type Item = {
                item: string;
                version: number;
                label: string;
                done: boolean;
                note: string | null;
                principal: string;
              };
              const flow = await as(
                scoped,
                async (client) => {
                  await client.query('BEGIN');
                  const call = (args: Record<string, unknown>) =>
                    step(client, {
                      who: scoped,
                      company: id,
                      operation: ITEM_PUT,
                      args,
                    });
                  const items = async (through = '2025-02-28') =>
                    (await reviewIn(client, id, through))?.items as Item[];
                  const made = await call(first);
                  const [v1] = await items();
                  const tick = {
                    ...first,
                    item: v1?.item,
                    expectedVersion: '1',
                    done: 'yes',
                    note: 'Two statements differ; see the payables check',
                  };
                  const ticked = await call(tick);
                  const stale = await call(tick);
                  const moved = await call({
                    ...tick,
                    expectedVersion: '2',
                    through: '2025-03-31',
                  });
                  const [v2] = await items();
                  const elsewhere = await items('2025-03-31');
                  const kept = (
                    await client.query<{ version: number }>(
                      'SELECT version FROM platform.readiness_item_versions WHERE item_id = $1 ORDER BY version',
                      [v1?.item],
                    )
                  ).rows.map((row) => row.version);
                  await client.query('SAVEPOINT tamper');
                  const tampered = await settled(
                    client.query(
                      "UPDATE platform.readiness_item_versions SET label = 'x' WHERE item_id = $1",
                      [v1?.item],
                    ),
                  );
                  return {
                    made,
                    v1,
                    ticked,
                    stale,
                    moved,
                    v2,
                    elsewhere,
                    kept,
                    tampered,
                  };
                },
                owner,
              );
              assert.equal(flow.made, 'admitted', flow.made);
              assert.deepEqual(
                [
                  flow.v1?.version,
                  flow.v1?.label,
                  flow.v1?.done,
                  flow.v1?.principal,
                ],
                [1, 'Supplier statements reviewed', false, scoped],
              );
              assert.equal(flow.ticked, 'admitted', flow.ticked);
              assert.match(
                flow.stale,
                /readiness\.itemChanged/u,
                'a stale item version was accepted',
              );
              assert.match(
                flow.moved,
                /readiness\.itemMoved/u,
                'an item moved to another period',
              );
              assert.deepEqual(
                [flow.v2?.version, flow.v2?.done, flow.v2?.note],
                [2, true, 'Two statements differ; see the payables check'],
              );
              assert.deepEqual(
                flow.elsewhere,
                [],
                'an item of one period showed in another',
              );
              assert.deepEqual(
                flow.kept,
                [1, 2],
                'an item change did not keep its earlier version',
              );
              assert.match(
                flow.tampered,
                /readiness\.appendOnly/u,
                `a checklist item version was changed in place: ${flow.tampered}`,
              );
            },
          );

          await t.test(
            'held stock postings dated on or before the close date refuse until acknowledged; none while the stock tables are absent',
            async () => {
              const id = await company('2025-01-01');
              const args = { date: '2025-01-31', expectedPrior: '' };
              assert.equal(
                await close(id, args),
                'admitted',
                'close refused with no stock release table',
              );
              // INV-BOOKS-RECEIVE's tables, by the names and columns the
              // check reads; the real ones replace them when it is merged.
              await pool.query(
                'ALTER TABLE platform.stock_accounting_outcomes RENAME TO stock_accounting_outcomes_base',
              );
              await pool.query(
                'ALTER TABLE platform.inventory_movement_facts RENAME TO inventory_movement_facts_base',
              );
              try {
                await pool.query(
                  `CREATE TABLE platform.stock_accounting_outcomes (tenant_id uuid, environment_id uuid, company_id uuid,
                   transaction_id uuid, disposition text)`,
                );
                await pool.query(
                  `CREATE TABLE platform.inventory_movement_facts (tenant_id uuid, environment_id uuid, company_id uuid,
                   transaction_id uuid, business_day date)`,
                );
                await pool.query(
                  `CREATE TABLE platform.stock_accounting_releases (tenant_id uuid, environment_id uuid, company_id uuid,
                   transaction_id uuid)`,
                );
                const held = randomUUID(),
                  released = randomUUID(),
                  later = randomUUID(),
                  posted = randomUUID(),
                  elsewhere = randomUUID();
                const other = await company('2025-01-01');
                for (const [tx, disposition, day, at] of [
                  [held, 'held', '2025-01-20', id],
                  [released, 'held', '2025-01-21', id],
                  [later, 'held', '2025-02-03', id],
                  [posted, 'posted', '2025-01-22', id],
                  [elsewhere, 'held', '2025-01-23', other],
                ] as const) {
                  await pool.query(
                    'INSERT INTO platform.stock_accounting_outcomes VALUES ($1,$2,$3,$4,$5)',
                    [tenant, environment, at, tx, disposition],
                  );
                  await pool.query(
                    'INSERT INTO platform.inventory_movement_facts VALUES ($1,$2,$3,$4,$5)',
                    [tenant, environment, at, tx, day],
                  );
                }
                await pool.query(
                  'INSERT INTO platform.stock_accounting_releases VALUES ($1,$2,$3,$4)',
                  [tenant, environment, id, released],
                );
                const refused = await close(id, args);
                assert.match(
                  refused,
                  /readiness\.exceptionsChanged: 1 failing, digest [0-9a-f]{64}/u,
                  `close admitted a held stock posting dated in the closed month: ${refused}`,
                );
                const read = await review(closer, id, '2025-01-31');
                const heldCheck = (
                  read?.checks as { key: string; exceptions: unknown[] }[]
                ).find((check) => check.key === 'heldPostings');
                assert.deepEqual(
                  heldCheck?.exceptions,
                  [held],
                  'the held check listed other than the one unreleased receipt dated in the period',
                );
                assert.equal(
                  await close(id, {
                    ...args,
                    acknowledgedChecks: String(read?.checksDigest),
                  }),
                  'admitted',
                );
                // A held posting a writer commits while close waits on the
                // books lock is found: the check runs after the lock.
                const waiting = await company('2025-01-01');
                const writer = await owner.connect();
                try {
                  await writer.query('BEGIN');
                  await writer.query(
                    'SELECT FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) FOR SHARE',
                    [tenant, environment, waiting],
                  );
                  const tx = randomUUID();
                  await writer.query(
                    "INSERT INTO platform.stock_accounting_outcomes VALUES ($1,$2,$3,$4,'held')",
                    [tenant, environment, waiting, tx],
                  );
                  await writer.query(
                    "INSERT INTO platform.inventory_movement_facts VALUES ($1,$2,$3,$4,'2025-01-10')",
                    [tenant, environment, waiting, tx],
                  );
                  const raced = await as(closer, async (client) => {
                    await client.query('BEGIN');
                    const pid = (
                      await client.query<{ pid: number }>(
                        'SELECT pg_backend_pid() AS pid',
                      )
                    ).rows[0]!.pid;
                    const pending = applyIn(client, {
                      who: closer,
                      company: waiting,
                      operation: CLOSE,
                      args,
                    });
                    let waited = false;
                    for (let attempt = 0; attempt < 400 && !waited; attempt++) {
                      waited = (
                        await pool.query<{ waiting: boolean }>(
                          'SELECT cardinality(pg_blocking_pids($1)) > 0 AS waiting',
                          [pid],
                        )
                      ).rows[0]!.waiting;
                      if (!waited)
                        await new Promise((resolve) => setTimeout(resolve, 25));
                    }
                    await writer.query('COMMIT');
                    const result = await pending;
                    return waited ? result : `never waited: ${result}`;
                  });
                  assert.match(
                    raced,
                    /readiness\.exceptionsChanged: 1 failing/u,
                    `close admitted a held posting committed while it waited: ${raced}`,
                  );
                } finally {
                  await writer.query('ROLLBACK').catch(() => undefined);
                  writer.release();
                }
                // Present but not readable as named: close fails, never "none".
                await pool.query(
                  'ALTER TABLE platform.inventory_movement_facts RENAME COLUMN business_day TO day',
                );
                assert.match(
                  await close(id, args),
                  /business_day/u,
                  'a stock table close cannot read was taken as no held posting',
                );
              } finally {
                await pool.query(
                  'DROP TABLE IF EXISTS platform.stock_accounting_releases, platform.stock_accounting_outcomes, platform.inventory_movement_facts',
                );
                await pool.query(
                  'ALTER TABLE platform.stock_accounting_outcomes_base RENAME TO stock_accounting_outcomes',
                );
                await pool.query(
                  'ALTER TABLE platform.inventory_movement_facts_base RENAME TO inventory_movement_facts',
                );
              }
            },
          );

          // Through the product: the gateway with the install's grants, on
          // the default company, and the checklist inquiry a person (or the
          // assistant, under the same grant) reads.
          const local = { headers: { authorization: 'local' } };
          await books(COMPANY, '2026-01-01');
          const viaGateway = async (
            operationId: string,
            args: Record<string, string>,
          ) => {
            const input = {
              arguments: args,
              expectedRevision: await revisionOf(COMPANY),
              recordId: COMPANY,
            };
            return app.runtime.entry
              .run(local, (view) =>
                app.runtime.operationGateway.invoke(
                  view,
                  {
                    confirmationGrant:
                      app.runtime.operationMediation.issueConfirmationGrant(
                        view,
                        operationId,
                        input,
                      ),
                    idempotencyKey: randomUUID(),
                    input,
                    operationId,
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  },
                  app.runtime.operationMediation.issueInvocation(view, 'UI'),
                ),
              )
              .then(
                (result) =>
                  result.outcome === 'succeeded'
                    ? 'succeeded'
                    : `${result.outcome} ${String(result.unsupportedReason)}`,
                (error: unknown) => String((error as Error).message),
              );
          };
          const checklist = (inquiry: Record<string, string>) =>
            app.runtime.entry.run(local, async (view) => {
              const result = await app.runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${NS}query.${CHECKLIST}`,
                arguments: {
                  recordId: COMPANY,
                  [`${NS}parameter.${CHECKLIST}_legal_entity_scope`]: COMPANY,
                  inquiry,
                },
              });
              assert.equal(result.outcome, 'exact', JSON.stringify(result));
              return RecordInquirySchema.parse(
                result.records[0]!.values[`${NS}metric.${CHECKLIST}`],
              );
            });
          const table = (
            shown: Awaited<ReturnType<typeof checklist>>,
            label: string,
          ) => shown.tables.find((entry) => entry.label.startsWith(label))!;

          await t.test(
            'through the gateway a person reads the checklist, acknowledges what it lists, closes, reopens with a reason and reads it back',
            async () => {
              await register('gatewayAccept', 'acknowledgeable', 950);
              try {
                await answer(COMPANY, 'gatewayAccept', failing(['g1']));
                const first = await checklist({ asOf: '2026-01-31' });
                assert.equal(first.title, 'Close checklist');
                assert.deepEqual(
                  table(first, 'Checks').rows.map((row) => row.cells[1]),
                  [
                    'Passed',
                    'Passed',
                    'Passed',
                    'Passed',
                    'Passed',
                    'Passed',
                    '1 found: blocks unless acknowledged',
                    table(first, 'Checks').rows.at(-1)!.cells[1]!,
                  ],
                  'the checklist does not show each check and its state',
                );
                const prepared = table(first, 'Prepared for you');
                assert.ok(
                  prepared.rows.some(
                    (row) =>
                      row.cells[0] === 'Blocks unless acknowledged' &&
                      row.cells[1] === 'Test check gatewayAccept: 1 found',
                  ),
                  'prepare close did not gather the failing check',
                );
                const ready = prepared.rows.find(
                  (row) => row.cells[0] === 'Ready to close',
                );
                assert.ok(ready, 'prepare close proposed no close inputs');
                const digest =
                  /Acknowledged check exceptions: ([0-9a-f]{64})/u.exec(
                    ready.cells[2]!,
                  )?.[1];
                assert.ok(
                  first.notes.includes('Checks digest ' + digest),
                  'the checklist does not show the checks digest it proposes',
                );
                assert.deepEqual(
                  table(first, 'Awaiting your accountant').rows.map(
                    (row) => row.cells[0],
                  ),
                  ['D2 (tax)', 'D4'],
                );
                const refused = await viaGateway(CLOSE, {
                  date: '2026-01-31',
                  expectedPrior: '',
                  span: 'period',
                  acknowledged: '',
                  acknowledgedChecks: '',
                });
                assert.notEqual(
                  refused,
                  'succeeded',
                  'the gateway closed with an unacknowledged failing check',
                );
                const closed = await viaGateway(CLOSE, {
                  date: '2026-01-31',
                  expectedPrior: '',
                  span: 'period',
                  acknowledged: '',
                  acknowledgedChecks: digest!,
                });
                assert.equal(closed, 'succeeded', closed);
                const reopened = await viaGateway(REOPEN, {
                  date: '2026-01-15',
                  expectedPrior: '2026-01-31',
                  reason: 'Late supplier bill for January',
                });
                assert.equal(reopened, 'succeeded', reopened);
                const item = await viaGateway(ITEM_PUT, {
                  through: '2026-01-31',
                  label: 'Bank reconciled',
                  done: 'yes',
                  note: '',
                  item: '',
                  expectedVersion: '',
                  withdrawn: '',
                });
                assert.equal(item, 'succeeded', item);
                const after = await checklist({ asOf: '2026-01-31' });
                assert.deepEqual(
                  table(after, 'Books closed through: history').rows.map(
                    (row) => [
                      row.cells[1],
                      row.cells[2],
                      row.cells[3],
                      row.cells[4],
                      row.cells[6],
                    ],
                  ),
                  [
                    [
                      'Reopen',
                      '2026-01-31',
                      '2026-01-15',
                      'Late supplier bill for January',
                      '0',
                    ],
                    ['Close', 'never closed', '2026-01-31', '—', '1'],
                  ],
                  'the checklist does not read back the audit rows with the reopen reason',
                );
                assert.deepEqual(
                  table(after, 'Your checklist').rows.map((row) =>
                    row.cells.slice(0, 2),
                  ),
                  [['Bank reconciled', 'yes']],
                );
                assert.ok(
                  after.notes.includes('Books closed through 2026-01-15'),
                );
              } finally {
                await unregister();
              }
            },
          );

          await t.test(
            'the assistant prepares but never closes: close, reopen and checklist items need a person',
            async () => {
              const operations = await trusted(
                async (client) =>
                  (
                    await client.query<{ id: string; confirmation: string }>(
                      `SELECT o->>'operationId' AS id, o->>'confirmation' AS confirmation
                       FROM jsonb_array_elements(north_star_internal.ledger_release_projection(
                         (SELECT release_id FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)),
                         'northstar.compiler:projection-family.operation-catalog')->'operations') o
                      WHERE o->>'operationId' = ANY($3)
                      ORDER BY 1`,
                      [tenant, environment, [CLOSE, REOPEN, ITEM_PUT]],
                    )
                  ).rows,
              );
              assert.deepEqual(
                operations,
                [CLOSE, REOPEN, ITEM_PUT].toSorted().map((id) => ({
                  id,
                  confirmation: 'humanRequired',
                })),
                'a close operation can run without a person confirming it',
              );
            },
          );
        } finally {
          await app.close();
          await runtime.end();
          await issuer.end();
          await owner.end();
        }
      },
    );
  },
);
