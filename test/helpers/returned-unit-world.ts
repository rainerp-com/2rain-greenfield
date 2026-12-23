/**
 * GREEN-TAG-1: the returned-unit company opened without a browser, for the
 * refusals, races and controls its clicked journeys are too slow for.
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';

import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import {
  OperationsAgentSession,
  type PlanForApproval,
} from '../../packages/operations-agent/src/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import type { SemanticRecordDto } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { edgesRelease, edgesWorld, op } from './booking-edges-world.js';
import { manager } from './booking-slot-ui-world.js';
import { CHECK_TYPES, composeUnstocked } from './returned-unit-setup.js';

export const LINES = {
  question: `${CHECK_TYPES.kind}_lines`,
  answer: `${CHECK_TYPES.check}_lines`,
} as const;
const wall = (minutes: number) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Edmonton',
    dateStyle: 'short',
    timeStyle: 'short',
  })
    .format(new Date(Date.now() + minutes * 60_000))
    .replace(' ', 'T');

interface Report {
  readonly outcome: string;
  readonly steps: readonly { outcome: string; error?: string }[];
}

export async function returnedUnitWorld(
  name: string,
  release = edgesRelease([], undefined, undefined, composeUnstocked()),
) {
  const w = await edgesWorld(name, release);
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
  ): Promise<readonly SemanticRecordDto[]> => {
    const rows = await world.list(`${NS}:query.${type}_list`, {
      parentScope: { recordId, relationId: `${NS}:relation.${type}_parent` },
    });
    const number = (row: SemanticRecordDto) =>
      Number(row.values[`${NS}:field.${type}_line_number`]);
    return [...rows].sort((a, b) => number(a) - number(b));
  };
  const kind = async (
    name: string,
    questions: readonly (readonly [string, boolean])[],
  ) => {
    const made = await world.create(CHECK_TYPES.kind, { name });
    for (const [index, [question, must]] of questions.entries())
      await world.create(
        LINES.question,
        { line_number: String(index + 1), question, must_pass: must },
        { parent: made.recordId },
      );
    return made.recordId;
  };
  /** FIXTURE: `run` with the booking engine's clock moved by `minutes`. */
  const atClock = <T>(minutes: number, run: () => Promise<T>) =>
    admin(async (pool) => {
      const { rows } = await pool.query<{ sql: string }>(
        "SELECT pg_get_functiondef('north_star_internal.booking_now()'::regprocedure) AS sql",
      );
      await pool.query(
        `CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp() + interval '${String(minutes)} minutes' $$`,
      );
      try {
        return await run();
      } finally {
        await pool.query(rows[0]!.sql);
      }
    });
  /** One rental of `unit`, handed over; `from` minutes from now it begins. */
  const rentOut = async (
    make: Awaited<ReturnType<typeof w.setting>>,
    unit: string,
    name: string,
    from = -30,
  ) => {
    const [starts, ends] = [wall(from), wall(2 * 24 * 60)];
    const rental = await w.agreedRental(make, name, starts, ends);
    const booking = await atClock(from - 5, () =>
      w.book(rental, unit, starts, ends),
    );
    const out = await atClock(from + 5, () => press(rental, 'start', booking));
    return { rental, booking: out };
  };
  type Booked = { readonly bookingId: string; readonly revision: number };
  const press = async (
    rental: string,
    verb: 'start' | 'return',
    booking: Booked,
    idempotencyKey: string = randomUUID(),
    expectedRevision?: number,
    /** When it happened, where the person says so. */
    effectiveAt?: string,
  ) => {
    // What moves in stock, as the page reviews it; null where none does.
    const moved = await world.runtime.entry.run(manager, (view) =>
      world.runtime.operationGateway.previewUnitStock(
        view,
        op(`${TYPES.rental}_unit_${verb}`),
        rental,
        booking.bookingId,
        COMPANY,
      ),
    );
    const result = await world.invoke(
      `${TYPES.rental}_unit_${verb}`,
      {
        recordId: rental,
        expectedRevision:
          expectedRevision ?? (await world.read(TYPES.rental, rental)).revision,
        arguments: {
          bookingId: booking.bookingId,
          bookingRevision: booking.revision,
          ...moved?.arguments,
          ...(effectiveAt && {
            effectiveAt,
            reason: 'Recorded afterwards',
          }),
        } as Record<string, ImmutableJsonValue>,
      },
      { idempotencyKey },
    );
    const decided = result.capabilityResult as unknown as Booked;
    return { ...decided, opened: result.opened?.recordId ?? null };
  };
  /** Every live record of a type by its name. */
  const named = async (type: string, name: string) =>
    (await world.list(`${NS}:query.${type}_list`)).filter(
      (row) => row.values[`${NS}:field.${type}_name`] === name,
    );
  /** Makes one move of each line in order; undefined leaves a line alone. */
  const answer = async (
    type: string,
    record: string,
    moves: readonly (string | undefined)[],
  ) => {
    for (const [index, row] of (await linesOf(type, record)).entries()) {
      const action = moves[index];
      if (action) await w.move(type, row.recordId, action);
    }
  };
  /** One plan of one step through the assistant's own tools. */
  const asked = async (
    type: string,
    record: string,
    operationId: string,
    options: { readonly yes?: boolean; readonly runsEverything?: true } = {},
  ) => {
    const shown: PlanForApproval[] = [];
    const assistant = new OperationsAgentSession({
      immediateEdits: firstPartyImmediateEdits(),
      runtime: world.runtime,
      personHeaders: { cookie: 'northstar-demo-actor=manager' },
      companyId: COMPANY,
      ...(options.runsEverything && {
        aiEmployee: {
          approvedArgument: 'approved',
          confirmation: () =>
            Promise.resolve(new Proxy({}, { get: () => 'run' }) as never),
        },
      }),
      approve: (one) => {
        shown.push(one);
        return Promise.resolve(options.yes ?? true);
      },
    });
    await assistant.call('erp_query', {
      queryId: `${NS}:query.${type}_get`,
      arguments: { recordId: record },
    });
    const planned = await assistant.call('erp_plan', {
      intents: [{ operationId, target: record }],
    });
    const plan = planned.content as { planId?: string; error?: string };
    const run = async () =>
      (
        await assistant.call('erp_execute', {
          planId: plan.planId!,
          executionIdempotencyKey: 'once',
        })
      ).content as unknown as Report & { error?: string };
    return { planned, plan, shown, run };
  };
  return {
    ...w,
    asked,
    CHECK: CHECK_TYPES.check,
    LINES: LINES.answer,
    FINDINGS: `${TYPES.job}_findings`,
    answer,
    atClock,
    kind,
    linesOf,
    named,
    press,
    rentOut,
  };
}
