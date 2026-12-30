/**
 * OUTSIDE-1, the visitor: a made-up shop whose pages for everyone show machines
 * (by a yes), jobs (by a stage) and places that all companies share, with
 * records in the tables its compiled design names, and the visitor's own login.
 * The tables are made as the storage step makes them, by its login and with
 * forced row security; right and policy of the reader come from the migration.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import pg from 'pg';

import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { storageTarget } from './composed-application-suite.js';
import {
  CHANGES,
  doorWorld,
  NAME,
  PRICE,
  SIZE,
  type Json,
} from './outside-door-world.js';
import { jobStage, SITE, viewIdOf } from './outside-fixture.js';
import {
  entity,
  field,
  JOB,
  MACHINE,
  roleReadsRelease,
  shop,
} from './role-reads-fixture.js';

export const PLACE = 'custom_places';
export const REMARK = field(`${MACHINE}_remark`);
export const STAGE = `northstar.app:derived_state_field.machine.${JOB}`;
export const ALL: Parameters<typeof shop> = [
  ...CHANGES,
  {
    kind: 'addRecordType',
    label: 'Places',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Open to visitors', type: 'yesNo' },
      {
        label: 'Rent',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
      },
      { label: 'Since', type: 'date' },
      { label: 'Currency', type: 'currency', required: true },
      {
        label: 'Deposit',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
      },
    ],
  },
  {
    kind: 'addField',
    entity: entity(PLACE),
    field: { label: 'Floor space', type: 'quantity', unit: 'm2', scale: 1 },
  },
  {
    kind: 'addField',
    entity: entity(PLACE),
    field: { label: 'Kept for', type: 'text' },
  },
  {
    kind: 'declareOutsideView',
    entity: entity(PLACE),
    audience: 'everyone',
    title: 'Where we are',
    onlyWhen: field(`${PLACE}_open_to_visitors`),
    fields: [
      'since',
      'name',
      'rent',
      'open_to_visitors',
      'deposit',
      'floor_space',
      'kept_for',
    ].map((one) => field(`${PLACE}_${one}`)),
  },
  (now: Json) => ({
    kind: 'declareOutsideView',
    entity: entity(JOB),
    audience: 'everyone',
    title: 'Work we did',
    fields: [field(`${JOB}_name`)],
    stages: [jobStage(now, 'Done')],
  }),
  (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    title: 'About us',
    parts: [
      `cards ${viewIdOf(now, 'Where we are')}`,
      `cards ${viewIdOf(now, 'Work we did')}`,
    ],
  }),
];
/** Such a shop with its storage. */
export const shopWith = (...all: Parameters<typeof shop>) => {
  const { authored, said } = shop(...all);
  assert.equal(said, null);
  return {
    design: authored as Json,
    storage: storageTarget(
      parseCompiledApplication(roleReadsRelease(...all)).application.compiled,
    ) as unknown as Json,
  };
};
export const visitorShop = shopWith(...ALL);
export const VIEWS = {
  machines: viewIdOf(visitorShop.design, 'What we rent'),
  jobs: viewIdOf(visitorShop.design, 'Work we did'),
  places: viewIdOf(visitorShop.design, 'Where we are'),
  customers: viewIdOf(visitorShop.design, 'Your jobs'),
};
export const DONE = jobStage(visitorShop.design, 'Done');
export const OPEN = jobStage(visitorShop.design, 'Open');

interface Stored {
  entityId: string;
  physicalTableName: string;
  legalEntity?: unknown;
  columns: {
    canonicalFieldId: string;
    physicalName: string;
    postgresqlType: string;
  }[];
  foldedColumns: { physicalName: string }[];
  indexes: { physicalName: string; columnNames: string[] }[];
}
export const storedType = (local: string) =>
  (visitorShop.storage.entities as Stored[]).find(
    (one) => one.entityId === entity(local),
  )!;
export const columnOf = (local: string, fieldId: string) => {
  const found = storedType(local).columns.find(
    (one) => one.canonicalFieldId === fieldId,
  );
  assert.ok(found, fieldId);
  return found.physicalName;
};

/** These tables, as they stand before the migration that is tested. */
export async function makeRecordTables(
  admin: pg.Pool | pg.PoolClient,
  types: readonly Stored[] = [MACHINE, JOB, PLACE].map(storedType),
) {
  for (const one of types) {
    const table = `north_star_module."${one.physicalTableName}"`;
    const known = new Set(
      [...one.columns, ...one.foldedColumns].map((c) => c.physicalName),
    );
    const links = [
      ...new Set(one.indexes.flatMap(({ columnNames }) => columnNames)),
    ].filter((name) => name.startsWith('nsm_') && !known.has(name));
    const columns = [
      ...one.columns.map((c) => `"${c.physicalName}" ${c.postgresqlType}`),
      ...one.foldedColumns.map((c) => `"${c.physicalName}" text`),
      ...links.map((name) => `"${name}" uuid`),
    ];
    await admin.query(
      [
        'SET ROLE north_star_module_materializer',
        `CREATE TABLE ${table} (tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
           ${one.legalEntity ? 'legal_entity_id uuid NOT NULL,' : ''} record_id uuid NOT NULL,
           revision bigint NOT NULL DEFAULT 1, archived_at timestamptz,
           ${columns.join(', ')},
           PRIMARY KEY (tenant_id, environment_id, record_id))`,
        ...one.indexes.map(
          (index) =>
            `CREATE INDEX "${index.physicalName}" ON ${table} (${index.columnNames.map((name) => `"${name}"`).join(', ')})`,
        ),
        `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
        `ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`,
        'RESET ROLE',
      ].join(';'),
    );
  }
}

/** What one value of a record looks like to a visitor. */
export interface Seen {
  readonly label: string;
  readonly kind: string;
  readonly value: unknown;
  readonly unit?: string;
}
export interface SeenRecord {
  readonly id: string;
  readonly fields: readonly Seen[];
}
export interface SeenRecords {
  readonly records: readonly SeenRecord[];
  readonly more: boolean;
}
export const said = (one: SeenRecord | null) =>
  one && one.fields.map(({ label, value }) => [label, value]);

type Values = Readonly<Record<string, unknown>>;
/** `made`: a shop with more than the one above, whose tables are the same. */
export async function visitorWorld(
  admin: pg.Pool,
  connection: pg.PoolConfig,
  made = visitorShop,
) {
  const w = await doorWorld(admin, connection, made);
  const visitor = new pg.Pool({
    ...connection,
    user: 'north_star_visitor',
    max: 2,
  });
  visitor.on('error', () => undefined);
  const at = [w.scope.tenantId, w.scope.environmentId];
  /** A record as staff left it. */
  const add = async (
    local: string,
    values: Values,
    company = w.west,
    id: string = randomUUID(),
  ) => {
    const { legalEntity, physicalTableName } = storedType(local);
    const names = [
      'tenant_id',
      'environment_id',
      'record_id',
      ...(legalEntity ? ['legal_entity_id'] : []),
      ...Object.keys(values).map((one) => `"${columnOf(local, one)}"`),
    ];
    const given = [
      ...at,
      id,
      ...(legalEntity ? [company] : []),
      ...Object.values(values),
    ];
    await admin.query(
      `INSERT INTO north_star_module."${physicalTableName}" (${names.join(', ')})
       VALUES (${given.map((_, n) => `$${String(n + 1)}`).join(', ')})`,
      given,
    );
    return id;
  };
  const change = async (local: string, id: string, set: string) => {
    const { rowCount } = await admin.query(
      `UPDATE north_star_module."${storedType(local).physicalTableName}" SET ${set} WHERE record_id=$1`,
      [id],
    );
    assert.equal(rowCount, 1);
  };
  const machine = (values: Values = {}, company = w.west) =>
    add(MACHINE, { [NAME]: 'Digger', [SITE]: true, ...values }, company);
  const records = async (
    door: string | null,
    view: string | null = VIEWS.machines,
    after: string | null = null,
    on: pg.Pool | pg.PoolClient = visitor,
  ) =>
    (
      await on.query<{ answer: SeenRecords | null }>(
        'SELECT platform.outside_records($1,$2,$3) AS answer',
        [door, view, after],
      )
    ).rows[0]!.answer;
  const record = async (
    door: string | null,
    id: string | null,
    view: string | null = VIEWS.machines,
    on: pg.Pool | pg.PoolClient = visitor,
  ) =>
    (
      await on.query<{ answer: SeenRecord | null }>(
        'SELECT platform.outside_record($1,$2,$3) AS answer',
        [door, view, id],
      )
    ).rows[0]!.answer;
  await w.live(made.design);
  await w.word(true);
  assert.equal(await w.worker(), 1);
  return {
    ...w,
    visitor,
    add,
    change,
    machine,
    records,
    record,
    /** The names a view shows, whatever their order. */
    names: async (door: string, view = VIEWS.machines) =>
      (await records(door, view))?.records
        .map((one) => one.fields.find(({ label }) => label === 'Name')?.value)
        .sort() ?? null,
    end: async () => {
      await visitor.end();
      await w.end();
    },
  };
}
export type VisitorWorld = Awaited<ReturnType<typeof visitorWorld>>;
export { JOB, MACHINE, NAME, PRICE, SIZE, SITE };
