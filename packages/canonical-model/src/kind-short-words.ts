/**
 * KIND-COUNT-1: what a page says of bookings by kind that can no longer be
 * served, after something was lost, sold or went down. Nothing was cancelled.
 */
export interface KindShortLine {
  /** Who asked, and the record to open. */
  readonly by: {
    readonly entityId: string;
    readonly recordId: string;
    readonly name: string;
  };
  readonly kind: string;
  /** In the business's own time. */
  readonly from: string;
  readonly until: string;
  readonly asked: number;
  readonly missing: number;
}
export interface KindShortPanel {
  readonly lines: readonly KindShortLine[];
  /** How many are missing for bookings this person may not see. */
  readonly hidden: number;
  /** Kinds with too many bookings to work it out. */
  readonly unsure: number;
}

export const KIND_SHORT_TITLE = 'More is asked for than there is';

export const kindShortWords = (line: KindShortLine): string =>
  ` asks for ${String(line.asked)} of ${line.kind}, ${line.from} to ${line.until}: ${String(line.missing)} ${line.missing === 1 ? 'is' : 'are'} missing.`;

/** What stands below the bookings, or null. */
export function kindShortRest(panel: KindShortPanel): string[] {
  const { lines, hidden, unsure } = panel;
  return [
    ...(hidden
      ? [
          `${String(hidden)} ${lines.length ? 'more ' : ''}${hidden === 1 ? 'is' : 'are'} missing for bookings that are not shown to you.`,
        ]
      : []),
    ...(unsure
      ? [
          'There are too many bookings to work out which ones are short. Look at the days one by one.',
        ]
      : []),
    'Nothing was cancelled. Whoever asked first is served first: add one of the kind, choose other hours, or cancel a booking.',
  ];
}
