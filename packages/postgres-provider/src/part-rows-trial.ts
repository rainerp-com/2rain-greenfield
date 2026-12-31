/**
 * PARTS-2, TRIAL, NOT TO SHIP (docs/execution/packets/PARTS-2-design.md): the one
 * question of a press, asked behind the fence that every fresh write takes.
 */
import type { PoolClient } from 'pg';

import {
  trialParts,
  type PartState,
  type TrialPart,
} from '../../runtime/src/parts-trial.js';

type Row = Readonly<Record<string, unknown>>;
export class PartAwayError extends Error {
  readonly code = 'MODULE_PART_AWAY' as const;
  constructor(
    message: string,
    readonly retryable = false,
  ) {
    super(message);
  }
}

export interface PartsSeen {
  readonly company: string;
  readonly states: ReadonlyMap<
    string,
    { readonly state: PartState; readonly seen: string }
  >;
}
const named = (operationId: string, input: unknown): TrialPart[] => {
  const { values, patch } = (input ?? {}) as { values?: Row; patch?: Row };
  const typed = Object.keys(values ?? patch ?? {});
  return trialParts.filter(
    ({ acts, boxes }) =>
      acts.includes(operationId) ||
      boxes.some(({ fieldId }) => typed.includes(fieldId)),
  );
};

export async function readParts(
  client: Pick<PoolClient, 'query'>,
  company: string,
  parts: readonly string[],
): Promise<PartsSeen> {
  const { rows } = await client.query<{
    part: string;
    state: PartState;
    seen: string;
  }>('SELECT part,state,seen::text FROM platform.part_state($1,$2,NULL)', [
    [company],
    parts,
  ]);
  return {
    company,
    states: new Map(rows.map((row) => [row.part, row])),
  };
}

/** Behind the fence: whoever ends a part waits for this transaction, and what was
 * ended before is read here. */
export async function requireParts(
  client: PoolClient,
  operationId: string,
  input: unknown,
  company: string | null,
): Promise<void> {
  const parts = named(operationId, input);
  if (!parts.length || !company) return;
  const { states } = await readParts(
    client,
    company,
    parts.map(({ partId }) => partId),
  );
  for (const { partId, label, acts, finishes, boxes } of parts) {
    const state = states.get(partId)?.state ?? 'away';
    if (state === 'there') continue;
    if (acts.includes(operationId)) {
      if (state === 'away')
        throw new PartAwayError(
          `This belongs to “${label}”, which this company does not have.`,
        );
      if (!finishes.includes(operationId))
        throw new PartAwayError(
          `“${label}” is ending: nothing new begins. What is open can still be finished.`,
        );
    } else if (state === 'away') {
      const { values, patch } = input as { values?: Row; patch?: Row };
      const box = boxes.find(
        ({ fieldId }) => (values ?? patch ?? {})[fieldId] !== undefined,
      )!;
      throw new PartAwayError(
        `“${box.label}” belongs to “${label}”, which this company does not have.`,
      );
    }
  }
}

/** How a company follows these items on this day. No row: nothing is said. */
export async function thingAnswers(
  client: PoolClient,
  company: string,
  question: string,
  things: readonly string[],
  day: string,
) {
  const { rows } = await client.query<{
    thing: string;
    answer: string | null;
    first: string;
    since: string | null;
  }>(
    `SELECT thing::text,answer,first_day::text AS first,to_char(since AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS since
       FROM north_star_internal.thing_answers($1,$2,$3::uuid[],$4::date)`,
    [company, question, things, day],
  );
  return new Map(rows.map((row) => [row.thing, row]));
}
