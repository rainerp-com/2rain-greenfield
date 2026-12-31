import type { FormulaValidationRule } from './formula-validation-schema.js';
import { resolveValidationPath } from './formula-validation-path.js';
import { canonicalize } from './canonicalize.js';
import {
  VALIDATION_POSITION_PROFILE,
  type RuleOperand,
  type RulePredicate,
  type ValidationPredicate,
  type ValidationScalar,
} from './formula-validation.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import { BOOKED_TIME_SENTENCES } from './booked-time.js';
import { MADE_TOTAL_SENTENCES } from './made-totals.js';
import { timeTotalInRuleSentence } from './time-totals.js';
import { derivedOperandIds, termReadsToday } from './line-totals.js';
import { workedRefusal } from './worked-rule.js';
import {
  aggregateChildFieldIds,
  aggregateDeclaration,
  aggregateReadQuery,
  aggregateShape,
  aggregateStageField,
  aggregateValueOverNoChildren,
  bindAggregateFilter,
  bindAggregateWindow,
  windowAnchorIds,
  type CompiledAggregateFilter,
  type CompiledAggregateWindow,
} from './filtered-aggregates.js';

export const BUSINESS_DATE_FIELD_ID = 'northstar.runtime:field.business_date';
export const VALIDATION_KERNEL_VERSION = 'northstar.formula-validation/v1';

type Revision = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type Field = Revision['fields'][number];
export type FormulaValidationFieldType =
  | {
      readonly kind:
        'text' | 'boolean' | 'integer' | 'date' | 'address' | 'dateTime';
    }
  | {
      readonly kind: 'decimal';
      readonly precision: number;
      readonly scale: number;
      readonly currency: string | null;
      readonly unit: string | null;
    };

export interface BoundValidationPath {
  readonly relationId: string;
  readonly targetEntityId: string;
  readonly fieldId: string;
  readonly fieldType: FormulaValidationFieldType;
  readonly fieldClassification: 'public' | 'internal';
  readonly readQueryId: string;
  readonly readPermissionId: string;
}

/**
 * G13: an aggregate of the rule's own record (a total) read as an operand,
 * with everything the write path needs to compute it in the write: where its
 * children are, what it computes, its filter and window, and the query whose
 * grant (in the record's company) decides whether it is readable at all.
 */
export interface BoundValidationAggregate {
  readonly fieldId: string;
  readonly valueType: FormulaValidationFieldType;
  readonly childEntityId: string;
  readonly relationId: string;
  readonly source: 'lines' | 'link';
  readonly operator: 'sum' | 'count' | 'min' | 'max';
  readonly aggregandFieldId?: string;
  readonly precision: number;
  readonly scale: number;
  readonly filter?: CompiledAggregateFilter;
  readonly window?: CompiledAggregateWindow;
  readonly readQueryId: string;
  readonly readPermissionId: string;
}

/**
 * X3 A9: evidence present = a published version of a governed `files` field
 * on the guarded record itself (its declared slot, in its company scope).
 * `definition` is the field's compiled file policy (field plus categories),
 * so a version the current policy no longer admits never counts.
 */
export interface BoundFileEvidence {
  readonly fieldId: string;
  readonly definition: {
    readonly fields: readonly unknown[];
    readonly categories: readonly unknown[];
  };
}

/**
 * SIGNED-MOVE-1: the named signature slot of the guarded record is signed: a
 * complete, unvoided signature on a document printed from the record as it is
 * stored now (`north_star_internal.transition_guard_signature`).
 */
export interface BoundSignatureEvidence {
  readonly kind: 'signature';
  readonly fieldId: string;
}

export type BoundGuardEvidence = BoundFileEvidence | BoundSignatureEvidence;

export interface BoundFormulaValidation {
  readonly rule: FormulaValidationRule;
  readonly bindingPosition: 'validation';
  readonly phase: 'transaction';
  readonly purity: 'deterministic';
  readonly target: 'transactionBoundServer';
  readonly resultType: 'threeValuedBoolean';
  readonly positionProfile: typeof VALIDATION_POSITION_PROFILE;
  readonly kernelVersion: typeof VALIDATION_KERNEL_VERSION;
  readonly writeSet: 'changedValues';
  readonly allowedSinks: readonly ['operationRefusal'];
  readonly explanation: 'configuredMessageAndFieldAnchors';
  readonly watchedFields: Readonly<Record<string, FormulaValidationFieldType>>;
  readonly watchedRelationIds?: readonly string[];
  /** FACTS-OF-DATES-1: links of the record asked only whether they are filled
   * in; read from the record itself, so no read of the linked type is asked. */
  readonly linkRelationIds?: readonly string[];
  /** FACTS-OF-DATES-1: links whose record's stage a save check reads. */
  readonly linkedStageRelationIds?: readonly string[];
  readonly paths?: readonly BoundValidationPath[];
  /** G13: the totals of the record the rule reads (never watched). */
  readonly aggregates?: readonly BoundValidationAggregate[];
  readonly contextDependencies: readonly string[];
  /**
   * X3 A1: a transition guard admits only TRUE; unknown (an absent operand)
   * refuses. Create and update rules carry no policy and keep three-valued
   * acceptance. Readers below the transition-guard rung ignore the key, so
   * the operation floor rises with it (A11).
   */
  readonly resultPolicy?: 'trueOnly';
  /** X3 A9: governed file or signature evidence the guard reads, by field. */
  readonly evidence?: readonly BoundGuardEvidence[];
  /**
   * TOTALS-RULE-1: a limit on what other records take from this one, with the
   * company's names of the total and of what it may not go above. No writer
   * asks it as a rule of the record; `taken-limits.ts` asks it of both sides.
   */
  readonly taken?: { readonly total: string; readonly limit: string };
}

/** TOTALS-RULE-1: the two sides of a limit: this total, at most that. */
export function takenLimitSides(
  rule: Pick<FormulaValidationRule, 'taken' | 'predicate'>,
): { readonly total: string; readonly limit: string } | null {
  const { predicate, taken } = rule;
  return taken &&
    predicate.kind === 'comparison' &&
    predicate.operator === 'lessThanOrEqual' &&
    predicate.left.kind === 'field' &&
    predicate.left.select === 'value' &&
    predicate.right.kind === 'field' &&
    predicate.right.select === 'value' &&
    predicate.left.fieldId !== predicate.right.fieldId &&
    predicate.right.fieldId !== BUSINESS_DATE_FIELD_ID
    ? { total: predicate.left.fieldId, limit: predicate.right.fieldId }
    : null;
}

export type FormulaValidationBinding =
  | { readonly status: 'bound'; readonly binding: BoundFormulaValidation }
  | { readonly status: 'refused'; readonly message: string };

export function retypedFormulaRule(
  source: VersionedNormalizedApplicationPackage,
  target: VersionedNormalizedApplicationPackage,
  inheritedFrom?: VersionedNormalizedApplicationPackage,
): string | null {
  if (source.languageVersion !== 'v6' || !source.formulaRules) return null;
  if (target.languageVersion !== 'v6')
    return source.formulaRules[0]?.ruleId ?? null;
  for (const rule of source.formulaRules) {
    const before = bindLiteralValidation(rule, source);
    const after = target.formulaRules?.find(
      ({ ruleId }) => ruleId === rule.ruleId,
    );
    if (
      before.status !== 'bound' ||
      (!inheritedFrom &&
        (!after || bindLiteralValidation(after, target).status !== 'bound'))
    )
      return rule.ruleId;
    const watched = Object.keys(before.binding.watchedFields).filter(
      (fieldId) =>
        !inheritedFrom ||
        inheritedFrom.fields.some((field) => field.fieldId === fieldId),
    );
    const operationIds = rule.boundOperationIds.filter(
      (operationId) =>
        !inheritedFrom ||
        inheritedFrom.operations.some(
          (operation) => operation.operationId === operationId,
        ),
    );
    const fieldTypes = (revision: Revision) =>
      watched.map((fieldId) => {
        const field = revision.fields.find(
          (candidate) => candidate.fieldId === fieldId,
        );
        return field?.lifecycle === 'active' ? field.fieldType : null;
      });
    const operationTypes = (revision: Revision) =>
      operationIds.map((operationId) => {
        const operation = revision.operations.find(
          (candidate) => candidate.operationId === operationId,
        );
        return operation?.lifecycle === 'active'
          ? { effect: operation.effect, permission: operation.permission }
          : null;
      });
    const paths = before.binding.paths ?? [];
    const inheritedPaths = inheritedFrom
      ? paths.filter(
          ({ fieldId, relationId }) =>
            inheritedFrom.fields.some((field) => field.fieldId === fieldId) &&
            inheritedFrom.relations.some(
              (relation) => relation.relationId === relationId,
            ),
        )
      : paths;
    const pathTypes = (revision: Revision) =>
      inheritedPaths.map((path) => {
        const resolved = resolveValidationPath(
          {
            kind: 'path',
            schemaVersion: rule.schemaVersion,
            relationIds: [path.relationId],
            fieldId: path.fieldId,
          },
          rule.targetId,
          revision,
        );
        return resolved
          ? {
              fieldType: resolved.field.fieldType,
              classification: resolved.field.classification,
              relation: {
                cardinality: resolved.relation.cardinality,
                required: resolved.relation.required,
                ownership: resolved.relation.ownership,
                archiveBehavior: resolved.relation.archiveBehavior,
                targetEntityId: resolved.relation.targetEntity.targetId,
              },
              readQueryId: resolved.reader.queryId,
              readPermission: resolved.reader.permission,
              legalEntityScope: resolved.reader.legalEntityScope ?? null,
              filter: resolved.reader.filter,
            }
          : null;
      });
    if (
      canonicalize(fieldTypes(source)) !== canonicalize(fieldTypes(target)) ||
      canonicalize(operationTypes(source)) !==
        canonicalize(operationTypes(target)) ||
      canonicalize(pathTypes(source)) !== canonicalize(pathTypes(target))
    )
      return rule.ruleId;
  }
  return null;
}

/**
 * What a revision's logical field declarations say about one exact decimal
 * (CUSTOMIZE-6): a tenant decimal, or money in one fixed currency, or money
 * whose currency each record stores. Absent for any other field, so a
 * revision without declarations reads exactly as before.
 */
export type LogicalDecimal =
  | { readonly logicalType: 'decimal' }
  | { readonly logicalType: 'money'; readonly currency: string | null };
export interface LogicalTypeRevision {
  readonly logicalFields?: readonly unknown[] | undefined;
  readonly entities: readonly unknown[];
}
const logicalDecimalsByRevision = new WeakMap<
  object,
  ReadonlyMap<string, LogicalDecimal>
>();
export function logicalDecimals(
  revision: LogicalTypeRevision | undefined,
): ReadonlyMap<string, LogicalDecimal> {
  if (!revision?.logicalFields) return new Map();
  const known = logicalDecimalsByRevision.get(revision);
  if (known) return known;
  const amounts = new Map<string, string | null>();
  for (const entity of revision.entities as {
    reportSource?: {
      amounts?: readonly {
        fieldId: string;
        currency: { kind: string; currencyCode?: string };
      }[];
    };
  }[])
    for (const amount of entity.reportSource?.amounts ?? [])
      amounts.set(
        amount.fieldId,
        amount.currency.kind === 'fixed'
          ? (amount.currency.currencyCode ?? null)
          : null,
      );
  const out = new Map<string, LogicalDecimal>();
  for (const declaration of revision.logicalFields as {
    fieldId: string;
    logicalType: string;
  }[]) {
    if (declaration.logicalType === 'decimal')
      out.set(declaration.fieldId, { logicalType: 'decimal' });
    else if (declaration.logicalType === 'money')
      out.set(declaration.fieldId, {
        logicalType: 'money',
        currency: amounts.get(declaration.fieldId) ?? null,
      });
  }
  logicalDecimalsByRevision.set(revision, out);
  return out;
}

export function formulaFieldType(
  field: Pick<Field, 'fieldType'> & { readonly fieldId?: string },
  revision?: LogicalTypeRevision,
): FormulaValidationFieldType | null {
  const type = field.fieldType;
  // A tenant money field compares in its one fixed currency; one whose
  // currency each record stores has no single currency to compare in.
  const logical =
    type.kind === 'exactDecimalFieldType' && field.fieldId !== undefined
      ? logicalDecimals(revision).get(field.fieldId)
      : undefined;
  if (logical?.logicalType === 'money') {
    if (logical.currency === null || type.kind !== 'exactDecimalFieldType')
      return null;
    return {
      kind: 'decimal',
      precision: type.precision,
      scale: type.scale,
      currency: logical.currency,
      unit: null,
    };
  }
  switch (type.kind) {
    case 'addressFieldType':
      return { kind: 'address' };
    case 'textFieldType':
      return { kind: 'text' };
    case 'booleanFieldType':
      return { kind: 'boolean' };
    case 'integerFieldType':
      return { kind: 'integer' };
    case 'dateFieldType':
      return { kind: 'date' };
    case 'exactDecimalFieldType':
    case 'quantityFieldType':
    case 'moneyFieldType':
      return {
        kind: 'decimal',
        precision: type.precision,
        scale: type.scale,
        currency: type.kind === 'moneyFieldType' ? type.currencyCode : null,
        unit: type.kind === 'quantityFieldType' ? type.baseUnit.targetId : null,
      };
    default:
      return null;
  }
}

const ORDERED_OPERATORS = new Set([
  'lessThan',
  'lessThanOrEqual',
  'greaterThan',
  'greaterThanOrEqual',
]);

/**
 * A comparison of a stored-currency money field's value against a decimal
 * literal zero with an ordered operator (ADR-0094, amendment 10); `null` for
 * anything else. The bound type carries no currency: zero is zero in every
 * currency, and that is the only bound admitted.
 */
function storedMoneyZeroComparison(
  predicate: Extract<RulePredicate, { kind: 'comparison' }>,
  fields: ReadonlyMap<string, Field>,
  revision: LogicalTypeRevision,
): { fieldId: string; type: FormulaValidationFieldType } | null {
  const { left, right } = predicate;
  if (
    !ORDERED_OPERATORS.has(predicate.operator) ||
    left.kind !== 'field' ||
    left.select !== 'value' ||
    right.kind !== 'literal' ||
    right.scalar.kind !== 'decimal' ||
    right.scalar.value !== '0' ||
    right.scalar.currency !== null ||
    right.scalar.unit !== null
  )
    return null;
  const field = fields.get(left.fieldId);
  const logical = field && logicalDecimals(revision).get(field.fieldId);
  if (
    !field ||
    field.fieldType.kind !== 'exactDecimalFieldType' ||
    logical?.logicalType !== 'money' ||
    logical.currency !== null
  )
    return null;
  return {
    fieldId: field.fieldId,
    type: {
      kind: 'decimal',
      precision: field.fieldType.precision,
      scale: field.fieldType.scale,
      currency: null,
      unit: null,
    },
  };
}

/**
 * True when a revision's validations compare stored-currency money against
 * zero: an older operation reader would refuse the rule's shape, so the
 * operation floor rises (ADR-0094), even with no derived value declared.
 */
export function zeroComparesStoredMoney(
  revision: VersionedNormalizedApplicationPackage,
): boolean {
  if (revision.languageVersion !== 'v6' || !revision.formulaRules) return false;
  const fields = new Map<string, Field>(
    (revision as Revision).fields.map((field) => [field.fieldId, field]),
  );
  const visit = (predicate: RulePredicate): boolean => {
    switch (predicate.kind) {
      case 'all':
      case 'any':
        return predicate.terms.some(visit);
      case 'not':
        return visit(predicate.term);
      case 'required':
        return false;
      case 'comparison':
        return (
          storedMoneyZeroComparison(predicate, fields, revision as Revision) !==
          null
        );
    }
  };
  return revision.formulaRules.some((rule) => visit(rule.predicate));
}

/**
 * X7: a revision's validations compare two logical date-times. An older
 * reader reads them as text and refuses every ordered comparison, so the
 * operation floor rises to the date-maths reader.
 */
export function comparesDateTimes(
  revision: VersionedNormalizedApplicationPackage,
): boolean {
  if (revision.languageVersion !== 'v6' || !revision.formulaRules) return false;
  const dateTimes = new Set(
    (
      (revision as { dateTimeFields?: readonly { fieldId: string }[] })
        .dateTimeFields ?? []
    ).map(({ fieldId }) => fieldId),
  );
  if (!dateTimes.size) return false;
  const visit = (predicate: RulePredicate): boolean => {
    switch (predicate.kind) {
      case 'all':
      case 'any':
        return predicate.terms.some(visit);
      case 'not':
        return visit(predicate.term);
      case 'required':
        return false;
      case 'comparison':
        return (
          predicate.left.kind === 'field' &&
          dateTimes.has(predicate.left.fieldId)
        );
    }
  };
  return revision.formulaRules.some((rule) => visit(rule.predicate));
}

/** The stage field Customize gives a lifecycle: no form and no create writes
 * it, only an action. */
export const isDerivedStateField = (fieldId: string): boolean =>
  fieldId.includes(':derived_state_field.');

/** FACTS-OF-DATES-1: a lower runtime cannot read a link's own answer, a choice
 * or a stage in a save check, so a release that asks one takes this rung.
 * Provisional: renumbered at merge. */
export const LINK_CONDITION_OPERATION_READER = 264;

/** TOTALS-RULE-1: a lower runtime would ask a limit on what is taken of its own
 * record alone, never of the records that take. Provisional. */
export const TAKEN_LIMIT_OPERATION_READER = 292;
export const declaresTakenLimits = (revision: unknown): boolean => {
  const rules = (revision as { formulaRules?: unknown } | null)?.formulaRules;
  return (
    Array.isArray(rules) &&
    rules.some((rule: { taken?: unknown }) => rule.taken === true)
  );
};

export function declaresLinkConditions(revision: unknown): boolean {
  const { formulaRules, documentGenerations, logicBlocks } = (revision ??
    {}) as Readonly<Record<string, unknown>>;
  const list = (value: unknown) =>
    Array.isArray(value) ? (value as Readonly<Record<string, unknown>>[]) : [];
  const ids = new Set(
    list((revision as { fields?: unknown } | null)?.fields)
      .filter(
        ({ fieldType }) =>
          (fieldType as { kind?: unknown } | undefined)?.kind ===
          'enumFieldType',
      )
      .map(({ fieldId }) => fieldId),
  );
  const asks = (term: RulePredicate, guard: boolean): boolean => {
    switch (term.kind) {
      case 'required':
        return (
          term.operand.kind === 'link' ||
          (term.operand.kind === 'field' && ids.has(term.operand.fieldId))
        );
      case 'comparison':
        return (
          (!guard && term.left.kind === 'path') ||
          (term.left.kind === 'field' &&
            ids.has(term.left.fieldId) &&
            !isDerivedStateField(term.left.fieldId))
        );
      case 'not':
        return asks(term.term, guard);
      case 'all':
      case 'any':
        return term.terms.some((one) => asks(one, guard));
    }
  };
  return (
    list(formulaRules).some((rule) =>
      asks(
        rule.predicate as RulePredicate,
        isTransitionGuard(
          rule as unknown as FormulaValidationRule,
          revision as Pick<Revision, 'operations'>,
        ),
      ),
    ) ||
    list(documentGenerations).some((one) => one.gateWhen !== undefined) ||
    list(logicBlocks).some((block) =>
      list(block.uses).some((use) =>
        list(use.inputs).some((input) => input.link !== undefined),
      ),
    )
  );
}

function sameType(
  left: FormulaValidationFieldType,
  right: ValidationScalar | FormulaValidationFieldType,
): boolean {
  return (
    left.kind === right.kind &&
    (left.kind !== 'decimal' ||
      (right.kind === 'decimal' &&
        left.currency === right.currency &&
        left.unit === right.unit))
  );
}

type AggregateRevision = Pick<
  Revision,
  'entities' | 'fields' | 'operations' | 'permissions' | 'relations' | 'queries'
>;

/**
 * G13: a field operand that names a total of the rule's own record, bound
 * for a validation; `null` when the ID names no total, a message when the
 * total cannot be read by a rule. A rule reads a total computed in the
 * write, so its window runs between REQUIRED dates of the record (a
 * date-time window is read only on a page), and a total whose amounts store
 * their currency per record has no single currency to compare in.
 */
export function bindValidationAggregate(
  revision: AggregateRevision,
  entityId: string,
  fieldId: string,
): BoundValidationAggregate | string | null {
  const declaration = aggregateDeclaration(
    revision as Revision,
    entityId,
    fieldId,
  );
  if (!declaration) return null;
  // TIME-TOTALS-1: a clock-out writes no record row and takes no record
  // lock, so a rule could pass on hours about to change.
  if (declaration.source?.kind === 'timeEntries')
    return timeTotalInRuleSentence(declaration.label);
  if (declaration.source?.kind === 'booking')
    return BOOKED_TIME_SENTENCES.inRule(declaration.label);
  if (declaration.source?.kind === 'made')
    return MADE_TOTAL_SENTENCES.inRule(declaration.label);
  const relationId = declaration.relationId;
  const shape = aggregateShape(revision, declaration);
  if ('status' in shape) return shape.message;
  if (relationId === undefined) return null;
  const fieldsOf = (owner: string) =>
    new Map<string, Field>(
      revision.fields
        .filter(
          (field) =>
            field.entity.targetId === owner &&
            field.lifecycle === 'active' &&
            (field.classification === 'public' ||
              field.classification === 'internal'),
        )
        .map((field) => [field.fieldId, field]),
    );
  const childFields = fieldsOf(shape.childEntityId);
  const dateTimeIds = new Set(
    (
      (revision as { dateTimeFields?: readonly { fieldId: string }[] })
        .dateTimeFields ?? []
    ).map((entry) => entry.fieldId),
  );
  let valueType: FormulaValidationFieldType;
  let precision: number;
  let scale = 0;
  // ROLLUPS-S1: a write of a grandchild locks its own parent, not this
  // record, so a rule here could read a total about to change.
  if (
    declaration.aggregandFieldId !== undefined &&
    aggregateDeclaration(
      revision as Revision,
      shape.childEntityId,
      declaration.aggregandFieldId,
    )
  )
    return 'A rule cannot read a total of totals yet: compare it on the page instead.';
  if (shape.operator === 'count') {
    valueType = { kind: 'integer' };
    precision = String(declaration.maximumLines).length;
  } else {
    const aggregand =
      declaration.aggregandFieldId === undefined
        ? undefined
        : childFields.get(declaration.aggregandFieldId);
    const type = aggregand && formulaFieldType(aggregand, revision as Revision);
    if (!type || type.kind !== 'decimal')
      return 'A rule reads a total of numbers or money in one currency.';
    precision = Math.min(
      38,
      shape.operator === 'sum'
        ? type.precision + String(declaration.maximumLines).length
        : type.precision,
    );
    scale = type.scale;
    valueType = { ...type, precision };
  }
  let filter: CompiledAggregateFilter | undefined;
  if (declaration.filter) {
    const bound = bindAggregateFilter(
      declaration.filter,
      childFields,
      dateTimeIds,
      (field) => formulaFieldType(field, revision as Revision),
      // TOTALS-RULE-1: a total that counts by stage is read by a rule too; a
      // move of a counted record holds this record as its save does.
      'stateMachines' in revision
        ? aggregateStageField(
            revision as Revision,
            shape.childEntityId,
            declaration.label,
          )
        : undefined,
    );
    if (bound.status === 'refused') return bound.message;
    filter = bound.filter;
  }
  let window: CompiledAggregateWindow | undefined;
  if (declaration.window) {
    const recordFields = fieldsOf(entityId);
    const bound = bindAggregateWindow(
      declaration.window,
      childFields,
      recordFields,
      dateTimeIds,
    );
    if (bound.status === 'refused') return bound.message;
    window = bound.window;
    if (
      window.valueType !== 'date' ||
      [window.from, window.to].some(
        (end) =>
          end !== undefined &&
          recordFields.get(end.fieldId)?.presence !== 'required',
      )
    )
      return 'A rule reads a total whose window runs between required dates of this record.';
  }
  const reader = aggregateReadQuery(
    revision,
    shape.childEntityId,
    aggregateChildFieldIds(declaration),
  );
  if ('status' in reader) return reader.message;
  return Object.freeze({
    fieldId,
    valueType,
    childEntityId: shape.childEntityId,
    relationId,
    source: shape.source,
    operator: shape.operator,
    ...(declaration.aggregandFieldId !== undefined && shape.operator !== 'count'
      ? { aggregandFieldId: declaration.aggregandFieldId }
      : {}),
    precision,
    scale,
    ...(filter ? { filter } : {}),
    ...(window ? { window } : {}),
    readQueryId: reader.queryId,
    readPermissionId: reader.permission.targetId,
  });
}

/** The value a bound aggregate takes over no children, as a scalar. */
export function aggregateScalarOverNoChildren(
  aggregate: BoundValidationAggregate,
): ValidationScalar | null {
  if (aggregateValueOverNoChildren(aggregate.operator) === 'absent')
    return null;
  return aggregate.valueType.kind === 'decimal'
    ? { ...aggregate.valueType, value: '0' }
    : { kind: 'integer', value: '0' };
}

/**
 * G13: a revision's validations read a total. An older operation reader
 * would read the total's ID as an unwatched field and refuse every write as
 * unreadable, so the operation floor rises to the aggregate reader.
 */
export function validatesAggregates(
  revision: VersionedNormalizedApplicationPackage,
): boolean {
  if (revision.languageVersion !== 'v6' || !revision.formulaRules) return false;
  const v6 = revision as Revision;
  const visit = (predicate: RulePredicate, targetId: string): boolean => {
    switch (predicate.kind) {
      case 'all':
      case 'any':
        return predicate.terms.some((term) => visit(term, targetId));
      case 'not':
        return visit(predicate.term, targetId);
      case 'required':
        return (
          predicate.operand.kind === 'field' &&
          aggregateDeclaration(v6, targetId, predicate.operand.fieldId) !==
            undefined
        );
      case 'comparison':
        return [predicate.left, predicate.right].some(
          (operand) =>
            (operand.kind === 'field' &&
              aggregateDeclaration(v6, targetId, operand.fieldId) !==
                undefined) ||
            (operand.kind === 'worked' &&
              [...derivedOperandIds(operand.expression)].some(
                (id) => aggregateDeclaration(v6, targetId, id) !== undefined,
              )),
        );
    }
  };
  return revision.formulaRules.some((rule) =>
    visit(rule.predicate, rule.targetId),
  );
}

/**
 * X3 A11: operation catalog reader 17 decides transition guards (TRUE-only,
 * on the stored row, with governed file evidence). An older reader parses
 * the binding and never evaluates it on a move (a silent pass), so a release
 * with any guard requires it. It tops the operation ladder and claims every
 * reader below. Numbered on the branch; renumbered at merge (17 if X12 lands
 * first).
 */
export const TRANSITION_GUARD_OPERATION_READER = 17;

/** X3 A11: whether a normalized definition binds any transition guard. */
export function hasTransitionGuards(definition: unknown): boolean {
  if (
    typeof definition !== 'object' ||
    definition === null ||
    (definition as { languageVersion?: unknown }).languageVersion !== 'v6'
  )
    return false;
  const { formulaRules, operations } = definition as {
    formulaRules?: unknown;
    operations?: unknown;
  };
  if (!Array.isArray(formulaRules) || !Array.isArray(operations)) return false;
  return formulaRules.some(
    (rule: { boundOperationIds?: unknown }) =>
      Array.isArray(rule?.boundOperationIds) &&
      isTransitionGuard(
        { boundOperationIds: rule.boundOperationIds as string[] },
        { operations } as Pick<Revision, 'operations'>,
      ),
  );
}

/**
 * SIGNED-MOVE-1: a runtime below this rung would refuse every move that waits
 * for a signature as malformed, or read no evidence for it; a release with
 * one is refused below it instead.
 */
export const SIGNED_MOVE_OPERATION_READER = 146;

/** The field a rule asks to be signed, when its whole predicate is that. */
export function requiredFieldOfRule(rule: unknown): string | null {
  const predicate = (rule as { predicate?: unknown } | undefined)?.predicate as
    | {
        kind?: unknown;
        operand?: { kind?: unknown; select?: unknown; fieldId?: unknown };
      }
    | undefined;
  return predicate?.kind === 'required' &&
    predicate.operand?.kind === 'field' &&
    predicate.operand.select === 'value' &&
    typeof predicate.operand.fieldId === 'string'
    ? predicate.operand.fieldId
    : null;
}

/** The guards of a definition that wait for a signature slot. */
export function signedMoveGuards(definition: unknown): readonly {
  readonly ruleId: string;
  readonly targetId: string;
  readonly fieldId: string;
  readonly boundOperationIds: readonly string[];
}[] {
  if (!hasTransitionGuards(definition)) return [];
  const { documentFields, formulaRules, operations } = definition as {
    documentFields?: unknown;
    formulaRules: readonly FormulaValidationRule[];
    operations: Revision['operations'];
  };
  if (!Array.isArray(documentFields)) return [];
  const slots = new Set(
    (documentFields as { type?: unknown; fieldId?: unknown }[])
      .filter(({ type }) => type === 'signature')
      .map(({ fieldId }) => fieldId),
  );
  return formulaRules.flatMap((rule) => {
    const fieldId = requiredFieldOfRule(rule);
    return fieldId !== null &&
      slots.has(fieldId) &&
      isTransitionGuard(rule, { operations })
      ? [
          {
            ruleId: rule.ruleId,
            targetId: rule.targetId,
            fieldId,
            boundOperationIds: rule.boundOperationIds,
          },
        ]
      : [];
  });
}

/** Whether a definition has a move that waits for a signature. */
export function declaresSignedMove(definition: unknown): boolean {
  return signedMoveGuards(definition).length > 0;
}

/** The active (not retired) state machines of one record type. */
function activeMachines(
  revision: Partial<Pick<Revision, 'stateMachines'>>,
  entityId: string,
) {
  return (revision.stateMachines ?? []).filter(
    (machine) =>
      machine.lifecycle !== 'retired' && machine.entity.targetId === entityId,
  );
}

/**
 * X3: whether a rule guards lifecycle moves. It does when any operation it
 * binds is a transition; the binder then requires that every one is.
 */
export function isTransitionGuard(
  rule: Pick<FormulaValidationRule, 'boundOperationIds'>,
  revision: Pick<Revision, 'operations'>,
): boolean {
  const ids = new Set(rule.boundOperationIds);
  return revision.operations.some(
    (operation) =>
      ids.has(operation.operationId) &&
      operation.effect.kind === 'transitionStateEffect',
  );
}

export function bindLiteralValidation(
  rule: FormulaValidationRule,
  revision: Pick<
    Revision,
    | 'entities'
    | 'fields'
    | 'operations'
    | 'permissions'
    | 'relations'
    | 'queries'
  > &
    Partial<Pick<Revision, 'stateMachines'>>,
): FormulaValidationBinding {
  if (
    !revision.entities.some(
      (entity) =>
        entity.entityId === rule.targetId && entity.lifecycle === 'active',
    )
  ) {
    return { status: 'refused', message: 'Choose an active record type.' };
  }
  const operationIds = new Set(rule.boundOperationIds);
  if (operationIds.size !== rule.boundOperationIds.length) {
    return {
      status: 'refused',
      message: 'Bind each create or update operation once.',
    };
  }
  // X3: a rule bound to lifecycle moves is a transition guard (`requires`).
  // It binds moves only, never a write as well, so each rule keeps one
  // meaning: a write rule checks a changed candidate, a guard the stored row.
  const guard = isTransitionGuard(rule, revision);
  // A move belongs to the record type whose active machine declares it.
  const guardedEntity = (transitionId: string) =>
    activeMachines(revision, rule.targetId).some((machine) =>
      machine.transitions.some(
        (transition) => transition.transitionId === transitionId,
      ),
    );
  const operations = revision.operations.filter(
    (operation) =>
      operationIds.has(operation.operationId) &&
      operation.lifecycle === 'active' &&
      operation.tier === 'o0' &&
      (operation.effect.kind === 'transitionStateEffect'
        ? guard && guardedEntity(operation.effect.transition.targetId)
        : !guard &&
          (operation.effect.kind === 'createRecordEffect' ||
            operation.effect.kind === 'updateRecordEffect') &&
          operation.effect.entity.targetId === rule.targetId),
  );
  if (operations.length !== operationIds.size) {
    return {
      status: 'refused',
      message: guard
        ? 'Bind a transition guard to active moves of this record type only.'
        : 'Bind the rule to active create and update operations for this record type.',
    };
  }
  // X3 A3: a guard covers the state it gates, not one button. Every active
  // move into a guarded target state of the same machine (an alias of the
  // same transition, or another edge into that state) must be bound, or one
  // of them would enter the state with zero guards.
  const guardedMachines = new Map<string, Set<string>>();
  if (guard) {
    for (const operation of operations) {
      if (operation.effect.kind !== 'transitionStateEffect') continue;
      const transitionId = operation.effect.transition.targetId;
      const machine = activeMachines(revision, rule.targetId).find(
        (candidate) =>
          candidate.transitions.some(
            (transition) => transition.transitionId === transitionId,
          ),
      )!;
      const states = guardedMachines.get(machine.machineId) ?? new Set();
      states.add(
        machine.transitions.find(
          (transition) => transition.transitionId === transitionId,
        )!.toState.targetId,
      );
      guardedMachines.set(machine.machineId, states);
    }
    for (const machine of activeMachines(revision, rule.targetId)) {
      const states = guardedMachines.get(machine.machineId);
      if (!states) continue;
      const entering = new Set(
        machine.transitions
          .filter(({ toState }) => states.has(toState.targetId))
          .map(({ transitionId }) => transitionId),
      );
      if (
        revision.operations.some(
          (operation) =>
            operation.lifecycle === 'active' &&
            operation.effect.kind === 'transitionStateEffect' &&
            entering.has(operation.effect.transition.targetId) &&
            !operationIds.has(operation.operationId),
        )
      )
        return {
          status: 'refused',
          message:
            'Bind the guard to every action that moves the record into the guarded state.',
        };
    }
  }

  const bound = bindPredicate(rule.predicate, rule.targetId, revision, {
    guard,
    bindAggregate: (fieldId) =>
      bindValidationAggregate(revision, rule.targetId, fieldId),
  });
  if (bound.status === 'refused') return bound;
  const {
    fields,
    dependencies,
    contextDependencies,
    paths,
    aggregates,
    evidence,
    links,
    linkedStages,
    asksLinked,
  } = bound;
  // G13: a rule over totals alone would run on create only (a total is never
  // in a patch), so it also checks a field of the record it can watch. A guard
  // is decided at every press, so it may be about totals alone.
  const sides = takenLimitSides(rule);
  if (
    rule.taken &&
    (guard ||
      !sides ||
      !aggregates.has(sides.total) ||
      [...aggregates.values()].some(
        ({ operator }) => operator !== 'sum' && operator !== 'count',
      ))
  )
    return {
      status: 'refused',
      message:
        'A limit on what is taken names a total that adds up or counts, and one number or other such total of the same record that it may not go above.',
    };
  if (!guard && !sides && aggregates.size && dependencies.size === 0)
    return {
      status: 'refused',
      message:
        'A rule that reads a total also checks a field of this record, so it runs when that field changes.',
    };
  // X3 A8: a guard may anchor its message on a link it reads through or on
  // the evidence slot it checks, so a path-only guard needs no dummy field.
  const anchors = new Set<string>(dependencies.keys());
  if (guard) {
    for (const path of paths.values()) anchors.add(path.relationId);
    for (const fieldId of evidence.keys()) anchors.add(fieldId);
    for (const fieldId of aggregates.keys()) anchors.add(fieldId);
  }
  // FACTS-OF-DATES-1: an edit changes no link, so a rule about links alone runs
  // where a record is made. Bound to edits only, it would never run.
  if (
    !guard &&
    (links.size || asksLinked) &&
    !dependencies.size &&
    !revision.operations.some(
      ({ operationId, effect }) =>
        rule.boundOperationIds.includes(operationId) &&
        effect.kind === 'createRecordEffect',
    )
  )
    return {
      status: 'refused',
      message:
        'A rule about a link alone is asked when a record is made; an edit changes no link, so it would never be asked.',
    };
  if (sides) anchors.add(sides.limit);
  // FACTS-OF-DATES-1: a rule about a link speaks beside that link.
  for (const relationId of links) anchors.add(relationId);
  if (asksLinked)
    for (const path of paths.values()) anchors.add(path.relationId);
  if (
    new Set(rule.fieldAnchors).size !== rule.fieldAnchors.length ||
    rule.fieldAnchors.some((fieldId) => !anchors.has(fieldId))
  ) {
    return {
      status: 'refused',
      message: 'Anchor the message to a field that the rule checks.',
    };
  }

  // G13 fix round (B1): a total's window runs between dates of this record,
  // so changing either end changes the total: each end is watched, and an
  // update that moves it runs the rule.
  const watched = new Map(dependencies);
  for (const aggregate of aggregates.values())
    for (const end of windowAnchorIds(aggregate.window)) {
      const field = fields.get(end);
      const type = field && formulaFieldType(field, revision);
      if (!type)
        return {
          status: 'refused',
          message:
            'A rule reads a total whose window runs between required dates of this record.',
        };
      watched.set(end, type);
    }

  return {
    status: 'bound',
    binding: {
      rule,
      bindingPosition: 'validation',
      phase: 'transaction',
      purity: 'deterministic',
      target: 'transactionBoundServer',
      resultType: 'threeValuedBoolean',
      positionProfile: VALIDATION_POSITION_PROFILE,
      kernelVersion: VALIDATION_KERNEL_VERSION,
      writeSet: 'changedValues',
      allowedSinks: ['operationRefusal'],
      explanation: 'configuredMessageAndFieldAnchors',
      watchedFields: Object.fromEntries(
        [...watched].sort(([left], [right]) =>
          left < right ? -1 : left > right ? 1 : 0,
        ),
      ),
      contextDependencies: [...contextDependencies].sort(),
      ...(aggregates.size
        ? {
            aggregates: [...aggregates]
              .sort(([left], [right]) =>
                left < right ? -1 : left > right ? 1 : 0,
              )
              .map(([, aggregate]) => aggregate),
          }
        : {}),
      ...(guard ? { resultPolicy: 'trueOnly' as const } : {}),
      ...(sides
        ? {
            taken: {
              total: labelOf(revision, sides.total),
              limit: labelOf(revision, sides.limit),
            },
          }
        : {}),
      ...(evidence.size
        ? {
            evidence: [...evidence.values()].sort((left, right) =>
              left.fieldId < right.fieldId ? -1 : 1,
            ),
          }
        : {}),
      ...(paths.size
        ? {
            paths: [...paths]
              .sort(([left], [right]) =>
                left < right ? -1 : left > right ? 1 : 0,
              )
              .map(([, path]) => path),
          }
        : {}),
      ...(paths.size || links.size
        ? {
            watchedRelationIds: [
              ...new Set([
                ...[...paths.values()].map(({ relationId }) => relationId),
                ...links,
              ]),
            ].sort(),
          }
        : {}),
      ...(links.size ? { linkRelationIds: [...links].sort() } : {}),
      ...(!guard && linkedStages.size
        ? { linkedStageRelationIds: [...linkedStages].sort() }
        : {}),
    },
  };
}

/** The company's own name of a field or of a total. */
const labelOf = (revision: unknown, id: string): string => {
  const { fields, rollups } = revision as {
    readonly fields: readonly { fieldId: string; label: string }[];
    readonly rollups?: readonly { fieldId: string; label: string }[];
  };
  return (
    [...fields, ...(rollups ?? [])].find(({ fieldId }) => fieldId === id)
      ?.label ?? id
  );
};

type PredicateRevision = Pick<
  Revision,
  'entities' | 'fields' | 'relations' | 'queries'
> &
  Partial<Pick<Revision, 'stateMachines'>>;

/** Type a workflow condition with the validation predicate checker. */
export function bindValidationPredicate(
  predicate: ValidationPredicate,
  targetId: string,
  revision: PredicateRevision,
):
  | { readonly status: 'refused'; readonly message: string }
  | {
      readonly status: 'bound';
      readonly dependencies: ReadonlyMap<string, FormulaValidationFieldType>;
      readonly contextDependencies: ReadonlySet<string>;
      readonly paths: ReadonlyMap<string, BoundValidationPath>;
    } {
  return bindPredicate(predicate, targetId, revision);
}

function bindPredicate(
  predicate: RulePredicate,
  targetId: string,
  revision: PredicateRevision,
  validation?: {
    readonly guard: boolean;
    readonly bindAggregate: (
      fieldId: string,
    ) => BoundValidationAggregate | string | null;
  },
) {
  const guard = validation?.guard ?? false;
  const fields = new Map<string, Field>(
    revision.fields
      .filter(
        (field) =>
          field.entity.targetId === targetId &&
          field.lifecycle === 'active' &&
          (field.classification === 'public' ||
            field.classification === 'internal'),
      )
      .map((field) => [field.fieldId, field]),
  );
  // ADR-0087: a logical dateTime admits presence on its whole value only.
  const dateTimeFieldIds = new Set(
    (
      (revision as { dateTimeFields?: readonly { fieldId: string }[] })
        .dateTimeFields ?? []
    ).map((declaration) => declaration.fieldId),
  );
  const dependencies = new Map<string, FormulaValidationFieldType>();
  const contextDependencies = new Set<string>();
  const paths = new Map<string, BoundValidationPath>();
  const aggregates = new Map<string, BoundValidationAggregate>();
  let aggregateRefusal: string | null = null;
  const links = new Set<string>();
  const linkedStages = new Set<string>();
  let asksLinked = false;
  /** FACTS-OF-DATES-1: a single stored link of this record type. */
  const linkRefusal = (relationId: string): string | null => {
    const relation = revision.relations.find(
      (entry) =>
        entry.relationId === relationId &&
        entry.lifecycle === 'active' &&
        entry.cardinality === 'manyToOne' &&
        entry.sourceEntity.targetId === targetId,
    );
    if (!relation) return 'Choose a link of this record type.';
    if (!validation)
      return 'Whether a link is filled in is asked when a record is saved, before an action, by a button and by a company rule, not here.';
    if (relation.required)
      return 'This link must always be filled in, so asking whether it is changes nothing. Leave it out of the rule.';
    links.add(relationId);
    return null;
  };
  /** FACTS-OF-DATES-1: a choice of the record against one of its options.
   * Undefined when it is no such comparison. */
  const choiceRefusal = (
    predicate: Extract<RulePredicate, { kind: 'comparison' }>,
  ): string | null | undefined => {
    const { left, right } = predicate;
    if (!validation || left.kind !== 'field' || left.select !== 'value')
      return undefined;
    const field = fields.get(left.fieldId);
    if (field?.fieldType.kind !== 'enumFieldType') return undefined;
    // A stage is an enum of its own, asked as one (`guardSide`).
    if (stateIds(left.fieldId, targetId)) return undefined;
    if (predicate.operator !== 'equal' && predicate.operator !== 'notEqual')
      return 'A choice is one of its options, or it is not.';
    if (
      right.kind !== 'literal' ||
      right.scalar.kind !== 'text' ||
      !field.fieldType.options.some(
        ({ optionId }) =>
          right.scalar.kind === 'text' && optionId === right.scalar.value,
      )
    )
      return 'Compare a choice with one of its own options.';
    dependencies.set(left.fieldId, { kind: 'text' });
    return null;
  };
  const fieldType = (
    operand: RuleOperand,
  ): FormulaValidationFieldType | null => {
    if (operand.kind !== 'field') return null;
    // G13: a total of this record, computed in the write; never watched.
    const aggregate = fields.has(operand.fieldId)
      ? null
      : validation?.bindAggregate(operand.fieldId);
    if (typeof aggregate === 'string') {
      aggregateRefusal ??= aggregate;
      return null;
    }
    if (aggregate) {
      if (operand.select !== 'value') return null;
      aggregates.set(aggregate.fieldId, aggregate);
      return aggregate.valueType;
    }
    const field = fields.get(operand.fieldId);
    const type =
      field &&
      (dateTimeFieldIds.has(field.fieldId)
        ? ({ kind: 'dateTime' } as const)
        : formulaFieldType(field, revision));
    if (!type || (operand.select === 'textLength' && type.kind !== 'text'))
      return null;
    dependencies.set(operand.fieldId, type);
    return operand.select === 'textLength' ? { kind: 'integer' } : type;
  };

  const registerPath = (
    {
      field,
      reader,
      relation,
    }: NonNullable<ReturnType<typeof resolveValidationPath>>,
    type: FormulaValidationFieldType,
  ) => {
    paths.set(`${relation.relationId}/${field.fieldId}`, {
      relationId: relation.relationId,
      targetEntityId: relation.targetEntity.targetId,
      fieldId: field.fieldId,
      fieldType: type,
      fieldClassification:
        field.classification === 'public' ? 'public' : 'internal',
      readQueryId: reader.queryId,
      readPermissionId: reader.permission.targetId,
    });
  };
  // X3 A9: the governed files fields declared on this record type.
  const documents = revision as {
    readonly documentFields?: readonly {
      readonly type?: string;
      readonly lifecycle?: string;
      readonly entityId: string;
      readonly fieldId: string;
      readonly allowedCategoryIds?: readonly string[];
    }[];
    readonly documentCategories?: readonly {
      readonly entityId: string;
      readonly fieldId: string;
    }[];
  };
  const evidenceFields = new Map<string, BoundGuardEvidence>(
    (documents.documentFields ?? [])
      // A signature slot is never file evidence (X14).
      .filter(({ entityId, type }) => entityId === targetId && type === 'files')
      .map((field) => [
        field.fieldId,
        {
          fieldId: field.fieldId,
          definition: {
            fields: [field],
            categories: (documents.documentCategories ?? []).filter(
              (category) =>
                category.entityId === targetId &&
                category.fieldId === field.fieldId,
            ),
          },
        },
      ]),
  );
  // SIGNED-MOVE-1: an active signature slot of this record type is evidence
  // of its own kind, for a move guard only (`check` reads it under `guard`).
  for (const {
    entityId,
    fieldId,
    lifecycle,
    type,
  } of documents.documentFields ?? [])
    if (
      entityId === targetId &&
      type === 'signature' &&
      lifecycle !== 'retired'
    )
      evidenceFields.set(fieldId, { kind: 'signature', fieldId });
  const evidence = new Map<string, BoundGuardEvidence>();
  // X3 A8: a lifecycle state is an enum of declared state IDs. In a guard it
  // compares (equal / not equal) with one of its own machine's state IDs.
  const stateIds = (
    fieldId: string,
    entityId: string,
  ): ReadonlySet<string> | null => {
    const machine = activeMachines(revision, entityId).find(
      (candidate) => candidate.stateField?.fieldId === fieldId,
    );
    return machine
      ? new Set(machine.states.map(({ stateId }) => stateId))
      : null;
  };
  interface GuardSide {
    readonly type: FormulaValidationFieldType | ValidationScalar;
    readonly literal?: ValidationScalar;
    readonly states?: ReadonlySet<string>;
    readonly businessDate?: true;
  }
  const guardSide = (operand: RuleOperand): GuardSide | null => {
    if (operand.kind === 'literal')
      return { type: operand.scalar, literal: operand.scalar };
    if (operand.kind === 'link' || operand.kind === 'worked') return null;
    if (operand.kind === 'field') {
      if (operand.fieldId === BUSINESS_DATE_FIELD_ID)
        return operand.select === 'value'
          ? { type: { kind: 'date' }, businessDate: true }
          : null;
      const states = stateIds(operand.fieldId, targetId);
      if (states) {
        if (operand.select !== 'value') return null;
        dependencies.set(operand.fieldId, { kind: 'text' });
        return { type: { kind: 'text' }, states };
      }
      const type = fieldType(operand);
      return type ? { type } : null;
    }
    const resolved = resolveValidationPath(operand, targetId, revision);
    if (!resolved) return null;
    const states = stateIds(
      resolved.field.fieldId,
      resolved.relation.targetEntity.targetId,
    );
    const type: FormulaValidationFieldType | null = states
      ? { kind: 'text' }
      : formulaFieldType(resolved.field, revision);
    if (!type) return null;
    registerPath(resolved, type);
    return states ? { type, states } : { type };
  };
  // X3 A8: a guard compares typed operands on EITHER side: an own field, a
  // field read through one declared link (G16's resolver), a state, a
  // literal or the business date; at least one side is read from a record.
  const guardComparison = (
    predicate: Extract<RulePredicate, { kind: 'comparison' }>,
  ): string | null => {
    const left = guardSide(predicate.left);
    const right = guardSide(predicate.right);
    if (!left || !right || (left.literal && right.literal))
      return 'Compare a supported field of this record or of one linked record with a typed value.';
    if (left.states || right.states) {
      const [state, other] = left.states ? [left, right] : [right, left];
      if (predicate.operator !== 'equal' && predicate.operator !== 'notEqual')
        return 'A state is equal or not equal to one of its states.';
      if (other.states)
        return canonicalize([...other.states].sort()) ===
          canonicalize([...state.states!].sort())
          ? null
          : 'Compare a state with a state of the same lifecycle.';
      return other.literal?.kind === 'text' &&
        state.states!.has(other.literal.value)
        ? null
        : 'Compare a state with one of its declared states.';
    }
    if (left.businessDate || right.businessDate) {
      const other = left.businessDate ? right : left;
      if (other.type.kind !== 'date' || other.businessDate)
        return 'Use a calendar date field with the business date.';
      contextDependencies.add(BUSINESS_DATE_FIELD_ID);
      return null;
    }
    const kind = left.type.kind;
    if (kind === 'address' || kind === 'dateTime')
      return 'Compare a supported field of this record or of one linked record with a typed value.';
    if (
      predicate.operator !== 'equal' &&
      predicate.operator !== 'notEqual' &&
      (kind === 'text' || kind === 'boolean')
    )
      return 'Use a number, calendar date or text length for an ordered comparison.';
    if (!sameType(left.type as FormulaValidationFieldType, right.type))
      return 'Compare values with the same type, currency and unit.';
    for (const [side, literal] of [
      [predicate.left, right.literal],
      [predicate.right, left.literal],
    ] as const)
      if (
        side.kind === 'field' &&
        side.select === 'textLength' &&
        literal?.kind === 'integer' &&
        literal.value.startsWith('-')
      )
        return 'Use a nonnegative text length.';
    return null;
  };

  /** FORMULAS-1: a formula that has to answer yes. */
  const workedCheck = (
    predicate: Extract<RulePredicate, { kind: 'comparison' }>,
  ): string | null | undefined => {
    const { left, right } = predicate;
    if (left.kind !== 'worked' && right.kind !== 'worked') return undefined;
    if (!validation)
      return 'A formula is asked by a rule on saving or on an action; elsewhere ask a yes/no field that a formula fills.';
    if (
      left.kind !== 'worked' ||
      predicate.operator !== 'equal' ||
      right.kind !== 'literal' ||
      right.scalar.kind !== 'boolean' ||
      !right.scalar.value
    )
      return 'A rule holds where its formula answers yes.';
    if (termReadsToday(left.expression))
      contextDependencies.add(BUSINESS_DATE_FIELD_ID);
    return workedRefusal(left.expression, (operand) => {
      if (operand.kind === 'field') {
        const field = fields.get(operand.fieldId);
        if (field?.fieldType.kind === 'enumFieldType') {
          dependencies.set(operand.fieldId, { kind: 'text' });
          return {
            type: { kind: 'text' },
            options: field.fieldType.options.map(({ optionId }) => optionId),
          };
        }
        const type = fieldType(operand);
        return type && { type, options: null };
      }
      if (operand.kind !== 'path') return null;
      const resolved = resolveValidationPath(operand, targetId, revision);
      const type = resolved && formulaFieldType(resolved.field, revision);
      if (!resolved || !type) return null;
      registerPath(resolved, type);
      return { type, options: null };
    });
  };
  const check = (predicate: RulePredicate): string | null => {
    switch (predicate.kind) {
      case 'required':
        // X3 A9: in a guard, `required` on a governed files field is
        // "evidence present": a published version in this record's slot.
        if (
          guard &&
          predicate.operand.kind === 'field' &&
          predicate.operand.select === 'value' &&
          evidenceFields.has(predicate.operand.fieldId)
        ) {
          evidence.set(
            predicate.operand.fieldId,
            evidenceFields.get(predicate.operand.fieldId)!,
          );
          return null;
        }
        if (predicate.operand.kind === 'link')
          return linkRefusal(predicate.operand.relationId);
        if (
          validation &&
          predicate.operand.kind === 'field' &&
          predicate.operand.select === 'value' &&
          fields.get(predicate.operand.fieldId)?.fieldType.kind ===
            'enumFieldType'
        ) {
          dependencies.set(predicate.operand.fieldId, { kind: 'text' });
          return null;
        }
        return predicate.operand.kind === 'field' &&
          predicate.operand.select === 'value' &&
          fieldType(predicate.operand)
          ? null
          : 'A required rule must name a supported field on this record.';
      case 'not':
        return check(predicate.term);
      case 'all':
      case 'any':
        for (const term of predicate.terms) {
          const refusal = check(term);
          if (refusal) return refusal;
        }
        return null;
      case 'comparison': {
        const worked = workedCheck(predicate);
        if (worked !== undefined) return worked;
        // ADR-0094 (amendment 10): money whose currency each record stores
        // compares against the literal ZERO only, with an ordered operator.
        // It has no single currency, so any other bound or field still
        // refuses below.
        const zero =
          validation && storedMoneyZeroComparison(predicate, fields, revision);
        if (zero) {
          dependencies.set(zero.fieldId, zero.type);
          return null;
        }
        const choice = choiceRefusal(predicate);
        if (choice !== undefined) return choice;
        if (guard) return guardComparison(predicate);
        // FACTS-OF-DATES-1: the stage or a yes/no of a linked record, asked
        // of it alone, as a move already asks it.
        if (predicate.left.kind === 'path' && validation) {
          const refusal = guardComparison(predicate);
          if (refusal) return refusal;
          const asked = resolveValidationPath(
            predicate.left,
            targetId,
            revision,
          )!;
          const stage = stateIds(
            asked.field.fieldId,
            asked.relation.targetEntity.targetId,
          );
          if (
            predicate.right.kind !== 'literal' ||
            (!stage && asked.field.fieldType.kind !== 'booleanFieldType')
          )
            return 'On saving, a linked record is asked for its stage or for a yes/no of it.';
          if (stage) {
            if (!isDerivedStateField(asked.field.fieldId))
              return 'The stage of this linked record is moved by the system, so a save cannot ask for it. Put the rule before an action instead.';
            linkedStages.add(asked.relation.relationId);
          }
          asksLinked = true;
          return null;
        }
        const left = fieldType(predicate.left);
        if (!left || left.kind === 'address')
          return 'Compare a supported field on this record with a typed value.';
        // X7: a date-time compares with another date-time field of this
        // record, by instant. No literal, no business date, no conversion.
        if (left.kind === 'dateTime') {
          const right = predicate.right;
          if (
            predicate.left.kind !== 'field' ||
            predicate.left.select !== 'value' ||
            right.kind !== 'field' ||
            right.select !== 'value' ||
            right.fieldId === BUSINESS_DATE_FIELD_ID
          )
            return 'Compare a date-time with another date-time field of this record.';
          return fieldType(right)?.kind === 'dateTime'
            ? null
            : 'Compare a date-time with another date-time field of this record; a date and a date-time are never converted.';
        }
        if (
          predicate.operator !== 'equal' &&
          predicate.operator !== 'notEqual' &&
          (left.kind === 'text' || left.kind === 'boolean')
        )
          return 'Use a number, calendar date or text length for an ordered comparison.';
        const operand = predicate.right;
        if (
          operand.kind === 'field' &&
          operand.fieldId === BUSINESS_DATE_FIELD_ID &&
          operand.select === 'value'
        ) {
          if (left.kind !== 'date')
            return 'Use a calendar date field with the business date.';
          contextDependencies.add(BUSINESS_DATE_FIELD_ID);
          return null;
        }
        if (operand.kind === 'field') {
          const right = fieldType(operand);
          return right && sameType(left, right)
            ? null
            : 'Compare fields with the same type, currency and unit.';
        }
        if (operand.kind === 'path') {
          const resolved = resolveValidationPath(operand, targetId, revision);
          const right = resolved && formulaFieldType(resolved.field, revision);
          if (!resolved || !right || !sameType(left, right))
            return 'Choose a visible field of the same type, currency and unit through one declared relation.';
          registerPath(resolved, right);
          return null;
        }
        if (operand.kind === 'link' || operand.kind === 'worked')
          return 'A link is filled in or empty; it has no value to compare.';
        if (!sameType(left, operand.scalar))
          return 'The field and its bound must have the same type, currency and unit.';
        if (
          predicate.left.kind === 'field' &&
          predicate.left.select === 'textLength' &&
          operand.scalar.kind === 'integer' &&
          operand.scalar.value.startsWith('-')
        )
          return 'Use a nonnegative text length.';
        return null;
      }
    }
  };
  const refusal = check(predicate);
  if (refusal)
    return { status: 'refused' as const, message: aggregateRefusal ?? refusal };
  return {
    status: 'bound' as const,
    fields,
    dependencies,
    contextDependencies,
    paths,
    aggregates,
    evidence,
    links,
    linkedStages,
    asksLinked,
  };
}
