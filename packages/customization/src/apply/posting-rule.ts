import { createHash } from 'node:crypto';
import {
  POSTING_RULE_ROLES,
  postingRuleBalances,
  postingRuleKeepsStepsSentence,
} from '@north-star/canonical-model';
import type { CustomizationPatch, SingleCustomizationPatch } from '../patch.js';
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
type EndPostingRulePatch = Extract<
  SingleCustomizationPatch,
  { kind: 'endPostingRule' }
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
 * posting rule to an owner-built record type, or (`replace`) a new version
 * of its rule. The member names only IDs the owner sees (the type, its line
 * table, its post and reverse steps, date, currency and amount fields) and,
 * per leg, a side, an account ROLE and an amount source; it never names an
 * account. The compiler proves the rule (roles, stored amounts, steps,
 * company scope, balance for every input); here the member is checked only
 * for what makes the change itself incoherent, with the same role list and
 * balance proof so the owner hears it before the candidate compiles. An open
 * item type keeps its open-item posting beside a rule.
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
  // The type's rule, in force or ended (an ended rule stays in the
  // definition: its reverse step still mirrors what it posted).
  const existing = rules.find((r) => r.sourceTypeId === entity);
  // BATCH-249C (review R1): only a rule in force needs `replace`; after
  // "End the posting rule" a new one is added over the ended one.
  if (existing && existing.retired !== true && patch.replace !== true)
    return reject(
      'This type already has a posting rule: replace it or end it first.',
    );
  if (!existing && patch.replace === true)
    return reject('This type has no posting rule to replace.');
  // Review L6: records the rule posted keep their way back.
  if (existing?.reverseStepId !== undefined && patch.reverseStep === undefined)
    return reject(
      'The rule being replaced has a reverse step: a replacement keeps one, so every record it posted can still be reversed.',
    );
  // BATCH-249C (review R3): records an earlier rule posted are held in its
  // post step's state and leave it only by its reverse step, so a rule over
  // one in force or ended keeps both steps. Here, so every writer (the form,
  // the API, an AI proposal, a change set that ends and adds) meets it.
  if (
    existing &&
    (existing.postStepId !== patch.postStep ||
      existing.reverseStepId !== patch.reverseStep)
  ) {
    const stepLabel = (id: unknown) =>
      String(
        list(authored, 'stateMachines')
          .flatMap((m) => (m.transitions ?? []) as Json[])
          .find((t) => t.transitionId === id)?.label ?? id,
      );
    return reject(
      postingRuleKeepsStepsSentence(
        stepLabel(existing.postStepId),
        existing.reverseStepId === undefined
          ? undefined
          : stepLabel(existing.reverseStepId),
      ),
    );
  }
  // CHANGE-RULE-LINES-1. The database finds the parent of an
  // edited line through the current rule, even for an earlier entry.
  // Naming the table without a line or sum would skip the lock on a
  // change of parent. An ended rule keeps the same responsibility.
  // Old, never enabled rules have no entries to protect.
  if (
    existing?.switchedOn !== undefined &&
    existing.lineRelationId !== undefined &&
    (existing.lineRelationId !== patch.lineRelation ||
      !patch.legs.some(
        (leg) => leg.scope === 'line' || leg.amount.kind === 'lineSum',
      ))
  )
    return reject(
      'Keep the same line table and use an amount from its lines or their sum. Earlier entries still depend on those lines.',
    );
  if (
    list(authored, 'operations').some(
      (op) =>
        ((op.documentPosting as Json | undefined)?.header as Json | undefined)
          ?.entity === entity,
    )
  )
    return reject('A document-posting engine already posts this type.');
  const unknown = patch.legs.find((leg) => !POSTING_RULE_ROLES[leg.roleId]);
  if (unknown)
    return reject(
      'A rule may not post the role ' +
        unknown.roleId +
        ' (customer, supplier, retained earnings, clearing, rounding, stock, tax and opening roles are posted only by the platform).',
    );
  if (!postingRuleBalances(patch.legs))
    return reject(
      'The legs do not balance for every amount: read each amount on both sides equally often, or add one balance leg.',
    );
  const rule = {
    schemaVersion: 'v6',
    ruleId: postingRuleIdFor(entity),
    version: existing ? Number(existing.version) + 1 : 1,
    sourceTypeId: entity,
    ...(patch.lineRelation !== undefined && {
      lineRelationId: patch.lineRelation,
    }),
    postStepId: patch.postStep,
    ...(patch.reverseStep !== undefined && {
      reverseStepId: patch.reverseStep,
    }),
    dateFieldId: patch.dateField,
    currencyFieldId: patch.currencyField,
    // RULE-ACCOUNT-1: only what the change itself says, so that a change of
    // before makes the rule it always made. Over a rule that was still, the new
    // one books from its own day on and nothing of before.
    ...(patch.switchedOn && {
      switchedOn: existing && existing.switchedOn !== 'made' ? 'later' : 'made',
    }),
    legs: patch.legs.map((leg) => ({ ...leg, amount: { ...leg.amount } })),
  };
  authored.postingRules = existing
    ? rules.map((r) => (r === existing ? rule : r))
    : [...rules, rule];
  return null;
}

/**
 * RULE-ACCOUNT-1: a change that is drafted now says that its rule books. It is
 * written here, once, before the change is stored: what was stored without it
 * is applied again without it, by an upgrade, a step back or a copy.
 */
export function withRulesSwitchedOn(
  change: CustomizationPatch,
): CustomizationPatch {
  if (change.kind === 'addPostingRule') return { ...change, switchedOn: true };
  return change.kind === 'changeSet'
    ? {
        ...change,
        patches: change.patches.map((one) =>
          one.kind === 'addPostingRule' ? { ...one, switchedOn: true } : one,
        ),
      }
    : change;
}

/**
 * POSTING-RULES-1: end a type's posting rule (ADR-0093 `endPostingRule`).
 * The rule stays in the definition as ended: its post step stops posting and
 * its reverse step still mirrors what it posted, so no posted record is left
 * without its way back.
 */
export function endPostingRule(
  authored: Json,
  patch: EndPostingRulePatch,
): Outcome | null {
  const entity = patch.entity;
  const boundary = tierBoundary(entity);
  if (boundary) return boundary;
  const rules = (authored.postingRules ?? []) as Json[];
  const existing = rules.find(
    (r) => r.sourceTypeId === entity && r.retired !== true,
  );
  if (!existing)
    return refusal(
      'CUSTOMIZE_POSTING_CONFLICT',
      entity + ' — This type has no posting rule in force to end.',
    );
  authored.postingRules = rules.map((r) =>
    r === existing
      ? { ...r, version: Number(r.version) + 1, retired: true }
      : r,
  );
  return null;
}
