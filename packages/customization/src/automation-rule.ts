/**
 * WORKFLOW-ACTIONS-1: one generic automation rule an owner configures in
 * Customize (and the assistant drafts through the same schema).
 *
 *   TRIGGER  a record entering a step, a record created, a field changed, a
 *            date reached relative to a date field, a condition turning true,
 *            or "started by another rule"
 *   ACTIONS  an ordered list, each an existing published operation of the
 *            application (create from a source, reserve, move a linked
 *            record, assign or allocate a resource, ...), "set a field"
 *            (resolved to the type's own published update operation), "ask a
 *            role to decide", or "start another rule"; every input is mapped
 *            from the triggering record, an earlier step's result or a value
 *   RUN      as one unit (all or nothing) or step by step (visible progress,
 *            retry of a failed step); as the person who caused the trigger,
 *            or, for a date trigger only, as a service role the owner named
 *
 * No industry vocabulary: an operation is chosen by its published ID, so the
 * same rule shape serves any owner-built record. `compileAutomationRules`
 * checks a set of rules against the application's catalog and refuses, in one
 * sentence each, anything the runner could not do safely, including a loop
 * (rule A's actions trigger rule B whose actions trigger A).
 */
import { createHash } from 'node:crypto';

import { z } from 'zod';

import {
  CanonicalIdSchema,
  ConditionOnRecordTriggerSchema,
  LabelSchema,
  RecordCreatedTriggerSchema,
  RecordTransitionedTriggerSchema,
  ScheduledOnFieldTriggerSchema,
} from '../../canonical-model/src/schemas.js';
import {
  capabilityInserts,
  type CapabilityInserts,
} from '../../canonical-model/src/capability-inserts.js';
import { canonicalize } from '../../canonical-model/src/index.js';

export const AUTOMATION_RULE_VERSION = 'northstar.automation-rule/v1';
export const AUTOMATION_RULE_MAX_ACTIONS = 16;
export const AUTOMATION_RULE_MAX_RULES = 64;

const ruleId = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u);
const stepId = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/u);
const roleKey = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u);
/** An operation input key: a field or relation ID, or `recordId`. */
const inputKey = z.union([z.literal('recordId'), CanonicalIdSchema]);

/** Where an action input comes from. */
export const AutomationValueSourceSchema = z.discriminatedUnion('from', [
  z.strictObject({
    from: z.literal('trigger'),
    /** `recordId`, `legalEntityId` or a field of the triggering record. */
    field: z.union([
      z.literal('recordId'),
      z.literal('legalEntityId'),
      CanonicalIdSchema,
    ]),
  }),
  z.strictObject({
    from: z.literal('step'),
    stepId,
    /** A result the earlier step's operation publishes (e.g. `recordId`). */
    field: z.union([z.literal('recordId'), CanonicalIdSchema]),
  }),
  z.strictObject({
    from: z.literal('value'),
    /**
     * A decimal, amount or quantity is written as a decimal STRING ("1.50"),
     * never a binary number; a JS number is accepted only as a safe integer.
     */
    value: z.union([
      z.string().max(1024),
      z
        .number()
        .int()
        .min(Number.MIN_SAFE_INTEGER)
        .max(Number.MAX_SAFE_INTEGER),
      z.boolean(),
    ]),
  }),
]);
export type AutomationValueSource = z.infer<typeof AutomationValueSourceSchema>;

const inputs = z
  .array(z.strictObject({ key: inputKey, value: AutomationValueSourceSchema }))
  .max(32)
  .refine(
    (list) => new Set(list.map(({ key }) => key)).size === list.length,
    'each input is mapped once',
  );

export const AutomationActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('operation'),
    stepId,
    operationId: CanonicalIdSchema,
    inputs,
  }),
  z.strictObject({
    kind: z.literal('setField'),
    stepId,
    fieldId: CanonicalIdSchema,
    value: AutomationValueSourceSchema,
  }),
  z.strictObject({
    kind: z.literal('requestApproval'),
    stepId,
    roleKey,
    label: LabelSchema,
  }),
  z.strictObject({ kind: z.literal('startRule'), stepId, ruleId }),
]);
export type AutomationAction = z.infer<typeof AutomationActionSchema>;

/** A field of the record changing value in a committed write. */
export const FieldChangedTriggerSchema = z.strictObject({
  kind: z.literal('fieldChanged'),
  triggerVersion: z.literal('v1'),
  recordTypeId: CanonicalIdSchema,
  fieldId: CanonicalIdSchema,
});
/** Only another rule's `startRule` action starts this rule. */
export const RuleStartedTriggerSchema = z.strictObject({
  kind: z.literal('ruleStarted'),
  triggerVersion: z.literal('v1'),
  recordTypeId: CanonicalIdSchema,
});

/** The workflow trigger members, reused as they are, plus two rule members. */
export const AutomationTriggerSchema = z.discriminatedUnion('kind', [
  RecordTransitionedTriggerSchema,
  RecordCreatedTriggerSchema,
  FieldChangedTriggerSchema,
  ScheduledOnFieldTriggerSchema,
  ConditionOnRecordTriggerSchema,
  RuleStartedTriggerSchema,
]);
export type AutomationTrigger = z.infer<typeof AutomationTriggerSchema>;

export const AutomationRunAsSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('triggeringPerson') }),
  z.strictObject({ kind: z.literal('serviceRole'), roleKey }),
]);

export const AutomationRuleSchema = z.strictObject({
  schemaVersion: z.literal(AUTOMATION_RULE_VERSION),
  ruleId,
  label: LabelSchema,
  trigger: AutomationTriggerSchema,
  actions: z
    .array(AutomationActionSchema)
    .min(1)
    .max(AUTOMATION_RULE_MAX_ACTIONS),
  execution: z.enum(['atomic', 'stepByStep']),
  runAs: AutomationRunAsSchema,
});
export type AutomationRule = z.infer<typeof AutomationRuleSchema>;
/** A rule as the form or the drafter writes it (IDs not yet checked). */
export type AutomationRuleInput = z.input<typeof AutomationRuleSchema>;

/**
 * The Customize change that saves (or, with `remove`, takes off) one rule. The
 * visual form and the assistant both produce exactly this object; the drafter
 * reads AUTOMATION_RULE_DRAFTER_GUIDANCE and the JSON schema of this type.
 */
export const SaveAutomationRuleDraftSchema = z.union([
  z.strictObject({
    kind: z.literal('saveAutomationRule'),
    rule: AutomationRuleSchema,
  }),
  z.strictObject({
    kind: z.literal('saveAutomationRule'),
    ruleId,
    remove: z.literal(true),
  }),
]);
export type SaveAutomationRuleDraft = z.input<
  typeof SaveAutomationRuleDraftSchema
>;

export const AUTOMATION_RULE_DRAFTER_GUIDANCE =
  'Use saveAutomationRule when the owner says "when <a record> <reaches a step | is created | ' +
  'has a field changed | reaches a date | meets a condition>, do <actions>". Choose every ' +
  'operationId, field, state and role only from the listed catalog. Map each required input ' +
  'from the triggering record, an earlier step or a value. Date triggers run as a named ' +
  'service role; every other trigger runs as the person who caused it. Choose atomic when ' +
  'the actions must all happen or none; stepByStep when each step may be retried on its own.';

/** The drafter's tool input, generated from the one schema the form uses. */
export function automationRuleDrafterJsonSchema(): unknown {
  return z.toJSONSchema(SaveAutomationRuleDraftSchema);
}

// ---------------------------------------------------------------------------
// The catalog a rule is checked against: what the application publishes.
// ---------------------------------------------------------------------------

export type AutomationValueKind =
  | 'text'
  | 'integer'
  | 'decimal'
  | 'money'
  | 'quantity'
  | 'boolean'
  | 'date'
  | 'dateTime'
  | 'time'
  | 'choice'
  | 'address'
  | 'recordId';

export type AutomationEffect =
  | {
      readonly kind: 'transition';
      readonly recordTypeId: string;
      readonly toStateId: string;
    }
  | { readonly kind: 'create'; readonly recordTypeId: string }
  | {
      readonly kind: 'update';
      readonly recordTypeId: string;
      readonly fieldIds: readonly string[];
    }
  /** A capability whose effects cannot be listed: it fires every trigger. */
  | { readonly kind: 'unknown' };

/**
 * What a value means beyond its kind (the same facts document generation
 * checks a copy by): its decimals, the unit a quantity is counted in, the
 * currency an amount is in (fixed, or a stored currency field beside it).
 */
export interface AutomationValueFacts {
  readonly scale?: number;
  readonly baseUnit?: string;
  readonly currency?:
    | { readonly kind: 'fixed'; readonly code: string }
    | { readonly kind: 'stored'; readonly fieldId: string };
  /** A choice's option IDs. */
  readonly options?: readonly string[];
}

export interface AutomationCatalogOperation {
  readonly operationId: string;
  readonly label: string;
  readonly permissionId: string;
  readonly lifecycle: 'active' | 'retired';
  readonly inputs: readonly ({
    readonly key: string;
    readonly kind: AutomationValueKind;
    readonly required: boolean;
  } & AutomationValueFacts)[];
  /** Results a later step may read (a create publishes `recordId`). */
  readonly outputs: readonly {
    readonly field: string;
    readonly kind: AutomationValueKind;
  }[];
  /** Every record effect the operation can have (for loop detection). */
  readonly effects: readonly AutomationEffect[];
}

export interface AutomationCatalog {
  readonly recordTypes: readonly {
    readonly recordTypeId: string;
    readonly label: string;
    readonly fields: readonly ({
      readonly fieldId: string;
      readonly label: string;
      readonly kind: AutomationValueKind;
    } & AutomationValueFacts)[];
    readonly stateIds: readonly string[];
  }[];
  readonly operations: readonly AutomationCatalogOperation[];
  readonly roles: readonly {
    readonly roleKey: string;
    readonly label: string;
  }[];
}

// ---------------------------------------------------------------------------
// The compiled plan the runner executes (structural: runtime declares the
// same shape in automation-rule-runner.ts without importing this package).
// ---------------------------------------------------------------------------

export type CompiledAutomationStep =
  | {
      readonly kind: 'operation';
      readonly stepId: string;
      readonly operationId: string;
      readonly permissionId: string;
      readonly inputs: readonly {
        readonly key: string;
        readonly required: boolean;
        readonly value: AutomationValueSource;
      }[];
    }
  | {
      readonly kind: 'approval';
      readonly stepId: string;
      readonly roleKey: string;
      readonly label: string;
    }
  | {
      readonly kind: 'startRule';
      readonly stepId: string;
      readonly ruleId: string;
    };

export interface CompiledAutomationRule {
  readonly ruleId: string;
  readonly label: string;
  readonly digest: string;
  readonly trigger: AutomationTrigger;
  readonly execution: 'atomic' | 'stepByStep';
  readonly runAs: AutomationRule['runAs'];
  readonly steps: readonly CompiledAutomationStep[];
}

export type AutomationRefusalCode =
  | 'DUPLICATE_RULE'
  | 'TOO_MANY_RULES'
  | 'UNKNOWN_RECORD_TYPE'
  | 'UNKNOWN_STATE'
  | 'UNKNOWN_FIELD'
  | 'UNKNOWN_OPERATION'
  | 'RETIRED_OPERATION'
  | 'UNKNOWN_INPUT'
  | 'MISSING_INPUT'
  | 'TYPE_MISMATCH'
  | 'UNIT_MISMATCH'
  | 'CURRENCY_MISMATCH'
  | 'FEWER_DECIMALS'
  | 'BAD_LITERAL'
  | 'DUPLICATE_STEP'
  | 'FORWARD_STEP'
  | 'UNKNOWN_STEP_RESULT'
  | 'NO_UPDATE_OPERATION'
  | 'UNKNOWN_ROLE'
  | 'DATE_TRIGGER_NEEDS_SERVICE_ROLE'
  | 'SERVICE_ROLE_NEEDS_DATE_TRIGGER'
  | 'APPROVAL_INSIDE_UNIT'
  | 'UNKNOWN_RULE'
  | 'NOT_A_STARTABLE_RULE'
  | 'RULE_LOOP';

export interface AutomationRefusal {
  readonly ruleId: string;
  readonly stepId: string | null;
  readonly code: AutomationRefusalCode;
  readonly sentence: string;
}

export type AutomationCompileResult =
  | {
      readonly status: 'compiled';
      readonly rules: readonly CompiledAutomationRule[];
    }
  | {
      readonly status: 'refused';
      readonly refusals: readonly AutomationRefusal[];
    };

/**
 * A bare integer or decimal widens into a decimal; into a quantity or an
 * amount only when the target has no unit or currency (a number from a field
 * never becomes "hours" or "CAD" by being mapped).
 */
function accepts(
  target: AutomationValueKind & string,
  targetFacts: AutomationValueFacts,
  source: AutomationValueKind,
): boolean {
  if (target === source) return true;
  if (target === 'decimal') return source === 'integer';
  if (target === 'quantity')
    return (
      targetFacts.baseUnit === undefined &&
      (source === 'integer' || source === 'decimal')
    );
  if (target === 'money')
    return (
      targetFacts.currency === undefined &&
      (source === 'integer' || source === 'decimal')
    );
  return false;
}

const DECIMAL_TEXT = /^-?(0|[1-9][0-9]{0,17})(\.[0-9]{1,12})?$/u;
const DATE_TEXT = /^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/u;
const TIME_TEXT = /^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$/u;
const DATE_TIME_TEXT =
  /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]{1,3})?)?(Z|[+-][0-9]{2}:[0-9]{2})$/u;
const UUID_TEXT =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

const decimalsOf = (text: string) => text.split('.')[1]?.length ?? 0;

/**
 * Why a typed value cannot go into an input, or null. Format is checked at
 * compile time, not when the step runs: a date is YYYY-MM-DD, a record is
 * its ID, a choice one of the input's options, a number a decimal string
 * with no more decimals than the input keeps.
 */
function literalProblem(
  value: string | number | boolean,
  kind: AutomationValueKind,
  facts: AutomationValueFacts,
): string | null {
  if (typeof value === 'boolean')
    return kind === 'boolean' ? null : `takes a ${kind}, not yes or no`;
  if (kind === 'boolean') return 'takes yes or no';
  if (typeof value === 'number')
    return kind === 'integer' ||
      kind === 'decimal' ||
      kind === 'quantity' ||
      kind === 'money'
      ? null
      : `takes a ${kind}, not a number`;
  switch (kind) {
    case 'integer':
      return /^-?(0|[1-9][0-9]{0,15})$/u.test(value)
        ? null
        : `takes a whole number, not "${value}"`;
    case 'decimal':
    case 'quantity':
    case 'money':
      if (!DECIMAL_TEXT.test(value))
        return `takes a number written like 12.50, not "${value}"`;
      return facts.scale !== undefined && decimalsOf(value) > facts.scale
        ? `keeps ${facts.scale} decimals, fewer than "${value}"`
        : null;
    case 'date':
      return DATE_TEXT.test(value)
        ? null
        : `takes a date (YYYY-MM-DD), not "${value}"`;
    case 'time':
      return TIME_TEXT.test(value)
        ? null
        : `takes a time (HH:MM), not "${value}"`;
    case 'dateTime':
      return DATE_TIME_TEXT.test(value)
        ? null
        : `takes a date and time with its offset, not "${value}"`;
    case 'recordId':
      return UUID_TEXT.test(value) ? null : `takes a record ID, not "${value}"`;
    case 'choice':
      return facts.options === undefined || facts.options.includes(value)
        ? null
        : `takes one of its choices, not "${value}"`;
    case 'address':
      return 'takes an address, which a rule cannot type';
    case 'text':
      return null;
  }
}

/**
 * Why a value read from a field cannot go into an input (document
 * generation's pair rules, `copyProblem` / `amountProblem`): a quantity only
 * into the same unit, never into fewer decimals; an amount only into the same
 * fixed currency, or, when both keep a stored currency, with the source's
 * currency field mapped into the target's in the same step.
 */
export function automationValuePairProblem(
  from: AutomationValueFacts & { readonly kind: AutomationValueKind },
  to: AutomationValueFacts & { readonly kind: AutomationValueKind },
  mappedCurrency: (targetCurrencyFieldId: string) => string | undefined,
): { code: AutomationRefusalCode; why: string } | null {
  if (
    (to.kind === 'decimal' || to.kind === 'quantity' || to.kind === 'money') &&
    to.scale !== undefined &&
    (from.scale ?? Number.POSITIVE_INFINITY) > to.scale &&
    from.kind !== 'integer'
  )
    return { code: 'FEWER_DECIMALS', why: `keeps fewer decimals` };
  if (from.kind === 'quantity' && to.kind === 'quantity') {
    if (from.baseUnit !== to.baseUnit)
      return { code: 'UNIT_MISMATCH', why: 'is counted in a different unit' };
  }
  if (to.kind === 'money' || from.kind === 'money') {
    const a = from.currency,
      b = to.currency;
    if (!a && !b) return null;
    if (!a || !b)
      return {
        code: 'CURRENCY_MISMATCH',
        why: 'is an amount in a currency and the other is not',
      };
    if (a.kind === 'fixed' && b.kind === 'fixed')
      return a.code === b.code
        ? null
        : {
            code: 'CURRENCY_MISMATCH',
            why: 'is an amount in another currency',
          };
    if (a.kind !== 'stored' || b.kind !== 'stored')
      return {
        code: 'CURRENCY_MISMATCH',
        why: 'keeps its currency differently',
      };
    return mappedCurrency(b.fieldId) === a.fieldId
      ? null
      : {
          code: 'CURRENCY_MISMATCH',
          why: `needs ${b.fieldId} mapped from ${a.fieldId} in the same step`,
        };
  }
  return null;
}

function digestOf(value: unknown): string {
  return createHash('sha256')
    .update(canonicalize(value as never))
    .digest('hex');
}

/** The single update operation of a type that accepts `fieldId`. */
function updateOperationFor(
  catalog: AutomationCatalog,
  recordTypeId: string,
  fieldId: string,
): AutomationCatalogOperation | null {
  const candidates = catalog.operations.filter(
    (operation) =>
      operation.lifecycle === 'active' &&
      operation.effects.some(
        (effect) =>
          effect.kind === 'update' &&
          effect.recordTypeId === recordTypeId &&
          effect.fieldIds.includes(fieldId),
      ) &&
      operation.inputs.some(({ key }) => key === 'recordId') &&
      operation.inputs.some(({ key }) => key === fieldId) &&
      operation.inputs.every(
        ({ key, required }) =>
          !required || key === 'recordId' || key === fieldId,
      ),
  );
  return candidates.length === 1 ? candidates[0]! : null;
}

/**
 * Check every rule against the catalog and against each other. Either every
 * rule compiles, or the result lists every refusal (never a partial set).
 */
export function compileAutomationRules(
  candidates: readonly unknown[],
  catalog: AutomationCatalog,
): AutomationCompileResult {
  const refusals: AutomationRefusal[] = [];
  const refuse = (
    rule: string,
    step: string | null,
    code: AutomationRefusalCode,
    sentence: string,
  ) => refusals.push({ ruleId: rule, stepId: step, code, sentence });
  const rules = candidates.map((candidate) =>
    AutomationRuleSchema.parse(candidate),
  );
  if (rules.length > AUTOMATION_RULE_MAX_RULES)
    refuse(
      '',
      null,
      'TOO_MANY_RULES',
      `An application has at most ${AUTOMATION_RULE_MAX_RULES} automation rules.`,
    );
  const byId = new Map<string, AutomationRule>();
  for (const rule of rules) {
    if (byId.has(rule.ruleId))
      refuse(
        rule.ruleId,
        null,
        'DUPLICATE_RULE',
        `Two rules are named ${rule.ruleId}.`,
      );
    byId.set(rule.ruleId, rule);
  }
  const types = new Map(
    catalog.recordTypes.map((type) => [type.recordTypeId, type] as const),
  );
  const operations = new Map(
    catalog.operations.map((operation) => [operation.operationId, operation]),
  );
  const roles = new Set(catalog.roles.map(({ roleKey: key }) => key));

  const compiled: CompiledAutomationRule[] = [];
  for (const rule of rules) {
    const type = types.get(rule.trigger.recordTypeId);
    if (!type) {
      refuse(
        rule.ruleId,
        null,
        'UNKNOWN_RECORD_TYPE',
        `${rule.label}: the application has no record type ${rule.trigger.recordTypeId}.`,
      );
      continue;
    }
    const fieldKind = new Map<string, AutomationValueKind>(
      type.fields.map((field) => [field.fieldId, field.kind] as const),
    );
    const trigger = rule.trigger;
    if (trigger.kind === 'recordTransitioned')
      for (const state of [trigger.toStateId, trigger.fromStateId])
        if (state !== undefined && !type.stateIds.includes(state))
          refuse(
            rule.ruleId,
            null,
            'UNKNOWN_STATE',
            `${rule.label}: ${type.label} has no step ${state}.`,
          );
    if (
      (trigger.kind === 'fieldChanged' ||
        trigger.kind === 'scheduledOnField') &&
      !fieldKind.has(trigger.fieldId)
    )
      refuse(
        rule.ruleId,
        null,
        'UNKNOWN_FIELD',
        `${rule.label}: ${type.label} has no field ${trigger.fieldId}.`,
      );
    if (
      trigger.kind === 'scheduledOnField' &&
      fieldKind.has(trigger.fieldId) &&
      fieldKind.get(trigger.fieldId) !== trigger.fieldContract.logicalType
    )
      refuse(
        rule.ruleId,
        null,
        'TYPE_MISMATCH',
        `${rule.label}: ${trigger.fieldId} is not a ${trigger.fieldContract.logicalType} field.`,
      );
    // Authority: a person-caused trigger runs as that person; only a date
    // trigger (no person causes it) runs as a role the owner named. A person
    // can therefore never start a run with more authority than their own.
    if (
      trigger.kind === 'scheduledOnField' &&
      rule.runAs.kind !== 'serviceRole'
    )
      refuse(
        rule.ruleId,
        null,
        'DATE_TRIGGER_NEEDS_SERVICE_ROLE',
        `${rule.label}: a date trigger has no person who caused it; name the service role it runs as.`,
      );
    if (
      trigger.kind !== 'scheduledOnField' &&
      rule.runAs.kind === 'serviceRole'
    )
      refuse(
        rule.ruleId,
        null,
        'SERVICE_ROLE_NEEDS_DATE_TRIGGER',
        `${rule.label}: only a date trigger runs as a service role; this one runs as the person who caused it.`,
      );
    if (rule.runAs.kind === 'serviceRole' && !roles.has(rule.runAs.roleKey))
      refuse(
        rule.ruleId,
        null,
        'UNKNOWN_ROLE',
        `${rule.label}: the application has no role ${rule.runAs.roleKey}.`,
      );

    const stepResults = new Map<string, Map<string, AutomationValueKind>>();
    const steps: CompiledAutomationStep[] = [];
    const fieldFacts = new Map(
      type.fields.map((field) => [field.fieldId, field] as const),
    );
    type SourceFacts = AutomationValueFacts & {
      readonly kind: AutomationValueKind;
    };
    /** The kind and facts of a non-literal source, or null (refused). */
    const factsOf = (
      source: Exclude<AutomationValueSource, { from: 'value' }>,
      step: string,
    ): SourceFacts | null => {
      if (source.from === 'trigger') {
        if (source.field === 'recordId' || source.field === 'legalEntityId')
          return { kind: 'recordId' };
        const field = fieldFacts.get(source.field);
        if (!field) {
          refuse(
            rule.ruleId,
            step,
            'UNKNOWN_FIELD',
            `${rule.label}, step ${step}: ${type.label} has no field ${source.field}.`,
          );
          return null;
        }
        return field;
      }
      const results = stepResults.get(source.stepId);
      if (!results) {
        refuse(
          rule.ruleId,
          step,
          'FORWARD_STEP',
          `${rule.label}, step ${step}: it reads step ${source.stepId}, which does not run before it.`,
        );
        return null;
      }
      const kind = results.get(source.field);
      if (!kind) {
        refuse(
          rule.ruleId,
          step,
          'UNKNOWN_STEP_RESULT',
          `${rule.label}, step ${step}: step ${source.stepId} publishes no result ${source.field}.`,
        );
        return null;
      }
      return { kind };
    };
    const bindOperation = (
      step: string,
      operation: AutomationCatalogOperation,
      mapped: readonly { key: string; value: AutomationValueSource }[],
    ) => {
      if (operation.lifecycle !== 'active')
        refuse(
          rule.ruleId,
          step,
          'RETIRED_OPERATION',
          `${rule.label}, step ${step}: ${operation.label} is retired.`,
        );
      const declared = new Map(
        operation.inputs.map((input) => [input.key, input] as const),
      );
      const mappedCurrency = (targetFieldId: string) => {
        const source = mapped.find(({ key }) => key === targetFieldId)?.value;
        return source?.from === 'trigger' ? source.field : undefined;
      };
      for (const { key, value } of mapped) {
        const input = declared.get(key);
        if (!input) {
          refuse(
            rule.ruleId,
            step,
            'UNKNOWN_INPUT',
            `${rule.label}, step ${step}: ${operation.label} has no input ${key}.`,
          );
          continue;
        }
        if (value.from === 'value') {
          const problem = literalProblem(value.value, input.kind, input);
          if (problem)
            refuse(
              rule.ruleId,
              step,
              'BAD_LITERAL',
              `${rule.label}, step ${step}: ${operation.label}'s ${key} ${problem}.`,
            );
          // A typed amount into a stored-currency input needs its currency.
          const stored =
            input.currency?.kind === 'stored' ? input.currency.fieldId : null;
          if (
            !problem &&
            stored !== null &&
            !mapped.some(({ key: other }) => other === stored)
          )
            refuse(
              rule.ruleId,
              step,
              'CURRENCY_MISMATCH',
              `${rule.label}, step ${step}: ${operation.label}'s ${key} is an amount in the currency ${stored}; map that too.`,
            );
          continue;
        }
        const facts = factsOf(value, step);
        if (!facts) continue;
        if (!accepts(input.kind, input, facts.kind)) {
          refuse(
            rule.ruleId,
            step,
            'TYPE_MISMATCH',
            `${rule.label}, step ${step}: ${operation.label}'s ${key} takes a ${input.kind}${input.baseUnit ? ` in ${input.baseUnit}` : ''}${input.currency ? ' in a currency' : ''}, not a ${facts.kind}.`,
          );
          continue;
        }
        const pair = automationValuePairProblem(facts, input, mappedCurrency);
        if (pair)
          refuse(
            rule.ruleId,
            step,
            pair.code,
            `${rule.label}, step ${step}: ${operation.label}'s ${key} cannot take ${value.from === 'trigger' ? value.field : `step ${value.stepId}'s ${value.field}`}: it ${pair.why}.`,
          );
      }
      for (const input of operation.inputs)
        if (input.required && !mapped.some(({ key }) => key === input.key))
          refuse(
            rule.ruleId,
            step,
            'MISSING_INPUT',
            `${rule.label}, step ${step}: ${operation.label} needs ${input.key}.`,
          );
      stepResults.set(
        step,
        new Map(operation.outputs.map((output) => [output.field, output.kind])),
      );
      steps.push({
        kind: 'operation',
        stepId: step,
        operationId: operation.operationId,
        permissionId: operation.permissionId,
        inputs: mapped.map(({ key, value }) => ({
          key,
          required: declared.get(key)?.required ?? true,
          value,
        })),
      });
    };

    rule.actions.forEach((action, index) => {
      if (
        stepResults.has(action.stepId) ||
        steps.some((s) => s.stepId === action.stepId)
      )
        refuse(
          rule.ruleId,
          action.stepId,
          'DUPLICATE_STEP',
          `${rule.label}: two steps are named ${action.stepId}.`,
        );
      switch (action.kind) {
        case 'operation': {
          const operation = operations.get(action.operationId);
          if (!operation) {
            refuse(
              rule.ruleId,
              action.stepId,
              'UNKNOWN_OPERATION',
              `${rule.label}, step ${action.stepId}: the application publishes no operation ${action.operationId}.`,
            );
            stepResults.set(action.stepId, new Map());
            return;
          }
          bindOperation(action.stepId, operation, action.inputs);
          return;
        }
        case 'setField': {
          const operation = updateOperationFor(
            catalog,
            type.recordTypeId,
            action.fieldId,
          );
          if (!fieldKind.has(action.fieldId)) {
            refuse(
              rule.ruleId,
              action.stepId,
              'UNKNOWN_FIELD',
              `${rule.label}, step ${action.stepId}: ${type.label} has no field ${action.fieldId}.`,
            );
            stepResults.set(action.stepId, new Map());
            return;
          }
          if (!operation) {
            refuse(
              rule.ruleId,
              action.stepId,
              'NO_UPDATE_OPERATION',
              `${rule.label}, step ${action.stepId}: ${type.label} publishes no single change operation for ${action.fieldId}.`,
            );
            stepResults.set(action.stepId, new Map());
            return;
          }
          bindOperation(action.stepId, operation, [
            { key: 'recordId', value: { from: 'trigger', field: 'recordId' } },
            { key: action.fieldId, value: action.value },
          ]);
          return;
        }
        case 'requestApproval':
          if (!roles.has(action.roleKey))
            refuse(
              rule.ruleId,
              action.stepId,
              'UNKNOWN_ROLE',
              `${rule.label}, step ${action.stepId}: the application has no role ${action.roleKey}.`,
            );
          // A unit cannot wait halfway: its decision gates the whole unit.
          if (rule.execution === 'atomic' && index !== 0)
            refuse(
              rule.ruleId,
              action.stepId,
              'APPROVAL_INSIDE_UNIT',
              `${rule.label}, step ${action.stepId}: a rule that runs as one unit asks for a decision only as its first step.`,
            );
          stepResults.set(action.stepId, new Map());
          steps.push({
            kind: 'approval',
            stepId: action.stepId,
            roleKey: action.roleKey,
            label: action.label,
          });
          return;
        case 'startRule': {
          const target = byId.get(action.ruleId);
          if (!target)
            refuse(
              rule.ruleId,
              action.stepId,
              'UNKNOWN_RULE',
              `${rule.label}, step ${action.stepId}: there is no rule ${action.ruleId}.`,
            );
          else if (
            target.trigger.kind !== 'ruleStarted' ||
            target.trigger.recordTypeId !== type.recordTypeId
          )
            refuse(
              rule.ruleId,
              action.stepId,
              'NOT_A_STARTABLE_RULE',
              `${rule.label}, step ${action.stepId}: ${target.label} is not started by another rule on ${type.label}.`,
            );
          stepResults.set(action.stepId, new Map());
          steps.push({
            kind: 'startRule',
            stepId: action.stepId,
            ruleId: action.ruleId,
          });
          return;
        }
      }
    });
    compiled.push({
      ruleId: rule.ruleId,
      label: rule.label,
      digest: digestOf(rule),
      trigger: rule.trigger,
      execution: rule.execution,
      runAs: rule.runAs,
      steps,
    });
  }

  for (const cycle of automationRuleLoops(compiled, operations))
    refuse(
      cycle[0]!,
      null,
      'RULE_LOOP',
      `These rules would start each other without end: ${cycle.join(' → ')}.`,
    );

  return refusals.length > 0
    ? { status: 'refused', refusals }
    : { status: 'compiled', rules: compiled };
}

/** Field IDs a condition predicate names (conservative: every string). */
function namedStrings(value: unknown, into: Set<string>): Set<string> {
  if (typeof value === 'string') into.add(value);
  else if (Array.isArray(value))
    for (const item of value) namedStrings(item, into);
  else if (value !== null && typeof value === 'object')
    for (const item of Object.values(value)) namedStrings(item, into);
  return into;
}

/** Whether `effect` can fire `trigger` (conservative: when in doubt, yes). */
export function effectFires(
  effect: AutomationEffect,
  trigger: AutomationTrigger,
): boolean {
  // Conservative means: an effect that cannot be listed fires everything a
  // record change can fire (only a startRule starts a ruleStarted rule).
  if (effect.kind === 'unknown') return trigger.kind !== 'ruleStarted';
  if (effect.recordTypeId !== trigger.recordTypeId) return false;
  switch (trigger.kind) {
    case 'recordTransitioned':
      return (
        effect.kind === 'transition' && effect.toStateId === trigger.toStateId
      );
    case 'recordCreated':
      return effect.kind === 'create';
    case 'fieldChanged':
    case 'scheduledOnField':
      return (
        effect.kind === 'create' ||
        (effect.kind === 'update' && effect.fieldIds.includes(trigger.fieldId))
      );
    case 'conditionOnRecord': {
      if (effect.kind !== 'update') return true;
      const named = namedStrings(trigger.condition, new Set());
      return effect.fieldIds.some((fieldId) => named.has(fieldId));
    }
    case 'ruleStarted':
      return false;
  }
}

/**
 * Every cycle in the "rule A's actions can start rule B" graph, each as the
 * rule IDs along it with the first repeated at the end (A → B → A). An edge is
 * an operation effect that can fire B's trigger, or a startRule of B.
 */
export function automationRuleLoops(
  rules: readonly CompiledAutomationRule[],
  operations: ReadonlyMap<string, AutomationCatalogOperation>,
): readonly (readonly string[])[] {
  const edges = new Map<string, string[]>();
  for (const rule of rules) {
    const next = new Set<string>();
    for (const step of rule.steps) {
      if (step.kind === 'startRule') next.add(step.ruleId);
      if (step.kind !== 'operation') continue;
      const effects = operations.get(step.operationId)?.effects ?? [];
      for (const other of rules)
        if (effects.some((effect) => effectFires(effect, other.trigger)))
          next.add(other.ruleId);
    }
    edges.set(rule.ruleId, [...next].sort());
  }
  const cycles: string[][] = [];
  const seen = new Set<string>();
  const done = new Set<string>();
  const path: string[] = [];
  const visit = (id: string) => {
    if (done.has(id)) return;
    const at = path.indexOf(id);
    if (at >= 0) {
      const cycle = [...path.slice(at), id];
      const key = [...cycle.slice(0, -1)].sort().join(' ');
      if (!seen.has(key)) {
        seen.add(key);
        cycles.push(cycle);
      }
      return;
    }
    path.push(id);
    for (const next of edges.get(id) ?? []) visit(next);
    path.pop();
    done.add(id);
  };
  for (const rule of [...rules].sort((a, b) =>
    a.ruleId.localeCompare(b.ruleId),
  ))
    visit(rule.ruleId);
  return cycles;
}

/** The sentence the preview (and the approver) reads for one rule. */
export function automationRuleSentence(
  rule: AutomationRuleInput,
  catalog: AutomationCatalog,
): string {
  const type = catalog.recordTypes.find(
    ({ recordTypeId }) => recordTypeId === rule.trigger.recordTypeId,
  );
  const typeLabel = type?.label ?? rule.trigger.recordTypeId;
  const field = (id: string) =>
    type?.fields.find(({ fieldId }) => fieldId === id)?.label ?? id;
  const role = (key: string) =>
    catalog.roles.find(({ roleKey: k }) => k === key)?.label ?? key;
  const trigger = rule.trigger;
  const when = (() => {
    switch (trigger.kind) {
      case 'recordTransitioned':
        return `When a ${typeLabel} moves to ${trigger.toStateId}`;
      case 'recordCreated':
        return `When a ${typeLabel} is created`;
      case 'fieldChanged':
        return `When a ${typeLabel}'s ${field(trigger.fieldId)} changes`;
      case 'scheduledOnField':
        return trigger.offset.direction === 'at'
          ? `When a ${typeLabel}'s ${field(trigger.fieldId)} is reached`
          : `${trigger.offset.amount} ${trigger.offset.unit === 'civilDays' ? 'days' : trigger.offset.unit} ${trigger.offset.direction} a ${typeLabel}'s ${field(trigger.fieldId)}`;
      case 'conditionOnRecord':
        return `When a ${typeLabel} meets its condition`;
      case 'ruleStarted':
        return `When another rule starts it on a ${typeLabel}`;
    }
  })();
  const actions = rule.actions.map((action) => {
    switch (action.kind) {
      case 'operation':
        return (
          catalog.operations.find(
            ({ operationId }) => operationId === action.operationId,
          )?.label ?? action.operationId
        );
      case 'setField':
        return `set ${field(action.fieldId)}`;
      case 'requestApproval':
        return `ask ${role(action.roleKey)} to decide "${action.label}"`;
      case 'startRule':
        return `start rule ${action.ruleId}`;
    }
  });
  const how =
    rule.execution === 'atomic'
      ? 'all as one unit (all or nothing)'
      : 'step by step (a failed step can be retried)';
  const who =
    rule.runAs.kind === 'serviceRole'
      ? `as the ${role(rule.runAs.roleKey)} role`
      : trigger.kind === 'ruleStarted'
        ? 'as whoever the starting rule runs as'
        : 'as the person who caused it, with their own permissions';
  // Step by step, a decision declined after earlier steps does not undo them.
  const keeps =
    rule.execution === 'stepByStep' &&
    rule.actions.some(
      (action, index) => action.kind === 'requestApproval' && index > 0,
    )
      ? ' If a later decision is declined, the steps already done stay done.'
      : '';
  return `${when}: ${actions.join(', then ')}. Runs ${how}, ${who}.${keeps}`;
}

/** Apply a saveAutomationRule draft to an application's rule list. */
export function applyAutomationRuleDraft(
  current: readonly AutomationRuleInput[],
  draft: SaveAutomationRuleDraft,
): readonly AutomationRule[] {
  const parsed = SaveAutomationRuleDraftSchema.parse(draft);
  const id = 'rule' in parsed ? parsed.rule.ruleId : parsed.ruleId;
  const kept = current
    .map((rule) => AutomationRuleSchema.parse(rule))
    .filter(({ ruleId: other }) => other !== id);
  return 'rule' in parsed ? [...kept, parsed.rule] : kept;
}

/**
 * What each capability operation of a release creates, for the catalog
 * reader's `capabilityInserts` option (runtime `automationCatalogOperations`):
 * canonical-model `capabilityInserts` over the release, so a "create a
 * document from a source" button contributes its generated target and that
 * target's lines, a writer of platform tables only contributes nothing, and
 * every capability without a narrowed row stays `unknown` (fires every
 * trigger). An operation the release does not hold is `unknown` too.
 */
export function automationCapabilityInserts(
  revision: Parameters<typeof capabilityInserts>[1],
): (definition: { readonly operationId: string }) => CapabilityInserts {
  const operations = new Map<string, (typeof revision.operations)[number]>(
    revision.operations.map((operation) => [operation.operationId, operation]),
  );
  return ({ operationId }) => {
    const operation = operations.get(operationId);
    return operation
      ? capabilityInserts(operation, revision)
      : { kind: 'unknown' };
  };
}
