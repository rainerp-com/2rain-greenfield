import { createHash } from 'node:crypto';

import {
  bindValidationPredicate,
  type FormulaValidationFieldType,
} from './formula-validation-bindings.js';
import {
  inspectValidation,
  sameValidationValue,
  type ResolvedOperand,
  type ValidationOperand,
  type ValidationPredicate,
  type ValidationScalar,
} from './formula-validation.js';
import type { WorkflowTrigger } from './schemas.js';

/**
 * ADR-0073 A1 conditionOnRecord (X4-CONDITION-TRIGGERS): the one place a
 * condition trigger is admitted, listed for the drafter, evaluated and
 * replayed. The compiler admits by `conditionTriggerRefusal`, the drafter
 * lists `workflowConditionFieldTargets`, and the workflow consumer replays a
 * record's committed revisions with `replayCondition`, which evaluates with
 * the validation language's one evaluator (`inspectValidation`). SQL never
 * evaluates the predicate.
 */
export type ConditionOnRecordTrigger = Extract<
  WorkflowTrigger,
  { kind: 'conditionOnRecord' }
>;
export type ConditionRearm = ConditionOnRecordTrigger['rearm'];

/** The stored kinds a v1 condition operand may have. */
export type ConditionOperandKind =
  | { readonly kind: 'text' | 'boolean' | 'integer' | 'date' }
  | {
      readonly kind: 'decimal';
      readonly precision: number;
      readonly scale: number;
    };

/** The record's own fields a predicate reads, sorted, each once. */
export function conditionFieldIds(predicate: ValidationPredicate): string[] {
  const ids = new Set<string>();
  const operand = (value: ValidationOperand) => {
    if (value.kind === 'field' || value.kind === 'path') ids.add(value.fieldId);
  };
  const visit = (term: ValidationPredicate): void => {
    switch (term.kind) {
      case 'required':
        operand(term.operand);
        return;
      case 'comparison':
        operand(term.left);
        operand(term.right);
        return;
      case 'not':
        visit(term.term);
        return;
      case 'all':
      case 'any':
        term.terms.forEach(visit);
    }
  };
  visit(predicate);
  return [...ids].sort();
}

/** The operand kind a stored column holds, or null when v1 cannot read it. */
export function conditionOperandKind(
  postgresqlType: unknown,
): ConditionOperandKind | null {
  if (postgresqlType === 'boolean') return { kind: 'boolean' };
  if (postgresqlType === 'date') return { kind: 'date' };
  if (postgresqlType === 'numeric') return { kind: 'integer' };
  if (postgresqlType === 'text') return { kind: 'text' };
  if (typeof postgresqlType !== 'string') return null;
  if (/^varchar\(\d{1,6}\)$/u.test(postgresqlType)) return { kind: 'text' };
  const decimal = /^numeric\((\d{1,2}),(\d{1,2})\)$/u.exec(postgresqlType);
  return decimal
    ? {
        kind: 'decimal',
        precision: Number(decimal[1]),
        scale: Number(decimal[2]),
      }
    : null;
}

interface StorageColumn {
  readonly canonicalFieldId?: unknown;
  readonly postgresqlType?: unknown;
}
interface StorageEntity {
  readonly entityId?: unknown;
  readonly columns?: readonly StorageColumn[];
}

function storedColumn(
  storagePayload: unknown,
  recordTypeId: string,
  fieldId: string,
): StorageColumn | undefined {
  const entities = ((storagePayload as { entities?: unknown } | null)
    ?.entities ?? []) as readonly StorageEntity[];
  return entities
    .find((entity) => entity.entityId === recordTypeId)
    ?.columns?.find((column) => column.canonicalFieldId === fieldId);
}

function sameKind(
  type: FormulaValidationFieldType,
  stored: ConditionOperandKind | null,
): boolean {
  if (!stored || stored.kind !== type.kind) return false;
  return (
    type.kind !== 'decimal' ||
    (stored.kind === 'decimal' &&
      stored.precision === type.precision &&
      stored.scale === type.scale)
  );
}

/**
 * A8: the predicate types as a validation rule on the record type would
 * (`bindValidationPredicate`: the same refusals), and then refuses whatever
 * could change the condition's truth without a revision of the record: the
 * business date ("today"), a relation path, and any field the record does
 * not store in a column of its own type. A date-time or address operand is a
 * named gap in v1.
 */
export function conditionTriggerRefusal(
  trigger: ConditionOnRecordTrigger,
  revision: unknown,
  storagePayload: unknown,
): string | null {
  const bound = bindValidationPredicate(
    trigger.condition,
    trigger.recordTypeId,
    revision as Parameters<typeof bindValidationPredicate>[2],
  );
  if (bound.status === 'refused') return bound.message;
  if (bound.contextDependencies.size > 0)
    return "A condition cannot compare with today's business date: its truth would change at midnight with no saved change (named gap).";
  if (bound.paths.size > 0)
    return "A condition reads only the record's own fields: a linked record can change without this record changing (named gap).";
  for (const [fieldId, type] of bound.dependencies) {
    if (type.kind === 'address' || type.kind === 'dateTime')
      return 'A date-time or address field in a condition is a named gap.';
    const column = storedColumn(storagePayload, trigger.recordTypeId, fieldId);
    if (!sameKind(type, conditionOperandKind(column?.postgresqlType)))
      return `Condition field ${fieldId} has no stored column of its own type on this record type, so its value could change without a revision.`;
  }
  return null;
}

/** Per record type, the fields a condition may read; labels as quoted data. */
export interface WorkflowConditionFieldTarget {
  readonly recordTypeId: string;
  readonly fields: readonly {
    readonly fieldId: string;
    readonly label: string;
    readonly type: Exclude<
      FormulaValidationFieldType,
      { kind: 'address' | 'dateTime' }
    >;
  }[];
}

interface ConditionRevisionField {
  readonly fieldId: string;
  readonly label?: unknown;
  readonly lifecycle?: string;
  readonly entity: { readonly targetId: string };
}

function labelText(label: unknown, fallback: string): string {
  if (typeof label === 'string') return label;
  if (label && typeof label === 'object') {
    const text = Object.values(label as Record<string, unknown>).find(
      (value) => typeof value === 'string',
    );
    if (typeof text === 'string') return text;
  }
  return fallback;
}

/**
 * The fields the compiler admits as a condition operand, by the binder's own
 * rule (a `required` probe per field), so the drafter never lists a field the
 * compiler would refuse for its type or classification.
 */
export function workflowConditionFieldTargets(
  revision: unknown,
): readonly WorkflowConditionFieldTarget[] {
  const byType = new Map<
    string,
    WorkflowConditionFieldTarget['fields'][number][]
  >();
  for (const field of ((revision as { fields?: unknown }).fields ??
    []) as readonly ConditionRevisionField[]) {
    if (field.lifecycle === 'retired') continue;
    const bound = bindValidationPredicate(
      {
        kind: 'required',
        schemaVersion: 'v6',
        operand: {
          kind: 'field',
          schemaVersion: 'v6',
          fieldId: field.fieldId,
          select: 'value',
        },
      },
      field.entity.targetId,
      revision as Parameters<typeof bindValidationPredicate>[2],
    );
    if (bound.status !== 'bound') continue;
    const type = bound.dependencies.get(field.fieldId);
    if (!type || type.kind === 'address' || type.kind === 'dateTime') continue;
    const list = byType.get(field.entity.targetId) ?? [];
    list.push({
      fieldId: field.fieldId,
      label: labelText(field.label, field.fieldId),
      type,
    });
    byType.set(field.entity.targetId, list);
  }
  return [...byType]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([recordTypeId, fields]) => ({ recordTypeId, fields }));
}

/** The digest of exactly what a condition's state was derived from. */
export function conditionDigest(trigger: ConditionOnRecordTrigger): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        recordTypeId: trigger.recordTypeId,
        condition: trigger.condition,
        rearm: trigger.rearm,
      }),
    )
    .digest('hex');
}

/** The id a change document names a field by (the generic writer's auditFieldId). */
export function conditionAuditFieldId(fieldId: string): string {
  const readable = fieldId.replaceAll(/[^A-Za-z0-9_.-]/g, '.');
  return readable.length <= 120
    ? readable
    : `field.${createHash('sha256').update(fieldId).digest('hex')}`;
}

// ------------------------------------------------------------ evaluation

/** A record's operand values by field id, as stored or as a document wrote them. */
export type ConditionValues = Readonly<Record<string, unknown>>;
export type ConditionKinds = Readonly<Record<string, ConditionOperandKind>>;

const unreadable = {
  status: 'refused',
  code: 'VALIDATION_OPERAND_UNREADABLE',
} as const;
const malformed = {
  status: 'refused',
  code: 'VALIDATION_OPERAND_MALFORMED',
} as const;

function operandScalar(
  values: ConditionValues,
  fieldId: string,
  kind: ConditionOperandKind | undefined,
): ResolvedOperand {
  if (!kind || !Object.hasOwn(values, fieldId)) return unreadable;
  const value = values[fieldId];
  if (value === null) return { status: 'absent' };
  if (kind.kind === 'boolean')
    return typeof value === 'boolean'
      ? { status: 'present', scalar: { kind: 'boolean', value } }
      : malformed;
  if (typeof value !== 'string') return malformed;
  const scalar: ValidationScalar =
    kind.kind === 'decimal'
      ? {
          kind: 'decimal',
          value,
          precision: kind.precision,
          scale: kind.scale,
          currency: null,
          unit: null,
        }
      : { kind: kind.kind, value };
  return sameValidationValue(scalar, scalar)
    ? { status: 'present', scalar }
    : malformed;
}

/**
 * Admission proved every comparison's two sides share a type, currency and
 * unit; stored decimals carry none, so literal decimals drop theirs and the
 * comparison is the exact numeric one.
 */
function runtimePredicate(predicate: ValidationPredicate): ValidationPredicate {
  const operand = (value: ValidationOperand): ValidationOperand =>
    value.kind === 'literal' && value.scalar.kind === 'decimal'
      ? { ...value, scalar: { ...value.scalar, currency: null, unit: null } }
      : value;
  switch (predicate.kind) {
    case 'required':
      return { ...predicate, operand: operand(predicate.operand) };
    case 'comparison':
      return {
        ...predicate,
        left: operand(predicate.left),
        right: operand(predicate.right),
      };
    case 'not':
      return { ...predicate, term: runtimePredicate(predicate.term) };
    case 'all':
    case 'any':
      return { ...predicate, terms: predicate.terms.map(runtimePredicate) };
  }
}

/**
 * The condition's truth over one set of values: 'true', 'false', 'unknown',
 * or 'refused' when a value cannot be read as its stored kind (it then
 * counts as not true).
 */
export function evaluateCondition(
  predicate: ValidationPredicate,
  kinds: ConditionKinds,
  values: ConditionValues,
): 'true' | 'false' | 'unknown' | 'refused' {
  const result = inspectValidation(runtimePredicate(predicate), (operand) =>
    operand.kind === 'field'
      ? operandScalar(values, operand.fieldId, kinds[operand.fieldId])
      : unreadable,
  );
  return result.status === 'evaluated' ? result.value : 'refused';
}

function sameValues(
  kinds: ConditionKinds,
  left: ConditionValues,
  right: ConditionValues,
): boolean {
  return Object.entries(kinds).every(([fieldId, kind]) => {
    const a = operandScalar(left, fieldId, kind);
    const b = operandScalar(right, fieldId, kind);
    if (a.status === 'refused' || b.status === 'refused')
      return a.status === b.status && left[fieldId] === right[fieldId];
    return sameValidationValue(
      a.status === 'present' ? a.scalar : null,
      b.status === 'present' ? b.scalar : null,
    );
  });
}

// --------------------------------------------------------------- replay

/** One field state as a change document records it. */
export type ConditionDocumentState =
  | { readonly kind: 'value'; readonly value: unknown }
  | { readonly kind: 'cleared' }
  | { readonly kind: 'unreadable' };

/** One SUCCEEDED, company-proven change document of the record. */
export interface ConditionDocument {
  readonly revision: number;
  readonly changeDocumentId: string;
  readonly recordedAt: Date;
  /** The writing transaction (A1); null for a document written before 0088. */
  readonly writerXid: string | null;
  /** The record's creation (its lifecycle moved from absent to created). */
  readonly creation: boolean;
  /** The operand fields it changed, by canonical field id. */
  readonly changes: Readonly<
    Record<
      string,
      {
        readonly old: ConditionDocumentState;
        readonly new: ConditionDocumentState;
      }
    >
  >;
}

/** Decode a change document's field state (redacted or malformed: unreadable). */
export function conditionDocumentState(state: unknown): ConditionDocumentState {
  const value = state as {
    state?: unknown;
    representation?: unknown;
    value?: unknown;
  } | null;
  if (value?.state === 'CLEARED' || value?.state === 'ABSENT')
    return { kind: 'cleared' };
  if (
    value?.state === 'VALUE' &&
    (value.representation === undefined || value.representation === 'VALUE') &&
    Object.hasOwn(value, 'value')
  )
    return { kind: 'value', value: value.value };
  return { kind: 'unreadable' };
}

export type ConditionGapReason =
  'gap.unobservable' | 'gap.unrevisioned' | 'gap.activation-unproven';

export interface ConditionReplayInput {
  readonly predicate: ValidationPredicate;
  readonly kinds: ConditionKinds;
  readonly rearm: ConditionRearm;
  /** The committed state the last commit stored; null on a baseline (A7). */
  readonly cursor: {
    readonly revision: number;
    readonly values: ConditionValues;
  } | null;
  readonly current: {
    readonly revision: number;
    readonly values: ConditionValues;
    readonly archived: boolean;
  };
  readonly documents: readonly ConditionDocument[];
  /** True when the document page was cut short (the oldest are missing). */
  readonly documentsTruncated: boolean;
  /** The activation instant a baseline is anchored at (A7). */
  readonly activatedAt: Date;
  readonly nextGeneration: number;
}

export interface ConditionEdge {
  readonly revision: number;
  readonly generation: number;
}

export interface ConditionReplay {
  readonly edges: readonly ConditionEdge[];
  readonly gaps: readonly {
    readonly reason: ConditionGapReason;
    readonly fromRevision: number;
    readonly toRevision: number;
  }[];
  /** The condition's truth at the stored revision (archived: not true). */
  readonly truth: boolean;
  /** The stored value could not be read as its kind (counted not true). */
  readonly refused: boolean;
  readonly nextGeneration: number;
  /** `once` after its generation 0: the state is frozen. */
  readonly fired: boolean;
}

type Known = ConditionValues | 'absent';

function applyChanges(
  values: ConditionValues,
  document: ConditionDocument,
  side: 'old' | 'new',
): ConditionValues | null {
  const next: Record<string, unknown> = { ...values };
  for (const [fieldId, change] of Object.entries(document.changes)) {
    const state = change[side];
    if (state.kind === 'unreadable') return null;
    next[fieldId] = state.kind === 'cleared' ? null : state.value;
  }
  return next;
}

/**
 * A2/A4/A7: the committed truth sequence of one record from its cursor (or
 * its activation anchor) to its stored revision, and the edges it owes.
 *
 * - Values are known at the cursor (stored), forward through each document's
 *   new values, and backward from the stored row through each document's old
 *   values; where both are known they must agree, else the span is one gap.
 * - A document is a committed state only when its transaction's final one: a
 *   document followed by one of the same transaction is intermediate and was
 *   never observable (A1). A known value whose finality is unproven and whose
 *   truth differs from the next known value is dropped and recorded as a gap.
 * - Two or more unknown revisions between known ones hide values:
 *   `gap.unobservable`. Known endpoints still decide one step.
 * - A baseline anchors at the newest document at or before activation, or at
 *   a creation after it; an undocumented revision first leaves it unproven
 *   (no fire; a gap when the condition is then true).
 */
export function replayCondition(input: ConditionReplayInput): ConditionReplay {
  const { predicate, kinds, current } = input;
  const gaps: {
    reason: ConditionGapReason;
    fromRevision: number;
    toRevision: number;
  }[] = [];
  const evaluate = (values: Known) =>
    values === 'absent' ? 'false' : evaluateCondition(predicate, kinds, values);
  const truthOf = (values: Known) => evaluate(values) === 'true';
  const currentResult = current.archived ? 'false' : evaluate(current.values);
  const currentTruth = currentResult === 'true';
  const finish = (sequence: readonly { revision: number; values: Known }[]) => {
    const edges: ConditionEdge[] = [];
    let previous = sequence.length ? truthOf(sequence[0]!.values) : false;
    for (const element of sequence.slice(1)) {
      const truth =
        element.revision === current.revision
          ? currentTruth
          : truthOf(element.values);
      if (truth && !previous)
        edges.push({ revision: element.revision, generation: -1 });
      previous = truth;
    }
    let next = input.nextGeneration;
    const owed =
      input.rearm === 'once' ? (next === 0 ? edges.slice(0, 1) : []) : edges;
    const numbered = owed.map((edge) => ({ ...edge, generation: next++ }));
    return {
      edges: numbered,
      gaps,
      truth: currentTruth,
      refused: currentResult === 'refused',
      nextGeneration: next,
      fired: input.rearm === 'once' && next > 0,
    };
  };

  // One usable document per revision; two at one revision are ambiguous.
  const counts = new Map<number, number>();
  for (const document of input.documents)
    counts.set(document.revision, (counts.get(document.revision) ?? 0) + 1);
  const byRevision = new Map<number, ConditionDocument>();
  for (const document of input.documents)
    if (
      counts.get(document.revision) === 1 &&
      Object.values(document.changes).every(
        (change) =>
          change.old.kind !== 'unreadable' && change.new.kind !== 'unreadable',
      )
    )
      byRevision.set(document.revision, document);

  const cursor = input.cursor;
  if (cursor && current.revision <= cursor.revision) {
    // A3: an operand changed with no revision (a storage backfill): it is
    // baselined, never fired, and recorded.
    if (!sameValues(kinds, cursor.values, current.values))
      gaps.push({
        reason: 'gap.unrevisioned',
        fromRevision: current.revision,
        toRevision: Math.max(current.revision, cursor.revision),
      });
    return finish([{ revision: current.revision, values: current.values }]);
  }

  // Backward from the stored row.
  const backward = new Map<number, Known>([[current.revision, current.values]]);
  let low = current.revision;
  let anchored: 'activation' | 'creation' | null = null;
  const floor = cursor ? cursor.revision : 0;
  while (low > floor) {
    const document = byRevision.get(low);
    if (!document) break;
    if (
      !cursor &&
      document.recordedAt.getTime() <= input.activatedAt.getTime()
    ) {
      anchored = 'activation';
      break;
    }
    if (document.creation) {
      backward.set(low - 1, 'absent');
      low -= 1;
      anchored = 'creation';
      break;
    }
    const older = applyChanges(
      backward.get(low) as ConditionValues,
      document,
      'old',
    );
    if (!older) break;
    backward.set(low - 1, older);
    low -= 1;
  }

  if (!cursor) {
    // A7: the activation baseline.
    if (anchored === null && truthOf(backward.get(low)!))
      gaps.push({
        reason: 'gap.activation-unproven',
        fromRevision: 1,
        toRevision: low,
      });
    const sequence = [...backward]
      .filter(([revision]) => revision >= low)
      .sort(([a], [b]) => a - b)
      .map(([revision, values]) => ({ revision, values }));
    return finish(finality(sequence));
  }

  // Forward from the cursor.
  const forward = new Map<number, Known>([[cursor.revision, cursor.values]]);
  let high = cursor.revision;
  while (high < current.revision) {
    const document = byRevision.get(high + 1);
    if (!document || document.creation) break;
    const newer = applyChanges(
      forward.get(high) as ConditionValues,
      document,
      'new',
    );
    if (!newer) break;
    forward.set(high + 1, newer);
    high += 1;
  }
  const consistent = [...forward].every(([revision, values]) => {
    const other = backward.get(revision);
    return (
      other === undefined ||
      (other !== 'absent' &&
        values !== 'absent' &&
        sameValues(kinds, values, other))
    );
  });
  if (!consistent) {
    if (current.revision - cursor.revision >= 2)
      gaps.push({
        reason: 'gap.unobservable',
        fromRevision: cursor.revision + 1,
        toRevision: current.revision - 1,
      });
    return finish([
      { revision: cursor.revision, values: cursor.values },
      { revision: current.revision, values: current.values },
    ]);
  }
  if (low > high + 1)
    gaps.push({
      reason: 'gap.unobservable',
      fromRevision: high + 1,
      toRevision: low - 1,
    });
  const merged = new Map<number, Known>(forward);
  for (const [revision, values] of backward)
    if (revision > high) merged.set(revision, values);
  const sequence = [...merged]
    .sort(([a], [b]) => a - b)
    .map(([revision, values]) => ({ revision, values }));
  return finish(finality(sequence));

  /**
   * A1: keep only committed states. The first (cursor or anchor) and the
   * last (stored) are committed.
   */
  function finality(
    sequence: readonly { revision: number; values: Known }[],
  ): { revision: number; values: Known }[] {
    const kept: { revision: number; values: Known }[] = [];
    sequence.forEach((element, index) => {
      if (index === 0 || index === sequence.length - 1) {
        kept.push(element);
        return;
      }
      const own = byRevision.get(element.revision);
      const next = byRevision.get(element.revision + 1);
      if (own?.writerXid && next?.writerXid) {
        if (own.writerXid !== next.writerXid) kept.push(element);
        return; // same transaction: an intermediate state, never observable
      }
      const following = sequence[index + 1]!;
      if (truthOf(element.values) === truthOf(following.values)) {
        kept.push(element);
        return;
      }
      gaps.push({
        reason: 'gap.unobservable',
        fromRevision: element.revision,
        toRevision: element.revision,
      });
    });
    return kept;
  }
}
