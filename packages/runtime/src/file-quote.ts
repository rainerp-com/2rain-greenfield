/**
 * FILL-FROM-FILE-2: what the words quoted from a file prove about a value.
 *
 * A reader's "sure" is a claim; the quote is the evidence. `proven`: the
 * quote states exactly this value and can be read one way only. `check`: the
 * value is one of several readings (named for the person), or the quote says
 * it in words code cannot verify. `absent`: the quote does not carry it.
 */
import { numberReadings } from '@north-star/runtime/file-words';
import type { FillField } from './file-read.js';

export type QuoteProof =
  | { readonly kind: 'absent' }
  /** `heading`: what the quote says besides the value itself. */
  | { readonly kind: 'proven'; readonly heading: string }
  | { readonly kind: 'check'; readonly readings: readonly string[] };

const ABSENT: QuoteProof = { kind: 'absent' };
const proven = (heading: string): QuoteProof => ({ kind: 'proven', heading });
const check = (readings: readonly string[] = []): QuoteProof => ({
  kind: 'check',
  // One reading is the value itself: there is nothing to choose between.
  readings: readings.length > 1 ? readings.slice(0, 4) : [],
});
const distinct = (values: readonly string[]) => [...new Set(values)];

/** One date, time or number of the quote: every way it can be read. */
interface Stated {
  readonly readings: readonly string[];
  /** False when even a single reading rests on a guess (a two-digit year). */
  readonly sure: boolean;
  /** Where it stands in the quote. */
  readonly from: number;
  readonly to: number;
}

/** The quote without these: what is left says what they are. */
const without = (quote: string, stated: readonly Stated[]) =>
  stated.reduce(
    (left, { from, to }) =>
      left.slice(0, from) + ' '.repeat(to - from) + left.slice(to),
    quote,
  );

/** `value` against everything of its kind the quote states. */
function prove(
  quote: string,
  stated: readonly Stated[],
  value: string,
): QuoteProof {
  const holding = stated.filter((one) => one.readings.includes(value));
  if (holding.length === 0) return ABSENT;
  return holding.some((one) => one.sure && one.readings.length === 1) &&
    holding.length === stated.length
    ? proven(without(quote, stated))
    : check(distinct(stated.flatMap((one) => one.readings)));
}

const pad = (value: string | number) => String(value).padStart(2, '0');

/** 31 February parses, but as another day. */
export const isCalendarDate = (iso: string) => {
  const day = new Date(`${iso}T00:00:00Z`);
  return (
    /^\d{4}-\d{2}-\d{2}$/u.test(iso) &&
    !Number.isNaN(day.getTime()) &&
    day.toISOString().startsWith(iso)
  );
};

/** Month words of the languages business papers here come in, by month. */
const MONTH_LOCALES = 'en de fr es it pt nl da sv nb pl cs ru uk tr'.split(' ');
let monthWords: ReadonlyMap<string, ReadonlySet<number>> | undefined;
function monthsNamed(word: string): readonly number[] {
  if (!monthWords) {
    const words = new Map<string, Set<number>>();
    for (const locale of MONTH_LOCALES)
      for (const month of ['long', 'short'] as const) {
        const format = new Intl.DateTimeFormat(locale, {
          day: 'numeric',
          month,
          timeZone: 'UTC',
        });
        for (let index = 0; index < 12; index += 1)
          for (const part of format.formatToParts(Date.UTC(2026, index, 3)))
            if (part.type === 'month') {
              const name = part.value.toLowerCase().replaceAll('.', '');
              words.set(name, (words.get(name) ?? new Set()).add(index + 1));
            }
      }
    monthWords = words;
  }
  return [...(monthWords.get(word.toLowerCase()) ?? [])];
}

const NUMERIC_DATE =
  /(?<![\d./-])(\d{1,2})\s?([-/.])\s?(\d{1,2})\s?\2\s?(\d{4}|\d{2})(?!\d|[./-]\d)/gu;
const ISO_DATE =
  /(?<![\d./-])(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?!\d|[./-]\d)/gu;
const DAY_MONTH_YEAR =
  /(?<![\d./-])(\d{1,2})(?:st|nd|rd|th|\.)?[\s-]{1,3}(?:(?:of|de)\s)?(\p{L}{3,12})\.?,?[\s-]{1,3}(?:de\s)?(\d{4}|\d{2})(?!\d|[./-]\d)/giu;
const MONTH_DAY_YEAR =
  /(?<!\p{L})(\p{L}{3,12})\.?\s{1,3}(\d{1,2})(?:st|nd|rd|th)?,?\s{1,3}(\d{4})(?!\d|[./-]\d)/giu;

const RANGE =
  /\d(?:st|nd|rd|th|\.)?\s?(?:[-–—/+&]|to|and|until|bis|und|et|au|y|e|en|tot)\s?$/iu;

function datesIn(quote: string, value: string): Stated[] {
  const found: Stated[] = [];
  const add = (
    match: RegExpExecArray,
    year: string,
    days: readonly (readonly [month: string | number, day: string])[],
  ) => {
    const at = match.index;
    // Two digits do not state a century: the value's own, and never certain.
    const full =
      year.length === 4
        ? year
        : value.slice(2, 4) === year
          ? value.slice(0, 4)
          : `20${year}`;
    const readings = distinct(
      days.map(([month, day]) => `${full}-${pad(month)}-${pad(day)}`),
    ).filter(isCalendarDate);
    // "3 to 4 April 2026" states two days, and only one of them in full.
    const range = RANGE.test(quote.slice(Math.max(0, at - 12), at));
    if (readings.length > 0)
      found.push({
        readings,
        sure: year.length === 4 && !range,
        from: at,
        to: at + match[0].length,
      });
  };
  for (const match of quote.matchAll(ISO_DATE))
    add(match, match[1]!, [[match[3]!, match[4]!]]);
  for (const match of quote.matchAll(NUMERIC_DATE))
    add(match, match[4]!, [
      [match[3]!, match[1]!],
      [match[1]!, match[3]!],
    ]);
  for (const match of quote.matchAll(DAY_MONTH_YEAR))
    add(
      match,
      match[3]!,
      monthsNamed(match[2]!).map((month) => [month, match[1]!]),
    );
  for (const match of quote.matchAll(MONTH_DAY_YEAR))
    add(
      match,
      match[3]!,
      monthsNamed(match[1]!).map((month) => [month, match[2]!]),
    );
  return found;
}

const TIME =
  /(?<![\d:.])(\d{1,2})(?:([:h.])(\d{2}))?(?::(\d{2}))?\s?([ap]\.?m\b)?(?![\d:])/giu;

function timesIn(quote: string): Stated[] {
  return [...quote.matchAll(TIME)].flatMap((match) => {
    const [all, hours, mark, minutes = '00', seconds = '00', half] = match;
    const place = { from: match.index, to: match.index + all.length };

    // "14" and "3.50" are not times; "2 pm" and "2.30 pm" are.
    if (!half && (mark === undefined || mark === '.')) return [];
    const hour = Number(hours);
    if (hour > (half ? 12 : 23) || Number(minutes) > 59) return [];
    const read = (h: number) => `${pad(h)}:${minutes}:${seconds}`;
    const morning = hour % 12;
    if (half)
      return [
        {
          readings: [read(/^p/iu.test(half) ? morning + 12 : morning)],
          sure: true,
          ...place,
        },
      ];
    // Without am or pm, "2:30" may be the night or the afternoon.
    return [
      {
        readings:
          hour === 0 || hour > 12
            ? [read(hour)]
            : [read(morning), read(morning + 12)],
        sure: true,
        ...place,
      },
    ];
  });
}

const wordedDate = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`));
const wordedTime = (time: string) => time.replace(/:00$/u, '');
const withSeconds = (time: string) => (time.length === 5 ? `${time}:00` : time);

const proveDate = (quote: string, value: string) =>
  prove(quote, datesIn(quote, value), value);
const proveTime = (quote: string, value: string) =>
  prove(quote, timesIn(quote), withSeconds(value));

function worded(
  proof: QuoteProof,
  word: (reading: string) => string,
): QuoteProof {
  return proof.kind === 'check' ? check(proof.readings.map(word)) : proof;
}

function proveMoment(quote: string, value: string): QuoteProof {
  const [day = '', clock = ''] = value.split('T');
  const date = worded(proveDate(quote, day), wordedDate);
  const time = worded(proveTime(quote, clock), wordedTime);
  if (date.kind === 'absent' || time.kind === 'absent') return ABSENT;
  if (date.kind === 'proven' && time.kind === 'proven')
    return proven(without(quote, [...datesIn(quote, day), ...timesIn(quote)]));
  const days =
    date.kind === 'check' && date.readings.length > 0
      ? date.readings
      : [wordedDate(day)];
  const clocks =
    time.kind === 'check' && time.readings.length > 0
      ? time.readings
      : [wordedTime(clock)];
  return check(days.flatMap((d) => clocks.map((c) => `${d} ${c}`)));
}

/** "007.50" and "7.5" are one number. */
export const plainNumber = (number: string) => {
  const [whole = '', fraction = ''] = number.replace('-', '').split('.');
  const digits = whole.replace(/^0+(?=\d)/u, '');
  const rest = fraction.replace(/0+$/u, '');
  const text = rest ? `${digits}.${rest}` : digits;
  return number.startsWith('-') && text !== '0' ? `-${text}` : text;
};

/** Every whole number of the quote; "1.200" may be 1.2 or twelve hundred. */
function numbersIn(quote: string): Stated[] {
  return [
    ...quote.matchAll(/\d(?:[\d.,'’]|[ \u00a0\u202f](?=\d{3}(?!\d)))*/gu),
  ].flatMap((match) => {
    const before = quote.slice(0, match.index);
    const after = quote.slice(match.index + match[0].length);
    const negative = /(?:^|[^\p{L}\p{N}])[-−]\p{Sc}?$/u.test(before);
    // "(500)" is a credit in accounts and an aside in a sentence.
    const bracketed = /\(\p{Sc}?$/u.test(before) && after.startsWith(')');
    const token = match[0].replace(/[.,'’]+$/u, '');
    // "3 250.00" may be one number or two: each is a number of the quote.
    const pieces = distinct([token, ...token.split(/\s/u)]);
    return pieces.flatMap((piece, index) => {
      const read = numberReadings(piece);
      const sizes = distinct(
        [read?.dot, read?.comma].flatMap((one) =>
          one ? [plainNumber(one)] : [],
        ),
      );
      const signed = index <= 1 && negative;
      const readings = distinct([
        ...sizes.map((size) => (signed ? plainNumber(`-${size}`) : size)),
        ...(bracketed ? sizes.map((size) => plainNumber(`-${size}`)) : []),
      ]);
      const from = match.index;
      return readings.length > 0
        ? [{ readings, sure: true, from, to: from + match[0].length }]
        : [];
    });
  });
}

/** Always for a person to compare: only a number that reads two ways is worded. */
function proveNumber(
  quote: string,
  value: string,
  fits: (reading: string) => boolean,
): QuoteProof {
  const holding = numbersIn(quote).filter((one) =>
    one.readings.includes(plainNumber(value)),
  );
  if (holding.length === 0) return ABSENT;
  return holding.some((one) => one.readings.length === 1)
    ? check()
    : check(holding[0]!.readings.filter(fits));
}

const escaped = (text: string) =>
  text.replace(/[\\^$.*+?()[\]{}|/-]/gu, '\\$&');

/**
 * Words that turn a statement round ("Not urgent", "No repair needed") and a
 * box nobody ticked ("[ ] Survey"): the quote then names a value it may deny.
 */
const DENIED =
  /(?<!\p{L})(?:not|no|non|none|never|without|neither|nor|excluding|except|nicht|kein\p{L}*|ohne|nie|pas|sans|aucune?|sin|ning[uú]n\p{L}*|senza|niet|geen|zonder|sem|não|ikke|inte|ej|uden|utan|nie|bez|не|без|değil)(?!\p{L})|n['’]t(?!\p{L})|\[\s*\]|\(\s*\)|\[?_{2,}\]?|[☐□▢⬜❏❑◻○◯]/iu;

/** The option whose own label the quote states, longest label first. */
function proveChoice(
  field: FillField,
  quote: string,
  value: string,
): QuoteProof {
  let rest = quote;
  const named: string[] = [];
  for (const option of [...field.options].sort(
    (a, b) => b.label.length - a.label.length,
  )) {
    const label = option.label.trim();
    if (!label) continue;
    const words = new RegExp(
      `(?<![\\p{L}\\p{N}])${escaped(label)}(?![\\p{L}\\p{N}])`,
      'giu',
    );
    // "Repair visit" does not also state "Repair".
    const left = rest.replace(words, '\u0000');
    if (left === rest) continue;
    rest = left;
    named.push(option.id);
  }
  if (named.length === 0) return check();
  if (!named.includes(value)) return ABSENT;
  // What stands around the label: an option called "No repair" denies nothing.
  if (named.length === 1 && DENIED.test(rest)) return check();
  return named.length === 1
    ? proven(rest.replaceAll('\u0000', ' '))
    : check(
        field.options.flatMap((o) => (named.includes(o.id) ? [o.label] : [])),
      );
}

/**
 * Yes or no as the whole answer: "Paid: yes", never the "No." of a number, and
 * never one of two printed words: "Paid: Yes | No" is a form nobody filled in.
 */
function proveYesNo(quote: string, value: string): QuoteProof {
  const answer = /(?:^|[:=?]\s*)(yes|true|no|false)$/iu.exec(quote);
  if (!answer?.[1] || DENIED.test(quote.slice(0, answer.index))) return check();
  return /^(?:yes|true)$/iu.test(answer[1]) === (value === 'true')
    ? proven(quote.slice(0, answer.index))
    : ABSENT;
}

const spaced = (text: string) =>
  text
    .toLowerCase()
    .replace(/['’]/gu, '')
    .replace(/[\s,]+/gu, ' ')
    .trim();

/** "Ann" is not stated by "Annette", nor "Room 1" by "Room 12" or "Room 1.5". */
function proveText(quote: string, value: string): QuoteProof {
  const wanted = spaced(value);
  const words = spaced(quote);
  if (!wanted) return ABSENT;
  const edge = (a: string, b: string) =>
    /[\p{L}\p{N}]/u.test(a) && /[\p{L}\p{N}]/u.test(b);
  for (let at = words.indexOf(wanted); at >= 0;) {
    const end = at + wanted.length;
    if (
      !edge(words[at - 1] ?? '', wanted[0]!) &&
      !edge(wanted.at(-1)!, words[end] ?? '') &&
      !(/\d$/u.test(wanted) && /^[.,:/-]\d/u.test(words.slice(end, end + 2))) &&
      !(/^\d/u.test(wanted) && /\d[.,:/-]$/u.test(words.slice(0, at).slice(-2)))
    )
      return proven(`${words.slice(0, at)} ${words.slice(end)}`);
    at = words.indexOf(wanted, at + 1);
  }
  return words.replaceAll(' ', '').includes(wanted.replaceAll(' ', ''))
    ? check()
    : ABSENT;
}

/**
 * What the quote proves about a value the field already admitted. `fits` says
 * whether the field could hold another reading, so only real choices are named.
 */
export function quoteProof(
  field: FillField,
  quote: string,
  value: string,
  fits: (reading: string) => boolean,
): QuoteProof {
  if (!quote) return ABSENT;
  switch (field.kind) {
    case 'dateFieldType':
      return worded(proveDate(quote, value), wordedDate);
    case 'dateTimeFieldType':
      return proveMoment(quote, value);
    case 'timeFieldType':
      return worded(proveTime(quote, value), wordedTime);
    case 'enumFieldType':
      return proveChoice(field, quote, value);
    case 'booleanFieldType':
      return proveYesNo(quote, value);
    case 'integerFieldType':
    case 'exactDecimalFieldType':
    case 'moneyFieldType':
    case 'quantityFieldType':
      return proveNumber(quote, value, fits);
    default:
      return proveText(quote, value);
  }
}
