import type { LogicBlockDefinition, LogicBlockUse } from './logic-block.js';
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
    readonly derivedFields?: readonly { readonly fieldId: string }[];
    readonly resolvedValues?: readonly { readonly fieldId: string }[];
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
  const writers = own.filter(
    (op) =>
      (op.effect.kind === 'createRecordEffect' ||
        op.effect.kind === 'updateRecordEffect') &&
      op.inputContract?.fields?.some((f) => f.fieldId === id),
  );
  if (!writers.length)
    return 'is not a field the record’s create or edit actions write (the platform writes it)';
  if (
    set.when === 'always' &&
    (any((op) => !!op.inputContract?.createOnlyFieldIds?.includes(id)) ||
      !writers.some((op) => op.effect.kind === 'updateRecordEffect'))
  )
    return 'can only be set when a record is created, so it can only be a default (when left empty)';
  return null;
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
