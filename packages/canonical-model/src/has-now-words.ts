/**
 * HAS-NOW-1: what a page says of who has a record now, and of what a record
 * still has. The values come from the one stored answer (`who-has.ts` of the
 * provider); this is the page's own sentence about them.
 */
export interface HasNowLine {
  /** Its name, and the record to open; null where the person may not read it. */
  readonly other: {
    readonly entityId: string;
    readonly recordId: string;
    readonly name: string;
  } | null;
  /** A person's running clock, else a thing that was handed over. */
  readonly clock: boolean;
  /** A clock left running longer than the business's own limit. */
  readonly forgotten: boolean;
  /** In the business's own time; null where only the fact is told. */
  readonly since: string | null;
  /** What a booking agreed. */
  readonly until: string | null;
}
export interface HasNowPanel {
  readonly who: readonly HasNowLine[];
  readonly has: readonly HasNowLine[];
  readonly waiting: number;
}

const times = ({ since, until, clock }: HasNowLine) =>
  since === null
    ? ''
    : ` since ${since}${clock ? '' : `, until it is given back${until ? ` (agreed until ${until})` : ''}`}`;

const CORRECT =
  ' The clock was left running: the hours of this entry need correcting.';

/** The words after the holder's name, which the page may link. */
export function whoHasWords(line: HasNowLine): {
  readonly name: string;
  readonly rest: string;
} {
  return {
    name: line.other ? line.other.name : 'A record that is not shown to you',
    rest: line.clock
      ? ` has this person clocked in${times(line)}.${line.forgotten ? CORRECT : ''}`
      : ` has it${times(line)}.`,
  };
}
export function hasWords(line: HasNowLine): {
  readonly name: string;
  readonly rest: string;
} {
  return {
    name: line.other
      ? line.other.name
      : line.clock
        ? 'A person who is not shown to you'
        : 'Something that is not shown to you',
    rest: line.clock
      ? ` is clocked in${times(line)}.${line.forgotten ? CORRECT : ''}`
      : `${times(line)}.`,
  };
}
export const waitingWords = (waiting: number): string | null =>
  waiting === 0
    ? null
    : waiting === 1
      ? 'One other record has booked it and waits.'
      : `${String(waiting)} other records have booked it and wait.`;
