/**
 * BANK-RULES-1: the rule that is proposed after the second time, as the change a
 * person would have typed: `declareRowRule`, for the form, the approver and the
 * assistant alike. Nothing is drafted here; a person says yes to it like to any.
 */
import type { EngineSourceDeclaration } from '../../canonical-model/src/engine-sources.js';
import type { LearntCondition } from '../../canonical-model/src/row-rule-learn.js';
import type {
  RowField,
  RowPart,
  RowRule,
} from '../../canonical-model/src/row-rule.js';
import { ACCOUNT_NUMBER } from '../../canonical-model/src/amount-matching.js';
import { takeWritten } from './row-rule-parts.js';
import { hasWordsAnd } from './row-rule-words.js';

type Carries = NonNullable<EngineSourceDeclaration['carries']>;

/** Fields as they are written in the form, one on each line. */
export const fieldsWritten = (
  fields: readonly RowField[],
  carries: Carries | undefined,
): string =>
  fields
    .map(
      ({ fieldId, value }) =>
        `${fieldId} = ${value.from === 'column' ? value.columnId : value.from === 'size' ? carries!.amount!.columnId : value.from === 'fixed' ? `"${value.value}"` : ''}`,
    )
    .join('\n');

/** How an entry is bound that is posted by itself: its fields by what they are. */
export interface EntryBinding {
  readonly roles: Readonly<Record<string, string>>;
  readonly options: Readonly<Record<string, string>>;
}
/**
 * What a rule says of the whole entry beside what every entry of a row has (its
 * day, currency, words and kind): a job, say. Whoever makes one rule of another
 * takes it along, or the entry lacks it from then on.
 */
export const saidOfWhole = (
  { make, label }: Pick<RowRule, 'make' | 'label'>,
  { roles, options }: EntryBinding,
  source: Pick<EngineSourceDeclaration, 'columns' | 'carries'>,
): readonly RowField[] => {
  const amount = source.columns.find(
    ({ columnId }) => columnId === source.carries?.amount?.columnId,
  )?.value;
  const currency = amount?.kind === 'money' ? amount.currency : undefined;
  const words = source.carries?.words?.columnId;
  return make.fields.filter(({ fieldId, value }) => {
    switch (fieldId) {
      case roles.date:
        return value.from !== 'day';
      case roles.kind:
        return !(value.from === 'fixed' && value.value === options.manual);
      case roles.currency:
        return !(typeof currency === 'string'
          ? value.from === 'fixed' && value.value === currency
          : value.from === 'column' && value.columnId === currency?.columnId);
      case roles.memo:
        return !(words === undefined
          ? value.from === 'fixed' && value.value === label
          : value.from === 'column' && value.columnId === words);
      default:
        return true;
    }
  });
};

/** A name of its own: "RENT UNIT" is "Rent unit", or "Rent unit 2". */
function nameOf(words: string, taken: readonly string[]): string {
  const said = words.toLowerCase().slice(0, 70).trim();
  const name = `${said.charAt(0).toUpperCase()}${said.slice(1)}`;
  const used = new Set(taken.map((one) => one.trim().toLowerCase()));
  for (let n = 1; ; n += 1) {
    const one = n === 1 ? name : `${name} ${String(n)}`;
    if (!used.has(one.toLowerCase())) return one;
  }
}

const units = (cents: bigint, places: number): string => {
  const digits = cents.toString().padStart(places + 1, '0');
  return places
    ? `${digits.slice(0, -places)}.${digits.slice(-places)}`
    : digits;
};

export interface LearntRule {
  readonly patch: Readonly<Record<string, unknown>>;
  /** It in a few words, for whoever is asked: "RENT, 850.00 CAD, to 6050". */
  readonly says: string;
  /** The part of it that says which rows fit, to ask other rows by. */
  readonly fits: Pick<RowRule, 'direction' | 'amount' | 'when'>;
}
/** Null: the form has no words for what was booked, such as a part for one job. */
export function learntRule(
  by: RowRule,
  carries: Carries,
  learnt: LearntCondition,
  /** What the person said each part goes to. */
  parts: readonly RowPart[] | null,
  places: number | null,
  taken: readonly string[],
  /** What the rule by hand says of the whole entry (`saidOfWhole`). */
  whole: readonly RowField[] = [],
): LearntRule | null {
  const { make } = by;
  const { words, direction, currency, cents, days, once } = learnt;
  const said: Record<string, unknown> = {};
  if (make.lines) {
    const account = make.lines.asks?.fieldId;
    const usual = new Set(
      make.lines.parts.at(-1)!.fields.map(({ fieldId }) => fieldId),
    );
    if (!parts || account === undefined) return null;
    const lines = parts.flatMap(({ take, fields }) => {
      const to = fields.find(({ fieldId }) => fieldId === account)?.value;
      return to?.from === 'fixed' &&
        ACCOUNT_NUMBER.test(to.value) &&
        fields.every(({ fieldId }) => fieldId === account || usual.has(fieldId))
        ? [`${to.value}${takeWritten(take)}`]
        : [];
    });
    if (lines.length !== parts.length) return null;
    said.parts = lines.join('\n');
    if (whole.length) said.fields = fieldsWritten(whole, carries);
  } else {
    if (make.fields.some(({ value }) => value.from === 'direction'))
      return null;
    said.fields = fieldsWritten(make.fields, carries);
    if (make.then.length) said.then = make.then.join('\n');
  }
  // The usual text of the source has a box of its own; another is a condition.
  const usual = words.columnId === carries.words?.columnId;
  const asked = {
    ...(usual && { words: words.words }),
    ...(days && { fromDay: String(days.first), toDay: String(days.last) }),
    ...(!usual && {
      when: {
        kind: 'hasWords' as const,
        schemaVersion: 'v6' as const,
        operand: {
          kind: 'engine' as const,
          schemaVersion: 'v6' as const,
          valueId: words.columnId,
        },
        words: words.words,
      },
    }),
  };
  const when = hasWordsAnd(asked, carries, (sentence) => {
    throw new Error(sentence);
  });
  const exactly =
    cents !== undefined && places !== null ? units(cents, places) : undefined;
  return {
    says: [
      `“${words.words}”`,
      ...(direction ? [`money ${direction}`] : []),
      ...(exactly === undefined ? [] : [`exactly ${exactly} ${currency!}`]),
      ...(days
        ? [`day ${String(days.first)} to ${String(days.last)} of its month`]
        : []),
      ...(once ? ['once a month'] : []),
      ...(typeof said.parts === 'string'
        ? [`to ${said.parts.replaceAll('\n', ' and ')}`]
        : []),
      ...(whole.length
        ? [`with what “${by.label}” says of the whole entry`]
        : []),
    ].join(', '),
    patch: {
      kind: 'declareRowRule',
      label: nameOf(words.words, taken),
      source: by.sourceId,
      make: make.entityId,
      ...(direction && { direction }),
      ...asked,
      ...(exactly !== undefined && { exactly }),
      ...(currency && { currency }),
      ...(once && { once }),
      ...said,
    },
    fits: {
      ...(direction && { direction }),
      ...(exactly !== undefined && {
        amount: { is: 'equal' as const, value: exactly, currency: currency! },
      }),
      ...(when && { when }),
    },
  };
}
