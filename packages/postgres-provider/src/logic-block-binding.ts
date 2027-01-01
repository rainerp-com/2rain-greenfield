import { mustBeGiven } from '@north-star/canonical-model';
import type {
  LogicBlockDefinition,
  LogicBlockPort,
  LogicBlockUse,
} from '@north-star/canonical-model';

import {
  BUSY_WORDS,
  caughtWords,
  heldToItsRing,
  neededWords,
} from './code-ring-held.js';
import type { LogicBlockEvaluation } from './logic-block-runtime.js';

/**
 * SANDBOXED-LOGIC-2: the host side of an approved block used on an
 * owner-built record. On a save it reads the bound fields as the save leaves
 * them, runs the block (through `evaluate`, the isolate), re-validates every
 * returned value against its field and declared bounds, and returns the
 * values to add to the save's own change. It never writes and holds no
 * handle that could: the caller stores the values with the rest of the save,
 * after every check that save passes. Posting reads the stored value only.
 */
export interface LogicBlockFieldShape {
  readonly fieldId: string;
  readonly label?: string;
  readonly presence?: string;
  readonly classification?: string;
  readonly entity: { readonly targetId: string };
  readonly lifecycle?: string;
  readonly fieldType: {
    readonly kind: string;
    readonly maximumLength?: number;
    readonly precision?: number;
    readonly scale?: number;
    readonly options?: readonly { readonly optionId: string }[];
  };
}

export interface LogicBlockDefinitionSlice {
  readonly logicBlocks?: readonly LogicBlockDefinition[];
  readonly fields?: readonly LogicBlockFieldShape[];
  /** RING-1: what each record type a program in a ring is used on is called. */
  readonly entities?: readonly {
    readonly entityId: string;
    readonly label?: string;
  }[];
}

export type LogicBlockUseRefusalCode =
  | 'MODULE_LOGIC_BLOCK_REFUSED'
  | 'MODULE_LOGIC_VALUE_INVALID'
  | 'MODULE_LOGIC_GUARD_REFUSED'
  // RING-1: its sentence holds labels and words of the design, never a value.
  | 'MODULE_LOGIC_RING_REFUSED';

export class LogicBlockUseRefusal extends Error {
  constructor(
    readonly code: LogicBlockUseRefusalCode,
    message: string,
    readonly fieldId: string | null,
  ) {
    super(message);
    this.name = 'LogicBlockUseRefusal';
  }
}

export interface LogicBlockBound {
  readonly block: LogicBlockDefinition;
  readonly use: LogicBlockUse;
  readonly fields: ReadonlyMap<string, LogicBlockFieldShape>;
  /** RING-1: what the record type is called, for a program in a ring. */
  readonly type?: string;
}

/** The approved calculations used on `entityId`, in definition (ID) order. A
 * company rule is none of them: it never runs on a save (COMPANY-RULES-1). */
export function logicBlocksUsedOn(
  definition: LogicBlockDefinitionSlice,
  entityId: string,
): LogicBlockBound[] {
  const fields = new Map(
    (definition.fields ?? [])
      .filter(
        (field) =>
          field.entity.targetId === entityId && field.lifecycle !== 'retired',
      )
      .map((field) => [field.fieldId, field] as const),
  );
  const type = definition.entities?.find(
    (one) => one.entityId === entityId,
  )?.label;
  const bound: LogicBlockBound[] = [];
  for (const block of definition.logicBlocks ?? [])
    for (const use of block.uses ?? [])
      if (use.entityId === entityId && !use.proposes)
        bound.push({ block, use, fields, ...(type && { type }) });
  return bound;
}

const DECIMAL_KINDS = new Set([
  'exactDecimalFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);
const CANONICAL_DECIMAL = /^(-?)(0|[1-9]\d*)(?:\.(\d*[1-9]))?$/u;
const STORED_DECIMAL = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?$/u;

/** A stored field value as the block's port reads it, or why it cannot. */
export function readPort(
  port: LogicBlockPort,
  field: LogicBlockFieldShape,
  value: unknown,
  places: number,
): { value: unknown } | string {
  const kind = field.fieldType.kind;
  // SANDBOXED-LOGIC-2 (owner ruling 1): an empty field gives an optional
  // input null; a required input still refuses the save while it is empty.
  if (value === null || value === undefined || value === '')
    return port.type !== 'rows' && port.optional
      ? { value: null }
      : 'needs a value';
  switch (port.type) {
    case 'integer': {
      if (typeof value !== 'string') return 'is not a number';
      if (
        kind === 'integerFieldType' &&
        places === 0 &&
        /^-?\d+$/u.test(value)
      ) {
        const number = Number(value);
        return Number.isSafeInteger(number)
          ? { value: number }
          : 'is too large';
      }
      if (!DECIMAL_KINDS.has(kind)) return 'is not a number field';
      // A stored value may carry its column's trailing zeros (100.00).
      const match = STORED_DECIMAL.exec(value);
      if (!match) return 'is not a number';
      const [, sign, whole] = match;
      const fraction = (match[3] ?? '').replace(/0+$/u, '');
      if (fraction.length > places)
        return `has more than ${String(places)} decimal places`;
      const scaled = Number(`${sign!}${whole!}${fraction.padEnd(places, '0')}`);
      return Number.isSafeInteger(scaled) ? { value: scaled } : 'is too large';
    }
    case 'text':
      return typeof value === 'string' &&
        (kind === 'textFieldType' ||
          kind === 'enumFieldType' ||
          kind === 'dateFieldType')
        ? { value }
        : 'is not text';
    case 'date':
      return typeof value === 'string' && kind === 'dateFieldType'
        ? { value }
        : 'is not a date field';
    case 'boolean':
      return typeof value === 'boolean' && kind === 'booleanFieldType'
        ? { value }
        : 'is not a yes-or-no field';
    case 'rows':
      return 'is a list';
  }
}

export function decimalText(units: number, places: number): string {
  const negative = units < 0;
  const digits = String(Math.abs(units)).padStart(places + 1, '0');
  const whole = digits.slice(0, digits.length - places);
  const fraction = digits.slice(digits.length - places).replace(/0+$/u, '');
  const text = fraction ? `${whole}.${fraction}` : whole;
  return negative && text !== '0' ? `-${text}` : text;
}

function decimalFits(text: string, precision: number, scale: number): boolean {
  const match = CANONICAL_DECIMAL.exec(text);
  if (!match) return false;
  const [, , whole, fraction = ''] = match;
  const wholeDigits = whole === '0' ? 0 : whole!.length;
  return fraction.length <= scale && wholeDigits <= precision - scale;
}

/**
 * A returned value as its field stores it, re-validated against the field's
 * declared type, precision, scale, length and choices and the use's bounds;
 * the reason otherwise. Nothing is stored that this refuses.
 */
export function logicBlockStoredValue(
  set: LogicBlockUse['sets'][number],
  port: LogicBlockPort,
  field: LogicBlockFieldShape,
  value: unknown,
): { value: string | boolean } | string {
  const type = field.fieldType;
  switch (port.type) {
    case 'integer': {
      if (typeof value !== 'number' || !Number.isSafeInteger(value))
        return 'is not a whole number';
      if (set.minimum !== undefined && value < set.minimum)
        return `is below its minimum ${String(set.minimum)}`;
      if (set.maximum !== undefined && value > set.maximum)
        return `is above its maximum ${String(set.maximum)}`;
      const places = set.decimals ?? 0;
      if (type.kind === 'integerFieldType')
        return places === 0
          ? { value: String(value) }
          : 'has decimal places but its field holds whole numbers';
      if (!DECIMAL_KINDS.has(type.kind)) return 'does not fit a number field';
      const text = decimalText(value, places);
      return decimalFits(text, type.precision ?? 0, type.scale ?? 0)
        ? { value: text }
        : `does not fit its field (${String(type.precision)} digits, ${String(type.scale)} decimal places)`;
    }
    case 'text':
      if (typeof value !== 'string') return 'is not text';
      if (type.kind === 'textFieldType')
        return [...value].length <= (type.maximumLength ?? 0)
          ? { value }
          : 'is longer than its field';
      if (type.kind === 'enumFieldType')
        return type.options?.some(({ optionId }) => optionId === value)
          ? { value }
          : 'is not one of its field’s choices';
      return 'does not fit a text field';
    case 'date':
      return typeof value === 'string' && type.kind === 'dateFieldType'
        ? { value }
        : 'does not fit a date field';
    case 'boolean':
      return typeof value === 'boolean' && type.kind === 'booleanFieldType'
        ? { value }
        : 'does not fit a yes-or-no field';
    case 'rows':
      return 'is a list';
  }
}

/**
 * SANDBOXED-LOGIC-2 (review S3): whether `next` is what the field already
 * stores. A stored decimal carries its column's trailing zeros (400.00), so
 * decimals compare as their canonical text.
 */
function storesSame(
  field: LogicBlockFieldShape,
  stored: unknown,
  next: string | boolean,
): boolean {
  if (typeof next === 'boolean' || typeof stored !== 'string')
    return stored === next;
  if (!DECIMAL_KINDS.has(field.fieldType.kind)) return stored === next;
  const match = STORED_DECIMAL.exec(stored);
  if (!match) return false;
  const fraction = (match[3] ?? '').replace(/0+$/u, '');
  const text = `${match[1]!}${match[2]!}${fraction ? `.${fraction}` : ''}`;
  return (text === '-0' ? '0' : text) === next;
}

type Tail<All extends readonly unknown[]> = All extends readonly [
  unknown,
  ...infer Rest,
]
  ? Rest
  : never;

/** Nothing a person would read: blanks count as nothing, as where they save. */
export const blank = (value: unknown): boolean =>
  empty(value) || (typeof value === 'string' && value.trim() === '');
function empty(value: unknown): boolean {
  return value === undefined || value === null || value === '';
}

/**
 * Run every block used on this save, in order, and return the values to add
 * to its change. `values` is the record as the save leaves it (the prior row
 * merged with the submitted change); each block reads what earlier blocks
 * set. A refusal names the field and stops the save before anything is
 * stored.
 */
export async function applyLogicBlockUses(input: {
  readonly bound: readonly LogicBlockBound[];
  readonly create: boolean;
  readonly values: Readonly<Record<string, unknown>>;
  readonly submitted: Readonly<Record<string, unknown>>;
  /** The stored row an edit, move or re-derivation starts from; null on create. */
  readonly prior: Readonly<Record<string, unknown>> | null;
  readonly hasColumn: (fieldId: string) => boolean;
  /**
   * Owner ruling 2: why the platform will not let a block fill this field
   * (it computes, numbers, moves or writes it itself); null when it may.
   */
  readonly targetProblem: (set: LogicBlockUse['sets'][number]) => string | null;
  readonly evaluate: (
    block: LogicBlockDefinition,
    readable: Readonly<Record<string, unknown>>,
  ) => Promise<LogicBlockEvaluation>;
}): Promise<Record<string, string | boolean>> {
  const values: Record<string, unknown> = { ...input.values };
  const added: Record<string, string | boolean> = {};
  for (const { block, use, fields, type } of input.bound) {
    const { ring } = block;
    const caught = (...at: Tail<Parameters<typeof caughtWords>>) =>
      new LogicBlockUseRefusal(
        'MODULE_LOGIC_RING_REFUSED',
        caughtWords(block, ...at),
        null,
      );
    const field = (fieldId: string) => {
      const found = fields.get(fieldId);
      if (!found || !input.hasColumn(fieldId))
        throw new LogicBlockUseRefusal(
          'MODULE_LOGIC_BLOCK_REFUSED',
          `The calculation “${block.label}” uses a field this record does not have.`,
          fieldId,
        );
      return found;
    };
    const sets = use.sets.filter(
      (set) =>
        set.when === 'always' ||
        (input.create && empty(input.submitted[set.fieldId])),
    );
    if (!sets.length && !use.guards.length) continue;
    const readable: Record<string, unknown> = {};
    for (const binding of use.inputs) {
      const port = block.inputs.find(({ key }) => key === binding.port)!;
      // RING-1: what it never stated it does not get to read.
      if (ring && !ring.reads.includes(binding.fieldId))
        throw caught('readsUnstated');
      const source = field(binding.fieldId);
      if (
        ring?.needs.includes(binding.fieldId) &&
        blank(values[binding.fieldId])
      )
        throw new LogicBlockUseRefusal(
          'MODULE_LOGIC_RING_REFUSED',
          neededWords(block, source.label ?? port.label, type),
          binding.fieldId,
        );
      const read = readPort(
        port,
        source,
        values[binding.fieldId],
        binding.decimals ?? 0,
      );
      if (typeof read === 'string')
        throw new LogicBlockUseRefusal(
          'MODULE_LOGIC_BLOCK_REFUSED',
          `The calculation “${block.label}” cannot run: ${port.label} ${read}.`,
          binding.fieldId,
        );
      readable[binding.port] = read.value;
    }
    const evaluation = await input.evaluate(block, readable);
    if (ring) {
      const held = heldToItsRing(block, use, ring, evaluation);
      if (held.kind === 'busy')
        throw new LogicBlockUseRefusal(
          'MODULE_LOGIC_RING_REFUSED',
          BUSY_WORDS,
          null,
        );
      if (held.kind === 'caught') throw caught(held.at, held.port);
      if (held.kind === 'saidNo') {
        const { says, helps } = held.refusal;
        const here =
          helps.kind === 'change'
            ? helps.fieldIds.find((id) => fields.has(id))
            : undefined;
        throw new LogicBlockUseRefusal(
          'MODULE_LOGIC_RING_REFUSED',
          says,
          here ?? null,
        );
      }
    }
    if (evaluation.status !== 'evaluated')
      throw new LogicBlockUseRefusal(
        'MODULE_LOGIC_BLOCK_REFUSED',
        `The calculation “${block.label}” was refused: ${evaluation.message}`,
        null,
      );
    for (const guard of use.guards)
      if (evaluation.values[guard.port] !== true)
        throw new LogicBlockUseRefusal(
          'MODULE_LOGIC_GUARD_REFUSED',
          guard.message,
          null,
        );
    for (const set of sets) {
      const port = block.outputs.find(({ key }) => key === set.port)!;
      const target = field(set.fieldId);
      const owned = input.targetProblem(set);
      if (owned)
        throw new LogicBlockUseRefusal(
          'MODULE_LOGIC_BLOCK_REFUSED',
          `The calculation “${block.label}” cannot set ${target.label ? `“${target.label}”` : set.fieldId}: it ${owned}.`,
          set.fieldId,
        );
      const stored = logicBlockStoredValue(
        set,
        port as LogicBlockPort,
        target,
        evaluation.values[set.port],
      );
      if (typeof stored === 'string')
        throw new LogicBlockUseRefusal(
          'MODULE_LOGIC_VALUE_INVALID',
          `The calculation “${block.label}” gave ${port.label} a value that ${stored}.`,
          set.fieldId,
        );
      values[set.fieldId] = stored.value;
      // Review S3: a value the field already stores is not part of the
      // change (no audit row, and no edit of a field a state locks).
      if (
        input.prior &&
        !Object.hasOwn(input.submitted, set.fieldId) &&
        storesSame(target, input.prior[set.fieldId], stored.value)
      )
        continue;
      // LOGIC-MUST-1: what a person may not leave empty, a calculation may not
      // empty. Blank text counts as empty, as it does when a person saves.
      if (
        mustBeGiven(target) &&
        typeof stored.value === 'string' &&
        stored.value.trim() === ''
      )
        throw new LogicBlockUseRefusal(
          'MODULE_LOGIC_VALUE_INVALID',
          ring
            ? caughtWords(block, 'emptiesAMust', set.port)
            : `The calculation “${block.label}” gave ${port.label} a value that is empty, but ${target.label ? `“${target.label}”` : set.fieldId} must be filled.`,
          set.fieldId,
        );
      added[set.fieldId] = stored.value;
    }
  }
  return added;
}
