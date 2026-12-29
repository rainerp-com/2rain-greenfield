/**
 * OUTSIDE-1, the pictures and the lines together: the shop of the lines with a
 * picture on jobs, an address on jobs and on machines, and one view that shows
 * all of it, with the visitor's and the worker's own logins. Test words only.
 */
import type pg from 'pg';

import { addressFieldMember } from '../../packages/customization/src/field-member-draft.js';
import type { Json } from './outside-door-world.js';
import { jobStage, viewIdOf } from './outside-fixture.js';
import {
  CHANGES_OF_LINES,
  CHARGE,
  JOB_NAME,
  KIND,
  keptIn,
  linesWorld,
  OF_JOB,
  PLACE_NAME,
  RATE,
  USED,
  WHAT,
  WHERE,
} from './outside-lines-world.js';
import { PICTURES, withPictures } from './outside-pictures-world.js';
import { NAME, shopWith, SIZE } from './outside-visitor-world.js';
import { entity, JOB, MACHINE } from './role-reads-fixture.js';

const members = [
  addressFieldMember(entity(JOB), 'Site'),
  addressFieldMember(entity(MACHINE), 'Stands at'),
];
/** Where a job was done, and where a machine stands. */
export const [JOB_AT, MACHINE_AT] = members.map(({ fieldId }) => fieldId) as [
  string,
  string,
];
export const RESULT = PICTURES.job;
export const ALL_OF_IT = 'All of it';
export const CHANGES_OF_PARTS: Parameters<typeof shopWith> = [
  ...CHANGES_OF_LINES,
  { kind: 'changeSet', patches: [...members, ...RESULT.members] },
  (now: Json) => ({
    kind: 'declareOutsideView',
    entity: entity(JOB),
    audience: 'everyone',
    title: ALL_OF_IT,
    stages: [jobStage(now, 'Done')],
    fields: [
      RESULT.fieldId,
      JOB_NAME,
      JOB_AT,
      `${OF_JOB}>${NAME}`,
      `${OF_JOB}>${SIZE}`,
      `${OF_JOB}>${MACHINE_AT}`,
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
    title: 'Everything we did',
    parts: [`cards ${viewIdOf(now, ALL_OF_IT)}`],
  }),
];
export const partShop = shopWith(...CHANGES_OF_PARTS);
export const ALL_VIEW = viewIdOf(partShop.design, ALL_OF_IT);
export const { column: partColumn, table: partTable } = keptIn(partShop);

export const partsWorld = async (
  admin: pg.Pool,
  connection: pg.PoolConfig,
  made = partShop,
) => withPictures(await linesWorld(admin, connection, made), admin, connection);
export type PartsWorld = Awaited<ReturnType<typeof partsWorld>>;
