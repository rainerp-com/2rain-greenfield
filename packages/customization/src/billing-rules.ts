import {
  BILLING_RULE_PERCENT_PATTERN,
  CanonicalIdSchema,
} from '@north-star/canonical-model';
import { z } from 'zod';

/**
 * BILLING-RULES slice 1: the Customize member that declares a billed record
 * type's rule set (`docs/design-notes/BILLING-RULES.md` §3.1). The owner
 * picks fields, choices and roles; a percent is typed on the screen form or
 * held in a field, never proposed by the drafter (C13). Rule IDs are derived
 * from the source and each rule's name, so replay is verbatim.
 *
 * Slice 1 knows `noCharge` and `percentOff` on a record type with a Bill
 * button. A second declaration on the same type replaces the first.
 */
const id = CanonicalIdSchema;
const operand = z.strictObject({
  on: z.enum(['header', 'line', 'customer']),
  fieldId: id,
});
const leaf = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('checked'), operand }),
  z.strictObject({
    kind: z.literal('choiceIn'),
    operand,
    optionIds: z.array(id).min(1).max(12),
  }),
]);
const condition = z.union([
  leaf,
  z.strictObject({
    kind: z.literal('all'),
    terms: z.array(leaf).min(1).max(6),
  }),
]);
const percent = z.union([
  z.strictObject({ value: z.string().regex(BILLING_RULE_PERCENT_PATTERN) }),
  z.strictObject({ fieldId: id }),
  z.strictObject({ counterpartyFieldId: id }),
]);
const scope = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('allLines') }),
  z.strictObject({
    kind: z.literal('roles'),
    roleIds: z.array(id).min(1).max(12),
  }),
  z.strictObject({
    kind: z.literal('choice'),
    fieldId: id,
    optionIds: z.array(id).min(1).max(12),
  }),
]);
const label = z.string().min(1).max(60);
const rule = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('noCharge'),
    label,
    scope,
    when: condition,
    show: z.enum(['zeroLine', 'omit']).default('zeroLine'),
  }),
  z.strictObject({
    kind: z.literal('percentOff'),
    label,
    scope,
    rate: percent,
    when: condition.optional(),
  }),
]);

export const DeclareBillingRulesSchema = z.strictObject({
  kind: z.literal('declareBillingRules'),
  schemaVersion: z.literal('v6'),
  /** The billed record type (a record type with a Bill button). */
  source: id,
  /** The link to the customer, when a rule reads a customer field. */
  counterparty: id.optional(),
  rules: z.array(rule).min(1).max(12),
  /** Invoice line text fields that show the gross and the rule's name. */
  show: z
    .strictObject({ gross: id.optional(), note: id.optional() })
    .optional(),
});
export type DeclareBillingRules = z.infer<typeof DeclareBillingRulesSchema>;

/** A rule's ID: the source's namespace, its record type and the rule name. */
export function billingRuleId(source: string, ruleLabel: string): string {
  const [namespace, local = ''] = source.split(':');
  const stem = local
    .split('.')
    .slice(1)
    .join('_')
    .replace(/^custom_/u, '');
  const slug =
    trimEnds(ruleLabel.toLowerCase().replace(/[^a-z0-9]+/gu, '_'), '_') ||
    'rule';
  const name = /^[a-z]/u.test(slug) ? slug : `r_${slug}`;
  return trimEnds(
    `${namespace!}:billing_rule.custom_${stem}_${name}`.slice(0, 180),
    '._-',
    'end',
  );
}

/**
 * Drops the given characters from the start and the end (or the end only),
 * in linear time: an anchored `_+$` backtracks polynomially (CodeQL).
 */
function trimEnds(
  text: string,
  chars: string,
  side: 'both' | 'end' = 'both',
): string {
  let start = 0;
  let end = text.length;
  if (side === 'both')
    while (start < end && chars.includes(text[start]!)) start += 1;
  while (end > start && chars.includes(text[end - 1]!)) end -= 1;
  return text.slice(start, end);
}
