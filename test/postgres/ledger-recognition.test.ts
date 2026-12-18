// postgres-suite: postgres-commercial
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg, { type PoolClient } from 'pg';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import {
  openItemLineSetDigest,
  straightLineSchedule,
} from '../../packages/canonical-model/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { openItemApplication } from '../helpers/open-item-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// DEFERRED-REVENUE-1: an owner-built invoice whose lines are recognized over
// time. The issue goes through the open-item core as a person confirms it;
// the period run and its reversal are attested as the approval issuer would
// attest a confirmation and applied as north_star_runtime, committed, the
// way the close test drives the ledger's confirmation-class operations.

const NS = 'northstar.app:';
const RUN = `${NS}operation.bookkeeping_recognition_run`;
const REVERSE = `${NS}operation.bookkeeping_recognition_reverse`;
const RUN_CAPABILITY = 'northstar.ledger:capability.ledger_recognition_run';
const REVERSE_CAPABILITY =
  'northstar.ledger:capability.ledger_recognition_reverse';
const RECOGNIZE = [
  'northstar.ledger:permission.recognition_run',
  'northstar.ledger:capability.books',
] as const;
const role = (name: string) => `northstar.ledger:role.${name}`;
const DEFERRED = role('deferred_revenue');
const REVENUE = role('revenue');
const OTHER = role('other_income');

test(
  'deferred revenue: issue defers, a confirmed run recognizes each period once',
  { timeout: 1_800_000 },
  async (t) => {
    await withEphemeralPostgres(
      'ledger-recognition',
      async ({ connection, pool }) => {
        const c = connection;
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const tenantSlug = 'ledger-recognition';
        const app = await createComposedApplicationRuntime({
          capabilityOperationExecutorFactories: [
            INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
          ],
          compiledApplication: openItemApplication({
            posting: true,
            recognition: 'endDate',
          }),
          databaseUrl,
          tenantSlug,
          migrationsDirectory,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          localDemoIdentity: true,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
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
        try {
          const world = worldOver(
            app,
            String(c.database),
            databaseUrl,
            tenantSlug,
          );
          const { tenant, environment } = (
            await pool.query<{ tenant: string; environment: string }>(
              'SELECT p.tenant_id AS tenant,p.environment_id AS environment FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1',
              [tenantSlug],
            )
          ).rows[0]!;
          const scope = [tenant, environment] as const;
          const ok = async (pending: ReturnType<typeof world.invoke>) => {
            const result = await pending.catch((error: unknown) => {
              throw new Error(
                `${(error as Error).message} ${String((error as { subjectId?: string }).subjectId)}`,
              );
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result;
          };
          const pointer = async () =>
            (
              await pool.query<{ release: string; fence: string }>(
                'SELECT release_id AS release, fence::text AS fence FROM platform.active_release_pointers WHERE (tenant_id, environment_id) = ($1,$2)',
                [...scope],
              )
            ).rows[0]!;
          const policyVersion = async () =>
            (
              await pool.query<{ version: string }>(
                `SELECT 'northstar.current-policy/' || coalesce((SELECT policy_version::text
                 FROM platform.current_policy_epochs WHERE (tenant_id, environment_id) = ($1,$2)), '0') AS version`,
                [...scope],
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
              [...scope],
            )
          ).rows[0]!;
          const revisionOf = async (company: string) =>
            Number(
              (
                await pool.query<{ revision: string }>(
                  `SELECT "${master.column}"::text AS revision FROM north_star_module."${master.tableName}"
                  WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
                  [...scope, company],
                )
              ).rows[0]!.revision,
            );
          const principalWith = async (
            grants: readonly (readonly [string, string])[],
          ) => {
            const roleId = randomUUID();
            await pool.query(
              'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
              [...scope, roleId, `revrec_${roleId.slice(0, 8)}`],
            );
            for (const [permission, resource] of grants)
              await pool.query(
                'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
                [...scope, roleId, permission, resource],
              );
            const principal = randomUUID();
            await pool.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)',
              [...scope, principal, roleId],
            );
            return principal;
          };
          // The run is not reachable through a released operation yet (a
          // follow-up packet adds the signed-in page), so the gateway's trust
          // receipt for a consumed grant cannot exist here. That receipt is
          // the gateway's check, not this packet's; only it is set aside.
          await pool.query(
            'ALTER TABLE platform.ledger_approval_grants DISABLE TRIGGER ledger_approval_grants_receipt',
          );
          const accountant = await principalWith([RECOGNIZE]);
          const stranger = await principalWith([]);
          const trusted = async <T>(
            work: (client: PoolClient) => Promise<T>,
          ) => {
            const client = await pool.connect();
            try {
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)",
                [...scope],
              );
              return await work(client);
            } finally {
              await client.query('ROLLBACK').catch(() => undefined);
              client.release();
            }
          };
          let codes = 0;
          /** A live company with books from 2000 and the four accounts. */
          const company = async () => {
            const id = randomUUID();
            await ok(
              world.invoke('legal_entity_create', {
                recordId: id,
                relations: {},
                values: {
                  [`${NS}field.legal_entity_name`]: `Recognition ${++codes}`,
                  [`${NS}field.legal_entity_code`]: `REV${codes}`,
                  [`${NS}field.legal_entity_is_default`]: false,
                  [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
                },
              }),
            );
            await trusted(async (client) => {
              await client.query(
                'SELECT north_star_internal.ledger_provision_company($1)',
                [id],
              );
              await client.query(
                'SELECT north_star_internal.ledger_set_books_start($1,$2)',
                [id, '2000-01-01'],
              );
            });
            for (const [code, kind] of [
              ['1100', 'receivable'],
              ['2200', 'deferred_revenue'],
              ['4000', 'revenue'],
              ['4100', 'other_income'],
            ] as const)
              await pool.query(
                'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
                [...scope, id, code, role(kind)],
              );
            return id;
          };
          const party = randomUUID();
          await ok(
            world.invoke('custom_account_create', {
              recordId: party,
              values: { [`${NS}field.custom_account_name`]: 'Customer' },
              relations: {},
            }),
          );
          const field = (suffix: string) =>
            `${NS}field.custom_fee_note_${suffix}`;
          interface Line {
            amount: string;
            role: string;
            from?: string;
            until?: string;
          }
          /** A drafted fee note; issue() confirms the reviewed plan. */
          const invoice = async (
            owner: string,
            day: string,
            lines: readonly Line[],
          ) => {
            const recordId = randomUUID();
            await ok(
              world.invoke('custom_fee_note_create', {
                recordId,
                legalEntityId: owner,
                values: {
                  [field('name')]: 'Invoice',
                  [field('currency')]: 'CAD',
                  [field('document_date')]: day,
                },
                relations: { [`${NS}relation.custom_fee_note_account`]: party },
              }),
            );
            const ids: { recordId: string; revision: number }[] = [];
            for (const line of lines) {
              const id = randomUUID();
              await ok(
                world.invoke('custom_fee_note_lines_create', {
                  recordId: id,
                  legalEntityId: owner,
                  values: {
                    [field('lines_line_number')]: String(ids.length + 1),
                    [field('lines_amount')]: line.amount,
                    [field('lines_item')]: line.role,
                    ...(line.from && {
                      [field('lines_recognize_from')]: line.from,
                    }),
                    ...(line.until && {
                      [field('lines_recognize_until')]: line.until,
                    }),
                  },
                  relations: {
                    [`${NS}relation.custom_fee_note_lines_parent`]: recordId,
                  },
                }),
              );
              ids.push({ recordId: id, revision: 1 });
            }
            const preview = () =>
              previewPosting(
                pool,
                world,
                'custom_fee_note_action_issue',
                recordId,
                owner,
              ) as Promise<
                Awaited<ReturnType<typeof previewPosting>> & {
                  recognition?: {
                    lines: {
                      lineId: string;
                      amount: string;
                      periods: {
                        index: number;
                        month: string;
                        date: string;
                        amount: string;
                      }[];
                    }[];
                  };
                }
              >;
            return {
              recordId,
              lineIds: ids.map((l) => l.recordId),
              preview,
              issue: async (total: string) =>
                world.invoke(
                  'custom_fee_note_action_issue',
                  {
                    recordId,
                    expectedRevision: 1,
                    arguments: {
                      total,
                      postingDigest: (await preview()).postingDigest,
                      lineSetDigest: openItemLineSetDigest(ids),
                    },
                  },
                  { idempotencyKey: randomUUID() },
                ),
              void: () =>
                world.invoke('custom_fee_note_action_void', {
                  recordId,
                  expectedRevision: 2,
                  arguments: {},
                }),
            };
          };
          const as = async <T>(
            who: string,
            work: (client: PoolClient) => Promise<T>,
          ): Promise<T> => {
            const client = await runtime.connect();
            try {
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false)",
                [...scope, who],
              );
              return await work(client);
            } finally {
              await client.query('ROLLBACK').catch(() => undefined);
              client.release();
            }
          };
          interface Review {
            date: string;
            digest: string;
            closedThrough: string | null;
            earlierOpen: string | null;
            rows: {
              scheduleId: string;
              recordId: string;
              period: number;
              effect: number;
              amount: string;
            }[];
            legs: { roleId: string; side: string; amount: string }[];
          }
          const review = async (who: string, owner: string, day: string) => {
            const current = await pointer();
            return as(
              who,
              async (client) =>
                (
                  await client.query<{ review: Review }>(
                    'SELECT platform.ledger_recognition_review($1,$2,$3,$4,$5) AS review',
                    [owner, current.release, current.fence, 'CAD', day],
                  )
                ).rows[0]!.review,
            );
          };
          /** One attested, committed apply: 'admitted' or the refusal text. */
          const apply = async (
            who: string,
            owner: string,
            reverse: boolean,
            args: Record<string, unknown>,
          ) => {
            const current = await pointer();
            const policy = await policyVersion();
            const key = randomUUID();
            const grant = randomUUID();
            const input = {
              arguments: args,
              expectedRevision: await revisionOf(owner),
              recordId: owner,
            };
            await issuer.query(
              'SELECT platform.ledger_attest_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
              [
                grant,
                reverse ? REVERSE_CAPABILITY : RUN_CAPABILITY,
                ...scope,
                who,
                who,
                current.release,
                current.fence,
                reverse ? REVERSE : RUN,
                key,
                JSON.stringify(input),
                'UI',
              ],
            );
            return as(who, async (client) => {
              await client.query('BEGIN');
              try {
                const result = await client.query<{
                  out: { changes: { new: string }[] };
                }>(
                  `SELECT platform.${reverse ? 'ledger_apply_recognition_reverse' : 'ledger_apply_recognition_run'}($1,$2,$3,$4,$5,$6,$7,$8) AS out`,
                  [
                    grant,
                    current.release,
                    current.fence,
                    reverse ? REVERSE : RUN,
                    key,
                    'UI',
                    policy,
                    JSON.stringify(input),
                  ],
                );
                await client.query('COMMIT');
                return {
                  outcome: 'admitted',
                  run: result.rows[0]!.out.changes[0]!.new,
                };
              } catch (error) {
                await client.query('ROLLBACK');
                return { outcome: (error as Error).message, run: null };
              }
            });
          };
          const run = async (owner: string, day: string) => {
            const reviewed = await review(accountant, owner, day);
            return {
              reviewed,
              ...(await apply(accountant, owner, false, {
                date: day,
                currency: 'CAD',
                digest: reviewed.digest,
              })),
            };
          };
          /** Net credit per role over the company's journal (minor units). */
          const balances = async (owner: string) =>
            Object.fromEntries(
              (
                await pool.query<{ role: string; net: string }>(
                  `SELECT l.role_id AS role, sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END)::text AS net
                   FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) GROUP BY 1`,
                  [...scope, owner],
                )
              ).rows.map((r) => [r.role, r.net]),
            ) as Record<string, string>;
          const schedule = async (recordId: string) =>
            (
              await pool.query<{
                line: string;
                index: number;
                month: string;
                day: string;
                amount: string;
                total: string;
              }>(
                `SELECT line_id::text AS line, period_index AS index, to_char(period_month,'YYYY-MM-DD') AS month,
                   to_char(accounting_date,'YYYY-MM-DD') AS day, amount_minor::text AS amount, line_total_minor::text AS total
                 FROM platform.ledger_recognition_schedule WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
                 ORDER BY line_id, period_index`,
                [...scope, recordId],
              )
            ).rows;

          await t.test(
            'issue defers the dated lines and freezes their exact schedule',
            async () => {
              const owner = await company();
              const doc = await invoice(owner, '2026-01-15', [
                {
                  amount: '100',
                  role: REVENUE,
                  from: '2026-01-01',
                  until: '2026-03-31',
                },
                { amount: '5', role: OTHER },
                {
                  amount: '0.1',
                  role: REVENUE,
                  from: '2026-01-10',
                  until: '2026-03-05',
                },
              ]);
              const plan = await doc.preview();
              assert.equal(plan.recognition?.lines.length, 2);
              await ok(doc.issue('105.1'));
              const issued = await balances(owner);
              assert.deepEqual(
                [issued[DEFERRED], issued[OTHER], issued[REVENUE]],
                ['10010', '500', undefined],
                'the dated lines were not credited to deferred revenue',
              );
              const rows = await schedule(doc.recordId);
              const expected = [
                [doc.lineIds[0]!, 10000n, '2026-01-01'],
                [doc.lineIds[2]!, 10n, '2026-01-10'],
              ]
                .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
                .flatMap(([line, amount, start]) =>
                  straightLineSchedule(
                    amount as bigint,
                    start as string,
                    3,
                    '2026-01-15',
                  ).map((p) => ({
                    line,
                    index: p.index,
                    month: p.month,
                    day: p.date,
                    amount: String(p.amount),
                    total: String(amount),
                  })),
                );
              assert.deepEqual(rows, expected, 'the schedule is not exact');
              assert.deepEqual(
                rows
                  .filter((r) => r.line === doc.lineIds[0])
                  .map((r) => r.amount),
                ['3333', '3334', '3333'],
              );
            },
          );

          await t.test(
            'each period is recognized once, and a second confirmation finds nothing due',
            async () => {
              const owner = await company();
              const doc = await invoice(owner, '2026-01-15', [
                {
                  amount: '100',
                  role: REVENUE,
                  from: '2026-01-01',
                  until: '2026-03-31',
                },
              ]);
              await ok(doc.issue('100'));
              const blocked = await run(owner, '2026-02-28');
              assert.equal(
                blocked.outcome,
                'recognition.earlierPeriodOpen: 2026-01-31',
              );
              const january = await run(owner, '2026-01-31');
              assert.equal(january.outcome, 'admitted');
              assert.deepEqual(
                january.reviewed.legs.map((l) => [l.roleId, l.side, l.amount]),
                [
                  [DEFERRED, 'D', '3333'],
                  [REVENUE, 'C', '3333'],
                ],
              );
              const entry = (
                await pool.query<{
                  kind: string;
                  day: string;
                  through: string;
                }>(
                  `SELECT x.entry_kind AS kind, to_char(x.accounting_date,'YYYY-MM-DD') AS day,
                     to_char(x.recognized_through,'YYYY-MM-DD') AS through
                   FROM platform.ledger_recognition_runs r JOIN platform.ledger_entries x
                     ON (x.tenant_id,x.environment_id,x.entry_id)=(r.tenant_id,r.environment_id,r.entry_id)
                   WHERE (r.tenant_id,r.environment_id,r.run_id)=($1,$2,$3)`,
                  [...scope, january.run],
                )
              ).rows[0]!;
              assert.deepEqual(entry, {
                kind: 'recognition',
                day: '2026-01-31',
                through: '2026-01-31',
              });
              // The same confirmation again: the reviewed set has moved on.
              const again = await apply(accountant, owner, false, {
                date: '2026-01-31',
                currency: 'CAD',
                digest: january.reviewed.digest,
              });
              assert.equal(again.outcome, 'recognition.previewChanged');
              const fresh = await run(owner, '2026-01-31');
              assert.deepEqual(fresh.reviewed.rows, []);
              assert.equal(fresh.outcome, 'recognition.nothingDue');
              assert.equal(
                (await run(owner, '2026-02-28')).outcome,
                'admitted',
              );
              assert.equal(
                (await run(owner, '2026-03-31')).outcome,
                'admitted',
              );
              const after = await balances(owner);
              assert.deepEqual(
                [after[DEFERRED], after[REVENUE]],
                ['0', '10000'],
                'recognized revenue differs from the line',
              );
            },
          );

          await t.test(
            'a line-period stands recognized at most once in storage',
            async () => {
              const owner = await company();
              const doc = await invoice(owner, '2026-01-15', [
                {
                  amount: '30',
                  role: REVENUE,
                  from: '2026-01-01',
                  until: '2026-01-31',
                },
              ]);
              await ok(doc.issue('30'));
              const first = await run(owner, '2026-01-31');
              assert.equal(first.outcome, 'admitted');
              // A second run row (on another entry of the same company, so
              // only the row order can refuse it) recognizing the same row.
              const second = await trusted(async (client) => {
                await client.query('BEGIN');
                const other = randomUUID();
                await client.query(
                  `INSERT INTO platform.ledger_recognition_runs (tenant_id,environment_id,company_id,run_id,currency_code,action,
                     run_date,entry_id,confirmed_digest,invocation_id)
                   SELECT r.tenant_id,r.environment_id,r.company_id,$2,r.currency_code,'run',r.run_date,s.issue_entry_id,
                     r.confirmed_digest,gen_random_uuid()
                   FROM platform.ledger_recognition_runs r
                   JOIN platform.ledger_recognition_postings p USING (tenant_id,environment_id,company_id,run_id)
                   JOIN platform.ledger_recognition_schedule s USING (tenant_id,environment_id,company_id,schedule_id)
                   WHERE r.run_id=$1`,
                  [first.run, other],
                );
                return client
                  .query(
                    `INSERT INTO platform.ledger_recognition_postings
                       (tenant_id,environment_id,company_id,schedule_id,sequence,run_id,effect,revenue_account_id,amount_minor)
                     SELECT tenant_id,environment_id,company_id,schedule_id,sequence+1,$2,1,revenue_account_id,amount_minor
                     FROM platform.ledger_recognition_postings WHERE run_id=$1`,
                    [first.run, other],
                  )
                  .then(
                    () => 'admitted',
                    (error: unknown) => (error as Error).message,
                  );
              });
              assert.match(
                second,
                /recognition\.alreadyRecognized/u,
                'a standing line-period was recognized a second time: admitted',
              );
            },
          );

          await t.test(
            'a void stops recognition and undoes the revenue already recognized',
            async () => {
              const owner = await company();
              const doc = await invoice(owner, '2026-01-15', [
                {
                  amount: '120',
                  role: REVENUE,
                  from: '2026-01-01',
                  until: '2026-12-31',
                },
              ]);
              await ok(doc.issue('120'));
              assert.equal(
                (await run(owner, '2026-01-31')).outcome,
                'admitted',
              );
              await ok(doc.void());
              const today = (
                await pool.query<{ day: string }>(
                  `SELECT to_char(x.accounting_date,'YYYY-MM-DD') AS day FROM platform.ledger_entries x
                   WHERE (x.tenant_id,x.environment_id,x.record_id,x.reason_code)=($1,$2,$3,'openItem.void')`,
                  [...scope, doc.recordId],
                )
              ).rows[0]!.day;
              const undo = await run(owner, today);
              assert.equal(undo.outcome, 'admitted');
              assert.deepEqual(
                undo.reviewed.rows.map((r) => [r.period, r.effect]),
                [[1, -1]],
                'the run did not only undo the recognized period of the voided invoice',
              );
              const after = await balances(owner);
              assert.deepEqual(
                [
                  after[DEFERRED],
                  after[REVENUE] ?? '0',
                  after[role('receivable')],
                ],
                ['0', '0', '0'],
                'revenue was recognized after the invoice was voided',
              );
              assert.equal(
                (await run(owner, today)).outcome,
                'recognition.nothingDue',
              );
            },
          );

          await t.test(
            'recognition into closed books is refused, and the month is caught up later',
            async () => {
              const owner = await company();
              const doc = await invoice(owner, '2026-01-15', [
                {
                  amount: '80',
                  role: REVENUE,
                  from: '2026-01-01',
                  until: '2026-02-28',
                },
              ]);
              await ok(doc.issue('80'));
              await trusted(async (client) => {
                await client.query('BEGIN');
                await client.query(
                  `INSERT INTO platform.boundary_lock_events (tenant_id,environment_id,owner_engine,boundary,scope_id,
                     event_number,action,span,prior_through,new_through,snapshot_counter,exception_count,principal_id,invocation_id)
                   VALUES ($1,$2,'northstar.ledger','closedThrough',$3,1,'close','period',NULL,'2026-01-31',0,0,gen_random_uuid(),gen_random_uuid())`,
                  [...scope, owner],
                );
                await client.query(
                  'SELECT north_star_internal.ledger_set_closed_through($1,$2)',
                  [owner, '2026-01-31'],
                );
                await client.query('COMMIT');
              });
              const closed = await run(owner, '2026-01-31');
              assert.equal(closed.reviewed.closedThrough, '2026-01-31');
              assert.match(
                closed.outcome,
                /ledger\.closedBooks/u,
                'a run posted into closed books',
              );
              const caught = await run(owner, '2026-02-28');
              assert.equal(caught.outcome, 'admitted');
              assert.deepEqual(
                caught.reviewed.rows.map((r) => r.period).sort(),
                [1, 2],
              );
              assert.deepEqual((await balances(owner))[REVENUE], '8000');
            },
          );

          await t.test(
            'a run is reversed by its mirror and can run again; only a permitted person runs',
            async () => {
              const owner = await company();
              const doc = await invoice(owner, '2026-01-15', [
                {
                  amount: '60',
                  role: REVENUE,
                  from: '2026-01-01',
                  until: '2026-02-28',
                },
              ]);
              await ok(doc.issue('60'));
              await assert.rejects(
                review(stranger, owner, '2026-01-31'),
                /ledger\.unavailable/u,
              );
              const reviewed = await review(accountant, owner, '2026-01-31');
              assert.match(
                (
                  await apply(stranger, owner, false, {
                    date: '2026-01-31',
                    currency: 'CAD',
                    digest: reviewed.digest,
                  })
                ).outcome,
                /ledger\.unavailable/u,
              );
              const january = await run(owner, '2026-01-31');
              assert.equal(january.outcome, 'admitted');
              const reversed = await apply(accountant, owner, true, {
                runId: january.run,
              });
              assert.equal(reversed.outcome, 'admitted');
              const mirror = (
                await pool.query<{
                  role: string;
                  side: string;
                  amount: string;
                }>(
                  `SELECT l.role_id AS role, l.side, l.amount::text FROM platform.ledger_recognition_runs r
                   JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.entry_id)=(r.tenant_id,r.environment_id,r.entry_id)
                   WHERE (r.tenant_id,r.environment_id,r.run_id)=($1,$2,$3) ORDER BY l.line_number`,
                  [...scope, reversed.run],
                )
              ).rows;
              assert.deepEqual(
                mirror.map((l) => [l.role, l.side, l.amount]),
                [
                  [DEFERRED, 'C', '3000'],
                  [REVENUE, 'D', '3000'],
                ],
              );
              assert.equal((await balances(owner))[REVENUE], '0');
              assert.equal(
                (await apply(accountant, owner, true, { runId: january.run }))
                  .outcome,
                'recognition.alreadyReversed',
              );
              assert.equal(
                (await run(owner, '2026-01-31')).outcome,
                'admitted',
              );
              assert.equal((await balances(owner))[REVENUE], '3000');
            },
          );

          await t.test(
            'the SQL schedule is the TypeScript schedule, and an incomplete line refuses',
            async () => {
              const cases: [bigint, string, number, string][] = [
                [10000n, '2026-01-01', 3, '2026-01-15'],
                [1n, '2026-05-20', 3, '2026-01-01'],
                [5n, '2025-11-30', 8, '2026-02-10'],
                [999999n, '2024-02-29', 12, '2024-03-01'],
                [7n, '2026-12-31', 120, '2026-12-31'],
                [250n, '2026-03-15', 4, '2026-03-15'],
              ];
              for (let i = 0; i < 40; i += 1)
                cases.push([
                  BigInt(Math.floor(Math.random() * 1_000_000)),
                  `202${String(Math.floor(Math.random() * 6))}-0${String(1 + Math.floor(Math.random() * 9))}-1${String(Math.floor(Math.random() * 9))}`,
                  1 + Math.floor(Math.random() * 36),
                  '2026-06-30',
                ]);
              for (const [amount, start, periods, day] of cases) {
                const sql = (
                  await pool.query<{
                    rows: {
                      index: number;
                      month: string;
                      date: string;
                      amount: string;
                    }[];
                  }>(
                    'SELECT north_star_internal.ledger_recognition_periods($1,$2,$3,$4) AS rows',
                    [String(amount), start, periods, day],
                  )
                ).rows[0]!.rows;
                assert.deepEqual(
                  sql,
                  straightLineSchedule(amount, start, periods, day).map(
                    (p) => ({
                      index: p.index,
                      month: p.month,
                      date: p.date,
                      amount: String(p.amount),
                    }),
                  ),
                  `schedule differs for ${String(amount)} from ${start} over ${String(periods)}`,
                );
              }
              const lineId = randomUUID();
              const facts = (recognition: Record<string, unknown>) =>
                JSON.stringify({
                  currency: 'CAD',
                  day: '2026-01-15',
                  lines: [{ lineId, base: '12', role: REVENUE }],
                  recognition: [{ lineId, ...recognition }],
                });
              const lines = (recognition: Record<string, unknown>) =>
                pool
                  .query<{ lines: { periods: unknown[] }[] }>(
                    "SELECT north_star_internal.ledger_recognition_lines('{}'::jsonb,$1::jsonb) AS lines",
                    [facts(recognition)],
                  )
                  .then(
                    (r) => r.rows[0]!.lines,
                    (error: unknown) => (error as Error).message,
                  );
              const byCount = await lines({
                start: '2026-01-01',
                periods: '4',
              });
              assert.equal(
                typeof byCount === 'string'
                  ? byCount
                  : byCount[0]!.periods.length,
                4,
              );
              assert.match(
                String(await lines({ start: null, end: '2026-02-01' })),
                /recognition\.lineIncomplete/u,
              );
              assert.match(
                String(await lines({ start: '2026-01-01' })),
                /recognition\.lineIncomplete/u,
              );
              assert.match(
                String(await lines({ start: '2026-03-01', end: '2026-02-01' })),
                /recognition\.endBeforeStart/u,
              );
              assert.match(
                String(await lines({ start: '2026-01-01', periods: '121' })),
                /recognition\.periodsInvalid/u,
              );
            },
          );
        } finally {
          await runtime.end();
          await issuer.end();
          await app.close();
        }
      },
    );
  },
);
