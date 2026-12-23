/**
 * MAKE-STOCK-1: finished goods go into stock at what the record they were made
 * on cost. The ledger works everything out (`stock_finish_plan`); this is what
 * it answers, and the words a person reads.
 */

/** One account that carries a part of the cost, as it is moved. */
export interface FinishAccount {
  readonly code: string;
  readonly label: string;
  /** What the account holds of the record now; absent on an undo. */
  readonly held?: string;
  /** Cents that go into stock from it, or back to it. */
  readonly share: string;
}

export interface FinishPlan {
  readonly act: 'finish';
  readonly digest: string;
  readonly quantity: string;
  readonly planned: string;
  readonly finished: string;
  readonly remaining: string;
  readonly currency: string;
  readonly scale: number;
  readonly held: string;
  readonly amount: string;
  readonly left: string;
  readonly date: string;
  readonly accounts: readonly FinishAccount[];
}

export interface FinishUndoPlan {
  readonly act: 'undo';
  readonly digest: string;
  readonly quantity: string;
  /** Null when the finish took no cost. */
  readonly addition: string | null;
  readonly currency: string | null;
  readonly scale: number | null;
  readonly amount: string;
  readonly date: string;
  readonly accounts: readonly FinishAccount[];
}

/** Whole minor units as an amount with its currency, exactly. */
export function finishMoney(
  minor: string,
  plan: { readonly currency: string | null; readonly scale: number | null },
): string {
  const scale = plan.scale ?? 0;
  const sign = minor.startsWith('-') ? '-' : '';
  const digits = minor.replace('-', '').padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  return `${plan.currency ?? ''} ${sign}${whole}${scale ? '.' + digits.slice(-scale) : ''}`.trim();
}

/** Where hours of own staff would stand; the owner has not decided them. */
export const FINISH_HOURS =
  'Hours of your own staff are not in this cost: they are not in the books.';

/** What a person reads before finished goods go into stock. */
export function finishSentence(
  plan: FinishPlan,
  words: {
    readonly item: string;
    readonly place: string;
    readonly record: string;
  },
): string {
  const money = (minor: string) => finishMoney(minor, plan);
  const last = plan.quantity === plan.remaining;
  const several = plan.planned !== plan.quantity;
  return [
    `${plan.quantity} ${words.item} into ${words.place} at ${money(plan.amount)}.`,
    `${words.record} holds ${money(plan.held)} of cost.`,
    ...(!several
      ? []
      : last
        ? [
            `These are the last ${plan.quantity} of ${plan.planned}, so they take all that is left.`,
          ]
        : [
            `These are ${plan.quantity} of the ${plan.remaining} still to finish, so they take that share of it; ${money(plan.left)} stays for the rest.`,
          ]),
    `Debit inventory ${money(plan.amount)}; credit ${plan.accounts.map((a) => `${a.label} (${a.code}) ${money(a.share)}`).join(', ')}, on ${words.record}.`,
    FINISH_HOURS,
  ].join(' ');
}

/** What a person reads before finished goods are taken out again. */
export function finishUndoSentence(
  plan: FinishUndoPlan,
  record: string,
): string {
  if (plan.addition === null)
    return `${plan.quantity} taken out of stock again. They carried no cost, so there is no journal entry.`;
  const money = (minor: string) => finishMoney(minor, plan);
  return `${plan.quantity} taken out of stock again, with the ${money(plan.amount)} they went in at. Credit inventory ${money(plan.amount)}; debit ${plan.accounts.map((a) => `${a.label} (${a.code}) ${money(a.share)}`).join(', ')}, on ${record} again. The exact mirror of the finish.`;
}

const SENTENCES: Readonly<Record<string, string>> = Object.freeze({
  unavailable:
    'Finished goods cannot be put into stock from here. Reload the page and try again.',
  noStockBooks:
    'This company does not keep its stock in the books, so what these goods cost cannot be stated. Set up stock accounting first.',
  itemMissing:
    'The record these goods were made on does not say which item it makes. Fill that in first.',
  otherItem:
    'The record these goods were made on makes another item. Choose that item, or correct the record.',
  quantityMissing:
    'The record these goods were made on does not say how many it makes. Fill that in first, with a number above zero.',
  oneLine:
    'Put finished goods into stock one line at a time: one item, one quantity. Take the other lines off.',
  partsWait:
    'Parts were taken for this record, and their cost is not in the books yet. Release the waiting postings first, then finish.',
  partsUnnamed:
    'Parts were taken for this record without recording their cost on it, so what these goods cost would be too low. Let the lines record part costs, put those parts back and take them again, then finish.',
  itemWaits:
    'This item has stock movements that are not in the books yet, so what is in stock cannot be stated. Release the waiting postings first.',
  noCost:
    'No cost stands on this record: no parts taken and no bill for it. Goods would go into stock worth nothing. Take the parts first.',
  reviewChanged:
    'The cost of this record changed since you looked. Look again, then confirm.',
  undone: 'These goods were already taken out of stock again.',
  merged:
    'This item was merged into another item after these goods were finished, and their cost went with it. They cannot be taken out as a finish any more.',
  stockLeft:
    'Stock of this item left after these goods were finished, and took a part of their cost with it. Put that stock back first, or leave the finish as it is.',
  undoLeavesLess:
    'Without the cost of these goods, what is left of this item would be worth less than nothing, now or on a day since. Leave the finish as it is.',
  costInStock:
    'This cost is already in stock: goods made on the record took it. Take those goods out of stock again first (undo the finish), then do this, then finish again.',
});

/** The sentence for a refusal the ledger names `stockFinish.<reason>`, or null. */
export function stockFinishSentence(message: string): string | null {
  const named = /\bstockFinish\.([A-Za-z]+)(?::\s*(.*))?/u.exec(message);
  if (!named) return null;
  const [, code, detail = ''] = named;
  switch (code) {
    case 'allDone':
      return `All ${detail} of this record are already finished. If more were made, raise the number on the record first.`;
    case 'tooMany':
      return `Only ${detail} are still to finish on this record. Finish at most that many, or raise the number on the record first.`;
    case 'currencies':
      return `The cost of this record stands in more than one currency (${detail}), so it cannot be put on one item.`;
    case 'beforeCost':
      return `A cost of this record is dated ${detail}. Date the finish ${detail} or later.`;
    case 'undoWhole':
      return `Take all ${detail} of this finish out again, not a part of them.`;
    case 'undoEarlier':
      return `These goods can be taken out on ${detail} at the earliest. Date it ${detail} or later.`;
    case 'closed': {
      const [day = '', through = ''] = detail.split(' ');
      return `This would be posted on ${day}, and the books are closed through ${through}. Nothing is posted into a closed month.`;
    }
    default:
      return SENTENCES[code!] ?? null;
  }
}
