/**
 * BANK-RULES-1: "a row of a source fits this condition, so make this". A company
 * says it for the rows of any source of `engine-sources.ts` that names what its
 * rows are (`carries`), or for the records of any list of its own. What is made
 * is a record of any type of the design, with its lines, and then the type's own
 * acts on it. This file knows no bank, no journal and no type by name.
 *
 * It stands in the design (`rowRules`). A rule without a condition fits no row
 * by itself: it is only offered to a person at a row.
 */
import { z } from 'zod';

import {
  conditionReads,
  PLAIN_CONDITION_SCALARS,
  conditionSchema,
  type Condition,
} from './condition.js';
import { stepsOfMove } from './merged-steps.js';
import { active, rows, target, type Json } from './record-fact.js';

/** An older runtime would drop a rule and say nothing (provisional number). */
export const ROW_RULE_OPERATION_READER = 305;
export const ROW_RULES_MOST = 200;
export const ROW_RULE_PARTS = 20;
export const ROW_RULE_AMOUNT = /^(?:0|[1-9]\d{0,14})(?:\.\d{1,6})?$/u;
export const ROW_RULE_PERCENT = /^(?:0|[1-9]\d{0,2})(?:\.\d{1,6})?$/u;

/** Which way the amount of a row goes: out is below nothing. */
export type RowDirection = 'out' | 'in';

/** Where one field of what is made gets its value. */
export type RowValue =
  /** A column of the row, as it stands there. */
  | {
      readonly from: 'column';
      readonly columnId: string;
      /** What stands there where the row says nothing. */
      readonly or?: string;
    }
  /** The same for every row, as the field stores it. */
  | { readonly from: 'fixed'; readonly value: string }
  /** One of two, by the way the amount of the row goes. */
  | { readonly from: 'direction'; readonly out: string; readonly in: string }
  /** The day the row is of. */
  | { readonly from: 'day' }
  /** The amount of the row, without its sign. */
  | { readonly from: 'size' };
export interface RowField {
  /** A field, or a link of the type; a link takes the ID of a record. */
  readonly fieldId: string;
  readonly value: RowValue;
}
/** How much of the row's amount a part takes; the last one takes what is left. */
export type RowTake =
  /** Never of a row in another currency. */
  | {
      readonly kind: 'amount';
      readonly amount: string;
      readonly currency: string;
    }
  | { readonly kind: 'share'; readonly percent: string }
  /** So much percent a year, a month's part of it, of a figure of another
   * source as it stood at the end of the day before the row. */
  | {
      readonly kind: 'rate';
      readonly percent: string;
      readonly over: number;
      readonly of: {
        readonly sourceId: string;
        readonly columnId: string;
        /** The one row that is meant: this column has this value. */
        readonly where: { readonly columnId: string; readonly value: string };
      };
    }
  | { readonly kind: 'rest' };
export interface RowPart {
  readonly take: RowTake;
  readonly fields: readonly RowField[];
}
export interface RowMake {
  readonly entityId: string;
  readonly fields: readonly RowField[];
  readonly lines?: {
    /** The link of a line to the record. */
    readonly relationId: string;
    readonly amountFieldId: string;
    readonly numberFieldId?: string;
    /** A line of its own with the whole amount: the account the row is of. */
    readonly whole?: readonly RowField[];
    readonly parts: readonly RowPart[];
    /** What a person says of each part, where they put them together: a field,
     * and beside it one record, by the link of its type. */
    readonly asks?: {
      readonly fieldId: string;
      readonly linkIds?: readonly string[];
    };
  };
  /** The type's own acts, in order; each has its own right and its own undo. */
  readonly then: readonly string[];
}
export interface RowRule {
  readonly ruleId: string;
  readonly label: string;
  readonly sourceId: string;
  /** Which way; where the source has an amount with a sign, a rule says it. */
  readonly direction?: RowDirection;
  /** Of the size of the amount: exactly this, or at most this. */
  readonly amount?: {
    readonly is: 'equal' | 'atMost';
    readonly value: string;
    readonly currency: string;
  };
  /** What else of the row has to be so. */
  readonly when?: Condition;
  /** One row in a week or a month: when another one fits, a person is asked. */
  readonly once?: 'week' | 'month';
  /** It may go without a person, when nothing else is possible. */
  readonly alone?: true;
  readonly make: RowMake;
}

const id = PLAIN_CONDITION_SCALARS.canonicalId;
const text = z.string().max(2_000);
const value = z.discriminatedUnion('from', [
  z.strictObject({
    from: z.literal('column'),
    columnId: id,
    or: text.optional(),
  }),
  z.strictObject({ from: z.literal('fixed'), value: text }),
  z.strictObject({ from: z.literal('direction'), out: text, in: text }),
  z.strictObject({ from: z.literal('day') }),
  z.strictObject({ from: z.literal('size') }),
]) as unknown as z.ZodType<RowValue>;
const fields = z
  .array(z.strictObject({ fieldId: id, value }))
  .max(60)
  .refine(
    (all) => new Set(all.map((one) => one.fieldId)).size === all.length,
    'rowRules: a field is filled in once',
  );
const take: z.ZodType<RowTake> = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('amount'),
    amount: z.string().regex(ROW_RULE_AMOUNT),
    currency: PLAIN_CONDITION_SCALARS.currencyCode,
  }),
  z.strictObject({
    kind: z.literal('share'),
    percent: z.string().regex(ROW_RULE_PERCENT),
  }),
  z.strictObject({
    kind: z.literal('rate'),
    percent: z.string().regex(ROW_RULE_PERCENT),
    over: z.int().min(1).max(366),
    of: z.strictObject({
      sourceId: id,
      columnId: id,
      where: z.strictObject({ columnId: id, value: text }),
    }),
  }),
  z.strictObject({ kind: z.literal('rest') }),
]);
const parts = z
  .array(z.strictObject({ take, fields }))
  .min(1)
  .max(ROW_RULE_PARTS)
  .refine(
    (all) =>
      all.every(
        ({ take: one }, at) =>
          (one.kind === 'rest') === (at === all.length - 1),
      ),
    'rowRules: the last part takes what is left, and no other',
  );

export const RowRuleSchema = z.strictObject({
  ruleId: id,
  label: z.string().min(1).max(80),
  sourceId: id,
  direction: z.enum(['out', 'in']).optional(),
  amount: z
    .strictObject({
      is: z.enum(['equal', 'atMost']),
      value: z
        .string()
        .regex(ROW_RULE_AMOUNT)
        .refine((one) => Number(one) > 0),
      currency: PLAIN_CONDITION_SCALARS.currencyCode,
    })
    .optional(),
  when: conditionSchema(PLAIN_CONDITION_SCALARS).optional(),
  once: z.enum(['week', 'month']).optional(),
  alone: z.literal(true).optional(),
  make: z.strictObject({
    entityId: id,
    fields,
    lines: z
      .strictObject({
        relationId: id,
        amountFieldId: id,
        numberFieldId: id.optional(),
        whole: fields.optional(),
        parts,
        asks: z
          .strictObject({
            fieldId: id,
            linkIds: z.array(id).min(1).max(100).optional(),
          })
          .optional(),
      })
      .optional(),
    then: z.array(id).max(6),
  }),
}) as unknown as z.ZodType<RowRule>;

export const rowRuleSchemas = {
  rowRules: z
    .array(RowRuleSchema)
    .min(1)
    .max(ROW_RULES_MOST)
    .refine(
      (all) => new Set(all.map((one) => one.ruleId)).size === all.length,
      'rowRules: one entry for each rule',
    )
    .optional(),
};

export const rowRulesIn = (def: unknown): readonly RowRule[] =>
  rows(def, 'rowRules') as unknown as readonly RowRule[];
export const declaresRowRules = (def: unknown): boolean =>
  rowRulesIn(def).length > 0;

/** Every source a release's rules read: their rows, and figures of others. */
export const sourcesOfRules = (all: readonly RowRule[]): readonly string[] => [
  ...new Set(
    all.flatMap(({ sourceId, make }) => [
      sourceId,
      ...(make.lines?.parts ?? []).flatMap(({ take: one }) =>
        one.kind === 'rate' ? [one.of.sourceId] : [],
      ),
    ]),
  ),
];

/** Whether a rule fits rows by itself; else a person takes it at a row. */
export const fitsRows = ({ direction, amount, when }: RowRule): boolean =>
  direction !== undefined || amount !== undefined || when !== undefined;

/**
 * Why a rule may not go without a person, whatever a row looks like, or null.
 * An amount alone fits a stranger's payment too, and one without a direction
 * fits the money that comes back.
 */
export function neverAlone(rule: RowRule, signed: boolean): string | null {
  if (signed && !rule.direction)
    return 'Say whether it is for money out or money in.';
  if (signed && !rule.amount)
    return 'Say the amount, or the most it may be. Without one it would book any amount by itself.';
  return rule.when && conditionReads(rule.when).length
    ? null
    : 'Say one thing more than the amount: words of the row, a number, or who it is from.';
}

// ---- What can be done with a record, and how it is taken back ----------------

/** How an act of a rule is taken back: its own opposite in the books, or with
 * the record, which is archived. */
export type RowActUndo = 'reverse' | 'archive';
export interface RowAct {
  readonly operationId: string;
  readonly label: string;
  readonly undo: RowActUndo;
  /** It writes the books. */
  readonly posts: boolean;
}
type Effect = {
  readonly kind?: string;
  readonly entity?: { readonly targetId?: string };
  /** Of a release: what the move does to other records. */
  readonly linkedSteps?: readonly unknown[];
};
const effectOf = (op: Json) => (op.effect ?? {}) as Effect;
/** Everything an act may carry that the undo here does not take back. */
const WRITES_MORE = [
  'openItem',
  'documentGeneration',
  'booking',
  'custody',
  'stockBinding',
  'stagedChangeWriter',
  'changeApproval',
  'timeClock',
  'opens',
] as const;
const JOURNAL = 'northstar.ledger:capability.general_ledger';

/** The live operation of a type with this effect. */
const operationOf = (
  all: readonly Json[],
  entityId: string,
  kind: string,
): string | undefined => {
  const found = all.find(
    (op) =>
      active(op) &&
      effectOf(op).kind === kind &&
      effectOf(op).entity?.targetId === entityId,
  )?.operationId;
  return found === undefined ? undefined : String(found);
};
export const createOf = (all: readonly Json[], entityId: string) =>
  operationOf(all, entityId, 'createRecordEffect');
export const archiveOf = (all: readonly Json[], entityId: string) =>
  operationOf(all, entityId, 'archiveRecordEffect');

/**
 * The acts of a type a rule can do, each with its undo. An act without one, or
 * that sends, moves stock, bills or asks for an approval, is not among them. The
 * same answer from a design and from the operations of a release.
 */
export function rowActs(
  operations: readonly Json[],
  entityId: string,
  /** Of a design, which names the type of a move by its transition alone. */
  moveOf: (operation: Json) => Effect | null = effectOf,
): readonly RowAct[] {
  const archive = archiveOf(operations, entityId);
  return operations.flatMap((op): RowAct[] => {
    if (!active(op) || WRITES_MORE.some((one) => op[one] !== undefined))
      return [];
    const named = {
      operationId: String(op.operationId),
      label: String(op.label ?? op.operationId),
    };
    const posting = op.documentPosting as
      | {
          readonly engine?: string;
          readonly header?: { readonly entity?: string };
        }
      | undefined;
    if (posting)
      return posting.engine === JOURNAL && posting.header?.entity === entityId
        ? [{ ...named, undo: 'reverse', posts: true }]
        : [];
    const effect = moveOf(op);
    if (!effect) return [];
    // What it does to other records no undo of this one takes back.
    if (effect.linkedSteps?.length) return [];
    return effect.kind === 'transitionStateEffect' &&
      effect.entity?.targetId === entityId &&
      archive !== undefined
      ? [{ ...named, undo: 'archive', posts: false }]
      : [];
  });
}

/** The same of a design, where a move is known by its transition. */
export const rowActsIn = (
  def: unknown,
  entityId: string,
): readonly RowAct[] => {
  const moves = new Map(
    rows(def, 'stateMachines')
      .filter((one) => active(one) && target(one.entity) === entityId)
      .flatMap((one) =>
        rows(one, 'transitions').map(
          (move) => [String(move.transitionId), move] as const,
        ),
      ),
  );
  return rowActs(rows(def, 'operations'), entityId, (op) => {
    const move = moves.get(
      String(target((op.effect as Json | undefined)?.transition)),
    );
    return !move ||
      move.approval !== undefined ||
      stepsOfMove(def as never, move).length
      ? null
      : { ...effectOf(op), entity: { targetId: entityId } };
  });
};

/** Whether each record of a type belongs to one company: only such a record is
 * made of a row. A shared one would be one company's to take back for all. */
export const ofOneCompany = (def: unknown, entityId: string): boolean =>
  rows(def, 'queries').some(
    (one) =>
      active(one) &&
      one.queryType === 'get' &&
      target(one.sourceEntity) === entityId &&
      one.legalEntityScope !== undefined,
  );

/** What a condition on the stage alone says of this one; null: it asks for
 * something else, which nobody knows before there is a record. */
function inStage(when: Json, fieldId: string, stage: string): boolean | null {
  const terms = () =>
    rows(when, 'terms').map((one) => inStage(one, fieldId, stage));
  switch (when.kind) {
    case 'fieldComparisonPredicate': {
      if (target(when.field) !== fieldId) return null;
      const same = (when.value as Json).value === stage;
      return when.operator === 'equals'
        ? same
        : when.operator === 'notEquals'
          ? !same
          : null;
    }
    case 'allPredicate':
      return terms().includes(false) ? false : null;
    case 'anyPredicate': {
      const all = terms();
      return all.length > 0 && all.every((one) => one === false) ? false : null;
    }
    case 'notPredicate': {
      const one = inStage(when.term as Json, fieldId, stage);
      return one === null ? null : !one;
    }
    default:
      return null;
  }
}
/** Whether what a rule makes can still be removed where its last step leaves it. */
function removedAfter(def: unknown, { entityId, then }: RowMake): boolean {
  const machine = rows(def, 'stateMachines').find(
    (one) => active(one) && target(one.entity) === entityId,
  );
  const operations = rows(def, 'operations');
  const remove = operations.find(
    (op) => op.operationId === archiveOf(operations, entityId),
  );
  if (!machine || !remove?.precondition) return true;
  const last = operations.find((op) => op.operationId === then.at(-1));
  const move = rows(machine, 'transitions').find(
    (one) => one.transitionId === target((last?.effect as Json)?.transition),
  );
  const stage = target(move ? move.toState : machine.initialState);
  // A design names the field of its stages itself, or it has the usual name.
  const [namespace, name] = String(machine.machineId).split(':');
  const fieldId =
    (machine.stateField as Json | undefined)?.fieldId ??
    `${namespace!}:derived_state_field.${name!}`;
  return inStage(remove.precondition as Json, String(fieldId), stage) !== false;
}

/** Why a rule cannot be made of this design, in the owner's words, or null. */
export function rowRuleProblem(
  def: unknown,
  rule: RowRule,
  signed: boolean,
): string | null {
  const operations = rows(def, 'operations');
  const { make } = rule;
  const type = rows(def, 'entities').find(
    (one) => active(one) && one.entityId === make.entityId,
  );
  if (!type) return 'What it makes is no record type of yours.';
  const label = String(type.label ?? 'This type');
  if (!createOf(operations, make.entityId))
    return `${label} cannot be made by anybody, so no rule makes one.`;
  if (!ofOneCompany(def, make.entityId))
    return `${label} is shared by all your companies, so no rule makes one.`;
  const acts = new Map(
    rowActsIn(def, make.entityId).map((one) => [one.operationId, one]),
  );
  const unknown = make.then.find((one) => !acts.has(one));
  if (unknown !== undefined)
    return `“${String(
      operations.find((op) => op.operationId === unknown)?.label ?? unknown,
    )}” cannot be taken back by one press, so a rule does not do it.`;
  if (
    !make.then.some((one) => acts.get(one)!.undo === 'reverse') &&
    !archiveOf(operations, make.entityId)
  )
    return `${label} cannot be removed again, so the undo of a rule would not run. Give the type a Remove first.`;
  if (
    !make.then.some((one) => acts.get(one)!.undo === 'reverse') &&
    !removedAfter(def, make)
  )
    return `${label} cannot be removed any more in the stage where the last step leaves it, so the undo of a rule would not run. Leave that step out, or let Remove be used in that stage too.`;
  const known = new Map(
    rows(def, 'fields')
      .filter(active)
      .map((one) => [String(one.fieldId), target(one.entity)]),
  );
  for (const one of rows(def, 'relations').filter(active))
    known.set(String(one.relationId), target(one.sourceEntity));
  const strange = (of: string, all: readonly RowField[]) =>
    all.find(({ fieldId }) => known.get(fieldId) !== of);
  if (strange(make.entityId, make.fields)) return `${label} has no such field.`;
  const { lines } = make;
  if (lines) {
    const line = rows(def, 'relations').find(
      (one) =>
        active(one) &&
        one.relationId === lines.relationId &&
        target(one.targetEntity) === make.entityId,
    );
    const of = line && target(line.sourceEntity);
    if (!of || !createOf(operations, of)) return `${label} has no such lines.`;
    if (
      known.get(lines.amountFieldId) !== of ||
      [
        ...(lines.whole ? [lines.whole] : []),
        ...lines.parts.map((p) => p.fields),
      ].some((all) => strange(of, all))
    )
      return `The lines of ${label} have no such field.`;
    if (!signed) return 'Only a row with an amount can be split over lines.';
  }
  if (rule.alone) return neverAlone(rule, signed);
  return null;
}
