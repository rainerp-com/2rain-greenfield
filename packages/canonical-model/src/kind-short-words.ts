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
  /** Kinds with too many bookings to check every one: more may be missing. */
  readonly unsure: number;
  /** Kinds of which this person may not see how many are free. */
  readonly closed: number;
  /** There are more kinds than were looked at. */
  readonly more: boolean;
  /** Things that belong to no kind, so that nobody counts them. */
  readonly loose: readonly {
    readonly entityId: string;
    readonly count: number;
  }[];
}

export const kindShortWords = (line: KindShortLine): string =>
  ` asks for ${String(line.asked)} of ${line.kind}, ${line.from} to ${line.until}: ${String(line.missing)} ${line.missing === 1 ? 'is' : 'are'} missing.`;

/** Whether anything is missing, or could not be said. */
const short = ({ lines, hidden, unsure, closed, more }: KindShortPanel) =>
  lines.length > 0 || hidden > 0 || unsure > 0 || closed > 0 || more;
export const kindShortTitle = (panel: KindShortPanel): string =>
  panel.lines.length || panel.hidden
    ? 'More is asked for than there is'
    : 'Asked for by kind';

/** What stands below the bookings. */
export function kindShortRest(
  panel: KindShortPanel,
  labelOf: (entityId: string) => string,
): string[] {
  const { lines, hidden, unsure, closed, more, loose } = panel;
  return [
    ...(hidden
      ? [
          `${String(hidden)} ${lines.length ? 'more ' : ''}${hidden === 1 ? 'is' : 'are'} missing for bookings that are not shown to you.`,
        ]
      : []),
    ...(unsure
      ? [
          'There are too many different bookings to check every one of them: more may be missing than is said here, or somebody may have to change to another one half way. Look at the days one by one.',
        ]
      : []),
    ...(closed
      ? [
          `For ${closed === 1 ? 'one kind' : `${String(closed)} kinds`} you may not see how many are free, so nothing is said about ${closed === 1 ? 'it' : 'them'} here.`,
        ]
      : []),
    ...(more
      ? [
          'There are more than 200 kinds with bookings; the rest is not looked at.',
        ]
      : []),
    ...(lines.length || hidden
      ? [
          'Nothing was cancelled. Whoever asked first is served first: add one of the kind, choose other hours, or cancel a booking.',
        ]
      : []),
    ...loose.map(
      ({ entityId, count }) =>
        `${labelOf(entityId)}: ${String(count)} ${count === 1 ? 'belongs' : 'belong'} to no kind and ${count === 1 ? 'is' : 'are'} not counted. Add ${count === 1 ? 'it' : 'them'} on the page of a kind.`,
    ),
  ];
}
export const kindShortSaysAnything = (panel: KindShortPanel): boolean =>
  short(panel) || panel.loose.length > 0;
