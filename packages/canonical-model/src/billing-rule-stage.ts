import type {
  BillingRule,
  BillingRuleCondition,
  BillingRuleOperand,
  BillingRuleScope,
  BillingRuleSetDeclaration,
} from './billing-rule-set-schema.js';
import { BILLING_RULE_PERCENT_PATTERN } from './billing-rule-set-schema.js';

/**
 * BILLING-RULES slice 1 (docs/design-notes/BILLING-RULES.md §3.1, §4.1): the
 * rules stage. Pure, exact integers. It turns each line's gross into a net
 * and records every rule's effect as evidence; it never adds a line in
 * slice 1 (added charges are slice 3) and never sees a progress stage row
 * (A3: the press never hands it one).
 *
 * The order is fixed, not authored (door R3):
 * 1. `noCharge`: a matching line's net becomes 0.00 (`omit` drops the line);
 * 2. `percentOff`: every matching percent compounds and the line is rounded
 *    ONCE, half up: net = round_half_up(gross × Π(1 − pᵢ/100)), the plan
 *    discount arithmetic (quote.ts:476-482).
 *
 * Conditions are three-valued: a blank operand never matches, so a blank
 * Warranty is not warranty. A blank percent field means the rule does not
 * apply; a percent outside 0..100 or with more than 4 places refuses the
 * press by name (`billingRules.percentBlank`). A percent of 0 applies as no
 * change and records no step.
 */

/** One step of evidence (§4.2 `adjustments.steps`). */
export interface BillingRuleStep {
  readonly ruleId: string;
  readonly kind: 'noCharge' | 'percentOff';
  /** The percent applied (canonical decimal), null for no charge. */
  readonly rate: string | null;
  /** Cents this step took off the running net (never negative). */
  readonly cents: string;
}

export interface BillingRuleLineIn {
  /** The supplier's own line key (echoed back). */
  readonly key: string;
  readonly grossCents: bigint;
  readonly roleId?: string | undefined;
  /** The line's stored cell for a field ID, as text; null when blank. */
  readonly cell: (fieldId: string) => string | null;
}

export interface BillingRuleLineOut {
  readonly key: string;
  readonly grossCents: bigint;
  readonly netCents: bigint;
  readonly steps: readonly BillingRuleStep[];
  /** A `noCharge` rule with `show: 'omit'` matched: not drafted. */
  readonly omit: boolean;
  /** The labels of the rules that changed the line, for the invoice note. */
  readonly labels: readonly string[];
}

export interface BillingRuleFacts {
  /** The billed record's stored cell; null when blank. */
  readonly header: (fieldId: string) => string | null;
  /** The customer's stored cell; null when blank or no customer. */
  readonly customer: (fieldId: string) => string | null;
}

export type BillingRulesResult =
  | {
      readonly ok: true;
      readonly lines: readonly BillingRuleLineOut[];
    }
  | { readonly ok: false; readonly refusal: string; readonly code: string };

const SCALE = 1_000_000n; // percent with 4 places, over 100

function percentUnits(text: string): bigint | null {
  if (!BILLING_RULE_PERCENT_PATTERN.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const units = BigInt(whole!) * 10_000n + BigInt(fraction.padEnd(4, '0'));
  return units > 1_000_000n ? null : units;
}

/** Canonical decimal text of a percent in ten-thousandths. */
function percentText(units: bigint): string {
  const whole = units / 10_000n;
  const fraction = (units % 10_000n).toString().padStart(4, '0');
  const trimmed = fraction.replace(/0+$/u, '');
  return trimmed ? `${String(whole)}.${trimmed}` : String(whole);
}

/** A stored decimal as a percent: strips trailing zeros past 4 places. */
function storedPercent(text: string): string {
  const t = text.trim();
  return t.includes('.') ? t.replace(/0+$/u, '').replace(/\.$/u, '') : t;
}

function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (2n * numerator + denominator) / (2n * denominator);
}

function read(
  operand: BillingRuleOperand,
  line: BillingRuleLineIn,
  facts: BillingRuleFacts,
): string | null {
  const value =
    operand.on === 'header'
      ? facts.header(operand.fieldId)
      : operand.on === 'line'
        ? line.cell(operand.fieldId)
        : facts.customer(operand.fieldId);
  return value === null || value === '' ? null : value;
}

export function conditionHolds(
  condition: BillingRuleCondition,
  line: BillingRuleLineIn,
  facts: BillingRuleFacts,
): boolean {
  if (condition.kind === 'all')
    return condition.terms.every((t) => conditionHolds(t, line, facts));
  const value = read(condition.operand, line, facts);
  if (value === null) return false;
  return condition.kind === 'checked'
    ? value === 'true'
    : condition.optionIds.includes(value);
}

function inScope(scope: BillingRuleScope, line: BillingRuleLineIn): boolean {
  if (scope.kind === 'allLines') return true;
  if (scope.kind === 'roles')
    return line.roleId !== undefined && scope.roleIds.includes(line.roleId);
  const value = line.cell(scope.fieldId);
  return value !== null && scope.optionIds.includes(value);
}

/**
 * The rate a percent rule applies to one line, in ten-thousandths of a
 * percent; null when its field is blank (the rule does not apply).
 */
function rateOf(
  rule: Extract<BillingRule, { kind: 'percentOff' }>,
  facts: BillingRuleFacts,
): { units: bigint | null } | { refusal: string } {
  const raw =
    'value' in rule.rate
      ? rule.rate.value
      : 'fieldId' in rule.rate
        ? facts.header(rule.rate.fieldId)
        : facts.customer(rule.rate.counterpartyFieldId);
  if (raw === null || raw.trim() === '') return { units: null };
  const units = percentUnits(storedPercent(raw));
  if (units === null)
    return {
      refusal: `${rule.label}: the percent ${raw} is not a number between 0 and 100; fix it or clear it.`,
    };
  return { units };
}

export function applyBillingRules(
  set: BillingRuleSetDeclaration | undefined,
  lines: readonly BillingRuleLineIn[],
  facts: BillingRuleFacts,
): BillingRulesResult {
  const out: BillingRuleLineOut[] = [];
  const rules = set?.rules ?? [];
  // Percent rates are header or customer facts: one per rule per press.
  const rates = new Map<string, bigint | null>();
  for (const rule of rules)
    if (rule.kind === 'percentOff') {
      const rate = rateOf(rule, facts);
      if ('refusal' in rate)
        return {
          ok: false,
          code: 'billingRules.percentBlank',
          refusal: rate.refusal,
        };
      rates.set(rule.ruleId, rate.units);
    }
  for (const line of lines) {
    if (line.grossCents < 0n)
      return {
        ok: false,
        code: 'billingRules.negativeGross',
        refusal: 'A billed line has a negative amount.',
      };
    // 1. No charge.
    const free = rules.find(
      (rule): rule is Extract<BillingRule, { kind: 'noCharge' }> =>
        rule.kind === 'noCharge' &&
        inScope(rule.scope, line) &&
        conditionHolds(rule.when, line, facts),
    );
    if (free) {
      out.push({
        key: line.key,
        grossCents: line.grossCents,
        netCents: 0n,
        steps:
          line.grossCents === 0n
            ? []
            : [
                {
                  ruleId: free.ruleId,
                  kind: 'noCharge',
                  rate: null,
                  cents: line.grossCents.toString(),
                },
              ],
        omit: free.show === 'omit',
        labels: [free.label],
      });
      continue;
    }
    // 2. Percent off: compound exactly, round once; each step's cents is the
    // difference of the running nets rounded the same way, so the steps sum
    // to gross − net exactly.
    let numerator = line.grossCents;
    let denominator = 1n;
    let previous = line.grossCents;
    const steps: BillingRuleStep[] = [];
    const labels: string[] = [];
    for (const rule of rules) {
      if (rule.kind !== 'percentOff' || !inScope(rule.scope, line)) continue;
      if (rule.when && !conditionHolds(rule.when, line, facts)) continue;
      const units = rates.get(rule.ruleId) ?? null;
      if (units === null || units === 0n) continue;
      numerator *= SCALE - units;
      denominator *= SCALE;
      const running = roundHalfUp(numerator, denominator);
      steps.push({
        ruleId: rule.ruleId,
        kind: 'percentOff',
        rate: percentText(units),
        cents: (previous - running).toString(),
      });
      labels.push(rule.label);
      previous = running;
    }
    out.push({
      key: line.key,
      grossCents: line.grossCents,
      netCents: roundHalfUp(numerator, denominator),
      steps,
      omit: false,
      labels,
    });
  }
  return { ok: true, lines: out };
}
