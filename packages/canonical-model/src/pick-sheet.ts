/**
 * PICK-LIST-1: how what lies at one place is shared over the lines that need
 * it, in their turn. What a line needs, what is held for it and what is free
 * are given (`lineStockPosition`, `heldForLines`, `freeOnShelves`); this only
 * hands them out, and decides nothing: Take checks again.
 */
export interface PickNeed {
  readonly lineId: string;
  /** Still to be taken, in the item's own unit. */
  readonly take: bigint;
  /** Of that, what a hold keeps for this line; it may keep more. */
  readonly held: bigint;
  /** The lots or numbers a prepared slip names for it. */
  readonly chosen: readonly {
    readonly number: string;
    readonly quantity: bigint;
  }[];
}
export interface PickLot {
  readonly number: string;
  readonly left: bigint;
  readonly expires: string | null;
  /** Which of them came first is not known: only for who chose it. */
  readonly chosenOnly?: true;
}
/** Why a chosen lot cannot be taken: past its day, on hold, kept for something
 * else, or no longer at this place. */
export type NotUsable = 'expired' | 'held' | 'kept' | 'gone';
export interface PickedLot {
  readonly number: string;
  readonly quantity: bigint;
  readonly expires: string | null;
  readonly chosen: boolean;
  /** So much of it was chosen and cannot be taken. */
  readonly not?: NotUsable;
}
export interface PickedLine {
  readonly lineId: string;
  readonly take: bigint;
  readonly gets: bigint;
  readonly lots: readonly PickedLot[];
}
export interface SharedPicks {
  readonly needed: bigint;
  /** What these lines can have here: free, and what is held for them. */
  readonly there: bigint;
  readonly short: bigint;
  readonly lines: readonly PickedLine[];
}

const least = (a: bigint, b: bigint) => (a < b ? a : b);
const total = (values: readonly bigint[]) => values.reduce((a, b) => a + b, 0n);

export function sharePicks(
  /** In their turn, the first to be served first. */
  needs: readonly PickNeed[],
  shelf: {
    /** Free after every hold; below nothing counts as nothing. */
    readonly free: bigint;
    /** The usable lots in the order they go. */
    readonly lots: readonly PickLot[];
    /** Chosen lots that are here and cannot be taken; others are gone. */
    readonly unusable?: ReadonlyMap<string, Exclude<NotUsable, 'gone'>>;
  },
): SharedPicks {
  const free = shelf.free > 0n ? shelf.free : 0n;
  let left = free;
  const lots = new Map(shelf.lots.map((lot) => [lot.number, lot.left]));
  const expires = new Map(shelf.lots.map((lot) => [lot.number, lot.expires]));
  // What a slip names is gone for everybody else, whoever's turn it is, as far
  // as it can still be taken.
  const named = needs.map(({ chosen }) =>
    chosen.map(({ number, quantity }) => {
      const here = lots.get(number) ?? 0n;
      const usable = here > 0n ? least(quantity, here) : 0n;
      if (usable > 0n) lots.set(number, here - usable);
      return { number, quantity, usable };
    }),
  );
  const own = needs.map(({ take, held }) => least(take, held));
  // A lot that was chosen by hand is that line's before anybody's turn: the
  // rest of an older line could not be taken from it.
  for (const [index, { take }] of needs.entries()) {
    const first = least(take, total(named[index]!.map((lot) => lot.usable)));
    const more = least(first - own[index]!, left);
    if (more <= 0n) continue;
    left -= more;
    own[index] = own[index]! + more;
  }
  const lines = needs.map((need, index) => {
    const given = least(need.take - own[index]!, left);
    left -= given;
    const gets = own[index]! + given;
    let open = gets - total(named[index]!.map(({ usable }) => usable));
    const first: PickedLot[] = [];
    for (const { number, chosenOnly } of shelf.lots) {
      if (chosenOnly) continue;
      const quantity = least(open, lots.get(number)!);
      if (quantity <= 0n) continue;
      lots.set(number, lots.get(number)! - quantity);
      open -= quantity;
      first.push({
        number,
        quantity,
        expires: expires.get(number) ?? null,
        chosen: false,
      });
    }
    return {
      lineId: need.lineId,
      take: need.take,
      gets,
      lots: [
        ...named[index]!.flatMap(({ number, quantity, usable }) => {
          const lot = {
            number,
            expires: expires.get(number) ?? null,
            chosen: true,
          };
          return [
            ...(usable > 0n ? [{ ...lot, quantity: usable }] : []),
            ...(quantity > usable
              ? [
                  {
                    ...lot,
                    quantity: quantity - usable,
                    not: shelf.unusable?.get(number) ?? ('gone' as const),
                  },
                ]
              : []),
          ];
        }),
        ...first,
      ],
    };
  });
  const needed = total(needs.map(({ take }) => take));
  return {
    needed,
    there: free + total(needs.map(({ take, held }) => least(take, held))),
    short: needed - total(lines.map(({ gets }) => gets)),
    lines,
  };
}
