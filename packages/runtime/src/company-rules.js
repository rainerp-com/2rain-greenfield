/**
 * COMPANY-RULES-1 (`docs/execution/packets/COMPANY-RULES-1-design.md`, 4): what
 * a company rule answered for one press, and the press cut down to it. A rule
 * says yes or no to steps the approved design binds to it. The answers are
 * known before anything is reviewed; from there on the action is the one with
 * its own steps and the steps answered yes, so nothing after this has to know
 * what a no is. The yes a person gives holds every step of the list.
 */
import { ReviewedLinkedSteps, runsStep, } from '../../canonical-model/src/linked-step.js';
/** A press that stops because of its rules, in the words the person reads. */
export class CompanyRuleStop extends Error {
    name = 'CompanyRuleStop';
    code = 'COMPANY_RULE_STOPPED';
}
export const COMPANY_RULE_SENTENCES = Object.freeze({
    busy: 'The rule for this action is still waiting for its turn. Nothing was done. Press again in a moment.',
    changed: 'This record was changed. Look again, then press again. Nothing was done.',
    needs: (rule, field, why) => `“${rule}” reads ${field}, which ${why}. Nothing was done. Correct ${field} on this record, then press again.`,
    inside: (rule, field) => `${field} changed inside this action, and “${rule}” had read the older value. Nothing was done. Ask whoever manages Customize to change the rule or the calculation of ${field}.`,
    failed: 'The rule could not be worked out. Its steps will not happen. You can go on without them, or go back and ask whoever manages Customize.',
});
export const ruledSteps = (steps) => (steps ?? []).filter(({ rule }) => rule !== undefined);
/**
 * What a yes says of each step of the list, or null when it is not one: every
 * step has its entry, in the stored order, and only a rule's step may be left
 * out. An own step told as not proposed is no yes to anything.
 */
export function entriesOfList(steps, told) {
    const parsed = ReviewedLinkedSteps.safeParse(told);
    return parsed.success &&
        parsed.data.length === steps.length &&
        parsed.data.every((entry, at) => entry.stepId === steps[at].stepId &&
            (runsStep(entry) || steps[at].rule !== undefined))
        ? parsed.data
        : null;
}
/** The action with those of its steps that this press does. */
export function withSteps(definition, does) {
    const { linkedSteps = [], ...effect } = definition.effect;
    const left = linkedSteps.filter(does);
    return left.length === linkedSteps.length
        ? definition
        : {
            ...definition,
            effect: { ...effect, ...(left.length ? { linkedSteps: left } : {}) },
        };
}
