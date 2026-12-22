/**
 * GREEN-TAG-1: the returned-unit company opened without a browser, for the
 * refusals, races and controls its clicked journeys are too slow for.
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import type { SemanticRecordDto } from '../../packages/runtime/src/semantic-query-gateway.js';
import { NS } from '../agent/agent-world.js';
import { edgesWorld } from './booking-edges-world.js';
import { CHECK_TYPES, composeUnstocked } from './returned-unit-setup.js';

const line = {
  question: `${CHECK_TYPES.kind}_lines`,
  answer: `${CHECK_TYPES.check}_lines`,
} as const;
export const LINES = line;
const wall = (minutes: number) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Edmonton',
    dateStyle: 'short',
    timeStyle: 'short',
  })
    .format(new Date(Date.now() + minutes * 60_000))
    .replace(' ', 'T');

export async function returnedUnitWorld(name: string) {
  const w = await edgesWorld(name, composeUnstocked());
  const { world, TYPES } = w;
  const admin = async <T>(run: (pool: pg.Pool) => Promise<T>) => {
    const pool = new pg.Pool({ connectionString: world.databaseUrl, max: 2 });
    try {
      return await run(pool);
    } finally {
      await pool.end();
    }
  };
  const linesOf = async (
    type: string,
    recordId: string,
  ): Promise<readonly SemanticRecordDto[]> =>
    world.list(`${NS}:query.${type}_list`, {
      parentScope: { recordId, relationId: `${NS}:relation.${type}_parent` },
    });
  const kind = async (
    name: string,
    questions: readonly (readonly [string, boolean])[],
  ) => {
    const made = await world.create(CHECK_TYPES.kind, { name });
    for (const [index, [question, must]] of questions.entries())
      await world.create(
        line.question,
        { line_number: String(index + 1), question, must_pass: must },
        { parent: made.recordId },
      );
    return made.recordId;
  };
  /** One rental of `unit`, handed over an hour ago by the engine's clock. */
  const rentOut = async (
    make: Awaited<ReturnType<typeof w.setting>>,
    unit: string,
    name: string,
  ) => {
    const [starts, ends] = [wall(-30), wall(2 * 24 * 60)];
    const rental = await w.agreedRental(make, name, starts, ends);
    const booking = await admin(async (pool) => {
      const { rows } = await pool.query<{ sql: string }>(
        "SELECT pg_get_functiondef('north_star_internal.booking_now()'::regprocedure) AS sql",
      );
      await pool.query(
        `CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp() - interval '1 hour' $$`,
      );
      try {
        return await w.book(rental, unit, starts, ends);
      } finally {
        await pool.query(rows[0]!.sql);
      }
    });
    const out = await press(rental, 'start', booking);
    return { rental, booking: out };
  };
  type Booked = { readonly bookingId: string; readonly revision: number };
  const press = async (
    rental: string,
    verb: 'start' | 'return',
    booking: Booked,
    idempotencyKey: string = randomUUID(),
    expectedRevision?: number,
  ) => {
    const result = await world.invoke(
      `${TYPES.rental}_unit_${verb}`,
      {
        recordId: rental,
        expectedRevision:
          expectedRevision ?? (await world.read(TYPES.rental, rental)).revision,
        arguments: {
          bookingId: booking.bookingId,
          bookingRevision: booking.revision,
        } as Record<string, ImmutableJsonValue>,
      },
      { idempotencyKey },
    );
    const decided = result.capabilityResult as unknown as Booked;
    return { ...decided, opened: result.opened?.recordId ?? null };
  };
  /** Every live record of a type that links to `recordId` by `link`. */
  const linked = async (type: string, link: string, recordId: string) =>
    (await world.list(`${NS}:query.${type}_list`)).filter((row) =>
      JSON.stringify(row).includes(recordId) && link ? true : false,
    );
  /** Answers a check's lines in order; undefined leaves one unanswered. */
  const answer = async (
    check: string,
    answers: readonly ('pass' | 'fail' | 'not_applicable' | undefined)[],
  ) => {
    for (const [index, row] of (await linesOf(line.answer, check)).entries()) {
      const given = answers[index];
      if (given)
        await world.invoke(`${line.answer}_update`, {
          recordId: row.recordId,
          expectedRevision: row.revision,
          patch: {
            [`${NS}:field.${line.answer}_answer`]: `${NS}:option.${line.answer}_answer_${given}`,
          },
        });
    }
  };
  return {
    ...w,
    CHECK: CHECK_TYPES.check,
    admin,
    answer,
    kind,
    linesOf,
    linked,
    press,
    rentOut,
  };
}
