// postgres-suite: postgres-767 (estimate 120 s)
/**
 * TOTALS-RULE-1: what one press costs on a record that many others take from:
 * with 1,000, 10,000 and 100,000 records counted. It prints the middle time of
 * a press, writes no more than one record at a time, and holds that the limit
 * is still right at the largest number, which no ordinary use should meet. The
 * same of one press that makes fifty lines, all on a record with 100,000.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const id = (local: string) => `${NS}:${local}`;
const type = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Name', type: 'text', required: true },
    { label: 'Quantity', type: 'decimal', scale: 2, required: true },
  ],
});
const DESIGN = [
  type('Pool'),
  type('Draw'),
  {
    kind: 'addLink',
    entity: id('entity.custom_draw'),
    target: id('entity.custom_pool'),
    label: 'Pool',
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: id('entity.custom_pool'),
    value: {
      kind: 'total',
      label: 'Drawn',
      relationId: id('relation.custom_draw_pool'),
      operator: 'sum',
      aggregandFieldId: id('field.custom_draw_quantity'),
      showOn: ['page'],
    },
  },
];
const LIMIT = {
  kind: 'declareTakenLimit',
  entity: id('entity.custom_pool'),
  total: id('field.custom_pool_drawn'),
  atMost: id('field.custom_pool_quantity'),
};
const lines = (of: string) => [
  {
    kind: 'addLineTable',
    entity: id(`entity.custom_${of}`),
    label: 'Lines',
    fields: [
      { label: 'What', type: 'text' },
      { label: 'Quantity', type: 'decimal', scale: 2, required: true },
    ],
  },
  {
    kind: 'addLink',
    entity: id(`entity.custom_${of}_lines`),
    target: id('entity.custom_pool'),
    label: 'Pool',
  },
];
const copied = (from: string, to: string, one: string) => ({
  from: id(`${from}_${one}`),
  to: id(`${to}_${one}`),
});
/** "Make a call" on a plan makes a call with a line for each of its own. */
const FIFTY = [
  type('Plan'),
  ...lines('plan'),
  type('Call'),
  ...lines('call'),
  {
    kind: 'addLink',
    entity: id('entity.custom_call'),
    target: id('entity.custom_plan'),
    label: 'Plan',
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: id('entity.custom_pool'),
    value: {
      kind: 'total',
      label: 'Called',
      relationId: id('relation.custom_call_lines_pool'),
      operator: 'sum',
      aggregandFieldId: id('field.custom_call_lines_quantity'),
      showOn: ['page'],
    },
  },
  { ...LIMIT, total: id('field.custom_pool_called') },
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Make a call',
    source: id('entity.custom_plan'),
    target: {
      kind: 'create',
      entity: id('entity.custom_call'),
      backLink: id('relation.custom_call_plan'),
      header: ['name', 'quantity'].map((one) =>
        copied('field.custom_plan', 'field.custom_call', one),
      ),
      lines: {
        from: id('relation.custom_plan_lines_parent'),
        to: id('relation.custom_call_lines_parent'),
        map: [
          copied(
            'field.custom_plan_lines',
            'field.custom_call_lines',
            'quantity',
          ),
          copied(
            'relation.custom_plan_lines',
            'relation.custom_call_lines',
            'pool',
          ),
        ],
      },
      repeat: 'eachPress',
    },
  },
];

test(
  'a press on a record that many others take from',
  { timeout: 600_000 },
  () =>
    withEphemeralPostgres(
      'totals-rule-size',
      async ({ connection, pool }) => {
        const url = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await startRuntime(url, 'totals-rule-size', {
          compiledApplication: installableRelease([
            ...DESIGN,
            LIMIT,
            ...FIFTY,
          ] as never),
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        });
        try {
          const world = worldOver(
            runtime,
            String(connection.database),
            url,
            'totals-rule-size',
          );
          const add = async (
            local: string,
            values: Record<string, string>,
            links: Record<string, string> = {},
          ) => {
            const recordId = randomUUID();
            const done = await world.invoke(`custom_${local}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: Object.fromEntries(
                Object.entries(values).map(([k, v]) => [
                  id(`field.custom_${local}_${k}`),
                  v,
                ]),
              ),
              relations: Object.fromEntries(
                Object.entries(links).map(([k, v]) => [
                  id(`relation.custom_${local}_${k}`),
                  v,
                ]),
              ),
            } as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return recordId;
          };
          /** Copies of one real record, made by the owner of the test database. */
          const copies = async (local: string, one: string, many: number) => {
            const { rows } = await pool.query<{ name: string }>(
              `SELECT e->>'physicalTableName' AS name
               FROM platform.release_artifact_blobs blob,
                    jsonb_array_elements(CASE WHEN blob.artifact_kind='projectionChunk' AND convert_from(blob.canonical_bytes,'UTF8') LIKE '%"storageTargetPayload"%'
                      THEN convert_from(blob.canonical_bytes,'UTF8')::jsonb->'entities' ELSE '[]'::jsonb END) e
              WHERE e->>'entityId' = $1`,
              [id(`entity.custom_${local}`)],
            );
            const table = `north_star_module."${rows[0]!.name}"`;
            const stored = (
              await pool.query<{ columns: string }>(
                `SELECT string_agg('"' || column_name || '"', ', ' ORDER BY ordinal_position) AS columns
                 FROM information_schema.columns
                WHERE table_schema = 'north_star_module' AND table_name = $1
                  AND is_generated = 'NEVER' AND is_identity = 'NO'`,
                [rows[0]!.name],
              )
            ).rows[0]!.columns;
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                'SET LOCAL session_replication_role = replica',
              );
              await client.query(
                `INSERT INTO ${table} (${stored})
               SELECT ${stored.replace('"record_id"', 'gen_random_uuid()')}
                 FROM ${table} d, generate_series(1, $2::int)
                WHERE d.record_id = $1`,
                [one, many],
              );
              await client.query('COMMIT');
              await client.query(`ANALYZE ${table}`);
            } finally {
              client.release();
            }
          };
          const times: string[] = [];
          for (const counted of [1_000, 10_000, 100_000]) {
            const of = await add('pool', {
              name: `With ${String(counted)}`,
              // Ten short of the number, so that the wall is not met first.
              quantity: String(counted - 5),
            });
            const one = await add(
              'draw',
              { name: 'A', quantity: '1' },
              { pool: of },
            );
            await copies('draw', one, counted - 16);
            const took: number[] = [];
            for (let press = 0; press < 5; press += 1) {
              const from = process.hrtime.bigint();
              await add('draw', { name: 'B', quantity: '1' }, { pool: of });
              took.push(Number(process.hrtime.bigint() - from) / 1e6);
            }
            const middle = took.sort((a, b) => a - b)[2]!;
            times.push(`${String(counted)}: ${middle.toFixed(0)} ms`);
            await assert.rejects(
              add('draw', { name: 'C', quantity: '5.01' }, { pool: of }),
              /5 is left/u,
            );
          }
          console.log(`TOTALS-RULE-1 one press, ${times.join(', ')}`);

          const of = await add('pool', { name: 'Fifty', quantity: '99901' });
          const plan = await add('plan', { name: 'Fifty', quantity: '1' });
          for (let line = 1; line <= 50; line += 1)
            await add(
              'plan_lines',
              { line_number: String(line), quantity: '1' },
              { parent: plan, pool: of },
            );
          const call = await add('call', { name: 'Old', quantity: '1' });
          const old = await add(
            'call_lines',
            { line_number: '1', quantity: '1' },
            { parent: call, pool: of },
          );
          // Room for two presses of fifty, and not for a third.
          await copies('call_lines', old, 99_800);
          const make = async () =>
            world.invoke('custom_plan_call_generate', {
              recordId: plan,
              expectedRevision: (await world.read('custom_plan', plan))
                .revision,
            } as never);
          const from = process.hrtime.bigint();
          assert.equal((await make()).outcome, 'succeeded');
          console.log(
            `TOTALS-RULE-1 fifty lines on a record with 100,000: ${(Number(process.hrtime.bigint() - from) / 1e6).toFixed(0)} ms`,
          );
          assert.equal((await make()).outcome, 'succeeded');
          await assert.rejects(make(), /cannot go above/u);
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
