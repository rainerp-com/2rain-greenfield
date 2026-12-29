// postgres-suite: postgres-360 (estimate 151 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg, { type PoolClient } from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  postDueReversals,
  registerScheduledReversalWork,
} from '../../packages/postgres-provider/src/ledger-scheduled-reversals.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { submitSurfaceRuntimeIntent } from '../../apps/web/src/surface-runtime.js';
import { LEDGER_REFUSAL_SENTENCES } from '../../apps/web/src/ledger-refusals.js';
import { withoutTheMember } from '../helpers/member-login.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

// DOCUMENT-POSTING slice 1: a staged manual journal posts through the general
// document-posting binding. The thin path drives the product's gateway with
// the grants the install wrote; the SQL reds attest a grant as the issuer and
// call the apply as north_star_runtime, so each refusal dies alone in SQL and
// rolls back. Two companies share ONE tenant and environment; their books
// start, accounts and counters are fixture rows, so no books-start control can
// change what these tests see.

const NS = 'northstar.app:';
const POST = `${NS}operation.bookkeeping_draft_post`;
const POST_PERMISSION = `${NS}permission.bookkeeping_draft_post`;
const CAPABILITY = 'northstar.ledger:capability.general_ledger';
const JOURNAL_POST = [
  'northstar.ledger:permission.journal_post',
  'northstar.ledger:capability.journal',
] as const;
const JOURNAL_READ = [
  'northstar.ledger:permission.journal_read',
  'northstar.ledger:capability.journal',
] as const;
const BOOKS = [
  'northstar.ledger:permission.books_configure',
  'northstar.ledger:capability.books',
] as const;
const field = (local: string) => `${NS}field.${local}`;
const option = (local: string) => `${NS}option.${local}`;
const DRAFT_ENTITY = `${NS}entity.bookkeeping_draft`;
const LINE_ENTITY = `${NS}entity.bookkeeping_draft_line`;
const STATE_FIELD = `${NS}derived_state_field.machine.bookkeeping_draft_lifecycle`;
const READY = `${NS}state.bookkeeping_draft_state_ready`;
const POSTED = `${NS}state.bookkeeping_draft_state_posted`;
const RELATION = `${NS}relation.bookkeeping_draft_line_draft`;

interface StorageEntity {
  physicalTableName: string;
  columns: { canonicalFieldId: string; physicalName: string }[];
  optimisticRevision: { column: string };
}
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

test(
  'ledger document post: a staged journal posts once through the document-posting binding',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'ledger-document-post',
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const tenantSlug = 'ledger-document-post';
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
        const worker = new pg.Pool({
          ...c,
          user: 'north_star_workflow_worker',
          max: 1,
        });
        try {
          const world = worldOver(
            app.runtime,
            tenantSlug,
            databaseUrl,
            tenantSlug,
          );
          const companyB = randomUUID();
          const created = await world.invoke('legal_entity_create', {
            recordId: companyB,
            relations: {},
            values: {
              [field('legal_entity_name')]: 'Second company',
              [field('legal_entity_code')]: 'POSTB',
              [field('legal_entity_is_default')]: false,
              [field('legal_entity_status')]: option(
                'legal_entity_status_active',
              ),
            },
          });
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          const { tenant, environment } = (
            await pool.query<{ tenant: string; environment: string }>(
              `SELECT p.tenant_id AS tenant, p.environment_id AS environment
                 FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id = p.tenant_id
                WHERE tn.slug = $1`,
              [tenantSlug],
            )
          ).rows[0]!;
          for (const [company, codes] of [
            [COMPANY, ['1000', '3000', '1100', '1200']],
            [companyB, ['1000', '3000', '7777']],
          ] as const) {
            await pool.query(
              `INSERT INTO platform.ledger_companies (tenant_id, environment_id, company_id, books_start)
                 VALUES ($1,$2,$3,'2026-01-01')`,
              [tenant, environment, company],
            );
            await pool.query(
              'INSERT INTO platform.ledger_entry_counters (tenant_id, environment_id, company_id) VALUES ($1,$2,$3)',
              [tenant, environment, company],
            );
            for (const code of codes)
              await pool.query(
                `INSERT INTO platform.ledger_accounts (tenant_id, environment_id, company_id, account_id, account_code,
                   kind_role_id, active, label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,$6,$7)`,
                [
                  tenant,
                  environment,
                  company,
                  code,
                  code === '3000'
                    ? 'northstar.ledger:role.owner_equity'
                    : code === '1100'
                      ? 'northstar.ledger:role.receivable'
                      : 'northstar.ledger:role.cash',
                  code !== '1200',
                  `Account ${code}`,
                ],
              );
          }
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
          // The released storage of the draft and its lines, as the ledger
          // reads it: by canonical ID.
          const storage = async (entityId: string) =>
            (
              await pool.query<{ entity: StorageEntity }>(
                `SELECT v AS entity FROM platform.active_release_pointers p
                   JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                   JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                   JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                     AND blob.artifact_kind = 'projectionChunk'
                   CROSS JOIN jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'entities') v
                  WHERE (p.tenant_id, p.environment_id) = ($1,$2)
                    AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'
                    AND v->>'entityId' = $3`,
                [tenant, environment, entityId],
              )
            ).rows[0]!.entity;
          const draftTable = await storage(DRAFT_ENTITY);
          const lineTable = await storage(LINE_ENTITY);
          const column = (entity: StorageEntity, fieldId: string) =>
            quoted(
              entity.columns.find((col) => col.canonicalFieldId === fieldId)!
                .physicalName,
            );
          const relationColumn = (
            await pool.query<{ name: string }>(
              `SELECT r#>>'{relationColumn,physicalName}' AS name FROM platform.active_release_pointers p
                 JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                 JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                 JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                   AND blob.artifact_kind = 'projectionChunk'
                 CROSS JOIN jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'relations') r
                WHERE (p.tenant_id, p.environment_id) = ($1,$2)
                  AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'
                  AND r->>'relationId' = $3`,
              [tenant, environment, RELATION],
            )
          ).rows[0]!.name;
          /** The draft's stored revision and state. */
          const draftRow = async (draft: string) =>
            (
              await pool.query<{ revision: string; state: string }>(
                `SELECT ${quoted(draftTable.optimisticRevision.column)}::text AS revision,
                        ${column(draftTable, STATE_FIELD)} AS state
                   FROM north_star_module.${quoted(draftTable.physicalTableName)}
                  WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
                [tenant, environment, draft],
              )
            ).rows[0]!;
          const revisionOf = async (draft: string) =>
            Number((await draftRow(draft)).revision);
          const lineRows = async (draft: string) =>
            (
              await pool.query<{ id: string; revision: string }>(
                `SELECT record_id::text AS id, ${quoted(lineTable.optimisticRevision.column)}::text AS revision
                   FROM north_star_module.${quoted(lineTable.physicalTableName)}
                  WHERE (tenant_id, environment_id) = ($1,$2) AND ${quoted(relationColumn)} = $3
                  ORDER BY ${column(lineTable, field('bookkeeping_draft_line_number'))}`,
                [tenant, environment, draft],
              )
            ).rows;
          /** Writes a line's amount directly (a fixture, not a person's edit). */
          const setAmounts = (draft: string, amount: string) =>
            pool.query(
              `UPDATE north_star_module.${quoted(lineTable.physicalTableName)}
                  SET ${column(lineTable, field('bookkeeping_draft_line_amount'))} = $4
                WHERE (tenant_id, environment_id) = ($1,$2) AND ${quoted(relationColumn)} = $3`,
              [tenant, environment, draft, amount],
            );

          // The product's gateway, as the local principal the install granted.
          const local = { headers: { authorization: 'local' } };
          const principal = await app.runtime.entry.run(local, (view) =>
            Promise.resolve(view.principalId),
          );
          const viaGateway = (local_: string, input: object) =>
            app.runtime.entry
              .run(local, async (view) => {
                const operationId = `${NS}operation.${local_}`;
                const confirmed = operationId === POST;
                return app.runtime.operationGateway.invoke(
                  view,
                  {
                    confirmationGrant: confirmed
                      ? app.runtime.operationMediation.issueConfirmationGrant(
                          view,
                          operationId,
                          input as never,
                        )
                      : null,
                    idempotencyKey: randomUUID(),
                    input: input as never,
                    operationId,
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  },
                  app.runtime.operationMediation.issueInvocation(view, 'UI'),
                );
              })
              .then(
                (result) =>
                  result.outcome === 'succeeded'
                    ? 'succeeded'
                    : `${result.outcome} ${String(result.unsupportedReason)}`,
                (error: unknown) =>
                  `${String((error as Error).message)} ${String((error as { code?: unknown }).code)}`,
              );
          const ok = (outcome: string, label: string) =>
            assert.equal(outcome, 'succeeded', `${label}: ${outcome}`);
          interface Line {
            code: string;
            side: 'debit' | 'credit';
            amount: string;
          }
          const balanced: readonly Line[] = [
            { code: '1000', side: 'debit', amount: '100' },
            { code: '3000', side: 'credit', amount: '100' },
          ];
          /** A Draft journal with its lines, entered through the gateway. */
          const draftOf = async (
            company: string,
            lines: readonly Line[] = balanced,
            header: Readonly<Record<string, string>> = {},
          ) => {
            const draft = randomUUID();
            ok(
              await viaGateway('bookkeeping_draft_create', {
                recordId: draft,
                legalEntityId: company,
                relations: {},
                values: {
                  [field('bookkeeping_draft_kind')]: option(
                    'bookkeeping_draft_kind_manual',
                  ),
                  [field('bookkeeping_draft_currency')]: 'CAD',
                  [field('bookkeeping_draft_date')]: '2026-03-01',
                  [field('bookkeeping_draft_memo')]: 'Owner investment',
                  ...header,
                },
              }),
              'a journal draft was not created',
            );
            for (const [index, line] of lines.entries())
              ok(
                await viaGateway('bookkeeping_draft_line_create', {
                  recordId: randomUUID(),
                  legalEntityId: company,
                  relations: { [RELATION]: draft },
                  values: {
                    [field('bookkeeping_draft_line_number')]: String(index + 1),
                    [field('bookkeeping_draft_line_account_code')]: line.code,
                    [field('bookkeeping_draft_line_side')]: option(
                      `bookkeeping_draft_line_side_${line.side}`,
                    ),
                    [field('bookkeeping_draft_line_amount')]: line.amount,
                  },
                }),
                'a journal line was not created',
              );
            return draft;
          };
          const ready = async (draft: string) =>
            ok(
              await viaGateway('bookkeeping_draft_ready', {
                recordId: draft,
                expectedRevision: await revisionOf(draft),
              }),
              'a draft was not marked ready',
            );
          const readyDraftOf = async (
            company: string,
            lines: readonly Line[] = balanced,
          ) => {
            const draft = await draftOf(company, lines);
            await ready(draft);
            return draft;
          };
          const entriesOf = async (
            draft: string,
            client: pg.Pool | PoolClient = pool,
          ) =>
            (
              await client.query<{
                kind: string;
                amounts: string;
                company: string;
              }>(
                `SELECT x.entry_kind AS kind, x.company_id::text AS company,
                        string_agg(l.side || l.amount::text, ',' ORDER BY l.line_number) AS amounts
                   FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
                  WHERE (x.tenant_id, x.environment_id, x.record_id) = ($1,$2,$3)
                  GROUP BY x.entry_id, x.entry_kind, x.company_id`,
                [tenant, environment, draft],
              )
            ).rows;

          // SQL reds: principals with exactly the ledger grants they name.
          const policyRole = async (
            grants: readonly (readonly [string, string])[],
          ) => {
            const role = randomUUID();
            await pool.query(
              'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
              [tenant, environment, role, `post_${role.slice(0, 8)}`],
            );
            for (const [permission, resource] of grants)
              await pool.query(
                'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
                [tenant, environment, role, permission, resource],
              );
            return role;
          };
          const member = (who: string, role: string, company: string | null) =>
            pool.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
              [tenant, environment, who, role, company],
            );
          const posting = await policyRole([JOURNAL_POST]);
          const configuring = await policyRole([BOOKS]);
          const poster = randomUUID(),
            posterA = randomUUID(),
            configurer = randomUUID();
          await member(poster, posting, null);
          await member(posterA, posting, COMPANY);
          await member(configurer, configuring, null);
          const as = async <T>(
            who: string,
            work: (client: PoolClient) => Promise<T>,
          ): Promise<T> => {
            const client = await runtime.connect();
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
            who?: string;
            draft: string;
            revision?: number;
            capability?: string;
            fence?: string;
            isolation?: string;
          }
          /**
           * One attested post as `who` (the unscoped poster by default), in a
           * transaction that is rolled back. Returns the refusal, "admitted",
           * or what `after` reads inside the transaction.
           */
          const tryPost = async (call: Call) => {
            const who = call.who ?? poster;
            const current = await pointer();
            const fence = call.fence ?? current.fence;
            const key = randomUUID();
            const grant = randomUUID();
            const input = {
              expectedRevision: call.revision ?? (await revisionOf(call.draft)),
              recordId: call.draft,
            };
            await issuer.query(
              'SELECT platform.ledger_attest_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
              [
                grant,
                call.capability ?? CAPABILITY,
                tenant,
                environment,
                who,
                who,
                current.release,
                fence,
                POST,
                key,
                JSON.stringify(input),
                'UI',
              ],
            );
            const policy = await policyVersion();
            return as(who, async (client) => {
              await client.query(
                `BEGIN ISOLATION LEVEL ${call.isolation ?? 'READ COMMITTED'}`,
              );
              // This rollback-only SQL probe supplies the governed write context
              // normally set by the gateway's trust transaction.
              await client.query(
                "SELECT set_config('north_star.creation_action',$1,true), set_config('north_star.request_id',$2,true)",
                [POST, key],
              );
              const outcome = await settled(
                client.query(
                  'SELECT platform.ledger_apply_document_post($1,$2,$3,$4,$5,$6,$7,$8) AS result',
                  [
                    grant,
                    current.release,
                    fence,
                    POST,
                    key,
                    'UI',
                    policy,
                    JSON.stringify(input),
                  ],
                ),
              );
              return outcome;
            });
          };

          await t.test(
            'a CAD journal marked ready posts one manual entry through the gateway, and the draft is posted',
            async () => {
              const draft = await readyDraftOf(COMPANY);
              const readyRevision = await revisionOf(draft);
              ok(
                await viaGateway('bookkeeping_draft_post', {
                  recordId: draft,
                  expectedRevision: readyRevision,
                }),
                'the post through the gateway was refused',
              );
              assert.deepEqual(await entriesOf(draft), [
                { kind: 'manual', company: COMPANY, amounts: 'D10000,C10000' },
              ]);
              assert.deepEqual(await draftRow(draft), {
                revision: String(readyRevision + 1),
                state: POSTED,
              });
              const receipt = (
                await pool.query<{ facts: string }>(
                  `SELECT string_agg(c->>'fieldId' || '=' || coalesce(c->'newState'->>'value', '-'), ' '
                            ORDER BY c->>'fieldId') AS facts
                     FROM platform.trust_business_change_documents d CROSS JOIN jsonb_array_elements(d.changes) c
                    WHERE (d.tenant_id, d.environment_id, d.record_id) = ($1,$2,$3)
                      AND d.changes::text LIKE '%northstar.ledger.fact.%'`,
                  [tenant, environment, draft],
                )
              ).rows[0]!.facts;
              assert.match(
                receipt,
                new RegExp(
                  `^northstar\\.ledger\\.fact\\.entryNumber=1 northstar\\.ledger\\.fact\\.state=${POSTED.replaceAll('.', '\\.')}$`,
                  'u',
                ),
                'the post receipt does not record the state and entry number',
              );
              const again = await viaGateway('bookkeeping_draft_post', {
                recordId: draft,
                expectedRevision: readyRevision + 1,
              });
              assert.match(
                again,
                /ledger\.notReady/u,
                `a posted draft posted again: ${again}`,
              );
              assert.equal((await entriesOf(draft)).length, 1);
            },
          );

          await t.test(
            'line create, update and archive are refused once the draft is Ready, and once it is Posted',
            async () => {
              const draft = await readyDraftOf(COMPANY);
              const attempts = async (label: string) => {
                const [line] = await lineRows(draft);
                const outcomes = {
                  create: await viaGateway('bookkeeping_draft_line_create', {
                    recordId: randomUUID(),
                    legalEntityId: COMPANY,
                    relations: { [RELATION]: draft },
                    values: {
                      [field('bookkeeping_draft_line_number')]: '9',
                      [field('bookkeeping_draft_line_account_code')]: '1000',
                      [field('bookkeeping_draft_line_side')]: option(
                        'bookkeeping_draft_line_side_debit',
                      ),
                      [field('bookkeeping_draft_line_amount')]: '5',
                    },
                  }),
                  update: await viaGateway('bookkeeping_draft_line_update', {
                    recordId: line!.id,
                    expectedRevision: Number(line!.revision),
                    patch: { [field('bookkeeping_draft_line_amount')]: '7' },
                  }),
                  archive: await viaGateway('bookkeeping_draft_line_archive', {
                    recordId: line!.id,
                    expectedRevision: Number(line!.revision),
                  }),
                };
                for (const [write, outcome] of Object.entries(outcomes))
                  assert.notEqual(
                    outcome,
                    'succeeded',
                    `a line ${write} on a ${label} draft was admitted`,
                  );
              };
              await attempts('Ready');
              ok(
                await viaGateway('bookkeeping_draft_post', {
                  recordId: draft,
                  expectedRevision: await revisionOf(draft),
                }),
                'the post was refused',
              );
              await attempts('Posted');
              assert.deepEqual(await entriesOf(draft), [
                { kind: 'manual', company: COMPANY, amounts: 'D10000,C10000' },
              ]);
            },
          );

          await t.test(
            'the post reads every line committed while it waited on the header',
            async () => {
              const draft = await readyDraftOf(COMPANY);
              // A writer outside the gateway holds the header as a line
              // writer does (FOR SHARE) and changes both amounts.
              const writer = await pool.connect();
              try {
                await writer.query('BEGIN');
                await writer.query(
                  `SELECT 1 FROM north_star_module.${quoted(draftTable.physicalTableName)}
                    WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3) FOR SHARE`,
                  [tenant, environment, draft],
                );
                await writer.query(
                  `UPDATE north_star_module.${quoted(lineTable.physicalTableName)}
                      SET ${column(lineTable, field('bookkeeping_draft_line_amount'))} = 150
                    WHERE (tenant_id, environment_id) = ($1,$2) AND ${quoted(relationColumn)} = $3`,
                  [tenant, environment, draft],
                );
                // Through the gateway, so the post commits with its receipt.
                const posted = viaGateway('bookkeeping_draft_post', {
                  recordId: draft,
                  expectedRevision: await revisionOf(draft),
                });
                for (let i = 0; i < 100; i += 1) {
                  const waiting = await pool.query(
                    `SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock'
                       AND query LIKE '%ledger_apply_document_post%'`,
                  );
                  if (waiting.rowCount) break;
                  await new Promise((resolve) => setTimeout(resolve, 100));
                }
                await writer.query('COMMIT');
                assert.equal(await posted, 'succeeded');
                assert.equal(
                  (await entriesOf(draft))[0]?.amounts ?? 'none',
                  'D15000,C15000',
                  'the post missed a line change committed while it waited',
                );
              } finally {
                await writer.query('ROLLBACK').catch(() => undefined);
                writer.release();
              }
            },
          );

          await t.test(
            'a draft forced back to Ready cannot post a second entry',
            async () => {
              const draft = await readyDraftOf(COMPANY);
              assert.equal(await tryPost({ draft }), 'admitted');
              ok(
                await viaGateway('bookkeeping_draft_post', {
                  recordId: draft,
                  expectedRevision: await revisionOf(draft),
                }),
                'the post was refused',
              );
              // A writer outside the gateway moves the state back.
              await pool.query(
                `UPDATE north_star_module.${quoted(draftTable.physicalTableName)}
                    SET ${column(draftTable, STATE_FIELD)} = $4
                  WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
                [tenant, environment, draft, READY],
              );
              const second = await tryPost({ draft });
              assert.match(
                second,
                /ledger\.documentPosted/u,
                `a draft forced back to Ready posted a second entry: ${second}`,
              );
            },
          );

          await t.test(
            'a grant attested for books start never applies in the post',
            async () => {
              const draft = await readyDraftOf(COMPANY);
              const outcome = await tryPost({
                draft,
                capability: 'northstar.ledger:capability.ledger_books_start',
              });
              assert.match(
                outcome,
                /ledger\.approvalRequired/u,
                `the post consumed a grant attested for books start: ${outcome}`,
              );
            },
          );

          await t.test(
            'journal_post is the money gate: books_configure alone cannot post, and each layer refuses without its grant',
            async () => {
              const draft = await readyDraftOf(COMPANY);
              const configured = await tryPost({ draft, who: configurer });
              assert.match(
                configured,
                /ledger\.unavailable/u,
                `books_configure alone posted a journal: ${configured}`,
              );
              const withoutGrant = async (permission: string) => {
                const revoked = (
                  await pool.query<{ role: string }>(
                    `UPDATE platform.current_policy_permission_grants g SET revoked_at = clock_timestamp()
                      WHERE (g.tenant_id, g.environment_id, g.permission_id) = ($1,$2,$3) AND g.revoked_at IS NULL
                        AND g.role_id IN (SELECT m.role_id FROM platform.current_policy_memberships m
                          WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1,$2,$4) AND m.revoked_at IS NULL)
                      RETURNING g.role_id AS role`,
                    [tenant, environment, permission, principal],
                  )
                ).rows.map((row) => row.role);
                try {
                  return await viaGateway('bookkeeping_draft_post', {
                    recordId: draft,
                    expectedRevision: await revisionOf(draft),
                  });
                } finally {
                  await pool.query(
                    `UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
                      WHERE (tenant_id, environment_id, permission_id) = ($1,$2,$3) AND role_id = ANY($4::uuid[])`,
                    [tenant, environment, permission, revoked],
                  );
                }
              };
              const noLedger = await withoutGrant(JOURNAL_POST[0]);
              assert.match(
                noLedger,
                /ledger\.unavailable/u,
                `the post permission without journal_post posted: ${noLedger}`,
              );
              const noOperation = await withoutGrant(POST_PERMISSION);
              assert.match(
                noOperation,
                /SEMANTIC_OPERATION_POLICY_DENIED/u,
                `journal_post without the post permission posted: ${noOperation}`,
              );
              assert.deepEqual(await entriesOf(draft), []);
            },
          );

          await t.test(
            "a principal of company A cannot post company B's journal, nor book to B's account codes",
            async () => {
              const draftB = await readyDraftOf(companyB);
              const foreign = await tryPost({ draft: draftB, who: posterA });
              assert.match(
                foreign,
                /ledger\.unavailable/u,
                `a principal of company A posted company B's journal: ${foreign}`,
              );
              assert.equal(await tryPost({ draft: draftB }), 'admitted');
              const draftA = await readyDraftOf(COMPANY, [
                { code: '7777', side: 'debit', amount: '100' },
                { code: '3000', side: 'credit', amount: '100' },
              ]);
              const code = await tryPost({ draft: draftA, who: posterA });
              assert.match(
                code,
                /ledger\.accountUnavailable/u,
                `company A's journal booked to an account code only company B has: ${code}`,
              );
            },
          );

          await t.test(
            'a confirmed document journal respects the designation in its own company',
            async () => {
              const account = randomUUID();
              // Deliberately reuse an account UUID and role across companies.
              for (const company of [COMPANY, companyB]) {
                await pool.query(
                  `INSERT INTO platform.ledger_accounts
                    (tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
                    VALUES ($1,$2,$3,$4,'1250','northstar.ledger:role.inventory_asset',true,'Materials')`,
                  [tenant, environment, company, account],
                );
              }
              await pool.query(
                'INSERT INTO platform.ledger_origin_accounts VALUES ($1,$2,$3,$4)',
                [tenant, environment, COMPANY, account],
              );
              const lines: Line[] = [
                { code: '1250', side: 'debit', amount: '80' },
                { code: '3000', side: 'credit', amount: '80' },
              ];
              const draft = await readyDraftOf(COMPANY, lines);
              const before = await draftRow(draft);
              const outcome = await viaGateway('bookkeeping_draft_post', {
                recordId: draft,
                expectedRevision: Number(before.revision),
              });
              assert.match(
                outcome,
                /ledger\.originClaimRequired/u,
                'a confirmed draft wrote a protected account',
              );
              assert.deepEqual(await draftRow(draft), before);
              assert.deepEqual(await entriesOf(draft), []);
              const other = await readyDraftOf(companyB, lines);
              assert.equal(await tryPost({ draft: other }), 'admitted');
            },
          );

          await t.test(
            'SUPPLIER-CREDIT-1: a journal by hand never reaches Price difference',
            async () => {
              // Nobody designates it: adding the account protects it.
              await pool.query(
                `INSERT INTO platform.ledger_accounts
                  (tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
                  VALUES ($1,$2,$3,$4,'5100','northstar.ledger:role.purchase_price_variance',true,'Price difference')`,
                [tenant, environment, companyB, randomUUID()],
              );
              const draft = await readyDraftOf(companyB, [
                { code: '5100', side: 'debit', amount: '80' },
                { code: '3000', side: 'credit', amount: '80' },
              ]);
              assert.match(
                await tryPost({ draft }),
                /ledger\.originClaimRequired/u,
                'a journal by hand reached Price difference',
              );
              assert.deepEqual(await entriesOf(draft), []);
            },
          );

          await t.test(
            'amounts are whole minor units: 0, -1.00 and 0.001 CAD refuse, and the conversion is exact at exponents 0, 2, 3 and 4',
            async () => {
              const convert = (amount: string, exponent: number) =>
                settled(
                  pool
                    .query<{ minor: string }>(
                      'SELECT north_star_internal.ledger_minor_units($1::numeric, $2::smallint)::text AS minor',
                      [amount, exponent],
                    )
                    .then((result) => {
                      throw new Error(`converted ${result.rows[0]!.minor}`);
                    }),
                );
              for (const [amount, exponent, expected] of [
                ['12', 0, 'converted 12'],
                ['1.5', 0, 'ledger.unrepresentableAmount'],
                ['100.00', 2, 'converted 10000'],
                ['1.234', 2, 'ledger.unrepresentableAmount'],
                ['1.234', 3, 'converted 1234'],
                ['1.2345', 4, 'converted 12345'],
                ['0.00001', 4, 'ledger.unrepresentableAmount'],
                ['0', 2, 'ledger.amountNotPositive'],
                ['-1.00', 2, 'ledger.amountNotPositive'],
                ['99999999999999.99', 2, 'converted 9999999999999999'],
              ] as const)
                assert.equal(
                  await convert(amount, exponent),
                  expected,
                  `the minor-unit conversion of ${amount} at exponent ${exponent} is not exact`,
                );
              for (const [amount, reason] of [
                ['0', /ledger\.amountNotPositive/u],
                ['-1', /ledger\.amountNotPositive/u],
                ['0.001', /ledger\.unrepresentableAmount/u],
              ] as const) {
                const draft = await draftOf(COMPANY);
                await setAmounts(draft, amount);
                await ready(draft);
                const outcome = await tryPost({ draft });
                assert.match(
                  outcome,
                  reason,
                  `a CAD journal of ${amount} posted: ${outcome}`,
                );
              }
            },
          );

          await t.test(
            'a confirmation of the Ready revision before a reopen, edit and Ready again is refused',
            async () => {
              const draft = await readyDraftOf(COMPANY);
              const confirmed = await revisionOf(draft);
              ok(
                await viaGateway('bookkeeping_draft_reopen', {
                  recordId: draft,
                  expectedRevision: confirmed,
                }),
                'the reopen was refused',
              );
              for (const line of await lineRows(draft))
                ok(
                  await viaGateway('bookkeeping_draft_line_update', {
                    recordId: line.id,
                    expectedRevision: Number(line.revision),
                    patch: { [field('bookkeeping_draft_line_amount')]: '250' },
                  }),
                  'a line edit on the reopened draft was refused',
                );
              await ready(draft);
              const stale = await tryPost({ draft, revision: confirmed });
              assert.match(
                stale,
                /ledger\.staleRevision/u,
                `a post confirmed on an earlier Ready revision applied: ${stale}`,
              );
            },
          );

          await t.test(
            'the post refuses a Draft, an inactive or control account, another release and repeatable read',
            async () => {
              const draft = await draftOf(COMPANY);
              assert.match(await tryPost({ draft }), /ledger\.notReady/u);
              await ready(draft);
              assert.match(
                await tryPost({ draft, fence: '999999' }),
                /ledger\.staleRelease/u,
              );
              assert.match(
                await tryPost({ draft, isolation: 'REPEATABLE READ' }),
                /ledger\.requiresReadCommitted/u,
              );
              for (const [code, reason] of [
                ['1200', /ledger\.accountInactive/u],
                ['1100', /ledger\.controlRoleRefused/u],
              ] as const) {
                const other = await readyDraftOf(COMPANY, [
                  { code, side: 'debit', amount: '100' },
                  { code: '3000', side: 'credit', amount: '100' },
                ]);
                assert.match(await tryPost({ draft: other }), reason);
              }
            },
          );

          // REVERSE-1: a journal with a reverse-on date; the worker posts its
          // exact mirror once on that date, never into a closed date.
          const scope = { tenant_id: tenant, environment_id: environment };
          const reversingLines: readonly Line[] = [
            { code: '1000', side: 'debit', amount: '70.25' },
            { code: '1000', side: 'debit', amount: '30' },
            { code: '3000', side: 'credit', amount: '100.25' },
          ];
          /** The plain Books draft, posted with no review card. */
          const postPlain = async (date: string, reverseOn?: string) => {
            const draft = await draftOf(COMPANY, reversingLines, {
              [field('bookkeeping_draft_date')]: date,
              ...(reverseOn
                ? { [field('bookkeeping_draft_reverse_on')]: reverseOn }
                : {}),
            });
            await ready(draft);
            const outcome = await viaGateway('bookkeeping_draft_post', {
              recordId: draft,
              expectedRevision: await revisionOf(draft),
            });
            return { draft, outcome };
          };
          /**
           * A posted manual journal with its reversal obligation. Fix round 2
           * (ruling 5): only a reviewed post (a cost-object binding's card,
           * ledger-cost-objects) may carry a reverse-on date; the obligation it
           * writes is this row, so the worker's tests start from the row.
           */
          const postReversing = async (date: string, reverseOn: string) => {
            const posted = await postPlain(date);
            if (posted.outcome === 'succeeded')
              await pool.query(
                `INSERT INTO platform.ledger_scheduled_reversals (tenant_id, environment_id, company_id,
                   original_entry_id, currency_code, reverse_on, state)
                 SELECT tenant_id, environment_id, company_id, entry_id, currency_code, $4, 'due'
                   FROM platform.ledger_entries WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
                [tenant, environment, posted.draft, reverseOn],
              );
            return posted;
          };
          const entryOf = async (draft: string) =>
            (
              await pool.query<{ id: string }>(
                `SELECT entry_id::text AS id FROM platform.ledger_entries
                  WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
                [tenant, environment, draft],
              )
            ).rows[0]!.id;
          const backoffOf = async (draft: string) =>
            (
              await pool.query<{ attempts: number; waiting: boolean }>(
                `SELECT r.attempts, r.retry_after > now() AS waiting FROM platform.ledger_scheduled_reversals r
                   WHERE (r.tenant_id, r.environment_id) = ($1,$2) AND r.original_entry_id = $3`,
                [tenant, environment, await entryOf(draft)],
              )
            ).rows;
          /** Time passes: the backoff of one waiting obligation has elapsed. */
          const backoffElapsed = async (original: string) =>
            pool.query(
              `UPDATE platform.ledger_scheduled_reversals SET retry_after = now() - interval '1 second'
                 WHERE (tenant_id, environment_id, original_entry_id) = ($1,$2,$3) AND retry_after IS NOT NULL`,
              [tenant, environment, original],
            );
          /**
           * An injected clock (fix round 3): the worker reads every instant from
           * ledger_reversal_clock(), which the owner replaces here for `work`
           * and restores after, so no wall-clock wait or slow host decides the run.
           */
          const clockBody = (instant: string | null) =>
            `CREATE OR REPLACE FUNCTION north_star_internal.ledger_reversal_clock() RETURNS timestamptz
               LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $f$ SELECT ${
                 instant === null
                   ? 'statement_timestamp()'
                   : `'${instant}'::timestamptz`
               } $f$`;
          const withClock = async <T>(
            instant: string,
            work: () => Promise<T>,
          ) => {
            await pool.query(clockBody(instant));
            try {
              return await work();
            } finally {
              await pool.query(clockBody(null));
            }
          };
          /** A fault on the reversal of one original (or of any), raised as `message`. */
          const withFault = async <T>(
            original: string | null,
            message: string,
            work: () => Promise<T>,
          ) => {
            await pool.query(
              `CREATE FUNCTION public.reverse1_fault() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN
                 IF NEW.reverses_entry_id IS NOT NULL AND (${original === null ? 'true' : `NEW.reverses_entry_id = '${original}'`})
                   THEN RAISE EXCEPTION '${message}'; END IF;
                 RETURN NEW; END $f$`,
            );
            await pool.query(
              'CREATE TRIGGER reverse1_fault BEFORE INSERT ON platform.ledger_entries FOR EACH ROW EXECUTE FUNCTION public.reverse1_fault()',
            );
            try {
              return await work();
            } finally {
              await pool.query(
                'DROP TRIGGER reverse1_fault ON platform.ledger_entries',
              );
              await pool.query('DROP FUNCTION public.reverse1_fault()');
            }
          };
          /** The original and its reversal, line by line, in the journal. */
          const journalOf = async (draft: string) =>
            (
              await pool.query<{
                kind: string;
                date: string;
                lines: string;
                reverses: boolean;
              }>(
                `SELECT x.entry_kind AS kind, to_char(x.accounting_date,'YYYY-MM-DD') AS date,
                        string_agg(a.account_code || l.side || l.amount::text, ',' ORDER BY l.line_number) AS lines,
                        x.reverses_entry_id IS NOT NULL AS reverses
                   FROM platform.ledger_entries x
                   JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
                   JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) =
                     (l.tenant_id, l.environment_id, l.company_id, l.account_id)
                  WHERE (x.tenant_id, x.environment_id) = ($1,$2)
                    AND (x.record_id = $3 OR x.reverses_entry_id IN (SELECT o.entry_id FROM platform.ledger_entries o
                      WHERE (o.tenant_id, o.environment_id, o.record_id) = ($1,$2,$3)))
                  GROUP BY x.entry_id, x.entry_kind, x.accounting_date, x.reverses_entry_id, x.entry_number
                  ORDER BY x.entry_number`,
                [tenant, environment, draft],
              )
            ).rows;
          const obligationOf = async (draft: string) =>
            (
              await pool.query<{ state: string; reason: string | null }>(
                `SELECT r.state, r.held_reason AS reason FROM platform.ledger_scheduled_reversals r
                   JOIN platform.ledger_entries o ON (o.tenant_id, o.environment_id, o.entry_id) =
                     (r.tenant_id, r.environment_id, r.original_entry_id)
                  WHERE (o.tenant_id, o.environment_id, o.record_id) = ($1,$2,$3)`,
                [tenant, environment, draft],
              )
            ).rows;
          const closeThrough = (day: string | null) =>
            setClosedThroughAsOwner(
              pool,
              'UPDATE platform.ledger_companies SET closed_through = $4 WHERE (tenant_id, environment_id, company_id) = ($1,$2,$3)',
              [tenant, environment, COMPANY, day],
            );
          /** Work as the definer owner in one transaction, rolled back. */
          const asOwner = async <T>(
            work: (client: PoolClient) => Promise<T>,
          ) => {
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                [tenant, environment],
              );
              return await work(client);
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          };
          const writeAsOwner = (sql: string, values: unknown[]) =>
            asOwner((client) => settled(client.query(sql, values)));

          await t.test(
            'a journal with a reverse-on date posts its exact mirror once, on that date, through the worker',
            async () => {
              const { draft, outcome } = await postReversing(
                '2026-03-31',
                '2026-04-01',
              );
              ok(outcome, 'the reversing journal was not posted');
              assert.deepEqual(await obligationOf(draft), [
                { state: 'due', reason: null },
              ]);
              const first = await postDueReversals(worker, scope);
              const second = await postDueReversals(worker, scope);
              assert.deepEqual(
                [first.map((o) => o.state), second.length],
                [['posted'], 0],
                'two worker runs did not post exactly one reversal',
              );
              assert.deepEqual(
                await journalOf(draft),
                [
                  {
                    kind: 'manual',
                    date: '2026-03-31',
                    lines: '1000D7025,1000D3000,3000C10025',
                    reverses: false,
                  },
                  {
                    kind: 'reversal',
                    date: '2026-04-01',
                    lines: '1000C7025,1000C3000,3000D10025',
                    reverses: true,
                  },
                ],
                'the reversal is not the exact mirror of the original on its date',
              );
              assert.deepEqual(await obligationOf(draft), [
                { state: 'posted', reason: null },
              ]);
            },
          );

          await t.test(
            'a reverse-on date not after the journal date is refused at post',
            async () => {
              const { draft, outcome } = await postPlain(
                '2026-03-31',
                '2026-03-31',
              );
              assert.match(
                outcome,
                /ledger\.reverseOnNotAfter/u,
                `a same-day reversal was scheduled: ${outcome}`,
              );
              assert.deepEqual(await journalOf(draft), []);
            },
          );

          await t.test(
            'a reversal due in a closed date is held, not posted, and posts once the date is reopened',
            async () => {
              const { draft, outcome } = await postReversing(
                '2026-04-30',
                '2026-05-01',
              );
              ok(outcome, 'the reversing journal was not posted');
              try {
                await closeThrough('2026-05-31');
                // A journal dated in a closed date is refused by the writer and schedules nothing.
                const closedPost = await postReversing(
                  '2026-05-31',
                  '2026-06-01',
                );
                assert.match(closedPost.outcome, /ledger\.closedBooks/u);
                assert.deepEqual(await obligationOf(closedPost.draft), []);
                const held = await postDueReversals(worker, scope);
                assert.deepEqual(
                  held.map((o) => o.state),
                  ['held'],
                  'a reversal due in a closed date was not held',
                );
                assert.deepEqual(
                  (await journalOf(draft)).map((e) => e.kind),
                  ['manual'],
                  'a reversal posted into a closed date',
                );
                assert.deepEqual(await obligationOf(draft), [
                  { state: 'held', reason: 'ledger.closedBooks: 2026-05-31' },
                ]);
                assert.equal((await postDueReversals(worker, scope)).length, 0);
                await closeThrough('2026-04-30');
                const posted = await postDueReversals(worker, scope);
                assert.deepEqual(
                  posted.map((o) => o.state),
                  ['posted'],
                  'a closed-period hold was not released by the reopen',
                );
                assert.deepEqual(
                  (await journalOf(draft)).map((e) => [e.kind, e.date]),
                  [
                    ['manual', '2026-04-30'],
                    ['reversal', '2026-05-01'],
                  ],
                );
              } finally {
                await closeThrough(null);
              }
            },
          );

          await t.test(
            'the writer posts a reversal only from its obligation, only of a manual entry, and at most once',
            async () => {
              const { draft, outcome } = await postReversing(
                '2026-06-30',
                '2099-07-01',
              );
              ok(outcome, 'the reversing journal was not posted');
              const { release } = await pointer();
              const [original] = (
                await pool.query<{ id: string }>(
                  `SELECT entry_id::text AS id FROM platform.ledger_entries
                    WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
                  [tenant, environment, draft],
                )
              ).rows;
              // Never before its date: on the day before it (injected clock, so a
              // red run's backoff lies in 2099 and no later poll can reach it) and
              // under a named refusal on this reversal, the worker neither posts,
              // holds, defers nor counts this future obligation.
              const early = await withClock('2099-06-30T12:00:00Z', () =>
                withFault(original!.id, 'ledger.injectedRefusal', () =>
                  postDueReversals(worker, scope),
                ),
              );
              assert.deepEqual(
                [
                  early.filter((o) => o.originalEntryId === original!.id),
                  await obligationOf(draft),
                  await backoffOf(draft),
                ],
                [
                  [],
                  [{ state: 'due', reason: null }],
                  [{ attempts: 0, waiting: null }],
                ],
                'an obligation was touched before its date',
              );
              const reverse = (entry: string, day: string) =>
                writeAsOwner(
                  `SELECT north_star_internal.ledger_write_entry($1,$2,'reversal',jsonb_build_object('civil',$3::text),
                     'CAD',NULL,'{}'::jsonb,$4)`,
                  [release, COMPANY, day, entry],
                );
              assert.match(
                await reverse(original!.id, '2026-07-01'),
                /ledger\.reversalUnscheduled/u,
                'a reversal posted on a day no obligation names',
              );
              // An opening entry with a forged obligation is still refused.
              const ofOpening = await asOwner(async (client) => {
                const { id } = (
                  await client.query<{ id: string }>(
                    `SELECT north_star_internal.ledger_write_entry($1,$2,'opening',jsonb_build_object('civil','2025-12-31'),'CAD',
                     (SELECT jsonb_agg(jsonb_build_object('accountId',a.account_id,'side',
                        CASE a.account_code WHEN '1000' THEN 'D' ELSE 'C' END,'amount',5) ORDER BY a.account_code)
                        FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id)=($3,$4,$2)
                          AND a.account_code IN ('1000','3000')),
                     jsonb_build_object('operationReceiptId',gen_random_uuid(),'entryOrdinal',1),NULL)::text AS id`,
                    [release, COMPANY, tenant, environment],
                  )
                ).rows[0]!;
                await client.query(
                  `SELECT set_config('north_star.ledger_entry_written','',true)`,
                );
                await client.query(
                  `INSERT INTO platform.ledger_scheduled_reversals (tenant_id, environment_id, company_id,
                     original_entry_id, currency_code, reverse_on, state) VALUES ($1,$2,$3,$4,'CAD','2026-01-02','due')`,
                  [tenant, environment, COMPANY, id],
                );
                return settled(
                  client.query(
                    `SELECT north_star_internal.ledger_write_entry($1,$2,'reversal',jsonb_build_object('civil','2026-01-02'),
                       'CAD',NULL,'{}'::jsonb,$3)`,
                    [release, COMPANY, id],
                  ),
                );
              });
              assert.match(
                ofOpening,
                /ledger\.reversalOriginalRefused/u,
                `an opening entry was reversed: ${ofOpening}`,
              );
              // A second reversal of one original is refused by the journal itself.
              const twice = await writeAsOwner(
                `INSERT INTO platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code,
                   accounting_date, recorded_at, entry_kind, entry_number, inputs_digest, reverses_entry_id)
                 SELECT $1,$2,gen_random_uuid(),$3,'CAD','2099-07-01',now(),'reversal',1000000 + n, repeat('0',64),$4
                   FROM generate_series(1,2) n`,
                [tenant, environment, COMPANY, original!.id],
              );
              assert.match(
                twice,
                /ledger_entries_reversal_key/u,
                'the journal admitted two reversals of one original',
              );
              // On its date by the injected clock an obligation posts. A second
              // one, due 2098-01-01, so the 2099 row stays due for the guard test.
              const dated = await postReversing('2026-06-30', '2098-01-01');
              ok(dated.outcome, 'the 2098 reversing journal was not posted');
              const datedEntry = await entryOf(dated.draft);
              const onTheDay = await withClock('2098-01-01T12:00:00Z', () =>
                postDueReversals(worker, scope),
              );
              assert.deepEqual(
                [
                  onTheDay.map((o) => [o.originalEntryId, o.state]),
                  await obligationOf(draft),
                ],
                [[[datedEntry, 'posted']], [{ state: 'due', reason: null }]],
                'the worker did not post on its date by the injected clock',
              );
            },
          );

          await t.test(
            'a transient fault never holds: the obligation stays due, waits its backoff, posts once the fault is gone, and never blocks the next',
            async () => {
              const failing = await postReversing('2026-08-31', '2026-09-01');
              const next = await postReversing('2026-08-31', '2026-09-02');
              ok(failing.outcome, 'the failing journal was not posted');
              ok(next.outcome, 'the next journal was not posted');
              const failingEntry = await entryOf(failing.draft);
              const reported: string[] = [];
              const poll = () =>
                registerScheduledReversalWork(worker, (line) =>
                  reported.push(line),
                ).poll();
              // A fault that is not a named ledger refusal (a storage hiccup).
              await withFault(failingEntry, 'injected fault', async () => {
                await poll();
                assert.deepEqual(
                  await obligationOf(failing.draft),
                  [{ state: 'due', reason: null }],
                  'a transient fault held the obligation',
                );
                assert.deepEqual(
                  await obligationOf(next.draft),
                  [{ state: 'posted', reason: null }],
                  'a failing obligation blocked the next one',
                );
                // Within its backoff the obligation is not tried again.
                await poll();
                assert.deepEqual(
                  await backoffOf(failing.draft),
                  [{ attempts: 1, waiting: true }],
                  'a deferred obligation was retried before its backoff',
                );
              });
              const reason = 'ledger.reversalDeferred: P0001 injected fault';
              // Fix round 3: the read says why the due reversal is overdue.
              const reader = randomUUID();
              await member(reader, await policyRole([JOURNAL_READ]), COMPANY);
              const overdue = await as(
                reader,
                async (client) =>
                  (
                    await client.query<{
                      state: string;
                      reason: string | null;
                      error: string | null;
                      stamped: boolean;
                    }>(
                      `SELECT state, held_reason AS reason, last_error AS error,
                              last_error_at BETWEEN now() - interval '1 hour' AND now() AS stamped
                         FROM platform.ledger_read_reversal_obligations($1) WHERE original_entry_id = $2::uuid`,
                      [COMPANY, failingEntry],
                    )
                  ).rows,
              );
              assert.deepEqual(
                overdue,
                [{ state: 'due', reason: null, error: reason, stamped: true }],
                'the read did not show the last fault of a due reversal',
              );
              assert.deepEqual(
                reported,
                [
                  `LEDGER_REVERSAL_DEFERRED company=${COMPANY} original=${failingEntry} reason=${JSON.stringify(reason)}\n`,
                ],
                'the poll did not report the deferred reversal',
              );
              await backoffElapsed(failingEntry);
              const retried = await postDueReversals(worker, scope);
              assert.deepEqual(
                [
                  retried.map((o) => [o.originalEntryId, o.state]),
                  (await journalOf(failing.draft)).map((x) => [x.kind, x.date]),
                ],
                [
                  [[failingEntry, 'posted']],
                  [
                    ['manual', '2026-08-31'],
                    ['reversal', '2026-09-01'],
                  ],
                ],
                'a deferred obligation did not post once the fault was gone',
              );
            },
          );

          await t.test(
            'a named refusal holds with its reason, is reported once, shown on the read, and posts once its cause is fixed',
            async () => {
              const failing = await postReversing('2026-09-30', '2026-10-01');
              ok(failing.outcome, 'the failing journal was not posted');
              const failingEntry = await entryOf(failing.draft);
              const reason = 'ledger.injectedRefusal';
              const reported: string[] = [];
              await withFault(failingEntry, reason, async () => {
                await registerScheduledReversalWork(worker, (line) =>
                  reported.push(line),
                ).poll();
                assert.deepEqual(
                  await obligationOf(failing.draft),
                  [{ state: 'held', reason }],
                  'a refused obligation was not held with its reason',
                );
                assert.deepEqual(
                  await postDueReversals(worker, scope),
                  [],
                  'a held obligation was retried before its backoff',
                );
                // After the backoff, the refusal still stands: held, not reported again.
                await backoffElapsed(failingEntry);
                // This host names its ruling, so pages say it does the job.
                const byItself = () =>
                  pool
                    .query<{ ruled: string }>(
                      `SELECT ruling_date::text || '/' || ruling_answer AS ruled
                         FROM platform.staff_housekeeping_jobs WHERE job = 'reversals'`,
                    )
                    .then(({ rows }) => rows);
                assert.deepEqual(await byItself(), []);
                await registerScheduledReversalWork(
                  worker,
                  (line) => reported.push(line),
                  { date: '2026-12-23', answer: 9 },
                ).poll();
                assert.deepEqual(
                  await byItself(),
                  [{ ruled: '2026-12-23/9' }],
                  'a host that reverses by itself did not say so',
                );
              });
              assert.deepEqual(
                reported,
                [
                  `LEDGER_REVERSAL_HELD company=${COMPANY} original=${failingEntry} reason=${JSON.stringify(reason)}\n`,
                ],
                'the poll did not report the held reversal exactly once',
              );
              const reader = randomUUID();
              await member(reader, await policyRole([JOURNAL_READ]), COMPANY);
              const read = await as(
                reader,
                async (client) =>
                  (
                    await client.query<{
                      failing: boolean;
                      day: string;
                      state: string;
                      reason: string | null;
                    }>(
                      `SELECT original_entry_id = $2::uuid AS failing, to_char(reverse_on,'YYYY-MM-DD') AS day,
                            state, held_reason AS reason
                       FROM platform.ledger_read_reversal_obligations($1)`,
                      [COMPANY, failingEntry],
                    )
                  ).rows,
              );
              assert.deepEqual(
                [
                  read.filter((row) => row.failing),
                  read.every((row) => ['due', 'held'].includes(row.state)),
                ],
                [
                  [{ failing: true, day: '2026-10-01', state: 'held', reason }],
                  true,
                ],
                'a held reversal is not shown on the read',
              );
              assert.match(
                await as(poster, (client) =>
                  settled(
                    client.query(
                      'SELECT * FROM platform.ledger_read_reversal_obligations($1)',
                      [COMPANY],
                    ),
                  ),
                ),
                /ledger\.readUnavailable/u,
                'the obligation read ignored journal_read',
              );
              // The cause is fixed (the fault is gone): the next retry posts it.
              await backoffElapsed(failingEntry);
              assert.deepEqual(
                (await postDueReversals(worker, scope)).map((o) => [
                  o.originalEntryId,
                  o.state,
                ]),
                [[failingEntry, 'posted']],
                'a held obligation was not released once its cause was fixed',
              );
            },
          );

          await t.test(
            'a due obligation another worker holds is skipped, never waited on',
            async () => {
              const locked = await postReversing('2026-10-31', '2026-11-01');
              const free = await postReversing('2026-10-31', '2026-11-02');
              ok(locked.outcome, 'the locked journal was not posted');
              ok(free.outcome, 'the free journal was not posted');
              const lockedEntry = await entryOf(locked.draft);
              const holder = await pool.connect();
              let run: string;
              try {
                await holder.query('BEGIN');
                await holder.query(
                  `SELECT 1 FROM platform.ledger_scheduled_reversals
                    WHERE (tenant_id, environment_id, original_entry_id) = ($1,$2,$3) FOR UPDATE`,
                  [tenant, environment, lockedEntry],
                );
                run = await postDueReversals(worker, scope).then(
                  (outcomes) => outcomes.map((o) => o.state).join(','),
                  (error: unknown) =>
                    String((error as { code?: unknown }).code),
                );
              } finally {
                await holder.query('ROLLBACK');
                holder.release();
              }
              assert.equal(
                run,
                'posted',
                `a locked obligation blocked the others (${run})`,
              );
              assert.deepEqual(
                [
                  await obligationOf(locked.draft),
                  await obligationOf(free.draft),
                ],
                [
                  [{ state: 'due', reason: null }],
                  [{ state: 'posted', reason: null }],
                ],
              );
              assert.deepEqual(
                (await postDueReversals(worker, scope)).map((o) => [
                  o.originalEntryId,
                  o.state,
                ]),
                [[lockedEntry, 'posted']],
              );
            },
          );

          await t.test(
            'a reverse-on date without a review card is refused at post (ruling 5)',
            async () => {
              const { draft, outcome } = await postPlain(
                '2026-11-30',
                '2026-12-01',
              );
              assert.match(
                outcome,
                /ledger\.reverseOnNeedsReview/u,
                `a reverse-on date posted without a review card: ${outcome}`,
              );
              assert.deepEqual(await journalOf(draft), []);
            },
          );

          await t.test(
            'Post on the page says in plain words why a reverse-on date without a review card was refused',
            async () => {
              const draft = await draftOf(COMPANY, reversingLines, {
                [field('bookkeeping_draft_date')]: '2026-11-30',
                [field('bookkeeping_draft_reverse_on')]: '2026-12-01',
              });
              await ready(draft);
              const pageUrl =
                '/?' +
                new URLSearchParams({
                  surface: `${NS}surface.bookkeeping_draft_detail`,
                  record: draft,
                  [`${NS}parameter.bookkeeping_draft_get_legal_entity_scope`]:
                    COMPANY,
                });
              const gateways = {
                queryGateway: app.runtime.queryGateway,
                operationGateway: app.runtime.operationGateway,
                operationMediation: app.runtime.operationMediation,
              };
              const submit = (form: Record<string, string>) =>
                app.runtime.entry.run(local, (view) =>
                  submitSurfaceRuntimeIntent(view, pageUrl, form, gateways),
                );
              const confirm = await submit({
                operationId: POST,
                recordId: draft,
                expectedRevision: String(await revisionOf(draft)),
                idempotencyKey: randomUUID(),
              });
              assert.equal(confirm.statusCode, 200, confirm.html);
              const confirmed = Object.fromEntries(
                Array.from(
                  confirm.html.matchAll(
                    /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
                  ),
                  (m) => [
                    m[1]!,
                    m[2]!.replace(
                      /&(quot|#39|lt|gt|amp);/gu,
                      (_, e: string) =>
                        ({ quot: '"', '#39': "'", lt: '<', gt: '>', amp: '&' })[
                          e
                        ]!,
                    ),
                  ],
                ),
              );
              assert.ok(confirmed.confirmationGrant, confirm.html);
              const refused = await submit(confirmed);
              assert.deepEqual(
                [
                  refused.statusCode,
                  refused.html.includes(
                    LEDGER_REFUSAL_SENTENCES['ledger.reverseOnNeedsReview']!,
                  ),
                  refused.html.includes('reverseOnNeedsReview'),
                ],
                [422, true, false],
                `the refusal did not say why in plain words: ${refused.html}`,
              );
              assert.deepEqual(await journalOf(draft), []);
            },
          );

          await t.test(
            'an obligation is never deleted, its date never moves, and a posted one is final',
            async () => {
              const where = `(tenant_id, environment_id, company_id) = ($1,$2,$3)`;
              assert.match(
                await writeAsOwner(
                  `UPDATE platform.ledger_scheduled_reversals SET state = 'held', held_reason = 'x',
                     reversal_entry_id = NULL WHERE ${where} AND state = 'posted'`,
                  [tenant, environment, COMPANY],
                ),
                /ledger\.appendOnly/u,
                'a posted obligation changed',
              );
              assert.match(
                await writeAsOwner(
                  `UPDATE platform.ledger_scheduled_reversals SET reverse_on = reverse_on - 1
                     WHERE ${where} AND state <> 'posted'`,
                  [tenant, environment, COMPANY],
                ),
                /ledger\.appendOnly/u,
                'an obligation date moved',
              );
              assert.match(
                await writeAsOwner(
                  `DELETE FROM platform.ledger_scheduled_reversals WHERE ${where}`,
                  [tenant, environment, COMPANY],
                ),
                /ledger\.appendOnly/u,
                'an obligation was deleted',
              );
            },
          );

          await t.test(
            'only north_star_runtime executes the post and the draft company read',
            async () => {
              const { rows } = await pool.query<{ entry: string }>(
                `SELECT r.rolname || ' ' || f AS entry FROM pg_roles r CROSS JOIN unnest($1::text[]) f
                  WHERE NOT r.rolsuper AND r.oid <> (SELECT proowner FROM pg_proc WHERE oid = f::regprocedure)
                    AND has_function_privilege(r.oid, f::regprocedure, 'EXECUTE') ORDER BY 1`,
                [
                  [
                    'platform.ledger_apply_document_post(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
                    'platform.ledger_document_company(uuid,text,uuid)',
                    'platform.ledger_post_next_reversal()',
                    'platform.ledger_read_reversal_obligations(uuid)',
                    'north_star_internal.ledger_document_binding(uuid,text)',
                    'north_star_internal.ledger_release_projection(uuid,text)',
                    'north_star_internal.ledger_minor_units(numeric,smallint)',
                    'north_star_internal.ledger_bound_column(jsonb,text)',
                  ],
                ],
              );
              assert.deepEqual(
                withoutTheMember(rows.map((row) => row.entry)),
                [
                  'north_star_runtime platform.ledger_apply_document_post(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
                  'north_star_runtime platform.ledger_document_company(uuid,text,uuid)',
                  'north_star_runtime platform.ledger_read_reversal_obligations(uuid)',
                  'north_star_workflow_worker platform.ledger_post_next_reversal()',
                ],
                'a document-post function is executable beyond its grant',
              );
            },
          );
        } finally {
          await runtime.end();
          await issuer.end();
          await worker.end();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
