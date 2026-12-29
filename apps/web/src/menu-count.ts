/** MENU-COUNT-1: a number beside an entry of the menu, as it is written. */
export interface MenuCountShown {
  /** What stands there. */
  readonly text: string;
  /** The whole number, on hover and for a screen reader. */
  readonly full: string;
}

/** More than this is written "99+". */
const MOST_WRITTEN = 99;

/** The words of a counted card; null where nothing is to stand there. */
export function menuCountShown(
  card: {
    readonly value: string | null;
    readonly note?: string;
    readonly partly?: true;
  },
  zero: boolean,
): MenuCountShown | null {
  const count = Number(card.value ?? Number.NaN);
  if (!Number.isSafeInteger(count) || (count === 0 && !zero)) return null;
  const more = count > MOST_WRITTEN;
  return {
    text: `${String(more ? MOST_WRITTEN : count)}${more || card.partly ? '+' : ''}`,
    full: `${String(count)}${card.note ? `. ${card.note}` : ''}`,
  };
}
