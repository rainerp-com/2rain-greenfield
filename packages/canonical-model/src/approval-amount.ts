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
 *    taxes and charges.
 * Never a figure of other records or of clocked time: it could change without
 * a change of the record, after somebody said yes.
 */
import type { DerivedTerm } from './line-totals.js';
import { derivedOperandIds } from './line-totals.js';
import { recordReadQuery } from './record-read-query.js';

export type ApprovalStepApprover =
  | { readonly kind: 'role'; readonly roleKey: string }
  | { readonly kind: 'owner' };

export interface CompiledApprovalStep {
  /** Asked when the amount is above this; exactly this amount is not. */
  readonly above: string;
  readonly approver: ApprovalStepApprover;
}

export interface CompiledApprovalAmount {
  readonly kind: 'field' | 'total' | 'orderTotal';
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

/** The compiled amount, or why it cannot be one. */
export function compiledApprovalAmount(
  source: AmountSource,
  entityId: string,
  declared: DeclaredApprovalAmount,
): CompiledApprovalAmount | { readonly rule: string } {
  const read = recordReadQuery(source, entityId)?.queryId;
  const settle = (
    compiled: Pick<CompiledApprovalAmount, 'kind' | 'fieldId' | 'queryId'> & {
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
  const { rollups, derived, stored } = parts(source, fieldId);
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
}

/**
 * How many of the steps this amount asks for, or null when the amount cannot
 * be worked out: then nothing runs, asked or not. An amount below zero counts
 * by its size. A record in another currency than the limits is never compared
 * with them: it asks everybody.
 */
export function approvalStepsNeeded(
  approval: {
    readonly amount?: CompiledApprovalAmount;
    readonly steps?: readonly CompiledApprovalStep[];
  },
  now: ApprovalAmountNow | undefined,
): number | null {
  const { amount, steps } = approval;
  if (!amount || !steps?.length) return 1;
  if (!now || now.amount === null || exact(now.amount) === null) return null;
  if (amount.currencyFieldId && now.currency !== amount.currencyCode)
    return steps.length;
  return steps.filter((step) => above(now.amount!, step.above) === true).length;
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
  for (const [at, { above: limit, approver }] of steps.entries()) {
    if (at > 0 && above(limit, steps[at - 1]!.above) !== true)
      return 'Each next step of an approval starts at a higher amount than the one before it.';
    const who = JSON.stringify(approver);
    if (seen.has(who))
      return 'Each step of an approval is decided by somebody else.';
    seen.add(who);
  }
  return null;
}
