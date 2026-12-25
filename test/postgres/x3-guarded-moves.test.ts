// postgres-suite: postgres-162 (estimate 406 s)
/**
 * X3-GUARDED-MOVES: a lifecycle move is gated by a guard written in the
 * validation-rule language and bound to every move into the guarded state.
 * It is decided inside the move's transaction, on the STORED row (locked),
 * TRUE-only, over own fields, fields and states read through one link by
 * G16's resolver in the record's own company, and governed file evidence.
 *
 * Two companies in one tenant. A refused move writes nothing. A link that
 * points into another company, at an archived record or at no record (all
 * planted under the FK) never satisfies the guard, and all three refuse with
 * the same code and message. An empty link or a null limit refuses (A1); a
 * mover without company read scope never reads the link (A4) and learns
 * nothing from an empty one (A5); a pending limit change serializes with the
 * move (A6); a line's move reads its header's state (A7, A8); a staged upload
 * or another record's photo is no evidence (A9); an alias move is guarded
 * too (A3).
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { VALIDATION_NODE_VERSION as schemaVersion } from '../../packages/canonical-model/src/formula-validation.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const job = `${NS}:entity.custom_job`;
const account = `${NS}:entity.custom_account`;
const lines = `${NS}:entity.custom_job_lines`;
const jobName = `${NS}:field.custom_job_name`;
const jobWeight = `${NS}:field.custom_job_weight`;
const jobProof = `${NS}:field.custom_job_proof_note`;
const jobPhoto = `${NS}:field.custom_job_delivery_photo`;
const jobState = `${NS}:derived_state_field.machine.custom_job`;
const shipped = `${NS}:state.custom_job_shipped`;
const accountName = `${NS}:field.custom_account_name`;
const maxWeight = `${NS}:field.custom_account_max_weight`;
const lineNumber = `${NS}:field.custom_job_lines_line_number`;
const lineNote = `${NS}:field.custom_job_lines_description`;
const PARENT = `${NS}:relation.custom_job_lines_parent`;
const op = (local: string) => `${NS}:operation.${local}`;
const message = 'Add the proof note and stay within the account weight.';
const holdMessage = 'Hold needs a proof note or a weight within the account.';
const photoMessage = 'Add a delivery photo before delivering.';
const lineMessage = 'Finish a task only once its job has shipped.';
const GUARD = 'MODULE_TRANSITION_GUARD_REFUSED';
const READ_SCOPE = 'northstar.runtime:permission.legal-entity-read-scope';

interface Outcome {
  readonly code: string;
  readonly message: string;
}

async function outcomeOf(
  run: () => Promise<{ outcome: string }>,
): Promise<Outcome> {
  try {
    const result = await run();
    return { code: `accepted:${result.outcome}`, message: '' };
  } catch (error) {
    const caught = error as { code?: unknown; message?: unknown };
    return {
      code: String(caught.code ?? error),
      message: String(caught.message ?? ''),
    };
  }
}

const field = (fieldId: string) =>
  ({ schemaVersion, kind: 'field', fieldId, select: 'value' }) as const;
const required = (fieldId: string) =>
  ({ schemaVersion, kind: 'required', operand: field(fieldId) }) as const;

function guardPatch(
  local: string,
  targetId: string,
  boundOperationIds: readonly string[],
  fieldAnchors: readonly string[],
  ruleMessage: string,
  predicate: unknown,
) {
  return {
    kind: 'addValidation',
    rule: {
      kind: 'validationRule',
      schemaVersion,
      ruleId: `${NS}:rule.${local}`,
      targetId,
      boundOperationIds,
      trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion },
      absence: { kind: 'validationThreeValued', schemaVersion },
      effect: 'refuse',
      existingRecords: 'grandfather',
      message: ruleMessage,
      fieldAnchors,
      predicate,
    },
  };
}

test(
  'a lifecycle move is gated by a TRUE-only guard over the stored row, its links and its evidence, in its company (X3)',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'x3-guarded-moves',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'x3-guarded-moves',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const { service } = opened;
          const world = worldOver(app.runtime, String(connection.database));
          const draft = async (change: unknown) => {
            const drafted = await service.draft(
              change as Parameters<typeof service.draft>[0],
              'declarativeEditor',
            );
            return drafted;
          };
          const apply = async (change: unknown) => {
            const drafted = await draft(change);
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await service.approve(drafted.patchId);
            await service.activate(drafted.patchId);
          };
          await apply({
            kind: 'changeSet',
            patches: [
              {
                kind: 'addRecordType',
                label: 'Account',
                companyOwnership: 'entityOwned',
                fields: [
                  { label: 'Name', type: 'text' },
                  { label: 'Max weight', type: 'number' },
                ],
              },
              {
                kind: 'addRecordType',
                label: 'Job',
                companyOwnership: 'entityOwned',
                fields: [
                  { label: 'Name', type: 'text' },
                  { label: 'Weight', type: 'number' },
                  { label: 'Proof note', type: 'text' },
                ],
              },
              {
                kind: 'addLink',
                entity: job,
                label: 'Account',
                target: account,
                required: false,
              },
              {
                kind: 'addLineTable',
                entity: job,
                label: 'Tasks',
                fields: [{ label: 'Description', type: 'text' }],
              },
              {
                kind: 'declareLifecycle',
                entity: job,
                initial: 'Open',
                states: [
                  { label: 'Open' },
                  { label: 'Shipped' },
                  { label: 'Delivered' },
                  { label: 'Held' },
                ],
                transitions: [
                  { label: 'Ship', from: 'Open', to: 'Shipped' },
                  // A second action into Shipped (A3: an alias edge).
                  { label: 'Rush', from: 'Open', to: 'Shipped' },
                  { label: 'Deliver', from: 'Shipped', to: 'Delivered' },
                  { label: 'Hold', from: 'Open', to: 'Held' },
                ],
              },
              {
                kind: 'declareLifecycle',
                entity: lines,
                initial: 'Booked',
                states: [{ label: 'Booked' }, { label: 'Done' }],
                transitions: [{ label: 'Finish', from: 'Booked', to: 'Done' }],
              },
              {
                kind: 'addDocumentField',
                schemaVersion: 'northstar.document-field/v1',
                type: 'files',
                entityId: job,
                fieldId: jobPhoto,
                label: 'Delivery photo',
                maxCount: 3,
                required: false,
                allowedCategoryIds: [],
              },
            ],
          });
          const target = (await service.targets()).validationTargets?.find(
            (candidate) => candidate.entityId === job,
          );
          const related = target?.relatedFields?.find(
            ({ fieldId }) => fieldId === maxWeight,
          );
          assert.ok(target && related, JSON.stringify(target));
          const accountLink = related.relationId;
          const linkedMax = {
            schemaVersion,
            kind: 'path',
            relationIds: [accountLink],
            fieldId: maxWeight,
          };
          const withinMax = {
            schemaVersion,
            kind: 'comparison',
            operator: 'lessThanOrEqual',
            left: field(jobWeight),
            right: linkedMax,
          };
          const shipGuard = (ops: readonly string[]) =>
            guardPatch(
              'custom_job_ship_guard',
              job,
              ops,
              [jobProof, jobWeight],
              message,
              {
                schemaVersion,
                kind: 'all',
                terms: [required(jobProof), withinMax],
              },
            );

          await t.test(
            'a guard that leaves an alias move unguarded is refused (A3)',
            async () => {
              const partial = await draft(
                shipGuard([op('custom_job_action_ship')]),
              );
              assert.notEqual(
                partial.status,
                'drafted',
                'X3 alias: Rush entered Shipped with zero guards',
              );
              assert.match(
                JSON.stringify(partial),
                /every action that moves the record into the guarded state/u,
              );
            },
          );

          // A validation is its own draft: one guard per activation.
          for (const guard of [
            shipGuard([
              op('custom_job_action_ship'),
              op('custom_job_action_rush'),
            ]),
            // A5: any(own, linked). TRUE when the own term holds and the
            // link is readable, even if it is empty.
            guardPatch(
              'custom_job_hold_guard',
              job,
              [op('custom_job_action_hold')],
              [jobProof],
              holdMessage,
              {
                schemaVersion,
                kind: 'any',
                terms: [required(jobProof), withinMax],
              },
            ),
            // A9: evidence present = a published photo in this job's slot.
            guardPatch(
              'custom_job_deliver_guard',
              job,
              [op('custom_job_action_deliver')],
              [jobPhoto],
              photoMessage,
              required(jobPhoto),
            ),
            // A7, A8: a line's move reads its header's STATE through the
            // parent link, anchored on the link (no dummy field).
            guardPatch(
              'custom_job_lines_finish_guard',
              lines,
              [op('custom_job_lines_action_finish')],
              [PARENT],
              lineMessage,
              {
                schemaVersion,
                kind: 'comparison',
                operator: 'equal',
                left: {
                  schemaVersion,
                  kind: 'path',
                  relationIds: [PARENT],
                  fieldId: jobState,
                },
                right: {
                  schemaVersion,
                  kind: 'literal',
                  scalar: { kind: 'text', value: shipped },
                },
              },
            ),
          ])
            await apply(guard);

          const otherCompany = randomUUID();
          const company = await world.invoke('legal_entity_create', {
            recordId: otherCompany,
            values: {
              [`${NS}:field.legal_entity_code`]: 'X3-B',
              [`${NS}:field.legal_entity_name`]: 'Second company',
              [`${NS}:field.legal_entity_is_default`]: false,
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
            },
          });
          assert.equal(company.outcome, 'succeeded', JSON.stringify(company));
          const createAccount = async (
            legalEntityId: string,
            max: number | null,
          ) => {
            const recordId = randomUUID();
            const result = await world.invoke('custom_account_create', {
              recordId,
              legalEntityId,
              values: {
                [accountName]: `Account ${String(max)}`,
                ...(max === null ? {} : { [maxWeight]: String(max) }),
              },
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return recordId;
          };
          const createJob = async (
            legalEntityId: string,
            accountId: string | null,
            weight: number,
            proof?: string,
          ) => {
            const result = await world.invoke('custom_job_create', {
              recordId: randomUUID(),
              legalEntityId,
              values: {
                [jobName]: `Job ${weight}`,
                [jobWeight]: String(weight),
                ...(proof ? { [jobProof]: proof } : {}),
              },
              relations: accountId ? { [accountLink]: accountId } : {},
            });
            assert.ok(result.readBack, JSON.stringify(result));
            return result.readBack;
          };
          const move = (
            action: string,
            record: { recordId: string; revision: number },
          ) =>
            outcomeOf(() =>
              world.invoke(`custom_job_action_${action}`, {
                recordId: record.recordId,
                expectedRevision: record.revision,
              }),
            );
          // Physical names are compiled, so find each table by a row it holds.
          const tableOf = async (recordId: string) => {
            const candidates = await pool.query<{ table_name: string }>(
              `SELECT table_name FROM information_schema.columns
                WHERE table_schema = 'north_star_module' AND column_name = 'record_id'`,
            );
            const found: string[] = [];
            for (const { table_name } of candidates.rows) {
              const hit = await pool.query(
                `SELECT 1 FROM ONLY north_star_module."${table_name}" WHERE record_id::text = $1`,
                [recordId],
              );
              if (hit.rowCount) found.push(table_name);
            }
            assert.equal(found.length, 1, JSON.stringify(found));
            return found[0]!;
          };
          const imageOf = async (recordId: string) => {
            const table = await tableOf(recordId);
            const image = await pool.query<{ image: string }>(
              `SELECT to_jsonb(t)::text AS image FROM north_star_module."${table}" t WHERE record_id = $1`,
              [recordId],
            );
            return image.rows[0]!.image;
          };
          const documents = async () =>
            Number(
              (
                await pool.query<{ count: string }>(
                  'SELECT count(*) AS count FROM platform.trust_business_change_documents',
                )
              ).rows[0]!.count,
            );
          /** A refused move wrote nothing: same row image, no change document. */
          const refusedWithoutWrite = async (
            action: string,
            record: { recordId: string; revision: number },
            expected: Outcome,
            label: string,
          ) => {
            const before = await imageOf(record.recordId);
            const written = await documents();
            assert.deepEqual(await move(action, record), expected, label);
            assert.equal(
              await imageOf(record.recordId),
              before,
              `${label}: a refused move wrote the row`,
            );
            assert.equal(
              await documents(),
              written,
              `${label}: a refused move wrote a change document`,
            );
          };
          const refused = (text: string) => ({ code: GUARD, message: text });

          const homeAccount = await createAccount(COMPANY, 100);
          const foreignAccount = await createAccount(otherCompany, 1000);

          await t.test(
            'own evidence and the linked value decide, in one company; both aliases are guarded',
            async () => {
              const bare = await createJob(COMPANY, homeAccount, 50);
              await refusedWithoutWrite(
                'ship',
                bare,
                refused(message),
                'X3 skipped guard: a move ran without its guard',
              );
              await refusedWithoutWrite(
                'rush',
                bare,
                refused(message),
                'X3 alias: Rush moved without the guard',
              );
              const proved = await world.invoke('custom_job_update', {
                recordId: bare.recordId,
                expectedRevision: bare.revision,
                patch: { [jobProof]: 'Signed by the receiver' },
              });
              assert.ok(proved.readBack, JSON.stringify(proved));
              assert.equal(
                (await move('rush', proved.readBack)).code,
                'accepted:succeeded',
              );
              const heavy = await createJob(
                COMPANY,
                homeAccount,
                150,
                'Signed',
              );
              await refusedWithoutWrite(
                'ship',
                heavy,
                refused(message),
                'over the linked maximum',
              );
              const inB = await createJob(
                otherCompany,
                foreignAccount,
                500,
                'Signed',
              );
              assert.equal(
                (await move('ship', inB)).code,
                'accepted:succeeded',
              );
            },
          );

          await t.test(
            'an empty link or a null limit is unknown and refuses (A1, TRUE-only)',
            async () => {
              const unlinked = await createJob(COMPANY, null, 10, 'Signed');
              await refusedWithoutWrite(
                'ship',
                unlinked,
                refused(message),
                'X3 TRUE-only: an empty link admitted the move',
              );
              const unlimited = await createJob(
                COMPANY,
                await createAccount(COMPANY, null),
                10,
                'Signed',
              );
              await refusedWithoutWrite(
                'ship',
                unlimited,
                refused(message),
                'X3 TRUE-only: a null limit admitted the move',
              );
              // A guard whose own term is TRUE admits with an empty, readable
              // link (any: TRUE or unknown is TRUE).
              const held = await createJob(COMPANY, null, 10, 'Signed');
              assert.equal(
                (await move('hold', held)).code,
                'accepted:succeeded',
              );
            },
          );

          await t.test(
            'a crossed, archived or dangling link never satisfies the guard',
            async () => {
              const archivedAccount = await createAccount(COMPANY, 10_000);
              const crossed = await createJob(
                COMPANY,
                homeAccount,
                500,
                'Signed',
              );
              const archived = await createJob(
                COMPANY,
                homeAccount,
                500,
                'Signed',
              );
              const dangling = await createJob(
                COMPANY,
                homeAccount,
                500,
                'Signed',
              );
              const job_table = await tableOf(crossed.recordId);
              const account_table = await tableOf(homeAccount);
              const links = await pool.query<{ link_column: string }>(
                `SELECT a.attname AS link_column
                   FROM pg_constraint c
                   JOIN LATERAL unnest(c.conkey) AS k(attnum) ON true
                   JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
                  WHERE c.contype = 'f'
                    AND c.conrelid = ('north_star_module."' || $1 || '"')::regclass
                    AND c.confrelid = ('north_star_module."' || $2 || '"')::regclass
                    AND a.attname NOT IN ('tenant_id', 'environment_id', 'legal_entity_id')`,
                [job_table, account_table],
              );
              assert.equal(links.rowCount, 1, JSON.stringify(links.rows));
              const { link_column } = links.rows[0]!;
              const client = await pool.connect();
              try {
                await client.query('SET session_replication_role = replica');
                const relink = (recordId: string, to: string) =>
                  client.query(
                    `UPDATE north_star_module."${job_table}" SET "${link_column}" = $2 WHERE record_id = $1`,
                    [recordId, to],
                  );
                await relink(crossed.recordId, foreignAccount);
                await relink(archived.recordId, archivedAccount);
                await relink(dangling.recordId, randomUUID());
                await client.query(
                  `UPDATE north_star_module."${account_table}" SET archived_at = clock_timestamp() WHERE record_id = $1`,
                  [archivedAccount],
                );
              } finally {
                await client.query('SET session_replication_role = origin');
                client.release();
              }
              const outcomes = [];
              for (const record of [crossed, archived, dangling])
                outcomes.push(await move('ship', record));
              assert.deepEqual(
                outcomes[0],
                refused(message),
                'X3 crossed company: a job in A moved on B’s account',
              );
              assert.deepEqual(
                outcomes[1],
                refused(message),
                'X3 archived target: the archived account was read',
              );
              assert.deepEqual(
                outcomes,
                [outcomes[2], outcomes[2], outcomes[2]],
                'X3 existence oracle: a crossed or archived link is told apart from a dangling one',
              );
            },
          );

          await t.test(
            'a pending limit change serializes with the move: commit refuses, rollback keeps the limit (A6)',
            async () => {
              const account_table = await tableOf(homeAccount);
              const column = await pool.query<{ key: string }>(
                `SELECT key FROM north_star_module."${account_table}" t, jsonb_each_text(to_jsonb(t))
                  WHERE record_id = $1 AND value ~ '^100(\\.0+)?$'`,
                [homeAccount],
              );
              assert.equal(column.rowCount, 1, JSON.stringify(column.rows));
              const limitColumn = column.rows[0]!.key;
              const race = async (
                end: 'COMMIT' | 'ROLLBACK',
              ): Promise<Outcome> => {
                const record = await createJob(
                  COMPANY,
                  homeAccount,
                  80,
                  'Signed',
                );
                const writer = await pool.connect();
                let ended = false;
                try {
                  await writer.query('BEGIN');
                  await writer.query(
                    'SET LOCAL session_replication_role = replica',
                  );
                  await writer.query(
                    `UPDATE north_star_module."${account_table}" SET "${limitColumn}" = 50 WHERE record_id = $1`,
                    [homeAccount],
                  );
                  const pending = move('ship', record);
                  // The move reads the account FOR SHARE, so it waits here.
                  let waited = false;
                  for (
                    let attempt = 0;
                    attempt < 200 && !waited;
                    attempt += 1
                  ) {
                    const blocked = await pool.query(
                      `SELECT 1 FROM pg_stat_activity
                        WHERE wait_event_type = 'Lock' AND pid <> pg_backend_pid()
                          AND query ILIKE '%FOR SHARE%'`,
                    );
                    waited = Boolean(blocked.rowCount);
                    if (!waited) await new Promise((r) => setTimeout(r, 50));
                  }
                  assert.ok(
                    waited,
                    'X3 lock: the move did not wait for the pending limit',
                  );
                  await writer.query(end);
                  ended = true;
                  return await pending;
                } finally {
                  // Never return a client holding the account lock.
                  if (!ended) await writer.query('ROLLBACK').catch(() => {});
                  writer.release();
                }
              };
              assert.deepEqual(
                await race('COMMIT'),
                refused(message),
                'X3 stale read: the move used the limit a committed change lowered',
              );
              const reset = await pool.connect();
              try {
                await reset.query('BEGIN');
                await reset.query(
                  'SET LOCAL session_replication_role = replica',
                );
                await reset.query(
                  `UPDATE north_star_module."${account_table}" SET "${limitColumn}" = 100 WHERE record_id = $1`,
                  [homeAccount],
                );
                await reset.query('COMMIT');
              } finally {
                reset.release();
              }
              assert.equal(
                (await race('ROLLBACK')).code,
                'accepted:succeeded',
                'X3 dirty read: the move used a rolled-back limit',
              );
            },
          );

          await t.test(
            'a task line finishes only once its header has shipped (A7, A8)',
            async () => {
              const header = await createJob(
                COMPANY,
                homeAccount,
                10,
                'Signed',
              );
              const created = await world.invoke('custom_job_lines_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: { [lineNumber]: '1', [lineNote]: 'Load' },
                relations: { [PARENT]: header.recordId },
              });
              assert.ok(created.readBack, JSON.stringify(created));
              const finish = (record: { recordId: string; revision: number }) =>
                outcomeOf(() =>
                  world.invoke('custom_job_lines_action_finish', {
                    recordId: record.recordId,
                    expectedRevision: record.revision,
                  }),
                );
              assert.deepEqual(
                await finish(created.readBack),
                refused(lineMessage),
                'X3 linked state: a line finished while its job was Open',
              );
              assert.equal(
                (await move('ship', header)).code,
                'accepted:succeeded',
              );
              assert.equal(
                (await finish(created.readBack)).code,
                'accepted:succeeded',
              );
            },
          );

          await t.test(
            'only a published photo of this very job is evidence (A9)',
            async () => {
              const shippedJob = async () => {
                const record = await createJob(
                  COMPANY,
                  homeAccount,
                  10,
                  'Signed',
                );
                assert.equal(
                  (await move('ship', record)).code,
                  'accepted:succeeded',
                );
                return {
                  recordId: record.recordId,
                  revision: record.revision + 1,
                };
              };
              const [tenantId, environmentId, principalId] =
                await app.runtime.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  async (view) => [
                    view.tenantId,
                    view.environmentId,
                    view.principalId,
                  ],
                );
              const release = (
                await pool.query<{ release_id: string }>(
                  'SELECT release_id FROM platform.active_release_pointers WHERE tenant_id = $1 AND environment_id = $2',
                  [tenantId, environmentId],
                )
              ).rows[0]!.release_id;
              const bytes = Buffer.from(`photo-${randomUUID()}`);
              const digest = createHash('sha256').update(bytes).digest('hex');
              await pool.query(
                `INSERT INTO platform.document_blobs (tenant_id, environment_id, owner_scope, digest, content_type, bytes)
                 VALUES ($1, $2, $3, $4, 'image/png', $5)`,
                [tenantId, environmentId, COMPANY, digest, bytes],
              );
              const stage = (recordId: string) => {
                const upload = randomUUID();
                return pool
                  .query(
                    `INSERT INTO platform.document_upload_staging (tenant_id, environment_id, upload_id, principal_id, owner_scope, entity_id, record_id, field_id, file_name, content_type, digest, bytes)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'photo.png', 'image/png', $9, $10)`,
                    [
                      tenantId,
                      environmentId,
                      upload,
                      principalId,
                      COMPANY,
                      job,
                      recordId,
                      jobPhoto,
                      digest,
                      bytes,
                    ],
                  )
                  .then(() => upload);
              };
              const publish = async (recordId: string) => {
                const upload = await stage(recordId);
                await pool.query(
                  `INSERT INTO platform.document_versions (tenant_id, environment_id, link_id, version_id, upload_id, owner_scope, digest, entity_id, record_id, record_revision, field_id, file_name, actor_id, release_id, scan_policy_version)
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 1, $10, 'photo.png', $11, $12, 'fixture/v1')`,
                  [
                    tenantId,
                    environmentId,
                    randomUUID(),
                    randomUUID(),
                    upload,
                    COMPANY,
                    digest,
                    job,
                    recordId,
                    jobPhoto,
                    principalId,
                    release,
                  ],
                );
              };
              const staged = await shippedJob();
              await stage(staged.recordId);
              await refusedWithoutWrite(
                'deliver',
                staged,
                refused(photoMessage),
                'X3 evidence: a staged upload counted as a published photo',
              );
              const other = await shippedJob();
              const own = await shippedJob();
              await publish(other.recordId);
              await refusedWithoutWrite(
                'deliver',
                own,
                refused(photoMessage),
                'X3 evidence: another job’s photo counted for this job',
              );
              await publish(own.recordId);
              assert.equal(
                (await move('deliver', own)).code,
                'accepted:succeeded',
              );
            },
          );

          await t.test(
            'without company read scope in B the link is never read and an empty one tells nothing (A4, A5)',
            async () => {
              // Arrange B's jobs while the manager still reads B.
              const linkedB = await createJob(
                otherCompany,
                foreignAccount,
                500,
                'Signed',
              );
              const emptyB = await createJob(otherCompany, null, 10, 'Signed');
              const linkedForHold = await createJob(
                otherCompany,
                foreignAccount,
                500,
                'Signed',
              );
              const [tenantId, environmentId, principalId] =
                await app.runtime.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  async (view) => [
                    view.tenantId,
                    view.environmentId,
                    view.principalId,
                  ],
                );
              // Keep every record permission tenant-wide; move ONLY the
              // company read scope to a role the manager holds in A.
              const moved = await pool.query(
                `UPDATE platform.current_policy_permission_grants AS g
                    SET revoked_at = transaction_timestamp()
                   FROM platform.current_policy_memberships AS m
                  WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
                    AND m.revoked_at IS NULL
                    AND (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
                    AND g.permission_id = $4 AND g.revoked_at IS NULL
                  RETURNING g.resource_id`,
                [tenantId, environmentId, principalId, READ_SCOPE],
              );
              assert.ok(moved.rowCount, 'the manager held company read scope');
              const roleId = randomUUID();
              await pool.query(
                `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
                 VALUES ($1, $2, $3, 'x3-read-scope-a')`,
                [tenantId, environmentId, roleId],
              );
              await pool.query(
                `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
                 VALUES ($1, $2, $3, $4, $5)`,
                [
                  tenantId,
                  environmentId,
                  roleId,
                  READ_SCOPE,
                  moved.rows[0]!.resource_id,
                ],
              );
              await pool.query(
                `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
                 VALUES ($1, $2, $3, $4, $5, $6)`,
                [
                  tenantId,
                  environmentId,
                  randomUUID(),
                  principalId,
                  roleId,
                  COMPANY,
                ],
              );
              // In A the read scope holds: the guard reads and decides.
              const inA = await createJob(COMPANY, homeAccount, 50, 'Signed');
              assert.equal(
                (await move('ship', inA)).code,
                'accepted:succeeded',
              );
              // In B: B's limit (1000) would admit 500, but it is never read.
              assert.deepEqual(
                await move('ship', linkedB),
                refused(message),
                'X3 read scope: a job in B read its account without company read scope',
              );
              // A5: under the same denial an empty link is unreadable, exactly
              // as a populated one, even where the own term is TRUE.
              const empty = await move('hold', emptyB);
              const populated = await move('hold', linkedForHold);
              assert.deepEqual(
                populated,
                refused(holdMessage),
                JSON.stringify(populated),
              );
              assert.deepEqual(
                empty,
                populated,
                'X3 absence before authority: an empty link passed where a populated one refused',
              );
            },
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
