import { createHash } from 'node:crypto';

import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import {
  BILLING_RULE_PERCENT_PATTERN,
  type BillingRule,
  type BillingRuleCondition,
  type BillingRuleOperand,
  type BillingRuleSetDeclaration,
} from './billing-rule-set-schema.js';
import { canonicalize } from './canonicalize.js';
import {
  billFenceKeys,
  documentGenerationsOf,
  DOCGEN_HEADER_FENCE_CAP,
  type DocumentGenerationBillTarget,
} from './document-generation.js';
import { bindOpenItems, isOpenItemIssue } from './open-item.js';

/**
 * BILLING-RULES slice 1 (docs/design-notes/BILLING-RULES.md §3.1, §4.1, A6,
 * A7). The binder Customize apply and the compiler both call, so an applied
 * rule set always compiles (C14). It refuses by name, in a plain sentence:
 * a source that bills through no `bill` button; a second rule set on one
 * type; a duplicated rule ID or label; an operand that is not a stored field
 * of the record, its line or its customer; a ticked-box test on a field that
 * is not a yes/no; a choice test on a field that is not a choice; a percent
 * field that is not a decimal with at most 4 places; a scope naming roles
 * the invoice does not allow or a choice that is not the line's; a shown
 * cell that is not a plain text of the invoice line; and (A7) a rule set
 * whose cells and any `bill` generation's own cells pass the 12-cell fence.
 */
export const BILLING_RULE_SET_SURFACE_READER = 108;

export {
  BILLING_RULE_PERCENT_PATTERN,
  billingRuleSetSchemas,
  type BillingRule,
  type BillingRuleCondition,
  type BillingRuleOperand,
  type BillingRulePercent,
  type BillingRuleScope,
  type BillingRuleSetDeclaration,
} from './billing-rule-set-schema.js';

type Def = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type Field = Def['fields'][number];

/** The rule sets a v6 definition declares (none for older languages). */
export function billingRuleSetsOf(
  def: VersionedNormalizedApplicationPackage,
): readonly BillingRuleSetDeclaration[] {
  return def.languageVersion === 'v6'
    ? ((
        def as {
          billingRuleSets?: readonly BillingRuleSetDeclaration[];
        }
      ).billingRuleSets ?? [])
    : [];
}

/** The live rule set of one billed type, if any. */
export function billingRuleSetFor(
  sets: readonly BillingRuleSetDeclaration[],
  sourceEntityId: string,
): BillingRuleSetDeclaration | undefined {
  return sets.find((set) => set.sourceEntityId === sourceEntityId);
}

function operandsOf(condition: BillingRuleCondition): BillingRuleOperand[] {
  return condition.kind === 'all'
    ? condition.terms.flatMap(operandsOf)
    : [condition.operand];
}

/** Every operand a rule reads, its percent field included. */
export function ruleOperands(rule: BillingRule): BillingRuleOperand[] {
  const out = rule.when ? operandsOf(rule.when) : [];
  if (rule.kind === 'percentOff') {
    if ('fieldId' in rule.rate)
      out.push({ on: 'header', fieldId: rule.rate.fieldId });
    if ('counterpartyFieldId' in rule.rate)
      out.push({ on: 'customer', fieldId: rule.rate.counterpartyFieldId });
  }
  if (rule.scope.kind === 'choice')
    out.push({ on: 'line', fieldId: rule.scope.fieldId });
  return out;
}

/**
 * §4.1: the cells of the billed record and of its customer a rule set reads,
 * in a fixed order (header fields, then customer fields, each sorted). Each
 * joins the drafted row's header fence; line fields are fenced by the line
 * revision already.
 */
export function ruleSetFenceCells(set: BillingRuleSetDeclaration | undefined): {
  readonly header: readonly string[];
  readonly customer: readonly string[];
} {
  const header = new Set<string>();
  const customer = new Set<string>();
  for (const rule of set?.rules ?? [])
    for (const operand of ruleOperands(rule))
      if (operand.on === 'header') header.add(operand.fieldId);
      else if (operand.on === 'customer') customer.add(operand.fieldId);
  const sorted = (s: Set<string>) =>
    [...s].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return { header: sorted(header), customer: sorted(customer) };
}

/**
 * A7: the header fence of one `bill` generation under a rule set, counted
 * over both members. The runtime refuses a list longer than the cap; it
 * never slices one.
 */
export function billFenceWithRules(
  bill: DocumentGenerationBillTarget,
  earnedOnHeader: boolean,
  set: BillingRuleSetDeclaration | undefined,
): {
  readonly header: readonly string[];
  readonly customer: readonly string[];
} {
  const header = [...billFenceKeys(bill, earnedOnHeader)];
  const cells = ruleSetFenceCells(set);
  for (const key of cells.header) if (!header.includes(key)) header.push(key);
  return { header, customer: cells.customer };
}

/** N3 extended (§4.1): the rule set's digest, null when none is declared. */
export function billingRuleSetDigest(
  set: BillingRuleSetDeclaration | undefined,
): string | null {
  if (!set) return null;
  return createHash('sha256')
    .update(
      canonicalize({
        rules: set.rules,
        counterpartyRelationId: set.counterpartyRelationId ?? null,
        show: set.show ?? null,
      }),
    )
    .digest('hex');
}

const isActive = (x: { readonly lifecycle?: string }) =>
  x.lifecycle !== 'retired';

function calculatedFields(def: Def): Set<string> {
  const v6 = def as Def & {
    derivedDecimals?: readonly { fieldId: string }[];
    rollups?: readonly { fieldId: string }[];
    derivedTotals?: readonly { fieldId: string }[];
  };
  return new Set([
    ...(v6.derivedDecimals ?? []).map((d) => d.fieldId),
    ...(v6.rollups ?? []).map((d) => d.fieldId),
    ...(v6.derivedTotals ?? []).map((d) => d.fieldId),
  ]);
}

export interface BillingRuleSetProblem {
  readonly sourceEntityId: string;
  readonly message: string;
}

/** One sentence per problem; the first refuses (Customize shows it). */
export function billingRuleSetProblem(
  def: Def,
  set: BillingRuleSetDeclaration,
): string | null {
  const source = def.entities.find(
    (e) => e.entityId === set.sourceEntityId && isActive(e),
  );
  if (!source) return 'Choose a record type to bill.';
  const bills = documentGenerationsOf(def).flatMap((g) =>
    g.sourceEntityId === set.sourceEntityId && g.target.kind === 'bill'
      ? [g.target]
      : [],
  );
  if (bills.length === 0)
    return `${source.label} does not bill: add a Bill button first.`;
  if (
    billingRuleSetsOf(def).filter(
      (s) => s.sourceEntityId === set.sourceEntityId,
    ).length > 1
  )
    return `${source.label} already has billing rules; change them instead of adding a second set.`;
  const ids = new Set<string>();
  const labels = new Set<string>();
  for (const rule of set.rules) {
    if (ids.has(rule.ruleId) || labels.has(rule.label.toLowerCase()))
      return `${rule.label} and another rule have the same name.`;
    ids.add(rule.ruleId);
    labels.add(rule.label.toLowerCase());
  }
  const fieldOn = (entityId: string, fieldId: string): Field | undefined =>
    def.fields.find(
      (f) =>
        f.fieldId === fieldId && f.entity.targetId === entityId && isActive(f),
    );
  const calculated = calculatedFields(def);
  const machines = new Set(def.stateMachines.map((m) => m.stateField.fieldId));
  // The customer, through one link of the record (one hop).
  let customerEntityId: string | undefined;
  if (set.counterpartyRelationId !== undefined) {
    const link = def.relations.find(
      (r) =>
        r.relationId === set.counterpartyRelationId &&
        r.sourceEntity.targetId === set.sourceEntityId &&
        r.ownership === 'reference' &&
        isActive(r),
    );
    if (!link) return `Choose a link of ${source.label} to its customer.`;
    if (bills.some((b) => b.counterpartyRelationId !== link.relationId))
      return `Choose the link to the customer the Bill button bills.`;
    customerEntityId = link.targetEntity.targetId;
  }
  const lineEntityIds = bills.map(
    (b) =>
      def.relations.find((r) => r.relationId === b.lines.relationId)
        ?.sourceEntity.targetId,
  );
  const lineEntityId =
    new Set(lineEntityIds).size === 1 ? lineEntityIds[0] : undefined;
  const resolve = (
    rule: BillingRule,
    operand: BillingRuleOperand,
  ): Field | string => {
    let field: Field | undefined;
    if (operand.on === 'header')
      field = fieldOn(set.sourceEntityId, operand.fieldId);
    else if (operand.on === 'line') {
      if (!lineEntityId)
        return `${rule.label} reads a line field, but ${source.label} bills more than one line table.`;
      field = fieldOn(lineEntityId, operand.fieldId);
    } else {
      if (!customerEntityId)
        return `${rule.label} reads a customer field; choose the link to the customer.`;
      field = fieldOn(customerEntityId, operand.fieldId);
    }
    if (!field) return `${rule.label} reads a field that is not there.`;
    if (calculated.has(field.fieldId) || machines.has(field.fieldId))
      return `${field.label} is calculated; rules read stored values only.`;
    return field;
  };
  const checkCondition = (
    rule: BillingRule,
    condition: BillingRuleCondition,
  ): string | null => {
    if (condition.kind === 'all') {
      for (const term of condition.terms) {
        const problem = checkCondition(rule, term);
        if (problem) return problem;
      }
      return null;
    }
    const field = resolve(rule, condition.operand);
    if (typeof field === 'string') return field;
    if (condition.kind === 'checked')
      return field.fieldType.kind === 'booleanFieldType'
        ? null
        : `${rule.label} tests ${field.label} as a tick box; choose a yes/no field.`;
    if (field.fieldType.kind !== 'enumFieldType')
      return `${rule.label} tests ${field.label} as a choice; choose a choice field.`;
    const options = new Set<string>(
      field.fieldType.options.map((o) => o.optionId),
    );
    return condition.optionIds.every((o) => options.has(o))
      ? null
      : `${rule.label} names a choice ${field.label} does not offer.`;
  };
  // The invoice the bills write: the roles it allows.
  const bound = bindOpenItems(def);
  const issues =
    bound.status === 'bound'
      ? [...bound.binding.operations.values()].filter(isOpenItemIssue)
      : [];
  for (const rule of set.rules) {
    if (rule.when) {
      const problem = checkCondition(rule, rule.when);
      if (problem) return problem;
    }
    if (rule.kind === 'percentOff') {
      if ('value' in rule.rate) {
        const value = Number(rule.rate.value);
        if (
          !BILLING_RULE_PERCENT_PATTERN.test(rule.rate.value) ||
          !(value > 0 && value <= 100)
        )
          return 'A percent must be more than 0 and at most 100.';
      } else {
        const field = resolve(
          rule,
          'fieldId' in rule.rate
            ? { on: 'header', fieldId: rule.rate.fieldId }
            : { on: 'customer', fieldId: rule.rate.counterpartyFieldId },
        );
        if (typeof field === 'string') return field;
        if (
          field.fieldType.kind !== 'exactDecimalFieldType' ||
          field.fieldType.scale > 4
        )
          return `${field.label} is not a percent: choose a decimal field with at most 4 places.`;
      }
    }
    if (rule.scope.kind === 'choice') {
      const problem = checkCondition(rule, {
        kind: 'choiceIn',
        operand: { on: 'line', fieldId: rule.scope.fieldId },
        optionIds: rule.scope.optionIds,
      });
      if (problem) return problem;
    }
    if (rule.scope.kind === 'roles') {
      for (const bill of bills) {
        const issue = issues.find(
          (i) => i.item.entityId === bill.documentEntityId,
        );
        const allowed = new Set<string>(
          issue?.item.posting?.counterRole.allowedRoleIds ?? [],
        );
        if (rule.scope.roleIds.some((r) => !allowed.has(r)))
          return `${rule.label} names a posting role the invoice does not allow.`;
      }
    }
  }
  // Shown cells: plain text of every billed invoice's line.
  for (const fieldId of [set.show?.grossFieldId, set.show?.noteFieldId]) {
    if (fieldId === undefined) continue;
    for (const bill of bills) {
      const issue = issues.find(
        (i) => i.item.entityId === bill.documentEntityId,
      );
      const docLine = issue?.item.lines?.entityId;
      const field = docLine ? fieldOn(docLine, fieldId) : undefined;
      if (!field || field.fieldType.kind !== 'textFieldType')
        return 'Choose a text field of the invoice line to show the rule on.';
      if (
        (bill.lines.copy ?? []).some((m) => m.to === fieldId) ||
        calculated.has(fieldId)
      )
        return `${field.label} is already filled by the Bill button; choose another field to show the rule on.`;
    }
  }
  return billFenceProblem(def, set.sourceEntityId);
}

/**
 * A7: for every `bill` generation of the source, its own fence cells plus
 * the rule set's must fit the 12-cell fence. Called by the rule set's binder
 * and by the `bill` binder, so applying either member refuses.
 */
export function billFenceProblem(
  def: Def,
  sourceEntityId: string,
): string | null {
  const set = billingRuleSetFor(billingRuleSetsOf(def), sourceEntityId);
  if (!set) return null;
  for (const generation of documentGenerationsOf(def)) {
    if (
      generation.sourceEntityId !== sourceEntityId ||
      generation.target.kind !== 'bill'
    )
      continue;
    const bill = generation.target;
    const earnedOnHeader =
      bill.earned.kind === 'field' &&
      def.fields.some(
        (f) =>
          f.fieldId === (bill.earned as { fieldId: string }).fieldId &&
          f.entity.targetId === sourceEntityId,
      );
    const cells = billFenceWithRules(bill, earnedOnHeader, set);
    if (cells.header.length + cells.customer.length > DOCGEN_HEADER_FENCE_CAP)
      return `${generation.label} reads too many fields to hold an invoice line; at most ${String(DOCGEN_HEADER_FENCE_CAP)} fields, including the customer, currency and company, may hold a drafted line.`;
  }
  return null;
}

export function billingRuleSetProblems(
  def: VersionedNormalizedApplicationPackage,
): readonly BillingRuleSetProblem[] {
  if (def.languageVersion !== 'v6') return [];
  const out: BillingRuleSetProblem[] = [];
  for (const set of billingRuleSetsOf(def)) {
    const message = billingRuleSetProblem(def, set);
    if (message) out.push({ sourceEntityId: set.sourceEntityId, message });
  }
  return out;
}

/**
 * A6: for every field a rule set reads, the staff roles that can write it
 * today, and how. Main has no per-field write control: a role that may update
 * or create the record writes the field (`roles`). A capability button also
 * writes it when it copies a value into it (X5's Raise copies header and line
 * values field to field into the record it creates): each such button is
 * named with the roles that hold it (`buttons`). The approval screen lists
 * them so a price-setting field never changes hands unseen.
 */
export function ruleSetFieldWriters(
  def: VersionedNormalizedApplicationPackage,
  set: BillingRuleSetDeclaration,
): readonly {
  readonly entityLabel: string;
  readonly fieldLabel: string;
  readonly roles: readonly string[];
  readonly buttons: readonly {
    readonly label: string;
    readonly roles: readonly string[];
  }[];
}[] {
  if (def.languageVersion !== 'v6') return [];
  const v6 = def as Def & {
    staffRoles?: readonly {
      label: string;
      applicationPermissions: 'all' | readonly string[];
    }[];
  };
  const relation = def.relations.find(
    (r) => r.relationId === set.counterpartyRelationId,
  );
  const bills = documentGenerationsOf(def).flatMap((g) =>
    g.sourceEntityId === set.sourceEntityId && g.target.kind === 'bill'
      ? [g.target]
      : [],
  );
  const lineEntityId = bills
    .map(
      (b) =>
        def.relations.find((r) => r.relationId === b.lines.relationId)
          ?.sourceEntity.targetId,
    )
    .find((x) => x !== undefined);
  const seen = new Set<string>();
  const out: {
    entityLabel: string;
    fieldLabel: string;
    roles: string[];
    buttons: { label: string; roles: string[] }[];
  }[] = [];
  const holders = (permissions: ReadonlySet<string>) =>
    (v6.staffRoles ?? [])
      .filter(
        (role) =>
          role.applicationPermissions === 'all' ||
          role.applicationPermissions.some((p) => permissions.has(p)),
      )
      .map((role) => role.label);
  // The buttons that copy a value into a field: a Raise (`create` target)
  // writes its header mappings on the target type and its line mappings on
  // the target's line type.
  const copiers: {
    entityId: string;
    fieldId: string;
    operationId: string;
    label: string;
  }[] = [];
  for (const g of documentGenerationsOf(def)) {
    if (g.target.kind !== 'create') continue;
    for (const m of g.target.header)
      copiers.push({
        entityId: g.target.entityId,
        fieldId: m.to,
        operationId: g.operationId,
        label: g.label,
      });
    const lines = g.target.lines;
    const lineType =
      lines &&
      def.relations.find((r) => r.relationId === lines.toRelationId)
        ?.sourceEntity.targetId;
    if (lines && lineType)
      for (const m of lines.map)
        copiers.push({
          entityId: lineType,
          fieldId: m.to,
          operationId: g.operationId,
          label: g.label,
        });
  }
  for (const rule of set.rules)
    for (const operand of ruleOperands(rule)) {
      const entityId =
        operand.on === 'header'
          ? set.sourceEntityId
          : operand.on === 'line'
            ? lineEntityId
            : relation?.targetEntity.targetId;
      if (!entityId || seen.has(`${entityId}/${operand.fieldId}`)) continue;
      seen.add(`${entityId}/${operand.fieldId}`);
      const field = def.fields.find(
        (f) => f.fieldId === operand.fieldId && f.entity.targetId === entityId,
      );
      const entity = def.entities.find((e) => e.entityId === entityId);
      if (!field || !entity) continue;
      const permissions = new Set(
        def.operations
          .filter(
            (o) =>
              o.lifecycle === 'active' &&
              (o.effect.kind === 'updateRecordEffect' ||
                o.effect.kind === 'createRecordEffect') &&
              (o.effect as { entity: { targetId: string } }).entity.targetId ===
                entityId,
          )
          .map((o) => o.permission.targetId),
      );
      const buttons: { label: string; roles: string[] }[] = [];
      for (const copier of copiers) {
        if (copier.entityId !== entityId || copier.fieldId !== field.fieldId)
          continue;
        const op = def.operations.find(
          (o) =>
            o.operationId === copier.operationId && o.lifecycle === 'active',
        );
        if (!op || buttons.some((x) => x.label === copier.label)) continue;
        buttons.push({
          label: copier.label,
          roles: holders(new Set([op.permission.targetId])),
        });
      }
      out.push({
        entityLabel: entity.label,
        fieldLabel: field.label,
        roles: holders(permissions),
        buttons,
      });
    }
  return out;
}
