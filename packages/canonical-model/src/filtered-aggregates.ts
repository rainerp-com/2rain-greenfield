import {
  capabilityInserts,
  madeByOrdinaryCreate,
} from './capability-inserts.js';
import { declaredAggregateWrite } from './custody.js';
import type { FormulaValidationFieldType } from './formula-validation-bindings.js';
import {
  sameValidationValue,
  type ValidationOperand,
  type ValidationPredicate,
} from './formula-validation.js';
import type {
  AggregateOperator,
  AggregateWindow,
  DateMathsUnit,
  RollupDeclaration,
} from './line-totals-schema.js';
import { inspectPredicateForExecution } from './predicate-kernel.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

/**
 * G13: an aggregate over a to-many link, filtered and windowed.
 *
 * One general block, the widening of ADR-0094's on-read total: count, sum,
 * min or max over (a) a record's lines (one parent-scoped relation) or (b)
 * the records that point at it through one declared link, counting only the
 * LIVE children of the record's own company whose own fields satisfy a
 * filter (the validation language, date-time comparison included) and whose
 * date or date-time lies inside a window whose ends are the record's own
 * dates, moved by whole days, hours or minutes. Computed on read in the get
 * that reads it (never stored), and read by validations and derived totals.
 *
 * A child counts only when the filter is TRUE: a comparison with an absent
 * value is unknown, and an unknown child is not counted. A window's end that
 * is absent makes the whole aggregate absent, never a count over no window.
 *
 * This module holds the shape decisions both binders share (the line-totals
 * binder and the validation binder), so the two never disagree on what an
 * aggregate reads, what type it has or which query authorizes it.
 */

// Query catalog reader 10 (G13): a get's aggregate counts, filters, windows or
// reads children through a link. An older reader parses the rollup exactly
// and refuses the unknown keys, but the floor names the requirement.
export const FILTERED_AGGREGATE_QUERY_READER = 10;
// Operation catalog reader 20 (G13): a child write on an aggregated link (or
// a child transition under a filtered aggregate) locks its parent, and a
// validation reads an aggregate. An older reader refuses a link as "not a
// parent-scoped relation" and does not lock a transition.
export const FILTERED_AGGREGATE_OPERATION_READER = 20;
// Query catalog reader (ROLLUPS-S1): a get's total adds a total of the records
// it counts (`aggregandTotal`). An older reader refuses the unknown key.
export const NESTED_AGGREGATE_QUERY_READER = 19;

type PackageV6 = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type Field = PackageV6['fields'][number];
type Relation = PackageV6['relations'][number];
type Query = PackageV6['queries'][number];
export type AggregateFieldTypeOf = (
  field: Field,
) => FormulaValidationFieldType | null;

/** The compiled filter: the predicate and the type of each child field. */
export interface CompiledAggregateFilter {
  readonly predicate: ValidationPredicate;
  readonly fields: Readonly<Record<string, FormulaValidationFieldType>>;
}

export interface CompiledWindowBound {
  readonly fieldId: string;
  readonly shift?: { readonly unit: DateMathsUnit; readonly amount: number };
  readonly inclusive: boolean;
}

/** The compiled window: the child field, its kind and the two ends. */
export interface CompiledAggregateWindow {
  readonly fieldId: string;
  readonly valueType: 'date' | 'dateTime';
  readonly from?: CompiledWindowBound;
  readonly to?: CompiledWindowBound;
}

/** The shape facts of one aggregate (G13). */
export interface AggregateShape {
  readonly declaration: RollupDeclaration;
  readonly relation: Relation;
  /** `lines` for a parent-scoped relation, `link` for a reverse link. */
  readonly source: 'lines' | 'link';
  readonly childEntityId: string;
  readonly operator: AggregateOperator;
  /** True when it uses any G13 widening (the reader floors rise). */
  readonly widened: boolean;
}

type Refusal = { readonly status: 'refused'; readonly message: string };

const declarationsOf = (revision: PackageV6): readonly RollupDeclaration[] =>
  (revision as PackageV6 & { rollups?: readonly RollupDeclaration[] })
    .rollups ?? [];

/** The revision's aggregate with this field ID on this record type. */
export function aggregateDeclaration(
  revision: PackageV6,
  entityId: string,
  fieldId: string,
): RollupDeclaration | undefined {
  return declarationsOf(revision).find(
    (entry) => entry.fieldId === fieldId && entry.entityId === entityId,
  );
}

/**
 * Where an aggregate's children come from: the lines of a parent-scoped
 * relation of the record, or the records of another (or the same) type that
 * point at the record through one active declared link.
 */
export function aggregateShape(
  revision: Pick<
    PackageV6,
    'relations' | 'entities' | 'operations' | 'permissions' | 'queries'
  >,
  declaration: RollupDeclaration,
): AggregateShape | Refusal {
  const relation = revision.relations.find(
    (candidate) =>
      candidate.relationId === declaration.relationId &&
      candidate.lifecycle === 'active' &&
      candidate.targetEntity.targetId === declaration.entityId,
  );
  if (!relation)
    return {
      status: 'refused',
      message:
        'A total reads the lines of one parent-scoped relation of its record type, or the records that link to it through one declared link.',
    };
  // A direct writer must enforce the line maximum under the parent lock.
  // The declared bound applies only to the parent-scoped relation it uses.
  const bound =
    relation.ownership === 'parentScopedChild' ? declaration : undefined;
  const childEntityId = relation.sourceEntity.targetId;
  if (uncountableEntityIds(revision, bound).has(childEntityId))
    return {
      status: 'refused',
      message: `A total cannot count records the server writes itself (postings, receipts, settlements, open items): it could not hold their line maximum. ${serverWriterWords(revision, childEntityId, bound)}`,
    };
  const source = relation.ownership === 'parentScopedChild' ? 'lines' : 'link';
  const operator = declaration.operator;
  return {
    declaration,
    relation,
    source,
    childEntityId,
    operator,
    widened:
      source === 'link' ||
      operator !== 'sum' ||
      declaration.filter !== undefined ||
      declaration.window !== undefined,
  };
}

/**
 * G13 fix round (B6): the record types a server writer inserts into directly,
 * bypassing the generic child create that holds a total's line maximum, as
 * the revision declares them. Fix round 2: decided from the declared WRITE
 * TARGETS of the registered capabilities, never from which module declares
 * the operation (moving an operation between modules changes nothing). A
 * capability's write targets are the record types its operations act on
 * (their permission's resource and read-back's source); a server writer may
 * insert every record type of the module declaring a write target (its
 * postings, receipts, balances and settings) and every record owned by a
 * write target through parent-scoped lines, at any depth. Fix round 3: every
 * record type with a relation of ANY kind (`reference` too) into a
 * server-written record type, at any depth (a writer of that record may
 * insert it, as an amendment of a purchase order line). Every declared open
 * item, open-item line and open-item application too (the core inserts them,
 * OPEN-ITEM-1). FAB-GAPS-3 F1: a capability's targets are narrowed first by
 * what it declares it inserts (`capabilityInserts`): `none` adds nothing,
 * `entities` adds exactly those types (then the relation closure), and only
 * `unknown` (the default) keeps the module-wide rule.
 */
export function directlyWrittenEntityIds(
  revision: Pick<
    PackageV6,
    'relations' | 'entities' | 'operations' | 'permissions' | 'queries'
  >,
  bound?: Pick<RollupDeclaration, 'entityId' | 'relationId' | 'maximumLines'>,
  passes: typeof madeByOrdinaryCreate = () => false,
): ReadonlySet<string> {
  const entities = new Map<string, PackageV6['entities'][number]>(
    revision.entities.map((entity) => [entity.entityId, entity] as const),
  );
  const permissions = new Map<string, PackageV6['permissions'][number]>(
    revision.permissions.map(
      (permission) => [permission.permissionId, permission] as const,
    ),
  );
  const queries = new Map<string, PackageV6['queries'][number]>(
    revision.queries.map((query) => [query.queryId, query] as const),
  );
  const targets = new Set<string>();
  const inserted = new Set<string>();
  const declaredWrites = new Set<string>();
  for (const operation of revision.operations) {
    if (operation.effect.kind !== 'registeredCapabilityEffect') continue;
    if (passes(operation, revision as never)) continue;
    const write = declaredAggregateWrite(operation);
    if (write) {
      // This writer inserts the parent. It caps its child only on the stated
      // parent relation, under the lock used for that exact aggregate.
      declaredWrites.add(write.parentEntityId);
      if (
        !bound ||
        write.parentEntityId !== bound.entityId ||
        write.relationId !== bound.relationId ||
        write.maximumLines !== bound.maximumLines
      )
        declaredWrites.add(write.childEntityId);
      continue;
    }
    // FAB-GAPS-3 F1: what the capability declares it inserts, by
    // (capability, variant). Unknown keeps the module-wide rule below.
    const inserts = capabilityInserts(operation, revision);
    if (inserts.kind === 'none') continue;
    if (inserts.kind === 'entities') {
      for (const id of inserts.ids) inserted.add(id);
      continue;
    }
    const resource = permissions.get(operation.permission.targetId)?.resource;
    if (resource) targets.add(resource.targetId);
    const readBack = queries.get(operation.readBack.targetId);
    if (readBack && 'sourceEntity' in readBack)
      targets.add(readBack.sourceEntity.targetId);
  }
  const targetModules = new Set(
    [...targets].flatMap((entityId) => {
      const entity = entities.get(entityId);
      return entity ? [entity.module.targetId] : [];
    }),
  );
  const out = new Set<string>(
    revision.entities
      .filter((entity) => targetModules.has(entity.module.targetId))
      .map((entity) => entity.entityId),
  );
  for (const target of targets) if (entities.has(target)) out.add(target);
  for (const id of inserted) if (entities.has(id)) out.add(id);
  for (let grew = true; grew;) {
    grew = false;
    for (const relation of revision.relations)
      if (
        out.has(relation.targetEntity.targetId) &&
        !out.has(relation.sourceEntity.targetId)
      ) {
        out.add(relation.sourceEntity.targetId);
        grew = true;
      }
  }
  const roles = revision as {
    openItems?: readonly {
      readonly entityId: string;
      readonly lines?: { readonly relationId: string } | undefined;
    }[];
    openItemApplications?: readonly { readonly entityId: string }[];
  };
  for (const item of roles.openItems ?? []) {
    out.add(item.entityId);
    const lines = item.lines
      ? revision.relations.find(
          (relation) => relation.relationId === item.lines!.relationId,
        )
      : undefined;
    if (lines) out.add(lines.sourceEntity.targetId);
  }
  for (const application of roles.openItemApplications ?? [])
    out.add(application.entityId);
  for (const id of declaredWrites) out.add(id);
  return out;
}

/** TOTALS-RULE-1: of those, the types no total can count and no limit can be
 * asked of. What a button makes by the ordinary create is not among them. */
export const uncountableEntityIds = (
  revision: Parameters<typeof directlyWrittenEntityIds>[0],
  bound?: Parameters<typeof directlyWrittenEntityIds>[1],
): ReadonlySet<string> =>
  directlyWrittenEntityIds(revision, bound, madeByOrdinaryCreate);

/**
 * TOTALS-KEPT-1: which action stands in the way of a total over this type, and
 * what a person can do. Asked only when the total is refused: each action's
 * own reach is worked out by the same rule, first the ones that make the type
 * itself, then the ones it only links to.
 */
function serverWriterWords(
  revision: Parameters<typeof directlyWrittenEntityIds>[0],
  entityId: string,
  bound: Parameters<typeof directlyWrittenEntityIds>[1],
): string {
  const label = (id: string) =>
    String(
      (
        revision.entities.find((entity) => entity.entityId === id) as
          { label?: string } | undefined
      )?.label ?? id,
    );
  const child = label(entityId);
  const alone = (operations: PackageV6['operations'], relations: boolean) =>
    uncountableEntityIds(
      {
        entities: revision.entities,
        permissions: revision.permissions,
        queries: revision.queries,
        relations: relations
          ? revision.relations
          : // An action's own reach still needs the lines of what it makes.
            revision.relations.filter(
              ({ ownership }) => ownership === 'parentScopedChild',
            ),
        operations,
        // What a generation or a price rule makes is read from these.
        ...Object.fromEntries(
          Object.entries(revision).filter(([key]) =>
            ['documentGenerations', 'billingPlans'].includes(key),
          ),
        ),
      },
      bound,
    );
  // Name an action that is known to make the type before one that only may,
  // and of those one of the type's own module.
  const home = revision.entities.find((entity) => entity.entityId === entityId)
    ?.module.targetId;
  const makes = (operation: PackageV6['operations'][number]) =>
    declaredAggregateWrite(operation) !== undefined ||
    capabilityInserts(operation, revision).kind === 'entities';
  const rank = (operation: PackageV6['operations'][number]) =>
    makes(operation) ? 0 : operation.module.targetId === home ? 1 : 2;
  const writers = revision.operations
    .filter(
      (operation) => operation.effect.kind === 'registeredCapabilityEffect',
    )
    .sort((a, b) => rank(a) - rank(b));
  const advice = 'Total records that people add themselves';
  for (const linked of [false, true]) {
    const writer = writers.find((operation) =>
      alone([operation], linked).has(entityId),
    );
    if (!writer) continue;
    const action = `“${operationWords(writer)}”`;
    const known = makes(writer);
    return linked
      ? `${child} links to records ${known ? `${action} makes` : `${action} may make: it does not say which`}. ${advice}, or take that link or that action off first.`
      : `${known ? `${action} makes ${child} itself` : `${action} does not say which records it makes, so ${child} counts as made by it`}. ${advice}, or take that action off first.`;
  }
  return `${child} keeps what is owed or paid, and only issuing and settling write it. ${advice}; what is owed shows on the document's own page.`;
}

/** The child fields an aggregate reads (the aggregand, filter and window). */
export function aggregateChildFieldIds(
  declaration: RollupDeclaration,
): readonly string[] {
  const out = new Set<string>();
  if (declaration.aggregandFieldId) out.add(declaration.aggregandFieldId);
  const visit = (predicate: ValidationPredicate): void => {
    switch (predicate.kind) {
      case 'not':
        visit(predicate.term);
        return;
      case 'all':
      case 'any':
        predicate.terms.forEach(visit);
        return;
      case 'required':
        operandField(predicate.operand, out);
        return;
      case 'comparison':
        operandField(predicate.left, out);
        operandField(predicate.right, out);
    }
  };
  if (declaration.filter) visit(declaration.filter);
  if (declaration.window) out.add(declaration.window.fieldId);
  return [...out].sort();
}

function operandField(operand: ValidationOperand, out: Set<string>): void {
  if (operand.kind === 'field') out.add(operand.fieldId);
}

/**
 * The query that authorizes an aggregate: an active, direct, UNFILTERED list
 * of its children that selects every child field the aggregate reads. A
 * filtered list would let a reader learn a sum over children no query they
 * hold can show; a list that hides a filter or window field would let a
 * count disclose that field's values.
 */
export function aggregateReadQuery(
  revision: Pick<PackageV6, 'queries'>,
  childEntityId: string,
  fieldIds: readonly string[],
): Query | Refusal {
  const lists = revision.queries.filter(
    (query) =>
      query.lifecycle === 'active' &&
      query.queryType === 'list' &&
      query.tier === 'q0' &&
      !('readModel' in query && query.readModel) &&
      query.sourceEntity.targetId === childEntityId &&
      fieldIds.every((fieldId) =>
        query.selections.some(
          (selection) => selection.field.targetId === fieldId,
        ),
      ),
  );
  const query = lists.find(
    (candidate) =>
      inspectPredicateForExecution(candidate.filter).outcome === 'accepted',
  );
  if (query) return query;
  return {
    status: 'refused',
    message:
      lists.length > 0
        ? 'A total is read under an unfiltered list query of its lines, so it never sums a line that query hides.'
        : "A total is read under its lines' list query, which selects the summed field.",
  };
}

const ORDERED = new Set([
  'lessThan',
  'lessThanOrEqual',
  'greaterThan',
  'greaterThanOrEqual',
]);

const sameType = (
  left: FormulaValidationFieldType,
  right: { kind: string; currency?: string | null; unit?: string | null },
) =>
  left.kind === right.kind &&
  (left.kind !== 'decimal' ||
    (left.currency === (right.currency ?? null) &&
      left.unit === (right.unit ?? null)));

/**
 * Binds an aggregate's filter over its children's own fields: required,
 * comparisons with a typed literal or another field of the child, and not,
 * all and any. A date-time compares only with another date-time field of the
 * child, by instant. No related field, no business date, no address.
 */
export function bindAggregateFilter(
  predicate: ValidationPredicate,
  childFields: ReadonlyMap<string, Field>,
  dateTimeFieldIds: ReadonlySet<string>,
  typeOf: AggregateFieldTypeOf,
  stage?: AggregateStageField,
):
  | { readonly status: 'bound'; readonly filter: CompiledAggregateFilter }
  | Refusal {
  const fields = new Map<string, FormulaValidationFieldType>();
  const isStage = (operand: ValidationOperand) =>
    operand.kind === 'field' &&
    operand.fieldId.includes(':derived_state_field.');
  const fieldType = (
    operand: ValidationOperand,
  ): FormulaValidationFieldType | null => {
    if (operand.kind !== 'field') return null;
    // FAB-GAPS-3 F2: the counted records' own stage, as its state ID.
    if (stage && operand.fieldId === stage.fieldId) {
      if (operand.select !== 'value') return null;
      fields.set(operand.fieldId, { kind: 'text' });
      return { kind: 'text' };
    }
    const field = childFields.get(operand.fieldId);
    const type =
      field &&
      (dateTimeFieldIds.has(field.fieldId)
        ? ({ kind: 'dateTime' } as const)
        : typeOf(field));
    if (
      !type ||
      type.kind === 'address' ||
      (operand.select === 'textLength' && type.kind !== 'text')
    )
      return null;
    fields.set(operand.fieldId, type);
    return operand.select === 'textLength' ? { kind: 'integer' } : type;
  };
  const check = (term: ValidationPredicate, depth: number): string | null => {
    if (depth > 4) return 'Nest a total filter at most four levels deep.';
    switch (term.kind) {
      case 'required':
        if (isStage(term.operand))
          return 'A total counts records in named stages; choose the stages.';
        return term.operand.kind === 'field' &&
          term.operand.select === 'value' &&
          fieldType(term.operand)
          ? null
          : 'A filter checks a field of the lines it counts.';
      case 'not':
        return check(term.term, depth + 1);
      case 'all':
      case 'any':
        for (const child of term.terms) {
          const refusal = check(child, depth + 1);
          if (refusal) return refusal;
        }
        return null;
      case 'comparison': {
        if (isStage(term.left) || isStage(term.right)) {
          const refused = stageTerm(term, stage);
          if (refused) return refused;
          fieldType(term.left);
          return null;
        }
        const left = fieldType(term.left);
        if (!left)
          return 'A filter compares a field of the lines it counts with a typed value or another of their fields.';
        if (
          ORDERED.has(term.operator) &&
          (left.kind === 'text' || left.kind === 'boolean')
        )
          return 'Use a number, date or text length for an ordered comparison in a filter.';
        const right = term.right;
        if (left.kind === 'dateTime') {
          return right.kind === 'field' &&
            right.select === 'value' &&
            fieldType(right)?.kind === 'dateTime'
            ? null
            : 'A filter compares a date-time with another date-time field of the lines; use a window for a range of dates.';
        }
        if (right.kind === 'field') {
          const other = fieldType(right);
          return other && sameType(left, other)
            ? null
            : 'A filter compares fields of the lines with the same type, currency and unit.';
        }
        if (right.kind === 'path' || right.kind === 'link')
          return 'A filter reads the lines it counts, not a related record.';
        if (!sameType(left, right.scalar))
          return 'A filter compares a field with a value of the same type, currency and unit.';
        // G13 fix round (B4): the literal is well formed for its declared
        // type and scale, by the validation language's own check, so the
        // SQL filter never counts against a value the language refuses.
        if (!sameValidationValue(right.scalar, right.scalar))
          return 'A filter compares with a well-formed value: its digits fit its declared precision and scale.';
        if (
          term.left.kind === 'field' &&
          term.left.select === 'textLength' &&
          right.scalar.kind === 'integer' &&
          right.scalar.value.startsWith('-')
        )
          return 'Use a nonnegative text length.';
        return null;
      }
    }
  };
  const refusal = check(predicate, 1);
  if (refusal) return { status: 'refused', message: refusal };
  return {
    status: 'bound',
    filter: Object.freeze({
      predicate,
      fields: Object.freeze(
        Object.fromEntries(
          [...fields].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
        ),
      ),
    }),
  };
}

/**
 * FAB-GAPS-3 F2: the counted type's lifecycle, as a total's filter may read
 * it. `stateIds` are its active machine's states; `movedBy` names a
 * registered capability that moves its stage outside the record's own
 * (generic) transition, which takes no parent lock (amendment 5).
 */
export interface AggregateStageField {
  readonly fieldId: string;
  readonly typeLabel: string;
  readonly totalLabel: string;
  readonly stateIds: ReadonlySet<string>;
  readonly movedBy?: string;
  /** TOTALS-KEPT-1: the action's name, when it moves the record by posting it. */
  readonly postedBy?: string;
}

/** An action's label, or the words of its ID when it has none. */
function operationWords(operation: PackageV6['operations'][number]): string {
  return (
    (operation as { label?: string }).label ??
    operation.operationId.split(':operation.').pop()!.replaceAll('_', ' ')
  );
}

/** The stage field of the move an operation's declared posting makes. */
function postedStateField(
  operation: PackageV6['operations'][number],
): string | undefined {
  return (
    operation.documentPosting as { state?: { field?: string } } | undefined
  )?.state?.field;
}

/**
 * The counted type's stage as a total may filter on it, or undefined when it
 * has no active lifecycle. A registered capability operation that declares a
 * move of this machine (X30 `transitions`) changes the stage without the
 * generic transition's parent lock, so it is named and the stage refused.
 */
export function aggregateStageField(
  revision: Pick<PackageV6, 'entities' | 'operations' | 'stateMachines'>,
  childEntityId: string,
  totalLabel: string,
): AggregateStageField | undefined {
  const machine = revision.stateMachines.find(
    (entry) =>
      entry.entity.targetId === childEntityId && entry.lifecycle === 'active',
  );
  if (!machine) return undefined;
  const moves = new Set(
    machine.transitions.map((transition) => transition.transitionId),
  );
  const declared = revision.operations.find(
    (operation) =>
      operation.lifecycle === 'active' &&
      operation.effect.kind === 'registeredCapabilityEffect' &&
      (operation.effect.transitions ?? []).some((transition) =>
        moves.has(transition.targetId),
      ),
  );
  // TOTALS-KEPT-1: the one move a posted document declares.
  const poster = revision.operations.find(
    (operation) =>
      operation.lifecycle === 'active' &&
      operation.effect.kind === 'registeredCapabilityEffect' &&
      postedStateField(operation) === machine.stateField.fieldId,
  );
  const mover = declared ?? poster;
  const entity = revision.entities.find(
    (entry) => entry.entityId === childEntityId,
  );
  return Object.freeze({
    fieldId: machine.stateField.fieldId,
    typeLabel: String(
      (entity as { label?: string } | undefined)?.label ?? childEntityId,
    ),
    totalLabel,
    stateIds: new Set(machine.states.map((state) => state.stateId)),
    ...(mover && mover.effect.kind === 'registeredCapabilityEffect'
      ? { movedBy: mover.effect.capability.targetId }
      : {}),
    ...(poster ? { postedBy: operationWords(poster) } : {}),
  });
}

/**
 * An owner's words for a capability ID (review follow-up 6): the line-stock
 * draft capability reads "the line stock draft action", never its raw ID.
 */
export function capabilityWords(capabilityId: string): string {
  const local = capabilityId.split(':capability.').pop() ?? capabilityId;
  return `the ${local.replace(/[_.-]+/gu, ' ').trim()} action`;
}

function stageTerm(
  term: Extract<ValidationPredicate, { kind: 'comparison' }>,
  stage: AggregateStageField | undefined,
): string | null {
  const { left, right } = term;
  if (
    !stage ||
    left.kind !== 'field' ||
    left.fieldId !== stage.fieldId ||
    left.select !== 'value'
  )
    return stage
      ? `A total counts ${stage.typeLabel} by its own stage only.`
      : 'The records this total counts have no stages to count by.';
  if (stage.postedBy !== undefined)
    return `A total cannot count ${stage.typeLabel} by stage: “${stage.postedBy}” moves its stage when it posts, outside the record's own actions. Count ${stage.typeLabel} without a stage, or by a field that people fill in.`;
  if (stage.movedBy)
    return `A total cannot count ${stage.typeLabel} by stage: ${capabilityWords(stage.movedBy)} moves its stage outside its own actions.`;
  if (
    (term.operator !== 'equal' && term.operator !== 'notEqual') ||
    right.kind !== 'literal' ||
    right.scalar.kind !== 'text'
  )
    return 'A total compares a stage with a named stage.';
  // Amendment 6: a stage the type no longer has is refused at publish, never
  // counted as zero.
  if (!stage.stateIds.has(right.scalar.value))
    return `“${stage.totalLabel}” counts ${stage.typeLabel} in “${right.scalar.value.split('.').pop() ?? right.scalar.value}”, a stage it no longer has. Remove it from the total first.`;
  return null;
}

/**
 * Binds an aggregate's window: a REQUIRED date or date-time field of the
 * child, inside ends that are date or date-time fields of the record of the
 * same kind, moved by whole days (a date) or hours or minutes (a date-time).
 * A civil-day shift of a date-time is not offered: hours are elapsed time.
 */
export function bindAggregateWindow(
  window: AggregateWindow,
  childFields: ReadonlyMap<string, Field>,
  recordFields: ReadonlyMap<string, Field>,
  dateTimeFieldIds: ReadonlySet<string>,
):
  | { readonly status: 'bound'; readonly window: CompiledAggregateWindow }
  | Refusal {
  const kindOf = (field: Field | undefined) =>
    !field
      ? null
      : dateTimeFieldIds.has(field.fieldId)
        ? ('dateTime' as const)
        : field.fieldType.kind === 'dateFieldType'
          ? ('date' as const)
          : null;
  const child = childFields.get(window.fieldId);
  const valueType = kindOf(child);
  if (!child || !valueType || child.presence !== 'required')
    return {
      status: 'refused',
      message:
        'A window reads a required date or date-time field of the lines it counts.',
    };
  const bound = (
    end: NonNullable<AggregateWindow['from']>,
  ): CompiledWindowBound | string => {
    if (kindOf(recordFields.get(end.fieldId)) !== valueType)
      return valueType === 'date'
        ? 'A window on a date runs between date fields of this record.'
        : 'A window on a date-time runs between date-time fields of this record.';
    if (end.shift) {
      if (valueType === 'date' && end.shift.unit !== 'days')
        return 'Move a date window end by whole days.';
      if (valueType === 'dateTime' && end.shift.unit === 'days')
        return 'Move a date-time window end by hours or minutes (24 hours for a day).';
    }
    return Object.freeze({
      fieldId: end.fieldId,
      ...(end.shift && end.shift.amount !== 0
        ? { shift: Object.freeze({ ...end.shift }) }
        : {}),
      inclusive: end.inclusive,
    });
  };
  const from = window.from ? bound(window.from) : undefined;
  if (typeof from === 'string') return { status: 'refused', message: from };
  const to = window.to ? bound(window.to) : undefined;
  if (typeof to === 'string') return { status: 'refused', message: to };
  if (!from && !to)
    return { status: 'refused', message: 'A window has at least one end.' };
  return {
    status: 'bound',
    window: Object.freeze({
      fieldId: window.fieldId,
      valueType,
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
    }),
  };
}

/** The record fields a window's ends read. */
export function windowAnchorIds(
  window: CompiledAggregateWindow | AggregateWindow | undefined,
): readonly string[] {
  if (!window) return [];
  return [
    ...new Set(
      [window.from?.fieldId, window.to?.fieldId].filter(
        (id): id is string => id !== undefined,
      ),
    ),
  ].sort();
}

/**
 * The value an aggregate takes over NO counted children: zero for a count or
 * a sum, absent for a min or a max. A record being created has no children,
 * so this is also what a create's validation reads (with every window end
 * present); release verification proves a rule against it.
 */
export function aggregateValueOverNoChildren(
  operator: AggregateOperator,
): 'zero' | 'absent' {
  return operator === 'min' || operator === 'max' ? 'absent' : 'zero';
}
