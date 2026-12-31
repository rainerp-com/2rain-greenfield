/**
 * APPROVAL-STEPS-1: the steps of an approval, each asked by a condition on the
 * record, in the one language of conditions (`condition.ts`). A step without a
 * condition is always asked. Steps follow each other in rounds; those of one
 * round are asked at the same time.
 *
 * What a condition can be asked of: the record's own fields, its links, the
 * fields and the stage of the record a link names, and the totals an approval may
 * go by (`approval-amount.ts`). Never the record's own stage, nor a figure of other records: it changes
 * without a change of the record, after somebody said yes.
 *
 * What cannot be told is no answer, and it asks. Only a condition that plainly
 * does not hold leaves a step out.
 */
import type { CompiledApprovalStep } from './approval-amount.js';
import {
  asksToday,
  conditionProblem,
  conditionReads,
  conditionWords,
  operandKey,
  type Condition,
  type ConditionValue,
} from './condition.js';
import type {
  ApprovalInOrder,
  CompiledInOrder,
  CompiledKnown,
} from './approval-steps-schema.js';
import { recordGetOf, rows } from './record-fact.js';
import {
  compiledKnown,
  knownTruth,
  offeredValues,
  ownStageIds,
  type KnownNow,
} from './record-known.js';

export * from './approval-steps-schema.js';
export type { KnownNow } from './record-known.js';

const OWN_STAGE =
  'A step cannot go by the record’s own Status: an action starts from one stage, so the answer would always be the same. To ask only when a record comes from one stage, put the approval on the action that starts there.';

/** What the form and the assistant offer for the conditions of steps. */
export const approvalStepValues = (
  design: unknown,
  entityId: string,
): readonly ConditionValue[] =>
  offeredValues(design, entityId).map(({ value }) => value);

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
  const offer = offeredValues(design, entityId);
  const values = offer.map(({ value }) => value);
  const rowLabel = String(
    rows(design, 'entities').find((one) => one.entityId === entityId)?.label ??
      entityId,
  );
  const byKey = new Map(
    offer.map((one) => [operandKey(one.value.operand), one]),
  );
  const stages = ownStageIds(design, entityId);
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
    if (
      conditionReads(when).some(
        (read) => read.kind === 'field' && stages.has(read.fieldId),
      )
    )
      return { rule: OWN_STAGE };
    const problem = conditionProblem(when, values, { rowLabel, ofCompany });
    if (problem) return { rule: problem };
    const reads = [...new Set(conditionReads(when).map(operandKey))].sort();
    for (const key of reads) {
      const { value, from } = byKey.get(key)!;
      if (value.kind === 'moment' && !ofCompany)
        return {
          rule: `${rowLabel} belongs to every company, and each has its own day. ${value.label} cannot say when a step is asked.`,
        };
      used.set(key, compiledKnown({ value, from }) as CompiledKnown);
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
    const truth = knownTruth(when, known, now, today);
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
