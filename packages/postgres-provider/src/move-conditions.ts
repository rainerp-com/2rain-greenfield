/**
 * BOOKING-EDGES-1 (N8): decides what the owner wants looked at before a move
 * (`move-condition.ts`). The state writer asks under the record's row lock and
 * refuses; the confirmation asks the same question to warn. What can be asked
 * is one table of facts (FACTS-1: `record-fact.ts`, `record-facts.ts`).
 */
import type { PoolClient } from 'pg';

import type { CompiledMoveCondition } from '../../canonical-model/src/move-condition.js';
import {
  RECORD_FACT_ANSWERS,
  type ConditionNames,
  type FactAnswer,
  type FactSubject,
  type Storage,
} from './record-facts.js';

export {
  bookingsOfRecord,
  type BookedBy,
  type ConditionNames,
  type FactAnswer,
  type FactValue,
} from './record-facts.js';

/** What this record does not meet now: each in words, and as a value. */
export async function unmetFacts(
  client: PoolClient,
  storage: Storage,
  given: FactSubject,
  conditions: readonly CompiledMoveCondition[],
  names: ConditionNames,
): Promise<readonly FactAnswer[]> {
  const facts: FactAnswer[] = [];
  for (const condition of conditions) {
    const fact = await RECORD_FACT_ANSWERS[condition.kind]({
      client,
      storage,
      given,
      condition: condition as never,
      names,
    });
    if (fact) facts.push(fact);
  }
  return facts;
}

/** The same in words only: what a refusal and a warning say. */
export const unmetConditions = async (
  ...of: Parameters<typeof unmetFacts>
): Promise<readonly string[]> =>
  (await unmetFacts(...of)).map(({ sentence }) => sentence);
