import type { LineStockFigures } from '../../../packages/canonical-model/src/line-stock.js';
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
      line: `Line ${String(line.lineNumber)}${line.item ? ` · ${line.item}` : ''}`,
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
    ],
  };
}
