// postgres-suite: postgres-64 (estimate 120 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg, { type PoolClient } from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// CLOSE-1: close and reopen the books (GL-CLOSE-FX design section 6, design
// read amendments 4-6, ACCOUNTING-STATUS amendments 5, 9, 10). The SQL tests
// attest a grant as the approval issuer and call the apply as
// north_star_runtime in a transaction that is rolled back, so each refusal
// dies alone in SQL. The gateway test commits a close and a reopen on the
// default company through the product's own grants.
//
// The posting coverage count is ACCT-DOC-COVERAGE's
// platform.ledger_posting_coverage; this branch does not build it. Close calls
// it by name. The tests replace it with a fixture of the same signature that
// keeps its access rule (ledger_report_access) and answers only for the exact
// window it is asked, so the tests observe both which window Close asks and
// what it does with each answer. One test drops it: Close then refuses.

const NS = 'northstar.app:';
const CLOSE = `${NS}operation.bookkeeping_books_close`;
const REOPEN = `${NS}operation.bookkeeping_books_reopen`;
const CLOSE_CAPABILITY = 'northstar.ledger:capability.ledger_books_close';
const REOPEN_CAPABILITY = 'northstar.ledger:capability.ledger_books_reopen';
const BOOKS = 'northstar.ledger:capability.books';
const CLOSE_GRANT = ['northstar.ledger:permission.books_close', BOOKS] as const;
const REOPEN_GRANT = [
  'northstar.ledger:permission.books_reopen',
  BOOKS,
] as const;
const READ = [
  'northstar.ledger:permission.journal_read',
  'northstar.ledger:capability.journal',
] as const;
const COVERAGE_SIGNATURE =
  'platform.ledger_posting_coverage(uuid,uuid,bigint,text,date,date,jsonb,integer)';

test(
  'ledger close: close and reopen the books, checked under the lock and audited per move',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'ledger-close',
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const tenantSlug = 'ledger-close';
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
              [tenant, environment, id, `close_${id.slice(0, 8)}`],
            );
            for (const [permission, resource] of grants)
              await pool.query(
                'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
                [tenant, environment, id, permission, resource],
              );
            return id;
          };
          const principalWith = async (
            grants: readonly (readonly [string, string])[],
          ) => {
            const principal = randomUUID();
            await pool.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
              [tenant, environment, principal, await policyRole(grants)],
            );
            return principal;
          };
          const closer = await principalWith([CLOSE_GRANT, READ]);
          const closeOnly = await principalWith([CLOSE_GRANT]);
          const reopener = await principalWith([REOPEN_GRANT, READ]);

          // A trusted owner session: fixtures that the ledger's own functions
          // would refuse to a caller (books start rows, a closed date).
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
          const company = async (booksStart: string | null) => {
            const id = randomUUID();
            const made = await world.invoke('legal_entity_create', {
              recordId: id,
              relations: {},
              values: {
                [NS + 'field.legal_entity_name']: `Close company ${++codes}`,
                [NS + 'field.legal_entity_code']: `CLOSE${codes}`,
                [NS + 'field.legal_entity_is_default']: false,
                [NS + 'field.legal_entity_status']:
                  NS + 'option.legal_entity_status_active',
              },
            });
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            await books(id, booksStart);
            return id;
          };
          const books = (id: string, booksStart: string | null) =>
            trusted(async (client) => {
              await client.query(
                'SELECT north_star_internal.ledger_provision_company($1)',
                [id],
              );
              if (booksStart)
                await client.query(
                  'SELECT north_star_internal.ledger_set_books_start($1,$2)',
                  [id, booksStart],
                );
            });
          /** A committed closed date, as a Close would leave it: event, then setter. */
          const closedFixture = (id: string, day: string) =>
            trusted(async (client) => {
              await client.query('BEGIN');
              await client.query(
                `INSERT INTO platform.boundary_lock_events (tenant_id,environment_id,owner_engine,boundary,scope_id,
                 event_number,action,span,prior_through,new_through,snapshot_counter,exception_count,principal_id,invocation_id)
               SELECT $1,$2,'northstar.ledger','closedThrough',$3,
                 (SELECT coalesce(max(event_number),0)+1 FROM platform.boundary_lock_events WHERE scope_id=$3),
                 'close','period',c.closed_through,$4,0,0,gen_random_uuid(),gen_random_uuid()
               FROM platform.ledger_companies c WHERE (c.tenant_id,c.environment_id,c.company_id)=($1,$2,$3)`,
                [tenant, environment, id, day],
              );
              await client.query(
                'SELECT north_star_internal.ledger_set_closed_through($1,$2)',
                [id, day],
              );
              await client.query('COMMIT');
            });
          const closedThrough = async (id: string) =>
            (
              await pool.query<{ day: string | null }>(
                "SELECT to_char(closed_through,'YYYY-MM-DD') AS day FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)",
                [tenant, environment, id],
              )
            ).rows[0]?.day ?? null;

          // The coverage fixture: the count's signature and access rule, one
          // answer per (company, window); any other window is unknown (null).
          await pool.query(
            `CREATE TABLE public.close_coverage_fixture (company uuid, from_day date, to_day date, answer jsonb,
             PRIMARY KEY (company, from_day, to_day))`,
          );
          const installCoverage = () =>
            pool.query(
              `CREATE OR REPLACE FUNCTION platform.ledger_posting_coverage(company uuid, released uuid, pinned_fence bigint,
               epoch text, from_day date, to_day date, seek jsonb, page_size integer)
             RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
               SELECT f.answer FROM public.close_coverage_fixture f
                WHERE platform.ledger_report_access($1, $2, $3, $4) IS TRUE
                  AND (f.company, f.from_day, f.to_day) = ($1, $5, $6)
                  AND $8 = 50 AND $7 IS NULL
             $$`,
            );
          await installCoverage();
          const seek = (day: string) => [
            'CAD',
            day,
            `${NS}entity.x`,
            randomUUID(),
          ];
          const answer = (missing: (readonly unknown[])[]) => ({
            kind: 'coverage',
            meta: {},
            totals: [],
            missing: missing.length
              ? [{ currency_code: 'CAD', count: missing.length }]
              : [],
            rows: missing.slice(0, 51).map((key) => ({
              currency_code: 'CAD',
              reason: 'noDisposition',
              withheld: true,
              seek: key,
            })),
          });
          const coverage = (
            id: string,
            from: string,
            to: string,
            missing: (readonly unknown[])[] = [],
            client: Pick<PoolClient, 'query'> = pool,
          ) =>
            client.query(
              `INSERT INTO public.close_coverage_fixture VALUES ($1,$2,$3,$4)
               ON CONFLICT (company, from_day, to_day) DO UPDATE SET answer = excluded.answer`,
              [id, from, to, JSON.stringify(answer(missing))],
            );

          interface Call {
            who: string;
            company: string;
            operation?: string;
            capability?: string;
            args: Record<string, unknown>;
          }
          const as = async <T>(
            who: string,
            work: (client: PoolClient) => Promise<T>,
            // The owner reads the audit rows of the uncommitted move; the
            // runtime role cannot read the table at all.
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
          /**
           * One attested apply in an open transaction of `client` (left open:
           * the caller reads inside it, then it rolls back).
           */
          const applyIn = async (client: PoolClient, call: Call) => {
            const reopen = call.operation === REOPEN;
            const operation = call.operation ?? CLOSE;
            const capability =
              call.capability ??
              (reopen ? REOPEN_CAPABILITY : CLOSE_CAPABILITY);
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
                capability,
                tenant,
                environment,
                call.who,
                call.who,
                current.release,
                current.fence,
                operation,
                key,
                JSON.stringify(input),
                'UI',
              ],
            );
            return settled(
              client.query(
                `SELECT platform.${reopen ? 'ledger_apply_books_reopen' : 'ledger_apply_books_close'}($1,$2,$3,$4,$5,$6,$7,$8)`,
                [
                  grant,
                  current.release,
                  current.fence,
                  operation,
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
          const events = (client: Pick<PoolClient, 'query'>, id: string) =>
            client
              .query<{
                action: string;
                span: string;
                prior: string | null;
                through: string;
                reason: string | null;
                count: number;
                digest: string | null;
                principal: string;
              }>(
                `SELECT action, span, to_char(prior_through,'YYYY-MM-DD') AS prior, to_char(new_through,'YYYY-MM-DD') AS through,
                      reason, exception_count AS count, exceptions_digest AS digest, principal_id::text AS principal
                 FROM platform.boundary_lock_events
                WHERE (tenant_id,environment_id,owner_engine,boundary,scope_id)=($1,$2,'northstar.ledger','closedThrough',$3)
                ORDER BY event_number`,
                [tenant, environment, id],
              )
              .then((result) => result.rows);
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

          // Company B: books from 2025-01-01, never closed.
          const b = await company('2025-01-01');
          const close = (args: Record<string, unknown>, who = closer, id = b) =>
            tryApply({ who, company: id, args });

          await t.test(
            'close moves the books forward with exactly one audit row of its move',
            async () => {
              await coverage(b, '2025-01-01', '2025-01-31');
              const outcome = await as(
                closer,
                async (client) => {
                  await client.query('BEGIN');
                  const applied = await applyIn(client, {
                    who: closer,
                    company: b,
                    args: { date: '2025-01-31', expectedPrior: '' },
                  });
                  const rows =
                    applied === 'admitted' ? await events(client, b) : [];
                  return { applied, rows };
                },
                owner,
              );
              assert.equal(
                outcome.applied,
                'admitted',
                `a close was refused: ${outcome.applied}`,
              );
              assert.deepEqual(
                outcome.rows.map(({ principal, ...row }) => ({
                  ...row,
                  principal: principal === closer,
                })),
                [
                  {
                    action: 'close',
                    span: 'period',
                    prior: null,
                    through: '2025-01-31',
                    reason: null,
                    count: 0,
                    digest: null,
                    principal: true,
                  },
                ],
                'a close did not write exactly one audit row of its move',
              );
            },
          );
          await t.test(
            'a third caller of the raw setter cannot move the date unaudited',
            async () => {
              const outcome = await trusted(async (client) => {
                await client.query('BEGIN');
                return settled(
                  client.query(
                    "SELECT north_star_internal.ledger_set_closed_through($1,'2025-03-31')",
                    [b],
                  ),
                );
              });
              assert.match(
                outcome,
                /ledger\.closeUnaudited/u,
                `the raw setter moved the books without an audit row: ${outcome}`,
              );
              assert.equal(await closedThrough(b), null);
            },
          );
          await t.test('the audit rows are append-only', async () => {
            await closedFixture(b, '2025-01-31');
            const outcome = await trusted(async (client) => {
              await client.query('BEGIN');
              return settled(
                client.query(
                  "UPDATE platform.boundary_lock_events SET reason='x' WHERE scope_id=$1",
                  [b],
                ),
              );
            });
            assert.match(outcome, /boundary\.appendOnly/u, outcome);
          });
          // B is now closed through 2025-01-31.
          await t.test(
            'close refuses a date that does not move forward, a stale prior, a future day and a day before books start',
            async () => {
              await coverage(b, '2025-02-01', '2025-02-28');
              // The future day's window answers, so only the calendar refuses it.
              await coverage(b, '2025-02-01', '2099-01-31');
              const cases: [Record<string, unknown>, RegExp][] = [
                [
                  { date: '2025-01-31', expectedPrior: '2025-01-31' },
                  /ledger\.closeNotForward/u,
                ],
                [
                  { date: '2025-01-15', expectedPrior: '2025-01-31' },
                  /ledger\.closeNotForward/u,
                ],
                [
                  { date: '2025-02-28', expectedPrior: '' },
                  /ledger\.closePriorChanged/u,
                ],
                [
                  { date: '2099-01-31', expectedPrior: '2025-01-31' },
                  /ledger\.closeFuture/u,
                ],
              ];
              for (const [args, refusal] of cases) {
                const outcome = await close(args);
                assert.match(
                  outcome,
                  refusal,
                  `close ${JSON.stringify(args)} was not refused by name: ${outcome}`,
                );
              }
              const fresh = await company('2026-01-01');
              await coverage(fresh, '2025-12-30', '2025-12-30');
              assert.match(
                await close(
                  { date: '2025-12-30', expectedPrior: '' },
                  closer,
                  fresh,
                ),
                /ledger\.closeBeforeBooksStart/u,
                'a close before books start was admitted',
              );
              const unstarted = await company(null);
              assert.match(
                await close(
                  { date: '2025-12-30', expectedPrior: '' },
                  closer,
                  unstarted,
                ),
                /ledger\.booksNotStarted/u,
              );
              assert.equal(await closedThrough(b), '2025-01-31');
            },
          );
          await t.test(
            'the close day may be the day before books start',
            async () => {
              const fresh = await company('2026-01-01');
              await coverage(fresh, '2025-12-31', '2025-12-31');
              assert.equal(
                await close(
                  { date: '2025-12-31', expectedPrior: '' },
                  closer,
                  fresh,
                ),
                'admitted',
              );
            },
          );
          await t.test(
            'close counts coverage from the day after the stored date',
            async () => {
              // Only the window from 2025-02-01 answers: a wider or narrower one
              // is unknown and refuses.
              assert.equal(
                await close({
                  date: '2025-02-28',
                  expectedPrior: '2025-01-31',
                }),
                'admitted',
              );
            },
          );
          await t.test(
            'unknown coverage refuses and is never acknowledgeable',
            async () => {
              await pool.query(
                'DELETE FROM public.close_coverage_fixture WHERE company=$1 AND to_day=$2',
                [b, '2025-03-31'],
              );
              const unanswered = await close({
                date: '2025-03-31',
                expectedPrior: '2025-01-31',
              });
              assert.match(
                unanswered,
                /ledger\.closeCoverageUnknown/u,
                `a close the count did not answer was admitted: ${unanswered}`,
              );
              await pool.query(`DROP FUNCTION ${COVERAGE_SIGNATURE}`);
              try {
                await coverage(b, '2025-02-01', '2025-02-28');
                const missing = await close({
                  date: '2025-02-28',
                  expectedPrior: '2025-01-31',
                  acknowledged: 'a'.repeat(64),
                });
                assert.match(
                  missing,
                  /ledger\.closeCoverageUnknown/u,
                  `a close without a coverage count was admitted: ${missing}`,
                );
              } finally {
                await installCoverage();
              }
              // The count needs the journal read grant: without it the count
              // answers nothing, so close refuses.
              assert.match(
                await close(
                  { date: '2025-02-28', expectedPrior: '2025-01-31' },
                  closeOnly,
                ),
                /ledger\.closeCoverageUnknown/u,
              );
            },
          );
          await t.test(
            'missing documents refuse until the person acknowledges exactly that set',
            async () => {
              const first = [seek('2025-04-03'), seek('2025-04-09')];
              await coverage(b, '2025-02-01', '2025-04-30', first);
              const args = { date: '2025-04-30', expectedPrior: '2025-01-31' };
              const unacknowledged = await close(args);
              assert.match(
                unacknowledged,
                /ledger\.closeExceptionsChanged: 2 missing, digest [0-9a-f]{64}/u,
                `a close with missing documents was admitted unacknowledged: ${unacknowledged}`,
              );
              const digest = /digest ([0-9a-f]{64})/u.exec(unacknowledged)![1]!;
              const read = await review(closer, b, '2025-04-30');
              assert.equal(
                (read?.findings as Record<string, unknown>).digest,
                digest,
                'the close review shows another digest than close checks',
              );
              assert.equal(
                await close({ ...args, acknowledged: digest }),
                'admitted',
                'the acknowledged exception set did not close',
              );
              // One more missing document after the review: a fresh review.
              await coverage(b, '2025-02-01', '2025-04-30', [
                ...first,
                seek('2025-04-20'),
              ]);
              const changed = await close({ ...args, acknowledged: digest });
              assert.match(
                changed,
                /ledger\.closeExceptionsChanged: 3 missing/u,
                `a close acknowledged for another exception set was admitted: ${changed}`,
              );
              // Over fifty cannot be acknowledged one by one.
              await coverage(
                b,
                '2025-02-01',
                '2025-04-30',
                Array.from({ length: 51 }, () => seek('2025-04-21')),
              );
              assert.match(
                await close({ ...args, acknowledged: digest }),
                /ledger\.closeExceptionsTooMany: 51/u,
              );
            },
          );
          await t.test(
            'a document committed while close waits on the books lock is counted',
            async () => {
              await coverage(b, '2025-02-01', '2025-05-31');
              const writer = await owner.connect();
              try {
                await writer.query(
                  "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
                  [tenant, environment],
                );
                // A writer holds lock 3 FOR SHARE, as ledger_write_entry does,
                // and commits a document the count will now find missing.
                await writer.query('BEGIN');
                await writer.query(
                  'SELECT FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) FOR SHARE',
                  [tenant, environment, b],
                );
                await coverage(
                  b,
                  '2025-02-01',
                  '2025-05-31',
                  [seek('2025-05-30')],
                  writer,
                );
                const outcome = await as(closer, async (client) => {
                  await client.query('BEGIN');
                  const pid = (
                    await client.query<{ pid: number }>(
                      'SELECT pg_backend_pid() AS pid',
                    )
                  ).rows[0]!.pid;
                  const pending = applyIn(client, {
                    who: closer,
                    company: b,
                    args: { date: '2025-05-31', expectedPrior: '2025-01-31' },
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
                  outcome,
                  /ledger\.closeExceptionsChanged: 1 missing/u,
                  `close admitted a document committed while it waited: ${outcome}`,
                );
              } finally {
                await writer.query('ROLLBACK').catch(() => undefined);
                writer.release();
              }
            },
          );
          await t.test(
            'a balance projection that differs from its lines refuses close',
            async () => {
              await coverage(b, '2025-02-01', '2025-06-30');
              // A balance row with no lines behind it, committed so the apply sees it.
              await trusted(async (client) => {
                await client.query(
                  "SELECT north_star_internal.ledger_put_account($1,'00000000-0000-4000-8000-00000000c105','1000','northstar.ledger:role.cash','Cash',true)",
                  [b],
                );
                await client.query(
                  `INSERT INTO platform.ledger_balances (tenant_id,environment_id,company_id,account_id,currency_code,
                   accounting_month,debit_total,credit_total,recorded_horizon)
                 VALUES ($1,$2,$3,'00000000-0000-4000-8000-00000000c105','CAD','2025-06-01',100,0,clock_timestamp())`,
                  [tenant, environment, b],
                );
              });
              try {
                const refused = await close({
                  date: '2025-06-30',
                  expectedPrior: '2025-01-31',
                });
                assert.match(
                  refused,
                  /ledger\.closeProjectionMismatch/u,
                  `close admitted a balance projection that differs from its lines: ${refused}`,
                );
              } finally {
                await pool.query(
                  "DELETE FROM platform.ledger_balances WHERE company_id=$1 AND account_id='00000000-0000-4000-8000-00000000c105'",
                  [b],
                );
              }
            },
          );
          await t.test(
            'close year needs a fiscal year end and records span year',
            async () => {
              await coverage(b, '2025-02-01', '2025-11-30');
              await coverage(b, '2025-02-01', '2025-12-31');
              assert.match(
                await close({
                  date: '2025-11-30',
                  expectedPrior: '2025-01-31',
                  span: 'year',
                }),
                /ledger\.closeNotYearEnd/u,
              );
              const outcome = await as(
                closer,
                async (client) => {
                  await client.query('BEGIN');
                  const applied = await applyIn(client, {
                    who: closer,
                    company: b,
                    args: {
                      date: '2025-12-31',
                      expectedPrior: '2025-01-31',
                      span: 'year',
                    },
                  });
                  return {
                    applied,
                    rows: applied === 'admitted' ? await events(client, b) : [],
                  };
                },
                owner,
              );
              assert.equal(
                outcome.applied,
                'admitted',
                `close year was refused: ${outcome.applied}`,
              );
              assert.deepEqual(
                outcome.rows.map((row) => [row.action, row.span, row.through]),
                [
                  ['close', 'period', '2025-01-31'],
                  ['close', 'year', '2025-12-31'],
                ],
              );
            },
          );
          await t.test(
            'reopen moves back only, needs a typed reason and writes its audit row',
            async () => {
              const reopen = (args: Record<string, unknown>, who = reopener) =>
                tryApply({ who, company: b, operation: REOPEN, args });
              assert.match(
                await reopen({
                  date: '2025-01-15',
                  expectedPrior: '2025-01-31',
                  reason: '   ',
                }),
                /ledger\.reopenReasonRequired/u,
                'a reopen without a reason was admitted',
              );
              assert.match(
                await reopen({
                  date: '2025-01-31',
                  expectedPrior: '2025-01-31',
                  reason: 'Late bill',
                }),
                /ledger\.reopenNotBack/u,
              );
              assert.match(
                await reopen({
                  date: '2025-01-15',
                  expectedPrior: '2025-01-30',
                  reason: 'Late bill',
                }),
                /ledger\.closePriorChanged/u,
              );
              const fresh = await company('2026-01-01');
              assert.match(
                await tryApply({
                  who: reopener,
                  company: fresh,
                  operation: REOPEN,
                  args: { date: '2025-12-31', expectedPrior: '', reason: 'x' },
                }),
                /ledger\.reopenNotBack/u,
                'a reopen of books never closed was admitted',
              );
              const outcome = await as(
                reopener,
                async (client) => {
                  await client.query('BEGIN');
                  const applied = await applyIn(client, {
                    who: reopener,
                    company: b,
                    operation: REOPEN,
                    args: {
                      date: '2025-01-15',
                      expectedPrior: '2025-01-31',
                      reason: 'Late supplier bill',
                    },
                  });
                  return {
                    applied,
                    rows: applied === 'admitted' ? await events(client, b) : [],
                  };
                },
                owner,
              );
              assert.equal(
                outcome.applied,
                'admitted',
                `a reopen was refused: ${outcome.applied}`,
              );
              assert.deepEqual(
                outcome.rows.at(-1),
                {
                  action: 'reopen',
                  span: 'period',
                  prior: '2025-01-31',
                  through: '2025-01-15',
                  reason: 'Late supplier bill',
                  count: 0,
                  digest: null,
                  principal: reopener,
                },
                'a reopen did not write its audit row with its reason',
              );
            },
          );
          await t.test('close and reopen are separate grants', async () => {
            assert.match(
              await tryApply({
                who: closer,
                company: b,
                operation: REOPEN,
                args: {
                  date: '2025-01-15',
                  expectedPrior: '2025-01-31',
                  reason: 'Late bill',
                },
              }),
              /ledger\.unavailable/u,
              'a principal granted close reopened the books',
            );
            await coverage(b, '2025-02-01', '2025-02-28');
            assert.match(
              await close(
                { date: '2025-02-28', expectedPrior: '2025-01-31' },
                reopener,
              ),
              /ledger\.unavailable/u,
              'a principal granted reopen closed the books',
            );
          });

          // The gateway, with the grants the product install wrote, on the
          // default company: a close and a reopen commit with their receipts.
          const local = { headers: { authorization: 'local' } };
          await books(COMPANY, '2026-01-01');
          await coverage(COMPANY, '2026-01-01', '2026-01-31');
          const cash = randomUUID(),
            revenue = randomUUID();
          await trusted(async (client) => {
            for (const [account, code, kind] of [
              [cash, '1000', 'cash'],
              [revenue, '4000', 'revenue'],
            ] as const)
              await client.query(
                'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
                [COMPANY, account, code, `northstar.ledger:role.${kind}`, kind],
              );
          });
          /** A manual entry through the one writer, rolled back. */
          const manual = (day: string) =>
            trusted(async (client) => {
              await client.query('BEGIN');
              return settled(
                client.query(
                  'SELECT north_star_internal.ledger_write_entry(gen_random_uuid(),$1,$2,$3,$4,$5,$6,NULL)',
                  [
                    COMPANY,
                    'manual',
                    JSON.stringify({ civil: day }),
                    'CAD',
                    JSON.stringify([
                      { accountId: cash, side: 'D', amount: 500 },
                      { accountId: revenue, side: 'C', amount: 500 },
                    ]),
                    JSON.stringify({
                      operationReceiptId: randomUUID(),
                      entryOrdinal: 1,
                    }),
                  ],
                ),
              );
            });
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
                (error: unknown) =>
                  `${String((error as Error).message)} ${String((error as { code?: unknown }).code)}`,
              );
          };
          await t.test(
            'through the gateway a close and a reopen commit with their change and audit rows, and the writer follows the date',
            async () => {
              const closed = await viaGateway(CLOSE, {
                date: '2026-01-31',
                expectedPrior: '',
                span: 'period',
                acknowledged: '',
              });
              assert.equal(closed, 'succeeded', closed);
              assert.equal(await closedThrough(COMPANY), '2026-01-31');
              assert.match(
                await manual('2026-01-31'),
                /ledger\.closedBooks/u,
                'the writer posted on the day the books were closed through',
              );
              assert.equal(await manual('2026-02-01'), 'admitted');
              const reopened = await viaGateway(REOPEN, {
                date: '2026-01-15',
                expectedPrior: '2026-01-31',
                reason: 'Late supplier bill',
              });
              assert.equal(reopened, 'succeeded', reopened);
              assert.equal(await closedThrough(COMPANY), '2026-01-15');
              assert.equal(
                await manual('2026-01-20'),
                'admitted',
                'the writer refused a day the books were reopened to accept',
              );
              assert.match(await manual('2026-01-15'), /ledger\.closedBooks/u);
              assert.deepEqual(
                (await events(pool, COMPANY)).map((row) => [
                  row.action,
                  row.prior,
                  row.through,
                  row.reason,
                ]),
                [
                  ['close', null, '2026-01-31', null],
                  ['reopen', '2026-01-31', '2026-01-15', 'Late supplier bill'],
                ],
              );
              const changes = (
                await pool.query<{
                  field: string;
                  old: string | null;
                  value: string;
                }>(
                  `SELECT d.changes->0->>'fieldId' AS field, d.changes->0->'oldState'->>'value' AS old,
                        d.changes->0->'newState'->>'value' AS value
                   FROM platform.ledger_approval_grants g
                   JOIN platform.trust_action_invocations i
                     ON (i.tenant_id,i.environment_id,i.invocation_id)=(g.tenant_id,g.environment_id,g.invocation_id)
                   JOIN platform.trust_business_change_documents d
                     ON (d.tenant_id,d.environment_id,d.change_document_id)=(i.tenant_id,i.environment_id,i.change_document_id)
                  WHERE (g.tenant_id,g.environment_id)=($1,$2) AND g.operation_id IN ($3,$4) AND i.outcome='SUCCEEDED'
                  ORDER BY g.consumed_at`,
                  [tenant, environment, CLOSE, REOPEN],
                )
              ).rows;
              assert.deepEqual(changes, [
                {
                  field: 'northstar.ledger.fact.closedThrough',
                  old: null,
                  value: '2026-01-31',
                },
                {
                  field: 'northstar.ledger.fact.closedThrough',
                  old: '2026-01-31',
                  value: '2026-01-15',
                },
              ]);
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
