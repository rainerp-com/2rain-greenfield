import {
  decimalUnits,
  unitsDecimal,
  type LineStockFigures,
} from '../../../packages/canonical-model/src/line-stock.js';
import {
  amountCreditStands,
  billAdvice,
  billedMoreThanOutSentence,
  creditedStillOutSentence,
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

/** One table's words; null when the record has no stock line to speak of. */
export function linePositionWords(
  position: LineStockFigures,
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
  return {
    status,
    heading,
    columns: [
      'Line',
      'Unit',
      'Ordered',
      'Taken',
      'Put back',
      'Still owed',
      ...(billed ? ['Billed by button'] : []),
    ],
    rows: position.lines.map((line) => ({
      line: lineName(line),
      cells: [
        line.unit ?? '—',
        line.ordered,
        line.taken,
        line.putBack,
        line.owed.startsWith('-')
          ? `0 (${line.owed.slice(1)} to put back)`
          : line.owed,
        ...(billed ? [line.billed ?? 'Whole line'] : []),
      ],
    })),
    notes: [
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
      // BILL-TAKEN-1: a customer charged for goods they no longer have.
      ...position.lines.flatMap((line) => {
        const out = decimalUnits(line.taken) - decimalUnits(line.putBack);
        const name = lineName(line);
        const { credit } = line;
        const over = line.billed != null && decimalUnits(line.billed) > out;
        return [
          ...(over
            ? [
                billedMoreThanOutSentence(
                  name,
                  line.billed!,
                  unitsDecimal(out),
                  line.unit,
                  credit,
                ),
              ]
            : // More was taken since: the bill of what came back is still wrong.
              credit?.amounts.length
              ? [`${name}: ${billAdvice('that bill', credit.back, credit)}`]
              : []),
          ...(credit?.standing.length
            ? [`${name}: ${amountCreditStands(credit.standing)}`]
            : []),
          ...(credit && decimalUnits(credit.stillOut) > 0n
            ? [creditedStillOutSentence(name, credit.stillOut, line.unit)]
            : []),
        ];
      }),
    ],
  };
}
