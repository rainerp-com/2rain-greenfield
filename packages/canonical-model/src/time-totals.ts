import { isTimeEntriesRead } from './time-clock.js';

/**
 * TIME-TOTALS-1 (FAB-GAPS-3 §5, F4): a total over the time clocked on a
 * record (`addDerivedValue` `total` with `source: { kind: 'timeEntries' }`),
 * and a total of those totals over the records that link to it.
 *
 * - Counted: the head revision of each entry on the record that has ENDED
 *   (it has seconds) and is not void, in the record's own company. Open
 *   clocks are not counted. Stated by fact, not by state name, so an
 *   approval state added later (TIME-COST-1) still counts.
 * - Hours: the seconds are summed exactly and divided by 3600 once, rounded
 *   half away from zero at the total's scale. A roll-up sums its records'
 *   SECONDS and divides once; it never adds rounded hours.
 * - Read: `platform.time_seconds_for_records`, one call per statement for
 *   every record the total reads, under the time list's own read permission
 *   (the one TIME-CLOCK minted, "See <type> time"), checked in each record's
 *   own company. The record itself is read under its get, as always. A record
 *   whose time is withheld (no permission there, no company, another company
 *   than the parent's) withholds the whole total: it shows "Hidden", never a
 *   smaller number.
 */

/**
 * Query catalog reader rung (TIME-TOTALS-1): a get carries a total over
 * clocked time (`source: 'timeEntries'`). An older reader refuses the
 * unknown source; the floor names the requirement.
 */
export const TIME_TOTAL_QUERY_READER = 21;

/**
 * LINE-HOST-1: query catalog reader rung. A get carries a total of the time
 * clocked on the record's own LINES (a total of totals over the lines, which
 * only clocked time may be). An older reader does not know that shape and is
 * refused by the floor. Above every family's rung at its base (191).
 */
export const LINE_TIME_TOTAL_QUERY_READER = 192;

/** The compiled `source` of a total over clocked time. */
export const TIME_TOTAL_SOURCE = 'timeEntries' as const;

/** The hours' default decimal places when the owner names none. */
export const DEFAULT_TIME_TOTAL_SCALE = 2;

/**
 * The whole-hour digits of an hours or entries total (up to 9 999 999 999);
 * a value past them is refused by name at read, never shown truncated.
 */
export const TIME_TOTAL_WHOLE_DIGITS = 10;

/** The page's note beside a total over clocked time. */
export const TIME_TOTAL_OPEN_NOTE = 'Open clocks are not counted.';
/** The same beside the hours of a record's lines: only standing lines count. */
export const LINE_TIME_TOTAL_NOTE =
  'Open clocks and removed lines are not counted.';

/**
 * SMALL-GAPS-271: what stands beside a total of clocked time. While somebody
 * is clocked in it says how much runs; the total itself is what has ended, so
 * sums and formulas do not move while a clock does.
 */
export function timeTotalNote(
  running: { readonly clocks: number; readonly hours: string } | undefined,
  ofLines = false,
): string {
  if (!running) return ofLines ? LINE_TIME_TOTAL_NOTE : TIME_TOTAL_OPEN_NOTE;
  return `${running.hours} still running on ${String(running.clocks)} open ${
    running.clocks === 1 ? 'clock' : 'clocks'
  }, not counted yet.${ofLines ? ' Removed lines are not counted.' : ''}`;
}
/** Beside a figure that is worked out from such a total. */
export const RUNNING_NOT_IN_FIGURE =
  'A clock is still running; its time is not in this yet.';
/** The short form in a list, where the column names the total. */
export const runningBeside = (
  running: { readonly hours: string } | null | undefined,
): string =>
  running === undefined
    ? ''
    : running === null
      ? ' (a clock is running)'
      : ` (+ ${running.hours} running)`;

export const TIME_TOTAL_SENTENCES = {
  noClock: (type: string) => `${type} has no clock-in to total.`,
  inRule: (total: string) =>
    `A rule cannot read “${total}”: a clock-out does not lock the record. Show it on the page instead.`,
  operator:
    'A total of clocked time adds hours (sum) or counts entries (count).',
  shape:
    'A total of clocked time names no relation, field, condition or window: it reads the time clocked on its own record.',
  rollupOperator:
    'A total of clocked-time totals adds them up: it cannot take the smallest or largest.',
  source: 'A total reads either a relation or the time clocked on its record.',
} as const;

export function timeTotalInRuleSentence(label: string): string {
  return TIME_TOTAL_SENTENCES.inRule(label);
}

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const targetId = (value: unknown): string | undefined =>
  isRow(value) && typeof value.targetId === 'string'
    ? value.targetId
    : undefined;

/**
 * The time a record type's total reads, from the package itself: its time
 * block (the clock operations' `timeClock` binding) and its active Time list
 * read (the q2 get under its own read permission). `null` when the type has
 * no clock-in. The permission and entity the SQL checks come from here, in
 * the compiled release, never from a request.
 */
export function timeTotalRead(
  pkg: {
    readonly operations: readonly unknown[];
    readonly queries: readonly unknown[];
  },
  entityId: string,
): {
  readonly blockId: string;
  readonly queryId: string;
  readonly permissionId: string;
} | null {
  const block = pkg.operations
    .filter(isRow)
    .map((operation) => operation.timeClock)
    .find(
      (binding): binding is Row =>
        isRow(binding) &&
        binding.entityId === entityId &&
        // CLOCK-FIX-1: a person's whole day is nobody's hours to total.
        binding.day !== true &&
        typeof binding.blockId === 'string',
    );
  if (!block) return null;
  const read = pkg.queries
    .filter(isRow)
    .find(
      (query) =>
        isTimeEntriesRead(query) &&
        query.lifecycle === 'active' &&
        query.queryType === 'get' &&
        targetId(query.sourceEntity) === entityId,
    );
  const queryId =
    read && typeof read.queryId === 'string' ? read.queryId : undefined;
  const permissionId = read && targetId(read.permission);
  if (!queryId || !permissionId) return null;
  return Object.freeze({
    blockId: String(block.blockId),
    queryId,
    permissionId,
  });
}
