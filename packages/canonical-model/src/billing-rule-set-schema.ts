import { z } from 'zod';

/**
 * BILLING-RULES slice 1 (docs/design-notes/BILLING-RULES.md §3.1): one rule
 * set per billed record type, run by the billing domain between "a supplier
 * knows a line's gross" and "the line is written to the draft". One optional
 * v6 key, a list, emitted only when declared (the `documentTaxes` pattern),
 * so a release without it keeps every byte.
 *
 * Slice 1 knows `noCharge` and `percentOff` on X5 `bill` sources. Added
 * charges (slice 3) and rate-plan components (slice 2) are later arms.
 * Conditions are a closed subset of the validation predicate (a ticked box,
 * a choice among options, all of several), evaluated three-valued: a blank
 * operand never matches.
 */
export interface BillingRuleOperand {
  /** Where the field lives: the billed record, its line, or its customer. */
  readonly on: 'header' | 'line' | 'customer';
  readonly fieldId: string;
}

export type BillingRuleCondition =
  | { readonly kind: 'checked'; readonly operand: BillingRuleOperand }
  | {
      readonly kind: 'choiceIn';
      readonly operand: BillingRuleOperand;
      readonly optionIds: readonly string[];
    }
  | {
      readonly kind: 'all';
      readonly terms: readonly BillingRuleCondition[];
    };

export type BillingRulePercent =
  | { readonly value: string }
  | { readonly fieldId: string }
  | { readonly counterpartyFieldId: string };

export type BillingRuleScope =
  | { readonly kind: 'allLines' }
  | { readonly kind: 'roles'; readonly roleIds: readonly string[] }
  | {
      readonly kind: 'choice';
      readonly fieldId: string;
      readonly optionIds: readonly string[];
    };

export type BillingRule =
  | {
      readonly kind: 'noCharge';
      readonly ruleId: string;
      readonly label: string;
      readonly scope: BillingRuleScope;
      readonly when: BillingRuleCondition;
      readonly show: 'zeroLine' | 'omit';
    }
  | {
      readonly kind: 'percentOff';
      readonly ruleId: string;
      readonly label: string;
      readonly scope: BillingRuleScope;
      readonly rate: BillingRulePercent;
      readonly when?: BillingRuleCondition | undefined;
    };

export interface BillingRuleSetDeclaration {
  readonly schemaVersion: 'v6';
  /** The billed record type (an X5 `bill` source in slice 1). */
  readonly sourceEntityId: string;
  /** Required iff a customer operand or percent is used (one hop). */
  readonly counterpartyRelationId?: string | undefined;
  readonly rules: readonly BillingRule[];
  /** Invoice line cells the press writes: the gross and the rule note. */
  readonly show?:
    | {
        readonly grossFieldId?: string | undefined;
        readonly noteFieldId?: string | undefined;
      }
    | undefined;
}

/** A percent literal: 0 < p <= 100, at most 4 decimals (checked by the binder). */
export const BILLING_RULE_PERCENT_PATTERN = /^\d{1,3}(\.\d{1,4})?$/u;

export function billingRuleSetSchemas(canonicalId: z.ZodType<string>) {
  const operand = z.strictObject({
    on: z.enum(['header', 'line', 'customer']),
    fieldId: canonicalId,
  });
  const leaf = z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('checked'), operand }),
    z.strictObject({
      kind: z.literal('choiceIn'),
      operand,
      optionIds: z.array(canonicalId).min(1).max(12),
    }),
  ]);
  const condition: z.ZodType<BillingRuleCondition> = z.union([
    leaf,
    z.strictObject({
      kind: z.literal('all'),
      terms: z.array(leaf).min(1).max(6),
    }),
  ]);
  const percent = z.union([
    z.strictObject({
      value: z.string().regex(BILLING_RULE_PERCENT_PATTERN),
    }),
    z.strictObject({ fieldId: canonicalId }),
    z.strictObject({ counterpartyFieldId: canonicalId }),
  ]);
  const scope = z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('allLines') }),
    z.strictObject({
      kind: z.literal('roles'),
      roleIds: z.array(canonicalId).min(1).max(12),
    }),
    z.strictObject({
      kind: z.literal('choice'),
      fieldId: canonicalId,
      optionIds: z.array(canonicalId).min(1).max(12),
    }),
  ]);
  const label = z.string().min(1).max(60);
  const rule: z.ZodType<BillingRule> = z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('noCharge'),
      ruleId: canonicalId,
      label,
      scope,
      when: condition,
      show: z.enum(['zeroLine', 'omit']),
    }),
    z.strictObject({
      kind: z.literal('percentOff'),
      ruleId: canonicalId,
      label,
      scope,
      rate: percent,
      when: condition.optional(),
    }),
  ]);
  const declaration: z.ZodType<BillingRuleSetDeclaration> = z.strictObject({
    schemaVersion: z.literal('v6'),
    sourceEntityId: canonicalId,
    counterpartyRelationId: canonicalId.optional(),
    rules: z.array(rule).min(1).max(12),
    show: z
      .strictObject({
        grossFieldId: canonicalId.optional(),
        noteFieldId: canonicalId.optional(),
      })
      .optional(),
  });
  return {
    billingRuleSets: z.array(declaration).min(1).max(64).optional(),
  };
}
