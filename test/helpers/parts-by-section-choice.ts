import assert from 'node:assert/strict';

import { costPlanHosts } from '../../packages/customization/src/apply/declare-cost-plan.js';

/** What the form sends when its only listed way is chosen. */
export function declareCostPlanChoice(authored: unknown, entityId: string) {
  const host = costPlanHosts(authored as Record<string, unknown>).find(
    (one) => one.entityId === entityId,
  );
  assert.equal(host?.countsFor.length, 1, JSON.stringify(host));
  return {
    kind: 'declareCostPlan',
    entity: entityId,
    keeping: 'byLine',
    countsFor: host!.countsFor[0]!.value,
  };
}
