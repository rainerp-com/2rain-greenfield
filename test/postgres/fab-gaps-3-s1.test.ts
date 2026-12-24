// postgres-suite: postgres-301 (estimate 109 s)
/**
 * FAB-GAPS-3-S1 on PostgreSQL (docs/design-notes/FAB-GAPS-3.md §2-§3).
 * F2: a work order's "Done hours" counts only its visits in stage Done, by
 * state ID, live on the next read after a Finish; "Long finished hours"
 * counts visits in Done or Billed over five hours (review follow-up 3: two
 * stages and a condition). Amendment 3: a line fill
 * inserts through the line type's own create, so a fill that would pass a
 * total's line maximum is refused whole and writes no line (the reason the
 * F1 table classifies line fill `none`).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  LINK,
  NS,
  o,
  ORDER,
  v,
  VISIT,
  workOrderApplication,
  workOrderAuthored,
} from '../helpers/filtered-aggregates-fixture.js';
import { fill, fillFixture, field } from '../helpers/line-fill-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { canonical } from '../helpers/line-totals-suite.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const DONE_HOURS = `${NS}:field.custom_work_order_done_hours`;
const LONG_HOURS = `${NS}:field.custom_work_order_long_finished_hours`;
const url = (connection: {
  user?: unknown;
  host?: unknown;
  port?: unknown;
  database?: unknown;
}) =>
  `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;

test(
  'FAB-GAPS-3-S1 F2: a total of only the visits in stage Done counts by state ID and follows a Finish',
  { timeout: 900_000 },
  async () => {
    const authored = workOrderAuthored({
      aggregates: false,
      patches: [
        {
          kind: 'declareLifecycle',
          entity: VISIT,
          initial: 'Planned',
          states: [
            { label: 'Planned' },
            { label: 'Done' },
            { label: 'Billed' },
          ],
          transitions: [
            { label: 'Finish', from: 'Planned', to: 'Done' },
            { label: 'Bill', from: 'Done', to: 'Billed' },
          ],
        },
        {
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: ORDER,
          value: {
            kind: 'total',
            label: 'Done hours',
            relationId: LINK,
            operator: 'sum',
            aggregandFieldId: v('hours'),
            stages: ['Done'],
          },
        },
        // Review follow-up 3: two stages (one any group) and a condition.
        {
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: ORDER,
          value: {
            kind: 'total',
            label: 'Long finished hours',
            relationId: LINK,
            operator: 'sum',
            aggregandFieldId: v('hours'),
            where: [
              { fieldId: v('hours'), operator: 'greaterThan', value: '5' },
            ],
            stages: ['Done', 'Billed'],
          },
        },
      ],
    });
    await withEphemeralPostgres('fab-gaps-3-stages', async ({ connection }) => {
      const runtime = await startRuntime(url(connection), 'fab-gaps-3-stages', {
        compiledApplication: workOrderApplication(authored),
      });
      try {
        const world = worldOver(runtime, String(connection.database));
        const succeeded = async (
          operation: string,
          input: Parameters<typeof world.invoke>[1],
        ) => {
          const result = await world.invoke(operation, input);
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          return result.readBack!;
        };
        const order = await succeeded('custom_work_order_create', {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: { [o('name')]: 'Bay 3 frame', [o('start')]: '2026-03-10' },
        });
        const visit = (hours: string) =>
          succeeded('custom_visit_create', {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [v('status')]: 'Open',
              [v('hours')]: hours,
              [v('visit_date')]: '2026-03-05',
            },
            relations: { [LINK]: order.recordId },
          });
        const totals = async () => {
          const page = await world.runtime.entry.run(manager, (view) =>
            world.runtime.queryGateway.invoke(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: `${NS}:query.custom_work_order_get`,
              arguments: {
                recordId: order.recordId,
                [`${NS}:parameter.custom_work_order_get_legal_entity_scope`]:
                  COMPANY,
              },
            }),
          );
          assert.equal(page.records.length, 1, JSON.stringify(page));
          const values = page.records[0]!.values;
          return [canonical(values[DONE_HOURS]), canonical(values[LONG_HOURS])];
        };
        const cut = await visit('8');
        const trim = await visit('4');
        assert.deepEqual(
          await totals(),
          ['0', '0'],
          'a Planned visit was counted',
        );
        const finished = await succeeded('custom_visit_action_finish', {
          recordId: cut.recordId,
          expectedRevision: cut.revision,
        });
        assert.equal(
          (await totals())[0],
          '8',
          'the Done visit was not counted, or a Planned one was',
        );
        await succeeded('custom_visit_action_finish', {
          recordId: trim.recordId,
          expectedRevision: trim.revision,
        });
        assert.deepEqual(
          await totals(),
          ['12', '8'],
          'the condition did not hold the 4-hour Done visit out of the two-stage total',
        );
        await succeeded('custom_visit_action_bill', {
          recordId: finished.recordId,
          expectedRevision: finished.revision,
        });
        assert.deepEqual(
          await totals(),
          ['4', '8'],
          'a Billed visit left the Done-or-Billed total, or stayed in Done',
        );
      } finally {
        await runtime.close();
      }
    });
  },
);

test(
  'FAB-GAPS-3-S1 F1 (amendment 3): a line fill past a total’s line maximum is refused whole',
  { timeout: 900_000 },
  async () => {
    const { authored, bindings } = fillFixture(false, {}, [
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: fill.targetEntity,
        value: {
          kind: 'total',
          label: 'Line count',
          relationId: fill.targetLines,
          operator: 'count',
          maximumLines: 2,
        },
      },
    ]);
    await withEphemeralPostgres(
      'fab-gaps-3-fill',
      async ({ connection, pool }) => {
        const runtime = await startRuntime(url(connection), 'fab-gaps-3-fill', {
          compiledApplication: rentalApplication(authored, bindings),
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const created = async (
            operation: string,
            input: Parameters<typeof world.invoke>[1],
          ) => {
            const result = await world.invoke(operation, input);
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!.recordId;
          };
          const source = await created('custom_pattern_create', {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [field('pattern_name')]: 'Pattern',
              [field('pattern_batch')]: '4',
            },
          });
          const target = await created('custom_sheet_create', {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [field('sheet_name')]: 'Sheet',
              [field('sheet_ordered')]: '4',
            },
            relations: { [fill.sourceLink]: source },
          });
          for (const number of [1, 2, 3])
            await created('custom_pattern_lines_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [field('pattern_lines_note')]: 'Strip',
                [field('pattern_lines_amount')]: '2.5',
                [field('pattern_lines_line_number')]: String(number),
              },
              relations: { [fill.sourceLines]: source },
            });
          const preview = await world.runtime.entry.run(manager, (view) =>
            world.runtime.operationGateway.previewLineFill(
              view,
              fill.id,
              target,
            ),
          );
          assert.equal(preview.rows.length, 3);
          const outcome = await world
            .invoke('custom_sheet_fill', preview.input)
            .then(
              (result) => `${result.outcome} ${JSON.stringify(result)}`,
              (error: unknown) =>
                `${String((error as { code?: unknown }).code)} ${String(error)}`,
            );
          assert.match(
            outcome,
            /MODULE_LINE_MAXIMUM_EXCEEDED/u,
            'a fill past the line maximum was accepted',
          );
          const lines = await pool.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM platform.line_fill_claims WHERE target_id=$1`,
            [target],
          );
          assert.equal(lines.rows[0]!.n, 0, 'a refused fill left lines');
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
