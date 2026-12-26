import type {
  DuePage,
  DueRecord,
  PreparedBillsPage,
  PreparedCharge,
  PreparedDraft,
} from '../../../packages/postgres-provider/src/prepared-bills.js';
import { centsAmount } from '../../../packages/canonical-model/src/billing-running-charge.js';
import { reading } from '../../../packages/canonical-model/src/billing-refusals.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../../packages/runtime/src/request-runtime-view.js';
import { moneyText } from './list-declaration.js';

/**
 * REPEAT-BILL-1, "Ready to check": beside the list of an invoice type whose
 * drafts a price rule prepares, every draft the daily run made and nobody has
 * issued. A person ticks some, reads the figures of all of them on one page and
 * confirms once; each is then its own Issue, with its own review and its own yes.
 * This file only picks and words; the pages are in surface-runtime.ts.
 */
export const READY_TO_CHECK = 'check';
export const TICK = 'check_';
export const YES = 'issue_';
/** How long one press of "Prepare what is due" goes on before it says how far
 * it came; a second press goes on from there. */
export const PREPARE_MS = 15_000;
/** The most one review issues together. */
export const MOST_TOGETHER = 25;

/** Of one record the oldest period goes first, and nothing overtakes it. */
export const WAITS =
  'An earlier period of the same record was not issued, so this one waits for it.';

export interface PreparedBillsGateway {
  due(
    view: RequestRuntimeView,
    generate: string,
    company: string,
    after: string | null,
  ): Promise<DuePage>;
  input(
    view: RequestRuntimeView,
    generate: string,
    company: string,
    due: DueRecord,
  ): Promise<
    | { readonly input: ImmutableJsonValue }
    | { readonly nothing: string }
    // A person has something to do there that no charge does.
    | { readonly refused: string }
  >;
  pressed<T>(
    generate: () => Promise<T>,
  ): Promise<{ readonly done: T } | { readonly refused: string }>;
  customerType(
    view: RequestRuntimeView,
    relationId: string,
  ): Promise<string | undefined>;
  generatesFor(view: RequestRuntimeView, entityId: string): readonly string[];
  read(
    view: RequestRuntimeView,
    generate: string,
    company: string,
    page: number,
  ): Promise<PreparedBillsPage | null>;
}

/** The amounts of some charges, one sum for each currency, in cents. */
export function totalsOf(
  charges: readonly { readonly currency: string; readonly cents: string }[],
): readonly (readonly [currency: string, cents: bigint])[] {
  const totals = new Map<string, bigint>();
  for (const { currency, cents } of charges)
    totals.set(currency, (totals.get(currency) ?? 0n) + BigInt(cents));
  return [...totals].sort(([a], [b]) => (a < b ? -1 : 1));
}
export const moneyWords = (currency: string, cents: bigint) =>
  `${currency} ${moneyText(centsAmount(cents))}`;
export const totalWords = (
  charges: readonly { readonly currency: string; readonly cents: string }[],
) =>
  totalsOf(charges)
    .map(([currency, cents]) => moneyWords(currency, cents))
    .join(' and ');

/** "1 Jan to 1 Feb", the days as the price rule counts them. */
export function periodWords(charge: PreparedCharge, zone: string): string {
  const day = reading(zone);
  return `${day(charge.from)} to ${day(charge.to)}`;
}

/** Why it stands here now: from what is stored, never worked out again. */
export function whyNow(draft: PreparedDraft): string {
  const day = reading(draft.zone);
  const said = new Set(
    draft.charges
      .filter((charge) => charge.prepared)
      .map(({ from, to, earnedThrough, draftedAt, billed }) =>
        // Earned well before its period ends: the price of all of it was reached.
        earnedThrough !== null &&
        Date.parse(earnedThrough) < Date.parse(to) - 2 * DAY
          ? `The price of its whole period was reached on ${day(`${earnedThrough}T12:00:00Z`)}.`
          : Date.parse(to) <= Date.parse(draftedAt)
            ? `Its period ended on ${day(to)}.`
            : billed === 'start'
              ? `Its period began on ${day(from)} and is billed at its start.`
              : // CLOSED-WORDS-1: what the price rule says, never guessed.
                billed === 'end'
                ? `Its period ends on ${day(to)} and is billed at its end.`
                : `Its period is ${day(from)} to ${day(to)}.`,
      ),
  );
  return [...said].join(' ');
}
const DAY = 86_400_000;

/** Who made it, for a person who opens it: the system, for which rule and in
 * whose name. */
export function madeByWords(draft: PreparedDraft): string {
  const rules = [
    ...new Set(draft.charges.filter((c) => c.prepared).map((c) => c.rule)),
  ];
  const on = reading(draft.zone)(draft.draftedAt);
  const which = `${rules.length === 1 ? 'price rule' : 'price rules'} ${rules.map((rule) => `“${rule}”`).join(' and ')}`;
  const who = draft.person ?? 'a person without a staff name';
  return (
    (draft.byRun
      ? `Prepared by the system on ${on} for ${which}, in the name of ${who}.`
      : `Prepared by the system on ${on} for ${which}, when ${who} pressed “Prepare what is due”.`) +
    (draft.charges.some((charge) => !charge.prepared)
      ? ' A person added charges to it.'
      : '')
  );
}

/** What a person must know before they tick it: it changed, or its record did. */
export const changedWords = (
  draft: Pick<PreparedDraft, 'changed' | 'stale' | 'chargedAgain'>,
): readonly string[] => [
  ...(draft.chargedAgain ? [draft.chargedAgain] : []),
  ...(draft.changed
    ? [
        'A person changed it since: the review shows its figures as they are now, and nothing more is prepared for its record until it is issued.',
      ]
    : []),
  ...(draft.stale
    ? [
        'What it bills changed since it was made, so it cannot be issued as it is. “Prepare what is due” makes it again when it is still owed; if nothing is owed any more, remove the draft.',
      ]
    : []),
];

/** How a press of "Prepare what is due" ended, in one line. */
export function preparedWords(prepared: number, refused: number): string {
  const records = (n: number) =>
    `${String(n)} ${n === 1 ? 'record' : 'records'}`;
  const left = `${records(refused)} could not be prepared, and why stands below.`;
  return prepared
    ? `Drafts were prepared for ${records(prepared)}. Check them below.${refused ? ` ${left}` : ''}`
    : refused
      ? `Nothing was prepared. ${left}`
      : 'Nothing was due that is not billed already.';
}

/** Why it cannot be ticked yet, or null: the books take a charge only once its
 * time is earned. */
export function notYet(draft: PreparedDraft, today: string): string | null {
  const last = draft.charges
    .flatMap((charge) => charge.earnedThrough ?? [])
    .sort()
    .at(-1);
  return last !== undefined && last > today
    ? `The books take it only once its period has been earned: it can be issued from ${last} on, dated that day or later.`
    : null;
}
