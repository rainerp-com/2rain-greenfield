import {
  bindLiteralValidation,
  bindValidationAggregate,
} from '../../../canonical-model/src/formula-validation-bindings.js';
import { VALIDATION_NODE_VERSION as schemaVersion } from '../../../canonical-model/src/formula-validation.js';
import { DEFAULT_MAXIMUM_LINES } from '../../../canonical-model/src/line-totals.js';
import type { FormulaValidationRule } from '../../../canonical-model/src/formula-validation-schema.js';
import { normalizeApplicationPackage } from '../../../canonical-model/src/normalize.js';
import { takenLimitProblem } from '../../../compiler/src/taken-limit-problem.js';
import { guardableMachineIds } from '../../../compiler/src/workflows.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  list,
  localOf,
  namespaceOf,
  refusal,
} from './shared.js';

type Row = Readonly<Record<string, unknown>>;
const rows = (definition: Row, key: string) =>
  (definition[key] ?? []) as readonly Row[];

/** Every limit of a design: its record type, its total and what it is under. */
export interface TakenLimitRow {
  readonly ruleId: string;
  readonly entity: string;
  readonly total: string;
  readonly atMost: string;
  readonly message: string;
}
export const takenLimitsIn = (definition: Row): readonly TakenLimitRow[] =>
  rows(definition, 'formulaRules').flatMap((rule) => {
    if (rule.taken !== true) return [];
    const { left, right } = rule.predicate as { left: Row; right: Row };
    return [
      {
        ruleId: String(rule.ruleId),
        entity: String(rule.targetId),
        total: String(left.fieldId),
        atMost: String(right.fieldId),
        message: String(rule.message),
      },
    ];
  });

/**
 * How many lines of its own a record has at most when a limit reads their total,
 * unless the company said how many itself: as many as the platform allows.
 * Linked records have no most (TOTALS-FREE-1); for them it only gives the total
 * its room. Measured in test/postgres/totals-rule-size.test.ts.
 */
export const TAKEN_MAXIMUM_LINES = 100_000;

/** The company's own name of a field or a total. */
export const takenLabel = (definition: Row, id: string): string =>
  String(
    [...rows(definition, 'fields'), ...rows(definition, 'rollups')].find(
      ({ fieldId }) => fieldId === id,
    )?.label ?? id,
  );

export const takenDefaultMessage = (total: string, atMost: string) =>
  `“${total}” cannot go above “${atMost}”.`;

/** The rule a limit is, with the reason why the design cannot hold it. */
export function takenLimitRule(
  definition: Row,
  ruleId: string,
  {
    atMost,
    entity,
    message,
    total,
  }: Omit<TakenLimitRow, 'ruleId' | 'message'> & {
    readonly message?: string | undefined;
  },
  guardable: ReadonlySet<string>,
): { readonly rule: FormulaValidationRule; readonly problem: string | null } {
  const operand = (fieldId: string) =>
    ({ schemaVersion, kind: 'field', fieldId, select: 'value' }) as const;
  const rule = {
    kind: 'validationRule',
    schemaVersion,
    ruleId,
    targetId: entity,
    boundOperationIds: rows(definition, 'operations').flatMap((operation) => {
      const effect = operation.effect as {
        readonly kind: string;
        readonly entity?: { readonly targetId: string };
      };
      return operation.lifecycle !== 'retired' &&
        ['createRecordEffect', 'updateRecordEffect'].includes(effect.kind) &&
        effect.entity?.targetId === entity
        ? [String(operation.operationId)]
        : [];
    }),
    trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion },
    absence: { kind: 'validationThreeValued', schemaVersion },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message:
      message?.trim() ||
      takenDefaultMessage(
        takenLabel(definition, total),
        takenLabel(definition, atMost),
      ),
    fieldAnchors: [atMost],
    predicate: {
      schemaVersion,
      kind: 'comparison',
      operator: 'lessThanOrEqual',
      left: operand(total),
      right: operand(atMost),
    },
    taken: true,
  } as unknown as FormulaValidationRule;
  const bound = bindLiteralValidation(rule, definition as never);
  return {
    rule,
    problem:
      bound.status === 'refused'
        ? bound.message
        : takenLimitProblem(definition as never, bound.binding, guardable),
  };
}

/** The totals of a design that a limit can be about. */
export function takenTotals(
  definition: Row,
): readonly { readonly entity: string; readonly total: string }[] {
  return rows(definition, 'rollups').flatMap((rollup) => {
    const entity = String(rollup.entityId);
    const total = String(rollup.fieldId);
    const bound = bindValidationAggregate(definition as never, entity, total);
    return bound &&
      typeof bound !== 'string' &&
      (bound.operator === 'sum' || bound.operator === 'count')
      ? [{ entity, total }]
      : [];
  });
}

/** TOTALS-RULE-1: one limit is set, changed or taken off. No permission,
 * action, field or stored value is written. */
export function applyTakenLimit(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareTakenLimit' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_TAKEN_LIMIT_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (row) => row.entityId === patch.entity,
  );
  if (!entity || entity.lifecycle === 'retired')
    return refuse(`Choose a record type that is in use (${patch.entity}).`);
  const type = String(entity.label);
  const total = takenLabel(authored, patch.total);
  const all =
    authored.formulaRules === undefined ? [] : list(authored, 'formulaRules');
  const now = takenLimitsIn(authored).find(
    (one) => one.entity === patch.entity && one.total === patch.total,
  );
  if (patch.atMost === undefined) {
    if (!now)
      return refuse(`“${total}” of “${type}” has no limit to take off.`);
    const left = all.filter((rule) => rule.ruleId !== now.ruleId);
    if (left.length) authored.formulaRules = left as never;
    else delete authored.formulaRules;
    return null;
  }
  if (
    !rows(authored, 'rollups').some(
      (one) => one.fieldId === patch.total && one.entityId === patch.entity,
    )
  )
    return refuse(
      `“${type}” has no such total (${patch.total}). Add the total of the records that take from it first.`,
    );
  // Bound against the design as it is released, with every default written.
  const design = normalizeApplicationPackage(authored) as unknown as Row;
  const { problem, rule } = takenLimitRule(
    design,
    now?.ruleId ??
      `${namespaceOf(authored)}:rule.custom_taken_${localOf(patch.total).replace(/^custom_/u, '')}`,
    { ...patch, atMost: patch.atMost },
    guardableMachineIds(design as never),
  );
  if (problem) return refuse(problem);
  if (now && now.atMost === patch.atMost && now.message === rule.message)
    return refuse(`“${total}” of “${type}” has this limit already.`);
  if (!now && all.some(({ ruleId }) => ruleId === rule.ruleId))
    return refuse(`Another rule of “${type}” has the name of this limit.`);
  // Every total over one link counts the same number of records.
  const counted = new Set(
    rows(authored, 'rollups').flatMap((one) =>
      one.entityId === patch.entity &&
      (one.fieldId === patch.total || one.fieldId === patch.atMost)
        ? [one.relationId]
        : [],
    ),
  );
  for (const one of rows(authored, 'rollups'))
    if (
      counted.has(one.relationId) &&
      one.maximumLines === DEFAULT_MAXIMUM_LINES
    )
      (one as Json).maximumLines = TAKEN_MAXIMUM_LINES;
  authored.formulaRules = [
    ...all.filter(({ ruleId }) => ruleId !== rule.ruleId),
    rule,
  ] as never;
  return null;
}
