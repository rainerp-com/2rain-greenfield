/**
 * CREDIT-LIMIT-2: nobody is stopped only because the rule was added. Before a
 * company's own records ask for a credit limit, a customer at 0 has no limit;
 * afterwards 0.00 is nothing on credit. So every 0 that stands there when the
 * change goes live becomes empty, which means no limit before and after, and a
 * 0.00 found later was entered by a person who read what it means. The author
 * and the approver read how many customers that touches.
 */
import type { PoolClient } from 'pg';

import { physicalNameFor } from '../../compiler/src/storage.js';
import { creditLimitsIn } from '../../canonical-model/src/credit-limit.js';
import { rows, target } from '../../canonical-model/src/record-fact.js';
import type { CustomizationPatch } from '../../customization/src/index.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';

interface LimitField {
  readonly entityId: string;
  readonly fieldId: string;
}
const limitsIn = (definition: unknown): LimitField[] => {
  const found = new Map<string, LimitField>();
  for (const { condition } of creditLimitsIn(definition)) {
    const field = rows(definition, 'fields').find(
      (f) => f.fieldId === condition.limitFieldId,
    );
    if (field)
      found.set(condition.limitFieldId, {
        entityId: target(field.entity),
        fieldId: condition.limitFieldId,
      });
  }
  return [...found.values()];
};
/** The limits a change begins to ask for, among fields that exist already. */
export function limitsThatBegin(live: unknown, next: unknown): LimitField[] {
  const before = new Set(limitsIn(live).map(({ fieldId }) => fieldId));
  const stored = new Set(
    rows(live, 'fields').map((field) => String(field.fieldId)),
  );
  return limitsIn(next).filter(
    ({ fieldId }) => !before.has(fieldId) && stored.has(fieldId),
  );
}

/** In the transaction that makes `next` live, under the pointer's lock. */
export async function emptyZeroLimits(
  client: Pick<PoolClient, 'query'>,
  live: unknown,
  next: unknown,
): Promise<number> {
  let changed = 0;
  for (const { entityId, fieldId } of limitsThatBegin(live, next)) {
    const { rows: done } = await client.query<{ changed: number }>(
      'SELECT north_star_internal.credit_limit_zero_to_none($1, $2) AS changed',
      [physicalNameFor('table', entityId), physicalNameFor('column', fieldId)],
    );
    changed += done[0]!.changed;
  }
  return changed;
}

/** The change with the number of customers at 0 now; as it is where it begins
 * no limit. What a request says itself is never kept. */
export async function countedAtZero(
  client: PoolClient,
  scope: { readonly tenantId: string; readonly environmentId: string },
  live: unknown,
  patch: CustomizationPatch,
): Promise<CustomizationPatch> {
  if (patch.kind !== 'guardMove' || patch.requires.kind !== 'creditLimit')
    return patch;
  const requires = { ...patch.requires };
  delete requires.atZero;
  const { limit } = requires;
  const field = rows(live, 'fields').find((f) => f.fieldId === limit);
  if (!field || limitsIn(live).some((one) => one.fieldId === limit))
    return { ...patch, requires };
  const { rows: found } = await withModuleRuntimeRole(client, () =>
    client.query<{ many: number }>(
      `SELECT count(*)::int AS many
         FROM north_star_module.${physicalNameFor('table', target(field.entity))}
        WHERE tenant_id = $1 AND environment_id = $2
          AND ${physicalNameFor('column', limit)} = 0`,
      [scope.tenantId, scope.environmentId],
    ),
  );
  return { ...patch, requires: { ...requires, atZero: found[0]!.many } };
}

/** What the approver reads beside the change itself; null where none begins. */
export function atZeroSentence(
  patch: CustomizationPatch | undefined,
): string | null {
  if (patch?.kind !== 'guardMove' || patch.requires.kind !== 'creditLimit')
    return null;
  const { atZero } = patch.requires;
  return atZero === undefined
    ? null
    : `Customers with 0 as their credit limit: ${String(atZero)} when this was drafted. Until now 0 meant no limit, and nobody is stopped only because this rule is added: when this goes live, every 0 that stands there becomes empty, which goes on meaning no limit. Only a 0.00 that somebody enters afterwards is nothing on credit.`;
}
