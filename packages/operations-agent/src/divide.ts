/**
 * SAY-ENTRY-1: one amount divided over shares or over months, by fixed code.
 * The assistant writes the steps of ONE part and says how the whole is divided;
 * here they are written out for every part, before anything else looks at the
 * plan. What comes out is an ordinary plan. No type, field or trade is known: a
 * step says itself where the amount and the day go.
 *
 * The cents: a part is the difference of two running totals, each rounded down
 * once. So the parts add up to the whole whatever they are, as every schedule of
 * the books does it (`spread.ts`, 0294).
 */
import { CURRENCY_MINOR_UNITS_V0 } from '../../canonical-model/src/index.js';
import {
  dayInMonth,
  monthsOn,
} from '../../canonical-model/src/monthly-books.js';
import { moneyText } from '../../canonical-model/src/money-text.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import { isRecord } from './catalog.js';

type Intent = Record<string, ImmutableJsonValue>;

export class DivideRefused extends Error {}

/**
 * What of a group stands behind the amount of one step. It is kept with the step,
 * so that a later plan, also after a restart, knows it.
 */
export interface DividedStep {
  readonly amount: string;
  readonly whole: string;
  /** In percent, as the plan says them; `[]` for equal parts. None where the
   * parts say their amounts, or where the parts are months. */
  readonly shares?: readonly string[];
  readonly count: number;
  /** The parts say their amounts, so nothing was worked out. */
  readonly stated?: true;
  /** Over months, and the paper the cost stands on, where one was named. */
  readonly months?: true;
  readonly paper?: string;
}

/** What a group became, for the card and for what is checked later. */
export interface DividedGroup {
  readonly currency: string;
  /** The steps it became, counted from 1 over the whole plan. */
  readonly first: number;
  readonly last: number;
  /** What each step of it was given to write, by its number. */
  readonly amounts: ReadonlyMap<number, DividedStep>;
  readonly whole: string;
  /** Over months, and the paper the cost stands on, where one was named. */
  readonly months: boolean;
  readonly paper: string | null;
  /** The steps of each part, and what it is called. */
  readonly parts: readonly {
    readonly name: string;
    readonly first: number;
    readonly last: number;
  }[];
  /** Steps outside the group that its own steps hang on. */
  readonly parents: readonly number[];
  readonly sentence: string;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
}
export interface WrittenOut {
  readonly intents: readonly ImmutableJsonValue[];
  readonly groups: readonly DividedGroup[];
}

/** A plan that is written out is never longer than this. */
export const MOST_DIVIDED_STEPS = 400;
export const MOST_DIVIDED_MONTHS = 120;
export const MOST_DIVIDED_PARTS = 60;
const SHARE_PLACES = 6;
const WORDS = new Set(['amount', 'share', 'day', 'number']);
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;
const DECIMAL = /^\d{1,14}(?:\.\d{1,9})?$/u;

const units = (text: string, places: number): bigint | null => {
  const [whole = '0', part = ''] = text.split('.');
  const kept = part.replace(/0+$/u, '');
  return kept.length > places ? null : BigInt(whole + kept.padEnd(places, '0'));
};
const text = (amount: bigint, places: number): string => {
  const digits = amount.toString().padStart(places + 1, '0');
  return places
    ? `${digits.slice(0, -places)}.${digits.slice(-places)}`
    : digits;
};
const percent = (share: bigint) =>
  `${text(share, SHARE_PLACES).replace(/\.?0+$/u, '')} %`;
const listed = (all: readonly string[]) =>
  all.length > 1
    ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)!}`
    : all[0]!;
const asText = (value: ImmutableJsonValue | undefined) =>
  typeof value === 'number' ? String(value) : value;

interface Part {
  readonly amount: string;
  readonly minor: bigint;
  readonly day?: string;
  readonly share?: string;
  readonly said: Intent;
}
interface Divided {
  readonly currency: string;
  readonly places: number;
  readonly whole: bigint;
  readonly parts: readonly Part[];
}

/** The parts of one group, or everything that is wrong with it. */
function divided(each: Intent): Divided | readonly string[] {
  const wrong: string[] = [];
  const known = new Set([
    'divide',
    'currency',
    'parts',
    'months',
    'from',
    'day',
    'paper',
  ]);
  const idle = Object.keys(each).filter((key) => !known.has(key));
  if (idle.length)
    wrong.push(`"each" takes no ${idle.map((key) => `"${key}"`).join(', ')}.`);
  const { currency } = each;
  const places =
    typeof currency === 'string' &&
    Object.hasOwn(CURRENCY_MINOR_UNITS_V0, currency)
      ? CURRENCY_MINOR_UNITS_V0[
          currency as keyof typeof CURRENCY_MINOR_UNITS_V0
        ]
      : null;
  if (places === null)
    wrong.push(
      'Say in "currency" which currency the amount is in, by a code such as CAD.',
    );
  const said = asText(each.divide);
  const whole =
    typeof said === 'string' && DECIMAL.test(said)
      ? units(said, places ?? 9)
      : undefined;
  if (whole === undefined || whole === 0n)
    wrong.push('"divide" is the whole amount, above 0, such as "850.00".');
  if (whole === null)
    wrong.push(
      `${String(said)} has more decimals than ${String(currency)} has: say the amount to the cent.`,
    );
  if ((each.parts === undefined) === (each.months === undefined))
    wrong.push('Divide over "parts" or over "months", one of the two.');
  if (
    each.paper !== undefined &&
    (each.months === undefined ||
      typeof each.paper !== 'string' ||
      !UUID.test(each.paper))
  )
    wrong.push(
      '"paper" is the record id of the bill the cost stands on, beside "months".',
    );
  if (wrong.length || !whole || places === null) return wrong;
  const unit = currency as string;
  const of = { currency: unit, places, whole };
  return each.months === undefined ? overParts(each, of) : overMonths(each, of);
}

/** The whole in parts by their shares: each the difference of two running
 * totals, rounded down. */
function runningParts(whole: bigint, shares: readonly bigint[]): bigint[] {
  const sum = shares.reduce((a, b) => a + b, 0n);
  let run = 0n;
  let before = 0n;
  return shares.map((share) => {
    run += share;
    const now = (whole * run) / sum;
    const minor = now - before;
    before = now;
    return minor;
  });
}

function overMonths(
  each: Intent,
  of: Omit<Divided, 'parts'>,
): Divided | readonly string[] {
  const wrong: string[] = [];
  const months = Number(asText(each.months));
  if (!Number.isInteger(months) || months < 1 || months > MOST_DIVIDED_MONTHS)
    wrong.push(
      `"months" is a whole number from 1 to ${String(MOST_DIVIDED_MONTHS)}.`,
    );
  const from =
    typeof each.from === 'string'
      ? /^(\d{4}-(?:0[1-9]|1[0-2]))(?:-\d{2})?$/u.exec(each.from)?.[1]
      : undefined;
  if (!from) wrong.push('"from" is the first month, as YYYY-MM.');
  const on = each.day === undefined ? 31 : Number(asText(each.day));
  if (!Number.isInteger(on) || on < 1 || on > 31)
    wrong.push('"day" is the day of the month, 1 to 31.');
  if (wrong.length) return wrong;
  const cut = runningParts(
    of.whole,
    Array.from({ length: months }, () => 1n),
  );
  if (cut.some((minor) => minor === 0n))
    return [
      `${of.currency} ${moneyText(text(of.whole, of.places))} is too little for ${String(months)} months: a month would be 0.00.`,
    ];
  return {
    ...of,
    parts: cut.map((minor, at) => ({
      amount: text(minor, of.places),
      minor,
      day: dayInMonth(monthsOn(`${from!}-01`, at), on),
      said: {},
    })),
  };
}

function overParts(
  each: Intent,
  of: Omit<Divided, 'parts'>,
): Divided | readonly string[] {
  if (each.from !== undefined || each.day !== undefined)
    return ['"from" and "day" go with "months", not with "parts".'];
  const parts = Array.isArray(each.parts)
    ? (each.parts as readonly ImmutableJsonValue[])
    : [];
  if (
    parts.length < 1 ||
    parts.length > MOST_DIVIDED_PARTS ||
    !parts.every(isRecord)
  )
    return [
      `"parts" is a list of 1 to ${String(MOST_DIVIDED_PARTS)} parts, such as [{"share": "60"}, {"share": "40"}].`,
    ];
  const all = parts as readonly Intent[];
  const money = (minor: bigint) => moneyText(text(minor, of.places));
  const by = (key: string) => all.filter((part) => part[key] !== undefined);
  if (all.some((part) => part.day !== undefined || part.number !== undefined))
    return ['A part has no "day" or "number" of its own.'];
  if (by('amount').length) {
    if (by('amount').length !== all.length || by('share').length)
      return ['Say an "amount" for every part, or a "share" for every part.'];
    const said = all.map((part) => asText(part.amount));
    const read = said.map((one) =>
      typeof one === 'string' && DECIMAL.test(one)
        ? units(one, of.places)
        : null,
    );
    if (read.some((one) => one === null || one === 0n))
      return [
        `The amount of a part is above 0 and has at most ${String(of.places)} decimals.`,
      ];
    const minors = read as readonly bigint[];
    const sum = minors.reduce((a, b) => a + b, 0n);
    if (sum !== of.whole)
      return [
        `${listed(minors.map(money))} are ${money(sum)}, and the whole is ${money(of.whole)}: ${money(sum > of.whole ? sum - of.whole : of.whole - sum)} ${sum > of.whole ? 'too much' : 'is missing'}. Ask which of these amounts is right.`,
      ];
    return {
      ...of,
      parts: all.map((part, at) => ({
        amount: text(minors[at]!, of.places),
        minor: minors[at]!,
        said: part,
      })),
    };
  }
  const equal = by('share').length === 0;
  if (!equal && by('share').length !== all.length)
    return ['Say a "share" for every part, or for none: then all are equal.'];
  const shares = all.map((part) => {
    if (equal) return 1n;
    const said = asText(part.share);
    const bare =
      typeof said === 'string' ? said.replace(/\s*%$/u, '').trim() : '';
    return DECIMAL.test(bare) ? units(bare, SHARE_PLACES) : null;
  });
  if (shares.some((one) => one === null || one === 0n))
    return ['The share of a part is a percentage above 0, such as "60".'];
  const read = shares as readonly bigint[];
  const sum = read.reduce((a, b) => a + b, 0n);
  const full = 100n * 10n ** BigInt(SHARE_PLACES);
  if (!equal && sum !== full)
    return [
      `${listed(read.map(percent))} are ${percent(sum)} and not 100 %: ${percent(sum > full ? sum - full : full - sum)} ${sum > full ? 'too much' : 'is missing'}. Ask how the whole is shared.`,
    ];
  const cut = runningParts(of.whole, read);
  if (cut.some((minor) => minor === 0n))
    return [
      `${of.currency} ${money(of.whole)} is too little for these parts: one of them would be 0.00.`,
    ];
  return {
    ...of,
    parts: all.map((part, at) => ({
      amount: text(cut[at]!, of.places),
      minor: cut[at]!,
      ...(!equal && { share: percent(read[at]!) }),
      said: part,
    })),
  };
}

/** Whether an entry of a plan is a group. */
export const isGroup = (intent: ImmutableJsonValue): intent is Intent =>
  isRecord(intent) && ('each' in intent || 'steps' in intent);

/**
 * The plan with every group written out, one set of its steps for each part. A
 * plan without a group comes back as it is.
 */
export function writtenOut(plan: readonly ImmutableJsonValue[]): WrittenOut {
  if (!plan.some(isGroup)) return { intents: plan, groups: [] };
  const wrong: string[] = [];
  const intents: ImmutableJsonValue[] = [];
  const groups: DividedGroup[] = [];
  /** The new number of each entry as it was written; none for a group. */
  const at: (number | null)[] = [];
  const outer = (said: number, parents?: Set<number>) => {
    const now = at[said - 1];
    if (now === null) {
      wrong.push(
        `Step ${String(said)} is a group, so nothing hangs on it as a whole.`,
      );
      return said;
    }
    if (now !== undefined) parents?.add(now);
    // What names no earlier step is refused where every step is read.
    return now ?? intents.length + 1;
  };
  const fill = (
    value: ImmutableJsonValue,
    part: { readonly of: Part; readonly number: number; readonly from: number },
    used: Set<string>,
    parents: Set<number>,
    own: number,
  ): ImmutableJsonValue => {
    if (Array.isArray(value))
      return (value as readonly ImmutableJsonValue[]).map((one) =>
        fill(one, part, used, parents, own),
      );
    if (!isRecord(value)) return value;
    const [only, ...more] = Object.keys(value);
    if (!more.length && only === 'each' && typeof value.each === 'string') {
      const word = value.each;
      used.add(word);
      if (word === 'amount') return part.of.amount;
      if (word === 'number') return String(part.number);
      if (word === 'day' && part.of.day) return part.of.day;
      const said = WORDS.has(word) ? undefined : part.of.said[word];
      if (said === undefined) {
        wrong.push(
          word === 'day'
            ? 'Only a division over months has a "day".'
            : `Part ${String(part.number)} does not say its "${word}".`,
        );
        return null;
      }
      if (isRecord(said) && Object.keys(said).join() === 'fromStep')
        return fill(said, part, used, parents, own);
      if (/[{]/u.test(JSON.stringify(said)) && typeof said !== 'string') {
        wrong.push(
          `The "${word}" of part ${String(part.number)} is a text, a number or {"fromStep": n}.`,
        );
        return null;
      }
      return said;
    }
    if (
      !more.length &&
      only === 'fromStep' &&
      typeof value.fromStep === 'number'
    )
      return { fromStep: outer(value.fromStep, parents) };
    if (!more.length && only === 'inStep') {
      if (
        !Number.isInteger(value.inStep) ||
        Number(value.inStep) < 1 ||
        Number(value.inStep) >= own
      ) {
        wrong.push('"inStep" names an earlier step of the same group.');
        return null;
      }
      return { fromStep: part.from + Number(value.inStep) - 1 };
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, one]) => [
        key,
        fill(one, part, used, parents, own),
      ]),
    );
  };
  const moved = (value: ImmutableJsonValue): ImmutableJsonValue => {
    if (Array.isArray(value))
      return (value as readonly ImmutableJsonValue[]).map(moved);
    if (!isRecord(value)) return value;
    if (Object.keys(value).length === 1 && typeof value.fromStep === 'number')
      return { fromStep: outer(value.fromStep) };
    return Object.fromEntries(
      Object.entries(value).map(([key, one]) => [key, moved(one)]),
    );
  };
  for (const intent of plan) {
    if (!isGroup(intent)) {
      const now = moved(intent);
      intents.push(now);
      at.push(intents.length);
      continue;
    }
    at.push(null);
    const { each, steps, ...rest } = intent;
    if (
      !isRecord(each) ||
      !Array.isArray(steps) ||
      steps.length === 0 ||
      Object.keys(rest).length
    ) {
      wrong.push(
        'A group is {"each": {"divide", "currency", and "parts" or "months" with "from"}, "steps": [the steps of one part]}.',
      );
      continue;
    }
    const found = divided(each);
    if (!('parts' in found)) {
      wrong.push(...found);
      continue;
    }
    if (
      intents.length + found.parts.length * steps.length >
      MOST_DIVIDED_STEPS
    ) {
      wrong.push(
        `This would be more than ${String(MOST_DIVIDED_STEPS)} steps in one plan. Plan it in two halves.`,
      );
      continue;
    }
    const first = intents.length + 1;
    const used = new Set<string>();
    const parents = new Set<number>();
    const amounts = new Map<number, DividedStep>();
    const whole = text(found.whole, found.places);
    const paper =
      typeof each.paper === 'string' ? each.paper.toLowerCase() : null;
    const by = {
      whole,
      count: found.parts.length,
      ...(each.months !== undefined
        ? { months: true as const, ...(paper && { paper }) }
        : found.parts.some(({ said }) => said.amount !== undefined)
          ? { stated: true as const }
          : {
              shares: found.parts.flatMap(({ share }) =>
                share ? [share.replace(' %', '')] : [],
              ),
            }),
    };
    const parts: DividedGroup['parts'][number][] = [];
    for (const [index, part] of found.parts.entries()) {
      const from = intents.length + 1;
      for (const [own, step] of (
        steps as readonly ImmutableJsonValue[]
      ).entries())
        intents.push(
          fill(
            step,
            { of: part, number: index + 1, from },
            used,
            parents,
            own + 1,
          ),
        );
      for (let step = from; step <= intents.length; step += 1)
        amounts.set(step, { amount: part.amount, ...by });
      parts.push({
        name: part.day ?? `part ${String(index + 1)}`,
        first: from,
        last: intents.length,
      });
    }
    if (!used.has('amount'))
      wrong.push(
        'No step of the group takes the amount: write {"each": "amount"} where it goes.',
      );
    if (found.parts.some(({ day }) => day) && !used.has('day'))
      wrong.push(
        'No step of the group takes the day of its month: write {"each": "day"} where it goes.',
      );
    for (const word of new Set(
      found.parts.flatMap(({ said }) => Object.keys(said)),
    ))
      if (!WORDS.has(word) && !used.has(word))
        wrong.push(`The parts say "${word}", and no step takes it.`);
    groups.push({
      ...shown(found),
      amounts,
      parts,
      whole,
      months: each.months !== undefined,
      paper,
      currency: found.currency,
      first,
      last: intents.length,
      parents: [...parents],
    });
  }
  if (wrong.length)
    throw new DivideRefused(
      `${[...new Set(wrong)].join(' ')} Nothing was planned.`,
    );
  return { intents, groups };
}

/** Which parts are there and which are not, where a plan stopped on its way;
 * null where all are. What a part has made stays. */
export function partsThere(
  parts: DividedGroup['parts'],
  done: (step: number) => boolean,
): string | null {
  const whole: string[] = [];
  const begun: string[] = [];
  const none: string[] = [];
  for (const { name, first, last } of parts) {
    const steps = Array.from({ length: last - first + 1 }, (_, at) =>
      done(first + at),
    );
    (steps.every(Boolean) ? whole : steps.some(Boolean) ? begun : none).push(
      name,
    );
  }
  return whole.length === parts.length
    ? null
    : [
        `There, and staying: ${whole.join(', ') || 'none'}.`,
        ...(begun.length ? [`Only begun: ${begun.join(', ')}.`] : []),
        ...(none.length ? [`Not there: ${none.join(', ')}.`] : []),
      ].join(' ');
}

/** How it was divided, as the card shows it. */
function shown({
  currency,
  places,
  whole,
  parts,
}: Divided): Pick<DividedGroup, 'sentence' | 'columns' | 'rows'> {
  const money = (minor: bigint) => moneyText(text(minor, places));
  const words = [
    ...new Set(parts.flatMap(({ said }) => Object.keys(said))),
  ].filter((word) => !WORDS.has(word));
  const days = parts.some(({ day }) => day);
  const shares = parts.some(({ share }) => share);
  const plain = (value: ImmutableJsonValue | undefined) =>
    typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  return {
    sentence: `${currency} ${money(whole)} is divided over ${String(parts.length)} ${days ? 'months' : 'parts'}, to the cent`,
    columns: [
      'Part',
      ...(days ? ['Day'] : []),
      ...(shares ? ['Share'] : []),
      ...words,
      `Amount ${currency}`,
    ],
    rows: [
      ...parts.map((part, at) => [
        String(at + 1),
        ...(days ? [part.day ?? ''] : []),
        ...(shares ? [part.share ?? ''] : []),
        ...words.map((word) => plain(part.said[word])),
        money(part.minor),
      ]),
      [
        'Together',
        ...(days ? [''] : []),
        ...(shares ? ['100 %'] : []),
        ...words.map(() => ''),
        money(parts.reduce((sum, { minor }) => sum + minor, 0n)),
      ],
    ],
  };
}
