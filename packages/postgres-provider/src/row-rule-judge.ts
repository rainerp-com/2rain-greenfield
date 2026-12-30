/**
 * BANK-RULES-1: one row of a source beside the rules of a company: which fit it,
 * what of a rule it does not meet, and what its parts come to. One way for the
 * press that books, the list of rows and their rules, the look back before a rule
 * is agreed to, and the rule that is proposed after the second time.
 */
import {
  conditionMisses,
  conditionReads,
  conditionWords,
  type Condition,
  type ConditionValue,
} from '../../canonical-model/src/condition.js';
import type { ProvidedSource } from '../../canonical-model/src/engine-sources.js';
import type { ValidationScalar } from '../../canonical-model/src/formula-validation.js';
import { CURRENCY_MINOR_UNITS_V0 } from '../../canonical-model/src/index.js';
import {
  fitsRows,
  type RowPart,
  type RowRule,
  type RowTake,
  type RowValue,
} from '../../canonical-model/src/row-rule.js';
import {
  fittingRule,
  type FittingRule,
} from '../../canonical-model/src/row-rule-fits.js';
import {
  splitParts,
  type HowMuch,
} from '../../canonical-model/src/row-rule-split.js';
import { sourceValues } from '../../canonical-model/src/source-condition.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SourceRowsOfRecord } from './engine-source-list.js';
import { RowRefusal } from './row-hosts.js';
import type { Fitting } from './row-rule-waits.js';

/** One row of a source, as this person reads it. */
export interface RowRead {
  readonly source: ProvidedSource;
  readonly thing: string;
  readonly key: string;
  readonly values: Readonly<Record<string, string | null>>;
  readonly day: string | null;
  /** Whole cents with their sign; null where a row has no amount. */
  readonly cents: bigint | null;
  readonly currency: string | null;
  readonly words: string;
  readonly done: boolean;
}
export const placesOf = (currency: string | null): number | null =>
  currency !== null && Object.hasOwn(CURRENCY_MINOR_UNITS_V0, currency)
    ? CURRENCY_MINOR_UNITS_V0[currency as keyof typeof CURRENCY_MINOR_UNITS_V0]
    : null;
/** An exact amount as whole cents; null where it has parts of a cent. */
export function centsOf(amount: string, places: number): bigint | null {
  const [, minus, whole, part = ''] =
    /^(-?)(\d+)(?:\.(\d+))?$/u.exec(amount) ?? [];
  if (whole === undefined || /[1-9]/u.test(part.slice(places))) return null;
  const cents = BigInt(whole + part.slice(0, places).padEnd(places, '0'));
  return minus ? -cents : cents;
}
export const sizeOf = (cents: bigint) => (cents < 0n ? -cents : cents);
/** As people read it: 1,234.50, without its sign. */
export function shownCents(cents: bigint, places: number): string {
  const digits = sizeOf(cents)
    .toString()
    .padStart(places + 1, '0');
  const whole = digits
    .slice(0, digits.length - places)
    .replaceAll(/\B(?=(?:\d{3})+$)/gu, ',');
  return places ? `${whole}.${digits.slice(-places)}` : whole;
}
/** As a field of a record takes it: 850, 12.5. */
export function storedCents(cents: bigint, places: number): string {
  const digits = sizeOf(cents)
    .toString()
    .padStart(places + 1, '0');
  const part = places ? digits.slice(-places).replace(/0+$/u, '') : '';
  const whole = digits.slice(0, digits.length - places);
  return part ? `${whole}.${part}` : whole;
}
/** What a rule puts into a field for this row; null: nothing. */
export function valueFor(
  row: RowRead,
  value: RowValue,
  day: string | null,
  /** What the rule is called, for what is refused. */
  label: string,
): string | null {
  const places = placesOf(row.currency);
  const found = (() => {
    switch (value.from) {
      case 'column': {
        const text = row.values[value.columnId] || (value.or ?? null);
        // CARD-1: a record stands in its column as its type and its ID.
        return row.source.columns.find(
          ({ columnId }) => columnId === value.columnId,
        )?.value.kind === 'record'
          ? (text?.split(' ').at(-1) ?? null)
          : text;
      }
      case 'fixed':
        return value.value;
      case 'direction':
        return row.cents !== null && row.cents < 0n ? value.out : value.in;
      case 'day':
        return day;
      case 'size':
        if (value.currency !== undefined && value.currency !== row.currency)
          throw new RowRefusal(
            'refused',
            `“${label}” writes the amount into a field that is always in ${value.currency}, and this row is in ${row.currency ?? 'no currency'}. Nothing was done.`,
          );
        return row.cents === null || places === null
          ? null
          : storedCents(row.cents, places);
    }
  })();
  return found === '' ? null : found;
}
export const dayMoved = (day: string, by: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** A row as its source told it, in what a rule goes by. */
export function readRow(
  source: ProvidedSource,
  rowId: string,
  values: Readonly<Record<string, string | null>>,
): RowRead {
  const { carries } = source;
  const columnOf = (id: string | undefined) =>
    source.columns.find(({ columnId }) => columnId === id);
  const amount = columnOf(carries?.amount?.columnId);
  const currency =
    amount?.value.kind !== 'money'
      ? null
      : typeof amount.value.currency === 'string'
        ? amount.value.currency
        : (values[amount.value.currency.columnId] ?? null);
  const places = placesOf(currency);
  const typed = amount && values[amount.columnId];
  const done = carries?.done;
  return {
    source,
    thing: carries!.thing,
    key: rowId,
    values,
    day: (carries?.day && values[carries.day.columnId]) ?? null,
    cents: typed && places !== null ? centsOf(typed, places) : null,
    currency,
    words: (carries?.words && values[carries.words.columnId]) ?? '',
    done: done !== undefined && values[done.columnId] === done.value,
  };
}

/** A value of the row, as the condition language reads it. */
const valueOf =
  ({ source, values }: RowRead) =>
  (operand: ConditionValue['operand']): ValidationScalar | null => {
    if (operand.kind !== 'engine') return null;
    const column = source.columns.find(
      ({ columnId }) => columnId === operand.valueId,
    );
    const value = column && (values[column.columnId] ?? null);
    if (!column || value === null || value === undefined || value === '')
      return null;
    const { value: of } = column;
    switch (of.kind) {
      case 'date':
        return { kind: 'date', value: value.slice(0, 10) };
      case 'yesNo':
        return { kind: 'boolean', value: value === 'true' || value === 'yes' };
      case 'count':
      case 'quantity':
      case 'money':
        return {
          kind: 'decimal',
          value,
          precision: 38,
          scale: 18,
          currency:
            of.kind !== 'money'
              ? null
              : typeof of.currency === 'string'
                ? of.currency
                : (values[of.currency.columnId] ?? null),
          unit: null,
        };
      // A moment is no day until a company says where; a rule is not asked it.
      case 'instant':
        return null;
      default:
        return { kind: 'text', value };
    }
  };

/** The words a person knows a row by: its usual text, or else every text it has. */
export const wordsOf = ({ source, values, words }: RowRead): string =>
  words ||
  source.columns
    .flatMap(({ columnId, value }) =>
      value.kind === 'text' && values[columnId] ? [values[columnId]] : [],
    )
    .join(', ');

/** The currencies in which a rule names the amount of a part. */
const partCurrencies = ({ make }: RowRule): readonly string[] =>
  (make.lines?.parts ?? []).flatMap(({ take }) =>
    take.kind === 'amount' ? [take.currency] : [],
  );

/** The words of a term are the same for every row of its source. */
const wordsOfTerms = new WeakMap<object, WeakMap<object, string>>();
function termWords(term: Condition, source: ProvidedSource): string {
  const known = wordsOfTerms.get(source) ?? new WeakMap<object, string>();
  wordsOfTerms.set(source, known);
  const words = known.get(term) ?? conditionWords(term, sourceValues(source));
  known.set(term, words);
  return words;
}

/** What of a rule this row does not meet, in words. */
export const missesOf = (rule: RowRule, row: RowRead): readonly string[] => {
  const { direction, amount, when } = rule;
  const misses: string[] = [];
  if (direction && (row.cents === null || row.cents === 0n))
    misses.push('it has no amount');
  else if (direction && row.cents! < 0n !== (direction === 'out'))
    misses.push(
      direction === 'out'
        ? 'the rule is for money out, and this came in'
        : 'the rule is for money in, and this went out',
    );
  if (amount) {
    const places = placesOf(amount.currency);
    const said = places === null ? null : centsOf(amount.value, places);
    const size = row.cents === null ? null : sizeOf(row.cents);
    const holds =
      said !== null &&
      size !== null &&
      row.currency === amount.currency &&
      (amount.is === 'equal' ? size === said : size <= said);
    if (!holds)
      misses.push(
        row.currency !== amount.currency || size === null || said === null
          ? `the rule is for ${amount.currency}`
          : `the rule says ${amount.is === 'equal' ? '' : 'at most '}${shownCents(said, places!)}, this is ${shownCents(size, places!)}`,
      );
  }
  const other = partCurrencies(rule).find((one) => one !== row.currency);
  if (other !== undefined && other !== amount?.currency)
    misses.push(`the rule has a part in ${other}`);
  if (when)
    misses.push(
      ...conditionMisses(when, valueOf(row), null).map(
        (one) => `it is not so that ${termWords(one, row.source)}`,
      ),
    );
  return misses;
};

/**
 * Whether one of these rules of a source goes by a column that is kept from the person:
 * it comes as empty, so a rule would seem not to fit, or make something with a gap. What
 * no rule goes by stops nothing.
 */
export function readsKept(
  { sourceId, carries, columns }: ProvidedSource,
  rules: readonly RowRule[],
  withheld: readonly { readonly columnId: string }[],
): boolean {
  if (!withheld.length) return false;
  const kept = new Set(withheld.map(({ columnId }) => columnId));
  const amount = columns.find(
    ({ columnId }) => columnId === carries?.amount?.columnId,
  );
  const unit =
    amount?.value.kind === 'money' && typeof amount.value.currency !== 'string'
      ? amount.value.currency.columnId
      : undefined;
  return rules.some((rule) => {
    if (rule.sourceId !== sourceId || !fitsRows(rule)) return false;
    const { direction, amount: size, when, once, make } = rule;
    const values = [
      ...make.fields,
      ...(make.lines?.whole ?? []),
      ...(make.lines?.parts ?? []).flatMap(({ fields }) => fields),
    ].map(({ value }) => value);
    const from = (...kinds: readonly RowValue['from'][]) =>
      values.some((value) => kinds.includes(value.from));
    return [
      // Whether it is done already is asked of every row.
      carries?.done?.columnId,
      ...(direction || size || make.lines || from('direction', 'size')
        ? [amount?.columnId, unit]
        : []),
      ...(once || from('day') ? [carries?.day?.columnId] : []),
      ...(when
        ? conditionReads(when).map((one) =>
            one.kind === 'engine' ? one.valueId : undefined,
          )
        : []),
      ...values.map((value) =>
        value.from === 'column' ? value.columnId : undefined,
      ),
    ].some((id) => id !== undefined && kept.has(id));
  });
}

/** A row as the other rows of its rule are told of it; null: the rule does not fit. */
export const fittingRow = (rule: RowRule, row: RowRead): Fitting | null =>
  missesOf(rule, row).length
    ? null
    : {
        key: row.key,
        day: row.day,
        done: row.done,
        shown: [
          row.day,
          row.cents === null
            ? null
            : `${shownCents(row.cents, placesOf(row.currency)!)} ${row.currency!}`,
        ]
          .filter(Boolean)
          .join(', '),
      };

/** The rules that fit rows, each with what this row does not meet, and which of
 * them is meant. */
export function judged(
  rules: readonly RowRule[],
  rowOf: (rule: RowRule) => RowRead | undefined,
): {
  readonly all: readonly {
    readonly ruleId: string;
    readonly label: string;
    readonly misses: readonly string[];
  }[];
  readonly fit: FittingRule<string>;
} {
  const all = rules.flatMap((rule) => {
    const row = rowOf(rule);
    return row && fitsRows(rule)
      ? [
          {
            ruleId: rule.ruleId,
            label: rule.label,
            misses: missesOf(rule, row),
          },
        ]
      : [];
  });
  return { all, fit: fittingRule(all) };
}

/** The rows of any source, as this person reads them. */
export interface RowSources {
  readonly rowsOf: SourceRowsOfRecord;
  readonly sourceOf: (sourceId: string) => ProvidedSource | undefined;
}
const figureOf = async (
  { rowsOf, sourceOf }: RowSources,
  view: RequestRuntimeView,
  company: string,
  { of }: Extract<RowTake, { kind: 'rate' }>,
  /** The end of this day. */
  before: string | null,
  currency: string,
  /** What is owed goes down with money out, and what is owed to us with money in. */
  out: boolean,
): Promise<bigint> => {
  const source = sourceOf(of.sourceId);
  const column = source?.columns.find((one) => one.columnId === of.columnId);
  const found =
    source &&
    (await rowsOf(view, {
      sourceId: of.sourceId,
      company,
      most: source.limits.rows,
      ...(before !== null && { day: before }),
    }));
  if (!found || column?.value.kind !== 'money')
    throw new RowRefusal(
      'refused',
      'A part is worked out from a figure that is not shown to you, or is not there any more. Nothing was done.',
    );
  const unit = column.value.currency;
  const rows = found.rows.filter(
    ({ values }) =>
      values[of.where.columnId] === of.where.value &&
      (typeof unit === 'string' ? unit : values[unit.columnId]) === currency,
  );
  if (rows.length > 1)
    throw new RowRefusal(
      'refused',
      `More than one figure of ${source.label} has the value ${of.where.value}. Nothing was done.`,
    );
  const cents = centsOf(
    rows[0]?.values[of.columnId] ?? '0',
    placesOf(currency)!,
  );
  // Debit less credit: what is owed stands below nothing. On the other side
  // there is nothing to work a part out from.
  const owed = out ? -(cents ?? 0n) : (cents ?? 0n);
  return owed > 0n ? owed : 0n;
};

export const NOT_SPLIT =
  'This row has no amount that can be split. Nothing was done.';
/** What each part of a row comes to, or why it cannot be split. */
export async function splitRow(
  sources: RowSources,
  view: RequestRuntimeView,
  company: string,
  row: Pick<RowRead, 'cents' | 'currency'>,
  chosen: readonly RowPart[],
  day: string | null,
): Promise<{
  readonly parts: readonly bigint[];
  /** What a part was worked out from, as it stood at the end of that day. */
  readonly figures: readonly {
    readonly part: number;
    readonly of: string;
    readonly day: string | null;
    readonly cents: bigint;
  }[];
}> {
  const { cents } = row;
  const places = placesOf(row.currency);
  if (cents === null || cents === 0n || places === null)
    throw new RowRefusal('refused', NOT_SPLIT);
  const figures: {
    part: number;
    of: string;
    day: string | null;
    cents: bigint;
  }[] = [];
  const takes: HowMuch[] = [];
  for (const [at, { take }] of chosen.entries()) {
    if (take.kind === 'amount' && take.currency !== row.currency)
      throw new RowRefusal(
        'refused',
        `Part ${String(at + 1)} is ${take.amount} ${take.currency}, and this row is in ${row.currency!}. Nothing was done.`,
      );
    if (take.kind !== 'rate') {
      takes.push(
        take.kind === 'amount'
          ? { kind: 'amount', cents: centsOf(take.amount, places) ?? 0n }
          : take,
      );
      continue;
    }
    const { percent, over, of } = take;
    const before = day === null ? null : dayMoved(day, -1);
    const owed = await figureOf(
      sources,
      view,
      company,
      take,
      before,
      row.currency!,
      cents < 0n,
    );
    figures.push({ part: at, of: of.where.value, day: before, cents: owed });
    takes.push({ kind: 'rate', percent, over, of: owed });
  }
  const split = splitParts(cents, takes);
  if ('problem' in split)
    throw new RowRefusal(
      'refused',
      split.problem.why === 'nothing'
        ? `Part ${String(split.problem.part + 1)} comes to 0.00. Nothing was done.`
        : split.problem.why === 'tooMuch'
          ? `The parts come to more than ${shownCents(cents, places)}, or leave nothing for the last one. Nothing was done.`
          : split.problem.why === 'notAPercent'
            ? `Part ${String(split.problem.part + 1)} is no percent. Write it as 80 or 12.5.`
            : 'The last part takes what is left, and only that one.',
    );

  return { parts: split.parts, figures };
}
