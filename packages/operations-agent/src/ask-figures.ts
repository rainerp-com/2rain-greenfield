/**
 * ASK-PERSON-1: whether a question to somebody holds an amount that they may not
 * see. It looks from the question back: the amounts are taken out of it, and only
 * those are looked for in everything the run was ever given. So a summary, a
 * restart or another chat makes no difference.
 *
 * It catches copies of amounts, not meaning: "we lose money on them" passes.
 * It names no record type or trade; what a field is and who may see it is told
 * by the host.
 */
import { isRecord } from './catalog.js';

export interface AskFigure {
  readonly shown: string;
  /** "1.250" is one and a quarter, or twelve hundred and fifty. */
  readonly may: readonly number[];
  /** Written as money, as a share or as so much an hour. */
  readonly priced: boolean;
  /** It may stand for a value that was rounded. */
  readonly round: boolean;
  readonly places: number;
}

const UNIT = String.raw`(?:[$€£¥]|[A-Z]{3}\b|[Dd]ollars?|[Ee]uros?|[Cc]ents?|%|[Pp]ercent|per\s?cent)`;
const FIGURE = new RegExp(
  String.raw`(?<![\p{L}\p{N}_.,:/-])((?:[Aa]bout|[Aa]round|[Rr]oughly|[Nn]early|[Aa]lmost|[Ss]ome|[Oo]ver|~)\s*)?(${UNIT}\s?)?(\d{1,3}(?:[\s,.'’]\d{3})+(?:[.,]\d{1,4})?|\d+(?:[.,]\d+)?)(\s?${UNIT}|\s?(?:an?|per)\s\p{L}+|\s?/\s?\p{L}+)?(?![\p{L}\p{N}_]|[-:/]\p{N})`,
  'gu',
);
const GROUPED = /^\d{1,3}(?:[\s,.'’]\d{3})+(?:[.,]\d{1,4})?$/u;
/** Three capitals are a currency only as such: "14 BAG" is none. */
const CURRENCY = /[$€£¥%]|dollar|euro|cent/iu;

export function figuresIn(
  text: string,
  isCurrency: (code: string) => boolean,
): AskFigure[] {
  const found: AskFigure[] = [];
  for (const match of text.matchAll(FIGURE)) {
    const [, about, before = '', digits = '', after = ''] = match;
    const words = [before, after].map((one) => one.trim());
    const priced = words.some(
      (one) =>
        CURRENCY.test(one) ||
        /^(?:an?|per)\s|^\//iu.test(one) ||
        isCurrency(one),
    );
    const plain = digits.replace(/[\s'’]/gu, '');
    const may = new Set<number>();
    const last = Math.max(plain.lastIndexOf('.'), plain.lastIndexOf(','));
    const decimals = last < 0 ? 0 : plain.length - last - 1;
    if (GROUPED.test(digits)) {
      // Every sign parts thousands, or the last one begins the decimals.
      if (decimals === 3 || last < 0)
        may.add(Number(plain.replace(/[.,]/gu, '')));
    }
    if (last >= 0)
      may.add(
        Number(
          `${plain.slice(0, last).replace(/[.,]/gu, '')}.${plain.slice(last + 1)}`,
        ),
      );
    if (may.size === 0) may.add(Number(plain));
    const fraction = last >= 0 && !(GROUPED.test(digits) && decimals === 3);
    if (!priced && !fraction && !about && plain.replace(/\D/gu, '').length < 4)
      continue;
    found.push({
      shown: match[0].trim(),
      may: [...may],
      priced,
      round: priced || fraction || about !== undefined,
      places: fraction ? decimals : 0,
    });
  }
  return found;
}

/** Whether the figure is this value, also rounded as people round. */
export function isValue(figure: AskFigure, value: number): boolean {
  const size = Math.abs(value);
  const near = (a: number, b: number) =>
    Math.abs(a - b) < 1e-9 * Math.max(1, b);
  return figure.may.some((one) => {
    if (near(size, one)) return true;
    if (!figure.round || one === 0) return false;
    // To its own places, and where it ends in noughts to those too.
    for (
      let step = 10 ** -figure.places;
      near(Math.round(one / step) * step, one);
      step *= 10
    ) {
      if (near(Math.round(size / step) * step, one)) return true;
      if (step > one) break;
    }
    return false;
  });
}

/** A number the run was given, and the field it stood in, if one is named. */
export interface GivenValue {
  readonly fieldId: string | null;
  readonly value: number;
}
const FIELD = /:field\./u;
const NUMBER = /^-?\d+(?:\.\d+)?$/u;
/** BOOKS-ASK-1: a figure of a report or a source, with its currency or unit. */
const SAID_FIGURE = /^(-?\d+(?:\.\d+)?) [^\d\s]\S*$/u;
/** Its answer names what was read; every figure in it stands there. */
const readFrom = (one: Readonly<Record<string, unknown>>): string | null =>
  typeof one.queryId === 'string' && typeof one.reads === 'string'
    ? one.queryId
    : null;

/** Every number in what a run was given: JSON as it was read, field by field. */
export function valuesIn(body: unknown): GivenValue[] {
  const found: GivenValue[] = [];
  const walk = (one: unknown, fieldId: string | null, depth: number): void => {
    if (depth > 30) return;
    if (typeof one === 'number') found.push({ fieldId, value: one });
    else if (typeof one === 'string') {
      const said = SAID_FIGURE.exec(one)?.[1];
      if (NUMBER.test(one)) found.push({ fieldId, value: Number(one) });
      else if (said !== undefined && fieldId !== null)
        found.push({ fieldId, value: Number(said) });
      // A tool's answer, a plan and the screen are kept as text.
      else if (/^[[{]/u.test(one)) {
        try {
          walk(JSON.parse(one), fieldId, depth + 1);
        } catch {
          // Words that begin with a bracket.
        }
      } else
        for (const [, json] of one.matchAll(
          /<(?:record|tool)-data>([\s\S]*?)<\/(?:record|tool)-data>/gu,
        ))
          walk(json, fieldId, depth + 1);
    } else if (Array.isArray(one))
      for (const part of one) walk(part, fieldId, depth + 1);
    else if (isRecord(one)) {
      const within = readFrom(one) ?? fieldId;
      for (const [key, part] of Object.entries(one))
        walk(part, FIELD.test(key) ? key : within, depth + 1);
    }
  };
  walk(body, null, 0);
  return found;
}

/** What the person asked may see of a field today. */
export interface SeenField {
  /** `hidden`: the company keeps the field from them. `closed`: they open no
   * list that has it. */
  readonly see: 'yes' | 'hidden' | 'closed';
  readonly label: string;
}
const MONEY = new Set(
  'price cost rate pay wage wages salary amount total subtotal margin value credit balance fee charge percent discount money budget owed paid net gross profit'.split(
    ' ',
  ),
);
/** By its type nobody can tell a price from a count, so its name says it. A
 * company names its fields in its own words and language: that no word is found
 * here never lets an amount through that is written as money. */
export const isMoneyField = (fieldId: string, label: string): boolean =>
  `${fieldId.split(':field.')[1] ?? ''} ${label}`
    .toLocaleLowerCase('en')
    .split(/[^\p{L}]+/u)
    .some((word) => MONEY.has(word));

export interface JudgedFigures {
  /** It stands in a field that they may not see. */
  readonly refused: readonly {
    readonly shown: string;
    readonly label: string;
  }[];
  /** It stands nowhere they may look, and may have been worked out from that. */
  readonly doubted: readonly string[];
}

export async function judgeFigures(
  figures: readonly AskFigure[],
  /** What the run was given, and what its own person typed. */
  words: {
    readonly given: readonly unknown[];
    readonly typed: readonly string[];
  },
  sees: (
    fieldIds: readonly string[],
  ) => Promise<ReadonlyMap<string, SeenField>>,
  isCurrency: (code: string) => boolean,
): Promise<JudgedFigures> {
  const typed = words.typed.flatMap((text) =>
    // A short one counts as well where a person typed it.
    [...text.matchAll(/\d[\d.,'’]*/gu)].flatMap(([digits]) =>
      figuresIn(`${digits.replace(/[.,'’]+$/u, '')} $`, isCurrency),
    ),
  );
  const open = figures.filter(
    (one) => !typed.some(({ may }) => may.some((value) => isValue(one, value))),
  );
  if (open.length === 0) return { refused: [], doubted: [] };
  const given = words.given.flatMap(valuesIn);
  const fields = new Set(given.flatMap(({ fieldId }) => fieldId ?? []));
  const seen = await sees([...fields]);
  const of = (fieldId: string) =>
    seen.get(fieldId) ?? ({ see: 'closed', label: '' } as const);
  const kept = (fieldId: string, priced: boolean) => {
    const { see, label } = of(fieldId);
    return (
      see === 'hidden' ||
      (see === 'closed' && (priced || isMoneyField(fieldId, label)))
    );
  };
  const something = [...fields].some((fieldId) => kept(fieldId, true));
  const refused: { shown: string; label: string }[] = [];
  const doubted: string[] = [];
  for (const figure of open) {
    const at = given.filter(({ value }) => isValue(figure, value));
    const from = at.find(
      ({ fieldId }) => fieldId !== null && kept(fieldId, figure.priced),
    );
    // What they may see in any place, they may be told. What also stands in a
    // field kept from them has to be exactly that value, not one near it; and a
    // count is no reason to tell a wage: written as money, it has to be money.
    if (
      at.some(
        ({ fieldId, value }) =>
          fieldId !== null &&
          of(fieldId).see === 'yes' &&
          (!from ||
            (isValue({ ...figure, round: false }, value) &&
              (!figure.priced || isMoneyField(fieldId, of(fieldId).label)))),
      )
    )
      continue;
    if (from)
      refused.push({
        shown: figure.shown,
        label: of(from.fieldId!).label || 'something',
      });
    else if (something && figure.priced) doubted.push(figure.shown);
  }
  return { refused, doubted };
}
