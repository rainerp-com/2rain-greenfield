/**
 * TOTALS-FREE-1: the made-up types Harbour and Berthing. A harbour adds up and
 * counts the berthings that link to it, shows the figures, and two rules go by
 * them: it cannot allow less than what is there. No code names these types.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';

import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import { startRuntime } from './customization-fixture.js';
import { readApp } from './labour-cost-fixture.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { databaseUrlOf } from './prove-1-company.js';
import { entity, field, relation, shopOf } from './role-reads-fixture.js';
import { releaseOf } from './time-billing-fixture.js';

export const HARBOUR = 'custom_harbours';
export const BERTHING = 'custom_berthings';
export const COUNTED = field(`${HARBOUR}_berthed`);
export const TONNES = field(`${HARBOUR}_tonnes`);
export const TWICE = field(`${HARBOUR}_twice_the_tonnes`);
export const LARGEST = field(`${HARBOUR}_largest`);
export const MOST_ALLOWED = field(`${HARBOUR}_allowed_number`);
export const TONNES_ALLOWED = field(`${HARBOUR}_allowed_tonnes`);
const LINK = relation(`${BERTHING}_harbour`);

const number = (label: string, required = false) => ({
  label,
  type: 'decimal',
  scale: 2,
  required,
});
const type = (label: string, more: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...more],
});
const value = (what: Record<string, unknown>) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(HARBOUR),
  value: { showOn: ['page', 'list'], ...what },
});
const total = (
  label: string,
  operator: string,
  maximumLines: number | undefined,
) =>
  value({
    kind: 'total',
    label,
    operator,
    relationId: LINK,
    ...(operator === 'count'
      ? {}
      : { aggregandFieldId: field(`${BERTHING}_weight`) }),
    ...(maximumLines === undefined ? {} : { maximumLines }),
  });
const node = { schemaVersion: 'v6' as const };
const read = (fieldId: string) => ({
  ...node,
  kind: 'field',
  fieldId,
  select: 'value',
});
const atLeast = (name: string, allowed: string, there: string) => ({
  kind: 'addValidation',
  rule: {
    ...node,
    kind: 'validationRule',
    ruleId: `${NS}:rule.${HARBOUR}_allow_${name}`,
    targetId: entity(HARBOUR),
    boundOperationIds: ['create', 'update'].map(
      (verb) => `${NS}:operation.${HARBOUR}_${verb}`,
    ),
    trigger: { kind: 'afterDefaultsOrChangedFields', ...node },
    absence: { kind: 'validationThreeValued', ...node },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: `Less ${name} is allowed than there is.`,
    fieldAnchors: [allowed],
    predicate: {
      ...node,
      kind: 'comparison',
      operator: 'greaterThanOrEqual',
      left: read(allowed),
      right: read(there),
    },
  },
});

/** `maximumLines`: what an older design wrote down; a new one leaves it out. */
export const harbourDesign = (maximumLines?: number): readonly unknown[] => [
  {
    kind: 'changeSet',
    patches: [
      type('Harbours', [
        { label: 'Allowed number', type: 'number' },
        number('Allowed tonnes'),
      ]),
      type('Berthings', [number('Weight', true)]),
      {
        kind: 'addLink',
        entity: entity(BERTHING),
        label: 'Harbour',
        target: entity(HARBOUR),
        required: false,
      },
    ],
  },
  {
    kind: 'changeSet',
    patches: [
      total('Berthed', 'count', maximumLines),
      total('Tonnes', 'sum', maximumLines),
      total('Largest', 'max', maximumLines),
      value({
        kind: 'derivedTotal',
        label: 'Twice the tonnes',
        scale: 2,
        expression: {
          kind: 'arithmetic',
          operator: 'multiply',
          left: { kind: 'value', label: 'Tonnes' },
          right: { kind: 'decimalLiteral', value: '2' },
        },
      }),
    ],
  },
  atLeast('number', MOST_ALLOWED, COUNTED),
  atLeast('tonnes', TONNES_ALLOWED, TONNES),
];

/** The types in a company of their own, with a second company beside it. */
export async function withHarbours(
  name: string,
  design: readonly unknown[],
  body: (w: Awaited<ReturnType<typeof openHarbours>>) => Promise<void>,
): Promise<void> {
  const { authored, said } = shopOf(design);
  assert.equal(said, null);
  const release = releaseOf({ ...authored, package: readApp().package });
  await withEphemeralPostgres(
    name,
    async ({ connection, pool }) => {
      const runtime = await startRuntime(databaseUrlOf(connection), name, {
        compiledApplication: release as never,
      });
      try {
        await body(
          await openHarbours(
            worldOver(runtime, String(connection.database)),
            pool,
          ),
        );
      } finally {
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

async function openHarbours(
  world: ReturnType<typeof worldOver>,
  pool: pg.Pool,
) {
  const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
  const { tenant, environment, releaseId } = await world.runtime.entry.run(
    manager,
    async (view) => ({
      tenant: view.tenantId,
      environment: view.environmentId,
      releaseId: view.release.releaseId,
    }),
  );
  const { rows } = await pool.query<{ storage: StorageTargetPayloadV1 }>(
    `SELECT north_star_internal.booking_projection($1, $2, $3, 'storageTargetPayload') AS storage`,
    [tenant, environment, releaseId],
  );
  const { storage } = rows[0]!;
  const tableOf = (of: string) =>
    storage.entities.find(({ entityId }) => entityId === entity(of))!;
  const other = randomUUID();
  const made = async (
    local: string,
    values: Record<string, string>,
    links: Record<string, string> = {},
    company: string = COMPANY,
  ) => {
    const recordId = randomUUID();
    const done = await world.invoke(`${local}_create`, {
      recordId,
      legalEntityId: company,
      values: Object.fromEntries(
        Object.entries(values).map(([k, v]) => [field(`${local}_${k}`), v]),
      ),
      relations: Object.fromEntries(
        Object.entries(links).map(([k, v]) => [relation(`${local}_${k}`), v]),
      ),
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return recordId;
  };
  const get = async (
    local: string,
    recordId: string,
    company: string = COMPANY,
  ) =>
    (
      await world.runtime.entry.run(manager, (view) =>
        world.runtime.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: `${NS}:query.${local}_get`,
          arguments: {
            recordId,
            [`${NS}:parameter.${local}_get_legal_entity_scope`]: company,
          },
        }),
      )
    ).records[0] ?? null;
  const act = async (
    local: string,
    verb: string,
    recordId: string,
    more: Record<string, unknown> = {},
    revision?: number,
  ) =>
    world.invoke(`${local}_${verb}`, {
      recordId,
      expectedRevision: revision ?? (await get(local, recordId))!.revision,
      ...more,
    } as never);
  const south = await world.invoke('legal_entity_create', {
    recordId: other,
    values: {
      [`${NS}:field.legal_entity_code`]: 'SOUTH',
      [`${NS}:field.legal_entity_name`]: 'South',
      [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
      [`${NS}:field.legal_entity_is_default`]: false,
    },
  });
  assert.equal(south.outcome, 'succeeded');
  /** So many more records, each like this one, written past the save. */
  const copied = async (of: string, recordId: string, many: number) => {
    const table = tableOf(of).physicalTableName;
    const { rows: columns } = await pool.query<{ name: string }>(
      `SELECT quote_ident(column_name) AS name FROM information_schema.columns
        WHERE table_schema = 'north_star_module' AND table_name = $1 AND is_generated = 'NEVER'`,
      [table],
    );
    const client = await pool.connect();
    try {
      await client.query("SET session_replication_role = 'replica'");
      const done = await client.query(
        `INSERT INTO north_star_module."${table}" (${columns.map((one) => one.name).join(', ')})
         SELECT ${columns.map((one) => (one.name === 'record_id' ? 'gen_random_uuid()' : `one.${one.name}`)).join(', ')}
           FROM (SELECT * FROM north_star_module."${table}" WHERE record_id = $1) one,
                generate_series(1, $2::int)`,
        [recordId, many],
      );
      assert.equal(done.rowCount, many);
      await client.query(`ANALYZE north_star_module."${table}"`);
    } finally {
      await client.query("SET session_replication_role = 'origin'");
      client.release();
    }
  };
  return { world, pool, storage, other, made, get, act, copied, tableOf };
}
