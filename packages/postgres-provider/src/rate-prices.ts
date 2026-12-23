import type { Pool } from 'pg';
import {
  BillingListAssignmentSchema,
  BillingRateTableSchema,
  type AuthoredBillingPlan,
  type BillingRateTable,
} from '../../canonical-model/src/billing.js';
import {
  billingPricingPlan,
  normalizeBillingPlan,
} from '../../canonical-model/src/billing-normalization.js';
import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import { runtimeBillingRoles } from '../../canonical-model/src/billing-role-sources.js';
import { resolveTypedEntry } from '../../canonical-model/src/date-time-field.js';
import {
  dayIn,
  lastDayIn,
  priceWords,
  slotsInOrder,
  slotUnit,
  slotWords,
} from '../../customization/src/rate-price-words.js';
import {
  selectTable,
  type ListAssignment,
} from '../../canonical-model/src/billing-selection.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { billingPlansIn, billingRoleBindingsIn } from './billing-quote.js';
import { checkedRateTable, ratePlanDigest } from './billing-terms.js';
import { readEngineRoles } from './engine-role-reader.js';
import { priceReachWords } from '../../customization/src/pricing-window-words.js';
import { rateSetNotes } from './rate-set-notes.js';
import { withTrustedRequestRead } from './request-context.js';

/**
 * RENTAL-FORMS-1: the price form's server half. It names the rate plans a
 * record page can price, reads their published prices under the database's
 * own check of the reader's grants (`billing_quote_terms`), and writes and
 * reads the one proposal text the terms operation already publishes. It
 * holds no authority: the price is published by the plan's own Publish
 * action, under its own permission and confirmation, from the exact record
 * revision that stores the proposal.
 */
export interface RatePriceSlot {
  readonly id: string;
  /** What the amount is, such as "per day (CAD)". */
  readonly label: string;
}
export interface RatePriceRow {
  /** The day it applies from, in the plan's zone. */
  readonly from: string;
  /** Each amount in words, such as "CAD 45.00 per day". */
  readonly prices: readonly string[];
  /** RATE-CARD-1: of a stored proposal with several time prices, a warning
   * for one that is never used and an example. */
  readonly notes?: readonly string[];
}
/** PRICE-FORMS-2: whom a proposal is for. The three ranks are ADR-0083's. */
export type RatePriceScope =
  | { readonly kind: 'base' }
  | { readonly kind: 'own'; readonly customerId: string }
  | { readonly kind: 'list'; readonly list: string }
  | {
      readonly kind: 'assign';
      readonly customerId: string;
      readonly list: string;
      readonly priority: number;
    };
/** What a stored proposal for a customer or a list would publish. */
export interface ScopedRatePrice {
  readonly customerId: string | null;
  readonly list: string | null;
  readonly from: string;
  readonly until: string | null;
  /** Empty when a list is given to a customer: that sets no amount. */
  readonly prices: readonly string[];
  readonly notes?: readonly string[];
}
/** The prices that can apply to one record's customer, and the reason. */
export interface CustomerRatePrices {
  readonly customerId: string;
  /** Null when the person may not read the customer's name. */
  readonly customerName: string | null;
  readonly rows: readonly {
    readonly whom: string;
    readonly from: string;
    readonly until: string | null;
    readonly prices: string;
  }[];
  readonly lists: readonly string[];
  /** The priority that puts the next list given before the earlier ones. */
  readonly nextPriority: number;
  /** One sentence for a period that starts now, and what follows it. */
  readonly now: string;
  /** Whether this very proposal is published already (a second press). */
  published(proposalText: string): boolean;
  /**
   * Were the proposal published: the same sentence on its first day and what
   * applies after it, and the last day it is really used (null for no end).
   */
  after(proposalText: string): {
    readonly words: string;
    readonly lastDay: string | null;
  };
}
export interface RatePricePlan {
  readonly planId: string;
  readonly publishOperationId: string;
  readonly overrideOperationId: string;
  readonly assignmentOperationId: string;
  readonly termsFieldId: string;
  readonly zone: string;
  readonly slots: readonly RatePriceSlot[];
  /** RATE-START-1: when a new price reaches time that is already charged;
   * null for a rule that charges no time. */
  readonly reaches: string | null;
}

const plansOf = (view: RequestRuntimeView, termsQueryId: string) =>
  billingPlansIn(view.projections.surface.payload).flatMap((plan) => {
    const b = plan.bindings;
    return b?.termsQueryId === termsQueryId && b.agreedInterval
      ? [{ plan, b, zone: b.agreedInterval.zone }]
      : [];
  });

const notesOf = (
  plan: AuthoredBillingPlan,
  table: Pick<BillingRateTable, 'values'>,
) => {
  const notes = rateSetNotes(plan, table.values);
  return notes.length ? { notes } : {};
};

type PublishedTable = BillingRateTable & { publishedAt: string };
const LATEST = Number.MAX_SAFE_INTEGER;

/** A list's name as it is stored: one spelling, so "gold" is "GOLD". */
const listName = (typed: string) =>
  typed.normalize('NFKC').trim().replace(/\s+/gu, ' ').toUpperCase();

interface PriceTerms {
  readonly plan: AuthoredBillingPlan;
  readonly zone: string;
  readonly customerId: string;
  readonly tables: readonly PublishedTable[];
  readonly assignments: readonly ListAssignment[];
  /** A list given here for the first time: its prices cannot be read yet. */
  readonly unread?: Pick<
    ListAssignment,
    'listId' | 'effectiveFrom' | 'effectiveEnd'
  >;
}
type Chosen = ReturnType<typeof selectTable>;

/** Whether a row is in force at an instant by its own days alone. */
const covers = (
  row: { effectiveFrom: string; effectiveEnd?: string | undefined },
  at: number,
) =>
  Date.parse(row.effectiveFrom) <= at &&
  (!row.effectiveEnd || Date.parse(row.effectiveEnd) > at);
const latestFirst = <T extends { effectiveFrom: string; publishedAt: string }>(
  rows: readonly T[],
) =>
  [...rows].sort(
    (x, y) =>
      Date.parse(y.effectiveFrom) - Date.parse(x.effectiveFrom) ||
      Date.parse(y.publishedAt) - Date.parse(x.publishedAt),
  );
const sameSelector = (table: PublishedTable) => {
  const key = canonicalize(table.selector);
  return (other: PublishedTable) => canonicalize(other.selector) === key;
};

/**
 * Which price applies at one instant, and why. The billing engine's own
 * selection decides; this only words its answer.
 */
function chosenAt(terms: PriceTerms, at: number) {
  const { plan, customerId, tables, assignments } = terms;
  let best: Chosen;
  try {
    best = selectTable(tables, customerId, assignments, at, LATEST);
  } catch (error) {
    return {
      best: null,
      words:
        (error as Error).message === 'Ambiguous rate table selection'
          ? 'has two prices of equal standing, so nothing can be charged until a new one follows them'
          : 'has no price, so nothing can be charged',
    };
  }
  const { selector } = best.table;
  return {
    best,
    words: `is charged ${priceWords(plan, best.table).join(', ')}, because ${
      selector.kind === 'customer'
        ? 'a price of their own comes before any price list and before the price for everyone'
        : selector.kind === 'priceList'
          ? `they have no price of their own and price list ${selector.listId} is the last list given to them that has a price`
          : 'they have no price of their own and no price list with a price, so the price for everyone applies'
    }`,
  };
}
const whyWords = (terms: PriceTerms, at: number) =>
  `For a period that starts on ${dayIn(new Date(at).toISOString(), terms.zone)}, this customer ${chosenAt(terms, at).words}.`;

/** At most this many later changes are told; then only that there are more. */
const CHANGES_TOLD = 3;

/**
 * What applies after `from`: each later day on which another price takes over,
 * by the same selection. An entry that ends never brings back an older one of
 * its kind (the engine's rule), so that is said where it happens.
 */
function changesAfter(
  terms: PriceTerms,
  from: number,
  who = 'this customer',
): string {
  const { plan, zone, tables, assignments, unread } = terms;
  const days = [
    ...new Set(
      [...tables, ...assignments, ...(unread ? [unread] : [])].flatMap(
        ({ effectiveFrom, effectiveEnd }) => [
          Date.parse(effectiveFrom),
          ...(effectiveEnd ? [Date.parse(effectiveEnd)] : []),
        ],
      ),
    ),
  ]
    .filter((at) => at > from)
    .sort((x, y) => x - y);
  const answer = (at: number) => {
    const { best, words } = chosenAt(terms, at);
    // A price of the customer's own comes before any list, read or not.
    const open =
      unread && covers(unread, at) && best?.table.selector.kind !== 'customer';
    return {
      best,
      words: open
        ? `is charged the price on price list ${unread.listId} if it has one for this rule; if not, this customer ${words}`
        : words,
    };
  };
  const told: string[] = [];
  let before = answer(from);
  for (const at of days) {
    const now = answer(at);
    if (now.words === before.words) continue;
    const day = dayIn(new Date(at).toISOString(), zone);
    if (told.length === CHANGES_TOLD) {
      told.push(`It changes again from ${day}.`);
      break;
    }
    told.push(
      `For a period that starts on or after ${day}, ${who} ${now.words}.${before.best ? notRevived(plan, before.best, tables, assignments, at) : ''}`,
    );
    before = now;
  }
  return told.join(' ');
}

/** The older price or list that the one ending at `at` does not bring back. */
function notRevived(
  plan: AuthoredBillingPlan,
  ended: Chosen,
  tables: readonly PublishedTable[],
  assignments: readonly ListAssignment[],
  at: number,
): string {
  const endsHere = (row: { effectiveEnd?: string | undefined } | null) =>
    !!row?.effectiveEnd && Date.parse(row.effectiveEnd) === at;
  /** The next older entry still open, unless a new one starts on this day. */
  const older = <T extends { effectiveFrom: string; publishedAt: string }>(
    rows: readonly T[],
  ) => {
    const [next] = latestFirst(rows.filter((row) => covers(row, at)));
    return next && Date.parse(next.effectiveFrom) < at ? next : undefined;
  };
  const price = endsHere(ended.table)
    ? older(tables.filter(sameSelector(ended.table)))
    : undefined;
  const list = endsHere(ended.assignment)
    ? older(assignments.filter((a) => a.listId === ended.assignment!.listId))
    : undefined;
  return `${price ? ` The earlier ${priceWords(plan, price).join(', ')} does not come back.` : ''}${list ? ` Having been given price list ${list.listId} earlier does not bring it back.` : ''}`;
}

/**
 * The last day an entry is used: its own, or the day before a later entry of
 * the same series takes over, which no ending undoes. Null for no end.
 */
function lastDayUsed<
  T extends {
    effectiveFrom: string;
    effectiveEnd?: string | undefined;
    publishedAt: string;
  },
>(row: T, series: readonly T[], zone: string): string | null {
  const from = Date.parse(row.effectiveFrom);
  const later = series.filter(
    (other) =>
      Date.parse(other.effectiveFrom) > from ||
      (Date.parse(other.effectiveFrom) === from &&
        Date.parse(other.publishedAt) > Date.parse(row.publishedAt)),
  );
  const takeover = Math.min(...later.map((o) => Date.parse(o.effectiveFrom)));
  const end = row.effectiveEnd ? Date.parse(row.effectiveEnd) : Infinity;
  if (takeover === from) return 'None, replaced from its first day';
  if (takeover < end)
    return `${lastDayIn(new Date(takeover).toISOString(), zone)}, then replaced`;
  return row.effectiveEnd ? lastDayIn(row.effectiveEnd, zone) : null;
}

/** The instant a typed calendar day begins, or the sentence to show. */
function dayStart(day: string, zone: string, next = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(day))
    return { refusal: 'Choose the day the price applies from.' };
  let civil = day;
  if (next) {
    const at = Date.parse(`${day}T00:00:00.000Z`);
    if (Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== day)
      return { refusal: 'Choose a last day that exists.' };
    civil = new Date(at + 86_400_000).toISOString().slice(0, 10);
  }
  const at = resolveTypedEntry(`${civil}T00:00`, zone);
  return at.status === 'resolved'
    ? { instant: at.instant }
    : { refusal: at.message };
}

export function ratePrices(pool: Pool) {
  return {
    /** The plans whose prices are published on this record page. */
    plans(
      view: RequestRuntimeView,
      termsQueryId: string,
    ): readonly RatePricePlan[] {
      return plansOf(view, termsQueryId).map(({ plan, b, zone }) => ({
        planId: plan.id,
        publishOperationId: b.publishOperationId,
        overrideOperationId: b.overrideOperationId,
        assignmentOperationId: b.assignmentOperationId,
        termsFieldId: b.termsFieldId,
        zone,
        reaches: priceReachWords(
          plan.pricingWindow ?? 'month',
          plan.components.some((c) => c.kind === 'time'),
        ),
        slots: slotsInOrder(plan).map((slot) => ({
          id: slot.id,
          label: `${slotWords(plan, slot)} (${slotUnit(slot)})`,
        })),
      }));
    },

    /**
     * The prices published for everyone, the one that applies latest first;
     * null when the reader may not read this plan's prices.
     */
    async published(
      view: RequestRuntimeView,
      termsQueryId: string,
      planId: string,
      company: string,
    ): Promise<readonly RatePriceRow[] | null> {
      const found = plansOf(view, termsQueryId).find(
        ({ plan }) => plan.id === planId,
      );
      if (!found) return null;
      const rows = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{ tables: unknown[] }>(
              'SELECT tables FROM platform.billing_quote_terms($1,$2,$3,$4)',
              [
                view.release.releaseId,
                company,
                canonicalize(
                  billingPricingPlan(normalizeBillingPlan(found.plan)),
                ),
                '',
              ],
            )
          ).rows[0]?.tables ?? [],
      );
      return rows
        .flatMap((row) => {
          const { publishedAt, ...body } = row as Record<string, unknown>;
          const table = BillingRateTableSchema.parse(body);
          return table.selector.kind === 'base'
            ? [{ table, publishedAt: String(publishedAt) }]
            : [];
        })
        .sort(
          (a, b) =>
            Date.parse(b.table.effectiveFrom) -
              Date.parse(a.table.effectiveFrom) ||
            Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
        )
        .map(({ table }) => ({
          from: dayIn(table.effectiveFrom, found.zone),
          prices: priceWords(found.plan, table),
        }));
    },

    /** The proposal text for these typed amounts, or the sentence to show. */
    propose(
      view: RequestRuntimeView,
      termsQueryId: string,
      planId: string,
      amounts: Readonly<Record<string, string>>,
      from: string,
      version: string,
      scope: RatePriceScope = { kind: 'base' },
      /** The last day it applies; blank for no end. */
      until = '',
    ): { readonly text: string } | { readonly refusal: string } {
      const found = plansOf(view, termsQueryId).find(
        ({ plan }) => plan.id === planId,
      );
      if (!found) return { refusal: 'Choose a listed price rule.' };
      const { plan, zone } = found;
      const list = 'list' in scope ? listName(scope.list) : '';
      if (
        'list' in scope &&
        !/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,79}$/u.test(list)
      )
        return {
          refusal:
            'Name the price list with letters, digits, spaces, dots or dashes.',
        };
      for (const slot of scope.kind === 'assign' ? [] : slotsInOrder(plan)) {
        const value = amounts[slot.id] ?? '';
        const places =
          slot.kind === 'money' ? Math.min(slot.scale, 2) : slot.scale;
        if (!/^(?:0|[1-9]\d{0,14})(?:\.\d+)?$/u.test(value))
          return {
            refusal: `Enter the price ${slotWords(plan, slot)} as a number, such as 45.00.`,
          };
        if ((value.split('.')[1]?.length ?? 0) > places)
          return {
            refusal: `Enter the price ${slotWords(plan, slot)} with at most ${String(places)} decimal places.${places < slot.scale ? ` This form takes no more, although this price rule could hold ${String(slot.scale)}.` : ''}`,
          };
      }
      const at = dayStart(from, zone);
      if (at.refusal !== undefined) return { refusal: at.refusal };
      const end = until === '' ? null : dayStart(until, zone, true);
      if (end?.refusal !== undefined) return { refusal: end.refusal };
      if (end && end.instant <= at.instant)
        return { refusal: 'The last day is before the first day.' };
      const span = {
        effectiveFrom: at.instant,
        ...(end && { effectiveEnd: end.instant }),
      };
      try {
        if (scope.kind === 'assign')
          return {
            text: canonicalize(
              BillingListAssignmentSchema.parse({
                schemaVersion: 'northstar.billing-list-assignment/v1',
                customerId: scope.customerId,
                listId: list,
                revision: version,
                priority: scope.priority,
                ...span,
              }),
            ),
          };
        const table = checkedRateTable(plan, {
          schemaVersion: 'northstar.billing-rate-table/v1',
          version,
          planDigest: ratePlanDigest(plan),
          currency: plan.currency,
          ...span,
          selector:
            scope.kind === 'base'
              ? { kind: 'base' }
              : scope.kind === 'own'
                ? { kind: 'customer', customerId: scope.customerId }
                : { kind: 'priceList', listId: list },
          values: Object.fromEntries(
            plan.slots.map((slot) => [slot.id, amounts[slot.id]!]),
          ),
        });
        return { text: canonicalize(table) };
      } catch (error) {
        return {
          refusal: `This price cannot be published: ${(error as Error).message}.`,
        };
      }
    },

    /** What a stored proposal would publish, read back from its text. */
    stored(
      view: RequestRuntimeView,
      termsQueryId: string,
      planId: string,
      text: unknown,
    ): RatePriceRow | null {
      const found = plansOf(view, termsQueryId).find(
        ({ plan }) => plan.id === planId,
      );
      if (!found || typeof text !== 'string') return null;
      try {
        const table = checkedRateTable(found.plan, JSON.parse(text));
        return table.selector.kind === 'base'
          ? {
              from: dayIn(table.effectiveFrom, found.zone),
              prices: priceWords(found.plan, table),
              ...notesOf(found.plan, table),
            }
          : null;
      } catch {
        return null;
      }
    },

    /** What a stored proposal for a customer or a list would publish. */
    storedScoped(
      view: RequestRuntimeView,
      termsQueryId: string,
      planId: string,
      kind: 'own' | 'list' | 'assign',
      text: unknown,
    ): ScopedRatePrice | null {
      const found = plansOf(view, termsQueryId).find(
        ({ plan }) => plan.id === planId,
      );
      if (!found || typeof text !== 'string') return null;
      const { plan, zone } = found;
      const span = (row: {
        effectiveFrom: string;
        effectiveEnd?: string | undefined;
      }) => ({
        from: dayIn(row.effectiveFrom, zone),
        until: row.effectiveEnd ? lastDayIn(row.effectiveEnd, zone) : null,
      });
      try {
        const stored: unknown = JSON.parse(text);
        if (kind === 'assign') {
          const given = BillingListAssignmentSchema.parse(stored);
          return {
            customerId: given.customerId,
            list: given.listId,
            ...span(given),
            prices: [],
          };
        }
        const table = checkedRateTable(plan, stored);
        const { selector } = table;
        if (selector.kind !== (kind === 'own' ? 'customer' : 'priceList'))
          return null;
        return {
          customerId: selector.kind === 'customer' ? selector.customerId : null,
          list: selector.kind === 'priceList' ? selector.listId : null,
          ...span(table),
          prices: priceWords(plan, table),
          ...notesOf(plan, table),
        };
      } catch {
        return null;
      }
    },

    /**
     * The prices that can apply to one record's customer: the customer is the
     * one the rule itself bills, read as the quote reads it, and the prices
     * are the ones the quote reads for that customer. Null when the person
     * may not read them, or the record names no customer yet.
     */
    async forCustomer(
      view: RequestRuntimeView,
      gateway: SemanticQueryGateway,
      termsQueryId: string,
      planId: string,
      recordId: string,
      company: string,
    ): Promise<CustomerRatePrices | null> {
      const found = plansOf(view, termsQueryId).find(
        ({ plan }) => plan.id === planId,
      );
      if (!found) return null;
      const { plan, b, zone } = found;
      const source = runtimeBillingRoles(
        plan,
        billingRoleBindingsIn(view.projections.surface.payload),
      )?.customer;
      if (!source) return null;
      const read = await readEngineRoles(
        gateway,
        view,
        { queryId: b.evidenceQueryId, recordId, company },
        { customer: source },
      );
      const customerId = read.values.customer?.value;
      if (typeof customerId !== 'string' || !customerId) return null;
      const row = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{ tables: unknown[]; assignments: unknown[] }>(
              'SELECT tables,assignments FROM platform.billing_quote_terms($1,$2,$3,$4)',
              [
                view.release.releaseId,
                company,
                canonicalize(billingPricingPlan(normalizeBillingPlan(plan))),
                customerId,
              ],
            )
          ).rows[0],
      );
      const split = (value: unknown) => {
        const { publishedAt, ...body } = value as Record<string, unknown>;
        return { body, publishedAt: String(publishedAt) };
      };
      const tables = (row?.tables ?? []).map((value): PublishedTable => {
        const { body, publishedAt } = split(value);
        return { ...BillingRateTableSchema.parse(body), publishedAt };
      });
      const given = (row?.assignments ?? []).map((value) => {
        const { body, publishedAt } = split(value);
        return { ...BillingListAssignmentSchema.parse(body), publishedAt };
      });
      const terms = (
        moreTables: readonly PublishedTable[] = [],
        moreGiven: readonly ListAssignment[] = [],
      ): PriceTerms => ({
        plan,
        zone,
        customerId,
        tables: [...tables, ...moreTables],
        assignments: [...given, ...moreGiven],
      });
      const said = (...sentences: readonly string[]) =>
        sentences.filter(Boolean).join(' ');
      const now = Date.now();
      return {
        customerId,
        customerName: await customerName(
          view,
          gateway,
          source.sourceId,
          customerId,
          company,
        ),
        rows: [
          ...latestFirst(
            tables.filter((table) => table.selector.kind !== 'base'),
          ).map((table) => ({
            whom:
              table.selector.kind === 'priceList'
                ? `Price list ${table.selector.listId}`
                : 'This customer',
            from: dayIn(table.effectiveFrom, zone),
            until: lastDayUsed(table, tables.filter(sameSelector(table)), zone),
            prices: priceWords(plan, table).join(', '),
          })),
          ...latestFirst(given).map((list) => ({
            whom: `Price list ${list.listId}`,
            from: dayIn(list.effectiveFrom, zone),
            until: lastDayUsed(
              list,
              given.filter((other) => other.listId === list.listId),
              zone,
            ),
            prices: tables.some(
              ({ selector }) =>
                selector.kind === 'priceList' &&
                selector.listId === list.listId,
            )
              ? 'Given to this customer'
              : 'Given to this customer; the list has no price for this rule yet, so it changes nothing',
          })),
        ],
        lists: [...new Set(given.map((list) => list.listId))],
        nextPriority: Math.max(0, ...given.map((list) => list.priority)) + 1,
        now: said(whyWords(terms(), now), changesAfter(terms(), now)),
        published(proposalText) {
          const { revision, version } = JSON.parse(proposalText) as {
            revision?: string;
            version?: string;
          };
          return (
            tables.some((table) => table.version === version) ||
            given.some((list) => list.revision === revision)
          );
        },
        after(proposalText) {
          const publishedAt = new Date().toISOString();
          const body: unknown = JSON.parse(proposalText);
          const parsed = BillingListAssignmentSchema.safeParse(body);
          if (parsed.success) {
            const list = { ...parsed.data, publishedAt };
            const at = Date.parse(list.effectiveFrom);
            const lastDay = lastDayUsed(
              list,
              given.filter((row) => row.listId === list.listId),
              zone,
            );
            // The database shows a list's prices once the customer has the
            // list, so a list new to them is never said to have none.
            if (given.some((row) => row.listId === list.listId)) {
              const then = terms([], [list]);
              return {
                words: said(whyWords(then, at), changesAfter(then, at)),
                lastDay,
              };
            }
            const then = { ...terms(), unread: list };
            const own =
              chosenAt(then, at).best?.table.selector.kind === 'customer';
            return {
              words: said(
                own
                  ? whyWords(then, at)
                  : `If price list ${list.listId} has a price for this rule, that price then comes before the price for everyone. If it has none, nothing changes until it gets one.`,
                changesAfter(then, at),
              ),
              lastDay,
            };
          }
          const table = { ...checkedRateTable(plan, body), publishedAt };
          const at = Date.parse(table.effectiveFrom);
          const then = terms([table]);
          const { selector } = table;
          const series = tables.filter(sameSelector(table));
          // A list's price concerns whoever holds the list, which this
          // customer may not, or may not feel behind a price of their own.
          const holders =
            selector.kind === 'priceList'
              ? said(
                  changesAfter(
                    {
                      ...then,
                      tables: [
                        ...then.tables.filter(
                          (t) => t.selector.kind === 'base',
                        ),
                        ...series,
                        table,
                      ],
                      assignments: [
                        {
                          listId: selector.listId,
                          priority: 1,
                          revision: table.version,
                          effectiveFrom: table.effectiveFrom,
                          publishedAt,
                        },
                      ],
                    },
                    at,
                    'a customer with only this price list',
                  ),
                )
              : '';
          return {
            words: said(whyWords(then, at), changesAfter(then, at), holders),
            lastDay: lastDayUsed(table, series, zone),
          };
        },
      };
    },
  };
}

/**
 * The customer's name as the record's own page shows it: the reference a
 * page column declares over the same link, read under the person's grants.
 */
async function customerName(
  view: RequestRuntimeView,
  gateway: SemanticQueryGateway,
  sourceId: string,
  customerId: string,
  company: string,
): Promise<string | null> {
  const { surfaces } = view.projections.surface.payload as {
    surfaces?: readonly {
      composition?: {
        fields?: readonly {
          field: string;
          reference?: {
            query: { targetId: string };
            labelField: { targetId: string };
          };
        }[];
      };
    }[];
  };
  const reference = (surfaces ?? [])
    .flatMap((surface) => surface.composition?.fields ?? [])
    .find((column) => column.field === sourceId && column.reference)?.reference;
  const query =
    reference &&
    registeredSemanticQueryFromPinnedView(view, reference.query.targetId);
  if (!reference || !query) return null;
  try {
    const read = await gateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId: customerId,
        ...(query.legalEntityScope && {
          [query.legalEntityScope.operand.parameterId]: company,
        }),
      },
    });
    const name = read.records[0]?.values[reference.labelField.targetId];
    return typeof name === 'string' && name ? name : null;
  } catch {
    return null;
  }
}
