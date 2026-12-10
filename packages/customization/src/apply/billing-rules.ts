/**
 * Customize patch application, declareBillingRules (BILLING-RULES slice 1;
 * the member is declared in `../billing-rules.ts`, the design is
 * `docs/design-notes/BILLING-RULES.md` §3.1, §6).
 *
 * Writes, on a copy committed only when every check passes, the source's one
 * `billingRuleSets` entry (a second declaration replaces the first). The
 * refusal sentences come from the same binder the compiler calls
 * (`billingRuleSetProblem`), so an applied rule set always compiles (C14),
 * and that binder counts the Bill button's fence cells with the rules' (A7).
 */
import {
  billingRuleSetProblem,
  billingRuleSetProblems,
  normalizeApplicationPackage,
  type BillingRule,
  type BillingRuleSetDeclaration,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import { billingRuleId, type DeclareBillingRules } from '../billing-rules.js';
import { type Json, type Outcome, refusal } from './shared.js';

const invalid = (message: string) =>
  refusal('CUSTOMIZE_BILLING_RULES_INVALID', message);

const rows = (authored: Json, key: string): Json[] =>
  Array.isArray(authored[key]) ? (authored[key] as Json[]) : [];

/** The compiled declaration of one member (rule IDs derived, verbatim). */
export function billingRuleSetDeclaration(
  patch: DeclareBillingRules,
): BillingRuleSetDeclaration {
  const rules: BillingRule[] = patch.rules.map((rule) => {
    const ruleId = billingRuleId(patch.source, rule.label);
    return rule.kind === 'noCharge'
      ? {
          kind: 'noCharge',
          ruleId,
          label: rule.label,
          scope: rule.scope,
          when: rule.when,
          show: rule.show,
        }
      : {
          kind: 'percentOff',
          ruleId,
          label: rule.label,
          scope: rule.scope,
          rate: rule.rate,
          ...(rule.when && { when: rule.when }),
        };
  });
  return {
    schemaVersion: 'v6',
    sourceEntityId: patch.source,
    ...(patch.counterparty !== undefined && {
      counterpartyRelationId: patch.counterparty,
    }),
    rules,
    ...(patch.show && {
      show: {
        ...(patch.show.gross !== undefined && {
          grossFieldId: patch.show.gross,
        }),
        ...(patch.show.note !== undefined && { noteFieldId: patch.show.note }),
      },
    }),
  };
}

export function declareBillingRules(
  authored: Json,
  patch: DeclareBillingRules,
): Outcome | null {
  if (!rows(authored, 'entities').some((e) => e.entityId === patch.source))
    return invalid('Choose a record type you built that has a Bill button.');
  const declaration = billingRuleSetDeclaration(patch);
  const work = structuredClone(authored);
  // One live rule set per source type: a second declaration replaces it.
  work.billingRuleSets = [
    ...rows(work, 'billingRuleSets').filter(
      (s) => s.sourceEntityId !== patch.source,
    ),
    declaration as unknown as Json,
  ];
  const after = normalizeApplicationPackage(
    work,
  ) as VersionedNormalizedApplicationPackage;
  if (after.languageVersion !== 'v6')
    return invalid('Billing rules need the current definition language.');
  const problem = billingRuleSetProblem(after, declaration);
  if (problem) return invalid(problem);
  for (const key of Object.keys(work)) authored[key] = work[key];
  return null;
}

/**
 * Fix round 1 (item 13): a live rule set is re-checked at the apply of every
 * change, not first by the compiler, so a change to another member that
 * breaks it (a read field retired or retyped, a choice option gone, the Bill
 * button replaced or its fence grown past the cap) is refused in the rule
 * set's own plain sentence. A definition that does not normalize is left to
 * the member checks and the compiler that already refuse it.
 */
export function billingRuleSetsAfterChange(authored: Json): Outcome | null {
  if (rows(authored, 'billingRuleSets').length === 0) return null;
  let after: VersionedNormalizedApplicationPackage;
  try {
    after = normalizeApplicationPackage(
      authored,
    ) as VersionedNormalizedApplicationPackage;
  } catch {
    return null;
  }
  const problem = billingRuleSetProblems(after)[0];
  return problem ? invalid(problem.message) : null;
}
