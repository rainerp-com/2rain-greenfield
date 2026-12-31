/**
 * APPROVE-BY-AMOUNT-1: who must approve from which amount, in which order.
 *
 * An approval may name the amount of its record and up to three steps, each
 * with the amount above which it is asked and who then approves. What the
 * record adds up to is one of three things, all read from the record's own
 * rows, which the approval's image already covers:
 *  - `field`: one of its stored amounts;
 *  - `total`: a total its page shows, made only of its own lines and amounts;
 *  - `orderTotal`: the total an order page works out from its priced lines,
 *    taxes and charges;
 *  - `lines` (BILL-CONTROL-1): what its lines add up to before tax, where the
 *    record's own subtotal is written only by the act that is approved.
 * Never a figure of other records or of clocked time: it could change without
 * a change of the record, after somebody said yes. Nor one that asks TODAY,
 * itself or through a value it reads: it changes overnight.
 */
import type { DerivedTerm } from './line-totals.js';
import { derivedOperandIds, termReadsToday } from './line-totals.js';
import type { CompiledApprovalLines, LineOver } from './approval-lines.js';
import type {
  CompiledInOrder,
  CompiledStepOrder,
  StepNow,
} from './approval-steps.js';
import { recordReadQuery } from './record-read-query.js';

export type ApprovalStepApprover =
  | { readonly kind: 'role'; readonly roleKey: string }
  | { readonly kind: 'owner' };

export interface CompiledApprovalStep {
  /** Asked when the amount is above this; exactly this amount is not. */
  readonly above?: string;
  /** BILL-CONTROL-1: asked while a line is over its limit. The first step. */
  readonly lines?: true;
  /** APPROVAL-STEPS-1: asked by a condition, in rounds. */
  readonly order?: CompiledStepOrder;
  readonly approver: ApprovalStepApprover;
}

export interface CompiledApprovalAmount {
  readonly kind: 'field' | 'total' | 'orderTotal' | 'lines';
  /** The figure's id, as the query below answers it. */
  readonly fieldId: string;
  /** The read that shows the figure: whoever may not read it cannot approve. */
  readonly queryId: string;
  /** The currency the limits are in; absent for a plain number. */
  readonly currencyCode?: string;
  /** Where the record names its own currency. */
  readonly currencyFieldId?: string;
  /** `total`: the totals it is made of, itself included. */
  readonly totalIds?: readonly string[];
  /** `lines`: the lines, the amount of each and the read that shows one. */
  readonly of?: {
    readonly entityId: string;
    readonly relationId: string;
    readonly fieldId: string;
    readonly queryId: string;
  };
}

export interface DeclaredApprovalAmount {
  readonly currencyCode?: string | undefined;
  readonly fieldId?: string | undefined;
}

/** The figure an order page's total carries in its read model. */
const ORDER_TOTAL = 'order_total';

type Reference = { readonly targetId: string };
interface AmountSource {
  readonly fields: readonly {
    readonly fieldId: string;
    readonly entity: Reference;
    readonly lifecycle?: string | undefined;
    readonly fieldType?: unknown;
  }[];
  readonly operations?: readonly object[] | undefined;
  readonly queries?: readonly {
    readonly queryId: string;
    readonly sourceEntity: Reference;
    readonly lifecycle?: string | undefined;
  }[];
  readonly relations: readonly {
    readonly relationId: string;
    readonly lifecycle?: string | undefined;
    readonly ownership: string;
    readonly targetEntity: Reference;
  }[];
  readonly entities?: readonly { readonly entityId: string }[] | undefined;
  readonly rollups?: unknown;
  readonly derivedTotals?: unknown;
  readonly openItems?: unknown;
}
/** What the books write on a document when it is issued, not before. */
interface IssuedFigures {
  readonly entityId: string;
  readonly subtotalFieldId: string;
  readonly totalFieldId: string;
  readonly appliedFieldId: string;
  readonly balanceFieldId: string;
  readonly lines?: {
    readonly relationId: string;
    readonly amountFieldId: string;
  };
}
interface Rollup {
  readonly fieldId: string;
  readonly entityId: string;
  readonly relationId?: string;
  readonly source?: unknown;
  readonly operator: string;
  readonly aggregandFieldId?: string;
  readonly window?: unknown;
}
interface DerivedTotal {
  readonly fieldId: string;
  readonly entityId: string;
  readonly expression: DerivedTerm;
}
type Currency =
  { readonly code: string } | { readonly fieldId: string } | 'none' | 'mixed';

const list = <T>(value: unknown): readonly T[] =>
  Array.isArray(value) ? (value as T[]) : [];

/** The currency one stored amount is in, as the design declares it. */
function currencyOf(
  source: AmountSource,
  fieldId: string,
  recordType: string,
): Currency {
  const field = source.fields.find((one) => one.fieldId === fieldId);
  const type = field?.fieldType as
    { readonly kind?: string; readonly currencyCode?: string } | undefined;
  if (type?.kind === 'moneyFieldType' && type.currencyCode)
    return { code: type.currencyCode };
  const entity = source.entities?.find(
    (one) => one.entityId === field?.entity.targetId,
  ) as
    | {
        readonly reportSource?: {
          readonly amounts?: readonly {
            readonly fieldId: string;
            readonly currency: {
              readonly kind: string;
              readonly currencyCode?: string;
              readonly fieldId?: string;
            };
          }[];
        };
      }
    | undefined;
  const bound = entity?.reportSource?.amounts?.find(
    (one) => one.fieldId === fieldId,
  )?.currency;
  if (!bound) return 'none';
  if (bound.currencyCode) return { code: bound.currencyCode };
  // A line's currency is the record's own only when it is read from there.
  const holder = source.fields.find((one) => one.fieldId === bound.fieldId);
  return bound.fieldId && holder?.entity.targetId === recordType
    ? { fieldId: bound.fieldId }
    : 'mixed';
}

/** The one currency of several figures; a plain number says nothing of it. */
function together(currencies: readonly Currency[]): Currency {
  const stated = [
    ...new Map(
      currencies
        .filter((one) => one !== 'none')
        .map((one) => [JSON.stringify(one), one]),
    ).values(),
  ];
  return stated.length === 0
    ? 'none'
    : stated.length === 1
      ? stated[0]!
      : 'mixed';
}

/** The totals one total is made of, itself last, and the amounts it reads. */
function parts(
  source: AmountSource,
  fieldId: string,
): {
  readonly rollups: readonly Rollup[];
  readonly derived: readonly DerivedTotal[];
  readonly stored: readonly string[];
} {
  const rollups = new Map<string, Rollup>();
  const derived = new Map<string, DerivedTotal>();
  const stored = new Set<string>();
  const visit = (id: string) => {
    if (rollups.has(id) || derived.has(id) || stored.has(id)) return;
    const rollup = list<Rollup>(source.rollups).find((r) => r.fieldId === id);
    const total = list<DerivedTotal>(source.derivedTotals).find(
      (d) => d.fieldId === id,
    );
    if (rollup) rollups.set(id, rollup);
    else if (total) {
      derived.set(id, total);
      for (const operand of derivedOperandIds(total.expression)) visit(operand);
    } else stored.add(id);
  };
  visit(fieldId);
  return {
    rollups: [...rollups.values()],
    derived: [...derived.values()],
    stored: [...stored],
  };
}

const OTHER_RECORDS =
  'The amount an approval goes by is made only of the record’s own amounts and lines. A total of other records or of clocked time can change after somebody said yes.';

const ASKS_TODAY =
  'The amount an approval goes by cannot ask TODAY: it changes overnight, after somebody said yes. Take the amount it is worked out from.';

/** The compiled amount, or why it cannot be one. */
export function compiledApprovalAmount(
  source: AmountSource,
  entityId: string,
  declared: DeclaredApprovalAmount,
): CompiledApprovalAmount | { readonly rule: string } {
  const read = recordReadQuery(source, entityId)?.queryId;
  const settle = (
    compiled: Pick<
      CompiledApprovalAmount,
      'kind' | 'fieldId' | 'queryId' | 'of'
    > & {
      readonly totalIds?: readonly string[];
    },
    currency: Currency,
  ): CompiledApprovalAmount | { readonly rule: string } => {
    if (currency === 'mixed')
      return {
        rule: 'The amount an approval goes by is in one currency: its own, or the one the record names.',
      };
    if (currency === 'none')
      return declared.currencyCode === undefined
        ? compiled
        : {
            rule: 'This amount is a plain number without a currency, so its limits have none either.',
          };
    if ('code' in currency)
      return declared.currencyCode === undefined ||
        declared.currencyCode === currency.code
        ? { ...compiled, currencyCode: currency.code }
        : {
            rule: `This amount is in ${currency.code}, so its limits are too.`,
          };
    return declared.currencyCode === undefined
      ? {
          rule: 'Records of this type name their own currency, so say which currency the limits are in.',
        }
      : {
          ...compiled,
          currencyCode: declared.currencyCode,
          currencyFieldId: currency.fieldId,
        };
  };
  if (declared.fieldId === undefined) {
    const shown = source.queries?.filter(
      (query) =>
        query.lifecycle !== 'retired' &&
        query.sourceEntity.targetId === entityId &&
        (query as { readonly queryType?: unknown }).queryType === 'get' &&
        typeof totalOf(query) === 'string',
    );
    const currencyFieldId = `${entityId.replace(':entity.', ':field.')}_currency`;
    return shown?.length === 1 &&
      source.fields.some((field) => field.fieldId === currencyFieldId)
      ? settle(
          {
            kind: 'orderTotal',
            fieldId: totalOf(shown[0]!)!,
            queryId: shown[0]!.queryId,
          },
          { fieldId: currencyFieldId },
        )
      : { rule: 'Say which amount of the record the approval goes by.' };
  }
  const { fieldId } = declared;
  if (read === undefined)
    return {
      rule: 'Nothing in this application reads such a record for a person, so nobody could see the amount.',
    };
  const issued = list<IssuedFigures>(source.openItems).find(
    (one) => one.entityId === entityId,
  );
  if (issued?.lines && fieldId === issued.subtotalFieldId) {
    const { relationId, amountFieldId } = issued.lines;
    const lines = source.fields.find((one) => one.fieldId === amountFieldId)
      ?.entity.targetId;
    const each = lines && recordReadQuery(source, lines)?.queryId;
    if (!each)
      return {
        rule: 'Nothing in this application reads such a line for a person, so nobody could see the amount.',
      };
    return settle(
      {
        kind: 'lines',
        fieldId,
        queryId: read,
        of: {
          entityId: lines,
          relationId,
          fieldId: amountFieldId,
          queryId: each,
        },
      },
      currencyOf(source, amountFieldId, entityId),
    );
  }
  if (
    issued &&
    [
      issued.subtotalFieldId,
      issued.totalFieldId,
      issued.appliedFieldId,
      issued.balanceFieldId,
    ].includes(fieldId)
  )
    return {
      rule: 'This figure is written when the document is issued, so an approval before that cannot go by it. Take its amount, or what its lines add up to.',
    };
  const { rollups, derived, stored } = parts(source, fieldId);
  if (derived.some(({ expression }) => termReadsToday(expression)))
    return { rule: ASKS_TODAY };
  for (const id of stored) {
    const field = source.fields.find(
      (one) =>
        one.fieldId === id &&
        one.lifecycle !== 'retired' &&
        one.entity.targetId === entityId,
    );
    const kind = (field?.fieldType as { readonly kind?: string } | undefined)
      ?.kind;
    if (!field || (id === fieldId && !isAmount(kind)))
      return {
        rule: 'The amount an approval goes by is an amount or a total of the record itself.',
      };
  }
  if (!rollups.length && !derived.length)
    return settle(
      { kind: 'field', fieldId, queryId: read },
      currencyOf(source, fieldId, entityId),
    );
  if (
    [...rollups, ...derived].some((one) => one.entityId !== entityId) ||
    rollups.some(
      (one) =>
        one.source !== undefined ||
        one.window !== undefined ||
        !source.relations.some(
          (relation) =>
            relation.relationId === one.relationId &&
            relation.lifecycle !== 'retired' &&
            relation.ownership === 'parentScopedChild' &&
            relation.targetEntity.targetId === entityId,
        ) ||
        // The lines' own total of something else.
        list<Rollup>(source.rollups).some(
          (inner) => inner.fieldId === one.aggregandFieldId,
        ),
    )
  )
    return { rule: OTHER_RECORDS };
  return settle(
    {
      kind: 'total',
      fieldId,
      queryId: read,
      totalIds: [...rollups, ...derived].map((one) => one.fieldId).sort(),
    },
    together(
      [
        ...stored,
        ...rollups
          .filter((one) => one.operator !== 'count')
          .flatMap((one) => one.aggregandFieldId ?? []),
      ].map((id) => currencyOf(source, id, entityId)),
    ),
  );
}

const isAmount = (kind: string | undefined): boolean =>
  kind === 'moneyFieldType' || kind === 'exactDecimalFieldType';

function totalOf(query: object): string | undefined {
  return (
    query as {
      readonly readModel?: {
        readonly resultFields?: Readonly<Record<string, string>>;
      };
    }
  ).readModel?.resultFields?.[ORDER_TOTAL];
}

export interface ApprovalAmountChoice {
  /** Absent: the total the order page shows. */
  readonly fieldId?: string;
  /** The one currency it is always in. */
  readonly currencyCode?: string;
  /** Each record names its currency: the limits must say which one is meant. */
  readonly asksCurrency?: true;
}

/** Every amount of a record type an approval can go by. */
export function approvalAmountChoices(
  source: AmountSource,
  entityId: string,
): readonly ApprovalAmountChoice[] {
  const candidates = [
    undefined,
    ...source.fields
      .filter(
        (field) =>
          field.entity.targetId === entityId && field.lifecycle !== 'retired',
      )
      .map(({ fieldId }) => fieldId),
    ...[
      ...list<Rollup>(source.rollups),
      ...list<DerivedTotal>(source.derivedTotals),
    ]
      .filter((total) => total.entityId === entityId)
      .map(({ fieldId }) => fieldId),
  ];
  return [...new Set(candidates)].flatMap((fieldId): ApprovalAmountChoice[] => {
    const declared = fieldId === undefined ? {} : { fieldId };
    const plain = compiledApprovalAmount(source, entityId, declared);
    if (!('rule' in plain))
      return [
        {
          ...declared,
          ...(plain.currencyCode ? { currencyCode: plain.currencyCode } : {}),
        },
      ];
    const asked = compiledApprovalAmount(source, entityId, {
      ...declared,
      currencyCode: 'CAD',
    });
    return 'rule' in asked ? [] : [{ ...declared, asksCurrency: true }];
  });
}

/** An amount or a total of a record that is money, and where it is read. */
export interface OwnMoney {
  /** By which a limit names it. */
  readonly id: string;
  /** The one currency it is always in; absent where each record names its own. */
  readonly currencyCode?: string;
  readonly amount: CompiledApprovalAmount;
}

/**
 * Every amount of money of a record type that can be read from its page at any
 * time: those an approval can go by, without the plain numbers, and without
 * what lines add up to before a document is issued.
 */
export function ownMoneyOf(
  source: AmountSource,
  entityId: string,
): readonly OwnMoney[] {
  return approvalAmountChoices(source, entityId).flatMap(
    ({ asksCurrency, currencyCode, ...declared }): OwnMoney[] => {
      const amount = compiledApprovalAmount(source, entityId, {
        ...declared,
        // Which one does not matter: the record says its own.
        ...(asksCurrency && { currencyCode: 'CAD' }),
      });
      return 'rule' in amount ||
        amount.kind === 'lines' ||
        amount.currencyCode === undefined
        ? []
        : [
            {
              id: amount.fieldId,
              ...(currencyCode === undefined ? {} : { currencyCode }),
              amount,
            },
          ];
    },
  );
}

/** An exact decimal, or null for anything that is not one. */
function exact(value: string): { units: bigint; scale: number } | null {
  const match = /^-?(\d{1,60})(?:\.(\d{1,60}))?$/u.exec(value);
  if (!match) return null;
  const fraction = match[2] ?? '';
  return { units: BigInt(`${match[1]!}${fraction}`), scale: fraction.length };
}

/** Whether the size of an amount is above a limit, exactly. */
function above(amount: string, limit: string): boolean | null {
  const a = exact(amount);
  const b = exact(limit);
  if (!a || !b) return null;
  return a.units * 10n ** BigInt(b.scale) > b.units * 10n ** BigInt(a.scale);
}

export interface ApprovalAmountNow {
  /** Null when it cannot be worked out, such as a line without a price. */
  readonly amount: string | null;
  /** The currency the record names; null when it names none. */
  readonly currency: string | null;
  /** BILL-CONTROL-1: the lines over their limit now, where one is set. */
  readonly over?: readonly LineOver[];
  /** APPROVAL-STEPS-1: each step as the record is now. */
  readonly steps?: readonly StepNow[];
}

/**
 * How many of the steps this amount asks for, or null when the amount cannot
 * be worked out: then nothing runs, asked or not. An amount below zero counts
 * by its size. A record in another currency than the limits is never compared
 * with them: it asks everybody.
 */
export function approvalStepsNeeded(
  approval: Parameters<typeof approvalStepsAsked>[0],
  now: ApprovalAmountNow | undefined,
): number | null {
  return approvalStepsAsked(approval, now)?.length ?? null;
}

/**
 * BILL-CONTROL-1: which steps those are, counted from 1, in order and without a
 * gap: the step for a line over its limit is the first of an approval, and the
 * amounts follow. Where whoever lets such a line through is asked for the
 * amount as well, one yes covers both: it is bound to the same lines.
 */
export function approvalStepsAsked(
  approval: {
    readonly amount?: CompiledApprovalAmount;
    readonly lines?: CompiledApprovalLines;
    readonly steps?: readonly CompiledApprovalStep[];
    readonly inOrder?: CompiledInOrder;
  },
  now: ApprovalAmountNow | undefined,
): readonly number[] | null {
  const { amount, lines, steps } = approval;
  if (!steps?.length) return [1];
  if (approval.inOrder)
    return (
      now?.steps?.flatMap(({ step, asked }) => (asked ? [step] : [])) ?? null
    );
  if (lines && !now?.over) return null;
  const byAmount = steps.flatMap((step, at) =>
    step.above === undefined
      ? []
      : [{ ...step, above: step.above, at: at + 1 }],
  );
  let asked: typeof byAmount = [];
  if (amount) {
    if (!now || now.amount === null || exact(now.amount) === null) return null;
    asked =
      amount.currencyFieldId && now.currency !== amount.currencyCode
        ? byAmount
        : byAmount.filter((step) => above(now.amount!, step.above) === true);
  }
  const who = (step: CompiledApprovalStep) => JSON.stringify(step.approver);
  const first =
    lines &&
    now!.over!.length > 0 &&
    !asked.some((step) => who(step) === who(steps[0]!));
  return [...(first ? [1] : []), ...asked.map(({ at }) => at)];
}

/**
 * APPROVED-AMOUNT-1: an order whose rest is closed at what came is worth less
 * than was approved, and stays inside it. Only an order's own total, and only
 * in the currency it was approved in.
 */
export function insideApproved(
  kind: CompiledApprovalAmount['kind'],
  approved: ApprovalAmountNow,
  now: ApprovalAmountNow,
): boolean {
  return (
    kind === 'orderTotal' &&
    approved.amount !== null &&
    now.amount !== null &&
    now.currency === approved.currency &&
    above(now.amount, approved.amount) === false
  );
}

/** Why these steps cannot stand together, or null. */
export function approvalStepsProblem(
  steps: readonly CompiledApprovalStep[],
): string | null {
  const seen = new Set<string>();
  if (
    steps.some(
      (step, at) =>
        (step.above === undefined) !== (step.lines === true) ||
        (step.lines === true && at > 0),
    )
  )
    return 'A step of an approval is asked from an amount, or for a line over its limit; that one comes first.';
  // Whoever lets a line through may also be one who approves an amount.
  const byAmount = steps.flatMap(({ above: limit, approver }) =>
    limit === undefined ? [] : [{ limit, approver }],
  );
  for (const [at, { limit, approver }] of byAmount.entries()) {
    if (at > 0 && above(limit, byAmount[at - 1]!.limit) !== true)
      return 'Each next step of an approval starts at a higher amount than the one before it.';
    const who = JSON.stringify(approver);
    if (seen.has(who))
      return 'Each step of an approval is decided by somebody else.';
    seen.add(who);
  }
  return null;
}
