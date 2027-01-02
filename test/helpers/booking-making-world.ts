/**
 * PICK-1: the made-up watches of `booking-making-designs.ts` on a database. What
 * a person presses goes through the page of the record, as its form posts it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type pg from 'pg';

import { NS, type AgentWorld } from '../agent/agent-world.js';
import { pageOf } from './record-task-page.js';

export const DAY = '2031-03-04';
export const at = (time: string, day = DAY) => `${day}T${time}`;

/** What stands in the database for a record, whatever its stage. */
export async function bookedOf(pool: pg.Pool, recordId: string) {
  const { rows } = await pool.query<{
    bookingId: string;
    revision: number;
    state: string;
    quantity: string;
    start: Date;
    end: Date;
    entered: Record<string, unknown>;
    whole: Record<string, unknown>;
  }>(
    `SELECT f.booking_id AS "bookingId",f.revision,f.state,f.quantity::text AS quantity,
       lower(f.agreed_interval) AS start,upper(f.agreed_interval) AS "end",
       f.entered_interval AS entered,to_jsonb(f) AS whole
     FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (owner_key)
     WHERE o.record_id=$1 ORDER BY f.booking_id`,
    [recordId],
  );
  return rows;
}

export const boxesIn = (html: string) =>
  [...html.matchAll(/<(?:input|select|textarea)[^>]* name="([^"]+)"/gu)]
    .map(([, name]) => name!)
    .filter((name) => name.includes(':input.'))
    .map((name) => name.slice(name.indexOf(':input.') + 7))
    .filter((name, n, all) => all.indexOf(name) === n);

/** One record that books, and the button of its page. */
export async function desk(world: AgentWorld, owner: string) {
  const local = `custom_${owner}`;
  const line = owner.endsWith('_lines');
  const of = line ? local.slice(0, -'_lines'.length) : undefined;
  const parent = of && (await world.create(of, { name: `A ${of}` })).recordId;
  const { recordId } = await world.create(
    local,
    line ? { line_number: '1', street: 'Quay' } : { name: `A ${owner}` },
    parent ? { parent } : {},
  );
  const page = pageOf(world, local, recordId);
  const button = (kind: boolean) => `lamp${kind ? '_kind' : ''}_hold`;
  return {
    recordId,
    page,
    /** The form of the button, as it opens. */
    open: (kind: boolean) => page.post(button(kind)),
    /** Fills the boxes and reads the review; no `yes` where it is refused. */
    review: async (kind: boolean, typed: Record<string, string>) => {
      const html = await page.post(button(kind), {
        taskStage: 'prepare',
        ...Object.fromEntries(
          Object.entries(typed).map(([box, value]) => [
            `${NS}:input.${box}`,
            value,
          ]),
        ),
      });
      const preparedId = /name="preparedId" value="([^"]+)"/u.exec(html)?.[1];
      return {
        html,
        yes:
          preparedId &&
          (() => page.post(button(kind), { taskStage: 'confirm', preparedId })),
      };
    },
    /** What stands behind the button, pressed without the page. */
    press: async (
      kind: boolean,
      args: Record<string, unknown>,
      key: string = randomUUID(),
      verb = 'hold',
    ) =>
      world
        .invoke(
          `${local}_lamp${kind ? '_kind' : ''}_${verb}`,
          {
            recordId,
            expectedRevision: (await world.read(local, recordId)).revision,
            arguments: args,
          } as never,
          { idempotencyKey: key },
        )
        .then(
          (done) => ({ done: done.capabilityResult as never, code: null }),
          (error: Error) => ({ done: null, code: error.message }),
        ),
  };
}

export const done = (one: { readonly code: string | null }) =>
  assert.equal(one.code, null, String(one.code));
