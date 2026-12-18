// postgres-suite: postgres-commercial
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg, { type PoolClient } from 'pg';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import {
  openItemLineSetDigest,
  recognitionEnd,
  recognitionSchedule,
} from '../../packages/canonical-model/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { LEDGER_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/ledger-capability-executor.js';
import { AI_APPROVED_BY_PERSON_ARGUMENT } from '../../packages/postgres-provider/src/ai-employees.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { openItemApplication } from '../helpers/open-item-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

// DEFERRED-REVENUE-1: an owner-built invoice whose lines are recognized over
// time, and a credit note against it. The issue goes through the open-item
// core as a person confirms it; every recognition run and reversal goes
// through the released company operations, the gateway and the ledger
// executor, and commits with the gateway's trust receipt checked (no trigger
// is set aside). Storage-level probes roll back.

const NS = 'northstar.app:';
const RUN = `${NS}operation.bookkeeping_recognition_run`;
const REVERSE = `${NS}operation.bookkeeping_recognition_reverse`;
const RECOGNIZE = [
  'northstar.ledger:permission.recognition_run',
  'northstar.ledger:capability.books',
] as const;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const BUYER = { headers: { cookie: 'northstar-demo-actor=buyer' } };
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
            ...LEDGER_CAPABILITY_EXECUTOR_FACTORIES,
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
          const accountant = await principalWith([RECOGNIZE]);
          const stranger = await principalWith([]);
          const manager = await app.entry.run(MANAGER, async (view) =>
            String(view.principalId),
          );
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
              kind: string;
              scheduleId: string;
              recordId: string;
              period: number;
              amount: string;
            }[];
            legs: { roleId: string; side: string; amount: string }[];
          }
          const review = async (owner: string, day: string, who = manager) => {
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
          const latestRun = async (owner: string) =>
            (
              await pool.query<{ run: string }>(
                `SELECT run_id::text AS run FROM platform.ledger_recognition_runs
                 WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) ORDER BY run_number DESC LIMIT 1`,
                [...scope, owner],
              )
            ).rows[0]?.run ?? null;
          /**
           * One released company operation through the gateway and the
           * ledger executor, committed: 'admitted' or the refusal text.
           */
          const operate = async (
            local: 'bookkeeping_recognition_run' | 'bookkeeping_recognition_reverse',
            owner: string,
            args: Record<string, string | null>,
            actor: 'manager' | 'buyer' = 'manager',
          ) =>
            world
              .invoke(
                local,
                {
                  recordId: owner,
                  expectedRevision: await revisionOf(owner),
                  arguments: args,
                },
                { actor },
              )
              .then(
                (result) =>
                  result.outcome === 'succeeded'
                    ? 'admitted'
                    : JSON.stringify(result),
                (error: unknown) => (error as Error).message,
              );
          const run = async (owner: string, day: string) => {
            const reviewed = await review(owner, day);
            const outcome = await operate('bookkeeping_recognition_run', owner, {
              date: day,
              currency: 'CAD',
              digest: reviewed.digest,
            });
            return {
              reviewed,
              outcome,
              run: outcome === 'admitted' ? await latestRun(owner) : null,
            };
          };
          const reverse = async (owner: string, runId: string | null) => {
            const outcome = await operate(
              'bookkeeping_recognition_reverse',
              owner,
              { runId },
            );
            return {
              outcome,
              run: outcome === 'admitted' ? await latestRun(owner) : null,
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
          /** Net revenue credit per accounting month of the company. */
          const revenueByMonth = async (owner: string) =>
            Object.fromEntries(
              (
                await pool.query<{ month: string; net: string }>(
                  `SELECT to_char(x.accounting_date,'YYYY-MM') AS month,
                     sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END)::text AS net
                   FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
                   WHERE (l.tenant_id,l.environment_id,l.company_id,l.role_id)=($1,$2,$3,$4)
                   GROUP BY 1 HAVING sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END) <> 0`,
                  [...scope, owner, REVENUE],
                )
              ).rows.map((r) => [r.month, r.net]),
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
          const today = async (owner: string) =>
            (
              await trusted(async (client) =>
                client.query<{ day: string }>(
                  `SELECT to_char(north_star_internal.ledger_business_day($1, clock_timestamp()),'YYYY-MM-DD') AS day`,
                  [owner],
                ),
              )
            ).rows[0]!.day;
          /** Close the books through a day as the ledger's own setter does. */
          const closeThrough = async (owner: string, day: string) =>
            trusted(async (client) => {
              await client.query('BEGIN');
              try {
                await client.query(
                  `INSERT INTO platform.boundary_lock_events (tenant_id,environment_id,owner_engine,boundary,scope_id,
                     event_number,action,span,prior_through,new_through,snapshot_counter,exception_count,principal_id,invocation_id)
                   VALUES ($1,$2,'northstar.ledger','closedThrough',$3,1,'close','period',NULL,$4,0,0,gen_random_uuid(),gen_random_uuid())`,
                  [...scope, owner, day],
                );
                await client.query(
                  'SELECT north_star_internal.ledger_set_closed_through($1,$2)',
                  [owner, day],
                );
                await client.query('COMMIT');
                return 'admitted';
              } catch (error) {
                await client.query('ROLLBACK');
                return (error as Error).message;
              }
            });
          const creditField = (suffix: string) =>
            `${NS}field.custom_credit_note_${suffix}`;
          /** A drafted credit note naming an invoice, issued at once. */
          const creditNote = async (
            owner: string,
            day: string,
            invoiceId: string,
            amount: string,
          ) => {
            const recordId = randomUUID();
            await ok(
              world.invoke('custom_credit_note_create', {
                recordId,
                legalEntityId: owner,
                values: {
                  [creditField('name')]: 'Credit',
                  [creditField('currency')]: 'CAD',
                  [creditField('document_date')]: day,
                },
                relations: {
                  [`${NS}relation.custom_credit_note_account`]: party,
                  [`${NS}relation.custom_credit_note_credits_invoice`]:
                    invoiceId,
                },
              }),
            );
            const id = randomUUID();
            await ok(
              world.invoke('custom_credit_note_lines_create', {
                recordId: id,
                legalEntityId: owner,
                values: {
                  [creditField('lines_line_number')]: '1',
                  [creditField('lines_amount')]: amount,
                  [creditField('lines_item')]: 'Credit',
                },
                relations: {
                  [`${NS}relation.custom_credit_note_lines_parent`]: recordId,
                },
              }),
            );
            const issued = await world
              .invoke(
                'custom_credit_note_action_issue',
                {
                  recordId,
                  expectedRevision: 1,
                  arguments: {
                    total: amount,
                    postingDigest: (
                      await previewPosting(
                        pool,
                        world,
                        'custom_credit_note_action_issue',
                        recordId,
                        owner,
                      )
                    ).postingDigest,
                    lineSetDigest: openItemLineSetDigest([
                      { recordId: id, revision: 1 },
                    ]),
                  },
                },
                { idempotencyKey: randomUUID() },
              )
              .then(
                (result) => result.outcome,
                (error: unknown) => (error as Error).message,
              );
            return {
              recordId,
              issued,
              void: () =>
                world.invoke('custom_credit_note_action_void', {
                  recordId,
                  expectedRevision: 2,
                  arguments: {},
                }),
            };
          };
          /** Without the buyer's own ledger grant, as close's test does. */
          const withoutBuyerGrant = async <T>(work: () => Promise<T>) => {
            const revoked = await pool.query<{ role_id: string }>(
              `UPDATE platform.current_policy_permission_grants g SET revoked_at = clock_timestamp()
                FROM platform.current_policy_roles r
               WHERE (r.tenant_id,r.environment_id,r.role_id) = (g.tenant_id,g.environment_id,g.role_id)
                 AND (g.tenant_id,g.environment_id,g.permission_id) = ($1,$2,$3)
                 AND r.role_key = 'local-demo-full-release' AND g.revoked_at IS NULL
               RETURNING g.role_id`,
              [...scope, RECOGNIZE[0]],
            );
            assert.equal(revoked.rowCount, 1, 'the buyer holds recognition_run');
            try {
              return await work();
            } finally {
              await pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
                  WHERE (tenant_id,environment_id,permission_id,role_id) = ($1,$2,$3,$4)`,
                [...scope, RECOGNIZE[0], revoked.rows[0]!.role_id],
              );
            }
          };
          const expectedShares = (
            amount: bigint,
            start: string,
            until: string,
            day: string,
          ) =>
            recognitionSchedule(
              amount,
              start,
              recognitionEnd(start, { until }),
              day,
            ).map((p) => String(p.amount));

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
                [doc.lineIds[0]!, 10000n, '2026-01-01', '2026-03-31'],
                [doc.lineIds[2]!, 10n, '2026-01-10', '2026-03-05'],
              ]
                .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
                .flatMap(([line, amount, start, until]) =>
                  recognitionSchedule(
                    amount as bigint,
                    start as string,
                    recognitionEnd(start as string, {
                      until: until as string,
                    }),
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
              // ADR-0093 §4 by days: 31, 28 and 31 of 90 days.
              assert.deepEqual(
                rows
                  .filter((r) => r.line === doc.lineIds[0])
                  .map((r) => r.amount),
                ['3444', '3111', '3445'],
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
                  [DEFERRED, 'D', '3444'],
                  [REVENUE, 'C', '3444'],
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
              const again = await operate(
                'bookkeeping_recognition_run',
                owner,
                {
                  date: '2026-01-31',
                  currency: 'CAD',
                  digest: january.reviewed.digest,
                },
              );
              assert.equal(again, 'recognition.previewChanged');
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
              assert.deepEqual(await revenueByMonth(owner), {
                '2026-01': '3444',
                '2026-02': '3111',
                '2026-03': '3445',
              });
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
            'a dated line must name an income role the rule allows',
            async () => {
              const owner = await company();
              const doc = await invoice(owner, '2026-01-15', [
                {
                  amount: '40',
                  role: role('cash'),
                  from: '2026-01-01',
                  until: '2026-02-28',
                },
              ]);
              const refused = await doc.preview().then(
                () => 'admitted',
                (error: unknown) => (error as Error).message,
              );
              assert.match(
                refused,
                /recognition\.lineRoleNotIncome/u,
                'a dated line with role cash was admitted to deferral',
              );
              const issued = await world
                .invoke(
                  'custom_fee_note_action_issue',
                  {
                    recordId: doc.recordId,
                    expectedRevision: 1,
                    arguments: {
                      total: '40',
                      postingDigest: '0'.repeat(64),
                      lineSetDigest: openItemLineSetDigest(
                        doc.lineIds.map((recordId) => ({
                          recordId,
                          revision: 1,
                        })),
                      ),
                    },
                  },
                  { idempotencyKey: randomUUID() },
                )
                .then(
                  (r) => r.outcome,
                  (error: unknown) => (error as Error).message,
                );
              assert.notEqual(issued, 'succeeded');
              assert.deepEqual(await schedule(doc.recordId), []);
              assert.equal((await balances(owner))[role('cash')], undefined);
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
              const january = await run(owner, '2026-01-31');
              assert.equal(january.outcome, 'admitted');
              await ok(doc.void());
              const day = await today(owner);
              const undo = await run(owner, day);
              assert.deepEqual(
                undo.reviewed.rows.map((r) => [r.period, r.kind]),
                [[1, 'undo']],
                'revenue of the voided invoice was due for recognition after the void',
              );
              assert.equal(undo.outcome, 'admitted');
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
                (await run(owner, day)).outcome,
                'recognition.nothingDue',
              );
              // The undo touched January's row: January's run is reversed
              // only after it.
              assert.equal(
                (await reverse(owner, january.run)).outcome,
                'recognition.reverseLaterRunFirst',
              );
            },
          );

          await t.test(
            'recognition into closed books is refused, Close waits for recognition, and the month is caught up later',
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
              assert.match(
                await closeThrough(owner, '2026-01-31'),
                /ledger\.closeRecognitionDue: 1 /u,
                'the books closed while recognition was due',
              );
              const january = await run(owner, '2026-01-31');
              assert.equal(january.outcome, 'admitted');
              assert.equal(
                await closeThrough(owner, '2026-01-31'),
                'admitted',
              );
              // January is closed: the reversal is dated the business day.
              const reversed = await reverse(owner, january.run);
              assert.equal(reversed.outcome, 'admitted');
              const reversalDay = (
                await pool.query<{ day: string }>(
                  `SELECT to_char(run_date,'YYYY-MM-DD') AS day FROM platform.ledger_recognition_runs
                   WHERE (tenant_id,environment_id,run_id)=($1,$2,$3)`,
                  [...scope, reversed.run],
                )
              ).rows[0]!.day;
              assert.equal(reversalDay, await today(owner));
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
            'reversing a run and running again restores exactly the original months',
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
              const [jan, feb] = expectedShares(
                6000n,
                '2026-01-01',
                '2026-02-28',
                '2026-01-15',
              );
              const january = await run(owner, '2026-01-31');
              assert.equal(january.outcome, 'admitted');
              const reversed = await reverse(owner, january.run);
              assert.equal(reversed.outcome, 'admitted');
              assert.deepEqual(
                await revenueByMonth(owner),
                {},
                'the reversal of an open month landed in another month',
              );
              assert.equal(
                (await run(owner, '2026-01-31')).outcome,
                'admitted',
              );
              assert.equal(
                (await run(owner, '2026-02-28')).outcome,
                'admitted',
              );
              assert.deepEqual(
                await revenueByMonth(owner),
                { '2026-01': jan, '2026-02': feb },
                'a reversed and re-run month was booked twice',
              );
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
              const [jan] = expectedShares(
                6000n,
                '2026-01-01',
                '2026-02-28',
                '2026-01-15',
              );
              await assert.rejects(
                review(owner, '2026-01-31', stranger),
                /ledger\.unavailable/u,
              );
              assert.ok((await review(owner, '2026-01-31', accountant)).digest);
              const reviewed = await review(owner, '2026-01-31');
              assert.equal(
                await withoutBuyerGrant(() =>
                  operate(
                    'bookkeeping_recognition_run',
                    owner,
                    {
                      date: '2026-01-31',
                      currency: 'CAD',
                      digest: reviewed.digest,
                    },
                    'buyer',
                  ),
                ),
                'ledger.unavailable',
                'a person without recognition_run ran revenue recognition',
              );
              assert.equal((await balances(owner))[REVENUE], undefined);
              const january = await run(owner, '2026-01-31');
              assert.equal(january.outcome, 'admitted');
              const reversed = await reverse(owner, january.run);
              assert.equal(reversed.outcome, 'admitted');
              const mirror = (
                await pool.query<{
                  role: string;
                  side: string;
                  amount: string;
                  day: string;
                }>(
                  `SELECT l.role_id AS role, l.side, l.amount::text, to_char(x.accounting_date,'YYYY-MM-DD') AS day
                   FROM platform.ledger_recognition_runs r
                   JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id)=(r.tenant_id,r.environment_id,r.entry_id)
                   JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.entry_id)=(r.tenant_id,r.environment_id,r.entry_id)
                   WHERE (r.tenant_id,r.environment_id,r.run_id)=($1,$2,$3) ORDER BY l.line_number`,
                  [...scope, reversed.run],
                )
              ).rows;
              assert.deepEqual(
                mirror.map((l) => [l.role, l.side, l.amount, l.day]),
                [
                  [DEFERRED, 'C', jan, '2026-01-31'],
                  [REVENUE, 'D', jan, '2026-01-31'],
                ],
              );
              assert.equal((await balances(owner))[REVENUE], '0');
              assert.equal(
                (await reverse(owner, january.run)).outcome,
                'recognition.alreadyReversed',
              );
              assert.equal(
                (await reverse(owner, reversed.run)).outcome,
                'recognition.runUnavailable',
              );
              assert.equal(
                (await run(owner, '2026-01-31')).outcome,
                'admitted',
              );
              assert.equal((await balances(owner))[REVENUE], jan);
            },
          );

          await t.test(
            'the company page reviews the next run and the last run, and confirms them through the executor',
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
              const [jan, feb] = expectedShares(
                6000n,
                '2026-01-01',
                '2026-02-28',
                '2026-01-15',
              );
              const page = async (operationId: string) =>
                app.entry.run(MANAGER, async (view) => {
                  const { review: reviewed, grant } =
                    await app.operationGateway.prepareIssueConfirmation(
                      view,
                      operationId,
                      owner,
                      owner,
                    );
                  const result = await app.operationGateway.invoke(
                    view,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId,
                      input: reviewed.input,
                      idempotencyKey: randomUUID(),
                      confirmationGrant: grant,
                    },
                    app.operationMediation.issueInvocation(view, 'UI'),
                  );
                  return { reviewed, outcome: result.outcome };
                });
              // The earliest open month first, then the next.
              const first = await page(RUN).catch((error: unknown) => {
                throw new Error(
                  'the company page could not review a run: ' +
                    (error as Error).message,
                );
              });
              assert.equal(first.outcome, 'succeeded');
              assert.match(first.reviewed.summary, /through 2026-01-31/u);
              assert.deepEqual(first.reviewed.rows, [
                ['2200 2200', jan, ''],
                ['4000 4000', '', jan],
              ]);
              const second = await page(RUN);
              assert.match(second.reviewed.summary, /through 2026-02-28/u);
              assert.deepEqual(await revenueByMonth(owner), {
                '2026-01': jan,
                '2026-02': feb,
              });
              const undone = await page(REVERSE);
              assert.equal(undone.outcome, 'succeeded');
              assert.match(undone.reviewed.summary, /run of 2026-02-28/u);
              assert.deepEqual(await revenueByMonth(owner), {
                '2026-01': jan,
              });
              const trust = (
                await pool.query<{ count: number }>(
                  `SELECT count(*)::integer AS count FROM platform.trust_action_invocations i
                   JOIN platform.ledger_recognition_runs r ON (r.tenant_id,r.environment_id,r.invocation_id)=(i.tenant_id,i.environment_id,i.invocation_id)
                   WHERE (r.tenant_id,r.environment_id,r.company_id)=($1,$2,$3) AND i.outcome='SUCCEEDED'`,
                  [...scope, owner],
                )
              ).rows[0]!.count;
              assert.equal(trust, 3, 'every run left its trust receipt');
            },
          );

          await t.test(
            'a credit note reduces the remaining periods pro rata, and its void restores them',
            async () => {
              const owner = await company();
              const doc = await invoice(owner, '2026-01-15', [
                {
                  amount: '90',
                  role: REVENUE,
                  from: '2026-01-01',
                  until: '2026-03-31',
                },
              ]);
              await ok(doc.issue('90'));
              // 90 days: 3100, 2800 and 3100.
              assert.deepEqual(
                expectedShares(9000n, '2026-01-01', '2026-03-31', '2026-01-15'),
                ['3100', '2800', '3100'],
              );
              assert.equal(
                (await run(owner, '2026-01-31')).outcome,
                'admitted',
              );
              const tooMuch = await creditNote(
                owner,
                '2026-02-10',
                doc.recordId,
                '90.01',
              );
              assert.match(
                tooMuch.issued,
                /recognition\.creditExceedsInvoice/u,
              );
              const credit = await creditNote(
                owner,
                '2026-02-10',
                doc.recordId,
                '30',
              );
              assert.equal(credit.issued, 'succeeded');
              const february = await run(owner, '2026-02-28');
              assert.equal(february.outcome, 'admitted');
              // 3000 over the 5900 still unrecognized: floor(3000 x 2800 /
              // 5900) = 1423 from February, the rest (1577) from March.
              assert.deepEqual(
                february.reviewed.rows.map((r) => [r.kind, r.period, r.amount]),
                [
                  ['reduce', 2, '1423'],
                  ['reduce', 3, '1577'],
                  ['recognize', 2, '1377'],
                ],
              );
              assert.equal(
                await doc.void().then(
                  () => 'admitted',
                  (error: unknown) => (error as Error).message,
                ),
                'recognition.creditStands: void the credit note first',
              );
              // March is recognized while the credit stands: its reduced
              // share. A void afterwards leaves nothing to restore there.
              const march = await run(owner, '2026-03-31');
              assert.equal(march.outcome, 'admitted');
              assert.deepEqual(
                march.reviewed.rows.map((r) => [r.kind, r.period, r.amount]),
                [['recognize', 3, '1523']],
              );
              await ok(credit.void());
              const after = await balances(owner);
              assert.deepEqual(
                [after[DEFERRED], after[REVENUE]],
                ['0', '9000'],
                'a voided credit note left revenue short or deferred revenue open',
              );
              assert.equal(
                (await run(owner, await today(owner))).outcome,
                'recognition.nothingDue',
              );
            },
          );

          await t.test(
            'a voided credit note restores the reduction of periods not yet recognized',
            async () => {
              const owner = await company();
              const day = await today(owner);
              const start = day.slice(0, 8) + '01';
              const next = recognitionEnd(start, { periods: 3 });
              const until = new Date(Date.parse(next + 'T00:00:00Z') - 86_400_000)
                .toISOString()
                .slice(0, 10);
              const doc = await invoice(owner, day, [
                { amount: '90', role: REVENUE, from: start, until },
              ]);
              await ok(doc.issue('90'));
              const credit = await creditNote(owner, day, doc.recordId, '30');
              assert.equal(credit.issued, 'succeeded');
              const booked = await run(owner, day);
              assert.equal(booked.outcome, 'admitted');
              assert.deepEqual(
                booked.reviewed.rows.map((r) => r.kind),
                ['reduce', 'reduce', 'reduce'],
              );
              assert.equal(
                booked.reviewed.rows.reduce((sum, r) => sum + Number(r.amount), 0),
                3000,
              );
              await ok(credit.void());
              const restored = await run(owner, day);
              assert.equal(restored.outcome, 'admitted');
              const byRow = (
                rows: readonly { kind: string; scheduleId: string; amount: string }[],
                kind: string,
              ) =>
                rows
                  .map((r) => [kind, r.scheduleId, r.amount])
                  .sort((a, b) => a[1]!.localeCompare(b[1]!));
              assert.deepEqual(
                byRow(restored.reviewed.rows, 'restore'),
                byRow(booked.reviewed.rows, 'restore'),
                'a voided credit note kept reducing the invoice',
              );
              assert.ok(restored.reviewed.rows.every((r) => r.kind === 'restore'));
              const after = await balances(owner);
              assert.deepEqual(
                [after[DEFERRED], after[REVENUE] ?? '0'],
                ['9000', '0'],
              );
              // The invoice can be voided once no credit note stands.
              await ok(doc.void());
            },
          );

          await t.test(
            'a standing credit note leaves exact totals at the end',
            async () => {
              const owner = await company();
              const doc = await invoice(owner, '2026-01-15', [
                {
                  amount: '90',
                  role: REVENUE,
                  from: '2026-01-01',
                  until: '2026-03-31',
                },
                { amount: '10', role: OTHER },
              ]);
              await ok(doc.issue('100'));
              assert.equal(
                (await run(owner, '2026-01-31')).outcome,
                'admitted',
              );
              // 25.00 of a 100.00 invoice: the deferred line's share is
              // floor(2500 x 9000 / 10000) = 2250.
              const credit = await creditNote(
                owner,
                '2026-02-10',
                doc.recordId,
                '25',
              );
              assert.equal(credit.issued, 'succeeded');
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
                // Recognized 9000 - 2250, the reduction 2250, less the note.
                ['0', '6500'],
                'the credit note was not spread exactly',
              );
            },
          );

          await t.test(
            'an AI employee’s run is pinned to the issuance that consumed its approval',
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
              const ai = app.aiEmployees;
              const agent = await ai.create(MANAGER, 'Rae');
              await ai.assignRole(MANAGER, agent, 'local-demo-manager', null);
              const employee = await ai.open(BUYER, agent, owner);
              const other = await ai.open(MANAGER, agent, owner);
              try {
                // The employee reviews the proposed run as the page does and
                // confirms the reviewed input.
                const delegated = () =>
                  employee.entry.run(
                    {
                      ...BUYER,
                      arguments: { [AI_APPROVED_BY_PERSON_ARGUMENT]: true },
                    },
                    async (view) => {
                      const { review: reviewed, grant } =
                        await app.operationGateway.prepareIssueConfirmation(
                          view,
                          RUN,
                          owner,
                          owner,
                        );
                      return app.operationGateway.invoke(
                        view,
                        {
                          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                          operationId: RUN,
                          input: reviewed.input,
                          idempotencyKey: randomUUID(),
                          confirmationGrant: grant,
                        },
                        app.operationMediation.issueInvocation(view, 'AGENT'),
                      );
                    },
                  );
                // Lend the manager's session at consumption, below the gateway.
                await pool.query(`
                  CREATE FUNCTION platform.test_change_issuance() RETURNS trigger LANGUAGE plpgsql AS $$
                  BEGIN
                    PERFORM set_config('north_star.ai_issuance_id', TG_ARGV[0], true);
                    RETURN NEW;
                  END $$;
                  CREATE TRIGGER aaa_change_issuance BEFORE UPDATE ON platform.ledger_approval_grants
                    FOR EACH ROW EXECUTE FUNCTION platform.test_change_issuance('${other.issuanceId}');
                `);
                try {
                  await assert.rejects(
                    delegated(),
                    { message: 'ledger.approvalDelegation' },
                    'a delegated recognition run accepted another issuance',
                  );
                } finally {
                  await pool.query(`DROP TRIGGER aaa_change_issuance ON platform.ledger_approval_grants;
                    DROP FUNCTION platform.test_change_issuance()`);
                }
                assert.equal((await balances(owner))[REVENUE], undefined);
                const result = await delegated();
                assert.equal(result.outcome, 'succeeded');
                const pinned = (
                  await pool.query<{ issuance: string | null }>(
                    `SELECT consuming_issuance_id::text AS issuance FROM platform.ledger_approval_grants
                     WHERE (tenant_id,environment_id,capability_id)=($1,$2,'northstar.ledger:capability.ledger_recognition_run')
                       AND input->>'recordId' = $3 AND consumed_at IS NOT NULL`,
                    [...scope, owner],
                  )
                ).rows;
                assert.deepEqual(pinned, [{ issuance: employee.issuanceId }]);
                assert.equal((await balances(owner))[REVENUE], '3000');
              } finally {
                await other.end();
                await employee.end();
              }
            },
          );

          await t.test(
            'a run stays inside its company',
            async () => {
              const first = await company();
              const second = await company();
              for (const owner of [first, second]) {
                const doc = await invoice(owner, '2026-01-15', [
                  {
                    amount: '30',
                    role: REVENUE,
                    from: '2026-01-01',
                    until: '2026-01-31',
                  },
                ]);
                await ok(doc.issue('30'));
              }
              const done = await run(first, '2026-01-31');
              assert.equal(
                done.outcome,
                'admitted',
                'a run of one company read another company’s periods',
              );
              assert.equal(done.reviewed.rows.length, 1);
              assert.deepEqual(
                [(await balances(first))[REVENUE], (await balances(second))[REVENUE]],
                ['3000', undefined],
                'a run of one company recognized another company’s revenue',
              );
              assert.equal(
                (await run(second, '2026-01-31')).outcome,
                'admitted',
              );
            },
          );

          await t.test(
            'a schedule whose months do not sum to their line is refused at commit',
            async () => {
              const owner = await company();
              const doc = await invoice(owner, '2026-01-15', [
                {
                  amount: '30',
                  role: REVENUE,
                  from: '2026-01-01',
                  until: '2026-01-31',
                },
                {
                  amount: '60',
                  role: REVENUE,
                  from: '2026-01-01',
                  until: '2026-02-28',
                },
              ]);
              // A faulty schedule writer, below the issue: one unit moves
              // from the second line's first month to the first line's, so
              // the deferred credit still equals the rows in total.
              const [a, b] = doc.lineIds;
              await pool.query(`
                CREATE FUNCTION platform.test_shift_schedule() RETURNS trigger LANGUAGE plpgsql AS $$
                BEGIN
                  IF NEW.period_index = 1 AND NEW.line_id = '${a}' THEN NEW.amount_minor := NEW.amount_minor + 1; END IF;
                  IF NEW.period_index = 1 AND NEW.line_id = '${b}' THEN NEW.amount_minor := NEW.amount_minor - 1; END IF;
                  RETURN NEW;
                END $$;
                CREATE TRIGGER aaa_shift_schedule BEFORE INSERT ON platform.ledger_recognition_schedule
                  FOR EACH ROW EXECUTE FUNCTION platform.test_shift_schedule();
              `);
              try {
                const issued = await doc.issue('90').then(
                  (r) => r.outcome,
                  (error: unknown) => (error as Error).message,
                );
                assert.match(
                  issued,
                  /recognition\.totalMismatch/u,
                  'a schedule whose months do not sum to the line was stored: admitted',
                );
              } finally {
                await pool.query(`DROP TRIGGER aaa_shift_schedule ON platform.ledger_recognition_schedule;
                  DROP FUNCTION platform.test_shift_schedule()`);
              }
              assert.deepEqual(await schedule(doc.recordId), []);
            },
          );

          await t.test(
            'an issue disposition whose binding cannot be read refuses when it defers revenue',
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
              // A disposition naming the deferred issue entry under a grant
              // whose operation no release declares.
              const outcome = await trusted(async (client) => {
                await client.query('BEGIN');
                try {
                  const grant = randomUUID();
                  await client.query(
                    `INSERT INTO platform.open_item_approval_grants
                     SELECT (jsonb_populate_record(g, jsonb_build_object('grant_id', $2::uuid,
                       'operation_id', 'northstar.app:operation.custom_missing'))).*
                     FROM platform.open_item_approval_grants g
                     JOIN platform.open_item_post_dispositions d USING (tenant_id, environment_id, grant_id)
                     WHERE (d.tenant_id, d.environment_id, d.record_id, d.reason_code) = ($1, $4, $3, 'openItem.issue')`,
                    [tenant, grant, doc.recordId, environment],
                  );
                  await client.query(
                    `INSERT INTO platform.open_item_post_dispositions (tenant_id, environment_id, company_id, entity_id,
                       record_id, reason_code, grant_id, entry_id, currency_code)
                     SELECT d.tenant_id, d.environment_id, d.company_id, d.entity_id, gen_random_uuid(), d.reason_code,
                       $2, d.entry_id, d.currency_code
                     FROM platform.open_item_post_dispositions d
                     WHERE (d.tenant_id, d.environment_id, d.record_id, d.reason_code) = ($1, $4, $3, 'openItem.issue')`,
                    [tenant, grant, doc.recordId, environment],
                  );
                  await client.query('COMMIT');
                  return 'admitted';
                } catch (error) {
                  await client.query('ROLLBACK');
                  return (error as Error).message;
                }
              });
              assert.match(
                outcome,
                /recognition\.bindingUnreadable/u,
                'an unreadable binding skipped the deferral check: admitted',
              );
            },
          );

          await t.test(
            'the SQL schedule is the TypeScript schedule, and an incomplete or wrong line refuses',
            async () => {
              const cases: [bigint, string, string, string][] = [
                [10000n, '2026-01-01', '2026-04-01', '2026-01-15'],
                [1n, '2026-05-20', '2026-08-20', '2026-01-01'],
                [5n, '2025-11-30', '2026-07-30', '2026-02-10'],
                [999999n, '2024-02-29', '2025-02-28', '2024-03-01'],
                [7n, '2026-12-31', '2036-12-01', '2026-12-31'],
                [250n, '2026-03-15', '2026-07-15', '2026-03-15'],
              ];
              for (let i = 0; i < 40; i += 1) {
                const start = `202${String(Math.floor(Math.random() * 6))}-0${String(1 + Math.floor(Math.random() * 9))}-1${String(Math.floor(Math.random() * 9))}`;
                cases.push([
                  BigInt(Math.floor(Math.random() * 1_000_000)),
                  start,
                  recognitionEnd(start, {
                    periods: 1 + Math.floor(Math.random() * 36),
                  }),
                  '2026-06-30',
                ]);
              }
              for (const [amount, start, end, day] of cases) {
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
                    [String(amount), start, end, day],
                  )
                ).rows[0]!.rows;
                assert.deepEqual(
                  sql,
                  recognitionSchedule(amount, start, end, day).map((p) => ({
                    index: p.index,
                    month: p.month,
                    date: p.date,
                    amount: String(p.amount),
                  })),
                  `schedule differs for ${String(amount)} from ${start} to ${end}`,
                );
                assert.equal(
                  sql.reduce((sum, row) => sum + BigInt(row.amount), 0n),
                  amount,
                  `the shares do not sum to ${String(amount)}`,
                );
              }
              const lineId = randomUUID();
              const facts = (
                recognition: Record<string, unknown>,
                line: Record<string, unknown> = {},
              ) =>
                JSON.stringify({
                  currency: 'CAD',
                  day: '2026-01-15',
                  lines: [{ lineId, base: '12', role: REVENUE, ...line }],
                  recognition: [{ lineId, ...recognition }],
                });
              const lines = (
                recognition: Record<string, unknown>,
                line: Record<string, unknown> = {},
                allowed: readonly string[] = [REVENUE],
              ) =>
                pool
                  .query<{ lines: { periods: unknown[] }[] }>(
                    'SELECT north_star_internal.ledger_recognition_lines($1::jsonb,$2::jsonb) AS lines',
                    [
                      JSON.stringify({
                        item: {
                          posting: {
                            counterRole: { allowedRoleIds: allowed },
                          },
                        },
                      }),
                      facts(recognition, line),
                    ],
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
              assert.match(
                String(
                  await lines(
                    { start: '2026-01-01', periods: '2' },
                    { base: '-12' },
                  ),
                ),
                /recognition\.lineNegative/u,
              );
              for (const [wrong, allowed] of [
                [role('cash'), [role('cash')]],
                [role('receivable'), [role('receivable')]],
                [role('tax_payable'), [role('tax_payable')]],
                [OTHER, [REVENUE]],
              ] as const)
                assert.match(
                  String(
                    await lines(
                      { start: '2026-01-01', periods: '2' },
                      { role: wrong },
                      allowed,
                    ),
                  ),
                  /recognition\.lineRoleNotIncome/u,
                  `a dated line recognized into ${wrong}`,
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
