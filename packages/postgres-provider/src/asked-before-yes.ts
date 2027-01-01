/**
 * CHANGE-JOIN-1: a yes is given to a record with the values that its action will
 * write. One that lacks what the action has to have could be given and never be
 * used, so it is not asked for, whoever asks: a page, a program, the assistant.
 */
import type { PoolClient } from 'pg';

import {
  mustFillOf,
  type CompiledMoveCondition,
} from '../../canonical-model/src/move-condition.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import { isGiven } from './record-facts.js';

/** What is missing, in words; null: nothing. */
export async function missingBeforeYes(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  record: { readonly entityId: string; readonly recordId: string },
  effect: { readonly conditions?: readonly CompiledMoveCondition[] },
  given: Readonly<Record<string, unknown>> = {},
): Promise<string | null> {
  const must = mustFillOf(effect);
  for (const one of effect.conditions ?? [])
    if (
      one.kind === 'textGiven' &&
      must.has(one.fieldId) &&
      (given[one.fieldId] ?? '') === '' &&
      !(await isGiven(client, storage, record, one))
    )
      return `“${one.fieldLabel}” has to be filled in. Fill it in with this action.`;
  return null;
}
