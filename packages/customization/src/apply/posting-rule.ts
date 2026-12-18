import { createHash } from 'node:crypto';
import {
  POSTING_RULE_ROLES,
  postingRuleBalances,
} from '@north-star/canonical-model';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  list,
  refusal,
  tierBoundary,
} from './shared.js';

type PostingRulePatch = Extract<
  SingleCustomizationPatch,
  { kind: 'addPostingRule' }
>;

/** One rule per record type: its ID is derived from the type, never chosen. */
export function postingRuleIdFor(entity: string): string {
  return (
    entity.split(':')[0] +
    ':posting.custom_rule_' +
    createHash('sha256').update(entity).digest('hex').slice(0, 32)
  );
}

/**
 * POSTING-RULES-1 (ADR-0093 §2 `addPostingRule`): attach a declarative
 * posting rule to an owner-built record type. The member names only IDs the
 * owner sees (the type, its line table, posted states, date, currency, party
 * and amount fields) and, per leg, a side, an account ROLE and an amount
 * source; it never names an account. The compiler proves the rule (roles, stored
 * amounts, company scope, balance for every input); here the member is
 * checked only for what makes the change itself incoherent, with the same
 * balance proof so the owner hears it before the candidate compiles.
 */
export function addPostingRule(
  authored: Json,
  patch: PostingRulePatch,
): Outcome | null {
  const entity = patch.entity;
  const reject = (reason: string) =>
    refusal('CUSTOMIZE_POSTING_CONFLICT', entity + ' — ' + reason);
  const boundary = tierBoundary(entity);
  if (boundary) return boundary;
  if (
    !list(authored, 'entities').some(
      (e) => e.entityId === entity && e.lifecycle !== 'retired',
    )
  )
    return reject('A live record type is required.');
  const rules = (authored.postingRules ?? []) as Json[];
  if (
    rules.some((r) => r.sourceTypeId === entity) ||
    ((authored.openItemPostings ?? []) as Json[]).some(
      (r) => r.openItemEntityId === entity,
    ) ||
    ((authored.openItems ?? []) as Json[]).some((i) => i.entityId === entity) ||
    list(authored, 'operations').some(
      (op) =>
        ((op.documentPosting as Json | undefined)?.header as Json | undefined)
          ?.entity === entity,
    )
  )
    return reject('This type already declares a posting.');
  const unknown = patch.legs.find((leg) => !POSTING_RULE_ROLES[leg.roleId]);
  if (unknown)
    return reject(
      'A rule may not post the role ' +
        unknown.roleId +
        ' (stock, tax and opening roles are posted only by their own engines).',
    );
  if (!postingRuleBalances(patch.legs))
    return reject(
      'The legs do not balance for every amount: read each amount on both sides equally often, or add one balance leg.',
    );
  authored.postingRules = [
    ...rules,
    {
      schemaVersion: 'v6',
      ruleId: postingRuleIdFor(entity),
      version: 1,
      sourceTypeId: entity,
      ...(patch.lineRelation !== undefined && {
        lineRelationId: patch.lineRelation,
      }),
      postedStates: [...patch.postedStates],
      dateFieldId: patch.dateField,
      currencyFieldId: patch.currencyField,
      ...(patch.partyRelation !== undefined && {
        partyRelationId: patch.partyRelation,
      }),
      legs: patch.legs.map((leg) => ({ ...leg, amount: { ...leg.amount } })),
    },
  ];
  return null;
}
