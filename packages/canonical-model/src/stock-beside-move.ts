import { stockOfType } from './record-fact.js';

/**
 * SELL-HOME-1: a move that takes a thing away for good, or that starts
 * where one took it, changes no stock. What the person reads before the yes is which slip is
 * still to be made or taken back. Which moves these are comes only from what the
 * company said on its rule (`stockLeaves` beside `nobodyHas`), never from a
 * stage's name, its mark or the shape of the design: a unit sent to repair may
 * wait for the same rule, and its stock stays where it is.
 */
type Leaves = 'sale' | 'adjustment';
interface MoveEffect {
  readonly kind?: string;
  readonly entity?: { readonly targetId?: string };
  readonly stateFieldId?: string;
  readonly fromStateId?: string;
  readonly toStateId?: string;
  readonly conditions?: readonly {
    readonly kind: string;
    readonly nobodyHas?: boolean;
    readonly stockLeaves?: Leaves;
  }[];
}
export interface StockBesideMove {
  /** The thing goes; or the move starts where such a move took it. Whether it
   * comes back with that, no design says: the words leave it to the person. */
  readonly way: 'leaves' | 'after';
  /** The slip the company named; null where two moves into the stage that is
   * left name one each. */
  readonly by: Leaves | null;
  /** The links to its item and to the place where it is kept. */
  readonly item: string;
  readonly location: string;
}

const ruleOf = (effect: MoveEffect) =>
  effect.kind === 'transitionStateEffect'
    ? effect.conditions?.find((c) => c.nobodyHas && c.stockLeaves)
    : undefined;

export function stockBesideMove(
  operations: readonly unknown[],
  given: unknown,
): StockBesideMove | null {
  const move = given as MoveEffect;
  if (move.kind !== 'transitionStateEffect') return null;
  const own = ruleOf(move);
  // The moves by which it got to where this one starts.
  const away = own
    ? [own]
    : operations.flatMap((operation) => {
        const { lifecycle, effect } = operation as {
          readonly lifecycle?: string;
          readonly effect?: MoveEffect;
        };
        const rule =
          lifecycle !== 'retired' &&
          effect?.entity?.targetId === move.entity?.targetId &&
          effect?.stateFieldId === move.stateFieldId &&
          effect?.toStateId === move.fromStateId
            ? ruleOf(effect!)
            : undefined;
        return rule ? [rule] : [];
      });
  if (!away.length) return null;
  const stock = stockOfType(operations, move.entity?.targetId ?? '');
  if (!stock) return null;
  const slips = new Set(away.map((rule) => rule.stockLeaves!));
  return {
    way: own ? 'leaves' : 'after',
    by: slips.size === 1 ? [...slips][0]! : null,
    item: stock.item,
    location: stock.location,
  };
}

const SLIPS = {
  sale: 'slip of the sale',
  adjustment: 'stock adjustment of -1',
  either: 'slip (that of the sale, or else a stock adjustment of -1)',
} as const;

/**
 * Nothing links a slip to the thing, and any kind of slip may have taken it out:
 * so it is never said that one is missing or is there. `item` and `place` are null for a person who may not read them.
 */
export function stockBesideMoveWords(
  { way, by }: Pick<StockBesideMove, 'way' | 'by'>,
  subject: string,
  move: string,
  item: string | null,
  place: string | null,
): string {
  const slip = SLIPS[by ?? 'either'];
  const what = `${subject} is also stock${item ? `: 1 of ${item}` : ''}${place ? `${item ? '' : ':'} kept at ${place} by its own record` : ''}.`;
  return way === 'leaves'
    ? `${what} “${move}” takes nothing out of stock. If no slip of any kind has taken this one out yet, make a ${slip}. If one has, do not make a second.`
    : `${what} “${move}” changes no stock. Only if the thing itself comes back with this, and a slip took it out, reverse that slip. If it stays away, leave the stock as it is.`;
}
