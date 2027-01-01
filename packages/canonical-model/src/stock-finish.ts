import { minorText } from './money-text.js';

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
  /** SHOP-RESULT-2: the shop, department or place it was booked for. */
  readonly for?: string;
  /** MADE-COST-1: the cost line it is, by the company's name for it. */
  readonly line?: string;
}

/** An entry that names the record and is no cost of what it makes. */
export interface FinishOther {
  readonly entry: number;
  readonly currency: string;
  readonly scale: number;
  readonly amount: string;
}

/** Those entries; without the right to read journals, only that there is one. */
export type FinishOthers = readonly FinishOther[] | 'withheld';

/** What a record's page says of the goods it makes. */
export type FinishStanding =
  | { readonly status: 'withheld' }
  | {
      readonly status: 'available';
      readonly planned: string;
      readonly finished: string;
      /** Cost that stands on the record and is in no finished goods. */
      readonly held: readonly Omit<FinishOther, 'entry'>[];
      readonly other: FinishOthers;
      /** MADE-COST-1: by the company's choice of its cost lines. */
      readonly waits?: readonly (Omit<FinishOther, 'entry'> & {
        readonly on: string;
      })[];
      readonly told?: CostTold;
      readonly currency?: string;
      readonly scale?: number;
      /** Why its cost cannot be told, as the ledger names it. */
      readonly problem?: string;
    };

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
  /** For how many the cost so far was: as the person says, or `remaining`. */
  readonly usedFor: string;
  /** Items of the record's own list that were taken less than it needs. */
  readonly short: number;
  readonly other: FinishOthers;
  readonly date: string;
  readonly accounts: readonly FinishAccount[];
  /** MADE-COST-1: absent while the company has chosen no cost lines. */
  readonly told?: CostTold;
  /** NUMBERS-MANY-1: the cents each line takes, in the order of its numbers. */
  readonly parts: readonly FinishPart[];
}

/** One line of a finish, by its ID, and its cents. */
export interface FinishPart {
  readonly id: string;
  readonly amount: string;
}

/** Most lines one finish holds: each is one number, or one lot. */
export const MAXIMUM_FINISH_LINES = 200;

export interface FinishUndoPlan {
  readonly act: 'undo';
  readonly digest: string;
  readonly quantity: string;
  /** The cost each received line gives back; none when they took none. */
  readonly additions: readonly {
    readonly addition: string;
    readonly movement: string;
    readonly amount: string;
  }[];
  /** The entry these goods went in with, when they are all of it. */
  readonly whole: string | null;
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
  return `${plan.currency ?? ''} ${minorText(BigInt(minor), plan.scale ?? 0)}`.trim();
}

/** MADE-COST-1: what the ledger tells of the cost lines beside the amount. */
export interface CostTold {
  readonly lines: readonly {
    readonly label: string;
    readonly kind?: string;
    readonly came: string;
    readonly took: string;
    readonly waits: string;
    /** What goods took and it no longer comes to: named, never booked. */
    readonly over: string;
  }[];
  /** Lines of the design this company does not use. */
  readonly off: readonly { readonly label: string; readonly kind: string }[];
  /** In seconds; absent where the type counts none. */
  readonly hours: {
    readonly seconds: number;
    readonly missing: number;
    readonly otherCurrency: number;
    readonly currencies: readonly string[];
    readonly otherCompany: number;
    /** COST-RATE-1: a press from before rates were kept put some of them in. */
    readonly unkept?: true;
    /** Left out of an amount an hour: their day has an older choice in another currency. */
    readonly older: readonly {
      readonly label: string;
      readonly day: string;
      readonly currency: string;
      readonly seconds: number;
    }[];
    readonly running: number;
  } | null;
  /** Dated after the day, so in no figure. */
  readonly later: readonly {
    readonly day: string;
    readonly currency: string;
    /** Of its own currency, which need not be that of the record. */
    readonly scale: number;
    readonly amount: string;
  }[];
}
const inHours = (seconds: number) => (seconds / 3600).toFixed(2);
type OfPlan = {
  readonly currency: string | null;
  readonly scale: number | null;
};
const tooMuch = ({ lines }: CostTold, plan: OfPlan): string[] => [
  ...lines
    .filter(({ over }) => over !== '0')
    .map(
      ({ label, over }) =>
        `Goods that are finished carry ${finishMoney(over, plan)} more of ${label} than it comes to now. That stays in them; to take it out, take them out of stock again and finish once more.`,
    ),
];
const leftOut = ({ hours }: CostTold): string[] => [
  ...(hours && hours.otherCurrency > 0
    ? [
        `${inHours(hours.otherCurrency)} hours have a cost rate in ${hours.currencies.join(', ')} and are left out.`,
      ]
    : []),
  ...[
    ...Map.groupBy(hours?.older ?? [], (one) =>
      JSON.stringify([one.label, one.currency]),
    ).values(),
  ].map(
    (days) =>
      `“${days[0]!.label}” leaves out ${days.map(({ day, seconds }) => `${inHours(seconds)} hours of ${day}`).join(', ')}: an older amount in ${days[0]!.currency} counts for ${days.length === 1 ? 'that day' : 'those days'}.`,
  ),
  ...(hours && hours.otherCompany > 0
    ? [
        `${inHours(hours.otherCompany)} hours belong to another company and are left out.`,
      ]
    : []),
  ...(hours?.unkept
    ? [
        'Hours were put in the books here before their rates were kept with them: they count at the rates of now, and a difference is booked.',
      ]
    : []),
  ...(hours && hours.running > 0
    ? [
        `${hours.running === 1 ? 'One clock still runs' : `${String(hours.running)} clocks still run`} on this record; what they count comes later.`,
      ]
    : []),
];
/** Of all that is told those by which a person might decide otherwise: goods carry too
 * much, or something of these very hours is not in the figure. What the company itself
 * keeps out, and what is dated later, is told and holds nobody up. */
export const costWarnings = (told: CostTold, plan: OfPlan): string[] => [
  ...tooMuch(told, plan),
  ...leftOut(told),
];
/** Everything that is in the figure of a line, and all that is left out. */
export function costTold(told: CostTold, plan: OfPlan): string[] {
  const { lines, off, hours, later } = told;
  const money = (minor: string) => finishMoney(minor, plan);
  return [
    ...lines
      .filter(({ came }) => came !== '0')
      .map(
        ({ label, kind, came }) =>
          `${label}: ${money(came)}${kind === 'hours' && hours ? ` for ${inHours(hours.seconds)} hours` : ''} in all.`,
      ),
    ...tooMuch(told, plan),
    ...off.map(({ label }) => `No ${label.toLowerCase()} is in this figure.`),
    ...leftOut(told),
    ...later.map(
      ({ day, currency, scale, amount }) =>
        `${finishMoney(amount, { currency, scale })} of ${day} is not in this figure.`,
    ),
  ];
}

/** Where hours of own staff would stand while a company has chosen nothing. */
export const FINISH_HOURS =
  'Hours of your own staff are not in this cost: they are not in the books.';

/** What names the record and stays where it is, entry by entry. */
export const finishOther = (other: FinishOthers): string =>
  other === 'withheld'
    ? 'Something else is booked on this record and is not counted; somebody who may read journals sees what. It stays where it is booked.'
    : `Not counted: ${other
        .map((o) => `${finishMoney(o.amount, o)} (entry ${String(o.entry)})`)
        .join(
          ', ',
        )}. It is no part taken for these goods and no supplier bill, or it is goods this record itself made, sold or used on it. It stays where it is booked.`;

/** "96.90 each", or "2 at 33.34 and 1 at 33.33" from the largest on. */
function finishEach(plan: FinishPlan, lots: boolean): string {
  if (plan.parts.length < 2) return '';
  const money = (minor: string) => finishMoney(minor, plan);
  const alike = Map.groupBy(plan.parts, (part) => part.amount);
  if (lots) return ' The lines below say what each lot takes of it.';
  if (alike.size === 1) return ` That is ${money(plan.parts[0]!.amount)} each.`;
  return ` That is ${[...alike].map(([minor, parts]) => `${String(parts.length)} at ${money(minor)}`).join(' and ')}.`;
}

/** What a person reads before finished goods go into stock. */
export function finishSentence(
  plan: FinishPlan,
  words: {
    readonly item: string;
    readonly place: string;
    readonly record: string;
    /** The lines are lots, or quantities of their own: not one piece each. */
    readonly lots?: boolean;
  },
): string {
  const money = (minor: string) => finishMoney(minor, plan);
  const last = plan.quantity === plan.usedFor;
  const several = plan.remaining !== plan.quantity;
  return [
    `${plan.quantity} ${words.item} into ${words.place} at ${money(plan.amount)}.${finishEach(plan, words.lots === true)}`,
    `${words.record} holds ${money(plan.held)} of cost.`,
    ...(!several
      ? []
      : last
        ? [
            `You say this cost was for these ${plan.quantity} only, so they take all of it; ${plan.remaining} were still to finish.`,
          ]
        : [
            `This cost counts for ${plan.usedFor} of the ${plan.remaining} still to finish, and these are ${plan.quantity} of them; ${money(plan.left)} stays on ${words.record}.`,
          ]),
    ...(!several && plan.planned !== plan.quantity
      ? [
          `These are the last ${plan.quantity} of ${plan.planned}, so they take all that is left.`,
        ]
      : []),
    ...(plan.short > 0
      ? [
          `${plan.short === 1 ? '1 item' : `${String(plan.short)} items`} of its list ${plan.short === 1 ? 'was' : 'were'} taken less than the list needs${several ? ': if the parts so far were not for all that are still to finish, say for how many on this document' : ''}.`,
        ]
      : []),
    ...(plan.other.length ? [finishOther(plan.other)] : []),
    `Debit inventory ${money(plan.amount)}; credit ${plan.accounts.map((a) => `${a.label} (${a.code}) ${money(a.share)}${a.for === undefined ? '' : ` of ${a.for}`}${a.line === undefined ? '' : ` for ${a.line}`}`).join(', ')}, on ${words.record}.`,
    ...(plan.told ? costTold(plan.told, plan) : [FINISH_HOURS]),
  ].join(' ');
}

/** What a record's page says of the goods it makes, a sentence each. */
export function finishStandingWords(
  standing: FinishStanding,
): readonly string[] {
  if (standing.status !== 'available')
    return ['What its finished goods cost is not shown to you.'];
  const { planned, finished, held, other } = standing;
  const all = planned === finished;
  const said = (rows: typeof held) =>
    rows.map((h) => finishMoney(h.amount.replace('-', ''), h)).join(' and ');
  const amounts = said(held.filter((h) => !h.amount.startsWith('-')));
  // Parts put back after goods they went into: that cost stays in the goods.
  const over = said(held.filter((h) => h.amount.startsWith('-')));
  return [
    `${finished} of ${planned} finished and in stock.`,
    ...(amounts
      ? [
          all
            ? `${amounts} did not go into the finished goods: it came in after the last of them. It stays in cost of sales and expense on this record. A cost from a supplier bill can be put on what is still in stock with “Add cost to stock” on that bill.`
            : `${amounts} of cost stands on this record and is in no finished goods yet.`,
        ]
      : over
        ? []
        : ['No cost stands on this record beside the finished goods.']),
    ...(over
      ? [
          `${over} of parts came back into stock after goods they were counted in were finished. The finished goods keep that cost, and cost of sales on this record is lower by it. To take it out of the goods, take them out of stock again and finish once more.`,
        ]
      : []),
    ...(other.length ? [finishOther(other)] : []),
    ...(standing.waits ?? []).map(
      (one) => `${finishMoney(one.amount, one)} of it waits on ${one.on}.`,
    ),
    ...(standing.problem
      ? [
          stockFinishSentence(standing.problem) ??
            'Its cost cannot be told now.',
        ]
      : standing.told
        ? [
            ...costTold(standing.told, {
              currency: standing.currency ?? null,
              scale: standing.scale ?? null,
            }),
            ...(standing.told.hours && standing.told.hours.missing > 0
              ? [
                  `${inHours(standing.told.hours.missing)} hours have no cost rate of work, so this cannot be finished yet.`,
                ]
              : []),
          ]
        : [FINISH_HOURS]),
  ];
}

/** What a person reads before finished goods are taken out again. */
export function finishUndoSentence(
  plan: FinishUndoPlan,
  record: string,
): string {
  if (!plan.additions.length)
    return `${plan.quantity} taken out of stock again. They carried no cost, so there is no journal entry.`;
  const money = (minor: string) => finishMoney(minor, plan);
  return `${plan.quantity} taken out of stock again, with the ${money(plan.amount)} ${plan.whole === null ? 'they took of it' : 'they went in at'}. Credit inventory ${money(plan.amount)}; debit ${plan.accounts.map((a) => `${a.label} (${a.code}) ${money(a.share)}`).join(', ')}, on ${record} again. ${plan.whole === null ? 'The other goods of that finish stay in stock with their own cost.' : 'The exact mirror of the finish.'}`;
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
    'All lines of finished goods are of the one item their record makes, in its own unit. Take the other lines off.',
  tooManyLines: `Put at most ${String(MAXIMUM_FINISH_LINES)} lines into stock at once. Take some off and finish them on another document.`,
  noShare:
    'The cost of these goods is too small to be shared out to every line. Put fewer lines into stock at once.',
  partsWait:
    'Parts were taken for this record, and their cost is not in the books yet. Release the waiting postings first, then finish.',
  partsUnnamed:
    'Parts were taken for this record without recording their cost on it, so what these goods cost would be too low. Let the lines record part costs, put those parts back and take them again, then finish.',
  nothingNew: 'There is nothing new to put on its account.',
  cancels:
    'There is nothing to post here: the changes of its costs cancel each other on the same accounts. A finish still asks for each cost to be right. Press “Take waiting cost back” for all of it, then put the cost so far on its account again.',
  stillWaits:
    'Some of its cost waits on an account while it is being made. Take that back on its page first.',
  nothingWaits: 'Nothing of this record waits, so nothing can go back.',
  amountInvalid: 'Type an amount above zero, for example 40.00.',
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
  costRight:
    'This needs two rights: to put goods into stock on this document, and to add a cost of a supplier bill to stock. You do not hold both here. Ask the person who gives rights, or let somebody who has both do it.',
  sourceGone:
    'Putting finished goods into stock, and taking them out again, shows what goods cost, and that is not shown to you. It is shown to who may read every record type that brought goods in at a cost. If one was taken out when a change was rolled back, that is who could read it before. Let somebody who sees costs do this, or let somebody who may change the application activate that change again. Nothing was changed.',
  movedSince:
    'Goods of this item were moved to another place after these were finished, for example out on hire, and are not back. Bring them back first: nothing says which of them these are.',
  costAdded:
    'A cost of a supplier bill was added to these goods after they were finished, and it would stay behind on other goods. Take that cost out of stock on its bill first, then take these goods out.',
  undoMoment:
    'Something else happened to this item at or after the moment you give. Date it now, then confirm again.',
  costInStock:
    'This cost is already in stock: goods made on the record it names took it. Take those goods out of stock again first (undo the finish), then do this, then finish again. If they are gone already, enter what the supplier gives back as a credit note without naming that record.',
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
    case 'usedFor': {
      const [least = '', most = ''] = detail.split(' ');
      return `Say that the cost so far was for at least ${least} and at most ${most}: at least what you finish now, at most what is still to finish. Leave it empty for all of them.`;
    }
    case 'waitsMore': {
      const [minor = '0', currency = '', scale = '0'] = detail.split(' ');
      return `${finishMoney(minor, { currency, scale: Number(scale) })} more waits here than this record still has of cost. Give it back first: put the cost so far on its account once more, and that much goes back.`;
    }
    case 'onlyWaits': {
      const [minor = '0', currency = '', scale = '0'] = detail.split(' ');
      return `Only ${finishMoney(minor, { currency, scale: Number(scale) })} waits here.`;
    }
    case 'beforePress':
      return `The cost of this record was put aside or finished on ${detail}. Name that day or a later one.`;
    case 'afterToday':
      return `Today is ${detail}. Name that day or an earlier one.`;
    case 'hoursWithoutRate':
      return `${inHours(Number(detail))} hours have no cost rate of work. Add one, or leave hours out of the cost.`;
    case 'noAccount':
      return `No account is named for “${detail}” in this company. Name it under “How cost is gathered”.`;
    case 'waitingAccount':
      return `“${detail === 'parts' ? 'Parts and bills' : detail}” can wait only on an account in use of the kind Other current asset.`;
    case 'wayValue':
      return `Say how much “${detail === 'parts' ? 'Parts and bills' : detail}” is, with at most four decimals, and its currency where it is an amount.`;
    case 'belowZero':
      return `“${detail}” is below zero on this record, and a cost cannot be. Correct it first.`;
    case 'chosenFrom':
      return `Something else is chosen from ${detail}. Name that day or a later one.`;
    case 'currencies':
      return `The cost of this record stands in more than one currency (${detail}), so it cannot be put on one item.`;
    case 'beforeCost':
      return `A cost of this record is dated ${detail}. Date the finish ${detail} or later.`;
    case 'undoWhole':
      return `Take all ${detail} of this finish out again, not a part of them.`;
    case 'undoWholeLine':
      return `Take all ${detail ? `${detail} ` : ''}of a line out again, not a part of them.`;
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
