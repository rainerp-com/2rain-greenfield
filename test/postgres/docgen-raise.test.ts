// postgres-suite: postgres-119 (estimate 518 s)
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
import '../helpers/use-orders-design.js';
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
  DOCGEN_PO,
  DOCGEN_TICKET,
  docgenJobTypes,
  docgenPoTypes,
  docgenTicketTypes,
  docgenTypes,
  raiseJob,
  raisePurchaseOrder,
  raiseRepairOrder,
  raiseTicketPerFinding,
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
          // X5-DOCGEN-3a's work ticket rides the same two activations.
          await ship({
            kind: 'changeSet',
            patches: [
              ...docgenJobTypes().patches,
              ...docgenTicketTypes().patches,
              ...docgenPoTypes().patches,
            ],
          });
          await ship({
            kind: 'changeSet',
            patches: [
              raiseJob(),
              raiseTicketPerFinding(),
              raisePurchaseOrder(),
            ],
          });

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
          const readPlan = async () =>
            (
              await pool.query<{
                plan: {
                  entities: {
                    entityId: string;
                    physicalTableName: string;
                    legalEntity?: { column: string };
                    columns: {
                      canonicalFieldId: string;
                      physicalName: string;
                    }[];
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
          const plan = await readPlan();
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

          // X5-DOCGEN-3a (docs/design-notes/X5-DOCGEN-3-DESIGN.md): one work
          // ticket per finding, through the work ticket's own create.
          const T = DOCGEN_TICKET;
          const pressTickets = (
            head: { recordId: string; revision: number },
            actor: 'manager' | 'buyer' = 'manager',
            idempotencyKey: string = randomUUID(),
          ) => press(head, actor, idempotencyKey, T.operation);
          const tickets = async (inspectionId: string) =>
            (
              await pool.query<{
                record_id: string;
                name: string;
                hours: string | null;
                notes: string | null;
                company: string;
              }>(
                `SELECT record_id::text, ${col(T.ticket, f('work_ticket_name'))} AS name,
                        ${col(T.ticket, f('work_ticket_hours'))}::text AS hours,
                        ${col(T.ticket, f('work_ticket_notes'))} AS notes,
                        ${escapeIdentifier(table(T.ticket).legalEntity!.column)}::text AS company
                   FROM ${tableName(T.ticket)}
                  WHERE tenant_id = $1 AND ${rel(T.backLink)} = $2 AND archived_at IS NULL
                  ORDER BY ${col(T.ticket, f('work_ticket_name'))}, record_id`,
                [app.runtime.identity.tenantId, inspectionId],
              )
            ).rows;
          const findings = async (inspectionId: string) =>
            (
              await pool.query<{ record_id: string; revision: string }>(
                `SELECT record_id::text, revision::text FROM ${tableName(DOCGEN.findings)}
                  WHERE tenant_id = $1 AND ${rel(DOCGEN.findingsParent)} = $2 AND archived_at IS NULL
                  ORDER BY ${col(DOCGEN.findings, f('inspection_lines_line_number'))}`,
                [app.runtime.identity.tenantId, inspectionId],
              )
            ).rows;
          /** A succeeded per-line press: what it raised and what is left. */
          const raisedBy = (outcome: unknown, message?: string) => {
            assert.equal(
              (outcome as { outcome: string }).outcome,
              'succeeded',
              message ?? JSON.stringify(outcome),
            );
            return (
              outcome as {
                capabilityResult: {
                  raised: string[];
                  left: number;
                  notes: string[];
                };
              }
            ).capabilityResult;
          };
          // Holds the press key of one source (am. 2: per source record) on
          // a test connection, until `release` is called.
          const holdKey = async (company: string, sourceId: string) => {
            const scope = await policyScope();
            const holder = await pool.connect();
            const key = JSON.stringify([
              scope.tenant,
              scope.environment,
              company,
              sourceId,
            ]);
            await holder.query(
              "SELECT pg_advisory_lock(hashtextextended('northstar.docgen:' || $1, 0))",
              [key],
            );
            let held = true;
            const release = async () => {
              if (!held) return;
              held = false;
              await holder.query(
                "SELECT pg_advisory_unlock(hashtextextended('northstar.docgen:' || $1, 0))",
                [key],
              );
              holder.release();
            };
            return {
              waiting: async (n: number) => {
                for (let i = 0; i < 300; i += 1) {
                  const waiting = await pool.query<{ n: string }>(
                    "SELECT count(*)::text AS n FROM pg_locks WHERE locktype = 'advisory' AND NOT granted",
                  );
                  if (Number(waiting.rows[0]!.n) >= n) return;
                  await new Promise((done) => setTimeout(done, 100));
                }
                // Never hang the file: let go of the key before failing.
                await release();
                throw new Error('the presses never reached the key');
              },
              release,
            };
          };

          await t.test(
            'X5-DOCGEN-3a I1: one work ticket per finding; a second press raises nothing new; a new finding raises only itself; an archived ticket frees its line',
            async () => {
              const ins = await inspection('INS-30 crane', COMPANY, [
                ['Hose', '1.5', '90'],
                ['Clamp', '1', '10.25'],
                ['Belt', '2', '40'],
              ]);
              const first = raisedBy(await pressTickets(ins));
              assert.deepEqual(
                {
                  raised: first.raised.length,
                  left: first.left,
                  notes: first.notes,
                },
                { raised: 3, left: 0, notes: ['Raised 3.'] },
              );
              const made = await tickets(ins.recordId);
              assert.deepEqual(
                made.map((x) => [x.name, x.hours, x.notes, x.company]),
                [
                  ['Belt', '2.00', 'INS-30 crane', COMPANY],
                  ['Clamp', '1.00', 'INS-30 crane', COMPANY],
                  ['Hose', '1.50', 'INS-30 crane', COMPANY],
                ],
                "each ticket copies its finding's Part and Hours and the inspection's name",
              );
              // Every raised record has its own change document (am. 3).
              const audited = await pool.query<{ n: string }>(
                `SELECT count(DISTINCT record_id)::text AS n FROM platform.trust_business_change_documents
                  WHERE tenant_id = $1 AND record_id = ANY($2::text[])`,
                [app.runtime.identity.tenantId, made.map((x) => x.record_id)],
              );
              assert.equal(
                audited.rows[0]!.n,
                '3',
                'each raised ticket has its own change document',
              );
              await assert.rejects(
                pressTickets(ins),
                /Raise work tickets: nothing new to raise on this record\./u,
                'a second press raises nothing new',
              );
              assert.equal((await tickets(ins.recordId)).length, 3);
              succeeded(
                await world.invoke('custom_inspection_lines_create', {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [f('inspection_lines_line_number')]: '4',
                    [f('inspection_lines_part')]: 'Valve',
                    [f('inspection_lines_hours')]: '0.5',
                  },
                  relations: { [DOCGEN.findingsParent]: ins.recordId },
                }),
              );
              const second = raisedBy(
                await pressTickets(ins).catch((error: unknown) => ({
                  outcome: String(error),
                })),
                'a new finding raises only itself',
              );
              assert.equal(second.raised.length, 1, 'only the new finding');
              assert.deepEqual(
                (await tickets(ins.recordId)).map((x) => x.name),
                ['Belt', 'Clamp', 'Hose', 'Valve'],
              );
              // An archived ticket frees its finding for the next press.
              const belt = made[0]!;
              succeeded(
                await world.invoke('custom_work_ticket_archive', {
                  recordId: belt.record_id,
                  expectedRevision: Number(
                    (
                      await pool.query<{ revision: string }>(
                        `SELECT revision::text FROM ${tableName(T.ticket)} WHERE tenant_id = $1 AND record_id = $2`,
                        [app.runtime.identity.tenantId, belt.record_id],
                      )
                    ).rows[0]!.revision,
                  ),
                }),
              );
              const third = raisedBy(await pressTickets(ins));
              assert.equal(third.raised.length, 1, 'the freed finding only');
              assert.deepEqual(
                (await tickets(ins.recordId)).map((x) => x.name),
                ['Belt', 'Clamp', 'Hose', 'Valve'],
              );
            },
          );

          await t.test(
            'X5-DOCGEN-3a I2: one finding whose ticket refuses commits no ticket',
            async () => {
              // The second finding has no Part, so its ticket has no Name.
              const ins = await inspection('INS-31 lift', COMPANY, [
                ['Hose', '1', '90'],
              ]);
              succeeded(
                await world.invoke('custom_inspection_lines_create', {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [f('inspection_lines_line_number')]: '2',
                    [f('inspection_lines_hours')]: '1',
                  },
                  relations: { [DOCGEN.findingsParent]: ins.recordId },
                }),
              );
              succeeded(
                await world.invoke('custom_inspection_lines_create', {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [f('inspection_lines_line_number')]: '3',
                    [f('inspection_lines_part')]: 'Belt',
                  },
                  relations: { [DOCGEN.findingsParent]: ins.recordId },
                }),
              );
              const outcome = await pressTickets(ins).then(
                (result) => result.outcome,
                (error: unknown) => String(error),
              );
              assert.deepEqual(
                await tickets(ins.recordId),
                [],
                'all or none: no ticket is made when one refuses',
              );
              assert.match(
                outcome,
                /Line 2: /u,
                "the refusal names the finding's line",
              );
            },
          );

          await t.test(
            'X5-DOCGEN-3a I2: a finding edited or archived between the plan and the key refuses the press and commits nothing',
            async () => {
              // A line write does not move the header's revision, so only the
              // re-read of each planned line under the key can see it.
              const between = async (
                name: string,
                change: (line: {
                  record_id: string;
                  revision: string;
                }) => Promise<unknown>,
              ) => {
                const ins = await inspection(name, COMPANY, [
                  ['Hose', '1', '90'],
                  ['Clamp', '1', '10'],
                ]);
                const lines = await findings(ins.recordId);
                const key = await holdKey(COMPANY, ins.recordId);
                const pending = pressTickets(ins);
                pending.catch(() => undefined);
                await key.waiting(1);
                succeeded((await change(lines[1]!)) as { outcome: string });
                await key.release();
                const outcome = await pending.then(
                  (result) => result.outcome,
                  (error: unknown) => String(error),
                );
                return {
                  refused: /Something changed on this record/u.test(outcome),
                  tickets: (await tickets(ins.recordId)).length,
                };
              };
              const edited = await between('INS-32 hoist', (line) =>
                world.invoke('custom_inspection_lines_update', {
                  recordId: line.record_id,
                  expectedRevision: Number(line.revision),
                  patch: { [f('inspection_lines_part')]: 'Gasket' },
                }),
              );
              const archived = await between('INS-32b hoist', (line) =>
                world.invoke('custom_inspection_lines_archive', {
                  recordId: line.record_id,
                  expectedRevision: Number(line.revision),
                }),
              );
              assert.deepEqual(
                { edited, archived },
                {
                  edited: { refused: true, tickets: 0 },
                  archived: { refused: true, tickets: 0 },
                },
                'a finding edited or archived after the plan refuses the press',
              );
            },
          );

          await t.test(
            'X5-DOCGEN-3a I1: two presses at once raise one set',
            async () => {
              const ins = await inspection('INS-33 winch', COMPANY, [
                ['Hose', '1', '90'],
                ['Clamp', '1', '10'],
                ['Belt', '1', '40'],
              ]);
              const key = await holdKey(COMPANY, ins.recordId);
              const presses = [pressTickets(ins), pressTickets(ins)];
              for (const p of presses) p.catch(() => undefined);
              await key.waiting(2);
              await key.release();
              const settled = await Promise.allSettled(presses);
              assert.deepEqual(
                settled.map((x) => x.status).sort(),
                ['fulfilled', 'rejected'],
                'one press raises and the other is refused',
              );
              const refusedPress = settled.find(
                (x) => x.status === 'rejected',
              ) as PromiseRejectedResult;
              assert.match(
                String(refusedPress.reason),
                /nothing new to raise on this record/u,
                'the second press is refused by name',
              );
              assert.equal(
                (await tickets(ins.recordId)).length,
                3,
                'one ticket per finding, never two',
              );
            },
          );

          await t.test(
            'X5-DOCGEN-3a cap: 26 findings raise 25, then the 26th on the next press',
            async () => {
              const ins = await inspection(
                'INS-34 fleet',
                COMPANY,
                Array.from(
                  { length: 26 },
                  (_, k) =>
                    [`Part ${String(k + 1).padStart(2, '0')}`, '1', '1'] as [
                      string,
                      string,
                      string,
                    ],
                ),
              );
              const first = raisedBy(await pressTickets(ins));
              assert.deepEqual(
                {
                  raised: first.raised.length,
                  left: first.left,
                  notes: first.notes,
                },
                {
                  raised: 25,
                  left: 1,
                  notes: ['Raised 25; 1 line is left, press again.'],
                },
                'a press raises the first 25 findings and says one is left',
              );
              const names = (await tickets(ins.recordId)).map((x) => x.name);
              assert.equal(names.length, 25);
              assert.ok(
                !names.includes('Part 26'),
                'the first 25 in line order',
              );
              const second = raisedBy(
                await pressTickets(ins).catch((error: unknown) => ({
                  outcome: String(error),
                })),
                'the next press raises the 26th',
              );
              assert.deepEqual(
                { raised: second.raised.length, left: second.left },
                { raised: 1, left: 0 },
                'the next press raises the 26th',
              );
              assert.equal((await tickets(ins.recordId)).length, 26);
            },
          );

          await t.test(
            'X5-DOCGEN-3a P5: a retry of a made per-line press replays its receipt, never a refusal',
            async () => {
              const retry = (
                head: { recordId: string; revision: number },
                key: string,
              ) =>
                pressTickets(head, 'manager', key).catch((error: unknown) => ({
                  outcome: String(error),
                }));
              // A: every line was raised, so a fresh plan has nothing new.
              const ins = await inspection('INS-38 crane', COMPANY, [
                ['Hose', '1', '90'],
                ['Clamp', '1', '10'],
                ['Belt', '1', '40'],
              ]);
              const key = randomUUID();
              const first = raisedBy(await pressTickets(ins, 'manager', key));
              const again = raisedBy(
                await retry(ins, key),
                'a retry of a made per-line press replays its receipt',
              );
              assert.deepEqual(
                { raised: [...again.raised].sort(), notes: again.notes },
                { raised: [...first.raised].sort(), notes: ['Raised 3.'] },
                'the replay names the tickets its first run raised',
              );
              assert.equal((await tickets(ins.recordId)).length, 3);
              // B: over the cap, a fresh plan would be the 26th line alone.
              const fleet = await inspection(
                'INS-39 fleet',
                COMPANY,
                Array.from(
                  { length: 26 },
                  (_, k) =>
                    [`Part ${String(k + 1).padStart(2, '0')}`, '1', '1'] as [
                      string,
                      string,
                      string,
                    ],
                ),
              );
              const capped = randomUUID();
              const made = raisedBy(
                await pressTickets(fleet, 'manager', capped),
              );
              const replayed = raisedBy(
                await retry(fleet, capped),
                'a retry of a capped per-line press replays its receipt',
              );
              assert.deepEqual(
                {
                  raised: [...replayed.raised].sort(),
                  left: replayed.left,
                  notes: replayed.notes,
                },
                {
                  raised: [...made.raised].sort(),
                  left: 1,
                  notes: ['Raised 25; 1 line is left, press again.'],
                },
                'the capped replay names its 25 tickets and the line left',
              );
              assert.equal((await tickets(fleet.recordId)).length, 25);
              assert.equal(
                raisedBy(await pressTickets(fleet)).raised.length,
                1,
                'a new key raises the 26th',
              );
            },
          );

          await t.test(
            'X5-DOCGEN-3a I1: restoring an archived raised ticket refuses while its finding has a live re-raise, and otherwise takes the finding back',
            async () => {
              const ins = await inspection('INS-40 press', COMPANY, [
                ['Ram', '1', '50'],
              ]);
              const revision = async (recordId: string) =>
                Number(
                  (
                    await pool.query<{ revision: string }>(
                      `SELECT revision::text FROM ${tableName(T.ticket)} WHERE tenant_id = $1 AND record_id = $2`,
                      [app.runtime.identity.tenantId, recordId],
                    )
                  ).rows[0]!.revision,
                );
              const move = async (verb: 'archive' | 'restore', id: string) =>
                world.invoke(`custom_work_ticket_${verb}`, {
                  recordId: id,
                  expectedRevision: await revision(id),
                });
              const [t1] = raisedBy(await pressTickets(ins)).raised;
              succeeded(await move('archive', t1!));
              const [t2] = raisedBy(await pressTickets(ins)).raised;
              const restored = await move('restore', t1!).then(
                (result) => result.outcome,
                (error: unknown) => String(error),
              );
              assert.deepEqual(
                {
                  restored: /raised again from the same source line/u.test(
                    restored,
                  ),
                  live: (await tickets(ins.recordId)).map((x) => x.record_id),
                },
                { restored: true, live: [t2] },
                'a restore refuses while its finding has a live re-raise',
              );
              succeeded(await move('archive', t2!));
              succeeded(await move('restore', t1!));
              await assert.rejects(
                pressTickets(ins),
                /nothing new to raise on this record/u,
                'the restored ticket holds its finding again',
              );
              assert.deepEqual(
                (await tickets(ins.recordId)).map((x) => x.record_id),
                [t1],
              );
            },
          );

          await t.test(
            'X5-DOCGEN-3a I4: an inspection stored in company B raises its tickets in company B',
            async () => {
              const ins = await inspection('INS-35 loader', companyB, [
                ['Filter', '0.5', '80'],
                ['Seal', '1', '30'],
              ]);
              const outcome = await pressTickets(ins).catch(
                (error: unknown) => ({ outcome: String(error) }),
              );
              assert.equal(
                outcome.outcome,
                'succeeded',
                'the company B press raises its tickets',
              );
              assert.deepEqual(
                (await tickets(ins.recordId)).map((x) => x.company),
                [companyB, companyB],
                "each ticket's company is the inspection's stored company",
              );
            },
          );

          await t.test(
            "X5-DOCGEN-3a permissions: the ticket button's grant without the inspection read grant is refused",
            async () => {
              await grant(`${NS}permission.custom_inspection_read`, true);
              try {
                const ins = await inspection('INS-36 pump', COMPANY, [
                  ['Seal', '1', '30'],
                ]);
                await assert.rejects(
                  pressTickets(ins, 'buyer'),
                  (error: unknown) =>
                    /denied|policy/iu.test(
                      `${String((error as { code?: unknown }).code)} ${String(error)}`,
                    ),
                  'without the inspection read grant the ticket button is refused',
                );
                assert.deepEqual(
                  await tickets(ins.recordId),
                  [],
                  'no ticket is raised without the inspection read grant',
                );
              } finally {
                await grant(`${NS}permission.custom_inspection_read`, false);
              }
            },
          );

          await t.test(
            'X5-DOCGEN-3 store: keyed by what was raised from what (never the button), and a live raised record is never released',
            async () => {
              const ins = await inspection('INS-37 drill', COMPANY, [
                ['Bit', '1', '5'],
              ]);
              raisedBy(await pressTickets(ins));
              const [raisedTicket] = await tickets(ins.recordId);
              const [line] = await findings(ins.recordId);
              const hand = randomUUID();
              succeeded(
                await world.invoke('custom_work_ticket_create', {
                  recordId: hand,
                  legalEntityId: COMPANY,
                  values: { [f('work_ticket_name')]: 'By hand' },
                  relations: {},
                }),
              );
              const scope = await policyScope();
              const inTrustedScope = async (sql: string, values: unknown[]) => {
                const client = await pool.connect();
                try {
                  await client.query('BEGIN');
                  await client.query(
                    "SELECT set_config('north_star.tenant_id', $1, true), set_config('north_star.environment_id', $2, true)",
                    [scope.tenant, scope.environment],
                  );
                  await client.query(sql, values);
                } finally {
                  await client.query('ROLLBACK');
                  client.release();
                }
              };
              // A second button (another operation) raising the same finding
              // into the same record type is refused by the store's key.
              await assert.rejects(
                inTrustedScope('SELECT platform.docgen_record_raised($1, $2)', [
                  table(T.ticket).physicalTableName,
                  JSON.stringify([
                    {
                      legalEntityId: COMPANY,
                      sourceEntityId: DOCGEN.inspection,
                      sourceRecordId: ins.recordId,
                      sourceLineId: line!.record_id,
                      targetEntityId: T.ticket,
                      targetRecordId: hand,
                      operationId: `${NS}operation.custom_inspection_work_ticket_again_generate`,
                      requestKey: randomUUID(),
                    },
                  ]),
                ]),
                /docgen\.alreadyRaised/u,
                'retired and declared again, a button raises nothing new',
              );
              await assert.rejects(
                inTrustedScope(
                  'SELECT platform.docgen_release_raised($1, $2, $3::uuid[])',
                  [
                    table(T.ticket).physicalTableName,
                    T.ticket,
                    [raisedTicket!.record_id],
                  ],
                ),
                /docgen\.releaseRefused/u,
                'a live raised ticket is never released',
              );
              // Finding 8: an archived record of ANOTHER table carrying the
              // raised ticket's ID proves nothing about the ticket.
              const decoy = succeeded(
                await world.invoke('custom_inspection_create', {
                  recordId: raisedTicket!.record_id,
                  legalEntityId: COMPANY,
                  values: { [f('inspection_name')]: 'Decoy' },
                  relations: {},
                }),
              );
              succeeded(
                await world.invoke('custom_inspection_archive', {
                  recordId: decoy.recordId,
                  expectedRevision: decoy.revision,
                }),
              );
              await assert.rejects(
                inTrustedScope(
                  'SELECT platform.docgen_release_raised($1, $2, $3::uuid[])',
                  [
                    table(DOCGEN.inspection).physicalTableName,
                    T.ticket,
                    [raisedTicket!.record_id],
                  ],
                ),
                /docgen\.releaseRefused/u,
                "another type's table never releases a raised ticket",
              );
            },
          );

          // X5-DOCGEN-3b (docs/design-notes/X5-DOCGEN-3-DESIGN.md §3b): a
          // material request raises a draft purchase order through the
          // purchase order's own create (its module admits the target).
          const P = DOCGEN_PO;
          const request = async (
            name: string,
            company: string,
            lines: readonly [string, string][],
          ) => {
            const head = succeeded(
              await world.invoke('custom_material_request_create', {
                recordId: randomUUID(),
                legalEntityId: company,
                values: {
                  [f('material_request_name')]: name,
                  [f('material_request_supplier_id')]: 'SUP-1',
                  [f('material_request_currency_code')]: 'CAD',
                },
                relations: {},
              }),
            );
            let n = 0;
            for (const [item, qty] of lines)
              succeeded(
                await world.invoke('custom_material_request_lines_create', {
                  recordId: randomUUID(),
                  legalEntityId: company,
                  values: {
                    [f('material_request_lines_line_number')]: String(++n),
                    [f('material_request_lines_item')]: item,
                    [f('material_request_lines_qty')]: qty,
                  },
                  relations: { [P.requestLinesParent]: head.recordId },
                }),
              );
            return head;
          };
          const pressPo = (
            head: { recordId: string; revision: number },
            actor: 'manager' | 'buyer' = 'manager',
          ) => press(head, actor, randomUUID(), P.operation);
          const raisedOrders = async (recordIds: readonly string[]) => {
            const order = table(P.order) as unknown as {
              legalEntity: { column: string };
            };
            const heads = await pool.query<{
              record_id: string;
              number: string;
              state: string;
              supplier: string;
              currency: string;
              notes: string | null;
              dated: boolean;
              company: string;
            }>(
              `SELECT record_id::text, ${col(P.order, P.field('purchase_order_number'))} AS number,
                      ${col(P.order, `${NS}derived_state_field.machine.purchase_order_lifecycle`)} AS state,
                      ${col(P.order, P.field('purchase_order_supplier_party_id'))} AS supplier,
                      ${col(P.order, P.field('purchase_order_currency'))} AS currency,
                      ${col(P.order, P.field('purchase_order_notes'))} AS notes,
                      ${col(P.order, P.field('purchase_order_order_date'))} IS NOT NULL AS dated,
                      ${escapeIdentifier(order.legalEntity.column)}::text AS company
                 FROM ${tableName(P.order)}
                WHERE tenant_id = $1 AND record_id = ANY($2::uuid[]) AND archived_at IS NULL`,
              [app.runtime.identity.tenantId, recordIds],
            );
            const lines = await pool.query<{
              number: string;
              item: string;
              qty: string;
            }>(
              `SELECT ${col(P.orderLines, P.field('purchase_order_line_line_number'))}::text AS number,
                      ${col(P.orderLines, P.field('purchase_order_line_item_id'))} AS item,
                      ${col(P.orderLines, P.field('purchase_order_line_ordered_quantity'))}::text AS qty
                 FROM ${tableName(P.orderLines)}
                WHERE tenant_id = $1 AND ${rel(P.orderLinesParent)} = ANY($2::uuid[]) AND archived_at IS NULL
                ORDER BY 1`,
              [app.runtime.identity.tenantId, recordIds],
            );
            return { heads: heads.rows, lines: lines.rows };
          };
          const raisedPo = (outcome: unknown) => {
            succeeded(outcome as { outcome: string });
            return (
              outcome as {
                capabilityResult: { raised: string[]; notes: string[] };
              }
            ).capabilityResult;
          };

          await t.test(
            'X5-DOCGEN-3b: a material request raises one draft purchase order through its own create, numbered from its own sequence, order date stamped; a second press raises nothing',
            async () => {
              const mr = await request('MR-1 workshop', COMPANY, [
                ['BOLT-10', '5'],
                ['NUT-10', '10'],
              ]);
              const result = raisedPo(await pressPo(mr));
              assert.match(result.notes[0]!, /^Raised PO-\d+\.$/u);
              const made = await raisedOrders(result.raised);
              assert.deepEqual(
                made.heads.map((h) => [
                  h.number === result.notes[0]!.slice(7, -1),
                  h.state.endsWith('purchase_order_draft'),
                  h.supplier,
                  h.currency,
                  h.notes,
                  h.dated,
                  h.company,
                ]),
                [[true, true, 'SUP-1', 'CAD', 'MR-1 workshop', true, COMPANY]],
                'the purchase order lands in Draft with its own number, in the request company',
              );
              assert.deepEqual(
                made.lines.map((l) => [l.number, l.item, Number(l.qty)]),
                [
                  ['1', 'BOLT-10', 5],
                  ['2', 'NUT-10', 10],
                ],
              );
              await assert.rejects(
                pressPo(mr),
                /Raise purchase order: this record already raised one\./u,
                'a second press raises no second purchase order',
              );
            },
          );

          await t.test(
            'X5-DOCGEN-3b P5: a retry of a made purchase order press replays its receipt, never a refusal',
            async () => {
              const mr = await request('MR-6 retry', COMPANY, [
                ['BOLT-10', '3'],
              ]);
              const key = randomUUID();
              const first = raisedPo(
                await press(mr, 'manager', key, P.operation),
              );
              const again = await press(mr, 'manager', key, P.operation).catch(
                (error: unknown) => ({ outcome: String(error) }),
              );
              assert.equal(
                again.outcome,
                'succeeded',
                'a retry of a made purchase order press replays its receipt',
              );
              assert.deepEqual(
                raisedPo(again),
                first,
                'a replay names the purchase order its first press raised',
              );
              assert.equal((await raisedOrders(first.raised)).heads.length, 1);
            },
          );

          await t.test(
            "X5-DOCGEN-3b permissions: without the purchase order's own create grant, or its line create grant, the press is refused",
            async () => {
              for (const permission of [
                P.createPermission,
                P.lineCreatePermission,
              ]) {
                await grant(permission, true);
                try {
                  const mr = await request('MR-2 depot', COMPANY, [
                    ['BOLT-10', '1'],
                  ]);
                  await assert.rejects(
                    pressPo(mr, 'buyer'),
                    /you need permission to create this record in this company/u,
                    `without ${permission} the press is refused`,
                  );
                } finally {
                  await grant(permission, false);
                }
              }
            },
          );

          await t.test(
            'X5-DOCGEN-3b I4: a request stored in company B raises its purchase order in company B',
            async () => {
              const mr = await request('MR-3 yard', companyB, [
                ['BOLT-10', '2'],
              ]);
              const result = raisedPo(await pressPo(mr));
              assert.deepEqual(
                (await raisedOrders(result.raised)).heads.map((h) => h.company),
                [companyB],
                "the purchase order's company is the request's stored company",
              );
            },
          );

          await t.test(
            'X5-DOCGEN-3b permissions: purchase order create held only in another company is refused in the source company',
            async () => {
              const scope = await policyScope();
              const buyers = await pool.query<{ principal_id: string }>(
                `SELECT DISTINCT m.principal_id::text FROM platform.current_policy_memberships m
                   JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
                  WHERE r.role_key = 'local-demo-full-release' AND m.revoked_at IS NULL
                    AND m.tenant_id = $1 AND m.environment_id = $2`,
                [scope.tenant, scope.environment],
              );
              const role = randomUUID();
              await pool.query(
                `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
                 VALUES ($1, $2, $3, 'docgen-po-company-a')`,
                [scope.tenant, scope.environment, role],
              );
              await pool.query(
                `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
                 VALUES ($1, $2, $3, $4, $5)`,
                [
                  scope.tenant,
                  scope.environment,
                  role,
                  P.createPermission,
                  P.order,
                ],
              );
              for (const buyer of buyers.rows)
                await pool.query(
                  `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
                   VALUES ($1, $2, $3, $4, $5, $6)`,
                  [
                    scope.tenant,
                    scope.environment,
                    randomUUID(),
                    buyer.principal_id,
                    role,
                    COMPANY,
                  ],
                );
              await grant(P.createPermission, true);
              try {
                const inB = await request('MR-4 site B', companyB, [
                  ['BOLT-10', '1'],
                ]);
                await assert.rejects(
                  pressPo(inB, 'buyer'),
                  /you need permission to create this record in this company/u,
                  'purchase order create held only in company A is refused in company B',
                );
                const inA = await request('MR-5 site A', COMPANY, [
                  ['BOLT-10', '1'],
                ]);
                raisedPo(await pressPo(inA, 'buyer'));
              } finally {
                await grant(P.createPermission, false);
                await pool.query(
                  `UPDATE platform.current_policy_roles SET revoked_at = transaction_timestamp()
                    WHERE tenant_id = $1 AND environment_id = $2 AND role_id = $3`,
                  [scope.tenant, scope.environment, role],
                );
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
