/**
 * COMPANY-RULES-1 (`docs/execution/packets/COMPANY-RULES-1-design.md`, 4): what
 * a company rule answered for one press, and the press cut down to it. A rule
 * says yes or no to steps the approved design binds to it. The answers are
 * known before anything is reviewed; from there on the action is the one with
 * its own steps and the steps answered yes, so nothing after this has to know
 * what a no is. The yes a person gives holds every step of the list.
 */
import {
  ReviewedLinkedSteps,
  runsStep,
  type CompiledLinkedStep,
  type ReviewedEntry,
  type RuleInputDigests,
} from '../../canonical-model/src/linked-step.js';

/** One rule of the pressed action, as the person reads it. */
export interface AskedRule {
  readonly logicBlockId: string;
  readonly label: string;
  /** The values it read, under the field's own label. */
  readonly read: readonly { readonly label: string; readonly value: string }[];
}

/** The answers of all rules of one press, from one read of the record. */
export interface AskedRules {
  /** The record's revision in the very read the rules' inputs come from. */
  readonly revision: number;
  readonly rules: readonly AskedRule[];
  /** Yes or no, by step. */
  readonly answers: Readonly<Record<string, boolean>>;
  /** A rule could not be worked out: no rule's step is offered. */
  readonly failed?: true;
  readonly inputs: RuleInputDigests;
}

/** A press that stops because of its rules, in the words the person reads. */
export class CompanyRuleStop extends Error {
  override readonly name = 'CompanyRuleStop';
  readonly code = 'COMPANY_RULE_STOPPED' as const;
}

export const COMPANY_RULE_SENTENCES = Object.freeze({
  busy: 'The rule for this action is still waiting for its turn. Nothing was done. Press again in a moment.',
  noRoom:
    'The rule for this action cannot be worked out right now. Nothing was done. Press again in a moment.',
  changed:
    'This record was changed. Look again, then press again. Nothing was done.',
  needs: (rule: string, field: string, why: string) =>
    `“${rule}” reads ${field}, which ${why}. Nothing was done. Correct ${field} on this record, then press again.`,
  inside: (rule: string, field: string) =>
    `${field} changed inside this action, and “${rule}” had read the older value. Nothing was done. Ask whoever manages Customize to change the rule or the calculation of ${field}.`,
  failed:
    'The rule could not be worked out. Its steps will not happen. You can go on without them, or go back and ask whoever manages Customize.',
});

export const ruledSteps = (
  steps: readonly CompiledLinkedStep[] | undefined,
): readonly CompiledLinkedStep[] =>
  (steps ?? []).filter(({ rule }) => rule !== undefined);

/**
 * What a yes says of each step of the list, or null when it is not one: every
 * step has its entry, in the stored order, and only a rule's step may be left
 * out. An own step told as not proposed is no yes to anything.
 */
export function entriesOfList(
  steps: readonly CompiledLinkedStep[],
  told: unknown,
): readonly ReviewedEntry[] | null {
  const parsed = ReviewedLinkedSteps.safeParse(told);
  return parsed.success &&
    parsed.data.length === steps.length &&
    parsed.data.every(
      (entry, at) =>
        entry.stepId === steps[at]!.stepId &&
        (runsStep(entry) || steps[at]!.rule !== undefined),
    )
    ? parsed.data
    : null;
}

/** The action with those of its steps that this press does. */
export function withSteps<
  D extends {
    readonly effect: { readonly linkedSteps?: readonly CompiledLinkedStep[] };
  },
>(definition: D, does: (step: CompiledLinkedStep) => boolean): D {
  const { linkedSteps = [], ...effect } = definition.effect;
  const left = linkedSteps.filter(does);
  return left.length === linkedSteps.length
    ? definition
    : ({
        ...definition,
        effect: { ...effect, ...(left.length ? { linkedSteps: left } : {}) },
      } as D);
}
