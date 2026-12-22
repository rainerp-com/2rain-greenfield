/**
 * LOT-SERIAL-2: a per-row Task input that takes lot or serial numbers
 * (`presentation.kind: 'stockNumbers'`). One row may name several numbers, and
 * its per-row steps then run once for each: several lots on one line are
 * several rows that add up to the line's quantity.
 *
 * Without a `location` the numbers are typed, because the stock is coming in;
 * with one they are chosen from what is on hand at that place. An item that is
 * not followed by lot or serial number is asked for none.
 */

/**
 * Surface manifest reader rung of a release whose Tasks take lot or serial
 * numbers: a runtime that cannot expand a row would store the typed list as
 * one number, so it refuses the release.
 */
export const STOCK_NUMBERS_SURFACE_READER = 147;

/** Most numbers a page lists for one item at one place. It always says how
 * many there are, and any other is typed: none is out of reach. */
export const LISTED_STOCK_NUMBERS = 100;

interface TaskInputs {
  readonly surfaces: readonly unknown[];
}

/** Whether any Task of the release takes lot or serial numbers. */
export function takesStockNumbers(revision: TaskInputs): boolean {
  return revision.surfaces.some((surface) =>
    (
      (
        surface as {
          composition?: {
            actions?: {
              inputs?: { presentation?: { kind?: string } }[];
            }[];
          };
        }
      ).composition?.actions ?? []
    ).some((action) =>
      (action.inputs ?? []).some(
        (input) => input.presentation?.kind === 'stockNumbers',
      ),
    ),
  );
}
