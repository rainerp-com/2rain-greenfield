/**
 * LOOKUP-KEEP-1: what a starting value is, from the values that were read,
 * and what a write does with it. Exact arithmetic, no reading and no writing
 * here: the interpreter reads the linked record and the owner's table.
 */
import {
  canonicalDecimalText,
  exactOf,
  roundHalfAwayFromZero,
  type Exact,
} from './line-totals.js';
import type { CompiledStartingValue } from './starting-value-schema.js';

type Value = string | number | boolean | null;

/** One live row of the owner's mark-up table. */
export interface MarkUpRow {
  readonly upTo: string | null;
  readonly percent: string | null;
}

export interface StartingValueSources {
  readonly source: Value;
  readonly atLeast?: Value;
  readonly otherwise?: Value;
  /** Every row that may apply; read only when a source was found. */
  readonly bands?: readonly MarkUpRow[];
}

/** What a field starts as, and where that came from. */
export interface StartingValue {
  readonly value: Value;
  readonly basis: string | null;
}

/** Why no value may be written: the owner's table answers twice, or not at
 * all in the field's places. The sentence names no amount: whoever saves may
 * not be allowed to see it. */
export class StartingValueRefusal extends Error {
  readonly name = 'StartingValueRefusal';
}

export const TYPED_OVER = 'Typed over';
/** Typed where nothing was looked up. */
export const TYPED_ONLY = 'Typed';
/** Nothing to look up: the page says so, instead of an empty line. */
const nothing = (names: CompiledStartingValue['names']): StartingValue => ({
  value: null,
  basis: `Nothing in “${names.source}”`,
});

const exact = (value: Value | undefined): Exact | null =>
  value === null || value === undefined || typeof value === 'boolean'
    ? null
    : exactOf(String(value));

function compare(left: Exact, right: Exact): number {
  const scale = Math.max(left.scale, right.scale);
  const at = (value: Exact) =>
    value.coefficient * 10n ** BigInt(scale - value.scale);
  const difference = at(left) - at(right);
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}

/** Two stored values that are the same one, however they are spelled. */
export function sameStartingValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  const [a, b] = [left, right].map((value) =>
    typeof value === 'string' || typeof value === 'number'
      ? exactOf(String(value))
      : null,
  );
  return !!a && !!b && compare(a, b) === 0;
}

/**
 * The one row for `source`: the smallest "up to" that is not below it, else
 * the row without one. Null: no row. Two rows for it are refused, never one
 * of them taken.
 */
export function markUpRowFor(
  rows: readonly MarkUpRow[],
  source: string,
  names: Pick<CompiledStartingValue['names'], 'bands' | 'upTo'>,
): MarkUpRow | null {
  const amount = exactOf(source);
  if (!amount) return null;
  let best: { row: MarkUpRow; upTo: Exact | null } | null = null;
  let twice = false;
  for (const row of rows) {
    const upTo = exact(row.upTo);
    if (upTo && compare(upTo, amount) < 0) continue;
    const order = !best
      ? -1
      : upTo && best.upTo
        ? compare(upTo, best.upTo)
        : upTo
          ? -1
          : best.upTo
            ? 1
            : 0;
    if (order < 0) {
      best = { row, upTo };
      twice = false;
    } else if (order === 0) twice = true;
  }
  if (twice)
    throw new StartingValueRefusal(
      `Two records of “${names.bands ?? ''}” have the same “${names.upTo ?? ''}”, or none, so it is not clear which one applies. Change or archive one of them, or type the amount yourself.`,
    );
  const percent = best && exact(best.row.percent);
  if (best && !percent)
    throw new StartingValueRefusal(
      `A record of “${names.bands ?? ''}” has no percentage. Fill it in, or type the amount yourself.`,
    );
  if (percent && compare(percent, { coefficient: -100n, scale: 0 }) < 0)
    throw new StartingValueRefusal(
      `A record of “${names.bands ?? ''}” takes off more than everything. Change its percentage, or type the amount yourself.`,
    );
  return best?.row ?? null;
}

const shown = (value: Value): string => {
  const parsed = exact(value);
  return parsed
    ? canonicalDecimalText(parsed.coefficient, parsed.scale)
    : String(value);
};
const money = (value: Value): string => {
  const [whole = '', fraction = ''] = shown(value).split('.');
  return `${whole}.${fraction.padEnd(2, '0')}`;
};

function fitted(rule: CompiledStartingValue, value: Exact): string {
  const { precision, scale } = rule.decimal!;
  const coefficient = roundHalfAwayFromZero(value, scale);
  const size = coefficient < 0n ? -coefficient : coefficient;
  if (size >= 10n ** BigInt(precision))
    throw new StartingValueRefusal(
      `The value from “${rule.names.source}” is too large for this field. Type the amount yourself.`,
    );
  return canonicalDecimalText(coefficient, scale);
}

/** What the field starts as, from what was read. */
export function startingValueOf(
  rule: CompiledStartingValue,
  read: StartingValueSources,
): StartingValue {
  const { names } = rule;
  const otherwise = (): StartingValue =>
    read.otherwise === null || read.otherwise === undefined
      ? nothing(names)
      : {
          value: rule.decimal
            ? fitted(rule, exact(read.otherwise)!)
            : read.otherwise,
          basis: names.otherwise ?? null,
        };
  if (!rule.decimal)
    return read.source === null || read.source === ''
      ? otherwise()
      : { value: read.source, basis: names.source };
  const source = exact(read.source);
  const atLeast = exact(read.atLeast);
  const least = (): StartingValue => ({
    value: fitted(rule, atLeast!),
    basis: names.atLeast ?? null,
  });
  if (!source) return atLeast ? least() : otherwise();
  let value = source;
  let basis = names.source;
  if (rule.bands || rule.percent !== undefined) {
    const row = rule.bands
      ? markUpRowFor(read.bands ?? [], String(read.source), names)
      : { upTo: null, percent: rule.percent! };
    // A gap in the owner's table is never bridged with another amount.
    if (!row)
      return {
        value: null,
        basis: `No record of “${names.bands ?? ''}” covers it`,
      };
    const percent = exact(row.percent)!;
    // source x (100 + percent) / 100, exact until the one rounding.
    value = {
      coefficient:
        source.coefficient *
        (100n * 10n ** BigInt(percent.scale) + percent.coefficient),
      scale: source.scale + percent.scale + 2,
    };
    const sign = percent.coefficient < 0n ? 'less' : 'plus';
    basis = `${names.source} ${money(read.source)} ${sign} ${shown(row.percent).replace('-', '')} %`;
  }
  return atLeast && compare(atLeast, value) > 0
    ? least()
    : { value: fitted(rule, value), basis };
}

/** The most a field of one line of text holds (`record-field.ts`). */
const NOTE_LENGTH = 240;
/** `text` with these names no longer than `most`, also one cut before. */
function withShortNames(
  text: string,
  names: readonly string[],
  most: number,
): string {
  for (const name of names) {
    if (name.length <= most) continue;
    const short = `${name.slice(0, most - 1).trimEnd()}…`;
    text = text.replaceAll(name, short);
    for (let at = name.length - 1; at >= most; at -= 1)
      text = text.replaceAll(`${name.slice(0, at).trimEnd()}…`, short);
  }
  return text;
}
/**
 * The first of these that fits the field, each with shorter names before the
 * next is tried. An amount is never cut: the last one names none.
 */
function fitting(texts: readonly string[], names: readonly string[]): string {
  for (const text of texts)
    for (const most of [NOTE_LENGTH, 60, 40, 28, 20, 14]) {
      const short = withShortNames(text, names, most);
      if (short.length <= NOTE_LENGTH) return short;
    }
  return texts.at(-1)!;
}

/** What a rule calls its fields, for a note that is too long. */
export const namesOf = (
  rule: Pick<CompiledStartingValue, 'names'>,
): readonly string[] =>
  Object.values(rule.names)
    .flat()
    .filter((name) => name !== undefined);

/** The evidence of a value somebody typed, beside what would have been. */
export const typedOver = (
  found: StartingValue,
  names: readonly string[] = [],
): string =>
  found.basis === null
    ? TYPED_ONLY
    : fitting([`${TYPED_OVER}: ${found.basis}`, TYPED_ONLY], names);

/** The words again once the looked-up value is typed back in. */
export const notTypedOver = (basis: unknown): string | null => {
  if (typeof basis !== 'string') return null;
  const [first] = basis.split(SINCE) as [string];
  return first.startsWith(`${TYPED_OVER}: `)
    ? first.slice(TYPED_OVER.length + 2)
    : first;
};

/**
 * MARKUP-1: the cost on the record changed after its price was looked up. The
 * price stays as it was told; what it would be now is said beside it.
 */
const SINCE = '. Since then: ';
export type StartingValueHeld = 'issued' | 'agreed' | null;
export const sinceThen = (
  basis: string | null,
  now: StartingValue,
  /** What the field holds, which stays. */
  current: Value,
  /** Why nobody can empty it to take the new one; null: a person can. */
  held: StartingValueHeld = null,
  /** What the rule calls its fields: shortened first where it is too long. */
  names: readonly string[] = [],
): string | null => {
  if (now.basis === null) return basis;
  const first = basis ?? TYPED_ONLY;
  const said = `${first}${SINCE}${now.basis}`;
  const bare = `${TYPED_ONLY}${SINCE}what it is made of changed`;
  const fit = (...texts: readonly string[]) =>
    fitting(
      [...texts, `${first}${SINCE}what it is made of changed`, bare],
      names,
    );
  const [was, is] = [exact(current), exact(now.value)];
  if (!is) return fit(said);
  const makes = `${said}, which makes ${money(now.value)}`;
  if (!was) return fit(`${makes}. Save this record to take that`, makes);
  const scale = Math.max(was.scale, is.scale);
  const at = (value: Exact) =>
    value.coefficient * 10n ** BigInt(scale - value.scale);
  const more = at(is) - at(was);
  const by = `${money(canonicalDecimalText(more < 0n ? -more : more, scale))} ${more < 0n ? 'less' : 'more'}`;
  if (!held)
    return fit(
      `${makes}, ${by} than here. Empty this field and save to take that, as long as it is on no issued bill and not agreed`,
      `${makes}, ${by} than here`,
    );
  const stays = `${said}. It is ${held === 'issued' ? 'on an issued bill' : 'agreed'}, so it stays at ${money(current)}. Now it would be ${money(now.value)}, ${by}`;
  return fit(
    `${stays}: ${
      more < 0n
        ? 'give the difference back with a credit if you want to'
        : 'put the difference on a line of its own if you want to charge it'
    }`,
    stays,
    `${makes}, ${by} than here`,
  );
};
/** Whether something was said since, over these words. */
export const saysSince = (before: unknown): before is string =>
  typeof before === 'string' && before.includes(SINCE);

/** Two currencies that are not known to be one: nothing is converted. */
export const inAnotherCurrency = (name: string): StartingValue => ({
  value: null,
  basis: `“${name}” is not in the currency of this record`,
});

/**
 * LINK-START-1: the words beside a value that is looked up in places. They
 * alone say whether a person chose it, so each begins in its own way, and no
 * word names a record.
 */
export const CHOSEN = 'Chosen by a person';
const INSTEAD = `${CHOSEN}, not `;
/** A person took the link away: it stays empty until they choose one. */
export const LEFT_EMPTY = 'Left empty by a person';

/**
 * CHOICE-MEMORY-1: three things that look alike and are not.
 *
 * - Chosen: a person gave another value than the program would have, or it had
 *   none (`CHOSEN`). It counts, and can be the newest.
 * - Checked: a person saved what the program would have filled in. It counts in
 *   "how often" and is never the newest, or somebody who sees only their own
 *   records would undo a correction they could not see.
 * - Filled in: nobody said yes to it yet. It does not count.
 *
 * The words are the same whether the value came from earlier records or not:
 * they stay on the record, and whoever reads it may not know the others. How
 * often, when and by whom is worked out for the person who asks. Who wrote it
 * (a person, the assistant, a timed step) is told by the change, not by them.
 */
export const FILLED_UNCHECKED = 'Filled in by the program, not checked yet';
export const CHECKED = 'Checked by a person';
/** Nothing was found, or it is not shown to them: the same words. */
export const NOT_FILLED = 'Not filled in';
/** How the words are read by the statement that counts (`choice-memory.ts`). */
export const CHOSEN_WORDS = {
  begins: [CHOSEN, TYPED_ONLY],
  checked: CHECKED,
} as const;
/** What is told to the one who asks, of records they may open. */
export interface ChosenTold {
  readonly times: number;
  /** There are more than were counted. */
  readonly more?: true;
  /** FIRST-GUESS-1: so many of them stand on records that a file brought in:
   * nobody here looked at those. */
  readonly brought?: number;
  /** The day by the company's calendar, `YYYY-MM-DD`; null: not known. */
  readonly last: string | null;
  readonly by: string | null;
}
export const chosenWords = ({
  times,
  more,
  brought = 0,
  last,
  by,
}: ChosenTold): string =>
  `chosen ${more ? 'at least ' : ''}${times === 1 ? 'once' : `${String(times)} times`} ${
    brought === 0
      ? 'before'
      : brought === times
        ? 'in records that were brought in'
        : `before, ${String(brought)} of them in records that were brought in`
  }${last === null ? '' : `, last on ${last}`}${by === null ? '' : ` by ${by}`}`;

/** FIRST-GUESS-1: never told as a choice, and never without its reason. */
export const guessWords = (why: string): string => `A guess: ${why}`;

/** Why a place that holds something gives nothing. */
export type PlaceRefusal = 'unseen' | 'archived' | 'company' | 'long';
/** What one place gave; a null value without a reason: nothing is there. */
export interface PlaceAnswer {
  readonly value: Value | Readonly<Record<string, unknown>>;
  readonly why?: PlaceRefusal;
}

export const chosenByPerson = (
  found: string | null,
  names: readonly string[],
): string =>
  found === null ? CHOSEN : fitting([`${INSTEAD}“${found}”`, CHOSEN], names);

/** The form suggests such a value; nobody else fills it in. */
export const ONLY_SUGGESTED =
  'Not filled in: a person chooses this on the form';

/** The link it came through was changed, and it still holds what it held. */
const STAYS = 'Stays as it was';
const STAYS_AT = 'Stays at ';
export const saysStays = (basis: unknown): basis is string =>
  typeof basis === 'string' &&
  (basis.startsWith(STAYS) || basis.startsWith(STAYS_AT));
export const couldNotFollow = (
  place: string,
  names: readonly string[],
): string =>
  fitting([`${STAYS}: “${place}” could not be filled in here`, STAYS], names);
/** It must be filled in, and the changed link gives nothing. An amount is
 * told, for it is the one of before. */
export const staysFilled = (
  why: string | null,
  names: readonly string[],
  rule?: Pick<CompiledStartingValue, 'decimal'>,
  value: Value = null,
): string => {
  const stays =
    rule?.decimal && exact(value)
      ? `${STAYS_AT}${rule.decimal.scale === 2 ? money(value) : shown(value)}`
      : STAYS;
  return fitting(
    [
      ...(why === null ? [] : [`${stays}: it must be filled in. ${why}`]),
      stays,
    ],
    names,
  );
};
/** Whether a person chose what the field holds, or its emptiness. */
export const saysChosen = (basis: unknown): boolean =>
  typeof basis === 'string' &&
  (basis === LEFT_EMPTY ||
    basis.startsWith(CHOSEN) ||
    basis === CHECKED ||
    basis === TYPED_ONLY ||
    basis.startsWith(`${TYPED_OVER}: `));

/** Why the field stays empty: the first place that holds something it may not
 * give, else that there is nothing in any of them. */
export function nothingInPlaces(
  asked: readonly { readonly name: string; readonly why?: PlaceRefusal }[],
  names: readonly string[],
): string {
  const refused = asked.find(({ why }) => why !== undefined);
  if (refused?.why === 'unseen')
    return fitting(
      [`Not filled in: “${refused.name}” is not shown to you`, 'Not filled in'],
      names,
    );
  if (refused)
    return fitting(
      [
        refused.why === 'archived'
          ? `Not filled in: the record in “${refused.name}” is archived`
          : refused.why === 'long'
            ? `Not filled in: what is in “${refused.name}” is too long for this field`
            : `Not filled in: what is in “${refused.name}” belongs to another company`,
        'Not filled in',
      ],
      names,
    );
  return fitting(
    [
      `Nothing in ${asked.map(({ name }) => `“${name}”`).join(' or ')}`,
      'Nothing to look up',
    ],
    names,
  );
}

/** The same choice, text, moment or address, whatever revision it carries. */
export function samePlaceValue(left: unknown, right: unknown): boolean {
  if (sameStartingValue(left ?? null, right ?? null)) return true;
  const plain = (value: unknown) => {
    if (typeof value !== 'object' || value === null) return null;
    const { revision: _revision, ...rest } = value as Record<string, unknown>;
    void _revision;
    return JSON.stringify(
      Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1)),
      (_key, one: unknown) =>
        typeof one === 'object' && one !== null && !Array.isArray(one)
          ? Object.fromEntries(
              Object.entries(one).sort(([a], [b]) => (a < b ? -1 : 1)),
            )
          : one,
    );
  };
  const [a, b] = [plain(left), plain(right)];
  return a !== null && a === b;
}
