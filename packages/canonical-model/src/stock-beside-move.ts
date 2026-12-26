import { stockOfType } from './record-fact.js';

/**
 * SELL-HOME-1: a move that takes a thing away for good, or brings it back,
 * changes no stock. What the person reads before the yes is which slip is
 * still to be made or taken back. Which moves these are comes only from the
 * company's rule "while nothing has it" (`notBooked` with `nobodyHas`), never
 * from a stage's name, its mark or the shape of the design.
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
  /** The thing goes, or it comes back from where such a move took it. */
  readonly way: 'leaves' | 'returns';
  /** The slip the company named; null where it did not, or named both. */
  readonly by: Leaves | null;
  /** The links to its item and to the place where it is kept. */
  readonly item: string;
  readonly location: string;
}

const ruleOf = (effect: MoveEffect) =>
  effect.kind === 'transitionStateEffect'
    ? effect.conditions?.find((c) => c.kind === 'notBooked' && c.nobodyHas)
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
  const slips = new Set(away.map((rule) => rule.stockLeaves ?? null));
  return {
    way: own ? 'leaves' : 'returns',
    by: slips.size === 1 ? [...slips][0]! : null,
    item: stock.item,
    location: stock.location,
  };
}

const SLIPS = {
  leaves: {
    sale: 'The slip of the sale takes it out of stock, at its cost.',
    adjustment:
      'A stock adjustment of -1 takes it out of stock, at its cost; where stock is in the books the cost goes to Stock differences.',
    unsaid:
      'If it was sold, the slip of the sale takes it out of stock; if not, a stock adjustment of -1 does.',
  },
  returns: {
    sale: 'the return of the slip of the sale puts it back, at the cost it left at.',
    adjustment:
      'Reverse on that stock adjustment puts it back, at the cost it left at.',
    unsaid:
      'the return of the slip of the sale, or Reverse on the stock adjustment, puts it back at the cost it left at.',
  },
} as const;

/** `item` and `place` are null for a person who may not read them. */
export function stockBesideMoveWords(
  { way, by }: Pick<StockBesideMove, 'way' | 'by'>,
  subject: string,
  move: string,
  item: string | null,
  place: string | null,
): string {
  const slip = SLIPS[way][by ?? 'unsaid'];
  const what = `${subject} is also stock${item ? `: 1 of ${item}` : ''}${place ? `${item ? '' : ','} kept at ${place}` : ''}. “${move}” does not change the stock.`;
  return way === 'leaves'
    ? `${what} ${slip} If that is not done yet, it is still to be done.`
    : `${what} If a slip took it out, ${slip}`;
}
