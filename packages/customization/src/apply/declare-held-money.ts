import { HELD_MONEY_ROLE } from '../../../canonical-model/src/open-item.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './shared.js';

/** The kinds of held money the owner built, each with its declaration. */
export function heldMoneyTypes(authored: Readonly<Json>) {
  const rows = (key: string) => (authored[key] ?? []) as readonly Json[];
  const holds = new Set(
    rows('openItemPostings').flatMap((rule) => {
      const roles = (rule.counterRole as Json | undefined)?.allowedRoleIds;
      return Array.isArray(roles) &&
        roles.length === 1 &&
        roles[0] === HELD_MONEY_ROLE
        ? [String(rule.openItemEntityId)]
        : [];
    }),
  );
  return rows('openItems').flatMap((item) => {
    const entity = rows('entities').find(
      (row) => row.entityId === item.entityId,
    );
    return entity &&
      entity.lifecycle !== 'retired' &&
      isTenantId(String(entity.entityId)) &&
      holds.has(String(entity.entityId))
      ? [
          {
            entityId: String(entity.entityId),
            label: String(entity.label),
            item,
          },
        ]
      : [];
  });
}

/** MONEY-ASKS-1: one word on the declaration of a kind of held money, put on
 * or taken off. No permission, action, field or stored value is written. */
export function applyHeldMoney(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareHeldMoney' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_HELD_MONEY_INVALID', sentence);
  const found = heldMoneyTypes(authored).find(
    (one) => one.entityId === patch.entity,
  );
  if (!found)
    return refuse(
      `Choose a record type you built that holds a customer’s money for a record (${patch.entity}).`,
    );
  const has = found.item.heldAs !== undefined;
  if (has === patch.partOfPrice)
    return refuse(
      has
        ? `“${found.label}” is already a part of the price.`
        : `“${found.label}” is not said to be a part of the price.`,
    );
  const row = list(authored, 'openItems').find(
    (item) => item.entityId === patch.entity,
  )!;
  if (patch.partOfPrice) row.heldAs = 'partOfPrice';
  else delete row.heldAs;
  return null;
}
