/**
 * SERVICE-DUE-1: a follow-up an automation is about to make. The button that
 * makes one waits until the last one is finished; so does the automation.
 */
import type { PoolClient } from 'pg';

import { dueAgainOf } from '../../canonical-model/src/due-again.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { openFollowUp } from './due-again-read.js';

/** The run goes on without it: a skip, not a failure. */
export const FOLLOW_UP_OPEN = 'MODULE_FOLLOW_UP_OPEN';

/** The one still open for a record that the new one links to, or null. */
export async function openFollowUpOfNew(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  surfacePayload: unknown,
  entityId: string,
  relations: Readonly<Record<string, unknown>>,
  company: string | null,
): Promise<{ readonly id: string; readonly title: string } | null> {
  for (const rule of dueAgainOf(surfacePayload).rules) {
    const due = relations[rule.done.relationId];
    if (rule.followUp.entityId !== entityId || typeof due !== 'string')
      continue;
    if (company === null)
      throw new Error('due check could not resolve the write company');
    const open = await openFollowUp(client, storage, rule, company, due);
    if (open) return open;
  }
  return null;
}

/** The keys `openFollowUpOfNew` would wait for, as the texts it hashes. */
export function followUpKeys(
  view: RequestRuntimeView,
  entityId: string,
  relations: Readonly<Record<string, unknown>>,
  company: string,
): readonly string[] {
  return dueAgainOf(view.projections.surface.payload).rules.flatMap((rule) => {
    const due = relations[rule.done.relationId];
    return rule.followUp.entityId === entityId && typeof due === 'string'
      ? [
          `northstar.due:${[view.tenantId, view.environmentId, company, rule.done.relationId, due].join('|')}`,
        ]
      : [];
  });
}
