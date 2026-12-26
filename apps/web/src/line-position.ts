import {
  billsAsOrdered,
  decimalUnits,
  unitsDecimal,
  type LineStockFigure,
  type LineStockFigures,
  type SlipStockFigures,
} from '../../../packages/canonical-model/src/line-stock.js';
import type { ReturnCreditOffer } from '../../../packages/canonical-model/src/return-credit.js';
import {
  amountCreditStands,
  billAdvice,
  billedMoreThanOutSentence,
  creditedStillOutSentence,
  otherUnitSentence,
  type LineCredits,
} from '../../../packages/canonical-model/src/taken-billing-words.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';

/**
 * LINE-OWED-1: the words of the record page's table of what its stock lines
 * ordered, took, got back and are still owed (`renderLinePosition` in the
 * component registry shows them). The figures come from the signed-in
 * person's own reads; when one is not theirs the table says so and holds no
 * number.
 */
export type LineStockPositionGateway = (
  view: RequestRuntimeView,
  company: string,
  record: { readonly entityId: string; readonly recordId: string },
) => Promise<readonly LineStockFigures[]>;

/** RETURN-PART-2: the same for one confirmed slip; null for another record. */
export type SlipStockPositionGateway = (
  view: RequestRuntimeView,
  company: string,
  record: { readonly entityId: string; readonly recordId: string },
) => Promise<SlipStockFigures | null>;

/** RETURN-CREDIT-1: what a page may offer and say about crediting them. */
export type ReturnCreditGateway = (
  view: RequestRuntimeView,
  company: string,
  record: { readonly entityId: string; readonly recordId: string },
) => Promise<readonly ReturnCreditOffer[]>;

/** The button in words, then what is left out and why. */
export const returnCreditWords = (
  offer: ReturnCreditOffer,
): readonly string[] => [
  ...(offer.offered
    ? [
        `${offer.takeOperationId === undefined ? 'Time was billed ahead and not used.' : 'Billed goods came back.'} “${offer.label}” makes the credit note as a draft, filled in. Nothing is credited until a person issues it.`,
      ]
    : []),
  ...offer.notes,
];

/** Putting goods back moves stock and its cost; it never touches a bill. */
export const NOTHING_CREDITED =
  'Nothing is credited when goods come back. If they were billed, credit the customer separately.';

export interface LinePositionWords {
  readonly status: LineStockFigures['status'];
  readonly heading: string;
  readonly columns: readonly string[];
  readonly rows: readonly {
    readonly line: string;
    readonly cells: readonly string[];
  }[];
  readonly notes: readonly string[];
}

const lineName = (line: { lineNumber: number; item: string | null }) =>
  `Line ${String(line.lineNumber)}${line.item ? ` · ${line.item}` : ''}`;

/**
 * BILL-TAKEN-1: what a person reads before confirming a button that bills
 * what was taken; empty for every other step.
 */
export async function takenBillingCautions(
  view: RequestRuntimeView,
  read: LineStockPositionGateway | undefined,
  operationIds: readonly string[],
  company: string | null,
  record: { readonly entityId: string; readonly recordId: string },
): Promise<readonly string[]> {
  const buttons = (
    (
      view.projections.surface.payload as {
        documentGenerations?: readonly {
          operationId: string;
          target: { lines?: { kind?: string } };
        }[];
      }
    ).documentGenerations ?? []
  ).filter(
    (g) =>
      g.target.lines?.kind === 'taken' && operationIds.includes(g.operationId),
  );
  if (!buttons.length) return [];
  const positions =
    read && company ? await read(view, company, record).catch(() => []) : [];
  const billing = positions.flatMap((p) =>
    p.status === 'ready' ? (p.billing ?? []) : [],
  );
  return buttons.flatMap(
    ({ operationId }) =>
      billing.find((b) => b.operationId === operationId)?.cautions ?? [
        'The lines could not be checked before billing: read what this step says after it, and the draft, before you issue it.',
      ],
  );
}

const outOf = (line: LineStockFigure) =>
  decimalUnits(line.taken) - decimalUnits(line.putBack);
const owedCell = (owed: string) =>
  owed.startsWith('-') ? `0 (${owed.slice(1)} to put back)` : owed;
/** CANCELLED-ASKS-1: a cancelled record is owed nothing; what is out for it is
 * to come back. */
const toPutBack = (line: LineStockFigure) => unitsDecimal(-outOf(line));
const cancelledSentence = (
  lines: readonly LineStockFigure[],
  /** Something here says what was billed. */
  billed: boolean,
) =>
  `This record is cancelled: nothing more is to be taken for it.${
    lines.some((line) => outOf(line) > 0n)
      ? ` What is still out is to be put back${billed ? ', or billed by hand if the customer keeps it' : ''}.`
      : ''
  }`;

/** One table's words; null when the record has no stock line to speak of. */
export function linePositionWords(
  position: LineStockFigures,
  credits: readonly ReturnCreditOffer[] = [],
): LinePositionWords | null {
  const { noun, status } = position;
  const heading = `${noun.charAt(0).toUpperCase()}${noun.slice(1)} taken and still owed`;
  if (position.status === 'withheld')
    return {
      status,
      heading,
      columns: [],
      rows: [],
      notes: ['Not shown to you.'],
    };
  if (!position.lines.length && !position.strays) return null;
  const billed = position.lines.some((line) => line.billed !== undefined);
  const { cancelled } = position;
  const toBill =
    (!cancelled || cancelled.billing) &&
    position.lines.some((line) => line.toBill !== undefined);
  const notAgain = position.lines.some((line) => line.notAgain !== undefined);
  const onBill = position.lines.filter((line) => line.onBill);
  const credit = credits
    .filter((offer) => offer.takeOperationId === position.takeOperationId)
    .flatMap(returnCreditWords);
  // "Nothing was credited" never stands beside a live credit note.
  const offered = credit.length > 0;
  const nothingCredited = onBill.filter((line) => !line.onCredit);
  const credited = onBill.filter((line) => line.onCredit);
  const linesOf = (lines: typeof onBill) =>
    `Line ${lines.map((line) => String(line.lineNumber)).join(', ')} ${lines.length === 1 ? 'is' : 'are'} on a bill, and goods of ${lines.length === 1 ? 'it' : 'them'} came back.`;
  return {
    status,
    heading,
    columns: [
      'Line',
      'Unit',
      'Ordered',
      'Taken',
      'Put back',
      ...(notAgain ? ['Not sent again'] : []),
      'Still owed',
      ...(billed ? ['Billed by button'] : []),
      ...(toBill ? ['Still to bill by button'] : []),
    ],
    rows: position.lines.map((line) => ({
      line: lineName(line),
      cells: [
        line.unit ?? '—',
        line.ordered,
        line.taken,
        line.putBack,
        ...(notAgain ? [line.notAgain ?? '0'] : []),
        owedCell(cancelled ? toPutBack(line) : line.owed),
        ...(billed ? [line.billed ?? 'Whole line'] : []),
        // Billed whole, so no quantity of it is left to bill; or in another
        // unit than was taken, which a note says.
        ...(toBill ? [line.toBill ?? '—'] : []),
      ],
    })),
    notes: [
      ...(cancelled ? [cancelledSentence(position.lines, billed)] : []),
      ...(position.waiting === null
        ? []
        : [
            `${position.waiting || 'A slip'} is waiting to be confirmed and is not counted here.`,
          ]),
      ...(position.strays
        ? [
            'Stock is out for a line that was removed or changed its item. Put that slip back.',
          ]
        : []),
      ...(position.billing ?? []).flatMap((b) => b.unnamedTotal ?? []),
      // DROP-SHIP-1: what is owed of it never comes off a shelf.
      ...position.lines.flatMap((line) =>
        line.direct && !cancelled && decimalUnits(line.owed) > 0n
          ? [
              `${lineName(line)}: the supplier delivers it straight to the customer. It counts as taken when that is received; it is never taken from the shelf.`,
            ]
          : [],
      ),
      // BILL-TAKEN-1: a customer charged for goods they no longer have.
      ...position.lines.flatMap((line) => {
        const out = decimalUnits(line.taken) - decimalUnits(line.putBack);
        const name = lineName(line);
        // Beside the button's own words the way out of a credit without a
        // quantity is said once, there.
        const beside = (own: LineCredits | undefined) =>
          own && { ...own, ...(offered && { amounts: [], standing: [] }) };
        const credit = beside(line.credit);
        const back = decimalUnits(line.overBilled ?? '0');
        // Of the billed goods; more of the line may be out and on no bill.
        const ofBilled =
          back > 0n && line.billed != null
            ? decimalUnits(line.billed) - back
            : out;
        const over = line.billed != null && decimalUnits(line.billed) > out;
        const open = !!(credit?.amounts.length || credit?.voids?.length);
        const { apart } = line;
        const waits = line.waits === true;
        /** What only stands, of one item's bills. */
        const stands = (
          whose: string,
          unit: string | null,
          own: LineCredits | undefined,
        ) => [
          ...(own?.standing.length
            ? [`${whose}: ${amountCreditStands(own.standing)}`]
            : []),
          ...(own && decimalUnits(own.stillOut) > 0n
            ? [creditedStillOutSentence(whose, own.stillOut, unit)]
            : []),
        ];
        const itemBefore = `Line ${String(line.lineNumber)} · the item it named before`;
        const creditBefore = beside(apart?.credit);
        return [
          // QUANTITY-1: of the item the line named before only its own bills
          // are spoken of, and what only the bills of that item were credited.
          ...(apart && apart.overBilled !== '0'
            ? [
                billedMoreThanOutSentence(
                  itemBefore,
                  apart.billed,
                  unitsDecimal(
                    decimalUnits(apart.billed) - decimalUnits(apart.overBilled),
                  ),
                  null,
                  creditBefore,
                  {
                    others: apart.others,
                    byHand: apart.byHand,
                    waits: waits && back <= 0n,
                  },
                ),
              ]
            : []),
          ...stands(itemBefore, null, creditBefore),
          ...(over || (back > 0n && !open)
            ? [
                billedMoreThanOutSentence(
                  name,
                  line.billed!,
                  unitsDecimal(ofBilled),
                  line.unit,
                  credit,
                  { others: out > ofBilled, waits: waits && !over },
                ),
              ]
            : // More was taken since: the bill of what came back is still wrong.
              open
              ? [`${name}: ${billAdvice('that bill', credit!.back, credit!)}`]
              : []),
          ...stands(name, line.unit, credit),
          ...(line.otherUnit
            ? [
                otherUnitSentence(
                  name,
                  line.otherUnit.quantity,
                  line.otherUnit.taken,
                  line.otherUnit.now,
                ),
              ]
            : []),
        ];
      }),
      // RETURN-CREDIT-1: where a credit can be drafted, its own words.
      ...(credit.length
        ? credit
        : onBill.length
          ? [
              ...(nothingCredited.length
                ? [
                    `${linesOf(nothingCredited)} Nothing was credited: credit the customer separately.`,
                  ]
                : []),
              ...(credited.length
                ? [
                    `${linesOf(credited)} A credit note takes back something of that bill already: read it before you credit more.`,
                  ]
                : []),
            ]
          : notAgain &&
              position.lines.some((line) => line.putBack !== '0') &&
              !position.lines.some(
                (line) => line.credit?.credited || line.apart?.credit?.credited,
              )
            ? [NOTHING_CREDITED]
            : []),
      // What is not sent again is still ordered, so a button that bills lines
      // whole bills it too.
      ...(position.billsAsOrdered !== undefined &&
      position.lines.some((line) => line.notAgain !== undefined && !line.onBill)
        ? [billsAsOrdered(position.billsAsOrdered)]
        : []),
    ],
  };
}

/** One line of a slip by its number, item and lot or serial: five serials of
 * one item are five lines, told apart by nothing else. */
export const slipLineName = (line: {
  readonly lineNumber: number;
  readonly item: string | null;
  readonly trackingNumber?: string;
}) =>
  `Line ${String(line.lineNumber)}${line.item ? ` · ${line.item}` : ''}${line.trackingNumber ? ` · number ${line.trackingNumber}` : ''}`;

/** RETURN-PART-2: one slip's table: out, back and still out. */
export function slipPositionWords(
  slip: SlipStockFigures | null | undefined,
): LinePositionWords | null {
  if (!slip) return null;
  const heading = 'Taken with this slip and still out';
  if (slip.status === 'withheld')
    return {
      status: slip.status,
      heading,
      columns: [],
      rows: [],
      notes: ['Not shown to you.'],
    };
  const notAgain = slip.lines.some((line) => line.notAgain !== undefined);
  return {
    status: slip.status,
    heading,
    columns: [
      'Line',
      'Unit',
      'Taken',
      'Put back',
      ...(notAgain ? ['Not sent again'] : []),
      'Still out',
    ],
    rows: slip.lines.map((line) => ({
      line: slipLineName(line),
      cells: [
        line.unit ?? '—',
        line.taken,
        line.putBack,
        ...(notAgain ? [line.notAgain ?? '0'] : []),
        line.stillOut,
      ],
    })),
    notes: [
      ...(slip.waiting === null
        ? []
        : ['A return is waiting to be confirmed and is not counted here.']),
      ...(slip.lines.some((line) => line.putBack !== '0')
        ? [NOTHING_CREDITED]
        : []),
    ],
  };
}
