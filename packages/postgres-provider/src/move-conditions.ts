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
  type FactSubject,
  type Storage,
} from './record-facts.js';

export {
  bookingsOfRecord,
  type BookedBy,
  type ConditionNames,
} from './record-facts.js';

/** The facts, in words, of the conditions this record does not meet now. */
export async function unmetConditions(
  client: PoolClient,
  storage: Storage,
  given: FactSubject,
  conditions: readonly CompiledMoveCondition[],
  names: ConditionNames,
): Promise<readonly string[]> {
  const facts: string[] = [];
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
