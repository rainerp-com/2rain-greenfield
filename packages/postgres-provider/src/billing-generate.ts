import {
  agreedTotalOf,
  lockCovers,
  mayAgreeATotal,
} from './bill-rules-read.js';
import { BILL_RULE_WORDS } from '../../canonical-model/src/bill-rules.js';
import {
  noteListCharges,
  recordWriterAttempt,
  withRecordWrite,
} from './record-writer-transaction.js';
import {
  billedPeriodWords,
  type BilledUse,
} from '../../canonical-model/src/billed-period.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

import { whoActs } from '@north-star/runtime';
import type { Pool, PoolClient } from 'pg';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import {
  BILLING_GENERATE_CAPABILITY,
  BILLING_LINE_WORDS_LIMIT,
  billedWithTime,
  billingPeriods,
  type BillingRateTable,
  billingEvidenceQuery,
  hasBillingPriceReached,
  hasBillingStartedDays,
  mayGiveTimeBack,
  MOST_PERIODS,
  reachedPercentages,
} from '../../canonical-model/src/billing.js';
import { chargeStagesOf } from '../../canonical-model/src/charge-stages.js';
import {
  BillingReviewRefusal,
  committedIntervalId,
  earlyHandOver,
  type BillingQuoteEvidence,
  type FeeTurn,
} from '../../canonical-model/src/billing-evidence.js';
import {
  beforeTakeBack,
  ofEarlierBooking,
  agreedStartToKeep,
  chargeSetOf,
  type BillingChargeSet,
  countedFromOtherStart,
  chargeDigest,
  chargedBefore,
  coverageEvidence,
  type BilledQuantity,
  billedQuantities,
  type BillingCoverageLine,
  liveCoverage,
  otherFormLines,
  reusableDraft,
  sameFence,
  sameQuantity,
  unaccountedLines,
  unknownCoveragePlans,
  type BillingChargeLine,
  usablePins,
  type BillingCoverage,
  type BillingSourceFence,
} from '../../canonical-model/src/billing-charge-set.js';
import {
  pauseNeedsReadings,
  unreadPauseEdges,
} from '../../canonical-model/src/billing-refusals.js';
import {
  coverSpans,
  periodKind,
  runDays,
  type BillingCover,
} from '../../canonical-model/src/billing-cover.js';
import {
  readableRecordTypes,
  readablePressNotes,
  sayFor,
  storedPressNotes,
} from '../../runtime/src/press-notes.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import {
  alsoDropped,
  anythingDropped,
  droppedWordsNotes,
  NOTHING_DROPPED,
} from './supplied-line-words.js';
import { zoneOffsetSeconds } from '../../canonical-model/src/date-time-field.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import {
  parsePinnedOperationCatalog,
  type OperationReview,
  type RegisteredCapabilityOperationExecutor,
  SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION,
  SEMANTIC_OPERATION_RESULT_VERSION,
} from '../../runtime/src/semantic-operation-gateway.js';
import { chargeStageRefusal } from '../../runtime/src/charge-stages.js';
import {
  registeredSemanticQueryFromPinnedView,
  SemanticQueryPolicyDeniedError,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type RegisteredQueryDefinition,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { calledOffSince } from '../../canonical-model/src/called-off.js';
import { byLineName } from '../../canonical-model/src/billing-together.js';
import { declaredPlan } from '../../canonical-model/src/billing-normalization.js';
import { pageSetRead, readsOnce } from './charge-page.js';
import { mayReadRhythm, rhythmSaidWords } from './billing-rhythm.js';
import type {
  PostgresCapabilityOperationExecutorContext,
  PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';
import {
  balanceWords,
  creditWords,
  draftsAll,
} from '../../canonical-model/src/charge-balance.js';
import {
  WAIVED_UNTOLD,
  type LetGoLine,
  type WaivedAsk,
} from '../../canonical-model/src/let-go.js';
import { letGoLines, letGoOnPage } from './let-go.js';
import {
  billedForEarlier,
  chargeBalance,
  correctedUse,
  datesCorrected,
  handMark,
  leftOf,
  notBilledAgain,
  standingOf,
  type Standing,
} from './billing-corrected.js';
import {
  creditNotesOn,
  creditsByLine,
  endedStillTooMuch,
  stillTooMuch,
  type CreditReads,
  type LineCredits,
} from './billing-credited.js';
import {
  unusedTimeCredits,
  type AheadLine,
} from '../../canonical-model/src/unused-time.js';
import { billingPageFacts, type PageFact } from './billing-page-facts.js';
import {
  feeTurn,
  feesWithTime,
  timeBilled,
  withoutTimelessDraft,
  type TimeBilled,
} from './billing-with-time.js';
import {
  billingPlanDigest,
  billingPlannedPrice,
  billingPlansIn,
  billingServiceReview,
} from './billing-quote.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import {
  withModuleRuntimeRole,
  auditFieldId,
} from './module-runtime-interpreter.js';
import {
  recordSuppliedLines,
  suppliedLineStates,
  writeSuppliedDraft,
  type ReplacedLine,
  type SaidByButton,
  type SuppliedClaims,
  type OpenItemIssueBinding,
} from './open-item-capability-executor.js';
import {
  readsOnHeldConnection,
  withTrustedRequestTransaction,
} from './request-context.js';
import { planPriceUnits } from '../../customization/src/booked-record-draft.js';
import {
  noCloserWords,
  priceSourceOnInvoice,
  priceSourceWords,
} from '../../customization/src/price-source-words.js';
import {
  creditedBesidePauseWords,
  overBilledByPauseWords,
  pausedChargeWords,
} from '../../customization/src/pause-words.js';
import { earlyChargeWords } from '../../customization/src/early-start-words.js';
import {
  billedQuantityWords,
  nextDueWords,
  overBilledWords,
  percentageChargeWords,
  quantityChangedWords,
  shareChargeWords,
  timeChargeWords,
  unusedTimeWords,
  type RatedShare,
  type RatedTime,
  BY_HAND_UNSEEN,
  CHARGED_AGAIN_UNSEEN,
  CHARGED_BEFORE_UNSEEN,
  CREDITED_BESIDE_UNSEEN,
  NEVER_OUT_UNSEEN,
  neverOutDraftUnseen,
  OVER_BILLED_UNSEEN,
} from '../../customization/src/rate-price-words.js';
import { ratePlanDigest } from './billing-terms.js';
import { equalPricesWords } from '../../customization/src/price-source-words.js';
import {
  AmbiguousPrices,
  newestOnRecord,
  pinnedTables,
  type PriceSource,
} from '../../canonical-model/src/billing-selection.js';
import { endCellOf } from './service-end.js';
import { serviceEndedWords } from '../../customization/src/service-ends.js';
import {
  AGREED_PRICE_BINDING,
  agreedPriceCursor,
} from './agreed-price-fence.js';
import { pricedNames } from './priced-names.js';
import {
  billedLines,
  billsUse,
  leftOutWhy,
  lineNames,
  lineTableOf,
  MOST_LINES,
  NOT_HANDED_OVER,
  periodInWords,
  tooManyLines,
  unitWords,
  usedUnits,
  type LineTable,
} from './billing-members.js';
import { billedWithin } from '../../canonical-model/src/billing-family.js';
import { chargeStagesPrecondition } from '../../customization/src/charge-stages.js';
import { billedCustomerName } from './rate-prices.js';
import {
  serviceUseFence,
  serviceUseSameThings,
  useFencesTogether,
} from './service-use-fence.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';
import { holdBusinessWriteFence } from './write-fence.js';

/**
 * BILLING-1 s3b: Generate charges. One transaction: the service's coverage
 * row is created if absent and locked FOR UPDATE (only Generate reads
 * coverage, under this lock), the quote is reviewed against it, the draft
 * lines are written through the document core's supply API (header lock
 * first), the billed record and its parent are held FOR SHARE at the
 * reviewed revisions and a service-use cursor is compared through its
 * registered fence, then the core's supplied rows and Billing's charge set
 * are recorded after the receipt. Design note docs/design-notes/BILLING-1-s3b.md.
 *
 * BILLING-MANY-1 fix round 1: a record type has ONE Generate, which drafts
 * every plan bound to it (its bindings) in this one transaction, in plan-ID
 * order, all or nothing, onto one invoice. Every plan's coverage row is
 * locked, in that order, before anything is read, so two people pressing at
 * once queue and the second finds the first's draft. When one binding cannot
 * be drafted nothing is, and the refusal names its rate plan and why.
 */
const unbound = () =>
  Object.assign(
    new Error('Billing requires a bound plan with drafts and its exact record'),
    { code: 'BILLING_DRAFT_TARGET_INVALID' },
  );
/** A named money refusal, as the document core names its own. */
const refusal = (reason: string) =>
  Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
function refused(reason: string): never {
  throw refusal(reason);
}

const quoted = (planIds: readonly string[]) =>
  planIds.map((id) => `“${id}”`).join(' and ');

/**
 * How the invoice of a charge is taken back. Voiding is refused while a
 * payment or credit is applied to it (`openItem.applied`), so that is said.
 */
export const voidingWords = (
  charges: 'that charge' | 'those charges',
  drafted: 'none' | 'some' | 'all',
): string =>
  drafted === 'all'
    ? `Issue the draft invoice that carries ${charges} and then void it`
    : `Void the invoice that carries ${charges} (take any payment or credit off it first${drafted === 'some' ? '; issue it first if it is still a draft' : ''})`;

/** Live charges of a component the plan's present version does not have. */
const versionUnknown = (planId: string) =>
  new BillingReviewRefusal(
    'billing.coverageUnknown',
    'Live coverage under a component the bound plan version does not have',
    `Nothing was drafted. This record was already billed under an earlier version of rate plan “${planId}”, for a charge its present version does not have, so billing it again could charge the same thing twice. ${voidingWords('those charges', 'some')}, or put the earlier billing rules back, then generate charges again.`,
  );

/** INVOICE-WORDS-1: corrected words never make a drafted charge stale. */
const claimsOf = (
  view: SuppliedClaims['view'],
  lines: readonly { readonly lineId: string; readonly lineRevision: number }[],
): SuppliedClaims => ({
  view,
  at: new Map(lines.map((line) => [line.lineId, Number(line.lineRevision)])),
});

/** `suppliedLineStates` of some lines; the rows of a page ask together. */
async function suppliedOnPage(
  o: Pick<
    ChargeReviewReads,
    'storage' | 'issued' | 'tenantScope' | 'onClient' | 'view'
  >,
  lines: Parameters<typeof claimsOf>[1],
): ReturnType<typeof suppliedLineStates> {
  const keyOf = (line: (typeof lines)[number]) =>
    `${line.lineId} ${String(line.lineRevision)}`;
  const found = await pageSetRead(
    `supplied-lines:${o.issued.item.entityId}`,
    lines.map(keyOf),
    async (keys) => {
      const asked = keys.map((key) => {
        const [lineId, lineRevision] = key.split(' ') as [string, string];
        return { lineId, lineRevision: Number(lineRevision) };
      });
      const states = await o.onClient((client) =>
        suppliedLineStates(
          client,
          o.storage,
          o.issued,
          o.tenantScope,
          asked.map((line) => line.lineId),
          claimsOf(o.view, asked),
        ),
      );
      return new Map(
        asked.flatMap((line) => {
          const state = states.get(line.lineId);
          return state ? [[keyOf(line), state] as const] : [];
        }),
      );
    },
  );
  return new Map([...found].map(([key, state]) => [key.split(' ')[0]!, state]));
}

/** A charge of the record, as stored, under the plan that drafted it. */
export type StoredCharge = StoredCoverage['lines'][number] & {
  readonly planId: string;
  readonly quantity: string | undefined;
};
/** The charges of one stored coverage, released ones too. */
export const storedCharges = (
  state: StoredCoverage,
  planId: string,
): StoredCharge[] =>
  state.lines.map((line) => ({
    ...line,
    planId,
    quantity: line.fence.quantity,
  }));

/**
 * BILLING-FOLLOWUPS-1: refuses when something this record owes now is billed
 * already (`chargedBefore`). Generate, its preview and the charge so far all
 * ask here, before the plans are reviewed and again with what they would
 * draft. The sentence names the earliest charge and only the ways out that
 * work from where the record stands: a draft whose record changed since can
 * be neither issued nor voided (`openItem.lineSourceChanged`).
 */
export async function refuseChargedBefore(
  o: Pick<
    ChargeReviewReads,
    | 'storage'
    | 'issued'
    | 'tenantScope'
    | 'onClient'
    | 'expectedRevision'
    | 'view'
    | 'invoicesSeen'
  >,
  stored: readonly StoredCharge[],
  drafted: readonly ChargePlan[],
  due?: {
    readonly reviews: readonly {
      readonly plan: ChargePlan;
      readonly lines: readonly BillingChargeLine[];
      readonly withdraw: readonly string[];
      readonly runs: readonly (readonly [number, number])[];
      readonly quantity: string | undefined;
      readonly presses: ReadonlySet<string>;
    }[];
    readonly current: BillingSourceFence;
  },
): Promise<void> {
  const found = chargedBefore(
    stored,
    drafted,
    due && {
      plans: due.reviews.map(({ plan, ...review }) => ({
        planId: plan.id,
        ...review,
      })),
      withdrawn: new Set(due.reviews.flatMap(({ withdraw }) => withdraw)),
    },
  );
  if (!found) return;
  if (!o.invoicesSeen)
    throw new BillingReviewRefusal(
      'billing.coverageUnknown',
      'Live coverage of the same work or the same days under another plan',
      CHARGED_BEFORE_UNSEEN,
    );
  const charges = [...found.charges].sort(
    (a, b) =>
      Date.parse(a.periodStart) - Date.parse(b.periodStart) ||
      (a.lineId < b.lineId ? -1 : 1),
  );
  const first = charges[0]!;
  // An amount that corrects billed days is printed under the newest of them.
  const wider = first.covers?.some(
    ([start, end]) =>
      Date.parse(start) < Date.parse(first.periodStart) ||
      Date.parse(end) > Date.parse(first.periodEnd),
  );
  const zone = drafted[0]!.bindings!.agreedInterval!.zone;
  const day = (instant: string) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(instant));
  // A draft goes out whole, so every line on it must still be sendable.
  const onIt = new Set(charges.map((c) => c.documentId));
  const unsent = stored.filter(
    (line) => !line.released && !line.issued && onIt.has(line.documentId),
  );
  const states = await suppliedOnPage(o, unsent);
  /** A draft line that can still be sent as it was drafted. */
  const sendable = (charge: StoredCharge) => {
    const now = states.get(charge.lineId);
    return (
      !!now?.documentDraft &&
      !now.archived &&
      !now.documentArchived &&
      now.revision === charge.lineRevision &&
      (due
        ? sameFence(
            { ...charge.fence, agreed: undefined },
            { ...due.current, agreed: undefined },
          )
        : charge.fence.revision === o.expectedRevision)
    );
  };
  const drafts = charges.filter((c) => !c.issued);
  const more = charges.length - 1;
  const back =
    'ut the earlier billing rules back, then generate charges again.';
  const canVoid = unsent.every(sendable);
  const wayOut = canVoid
    ? `${voidingWords(
        'that charge',
        drafts.length === charges.length
          ? 'all'
          : drafts.length
            ? 'some'
            : 'none',
      )}, or p${back}`
    : `${more ? 'One of them' : 'It'} is on a draft invoice that can no longer be sent, because the record or the draft changed since. P${back}`;
  const amount = `${first.currency} ${centsText(BigInt(first.cents))} for ${day(first.periodStart)} to ${day(first.periodEnd)}${wider ? ' (an amount that also corrects other days)' : ''}`;
  const from = quoted([...new Set(charges.map((c) => c.planId))].sort());
  const sentence = `Nothing was drafted. This record was already billed ${
    found.kind === 'work'
      ? `under rate plan ${from} (${more ? 'first ' : ''}${amount}), before the billing rules changed, for something rate plan ${quoted(found.by)} bills now, so billing it again could charge the same thing twice.`
      : `${amount} under rate plan ${quoted([first.planId])}, before the billing rules changed, and ${
          found.moved.includes(first)
            ? `the days or the quantity this record bills are no longer those it was billed for, so that amount may pay for days rate plan ${quoted(found.by)} also charges for.`
            : `rate plan ${quoted(found.by)} would bill some of those days again.`
        }`
  }${more ? ` ${String(more)} more such ${more === 1 ? 'charge stands' : 'charges stand'} on its invoices.` : ''} ${wayOut}`;
  throw new BillingReviewRefusal(
    'billing.coverageUnknown',
    'Live coverage of the same work or the same days under another plan',
    canVoid ? withVoidingSaid(sentence) : sentence,
  );
}

/**
 * What voiding does besides, after the way out. The page shows a refusal of at
 * most 600 characters: with long names it is said more briefly (BATCH-255),
 * and only when that has no room either does it go unsaid.
 */
export function withVoidingSaid(sentence: string): string {
  const said = [
    ' Voiding an invoice takes back every charge on it; one whose billing rule is gone is not billed again until its rule is back.',
    ' Voiding takes back the whole invoice; a charge whose rule is gone then stays unbilled.',
  ].find((besides) => sentence.length + besides.length <= 600);
  return sentence + (said ?? '');
}

/** Issued time of a rule made again under its own name: in the other form, or
 * counting from the other kind of start. */
const formUnknown = (
  planId: string,
  how: string,
  /** PRICE-DAYS-1: false where the earlier rule can no longer be saved. */
  putBack = true,
) =>
  new BillingReviewRefusal(
    'billing.coverageUnknown',
    'Issued time under another form of the rule',
    `Nothing was drafted. The time of this record was billed under an earlier form of this rule (“${planId}”), which ${how}, so generating it now would price the same time again. ${voidingWords('that charge', 'none')}, then generate the charges again at the prices of the rule as it is now. Or ${putBack ? 'put the earlier billing rules back, or ' : ''}bill the rest by hand.`,
  );

/** Its time has not begun: nothing can be due, and nothing is wrong. */
export const NOT_BEGUN =
  'no hand-over is recorded for this record yet, so its time cannot be worked out';
/** Why a binding cannot be drafted, for the refusals named only by a key. */
export const REASONS: Readonly<Record<string, string>> = {
  'billing.sourceChanged':
    'the record changed while its charges were worked out; open it again and retry',
  'billing.pendingReadings': 'a meter reading it bills by is missing',
  'billing.negativeDifference':
    'it has already issued more than the record now owes; that needs a credit',
  'billing.lineTaxCodeMissing': 'the tax code its charges need is blank',
  'billing.customerChanged':
    'its issued charges were sent to another customer; void them first',
  'A billed date-time was captured in another zone than the plan':
    'one of its dates was entered in another time zone than the plan',
  'billing.invalidServicePeriod':
    'its end is not after its start, or its start moved past days already charged',
  'billing.checkpointRequiresCutoverEvidence':
    'its dates no longer line up with the periods already charged',
  'No published rate table': 'no price is published for it yet',
  'Missing effective rate table':
    'no published price applies on the date it needs one',
  'Ambiguous rate table selection':
    'more than one published price applies to it equally',
  'Billing requires one identifiable actual engagement in its subject: none has use':
    NOT_BEGUN,
  'Billing source identity, currency or interval disagrees':
    'the record’s customer, currency, dates or quantity do not fit the plan',
  'Billing requires readings for every meter cycle':
    'a meter reading it bills by is missing',
  'Billing meter reading decreased':
    'a meter reading is lower than the one before it',
};
/** The coded refusals a binding's own review raises. */
const REVIEW_CODES: ReadonlySet<unknown> = new Set([
  'SEMANTIC_OPERATION_INPUT_INVALID',
  'BILLING_SOURCE_ZONE_MISMATCH',
]);

/** Why a binding cannot be billed, in words, or null when the error is not a
 * billing answer about this binding (a failure stays a failure). */
export function bindingRefusal(error: unknown): string | null {
  if (!(error instanceof Error)) return null;
  const code = (error as { code?: unknown }).code;
  // About the whole record, in words of its own (`stoppedSentence`).
  if (isChargeStopped(error)) return null;
  if (error instanceof SemanticQueryPolicyDeniedError)
    return 'you do not have permission to read its quote';
  if (error instanceof BillingReviewRefusal)
    return error.code === 'billing.coverageUnknown'
      ? null
      : (error.sentence ?? REASONS[error.code] ?? UNWORDED);
  const worded = Object.hasOwn(REASONS, error.message)
    ? error instanceof AmbiguousPrices
      ? `${REASONS[error.message]!}: ${equalPricesWords(error.tables)}`
      : REASONS[error.message]!
    : null;
  return REVIEW_CODES.has(code)
    ? (worded ?? UNWORDED)
    : code === undefined
      ? worded
      : null;
}
const UNWORDED = 'they could not be worked out from this record';

/**
 * The refusal of a whole Generate by one of several bindings, naming its rate
 * plan. Only an error known to be a billing answer is worded: a billing
 * refusal, a denied quote, or a domain error `REASONS` names. A refusal about
 * the whole record and everything else pass unchanged, so a failure stays a
 * system error (fix round 2, N4: a lost connection or a pool timeout carries
 * no code either). The domain's own text is kept as the cause.
 */
export function bindingRefused(error: unknown, planId: string): unknown {
  const why = bindingRefusal(error);
  if (why === null) return error;
  return Object.assign(
    new Error(
      `Nothing was drafted. The charges under rate plan “${planId}” cannot be drafted: ${why.replace(/\.$/u, '')}.`,
      { cause: error },
    ),
    { code: 'SEMANTIC_OPERATION_INPUT_INVALID' },
  );
}

export interface StoredCoverage {
  readonly livePlans: readonly string[];
  readonly sets: readonly {
    readonly chargeSetId: string;
    readonly cycleEnd: string | null;
    readonly pressId: string;
    readonly planDigest: string;
  }[];
  readonly lines: readonly {
    readonly lineId: string;
    readonly chargeSetId: string;
    readonly documentId: string;
    readonly lineRevision: number;
    readonly counterpartyId: string;
    readonly componentId: string;
    readonly occurrence: string;
    readonly periodStart: string;
    readonly periodEnd: string;
    readonly covers: BillingCover | null;
    readonly cents: string;
    readonly currency: string;
    readonly fence: BillingSourceFence;
    readonly issued: boolean;
    readonly released: boolean;
    readonly suppliedAt: string;
    readonly releasedAt: string | null;
    readonly pressId: string;
  }[];
}

type Pins = NonNullable<BillingQuoteEvidence['termPins']>;
/** A binding's coverage row, as its lock returns it. */
export interface CoverageRow {
  readonly revision: string;
  readonly pins_customer: string | null;
  readonly term_pins: Pins;
}
type DraftLines = NonNullable<
  NonNullable<
    NonNullable<ReturnType<typeof billingPlansIn>[number]['bindings']>['drafts']
  >['lines']
>;
type BilledEntity = StorageTargetPayloadV1['entities'][number];

/**
 * BILLING-SUPPLY-SEAM: each component's line role and tax code as the plan
 * declares them. A literal is the plan's own; a `{fieldId}` code is the
 * billed record's STORED value, read with the source fence's predicate
 * (tenant, environment, record, its stored company, the reviewed revision,
 * not archived) without the lock: the source FOR SHARE after the draft
 * header proves it unchanged (design read amendment 4). No row refuses
 * billing.sourceChanged; a blank value is `null` (refused where supplied).
 */
async function draftLineClassifications(
  onClient: ChargeReviewReads['onClient'],
  declared: DraftLines,
  entity: BilledEntity,
  at: readonly [string, string, string, string, number],
): Promise<
  (componentId: string) => {
    readonly roleId?: string | undefined;
    readonly taxCode?: string | null | undefined;
    readonly taxKind?: string | undefined;
  }
> {
  const fields = [
    ...new Set(
      declared.flatMap((entry) =>
        entry.taxCode && 'fieldId' in entry.taxCode
          ? [entry.taxCode.fieldId]
          : [],
      ),
    ),
  ];
  const stored = new Map<string, string | null>();
  if (fields.length) {
    const columns = fields.map((fieldId) => {
      const column = entity.columns.find((c) => c.canonicalFieldId === fieldId);
      if (!column) throw unbound();
      return `${identifier(column.physicalName)}::text`;
    });
    const values = await storedValuesOf(onClient, entity, columns, at);
    if (!values) refused('billing.sourceChanged');
    fields.forEach((fieldId, k) => {
      const value = values[k] ?? null;
      stored.set(fieldId, value === '' ? null : value);
    });
  }
  return (componentId) => {
    const entry = declared.find((e) => e.componentId === componentId);
    const code = entry?.taxCode;
    return {
      roleId: entry?.roleId,
      taxCode:
        code === undefined || 'kind' in code
          ? undefined
          : 'code' in code
            ? code.code
            : (stored.get(code.fieldId) ?? null),
      ...(code && 'kind' in code && { taxKind: code.kind }),
    };
  };
}
/** Some columns of a record as text, at one revision, while it is not archived;
 * undefined when it does not stand like that. The rows of a page ask together. */
async function storedValuesOf(
  onClient: ChargeReviewReads['onClient'],
  entity: BilledEntity,
  columns: readonly string[],
  [tenantId, environmentId, recordId, company, revision]: readonly [
    string,
    string,
    string,
    string,
    number,
  ],
): Promise<readonly (string | null)[] | undefined> {
  const key = `${recordId.toLowerCase()} ${String(revision)}`;
  const found = await pageSetRead(
    `stored-values:${entity.entityId}:${company}:${columns.join()}`,
    [key],
    async (keys) => {
      const asked = keys.map((one) => one.split(' '));
      const { rows } = await onClient((client) =>
        withModuleRuntimeRole(client, () =>
          client.query<{ key: string; values: (string | null)[] }>(
            `SELECT record_id::text || ' ' || revision::text AS key, ARRAY[${columns.join(',')}] AS values FROM ${fulfillmentTable(entity)}
              WHERE tenant_id=$1 AND environment_id=$2 AND ${identifier(entity.legalEntity!.column)}=$3
                AND (record_id,revision) IN (SELECT * FROM unnest($4::uuid[],$5::bigint[])) AND archived_at IS NULL`,
            [
              tenantId,
              environmentId,
              company,
              asked.map(([id]) => id),
              asked.map(([, at]) => at),
            ],
          ),
        ),
      );
      return new Map(rows.map((row) => [row.key, row.values]));
    },
  );
  return found.get(key);
}
const iso = (value: string | null) =>
  value === null ? null : new Date(value).toISOString();

type ChargeView = Parameters<SemanticQueryGateway['invoke']>[0];
function billedEntity(storage: StorageTargetPayloadV1, entityId: string) {
  const entity = storage.entities.find((e) => e.entityId === entityId);
  if (!entity?.legalEntity) throw unbound();
  return entity;
}

type ChargePlan = ReturnType<typeof billingPlansIn>[number];
type ChargeBindings = NonNullable<ChargePlan['bindings']>;
/** The plans one Generate drafts together. Named, so the package's
 * declarations never infer a type through another package's own path. */
export interface ChargeGroup {
  readonly group: readonly {
    readonly plan: ChargePlan;
    readonly b: ChargeBindings;
    readonly drafts: NonNullable<ChargeBindings['drafts']>;
  }[];
  readonly documentEntityId: string;
  readonly currency: ChargePlan['currency'];
  readonly entity: BilledEntity;
  readonly scopeColumn: string;
}

/**
 * The plans the operation drafts, in the one fixed order they are locked
 * and drafted in (plan ID ascending, by code unit). The compiler holds them
 * to one record type, customer, currency and document type; the operation
 * reads back the quote of one of them.
 */
export function chargeGroup(
  plans: readonly ReturnType<typeof billingPlansIn>[number][],
  storage: StorageTargetPayloadV1,
  op: string,
  read: string,
  entityId: string,
): ChargeGroup {
  // SEVERAL-UNITS-1: of a record billed with its lines, the rules of the one
  // type whose quote is asked.
  const asked = plans.find((p) => p.bindings?.quoteQueryId === read);
  const group = membersOf(
    plans.filter(
      (plan) =>
        !(asked && (billedWithin(asked) || billedWithin(plan))) ||
        plan.bindings?.evidenceQueryId === asked.bindings!.evidenceQueryId,
    ),
    op,
  );
  const first = group[0];
  if (
    !first ||
    !group.some(({ b }) => b.quoteQueryId === read) ||
    group.some(
      ({ plan, b, drafts }, k) =>
        b.evidenceQueryId !== first.b.evidenceQueryId ||
        drafts.documentEntityId !== first.drafts.documentEntityId ||
        plan.currency !== first.plan.currency ||
        (k > 0 && plan.id === group[k - 1]!.plan.id),
    )
  )
    throw unbound();
  const entity = billedEntity(storage, entityId);
  return {
    group,
    documentEntityId: first.drafts.documentEntityId,
    currency: first.plan.currency,
    entity,
    scopeColumn: identifier(entity.legalEntity!.column),
  };
}

/** The plans one Generate drafts, by plan ID. */
const membersOf = (
  plans: readonly ChargePlan[],
  op: string,
): ChargeGroup['group'] =>
  plans
    .flatMap((plan) =>
      plan.bindings?.drafts?.generateOperationId === op
        ? [{ plan, b: plan.bindings, drafts: plan.bindings.drafts }]
        : [],
    )
    .sort((x, y) =>
      x.plan.id < y.plan.id ? -1 : x.plan.id > y.plan.id ? 1 : 0,
    );

/**
 * SEVERAL-UNITS-1: what one Generate bills: a record by its own rules
 * (`group`, which may be none) and the lines that are drafted with it, table
 * by table. Without such lines it is `chargeGroup`, as it always was.
 */
export interface ChargeFamily extends ChargeGroup {
  readonly lines: readonly (LineTable & {
    readonly group: ChargeGroup['group'];
  })[];
}
export function chargeFamily(
  plans: readonly ChargePlan[],
  storage: StorageTargetPayloadV1,
  op: string,
  read: string,
  entityId: string,
): ChargeFamily {
  const all = membersOf(plans, op);
  const within = all.filter(({ plan }) => billedWithin(plan));
  if (!within.length)
    return { ...chargeGroup(plans, storage, op, read, entityId), lines: [] };
  const { drafts, plan: first } = all[0]!;
  const tables = new Map<
    string,
    LineTable & { readonly group: ChargeGroup['group'][number][] }
  >();
  for (const member of within) {
    const table = lineTableOf(storage, member.plan);
    if (table?.recordEntityId !== entityId) throw unbound();
    const known = tables.get(table.entity.entityId);
    if (known) known.group.push(member);
    else
      tables.set(table.entity.entityId, {
        entity: table.entity,
        parent: table.parent,
        group: [member],
      });
  }
  const own = all.filter((member) => !within.includes(member));
  if (
    all.some(
      (member) =>
        member.drafts.documentEntityId !== drafts.documentEntityId ||
        member.plan.currency !== first.currency,
    ) ||
    own.some(({ b }) => b.evidenceQueryId !== own[0]!.b.evidenceQueryId)
  )
    throw unbound();
  const entity = billedEntity(storage, entityId);
  return {
    group: own,
    documentEntityId: drafts.documentEntityId,
    currency: first.currency,
    entity,
    scopeColumn: identifier(entity.legalEntity!.column),
    lines: [...tables.values()].sort((a, b) =>
      a.entity.entityId < b.entity.entityId ? -1 : 1,
    ),
  };
}

/** The stages in which a rule bills its record or line: of a line its own, as
 * the rule says; of the record itself, the condition of the Generate. */
export const stagesOf = (plan: ChargePlan, precondition: unknown): unknown => {
  const within = billedWithin(plan);
  if (!within) return precondition;
  return (
    within.stages &&
    chargeStagesPrecondition({
      stateField: within.stages.fieldId,
      states: within.stages.states,
    })
  );
};

/** The declared receivable document type, resolved through its compiled
 * issue binding (never by name). */
export function receivableIssue(
  view: ChargeView,
  documentEntityId: string,
): OpenItemIssueBinding {
  const issue = parsePinnedOperationCatalog(view.projections.operation.payload)
    .flatMap((o) => ('openItem' in o && o.openItem ? [o.openItem] : []))
    .find(
      (binding) =>
        isOpenItemIssue(binding) && binding.item.entityId === documentEntityId,
    );
  const issued = isOpenItemIssue(issue) ? issue : undefined;
  const item = issued?.item;
  if (
    !issued ||
    !item ||
    item.direction !== 'receivable' ||
    item.side !== 'debit' ||
    !item.lines
  )
    throw unbound();
  return issued;
}

/** Each binding's own quote, under the caller's own grants. */
export function quoteBindings(
  view: ChargeView,
  group: ReturnType<typeof chargeGroup>['group'],
  recordId: string,
  company: string,
  known?: RegisteredQueryDefinition,
) {
  return group.map((member) => {
    const definition =
      member.b.quoteQueryId === known?.queryId
        ? known
        : registeredSemanticQueryFromPinnedView(view, member.b.quoteQueryId);
    const companyScope = definition?.legalEntityScope;
    if (
      definition?.queryType !== 'get' ||
      companyScope?.cardinality !== 'exactlyOne'
    )
      throw unbound();
    return {
      ...member,
      definition,
      arguments: {
        recordId,
        [companyScope.operand.parameterId]: company,
      },
    };
  });
}

/** What one record's charge review reads with, whoever asks for it. */
export interface ChargeReviewReads {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  /** RHYTHM-CUSTOMER-1: a person looks at this one record, so it is said whose
   * rhythm it is billed by. */
  readonly saysRhythm?: true;
  readonly view: ChargeView;
  readonly storage: StorageTargetPayloadV1;
  readonly issued: OpenItemIssueBinding;
  readonly entity: BilledEntity;
  readonly company: string;
  readonly recordId: string;
  readonly expectedRevision: number;
  readonly tenantScope: {
    readonly tenantId: string;
    readonly environmentId: string;
  };
  /** Whether the days each line is for must be worked out (another rating per
   * period). Generate stores them, so always; the charge so far needs them only
   * beside a charge of a rule that is gone. Not worked out, a line counts for
   * every day of its total. */
  readonly days: boolean;
  /** Runs a read: Generate on its own transaction, the charge so far on the
   * page's read snapshot (never held while the quote is read). */
  readonly onClient: <T>(run: (client: PoolClient) => Promise<T>) => Promise<T>;
  /** The released condition of the Generate that drafts these charges: the
   * stages it is limited to. */
  readonly precondition: unknown;
  /** Asks what is not billed whatever the stage: the warning before a record
   * leaves its last billed stage. Generate never sets it. */
  readonly anyStage?: boolean;
  /** Whether who reads the answer may read the invoices and their lines, or each
   * text is judged by that later. Without it no refusal and no note names what
   * is on them. */
  readonly invoicesSeen: boolean;
  /** Asked before the charges are worked out; a page of many records may
   * refuse here once its time is used up. */
  readonly admit?: () => Promise<void>;
}

type ChargeStopReads = Pick<
  ChargeReviewReads,
  | 'view'
  | 'storage'
  | 'entity'
  | 'company'
  | 'recordId'
  | 'expectedRevision'
  | 'tenantScope'
  | 'precondition'
  | 'anyStage'
  | 'onClient'
>;
/**
 * Whether a record as it stands now may be charged at all: the first sentence
 * of these stops the review of its charges, so Generate, its preview, the
 * charge so far, "Ready to bill" and its press all get the same answer.
 */
const CHARGE_STOPS: readonly ((
  o: ChargeStopReads,
) => Promise<string | null>)[] = [stageStop, agreedStop];
/**
 * BOOKED-STAGES-1 (review B2): the record's stage. Generate reads it in its own
 * transaction with the source fence's predicate, as the classifications above
 * are: a move writes a new revision, so the FOR SHARE after the draft header
 * proves the stage unchanged until the draft commits, and refuses when a move
 * got there first. Every route to Generate, its preview included, runs through
 * here. A read that asks what an amount would be (`anyStage`) is not stopped.
 */
async function stageStop(o: ChargeStopReads): Promise<string | null> {
  const limit = chargeStagesOf(o.precondition);
  if (limit === null || o.anyStage) return null;
  const column = o.entity.columns.find(
    (c) => c.canonicalFieldId === limit?.fieldId,
  );
  if (!column) throw unbound();
  const values = await storedValuesOf(
    o.onClient,
    o.entity,
    [`${identifier(column.physicalName)}::text`],
    [
      o.tenantScope.tenantId,
      o.tenantScope.environmentId,
      o.recordId,
      o.company,
      o.expectedRevision,
    ],
  );
  if (!values) refused('billing.sourceChanged');
  const stopped = chargeStageRefusal(
    o.view,
    o.entity.entityId,
    o.precondition,
    values[0]!,
  );
  return stopped ? stopped.sentence : null;
}
/**
 * STAGE-BILLS-1: a record with an agreed total owes that total and what is
 * extra to it, never its charges as well, whichever button or list asks.
 */
async function agreedStop(o: ChargeStopReads): Promise<string | null> {
  if (!mayAgreeATotal(o.view, o.entity.entityId)) return null;
  const total = await o.onClient((client) =>
    withModuleRuntimeRole(client, () =>
      agreedTotalOf(
        { client, storage: o.storage, view: o.view, company: o.company },
        { entityId: o.entity.entityId, recordId: o.recordId },
      ),
    ),
  );
  return total && BILL_RULE_WORDS.allCoveredPlain;
}
const stoppedCharges = new WeakMap<object, string>();
/** Why a record as it stands now is not charged at all, in the stop's own
 * sentence; null for any other error. */
export const stoppedSentence = (error: unknown): string | null =>
  (typeof error === 'object' && error && stoppedCharges.get(error)) || null;
export const isChargeStopped = (error: unknown): boolean =>
  stoppedSentence(error) !== null;
export async function refuseStoppedCharge(
  o: ChargeStopReads,
  stops = CHARGE_STOPS,
): Promise<void> {
  for (const stop of stops) {
    const sentence = await stop(o);
    if (sentence === null) continue;
    const error = refusal(`Nothing was drafted. ${sentence}`);
    stoppedCharges.set(error, sentence);
    throw error;
  }
}

/**
 * One binding's charges against its own coverage; writes nothing. Generate
 * drafts exactly what this returns, and RUNNING-CHARGE-2 shows it: there is
 * one review and no second formula.
 */
export async function reviewChargeBinding(
  o: ChargeReviewReads,
  {
    plan: declared,
    b,
    drafts,
    definition,
    arguments: quoteArguments,
  }: ReturnType<typeof quoteBindings>[number],
  held: CoverageRow,
  all: StoredCoverage,
) {
  const {
    queryGateway,
    view,
    storage,
    issued,
    entity,
    company,
    recordId,
    expectedRevision,
    tenantScope,
  } = o;
  const item = issued.item;
  // RHYTHM-CUSTOMER-1: the first review says how often this record is billed;
  // from there on it is the plan as the record is billed under it.
  let plan: ChargePlan = declared;
  await refuseStoppedCharge(o);
  // HIRE-CORRECT-1: asked only where the owner lets its use be put right.
  const told = await correctedUse(o, plan);
  const reads: CreditReads = {
    storage,
    operations: (view.projections.operation.payload as { operations: unknown })
      .operations,
    scope: { ...tenantScope, company },
  };
  const creditedOf = (lines: StoredCoverage['lines']) =>
    creditNotesOn(
      o.onClient,
      reads,
      item.entityId,
      lines.map((l) => l.lineId),
    ).then((notes) => notes.reduce((sum, { cents }) => sum + cents, 0n));
  /** What of some bookings stands on issued invoices, whoever billed it. */
  const standingOn = (
    lines: StoredCoverage['lines'],
    bookings: readonly string[],
  ) =>
    standingOf(
      o.onClient,
      reads,
      issued,
      lines.filter((l) => l.issued && !l.released),
      bookings.map((id) => handMark(id, plan.id)),
      [...new Set(all.lines.map((l) => l.counterpartyId))],
      { entityId: entity.entityId, recordId },
    );
  const sumOf = (lines: readonly { readonly cents: string }[]) =>
    lines.reduce((sum, line) => sum + BigInt(line.cents), 0n);
  const money = (cents: bigint) => `${plan.currency} ${centsText(cents)}`;
  if (told?.undone) {
    const standing = await standingOn(all.lines, told.earlier);
    const left = leftOf(standing);
    const drafted = all.lines.filter((l) => !l.issued && !l.released);
    const now = await suppliedOnPage(o, drafted);
    const onDraft = drafted.filter((l) => {
      const state = now.get(l.lineId);
      return state && !state.archived && !state.documentArchived;
    });
    throw new BillingReviewRefusal(
      'billing.neverHandedOver',
      'Billing found only a hand-over that was taken back',
      (left > 0n
        ? o.invoicesSeen
          ? `It was never handed over. ${money(left)} is billed: ${creditWords(left, standing, plan.currency)}`
          : NEVER_OUT_UNSEEN
        : `It was never handed over, so there is nothing to charge.${standing.credits.length ? ' What was billed was credited.' : ''}`) +
        // SEVERAL-UNITS-1: its line comes off the draft of the others by itself.
        (onDraft.length && !billedWithin(plan)
          ? ` ${o.invoicesSeen ? `A draft invoice made on ${wallTime(onDraft[0]!.suppliedAt, b.agreedInterval!.zone)} still asks ${money(sumOf(onDraft))} for it and can no longer be issued: archive that draft, its lines first.` : neverOutDraftUnseen(wallTime(onDraft[0]!.suppliedAt, b.agreedInterval!.zone))}`
          : ''),
    );
  }
  // What was billed for a booking whose every hand-over was taken back belongs
  // to that booking: the one that stands is billed from its own first day, as
  // after a void. What of the other is not credited yet is said.
  const earlier = all.lines.filter((l) => ofEarlierBooking(l, told?.since));
  const stored: StoredCoverage = earlier.length
    ? {
        ...all,
        lines: all.lines.map((l) =>
          earlier.includes(l) ? { ...l, released: true } : l,
        ),
      }
    : all;
  const reminder =
    told &&
    (await billedForEarlier(
      o.onClient,
      reads,
      issued,
      { entityId: entity.entityId, recordId },
      plan,
      all.lines,
      told,
    ));
  // RATE-START-1 B3: before any price is looked up, so the refusal is this one
  // and not a price that is missing under the earlier form.
  // EARLY-OUT-1: nor time counted from the other kind of start.
  const otherStart = countedFromOtherStart(
    stored.lines,
    chargesFromHandOver(plan),
  );
  const otherForm = [...otherFormLines(stored.lines, plan), ...otherStart];
  if (otherForm.some((line) => line.issued))
    throw formUnknown(
      plan.id,
      otherStart.some((line) => line.issued)
        ? 'counted it from another start'
        : 'priced it another way',
      !hasBillingStartedDays(plan),
    );
  // FEE-28-1: with a draft's time its percentages are drafted again too: one
  // left standing would hold the earlier rule's price list.
  const redraft = new Set(
    (otherForm.length
      ? stored.lines.filter(
          (line) =>
            otherForm.includes(line) || periodKind(line.occurrence) === 'time',
        )
      : []
    ).map((line) => line.lineId),
  );
  const states = await suppliedOnPage(o, stored.lines);
  // The quote under the caller's grants; then the review, first to
  // read the current fence, then against the coverage it implies.
  // Fix round 2 R3: the start the issued charges were worked out
  // from (the earliest period start of an issued line not released),
  // so either review's refusal names it as the way out (the quote
  // read finds it itself).
  const issuedStarts = stored.lines
    .filter((line) => line.issued && !line.released)
    .map((line) => Date.parse(line.periodStart));
  const issuedFrom = issuedStarts.length
    ? new Date(Math.min(...issuedStarts)).toISOString()
    : undefined;
  // The quote read names the issued start itself (fix round 3).
  const quote = await queryGateway.invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: b.quoteQueryId,
    arguments: quoteArguments,
  });
  const base = quote.records[0];
  if (
    quote.outcome !== 'exact' ||
    quote.records.length !== 1 ||
    base?.recordId !== recordId ||
    base.revision !== expectedRevision
  )
    refused('billing.sourceChanged');
  const reviewRequest = {
    view: view,
    definition,
    arguments: quoteArguments,
    result: quote,
    gateway: queryGateway,
  };
  const fenceOf = (
    x: Awaited<ReturnType<typeof billingServiceReview>>,
  ): BillingSourceFence => {
    if (x.kind !== 'review') throw unbound();
    const agreed = newestOnRecord(x.evidence.tables)?.version;
    return {
      recordId: x.source.recordId,
      revision: x.source.revision,
      cursor: x.use?.cursor ?? String(x.source.revision),
      ...(agreed !== undefined && { agreed }),
      ...(x.evidence.endedBy && { ends: x.evidence.endedBy.at ?? 'open' }),
      ...(x.source.parent && {
        parent: {
          recordId: x.source.parent.recordId,
          revision: x.source.parent.revision,
        },
      }),
    };
  };
  const first = await billingServiceReview(
    o.pool,
    reviewRequest,
    undefined,
    issuedFrom,
  );
  const current = fenceOf(first);
  if (first.kind !== 'review') throw unbound();
  plan = first.plan;
  // Whose rhythm it is, for a person who looks at one record; who may not read
  // that field of theirs is told only how often.
  const rhythmSaid =
    first.rhythm && o.saysRhythm
      ? rhythmSaidWords(
          first.rhythm,
          await mayReadRhythm(view, queryGateway, company, first.rhythm.by),
        )
      : undefined;
  // BILLING-SUPPLY-SEAM: what each component's line carries now, from
  // the plan by stable ID or from the billed record's STORED field at
  // the reviewed revision (never the request or the quote result).
  const classify = await draftLineClassifications(
    o.onClient,
    drafts.lines ?? [],
    entity,
    [
      tenantScope.tenantId,
      tenantScope.environmentId,
      recordId,
      company,
      current.revision,
    ],
  );
  const roleDeclared = item.posting?.counterRole.lineRoleFieldId !== undefined;
  // CREDIT-AHEAD-1: what the button's issued credits took back of a line counts
  // as not billed, so time that turns out longer is billed again. A credit by
  // hand lowers only what is given back: nobody said what it was for.
  // HIRE-CORRECT-1: under every rule, but for a line of a hand-over that was
  // taken back: all of it was too much, whoever credited it.
  // RHYTHM-CUSTOMER-1: also of a record that was billed ahead and is not now.
  const givesBack = mayGiveTimeBack(plan);
  const credits: LineCredits =
    givesBack || told?.again !== undefined
      ? await creditsByLine(
          o.onClient,
          reads,
          {
            invoiceEntityId: item.entityId,
            entityId: entity.entityId,
            recordId,
            givesBack,
            again: told?.again,
          },
          stored.lines,
        )
      : new Map();
  const ahead = givesBack ? credits : undefined;
  // CANCELLED-CHARGES-1: a draft that was made after the record was cancelled,
  // and still asks for days after it, is from before that was asked: it is
  // worked out anew. What the plan itself charges past the end is not such.
  const since = calledOffSince(first.evidence);
  const ended = first.evidence.serviceEnd;
  const past =
    since !== null &&
    (ended === null || Date.parse(ended) <= since) &&
    !plan.components.some(
      (c) =>
        ('timing' in c && c.timing?.earlyEnd === 'keepPaidPeriod') ||
        (c.kind === 'fixed' && c.minimumTerm !== undefined),
    )
      ? since
      : Infinity;
  const draftedPast = (line: StoredCoverage['lines'][number]) =>
    Date.parse(line.suppliedAt) >= past && Date.parse(line.periodEnd) > past;
  const kept: BillingCoverage = {
    revision: Number(held.revision),
    termPins: held.term_pins,
    pinsCustomerId: held.pins_customer,
    chargeSets: stored.sets.map((set) => ({
      chargeSetId: set.chargeSetId,
      cycleEnd: iso(set.cycleEnd),
    })),
    lines: stored.lines.map((line) => {
      const now = states.get(line.lineId);
      return {
        lineId: line.lineId,
        documentId: line.documentId,
        chargeSetId: line.chargeSetId,
        componentId: line.componentId,
        occurrence: line.occurrence,
        periodStart: iso(line.periodStart)!,
        periodEnd: iso(line.periodEnd)!,
        covers: line.covers,
        cents: String(
          BigInt(line.cents) - (credits.get(line.lineId)?.own ?? 0n),
        ),
        issued: line.issued,
        released: line.released,
        suppliedAt: line.suppliedAt,
        ...(beforeTakeBack(line, told?.since, told?.again) && {
          undone: true as const,
        }),
        // A draft line edited or archived by hand, or on a draft that
        // was archived or left draft: no longer what was supplied. Its
        // stored role or tax code differing from what the current plan
        // supplies is stale too (design read amendment 2a): the next
        // Generate re-drafts it, so one draft never carries a
        // component under two roles. So is one of the rule's earlier form.
        edited:
          !line.issued &&
          (redraft.has(line.lineId) ||
            draftedPast(line) ||
            !now ||
            now.archived ||
            now.documentArchived ||
            !now.documentDraft ||
            now.revision !== line.lineRevision ||
            (roleDeclared &&
              now.roleId !== (classify(line.componentId).roleId ?? null)) ||
            // SALES-TAX-T3A: a charge that names no code leaves it to a person.
            (issued.tax !== undefined &&
              classify(line.componentId).taxCode !== undefined &&
              // SALES-TAX-T4A: another code that stands with a person's reason
              // is no edit of what the button claimed.
              now.taxReason === null &&
              now.taxCode !== classify(line.componentId).taxCode) ||
            (classify(line.componentId).taxKind !== undefined &&
              now.taxKind !== classify(line.componentId).taxKind)),
        fence: line.fence,
      };
    }),
  };
  const pinned: BillingCoverage = {
    ...kept,
    termPins: usablePins(kept, current, first.evidence.tables),
  };
  const customerId = first.evidence.customerId;
  /** MONEY-ASKS-1: which issued lines a void left as not to be billed. They
   * count as billed for what their own days cost now, never for more: that is
   * nobody's to give back, on no bill and on no credit. Where that cannot be
   * told they count nothing: what the other bills are too high is then sure,
   * and what is left to bill is not, so none of it is drafted (`untold`). */
  const issuedNow = stored.lines.filter((l) => l.issued && !l.released);
  const letGo = await letGoOnPage(
    o.onClient,
    issuedNow.map((l) => l.lineId),
  );
  const waived: WaivedAsk | undefined = letGo.size
    ? {
        lines: liveCoverage(pinned, current).live.map((line) => ({
          ...line,
          waived: letGo.has(line.lineId),
        })),
      }
    : undefined;
  if (waived)
    await billingServiceReview(
      o.pool,
      reviewRequest,
      coverageEvidence(pinned, current, first.evidence.anchor, customerId),
      issuedFrom,
      undefined,
      waived,
    );
  const countsAs = (line: BillingCoverageLine) => {
    const now = waived?.counted?.get(line.lineId);
    return now === undefined ? line.cents : String(now ?? 0n);
  };
  const coverage: BillingCoverage = waived
    ? {
        ...pinned,
        lines: pinned.lines.map((line) => ({ ...line, cents: countsAs(line) })),
      }
    : pinned;
  const untold = [...(waived?.counted?.values() ?? [])].includes(null);
  const waivedLess = pinned.lines.flatMap((line) =>
    countsAs(line) === line.cents || waived?.counted?.get(line.lineId) === null
      ? []
      : (letGo.get(line.lineId) ?? []),
  );
  // Before any "nothing due": BATCH-251L B1.
  if (unaccountedLines(liveCoverage(coverage, current).live, plan).length)
    throw versionUnknown(plan.id);
  const storedIds = new Set(stored.lines.map((line) => line.lineId));
  const digest = billingPlanDigest(plan);
  const presses: ReadonlySet<string> = new Set(
    stored.sets.flatMap((set) =>
      set.planDigest === digest ? [set.pressId] : [],
    ),
  );
  const corrected =
    told?.corrected && told.booked
      ? { ...told, id: told.corrected, booked: told.booked }
      : // LOST-UNIT-1B: the agreed dates end with the loss, as if put right.
        first.evidence.noMinimum ||
          (await datesCorrected(
            o.onClient,
            view,
            reads.scope,
            { entityId: entity.entityId, recordId },
            plan,
          ))
        ? { id: recordId, booked: null, out: false, exchanged: false }
        : null;
  const lostThere = first.evidence.noMinimum === true;
  const correction = await afterCorrections();
  /** What was credited for a hand-over that was taken back is charged again with
   * the one that stands. A goodwill credit among it cannot be told apart, so the
   * amount is said on every draft of that charge, until an invoice that counted
   * the credit is issued, and again when that one is voided. Each bill keeps the
   * sum it counted (`credited`), so no day, clock or order of papers is asked. */
  const undone = new Map<string, { back: bigint; billed: bigint }>();
  for (const line of stored.lines) {
    const back = credits.get(line.lineId)?.own ?? 0n;
    if (back <= 0n || !ofEarlierBooking(line, told?.again)) continue;
    const had = undone.get(line.componentId) ?? { back: 0n, billed: 0n };
    undone.set(line.componentId, {
      back: had.back + back,
      billed: had.billed + BigInt(line.cents),
    });
  }
  /** What of it no issued invoice took up yet. */
  const notTakenUp = (componentId: string): bigint => {
    const taken = stored.lines.reduce((most, line) => {
      const counted = BigInt(line.fence.credited ?? '0');
      return line.issued &&
        !line.released &&
        line.componentId === componentId &&
        counted > most
        ? counted
        : most;
    }, 0n);
    const left = (undone.get(componentId)?.back ?? 0n) - taken;
    return left > 0n ? left : 0n;
  };
  const chargedAgain = (
    lines: readonly Pick<BillingCoverageLine, 'componentId'>[],
  ): string | undefined => {
    const again = [...undone].filter(
      ([componentId]) =>
        notTakenUp(componentId) > 0n &&
        lines.some((line) => line.componentId === componentId),
    );
    if (again.length && !o.invoicesSeen) return CHARGED_AGAIN_UNSEEN;
    return again.length
      ? `${money(again.reduce((sum, [id]) => sum + notTakenUp(id), 0n))} of the ${money(again.reduce((sum, [, one]) => sum + one.billed, 0n))} billed for the hand-over that was taken back was credited, so that time is charged again. If any of it was goodwill, change the amount on the draft.`
      : undefined;
  };
  /** HIRE-CORRECT-1: what is left for a person to do after the corrections of
   * this record's use or of the dates it is billed by. */
  async function afterCorrections() {
    const said: string[] = [];
    /** The drafted credits those words name, for a link to each. */
    const creditDrafts: { entityId: string; recordId: string }[] = [];
    const named = (of: Standing) => {
      for (const { entityId, recordId } of of.drafted ?? [])
        if (!creditDrafts.some((one) => one.recordId === recordId))
          creditDrafts.push({ entityId, recordId });
    };
    if (reminder) {
      named(reminder.standing);
      said.push(reminder.words);
    }
    const standing =
      corrected && (await standingOn(stored.lines, [corrected.id]));
    if (!corrected || !standing || !standing.invoices.length)
      return { tooMuch: undefined, said, creditDrafts };
    const balance = await chargeBalance(
      {
        currency: plan.currency,
        mark: handMark(corrected.id, plan.id),
        exchanged: corrected.exchanged,
        goesOn: corrected.out,
        givesBack,
      },
      standing,
      notBilledAgain(
        stored.lines.filter((l) => l.issued && !l.released),
        credits,
        letGo,
      ),
      () =>
        billingPlannedPrice(o.pool, reviewRequest, {
          record: {},
          since: told?.since,
          again: told?.again,
          booked: corrected.booked,
          byNow: corrected.out,
          // DATES-CREDIT-2: at the prices of the charge it is about to make, as
          // the form asks them: a draft from before a change counts no more.
          asCharged: () =>
            Promise.resolve({
              since: told?.since,
              again: told?.again,
              cursor: current.cursor,
            }),
        }),
      (period) =>
        periodInWords(b.agreedInterval!.zone, {
          periodStart: iso(period.periodStart)!,
          periodEnd: iso(period.periodEnd)!,
        }),
    );
    const { kind, words } = balanceWords(balance);
    if (
      kind === 'owed' ||
      kind === 'unknown' ||
      (kind === 'even' && balance.loose.length)
    )
      said.push(words);
    // CREDIT-AHEAD-1: time paid ahead is no more than the rule asks while it
    // goes on, and what it gives back afterwards it says itself.
    // LOST-UNIT-1B: what is billed past a loss is said with its invoice.
    const own =
      givesBack && !lostThere && (corrected.out || draftsAll(balance));
    if (kind === 'tooMuch' && !own) named(standing);
    return {
      tooMuch: kind === 'tooMuch' && !own ? words : undefined,
      said,
      creditDrafts,
    };
  }
  /** The charge set of the next Generate, against the coverage it finds.
   * `together`: the periods before it are drafted with it, on one invoice.
   * `withTime`: what the bills of its time say to a fee that goes with them. */
  const against = async (
    coverage: BillingCoverage,
    together = false,
    withTime?: FeeTurn,
  ) => {
    const prior = {
      ...coverageEvidence(coverage, current, first.evidence.anchor, customerId),
      ...(withTime && { withTime }),
    };
    const reviewed = await billingServiceReview(
      o.pool,
      reviewRequest,
      prior,
      issuedFrom,
    );
    if (
      reviewed.kind !== 'review' ||
      !sameFence(fenceOf(reviewed), current) ||
      reviewed.evidence.customerId !== customerId
    )
      refused('billing.sourceChanged');
    const outcome = reviewed.review;
    if (outcome.status === 'pendingReadings')
      refused('billing.pendingReadings');
    const due = outcome.status === 'due' ? outcome : undefined;
    refuseUnreadPauses(plan, reviewed.evidence, due?.quote.pendingReadings);
    // Too much is billed so far: it is said, and nothing more is billed here.
    const overBilled = 'overBilled' in outcome ? outcome.overBilled : undefined;
    const credited = (of: (line: BillingCoverageLine) => boolean) =>
      creditedOf(
        stored.lines.filter((line) =>
          liveCoverage(coverage, current).live.some(
            (kept) => kept.lineId === line.lineId && kept.issued && of(kept),
          ),
        ),
      );
    // While time goes on the next bills still take all of it off, so a credit
    // changes nothing there; once it has ended, a credit is what settles it.
    const tooMuch =
      overBilled && !overBilled.goesOn
        ? stillTooMuch(overBilled, await credited(() => true))
        : overBilled?.ended
          ? endedStillTooMuch(
              overBilled,
              await credited((line) => periodKind(line.occurrence) !== 'time'),
            )
          : overBilled;
    // BATCH-260: the same for a rule that does not say it itself: a line that
    // is too high is settled by the credits given for it.
    // CREDIT-AHEAD-1: a rule that gives time back is never refused for it.
    const unused = ahead && unusedTimeOf(reviewed.evidence, due, stored.lines);
    const back =
      unused &&
      unusedTimeCredits(
        unused.over,
        aheadLines(
          liveCoverage(coverage, current).live.filter(
            (line) => !letGo.has(line.lineId),
          ),
          stored.lines,
          ahead!,
        ),
      );
    const over =
      overBilled || unused ? [] : tooHighAtTheEnd(reviewed.evidence, due);
    let settled = unused !== undefined || over.length > 0;
    for (const line of over)
      settled &&=
        -BigInt(line.differenceCents) <=
        (await credited(
          ({ componentId, occurrence }) =>
            componentId === line.componentId && occurrence === line.occurrence,
        ));
    // HIRE-CORRECT-1: what a correction made too much is said with its amount
    // (`tooMuch`), and stops nothing that is still to bill.
    if (
      corrected &&
      due?.quote.lines.some((line) => BigInt(line.differenceCents) < 0n)
    )
      settled = true;
    // A re-reviewed cycle is already checkpointed (fix 1).
    const closed =
      !overBilled &&
      !settled &&
      !('waits' in outcome) &&
      // FEE-AT-28-1: what is charged once has no periods to have got through.
      !billedWithTime(plan) &&
      !!due?.cycle &&
      Date.parse(due.cycle.end) > Date.parse(prior.periodStart);
    // PAUSE-RENT-1: later time costs already what too much was billed before.
    const waits = 'waits' in outcome;
    // One place says what a credit beside down time means: the bills give the
    // time back, or charge it again, by themselves, and count no credit. Only
    // what no later bill takes off is the credit's to give.
    // CREDIT-AHEAD-1: a rule that gives time back counts its credits itself.
    const standing =
      reviewed.notCharged && !ahead ? await credited(() => true) : 0n;
    const twice =
      standing -
      BigInt(
        (overBilled?.goesOn ? overBilled.ended : overBilled?.cents) ?? '0',
      );
    const paused = !!reviewed.notCharged?.pauses.length;
    const asked = chargeSetOf(
      due?.quote.lines ?? [],
      closed,
      coverage,
      current,
      {
        start: reviewed.evidence.anchor,
        // Not known: the line then covers every day of its total.
        owed: (o.days && reviewed.owed) || (() => null),
      },
      settled || waits || overBilled !== undefined,
    );
    // MONEY-ASKS-1: more is left to bill, or it is the waived days: not told.
    const blocked = untold && asked.status === 'draft' && !!asked.lines.length;
    const set = blocked ? ({ status: 'nothingDue' } as const) : asked;
    if (set.status === 'refused') refused('billing.negativeDifference');
    const quantity = reviewed.evidence.bands[0]?.quantity;
    const again = invoicedForOther(plan, coverage, set, quantity);
    const sources = await sourceWords(
      o,
      plan,
      due?.quote.priceSources ?? [],
      reviewed.evidence.priced,
      customerId,
    );
    const notCharged = notChargedOn(
      { reviewed, set, coverage, current, stored: stored.lines },
      plan,
    );
    const liveLines = liveCoverage(coverage, current).live;
    const reasonsWith = (words: ReadonlyMap<string, string>) =>
      due
        ? chargeReasons(
            plan,
            due.quote,
            words,
            earlyHandOver(reviewed.evidence),
            notCharged,
            together
              ? []
              : liveLines.filter((line) => !storedIds.has(line.lineId)),
            liveLines,
            { now: quantity, days: billedQuantities(coverage), again },
          )
        : new Map<string, string>();
    return {
      plan,
      rhythm: rhythmSaid,
      coverage,
      storedLines: all.lines,
      states,
      current,
      classify,
      customerId,
      reviewed,
      due,
      closed,
      set,
      /** What of each part a credit gave back and this charge asks again. */
      credited: new Map(
        [...undone].map(([id, { back }]) => [id, String(back)] as const),
      ),
      reasons: reasonsWith(sources.page),
      // The line is stored and goes to the customer.
      lineReasons: reasonsWith(sources.line),
      again,
      runs: runDays(reviewed.evidence),
      quantity,
      presses,
      reviewStatus: outcome.status,
      next: 'next' in outcome ? outcome.next : undefined,
      // After a correction one sum says what is too much, and what is owed; a
      // rule that gives time back says what it gives (CREDIT-AHEAD-1).
      overBilled:
        correction.tooMuch ??
        (tooMuch && !corrected
          ? (paused ? overBilledByPauseWords : overBilledWords)(
              tooMuch,
              reachedPercentages(declaredPlan(plan)).length > 0,
            )
          : back?.credits.length
            ? unusedTimeWords({
                cents: String(back.credits.reduce((n, c) => n + c.cents, 0n)),
                ...unused!,
              })
            : undefined),
      unused: unused && { ...unused, ...back! },
      /** MONEY-ASKS-1: lines that were let go whose days cost less now. */
      waivedLess,
      byHand:
        [...correction.said, ...(blocked ? [WAIVED_UNTOLD] : [])].join(' ') ||
        undefined,
      /** LOST-UNIT-1B: it was lost before a minimum was reached. */
      minimum: reviewed.minimumDropped
        ? 'It was lost before a minimum of its price rule was reached, so that minimum is not charged: only the time up to the loss is. A person can bill more by hand.'
        : undefined,
      creditDrafts: correction.creditDrafts,
      chargedAgain: chargedAgain(set.status === 'draft' ? set.lines : []),
      /** The same of each draft that stands, for the list that shows it. */
      chargedAgainOn: new Map(
        [
          ...new Set(
            coverage.lines.flatMap((line) =>
              line.issued || line.released ? [] : [line.documentId],
            ),
          ),
        ].flatMap((id) => {
          const words = chargedAgain(
            coverage.lines.filter(
              (line) =>
                line.documentId === id && !line.issued && !line.released,
            ),
          );
          return words ? [[id, words] as const] : [];
        }),
      ),
      /** There is something to do that is no charge. */
      toDo: blocked || !!(correction.tooMuch ?? correction.said.length),
      /** The issued lines of an earlier booking of this record. */
      earlier: new Set(earlier.map((line) => line.lineId)),
      /** PAUSE-RENT-1: a credit beside down time, which no bill counts; after a
       * correction the one sum counts it. */
      creditedBeside:
        twice > 0n && !corrected
          ? o.invoicesSeen
            ? creditedBesidePauseWords(twice)
            : CREDITED_BESIDE_UNSEEN
          : undefined,
    };
  };
  await o.admit?.();
  return { ...(await against(coverage)), against };
}
/** The issued lines as the credit is laid onto them. */
const aheadLines = (
  live: readonly BillingCoverageLine[],
  stored: StoredCoverage['lines'],
  credits: LineCredits,
): readonly AheadLine[] =>
  live.flatMap((line) =>
    line.issued
      ? [
          {
            lineId: line.lineId,
            documentId: line.documentId,
            componentId: line.componentId,
            occurrence: line.occurrence,
            periodStart: line.periodStart,
            cents: BigInt(stored.find((s) => s.lineId === line.lineId)!.cents),
            ownCredits: credits.get(line.lineId)?.own ?? 0n,
            otherCredits: credits.get(line.lineId)?.other ?? 0n,
          },
        ]
      : [],
  );
/**
 * CREDIT-AHEAD-1: whether nothing later can use up time billed ahead. Time
 * billed by its use ends when every unit is back, whatever end was agreed (a
 * minimum term is charged at the return); only time billed by the agreed
 * dates ends with them.
 */
export function timeEnded({
  basis,
  bands,
  serviceEnd,
  asOf,
}: Pick<
  BillingQuoteEvidence,
  'serviceEnd' | 'asOf' | 'basis' | 'bands'
>): boolean {
  const past = (end: string | null) =>
    end !== null && Date.parse(end) <= Date.parse(asOf);
  return basis === 'actual'
    ? bands.every((band) =>
        band.intervals.every(
          (use) => use.id === committedIntervalId(band.id) || past(use.end),
        ),
      )
    : past(serviceEnd);
}
/**
 * CREDIT-AHEAD-1: what is billed above what the time costs, once a rule gives
 * it back; undefined when nothing is. `ended`: the time is over (every unit is
 * back, or the agreed end has passed), so nothing later can use it up.
 */
export function unusedTimeOf(
  evidence: Pick<
    BillingQuoteEvidence,
    'serviceEnd' | 'asOf' | 'basis' | 'bands'
  >,
  due:
    | {
        readonly quote: {
          readonly lines: readonly {
            readonly componentId: string;
            readonly occurrence: string;
            readonly differenceCents: string;
          }[];
        };
      }
    | undefined,
  stored: readonly Pick<
    StoredCoverage['lines'][number],
    'issued' | 'released' | 'fence'
  >[],
) {
  const over = (due?.quote.lines ?? []).flatMap((line) =>
    BigInt(line.differenceCents) < 0n
      ? [
          {
            componentId: line.componentId,
            occurrence: line.occurrence,
            cents: -BigInt(line.differenceCents),
          },
        ]
      : [],
  );
  if (!over.length) return undefined;
  const quantity = evidence.bands[0]?.quantity;
  return {
    over,
    ended: timeEnded(evidence),
    sameQuantity: stored.every(
      (line) =>
        !line.issued ||
        line.released ||
        line.fence.quantity === undefined ||
        quantity === undefined ||
        Number(line.fence.quantity) === Number(quantity),
    ),
  };
}
/**
 * BATCH-260: the lines for which more was issued than the whole service costs,
 * once it has ended and its last period is the one reviewed. Before that there
 * are none: later time may still cost what was issued, so a credit settles
 * nothing yet and Generate goes on refusing.
 */
export function tooHighAtTheEnd<
  Line extends { readonly differenceCents: string },
>(
  { serviceEnd, asOf }: Pick<BillingQuoteEvidence, 'serviceEnd' | 'asOf'>,
  due:
    | {
        readonly cycle: { readonly end: string } | null;
        readonly quote: { readonly lines: readonly Line[] };
      }
    | undefined,
): readonly Line[] {
  if (
    !due?.cycle ||
    serviceEnd === null ||
    Date.parse(serviceEnd) > Date.parse(asOf) ||
    Date.parse(due.cycle.end) < Date.parse(serviceEnd)
  )
    return [];
  return due.quote.lines.filter((line) => BigInt(line.differenceCents) < 0n);
}
/**
 * RATE-CARD-1: which rates each time charge used and why, by component and
 * occurrence, from the reviewed quote itself; empty for a rule of one price.
 * `planned` are lines of bills only worked out so far (the charge so far).
 */
function chargeReasons(
  plan: ChargePlan,
  quote: {
    readonly lines: readonly {
      readonly componentId: string;
      readonly occurrence: string;
      readonly entitlementCents: string;
      readonly allocatedCents: string;
      readonly differenceCents: string;
      readonly derivation: readonly unknown[];
      readonly servicePeriodStart: string;
      readonly servicePeriodEnd: string;
    }[];
    readonly timeWindows?: readonly (RatedTime & {
      readonly componentId: string;
      readonly occurrence: string;
    })[];
    readonly timeShares?: readonly (RatedShare & {
      readonly componentId: string;
      readonly occurrence: string;
    })[];
  },
  /** PRICE-KIND-1: which prices each charge used, said after its rates. */
  sources: ReadonlyMap<string, string>,
  early: ReturnType<typeof earlyHandOver>,
  /** PAUSE-RENT-1: by line, the time of it that is not charged, in words. */
  paused: ReadonlyMap<string, string>,
  planned: readonly BillingCoverageLine[],
  /** Every line that stands, `planned` ones too: whose days are billed. */
  live: readonly BillingCoverageLine[],
  invoiced: {
    readonly now: string | undefined;
    readonly days: readonly BilledQuantity[];
    readonly again: ReadonlyMap<string, string>;
  },
): ReadonlyMap<string, string> {
  const reasons = new Map<string, string>();
  const said =
    early && earlyChargeWords(early, plan.bindings!.agreedInterval!.zone);
  const several = (planPriceUnits(plan)?.length ?? 0) >= 2;
  const shares = quote.timeShares ?? [];
  const other = new Set(
    invoiced.days.flatMap((day) =>
      day.quantity !== null && !sameQuantity(day.quantity, invoiced.now)
        ? [reasonKey(day)]
        : [],
    ),
  );
  if (
    !several &&
    !plan.bindings?.serviceEnds &&
    !shares.length &&
    !said &&
    !sources.size &&
    !paused.size &&
    !invoiced.again.size
  )
    return reasons;
  const windows = quote.timeWindows ?? [];
  const time = new Set(
    plan.components.filter((c) => c.kind === 'time').map((c) => c.id),
  );
  const percentages = new Set(reachedPercentages(declaredPlan(plan)));
  for (const line of quote.lines) {
    const source = sources.get(reasonKey(line)) ?? '';
    // Which quantity invoiced days are charged for is said before all else,
    // then the time that is not charged (PAUSE-RENT-1).
    const lead = [
      invoiced.again.get(reasonKey(line)) ??
        (said && time.has(line.componentId) ? said : ''),
      paused.get(reasonKey(line)) ?? '',
    ]
      .filter(Boolean)
      .join(' ');
    // Its rates times the quantity of now are not what the days invoiced for
    // another one cost, so the sum is said and never that multiplication.
    if (time.has(line.componentId) && other.has(reasonKey(line))) {
      const changed =
        several && line.allocatedCents !== '0'
          ? quantityChangedWords(
              invoiced.now!,
              line.allocatedCents,
              line.differenceCents,
            )
          : '';
      // As many of them as there is room for, the first ones first.
      const words = [lead, changed, source].reduce((so, next) => {
        const both = [so, next].filter(Boolean).join(' ');
        return !so || both.length <= BILLING_LINE_WORDS_LIMIT ? both : so;
      }, '');
      if (words) reasons.set(reasonKey(line), words);
      continue;
    }
    const billed = {
      before: line.allocatedCents,
      now: line.differenceCents,
      planned: String(
        planned
          .filter(
            (p) =>
              p.componentId === line.componentId &&
              p.occurrence === line.occurrence,
          )
          .reduce((total, p) => total + BigInt(p.cents), 0n),
      ),
    };
    const room = BILLING_LINE_WORDS_LIMIT - (source ? source.length + 1 : 0);
    const counted = shares.filter(
      (share) =>
        share.componentId === line.componentId &&
        share.occurrence === line.occurrence,
    );
    const words = counted.length
      ? shareChargeWords(
          counted,
          {
            ...billed,
            live: live
              .filter(
                (one) =>
                  one.componentId === line.componentId &&
                  one.occurrence === line.occurrence,
              )
              .flatMap(coverSpans),
          },
          lead,
          room,
        )
      : percentages.has(line.componentId)
        ? // As for time: only a line that charges something says why.
          line.differenceCents === '0'
          ? null
          : percentageChargeWords(line, quote.lines, billed)
        : timeChargeWords(
            plan,
            windows.filter(
              (w) =>
                w.componentId === line.componentId &&
                w.occurrence === line.occurrence,
            ),
            billed,
            lead,
            room,
          );
    // TIME-PRICE-1: the bill of the period in which it ended says what ended it.
    const ended = serviceEndedWords(line, plan.bindings?.agreedInterval?.zone);
    const all = [words, ended, source].filter(Boolean).join(' ');
    if (all)
      reasons.set(
        reasonKey(line),
        all.length > BILLING_LINE_WORDS_LIMIT && words ? words : all,
      );
  }
  return reasons;
}
/** PRICE-KIND-1: which published prices each charge used, by component and
 * occurrence, with the names the person may read. */
async function sourceWords(
  { queryGateway, view, company }: ChargeReviewReads,
  plan: ChargePlan,
  sources: readonly PriceSource[],
  /** What the record has: named when the list's price is used instead. */
  thing: BillingQuoteEvidence['priced'],
  customerId: string,
): Promise<{
  readonly page: ReadonlyMap<string, string>;
  readonly line: ReadonlyMap<string, string>;
}> {
  const page = new Map<string, string>();
  const line = new Map<string, string>();
  const customer = () =>
    billedCustomerName(view, queryGateway, plan, customerId, company);
  for (const source of sources) {
    const component = plan.components.find((c) => c.id === source.componentId);
    const said = {
      ...source,
      offered: billingPeriods.filter(
        (period) =>
          component?.kind === 'time' &&
          component.rates[period] !== undefined &&
          !source.leftOut.includes(period),
      ),
    };
    const list = source.selector.kind === 'base';
    const names = await pricedNames(
      view,
      queryGateway,
      plan,
      company,
      list
        ? {
            ...(thing?.itemId && { itemId: thing.itemId }),
            ...(thing?.groupId && { groupId: thing.groupId }),
          }
        : source.selector,
      customer,
    );
    page.set(
      reasonKey(source),
      priceSourceWords(
        said,
        names,
        list
          ? noCloserWords(
              { item: !!thing?.itemId, group: !!thing?.groupId },
              names,
            )
          : '',
      ),
    );
    line.set(reasonKey(source), priceSourceOnInvoice(said, names));
  }
  return { page, line };
}
/**
 * PAUSE-RENT-1: hours a meter counts are told apart by a pause only where a
 * reading stands at its start and at its end. Without them the calculation
 * leaves the hours of the whole period out, which nobody would see on the bill,
 * so nothing is billed until the readings are there.
 */
export function refuseUnreadPauses(
  plan: ChargePlan,
  evidence: BillingQuoteEvidence,
  pending: readonly { readonly start: string; readonly end: string }[] = [],
) {
  const unread = unreadPauseEdges(plan, evidence, pending);
  if (unread.length) throw pauseNeedsReadings(evidence.zone, unread);
}

/**
 * PAUSE-RENT-1: what each drafted time line says of time that is not charged,
 * from the facts the review was rated on. A line that settles a pause entered
 * after an earlier bill says that too; whether it does is asked of the
 * calculation, never guessed. Empty for a use without a pause.
 */
function notChargedOn(
  {
    reviewed,
    set,
    coverage,
    current,
    stored,
  }: {
    readonly reviewed: Extract<
      Awaited<ReturnType<typeof billingServiceReview>>,
      { readonly kind: 'review' }
    >;
    readonly set: BillingChargeSet;
    readonly coverage: BillingCoverage;
    readonly current: BillingSourceFence;
    readonly stored: StoredCoverage['lines'];
  },
  plan: ChargePlan,
): ReadonlyMap<string, string> {
  const words = new Map<string, string>();
  const { notCharged, owed, owedUnpaused } = reviewed;
  if (!notCharged || set.status !== 'draft') return words;
  const time = new Set(
    plan.components.filter((c) => c.kind === 'time').map((c) => c.id),
  );
  const suppliedAt = new Map(stored.map((line) => [line.lineId, line]));
  const { live } = liveCoverage(coverage, current);
  for (const line of set.lines) {
    if (!time.has(line.componentId)) continue;
    const start = Date.parse(line.periodStart);
    const prior = live.filter(
      (one) =>
        one.componentId === line.componentId &&
        one.occurrence === line.occurrence,
    );
    const due = owed?.(line.componentId, line.occurrence, start) ?? null;
    const cost = (by: typeof owed) =>
      by?.(line.componentId, line.occurrence, Date.parse(line.periodEnd)) ??
      null;
    const now = cost(owed);
    const said = pausedChargeWords(
      notCharged,
      {
        spans: line.covers?.length
          ? coverSpans(line)
          : [[start, Date.parse(line.periodEnd)]],
        earlier: prior.flatMap((one) => {
          const kept = suppliedAt.get(one.lineId);
          return kept
            ? [{ spans: coverSpans(one), suppliedAt: iso(kept.suppliedAt)! }]
            : [];
        }),
        corrects:
          due !== null &&
          due !== prior.reduce((sum, one) => sum + BigInt(one.cents), 0n),
        samePrice: now !== null && now === cost(owedUnpaused),
      },
      plan.bindings!.agreedInterval!.zone,
    );
    if (said) words.set(reasonKey(line), said);
  }
  return words;
}
/** The charges the plan multiplies by the record's quantity. */
const byQuantity = (plan: ChargePlan): ReadonlySet<string> =>
  new Set(
    plan.components.flatMap((c) =>
      c.kind === 'time' || (c.kind === 'fixed' && c.perQuantity) ? [c.id] : [],
    ),
  );
/** REPEAT-BILL-1: per charge that bills invoiced days once more (a voided
 * invoice), which quantity that is for when the record has another one now. */
function invoicedForOther(
  plan: ChargePlan,
  coverage: BillingCoverage,
  set: ReturnType<typeof chargeSetOf>,
  now: string | undefined,
): ReadonlyMap<string, string> {
  const said = new Map<string, string>();
  if (set.status !== 'draft' || now === undefined) return said;
  const days = billedQuantities(coverage);
  const counted = byQuantity(plan);
  for (const line of set.lines) {
    const words =
      counted.has(line.componentId) &&
      billedQuantityWords(
        days.filter((day) => reasonKey(day) === reasonKey(line)),
        line.covers,
        now,
        plan.bindings!.agreedInterval!.zone,
      );
    if (words) said.set(reasonKey(line), words);
  }
  return said;
}

/** INVOICE-WORDS-1: the withdrawn line of the same charge and period. */
const replacedCharge = (
  line: {
    readonly componentId: string;
    readonly occurrence: string;
    readonly periodStart: string;
    readonly periodEnd: string;
  },
  withdrawn: readonly string[],
  stored: StoredCoverage['lines'],
  quantity: string | undefined,
  record: ReplacedLine['record'],
  /** The earlier use cursors since which another thing was handed over. */
  exchanged: ReadonlySet<string>,
  /** Whether its words name the thing that is hired. */
  names = false,
): ReplacedLine | undefined => {
  const was = stored.filter(
    (x) =>
      withdrawn.includes(x.lineId) &&
      x.componentId === line.componentId &&
      x.occurrence === line.occurrence &&
      Date.parse(x.periodStart) === Date.parse(line.periodStart) &&
      Date.parse(x.periodEnd) === Date.parse(line.periodEnd),
  );
  return was.length === 1
    ? {
        lineId: was[0]!.lineId,
        record,
        bills:
          was[0]!.fence.quantity === quantity &&
          !exchanged.has(was[0]!.fence.cursor)
            ? 'same'
            : 'another',
        // Its words are the rates used and why, never what is hired; those of
        // a line billed with its record name it.
        names,
      }
    : undefined;
};
/**
 * SALES-TAX-T4A: the one withdrawn line of the same charge whose time the new
 * line bills too, where its days changed (a return put right, an agreed end
 * moved). Two of them say nothing: no tax code is chosen between them.
 */
export const chargeGoesOnFrom = (
  line: {
    readonly componentId: string;
    readonly periodStart: string;
    readonly periodEnd: string;
  },
  withdrawn: readonly string[],
  stored: readonly {
    readonly lineId: string;
    readonly componentId: string;
    readonly periodStart: string;
    readonly periodEnd: string;
  }[],
): string | undefined => {
  const was = stored.filter(
    (x) =>
      withdrawn.includes(x.lineId) &&
      x.componentId === line.componentId &&
      Date.parse(x.periodStart) < Date.parse(line.periodEnd) &&
      Date.parse(line.periodStart) < Date.parse(x.periodEnd),
  );
  return was.length === 1 ? was[0]!.lineId : undefined;
};
/** EARLY-OUT-1: a plan whose service starts at an early hand-over. */
const chargesFromHandOver = (plan: ChargePlan) =>
  billingEvidenceQuery(plan.bindings?.arrearsSource)?.earlyHandOver ===
  'handOver';
const earlier = (a: string, b: string) =>
  Date.parse(a) < Date.parse(b) ? a : b;
/** TIME-PRICE-1: what Issue asks again of a rule that says what ends it. */
const headerFenceOf = ({
  m,
  reviewed,
}: {
  readonly m: {
    readonly entity: { readonly entityId: string };
    readonly recordId: string;
  };
  readonly reviewed: { readonly evidence: BillingQuoteEvidence };
}) => {
  const cell = endCellOf(
    { entityId: m.entity.entityId, recordId: m.recordId },
    reviewed.evidence.endedBy,
  );
  return cell ? { headerFence: [cell] } : {};
};
const reasonKey = (line: {
  readonly componentId: string;
  readonly occurrence: string;
}) => JSON.stringify([line.componentId, line.occurrence]);

/** The fence a drafted line keeps: time of a continuous window also keeps the
 * opening of the prices it was charged at. */
function lineFence(
  {
    plan,
    due,
    current: read,
    reviewed,
    coverage,
    set,
    credited,
  }: Pick<
    ReviewedBinding,
    'plan' | 'due' | 'current' | 'reviewed' | 'coverage' | 'set' | 'credited'
  >,
  componentId: string,
): BillingSourceFence {
  // EARLY-OUT-1: and the start its periods were counted from, always when a
  // corrected hand-over can move that, else when no line says it yet.
  const { anchor } = reviewed.evidence;
  const time =
    plan.components.find((c) => c.id === componentId)?.kind === 'time';
  const started: BillingSourceFence = {
    ...read,
    ...(chargesFromHandOver(plan)
      ? { startedAt: anchor }
      : agreedStartToKeep(
          coverage.lines,
          set.status === 'draft' ? set.lines : [],
          anchor,
        )),
    ...(credited.has(componentId) && { credited: credited.get(componentId)! }),
    // PRICE-DAYS-1: which way its days were counted.
    ...(time && hasBillingStartedDays(plan) && { startedDays: true as const }),
  };
  const pricedAt = time ? due?.quote.pricedAt : undefined;
  // RHYTHM-CUSTOMER-1: the form of the rule itself, whatever rhythm this record
  // is billed by: `otherFormLines` compares it with the rule as it is declared.
  const rule = declaredPlan(plan);
  const percentages = reachedPercentages(rule);
  const current: BillingSourceFence =
    pricedAt && hasBillingPriceReached(rule)
      ? {
          ...started,
          reached: true,
          ...(percentages.length && { percentages }),
        }
      : started;
  return pricedAt ? { ...current, pricedAt } : current;
}

type ReviewedBinding = Omit<
  Awaited<ReturnType<typeof reviewChargeBinding>>,
  'against'
>;

/** Every pin a review used, beside those kept for the same customer. The
 * review's own come last: a start put where a voided bill once stood is priced
 * by the bills that stand, not by that one. */
function mergedPins({
  coverage,
  customerId,
  due,
}: Pick<ReviewedBinding, 'coverage' | 'customerId' | 'due'>): Pins {
  const sameCustomer =
    coverage.pinsCustomerId === null || coverage.pinsCustomerId === customerId;
  const pins = new Map<string, Pins[number]>();
  for (const pin of [
    ...(sameCustomer ? coverage.termPins : []),
    ...(due?.quote.terms ?? []),
  ])
    pins.set(pin.opening, pin);
  return [...pins.values()].sort((a, c) =>
    a.opening < c.opening ? -1 : a.opening > c.opening ? 1 : 0,
  );
}

/**
 * RUNNING-CHARGE-2: the coverage a Generate that drafted `review` would leave
 * behind, as the next one would find it: its lines live, its stale lines
 * released, its closed cycle checkpointed and its pins kept. Null when that
 * Generate would write nothing, so nothing more is due. Never stored.
 */
export function coverageAfter(review: ReviewedBinding): BillingCoverage | null {
  const { coverage, set, closed, due, customerId } = review;
  if (set.status !== 'draft') return null;
  const chargeSetId = `next:${String(coverage.chargeSets.length)}`;
  const withdrawn = new Set(set.withdraw);
  return {
    revision: coverage.revision + 1,
    termPins: mergedPins(review),
    pinsCustomerId: customerId,
    chargeSets: [
      ...coverage.chargeSets,
      { chargeSetId, cycleEnd: closed ? due!.cycle!.end : null },
    ],
    lines: [
      ...coverage.lines.map((line) =>
        withdrawn.has(line.lineId) ? { ...line, released: true } : line,
      ),
      ...set.lines.map((line, k) => ({
        lineId: `${chargeSetId}:${String(k)}`,
        documentId: chargeSetId,
        chargeSetId,
        componentId: line.componentId,
        occurrence: line.occurrence,
        periodStart: line.periodStart,
        periodEnd: line.periodEnd,
        covers: line.covers,
        cents: line.cents,
        issued: false,
        released: false,
        fence: lineFence(review, line.componentId),
      })),
    ],
  };
}

/**
 * One Generate drafts one closed period, so a record two periods behind takes
 * two. This follows them all: each next review runs against the coverage the
 * one before would leave, until one would write nothing. A plan billed from
 * one period's meter readings stops at that period: the next one's readings
 * do not exist yet. `onePeriod` admits each next review.
 */
export async function untilNothingIsDue(
  review: Awaited<ReturnType<typeof reviewChargeBinding>>,
  onePeriod: () => Promise<void>,
  together = false,
): Promise<{
  readonly periods: readonly DraftedPeriod[];
  readonly next: ReviewedBinding['next'];
}> {
  const periods: DraftedPeriod[] = [];
  let next: ReviewedBinding = review;
  for (;;) {
    const coverage = coverageAfter(next);
    if (next.set.status === 'draft') periods.push({ ...next, set: next.set });
    if (
      !coverage ||
      review.plan.bindings?.arrearsSource?.kind === 'periodMeter'
    )
      return { periods, next: next.next };
    await onePeriod();
    next = await review.against(coverage, together);
  }
}
/**
 * FEE-AT-28-1: a fee that goes with the first bill of its time, asked once that
 * time is: what of it this press drafts. It is one charge and has one period.
 */
export async function feeWithTime(
  charge: Awaited<ReturnType<typeof reviewChargeBinding>>,
  time: readonly TimeBilled[],
): Promise<{
  readonly charge: Awaited<ReturnType<typeof reviewChargeBinding>>;
  readonly periods: readonly DraftedPeriod[];
}> {
  const turn = feeTurn(charge, time);
  const { against } = charge;
  const now = turn
    ? {
        ...(await against(
          withoutTimelessDraft(charge.coverage, time, turn),
          false,
          turn,
        )),
        against,
      }
    : charge;
  return {
    charge: now,
    periods: now.set.status === 'draft' ? [{ ...now, set: now.set }] : [],
  };
}
export type DraftedPeriod = Omit<ReviewedBinding, 'set'> & {
  readonly set: Extract<ReviewedBinding['set'], { readonly status: 'draft' }>;
};

/**
 * BILL-AT-CAP-1: Generate pressed for a record picked on a list. Then one
 * transaction drafts everything due, not one period; and it refuses a held
 * record (unless it is billed again on purpose), a draft a person changed,
 * and an amount other than the one the person saw. All of it is asked under
 * the record's own coverage lock, so no other press comes between.
 */
export interface ListPress {
  readonly again: boolean;
  /** As the list showed it, "1000.00". */
  readonly amount?: string;
  /** REPEAT-BILL-1, "Prepare what is due": as the daily run does it, one invoice
   * for each period. */
  readonly prepare?: true;
}
const listPress = new AsyncLocalStorage<ListPress>();

/** Runs one record's Generate as a press on a list; a refusal comes back in
 * words, so the other records go on. */
export async function pressedOnList<T>(
  press: ListPress,
  generate: () => Promise<T>,
): Promise<{ readonly done: T } | { readonly refused: string }> {
  try {
    return { done: await listPress.run(press, generate) };
  } catch (error) {
    return {
      refused:
        billingRefusalWords(error) ??
        'This could not be finished. Open the record and look at its invoices before you try again.',
    };
  }
}

/** Why Generate charges refused one record, as a sentence for a list of
 * several; null when the error is no answer of its own. */
export function billingRefusalWords(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  const message = error instanceof Error ? error.message : '';
  if (error instanceof BillingReviewRefusal && error.sentence)
    return error.sentence.replace(/^Nothing was drafted\. /u, '');
  const why = Object.hasOwn(REASONS, message)
    ? bindingRefusal(error)
    : code === 'SEMANTIC_OPERATION_INPUT_INVALID' && / /u.test(message)
      ? message
          .replace(/^billing\.[A-Za-z]+: /u, '')
          .replace(/^Nothing was drafted\. /u, '')
      : null;
  return (
    why && `${why.charAt(0).toUpperCase()}${why.slice(1).replace(/\.$/u, '')}.`
  );
}

/** What one press bills: a record by its own rules, or one line of it. */
interface ChargeMember {
  readonly entity: BilledEntity;
  readonly recordId: string;
  readonly revision: number;
  readonly bindings: ReturnType<typeof quoteBindings>;
  /** The name of a line; the record itself has none here. */
  readonly line?: string;
}
/** `platform.billing_page_facts` reads at most this many records. */
const PAGE_OF_FACTS = 50;
/** The most periods one press drafts for a record and all its lines. */
export const MOST_PERIODS_TOGETHER = 600;
const stillIssued = (
  lines: readonly { readonly issued: boolean; readonly released: boolean }[],
) => lines.some((line) => line.issued && !line.released);

/** A refusal about one line, naming it; any other error as it is. */
function lineRefused(error: unknown, name: string): unknown {
  const words = billingRefusalWords(error);
  if (words === null) return error;
  return Object.assign(
    new Error(`Nothing was drafted. ${name}: ${words}`, { cause: error }),
    { code: 'SEMANTIC_OPERATION_INPUT_INVALID' },
  );
}

/** DATES-CREDIT-2: what is invoiced too much, or still to be billed by hand, for
 * a person who may not read the invoices: no amount and no paper. */
const withoutInvoices = ({
  overBilled,
  byHand,
}: {
  readonly overBilled: string | undefined;
  readonly byHand: string | undefined;
}) => ({
  overBilled: overBilled && OVER_BILLED_UNSEEN,
  byHand: byHand && BY_HAND_UNSEEN,
});

/** What a press that is a step of another action says of one rule, and in
 * place of it to a person who may not read the invoices: each sentence its own,
 * so nobody reads that too much is billed where something is still to be billed.
 * That a minimum is not charged names no amount and no invoice. */
export const pressedWords = (
  {
    overBilled,
    byHand,
    minimum,
  }: {
    readonly overBilled: string | undefined;
    readonly byHand: string | undefined;
    readonly minimum: string | undefined;
  },
  line: string | null,
): readonly { readonly text: string; readonly plain: string }[] =>
  [
    [overBilled, OVER_BILLED_UNSEEN],
    [byHand, BY_HAND_UNSEEN],
    [minimum, minimum],
  ].flatMap(([words, plain]) =>
    words === undefined || plain === undefined
      ? []
      : [{ text: line === null ? words : `${line}: ${words}`, plain }],
  );

/** The lines taken off, on the first invoice that is written. */
const withTaken = <Invoice extends { readonly withdraw: readonly string[] }>(
  invoices: readonly (Invoice & {
    readonly supplies: readonly unknown[];
    readonly documentIds: readonly string[];
  })[],
  taken: readonly string[],
) =>
  !taken.length
    ? invoices
    : invoices.length
      ? invoices.map((invoice, k) =>
          k
            ? invoice
            : { ...invoice, withdraw: [...invoice.withdraw, ...taken] },
        )
      : [{ supplies: [], documentIds: [], withdraw: taken }];

function generateExecutor(
  ctx: PostgresCapabilityOperationExecutorContext,
): RegisteredCapabilityOperationExecutor {
  const plans = billingPlansIn(
    ctx.projection(PROJECTION_FAMILY_IDS.surfaceManifest).payload,
  );
  const storage = ctx.projection(PROJECTION_FAMILY_IDS.storageTarget)
    .payload as StorageTargetPayloadV1;
  const entityOf = (entityId: string) => billedEntity(storage, entityId);
  const bind = (op: string, read: string, entityId: string) =>
    chargeFamily(plans, storage, op, read, entityId);
  const replays = new WeakSet<object>();
  /** RENTAL-FORMS-1: requests that stop once their charges are worked out. */
  const previews = new WeakSet<object>();
  const executor: RegisteredCapabilityOperationExecutor = {
    capabilityId: BILLING_GENERATE_CAPABILITY,
    /**
     * What this Generate would draft now: the same request, run up to the
     * line before its first business write and rolled back whole (its
     * coverage rows and request key included), so the amounts a person reads
     * are the engine's own, worked out against what is already charged.
     */
    async previewTaskStep(request) {
      const { view, context, definition, readBackDefinition } = request;
      // PRICE-FORMS-2: asked after the preview, which waits for the coverage
      // lock an earlier try may still hold, so that try is over by then.
      const committed = async () =>
        request.retryOf !== undefined &&
        (await withTrustedRequestTransaction(
          ctx.pool,
          context,
          async (client) =>
            (
              await client.query(
                `SELECT FROM platform.semantic_operation_receipts r
                  WHERE (r.tenant_id,r.environment_id,r.action_id,r.idempotency_key,r.principal_id)=($1,$2,$3,$4,$5)`,
                [
                  context.tenantId,
                  context.environmentId,
                  definition.operationId,
                  request.retryOf,
                  context.principalId,
                ],
              )
            ).rowCount !== 0,
        ));
      const run = {
        view,
        context,
        definition,
        readBackDefinition,
        idempotencyKey: randomUUID(),
        input: {
          recordId: request.recordId,
          expectedRevision: request.expectedRevision,
        },
        inputDigest: chargeDigest([request.recordId, request.expectedRevision]),
        mayPrepareInCompany: async () => true,
      };
      const authorization = await executor.prepareAuthorization(run);
      if (authorization.legalEntityReadScopeIds[0] !== request.company)
        throw unbound();
      const previewed = {
        ...run,
        authorization,
        channel: 'UI' as const,
        policyVersion: '',
        policyEvaluatorVersion: SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION,
      };
      previews.add(previewed);
      try {
        await executor.execute(previewed);
      } catch (error) {
        if (await committed()) return null;
        if (error instanceof ChargesPreviewed)
          return { kind: 'preview', ...error.shown };
        const bound = bind(
          definition.operationId,
          readBackDefinition.queryId,
          readBackDefinition.sourceEntityId,
        );
        const planId = (bound.group[0] ?? bound.lines[0]!.group[0]!).plan.id;
        // One of several bindings is named already; a single one is named
        // here, so the person reads a sentence and never a code.
        const worded = Object.hasOwn(REASONS, (error as Error).message)
          ? bindingRefused(error, planId)
          : error;
        if (
          worded instanceof Error &&
          (worded as { code?: unknown }).code ===
            'SEMANTIC_OPERATION_INPUT_INVALID'
        )
          return { kind: 'refused', message: worded.message };
        throw error;
      }
      throw unbound();
    },
    async prepareAuthorization(r) {
      const i = r.input,
        q = r.readBackDefinition;
      if (
        !i ||
        typeof i !== 'object' ||
        !('recordId' in i) ||
        typeof i.recordId !== 'string' ||
        !('expectedRevision' in i) ||
        !Number.isSafeInteger(i.expectedRevision) ||
        Object.keys(i).length !== 2 ||
        q.queryType !== 'get' ||
        q.legalEntityScope?.cardinality !== 'exactlyOne'
      )
        throw unbound();
      const { entity, scopeColumn } = bind(
        r.definition.operationId,
        q.queryId,
        q.sourceEntityId,
      );
      // The company is the billed record's STORED company, never an input.
      // LOST-UNIT-1B: as a step of a list, in that list's own transaction.
      const scope = await withRecordWrite(
        ctx.pool,
        r.context,
        async (client) => {
          const receipt = await client.query<{ company: string }>(
            `
          SELECT i.metadata->'companyId'->>'value' AS company FROM platform.semantic_operation_receipts r
          JOIN platform.trust_action_invocations i USING(tenant_id,environment_id,invocation_id)
          WHERE (r.tenant_id,r.environment_id,r.action_id,r.idempotency_key,r.principal_id,r.input_digest)=($1,$2,$3,$4,$5,$6)`,
            [
              r.context.tenantId,
              r.context.environmentId,
              r.definition.operationId,
              r.idempotencyKey,
              r.context.principalId,
              r.inputDigest,
            ],
          );
          if (receipt.rows[0])
            return { company: receipt.rows[0].company, replay: true };
          const result = await withModuleRuntimeRole(client, () =>
            client.query<{ company: string }>(
              `SELECT ${scopeColumn} AS company FROM ${fulfillmentTable(entity)} WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL`,
              [r.context.tenantId, r.context.environmentId, i.recordId],
            ),
          );
          return { company: result.rows[0]?.company, replay: false };
        },
      );
      if (!scope.company) throw unbound();
      const authorization = {
        decisionInput: { legalEntityId: scope.company },
        legalEntityReadScopeIds: [scope.company],
        readBackArguments: {
          recordId: i.recordId,
          [q.legalEntityScope.operand.parameterId]: scope.company,
        },
      };
      if (scope.replay) replays.add(authorization);
      return authorization;
    },
    async execute(r) {
      const family = bind(
        r.definition.operationId,
        r.readBackDefinition.queryId,
        r.readBackDefinition.sourceEntityId,
      );
      const { group, documentEntityId, currency, entity } = family;
      const company = r.authorization.legalEntityReadScopeIds[0],
        i = r.input;
      if (
        !company ||
        !i ||
        typeof i !== 'object' ||
        !('recordId' in i) ||
        typeof i.recordId !== 'string' ||
        !('expectedRevision' in i) ||
        typeof i.expectedRevision !== 'number'
      )
        throw unbound();
      const recordId = i.recordId,
        expectedRevision = i.expectedRevision;
      const issued = receivableIssue(r.view, documentEntityId);
      // REPEAT-BILL-1: the daily run presses, and nobody is there to look.
      const run = whoActs(r.context).kind === 'scheduledRun';
      // Fix round 2 (B1) and its review's N4: known coverage is at most that
      // of a plan THIS Generate drafts. Never one merely declared (a binding
      // rolled back leaves its plan declared and its charges issued), nor one
      // bound for quotes only. `refuseChargedBefore` reads every other charge
      // of the record; `unaccountedLines` finds charges of a drafted plan ID
      // whose version has no such component (a review that finds nothing due
      // compares none).
      const quoteRequest = {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: r.readBackDefinition.queryId,
        arguments: r.authorization.readBackArguments,
      } as const;
      const bindings = quoteBindings(
        r.view,
        group,
        recordId,
        company,
        r.readBackDefinition,
      );
      const tenantScope = {
        tenantId: r.context.tenantId,
        environmentId: r.context.environmentId,
      };
      // INVOICE-WORDS-1: asked before the transaction opens, as Bill does.
      const linesReadable = await readableRecordTypes(
        r.view,
        ctx.queryGateway,
        company,
        [
          issued.item.entityId,
          issued.item.lines!.entityId,
          ...family.lines.map((table) => table.entity.entityId),
        ],
      );
      const invoicesReadable = [
        issued.item.entityId,
        issued.item.lines!.entityId,
      ].every((type) => linesReadable.has(type));
      const mutation = new PostgresTrustService(
        ctx.pool,
      ).executeIdempotentAcceptedMutation(
        r.context,
        await ctx.actorIssuer.issue(r.context),
        {
          actionId: r.definition.operationId,
          idempotencyKey: r.idempotencyKey,
          inputDigest: r.inputDigest,
          releaseContentHash: r.view.release.contentHash,
          releaseId: r.view.release.releaseId,
          pointerId: r.view.pointer.pointerId,
          fence: r.view.pointer.fence,
        },
        async (client) => {
          const scope = [r.context.tenantId, r.context.environmentId];
          // WRITE-FENCE-1: the trust service holds this generation already;
          // re-taken through the one fence (pilot-safe), never a raw lock.
          if (
            !(await holdBusinessWriteFence(client, {
              ...r.view.pointer,
              releaseId: r.view.release.releaseId,
            }))
          )
            throw unbound();
          // SEVERAL-UNITS-1: what is billed by this press: the record by its own
          // rules, then its lines by ID. Without lines there is one member, and
          // everything below is what it was.
          const together = family.lines.length > 0;
          const lockCoverage = async (
            entityId: string,
            of: string,
            planId: string,
          ) => {
            const row = await client.query<CoverageRow>(
              'SELECT * FROM platform.billing_coverage_lock($1,$2,$3,$4)',
              [company, entityId, of, planId],
            );
            if (!row.rows[0]) throw unbound();
            return row.rows[0];
          };
          // STAGE-BILLS-1: before the coverage, as a list of steps takes it.
          await lockCovers(client, r.view, scope, entity.entityId, recordId);
          // The record's row first, for every press of the record and whatever
          // else changes what its lines owe: whoever comes second finds the
          // first one's draft, and lines are read only once it is held.
          if (together)
            await lockCoverage(
              entity.entityId,
              recordId,
              r.definition.operationId,
            );
          const members: ChargeMember[] = bindings.length
            ? [{ entity, recordId, revision: expectedRevision, bindings }]
            : [];
          const removed: {
            entityId: string;
            recordId: string;
            plans: string[];
          }[] = [];
          for (const table of family.lines) {
            const found = await billedLines(
              client,
              r.view,
              table,
              { ...tenantScope, company },
              [recordId],
            );
            const plansOf = table.group.map(({ plan }) => plan.id);
            for (const line of found)
              if (line.archived)
                removed.push({
                  entityId: table.entity.entityId,
                  recordId: line.recordId,
                  plans: plansOf,
                });
              else
                members.push({
                  entity: table.entity,
                  recordId: line.recordId,
                  revision: line.revision,
                  bindings: quoteBindings(
                    r.view,
                    table.group,
                    line.recordId,
                    company,
                  ),
                  line: line.name,
                });
          }
          if (together) {
            if (
              members.filter(({ line }) => line !== undefined).length >
              MOST_LINES
            )
              refused(tooManyLines());
            members.sort((x, y) =>
              x.line === undefined || y.line === undefined
                ? Number(x.line !== undefined) - Number(y.line !== undefined)
                : x.recordId < y.recordId
                  ? -1
                  : 1,
            );
          }
          // Q1: the coverage row exists before it is locked. Every binding's
          // row is locked before anything is read, in the group's one order:
          // two presses queue here and never wait on each other in a circle.
          const heldOf = new Map<ChargeMember, CoverageRow[]>();
          for (const m of members) {
            const rows: CoverageRow[] = [];
            for (const { plan } of m.bindings)
              rows.push(
                await lockCoverage(m.entity.entityId, m.recordId, plan.id),
              );
            heldOf.set(m, rows);
          }
          /** All of it as of one moment, so a void is seen whole or not at all. */
          const readCoverage = async (
            keys: readonly (readonly [string, string, string])[],
          ): Promise<StoredCoverage[]> =>
            keys.length
              ? (
                  await client.query<{ state: StoredCoverage }>(
                    `SELECT platform.billing_coverage_state($1,k.entity,k.record,k.plan) AS state
                       FROM unnest($2::text[],$3::uuid[],$4::text[]) WITH ORDINALITY k(entity,record,plan,n) ORDER BY k.n`,
                    [
                      company,
                      keys.map(([type]) => type),
                      keys.map(([, record]) => record),
                      keys.map(([, , plan]) => plan),
                    ],
                  )
                ).rows.map(({ state }) => state)
              : [];
          const all = await readCoverage([
            ...members.flatMap((m) =>
              m.bindings.map(
                ({ plan }) => [m.entity.entityId, m.recordId, plan.id] as const,
              ),
            ),
            ...removed.flatMap((one) =>
              one.plans.map(
                (plan) => [one.entityId, one.recordId, plan] as const,
              ),
            ),
          ]);
          // MONEY-ASKS-1: a line a void let go keeps its unit billed and was
          // charged to nobody, so it stops no other unit.
          const letGo = together
            ? await letGoLines(
                client,
                all.flatMap(({ lines }) =>
                  lines.flatMap((line) =>
                    line.issued && !line.released ? [line.lineId] : [],
                  ),
                ),
              )
            : new Map<string, LetGoLine>();
          const standsIssued = (
            lines: readonly {
              readonly lineId: string;
              readonly issued: boolean;
              readonly released: boolean;
            }[],
          ) => stillIssued(lines.filter((line) => !letGo.has(line.lineId)));
          const billed = members.flatMap(({ recordId: id, line }) =>
            line === undefined ? [] : [{ recordId: id, name: line }],
          );
          const units = await usedUnits(
            client,
            r.view,
            company,
            r.definition.operationId,
            billed,
          );
          const names = together
            ? await readsOnHeldConnection(ctx.pool, r.context, client, () =>
                lineNames(r.view, ctx.queryGateway, company, billed, units),
              )
            : new Map<string, string>();
          const inReadingOrder = <T extends { readonly m: ChargeMember }>(
            some: readonly T[],
          ): readonly T[] =>
            together
              ? some
                  .map((one) => ({
                    one,
                    name: names.get(one.m.recordId) ?? null,
                  }))
                  .sort(byLineName)
                  .map(({ one }) => one)
              : some;
          // BILL-AT-CAP-1: a press on a list drafts every period due, together.
          // LOST-UNIT-1B: and so does a step of an action, which also says what
          // is billed too much and goes on.
          const step = recordWriterAttempt(ctx.pool, r.context)?.whole === true;
          const press = previews.has(r)
            ? undefined
            : (listPress.getStore() ?? (step ? { again: true } : undefined));
          // REPEAT-BILL-1: prepared, by the run or by a person for all that is due.
          const each = run || press?.prepare === true;
          const readsOf = (
            m: Pick<ChargeMember, 'entity' | 'recordId' | 'revision'>,
          ): ChargeReviewReads => ({
            pool: ctx.pool,
            queryGateway: ctx.queryGateway,
            view: r.view,
            storage,
            issued,
            entity: m.entity,
            company,
            recordId: m.recordId,
            expectedRevision: m.revision,
            tenantScope,
            days: true,
            saysRhythm: true,
            invoicesSeen: invoicesReadable,
            precondition: r.definition.precondition,
            onClient: (run) => run(client),
          });
          // The stage of the record itself, also when only its lines are billed.
          if (together)
            await refuseStoppedCharge(
              readsOf({ entity, recordId, revision: expectedRevision }),
            );
          // Of lines a removed one leaves a draft by itself; an issued bill of
          // it stays (it could not have been removed).
          const openLines = (states: readonly StoredCoverage[]) =>
            states.flatMap(({ lines }) =>
              lines.filter((line) => !line.issued && !line.released),
            );
          let at = members.reduce((n, m) => n + m.bindings.length, 0);
          const leftWithout: {
            readonly recordId: string;
            readonly lines: StoredCoverage['lines'];
          }[] = removed.map((one) => ({
            recordId: one.recordId,
            lines: openLines(all.slice(at, (at += one.plans.length))),
          }));
          const leftOut: {
            name: string;
            why: string;
            about: readonly string[];
          }[] = [];
          /** What keeps a list or a run from billing a record or a line. */
          let known: Promise<ReadonlyMap<string, PageFact>> | undefined;
          const factsOf = async () => {
            const facts = new Map<string, PageFact>();
            const types = new Set(members.map((m) => m.entity));
            for (const type of types) {
              const of = members.filter((m) => m.entity === type);
              for (let k = 0; k < of.length; k += PAGE_OF_FACTS) {
                const some = of.slice(k, k + PAGE_OF_FACTS);
                for (const [id, fact] of await billingPageFacts(
                  client,
                  r.view,
                  storage,
                  issued,
                  tenantScope,
                  {
                    company,
                    entityId: type.entityId,
                    records: some.map((m) => m.recordId),
                    zone: some[0]!.bindings[0]!.plan.bindings!.agreedInterval!
                      .zone,
                  },
                  true,
                ))
                  facts.set(id, fact);
              }
            }
            return facts;
          };
          const refuseHeld = async (m: ChargeMember) => {
            if (!(press || each)) return;
            const fact = (await (known ??= factsOf())).get(m.recordId);
            if (!fact) throw unbound();
            if (fact.hold && !press?.again) refused(fact.hold);
            // LOST-UNIT-1B: an action shows what it leaves on such a draft and
            // what it drafts anew before the yes, as Generate on the record does.
            if (fact.touched && !step) refused(fact.touched);
          };
          let periodsTogether = MOST_PERIODS_TOGETHER;
          /** One member's charges, reviewed as those of a record always were. */
          const reviewMember = async (
            m: ChargeMember,
            stored: readonly StoredCoverage[],
            /** FEE-AT-28-1: what this press bills of the record's lines. */
            ofLines: readonly TimeBilled[],
          ) => {
            const held = heldOf.get(m)!;
            const reads = readsOf(m);
            const readsBy = (plan: ChargePlan): ChargeReviewReads => ({
              ...reads,
              precondition: stagesOf(plan, r.definition.precondition),
            });
            const groupIds = m.bindings.map(({ plan }) => plan.id);
            for (const { plan } of m.bindings)
              await refuseStoppedCharge(readsBy(plan));
            // Fix 6, BILLING-FOLLOWUPS-1: the record's live charges under plans
            // this Generate does not draft (a rule rolled back or replaced). It
            // stops only when a live charge is for work another plan here would
            // bill again; a fee whose rule is gone leaves the time billable.
            const others = unknownCoveragePlans(
              stored[0]!.livePlans,
              new Set(groupIds),
            );
            const left = await readCoverage(
              others.map(
                (plan) => [m.entity.entityId, m.recordId, plan] as const,
              ),
            );
            const leftLines = left.flatMap((s, k) =>
              storedCharges(s, others[k]!),
            );
            const allLines = [
              ...stored.flatMap((s, k) => storedCharges(s, groupIds[k]!)),
              ...leftLines,
            ];
            const drafted = m.bindings.map((g) => g.plan);
            // One binding keeps its own refusal; of several, it is named. For a
            // run it always is: an error without words would be tried again as a
            // fault of the machinery (`operationFaultOf`).
            const named = (error: unknown, planId: string) =>
              m.bindings.length > 1 || run || together
                ? bindingRefused(error, planId)
                : error;
            await refuseChargedBefore(reads, allLines, drafted);
            const charges: Awaited<ReturnType<typeof reviewChargeBinding>>[] =
              [];
            for (const [k, binding] of m.bindings.entries())
              try {
                // GENERATE-POOL-1: the quote is read on this connection. A
                // second one, asked for while this one is held, never comes
                // when as many people press as the pool has connections.
                charges.push(
                  await readsOnHeldConnection(ctx.pool, r.context, client, () =>
                    reviewChargeBinding(
                      readsBy(binding.plan),
                      binding,
                      held[k]!,
                      stored[k]!,
                    ),
                  ),
                );
              } catch (error) {
                throw m.line !== undefined &&
                  leftOutWhy(error, null, standsIssued(allLines)) !== null
                  ? error
                  : named(error, binding.plan.id);
              }
            const { customerId, current } = charges[0]!;
            if (
              charges.some(
                (c) =>
                  c.customerId !== customerId ||
                  c.current.revision !== current.revision,
              ) ||
              // A line is billed by the record it was read with.
              (m.line !== undefined &&
                current.parent?.revision !== expectedRevision)
            )
              refused('billing.sourceChanged');
            await refuseHeld(m);
            const planned: {
              readonly charge: (typeof charges)[number];
              readonly periods: readonly DraftedPeriod[];
            }[] = [];
            let periodsLeft = MOST_PERIODS;
            for (const charge of charges)
              planned.push({
                charge,
                // FEE-AT-28-1: a fee that goes with its time is asked after it.
                periods: billedWithTime(charge.plan)
                  ? []
                  : !(press || each)
                    ? charge.set.status === 'draft'
                      ? [{ ...charge, set: charge.set }]
                      : []
                    : // GENERATE-POOL-1: these reviews read on this connection too.
                      (
                        await readsOnHeldConnection(
                          ctx.pool,
                          r.context,
                          client,
                          () =>
                            untilNothingIsDue(
                              charge,
                              () =>
                                periodsLeft-- <= 0
                                  ? refused(
                                      `More than ${String(MOST_PERIODS)} billing periods are not billed yet. Generate its charges on the record first.`,
                                    )
                                  : together && periodsTogether-- <= 0
                                    ? refused(
                                        `More than ${String(MOST_PERIODS_TOGETHER)} billing periods of this record and its lines are not billed yet. Open it and press Generate charges there: each press bills the next period of every line.`,
                                      )
                                    : Promise.resolve(),
                              true,
                            ),
                        )
                      ).periods,
              });
            if (each)
              for (const [k, { charge, periods }] of planned.entries())
                planned[k] = {
                  charge,
                  periods: preparedPeriods(periods),
                };
            const time = [...ofLines, ...timeBilled(planned, endOfPeriod)];
            if (feesWithTime(m.bindings))
              for (const [k, { charge }] of planned.entries()) {
                if (!billedWithTime(charge.plan)) continue;
                const fee = await readsOnHeldConnection(
                  ctx.pool,
                  r.context,
                  client,
                  () => feeWithTime(charge, time),
                ).catch((error: unknown) => {
                  throw named(error, charge.plan.id);
                });
                charges[k] = fee.charge;
                planned[k] = fee;
              }
            // Review B1: no day an earlier rule billed is billed again, at
            // whatever kind of price: asked of every period this would draft.
            await refuseChargedBefore(reads, allLines, drafted, {
              reviews: planned.map(
                ({
                  charge: { plan, set, runs, quantity, presses },
                  periods,
                }) => ({
                  plan,
                  quantity,
                  presses,
                  runs,
                  lines: periods.flatMap((period) => period.set.lines),
                  withdraw: set.status === 'draft' ? set.withdraw : [],
                }),
              ),
              current,
            });
            return {
              m,
              charges,
              leftLines,
              time,
              drafting: planned.flatMap(({ periods }) => periods),
            };
          };
          const reviews: Awaited<ReturnType<typeof reviewMember>>[] = [];
          const once = readsOnce();
          at = 0;
          const asked = members.map((m) => ({
            m,
            stored: all.slice(at, (at += m.bindings.length)),
          }));
          // FEE-AT-28-1: a fee of the record goes with the first bill of any of
          // its lines, so they are asked before it.
          if (together && feesWithTime(bindings))
            asked.sort(
              (x, y) =>
                Number(x.m.line === undefined) - Number(y.m.line === undefined),
            );
          for (const { m, stored } of asked) {
            const ofLines =
              m.line === undefined ? reviews.flatMap(({ time }) => time) : [];
            try {
              const review = await (together
                ? once(() => reviewMember(m, stored, ofLines))
                : reviewMember(m, stored, ofLines));
              reviews.push(review);
              // Not due yet, and why: it is not out, and is named like the rest.
              if (
                m.line !== undefined &&
                !review.drafting.length &&
                m.bindings.some(({ plan }) => billsUse(plan)) &&
                !units.some((unit) => unit.record === m.recordId)
              )
                leftOut.push({
                  name: names.get(m.recordId)!,
                  why: NOT_HANDED_OVER,
                  about: [m.entity.entityId],
                });
            } catch (error) {
              if (m.line === undefined) throw error;
              const name = names.get(m.recordId)!;
              const why = leftOutWhy(
                error,
                stoppedSentence(error),
                standsIssued(stored.flatMap(({ lines }) => lines)),
              );
              if (why === null) throw lineRefused(error, name);
              // It holds up nobody: what stands of it on a draft comes off,
              // and it is named.
              leftOut.push({
                name,
                why,
                // What such a refusal says of the invoices is for who may read
                // them, whoever reads this note later.
                about: [
                  m.entity.entityId,
                  ...(invoicesReadable && error instanceof BillingReviewRefusal
                    ? [issued.item.entityId, issued.item.lines!.entityId]
                    : []),
                ],
              });
              const standing = openLines(stored);
              if (!standing.length) continue;
              await refuseHeld(m).catch((held: unknown) => {
                throw lineRefused(held, name);
              });
              leftWithout.push({ recordId: m.recordId, lines: standing });
            }
          }
          reviews.sort((x, y) => members.indexOf(x.m) - members.indexOf(y.m));
          const charges = reviews.flatMap((review) => review.charges);
          const customerId = charges[0]?.customerId;
          if (charges.some((c) => c.customerId !== customerId))
            refused('billing.sourceChanged');
          // A draft that carries a charge no rule refreshes takes no new line:
          // once the record changes that charge can no longer be issued, and
          // it would hold back every line beside it.
          const heldBack = new Set(
            reviews.flatMap(({ leftLines }) =>
              leftLines
                .filter((l) => !l.issued && !l.released)
                .map((l) => l.documentId),
            ),
          );
          const drafting = reviews.flatMap((review) => review.drafting);
          const taken = leftWithout.flatMap(({ lines }) => lines);
          if (previews.has(r))
            throw new ChargesPreviewed(
              inReadingOrder(reviews).flatMap(({ m, charges }) =>
                charges.map((charge) => ({
                  ...charge,
                  ...(!invoicesReadable && withoutInvoices(charge)),
                  ...(m.line !== undefined && {
                    line: names.get(m.recordId)!,
                  }),
                })),
              ),
              together
                ? { currency, leftOut: leftOut.sort(byLineName), taken }
                : undefined,
            );
          if (press) {
            const amount = centsText(
              drafting.reduce(
                (sum, { set }) =>
                  set.lines.reduce((s, line) => s + BigInt(line.cents), sum),
                0n,
              ),
            );
            if (press.amount !== undefined && amount !== press.amount)
              refused(
                `The amount is ${currency} ${amount} now, not ${currency} ${press.amount}. Look at it again.`,
              );
          }
          if (each)
            for (const [id, withdraw] of [
              ...reviews.map(
                ({ m, drafting }) =>
                  [
                    m.recordId,
                    drafting.flatMap(({ set }) => set.withdraw),
                  ] as const,
              ),
              ...leftWithout.map(
                ({ recordId: id, lines }) =>
                  [id, lines.map(({ lineId }) => lineId)] as const,
              ),
            ])
              await refuseAnothersDraft(client, r, company, id, withdraw);
          const status = drafting.length ? 'draft' : 'nothingDue';
          // Of a line of the record, with its name.
          const told = reviews.flatMap(({ m, charges }) =>
            charges.flatMap((charge) =>
              pressedWords(
                charge,
                m.line === undefined ? null : names.get(m.recordId)!,
              ),
            ),
          );
          const other = new Set(
            drafting.flatMap(({ again }) => [...again.values()]),
          );
          let documentId: string | null = null;
          let dropped = NOTHING_DROPPED;
          let afterReceipt;
          if (drafting.length || taken.length) {
            // Fix 4: only a live draft of the same counterparty, currency and
            // company takes the new lines (a draft whose lines are being
            // withdrawn included: the refresh re-drafts onto it). Every
            // binding's drafts are offered, so all their charges share one.
            const candidates = new Map<
              string,
              {
                documentId: string;
                counterpartyId: string;
                currency: string;
                companyId: string;
              }
            >();
            for (const { coverage, states } of charges)
              for (const line of coverage.lines) {
                const now = states.get(line.lineId);
                if (
                  line.issued ||
                  line.released ||
                  !now ||
                  !now.documentDraft ||
                  now.documentArchived ||
                  heldBack.has(line.documentId) ||
                  candidates.has(line.documentId)
                )
                  continue;
                candidates.set(line.documentId, {
                  documentId: line.documentId,
                  counterpartyId: now.counterpartyId,
                  currency: now.currency,
                  companyId: now.company,
                });
              }
            const supplies = reviews.flatMap(({ m, drafting }) =>
              drafting.map((c) => ({
                ...c,
                m,
                lines: c.set.lines.map((line) => ({
                  ...line,
                  lineId: randomUUID(),
                })),
                sources: [
                  {
                    entityId: m.entity.entityId,
                    recordId: m.recordId,
                    revision: c.current.revision,
                  },
                  ...(c.reviewed.source.parent
                    ? [
                        {
                          entityId: c.reviewed.source.parent.entityId,
                          recordId: c.reviewed.source.parent.recordId,
                          revision: c.reviewed.source.parent.revision,
                        },
                      ]
                    : []),
                ],
              })),
            );
            // One supply writes the same fields on every line; a charge whose
            // rule names none leaves them blank.
            const wordsFields = [
              ...new Set(
                drafting.flatMap(
                  ({ plan }) => plan.bindings?.drafts?.wordsFieldId ?? [],
                ),
              ),
            ];
            // INVOICE-WORDS-1: another machine handed over for the first one
            // leaves the billed record as it was; the use record tells.
            const exchanged = new Map<string, Set<string>>();
            const ruleOf = (m: ChargeMember, plan: ChargePlan) =>
              JSON.stringify([m.recordId, plan.id]);
            for (const { m, plan, reviewed, set, storedLines } of supplies) {
              const { use } = reviewed;
              const since = new Set<string>();
              exchanged.set(ruleOf(m, plan), since);
              for (const cursor of new Set(
                !use
                  ? []
                  : storedLines
                      .filter((line) => set.withdraw.includes(line.lineId))
                      .map((line) => line.fence.cursor)
                      .filter((cursor) => cursor !== use.cursor),
              ))
                if (
                  !(await serviceUseSameThings(use!.binding)?.(
                    client,
                    r.view.release.releaseId,
                    r.view.pointer.fence,
                    use!,
                    cursor,
                  ))
                )
                  since.add(cursor);
            }
            const suppliedOf = (some: readonly (typeof supplies)[number][]) =>
              some.flatMap(
                ({
                  m,
                  plan,
                  current,
                  classify,
                  lines,
                  lineReasons,
                  set,
                  storedLines,
                  quantity,
                }) =>
                  lines.map((line) => {
                    const { roleId, taxCode, taxKind } = classify(
                      line.componentId,
                    );
                    // A blank stored code is refused by name, nothing drafted.
                    if (taxCode === null) {
                      const blank = refusal('billing.lineTaxCodeMissing');
                      throw m.line !== undefined
                        ? lineRefused(
                            bindingRefused(blank, plan.id),
                            names.get(m.recordId)!,
                          )
                        : m.bindings.length > 1 || run
                          ? bindingRefused(blank, plan.id)
                          : blank;
                    }
                    return {
                      lineId: line.lineId,
                      cents: line.cents,
                      replaces: replacedCharge(
                        line,
                        set.withdraw,
                        storedLines,
                        quantity,
                        {
                          entityId: m.entity.entityId,
                          recordId: m.recordId,
                          revision: current.revision,
                        },
                        exchanged.get(ruleOf(m, plan))!,
                        // SEVERAL-UNITS-1: a line's words say which unit.
                        m.line !== undefined,
                      ),
                      goesOnFrom: chargeGoesOnFrom(
                        line,
                        set.withdraw,
                        storedLines,
                      ),
                      ...(roleId !== undefined && { roleId }),
                      ...(taxCode !== undefined && { taxCode }),
                      ...(taxKind !== undefined && { taxKind }),
                      ...(wordsFields.length && {
                        cells: wordsFields.map((fieldId) => ({
                          fieldId,
                          value:
                            plan.bindings?.drafts?.wordsFieldId !== fieldId
                              ? null
                              : m.line === undefined
                                ? (lineReasons.get(reasonKey(line)) ?? null)
                                : unitWords(
                                    names.get(m.recordId)!,
                                    periodInWords(
                                      plan.bindings.agreedInterval!.zone,
                                      line,
                                    ),
                                    lineReasons.get(reasonKey(line)),
                                  ),
                        })),
                      }),
                    };
                  }),
              );
            const withdraw = [
              ...supplies.flatMap(({ set }) => set.withdraw),
              ...taken.map(({ lineId }) => lineId),
            ];
            // A person's press puts everything onto one invoice; what is
            // prepared is one for each period, the oldest first.
            /** For a record and its lines: which day a period ends on, and the
             * draft that was prepared for that day before. */
            const daysOfDrafts = async () => {
              const standing = reviews.flatMap(({ m, charges }) =>
                charges.flatMap(({ coverage, set }) =>
                  coverage.lines
                    .filter(
                      (line) =>
                        !line.issued &&
                        !line.released &&
                        candidates.has(line.documentId) &&
                        !(
                          set.status === 'draft' &&
                          set.withdraw.includes(line.lineId)
                        ),
                    )
                    .map((line) => ({ line, of: m.recordId })),
                ),
              );
              const of = await businessDays(client, company, [
                ...supplies.map(endOfSupply),
                ...standing.map(({ line }) => Date.parse(line.periodEnd)),
              ]);
              const days = new Map<string, string>();
              for (const id of new Set(standing.map((one) => one.of))) {
                const ours = await preparedLinesOf(client, r, company, id);
                for (const { line, of: whose } of standing)
                  if (whose === id && ours.has(line.lineId))
                    days.set(of(Date.parse(line.periodEnd)), line.documentId);
              }
              return { of, standing: days };
            };
            const invoices = each
              ? withTaken(
                  invoicePerPeriod(
                    supplies,
                    new Set(candidates.keys()),
                    together ? await daysOfDrafts() : undefined,
                  ),
                  taken.map(({ lineId }) => lineId),
                )
              : [
                  {
                    supplies,
                    documentIds: [...candidates.keys()],
                    withdraw,
                  },
                ];
            const documentDate =
              each && charges.length
                ? await companyDayOf(
                    client,
                    company,
                    charges[0]!.reviewed.evidence.asOf,
                  )
                : undefined;
            const said = new Map<string, WordsSaid>();
            const documentOf = new Map<object, string | null>();
            for (const invoice of invoices) {
              const written = await writeSuppliedDraft(client, {
                storage,
                catalog: r.view.projections.operation.payload,
                issue: issued,
                ...tenantScope,
                company,
                // Without a charge nothing is addressed to anybody: lines only
                // come off.
                counterpartyId: customerId ?? '',
                currency,
                documentId: reusableDraft(
                  invoice.documentIds.map((id) => candidates.get(id)!),
                  {
                    counterpartyId: customerId ?? '',
                    currency,
                    companyId: company,
                  },
                ),
                lines: suppliedOf(
                  inReadingOrder<(typeof supplies)[number]>(invoice.supplies),
                ),
                withdraw: invoice.withdraw,
                claims: claimsOf(r.view, [
                  ...supplies.flatMap(({ storedLines }) => storedLines),
                  ...taken,
                ]),
                documentDate,
              });
              dropped = alsoDropped(dropped, written.wordsDropped);
              for (const [lineId, words] of written.said)
                said.set(lineId, words);
              for (const supply of invoice.supplies)
                documentOf.set(supply, written.documentId);
              documentId ??= written.documentId;
            }
            // The sources, after the draft header (the document core's lock
            // order: header, sources, then service-use cursors).
            // SEVERAL-UNITS-1: each once, every line by ID and then what they
            // belong to, as every writer of a line and its record does
            // (ADR-0094 point 9), so none of them waits in a circle.
            const sources = new Map<
              string,
              (typeof supplies)[number]['sources'][number]
            >();
            for (const parent of [false, true])
              for (const { sources: own, m } of supplies)
                for (const source of own) {
                  if ((source.recordId !== m.recordId) !== parent) continue;
                  const key = `${source.entityId} ${source.recordId}`;
                  if ((sources.get(key) ?? source).revision !== source.revision)
                    refused('billing.sourceChanged');
                  sources.set(key, source);
                }
            if (together) {
              // The record itself last, also when a charge of its own is here.
              const key = `${entity.entityId} ${recordId}`;
              sources.delete(key);
              sources.set(key, {
                entityId: entity.entityId,
                recordId,
                revision: expectedRevision,
              });
            }
            for (const source of sources.values()) {
              const owner = entityOf(source.entityId);
              const row = await withModuleRuntimeRole(client, () =>
                client.query(
                  `SELECT 1 FROM ${fulfillmentTable(owner)} WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND ${identifier(owner.legalEntity!.column)}=$4 AND revision=$5 AND archived_at IS NULL FOR SHARE`,
                  [...scope, source.recordId, company, source.revision],
                ),
              );
              if (row.rowCount !== 1) refused('billing.sourceChanged');
            }
            // Every use cursor of the press in ONE call for each provider,
            // which locks them all in its own order.
            const uses = useFencesTogether(
              supplies.flatMap(({ reviewed }) => reviewed.use ?? []),
            );
            if (!uses) refused('billing.sourceChanged');
            for (const [binding, owners] of uses) {
              const fence = serviceUseFence(binding);
              if (!fence) throw unbound();
              try {
                await fence(
                  client,
                  r.view.release.releaseId,
                  r.view.pointer.fence,
                  owners,
                );
              } catch {
                refused('billing.sourceChanged');
              }
            }
            const bodies = supplies.map((supply) => {
              const {
                m,
                plan,
                coverage,
                current,
                due,
                closed,
                set,
                quantity,
                lines,
                reviewed,
                reviewStatus,
                credited,
              } = supply;
              return {
                chargeSetId: randomUUID(),
                legalEntityId: company,
                serviceEntity: m.entity.entityId,
                serviceRecord: m.recordId,
                planId: plan.id,
                planVersion: plan.version,
                planDigest: billingPlanDigest(plan),
                quoteDigest: due
                  ? due.quoteDigest
                  : chargeDigest({ status: reviewStatus }),
                cycleEnd: closed ? due!.cycle!.end : null,
                // A binding that drafted no line names no document.
                documentId: lines.length ? documentOf.get(supply)! : null,
                supplements: set.supplements,
                expectedRevision: coverage.revision,
                pinsCustomer: customerId!,
                termPins: mergedPins({
                  coverage,
                  customerId: customerId!,
                  due,
                }),
                lines: lines.map((line) => ({
                  lineId: line.lineId,
                  componentId: line.componentId,
                  occurrence: line.occurrence,
                  periodStart: line.periodStart,
                  periodEnd: line.periodEnd,
                  covers: line.covers,
                  cents: line.cents,
                  currency: line.currency,
                  taxClassification: line.taxClassification,
                  fence: {
                    ...lineFence(
                      { plan, due, current, reviewed, coverage, set, credited },
                      line.componentId,
                    ),
                    quantity,
                  },
                })),
              };
            });
            afterReceipt = async (
              transaction: Parameters<typeof recordSuppliedLines>[0],
            ) => {
              await recordSuppliedLines(transaction, {
                supplier: BILLING_GENERATE_CAPABILITY,
                operationId: r.definition.operationId,
                requestKey: r.idempotencyKey,
                said,
                rows: supplies.flatMap((supply) =>
                  supply.lines.map((line) => ({
                    legalEntityId: company,
                    itemId: documentOf.get(supply)!,
                    lineId: line.lineId,
                    lineRevision: 1,
                    // BILL-AT-CAP-1: a period billed once its price is
                    // reached is earned already: its whole amount is what the
                    // time until the review costs by itself.
                    earnedPeriodEnd:
                      supply.reviewed.evidence.owed === undefined
                        ? line.periodEnd
                        : earlier(
                            line.periodEnd,
                            supply.reviewed.evidence.asOf,
                          ),
                    counterpartyId: customerId!,
                    currency,
                    // The idempotence key: one live draft line per charge.
                    supplyKey: JSON.stringify([
                      supply.m.entity.entityId,
                      supply.m.recordId,
                      supply.plan.id,
                      line.componentId,
                      line.occurrence,
                      line.periodEnd,
                    ]),
                    sources: supply.sources,
                    // TIME-PRICE-1: nor once what ended it ended elsewhere.
                    ...headerFenceOf(supply),
                    // PRICE-KIND-1: also what a run prepared (REPEAT-BILL-1)
                    // is never issued at a price agreed on anew since.
                    useFences: [
                      ...(supply.reviewed.use ? [supply.reviewed.use] : []),
                      ...(supply.plan.bindings?.pricedBy
                        ? [
                            {
                              binding: AGREED_PRICE_BINDING,
                              queryId: r.readBackDefinition.queryId,
                              entityId: supply.m.entity.entityId,
                              recordId: supply.m.recordId,
                              cursor: agreedPriceCursor(
                                ratePlanDigest(supply.plan),
                                supply.current.agreed,
                              ),
                            },
                          ]
                        : []),
                    ],
                  })),
                ),
                withdrawn: withdraw,
              });
              noteListCharges(
                recordId,
                supplies.flatMap((supply) =>
                  supply.lines.map((line) => ({
                    line_id: line.lineId,
                    item_id: documentOf.get(supply)!,
                    line_revision: '1',
                  })),
                ),
              );
              for (const body of bodies)
                await transaction.query(
                  'SELECT platform.billing_record_charge_set($1,$2,$3::jsonb)',
                  [
                    r.definition.operationId,
                    r.idempotencyKey,
                    JSON.stringify(body),
                  ],
                );
            };
          }
          const metadata = {
            companyId: { classification: 'INTERNAL' as const, value: company },
            chargeStatus: {
              classification: 'INTERNAL' as const,
              value: status,
            },
            ...(documentId && {
              documentId: {
                classification: 'INTERNAL' as const,
                value: documentId,
              },
            }),
            ...(each && {
              prepared: {
                classification: 'INTERNAL' as const,
                value: 'whenDue',
              },
            }),
          };
          return {
            mutationResult: {
              recordId,
              status,
              documentId,
              ...((anythingDropped(dropped) ||
                other.size ||
                leftOut.length ||
                (step && told.length)) &&
                storedPressNotes([
                  ...(step ? told : []).map((one) => ({
                    ...one,
                    about: [issued.item.entityId, issued.item.lines!.entityId],
                  })),
                  // Named after the press too: nobody takes it for billed.
                  ...sayFor(
                    leftOut.map(({ name, why, about }) => ({
                      text: `Left out: ${name}. ${why}`,
                      plain: 'Something of this record was left out.',
                      about,
                    })),
                    linesReadable,
                  ),
                  ...sayFor(
                    droppedWordsNotes(dropped, issued.item.lines!.entityId),
                    linesReadable,
                  ),
                  ...[...other].map((text) => ({
                    text: `${text} If that is not right, change the amount on the draft.`,
                    plain: `${text} If that is not right, change the amount on the draft.`,
                    about: [],
                  })),
                ])),
            },
            ...(afterReceipt && { afterReceipt }),
            command: {
              actionId: r.definition.operationId,
              causationId: null,
              channel: r.channel,
              correlationId: randomUUID(),
              invocationId: randomUUID(),
              metadata,
              releaseContentHash: r.view.release.contentHash,
              releaseId: r.view.release.releaseId,
              policy: {
                decision: 'ALLOW' as const,
                evaluatorVersion: r.policyEvaluatorVersion,
                policyVersion: r.policyVersion,
                relevantInputs: run
                  ? {
                      ...metadata,
                      // The run's own guard reads its company here (0245).
                      legalEntityId: metadata.companyId,
                    }
                  : metadata,
                schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
              },
              change: {
                changeDocumentId: randomUUID(),
                recordId,
                recordType: entity.entityId,
                revision: expectedRevision,
                changes: [
                  {
                    classification: 'INTERNAL' as const,
                    fieldId: auditFieldId('billing_charge_status'),
                    oldState: { state: 'ABSENT' as const },
                    newState: { state: 'VALUE' as const, value: status },
                  },
                ],
              },
              event: {
                eventId: randomUUID(),
                eventSchemaVersion: 'northstar.billing-charge-event/v1',
                eventType: 'northstar.billing:event.charges_generated',
                payload: metadata,
              },
              outbox: {
                outboxId: randomUUID(),
                deduplicationKey:
                  r.definition.operationId +
                  ':' +
                  r.context.principalId +
                  ':' +
                  r.idempotencyKey,
              },
            },
          };
        },
      );
      const trust = await mutation.catch((error: unknown) => {
        if (error instanceof BillingReviewRefusal)
          refused(error.sentence ? error.message : error.code);
        throw error;
      });
      let readBack = null;
      try {
        // In a list the page's figures are read on the list's connection.
        const current = recordWriterAttempt(ctx.pool, r.context)
          ? await withRecordWrite(ctx.pool, r.context, (client) =>
              readsOnHeldConnection(ctx.pool, r.context, client, () =>
                ctx.queryGateway.invoke(r.view, quoteRequest),
              ),
            )
          : await ctx.queryGateway.invoke(r.view, quoteRequest);
        if (current.outcome === 'exact')
          readBack =
            current.records.find((row) => row.recordId === recordId) ?? null;
      } catch (error) {
        if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
      }
      return {
        kind: 'semanticOperationResult',
        schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
        operationId: r.definition.operationId,
        outcome: 'succeeded',
        readBack,
        // Only a press that has something to say carries a result.
        ...(trust.mutationResult.notes && {
          capabilityResult: (await readablePressNotes(
            r.view,
            ctx.queryGateway,
            company,
            trust.mutationResult as unknown as ImmutableJsonValue,
          ))!,
        }),
        trust: {
          changeDocumentId: trust.changeDocumentId,
          domainEventId: trust.domainEventId,
          invocationId: trust.invocationId,
          outboxId: trust.outboxId,
        },
        unsupportedReason: null,
      };
    },
  };
  return executor;
}

/**
 * REPEAT-BILL-1: the periods that may be prepared with nobody looking, up to the
 * first that is a person's to decide. What was invoiced is never changed: a
 * correction of invoiced days stops here, in words. A new quantity counts from
 * the first period not invoiced yet (`billedQuantities`). A price list
 * published since the last period was billed reaches a running record only when a
 * person generates its charges on the record, or gives its customer a price.
 */
export function preparedPeriods(
  periods: readonly DraftedPeriod[],
): readonly DraftedPeriod[] {
  const stop = (period: DraftedPeriod): string | null => {
    if (period.set.supplements.length)
      return `Something changed about days that are invoiced already, and what was invoiced is not changed by itself. ${ON_THE_RECORD}`;
    return newPriceList(period)
      ? 'Another price list applies now than the one this running record was billed by. Open the record and generate its charges there to go on by the new list, or give its customer a price of its own.'
      : null;
  };
  const first = periods.findIndex((period) => stop(period) !== null);
  if (first === 0) refused(stop(periods[0]!)!);
  return first < 0 ? periods : periods.slice(0, first);
}
const ON_THE_RECORD =
  'Open the record, look at its invoices and generate its charges there.';

/** Whether a period opens under another base price or price list than the one
 * before it was billed by. A price of the customer's own, whatever it is for,
 * and one agreed on the record itself (PRICE-KIND-1) were said for them. */
const SAID_FOR_THEM: ReadonlySet<string> = new Set([
  'customer',
  'customerItem',
  'customerGroup',
  'record',
] satisfies readonly BillingRateTable['selector']['kind'][]);
function newPriceList({
  coverage,
  due,
  reviewed,
}: Pick<DraftedPeriod, 'coverage' | 'due' | 'reviewed'>): boolean {
  const pins = [...coverage.termPins].sort((a, b) =>
    a.opening < b.opening ? -1 : 1,
  );
  let last = pins.at(-1);
  if (!last) return false;
  const known = new Set(pins.map((pin) => pin.opening));
  for (const pin of due?.quote.terms ?? []) {
    if (known.has(pin.opening) || pin.opening < last.opening) continue;
    const table = pinnedTables(reviewed.evidence.tables, pin.version)?.table;
    if (
      pin.tableDigest !== last.tableDigest &&
      !(table && SAID_FOR_THEM.has(table.selector.kind))
    )
      return true;
    last = pin;
  }
  return false;
}

type WordsSaid = SaidByButton extends ReadonlyMap<string, infer W> ? W : never;

interface PeriodSupply {
  readonly due: ReviewedBinding['due'];
  readonly set: { readonly withdraw: readonly string[] };
  readonly storedLines: StoredCoverage['lines'];
  readonly lines: readonly {
    readonly componentId: string;
    readonly periodEnd: string;
  }[];
  readonly m?: { readonly recordId: string };
}

/**
 * SEVERAL-UNITS-1: the company's business day of each period's end, for the
 * drafts of a record and its lines: units that went out at 09:00 and at 09:10
 * are billed together, and those of another day by themselves.
 */
async function businessDays(
  client: PoolClient,
  company: string,
  ends: readonly number[],
): Promise<(end: number) => string> {
  const days = new Map<number, string>();
  for (const end of new Set(ends))
    days.set(
      end,
      await companyDayOf(client, company, new Date(end).toISOString()),
    );
  return (end) => days.get(end)!;
}
const endOfSupply = (supply: PeriodSupply) =>
  Date.parse(
    supply.due?.cycle?.end ??
      [...supply.lines].map((line) => line.periodEnd).sort()[0] ??
      '1970-01-01',
  );

/** FEE-AT-28-1: the same of a period not supplied yet. */
export const endOfPeriod = ({ due, set }: DraftedPeriod) =>
  endOfSupply({ due, set, lines: set.lines } as unknown as PeriodSupply);

/**
 * REPEAT-BILL-1: what is prepared, as one invoice for each period: every rule
 * of the record whose period ends at the same moment goes onto the same one,
 * oldest first. A draft whose lines are taken off is used again for the same
 * charge of the same period only: it carries that period's date. Its header is
 * not written, so a renewal never reads as a person's change.
 */
export function invoicePerPeriod<Supply extends PeriodSupply>(
  supplies: readonly Supply[],
  open: ReadonlySet<string>,
  /** Of a record and its lines: the business day of a period's end, and the
   * draft that was prepared for that day already. */
  days?: {
    readonly of: (end: number) => string;
    readonly standing: ReadonlyMap<string, string>;
  },
): readonly {
  readonly supplies: readonly Supply[];
  readonly documentIds: readonly string[];
  readonly withdraw: readonly string[];
}[] {
  const periods = new Map<number, Supply[]>();
  const firstOf = new Map<string, number>();
  for (const supply of [...supplies]
    .filter(({ lines }) => lines.length)
    .sort((a, b) => (days ? endOfSupply(a) - endOfSupply(b) : 0))) {
    const at = endOfSupply(supply);
    const day = days?.of(at);
    const end = day === undefined ? at : (firstOf.get(day) ?? at);
    if (day !== undefined) firstOf.set(day, end);
    periods.set(end, [...(periods.get(end) ?? []), supply]);
  }
  /** Whose charge it is: two units have the same charge of the same period. */
  const whose = new Map<string, string | undefined>();
  const old = supplies.flatMap(({ set, storedLines, m }) =>
    storedLines.filter(({ lineId }) => {
      if (!set.withdraw.includes(lineId) || whose.has(lineId)) return false;
      whose.set(lineId, m?.recordId);
      return true;
    }),
  );
  const samePeriod = (
    { m, lines }: Supply,
    line: { readonly lineId: string } & Parameters<typeof sameCharge>[1],
  ) =>
    m?.recordId === whose.get(line.lineId) &&
    lines.some((now) => sameCharge(now, line));
  const free = new Set(
    [...old]
      .sort((a, b) => Date.parse(a.periodEnd) - Date.parse(b.periodEnd))
      .map(({ documentId }) => documentId)
      .filter((id) => open.has(id)),
  );
  const taken = (id: string | undefined) => {
    if (id === undefined || !free.delete(id)) return [];
    return [id];
  };
  const invoices = [...periods]
    .sort(([a], [b]) => a - b)
    .map(([end, of]) => {
      const again = taken(
        old.find(
          (line) =>
            free.has(line.documentId) &&
            of.some((supply) => samePeriod(supply, line)),
        )?.documentId,
      );
      const standing = days?.standing.get(days.of(end));
      return {
        supplies: of,
        documentIds:
          again.length || standing === undefined ? again : [standing],
      };
    });
  const none = supplies.filter(({ lines }) => !lines.length);
  const all = none.length
    ? [...invoices, { supplies: none, documentIds: [] }]
    : invoices;
  // A line is taken off with the one that replaces it, which keeps the words a
  // person typed on it; the first invoice takes off the rest.
  const left = new Map(old.map((line) => [line.lineId, line]));
  const replaced = all.map((invoice) =>
    [...left.values()].flatMap((line) =>
      invoice.supplies.some((supply) => samePeriod(supply, line)) &&
      left.delete(line.lineId)
        ? [line.lineId]
        : [],
    ),
  );
  return all.map((invoice, k) => ({
    ...invoice,
    withdraw: [...replaced[k]!, ...(k === 0 ? left.keys() : [])].sort(),
  }));
}
const sameCharge = (
  a: { readonly componentId: string; readonly periodEnd: string },
  b: { readonly componentId: string; readonly periodEnd: string },
) =>
  a.componentId === b.componentId &&
  Date.parse(a.periodEnd) === Date.parse(b.periodEnd);

/** The day prepared drafts are dated: the company's own, at the review. */
async function companyDayOf(client: PoolClient, company: string, at: string) {
  const { rows } = await client.query<{ day: string }>(
    'SELECT platform.billing_draft_day($1,$2)::text AS day',
    [company, at],
  );
  return rows[0]!.day;
}

/** The lines of a record's drafts that were prepared, not a person's own. */
async function preparedLinesOf(
  client: PoolClient,
  r: {
    readonly view: ChargeView;
    readonly definition: { readonly operationId: string };
  },
  company: string,
  recordId: string,
): Promise<ReadonlySet<string>> {
  const { rows } = await client.query<{ line: string; prepared: boolean }>(
    'SELECT line, prepared FROM platform.billing_prepared_lines($1,$2,$3,$4,100,0)',
    [r.view.release.releaseId, company, r.definition.operationId, recordId],
  );
  return new Set(rows.flatMap((row) => (row.prepared ? [row.line] : [])));
}

/** REPEAT-BILL-1: only what was prepared is renewed. A draft a person generated
 * is theirs, also when the record changed under it. */
async function refuseAnothersDraft(
  client: PoolClient,
  r: Parameters<typeof preparedLinesOf>[1],
  company: string,
  recordId: string,
  withdraw: readonly string[],
) {
  if (!withdraw.length) return;
  const ours = await preparedLinesOf(client, r, company, recordId);
  if (withdraw.some((line) => !ours.has(line)))
    refused(
      'Nothing was drafted. A person made the draft invoice that stands, and the record changed since. Open the record and generate its charges there.',
    );
}

/**
 * RENTAL-FORMS-1: ends a preview before anything is written; the transaction
 * it is thrown in rolls back. It carries the charges as a person reads them.
 */
class ChargesPreviewed extends Error {
  readonly shown: Pick<OperationReview, 'summary' | 'columns' | 'rows'>;
  constructor(
    charges: readonly {
      readonly plan: ReturnType<typeof billingPlansIn>[number];
      readonly reviewed?: { readonly period?: BilledUse | undefined };
      readonly set:
        | { readonly status: 'nothingDue' }
        | {
            readonly status: 'draft';
            readonly lines: readonly {
              readonly componentId: string;
              readonly occurrence: string;
              readonly periodStart: string;
              readonly periodEnd: string;
              readonly cents: string;
              readonly currency: string;
            }[];
            readonly withdraw: readonly string[];
          };
      readonly reasons: ReadonlyMap<string, string>;
      /** RHYTHM-CUSTOMER-1: how often it is billed, when not as the rule says. */
      readonly rhythm?: string | undefined;
      readonly next: Parameters<typeof nextDueWords>[1] | undefined;
      readonly overBilled: string | undefined;
      readonly byHand: string | undefined;
      readonly chargedAgain: string | undefined;
      readonly creditedBeside: string | undefined;
      readonly toDo: boolean;
      readonly storedLines: StoredCoverage['lines'];
      readonly states: Awaited<ReturnType<typeof suppliedLineStates>>;
      /** SEVERAL-UNITS-1: the line it is for; none for the record itself. */
      readonly line?: string;
    }[],
    /** Of a record and its lines: what is left out, and what of that comes off
     * a draft. */
    lines?: {
      readonly currency: string;
      readonly leftOut: readonly {
        readonly name: string;
        readonly why: string;
      }[];
      readonly taken: StoredCoverage['lines'];
    },
  ) {
    super('charges previewed');
    let total = 0n;
    let taken = 0n;
    let byHand = false;
    const explained = charges.some((c) => c.reasons.size > 0);
    // The draft lines confirming takes off: those it withdraws that are still
    // on a live draft (a line archived by hand is off it already).
    const withdrawn = charges.flatMap(
      ({ plan, set, storedLines, states, line: of }) =>
        set.status === 'draft'
          ? storedLines.flatMap((line) => {
              const now = states.get(line.lineId);
              if (
                !set.withdraw.includes(line.lineId) ||
                !now ||
                now.archived ||
                now.documentArchived
              )
                return [];
              taken += BigInt(line.cents);
              byHand ||= now.revision !== line.lineRevision;
              const zone = plan.bindings!.agreedInterval!.zone;
              return [
                [
                  ...(lines ? [of ?? ''] : []),
                  plan.id,
                  wallTime(line.periodStart, zone),
                  wallTime(line.periodEnd, zone),
                  `${plan.currency} ${centsText(BigInt(line.cents))}`,
                  'Taken off',
                  ...(explained ? [''] : []),
                ],
              ];
            })
          : [],
    );
    for (const line of lines?.taken ?? []) taken += BigInt(line.cents);
    const rows = charges.flatMap(
      ({ plan, set, reviewed, reasons, line: of }) =>
        set.status === 'draft'
          ? set.lines.map((line) => {
              total += BigInt(line.cents);
              const zone = plan.bindings!.agreedInterval!.zone;
              // BOOKING-EDGES-1 (N5): time charged by use says when it was out,
              // beside what was agreed. Words only: the amount is the quote's.
              const timed =
                plan.components.find((c) => c.id === line.componentId)?.kind ===
                'time';
              return [
                ...(lines ? [of ?? ''] : []),
                plan.id,
                ...billedPeriodWords(
                  line,
                  timed ? reviewed?.period : undefined,
                  (instant) => wallTime(instant, zone),
                ),
                `${line.currency} ${centsText(BigInt(line.cents))}`,
                ...(withdrawn.length ? ['Added'] : []),
                ...(explained ? [reasons.get(reasonKey(line)) ?? ''] : []),
              ];
            })
          : [],
    );
    const currency = lines?.currency ?? charges[0]!.plan.currency;
    const comesOff = withdrawn.length + (lines?.taken.length ?? 0) > 0;
    const off = `${currency} ${centsText(taken)} already on a draft invoice`;
    this.shown = {
      summary:
        (rows.length
          ? `These charges are drafted onto one invoice. Total ${currency} ${centsText(total)}.${comesOff ? ` They replace ${off}.` : ''}`
          : comesOff
            ? `${charges.some((c) => c.toDo) ? '' : 'Nothing new to charge. '}${off} is taken off it, because it is not due now.`
            : charges.some((c) => c.toDo)
              ? 'There is something to do by hand, and nothing to draft.'
              : 'Nothing new to charge. Everything due so far is already on an invoice, or nothing is due yet.') +
        (byHand
          ? ' A line taken off was changed by hand; the amount shown is the one first drafted.'
          : '') +
        (lines?.leftOut ?? [])
          .map(({ name, why }) => ` Left out: ${name}. ${why}`)
          .join('') +
        charges
          .map(
            ({
              plan,
              next,
              overBilled,
              byHand,
              chargedAgain,
              creditedBeside,
              line,
              rhythm,
            }) => {
              const words = [
                rhythm,
                overBilled,
                byHand,
                chargedAgain,
                creditedBeside,
                next && nextDueWords(plan, next),
              ].filter(Boolean);
              return words.length
                ? ` ${line === undefined ? '' : `${line}: `}${words.join(' ')}`
                : '';
            },
          )
          .join(''),
      columns:
        rows.length || withdrawn.length
          ? [
              ...(lines ? ['For'] : []),
              'Price rule',
              'From',
              'To',
              'Amount',
              ...(withdrawn.length ? ['On the draft'] : []),
              ...(explained ? ['Rates used and why'] : []),
            ]
          : [],
      rows: [...rows, ...withdrawn],
    };
  }
}
const centsText = (cents: bigint) => {
  const digits = (cents < 0n ? -cents : cents).toString().padStart(3, '0');
  return `${cents < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
};
/** An instant as the wall clock of the plan's zone reads it. */
const wallTime = (instant: string, zone: string) => {
  const at = Date.parse(instant);
  return new Date(at + zoneOffsetSeconds(zone, at) * 1000)
    .toISOString()
    .slice(0, 16)
    .replace('T', ' ');
};

/** R1: registered at product assembly (apps/api), never by import. */
export const BILLING_GENERATE_FACTORY: PostgresCapabilityOperationExecutorFactory =
  Object.freeze({
    capabilityId: BILLING_GENERATE_CAPABILITY,
    verificationRefusal: {
      code: 'BILLING_DRAFT_TARGET_INVALID',
      reason: 'Billing requires a bound plan with drafts and its exact record',
    },
    create: generateExecutor,
  });
