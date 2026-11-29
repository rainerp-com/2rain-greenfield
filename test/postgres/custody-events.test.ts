// postgres-suite: postgres-3 (estimate 10 s)
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { PostgresTrustService } from '../../packages/postgres-provider/src/trust/postgres-trust-service.js';
import { TrustedActorEnvelopeIssuer } from '../../packages/postgres-provider/src/trust/trusted-actor-envelope.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../packages/platform-runtime/src/trust/contracts.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

test('custody event storage', async (t) => {
  await withEphemeralPostgres(
    'custody-events',
    async ({ connection, pool }) => {
      const admin = await pool.connect();
      const issuer = new pg.Pool({
        ...connection,
        user: 'north_star_approval_issuer',
      });
      const runtime = new pg.Pool({
        ...connection,
        user: 'north_star_runtime',
      });
      try {
        await runMigrations(admin, await loadMigrations('db/migrations'));
        const tenantId = randomUUID(),
          environmentId = randomUUID(),
          principalId = randomUUID();
        const company = randomUUID(),
          releaseId = randomUUID(),
          revision = randomUUID();
        const releaseContentHash = 'a'.repeat(64);
        await admin.query(
          "INSERT INTO platform.tenants(id,slug) VALUES ($1,'custody')",
          [tenantId],
        );
        await admin.query(
          "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'custody')",
          [tenantId, environmentId],
        );
        await admin.query(
          `INSERT INTO platform.app_package_revisions(tenant_id,revision_id,schema_version,language_version,normalization_profile_version,
        canonicalization_profile_version,hash_algorithm,content_hash,desired_state,provenance,created_by)
        VALUES($1,$2,'v6','v6','v1','v1','sha256',repeat('d',64),convert_to('{}','UTF8'),'firstParty',$3)`,
          [tenantId, revision, principalId],
        );
        await admin.query(
          `INSERT INTO platform.release_artifact_blobs VALUES($1,'releaseManifest','fixture',
        'application/vnd.northstar.canonical+json',convert_to('{}','UTF8'),2)`,
          [releaseContentHash],
        );
        await admin.query(
          `INSERT INTO platform.tenant_releases(tenant_id,environment_id,release_id,app_package_revision_id,compiler_version,
        compiler_semantic_profile_version,output_protocol_version,content_hash,compiler_attestation_digest,verification_evidence_id,created_by)
        VALUES($1,$2,$3,$4,'compiler/v1','profile/v1','protocol/v1',$5,repeat('b',64),gen_random_uuid(),$6)`,
          [
            tenantId,
            environmentId,
            releaseId,
            revision,
            releaseContentHash,
            principalId,
          ],
        );
        const fence = (
          await admin.query<{ fence: string }>(
            `UPDATE platform.active_release_pointers SET release_id=$3,fence=fence+1
        WHERE tenant_id=$1 AND environment_id=$2 RETURNING fence`,
            [tenantId, environmentId, releaseId],
          )
        ).rows[0]!.fence;
        const epoch =
          (
            await admin.query<{ version: string }>(
              `SELECT policy_version::text AS version FROM platform.current_policy_epochs
        WHERE tenant_id=$1 AND environment_id=$2`,
              [tenantId, environmentId],
            )
          ).rows[0]?.version ?? '0';
        const policyVersion = 'northstar.current-policy/' + epoch;
        const context = await new AuthenticatedRequestEntryAdapter(
          async () => ({ tenantId, environmentId, principalId }),
        ).enter({});
        const actor = await new TrustedActorEnvelopeIssuer({
          async resolve() {
            return {
              approvingHumanId: null,
              delegation: null,
              executionPrincipal: { kind: 'HUMAN', principalId },
              initiatingHumanId: null,
              subject: null,
            };
          },
        }).issue(context);
        const trust = new PostgresTrustService(runtime);
        const holderId = randomUUID(),
          obligorId = randomUUID(),
          kindId = randomUUID();
        const post = async (
          action: 'issue' | 'return' | 'forfeit',
          quantity: number,
          lotId?: string,
          options: {
            company?: string;
            direction?: string;
            lineId?: string;
            date?: string;
            cap?: number;
            skipReceipt?: boolean;
          } = {},
        ) => {
          const grant = randomUUID(),
            idempotencyKey = randomUUID(),
            sourceId = randomUUID();
          const actionId = 'example.office:operation.' + action;
          const date =
            options.date ?? (action === 'issue' ? '2026-11-01' : '2026-11-02');
          const effect = {
            positionType: 'example.office:entity.position',
            partyType: 'example.office:entity.account',
            holderId,
            obligorId,
            kindType: 'example.office:entity.article',
            kindId,
            countUnit: 'each',
            direction: options.direction ?? 'out',
            sourceType: 'example.office:entity.order',
            sourceId,
            lineType: 'example.office:entity.line',
            lineId: options.lineId ?? randomUUID(),
            action,
            quantity,
            lotId,
            effectiveAt: {
              schemaVersion: 'northstar.date-time-value/v1',
              instant: date + 'T08:00:00.000Z',
              civil: date + 'T08:00:00.000',
              zone: 'UTC',
              zoneSource: { kind: 'perRecordIana' },
              offsetSeconds: 0,
              tzdbVersion: '2026a',
            },
            maximumLines: options.cap ?? 100,
            ...(action === 'forfeit' ? { reason: 'Loss confirmed' } : {}),
          };
          const inputDigest = createHash('sha256')
            .update(JSON.stringify(effect))
            .digest('hex');
          const owner = options.company ?? company;
          await issuer.query(
            'SELECT platform.custody_attest($1,$2,$3,$4,$5,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
            [
              grant,
              tenantId,
              environmentId,
              owner,
              principalId,
              releaseId,
              fence,
              policyVersion,
              actionId,
              idempotencyKey,
              inputDigest,
              'UI',
              effect,
            ],
          );
          return (
            await trust.executeIdempotentAcceptedMutation(
              context,
              actor,
              {
                actionId,
                idempotencyKey,
                inputDigest,
                releaseContentHash,
                releaseId,
              },
              async (client) => {
                const row = (
                  await client.query<{
                    event_id: string;
                    position_id: string;
                    invocation_id: string;
                  }>('SELECT * FROM platform.custody_append($1,$2,$3,$4,$5)', [
                    grant,
                    owner,
                    idempotencyKey,
                    inputDigest,
                    effect,
                  ])
                ).rows[0]!;
                return {
                  mutationResult: row,
                  command: {
                    actionId,
                    releaseId,
                    releaseContentHash,
                    correlationId: randomUUID(),
                    causationId: null,
                    channel: 'UI',
                    invocationId: options.skipReceipt
                      ? randomUUID()
                      : row.invocation_id,
                    metadata: {},
                    policy: {
                      schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
                      decision: 'ALLOW',
                      policyVersion,
                      evaluatorVersion: 'fixture/v1',
                      relevantInputs: {},
                    },
                    change: {
                      recordType: effect.sourceType,
                      recordId: sourceId,
                      changeDocumentId: randomUUID(),
                      revision: 1,
                      changes: [
                        {
                          classification: 'INTERNAL',
                          fieldId: 'quantity',
                          oldState: { state: 'ABSENT' },
                          newState: { state: 'VALUE', value: quantity },
                        },
                      ],
                    },
                    event: {
                      eventId: randomUUID(),
                      eventType: 'example.office:event.custody',
                      eventSchemaVersion: 'example.office:v1',
                      payload: {},
                    },
                    outbox: { outboxId: randomUUID(), deduplicationKey: grant },
                  },
                };
              },
            )
          ).mutationResult;
        };

        await t.test(
          'three issued and two returned retain two dated facts and one unit',
          async () => {
            const a = await post('issue', 3);
            await post('return', 2, a.event_id);
            const b = await post('issue', 3, undefined, { direction: 'in' });
            assert.notEqual(b.position_id, a.position_id);
            const history = (
              await admin.query(
                `SELECT principal_id,action,quantity,effective_at->>'instant' AS instant,
          sum(CASE WHEN action='issue' THEN quantity ELSE -quantity END) OVER (ORDER BY (effective_at->>'instant')::timestamptz)::int AS balance
          FROM platform.custody_events WHERE position_id=$1 ORDER BY instant`,
                [a.position_id],
              )
            ).rows;
            assert.deepEqual(history, [
              {
                principal_id: principalId,
                action: 'issue',
                quantity: 3,
                instant: '2026-11-01T08:00:00.000Z',
                balance: 3,
              },
              {
                principal_id: principalId,
                action: 'return',
                quantity: 2,
                instant: '2026-11-02T08:00:00.000Z',
                balance: 1,
              },
            ]);
          },
        );
        await t.test(
          'a return and forfeit compete for the last unit',
          async () => {
            const { event_id } = await post('issue', 1);
            const race = await Promise.allSettled([
              post('return', 1, event_id),
              post('forfeit', 1, event_id),
            ]);
            assert.equal(
              race.filter((r) => r.status === 'fulfilled').length,
              1,
              'two operations retired the same unit',
            );
            assert.match(
              String(race.find((r) => r.status === 'rejected')?.reason),
              /custody\.exceedsIssue/u,
            );
          },
        );
        await t.test(
          'a foreign lot and a missing lot have identical refusals',
          async () => {
            const other = await post('issue', 1, undefined, {
              company: randomUUID(),
            });
            for (const id of [other.event_id, randomUUID()]) {
              await assert.rejects(
                post('return', 1, id),
                { message: 'custody.unavailable' },
                'a foreign lot was distinguishable from an unknown lot',
              );
            }
          },
        );
        await t.test(
          'event rows refuse mutation and require their own consumed grant and receipt',
          async () => {
            const a = await post('issue', 1);
            await assert.rejects(
              admin.query(
                'UPDATE platform.custody_events SET quantity=5 WHERE event_id=$1',
                [a.event_id],
              ),
              /custody\.immutable/u,
              'a recorded event was editable',
            );
            await assert.rejects(
              post('issue', 1, undefined, { skipReceipt: true }),
              /custody\.unverified/u,
              'an event committed without its receipt',
            );
            await assert.rejects(
              runtime.query(
                'INSERT INTO platform.custody_events DEFAULT VALUES',
              ),
              { code: '42501' },
            );
            await assert.rejects(
              admin.query('TRUNCATE platform.custody_events'),
              /custody\.immutable/u,
            );
          },
        );
        await t.test(
          'a full page reserves closing capacity for each lot',
          async () => {
            const first = await post('issue', 2, undefined, { cap: 3 });
            const next = await post('issue', 1, undefined, { cap: 3 });
            assert.notEqual(first.position_id, next.position_id);
            await assert.rejects(
              post('return', 1, first.event_id, { cap: 3, date: '2026-10-01' }),
              /custody\.beforeIssue/u,
            );
            assert.equal(
              (await post('return', 1, first.event_id, { cap: 3 })).position_id,
              first.position_id,
            );
            assert.equal(
              (await post('forfeit', 1, first.event_id, { cap: 3 }))
                .position_id,
              first.position_id,
            );
          },
        );
      } finally {
        admin.release();
        await Promise.all([issuer.end(), runtime.end()]);
      }
    },
  );
});
