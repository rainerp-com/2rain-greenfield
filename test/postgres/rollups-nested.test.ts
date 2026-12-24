// postgres-suite: postgres-298 (estimate 113 s)
/**
 * ROLLUPS-S1 on PostgreSQL (docs/design-notes/ROLLUPS.md §6): a work order
 * (the project) adds its visits' (phases') own material-cost totals, on read,
 * in two companies. Each visit's total sums only its own live materials; an
 * archived material line, an archived visit and an edited cost change the
 * next read; another order's and another company's visits never count; a
 * reader who cannot list the materials gets the total withheld, while the
 * plain total over the visits stays readable. Each assertion names the
 * check whose removal reds it (test/evidence/ROLLUPS-S1.expected-red.json).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  LINK,
  NS,
  o,
  v,
  workOrderApplication,
} from '../helpers/filtered-aggregates-fixture.js';
import { canonical } from '../helpers/line-totals-suite.js';
import {
  m,
  MATERIALS_PARENT,
  ORDER_MATERIAL_COST,
  ORDER_PLANNED_HOURS,
  ORDER_SUB_HOURS,
  projectAuthored,
  SELF_LINK,
  selfLinkPatches,
  VISIT_MATERIAL_COST,
  VISIT_SUB_HOURS,
} from '../helpers/rollups-nested-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const MATERIALS_LIST = `${NS}:query.custom_visit_lines_list`;

test(
  'ROLLUPS-S1: a work order adds its visits’ own material totals, live and own-company only, withheld unless the materials are readable',
  { timeout: 1_200_000 },
  async () => {
    await withEphemeralPostgres(
      'rollups-nested',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await startRuntime(databaseUrl, 'rollups-nested', {
          compiledApplication: workOrderApplication(projectAuthored()),
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const south = randomUUID();
          const southCreated = await world.invoke('legal_entity_create', {
            recordId: south,
            values: {
              [`${NS}:field.legal_entity_code`]: 'SOUTH',
              [`${NS}:field.legal_entity_name`]: 'South',
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
              [`${NS}:field.legal_entity_is_default`]: false,
            },
          });
          assert.equal(southCreated.outcome, 'succeeded');
          const succeeded = async (
            operation: string,
            input: Parameters<typeof world.invoke>[1],
          ): Promise<{ recordId: string; revision: number }> => {
            const result = await world.invoke(operation, input);
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          const order = (company: string, name: string) =>
            succeeded('custom_work_order_create', {
              recordId: randomUUID(),
              legalEntityId: company,
              values: { [o('name')]: name, [o('start')]: '2026-03-10' },
            });
          const visit = (company: string, parent: string, hours: string) =>
            succeeded('custom_visit_create', {
              recordId: randomUUID(),
              legalEntityId: company,
              values: {
                [v('status')]: 'Open',
                [v('hours')]: hours,
                [v('visit_date')]: '2026-03-05',
              },
              relations: { [LINK]: parent },
            });
          let line = 0;
          const material = (company: string, parent: string, cost: string) =>
            succeeded('custom_visit_lines_create', {
              recordId: randomUUID(),
              legalEntityId: company,
              values: {
                [m('line_number')]: String(++line),
                [m('item')]: 'Plate',
                [m('cost')]: cost,
                [m('used_on')]: '2026-03-05',
              },
              relations: { [MATERIALS_PARENT]: parent },
            });
          const get = (entity: string, recordId: string, company: string) =>
            world.runtime.entry.run(manager, (view) =>
              world.runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${NS}:query.custom_${entity}_get`,
                arguments: {
                  recordId,
                  [`${NS}:parameter.custom_${entity}_get_legal_entity_scope`]:
                    company,
                },
              }),
            );
          const orderTotals = async (
            recordId: string,
            company: string = COMPANY,
          ) => {
            const page = await get('work_order', recordId, company);
            assert.equal(page.records.length, 1, JSON.stringify(page));
            const values = page.records[0]!.values;
            return [ORDER_MATERIAL_COST, ORDER_PLANNED_HOURS].map((id) =>
              canonical(values[id]),
            );
          };

          const north = await order(COMPANY, 'North project');
          const neighbour = await order(COMPANY, 'North other project');
          const southern = await order(south, 'South project');
          // No visits: a sum of totals over nothing is zero.
          assert.deepEqual(await orderTotals(north.recordId), ['0', '0']);

          const cut = await visit(COMPANY, north.recordId, '8');
          const weld = await visit(COMPANY, north.recordId, '4');
          const paint = await visit(COMPANY, north.recordId, '2');
          await material(COMPANY, cut.recordId, '100');
          const fifty = await material(COMPANY, cut.recordId, '50');
          await material(COMPANY, weld.recordId, '25');
          // An archived material line.
          const archivedLine = await material(COMPANY, weld.recordId, '1000');
          await succeeded('custom_visit_lines_archive', {
            recordId: archivedLine.recordId,
            expectedRevision: archivedLine.revision,
          });
          // Another project's visit and South's own, each with materials.
          const other = await visit(COMPANY, neighbour.recordId, '16');
          await material(COMPANY, other.recordId, '3000');
          const southVisit = await visit(south, southern.recordId, '32');
          await material(south, southVisit.recordId, '7');

          // The visit's own total is its own live lines only.
          const cutPage = await get('visit', cut.recordId, COMPANY);
          assert.equal(
            canonical(cutPage.records[0]!.values[VISIT_MATERIAL_COST]),
            '150',
          );
          const [cost, hours] = await orderTotals(north.recordId);
          assert.equal(
            cost,
            '175',
            "the inner total was not correlated to its own visit, or counted an archived line, another project's or another company's materials",
          );
          assert.equal(hours, '14');
          assert.deepEqual(await orderTotals(southern.recordId, south), [
            '7',
            '32',
          ]);

          // Edit a cost, then archive a whole visit: the next read follows.
          await succeeded('custom_visit_lines_update', {
            recordId: fifty.recordId,
            expectedRevision: fifty.revision,
            patch: { [m('cost')]: '60' },
          });
          assert.deepEqual(await orderTotals(north.recordId), ['185', '14']);
          // A visit with live materials cannot be archived (dependent
          // records); an archived visit leaves both totals.
          await succeeded('custom_visit_archive', {
            recordId: paint.recordId,
            expectedRevision: paint.revision,
          });
          assert.deepEqual(
            await orderTotals(north.recordId),
            ['185', '12'],
            'an archived visit was still counted',
          );

          // Without the materials' list read, the total of totals is
          // withheld; the plain total over the visits is still shown.
          const { tenantId, environmentId } = world.runtime.identity;
          const permissionId = await world.runtime.entry.run(manager, (view) =>
            Promise.resolve(
              registeredSemanticQueryFromPinnedView(view, MATERIALS_LIST)!
                .permissionId,
            ),
          );
          const revoked = await pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
            WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3
              AND revoked_at IS NULL`,
            [tenantId, environmentId, permissionId],
          );
          assert.ok(revoked.rowCount);
          const page = await get('work_order', north.recordId, COMPANY);
          const record = page.records[0]!;
          assert.ok(
            !Object.hasOwn(record.values, ORDER_MATERIAL_COST) &&
              record.withheldFieldIds?.includes(ORDER_MATERIAL_COST),
            `a total of totals over materials the reader cannot list was shown: ${JSON.stringify(record)}`,
          );
          assert.equal(canonical(record.values[ORDER_PLANNED_HOURS]), '12');
        } finally {
          await runtime.close();
        }
      },
    );
  },
);

test(
  'ROLLUPS-S1 fix 1: a total of totals over a self-link (a phase under a phase) returns the right sums and does not break other reads',
  { timeout: 1_200_000 },
  async () => {
    await withEphemeralPostgres(
      'rollups-nested-self',
      async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await startRuntime(databaseUrl, 'rollups-nested-self', {
          compiledApplication: workOrderApplication(
            projectAuthored({ extra: selfLinkPatches() }),
          ),
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const succeeded = async (
            operation: string,
            input: Parameters<typeof world.invoke>[1],
          ): Promise<{ recordId: string; revision: number }> => {
            const result = await world.invoke(operation, input);
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          const project = await succeeded('custom_work_order_create', {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: { [o('name')]: 'Self project', [o('start')]: '2026-03-10' },
          });
          const phase = (hours: string, parent?: string) =>
            succeeded('custom_visit_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [v('status')]: 'Open',
                [v('hours')]: hours,
                [v('visit_date')]: '2026-03-05',
              },
              relations: {
                [LINK]: project.recordId,
                ...(parent ? { [SELF_LINK]: parent } : {}),
              },
            });
          // Phase A (1h) has sub-phases B (2h) and C (4h); D (8h) stands alone.
          const a = await phase('1');
          await phase('2', a.recordId);
          await phase('4', a.recordId);
          await phase('8');
          const get = (entity: string, recordId: string) =>
            world.runtime.entry.run(manager, (view) =>
              world.runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${NS}:query.custom_${entity}_get`,
                arguments: {
                  recordId,
                  [`${NS}:parameter.custom_${entity}_get_legal_entity_scope`]:
                    COMPANY,
                },
              }),
            );
          const page = await get('work_order', project.recordId);
          assert.equal(page.records.length, 1, JSON.stringify(page));
          assert.equal(
            canonical(page.records[0]!.values[ORDER_SUB_HOURS]),
            '6',
            "the project's sum of its phases' sub-phase hours (A: 2+4; B, C, D: none)",
          );
          const phasePage = await get('visit', a.recordId);
          assert.equal(
            canonical(phasePage.records[0]!.values[VISIT_SUB_HOURS]),
            '6',
          );
        } finally {
          await runtime.close();
        }
      },
    );
  },
);
