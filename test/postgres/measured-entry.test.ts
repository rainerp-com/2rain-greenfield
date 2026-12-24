// postgres-suite: postgres-273 (estimate 159 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  ensureScope,
  provisionLocalDemoAuthorization,
  parseCompiledApplication,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { releasePolicyBindings } from '../../packages/postgres-provider/src/serving-gateways.js';
import { releaseVerificationBinding } from '../../packages/postgres-provider/src/release-verification-service.js';
import { assertNoLiveRowsUnderSwap } from '../../packages/postgres-provider/src/derived-value-admission.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  cut,
  visit,
  measuredFixture,
} from '../helpers/measured-entry-fixture.js';
import type { PoolClient } from 'pg';
import { lockWaiters } from '../helpers/line-totals-suite.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  withEphemeralPostgres,
  LINEAGE_INSTALL_VOLUME,
} from '../helpers/postgres.js';

test(
  'Measured entries retain the exact accepted revision in two unrelated records',
  { timeout: 900_000 },
  async (t) => {
    const fixture = measuredFixture();
    const baseOnly = measuredFixture(true);
    const ancestor = rentalApplication(baseOnly.authored, baseOnly.bindings);
    const head = rentalApplication(
      fixture.authored,
      fixture.bindings,
      parseCompiledApplication(ancestor).application.compiled,
    );
    const application = {
      schemaVersion: 'northstar.web:compiled-application-release/v2',
      bootstrap: ancestor.bootstrap,
      applications: [ancestor.application, head.application],
    };
    await withEphemeralPostgres(
      'measured-entry',
      async ({ pool, connection }) => {
        const client = await pool.connect();
        try {
          await runMigrations(client, await loadMigrations('db/migrations'));
        } finally {
          client.release();
        }
        const scope = await ensureScope(pool, 'measured-entry', 'production');
        const parsed = parseCompiledApplication(application);
        const policy = releasePolicyBindings(
          parsed.application.normalizedDefinitionBytes,
          true,
        );
        await provisionLocalDemoAuthorization(pool, scope.runtime, policy);
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        const runtime = await startRuntime(databaseUrl, 'measured-entry', {
          compiledApplication: application,
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const plan = releaseVerificationBinding(
            parsed.application.compiled,
          ).plan;
          const rows = await pool.query<{ scenario_id: string }>(
            'SELECT r.scenario_id FROM platform.release_verification_results r JOIN platform.release_verification_evidence e USING (tenant_id,environment_id,verification_evidence_id) WHERE e.tenant_id=$1 AND e.environment_id=$2 AND e.release_root=$3',
            [
              scope.runtime.tenantId,
              scope.runtime.environmentId,
              parsed.application.compiled.releaseRoot,
            ],
          );
          const executed = new Set(rows.rows.map((r) => r.scenario_id));
          for (const b of [cut, visit]) {
            const planned = plan.scenarios.filter(
              (scenario) => scenario.entityId === b.entityId,
            );
            assert.ok(
              planned.some((scenario) => scenario.kind === 'coupledRecord'),
            );
            assert.ok(
              planned.every((scenario) => executed.has(scenario.scenarioId)),
              'a measured type was admitted on derived evidence',
            );
          }
          const save = async (
            local: string,
            values: Record<string, string>,
            relations: Record<string, string> = {},
            shared = false,
          ) => {
            const data = {
              recordId: randomUUID(),
              values,
              relations,
              ...(shared ? {} : { legalEntityId: COMPANY }),
            };
            const outcome = await world.invoke(
              'custom_' + local + '_create',
              data,
            );
            assert.equal(outcome.outcome, 'succeeded');
            return outcome.readBack!;
          };
          const u = cut.unit,
            c = cut.conversion,
            o = cut.owner!;
          const base = await save(
            'measure',
            { [u.codeId]: 'EA', [u.labelId]: 'Each', [u.placesId]: '0' },
            {},
            true,
          );
          const box = await save(
            'measure',
            { [u.codeId]: 'BOX', [u.labelId]: 'Box', [u.placesId]: '0' },
            {},
            true,
          );
          const owner = await save('specification', {
            'northstar.app:field.custom_specification_name': 'Fitting',
            [o.baseCodeId]: 'EA',
          });
          const command = (
            b: typeof cut,
            local: string,
            qty: string,
            symbol: string,
          ) => ({
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              ['northstar.app:field.custom_' + local + '_name']: 'Trial',
              [b.enteredCodeId]: symbol,
              [b.enteredFieldId]: qty,
            },
            relations: { [b.owner!.relationId]: owner.recordId },
          });
          const reject = async (
            action: Promise<unknown>,
            code: string,
            claim: string,
          ) => {
            await assert.rejects(
              action,
              (e: Error & { code?: string }) => e.code === code,
              claim,
            );
          };
          await reject(
            world.invoke(
              'custom_cut_ticket_create',
              command(cut, 'cut_ticket', '0', 'BOX'),
            ),
            'UNIT_CONVERSION_UNAVAILABLE',
            'zero hid a missing rule',
          );
          await t.test(
            'a missing conversion on the live generation refuses without saving',
            async () => {
              const generation = async () =>
                (
                  await pool.query(
                    'SELECT pointer_id, release_id, fence FROM platform.active_release_pointers WHERE tenant_id=$1 AND environment_id=$2',
                    [scope.runtime.tenantId, scope.runtime.environmentId],
                  )
                ).rows;
              const before = await generation();
              assert.equal(before.length, 1);
              assert.equal(before[0].release_id, runtime.activeReleaseId);
              const input = command(cut, 'cut_ticket', '2', 'BOX');
              const key = randomUUID();
              await reject(
                world.invoke('custom_cut_ticket_create', input, {
                  idempotencyKey: key,
                }),
                'UNIT_CONVERSION_UNAVAILABLE',
                'a missing BOX to EA conversion lost its unit-specific refusal',
              );
              assert.deepEqual(await generation(), before);
              assert.equal(
                (
                  await pool.query(
                    'SELECT 1 FROM north_star_module."' +
                      physicalNameFor('table', cut.entityId) +
                      '" WHERE record_id=$1',
                    [input.recordId],
                  )
                ).rowCount,
                0,
              );
              assert.equal(
                (
                  await pool.query(
                    'SELECT 1 FROM platform.semantic_operation_receipts WHERE idempotency_key=$1',
                    [key],
                  )
                ).rowCount,
                0,
              );
            },
          );
          const active = runtime.activeReleaseId;
          const old = (
            await pool.query(
              'SELECT release_id FROM platform.tenant_releases WHERE tenant_id=$1 AND environment_id=$2 AND content_hash=$3',
              [
                scope.runtime.tenantId,
                scope.runtime.environmentId,
                parsed.applications[0]!.compiled.releaseRoot,
              ],
            )
          ).rows[0].release_id;
          const lockPointer = async (client: PoolClient) => {
            await client.query('BEGIN');
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
              [
                scope.runtime.tenantId,
                scope.runtime.environmentId,
                scope.runtime.principalId,
              ],
            );
            return (
              await client.query(
                'SELECT release_id FROM platform.active_release_pointers WHERE tenant_id=$1 AND environment_id=$2 FOR UPDATE',
                [scope.runtime.tenantId, scope.runtime.environmentId],
              )
            ).rows[0].release_id as string;
          };
          const move = async (client: PoolClient, from: string, to: string) => {
            await assertNoLiveRowsUnderSwap(client, scope.runtime, from, to);
            const changed = await client.query(
              'UPDATE platform.active_release_pointers SET release_id=$3,fence=fence+1 WHERE tenant_id=$1 AND environment_id=$2 AND release_id=$4',
              [scope.runtime.tenantId, scope.runtime.environmentId, to, from],
            );
            assert.equal(changed.rowCount, 1);
            await client.query('COMMIT');
          };
          const createIdentity = () =>
            world.invoke(
              'custom_cut_ticket_create',
              command(cut, 'cut_ticket', '0', 'EA'),
            );
          const gate = await pool.connect();
          const holdingUnit = await pool.connect();
          let identity;
          try {
            // The writer's shared pointer lock outlives its blocked unit read.
            await holdingUnit.query('BEGIN');
            await holdingUnit.query(
              'SELECT record_id FROM north_star_module."' +
                physicalNameFor('table', u.entityId) +
                '" WHERE record_id=$1 FOR UPDATE',
              [base.recordId],
            );
            const saving = createIdentity();
            void saving.catch(() => {});
            await Promise.race([
              lockWaiters(pool, 1),
              saving.then(() => {
                throw new Error('writer bypassed the locked unit');
              }),
            ]);
            const rollingBack = lockPointer(gate).then((from) =>
              move(gate, from, old),
            );
            void rollingBack.catch(() => {});
            await lockWaiters(pool, 2);
            await holdingUnit.query('COMMIT');
            identity = await saving;
            await reject(
              rollingBack,
              'UNIT_ENTRY_ROLLBACK_REFUSED',
              'swap missed the last accepted measured write',
            );
          } finally {
            await holdingUnit.query('ROLLBACK');
            holdingUnit.release();
            await gate.query('ROLLBACK');
            gate.release();
          }
          assert.equal(
            identity.readBack?.values[cut.evidence.direction],
            'identity',
          );
          assert.equal(Number(identity.readBack?.values[cut.fieldId]), 0);
          const countReceipts = async () =>
            (
              await pool.query(
                'SELECT count(*)::int AS n FROM platform.semantic_operation_receipts WHERE tenant_id=$1 AND environment_id=$2',
                [scope.runtime.tenantId, scope.runtime.environmentId],
              )
            ).rows[0].n;
          const rule = (
            n: string,
            d: string,
            reverse: boolean,
            specific: boolean,
          ) =>
            save(
              'ratio',
              {
                'northstar.app:field.custom_ratio_name': 'Scale',
                [c.numeratorId]: n,
                [c.denominatorId]: d,
              },
              {
                [c.fromRelationId]: reverse ? base.recordId : box.recordId,
                [c.toRelationId]: reverse ? box.recordId : base.recordId,
                ...(specific ? { [c.ownerRelationId!]: owner.recordId } : {}),
              },
            );
          const other = randomUUID(),
            foreignOwner = randomUUID();
          await world.invoke('legal_entity_create', {
            recordId: other,
            values: {
              'northstar.app:field.legal_entity_code': 'OTHER',
              'northstar.app:field.legal_entity_name': 'Other company',
              'northstar.app:field.legal_entity_status':
                'northstar.app:option.legal_entity_status_active',
              'northstar.app:field.legal_entity_is_default': false,
            },
          });
          await world.invoke('custom_specification_create', {
            recordId: foreignOwner,
            legalEntityId: other,
            values: {
              'northstar.app:field.custom_specification_name':
                'Other specification',
              [o.baseCodeId]: 'EA',
            },
          });
          await world.invoke('custom_ratio_create', {
            recordId: randomUUID(),
            legalEntityId: other,
            relations: {
              [c.fromRelationId]: box.recordId,
              [c.toRelationId]: base.recordId,
            },
            values: {
              'northstar.app:field.custom_ratio_name': 'Foreign conversion',
              [c.numeratorId]: '37',
              [c.denominatorId]: '1',
            },
          });
          const unavailable = async (
            symbol: string,
            who: string = owner.recordId,
          ) => {
            const input = command(cut, 'cut_ticket', '2', symbol);
            input.relations[o.relationId] = who;
            try {
              await world.invoke('custom_cut_ticket_create', input);
            } catch (error) {
              const e = error as Error & {
                code: string;
                subjectId: unknown;
                details: unknown;
              };
              return JSON.stringify([
                e.code,
                e.message,
                e.subjectId,
                e.details,
              ]);
            }
            return 'accepted';
          };
          const refused = JSON.stringify([
            'UNIT_CONVERSION_UNAVAILABLE',
            'Unavailable',
            null,
            {},
          ]);
          assert.equal(
            await unavailable('BOX'),
            refused,
            'a conversion crossed companies',
          );
          assert.equal(await unavailable('UNKNOWN'), refused);
          assert.equal(
            await unavailable('ea'),
            refused,
            'unit codes were case folded',
          );
          assert.equal(
            await unavailable('Each'),
            refused,
            'a label was treated as identity',
          );
          await world.invoke('custom_measure_update', {
            recordId: base.recordId,
            expectedRevision: 1,
            patch: { [u.placesId]: '1' },
          });
          const fractional = await world.invoke(
            'custom_cut_ticket_create',
            command(cut, 'cut_ticket', '0.5', 'EA'),
          );
          await world.invoke('custom_measure_update', {
            recordId: base.recordId,
            expectedRevision: 2,
            patch: { [u.placesId]: '0' },
          });
          const preserved = await world.invoke('custom_cut_ticket_update', {
            recordId: fractional.readBack!.recordId,
            expectedRevision: 1,
            patch: { 'northstar.app:field.custom_cut_ticket_name': 'Reopened' },
          });
          assert.equal(Number(preserved.readBack?.values[cut.fieldId]), 0.5);
          assert.equal(
            preserved.readBack?.values[cut.evidence.basePlaces],
            '1',
          );
          await reject(
            world.invoke(
              'custom_cut_ticket_create',
              command(cut, 'cut_ticket', '0.5', 'EA'),
            ),
            'UNIT_CONVERSION_NOT_EXACT',
            'a fresh write ignored the new places',
          );

          const foreign = await ensureScope(
            pool,
            'measured-other',
            'production',
          );
          const unitTable = physicalNameFor('table', u.entityId);
          const columns = [u.codeId, u.placesId, u.labelId].map(
            (id) => '"' + physicalNameFor('column', id) + '"',
          );
          await pool.query(
            'INSERT INTO north_star_module."' +
              unitTable +
              '" (tenant_id,environment_id,record_id,' +
              columns.join(',') +
              ') VALUES ($1,$2,$3,$4,$5,$6)',
            [
              foreign.runtime.tenantId,
              foreign.runtime.environmentId,
              randomUUID(),
              'FOREIGN-UNIT',
              '0',
              'Foreign',
            ],
          );
          assert.equal(await unavailable('FOREIGN-UNIT'), refused);

          assert.equal(await unavailable('EA', foreignOwner), refused);
          assert.equal(await unavailable('EA', randomUUID()), refused);
          const unused = await save(
            'measure',
            {
              [u.codeId]: 'RETIRED',
              [u.labelId]: 'Archived',
              [u.placesId]: '0',
            },
            {},
            true,
          );
          await world.invoke('custom_measure_archive', {
            recordId: unused.recordId,
            expectedRevision: 1,
          });
          assert.equal(await unavailable('RETIRED'), refused);
          await reject(
            save(
              'measure',
              {
                [u.codeId]: 'RETIRED',
                [u.labelId]: 'Replacement',
                [u.placesId]: '0',
              },
              {},
              true,
            ),
            'UNIT_CODE_RESERVED',
            'an archived identity was reused',
          );
          const third = await rule('1', '3', false, false);
          const trial = command(cut, 'cut_ticket', '1', 'BOX');
          const pre = await countReceipts();
          await reject(
            world.invoke('custom_cut_ticket_create', trial, {
              channel: 'AGENT',
            }),
            'UNIT_CONVERSION_NOT_EXACT',
            'a recurring quantity was accepted',
          );
          assert.equal(
            (
              await pool.query(
                'SELECT record_id FROM north_star_module."' +
                  physicalNameFor('table', cut.entityId) +
                  '" WHERE record_id=$1',
                [trial.recordId],
              )
            ).rowCount,
            0,
          );
          assert.equal(
            await countReceipts(),
            pre,
            'a refused conversion emitted a receipt',
          );
          const exact = await world.invoke(
            'custom_cut_ticket_create',
            command(cut, 'cut_ticket', '3', 'BOX'),
            { channel: 'AGENT' },
          );
          assert.equal(Number(exact.readBack?.values[cut.fieldId]), 1);
          const edit = (q: string) =>
            world.invoke(
              'custom_cut_ticket_update',
              {
                recordId: identity.readBack!.recordId,
                expectedRevision: 1,
                patch: { [cut.enteredFieldId]: q, [cut.enteredCodeId]: 'BOX' },
              },
              { channel: 'AGENT' },
            );
          await reject(
            edit('1'),
            'UNIT_CONVERSION_NOT_EXACT',
            'an inexact patch was accepted',
          );
          const edited = await edit('6');
          assert.equal(Number(edited.readBack?.values[cut.fieldId]), 2);

          await world.invoke('custom_ratio_archive', {
            recordId: third.recordId,
            expectedRevision: 1,
          });
          await rule('12', '1', false, false);
          const preferred = await rule('1', '24', true, true);
          await reject(
            rule('24', '1', false, true),
            'UNIT_CONVERSION_AMBIGUOUS',
            'opposite live rules were admitted',
          );
          for (const [binding, local] of [
            [cut, 'cut_ticket'],
            [visit, 'pump_visit'],
          ] as const) {
            const caller = command(binding, local, '2', 'BOX'),
              key = randomUUID();
            const create = () =>
              world.invoke('custom_' + local + '_create', caller, {
                idempotencyKey: key,
              });
            const accepted = await create();
            assert.equal(
              Number(accepted.readBack?.values[binding.fieldId]),
              48,
              'a company rule displaced a more specific reverse rule',
            );
            assert.equal(
              accepted.readBack?.values[binding.evidence.sourceId],
              preferred.recordId,
            );
            assert.equal(
              accepted.readBack?.values[binding.evidence.numerator],
              '24',
            );
            await reject(
              world.invoke('custom_' + local + '_update', {
                recordId: caller.recordId,
                expectedRevision: 1,
                patch: { [binding.fieldId]: '60' },
              }),
              'UNIT_ENTRY_GROUP_INVALID',
              'base diverged from saved evidence',
            );
            if (binding === cut) {
              const overflowing = command(
                cut,
                'cut_ticket',
                '5000000000000000000',
                'BOX',
              );
              const beforeOverflow = await countReceipts();
              await reject(
                world.invoke('custom_cut_ticket_create', overflowing),
                'UNIT_QUANTITY_OUT_OF_RANGE',
                'a stock overflow reached storage',
              );
              assert.equal(
                (
                  await pool.query(
                    'SELECT record_id FROM north_star_module."' +
                      physicalNameFor('table', cut.entityId) +
                      '" WHERE record_id=$1',
                    [overflowing.recordId],
                  )
                ).rowCount,
                0,
              );
              assert.equal(await countReceipts(), beforeOverflow);
            }
            if (binding === visit) {
              await world.invoke('custom_ratio_update', {
                recordId: preferred.recordId,
                expectedRevision: 1,
                patch: { [c.denominatorId]: '30' },
              });
              const fresh = await world.invoke(
                'custom_pump_visit_create',
                command(visit, 'pump_visit', '2', 'BOX'),
              );
              assert.equal(Number(fresh.readBack?.values[visit.fieldId]), 60);
              await world.invoke('custom_pump_visit_archive', {
                recordId: fresh.readBack!.recordId,
                expectedRevision: 1,
              });
              await world.invoke('custom_ratio_archive', {
                recordId: preferred.recordId,
                expectedRevision: 2,
              });
              const replay = await create();
              assert.deepEqual(
                replay.trust,
                accepted.trust,
                'retry emitted a new receipt',
              );
              assert.equal(
                Number(replay.readBack?.values[binding.fieldId]),
                48,
                'retry used current configuration',
              );
              const unrelated = await world.invoke(
                'custom_' + local + '_update',
                {
                  recordId: caller.recordId,
                  expectedRevision: 1,
                  patch: {
                    ['northstar.app:field.custom_' + local + '_name']:
                      'Changed note',
                  },
                },
              );
              assert.equal(
                Number(unrelated.readBack?.values[binding.fieldId]),
                48,
                'an unrelated patch restated quantity',
              );
            }
          }
          await world.invoke('custom_specification_update', {
            recordId: owner.recordId,
            expectedRevision: 1,
            patch: { [o.baseCodeId]: 'BOX' },
          });
          const remeasured = await world.invoke(
            'custom_cut_ticket_create',
            command(cut, 'cut_ticket', '1', 'BOX'),
          );
          assert.equal(remeasured.readBack?.values[cut.baseCodeId], 'BOX');
          assert.equal(Number(remeasured.readBack?.values[cut.fieldId]), 1);
          const oldBasis = await world.invoke('custom_cut_ticket_update', {
            recordId: fractional.readBack!.recordId,
            expectedRevision: 2,
            patch: {
              'northstar.app:field.custom_cut_ticket_name': 'Retained basis',
            },
          });
          assert.equal(oldBasis.readBack?.values[cut.baseCodeId], 'EA');
          assert.equal(Number(oldBasis.readBack?.values[cut.fieldId]), 0.5);
          await world.invoke('custom_specification_update', {
            recordId: owner.recordId,
            expectedRevision: 2,
            patch: { [o.baseCodeId]: 'EA' },
          });
          // Archive every converted business row before probing the previous release.
          for (const [b, local] of [
            [cut, 'cut_ticket'],
            [visit, 'pump_visit'],
          ] as const) {
            const live = await pool.query(
              'SELECT record_id,revision FROM north_star_module."' +
                physicalNameFor('table', b.entityId) +
                '" WHERE archived_at IS NULL AND tenant_id=$1 AND environment_id=$2',
              [scope.runtime.tenantId, scope.runtime.environmentId],
            );
            for (const row of live.rows)
              await world.invoke('custom_' + local + '_archive', {
                recordId: row.record_id,
                expectedRevision: Number(row.revision),
              });
          }
          const swap = await pool.connect();
          try {
            assert.equal(await lockPointer(swap), active);
            await reject(
              assertNoLiveRowsUnderSwap(swap, scope.runtime, active, old),
              'UNIT_ENTRY_ROLLBACK_REFUSED',
              'rollback ignored archived measured entries',
            );
          } finally {
            await swap.query('ROLLBACK');
            swap.release();
          }
          const restored = await world.invoke('custom_cut_ticket_restore', {
            recordId: exact.readBack!.recordId,
            expectedRevision: 2,
          });
          assert.equal(Number(restored.readBack?.values[cut.fieldId]), 1);
          assert.equal(
            restored.readBack?.values[cut.evidence.denominator],
            '3',
          );
          await pool.query(
            'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL',
            [
              scope.runtime.tenantId,
              scope.runtime.environmentId,
              'northstar.app:permission.custom_ratio_read',
            ],
          );
          assert.equal(
            await unavailable('BOX'),
            refused,
            'a hidden conversion was used',
          );
          await pool.query(
            'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3',
            [
              scope.runtime.tenantId,
              scope.runtime.environmentId,
              'northstar.app:permission.custom_ratio_read',
            ],
          );
          await pool.query(
            'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3',
            [
              scope.runtime.tenantId,
              scope.runtime.environmentId,
              'northstar.app:permission.custom_measure_read',
            ],
          );
          assert.equal(
            await unavailable('EA'),
            refused,
            'a hidden unit was used',
          );
          assert.equal(await unavailable('UNKNOWN'), refused);
          await pool.query(
            'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3',
            [
              scope.runtime.tenantId,
              scope.runtime.environmentId,
              'northstar.app:permission.custom_measure_read',
            ],
          );
          // Explicit clears make the rollback eligible. No subsequent command
          // depends on serving an unverified physical generation.
          for (const [b, local] of [
            [cut, 'cut_ticket'],
            [visit, 'pump_visit'],
          ] as const) {
            const paired = await pool.query(
              'SELECT record_id,revision,archived_at FROM north_star_module."' +
                physicalNameFor('table', b.entityId) +
                '" WHERE tenant_id=$1 AND environment_id=$2 AND "' +
                physicalNameFor('column', b.enteredCodeId) +
                '" IS NOT NULL',
              [scope.runtime.tenantId, scope.runtime.environmentId],
            );
            for (const row of paired.rows) {
              let revision = Number(row.revision);
              if (row.archived_at) {
                const restored = await world.invoke(
                  'custom_' + local + '_restore',
                  { recordId: row.record_id, expectedRevision: revision },
                );
                revision = restored.readBack!.revision;
              }
              await world.invoke('custom_' + local + '_update', {
                recordId: row.record_id,
                expectedRevision: revision,
                patch: {
                  [b.fieldId]: '1',
                  [b.enteredFieldId]: null,
                  [b.enteredCodeId]: null,
                },
              });
            }
          }
          const lastSwap = await pool.connect();
          try {
            // A writer with a pinned view must lose to a committed release swap.
            assert.equal(await lockPointer(lastSwap), active);
            const stale = reject(
              createIdentity(),
              'MODULE_WRITE_RELEASE_MOVED',
              'an old writer committed past the swap',
            );
            void stale.catch(() => {});
            await lockWaiters(pool, 1);
            await move(lastSwap, active, old);
            await stale;
          } finally {
            await lastSwap.query('ROLLBACK');
            lastSwap.release();
          }
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
