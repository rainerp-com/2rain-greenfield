/**
 * X3-GUARDED-MOVES skeleton: a lifecycle move is gated by a guard written in
 * the validation-rule language and bound to the move. It is decided inside
 * the move's transaction, on the STORED row (locked), over one own field
 * ("evidence present": a declared field is non-empty) and one field read
 * through a to-one link by G16's resolver, in the record's own company.
 *
 * Two companies in one tenant. A refused move writes nothing. A link that
 * points into another company, at an archived record or at no record (all
 * planted under the FK, which cannot store them) never satisfies the guard,
 * and all three refuse with the same code and message (no value or existence
 * oracle).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { VALIDATION_NODE_VERSION as schemaVersion } from '../../packages/canonical-model/src/formula-validation.js';
import { fieldComparisonValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const job = `${NS}:entity.custom_job`;
const account = `${NS}:entity.custom_account`;
const jobName = `${NS}:field.custom_job_name`;
const jobWeight = `${NS}:field.custom_job_weight`;
const jobProof = `${NS}:field.custom_job_proof_note`;
const accountName = `${NS}:field.custom_account_name`;
const maxWeight = `${NS}:field.custom_account_max_weight`;
const ship = `${NS}:operation.custom_job_action_ship`;
const message = 'Add the proof note and stay within the account weight.';
const GUARD = 'MODULE_TRANSITION_GUARD_REFUSED';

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

test(
  'a lifecycle move is gated by a guard over the stored row and one link, in its company (X3)',
  { timeout: 900_000 },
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
          const types = await service.draft(
            {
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
                  kind: 'declareLifecycle',
                  entity: job,
                  initial: 'Open',
                  states: [{ label: 'Open' }, { label: 'Shipped' }],
                  transitions: [{ label: 'Ship', from: 'Open', to: 'Shipped' }],
                },
              ],
            },
            'declarativeEditor',
          );
          assert.ok(types.status === 'drafted', JSON.stringify(types));
          await service.approve(types.patchId);
          await service.activate(types.patchId);

          // The guard is one rule in the validation language, bound to the
          // move: proof present AND weight <= the linked account's maximum.
          const target = (await service.targets()).validationTargets?.find(
            (candidate) => candidate.entityId === job,
          );
          const related = target?.relatedFields?.find(
            ({ fieldId }) => fieldId === maxWeight,
          );
          assert.ok(target && related, JSON.stringify(target));
          const comparison = fieldComparisonValidationDraft(target, {
            fieldId: jobWeight,
            operator: 'lessThanOrEqual',
            otherFieldId: maxWeight,
            relationId: related.relationId,
            message,
          });
          const guard = await service.draft(
            {
              ...comparison,
              rule: {
                ...comparison.rule,
                ruleId: `${NS}:rule.custom_job_ship_guard`,
                boundOperationIds: [ship],
                fieldAnchors: [jobProof, jobWeight],
                predicate: {
                  schemaVersion,
                  kind: 'all',
                  terms: [
                    {
                      schemaVersion,
                      kind: 'required',
                      operand: {
                        schemaVersion,
                        kind: 'field',
                        fieldId: jobProof,
                        select: 'value',
                      },
                    },
                    comparison.rule.predicate,
                  ],
                },
              },
            },
            'declarativeEditor',
          );
          assert.ok(guard.status === 'drafted', JSON.stringify(guard));
          await service.approve(guard.patchId);
          await service.activate(guard.patchId);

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
          const createAccount = async (legalEntityId: string, max: number) => {
            const recordId = randomUUID();
            const result = await world.invoke('custom_account_create', {
              recordId,
              legalEntityId,
              values: {
                [accountName]: `Account ${max}`,
                [maxWeight]: String(max),
              },
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return recordId;
          };
          const createJob = async (
            legalEntityId: string,
            accountId: string,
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
              relations: { [related.relationId]: accountId },
            });
            assert.ok(result.readBack, JSON.stringify(result));
            return result.readBack;
          };
          const move = (recordId: string, expectedRevision: number) =>
            outcomeOf(() =>
              world.invoke('custom_job_action_ship', {
                recordId,
                expectedRevision,
              }),
            );
          /** A refused move wrote nothing: same revision, same values. */
          const unchanged = async (record: {
            recordId: string;
            revision: number;
          }) => {
            const after = await world.read('custom_job', record.recordId);
            assert.equal(
              after.revision,
              record.revision,
              'a refused move wrote',
            );
          };

          const homeAccount = await createAccount(COMPANY, 100);
          const foreignAccount = await createAccount(otherCompany, 1000);

          await t.test(
            'own evidence and the linked value decide, in one company',
            async () => {
              // No proof: the own-field condition refuses.
              const bare = await createJob(COMPANY, homeAccount, 50);
              assert.deepEqual(await move(bare.recordId, bare.revision), {
                code: GUARD,
                message,
              });
              await unchanged(bare);
              // Proof added (stored), within the linked maximum: the move runs.
              const proved = await world.invoke('custom_job_update', {
                recordId: bare.recordId,
                expectedRevision: bare.revision,
                patch: { [jobProof]: 'Signed by the receiver' },
              });
              assert.ok(proved.readBack, JSON.stringify(proved));
              assert.equal(
                (await move(proved.readBack.recordId, proved.readBack.revision))
                  .code,
                'accepted:succeeded',
              );
              // Proof present, over A's maximum: the linked condition refuses.
              const heavy = await createJob(
                COMPANY,
                homeAccount,
                150,
                'Signed',
              );
              assert.deepEqual(await move(heavy.recordId, heavy.revision), {
                code: GUARD,
                message,
              });
              await unchanged(heavy);
              // And B's own job reads B's account in B.
              const inB = await createJob(
                otherCompany,
                foreignAccount,
                500,
                'Signed',
              );
              assert.equal(
                (await move(inB.recordId, inB.revision)).code,
                'accepted:succeeded',
              );
            },
          );

          await t.test(
            'a crossed, archived or dangling link never satisfies the guard',
            async () => {
              const archivedAccount = await createAccount(COMPANY, 10_000);
              // Plant what the composite FK and the restrict rule cannot
              // store, so the guard's own predicates are what is tested: a
              // job in A linked to B's account (limit 1000 admits 500), to an
              // archived account in A, and to no record at all.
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
              // Physical names are compiled, so find each table by a row it
              // holds, then the job's link column by its FK to the account.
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
              for (const record of [crossed, archived, dangling]) {
                outcomes.push(await move(record.recordId, record.revision));
                await unchanged(record);
              }
              assert.deepEqual(
                outcomes[0],
                { code: GUARD, message },
                'X3 crossed company: a job in A moved on B’s account',
              );
              assert.deepEqual(
                outcomes[1],
                { code: GUARD, message },
                'X3 archived target: the archived account was read',
              );
              assert.deepEqual(
                outcomes,
                [outcomes[2], outcomes[2], outcomes[2]],
                'X3 existence oracle: a crossed or archived link is told apart from a dangling one',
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
