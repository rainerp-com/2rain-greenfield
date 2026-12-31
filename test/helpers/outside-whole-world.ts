/**
 * OUTSIDE-1, the customer with pictures and lines together: the shop of the
 * customers with a picture and an address on jobs and on machines, a number
 * that a button fills with a total of the lines, and one view that shows a
 * customer all of it. With the customers' and the worker's own logins. Test
 * words only.
 */
import assert from 'node:assert/strict';

import type pg from 'pg';

import { addressFieldMember } from '../../packages/customization/src/field-member-draft.js';
import {
  CHANGES_FOR_CUSTOMERS,
  customerWorld,
  FOR,
  HOUSE_NAME,
  JOB_NAME,
  makeCustomerTables,
  NAME,
  OWNER,
  PLACE_NAME,
  RATE,
  storedIn,
  USED,
  WHAT,
  WHERE,
  WITH,
  type Person,
} from './outside-customer-world.js';
import type { Json } from './outside-door-world.js';
import { jobStage, viewIdOf } from './outside-fixture.js';
import { PICTURES, withPictures } from './outside-pictures-world.js';
import { shopWith } from './outside-visitor-world.js';
import { entity, field, JOB, MACHINE } from './role-reads-fixture.js';

const members = [
  addressFieldMember(entity(JOB), 'Site'),
  addressFieldMember(entity(MACHINE), 'Stands at'),
];
export const [JOB_AT, MACHINE_AT] = members.map(({ fieldId }) => fieldId) as [
  string,
  string,
];
/** Worked out over the lines, and only when somebody reads it. */
export const HOURS_DONE = field(`${JOB}_hours_done`);
/** A number of the job, filled with that total where the design says so. */
export const HOURS_BILLED = field(`${JOB}_hours_billed`);
export const RESULT = PICTURES.job;
export const OF_MACHINE = PICTURES.machine;
export const ALL_OF_YOURS = 'All of yours';
export const YOUR_PICTURES = 'Pictures of your machines';
export const CHANGES_OF_WHOLE: Parameters<typeof shopWith> = [
  ...CHANGES_FOR_CUSTOMERS,
  {
    kind: 'changeSet',
    patches: [...members, ...RESULT.members, ...OF_MACHINE.members],
  },
  {
    kind: 'addField',
    entity: entity(JOB),
    field: { label: 'Hours billed', type: 'decimal', scale: 2 },
  },
  (now: Json) => ({
    kind: 'declareOutsideView',
    entity: entity(JOB),
    audience: 'customer',
    title: ALL_OF_YOURS,
    ownBy: FOR,
    stages: [jobStage(now, 'Done')],
    fields: [
      RESULT.fieldId,
      JOB_NAME,
      JOB_AT,
      HOURS_BILLED,
      `${FOR}>${HOUSE_NAME}`,
      `${WITH}>${NAME}`,
      `${WITH}>${MACHINE_AT}`,
    ],
    lines: [WHAT, RATE, `${USED}>${NAME}`, `${WHERE}>${PLACE_NAME}`],
  }),
  // Neither a stage nor a yes: whose they are says all.
  {
    kind: 'declareOutsideView',
    entity: entity(MACHINE),
    audience: 'customer',
    title: YOUR_PICTURES,
    ownBy: OWNER,
    fields: [OF_MACHINE.fieldId, NAME],
  },
  (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'customer',
    title: 'Everything of yours',
    parts: [ALL_OF_YOURS, YOUR_PICTURES].map(
      (title) => `cards ${viewIdOf(now, title)}`,
    ),
  }),
];
export const wholeShop = shopWith(...CHANGES_OF_WHOLE);
export const WHOLE = viewIdOf(wholeShop.design, ALL_OF_YOURS);
export const MACHINE_PICTURES = viewIdOf(wholeShop.design, YOUR_PICTURES);
export const { table: wholeTable, column: wholeColumn } = storedIn(wholeShop);
export const makeWholeTables = (admin: pg.Pool | pg.PoolClient) =>
  makeCustomerTables(admin, wholeShop);

/** Of the pages for customers the one with everything alone, and the button that fills the number of a
 * job with the total of its lines. */
export const wholeDesign = (change?: (of: Json) => void): Json => {
  const of = structuredClone(wholeShop.design);
  of.outsidePages = (of.outsidePages as Json[]).filter(
    ({ title }) => title !== 'Your account',
  );
  (of.surfaces as Json[]).push({
    popupActions: [
      {
        status: 'active',
        label: { text: 'Bill the hours' },
        inputs: [
          {
            binding: HOURS_BILLED,
            source: { kind: 'recordField', fieldId: HOURS_DONE },
          },
        ],
      },
    ],
  });
  change?.(of);
  return of;
};

export async function wholeWorld(
  admin: pg.Pool,
  connection: pg.PoolConfig,
  design = wholeDesign(),
) {
  const w = await withPictures(
    await customerWorld(admin, connection, design, wholeShop.storage),
    admin,
    connection,
  );
  return {
    ...w,
    /** Lets this person in once more, after their access ended: a new session. */
    again: async (contact: string, person: { credential: string }) => {
      const { rows } = await admin.query<Person>(
        `SELECT account_id AS account, company_id AS company, $2 AS credential FROM platform.contact_accounts WHERE contact_id=$1 AND company_id=$3`,
        [contact, person.credential, w.west],
      );
      const access = await w.letIn(rows[0]!, contact);
      const session = await w.begin(person.credential);
      assert.ok(session);
      return { ...rows[0]!, access, session };
    },
    /** A picture as a customer asks for it, on their own login. */
    theirPicture: async (
      door: string | null,
      session: Buffer | null,
      id: string | null,
      view: string | null = WHOLE,
      mark: string | null = RESULT.name,
      on: pg.Pool | pg.PoolClient = w.customer,
    ) =>
      (
        await on.query<{ copy: Buffer | null }>(
          'SELECT platform.customer_picture($1,$2,$3,$4,$5) AS copy',
          [door, session, view, id, mark],
        )
      ).rows[0]!.copy,
  };
}
export type WholeWorld = Awaited<ReturnType<typeof wholeWorld>>;
