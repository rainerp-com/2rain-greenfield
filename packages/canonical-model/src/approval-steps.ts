/**
 * APPROVAL-STEPS-1: the steps of an approval, each asked by a condition on the
 * record, in the one language of conditions (`condition.ts`). A step without a
 * condition is always asked. Steps follow each other in rounds; those of one
 * round are asked at the same time.
 *
 * What a condition can be asked of: the record's own fields and stage, its
 * links, the fields of the record a link names, and the totals an approval may
 * go by (`approval-amount.ts`). Never a figure of other records: it changes
 * without a change of the record, after somebody said yes.
 *
 * What cannot be told is no answer, and it asks. Only a condition that plainly
 * does not hold leaves a step out.
 */
import { z } from 'zod';

import {
  approvalAmountChoices,
  compiledApprovalAmount,
  type CompiledApprovalAmount,
  type CompiledApprovalStep,
} from './approval-amount.js';
import {
  asksToday,
  conditionProblem,
  conditionReads,
  conditionSchema,
  conditionTruth,
  conditionWords,
  operandKey,
  PLAIN_CONDITION_SCALARS,
  type Condition,
  type ConditionValue,
} from './condition.js';
import type { ValidationScalar } from './formula-validation.js';
import { oneLinksOf } from './linked-record-facts.js';
import { listConditionValues } from './list-conditions.js';
import { recordGetOf, rows } from './record-fact.js';

export const MAX_STEPS_IN_ORDER = 5;

const role = z.strictObject({
  kind: z.literal('role'),
  roleKey: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u),
});
export const StepInOrderSchema = z.strictObject({
  approver: z.discriminatedUnion('kind', [
    role,
    z.strictObject({ kind: z.literal('owner') }),
  ]),
  /** Asked unless this plainly does not hold; absent, always. */
  when: conditionSchema(PLAIN_CONDITION_SCALARS).optional(),
  /** The yes stays when something else than what `when` reads changes. Left
   * out, as today: any change of the record, its lines or files asks again. */
  onlyWhatItReads: z.literal(true).optional(),
  /** At the same time as the step before it. */
  withPrevious: z.literal(true).optional(),
});
export const ApprovalInOrderSchema = z.strictObject({
  steps: z.array(StepInOrderSchema).min(1).max(MAX_STEPS_IN_ORDER),
  /** The company lets one person give more than one step. */
  severalByOne: z.literal(true).optional(),
});
export type ApprovalInOrder = z.infer<typeof ApprovalInOrderSchema>;

const id = PLAIN_CONDITION_SCALARS.canonicalId;
const amount = z.strictObject({
  kind: z.enum(['field', 'total', 'orderTotal', 'lines']),
  fieldId: id,
  queryId: id,
  currencyCode: PLAIN_CONDITION_SCALARS.currencyCode.optional(),
  currencyFieldId: id.optional(),
  totalIds: z.array(id).optional(),
  of: z
    .strictObject({
      entityId: id,
      relationId: id,
      fieldId: id,
      queryId: id,
    })
    .optional(),
});
/** One value the conditions read: where it stands and what it is. */
export const CompiledKnownSchema = z.strictObject({
  key: z.string().min(1).max(600),
  label: z.string().min(1).max(400),
  kind: z.enum([
    'day',
    'moment',
    'number',
    'money',
    'text',
    'choice',
    'yesNo',
    'link',
  ]),
  options: z
    .array(z.strictObject({ optionId: z.string(), label: z.string() }))
    .optional(),
  currency: z
    .union([
      z.strictObject({ code: PLAIN_CONDITION_SCALARS.currencyCode }),
      z.strictObject({ fieldId: id }),
    ])
    .optional(),
  from: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('own'), fieldId: id }),
    z.strictObject({ kind: z.literal('link'), relationId: id }),
    z.strictObject({
      kind: z.literal('linked'),
      relationId: id,
      entityId: id,
      fieldId: id,
      queryId: id,
    }),
    z.strictObject({ kind: z.literal('total'), amount }),
  ]),
});
export type CompiledKnown = Omit<
  z.infer<typeof CompiledKnownSchema>,
  'from'
> & {
  readonly from:
    | { readonly kind: 'own'; readonly fieldId: string }
    | { readonly kind: 'link'; readonly relationId: string }
    | {
        readonly kind: 'linked';
        readonly relationId: string;
        readonly entityId: string;
        readonly fieldId: string;
        readonly queryId: string;
      }
    | { readonly kind: 'total'; readonly amount: CompiledApprovalAmount };
};

/** What a step in order adds to the step it is (`approval-amount.ts`). */
export const CompiledStepOrderSchema = z.strictObject({
  round: z.int().min(1).max(MAX_STEPS_IN_ORDER),
  /** The staff role's own name; absent for the owner's seat. */
  who: z.string().min(1).max(200).optional(),
  when: conditionSchema(PLAIN_CONDITION_SCALARS).optional(),
  words: z.string().min(1).max(4_000).optional(),
  reads: z.array(z.string().min(1).max(600)).optional(),
  only: z.literal(true).optional(),
});
export type CompiledStepOrder = z.infer<typeof CompiledStepOrderSchema>;

export const CompiledInOrderSchema = z.strictObject({
  /** The read that shows the record itself. */
  queryId: id,
  /** Whether each record belongs to a company, which has a day of its own. */
  ofCompany: z.boolean(),
  /** Whether a condition needs that day. */
  dated: z.literal(true).optional(),
  known: z.array(CompiledKnownSchema).max(40),
  severalByOne: z.literal(true).optional(),
});
export type CompiledInOrder = Omit<
  z.infer<typeof CompiledInOrderSchema>,
  'known'
> & { readonly known: readonly CompiledKnown[] };

type Design = Parameters<typeof approvalAmountChoices>[0] & {
  readonly entities?: readonly unknown[] | undefined;
};
interface Offered {
  readonly value: ConditionValue;
  readonly from: CompiledKnown['from'];
}

const TAXED = 'Total with taxes and charges';
const operand = (fieldId: string) =>
  ({ kind: 'field', schemaVersion: 'v6', fieldId, select: 'value' }) as const;

/** Everything a step of this record type can be asked by, and where it stands. */
function offered(design: Design, entityId: string): readonly Offered[] {
  const links = oneLinksOf(design, entityId);
  const labelled = [
    ...rows(design, 'fields'),
    ...rows(design, 'rollups'),
    ...rows(design, 'derivedTotals'),
  ];
  const totals = approvalAmountChoices(design, entityId).flatMap(
    ({ fieldId }): Offered[] => {
      const declared = fieldId === undefined ? {} : { fieldId };
      const plain = compiledApprovalAmount(design, entityId, declared);
      const made =
        'rule' in plain
          ? compiledApprovalAmount(design, entityId, {
              ...declared,
              // Which one is no matter: the condition names its own.
              currencyCode: 'CAD',
            })
          : plain;
      if ('rule' in made || made.kind === 'field') return [];
      const { currencyFieldId, currencyCode } = made;
      const { currencyCode: named, ...stored } = made;
      void named;
      return [
        {
          value: {
            operand: operand(made.fieldId),
            label:
              fieldId === undefined
                ? TAXED
                : String(
                    labelled.find((one) => one.fieldId === fieldId)?.label ??
                      fieldId,
                  ),
            ...(currencyFieldId
              ? {
                  kind: 'money' as const,
                  currency: {
                    kind: 'stored' as const,
                    by: currencyFieldId,
                    codes: [],
                  },
                }
              : currencyCode
                ? {
                    kind: 'money' as const,
                    currency: { kind: 'fixed' as const, code: currencyCode },
                  }
                : { kind: 'number' as const }),
          },
          from: { kind: 'total', amount: currencyFieldId ? stored : made },
        },
      ];
    },
  );
  // A total is no column of the record, and what the books write when a
  // document is issued is not there before that.
  const item = rows(design, 'openItems').find(
    (one) => one.entityId === entityId,
  );
  const away = new Set([
    ...totals.map(({ value }) => operandKey(value.operand)),
    ...[...rows(design, 'rollups'), ...rows(design, 'derivedTotals')].map(
      (one) => String(one.fieldId),
    ),
    ...['subtotal', 'total', 'applied', 'balance'].flatMap((name) => {
      const written = item?.[`${name}FieldId`];
      return typeof written === 'string' ? [written] : [];
    }),
  ]);
  const byLink = new Map(links.map((one) => [one.relationId, one]));
  const values = listConditionValues(
    design as Parameters<typeof listConditionValues>[0],
    entityId,
    links.map(({ relationId, label, readQueryId }) => ({
      field: relationId,
      label,
      relation: true,
      reference: { query: { targetId: readQueryId } },
    })),
    undefined,
    () => true,
  );
  const stored = values.flatMap((value): Offered[] => {
    const read = value.operand;
    if (read.kind === 'field')
      return away.has(read.fieldId)
        ? []
        : [{ value, from: { kind: 'own', fieldId: read.fieldId } }];
    if (read.kind === 'link')
      return [{ value, from: { kind: 'link', relationId: read.relationId } }];
    if (read.kind !== 'path') return [];
    const link = byLink.get(read.relationIds[0]!)!;
    // A total of the linked record is made of others.
    return [...rows(design, 'rollups'), ...rows(design, 'derivedTotals')].some(
      (one) => one.fieldId === read.fieldId,
    )
      ? []
      : [
          {
            value,
            from: {
              kind: 'linked',
              relationId: link.relationId,
              entityId: link.targetEntityId,
              fieldId: read.fieldId,
              queryId: link.readQueryId,
            },
          },
        ];
  });
  return [...stored, ...totals];
}

/** What the form and the assistant offer for the conditions of steps. */
export const approvalStepValues = (
  design: unknown,
  entityId: string,
): readonly ConditionValue[] =>
  offered(design as Design, entityId).map(({ value }) => value);

/** Whether each record of the type belongs to one company. */
export const belongsToCompany = (design: unknown, entityId: string): boolean =>
  rows(design, 'entities').find((one) => one.entityId === entityId)
    ?.companyOwnership === 'entityOwned';

/** The compiled steps, or why they cannot stand, in words. */
export function compiledStepsInOrder(
  design: unknown,
  entityId: string,
  declared: ApprovalInOrder,
):
  | {
      readonly steps: readonly CompiledApprovalStep[];
      readonly inOrder: CompiledInOrder;
    }
  | { readonly rule: string } {
  const get = recordGetOf(design, entityId);
  if (!get)
    return {
      rule: 'Nothing in this application reads such a record for a person, so nobody could answer a step.',
    };
  if (declared.steps[0]!.withPrevious)
    return {
      rule: 'The first step has none before it to be asked with.',
    };
  const said = declared.steps.map(({ approver, when }) =>
    JSON.stringify([approver, when ?? null]),
  );
  if (new Set(said).size !== said.length)
    return {
      rule: 'The same step stands there twice: the same approver by the same condition. Give each once.',
    };
  const ofCompany = belongsToCompany(design, entityId);
  const offer = offered(design as Design, entityId);
  const values = offer.map(({ value }) => value);
  const rowLabel = String(
    rows(design, 'entities').find((one) => one.entityId === entityId)?.label ??
      entityId,
  );
  const byKey = new Map(
    offer.map((one) => [operandKey(one.value.operand), one]),
  );
  const used = new Map<string, CompiledKnown>();
  const steps: CompiledApprovalStep[] = [];
  let round = 0;
  let dated = false;
  for (const step of declared.steps) {
    const { approver, when, onlyWhatItReads, withPrevious } = step;
    if (!withPrevious) round += 1;
    const named =
      approver.kind === 'role' &&
      rows(design, 'staffRoles').find((one) => one.roleKey === approver.roleKey)
        ?.label;
    const who = typeof named === 'string' ? { who: named } : {};
    if (!when) {
      if (onlyWhatItReads)
        return {
          rule: 'A step that is always asked goes by nothing of its own, so its yes covers the whole record. Leave “this yes stays” off there, or give the step a condition.',
        };
      steps.push({ approver, order: { round, ...who } });
      continue;
    }
    // The stages of a shared record are not named one after the other, so an
    // old yes could not be told from a new one.
    if (onlyWhatItReads && !ofCompany)
      return {
        rule: `${rowLabel} belongs to every company, so a yes on it is always for the whole record as it is. Leave “this yes stays” off.`,
      };
    const problem = conditionProblem(when, values, { rowLabel, ofCompany });
    if (problem) return { rule: problem };
    const reads = [...new Set(conditionReads(when).map(operandKey))].sort();
    for (const key of reads) {
      const { value, from } = byKey.get(key)!;
      if (value.kind === 'moment' && !ofCompany)
        return {
          rule: `${rowLabel} belongs to every company, and each has its own day. ${value.label} cannot say when a step is asked.`,
        };
      used.set(key, {
        key,
        label: value.label,
        kind: value.kind,
        ...(value.options && {
          options: value.options.map(({ optionId, label }) => ({
            optionId,
            label,
          })),
        }),
        ...(value.currency && {
          currency:
            value.currency.kind === 'fixed'
              ? { code: value.currency.code }
              : { fieldId: value.currency.by },
        }),
        from,
      });
      dated ||= value.kind === 'moment';
    }
    dated ||= asksToday(when);
    steps.push({
      approver,
      order: {
        round,
        ...who,
        when,
        words: conditionWords(when, values),
        reads,
        ...(onlyWhatItReads && { only: true as const }),
      },
    });
  }
  return {
    steps,
    inOrder: {
      queryId: String(get.queryId),
      ofCompany,
      ...(dated && { dated: true as const }),
      known: [...used.values()].sort((a, b) => (a.key < b.key ? -1 : 1)),
      ...(declared.severalByOne && { severalByOne: true as const }),
    },
  };
}

/** One value as the record, or the record it names, has it now. */
export interface KnownNow {
  /** As stored: a day as `YYYY-MM-DD`, an exact number, `true`. */
  readonly value: string | null;
  readonly currency?: string | null;
  /** Which record the link names: another one in the same country is another. */
  readonly record?: string | null;
  /** It could not be read: `gone`: the linked record is archived or away. */
  readonly unread?: 'gone' | 'failed';
}

/** One step as the record is now. */
export interface StepNow {
  readonly step: number;
  readonly round: number;
  readonly asked: boolean;
  /** `unknown`: asked because the condition cannot be told. */
  readonly because: 'always' | 'holds' | 'unknown' | 'not';
  readonly words?: string;
  /** What cannot be told, in words. */
  readonly unknown?: readonly string[];
  /** What the condition reads, as a person is shown it. */
  readonly values: readonly StepValueNow[];
  /** The same, as a yes is bound to it; told to nobody. */
  readonly goes: readonly CoveredValue[];
  /** A yes covers only what the condition reads; else the whole record. Never
   * for what cannot be told: that would stay the same whatever is added. */
  readonly only?: true;
}
export interface StepValueNow {
  readonly key: string;
  readonly label: string;
  readonly shown: string;
}

const grouped = (value: string) => {
  const [whole = '', part] = value.split('.');
  const kept = part?.replace(/0+$/u, '');
  return `${whole.replace(/\B(?=(?:\d{3})+$)/gu, ',')}${kept ? `.${kept.padEnd(2, '0')}` : ''}`;
};

/** A value in words; a money value without decimals still says its cents. */
function shownOf(known: CompiledKnown, now: KnownNow): string {
  if (now.unread === 'gone') return 'The linked record is no longer there';
  if (now.unread) return 'Could not be read';
  const { value } = now;
  if (value === null) return 'Empty';
  switch (known.kind) {
    case 'money': {
      const said = grouped(value);
      return `${said.includes('.') ? said : `${said}.00`}${now.currency ? ` ${now.currency}` : ''}`;
    }
    case 'number':
      return grouped(value);
    case 'yesNo':
      return value === 'true' ? 'Yes' : 'No';
    case 'choice':
      return (
        known.options?.find(({ optionId }) => optionId === value)?.label ??
        value
      );
    case 'link':
      return 'Filled in';
    default:
      return value;
  }
}

function scalarOf(
  { kind }: CompiledKnown,
  { value, currency }: KnownNow,
): ValidationScalar | null {
  if (value === null) return null;
  switch (kind) {
    case 'day':
    case 'moment':
      return { kind: 'date', value };
    case 'yesNo':
      return { kind: 'boolean', value: value === 'true' };
    case 'number':
    case 'money':
      return {
        kind: 'decimal',
        value,
        precision: 38,
        scale: 18,
        currency: kind === 'money' ? (currency ?? null) : null,
        unit: null,
      };
    default:
      return { kind: 'text', value };
  }
}

/** Whether something is filled in cannot be told of what could not be read. */
function askedOfUnread(
  condition: Condition,
  unread: ReadonlySet<string>,
): Condition {
  switch (condition.kind) {
    case 'all':
    case 'any':
      return {
        ...condition,
        terms: condition.terms.map((one) => askedOfUnread(one, unread)),
      };
    case 'not':
      return { ...condition, term: askedOfUnread(condition.term, unread) };
    case 'required':
      return unread.has(operandKey(condition.operand))
        ? {
            kind: 'comparison',
            schemaVersion: 'v6',
            operator: 'equal',
            left: condition.operand,
            right: {
              kind: 'literal',
              schemaVersion: 'v6',
              scalar: { kind: 'text', value: '' },
            },
          }
        : condition;
    default:
      return condition;
  }
}

/** The amounts a condition compares in a currency, with that currency. */
function comparedIn(
  condition: Condition,
): readonly (readonly [key: string, currency: string])[] {
  switch (condition.kind) {
    case 'all':
    case 'any':
      return condition.terms.flatMap(comparedIn);
    case 'not':
      return comparedIn(condition.term);
    case 'comparison':
      return condition.right.kind === 'literal' &&
        condition.right.scalar.kind === 'decimal' &&
        condition.right.scalar.currency !== null
        ? [[operandKey(condition.left), condition.right.scalar.currency]]
        : [];
    default:
      return [];
  }
}

/** Every step as the record is now, in order. */
export function stepsInOrderNow(
  approval: {
    readonly steps?: readonly CompiledApprovalStep[];
    readonly inOrder?: CompiledInOrder;
  },
  now: ReadonlyMap<string, KnownNow>,
  today: string | null,
): readonly StepNow[] {
  const known = new Map(
    (approval.inOrder?.known ?? []).map((one) => [one.key, one]),
  );
  const at = (key: string): KnownNow =>
    now.get(key) ?? { value: null, unread: 'failed' };
  return (approval.steps ?? []).map(({ order }, index): StepNow => {
    const { round, when, words, reads = [], only } = order!;
    const base = {
      step: index + 1,
      round,
      values: reads.map((key) => {
        const one = known.get(key)!;
        return { key, label: one.label, shown: shownOf(one, at(key)) };
      }),
      goes: coveredValues(approval, index + 1, now),
      ...(words !== undefined && { words }),
    };
    const kept = only ? { only } : {};
    if (!when) return { ...base, asked: true, because: 'always' };
    const unread = new Set(reads.filter((key) => at(key).unread));
    const truth = conditionTruth(
      askedOfUnread(when, unread),
      (operand) => {
        const key = operandKey(operand);
        const one = known.get(key);
        return one ? scalarOf(one, at(key)) : null;
      },
      today,
    );
    if (truth === 'false')
      return { ...base, ...kept, asked: false, because: 'not' };
    if (truth === 'true')
      return { ...base, ...kept, asked: true, because: 'holds' };
    const other = new Map(comparedIn(when));
    const why = reads.flatMap((key) => {
      const one = known.get(key)!;
      const { value, currency, unread: failed } = at(key);
      if (failed === 'gone')
        return [`${one.label}: the linked record is no longer there`];
      if (failed) return [`${one.label} could not be read`];
      if (value === null) return [`${one.label} is empty`];
      const wanted = other.get(key);
      return one.kind === 'money' && wanted && currency !== wanted
        ? [
            currency
              ? `${one.label} is in ${currency}, not in ${wanted}`
              : `${one.label} names no currency`,
          ]
        : [];
    });
    return {
      ...base,
      asked: true,
      because: 'unknown',
      unknown: why.length ? why : ['the condition could not be answered'],
    };
  });
}

/** What a yes to this step goes by: each value the condition reads, however its
 * number is written, and which record it was read of. */
export type CoveredValue = readonly [
  key: string,
  value: string | null,
  currency: string | null,
  record: string | null,
  unread: string | null,
];
export const coveredValues = (
  { steps, inOrder }: Parameters<typeof stepsInOrderNow>[0],
  step: number,
  now: ReadonlyMap<string, KnownNow>,
): readonly CoveredValue[] =>
  (steps?.[step - 1]?.order?.reads ?? []).map((key) => {
    const one = inOrder?.known.find((known) => known.key === key);
    const { value, currency, record, unread }: KnownNow = now.get(key) ?? {
      value: null,
      unread: 'failed' as const,
    };
    const plain =
      value !== null &&
      (one?.kind === 'money' || one?.kind === 'number') &&
      value.includes('.')
        ? value.replace(/0+$/u, '').replace(/\.$/u, '')
        : value;
    return [
      key,
      plain,
      currency ?? null,
      record ?? null,
      unread ?? null,
    ] as const;
  });

/** The rounds of the steps that are asked, each in order. */
export function askedRounds(
  steps: readonly CompiledApprovalStep[] | undefined,
  asked: readonly number[],
): readonly (readonly number[])[] {
  const rounds = new Map<number, number[]>();
  for (const step of asked) {
    // Older steps follow each other one by one.
    const round = steps?.[step - 1]?.order?.round ?? step;
    rounds.set(round, [...(rounds.get(round) ?? []), step]);
  }
  return [...rounds].sort(([a], [b]) => a - b).map(([, one]) => one);
}

/** Whether a design puts steps in order on any action. */
export const declaresStepsInOrder = (revision: unknown): boolean =>
  rows(revision, 'stateMachines').some((machine) =>
    rows(machine, 'transitions').some(
      (move) =>
        (move.approval as { inOrder?: unknown } | undefined)?.inOrder !==
        undefined,
    ),
  );
