// postgres-suite: postgres-227 (estimate 354 s)
/**
 * FAB-GAPS-2 on PostgreSQL.
 *
 * - DIVIDE: an installed release (release verification runs) whose lines
 *   store "Per day" = amount / days (money / number = money) and whose header
 *   shows "Spent share" = total / budget on read (money / money = a number).
 *   Each quotient is rounded once, half away from zero; a zero divisor leaves
 *   the value empty and the write still succeeds.
 * - LINK LATER ON LINES: a published record type with a line table and a
 *   saved line gains an optional link on its lines through Customize; the
 *   line table gets a nullable column, the old line keeps it empty, a new
 *   line picks it.
 *
 * Controls: test/evidence/FAB-GAPS-2.expected-red.json.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import * as customization from '../../packages/customization/src/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  compiledApplication,
  startRuntime,
} from '../helpers/customization-fixture.js';
import {
  amountDerivation,
  AMOUNT,
  CONTRACT,
  contractType,
  currencyCreateOnly,
  h,
  l,
  LINES,
  lineTable,
  NS,
  PARENT,
  patchedAuthored,
  rentalApplication,
  totalRollup,
  TOTAL,
  type Authored,
} from '../helpers/line-totals-fixture.js';
import { withoutCapabilityMoves } from '../helpers/without-capability-moves.js';
import { withoutDocumentPosting } from '../helpers/without-document-posting.js';
import { withoutCommerceReaders } from '../helpers/without-stated-total.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const canonical = (value: unknown) =>
  typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;
const money = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
});
const PER_DAY = l('per_day');
const BUDGET = h('budget');
const SHARE = h('spent_share');
const quotient = (left: string, right: string, scale: number) => ({
  kind: 'arithmetic',
  operator: 'divide',
  left: { kind: 'field', fieldId: left },
  right: { kind: 'field', fieldId: right },
  scale,
  rounding: 'halfAwayFromZero',
});

function divisionAuthored(): Authored {
  // The permission bindings rentalApplication reads are the base fixture's.
  patchedAuthored();
  const base = withoutCapabilityMoves(
    withoutCommerceReaders(
      withoutDocumentPosting(
        JSON.parse(
          readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
        ) as Record<string, unknown>,
      ),
    ),
  );
  const result = customization.applyCustomizationPatches(
    base,
    [
      { ...contractType, fields: [...contractType.fields, money('Budget')] },
      { ...lineTable, fields: [...lineTable.fields, money('Per day')] },
    ].map((patch) => customization.CustomizationPatchSchema.parse(patch)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  const authored = result.authored as Authored;
  authored.createOnlyFields = [currencyCreateOnly];
  authored.derivedDecimals = [
    amountDerivation,
    {
      schemaVersion: 'v6',
      fieldId: PER_DAY,
      entityId: LINES,
      expression: quotient(AMOUNT, l('days'), 2),
      rounding: 'halfAwayFromZero',
    },
  ];
  authored.rollups = [totalRollup(1_000)];
  authored.derivedTotals = [
    {
      schemaVersion: 'v6',
      fieldId: SHARE,
      entityId: CONTRACT,
      label: 'Spent share',
      expression: quotient(TOTAL, BUDGET, 4),
      rounding: 'halfAwayFromZero',
      precision: 20,
      scale: 4,
    },
  ];
  return authored;
}

test(
  'a quotient is stored and read exact, rounded once, and a zero divisor leaves it empty',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'fab-gaps-2-divide',
      async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        // Installing runs release verification on the dividing release.
        const runtime = await startRuntime(databaseUrl, 'fab-gaps-2-divide', {
          compiledApplication: rentalApplication(divisionAuthored()),
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const header = async (budget: string) => {
            const created = await world.invoke(
              'custom_rental_contract_create',
              {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [h('name')]: `Job ${budget}`,
                  [h('currency')]: 'USD',
                  [BUDGET]: budget,
                },
              },
            );
            assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
            return created.readBack!.recordId;
          };
          let number = 0;
          const line = async (
            parent: string,
            values: Record<string, string>,
          ) => {
            const result = await world.invoke(
              'custom_rental_contract_lines_create',
              {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [l('line_number')]: String(++number),
                  [l('item')]: 'Welding',
                  ...Object.fromEntries(
                    Object.entries(values).map(([k, v]) => [l(k), v]),
                  ),
                },
                relations: { [PARENT]: parent },
              },
            );
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!.recordId;
          };
          const read = async (local: string, recordId: string) =>
            world.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              async (view) => {
                const result = await world.runtime.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: `${NS}:query.${local}_get`,
                  arguments: {
                    recordId,
                    [`${NS}:parameter.${local}_get_legal_entity_scope`]:
                      COMPANY,
                  },
                });
                assert.equal(result.records.length, 1, JSON.stringify(result));
                return result.records[0]!.values;
              },
            );
          const lineValues = async (recordId: string) => {
            const values = await read('custom_rental_contract_lines', recordId);
            return [canonical(values[AMOUNT]), canonical(values[PER_DAY])];
          };

          const job = await header('300');
          // 3 x 33.33 x 50% = 49.995 stores 50.00; 50.00 / 3 = 16.666... is
          // 16.67 (a truncating division would store 16.66).
          const halved = await line(job, {
            days: '3',
            daily_rate: '33.33',
            discount: '50',
          });
          assert.deepEqual(await lineValues(halved), ['50', '16.67']);
          // 7 days at 30.6 = 214.20; / 7 = 30.6.
          const week = await line(job, { days: '7', daily_rate: '30.6' });
          assert.deepEqual(await lineValues(week), ['214.2', '30.6']);
          // Zero days: amount 0, per day 0 / 0 is EMPTY, and the line saves.
          const idle = await line(job, { days: '0', daily_rate: '10' });
          assert.deepEqual(await lineValues(idle), ['0', null]);
          // Header on read: 264.20 / 300 = 0.880666... is 0.8807 (a plain
          // number: money / money).
          const totals = await read('custom_rental_contract', job);
          assert.equal(canonical(totals[TOTAL]), '264.2');
          assert.equal(canonical(totals[SHARE]), '0.8807');
          // A zero budget: the share is empty, the total still reads.
          const unbudgeted = await header('0');
          await line(unbudgeted, { days: '2', daily_rate: '5' });
          const empty = await read('custom_rental_contract', unbudgeted);
          assert.equal(canonical(empty[TOTAL]), '10');
          assert.equal(empty[SHARE] ?? null, null);
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

const JOB = `${NS}:entity.custom_job`;
const JOB_LINES = `${NS}:entity.custom_job_lines`;
const FOREMAN = `${NS}:relation.custom_job_lines_foreman`;

test(
  'an optional link added to a published line table with a saved line is a nullable column the old line keeps empty',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'fab-gaps-2-line-link',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'fab-gaps-2-line-link',
          compiledApplication,
        };
        let runtime = await openComposedApplicationRuntime(options);
        const service = await openCustomizeService(options);
        const save = async (change: unknown) => {
          const draft = await service.service.draft(
            change,
            'declarativeEditor',
          );
          assert.ok(draft.status === 'drafted', JSON.stringify(draft));
          await service.service.approve(draft.patchId);
          return service.service.activate(draft.patchId);
        };
        const columns = async () =>
          (
            await pool.query<{
              table_schema: string;
              table_name: string;
              column_name: string;
              is_nullable: string;
              data_type: string;
            }>(
              `SELECT table_schema, table_name, column_name, is_nullable, data_type
                 FROM information_schema.columns
                WHERE table_schema NOT IN ('pg_catalog','information_schema')
                ORDER BY table_schema, table_name, ordinal_position`,
            )
          ).rows;
        try {
          await save({
            kind: 'changeSet',
            patches: [
              {
                kind: 'addRecordType',
                label: 'Job',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
              },
              {
                kind: 'addLineTable',
                entity: JOB,
                label: 'Phases',
                fields: [{ label: 'Phase', type: 'text' }],
              },
            ],
          });
          // The published runtime serves the new type.
          await runtime.close();
          runtime = await openComposedApplicationRuntime(options);
          let world = worldOver(
            runtime,
            String(connection.database),
            options.databaseUrl,
            options.tenantSlug,
          );
          const job = await world.invoke('custom_job_create', {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: { [`${NS}:field.custom_job_name`]: 'Mezzanine' },
          });
          assert.equal(job.outcome, 'succeeded', JSON.stringify(job));
          let lines = 0;
          const phase = (name: string, relations: Record<string, string>) =>
            world.invoke('custom_job_lines_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [`${NS}:field.custom_job_lines_line_number`]: String(++lines),
                [`${NS}:field.custom_job_lines_phase`]: name,
              },
              relations: {
                [`${NS}:relation.custom_job_lines_parent`]:
                  job.readBack!.recordId,
                ...relations,
              },
            });
          const old = await phase('Cut', {});
          assert.equal(old.outcome, 'succeeded', JSON.stringify(old));
          const before = await columns();

          // The owner forgot "Foreman" on the phases: an optional link later.
          await save({
            kind: 'addLink',
            entity: JOB_LINES,
            label: 'Foreman',
            target: JOB,
          });
          const added = (await columns()).filter(
            (column) =>
              !before.some(
                (prior) =>
                  prior.table_schema === column.table_schema &&
                  prior.table_name === column.table_name &&
                  prior.column_name === column.column_name,
              ),
          );
          const uuid = added.filter((column) => column.data_type === 'uuid');
          assert.equal(uuid.length, 1, JSON.stringify(added));
          assert.equal(uuid[0]!.is_nullable, 'YES');
          const table = `"${uuid[0]!.table_schema}"."${uuid[0]!.table_name}"`;
          const link = async (id: string) =>
            (
              await pool.query<{ link: string | null }>(
                `SELECT "${uuid[0]!.column_name}"::text AS link FROM ${table} WHERE record_id = $1`,
                [id],
              )
            ).rows.map((row) => row.link);
          assert.deepEqual(await link(old.readBack!.recordId), [null]);

          await runtime.close();
          runtime = await openComposedApplicationRuntime(options);
          world = worldOver(
            runtime,
            String(connection.database),
            options.databaseUrl,
            options.tenantSlug,
          );
          const linked = await phase('Weld', {
            [FOREMAN]: job.readBack!.recordId,
          });
          assert.equal(linked.outcome, 'succeeded', JSON.stringify(linked));
          assert.deepEqual(await link(linked.readBack!.recordId), [
            job.readBack!.recordId,
          ]);
          assert.deepEqual(await link(old.readBack!.recordId), [null]);
        } finally {
          await service.close();
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
