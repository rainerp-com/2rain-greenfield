import { withoutTrailing } from './linear-text.js';
import { billableCents } from './document-generation.js';
import { decimalUnits } from './line-stock.js';

/**
 * BILL-TAKEN-1: what a person is told about a line that is billed by what was
 * taken from stock. One text for the review before the press (read through
 * the person's own rights) and for the press itself, so both say the same.
 */
export interface TakenBillLine {
  /** The line in a sentence: "Line 1 · Seal kit", or "Seal kit on Order 1". */
  readonly name: string;
  readonly ordered: string | null;
  readonly price: string | null;
  /** The currency the record is billed in; read only beside `totals`' own. */
  readonly currency?: string | null;
  /** The line's other amounts, compared and never billed (`comparedAmounts`). */
  readonly totals: readonly {
    readonly label: string;
    readonly amount: string | null;
    /** Its own currency; left out when it is the price's by declaration. */
    readonly currency?: string | null;
  }[];
}

/** Where an amount's currency stands when it is not simply the price's. */
export type OwnCurrency =
  | { readonly code: string }
  | { readonly fieldId: string; readonly on: 'line' | 'record' };

/**
 * How an amount of a line declares its currency, beside the price that is
 * billed: undefined when both say the same, so they are in one currency on
 * every record. No amount is ever left out for its currency.
 */
export function ownCurrency(
  amount: unknown,
  price: unknown,
): OwnCurrency | undefined {
  const read = (declared: unknown): OwnCurrency => {
    const c = declared as {
      readonly kind?: string;
      readonly currencyCode?: string;
      readonly fieldId?: string;
      readonly via?: readonly string[];
    } | null;
    return c?.kind === 'stored'
      ? { fieldId: String(c.fieldId), on: c.via ? 'record' : 'line' }
      : { code: c?.currencyCode ?? '' };
  };
  const [own, of] = [read(amount), read(price)];
  return (
    'code' in own
      ? 'code' in of && of.code === own.code
      : 'fieldId' in of && of.fieldId === own.fieldId
  )
    ? undefined
    : own;
}

/** What a button that bills what was taken compares its line amount with. */
export interface ComparedAmounts {
  readonly amounts: readonly {
    readonly fieldId: string;
    readonly label: string;
    /** Read beside the amount: compared only when it is the record's. */
    readonly currency?: OwnCurrency | undefined;
  }[];
  /**
   * Said on the page and by every press that drafts: the design names no line
   * total although its lines keep another amount. Null when it names one.
   */
  readonly unnamed: string | null;
}

/**
 * The line total the design names, or every other amount of the line when it
 * names none, however its currency is declared: a discount agreed on the line is
 * never billed away in silence, whichever way the button was made. Read from
 * the surface manifest, so the page and the press compare the same amounts.
 */
export function comparedAmounts(
  surfacePayload: unknown,
  button: string,
  lines: {
    readonly priceFieldId: string;
    readonly totalFieldId?: string | undefined;
  },
): ComparedAmounts {
  const surface = surfacePayload as {
    readonly logicalFieldBindings?: readonly {
      readonly fieldId: string;
      readonly entityId: string;
      readonly logicalType: string;
      readonly currency?: unknown;
    }[];
    readonly surfaces?: readonly {
      readonly composition?: {
        readonly children?: readonly {
          readonly columns?: readonly {
            readonly field?: string;
            readonly label?: string;
          }[];
        }[];
      };
    }[];
  };
  const bindings = surface.logicalFieldBindings ?? [];
  const price = bindings.find((b) => b.fieldId === lines.priceFieldId);
  const named = lines.totalFieldId !== undefined;
  const ids = named
    ? [lines.totalFieldId!]
    : price
      ? bindings
          .filter(
            (b) =>
              b.entityId === price.entityId &&
              b.fieldId !== price.fieldId &&
              b.logicalType === 'money',
          )
          .map((b) => b.fieldId)
      : [];
  const labels = new Map(
    (surface.surfaces ?? [])
      .flatMap((s) => s.composition?.children ?? [])
      .flatMap((child) => child.columns ?? [])
      .flatMap((c) => (c.field && c.label ? [[c.field, c.label]] : [])),
  );
  const labelOf = (id: string) => {
    const words = id.slice(id.lastIndexOf(':') + 1).replace(/^.*_lines_/u, '');
    const text = words.replace(/_/gu, ' ');
    return labels.get(id) ?? text.charAt(0).toUpperCase() + text.slice(1);
  };
  const amounts = ids.map((fieldId) => {
    const binding = bindings.find((b) => b.fieldId === fieldId);
    const currency =
      binding && price && ownCurrency(binding.currency, price.currency);
    return { fieldId, label: labelOf(fieldId), ...(currency && { currency }) };
  });
  return {
    amounts,
    unnamed:
      named || !amounts.length
        ? null
        : `“${button}” was set up without a line total to compare with. It bills the quantity taken times ${labelOf(lines.priceFieldId)}; ${listed(amounts.map((a) => a.label))} on the same line ${amounts.length > 1 ? 'are' : 'is'} not billed. Check each line before you issue.`,
  };
}

const listed = (names: readonly string[]) =>
  names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`
    : names[0]!;

const blank = (value: string | null) => value === null || value.trim() === '';

/** Trailing zeros off a stored decimal, for a sentence. */
export const plainDecimal = (value: string) => {
  const kept = value.includes('.') ? withoutTrailing(value, '0') : value;
  return kept !== value && kept.endsWith('.') ? kept.slice(0, -1) : kept;
};

/** "35.00" from 3500. */
export const centsText = (cents: bigint) => {
  const digits = (cents < 0n ? -cents : cents).toString().padStart(3, '0');
  return `${cents < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
};

const whole = (line: TakenBillLine) =>
  blank(line.ordered) || blank(line.price)
    ? undefined
    : billableCents(line.ordered!, line.price!);
const inCents = (amount: string | null) =>
  blank(amount) ? undefined : billableCents(amount!, '1');

/** In the record's own currency, or in no other one that is known. */
const comparable = (
  line: TakenBillLine,
  total: TakenBillLine['totals'][number],
) => total.currency === undefined || total.currency === line.currency;

/**
 * Another amount of the line that is not quantity times price: both, named.
 * One in another currency is never converted: it is said not to be compared.
 */
export function lineTotalSentences(line: TakenBillLine): readonly string[] {
  const billed = whole(line);
  return line.totals.flatMap((total) => {
    const other = inCents(total.amount);
    if (other === undefined) return [];
    const agreed = `the line's ${total.label} of ${centsText(other)}`;
    if (!comparable(line, total))
      return [
        `${line.name}: ${agreed} ${total.currency ? `is in ${total.currency}` : 'has no currency'} and this record ${line.currency ? `is in ${line.currency}` : 'has none'}, so it was not compared; the price per unit is what is billed.`,
      ];
    return billed === undefined || billed === other
      ? []
      : [
          `${line.name}: ${plainDecimal(line.ordered!)} at ${plainDecimal(line.price!)} is ${centsText(billed)}, not ${agreed}; the price per unit is what is billed.`,
        ];
  });
}

/** A line that never takes stock is named: this button never bills it. */
export function notFromStockSentence(line: TakenBillLine): string {
  const [total] = line.totals.length === 1 ? line.totals : [];
  const amount =
    (total && comparable(line, total) ? inCents(total.amount) : undefined) ??
    whole(line);
  return `${line.name}${amount === undefined ? '' : `, ${centsText(amount)},`} does not come from stock and is not billed by this button.`;
}

/** What one credit note took off a bill line without saying how many. */
export interface AmountCredit {
  /** Null, with its amount, for a person who may not read credit notes. */
  readonly number: string | null;
  readonly cents: bigint | null;
}

/** What credit notes have to do with a bill whose goods came back. */
export interface BillCredit {
  /** A live credit note takes something back of this line of the bill. */
  readonly credited: boolean;
  /** Those that name no quantity: they change nothing in what is billed. */
  readonly amounts: readonly AmountCredit[];
  /** Something of the bill line's amount is left to credit. */
  readonly creditable: boolean;
  /** This application has a credit note of this kind of bill by quantity. */
  readonly offered: boolean;
  /** What amounts without a quantity still have after lowering a credit: the
   * next one is lower by it. */
  readonly partly?: readonly AmountCredit[];
  /**
   * Set where what came back cannot be credited by quantity as it stands: the
   * bill line has nothing left, or an amount given back before covers it. The
   * credits to void, in an order that works; null for a number that is not told.
   */
  readonly voids?: readonly (string | null)[];
  /** Open amounts on another bill of the same record line. */
  readonly elsewhere?: readonly AmountCredit[];
}

/** The credits on every bill of one record line, for the record's page. */
export interface LineCredits extends BillCredit {
  /** Without a quantity, on a bill whose goods did not come back. */
  readonly standing: readonly AmountCredit[];
  /** What came back of the bills that `amounts` stand on. */
  readonly back: string;
  /** Credited by quantity, but still out: billed nowhere. */
  readonly stillOut: string;
}

/** "CN-1 took back 10.00", and whether it speaks of more than one. */
const tookBack = (credits: readonly AmountCredit[]) =>
  listed(
    credits.map(({ number, cents }, k) =>
      number === null || cents === null
        ? `${k ? 'another' : 'A'} credit note took back an amount`
        : `${number} took back ${centsText(cents)}`,
    ),
  );

/**
 * A credit without a quantity is money given back whose goods nobody stated:
 * it frees nothing to bill, and nobody is asked for more credit while one
 * stands. This is the one text of the way out, for the page, the press, its
 * refusal and every other place that meets such a credit. `back`: what came
 * back and is not credited, as a bare number.
 */
export function amountCreditSentence(
  credits: readonly AmountCredit[],
  back: string,
  /** Something of the bill line's amount is left to credit. */
  creditable = true,
  /** The bills of the goods, where it is not only the one the credits stand
   * on (`goodsOfAmount`). */
  on: readonly {
    readonly bill: string;
    readonly quantity: string;
    /** The credits are taken off these goods. */
    readonly taken: boolean;
    /** This bill has something to credit. */
    readonly left: boolean;
  }[] = [],
): string {
  const [it, was] =
    credits.length > 1 ? ['them', 'they were'] : ['it', 'it was'];
  const again = `void ${it} and give ${it} again with ${
    on.length
      ? listed(
          on
            .filter(({ taken }) => taken)
            .map(({ bill, quantity }) => `the quantity ${quantity} on ${bill}`),
        )
      : `the quantity ${back}`
  }`;
  // Only told with the amount: it says that the credits took all of it.
  const told = credits.every((c) => c.cents !== null);
  const rest = on.filter(({ left }) => left || !told);
  const nothingLeft = told && !(on.length ? rest.length : creditable);
  return `${tookBack(credits)} without saying how many. If ${was} for these goods, ${again}. If ${was} only a price reduction, ${
    nothingLeft
      ? 'do the same: nothing else of that line is left to credit'
      : `credit ${
          on.length
            ? listed(rest.map((o) => `the ${o.quantity} on ${o.bill}`))
            : `the ${back}`
        } by quantity`
  }.`;
}

/**
 * BATCH-261: the way out for goods that came back later, on another bill than
 * the one the amount stands on, once the amount lowered a credit already.
 */
export const usedAmountSentence = (
  number: string,
  on: readonly { readonly bill: string; readonly quantity: string }[],
): string =>
  on.length
    ? ` If ${number} was only a price reduction, credit ${listed(
        on.map(({ bill, quantity }) => `the ${quantity} on ${bill}`),
      )} by quantity.`
    : '';

/** The same credit where no goods came back: nothing is to be done. */
export const amountCreditStands = (credits: readonly AmountCredit[]): string =>
  `${tookBack(credits)} without saying how many, so everything billed there still counts as billed.`;

/** What a credit by quantity is still to be lowered by. */
const lessPartly = ({ partly = [] }: BillCredit): string =>
  partly.length
    ? `, less ${listed(
        partly.map(({ number, cents }) =>
          number === null || cents === null
            ? 'what another credit note gave back before'
            : `the ${centsText(cents)} that ${number} still gave back before`,
        ),
      )}`
    : '';

/** The way out where a credit by quantity would be refused or come to nothing. */
const voidInTurn = (voids: readonly (string | null)[], back: string): string =>
  `Nothing is left there to credit for the ${back} that came back. ${
    voids.includes(null)
      ? 'Ask someone who may read credit notes which of them to void first'
      : `Void ${voids.map((n, k) => (k ? `then ${n!}` : `${n!} first`)).join(', ')}`
  }, and then credit all that came back again by quantity.`;

/** An amount on another bill of the line may have been for these goods. */
const elsewhereToo = ({ elsewhere = [] }: BillCredit): string =>
  elsewhere.length
    ? ` ${tookBack(elsewhere)} on another bill of this line without saying how many: if that was for these goods, void ${elsewhere.length > 1 ? 'them' : 'it'} first.`
    : '';

/**
 * Said before the yes, on the page and at a credit's review: its goods were
 * billed at more than their bill can still give back. Which amount took it,
 * for which bill, and the way that works.
 */
export function unplacedCreditSentence(one: {
  readonly currency: string;
  readonly bill: string;
  readonly cents: bigint;
  readonly given: readonly {
    readonly number: string;
    readonly cents: bigint;
  }[];
  readonly because: readonly {
    readonly number: string;
    readonly cents: bigint;
    readonly bill: string;
  }[];
  readonly on: readonly { readonly bill: string; readonly cents: bigint }[];
}): string {
  const given = one.given.reduce((sum, { cents }) => sum + cents, 0n);
  const money = (cents: bigint) =>
    `${one.currency} ${centsText(cents)}`.trimStart();
  const numbers = listed([...new Set(one.given.map(({ number }) => number))]);
  return [
    `${money(one.cents + given)} of these goods cannot be credited on ${one.bill}, because ${
      one.because.length
        ? listed(
            one.because.map(
              ({ number, cents, bill }) =>
                `${number} took ${centsText(cents)} there that was taken off for goods of ${bill}`,
            ),
          )
        : 'nothing more of that line is left to credit'
    }.`,
    ...(given > 0n
      ? [
          `${numbers} gave ${one.cents > 0n ? `${centsText(given)} of ` : ''}that back already: leave ${numbers} as it is.`,
        ]
      : []),
    ...(one.on.length
      ? [
          `Credit ${listed(one.on.map(({ bill, cents }) => `${money(cents)} on ${bill}`))} without a quantity as well.`,
        ]
      : []),
  ].join(' ');
}

/**
 * How a bill of goods that came back is corrected, in whole sentences: by
 * crediting the quantity where there is a credit note for it, or by voiding
 * the bill. A bill with a live credit on it cannot be voided, so then the
 * credit goes first; one without a quantity is settled before any other.
 */
export const billAdvice = (
  bill: string,
  /** What came back and is not credited, as a bare number. */
  back: string,
  credit: BillCredit,
): string => {
  const voided = credit.credited
    ? 'void the credit first, then the bill'
    : `void ${bill}`;
  if (!credit.offered)
    return `${credit.amounts.length ? `${tookBack(credit.amounts)} without saying how many. ` : ''}${voided.charAt(0).toUpperCase()}${voided.slice(1)}.`;
  if (credit.amounts.length)
    return amountCreditSentence(credit.amounts, back, credit.creditable);
  if (credit.voids?.length) return voidInTurn(credit.voids, back);
  return `Credit ${back}${credit.credited ? ' more' : ''} of it by quantity${lessPartly(credit)}, or ${voided}.${elsewhereToo(credit)}`;
};

/** What stands of one order line that was edited after it was billed. */
export interface ChangedLine {
  readonly name: string;
  /** On issued bills. */
  readonly billed: {
    readonly cents: bigint;
    readonly bills: readonly string[];
  };
  /** On open drafts, each named as `draftWords` does. */
  readonly drafts: readonly { readonly cents: bigint; readonly name: string }[];
  readonly ordered: string;
  /** Ordered less every live claim, on issued bills and on drafts; a claim is
   * less what credit notes took back of it by quantity. */
  readonly left: string;
  readonly unit: string;
  readonly price: string;
  /** Of it, what confirmed slips have out and nothing claims yet. */
  readonly takenLeft: string;
}

/**
 * The one sentence that says what of an edited line is still to bill. What was
 * taken is billed by the next press, also when the order was lowered below it;
 * the rest waits until it is taken.
 */
export function changedLineSentence(line: ChangedLine): string {
  const of = (quantity: string) =>
    [plainDecimal(quantity), line.unit].filter(Boolean).join(' ');
  const drafts = line.drafts
    .map(({ cents, name }) => `${centsText(cents)} is on ${name}; `)
    .join('');
  const none = (quantity: string) =>
    /^0*(?:\.0*)?$/u.test(quantity) || quantity.startsWith('-');
  const each = `at ${plainDecimal(line.price)} each`;
  // Stored quantities carry more zeros than a figure of the page may.
  const left = decimalUnits(plainDecimal(line.left));
  const taken = decimalUnits(plainDecimal(line.takenLeft));
  const rest = none(line.takenLeft)
    ? none(line.left)
      ? 'nothing more of it is to bill.'
      : `${of(line.left)} of ${of(line.ordered)} is still to bill, ${each}, once it is taken.`
    : taken > left
      ? `${of(line.takenLeft)} already taken is still to bill, ${each}.`
      : `${of(line.left)} of ${of(line.ordered)} is still to bill, ${each}${taken < left ? `: ${of(line.takenLeft)} is taken already, the rest once it is taken` : ''}.`;
  return `${line.name} changed after it was billed. ${centsText(line.billed.cents)} stays billed on ${listed(line.billed.bills)}; ${drafts}${rest}`;
}

/** Some goods are billed and no longer out: a bill or a draft is too high. */
export function billedMoreThanOutSentence(
  name: string,
  billed: string,
  out: string,
  unit: string | null,
  credit?: LineCredits,
  about: {
    /** Goods that are on no bill are out as well: `out` is of the billed. */
    readonly others?: boolean;
    /** The line names another item now, which the button bills instead: what a
     * person bills by hand once the goods are off their bill. */
    readonly byHand?: ByHand;
    /** The button refuses what is left of the line while that bill stands. */
    readonly waits?: boolean;
  } = {},
): string {
  const of = unit ? ` ${unit}` : '';
  const byCredit = credit?.offered
    ? credit.amounts.length
      ? amountCreditSentence(credit.amounts, credit.back, credit.creditable)
      : credit.voids?.length
        ? voidInTurn(credit.voids, credit.back)
        : undefined
    : undefined;
  const issued =
    byCredit !== undefined
      ? `is corrected like this: ${byCredit}`
      : `${credit?.offered ? `is corrected by crediting the quantity that came back${lessPartly(credit)}, or voided` : 'must be voided'}${credit?.credited ? ', after its credit is voided' : ''}.`;
  return [
    `${name}: ${plainDecimal(billed)}${of} billed by button, but only ${plainDecimal(out)}${of}${about.others ? ' of them' : ''} still out, because goods came back. A draft bill is corrected by pressing the billing button again, or by removing the line on it when it is another kind of bill; an issued one ${issued}`,
    ...(about.waits ? [WAITS_FOR_BILL] : []),
    // Beside a credit note nothing is said of billing by hand: the bill still
    // charges for what is out, and a second one would charge for it twice.
    ...byHandSentences(about.byHand, byCredit === undefined),
  ].join(' ');
}

/** Goods still out of an item the line named before, by the bill they are on. */
export interface ByHand {
  /** On open drafts: a press takes every one of them off. */
  readonly drafted: string;
  /** On each issued bill that is too high; no number where it has none. */
  readonly issued: readonly {
    readonly bill: string | null;
    readonly out: string;
  }[];
}

/** Said for a draft the press empties, and for a bill the note offers to void. */
function byHandSentences(
  { drafted, issued }: ByHand = { drafted: '0', issued: [] },
  billIsVoided: boolean,
): readonly string[] {
  const said = [
    ...(plainDecimal(drafted) === '0'
      ? []
      : [
          `The press, or removing the line, takes all of it off the draft: bill the ${plainDecimal(drafted)} still out by hand then.`,
        ]),
    ...(billIsVoided ? issued : [])
      .filter(({ out }) => plainDecimal(out) !== '0')
      .map(
        ({ bill, out }) =>
          `If you void ${bill ?? 'the bill'} itself, bill the ${plainDecimal(out)} of it still out by hand.`,
      ),
  ];
  return said.length
    ? [...said, 'The button bills only the item the line names now.']
    : [];
}

/** The press refuses the rest of a line whose billed goods came back. */
const WAITS_FOR_BILL = 'No more of this line is billed by button until then.';

/** The line was changed to another unit than its slips took: no figure, because
 * the button refuses it. */
export const otherUnitSentence = (
  name: string,
  quantity: string,
  taken: string,
  now: string,
): string =>
  `${name}: ${plainDecimal(quantity)} ${taken} were taken and are not billed, but the line is in ${now} now, so its price may be for another unit and the button does not bill them. Put the line back to ${taken} with the price of one ${taken}, or bill them by hand.`;

/** Credited by quantity although the goods never came back. */
export const creditedStillOutSentence = (
  name: string,
  quantity: string,
  unit: string | null,
): string =>
  `${name}: ${plainDecimal(quantity)}${unit ? ` ${unit}` : ''} was credited but has not come back: it is still out and billed nowhere, and no button bills it again.`;

/** A bill with lines a person typed: they name no slip. */
export interface HandTypedBill {
  /** Null while it is a draft. */
  readonly number: string | null;
  /** It names the very record that is billed. */
  readonly linked: boolean;
  /** What its typed lines come to. */
  readonly cents: bigint;
}

const NAMED_BILLS = 3;

/**
 * Said before the press and by it, never refused: a typed line may charge for
 * the same goods, and nothing stored can tell. Bills that name the record
 * come first; a long list is counted, not cut off in silence.
 */
export function handTypedSentences(
  record: string,
  found: {
    readonly bills: readonly HandTypedBill[];
    readonly complete: boolean;
  },
  /** An amount adds up bill lines: only for a person who may read them. */
  amounts: boolean,
): readonly string[] {
  const said = (bills: readonly HandTypedBill[], whose: string) => {
    if (!bills.length) return [];
    const names = bills
      .slice(0, NAMED_BILLS)
      .map(
        (bill) =>
          `${bill.number ?? 'a draft bill'} (${amounts ? `${centsText(bill.cents)} typed` : 'lines typed'} by hand)`,
      );
    const more = bills.length - names.length;
    if (more) names.push(`${String(more)} more`);
    return [
      `Check ${listed(names)} ${whose} before you issue the new draft: this button cannot tell what a typed line charges for, and the same goods could be billed twice.`,
    ];
  };
  return [
    ...said(
      found.bills.filter((bill) => bill.linked),
      `for ${record}`,
    ),
    ...said(
      found.bills.filter((bill) => !bill.linked),
      `of the same customer`,
    ),
    ...(found.complete
      ? []
      : [
          'This customer has more bills than could be read here; older ones were not checked for lines typed by hand.',
        ]),
  ];
}
