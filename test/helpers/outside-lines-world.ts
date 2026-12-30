/**
 * OUTSIDE-1, the lines: the visitor's made-up shop with a view that shows jobs
 * with the machine each was done with and with its tasks, and those with what
 * they were done with and where, a kind that all companies share. The tables
 * are made as the storage step makes them; right and policy of the reader come
 * from the migration.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type pg from 'pg';

import { SIZE, type Json } from './outside-door-world.js';
import { jobStage, viewIdOf } from './outside-fixture.js';
import {
  ALL,
  makeRecordTables,
  NAME,
  PLACE,
  REMARK,
  shopWith,
  STAGE,
  visitorWorld,
} from './outside-visitor-world.js';
import {
  entity,
  field,
  JOB,
  MACHINE,
  relation,
  TASK,
} from './role-reads-fixture.js';

export const WHAT = field(`${TASK}_what`);
export const RATE = field(`${TASK}_rate`);
export const HOURS = field(`${TASK}_hours`);
export const NUMBER = field(`${TASK}_line_number`);
export const CHARGE = field(`${TASK}_charge`);
export const KIND = field(`${TASK}_kind`);
export const CURRENCY = field(`${JOB}_currency`);
export const PLACE_NAME = field(`${PLACE}_name`);
export const JOB_NAME = field(`${JOB}_name`);
export const PARENT = relation(`${TASK}_parent`);
export const OF_JOB = relation(`${JOB}_machine`);
export const USED = relation(`${TASK}_used_machine`);
export const WHERE = relation(`${TASK}_place`);
export const DONE_WORK = 'What we have done';
const link = (of: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: entity(of),
  label,
  target: entity(to),
  required: false,
});
/** All that is changed on the shipped application for it. */
export const CHANGES_OF_LINES: Parameters<typeof shopWith> = [
  ...ALL,
  link(TASK, 'Used machine', MACHINE),
  link(TASK, 'Place', PLACE),
  {
    kind: 'addField',
    entity: entity(JOB),
    field: { label: 'Currency', type: 'currency', required: false },
  },
  {
    kind: 'addField',
    entity: entity(TASK),
    field: { label: 'Kind', type: 'choice', options: ['Repair', 'Paint'] },
  },
  {
    kind: 'addField',
    entity: entity(TASK),
    // Its currency stands on the job.
    field: {
      label: 'Charge',
      type: 'money',
      currency: { kind: 'stored', fieldLabel: 'Currency' },
    },
  },
  (now: Json) => ({
    kind: 'declareOutsideView',
    entity: entity(JOB),
    audience: 'everyone',
    title: DONE_WORK,
    stages: [jobStage(now, 'Done')],
    fields: [
      `${OF_JOB}>${NAME}`,
      JOB_NAME,
      `${OF_JOB}>${SIZE}`,
      `${OF_JOB}>${REMARK}`,
    ],
    lines: [
      WHAT,
      `${USED}>${NAME}`,
      RATE,
      CHARGE,
      KIND,
      `${WHERE}>${PLACE_NAME}`,
    ],
  }),
  (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    title: 'Our work',
    parts: [`cards ${viewIdOf(now, DONE_WORK)}`],
  }),
];
export const lineShop = shopWith(...CHANGES_OF_LINES);
export const VIEW = viewIdOf(lineShop.design, DONE_WORK);
export const DONE = jobStage(lineShop.design, 'Done');
export const OPEN = jobStage(lineShop.design, 'Open');
export const LINES = `view ${VIEW} lines ${PARENT}`;

type Stored = NonNullable<Parameters<typeof makeRecordTables>[1]>;
const TYPES = [MACHINE, JOB, PLACE, TASK];
/** Where a shop with these changes, or with more, keeps its records. */
export const keptIn = ({ storage }: Pick<typeof lineShop, 'storage'>) => {
  const table = (local: string) =>
    (storage.entities as Stored).find((one) => one.entityId === entity(local))!;
  /** The column of a field, or of a link. */
  const column = (local: string, id: string): string => {
    const found =
      table(local).columns.find((one) => one.canonicalFieldId === id)
        ?.physicalName ??
      (
        storage.relations as {
          relationId: string;
          relationColumn: { physicalName: string };
        }[]
      ).find((one) => one.relationId === id)?.relationColumn.physicalName;
    assert.ok(found, id);
    return found;
  };
  return { table, column };
};
export const { table, column } = keptIn(lineShop);
export const makeLineTables = (
  admin: pg.Pool | pg.PoolClient,
  made = lineShop,
) => makeRecordTables(admin, TYPES.map(keptIn(made).table));

/** What a visitor reads of one part: a value, or that it is not available. */
export interface Part {
  readonly label: string;
  readonly value?: unknown;
  readonly notAvailable?: true;
  readonly kind?: string;
  readonly unit?: string;
  readonly local?: string;
}
export interface OneRecord {
  readonly id: string;
  readonly fields: readonly Part[];
  readonly lines?: {
    readonly label: string;
    readonly lines: readonly { readonly fields: readonly Part[] }[];
    readonly more: boolean;
  };
}
export const NONE = 'not available';
/** The words of each part, by its label. */
export const words = (fields: readonly Part[] = []) =>
  Object.fromEntries(
    fields.map((one) => [one.label, one.notAvailable ? NONE : one.value]),
  );

type Values = Readonly<Record<string, unknown>>;
interface At {
  readonly company?: string;
  readonly scope?: {
    readonly tenantId: string;
    readonly environmentId: string;
  };
}
/** `made`: a shop with more than the one above. */
export async function linesWorld(
  admin: pg.Pool,
  connection: pg.PoolConfig,
  made = lineShop,
) {
  const { table, column } = keptIn(made);
  const w = await visitorWorld(admin, connection, made);
  const add = async (
    local: string,
    values: Values,
    { company = w.west, scope = w.scope }: At = {},
  ) => {
    const id = randomUUID();
    const owned = Boolean(table(local).legalEntity);
    const names = [
      'tenant_id',
      'environment_id',
      'record_id',
      ...(owned ? ['legal_entity_id'] : []),
      ...Object.keys(values).map((one) => `"${column(local, one)}"`),
    ];
    const given = [
      scope.tenantId,
      scope.environmentId,
      id,
      ...(owned ? [company] : []),
      ...Object.values(values),
    ];
    await admin.query(
      `INSERT INTO north_star_module."${table(local).physicalTableName}" (${names.join(', ')})
       VALUES (${given.map((_, n) => `$${String(n + 1)}`).join(', ')})`,
      given,
    );
    return id;
  };
  let number = 0;
  const one = async (
    door: string,
    id: string,
    on?: pg.PoolClient,
    view = VIEW,
  ): Promise<OneRecord | null> => await w.record(door, id, view, on);
  return {
    ...w,
    add,
    one,
    set: async (local: string, id: string, sql: string) => {
      const { rowCount } = await admin.query(
        `UPDATE north_star_module."${table(local).physicalTableName}" SET ${sql} WHERE record_id=$1`,
        [id],
      );
      assert.equal(rowCount, 1);
    },
    job: (values: Values = {}, at?: At) =>
      add(JOB, { [JOB_NAME]: 'Fence', [STAGE]: DONE, ...values }, at),
    task: (job: string, what: string, values: Values = {}, at?: At) =>
      add(
        TASK,
        { [PARENT]: job, [WHAT]: what, [NUMBER]: (number += 1), ...values },
        at,
      ),
    /** One part of each line of a record, in their order. */
    tasks: async (door: string, id: string, label = 'What') =>
      (await one(door, id))?.lines?.lines.map(
        ({ fields }) => words(fields)[label],
      ),
    /** A right of whoever opened the pages goes, or comes back. */
    right: (local: string, held: boolean) =>
      w.policy(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=CASE WHEN $4 THEN NULL ELSE now() END
          WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3)`,
        `northstar.app:permission.${local}_read`,
        held,
      ),
  };
}
export type LinesWorld = Awaited<ReturnType<typeof linesWorld>>;
export { JOB, MACHINE, NAME, PLACE, REMARK, SIZE, STAGE, TASK };
