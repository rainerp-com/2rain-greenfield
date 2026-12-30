import { atEndNote } from '../../canonical-model/src/billing-running-charge.js';
import {
  CHARGE,
  CHARGE_PROVIDER,
} from '../../canonical-model/src/charge-figure-source.js';
import { moneyText } from '../../canonical-model/src/money-text.js';
import { registerEngineSourceReader } from './engine-source-reads.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import { setImmediate as nextTurn } from 'node:timers/promises';

import type { Pool } from 'pg';

import {
  billedWithTime,
  billingEvidenceQuery,
  hasBillingPriceReached,
  mayGiveTimeBack,
  MOST_PERIODS,
} from '../../canonical-model/src/billing.js';
import { BillingReviewRefusal } from '../../canonical-model/src/billing-evidence.js';
import { chargeStagesOf } from '../../canonical-model/src/charge-stages.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  goneForDays,
  liveCoverage,
  type BillingCoverage,
  unknownCoveragePlans,
} from '../../canonical-model/src/billing-charge-set.js';
import {
  engagementsWithUse,
  SERVICE_USE_LATEST,
} from '../../canonical-model/src/service-evidence.js';
import { reading } from '../../canonical-model/src/billing-refusals.js';
import {
  calledOffWords,
  centsAmount,
  chargeCalledOffOf,
  chargeSoFarOf,
  type DatesPrice,
  type DatesPriceRequest,
  type ChargeSoFar,
  type ChargesSoFar,
} from '../../canonical-model/src/billing-running-charge.js';
import { canonicalizeAndHash } from '../../canonical-model/src/canonicalize.js';
import { RUNNING_CHARGE_PAGE_LIMIT } from '../../canonical-model/src/surface-list.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  feeWaitsWords,
  nextDueWords,
} from '../../customization/src/rate-price-words.js';
import {
  billedLines,
  billsUse,
  hasNotBegun,
  leftOutWhy,
  lineNames,
  MOST_LINES,
  NOT_HANDED_OVER,
  tooManyLines,
  usedUnits,
} from './billing-members.js';
import { billedWithin } from '../../canonical-model/src/billing-family.js';
import {
  chargeTogether,
  type LeftOutLine,
} from '../../canonical-model/src/billing-together.js';
import {
  bindingRefusal,
  chargeFamily,
  chargeGroup,
  endOfPeriod,
  feeWithTime,
  isChargeStopped,
  stoppedSentence,
  pressedOnList,
  untilNothingIsDue,
  type DraftedPeriod,
  quoteBindings,
  receivableIssue,
  refuseChargedBefore,
  refuseStoppedCharge,
  reviewChargeBinding,
  stagesOf,
  storedCharges,
  type ChargeReviewReads,
  type CoverageRow,
  type StoredCharge,
  type StoredCoverage,
} from './billing-generate.js';
import {
  owedOf,
  type ChargeBalance,
} from '../../canonical-model/src/charge-balance.js';
import {
  CannotTell,
  billedForEarlier,
  chargeBalance,
  correctedUse,
  handMark,
  notBilledAgain,
  standingOf,
  takenBack,
} from './billing-corrected.js';
import {
  creditsByLine,
  type CreditReads,
  type OnClient,
} from './billing-credited.js';
import { letGoOnPage } from './let-go.js';
import { billingPageFacts, type PageFact } from './billing-page-facts.js';
import {
  feesWithTime,
  timeBilled,
  type TimeBilled,
} from './billing-with-time.js';
import {
  askingTheRecordOnly,
  askingWhatItComesTo,
  billingPlannedPrice,
  billingPlansIn,
  readServiceUse,
  upcomingCharge,
  type PlannedDates,
} from './billing-quote.js';
import { pageSetRead, pageWait, readPageRows } from './charge-page.js';
import { storageOf } from './release-payload.js';
import {
  joinOrOpenReadSnapshot,
  ReadSnapshotIntegrityError,
  ReadSnapshotPolicyChangedError,
  ReadSnapshotScopeError,
  withTrustedRequestRead,
} from './request-context.js';

export { payloadOf, storageOf } from './release-payload.js';

/**
 * RUNNING-CHARGE-2: what each record on a page has been charged so far. Every
 * row runs the review Generate charges runs (`reviewChargeBinding`), under the
 * viewer's own grants, against the coverage Generate would read; this file
 * works out no amount. It posts, drafts and locks nothing: the page is one
 * read-only snapshot, so the billed part and the unbilled part of a row are
 * of one moment and the same time is never in both.
 * (A failed database read drops the snapshot; later rows then read a newer one,
 * each still of one moment.)
 *
 * Who sees it: a person who may read every price rule's quote AND the invoice
 * its charges are drafted onto, with its lines. Anyone else gets `withheld`.
 */
const CONCURRENCY = 4;
/** The most unbilled periods one row is followed through, over all its rules,
 * so one record left unbilled for years cannot hold up the page; past it the
 * row says so. */
const PERIODS = MOST_PERIODS;
/** What a page works out: every row's first few periods, then, one row at a
 * time in the page's order, this many more together. A row that finds none
 * left says so: the part worked out by then is never shown. It is no less
 * than one row's own limit, so the record's page never sends anyone on. */
const PERIODS_OF_EVERY_ROW = 3;
const PERIODS_SHARED = 120;
/** `platform.billing_charges_page` reads at most this many plans. */
const PLANS_OF_ONE_READ = 16;
/** How long a page works out charges before the rows left say so. A year of
 * hours that cost nearly a day takes most of a second for one record. */
const PAGE_MS = 2_000;

/**
 * SEVERAL-UNITS-1: what a record billed with its lines is asked by: its one
 * Generate, in place of the quote of a rule, which would be of one type only.
 * A line by itself is asked by its own rule's quote.
 */
function familyOf(view: RequestRuntimeView, key: string) {
  const plans = billingPlansIn(view.projections.surface.payload).filter(
    (plan) => plan.bindings?.drafts?.generateOperationId === key,
  );
  const operation = plans.some(billedWithin)
    ? parsePinnedOperationCatalog(view.projections.operation.payload).find(
        (o) => o.operationId === key,
      )
    : undefined;
  const readBack =
    operation &&
    registeredSemanticQueryFromPinnedView(view, operation.readBackQueryId);
  return operation && readBack
    ? {
        operation,
        readBack,
        entityId: readBack.sourceEntityId,
        documentEntityId: plans[0]!.bindings!.drafts!.documentEntityId,
      }
    : null;
}

/** The one Generate that drafts the plan this quote belongs to. */
function generateOf(view: RequestRuntimeView, quoteQueryId: string) {
  const plan = billingPlansIn(view.projections.surface.payload).find(
    (p) => p.bindings?.quoteQueryId === quoteQueryId,
  );
  const drafts = plan?.bindings?.drafts;
  const quote = registeredSemanticQueryFromPinnedView(view, quoteQueryId);
  return drafts && quote ? { drafts, quote } : null;
}

/** Every query one price rule's review reads through: its quote, the billed
 * record, a parent it takes values from, and the use it bills by. */
export function ruleReads(
  view: RequestRuntimeView,
  bindings: NonNullable<ReturnType<typeof billingPlansIn>[number]['bindings']>,
): string[] {
  const quote = registeredSemanticQueryFromPinnedView(
    view,
    bindings.quoteQueryId,
  );
  const use = billingEvidenceQuery(bindings.arrearsSource);
  return [
    bindings.quoteQueryId,
    bindings.evidenceQueryId,
    ...(quote && 'readModel' in quote
      ? Object.values(quote.readModel?.queries ?? {})
      : []
    ).flatMap((query) => (query ? [query.targetId] : [])),
    ...(use ? [use.queryId] : []),
  ];
}

const refusedCell = (
  reason: string,
  kind?: 'later' | 'stopped',
  leaves?: 'nothing' | 'credit',
): ChargeSoFar => ({
  status: 'refused',
  reason,
  ...(kind && { kind }),
  ...(leaves && { leaves }),
});

/**
 * MERGE-RECORDS-1: a refusal that is an answer. In a stage no charge is made in
 * nothing more is owed; nor for a unit that was back before the agreed start
 * under a rule that charges from it, except that invoices issued for it have to
 * be credited. With a second price rule the refusal covers that rule's charge
 * too, which may be owed, so nothing is known then; nor when the rule charges
 * something beside its time (`parts`). A limit that this program cannot read
 * stops every charge and says nothing of what is owed.
 */
export function leftOpen(
  error: unknown,
  rules: number,
  charges: readonly Pick<StoredCharge, 'issued' | 'released'>[],
  limitRead = true,
): 'nothing' | 'credit' | undefined {
  if (isChargeStopped(error)) return limitRead ? 'nothing' : undefined;
  // BATCH-260: the engine's own answer that too much was issued.
  if (
    rules === 1 &&
    error instanceof Error &&
    error.message === 'billing.negativeDifference'
  )
    return charges.length && !stillIssued(charges) ? 'nothing' : 'credit';
  if (
    rules > 1 ||
    !(error instanceof BillingReviewRefusal) ||
    !['billing.returnedBeforeStart', 'billing.neverHandedOver'].includes(
      error.code,
    )
  )
    return undefined;
  return stillIssued(charges) ? 'credit' : 'nothing';
}
const stillIssued = (
  charges: readonly Pick<StoredCharge, 'issued' | 'released'>[],
) => charges.some((charge) => charge.issued && !charge.released);
/** What one price rule charges for: its time, and each part beside it. */
export const partsOf = ({
  components,
}: {
  readonly components: readonly { readonly kind: string }[];
}) => {
  // A percentage of the rule's own parts is nothing by itself.
  const own = components.filter(({ kind }) => kind !== 'percentage');
  return own.every(({ kind }) => kind === 'time') ? 1 : own.length + 1;
};

/** A row's reason, in words a person can read; never an internal message. */
export function reasonOf(error: unknown, rule: string | null): string {
  const stopped = stoppedSentence(error);
  if (stopped !== null) return stopped;
  if (
    error instanceof BillingReviewRefusal &&
    error.code === 'billing.coverageUnknown' &&
    error.sentence
  )
    return error.sentence.replace(/^Nothing was drafted\. /u, '');
  if (error instanceof TooManyPeriodsError || error instanceof CannotTell)
    return error.message;
  const why = bindingRefusal(error);
  if (why === null) return 'The charge could not be worked out.';
  const sentence = `${why.charAt(0).toUpperCase()}${why.slice(1).replace(/\.$/u, '')}.`;
  return rule === null ? sentence : `Price rule “${rule}”: ${sentence}`;
}

/** Since when a drafted period is due, and why, in words. */
function dueSince({ due, reviewed }: DraftedPeriod): string | null {
  if (reviewed.evidence.owed !== undefined)
    return (
      due?.quote.timeWindows
        ?.flatMap((w) => (w.reached ? [w.reached.since] : []))
        .sort()
        .at(-1) ?? reviewed.evidence.asOf
    );
  if (due?.cycle) return due.cycle.end;
  const opened =
    due && 'advance' in due ? due.advance.map((cycle) => cycle.start) : [];
  return opened.sort()[0] ?? null;
}
/** CANCELLED-CHARGES-1: nothing of a cancelled record is waited for. */
const calledOffNow = (r: {
  readonly reviewed: Pick<DraftedPeriod['reviewed'], 'evidence'>;
}) => r.reviewed.evidence.calledOff?.at(-1)?.end === null;
/** FEE-AT-28-1: a fee that is not billed yet, and goes with its time. */
const feeWaits = (r: {
  readonly reviewed: Pick<DraftedPeriod['reviewed'], 'evidence'>;
  readonly plan: Parameters<typeof billedWithTime>[0];
  readonly drafting: readonly unknown[];
  readonly coverage: BillingCoverage;
}) =>
  billedWithTime(r.plan) &&
  !calledOffNow(r) &&
  !r.drafting.length &&
  r.coverage.lines.every((line) => line.released);

function whyDue(period: DraftedPeriod): string[] {
  const { due, plan, reviewed, set, reasons } = period;
  if (!set.lines.length) return [];
  const day = reading(plan.bindings!.agreedInterval!.zone);
  const ended =
    due?.cycle && reviewed.evidence.owed === undefined
      ? [`${day(due.cycle.start)} to ${day(due.cycle.end)} has ended.`]
      : [];
  return [...ended, ...reasons.values()];
}

const overBilledOn = (
  r: {
    readonly overBilled: string | undefined;
    readonly creditedBeside: string | undefined;
  },
  onRecord: boolean,
) => {
  const words = [r.overBilled, onRecord ? r.creditedBeside : undefined]
    .filter((said) => said !== undefined)
    .join(' ');
  return words ? { overBilled: words } : {};
};

class TooManyPeriodsError extends Error {}
/** The page's own bound was used up, not the record's. */
class LaterError extends TooManyPeriodsError {}
const TOO_LONG_TOGETHER =
  'The records on this page take too long to work out together. Open this record to see its charge.';

/** The bounded work of one page: `row()` counts one row's periods. */
function pageWork(now: () => number) {
  const until = now() + PAGE_MS;
  // The time began before the page's own reads: the first row is always
  // worked out, so that asking again always gets further.
  let first: object | null = null;
  let shared = PERIODS_SHARED;
  let turn: Promise<void> = Promise.resolve();
  return {
    row() {
      let periods = 0;
      let release: (() => void) | undefined;
      const self = {};
      return {
        /** Before a row's charges are worked out: other people's requests are
         * served first, and past the page's time it is not begun. */
        async admit() {
          await nextTurn();
          const late = now() > until;
          first ??= self;
          if (late && first !== self) throw new LaterError(TOO_LONG_TOGETHER);
        },
        async onePeriod() {
          periods += 1;
          if (periods > PERIODS)
            throw new TooManyPeriodsError(
              `More than ${String(PERIODS)} billing periods are not billed yet. Generate charges first.`,
            );
          if (periods > PERIODS_OF_EVERY_ROW) {
            if (!release) {
              const before = turn;
              turn = new Promise((resolve) => {
                release = resolve;
              });
              await pageWait(before);
            }
            if (shared === 0)
              throw new LaterError(
                'The records on this page have too many billing periods not billed yet to work out together. Open this record to see its charge.',
              );
            shared -= 1;
          }
          // Other people's requests are served between two periods.
          await nextTurn();
        },
        /** The same without the page's own bound: a line of a record whose
         * whole sum is asked. Past its first few, its record takes its turn. */
        async ownPeriod(turn: RecordTurn) {
          periods += 1;
          if (periods > PERIODS)
            throw new TooManyPeriodsError(
              `More than ${String(PERIODS)} billing periods are not billed yet. Generate charges first.`,
            );
          if (periods > PERIODS_OF_EVERY_ROW) await turn.itsTurn();
          await turn.admit();
        },
        /** Lets the next row take its turn; called however the row ended. */
        done: () => release?.(),
      };
    },
  };
}

/**
 * CHARGE-SPEED-1: the records of a page whose lines are worked out together.
 * Past the page's time a record that has more to work out says so; the first one
 * is always worked out. One with many periods is followed through before the
 * next one is, so that those there is time for are whole.
 */
interface RecordTurn {
  readonly admit: () => Promise<void>;
  readonly itsTurn: () => Promise<void>;
  readonly done: () => void;
}
function recordTurns(late: () => boolean) {
  let last: Promise<void> = Promise.resolve();
  return (first: boolean): RecordTurn => {
    let turn: Promise<void> | undefined;
    let release: (() => void) | undefined;
    return {
      async admit() {
        await nextTurn();
        if (!first && late()) throw new LaterError(TOO_LONG_TOGETHER);
      },
      itsTurn() {
        if (!turn) {
          turn = last;
          last = new Promise((resolve) => {
            release = resolve;
          });
        }
        return pageWait(turn);
      },
      done: () => release?.(),
    };
  };
}

/** Every read an amount rests on must be the viewer's own to make: asked here,
 * before any is made, so a page never records a denial per row. */
export async function maySeeReads(
  queryGateway: SemanticQueryGateway,
  view: RequestRuntimeView,
  queries: readonly string[],
  documentTypes: readonly string[],
  company: string,
): Promise<boolean> {
  const eligible = async (queryId: string) =>
    (await queryGateway.previewEligibility(view, queryId, company)) ===
    'eligible';
  for (const query of queries) if (!(await eligible(query))) return false;
  // READ-RIGHT-1: the query that reads the type. Any other it has (its
  // bookings) says nothing about who may see its amounts.
  for (const entityId of documentTypes) {
    const read = pinnedRecordReadQuery(view, entityId);
    if (!read?.legalEntityScope || !(await eligible(read.queryId)))
      return false;
  }
  return true;
}

export function chargesSoFar(
  pool: Pool,
  queryGateway: SemanticQueryGateway,
  /** A clock that only goes forward. */
  now: () => number = () => performance.now(),
) {
  const maySee = maySeeReads.bind(null, queryGateway);

  /** HIRE-CORRECT-1: what each rule is owed for the booking that stands, once
   * its use is what is asked about, for one who may read the invoices. */
  async function balancesOf(
    view: RequestRuntimeView,
    company: string,
    billed: { readonly entityId: string; readonly recordId: string },
    rules: readonly {
      readonly planId: string;
      /** What a line made by hand names (`handMark`). */
      readonly id: string;
      /** What it asks about changes nothing of what this rule bills. */
      readonly unchanged: boolean;
      readonly givesBack: boolean;
      /** What its price was worked out with: the balance leaves out the same
       * lines and counts the same credits (DATES-CREDIT-1). */
      readonly next: Awaited<ReturnType<typeof billingPlannedPrice>>;
      /** The other bookings whose every hand-over was taken back. */
      readonly earlier: readonly string[];
      readonly documentEntityId: string | undefined;
      readonly currency: string;
      readonly goesOn: boolean;
      readonly exchanged: boolean;
      readonly price: Parameters<typeof chargeBalance>[3];
    }[],
  ): Promise<
    Pick<Extract<DatesPrice, { status: 'price' }>, 'balances' | 'earlier'>
  > {
    const storage = await storageOf(pool, view);
    const reads: CreditReads = {
      storage,
      operations: (
        view.projections.operation.payload as { operations: unknown }
      ).operations,
      scope: {
        tenantId: view.tenantId,
        environmentId: view.environmentId,
        company,
      },
    };
    const balances: ChargeBalance[] = [];
    const said: string[] = [];
    for (const { id, unchanged, givesBack, earlier, ...rule } of rules) {
      const { planId, documentEntityId: entity, next } = rule;
      const { issued: lines, stored, since, again } = next;
      if (!entity || !(lines.length || (earlier.length && stored.length)))
        continue;
      const issue = receivableIssue(view, entity);
      if (
        !(await maySee(view, [], [entity, issue.item.lines!.entityId], company))
      )
        return { balances: 'withheld' };
      const mark = handMark(id, planId);
      const onClient: OnClient = (run) =>
        withTrustedRequestRead(
          pool,
          trustedContextForRequestRuntimeView(view),
          run,
        );
      const standing = await standingOf(
        onClient,
        reads,
        issue,
        lines,
        [mark],
        [...new Set(stored.map((line) => line.counterpartyId))],
        billed,
      );
      const credits = await creditsByLine(
        onClient,
        reads,
        {
          invoiceEntityId: issue.item.entityId,
          ...billed,
          givesBack,
          again,
        },
        lines,
      );
      const letGo = await letGoOnPage(
        onClient,
        lines.map((line) => line.lineId),
      );
      const before = await billedForEarlier(
        onClient,
        reads,
        issue,
        billed,
        { id: planId, currency: rule.currency },
        stored,
        { earlier, since },
      );
      if (before) said.push(before.words);
      if (!standing.invoices.length) continue;
      const balance = await chargeBalance(
        {
          currency: rule.currency,
          goesOn: rule.goesOn,
          exchanged: rule.exchanged,
          givesBack,
          mark,
        },
        standing,
        notBilledAgain(lines, credits, letGo),
        rule.price,
      );
      // Time paid ahead and not used yet is no matter of the dates.
      const matters =
        balance.unknown !== undefined || owedOf(balance).byHand < 0n;
      if (!unchanged || (matters && !givesBack)) balances.push(balance);
    }
    return { balances, ...(said.length > 0 && { earlier: said }) };
  }

  async function readPage(
    view: RequestRuntimeView,
    input: {
      readonly quoteQueryId: string;
      readonly records: readonly {
        readonly recordId: string;
        readonly revision: number;
      }[];
      readonly company: string | null;
      /** "Ready to bill": also since when, why, and what holds it back. */
      readonly due?: boolean;
      /** What is not billed, also in a stage that is never billed. */
      readonly anyStage?: boolean;
      /** MERGE-RECORDS-1: these records are finished. A refusal also says what
       * it leaves open, where that is known. */
      readonly finished?: boolean;
      /** SEVERAL-UNITS-1: these are lines of one record whose whole sum is
       * asked: every one of them is worked out, and one that holds up nobody is
       * told of here instead of being refused. */
      readonly together?: (left: LeftOutLine) => void;
      /** The turn of that record among those of its page. */
      readonly turn?: RecordTurn;
      /** PRICE-KIND-1: also what the time until now comes to under this rule,
       * as if a price agreed on the one record asked were published. */
      readonly comesTo?: { readonly planId: string; readonly price?: object };
      /** FEE-AT-28-1: what is billed of the lines of the one record asked, and
       * where a line says what is billed of its time. */
      readonly ofLines?: readonly TimeBilled[];
      readonly tellTime?: (time: readonly TimeBilled[]) => void;
    },
  ): Promise<ChargesSoFar> {
    const { company, records } = input;
    const found = generateOf(view, input.quoteQueryId);
    if (!found) throw new Error('A charge so far reads a drafting price rule');
    const revisions = new Map(records.map((r) => [r.recordId, r.revision]));
    if (
      records.length > RUNNING_CHARGE_PAGE_LIMIT ||
      revisions.size !== records.length
    )
      throw new Error(
        `A page of charges is at most ${String(RUNNING_CHARGE_PAGE_LIMIT)} distinct records`,
      );
    // Each quote and each invoice is one company's: a page of several shows
    // no figure rather than one company's.
    if (company === null) return { status: 'withheld' };
    const plans = billingPlansIn(view.projections.surface.payload);
    const issued = receivableIssue(view, found.drafts.documentEntityId);
    const reads = plans.flatMap((p) =>
      p.bindings?.drafts?.generateOperationId ===
      found.drafts.generateOperationId
        ? ruleReads(view, p.bindings)
        : [],
    );
    if (!(await maySee(view, [...new Set(reads)], [], company)))
      return { status: 'withheld' };
    // Whoever may read the prices but not the invoices gets no figure, only
    // that too much is billed, where a rule could leave that unsaid.
    const unseen = !(await maySee(
      view,
      [],
      [found.drafts.documentEntityId, issued.item.lines!.entityId],
      company,
    ));
    // An ordinary list has no place to say it, so nothing is worked out there.
    if (
      unseen &&
      ((!input.due && records.length > 1) ||
        !plans.some(
          (p) =>
            p.bindings?.drafts?.generateOperationId ===
              found.drafts.generateOperationId && hasBillingPriceReached(p),
        ))
    )
      return { status: 'withheld' };
    if (!records.length) return { status: 'read', cells: {} };
    const storage = await storageOf(pool, view);
    const { group, entity } = chargeGroup(
      plans,
      storage,
      found.drafts.generateOperationId,
      input.quoteQueryId,
      found.quote.sourceEntityId,
    );
    const context = trustedContextForRequestRuntimeView(view);
    const onClient: OnClient = (run) =>
      withTrustedRequestRead(pool, context, run);
    /** The page's stored charges under some plans. */
    const chargesUnder = async (planIds: readonly string[]) => {
      const found = await pageSetRead(
        `charges:${company}:${entity.entityId}:${JSON.stringify(planIds)}`,
        [...revisions.keys()],
        async (asked) => {
          const { rows } = await onClient((client) =>
            client.query<
              CoverageRow & {
                record: string;
                plan: string;
                state: StoredCoverage;
              }
            >('SELECT * FROM platform.billing_charges_page($1,$2,$3,$4)', [
              company,
              entity.entityId,
              [...asked],
              planIds,
            ]),
          );
          const byRecord = new Map<string, typeof rows>();
          for (const row of rows)
            byRecord.set(row.record, [
              ...(byRecord.get(row.record) ?? []),
              row,
            ]);
          return byRecord;
        },
      );
      return [...found.values()].flat();
    };
    const drafted = group.map(({ plan }) => plan);
    const { precondition } =
      parsePinnedOperationCatalog(view.projections.operation.payload).find(
        (o) => o.operationId === found.drafts.generateOperationId,
      ) ?? {};
    const covered = await chargesUnder(drafted.map((plan) => plan.id));
    // BILLING-FOLLOWUPS-1: also the charges of plans no longer drafted.
    const others = unknownCoveragePlans(
      covered.flatMap((row) => row.state.livePlans),
      new Set(drafted.map((plan) => plan.id)),
    );
    for (let k = 0; k < others.length; k += PLANS_OF_ONE_READ)
      covered.push(
        ...(await chargesUnder(others.slice(k, k + PLANS_OF_ONE_READ))),
      );
    const coverageOf = new Map(
      covered.map((row) => [`${row.record} ${row.plan}`, row]),
    );
    const storedOf = new Map<string, StoredCharge[]>();
    for (const row of covered)
      storedOf.set(row.record, [
        ...(storedOf.get(row.record) ?? []),
        ...storedCharges(row.state, row.plan),
      ]);
    const facts =
      input.due && !unseen
        ? await pageSetRead<PageFact>(
            `page-facts:${company}:${entity.entityId}:${issued.item.entityId}:${group[0]!.b.agreedInterval!.zone}`,
            [...revisions.keys()],
            (asked) =>
              onClient((client) =>
                billingPageFacts(
                  client,
                  view,
                  storage,
                  issued,
                  {
                    tenantId: view.tenantId,
                    environmentId: view.environmentId,
                  },
                  {
                    company,
                    entityId: entity.entityId,
                    records: asked,
                    zone: group[0]!.b.agreedInterval!.zone,
                  },
                ),
              ),
          )
        : null;
    const withoutLetGo = async (charges: readonly StoredCharge[]) => {
      const letGo = await letGoOnPage(
        onClient,
        charges.flatMap((line) =>
          line.issued && !line.released ? [line.lineId] : [],
        ),
      );
      return charges.map((line) =>
        letGo.has(line.lineId) ? { ...line, released: true } : line,
      );
    };
    const work = pageWork(now);
    const readRow = async (
      recordId: string,
      anyStage = input.anyStage,
    ): Promise<ChargeSoFar> => {
      let rule: string | null = null;
      const row = work.row();
      const charges = storedOf.get(recordId) ?? [];
      const reads: ChargeReviewReads = {
        pool,
        queryGateway,
        view,
        storage,
        issued,
        entity,
        company,
        recordId,
        expectedRevision: revisions.get(recordId)!,
        tenantScope: {
          tenantId: view.tenantId,
          environmentId: view.environmentId,
        },
        days: charges.some((charge) => goneForDays(charge, drafted)),
        precondition,
        invoicesSeen: !unseen,
        ...(records.length === 1 &&
          !input.due &&
          !input.finished && { saysRhythm: true as const }),
        ...(anyStage && { anyStage: true }),
        // One record by itself is always worked out, and so are its lines.
        ...(input.turn
          ? { admit: input.turn.admit }
          : records.length > 1 && !input.together && { admit: row.admit }),
        onClient,
      };
      try {
        // Every rule's first review comes before any row takes its turn: the
        // terms are read once for the page, when all its rows have asked.
        const firsts = [];
        await refuseChargedBefore(reads, charges, drafted);
        for (const binding of quoteBindings(view, group, recordId, company)) {
          rule = group.length > 1 ? binding.plan.id : null;
          const held = coverageOf.get(`${recordId} ${binding.plan.id}`);
          if (!held) throw new Error('A record has no coverage read');
          const review = await reviewChargeBinding(
            {
              ...reads,
              precondition: stagesOf(binding.plan, precondition),
            },
            binding,
            held,
            held.state,
          );
          firsts.push(review);
        }
        const followed = [];
        for (const review of firsts) {
          rule = group.length > 1 ? review.plan.id : null;
          followed.push({
            charge: review,
            // FEE-AT-28-1: a fee that goes with its time is asked after it.
            ...(billedWithTime(review.plan)
              ? { periods: [], next: undefined }
              : await untilNothingIsDue(
                  review,
                  input.turn
                    ? row.ownPeriod.bind(row, input.turn)
                    : row.onePeriod,
                  input.due,
                )),
          });
        }
        const time = timeBilled(
          followed.map(({ charge, periods, next }) => ({
            charge: { ...charge, next },
            periods,
          })),
          endOfPeriod,
        );
        input.tellTime?.(time);
        const timeAtEnd = group.every(
          ({ plan }) => plan.schedule.kind === 'onServiceEnd',
        );
        const reviews = [];
        for (const one of followed) {
          rule = group.length > 1 ? one.charge.plan.id : null;
          const { charge, periods } = billedWithTime(one.charge.plan)
            ? await feeWithTime(one.charge, [...(input.ofLines ?? []), ...time])
            : one;
          reviews.push({
            ...charge,
            next: one.next,
            periods,
            drafting: periods.flatMap((period) => period.set.lines),
            reasons: periods.flatMap((period) => [...period.reasons.values()]),
          });
        }
        const first = reviews[0]!;
        if (
          reviews.some(
            (r) =>
              r.customerId !== first.customerId ||
              r.current.revision !== first.current.revision,
          )
        )
          throw new Error('billing.sourceChanged');
        // The same answer Generate gives, over every period it would draft.
        rule = null;
        await refuseChargedBefore(reads, charges, drafted, {
          reviews: reviews.map((r) => ({
            plan: r.plan,
            quantity: r.quantity,
            presses: r.presses,
            runs: r.runs,
            lines: r.drafting,
            withdraw: r.set.status === 'draft' ? r.set.withdraw : [],
          })),
          current: first.current,
        });
        const summed = chargeSoFarOf(
          reviews.map((r) => ({
            live: liveCoverage(r.coverage, r.current).live,
            drafting: r.drafting,
            reasons: r.reasons,
            ...((r.rhythm || r.next || feeWaits(r)) && {
              waits: [
                r.rhythm,
                r.next && nextDueWords(r.plan, r.next),
                feeWaits(r) && feeWaitsWords(r.plan.id),
              ]
                .filter(Boolean)
                .join(' '),
            }),
            ...(r.byHand !== undefined && { byHand: r.byHand }),
            creditDrafts: r.creditDrafts,
            ...overBilledOn(
              r,
              // A credit beside down time is said on the record; it is not
              // money that is billed too much, which the lists look for.
              input.due !== true && input.finished !== true,
            ),
            currency: r.plan.currency,
            asOf: r.reviewed.evidence.asOf,
            reviewStatus: r.reviewStatus,
            charged: r.coverage.chargeSets.length > 0,
            waitsForEnd:
              !calledOffNow(r) &&
              r.plan.schedule.kind === 'onServiceEnd' &&
              // FEE-AT-28-1: it waits for the end only as far as its time does.
              (!billedWithTime(r.plan) || timeAtEnd) &&
              !r.due?.cycle &&
              r.coverage.chargeSets.length === 0,
            upcoming: upcomingCharge(r.plan, r.reviewed.evidence, r.next),
          })),
        );
        const calledOff = chargeCalledOffOf(
          reviews.map((r) => ({
            ...r.reviewed.evidence,
            kept: r.due?.quote.keptAhead,
          })),
        );
        const charge =
          calledOff && summed.status === 'charge'
            ? { ...summed, calledOff }
            : summed;
        const fact = facts?.get(recordId);
        if (charge.status === 'charge' && input.comesTo) {
          const of = reviews.find((r) => r.plan.id === input.comesTo!.planId);
          const { soFar } = of?.reviewed ?? {};
          return of && soFar && soFar !== 'asked'
            ? {
                ...charge,
                comesTo: {
                  total: centsAmount(BigInt(soFar.total)),
                  next: centsAmount(BigInt(soFar.unbilled)),
                  billed: centsAmount(
                    liveCoverage(of.coverage, of.current).live.reduce(
                      (sum, line) => sum + BigInt(line.cents),
                      0n,
                    ),
                  ),
                  drafts: charges.some(
                    (line) =>
                      line.planId === of.plan.id &&
                      !line.issued &&
                      !line.released,
                  ),
                },
              }
            : charge;
        }
        if (charge.status !== 'charge' || !fact) return charge;
        const stale = [
          ...new Set(
            firsts.flatMap(({ set, coverage }) =>
              set.status === 'draft'
                ? coverage.lines
                    .filter((line) => set.withdraw.includes(line.lineId))
                    .map((line) => line.documentId)
                : [],
            ),
          ),
        ].sort();
        const chargedAgain = firsts.flatMap((r) => [...r.chargedAgainOn]);
        const toDo = reviews.flatMap((r) =>
          r.toDo
            ? [r.overBilled, r.byHand].filter((said) => said !== undefined)
            : [],
        );
        const billed = reviews
          .flatMap((r) => r.periods)
          .filter((period) => period.set.lines.length);
        return {
          ...charge,
          due: {
            ...fact,
            drafts: fact.drafts.map((draft) => ({
              ...draft,
              entityId: found.drafts.documentEntityId,
            })),
            zone: group[0]!.b.agreedInterval!.zone,
            customerId: first.customerId,
            coverage: canonicalizeAndHash(
              reviews.map((r) => [
                r.plan.id,
                r.plan.version,
                r.coverage.revision,
                r.coverage.lines.filter((line) => line.released).length,
                r.current.cursor,
                // A price agreed on the record since (PRICE-KIND-1), or taken
                // back: a draft made before it is drafted again.
                ...(r.current.agreed === undefined ? [] : [r.current.agreed]),
              ]),
            ).contentHash.slice(0, 16),
            since:
              billed.flatMap((period) => dueSince(period) ?? []).sort()[0] ??
              null,
            why: billed.flatMap(whyDue),
            ...(!billed.length &&
              fact.drafts.length > 0 &&
              firsts.some(
                ({ set }) => set.status === 'draft' && set.withdraw.length,
              ) && { outdated: true as const }),
            ...(stale.length && { stale }),
            ...(toDo.length && { toDo }),
            ...(chargedAgain.length && {
              chargedAgain: Object.fromEntries(chargedAgain),
            }),
          },
        };
      } catch (error) {
        // A page that lost its snapshot has no figure at all.
        if (
          error instanceof ReadSnapshotPolicyChangedError ||
          error instanceof ReadSnapshotIntegrityError ||
          error instanceof ReadSnapshotScopeError
        )
          throw error;
        // MONEY-ASKS-1: what a void let go was charged to nobody.
        const kept = input.together ? await withoutLetGo(charges) : charges;
        const why =
          input.together &&
          leftOutWhy(error, stoppedSentence(error), stillIssued(kept));
        if (why) {
          const sum = (issued: boolean) =>
            kept
              .filter((line) => !line.released && line.issued === issued)
              .reduce((total, line) => total + BigInt(line.cents), 0n);
          input.together!({
            recordId,
            why,
            issued: sum(true),
            drafted: sum(false),
            drafts: [
              ...new Set(
                charges.flatMap((line) =>
                  line.released || line.issued ? [] : [line.documentId],
                ),
              ),
            ],
          });
          return refusedCell(why);
        }
        // BATCH-260: stopped, and nothing more is charged. An invoice that
        // stands may still ask too much (back early, then cancelled): the
        // same question without the stage says whether a credit is owed.
        if (input.finished && isChargeStopped(error) && stillIssued(charges)) {
          row.done();
          const asked = await readRow(recordId, true);
          return asked.status === 'charge'
            ? refusedCell(
                reasonOf(error, rule),
                undefined,
                asked.overBilled ? 'credit' : 'nothing',
              )
            : asked;
        }
        return refusedCell(
          reasonOf(error, rule),
          !input.due && !input.turn
            ? undefined
            : error instanceof LaterError
              ? 'later'
              : isChargeStopped(error)
                ? 'stopped'
                : undefined,
          input.finished
            ? leftOpen(
                error,
                group.reduce((sum, { plan }) => sum + partsOf(plan), 0),
                // MONEY-ASKS-1: what was let go is nobody's to credit.
                await withoutLetGo(charges),
                chargeStagesOf(precondition) !== undefined,
              )
            : undefined,
        );
      } finally {
        row.done();
      }
    };
    const rows = await readPageRows(
      [...revisions.keys()],
      CONCURRENCY,
      readRow,
    );
    if (unseen) {
      const overBilled = [...rows].flatMap(([recordId, cell]) =>
        cell.status === 'charge' && cell.overBilled ? [recordId] : [],
      );
      return {
        status: 'withheld',
        ...(overBilled.length > 0 && { overBilled }),
      };
    }
    return { status: 'read', cells: Object.fromEntries(rows) };
  }

  /**
   * SEVERAL-UNITS-1: what each record comes to with all its lines, as its one
   * Generate would draft them: the sum of the lines' own reviews, with those it
   * leaves out named. It is the whole or it is words: a line that stops the
   * press stops the sum, and past the page's time a record says so.
   */
  async function readTogether(
    view: RequestRuntimeView,
    input: Parameters<typeof readPage>[1],
    family: NonNullable<ReturnType<typeof familyOf>>,
  ): Promise<ChargesSoFar> {
    const { company, records } = input;
    if (
      records.length > RUNNING_CHARGE_PAGE_LIMIT ||
      new Set(records.map((r) => r.recordId)).size !== records.length
    )
      throw new Error(
        `A page of charges is at most ${String(RUNNING_CHARGE_PAGE_LIMIT)} distinct records`,
      );
    if (company === null) return { status: 'withheld' };
    const plans = billingPlansIn(view.projections.surface.payload);
    const generate = family.operation.operationId;
    const storage = await storageOf(pool, view);
    const {
      group,
      lines: tables,
      currency,
      entity,
    } = chargeFamily(
      plans,
      storage,
      generate,
      family.readBack.queryId,
      family.entityId,
    );
    const issued = receivableIssue(view, family.documentEntityId);
    const reads = plans.flatMap((p) =>
      p.bindings?.drafts?.generateOperationId === generate
        ? ruleReads(view, p.bindings)
        : [],
    );
    // Whoever may not see one part of it sees no sum.
    if (
      !(await maySee(
        view,
        [...new Set([...reads, family.readBack.queryId])],
        [family.documentEntityId, issued.item.lines!.entityId],
        company,
      ))
    )
      return { status: 'withheld' };
    if (!records.length) return { status: 'read', cells: {} };
    const context = trustedContextForRequestRuntimeView(view);
    const scope = {
      tenantId: view.tenantId,
      environmentId: view.environmentId,
    };
    const found = await withTrustedRequestRead(
      pool,
      context,
      async (client) => {
        const all = [];
        for (const table of tables)
          all.push({
            table,
            lines: (
              await billedLines(
                client,
                view,
                table,
                { ...scope, company },
                records.map((r) => r.recordId),
              )
            ).filter((line) => !line.archived),
          });
        return all;
      },
    );
    const until = now() + PAGE_MS;
    const late = () => now() > until;
    const turnOf = recordTurns(late);
    const linesOf = new Map<string, number>();
    for (const { lines } of found)
      for (const { record } of lines)
        linesOf.set(record, (linesOf.get(record) ?? 0) + 1);
    /** As many records as one question takes the lines of, or one with more. */
    const groups: (typeof records)[number][][] = [];
    let held = Infinity;
    for (const record of records) {
      const lines = linesOf.get(record.recordId) ?? 0;
      // One with too many lines is refused before anything is asked of them.
      const asks = lines > MOST_LINES ? 0 : lines;
      if (held + asks > RUNNING_CHARGE_PAGE_LIMIT) {
        groups.push([]);
        held = 0;
      }
      groups.at(-1)!.push(record);
      held += asks;
    }
    const cells: Record<string, ChargeSoFar> = {};
    let asking = 0;
    /** The next group asks while the one before it is worked out. */
    const oneAfterTheOther = async () => {
      while (asking < groups.length) {
        const k = asking++;
        const group = groups[k]!;
        await nextTurn();
        if (k > 0 && late()) {
          for (const { recordId } of group)
            cells[recordId] = refusedCell(TOO_LONG_TOGETHER, 'later');
          continue;
        }
        const byId = new Map(group.map((record) => [record.recordId, record]));
        const worked = await readPageRows(
          [...byId.keys()],
          CONCURRENCY,
          async (recordId) => {
            const turn = turnOf(recordId === records[0]!.recordId);
            try {
              return await wholeOf(byId.get(recordId)!, turn);
            } finally {
              turn.done();
            }
          },
        );
        for (const { recordId } of group)
          cells[recordId] = worked.get(recordId)!;
      }
    };
    // Both end before the snapshot does, also when one of them fails.
    const ended = await Promise.allSettled([
      oneAfterTheOther(),
      oneAfterTheOther(),
    ]);
    for (const one of ended) if (one.status === 'rejected') throw one.reason;
    return {
      status: 'read',
      cells: Object.fromEntries(
        records.map(({ recordId }) => [recordId, cells[recordId]!]),
      ),
    };

    async function wholeOf(
      record: (typeof records)[number],
      turn: RecordTurn,
      anyStage = input.anyStage,
    ): Promise<ChargeSoFar> {
      const own = found.flatMap(({ table, lines }) => {
        const of = lines.filter((line) => line.record === record.recordId);
        return of.length ? [{ table, lines: of }] : [];
      });
      if (own.reduce((n, { lines }) => n + lines.length, 0) > MOST_LINES)
        return refusedCell(tooManyLines());
      try {
        await refuseStoppedCharge({
          view,
          storage,
          entity,
          company: company!,
          recordId: record.recordId,
          expectedRevision: record.revision,
          tenantScope: scope,
          precondition: family.operation.precondition,
          ...(anyStage && { anyStage: true }),
          onClient: (run) => withTrustedRequestRead(pool, context, run),
        });
      } catch (error) {
        if (!isChargeStopped(error)) throw error;
        if (!input.finished)
          return refusedCell(
            reasonOf(error, null),
            input.due ? 'stopped' : undefined,
          );
        // As for a record by itself: nothing more is charged, and an invoice
        // that asks too much still has to be credited.
        const asked = await wholeOf(record, turn, true);
        return asked.status === 'charge'
          ? refusedCell(
              reasonOf(error, null),
              undefined,
              asked.overBilled ? 'credit' : 'nothing',
            )
          : asked;
      }
      const billed = own.flatMap(({ lines }) => lines);
      const used = await pageSetRead(
        `used-units:${company!}:${generate}`,
        billed.map((line) => line.recordId),
        async (asked) => {
          const rows = await withTrustedRequestRead(pool, context, (client) =>
            usedUnits(
              client,
              view,
              company!,
              generate,
              asked.map((recordId) => ({ recordId })),
            ),
          );
          const byLine = new Map<string, (typeof rows)[number][]>();
          for (const row of rows)
            byLine.set(row.record, [...(byLine.get(row.record) ?? []), row]);
          return byLine;
        },
      );
      const units = [...used.values()].flat();
      const names = await lineNames(
        view,
        queryGateway,
        company!,
        billed,
        units,
      );
      const parts: {
        readonly name: string | null;
        readonly charge: Extract<ChargeSoFar, { status: 'charge' }>;
      }[] = [];
      const left: LeftOutLine[] = [];
      const time: TimeBilled[] = [];
      const part = async (
        quoteQueryId: string,
        some: readonly {
          readonly recordId: string;
          readonly revision: number;
        }[],
        line: boolean,
      ): Promise<ChargeSoFar | null> => {
        const read = await readPage(view, {
          ...input,
          ...(anyStage && { anyStage: true }),
          quoteQueryId,
          records: some,
          turn,
          together: line
            ? (one) => {
                left.push(one);
              }
            : () => undefined,
          ...(line
            ? { tellTime: (of) => time.push(...of) }
            : { ofLines: time }),
        });
        // Its rights were asked above, so this is a change meanwhile.
        if (read.status !== 'read')
          return refusedCell('The charge could not be worked out.');
        for (const { recordId } of some) {
          const cell = read.cells[recordId];
          const name = line ? names.get(recordId)! : null;
          if (cell?.status === 'charge') parts.push({ name, charge: cell });
          // The page's time was up: that is no answer of this line.
          else if (cell?.kind === 'later')
            return refusedCell(cell.reason, 'later');
          else if (!line || !left.some((one) => one.recordId === recordId))
            return cell
              ? {
                  ...cell,
                  reason: `${name === null ? '' : `${name}: `}${cell.reason}`,
                }
              : refusedCell('The charge could not be worked out.');
        }
        return null;
      };
      const ofRecord = () =>
        group.length
          ? part(group[0]!.b.quoteQueryId, [record], false)
          : Promise.resolve(null);
      // FEE-AT-28-1: a fee of the record is asked after the time of its lines.
      const after = feesWithTime(group);
      if (!after) {
        const stopped = await ofRecord();
        if (stopped) return stopped;
      }
      for (const { table, lines } of own) {
        for (let k = 0; k < lines.length; k += RUNNING_CHARGE_PAGE_LIMIT) {
          const stopped = await part(
            table.group[0]!.b.quoteQueryId,
            lines.slice(k, k + RUNNING_CHARGE_PAGE_LIMIT),
            true,
          );
          if (stopped) return stopped;
        }
        // Once every group was asked: of a line that stops the press the reason
        // is said above, and none is named twice.
        for (const { recordId } of lines)
          if (
            table.group.some(({ plan }) => billsUse(plan)) &&
            !units.some((unit) => unit.record === recordId) &&
            !left.some((one) => one.recordId === recordId)
          )
            left.push({
              recordId,
              why: NOT_HANDED_OVER,
              issued: 0n,
              drafted: 0n,
              drafts: [],
            });
      }
      if (after) {
        const stopped = await ofRecord();
        if (stopped) return stopped;
      }
      return chargeTogether(
        parts,
        left.map((one) => ({ ...one, name: names.get(one.recordId)! })),
        { currency, asOf: new Date().toISOString() },
      );
    }
  }

  /** HIRE-CORRECT-1: the price of one record for each of some dates, over all
   * its price rules together, under the viewer's own grants. */
  async function priceForDates(
    view: RequestRuntimeView,
    input: DatesPriceRequest,
  ): Promise<DatesPrice> {
    const { company, recordId } = input;
    const rules = billingPlansIn(view.projections.surface.payload).flatMap(
      (plan) => {
        const { bindings } = plan;
        const quote =
          bindings &&
          registeredSemanticQueryFromPinnedView(view, bindings.quoteQueryId);
        return bindings?.agreedInterval &&
          quote?.queryType === 'get' &&
          quote.legalEntityScope &&
          quote.sourceEntityId === input.entityId
          ? [
              {
                planId: plan.id,
                givesBack: mayGiveTimeBack(plan),
                bindings,
                quote,
                scope: quote.legalEntityScope,
                byUse:
                  billingEvidenceQuery(bindings.arrearsSource)?.subjectId ===
                  input.slotId,
              },
            ]
          : [];
      },
    );
    if (!rules.length) return { status: 'none' };
    const reads = rules.flatMap(({ bindings }) => ruleReads(view, bindings));
    if (!(await maySee(view, [...new Set(reads)], [], company)))
      return { status: 'withheld' };
    try {
      const amounts: string[] = [];
      let currency: string | undefined;
      const asked = [];
      for (const rule of rules) {
        const { planId, givesBack, bindings, quote, scope, byUse } = rule;
        const args = {
          recordId,
          [scope.operand.parameterId]: company,
        };
        const read = () =>
          queryGateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: quote.queryId,
            arguments: args,
          });
        const request = {
          view,
          definition: quote,
          arguments: args,
          result: await read().catch((error: unknown) => {
            if (!byUse || !hasNotBegun(error)) throw error;
            return askingTheRecordOnly(read);
          }),
          gateway: queryGateway,
        };
        const told = byUse
          ? await correctedUse(
              { view, queryGateway, company, recordId },
              { bindings },
            )
          : null;
        const priceOf = (dates: Omit<PlannedDates, 'since' | 'again'>) =>
          billingPlannedPrice(pool, request, {
            ...dates,
            since: told?.since,
            again: told?.again,
          });
        /** DATES-PRICE-1: the same as its next charge asks it, which is made
         * after the dates that are asked are `saved`. An invoice of another
         * customer stops that charge until it is voided, and then none of its
         * prices is kept, as without this. */
        const nextOf = (dates: Parameters<typeof priceOf>[0], saved: boolean) =>
          priceOf({
            ...dates,
            asCharged: async () => {
              const [row] = request.result.records;
              const source =
                byUse && billingEvidenceQuery(bindings.arrearsSource);
              const at = (cursor: string) =>
                String(BigInt(cursor) + (saved ? 1n : 0n));
              if (!source)
                return {
                  since: undefined,
                  again: undefined,
                  cursor: at(String(row!.revision)),
                };
              const use = await readServiceUse(
                { view, gateway: queryGateway },
                { companyId: company, asOf: SERVICE_USE_LATEST },
                row!,
                source,
              );
              const counts = engagementsWithUse(use.snapshot, source.subjectId)
                .length
                ? told
                : takenBack(told?.earlier ?? [], {
                    bookingId: input.bookingId,
                    neverOut: use,
                  });
              return {
                since: counts?.since,
                again: counts?.again,
                cursor: at(use.snapshot.cursor),
              };
            },
          }).catch((error: unknown) => {
            if (
              error instanceof BillingReviewRefusal &&
              error.code === 'billing.customerChanged'
            )
              return priceOf(dates);
            throw error;
          });
        asked.push({ planId, givesBack, quote, byUse, told, nextOf });
      }
      const next = new Map<
        string,
        Awaited<ReturnType<typeof billingPlannedPrice>>
      >();
      for (const [k, dates] of input.dates.entries()) {
        let cents = 0n;
        for (const { planId, byUse, nextOf } of asked) {
          const price = await nextOf(
            {
              record: dates.record,
              booked: byUse ? dates.booked : null,
              ...(byUse && dates.use !== undefined && { use: dates.use }),
              ...(byUse && dates.moment && { moment: dates.moment }),
            },
            k > 0,
          );
          next.set(planId, price);
          if ((currency ??= price.currency) !== price.currency)
            return {
              status: 'refused',
              reason: 'Its price rules use two currencies.',
            };
          cents += BigInt(price.cents);
        }
        amounts.push(centsAmount(cents));
      }
      const { use, moment, ...last } = input.dates.at(-1)!;
      // DATES-CREDIT-1: what is billed too much, or still owed, is reckoned as
      // the price above is: at the prices of the next charge, and without what
      // was billed for an earlier booking, which is said by itself.
      const billed = input.billed
        ? await balancesOf(
            view,
            company,
            { entityId: input.entityId, recordId },
            asked.map(({ planId, givesBack, quote, byUse, told, nextOf }) => {
              const goesOn =
                byUse &&
                (use === undefined ? (told?.out ?? false) : use?.end === null);
              return {
                planId,
                id: (byUse ? input.bookingId : undefined) ?? recordId,
                // Generate asks the same (`corrected`): a rule that bills
                // by the use is not changed by other agreed dates.
                unchanged:
                  byUse && use === undefined && !moment && !told?.corrected,
                // A hand-over that never was is credited by a person.
                givesBack: givesBack && use !== null,
                next: next.get(planId)!,
                earlier: (told?.earlier ?? []).filter(
                  (booking) => booking !== input.bookingId,
                ),
                documentEntityId: generateOf(view, quote.queryId)?.drafts
                  .documentEntityId,
                currency: currency!,
                goesOn,
                exchanged: byUse && (told?.exchanged ?? false),
                price: () =>
                  goesOn
                    ? nextOf(
                        {
                          record: last.record,
                          booked: byUse ? last.booked : null,
                          ...(byUse && use !== undefined && { use }),
                          ...(byUse && moment && { moment }),
                          byNow: true,
                        },
                        true,
                      )
                    : Promise.resolve(next.get(planId)!),
              };
            }),
          )
        : undefined;
      return {
        status: 'price',
        currency: currency!,
        amounts,
        byUse: rules.some((rule) => rule.byUse),
        ...(input.billed &&
          use !== null &&
          asked.some(
            ({ planId, givesBack }) =>
              givesBack && next.get(planId)?.issued.length,
          ) && { givesBack: true as const }),
        ...billed,
      };
    } catch (error) {
      return { status: 'refused', reason: reasonOf(error, null) };
    }
  }

  return {
    forDates: (
      view: RequestRuntimeView,
      input: DatesPriceRequest,
    ): Promise<DatesPrice> =>
      joinOrOpenReadSnapshot(pool, () => priceForDates(view, input)),
    /** The quote that names the Generate billing this record type, if any. */
    quoteFor(view: RequestRuntimeView, entityId: string): string | null {
      const plans = billingPlansIn(view.projections.surface.payload);
      // SEVERAL-UNITS-1: a record billed with its lines is asked as a whole.
      for (const plan of plans) {
        const generate = plan.bindings?.drafts?.generateOperationId;
        if (
          billedWithin(plan) &&
          generate !== undefined &&
          familyOf(view, generate)?.entityId === entityId
        )
          return generate;
      }
      for (const plan of plans) {
        const quoteQueryId = plan.bindings?.quoteQueryId;
        if (
          quoteQueryId !== undefined &&
          generateOf(view, quoteQueryId)?.quote.sourceEntityId === entityId
        )
          return quoteQueryId;
      }
      return null;
    },
    /** The Generate charges that drafts what this record type owes. */
    generateFor(view: RequestRuntimeView, quoteQueryId: string): string | null {
      if (familyOf(view, quoteQueryId)) return quoteQueryId;
      // A line has none of its own: it is billed with its record.
      if (
        billingPlansIn(view.projections.surface.payload).some(
          (plan) =>
            plan.bindings?.quoteQueryId === quoteQueryId && billedWithin(plan),
        )
      )
        return null;
      return generateOf(view, quoteQueryId)?.drafts.generateOperationId ?? null;
    },
    /** SEVERAL-UNITS-1: what goes with a line when it is removed: its charge on
     * a draft, with the amount for whoever may see prices and invoices. */
    async removalWords(
      view: RequestRuntimeView,
      line: {
        readonly entityId: string;
        readonly recordId: string;
        readonly company: string;
      },
    ): Promise<string | null> {
      const plans = billingPlansIn(view.projections.surface.payload);
      const quote = (plan: (typeof plans)[number]) =>
        registeredSemanticQueryFromPinnedView(
          view,
          plan.bindings!.quoteQueryId,
        );
      const rules = plans.filter(
        (plan) =>
          billedWithin(plan) && quote(plan)?.sourceEntityId === line.entityId,
      );
      const [rule] = rules;
      if (!rule) return null;
      const { documentEntityId } = rule.bindings!.drafts!;
      const issued = receivableIssue(view, documentEntityId);
      const storage = await storageOf(pool, view);
      const fact = (
        await withTrustedRequestRead(
          pool,
          trustedContextForRequestRuntimeView(view),
          (client) =>
            billingPageFacts(
              client,
              view,
              storage,
              issued,
              { tenantId: view.tenantId, environmentId: view.environmentId },
              {
                company: line.company,
                entityId: line.entityId,
                records: [line.recordId],
                zone: rule.bindings!.agreedInterval!.zone,
              },
            ),
        )
      ).get(line.recordId);
      if (!fact?.drafts.length) return null;
      const seen = await maySee(
        view,
        [...new Set(rules.flatMap((plan) => ruleReads(view, plan.bindings!)))],
        [documentEntityId, issued.item.lines!.entityId],
        line.company,
      );
      const cents = fact.drafts.reduce((sum, d) => sum + BigInt(d.cents), 0n);
      return `This line is on a draft invoice${seen ? ` with ${rule.currency} ${centsAmount(cents)}` : ''}. That charge is taken off the draft together with the line; the other charges on it stay.`;
    },
    /** One record's Generate, pressed on a list of several. */
    pressedOnList,
    read: (
      view: RequestRuntimeView,
      input: Parameters<typeof readPage>[1],
    ): Promise<ChargesSoFar> =>
      joinOrOpenReadSnapshot(pool, async () => {
        // The reads are short and hold many steps: compiling them first (JIT)
        // takes three times as long as all of them do.
        await withTrustedRequestRead(
          pool,
          trustedContextForRequestRuntimeView(view),
          (client) => client.query("SELECT set_config('jit','off',true)"),
        );
        const family = familyOf(view, input.quoteQueryId);
        // A price agreed on the record is its own rule's alone.
        const own =
          family &&
          input.comesTo &&
          billingPlansIn(view.projections.surface.payload).find(
            (plan) => plan.id === input.comesTo!.planId,
          )?.bindings?.quoteQueryId;
        if (family && !own) return readTogether(view, input, family);
        if (own) input = { ...input, quoteQueryId: own };
        return input.comesTo
          ? askingWhatItComesTo(
              input.comesTo.price && {
                planId: input.comesTo.planId,
                recordId: input.records[0]!.recordId,
                table: input.comesTo.price,
              },
              () => readPage(view, { ...input, anyStage: true }),
            )
          : readPage(view, input);
      }),
  };
}

/** What of a charge so far is on an invoice already, and what is not. */
const chargeSplit = (
  charge: Extract<ChargeSoFar, { readonly status: 'charge' }>,
): string =>
  `${moneyText(charge.billed)} billed, ${moneyText(charge.unbilled)} not yet billed${charge.atEnd === null ? '' : `. ${atEndNote(charge)}`}${charge.calledOff ? `. ${calledOffWords(charge).replace(/\.$/u, '')}` : ''}${charge.overBilled ? `. ${charge.overBilled.join(' ')}` : ''}${charge.byHand ? `. ${charge.byHand.join(' ')}` : ''}`;

/** The quote a figure is read through: of the first of its type's rules that
 * drafts onto an invoice. */
const quoteOf = (view: RequestRuntimeView, figureId: string): string => {
  const entityId = (view.engines?.figures ?? []).find(
    (figure) => figure.figureId === figureId,
  )?.ofTypeId;
  const quotes = billingPlansIn(view.projections.surface.payload).flatMap(
    ({ id, bindings }) =>
      bindings?.drafts &&
      registeredSemanticQueryFromPinnedView(view, bindings.quoteQueryId)
        ?.sourceEntityId === entityId
        ? [{ id, quoteQueryId: bindings.quoteQueryId }]
        : [],
  );
  const [first] = quotes.sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!first) throw new Error(`No price rule behind ${figureId}`);
  return first.quoteQueryId;
};

// SMART-LIST-1: the same reader as a figure beside the records of a list.
registerEngineSourceReader({
  provider: CHARGE_PROVIDER,
  mayFigure: async ({ view, company, pool, queryGateway }, figureId) =>
    (
      await chargesSoFar(pool, queryGateway).read(view, {
        quoteQueryId: quoteOf(view, figureId),
        records: [],
        company,
      })
    ).status === 'read',
  shownFigure: async (
    { view, company, pool, queryGateway },
    figureId,
    records,
  ) => {
    const read = await chargesSoFar(pool, queryGateway)
      .read(view, {
        quoteQueryId: quoteOf(view, figureId),
        records: records.map(({ recordId, revision }) => ({
          recordId,
          revision,
        })),
        company,
      })
      .catch(() => null);
    return new Map(
      records.map(({ recordId }) => {
        const charge =
          read?.status === 'read' ? read.cells[recordId] : undefined;
        return [
          recordId,
          charge?.status === 'charge'
            ? {
                [figureId]: charge.total,
                [CHARGE.currency]: charge.currency,
                [CHARGE.billed]: charge.billed,
                [CHARGE.unbilled]: charge.unbilled,
                [CHARGE.note]: chargeSplit(charge),
              }
            : {
                [CHARGE.note]:
                  charge?.reason ??
                  // Every row says so; the list itself still shows.
                  'The charge so far cannot be shown now.',
              },
        ];
      }),
    );
  },
});
