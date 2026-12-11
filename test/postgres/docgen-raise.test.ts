// postgres-suite: postgres-61 (estimate 360 s)
/**
 * X5-DOCGEN slice 1, Raise, on PostgreSQL through the Customize service a
 * person uses (`docs/design-notes/X5-DOCGEN.md` §3 "Record target", N1):
 *
 * - D1: an inspection raises one repair order through the repair order's own
 *   create: linked back, the name copied, its findings copied as lines whose
 *   calculated Amount (Hours x Rate) is DERIVED by the line create path on a
 *   target with NO record template binding (N1); a second press names it.
 * - D2: the repair order's company is the inspection's STORED company.
 * - D3: a role holding the generation grant but not the inspection's read
 *   grant is refused by the gateway; with the read grant it may press.
 * - A stale revision refuses, and writes nothing.
 * - Fix round 1: a retry of a made press replays its receipt (P5); more
 *   presses than the runtime pool holds, on one record and on many, all
 *   finish with one repair order per inspection (P1, C1); a source over the
 *   100-line cap is named, not cut (C2); the dedicated grant decides at
 *   runtime, never the target's create grant (C4); a survey raises a job on
 *   every press, copying its header link, its line links, a quantity in its
 *   unit and an amount with its currency (P2, P3, C3).
 *
 * Inspections and repair orders are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { escapeIdentifier } from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  DOCGEN,
  DOCGEN_JOB,
  docgenJobTypes,
  docgenTypes,
  raiseJob,
  raiseRepairOrder,
  raiseReturnVisit,
} from '../helpers/docgen-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app:';
const f = DOCGEN.field;
const local = (operationId: string) => operationId.split(':operation.')[1]!;

test(
  'X5-DOCGEN slice 1: an inspection raises one repair order with derived lines, in its own company, under both grants',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'docgen-raise',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'docgen-raise',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const ship = async (change: unknown) => {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const activated = await opened.service.activate(drafted.patchId);
            assert.equal(activated.status, 'activated');
          };
          await ship(docgenTypes());
          await t.test(
            'the service refuses a button that carries its own IDs',
            async () => {
              const refused = await opened.service.draft(
                {
                  ...raiseRepairOrder(),
                  ids: {
                    stem: 'inspection_repair_order',
                    operationId: DOCGEN.operation,
                    permissionId: DOCGEN.permission,
                  },
                },
                'visualBuilder',
              );
              assert.deepEqual(
                refused.status === 'refused'
                  ? { code: refused.code, message: refused.message }
                  : refused,
                {
                  code: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID',
                  message: 'Button IDs are assigned when the change is saved.',
                },
              );
            },
          );
          await ship(raiseRepairOrder());
          await ship(docgenJobTypes());
          await ship(raiseJob());
          // SDG-S13c: a job raises its return visit (same type, once).
          await ship(raiseReturnVisit());

          const world = worldOver(app.runtime, String(connection.database));
          const succeeded = (result: {
            outcome: string;
            readBack?: { recordId: string; revision: number } | null;
          }) => {
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          const companyB = randomUUID();
          succeeded(
            await world.invoke('legal_entity_create', {
              recordId: companyB,
              relations: {},
              values: {
                [`${NS}field.legal_entity_name`]: 'Second company',
                [`${NS}field.legal_entity_code`]: 'DOCGB',
                [`${NS}field.legal_entity_is_default`]: false,
                [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
              },
            }),
          );
          const inspection = async (
            name: string,
            company: string,
            findings: readonly [string, string, string][],
          ) => {
            const head = succeeded(
              await world.invoke('custom_inspection_create', {
                recordId: randomUUID(),
                legalEntityId: company,
                values: { [f('inspection_name')]: name },
                relations: {},
              }),
            );
            let n = 0;
            for (const [part, hours, rate] of findings)
              succeeded(
                await world.invoke('custom_inspection_lines_create', {
                  recordId: randomUUID(),
                  legalEntityId: company,
                  values: {
                    [f('inspection_lines_line_number')]: String(++n),
                    [f('inspection_lines_part')]: part,
                    [f('inspection_lines_hours')]: hours,
                    [f('inspection_lines_rate')]: rate,
                  },
                  relations: { [DOCGEN.findingsParent]: head.recordId },
                }),
              );
            // A line write never moves the header's revision (A3).
            return head;
          };
          const press = (
            head: { recordId: string; revision: number },
            actor: 'manager' | 'buyer' = 'manager',
            idempotencyKey: string = randomUUID(),
            operation: string = DOCGEN.operation,
          ) =>
            world.invoke(
              local(operation),
              { recordId: head.recordId, expectedRevision: head.revision },
              { actor, idempotencyKey },
            );

          // Storage, read as the test owner (never through the runtime).
          const plan = (
            await pool.query<{
              plan: {
                entities: {
                  entityId: string;
                  physicalTableName: string;
                  legalEntity?: { column: string };
                  columns: { canonicalFieldId: string; physicalName: string }[];
                }[];
                relations: {
                  relationId: string;
                  relationColumn: { physicalName: string };
                }[];
              };
            }>(
              `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
                 FROM platform.active_release_pointers p
                 JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                 JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                 JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                  AND blob.artifact_kind = 'projectionChunk'
                WHERE p.tenant_id = $1
                  AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`,
              [app.runtime.identity.tenantId],
            )
          ).rows[0]!.plan;
          const table = (entityId: string) =>
            plan.entities.find((e) => e.entityId === entityId)!;
          const tableName = (entityId: string) =>
            `north_star_module.${escapeIdentifier(table(entityId).physicalTableName)}`;
          const col = (entityId: string, fieldId: string) =>
            escapeIdentifier(
              table(entityId).columns.find(
                (c) => c.canonicalFieldId === fieldId,
              )!.physicalName,
            );
          const rel = (relationId: string) =>
            escapeIdentifier(
              plan.relations.find((r) => r.relationId === relationId)!
                .relationColumn.physicalName,
            );
          const raised = async (inspectionId: string) => {
            const heads = await pool.query<{
              record_id: string;
              name: string;
              company: string;
            }>(
              `SELECT record_id::text, ${col(DOCGEN.repair, f('repair_order_name'))} AS name,
                      ${escapeIdentifier(table(DOCGEN.repair).legalEntity!.column)}::text AS company
                 FROM ${tableName(DOCGEN.repair)}
                WHERE tenant_id = $1 AND ${rel(DOCGEN.backLink)} = $2 AND archived_at IS NULL`,
              [app.runtime.identity.tenantId, inspectionId],
            );
            const lines = heads.rows[0]
              ? (
                  await pool.query<{
                    number: string;
                    part: string;
                    amount: string | null;
                  }>(
                    `SELECT ${col(DOCGEN.repairLines, f('repair_order_lines_line_number'))}::text AS number,
                            ${col(DOCGEN.repairLines, f('repair_order_lines_part'))} AS part,
                            ${col(DOCGEN.repairLines, f('repair_order_lines_amount'))}::text AS amount
                       FROM ${tableName(DOCGEN.repairLines)}
                      WHERE tenant_id = $1 AND ${rel(DOCGEN.repairLinesParent)} = $2 AND archived_at IS NULL
                      ORDER BY 1`,
                    [app.runtime.identity.tenantId, heads.rows[0].record_id],
                  )
                ).rows
              : [];
            return { heads: heads.rows, lines };
          };

          const policyScope = async () =>
            (
              await pool.query<{ tenant: string; environment: string }>(
                `SELECT tenant_id::text AS tenant, environment_id::text AS environment
                   FROM platform.active_release_pointers WHERE tenant_id = $1`,
                [app.runtime.identity.tenantId],
              )
            ).rows[0]!;
          // Revokes (or restores) one grant of the buyer's demo role, which
          // holds every released grant.
          const grant = async (permissionId: string, revoked: boolean) => {
            const scope = await policyScope();
            const changed = await pool.query(
              `UPDATE platform.current_policy_permission_grants g
                  SET revoked_at = ${revoked ? 'transaction_timestamp()' : 'NULL'}
                 FROM platform.current_policy_roles r
                WHERE (r.tenant_id, r.environment_id, r.role_id) = (g.tenant_id, g.environment_id, g.role_id)
                  AND r.role_key = 'local-demo-full-release'
                  AND g.tenant_id = $1 AND g.environment_id = $2 AND g.permission_id = $3`,
              [scope.tenant, scope.environment, permissionId],
            );
            assert.equal(
              changed.rowCount,
              1,
              `the buyer holds ${permissionId}`,
            );
          };

          const ins9 = await inspection('INS-9 excavator EX-7', COMPANY, [
            ['Hose', '1.5', '90'],
            ['Clamp', '1', '10.25'],
          ]);

          await t.test(
            'a stale revision refuses and creates nothing',
            async () => {
              await assert.rejects(
                press({ recordId: ins9.recordId, revision: ins9.revision + 1 }),
                /Something changed on this record/u,
                'a stale revision must refuse and create nothing',
              );
              assert.deepEqual((await raised(ins9.recordId)).heads, []);
            },
          );

          await t.test(
            'D1: INS-9 raises RP-4 once, linked, its name and findings copied; a calculated Amount on the target line is derived (no template binding)',
            async () => {
              succeeded(await press(ins9));
              const made = await raised(ins9.recordId);
              assert.equal(made.heads.length, 1, 'one repair order links back');
              assert.equal(made.heads[0]!.name, 'INS-9 excavator EX-7');
              assert.deepEqual(
                made.lines.map((l) => [l.number, l.part, l.amount]),
                [
                  ['1', 'Hose', '135.00'],
                  ['2', 'Clamp', '10.25'],
                ],
                'each line is numbered and its Amount derived as Hours x Rate by the line create path',
              );
            },
          );

          await t.test(
            'D1: a second press names the repair order it made and creates nothing',
            async () => {
              await assert.rejects(
                press(ins9),
                /already raised one/u,
                'a second press must refuse while the repair order links back',
              );
              assert.equal((await raised(ins9.recordId)).heads.length, 1);
            },
          );

          await t.test(
            'D2: an inspection stored in company B raises its repair order in company B, from a screen that sees both',
            async () => {
              const insB = await inspection('INS-12 loader', companyB, [
                ['Filter', '0.5', '80'],
              ]);
              succeeded(await press(insB));
              const made = await raised(insB.recordId);
              assert.deepEqual(
                made.heads.map((h) => h.company),
                [companyB],
                "the repair order's company is the inspection's stored company",
              );
              assert.deepEqual(
                made.lines.map((l) => l.amount),
                ['40.00'],
                'the company B line Amount is derived as well',
              );
            },
          );

          await t.test(
            "D3: the generation grant without the inspection's read grant is refused; with it the press runs",
            async () => {
              const admin = pool;
              const scope = await policyScope();
              // The buyer's demo role holds every released grant, these two
              // included; its inspection read grant is revoked, then restored.
              const held = await admin.query(
                `SELECT g.permission_id FROM platform.current_policy_permission_grants g
                   JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
                  WHERE r.role_key = 'local-demo-full-release' AND g.revoked_at IS NULL
                    AND g.tenant_id = $1 AND g.environment_id = $2 AND g.permission_id = ANY($3)`,
                [
                  scope.tenant,
                  scope.environment,
                  [DOCGEN.permission, `${NS}permission.custom_inspection_read`],
                ],
              );
              assert.equal(
                held.rowCount,
                2,
                'the buyer holds the generation grant and the inspection read grant',
              );
              await grant(`${NS}permission.custom_inspection_read`, true);
              const insBuyer = await inspection('INS-14 pump', COMPANY, [
                ['Seal', '1', '30'],
              ]);
              await assert.rejects(
                press(insBuyer, 'buyer'),
                (error: unknown) =>
                  /denied|policy/iu.test(
                    `${String((error as { code?: unknown }).code)} ${String(error)}`,
                  ),
                'without the inspection read grant the gateway refuses',
              );
              assert.deepEqual(
                (await raised(insBuyer.recordId)).heads,
                [],
                'nothing is raised without the inspection read grant',
              );
              await grant(`${NS}permission.custom_inspection_read`, false);
              succeeded(await press(insBuyer, 'buyer'));
              assert.equal((await raised(insBuyer.recordId)).heads.length, 1);
            },
          );

          await t.test(
            'P5: a retry of a made press replays its receipt, never a refusal',
            async () => {
              const ins20 = await inspection('INS-20 crane', COMPANY, [
                ['Cable', '2', '15'],
              ]);
              const key = randomUUID();
              succeeded(await press(ins20, 'manager', key));
              const again = await press(ins20, 'manager', key);
              assert.equal(
                again.outcome,
                'succeeded',
                'a retry with the same request key replays the made press',
              );
              assert.equal((await raised(ins20.recordId)).heads.length, 1);
            },
          );

          await t.test(
            'P1: more presses than the runtime pool holds, on one inspection and on many, all finish; one repair order per inspection',
            async () => {
              const one = await inspection('INS-30 dozer', COMPANY, [
                ['Track', '3', '40'],
              ]);
              const many = [];
              for (let k = 0; k < 8; k++)
                many.push(
                  await inspection(`INS-3${String(k + 1)} unit`, COMPANY, [
                    ['Bolt', '1', '2'],
                  ]),
                );
              const presses = [
                ...Array.from({ length: 8 }, () => press(one)),
                ...many.map((head) => press(head)),
              ];
              let timer: NodeJS.Timeout | undefined;
              const settled = await Promise.race([
                Promise.allSettled(presses),
                new Promise<never>((_, reject) => {
                  timer = setTimeout(
                    () =>
                      reject(
                        new Error(
                          'the presses did not finish: the runtime pool froze',
                        ),
                      ),
                    120_000,
                  );
                }),
              ]).finally(() => clearTimeout(timer));
              const onOne = settled.slice(0, 8);
              assert.equal(
                onOne.filter((r) => r.status === 'fulfilled').length,
                1,
                'one of the presses on the same inspection makes the repair order',
              );
              for (const r of onOne)
                if (r.status === 'rejected')
                  assert.match(String(r.reason), /already raised one/u);
              assert.deepEqual(
                settled.slice(8).map((r) => r.status),
                many.map(() => 'fulfilled'),
                'a press on each other inspection makes its repair order',
              );
              assert.equal(
                (await raised(one.recordId)).heads.length,
                1,
                'exactly one repair order links back to the inspection pressed eight times at once',
              );
              for (const head of many)
                assert.equal((await raised(head.recordId)).heads.length, 1);
            },
          );

          await t.test(
            'C2: a source over the 100-line cap is named and nothing is raised',
            async () => {
              const big = await inspection(
                'INS-40 fleet',
                COMPANY,
                Array.from(
                  { length: 101 },
                  (_, k) => [`Part ${String(k + 1)}`, '1', '1'] as const,
                ) as [string, string, string][],
              );
              await assert.rejects(
                press(big),
                /This record has more than 100 lines; Raise repair order copies up to 100\./u,
                'a source with 101 lines is refused by name, never cut to 100',
              );
              assert.deepEqual((await raised(big.recordId)).heads, []);
            },
          );

          await t.test(
            "C4: the generation grant decides at runtime: the target's create grant alone is refused, the generation grant alone may press",
            async () => {
              const createGrant = `${NS}permission.custom_repair_order_create`;
              await grant(DOCGEN.permission, true);
              try {
                const insA = await inspection('INS-50 mixer', COMPANY, [
                  ['Belt', '1', '12'],
                ]);
                await assert.rejects(
                  press(insA, 'buyer'),
                  (error: unknown) =>
                    /denied|policy/iu.test(
                      `${String((error as { code?: unknown }).code)} ${String(error)}`,
                    ),
                  'holding the repair order create grant without the generation grant is refused',
                );
                assert.deepEqual(
                  (await raised(insA.recordId)).heads,
                  [],
                  'nothing is raised without the generation grant',
                );
              } finally {
                await grant(DOCGEN.permission, false);
              }
              await grant(createGrant, true);
              try {
                const insB = await inspection('INS-51 drill', COMPANY, [
                  ['Bit', '1', '8'],
                ]);
                succeeded(await press(insB, 'buyer'));
                assert.equal((await raised(insB.recordId)).heads.length, 1);
              } finally {
                await grant(createGrant, false);
              }
            },
          );

          await t.test(
            'C3 (P2, P3): a survey raises a job on every press, with its header link, its line links, a quantity in its unit and an amount with its currency',
            async () => {
              const J = DOCGEN_JOB;
              const equipment = async (name: string) =>
                succeeded(
                  await world.invoke('custom_equipment_create', {
                    recordId: randomUUID(),
                    legalEntityId: COMPANY,
                    values: { [f('equipment_name')]: name },
                    relations: {},
                  }),
                ).recordId;
              const machine = await equipment('EX-7');
              const pump = await equipment('Pump P-2');
              const survey = succeeded(
                await world.invoke('custom_survey_create', {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [f('survey_name')]: 'SV-1 site walk',
                    [f('survey_currency')]: 'USD',
                    [f('survey_budget')]: '500',
                  },
                  relations: { [J.surveyMachine]: machine },
                }),
              );
              succeeded(
                await world.invoke('custom_survey_lines_create', {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [f('survey_lines_line_number')]: '1',
                    [f('survey_lines_note')]: 'Reseal',
                    [f('survey_lines_qty')]: '1.5',
                    [f('survey_lines_fee')]: '20',
                  },
                  relations: {
                    [J.surveyLinesParent]: survey.recordId,
                    [J.surveyLinesEquipment]: pump,
                  },
                }),
              );
              succeeded(
                await press(survey, 'manager', randomUUID(), J.operation),
              );
              succeeded(
                await press(survey, 'manager', randomUUID(), J.operation),
              );
              const jobs = await pool.query<{
                record_id: string;
                machine: string | null;
                currency: string | null;
                budget: string | null;
              }>(
                `SELECT record_id::text, ${rel(J.jobMachine)}::text AS machine,
                        ${col(J.job, f('job_currency'))} AS currency,
                        ${col(J.job, f('job_budget'))}::text AS budget
                   FROM ${tableName(J.job)}
                  WHERE tenant_id = $1 AND ${rel(J.jobBackLink)} = $2 AND archived_at IS NULL
                  ORDER BY record_id`,
                [app.runtime.identity.tenantId, survey.recordId],
              );
              assert.equal(
                jobs.rows.length,
                2,
                'each press raises its own job (eachPress)',
              );
              assert.deepEqual(
                jobs.rows.map((j) => [j.machine, j.currency, j.budget]),
                [
                  [machine, 'USD', '500.00'],
                  [machine, 'USD', '500.00'],
                ],
                'the header link is copied, and the amount with its currency',
              );
              for (const job of jobs.rows) {
                const items = await pool.query<{
                  note: string;
                  qty: string | null;
                  fee: string | null;
                  equipment: string | null;
                }>(
                  `SELECT ${col(J.jobLines, f('job_lines_note'))} AS note,
                          ${col(J.jobLines, f('job_lines_qty'))}::text AS qty,
                          ${col(J.jobLines, f('job_lines_fee'))}::text AS fee,
                          ${rel(J.jobLinesEquipment)}::text AS equipment
                     FROM ${tableName(J.jobLines)}
                    WHERE tenant_id = $1 AND ${rel(J.jobLinesParent)} = $2 AND archived_at IS NULL`,
                  [app.runtime.identity.tenantId, job.record_id],
                );
                assert.deepEqual(
                  items.rows.map((i) => [i.note, i.qty, i.fee]),
                  [['Reseal', '1.50', '20.00']],
                  'the quantity is copied in its unit, and the fee',
                );
                assert.deepEqual(
                  items.rows.map((i) => i.equipment),
                  [pump],
                  'the line link is copied',
                );
              }
            },
          );

          // SDG-S13c: a job raises its return visit, a job of its own type,
          // once, never from a return visit, and only under the grant copied
          // from the job's create grant.
          const RV = DOCGEN_JOB;
          const job = async (name: string) =>
            succeeded(
              await world.invoke('custom_job_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: { [f('job_name')]: name },
                relations: {},
              }),
            );
          const returnVisits = async (jobId: string) =>
            (
              await pool.query<{
                record_id: string;
                revision: string;
                name: string;
              }>(
                `SELECT record_id::text, revision::text, ${col(RV.job, f('job_name'))} AS name
                   FROM ${tableName(RV.job)}
                  WHERE tenant_id = $1 AND ${rel(RV.returnOf)} = $2 AND archived_at IS NULL`,
                [app.runtime.identity.tenantId, jobId],
              )
            ).rows;
          const job7 = await job('JOB-7 boiler service');

          await t.test(
            'SDG-S13c: JOB-7 raises its return visit once, a job linked back to it',
            async () => {
              succeeded(
                await press(job7, 'manager', randomUUID(), RV.returnOperation),
              );
              assert.deepEqual(
                (await returnVisits(job7.recordId)).map((v) => v.name),
                ['JOB-7 boiler service'],
                'one return visit links back to JOB-7, its name copied',
              );
            },
          );

          await t.test(
            'SDG-S13c: a second press on JOB-7 is refused and raises nothing',
            async () => {
              await assert.rejects(
                press(job7, 'manager', randomUUID(), RV.returnOperation),
                /Raise return visit: this record already raised one/u,
                'S13c: a second same-type press must refuse while the return visit links back',
              );
              assert.equal((await returnVisits(job7.recordId)).length, 1);
            },
          );

          await t.test(
            'SDG-S13c: a press on the return visit is refused (no chain)',
            async () => {
              const visit = (await returnVisits(job7.recordId))[0]!;
              await assert.rejects(
                press(
                  {
                    recordId: visit.record_id,
                    revision: Number(visit.revision),
                  },
                  'manager',
                  randomUUID(),
                  RV.returnOperation,
                ),
                /Raise return visit: this record was raised from another; raise the next one from the original\./u,
                'S13c: a return visit must not raise a return visit of its own',
              );
              assert.deepEqual(
                await returnVisits(visit.record_id),
                [],
                'nothing links back to the return visit',
              );
            },
          );

          await t.test(
            'SDG-S13c: a person without the job create grant is refused and raises nothing',
            async () => {
              const createGrant = `${NS}permission.custom_job_create`;
              // A role without the job create grant holds no copy of it.
              await grant(createGrant, true);
              await grant(RV.returnPermission, true);
              try {
                const job8 = await job('JOB-8 heat pump');
                await assert.rejects(
                  press(job8, 'buyer', randomUUID(), RV.returnOperation),
                  (error: unknown) =>
                    /denied|policy/iu.test(
                      `${String((error as { code?: unknown }).code)} ${String(error)}`,
                    ),
                  'S13c: a person without the job create grant must be refused',
                );
                assert.deepEqual(await returnVisits(job8.recordId), []);
              } finally {
                await grant(createGrant, false);
                await grant(RV.returnPermission, false);
              }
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
