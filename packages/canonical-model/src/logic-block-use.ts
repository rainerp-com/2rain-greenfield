import {
  derivedOperandIds,
  termHeaderReads,
  type DerivedTerm,
} from './line-totals.js';
import type { LogicBlockDefinition, LogicBlockUse } from './logic-block.js';
import { pricingFieldIds, type LinePricing } from './line-pricing.js';
import { quantityOutputs } from './quantity-entry.js';
import type { QuantityEntry } from './quantity-entry-schema.js';

/**
 * SANDBOXED-LOGIC-2 (review S2, S5): what decides, before a block is ever
 * run, whether a use can meet its record type. The same functions run when
 * the change is applied, at drafting and approval against the compiled
 * candidate, and again in the write hook against the pinned release, so a
 * use the platform would refuse at save time is refused while it is drafted.
 */
export interface LogicBlockUseField {
  readonly fieldId: string;
  readonly label?: string;
  readonly presence?: string;
  readonly classification?: string;
  readonly entity: { readonly targetId: string };
  readonly lifecycle?: string;
  readonly fieldType: {
    readonly kind: string;
    readonly scale?: number;
  };
}

const DECIMAL_KINDS = new Set([
  'exactDecimalFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);

function fieldName(field: LogicBlockUseField): string {
  return field.label ? `“${field.label}”` : field.fieldId;
}

/**
 * Null when every bound port can read or fill its field; the first reason
 * otherwise, naming the field by its label. A required input bound to a field
 * that may be empty is allowed (owner ruling 1: the save is refused while it
 * is empty, and the review says so); an optional input receives null.
 */
export function logicBlockUseFieldProblem(
  block: Pick<LogicBlockDefinition, 'inputs' | 'outputs' | 'label'>,
  use: LogicBlockUse,
  fieldOf: (fieldId: string) => LogicBlockUseField | undefined,
): string | null {
  for (const binding of use.inputs) {
    if (binding.link) continue; // a link, no field: yes while it is filled in
    const port = block.inputs.find(({ key }) => key === binding.port);
    const field = fieldOf(binding.fieldId);
    if (!port || port.type === 'rows' || !field) continue;
    const kind = field.fieldType.kind;
    const places = binding.decimals ?? 0;
    const scale = field.fieldType.scale ?? 0;
    switch (port.type) {
      case 'integer':
        if (kind === 'integerFieldType') {
          if (places)
            return `${port.label} reads ${fieldName(field)}, which holds whole numbers, so it has no decimal places`;
        } else if (!DECIMAL_KINDS.has(kind))
          return `${port.label} is a number, but ${fieldName(field)} is not a number field`;
        else if (places < scale)
          return `${port.label} reads ${fieldName(field)} with ${String(places)} decimal places, but the field holds ${String(scale)}`;
        break;
      case 'text':
        if (!['textFieldType', 'enumFieldType', 'dateFieldType'].includes(kind))
          return `${port.label} is text, but ${fieldName(field)} is not a text, choice or date field`;
        break;
      case 'date':
        if (kind !== 'dateFieldType')
          return `${port.label} is a date, but ${fieldName(field)} is not a date field`;
        break;
      case 'boolean':
        if (kind !== 'booleanFieldType')
          return `${port.label} is yes or no, but ${fieldName(field)} is not a yes-or-no field`;
        break;
    }
  }
  for (const set of use.sets) {
    const port = block.outputs.find(({ key }) => key === set.port);
    const field = fieldOf(set.fieldId);
    if (!port || port.type === 'rows' || !field) continue;
    const kind = field.fieldType.kind;
    const places = set.decimals ?? 0;
    const scale = field.fieldType.scale ?? 0;
    switch (port.type) {
      case 'integer':
        if (kind === 'integerFieldType') {
          if (places)
            return `${port.label} fills ${fieldName(field)}, which holds whole numbers, so it has no decimal places`;
        } else if (!DECIMAL_KINDS.has(kind))
          return `${port.label} is a number, but ${fieldName(field)} is not a number field`;
        else if (places > scale)
          return `${port.label} fills ${fieldName(field)} with ${String(places)} decimal places, but the field holds ${String(scale)}`;
        break;
      case 'text':
        if (!['textFieldType', 'enumFieldType'].includes(kind))
          return `${port.label} is text, but ${fieldName(field)} is not a text or choice field`;
        break;
      case 'date':
        if (kind !== 'dateFieldType')
          return `${port.label} is a date, but ${fieldName(field)} is not a date field`;
        break;
      case 'boolean':
        if (kind !== 'booleanFieldType')
          return `${port.label} is yes or no, but ${fieldName(field)} is not a yes-or-no field`;
        break;
    }
  }
  return null;
}

/** The slice of a compiled operation the target check reads. */
export interface LogicBlockCatalogOperation {
  readonly lifecycle?: string;
  readonly changeApproval?: {
    readonly writer?: { readonly fieldIds: readonly string[] };
  };
  readonly effect: {
    readonly kind: string;
    readonly entity?: { readonly targetId: string };
    readonly stateFieldId?: string;
  };
  readonly inputContract?: {
    readonly fields?: readonly {
      readonly fieldId: string;
      readonly classification?: string;
    }[];
    readonly assignedFields?: readonly { readonly fieldId: string }[];
    readonly derivedFields?: readonly {
      readonly fieldId: string;
      readonly expression?: DerivedTerm;
      readonly absentAs?: Readonly<Record<string, string>>;
      /** BILLING-RULES-REDO-1: a priced line's rules read these inputs. */
      readonly pricing?: LinePricing;
      /** The totals of the record's own lines the formula reads. */
      readonly totals?: readonly { readonly fieldId: string }[];
    }[];
    /** The fields of this record its lines' formulas read. */
    readonly headerDependents?: readonly {
      readonly fieldIds: readonly string[];
    }[];
    readonly resolvedValues?: readonly {
      readonly fieldId: string;
      readonly basisFieldId?: string;
      readonly referenceValueFieldId?: string;
      readonly referenceFieldId?: string;
      readonly rows?: { readonly quantityFieldId?: string };
      /** MARKUP-1: a value that starts from a field, of this record itself
       * when it names no link. */
      readonly kind?: string;
      readonly relationId?: string;
      readonly sourceFieldId?: string;
      readonly atLeastFieldId?: string;
      readonly remembers?: object;
    }[];
    readonly createOnlyFieldIds?: readonly string[];
    readonly quantityEntries?: readonly QuantityEntry[];
  };
}

/**
 * Null when the platform may let a block fill `set.fieldId` on records of
 * `entityId`; the reason otherwise. A block may never target a field the
 * platform computes, numbers, moves or writes itself (owner ruling 2): the
 * record's state, an assigned number, a derived, resolved or quantity-entry
 * value, or a field no create or edit action of the record writes (a system,
 * total or core-written column). A field only a create writes may only be a
 * default (`whenEmpty`), never recalculated on later writes.
 */
export function logicBlockTargetProblem(
  operations: readonly LogicBlockCatalogOperation[],
  entityId: string,
  set: Pick<LogicBlockUse['sets'][number], 'fieldId' | 'when'>,
): string | null {
  const own = operations.filter(
    (op) =>
      op.lifecycle !== 'retired' && op.effect.entity?.targetId === entityId,
  );
  const id = set.fieldId;
  const any = (pick: (op: LogicBlockCatalogOperation) => boolean) =>
    own.some(pick);
  if (
    any(
      (op) =>
        op.effect.kind === 'transitionStateEffect' &&
        op.effect.stateFieldId === id,
    )
  )
    return 'is the record’s state, which only its moves change';
  if (
    any(
      (op) => !!op.inputContract?.assignedFields?.some((f) => f.fieldId === id),
    )
  )
    return 'is a number the platform assigns';
  if (
    any(
      (op) => !!op.inputContract?.derivedFields?.some((f) => f.fieldId === id),
    )
  )
    return 'is calculated by the platform from other fields';
  if (
    any(
      (op) => !!op.inputContract?.resolvedValues?.some((f) => f.fieldId === id),
    ) ||
    // LOOKUP-KEEP-1: nor what was looked up for it, or where.
    any(
      (op) =>
        !!op.inputContract?.resolvedValues?.some(
          (f) => f.basisFieldId === id || f.referenceValueFieldId === id,
        ),
    )
  )
    return 'is filled in by the platform (a resolved price or value)';
  if (
    any(
      (op) =>
        !!op.inputContract?.quantityEntries?.some((entry) =>
          quantityOutputs(entry).includes(id),
        ),
    )
  )
    return 'is written by the platform from a quantity entry';
  // Review N1 (orchestrator ruling): a field a formula reads MAY be set --
  // the write re-derives every formula and quantity entry reading it after
  // the block. A resolved price or value is looked up (with its override
  // authority) before the block runs and cannot be looked up again from a
  // block's value without passing that value off as a manual entry, so a
  // field the lookup reads is refused rather than left stale.
  if (
    any(
      (op) =>
        !!op.inputContract?.resolvedValues?.some(
          (rule) =>
            rule.referenceFieldId === id || rule.rows?.quantityFieldId === id,
        ),
    ) ||
    startsPriceFrom(own, entityId, id)
  )
    return 'is read by the platform’s price or value lookup, which runs before a calculation; set the looked-up field’s inputs another way';
  const writers = own.filter(
    (op) =>
      (op.effect.kind === 'createRecordEffect' ||
        op.effect.kind === 'updateRecordEffect') &&
      op.inputContract?.fields?.some((f) => f.fieldId === id),
  );
  if (!writers.length)
    return 'is not a field the record’s create or edit actions write (the platform writes it)';
  // Review L1 (orchestrator ruling): an edit under change approval is applied
  // by its declared amendment writer, which sees and may post only the fields
  // it declares; a block may set a field there only when it is declared.
  if (
    writers.some(
      (op) =>
        op.effect.kind === 'updateRecordEffect' &&
        !!op.changeApproval?.writer &&
        !op.changeApproval.writer.fieldIds.includes(id),
    )
  )
    return 'is not one of the fields its approved-change amendment writes; declare it in what the amendment writes first';
  if (
    set.when === 'always' &&
    (any((op) => !!op.inputContract?.createOnlyFieldIds?.includes(id)) ||
      !writers.some((op) => op.effect.kind === 'updateRecordEffect'))
  )
    return 'can only be set when a record is created, so it can only be a default (when left empty)';
  return null;
}

/** MARKUP-1: whether a price on this record starts from `id`, as it is or
 * through what the platform works out from it. */
function startsPriceFrom(
  own: readonly LogicBlockCatalogOperation[],
  entityId: string,
  id: string,
): boolean {
  const reads = new Set(
    own.flatMap((op) =>
      (op.inputContract?.resolvedValues ?? [])
        .filter(
          (rule) =>
            rule.kind === 'start' &&
            rule.relationId === undefined &&
            // CHOICE-MEMORY-1: what was chosen before is no cost beside it.
            !rule.remembers,
        )
        .flatMap((rule) => [rule.sourceFieldId, rule.atLeastFieldId]),
    ),
  );
  if (!reads.size) return false;
  const edges = platformDerivationEdges(own, entityId);
  const reached = new Set([id]);
  for (const from of reached) {
    if (reads.has(from)) return true;
    for (const to of edges.get(from) ?? []) reached.add(to);
  }
  return false;
}

/** Every problem of every use of `block`, each naming the field. */
export function logicBlockTargetProblems(
  operations: readonly LogicBlockCatalogOperation[],
  block: Pick<LogicBlockDefinition, 'label' | 'uses'>,
  fieldOf: (fieldId: string) => LogicBlockUseField | undefined,
): string[] {
  const problems: string[] = [];
  for (const use of block.uses ?? [])
    for (const set of use.sets) {
      const problem = logicBlockTargetProblem(operations, use.entityId, set);
      if (problem) {
        const field = fieldOf(set.fieldId);
        problems.push(
          `“${block.label}” cannot set ${field ? fieldName(field) : set.fieldId}: it ${problem}.`,
        );
      }
    }
  return problems;
}

/**
 * POSTED-FREEZE-1 (review F3): no calculation reads a record's state. A move
 * without values runs no calculation, and the stepped move and the
 * no-argument re-derive are safe only because none can; Customize's apply
 * refuses the binding, and this holds the same refusal at draft and at
 * every approval of the whole candidate.
 */
export function logicBlockStateInputProblems(
  operations: readonly LogicBlockCatalogOperation[],
  block: Pick<LogicBlockDefinition, 'label' | 'uses'>,
  fieldOf: (fieldId: string) => LogicBlockUseField | undefined,
): string[] {
  const problems: string[] = [];
  for (const use of block.uses ?? [])
    for (const input of use.inputs)
      if (
        operations.some(
          (op) =>
            op.lifecycle !== 'retired' &&
            op.effect.entity?.targetId === use.entityId &&
            op.effect.kind === 'transitionStateEffect' &&
            op.effect.stateFieldId === input.fieldId,
        )
      ) {
        const field = fieldOf(input.fieldId);
        problems.push(
          `“${block.label}” cannot read ${field ? fieldName(field) : input.fieldId}: it is the record’s state, and a calculation runs only when a record’s values change.`,
        );
      }
  return problems;
}

/**
 * Review N1 (orchestrator ruling): the fields the platform calculates on
 * records of `entityId` from each field -- formulas (derived fields, by
 * operand and absence default) and quantity entries (entered amount and unit
 * to base quantity and evidence). A write re-derives these after its blocks,
 * once, in dependency order.
 */
export function platformDerivationEdges(
  operations: readonly LogicBlockCatalogOperation[],
  entityId: string,
): ReadonlyMap<string, ReadonlySet<string>> {
  const edges = new Map<string, Set<string>>();
  const add = (from: string, to: string) =>
    edges.set(from, (edges.get(from) ?? new Set()).add(to));
  for (const op of operations) {
    if (op.lifecycle === 'retired' || op.effect.entity?.targetId !== entityId)
      continue;
    for (const field of op.inputContract?.derivedFields ?? []) {
      if (field.expression)
        for (const id of derivedOperandIds(field.expression))
          add(id, field.fieldId);
      for (const id of Object.keys(field.absentAs ?? {}))
        add(id, field.fieldId);
      // CALCULATIONS-JOINT-1: a priced line is calculated from its pricing
      // inputs as much as from its gross.
      for (const id of field.pricing ? pricingFieldIds(field.pricing) : [])
        add(id, field.fieldId);
    }
    for (const entry of op.inputContract?.quantityEntries ?? []) {
      if (entry.entityId !== entityId) continue;
      for (const from of [entry.enteredFieldId, entry.enteredCodeId]) {
        add(from, entry.fieldId);
        for (const to of quantityOutputs(entry)) add(from, to);
      }
      for (const to of quantityOutputs(entry)) add(entry.fieldId, to);
      // CALCULATIONS-JOINT-1: the stock cost is converted from the price per
      // entered unit.
      if (entry.price) add(entry.price.enteredFieldId, entry.price.fieldId);
    }
  }
  return edges;
}

/**
 * Review N1 (orchestrator ruling): a calculation may not read a value the
 * platform calculates from a field a calculation on the same record type
 * sets. The block runs once, on the values before re-derivation, so it would
 * read the stale value; the cycle is refused at drafting, approval and in the
 * write hook, by label.
 */
export function logicBlockCycleProblems(
  operations: readonly LogicBlockCatalogOperation[],
  bound: readonly {
    readonly block: Pick<LogicBlockDefinition, 'label'>;
    readonly use: LogicBlockUse;
  }[],
  fieldOf: (fieldId: string) => LogicBlockUseField | undefined,
): string[] {
  const problems: string[] = [];
  const name = (id: string) => {
    const field = fieldOf(id);
    return field ? fieldName(field) : id;
  };
  for (const entityId of new Set(bound.map(({ use }) => use.entityId))) {
    const edges = platformDerivationEdges(operations, entityId);
    const here = bound.filter(({ use }) => use.entityId === entityId);
    // Every field calculated from a set field, through one formula or more.
    const reached = new Map<string, { from: string; by: string }>();
    for (const { block, use } of here)
      for (const set of use.sets) {
        const queue = [...(edges.get(set.fieldId) ?? [])];
        while (queue.length) {
          const id = queue.shift()!;
          if (reached.has(id)) continue;
          reached.set(id, { from: set.fieldId, by: block.label });
          queue.push(...(edges.get(id) ?? []));
        }
      }
    for (const { block, use } of here)
      for (const input of use.inputs) {
        const origin = reached.get(input.fieldId);
        if (origin)
          problems.push(
            `“${block.label}” reads ${name(input.fieldId)}, which the platform calculates from ${name(origin.from)}, a field “${origin.by}” sets: a calculation cannot read a value calculated from a calculation’s own result.`,
          );
      }
  }
  return problems;
}

/**
 * CALCULATIONS-JOINT-1 (M5, M4c): a line write refreshes its header's stored
 * totals, and the header's calculations run on that refresh. One that reads a
 * value computed from a total may then not change a value the lines read (no
 * line is re-derived by a line write), nor a value a formula reads together
 * with a linked record (the linked value is only read again when the header is
 * saved). Refused at drafting and approval, by label; the write hook refuses
 * the one line write that would do it.
 */
export function logicBlockTotalProblems(
  operations: readonly LogicBlockCatalogOperation[],
  bound: readonly {
    readonly block: Pick<LogicBlockDefinition, 'label'>;
    readonly use: LogicBlockUse;
  }[],
  fieldOf: (fieldId: string) => LogicBlockUseField | undefined,
): string[] {
  const problems: string[] = [];
  const name = (id: string) => {
    const field = fieldOf(id);
    return field ? fieldName(field) : id;
  };
  for (const entityId of new Set(bound.map(({ use }) => use.entityId))) {
    const own = operations.filter(
      (op) =>
        op.lifecycle !== 'retired' && op.effect.entity?.targetId === entityId,
    );
    const formulas = own.flatMap((op) => op.inputContract?.derivedFields ?? []);
    const edges = platformDerivationEdges(operations, entityId);
    const here = bound.filter(({ use }) => use.entityId === entityId);
    const spread = (from: Iterable<string>) => {
      const out = new Set(from);
      for (const id of out) for (const to of edges.get(id) ?? []) out.add(to);
      return out;
    };
    // Every field a line write can change: computed from a total, or set by
    // a calculation that reads such a field.
    let moved = spread(
      formulas.filter((f) => f.totals?.length).map((f) => f.fieldId),
    );
    if (!moved.size) continue;
    for (let size = -1; size !== moved.size;) {
      size = moved.size;
      for (const { use } of here)
        if (use.inputs.some(({ fieldId }) => moved.has(fieldId)))
          moved = spread([...moved, ...use.sets.map((set) => set.fieldId)]);
    }
    const readByLines = new Set(
      own.flatMap((op) =>
        (op.inputContract?.headerDependents ?? []).flatMap((d) => d.fieldIds),
      ),
    );
    for (const { block, use } of here) {
      const input = use.inputs.find(({ fieldId }) => moved.has(fieldId));
      if (!input) continue;
      for (const set of use.sets) {
        const reached = spread([set.fieldId]);
        const opening = `“${block.label}” reads ${name(input.fieldId)}, which is computed from the record’s lines, and sets ${name(set.fieldId)}, `;
        const line = [...reached].find((id) => readByLines.has(id));
        if (line) {
          problems.push(
            `${opening}${line === set.fieldId ? 'which' : `from which ${name(line)} is calculated, which`} the lines read: changing a line would leave the other lines out of date.`,
          );
          continue;
        }
        const linked = formulas.find(
          (f) =>
            reached.has(f.fieldId) &&
            !!f.expression &&
            termHeaderReads(f.expression).length > 0,
        );
        if (linked)
          problems.push(
            `${opening}from which ${name(linked.fieldId)} is calculated with a linked record’s value: changing a line would read the linked record again without saving this one. Read the linked value into its own field first.`,
          );
      }
    }
  }
  return problems;
}

/** How the audit classifies a value a block set, from the actions that write it. */
export function logicBlockSetClassification(
  operations: readonly LogicBlockCatalogOperation[],
  field: Pick<LogicBlockUseField, 'fieldId' | 'classification'> | undefined,
  fieldId: string,
): 'PUBLIC' | 'INTERNAL' {
  for (const op of operations)
    for (const entry of op.inputContract?.fields ?? [])
      if (entry.fieldId === fieldId)
        return entry.classification === 'PUBLIC' ? 'PUBLIC' : 'INTERNAL';
  return field?.classification === 'public' ? 'PUBLIC' : 'INTERNAL';
}
