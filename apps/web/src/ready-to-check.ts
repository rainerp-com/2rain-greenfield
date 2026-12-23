import type {
  PreparedBillsPage,
  PreparedCharge,
  PreparedDraft,
} from '../../../packages/postgres-provider/src/prepared-bills.js';
import { centsAmount } from '../../../packages/canonical-model/src/billing-running-charge.js';
import { reading } from '../../../packages/canonical-model/src/billing-refusals.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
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
/** The most one review issues together. */
export const MOST_TOGETHER = 25;

export interface PreparedBillsGateway {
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
      .filter((charge) => charge.byRun)
      .map((charge) =>
        Date.parse(charge.to) <= Date.parse(charge.draftedAt)
          ? `Its period ended on ${day(charge.to)}.`
          : charge.earnedThrough !== null &&
              Date.parse(charge.earnedThrough) < Date.parse(charge.to) - DAY
            ? `The price of its whole period was reached on ${day(charge.draftedAt)}.`
            : `Its period began on ${day(charge.from)} and is billed at its start.`,
      ),
  );
  return [...said].join(' ');
}
const DAY = 86_400_000;

/** Who made it, for a person who opens it: the system, for which rule and in
 * whose name. */
export function madeByWords(draft: PreparedDraft): string {
  const rules = [
    ...new Set(draft.charges.filter((c) => c.byRun).map((c) => c.rule)),
  ];
  const others = draft.charges.some((charge) => !charge.byRun);
  return `Prepared by the system on ${reading(draft.zone)(draft.draftedAt)} for ${rules.length === 1 ? 'price rule' : 'price rules'} ${rules.map((rule) => `“${rule}”`).join(' and ')}, in the name of ${draft.holder ?? 'a person without a staff name'}.${others ? ' A person added charges to it.' : ''}`;
}

/** Why it cannot be ticked yet, or null: the books take a charge only once its
 * time is earned. */
export function notYet(draft: PreparedDraft, today: string): string | null {
  const last = draft.charges
    .flatMap((charge) => charge.earnedThrough ?? [])
    .sort()
    .at(-1);
  return last !== undefined && last > today
    ? `It can be issued from ${last} on, when its period has been earned.`
    : null;
}
