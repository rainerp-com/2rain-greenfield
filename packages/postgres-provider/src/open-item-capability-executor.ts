import { buttonNamed } from '../../canonical-model/src/button-words.js';
import {
  useResultWords,
  worthWords,
  type CurrencyWorth,
  type UseResults,
} from '../../canonical-model/src/currency-words.js';
import { assertRecordStateMove } from './record-state-move.js';
import { createHash, randomUUID } from 'node:crypto';

import { absentColumns, cellsSql } from './absent-row.js';
import type { PoolClient } from 'pg';

import {
  accountsAsked,
  lineAccountSentence,
  lineAccountsMissing,
  lineKindsMissing,
  lineOfAccountRefusal,
  type LineAccountOffer,
  creditsMonths,
} from '../../canonical-model/src/said-account.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { isWriteOff } from '../../canonical-model/src/write-off.js';
import { assetSourceRefusal } from '../../canonical-model/src/reversal-words.js';
import { taxAnswerRefusal } from '../../canonical-model/src/tax-answer-words.js';
import { CLOCK_RUNS, clockRunsSentence } from './running-clocks.js';
import { taxAnswers } from './tax-answers.js';
import { billProofs, proofWords } from './tax-proofs.js';
import {
  agreedTotalOf,
  billedBeforeTotal,
  coveredSources,
  type AgreedTotal,
} from './bill-rules-read.js';
import { movedDifferences } from './bought-cost-read.js';
import {
  cleanOldNumber,
  CARRY_IN_BINDING_VERSION,
  countsAsCredit,
  ofDirection,
  creditUsedFor,
  holdsMoney,
  isHeldMoney,
  isOpenItemIssue,
  isOpenItemCarryIn,
  isOpenItemIssueApply,
  heldForRelationId,
  isOpenItemTargetIssue,
  OPEN_ITEM_APPLY_CAPABILITY,
  OPEN_ITEM_CARRY_IN_CAPABILITY,
  OPEN_ITEM_EVENT_SCHEMA_VERSION,
  OPEN_ITEM_ISSUE_CAPABILITY,
  OPEN_ITEM_UNAPPLY_CAPABILITY,
  OPEN_ITEM_VOID_CAPABILITY,
  openItemLineSetDigest,
  type OpenItemLedger,
  type OpenItemOperationBinding,
  type OpenItemTypeBinding,
  type TARGET_ISSUE_BINDING_VERSION,
} from '../../canonical-model/src/open-item.js';
import {
  CreditAgainArguments,
  isCustomerInvoice,
  VoidArguments,
} from '../../canonical-model/src/open-item-void.js';
import { withoutTrailing } from '../../canonical-model/src/linear-text.js';
import { docgenLineNumberFieldId } from '../../canonical-model/src/document-generation.js';
import {
  lineExemptions,
  TAX_CODE_PATTERN,
  taxLineFieldIds,
  type LineExemption,
} from '../../canonical-model/src/document-tax.js';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import {
  SEMANTIC_OPERATION_RESULT_VERSION,
  type RegisteredCapabilityOperationAuthorization as Authorization,
  type RegisteredCapabilityOperationAuthorizationRequest as Preparation,
  type RegisteredCapabilityOperationExecutionRequest as Execution,
  type RegisteredCapabilityOperationExecutor,
  CashAccountChoiceNeeded,
  type CashAccountChoice,
  type UseReviewRequest,
  type CreditAgainAnswer,
  CreditAgainChoiceNeeded,
  ReceiptCostRefusal,
  type IssueReviewRequest,
  type OperationReview,
  parsePinnedOperationCatalog,
  type SemanticOperationResultEnvelope,
} from '../../runtime/src/semantic-operation-gateway.js';
import { withWarnings } from '../../runtime/src/review-warnings.js';
import {
  beforeTheFirstDay,
  firstDayWords,
} from '../../canonical-model/src/first-day-words.js';
import { firstDayOf } from './first-day.js';
import { HELD_ABOVE_WORTH, heldWorth, heldWorthPlan } from './held-worth.js';
import { writeOwnMove } from './record-holds.js';
import { openingBillSentence } from './opening-bill-words.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
} from '../../runtime/src/semantic-query-gateway.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import type {
  PostgresCapabilityOperationExecutorContext,
  PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';
import { MOVE_APPROVAL_REQUIRED } from '../../canonical-model/src/move-approval.js';
import { approvedMoveOf } from '../../runtime/src/approved-move.js';
import { consumeMoveApproval } from './move-approval.js';
import {
  issueConditionsIn,
  unmetOnIssue,
  type UnmetOnIssue,
} from './field-changed.js';
import {
  beyondOlder,
  BilledBeyondError,
  billedBeyondWords,
  billedLines,
  cannotBeVoid,
  namesOfBills,
  olderBilledWords,
  olderBillsOf,
  type BilledBeyond,
  type OlderBilled,
} from './billed-arrivals.js';
import { otherPrices, pricedLines } from './billed-price.js';
import {
  billKey,
  OLDER_BILLS,
  OLDER_BILLS_KEPT,
  olderBillsKept,
  olderBillsRead,
} from '../../canonical-model/src/older-bills.js';
import { MOVE_CONDITION_SENTENCES } from '../../canonical-model/src/move-condition.js';
import {
  auditFieldId,
  withModuleRuntimeRole,
  ModuleRuntimeInterpreterError,
  readApprovalAmount,
} from './module-runtime-interpreter.js';
import {
  currentPolicyVersionOf,
  isCurrentPolicyVersion,
} from './current-policy.js';
import {
  recordCreations,
  recordTransitions,
} from './record-creation-occurrences.js';
import { whoAnswers } from './who-answers.js';
import {
  readableRecordTypes,
  sayFor,
  type PressSentence,
} from '../../runtime/src/press-notes.js';
import {
  creditVoidProblem,
  lockCreditedRecords,
  returnCreditBindings,
  returnedQuantity,
} from './return-credit-plan.js';
import { stageFieldOf } from '../../runtime/src/bill-stages.js';
import { liveStagesIn } from './first-stage.js';
import { invoiceNamed } from './docgen-invoiced-guard.js';
import { letGoLines } from './let-go.js';
import {
  billListsOf,
  laterSharesStand,
  recordName,
  voidReadsOf,
  workGone,
} from './billed-stands.js';
import { linesOfMovedTime } from './corrected-time-plan.js';
import {
  lockUnusedTimeRecord,
  unusedTimeBindings,
  unusedTimeProblem,
  unusedTimeTells,
} from './unused-time-plan.js';
import {
  decimalUnits,
  unitsDecimal,
} from '../../canonical-model/src/line-stock.js';
import { invoiceTypesOf, recordNumbers } from './docgen-open-drafts.js';
import { supplyRefusalSentence } from '../../runtime/src/refusal-sentences.js';
import {
  addsCostsToStock,
  costedTwice,
  costedTwiceWords,
  type CostedTwice,
} from './ordered-for-cost.js';
import {
  readRecordLabels,
  UNOPENABLE_RECORD,
  UNTITLED_RECORD,
} from './record-labels.js';
import {
  resultMarkColumns,
  resultMarkNames,
  goodsKinds,
  type ResultMark,
} from './result-marks.js';
import {
  serviceUseFence,
  StaleUseError,
  useFencesTogether,
} from './service-use-fence.js';
import { staleWorked } from './worked-lines.js';
import { workedCreditProblem } from './worked-credits.js';
import { endCellNow, isEndCell } from './service-end.js';
import { AGREED_PRICE_BINDING } from './agreed-price-fence.js';
import { lockIssueNumbers } from './issue-locks.js';
import {
  DueTermsRefusal,
  documentDue,
  dueReaders,
  type DocumentDue,
} from './due-terms.js';
import { readIssuedInvoice } from './issued-invoice.js';
import type { IssuedInvoice } from '../../runtime/src/step-actions.js';
import {
  editsSinceClaim,
  lineWordFields,
  lineNameExpression,
  namesOfLines,
  describedFields,
  fieldsMoved,
  NOTHING_DROPPED,
  saysAnother,
  LINE_REFUSAL_ORDER,
  sayLineRefusal,
  suppliedLineRefusal,
  type DroppedWords,
  type SuppliedLineProblem,
} from './supplied-line-words.js';
import {
  priceDifferenceSummary,
  taxInCostSentence,
  type PriceDifference,
} from './bill-price-words.js';
import {
  creditedGoodsSummary,
  supplierCreditRefusal,
  type CreditedGoods,
} from './supplier-credit-words.js';
import {
  isStaffRequest,
  withTrustedRequestTransaction,
} from './request-context.js';
import {
  recordWriterAttempt,
  withRecordWrite,
} from './record-writer-transaction.js';
import { fulfillmentTable, quoteFulfillmentIdentifier } from './fulfillment.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';

/**
 * The open-item core (OPEN-ITEM-1 slices 1 and 2): issue, apply, void and
 * unapply, executed by the compiled binding an operation carries, over the
 * release's generated tables.
 * It names no record type, field or module: every name comes from the
 * binding, every column from the active storage target.
 *
 * Issue: a draft becomes open (settled when its total is zero), numbered per
 * company and series, its total frozen from its live lines (or its entered
 * amount), applied zero and balance the total. Apply: amounts move from one
 * credit-side source to debit-side targets of the same company, counterparty,
 * currency and direction; each item's applied is the sum of its application
 * lines across every application type naming it (its ledger), re-read under
 * the locks before commit. Void: an open item nothing is applied to becomes
 * void, keeping its number, with nothing left owed (balance zero). Unapply:
 * application lines of one source are archived (kept, never deleted) and
 * their amounts return to the source and each target.
 *
 * A person confirms each one: the gateway's grant is verified here, attested
 * as the approval issuer, and consumed once in SQL (lock position 0), whose
 * minted invocation is the trust receipt the deferred check verifies.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const DIGEST = /^[0-9a-f]{64}$/u;
const AMOUNT = /^(?:0|[1-9]\d{0,19})(?:\.\d{1,18})?$/u;
const MAXIMUM_APPLICATION_LINES = 100;
const INVALID = 'openItem.invalidOperation';
/** MONEY-TO-BANK-1: a posting to cash that several accounts could take. */
const CASH_ACCOUNT_OPEN =
  'ledger.ambiguousRole: northstar.ledger:role.cash' as const;
const cashAccountAdmitted = (value: unknown) =>
  value === undefined || (typeof value === 'string' && UUID.test(value));
/** CURRENCY-1: what the bank shows on an account in another currency than the
 * paper's. It means nothing without the account a person picked. */
const cashMovedAdmitted = (account: unknown, moved: unknown) =>
  moved === undefined ||
  (account !== undefined &&
    typeof moved === 'string' &&
    AMOUNT.test(moved) &&
    !/^0(?:\.0+)?$/u.test(moved));
/** DEPOSIT-HOLD-1 (review B1): a sentence, so every page shows it as is. */
const HOLD_NOT_VOIDED =
  'Money released from this credit is still booked as held, because its hold is not voided yet. Void that hold first, then use the credit.';

/** CURRENCY-1: what the paper is worth in the currency of the books: at a rate,
 * or what the bank shows on an account that is in that currency. */
interface HomeRate {
  readonly currency: string;
  readonly homeTotal: string | number;
  readonly minorUnit: number;
  readonly rate?: string;
  readonly day?: string;
  readonly account?: string;
  /** What the rate of the day says, where the bank shows more than a tenth more
   * or less. */
  readonly farFrom?: CurrencyWorth;
}
const farWords = (currency: string, far: CurrencyWorth): string =>
  `That is more than a tenth away from the rate of the day: ${worthWords(currency, far)}`;
function homeWords(currency: string, total: string, home: HomeRate): string {
  const worth = `${home.currency} ${decimal(BigInt(home.homeTotal), home.minorUnit)}`;
  return home.account === undefined
    ? ` ${worthWords(currency, {
        amount: total,
        rate: home.rate!,
        day: home.day!,
        currency: home.currency,
        worth: decimal(BigInt(home.homeTotal), home.minorUnit),
      })}`
    : ` The bank shows ${worth} on ${home.account} for ${currency} ${total}, and so it is booked.${home.farFrom ? ` ${farWords(currency, home.farFrom)}` : ''}`;
}

/**
 * CREDIT-PART-1: the database's refusals of a line credit (0241), in words
 * that name no record: only the credit being issued and what is left of it.
 */
export function creditLineRefusal(
  error: unknown,
  direction: OpenItemTypeBinding['direction'] = 'receivable',
): string | undefined {
  // The one refusal that names something typed says it outside the words.
  const [words, named = '', rest = ''] = creditLineWords(error);
  return words === undefined
    ? undefined
    : ofDirection(direction, words) + named + ofDirection(direction, rest);
}
function creditLineWords(error: unknown): readonly (string | undefined)[] {
  const [, key, detail] =
    /^openItemPost\.(credit[A-Za-z]+)(?:: (.*))?$/u.exec(
      error instanceof Error ? error.message : '',
    ) ?? [];
  if (key === 'creditOverLine') {
    const [currency = '', left = '', taken = ''] = (detail ?? '').split(' ');
    return [
      `Only ${currency} ${left} of an invoice line is left to credit, and this credit takes ${taken} of it. Lower the amount, or void an earlier credit first.`,
    ];
  }
  // Review B1: every credit counts together, in either order.
  if (key === 'creditOverInvoice') {
    const [currency = '', left = '', taken = ''] = (detail ?? '').split(' ');
    return [
      `Credits already take the rest of what this invoice billed: only ${currency} ${left} is left to credit, and this credit takes ${taken}. Lower the amount, or first release an earlier credit from the invoice, or void it.`,
    ];
  }
  if (key === 'creditUseOverInvoice') {
    const [currency = '', left = '', taken = ''] = (detail ?? '').split(' ');
    return [
      `The invoice has credits that already take back lines of it: only ${currency} ${left} of what it billed is left to credit, and this would use ${taken}. Use less, use the credit on another invoice, or refund it.`,
    ];
  }
  // BILL-TAKEN-1: the same, by quantity (0262).
  if (key === 'creditOverQuantity') {
    const [left = '', taken = ''] = (detail ?? '').split(' ');
    return [
      `Only ${left} of what an invoice line was billed for is left to credit, and this credit takes back ${taken} of it. Lower the quantity, or void an earlier credit first.`,
    ];
  }
  if (key === 'creditAssetLine')
    return [
      'A line of this credit takes back an invoice line that was booked as a fixed asset. A credit would lower that account and not the asset, which keeps its cost. ' +
        (detail === 'disposed'
          ? 'The invoice of a sold or scrapped asset is put right by the bookkeeper.'
          : `${
              detail === 'ask'
                ? 'It may be in the asset register: ask whoever keeps it. '
                : detail
                  ? `It is asset ${detail} in the register: withdraw that asset first. `
                  : ''
            }To change what it cost, void the invoice and enter it again with the right amount.`) +
        ' The other lines of the invoice can be credited.',
    ];
  if (key === 'creditAccountRetired')
    return [
      'The invoice was booked on account ',
      detail,
      ', which is no longer in use, and a credit goes back to that account. Put the account back in use first, or correct the invoice with a journal entry instead.',
    ];
  return [key === undefined ? undefined : CREDIT_REFUSALS[key]];
}
const CREDIT_REFUSALS: Readonly<Record<string, string>> = {
  creditInvoiceUnavailable:
    'The invoice this credit names is not an issued invoice of this company. Choose an issued invoice that is not void.',
  creditPartyDiffers:
    'The invoice belongs to another customer. A credit goes to the customer who was billed.',
  creditCurrencyDiffers:
    'The invoice is in another currency. A credit is in the currency that was billed.',
  creditBeforeInvoice:
    'The credit is dated before the invoice. Give it the invoice’s date or a later one.',
  creditLineOfAnotherInvoice:
    'A credit line names a line of another invoice. Every line must take back a line of the invoice this credit names.',
  creditAmountMissing:
    'A credit line has no amount to take back. Enter an amount above zero, or remove the line.',
  creditQuantityInvalid:
    'A credit line takes back a quantity of zero or less. Enter how much comes back, or leave the quantity blank to credit an amount only.',
  // SHOP-RESULT-1A: the invoice's lines now name another one than was booked.
  creditMarkUnknown:
    'The invoice was booked for more than one shop, department or place, and one of its lines now names another one than it was booked for. So the books do not say whose income goes back. Correct it with a journal entry instead.',
  // BILL-PRICE-1: a part of that bill is in stock or in cost of sales, on no line of it.
  creditOtherPrice:
    'This bill was issued at another price than its goods came in at, and the difference is in stock and in cost of sales. So its lines cannot be taken back one by one. Send the goods back to the supplier and credit what was sent back, or enter a credit note for an amount that names no line of the bill.',
  // TAX-IN-COST-1: the same of a bill at the price its goods came in at.
  creditTaxInCost:
    'Tax on this bill is not claimed back, so it is part of what its goods cost and stands in stock and in cost of sales. So its lines cannot be taken back one by one. Send the goods back to the supplier and credit what was sent back, or enter a credit note for an amount that names no line of the bill.',
  creditInvoiceAccounts:
    'The invoice was booked on more than one account, or on another account than its lines use now, so the books do not say where each line goes back to. Correct it with a journal entry instead.',
  // SALES-TAX-T3A: a release from before tax was turned on, put back.
  creditInvoiceTaxed:
    'The invoice was issued with sales tax, and this kind of credit has none now, so it would not give the tax back. Turn sales tax on for the invoice and its credits again in Customize, or correct the invoice with a journal entry.',
  creditInvoiceNotPosted:
    'The invoice was issued before the books began, so they do not say which account each of its lines stands on, and a credit cannot take lines of it back. Make a credit that names no invoice, a credit that stands by itself, and use it on this invoice.',
};
/** SHOP-RESULT-1A: the lines of a reviewed entry, and what waits for months. */
interface MarkedReview {
  readonly legs: readonly {
    readonly roleId: string;
    readonly dimensions?: readonly ResultMark[];
  }[];
  readonly months: readonly {
    readonly dimensions: readonly ResultMark[];
    readonly amount: string;
  }[];
}

/** CREDIT-PART-1: the credit's own void comes first. */
const INVOICE_CREDITED =
  'A credit note takes back lines of this invoice, so voiding the invoice would take the same revenue back twice. Void the credit note first.';

/** CREDIT-PART-1: said at every line credit's review. */
const CREDIT_KEEPS_BILLED =
  'The credited lines stay billed: the same work or goods are not billed again from their source. Only a credit of all of a line can say that it is billed again.';
/** CREDIT-FREES-1: what the answer at the credit's Issue does, at its review. */
export function creditAgainSentence(
  lines: number,
  answer: CreditAgainAnswer | undefined,
): string {
  const whole =
    lines === 1
      ? 'One billed line is credited in full'
      : `${String(lines)} billed lines are credited in full`;
  return answer === 'bill'
    ? `${whole} and ${lines === 1 ? 'becomes' : 'become'} due to be billed again. Any other line stays billed.`
    : `${whole} and ${lines === 1 ? 'stays' : 'stay'} billed: no button bills ${lines === 1 ? 'it' : 'them'} again. ${answer === undefined ? 'To have that done, a person issues this credit on its own page and chooses “Bill it again” there.' : 'To change that, void this credit and issue it again.'}`;
}
/** What earlier credits took of the lines that are whole now: all of a line is
 * billed again, not only what this credit gives back. */
const earlierWords = (
  currency: string,
  scale: number,
  whole: readonly { readonly earlier: string }[],
): string => {
  const cents = whole.reduce(
    (sum, one) => sum + (units(one.earlier, scale) ?? 0n),
    0n,
  );
  return cents > 0n
    ? `${currency} ${decimal(cents, scale)} of ${whole.length === 1 ? 'it' : 'them'} was credited before this credit: billed again means all of ${whole.length === 1 ? 'the line' : 'the lines'}, not only the rest.`
    : '';
};
/** Why a credit is not voided, and the way out. */
const creditVoidWords = (named: readonly string[] | null, waived: boolean) => {
  const which = named ? named.join(' and ') : 'a bill you may not read';
  return waived
    ? `The work this credit set free is on ${which.replace(/^issued /u, '')}, which was voided and answered with “Do not bill it again”, so it counts as billed there. Choose “Bill it again” on that bill first. After that this credit can be voided. Nothing was voided.`
    : `The work this credit set free is billed on ${which}, so it would be billed twice. Void that bill first. After that this credit can be voided. Nothing was voided.`;
};
/** BILL-TAKEN-1: one credit line on what was billed by what was taken (0262). */
export interface CreditedClaim {
  /** The bill line it takes something back of. */
  readonly line: string;
  /** Null: an amount without a quantity. */
  readonly taken: string | null;
  readonly amount: string;
  readonly claimed: string;
  readonly claimedMinor: string;
  /** What live credits took back of the line before, and their amount. */
  readonly earlier: string;
  readonly earlierMinor: string;
}
/** BILL-TAKEN-1: asked at the review of every credit of a line that bills goods. */
const HOW_MANY =
  'How many came back? Leave it empty only for a price reduction.';
/** What a credit frees, said at its review: never more than its quantities. */
export function creditFreesSentence(
  currency: string,
  claims: readonly CreditedClaim[],
): string {
  if (!claims.length) return CREDIT_KEEPS_BILLED;
  const quantities = claims.flatMap((c) =>
    c.taken === null ? [] : [{ ...c, taken: c.taken }],
  );
  const empty = claims.length - quantities.length;
  const asked = empty
    ? `${HOW_MANY} ${
        quantities.length
          ? `${String(empty)} of the lines ${empty === 1 ? 'names' : 'name'} no quantity.`
          : 'This credit names no quantity.'
      }`
    : HOW_MANY;
  if (!quantities.length) return `${asked} ${CREDIT_KEEPS_BILLED}`;
  const money = (minor: bigint) => `${currency} ${decimal(minor, 2)}`;
  const amounts = [...new Set(quantities.map((c) => c.line))].flatMap(
    (line) => {
      const all = claims.filter((c) => c.line === line);
      const { claimed, claimedMinor, earlier, earlierMinor } = all[0]!;
      const sum = (values: readonly bigint[]) =>
        values.reduce((n, v) => n + v, 0n);
      const of = decimalUnits(claimed);
      const taken = sum(
        all.flatMap((c) => (c.taken === null ? [] : [decimalUnits(c.taken)])),
      );
      const given = (blank: boolean) =>
        sum(
          all
            .filter((c) => (c.taken === null) === blank)
            .map((c) => units(c.amount, 2) ?? 0n),
        );
      // The last of a line is compared with what is left of its amount, so
      // three thirds of 10.00 are never 9.99 without a word.
      const last = taken + decimalUnits(earlier) === of;
      const share = last
        ? BigInt(claimedMinor) - BigInt(earlierMinor) - given(true)
        : // What this much was billed at, to the cent; a fee kept back is allowed.
          (2n * BigInt(claimedMinor) * taken + of) / (2n * of);
      const quantity = `${unitsDecimal(taken)} of ${claimed}`;
      return given(false) === share
        ? []
        : [
            // Money given back before without a quantity is off it as well.
            last && share !== BigInt(claimedMinor)
              ? `${quantity} is the last of it, with ${money(share)} left to credit, and this credit gives back ${money(given(false))}.`
              : `${quantity} was billed at ${money(share)}, and this credit gives back ${money(given(false))}.`,
          ];
    },
  );
  return [
    asked,
    `This credit takes back ${quantities.map((c) => `${c.taken} of ${c.claimed} billed`).join(', ')}: that much no longer counts as billed. Goods that came back can be billed again only when they are sent again.`,
    ...amounts,
    'Any other line, or a line without a quantity, stays billed.',
  ].join(' ');
}
/** How many credits one review names; the rest are counted in words. */
const NAMED_CREDITS = 20;

type Entity = StorageTargetPayloadV1['entities'][number];
type Row = Record<string, unknown>;
type Kind = 'issue' | 'apply' | 'void' | 'unapply' | 'carryIn';
type Version = OpenItemOperationBinding['bindingVersion'];
/** Said as they are, on every page that can issue or use one. */
export const WRITE_OFF_REFUSALS = {
  right:
    'This writes off what a customer owes. Only somebody who may post journals in this company does that. Nothing was posted.',
  taxed:
    'There is sales tax on this invoice, or it came from another system and nobody can say. What becomes of that tax when a customer never pays is for your accountant to decide, so it is not written off here.',
  carries:
    'A credit note that writes off never carries sales tax, and this kind of credit note has it switched on. What becomes of the tax when a customer never pays is for your accountant to decide. Nothing was written off.',
} as const;
const CAPABILITY: Readonly<Record<Kind, string>> = Object.freeze({
  issue: OPEN_ITEM_ISSUE_CAPABILITY,
  apply: OPEN_ITEM_APPLY_CAPABILITY,
  void: OPEN_ITEM_VOID_CAPABILITY,
  unapply: OPEN_ITEM_UNAPPLY_CAPABILITY,
  carryIn: OPEN_ITEM_CARRY_IN_CAPABILITY,
});
const VERSION: Readonly<Record<Kind, Version>> = Object.freeze({
  issue: 'openItem.issue/v1',
  apply: 'openItem.apply/v1',
  void: 'openItem.void/v1',
  unapply: 'openItem.unapply/v1',
  carryIn: CARRY_IN_BINDING_VERSION,
});
type Bound<V extends Version> = Extract<
  OpenItemOperationBinding,
  { bindingVersion: V }
>;

/**
 * ACCT-DOC-CORE: the apply leg's grant of an issue-with-application, derived
 * from the person's one confirmation, so a replay attests the same leg.
 */
export function applyLegGrant(grant: string): string {
  const hex = createHash('sha256')
    .update(`northstar.openitem:leg.apply:${grant}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * One move per record, from its first state to its last: an
 * issue-with-application moves its source draft -> open -> settled in one
 * command, and only the last state is stored (as a zero issue records
 * draft -> settled). A single-move command is unchanged.
 */
function netMoves(moves: readonly ItemMove[]): ItemMove[] {
  const merged = new Map<string, ItemMove>();
  for (const move of moves) {
    const key = `${move.entity.entityId}:${move.recordId}`;
    const first = merged.get(key);
    merged.set(key, first ? { ...first, to: move.to } : move);
  }
  return [...merged.values()].filter((move) => move.from !== move.to);
}

/** Whether the design declares sales tax on the papers of a type. */
const declaresTax = (view: RequestRuntimeView, entityId: string): boolean =>
  parsePinnedOperationCatalog(view.projections.operation.payload).some(
    (op) =>
      op.lifecycle === 'active' &&
      'openItem' in op &&
      isOpenItemIssue(op.openItem) &&
      op.openItem.item.entityId === entityId &&
      op.openItem.tax !== undefined,
  );
/**
 * BOOKS-GAPS-1: a credit that writes off what a customer owes is a cost nobody
 * billed, so it also takes the right to post a journal. It never carries sales
 * tax, and is used on no invoice with sales tax on it: what becomes of that tax is
 * not decided here. Asked by every door, before anything is written.
 */
export async function refuseWriteOff(
  client: PoolClient,
  view: RequestRuntimeView,
  company: string,
  creditId: string,
  used?: { readonly entityId: string; readonly recordIds: readonly string[] },
): Promise<void> {
  const { rows } = await client.query<{ why: 'right' | 'taxed' | null }>(
    'SELECT platform.open_item_write_off_refusal($1,$2,$3,$4) AS why',
    [
      company,
      used?.entityId ?? null,
      used?.recordIds ?? null,
      used ? declaresTax(view, used.entityId) : null,
    ],
  );
  const why = rows[0]?.why;
  if (why === 'right') return refused(WRITE_OFF_REFUSALS.right);
  if (declaresTax(view, creditId)) return refused(WRITE_OFF_REFUSALS.carries);
  if (why) return refused(WRITE_OFF_REFUSALS[why]);
}
const object = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * PREPAID-SPREAD-1: what each month books. Equal shares differ by one minor unit
 * at most, so the smallest and the largest tell them all; 100.00 over 12 months
 * is "8.33 or 8.34 a month, 100.00 in all".
 */
function monthlyShares(
  line: {
    readonly amount: string;
    readonly periods: readonly { readonly amount: string }[];
  },
  words: (amount: string) => string,
): string {
  const shares = [...new Set(line.periods.map(({ amount }) => amount))].sort(
    (a, b) => (BigInt(a) < BigInt(b) ? -1 : 1),
  );
  return shares.length === 1
    ? `${words(shares[0]!)} a month`
    : `${shares.map(words).join(' or ')} a month, ${words(line.amount)} in all`;
}

function refused(reason: string = INVALID): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}

/** By line number; one without a number, or with a text for one, comes last. */
export function byLineNumber(
  a: { readonly number?: string | null; readonly record_id: string },
  b: { readonly number?: string | null; readonly record_id: string },
): number {
  const at = (number: string | null | undefined) =>
    number?.trim() && Number.isFinite(Number(number))
      ? Number(number)
      : Number.MAX_VALUE;
  return (
    at(a.number) - at(b.number) || a.record_id.localeCompare(b.record_id, 'en')
  );
}

/** ASSET-LINES-1: the bill line a journal line stands for, as its page counts
 * it and by what it says; null when the qualifier is no line of this paper. */
export function billLineWords(
  lines: readonly {
    readonly record_id: string;
    readonly name: string | null;
    readonly number: string | null;
  }[],
  lineId: string | null,
): string | null {
  const at = [...lines]
    .sort(byLineNumber)
    .findIndex((line) => line.record_id === lineId);
  const line = lines.find(({ record_id }) => record_id === lineId);
  if (!line) return null;
  const words = `Line ${line.number?.trim() || String(at + 1)}`;
  return line.name ? `${words}: ${line.name}` : words;
}

/** SALES-TAX-T3A: the lines Issue stops at, each by what it says, else by its
 * number, and what to do. */
export function linesWithoutTaxCode(
  blank: readonly {
    readonly name?: string | null | undefined;
    readonly number?: string | null | undefined;
  }[],
  of: number,
): string {
  const named = blank.map(({ name, number }) =>
    name ? `“${name}”` : number ? `line ${number}` : null,
  );
  const said = named.filter((one): one is string => one !== null).slice(0, 5);
  const more = blank.length - said.length;
  const which = said.length
    ? said.join(', ') +
      (more ? ` and ${String(more)} more ${more === 1 ? 'line' : 'lines'}` : '')
    : of === 1
      ? 'Its line'
      : `${String(blank.length)} of its ${String(of)} lines`;
  const text = `${which} ${blank.length === 1 ? 'has' : 'have'} no tax code. Type a tax code on ${blank.length === 1 ? 'that line' : 'each of them'}, then issue it again. Nothing was issued.`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** HIRE-RIGHT-1: a refusal that keeps its key and says why beside it. */
function refusedInWords(key: string, sentence: string): never {
  throw Object.assign(new Error(key), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
    sentence,
  });
}

/** CUSTOMER-TERMS-1: a type with days to pay is issued on the day the review
 * said, and any other type names none. */
const dueDateGiven = (
  binding: OpenItemIssueBinding,
  dueDate: unknown,
): boolean =>
  binding.dueTerms
    ? typeof dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(dueDate)
    : dueDate === undefined;

function quote(value: string): string {
  if (!/^[a-z][a-z0-9_]{0,62}$/u.test(value))
    throw new Error('Invalid storage identifier');
  return `"${value}"`;
}

/** An exact decimal as integer units at `scale`, or null when it does not fit. */
function units(value: unknown, scale: number): bigint | null {
  if (typeof value !== 'string') return null;
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value);
  if (!match) return null;
  const fraction = withoutTrailing(match[3] ?? '', '0');
  if (fraction.length > scale) return null;
  const magnitude = BigInt(`${match[2]}${fraction.padEnd(scale, '0')}`);
  return match[1] === '-' ? -magnitude : magnitude;
}

function decimal(value: bigint, scale: number): string {
  const negative = value < 0n;
  const digits = (negative ? -value : value)
    .toString()
    .padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  const fraction = digits.slice(digits.length - scale);
  return `${negative ? '-' : ''}${whole}${scale > 0 ? `.${fraction}` : ''}`;
}

/** A drafted line as a refusal names it. */
type LineAccountRequest = Pick<
  IssueReviewRequest,
  'view' | 'context' | 'definition' | 'company' | 'recordId'
>;
interface NamedLine {
  readonly amount?: string | null;
  readonly record_id: string;
  readonly name: string | null;
  readonly number: string | null;
}

/** A line as the tax assessment takes it (TAX-2). */
interface TaxLine {
  readonly lineId: string;
  readonly code: string;
  readonly base: string;
  readonly exemptions: readonly LineExemption[];
}

/** The physical names of one item type in the active storage target. */
interface ItemStorage {
  readonly binding: OpenItemTypeBinding;
  readonly entity: Entity;
  readonly table: string;
  readonly company: string;
  readonly column: (fieldId: string) => string;
  readonly counterparty: string;
  readonly lines?: {
    readonly table: string;
    readonly parent: string;
    readonly amount: string;
  };
}

type OpenItemApplyEnds = Pick<
  Bound<'openItem.apply/v1'>,
  'application' | 'source' | 'target'
>;

/** CREDIT-PART-1: one credit note and what it takes off an invoice. */
interface CountedCredit {
  readonly entity: string;
  readonly record: string;
  readonly amount: string;
}
/** One credit note's part on no invoice, and how much of it was paid back. */
interface UnusedCredit extends CountedCredit {
  readonly paidBack: string;
}

interface ItemMove {
  readonly entity: Entity;
  readonly column: string;
  readonly company: string;
  readonly recordId: string;
  readonly from: string;
  readonly to: string;
}

interface LockedEnd {
  readonly item: ItemStorage;
  readonly id: string;
  readonly isSource: boolean;
  readonly row: Row;
}

class Storage {
  constructor(readonly target: StorageTargetPayloadV1) {}

  table(entity: Entity): string {
    return `north_star_module.${quote(entity.physicalTableName)}`;
  }

  company(entity: Entity): string {
    return quote(entity.legalEntity!.column);
  }

  entity(entityId: string): Entity {
    const found = this.target.entities.filter(
      (entry) => entry.entityId === entityId,
    );
    if (found.length !== 1 || !found[0]!.legalEntity)
      throw new Error(`open-item storage is missing ${entityId}`);
    return found[0]!;
  }

  column(entity: Entity, fieldId: string): string {
    const found = entity.columns.filter(
      (entry) => entry.canonicalFieldId === fieldId,
    );
    if (found.length !== 1)
      throw new Error(`open-item storage is missing ${fieldId}`);
    return quote(found[0]!.physicalName);
  }

  relation(entity: Entity, relationId: string): string {
    const found = this.target.relations.find(
      (entry) => entry.relationId === relationId,
    );
    if (!found || found.sourceEntityId !== entity.entityId)
      throw new Error(`open-item storage is missing ${relationId}`);
    return quote(found.relationColumn.physicalName);
  }

  /** A source cell by field, lifecycle state or link ID (X5-DOCGEN fence). */
  cell(entity: Entity, key: string): string {
    const column =
      entity.columns.find((entry) => entry.canonicalFieldId === key)
        ?.physicalName ??
      entity.derivedStateFields.find((entry) => entry.fieldId === key)
        ?.physicalName ??
      this.target.relations.find(
        (entry) =>
          entry.relationId === key && entry.sourceEntityId === entity.entityId,
      )?.relationColumn.physicalName;
    if (!column) throw new Error(`open-item storage is missing ${key}`);
    return quote(column);
  }

  item(binding: OpenItemTypeBinding): ItemStorage {
    const entity = this.entity(binding.entityId);
    const lineEntity = binding.lines
      ? this.entity(binding.lines.entityId)
      : undefined;
    return {
      binding,
      entity,
      table: `north_star_module.${quote(entity.physicalTableName)}`,
      company: quote(entity.legalEntity!.column),
      column: (fieldId) => this.column(entity, fieldId),
      counterparty: this.relation(entity, binding.counterpartyRelationId),
      ...(lineEntity && binding.lines
        ? {
            lines: {
              table: `north_star_module.${quote(lineEntity.physicalTableName)}`,
              parent: this.relation(lineEntity, binding.lines.relationId),
              amount: this.column(lineEntity, binding.lines.amountFieldId),
            },
          }
        : {}),
    };
  }
}

export { Storage as OpenItemStorage };

const unquote = (identifier: string) => identifier.slice(1, -1);

interface Prepared {
  readonly request: Preparation;
  readonly binding: OpenItemOperationBinding;
  readonly company: string;
  readonly recordId: string;
  readonly expectedRevision: number;
  readonly arguments: Readonly<Record<string, unknown>>;
  readonly applications: readonly {
    readonly applicationId: string;
    readonly target: string;
    readonly amount: string;
  }[];
  /** An unapply's application lines, by record ID. */
  readonly unapplied: readonly string[];
  /**
   * OPEN-ITEM-TARGET-EXECUTE-1: a target issue's one bound, existing posted
   * source and the revision the person reviewed. Absent for every other
   * binding.
   */
  readonly source?: {
    readonly recordId: string;
    readonly expectedRevision: number;
  };
}

interface Change {
  readonly fieldId: string;
  readonly before: string | null;
  readonly after: string | null;
}

interface Applied {
  readonly revision: number;
  readonly changes: readonly Change[];
  readonly metadata: Readonly<Record<string, string | readonly string[]>>;
}

const olderBillUnread = (): never =>
  refused(
    'An older bill that is in no books has goods of this bill already, and what there is to read about it changed. Look at this bill again, then issue it. Nothing was issued.',
  );
/** BILL-TWICE-CURE: a bill of goods may carry the older bills that were read of;
 * anything else under that name is refused with the other unknown keys. */
const olderBillsGiven = (
  item: OpenItemTypeBinding,
  olderBills: unknown,
): readonly string[] =>
  item.posting?.counterRole.stockLines && olderBillsRead(olderBills)
    ? [OLDER_BILLS]
    : [];

class OpenItemCapabilityExecutor implements RegisteredCapabilityOperationExecutor {
  readonly capabilityId: string;
  readonly joinsConfirmedSteps = true;
  readonly #prepared = new WeakMap<Authorization, Prepared>();
  readonly #storage: Storage;

  constructor(
    private readonly context: PostgresCapabilityOperationExecutorContext,
    storage: StorageTargetPayloadV1,
    private readonly kind: Kind,
  ) {
    this.capabilityId = CAPABILITY[kind];
    this.#storage = new Storage(storage);
  }

  async prepareAuthorization(request: Preparation): Promise<Authorization> {
    const binding = request.definition.openItem;
    const input = request.input;
    let args = object(input) ? input.arguments : undefined;
    const scope = request.readBackDefinition.legalEntityScope;
    if (
      !binding ||
      (this.kind === 'issue'
        ? !isOpenItemIssue(binding) &&
          !isOpenItemIssueApply(binding) &&
          !isOpenItemTargetIssue(binding)
        : binding.bindingVersion !== VERSION[this.kind]) ||
      request.definition.effect.capability.targetId !== this.capabilityId ||
      request.readBackDefinition.queryType !== 'get' ||
      !scope ||
      scope.cardinality !== 'exactlyOne' ||
      !object(input) ||
      Object.keys(input).some(
        (key) => !['recordId', 'expectedRevision', 'arguments'].includes(key),
      ) ||
      typeof input.recordId !== 'string' ||
      !UUID.test(input.recordId) ||
      typeof input.expectedRevision !== 'number' ||
      !Number.isSafeInteger(input.expectedRevision) ||
      input.expectedRevision < 1 ||
      !object(args)
    )
      return refused();
    const recordId = input.recordId;
    const given = args[OLDER_BILLS];
    let applications: Prepared['applications'] = [];
    let unapplied: readonly string[] = [];
    let sourceEnd: Prepared['source'];
    let source: OpenItemTypeBinding;
    let readBackEntityId: string;
    if (isOpenItemCarryIn(binding)) {
      // MOVE-IN-1: a draft made for it becomes the open bill, for what is left
      // of it. ADOPT-4: where no books have begun it is kept with its old
      // number and no entry; the kernel decides which.
      if (
        Object.keys(args).some(
          (key) => !['mode', 'number', 'outstanding'].includes(key),
        ) ||
        args.mode !== 'create' ||
        typeof args.number !== 'string' ||
        typeof args.outstanding !== 'string' ||
        !AMOUNT.test(args.outstanding)
      )
        return refused();
      // Cleaned here for whatever door it came by: this is what is stored.
      const number = cleanOldNumber(args.number);
      if (!number || number.length > 120) return refused();
      args = { ...args, number };
      source = binding.item;
      readBackEntityId = binding.item.entityId;
    } else if (binding.bindingVersion === 'openItem.void/v1') {
      // MONEY-ASKS-1: why, and whether its lines are billed again. Nothing at
      // all is a step of another press, which bills again as ever.
      const said = VoidArguments.safeParse(args);
      if (!said.success) return refused('openItem.voidInput');
      if (
        'again' in said.data &&
        said.data.again === 'notBilled' &&
        !isCustomerInvoice(binding.item)
      )
        return refused('openItem.voidNothingDue');
      source = binding.item;
      readBackEntityId = binding.item.entityId;
    } else if (binding.bindingVersion === 'openItem.unapply/v1') {
      const ids = args.applicationIds;
      if (
        Object.keys(args).some((key) => key !== 'applicationIds') ||
        !Array.isArray(ids) ||
        ids.length === 0 ||
        ids.length > MAXIMUM_APPLICATION_LINES ||
        ids.some((id) => typeof id !== 'string' || !UUID.test(id))
      )
        return refused();
      unapplied = Object.freeze([...(ids as string[])]);
      if (new Set(unapplied).size !== unapplied.length)
        return refused('openItem.duplicateLine');
      source = binding.source;
      readBackEntityId = binding.application.entityId;
    } else if (isOpenItemIssueApply(binding)) {
      // ACCT-DOC-CORE: the issue's own arguments plus the one application.
      const issue = binding.issue;
      const lines = issue.item.lines !== undefined;
      const application = args.application;
      if (
        Object.keys(args).some(
          (key) =>
            ![
              'total',
              'application',
              ...(lines ? ['lineSetDigest'] : []),
              ...(issue.bindingVersion === 'openItem.issue/v2'
                ? ['postingDigest', 'cashAccount', 'cashMoved']
                : []),
              ...olderBillsGiven(issue.item, given),
            ].includes(key),
        ) ||
        typeof args.total !== 'string' ||
        !AMOUNT.test(args.total) ||
        !cashAccountAdmitted(args.cashAccount) ||
        !cashMovedAdmitted(args.cashAccount, args.cashMoved) ||
        (lines &&
          (typeof args.lineSetDigest !== 'string' ||
            !DIGEST.test(args.lineSetDigest))) ||
        !object(application) ||
        Object.keys(application).length !== 2 ||
        typeof application.applicationId !== 'string' ||
        !UUID.test(application.applicationId) ||
        typeof application.target !== 'string' ||
        !UUID.test(application.target)
      )
        return refused();
      applications = [
        Object.freeze({
          applicationId: application.applicationId,
          target: application.target,
          amount: args.total,
        }),
      ];
      source = issue.item;
      readBackEntityId = issue.item.entityId;
    } else if (isOpenItemTargetIssue(binding)) {
      // OPEN-ITEM-TARGET-EXECUTE-1: the target's own reviewed issue
      // arguments (always posted: the posting digest is required) plus the
      // one existing source whose credit pays the target's whole total. The
      // total is the review's canonical spelling, so the apply leg's amount
      // is fixed by the bytes the person confirmed.
      const issue = binding.issue;
      const lines = issue.item.lines !== undefined;
      const application = args.application;
      const total = units(args.total, issue.item.scale);
      if (
        Object.keys(args).some(
          (key) =>
            ![
              'total',
              'application',
              'postingDigest',
              'cashAccount',
              'cashMoved',
              ...(lines ? ['lineSetDigest'] : []),
              ...(issue.dueTerms ? ['dueDate'] : []),
              ...olderBillsGiven(issue.item, given),
            ].includes(key),
        ) ||
        !dueDateGiven(issue, args.dueDate) ||
        typeof args.total !== 'string' ||
        !AMOUNT.test(args.total) ||
        !cashAccountAdmitted(args.cashAccount) ||
        !cashMovedAdmitted(args.cashAccount, args.cashMoved) ||
        total === null ||
        total <= 0n ||
        decimal(total, issue.item.scale) !== args.total ||
        typeof args.postingDigest !== 'string' ||
        !DIGEST.test(args.postingDigest) ||
        (lines &&
          (typeof args.lineSetDigest !== 'string' ||
            !DIGEST.test(args.lineSetDigest))) ||
        !object(application) ||
        Object.keys(application).length !== 3 ||
        typeof application.applicationId !== 'string' ||
        !UUID.test(application.applicationId) ||
        typeof application.source !== 'string' ||
        !UUID.test(application.source) ||
        (binding.apply.source.entityId === issue.item.entityId &&
          application.source === recordId) ||
        typeof application.sourceRevision !== 'number' ||
        !Number.isSafeInteger(application.sourceRevision) ||
        application.sourceRevision < 1
      )
        return refused();
      if (!request.targetIssueSourceRead)
        return refused('openItem.targetIssueAuthorityUnavailable');
      applications = [
        Object.freeze({
          applicationId: application.applicationId,
          target: recordId,
          amount: args.total,
        }),
      ];
      sourceEnd = Object.freeze({
        recordId: application.source,
        expectedRevision: application.sourceRevision,
      });
      source = issue.item;
      readBackEntityId = issue.item.entityId;
    } else if (isOpenItemIssue(binding)) {
      const lines = binding.item.lines !== undefined;
      if (
        Object.keys(args).some(
          (key) =>
            ![
              'total',
              ...(lines ? ['lineSetDigest'] : []),
              ...(binding.bindingVersion === 'openItem.issue/v2'
                ? ['postingDigest', 'cashAccount', 'cashMoved']
                : []),
              ...(binding.dueTerms ? ['dueDate'] : []),
              ...(binding.item.credits ? ['again', 'dueLines'] : []),
              ...olderBillsGiven(binding.item, given),
            ].includes(key),
        ) ||
        !CreditAgainArguments.safeParse({
          ...(args.again !== undefined && { again: args.again }),
          ...(args.dueLines !== undefined && { dueLines: args.dueLines }),
        }).success ||
        !dueDateGiven(binding, args.dueDate) ||
        typeof args.total !== 'string' ||
        !AMOUNT.test(args.total) ||
        !cashAccountAdmitted(args.cashAccount) ||
        !cashMovedAdmitted(args.cashAccount, args.cashMoved) ||
        (lines &&
          (typeof args.lineSetDigest !== 'string' ||
            !DIGEST.test(args.lineSetDigest)))
      )
        return refused();
      source = binding.item;
      readBackEntityId = binding.item.entityId;
    } else {
      const lines = args.lines;
      if (
        Object.keys(args).some((key) => key !== 'lines') ||
        !Array.isArray(lines) ||
        lines.length === 0 ||
        lines.length > MAXIMUM_APPLICATION_LINES
      )
        return refused();
      applications = lines.map((line: unknown) => {
        if (
          !object(line) ||
          Object.keys(line).length !== 3 ||
          typeof line.applicationId !== 'string' ||
          !UUID.test(line.applicationId) ||
          typeof line.target !== 'string' ||
          !UUID.test(line.target) ||
          typeof line.amount !== 'string' ||
          !AMOUNT.test(line.amount)
        )
          return refused();
        return Object.freeze({
          applicationId: line.applicationId,
          target: line.target,
          amount: line.amount,
        });
      });
      if (
        new Set(applications.map((line) => line.target)).size !==
          applications.length ||
        new Set(applications.map((line) => line.applicationId)).size !==
          applications.length
      )
        return refused('openItem.duplicateLine');
      source = binding.source;
      readBackEntityId = binding.application.entityId;
    }
    if (request.readBackDefinition.sourceEntityId !== readBackEntityId)
      return refused();
    // Amendment 4 at run time too: amounts move within one direction, from
    // a credit-side item to a debit-side one. Decided on the binding alone,
    // before any record is read; the combined binding's apply leg included.
    const moved =
      isOpenItemIssueApply(binding) || isOpenItemTargetIssue(binding)
        ? binding.apply
        : binding.bindingVersion === 'openItem.apply/v1' ||
            binding.bindingVersion === 'openItem.unapply/v1'
          ? binding
          : undefined;
    if (
      moved &&
      (moved.source.direction !== moved.target.direction ||
        moved.source.side !== 'credit' ||
        moved.target.side !== 'debit')
    )
      return refused('openItem.directionMismatch');
    // The company is the STORED company of the source and of every target,
    // never an input (prior rule 3): a principal of one company naming
    // another company's records is decided for the records' company.
    // CREDIT-PART-1: one of several confirmed steps reads in their one
    // transaction, on what the steps before it wrote, and cannot make that
    // transaction read only.
    const joined = recordWriterAttempt(this.context.pool, request.context);
    const company = await withRecordWrite(
      this.context.pool,
      request.context,
      async (client) => {
        if (!joined) await client.query('SET TRANSACTION READ ONLY');
        const resolved = await withModuleRuntimeRole(client, async () => {
          const stored = async (
            item: ItemStorage,
            ids: readonly string[],
            company?: string,
          ) =>
            (
              await client.query<{ company: string }>(
                `SELECT ${item.company}::text AS company FROM ${item.table}
                  WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[])
                    AND archived_at IS NULL${company ? ` AND ${item.company}=$4` : ''}`,
                [
                  request.context.tenantId,
                  request.context.environmentId,
                  ids,
                  ...(company ? [company] : []),
                ],
              )
            ).rows.map((row) => row.company);
          const owner = await stored(this.#storage.item(source), [recordId]);
          if (owner.length !== 1) return refused('openItem.recordMissing');
          if (binding.bindingVersion === 'openItem.unapply/v1') {
            // The targets and the lines' company come from the STORED lines.
            const lines = this.#application(binding.application);
            const rows = (
              await client.query<{
                company: string;
                source: string;
                target: string;
              }>(
                `SELECT ${lines.company}::text AS company, ${lines.source}::text AS source,
                        ${lines.target}::text AS target
                   FROM ${lines.table}
                  WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[])
                    AND ${lines.company}=$4 AND archived_at IS NULL`,
                [
                  request.context.tenantId,
                  request.context.environmentId,
                  unapplied,
                  owner[0]!,
                ],
              )
            ).rows;
            if (rows.length !== unapplied.length)
              return { sourceCompany: owner[0]! };
            if (rows.some((row) => row.source !== recordId))
              return refused('openItem.applicationMismatch');
            const targets = [...new Set(rows.map((row) => row.target))];
            const companies = await stored(
              this.#storage.item(binding.target),
              targets,
              owner[0]!,
            );
            if (companies.length !== targets.length)
              return refused('openItem.recordMissing');
            if (
              [...companies, ...rows.map((row) => row.company)].some(
                (value) => value !== owner[0],
              )
            )
              return refused('openItem.companyMismatch');
          }
          if (
            binding.bindingVersion === 'openItem.apply/v1' ||
            isOpenItemIssueApply(binding)
          ) {
            const ends = isOpenItemIssueApply(binding)
              ? binding.apply
              : binding;
            // The source has one stored owner. Count each requested target
            // once in that company. A namesake elsewhere neither satisfies
            // a missing target nor makes this company's own bill ambiguous.
            const target = this.#storage.item(ends.target);
            const { rows: targets } = await client.query<{ owned: number }>(
              `SELECT count(*) FILTER (WHERE ${target.company}=$4)::int AS owned
                 FROM ${target.table}
                WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[])
                  AND archived_at IS NULL
                GROUP BY record_id`,
              [
                request.context.tenantId,
                request.context.environmentId,
                applications.map((line) => line.target),
                owner[0]!,
              ],
            );
            if (
              targets.length !== applications.length ||
              targets.some(({ owned }) => owned > 1)
            )
              return refused('openItem.recordMissing');
            if (targets.some(({ owned }) => owned !== 1))
              return refused('openItem.companyMismatch');
          }
          if (isOpenItemTargetIssue(binding) && sourceEnd) {
            // Only the target's company is resolved here. The source must
            // be visible through its released query in that same company.
            if (!request.targetIssueSourceRead) return refused();
          }
          return owner[0]!;
        });
        if (typeof resolved === 'string') return resolved;
        // Unapply archives its own lines. After a lost response the same
        // request must still reach current policy and the idempotency lock.
        // Recover only the company of this person's exact accepted request.
        // A new request must still see every live line and both live ends.
        const replay = await client.query<{ company: string | null }>(
          `SELECT i.metadata->'legalEntityId'->>'value' AS company
             FROM platform.semantic_operation_receipts r
             JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
            WHERE (r.tenant_id,r.environment_id,r.action_id,r.idempotency_key,r.principal_id,r.input_digest)
                  = ($1,$2,$3,$4,$5,$6)
              AND r.mutation_result->>'recordId'=$7
              AND i.metadata->'unapplied'->'value'=to_jsonb($8::text[])`,
          [
            request.context.tenantId,
            request.context.environmentId,
            request.definition.operationId,
            request.idempotencyKey,
            request.context.principalId,
            request.inputDigest,
            recordId,
            unapplied,
          ],
        );
        const original = replay.rows[0]?.company;
        if (!original || original !== resolved.sourceCompany)
          return refused('openItem.recordMissing');
        return original;
      },
    );
    if (isOpenItemTargetIssue(binding)) {
      if (!sourceEnd || !(await request.mayPrepareInCompany(company)))
        return refused('openItem.unavailable');
      await this.#visibleCredit(request, binding, company, sourceEnd.recordId);
    }
    const readBackRecordId =
      binding.bindingVersion === 'openItem.apply/v1'
        ? applications[0]!.applicationId
        : binding.bindingVersion === 'openItem.unapply/v1'
          ? unapplied[0]!
          : recordId;
    const authorization: Authorization = Object.freeze({
      decisionInput: Object.freeze({ legalEntityId: company }),
      legalEntityReadScopeIds: Object.freeze([company]),
      readBackArguments: Object.freeze({
        [scope.operand.parameterId]: company,
        recordId: readBackRecordId,
      }),
    });
    this.#prepared.set(
      authorization,
      Object.freeze({
        request,
        binding,
        company,
        recordId,
        expectedRevision: input.expectedRevision,
        arguments: args,
        applications,
        unapplied,
        ...(sourceEnd ? { source: sourceEnd } : {}),
      }),
    );
    return authorization;
  }

  async execute(request: Execution): Promise<SemanticOperationResultEnvelope> {
    const prepared = this.#prepared.get(request.authorization);
    this.#prepared.delete(request.authorization);
    if (
      !prepared ||
      prepared.request.context !== request.context ||
      prepared.request.definition !== request.definition ||
      prepared.request.input !== request.input ||
      prepared.request.inputDigest !== request.inputDigest ||
      prepared.request.readBackDefinition !== request.readBackDefinition ||
      prepared.request.view !== request.view
    )
      return refused();
    // Require both operation decisions and the live source read under the
    // same epoch locked by the posting transaction, including on retries.
    if (
      isOpenItemTargetIssue(prepared.binding) &&
      (!request.targetIssuePolicyVersion ||
        request.targetIssuePolicyVersion !== request.policyVersion ||
        request.policyVersion !== request.view.entryPolicyVersion)
    )
      return refused('openItem.targetIssueAuthorityUnavailable');
    // The person's confirmation: the gateway grant, verified here and
    // attested for the core, which consumes it first in the transaction.
    const grant = this.context.verifyConfirmation?.(
      request.view,
      request.definition,
      request.input,
      request.confirmationGrant ?? null,
    );
    const actor = await this.context.actorIssuer.issue(request.context);
    const answers = whoAnswers(request.context, actor);
    if (!this.context.approvalPool || !grant || !answers)
      return refused('openItem.approvalRequired');
    const { ask, human } = answers;
    // CREDIT-PART-1: an approval given for several steps at once is bound to
    // the one transaction they run in (0105), so no step is ever used alone.
    const attempt = recordWriterAttempt(this.context.pool, request.context);
    // A use of a standing yes is taken in the transaction that posts, or not at all.
    if (ask && !attempt) return refused('openItem.approvalRequired');
    await this.context.approvalPool.query(
      `SELECT platform.open_item_attest_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12${attempt ? ',$13,$14' : ''}${ask ? ',$15' : ''})`,
      [
        grant,
        this.capabilityId,
        request.context.tenantId,
        request.context.environmentId,
        request.context.principalId,
        human,
        request.view.release.releaseId,
        request.view.pointer.fence,
        request.definition.operationId,
        request.idempotencyKey,
        JSON.stringify(request.input),
        request.channel,
        ...(attempt ? [attempt.mode, attempt.attemptId] : []),
        ...(ask ? [ask] : []),
      ],
    );
    const binding = prepared.binding;
    // ACCT-DOC-CORE: one confirmation, one grant per leg. The apply leg is
    // attested from the same confirmation and consumed under the issue's
    // invocation; the deferred check refuses either leg alone at commit.
    const leg = isOpenItemIssueApply(binding)
      ? {
          grant: applyLegGrant(grant),
          input: {
            recordId: prepared.recordId,
            expectedRevision: prepared.expectedRevision + 1,
            arguments: {
              lines: prepared.applications.map((line) => ({ ...line })),
            },
          },
        }
      : isOpenItemTargetIssue(binding)
        ? {
            // OPEN-ITEM-TARGET-EXECUTE-1: the apply leg names the bound
            // source at its reviewed revision and the one line paying the
            // issued target its whole total, under the same operation.
            grant: applyLegGrant(grant),
            input: {
              recordId: (prepared.source ?? refused()).recordId,
              expectedRevision: (prepared.source ?? refused()).expectedRevision,
              arguments: {
                lines: prepared.applications.map((line) => ({ ...line })),
              },
            },
          }
        : undefined;
    // A combined operation is already one confirmation of its own.
    if (leg && attempt) return refused();
    if (leg)
      await this.context.approvalPool.query(
        'SELECT platform.open_item_attest_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
        [
          leg.grant,
          OPEN_ITEM_APPLY_CAPABILITY,
          request.context.tenantId,
          request.context.environmentId,
          request.context.principalId,
          human,
          request.view.release.releaseId,
          request.view.pointer.fence,
          request.definition.operationId,
          request.idempotencyKey,
          JSON.stringify(leg.input),
          request.channel,
        ],
      );
    const recordType =
      isOpenItemIssueApply(binding) || isOpenItemTargetIssue(binding)
        ? binding.issue.item.entityId
        : isOpenItemIssue(binding) ||
            isOpenItemCarryIn(binding) ||
            binding.bindingVersion === 'openItem.void/v1'
          ? binding.item.entityId
          : binding.source.entityId;
    // Asked before the write opens: one request never holds two connections.
    const told =
      binding.bindingVersion === 'openItem.void/v1' && binding.item.credits
        ? await readableRecordTypes(
            request.view,
            this.context.queryGateway,
            prepared.company,
            [
              ...returnCreditBindings(request.view.projections).flatMap((b) =>
                b.credit.credits.creditors.flatMap((c) => [
                  c.entityId,
                  c.lines.entityId,
                ]),
              ),
              ...billListsOf(request.view),
            ],
          )
        : binding.bindingVersion === 'openItem.void/v1' && binding.item.lines
          ? await readableRecordTypes(
              request.view,
              this.context.queryGateway,
              prepared.company,
              voidReadsOf(request.view, this.#storage.target),
            )
          : isOpenItemIssueApply(binding)
            ? await this.#unusedTold(
                request.view,
                binding.issue.item,
                prepared.company,
              )
            : isOpenItemTargetIssue(binding)
              ? await readableRecordTypes(
                  request.view,
                  this.context.queryGateway,
                  prepared.company,
                  this.#heldWorthPlan(request.view, binding)?.reads ?? [],
                )
              : isOpenItemIssue(binding)
                ? new Set([
                    ...(await this.#unusedTold(
                      request.view,
                      binding.item,
                      prepared.company,
                    )),
                    ...(prepared.arguments.again === 'bill'
                      ? await readableRecordTypes(
                          request.view,
                          this.context.queryGateway,
                          prepared.company,
                          voidReadsOf(request.view, this.#storage.target),
                        )
                      : []),
                  ])
                : new Set<string>();
    if (
      isOpenItemIssue(binding) ||
      isOpenItemIssueApply(binding) ||
      isOpenItemTargetIssue(binding)
    )
      await this.#olderStillStand(
        request,
        isOpenItemIssue(binding) ? binding.item : binding.issue.item,
        prepared,
      );
    const mutation = new PostgresTrustService(
      this.context.pool,
    ).executeIdempotentAcceptedMutation<{
      readonly recordId: string;
      readonly revision: number;
    }>(
      request.context,
      actor,
      {
        actionId: request.definition.operationId,
        idempotencyKey: request.idempotencyKey,
        inputDigest: request.inputDigest,
        releaseContentHash: request.view.release.contentHash,
        releaseId: request.view.release.releaseId,
        pointerId: request.view.pointer.pointerId,
        fence: request.view.pointer.fence,
      },
      async (client) => {
        // Lock position 0: the grant, consumed once for this exact request.
        const consumed = await client.query<{ invocation: string }>(
          'SELECT platform.open_item_consume_grant($1,$2,$3,$4,$5,$6,$7,$8) AS invocation',
          [
            grant,
            this.capabilityId,
            request.view.release.releaseId,
            request.view.pointer.fence,
            request.definition.operationId,
            request.idempotencyKey,
            JSON.stringify(request.input),
            request.channel,
          ],
        );
        const invocationId = consumed.rows[0]?.invocation;
        if (typeof invocationId !== 'string' || !UUID.test(invocationId))
          throw new Error('open-item grant consumption returned no invocation');
        if (leg)
          await client.query(
            'SELECT platform.open_item_consume_leg($1,$2,$3,$4,$5,$6,$7,$8,$9)',
            [
              leg.grant,
              grant,
              OPEN_ITEM_APPLY_CAPABILITY,
              request.view.release.releaseId,
              request.view.pointer.fence,
              request.definition.operationId,
              request.idempotencyKey,
              JSON.stringify(leg.input),
              request.channel,
            ],
          );
        // The policy the gateway decided under still holds: its epoch row is
        // held FOR SHARE to commit, so a revoked permission or membership
        // waits behind this write or refuses it.
        // Only a version this provider's live policy issued names an epoch;
        // any other cannot be checked, so a money write refuses it by name
        // rather than skip the check.
        if (!isCurrentPolicyVersion(request.policyVersion))
          return refused('openItem.policyUnverifiable');
        const epoch = await client.query<{ policy_version: string }>(
          'SELECT platform.lock_current_policy_epoch($1,$2) AS policy_version',
          [request.context.tenantId, request.context.environmentId],
        );
        if (
          currentPolicyVersionOf(epoch.rows[0]?.policy_version) !==
          request.policyVersion
        )
          return refused('openItem.policyChanged');
        const moves: ItemMove[] = [];
        const applied = isOpenItemIssueApply(binding)
          ? await this.#issueApply(
              client,
              request,
              prepared,
              binding,
              { issue: grant, use: leg!.grant },
              moves,
              told,
            )
          : isOpenItemTargetIssue(binding)
            ? await this.#issueTarget(
                client,
                request,
                prepared,
                binding,
                { issue: grant, use: leg!.grant },
                moves,
                told,
              )
            : isOpenItemIssue(binding)
              ? await this.#issue(
                  client,
                  request,
                  prepared,
                  binding,
                  grant,
                  moves,
                  told,
                )
              : binding.bindingVersion === 'openItem.apply/v1'
                ? await this.#apply(
                    client,
                    request,
                    prepared,
                    binding,
                    moves,
                    grant,
                  )
                : binding.bindingVersion === 'openItem.void/v1'
                  ? await this.#void(
                      client,
                      request,
                      prepared,
                      binding,
                      grant,
                      moves,
                      told,
                    )
                  : isOpenItemCarryIn(binding)
                    ? await this.#carryIn(
                        client,
                        request,
                        prepared,
                        binding,
                        grant,
                        moves,
                      )
                    : await this.#unapply(
                        client,
                        request,
                        prepared,
                        binding,
                        moves,
                        grant,
                      );
        if (
          isOpenItemIssue(binding) ||
          binding.bindingVersion === 'openItem.void/v1'
        )
          await this.#post(
            client,
            request,
            prepared,
            grant,
            isOpenItemIssue(binding) ? binding.item.direction : undefined,
          );
        // CREDIT-FREES-1: after the entry, whose review counted these lines as
        // billed.
        if (isOpenItemIssue(binding) && prepared.arguments.dueLines)
          await this.#creditFrees(client, request, prepared, grant, told);
        for (const move of netMoves(moves)) {
          // MOVE-IN-1: a bill of the old system is no news: what waits for
          // such a document to become Open does not start for it.
          if (!isOpenItemCarryIn(binding))
            await recordTransitions(
              client,
              move.entity,
              move.column,
              move.company,
              move.recordId,
              move.from,
              move.to,
            );
          await writeOwnMove(
            client,
            request.view,
            parsePinnedOperationCatalog(
              request.view.projections.operation.payload,
            ),
            { entityId: move.entity.entityId, recordId: move.recordId },
            request.definition.operationId,
            false,
          );
        }
        const metadata = {
          legalEntityId: {
            classification: 'INTERNAL' as const,
            value: prepared.company,
          },
          operationId: {
            classification: 'INTERNAL' as const,
            value: request.definition.operationId,
          },
          ...Object.fromEntries(
            Object.entries(applied.metadata).map(([key, value]) => [
              key,
              {
                classification: 'INTERNAL' as const,
                value: typeof value === 'string' ? value : [...value],
              },
            ]),
          ),
        };
        return {
          mutationResult: {
            recordId: prepared.recordId,
            revision: applied.revision,
          },
          command: {
            actionId: request.definition.operationId,
            causationId: null,
            channel: request.channel,
            correlationId: randomUUID(),
            // Minted by the grant's consumption, verified at commit.
            invocationId,
            metadata,
            releaseContentHash: request.view.release.contentHash,
            releaseId: request.view.release.releaseId,
            policy: {
              decision: 'ALLOW' as const,
              evaluatorVersion: request.policyEvaluatorVersion,
              policyVersion: request.policyVersion,
              relevantInputs: metadata,
              schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
            },
            change: {
              changeDocumentId: randomUUID(),
              recordId: prepared.recordId,
              recordType,
              revision: applied.revision,
              changes: applied.changes.map((change) => ({
                classification: 'INTERNAL' as const,
                fieldId: auditFieldId(change.fieldId),
                oldState:
                  change.before === null
                    ? { state: 'ABSENT' as const }
                    : { state: 'VALUE' as const, value: change.before },
                newState:
                  change.after === null
                    ? { state: 'ABSENT' as const }
                    : { state: 'VALUE' as const, value: change.after },
              })),
            },
            event: {
              eventId: randomUUID(),
              eventSchemaVersion: OPEN_ITEM_EVENT_SCHEMA_VERSION,
              eventType: request.definition.operationId.replace(
                ':operation.',
                ':event.',
              ),
              payload: metadata,
            },
            outbox: {
              outboxId: randomUUID(),
              deduplicationKey: `${request.definition.operationId}:${request.context.principalId}:${request.idempotencyKey}`,
            },
          },
        };
      },
    );
    // Asked once the transaction is over: a press never holds two connections.
    const trust = await mutation.catch((error: unknown) =>
      error instanceof BilledBeyondError &&
      !recordWriterAttempt(this.context.pool, request.context)?.whole
        ? this.#sayBilled(request.view, prepared.company, error.beyond)
        : sayLineRefusal(
            error,
            request.view,
            this.context.queryGateway,
            prepared.company,
          ),
    );
    let record: SemanticOperationResultEnvelope['readBack'] = null;
    const readBackId = (
      request.authorization.readBackArguments as { recordId: string }
    ).recordId;
    try {
      const result = await this.context.queryGateway.invoke(request.view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: request.readBackDefinition.queryId,
        arguments: request.authorization.readBackArguments,
      });
      record =
        result.records.find((row) => row.recordId === readBackId) ?? null;
    } catch (error) {
      if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
    }
    return {
      kind: 'semanticOperationResult',
      schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
      operationId: request.definition.operationId,
      outcome: 'succeeded',
      readBack: record,
      trust: {
        changeDocumentId: trust.changeDocumentId,
        domainEventId: trust.domainEventId,
        invocationId: trust.invocationId,
        outboxId: trust.outboxId,
      },
      unsupportedReason: null,
    };
  }

  /**
   * BILL-CONTROL-1: Issue that waits for an approval uses it up here, under the
   * document's own lock and before anything is read or written of it. The yes
   * is for the document and its lines exactly as they are stored now, and for
   * the lines that are over a limit now. Without one the whole press is undone;
   * the state writer refuses the stage as well (`assertRecordStateMove`).
   */
  async #useApproval(
    client: PoolClient,
    request: Execution,
    prepared: Prepared,
  ): Promise<void> {
    const move = approvedMoveOf(request.definition);
    if (!move) return;
    const used = await consumeMoveApproval(
      client,
      this.#storage.target,
      this.#storage.entity(move.entityId),
      {
        view: request.view,
        definition: request.definition,
        // What the act itself reads (its total, its accounts) is confirmed by
        // whoever presses it; an approval is of the document.
        input: {},
        amountNow: () =>
          readApprovalAmount(
            client,
            this.#storage.target,
            request.view,
            request.definition,
            prepared.recordId,
            prepared.company,
            true,
          ),
      },
      prepared.recordId,
      prepared.company,
    );
    if (!used)
      throw new ModuleRuntimeInterpreterError(
        MOVE_APPROVAL_REQUIRED,
        'This action needs an approval of the current version of the record.',
        request.definition.operationId,
      );
  }

  /** One item row, locked; refused unless it is live in the prepared company. */
  async #lock(
    client: PoolClient,
    request: Execution,
    item: ItemStorage,
    company: string,
    recordId: string,
  ): Promise<Row> {
    const result = await client.query<Row>(
      `SELECT * FROM ${item.table}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND ${item.company}=$4
        FOR NO KEY UPDATE`,
      [
        request.context.tenantId,
        request.context.environmentId,
        recordId,
        company,
      ],
    );
    const row = result.rows[0];
    if (!row || row.archived_at !== null)
      return refused('openItem.recordMissing');
    if (String(row[unquote(item.company)]) !== company)
      return refused('openItem.companyMismatch');
    return row;
  }

  /** All payment paths lock in record order. On a tie the debit target
   * comes before the credit source, as in #lockCreditedInvoice. An ID is
   * unique only within its own company and type. */
  async #lockApplicationEnds(
    client: PoolClient,
    request: Execution,
    company: string,
    source: { item: ItemStorage; id: string },
    target: { item: ItemStorage; ids: readonly string[] },
  ) {
    if (
      source.item.binding.entityId === target.item.binding.entityId &&
      target.ids.includes(source.id)
    )
      return refused('openItem.applicationMismatch');
    const ends = [
      { ...source, isSource: true },
      ...target.ids.map((id) => ({ item: target.item, id, isSource: false })),
    ].sort((a, b) => {
      if (a.id !== b.id) return a.id < b.id ? -1 : 1;
      return Number(a.isSource) - Number(b.isSource);
    });
    const touched: LockedEnd[] = [];
    const targetEnds = new Map<string, LockedEnd>();
    let sourceEnd: LockedEnd | undefined;
    for (const end of ends) {
      const row = await this.#lock(client, request, end.item, company, end.id);
      const locked = { ...end, row };
      touched.push(locked);
      if (end.isSource) sourceEnd = locked;
      else targetEnds.set(end.id, locked);
    }
    return { sourceEnd: sourceEnd!, targetEnds, touched };
  }

  async #update(
    client: PoolClient,
    request: Execution,
    item: ItemStorage,
    recordId: string,
    before: Row,
    moves: ItemMove[],
    given: readonly (readonly [string, string | null])[],
  ): Promise<number> {
    // PARTS-1: nothing is written over what is kept out of sight.
    const values = absentColumns(
      this.#storage.target,
      request.view.projections.operation.payload,
      item.entity.entityId,
    ).edit(given);
    const stateColumn = item.column(item.binding.stateFieldId);
    const updated = await client.query<{
      revision: string;
      company: string;
      state: string;
    }>(
      `UPDATE ${item.table}
          SET ${values.map(([column], index) => `${column}=$${String(index + 6)}`).join(',')},
              revision=revision+1
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND revision=$4
          AND ${item.company}=$5
        RETURNING revision, ${item.company} AS company, ${stateColumn} AS state`,
      [
        request.context.tenantId,
        request.context.environmentId,
        recordId,
        Number(before.revision),
        before[unquote(item.company)],
        ...values.map(([, value]) => value),
      ],
    );
    if (updated.rows.length !== 1) return refused('openItem.recordChanged');
    const written = updated.rows[0]!;
    const from = String(before[unquote(stateColumn)]);
    if (from !== written.state) {
      // Check the edge actually written while the row lock and transaction are
      // still ours. A refusal rolls the item update and its posting back.
      await assertRecordStateMove(client, request.view, request.definition, {
        entityId: item.entity.entityId,
        stateFieldId: item.binding.stateFieldId,
        fromStateId: from,
        toStateId: written.state,
        recordId,
        legalEntityId: written.company,
      });
      moves.push({
        entity: item.entity,
        column: unquote(stateColumn),
        company: written.company,
        recordId,
        from,
        to: written.state,
      });
    }
    return Number(written.revision);
  }

  /** The physical names of one application type. */
  #application(application: Bound<'openItem.apply/v1'>['application']) {
    const entity = this.#storage.entity(application.entityId);
    return {
      entity,
      table: `north_star_module.${quote(entity.physicalTableName)}`,
      company: quote(entity.legalEntity!.column),
      source: this.#storage.relation(entity, application.sourceRelationId),
      target: this.#storage.relation(entity, application.targetRelationId),
      amount: this.#storage.column(entity, application.amountFieldId),
    };
  }

  /**
   * The counterparty lock (the core's own namespace), read from the item the
   * request names before any row lock; callers re-check it under the row
   * lock.
   */
  async #counterparty(
    client: PoolClient,
    request: Execution,
    item: ItemStorage,
    prepared: Prepared,
  ): Promise<string> {
    const scope = [request.context.tenantId, request.context.environmentId];
    const party = await client.query<{ party: string | null }>(
      `SELECT ${item.counterparty}::text AS party FROM ${item.table}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND ${item.company}=$4`,
      [...scope, prepared.recordId, prepared.company],
    );
    const counterparty = party.rows[0]?.party;
    if (typeof counterparty !== 'string')
      return refused('openItem.recordMissing');
    await client.query(
      `SELECT pg_advisory_xact_lock(hashtextextended(
         'northstar.openitem:counterparty:' || $1::text || ':' || $2::text || ':' || $3::text || ':' || $4::text, 0))`,
      [...scope, prepared.company, counterparty],
    );
    return counterparty;
  }

  /** What stands in the way of a void: how much of the item is applied, on
   * which side, and what to do. Null when nothing is. */
  async #appliedWords(
    client: PoolClient,
    request: Execution,
    binding: Bound<'openItem.void/v1'>,
    item: ItemStorage,
    row: Row,
    recordId: string,
  ): Promise<string | null> {
    const { scale } = binding.item;
    const sum = (ledger: OpenItemLedger) =>
      this.#ledgerSum(
        client,
        request,
        ledger,
        recordId,
        scale,
        String(row[unquote(item.company)]),
      );
    const applied = await sum(binding.ledger);
    if (applied === 0n) return null;
    // A payment or a credit is the source of its application lines.
    const sources = new Set(
      parsePinnedOperationCatalog(
        request.view.projections.operation.payload,
      ).flatMap((op) => {
        const other = 'openItem' in op ? op.openItem : undefined;
        return other?.bindingVersion === 'openItem.apply/v1'
          ? [
              `${other.application.entityId} ${other.application.sourceRelationId}`,
            ]
          : [];
      }),
    );
    const given = await sum(
      binding.ledger.filter((l) =>
        sources.has(`${l.entityId} ${l.relationId}`),
      ),
    );
    const currency = String(
      row[unquote(item.column(binding.item.currencyFieldId))] ?? '',
    ).trim();
    const amount =
      `${currency} ${decimal(applied, scale).replace(/(\.\d\d)(\d*?)0+$/u, '$1$2')}`.trim();
    return given !== 0n
      ? `${amount} of it is applied to other records, so it cannot be voided. Release that first: open “Show applied amounts” here and press Release, then void it. Nothing was changed.`
      : `A payment or credit of ${amount} is applied to it, so it cannot be voided. Release that first: open the payment or credit, “Show applied amounts”, and press Release. Then void this one. Nothing was changed.`;
  }

  /** An item's live applied amount across every application type naming it. */
  async #ledgerSum(
    client: PoolClient,
    request: Execution,
    ledger: OpenItemLedger,
    recordId: string,
    scale: number,
    company: string,
  ): Promise<bigint> {
    let sum = 0n;
    for (const entry of ledger) {
      const entity = this.#storage.entity(entry.entityId);
      const result = await client.query<{ sum: string | null }>(
        `SELECT coalesce(sum(${this.#storage.column(entity, entry.amountFieldId)}), 0)::text AS sum
           FROM north_star_module.${quote(entity.physicalTableName)}
          WHERE tenant_id=$1 AND environment_id=$2
            AND ${this.#storage.relation(entity, entry.relationId)}=$3
            AND ${quote(entity.legalEntity!.column)}=$4 AND archived_at IS NULL`,
        [
          request.context.tenantId,
          request.context.environmentId,
          recordId,
          company,
        ],
      );
      const value = units(result.rows[0]?.sum ?? null, scale);
      if (value === null) return refused('openItem.appliedDiverged');
      sum += value;
    }
    return sum;
  }

  /**
   * DEPOSIT-HOLD-1 (review B1): releasing held money gives the credit its
   * balance back at once, but the books keep the liability until the hold is
   * voided. Used in that gap, the same money would be held twice, paid out or
   * applied while still booked as owed. So a credit funds nothing while a hold
   * it once funded is issued, not void and no longer fully funded. A release
   * and a use both take the credit's row lock, so under that lock no release
   * is missed; a void only ever lifts the refusal.
   */
  async #refuseUnvoidedHold(
    client: PoolClient,
    view: Execution['view'],
    scope: { readonly tenantId: string; readonly environmentId: string },
    credit: string,
    recordId: string,
    company: string,
  ): Promise<void> {
    for (const op of parsePinnedOperationCatalog(
      view.projections.operation.payload,
    )) {
      const binding = 'openItem' in op ? op.openItem : undefined;
      if (
        !isOpenItemTargetIssue(binding) ||
        !holdsMoney(binding) ||
        binding.apply.source.entityId !== credit
      )
        continue;
      const lines = this.#application(binding.apply.application);
      const hold = this.#storage.item(binding.issue.item);
      const { open, partiallySettled } = binding.issue.item.states;
      const found = await client.query(
        `SELECT 1 FROM ${lines.table} a
           JOIN ${hold.table} h ON (h.tenant_id,h.environment_id,h.record_id)=(a.tenant_id,a.environment_id,a.${lines.target})
          WHERE a.tenant_id=$1 AND a.environment_id=$2 AND a.${lines.source}=$3
            AND a.${lines.company}=$6
            AND h.${hold.company}=$6
            AND a.archived_at IS NOT NULL AND h.archived_at IS NULL
            AND h.${hold.column(binding.issue.item.stateFieldId)} IN ($4,$5)
          LIMIT 1`,
        [
          scope.tenantId,
          scope.environmentId,
          recordId,
          open,
          partiallySettled,
          company,
        ],
      );
      if (found.rows.length) return refused(HOLD_NOT_VOIDED);
    }
  }

  /** MONEY-ASKS-1: what the records a hold is for are worth, by the release;
   * undefined for a target issue that holds no customer's money: what a supplier
   * was paid ahead is measured against no price (BATCH-285). */
  #heldWorthPlan(
    view: Execution['view'],
    binding: Bound<typeof TARGET_ISSUE_BINDING_VERSION>,
  ) {
    return isHeldMoney(binding.issue.item)
      ? (heldWorthPlan(
          view,
          this.context.projection(PROJECTION_FAMILY_IDS.storageTarget)
            .payload as StorageTargetPayloadV1,
          binding.issue.item.entityId,
        ) ?? undefined)
      : undefined;
  }

  /** What a review says of a hold beside what its record bills, in this
   * person's words; refused above it where the design says that the money is a
   * part of the price. `above`: every figure, to be written down with a hold
   * that goes above it. Asked as the module's role. */
  async #withinWorth(
    client: PoolClient,
    scope: { readonly tenantId: string; readonly environmentId: string },
    plan: ReturnType<typeof heldWorthPlan> | undefined,
    told: ReadonlySet<string>,
    hold: {
      readonly company: string;
      readonly entityId: string;
      readonly holdId: string;
      readonly currency: string;
      readonly amount: string;
    },
    lock: boolean,
  ): Promise<{ readonly said: string; readonly above: string | null } | null> {
    if (!plan) return null;
    const answer = await heldWorth(
      client,
      this.context.projection(PROJECTION_FAMILY_IDS.storageTarget)
        .payload as StorageTargetPayloadV1,
      plan,
      {
        ...hold,
        tenantId: scope.tenantId,
        environmentId: scope.environmentId,
        lock,
      },
    );
    if (!answer) return null;
    if (answer.refused)
      return refusedInWords(
        'openItem.holdAboveWorth',
        sayFor([answer.refused], told)[0]!.text,
      );
    return {
      said: sayFor([answer.said], told)[0]!.text,
      above: answer.above,
    };
  }

  /** Refused unless the item's stored applied equals its ledger's live sum. */
  async #gate(
    client: PoolClient,
    request: Execution,
    item: ItemStorage,
    ledger: OpenItemLedger,
    recordId: string,
    company: string,
  ): Promise<void> {
    const scale = item.binding.scale;
    const stored = await client.query<{ applied: string | null }>(
      `SELECT ${item.column(item.binding.appliedFieldId)}::text AS applied
         FROM ${item.table}
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND ${item.company}=$4`,
      [
        request.context.tenantId,
        request.context.environmentId,
        recordId,
        company,
      ],
    );
    const applied = units(stored.rows[0]?.applied ?? null, scale);
    if (
      applied === null ||
      applied !==
        (await this.#ledgerSum(
          client,
          request,
          ledger,
          recordId,
          scale,
          company,
        ))
    )
      return refused('openItem.appliedDiverged');
  }

  /**
   * CUSTOMER-TERMS-1: the day this draft is due, from the days to pay as they
   * stand now; absent where its type names none. The caller holds the header.
   */
  async #due(
    client: PoolClient,
    context: { readonly tenantId: string; readonly environmentId: string },
    binding: OpenItemIssueBinding,
    company: string,
    recordId: string,
    /** Who said it is told to who may read that; absent: no date is named. */
    told?: Awaited<ReturnType<typeof dueReaders>>,
  ): Promise<DocumentDue | undefined> {
    if (!binding.dueTerms) return undefined;
    try {
      return await documentDue(
        client,
        {
          tenantId: context.tenantId,
          environmentId: context.environmentId,
          storage: this.#storage.target,
          item: binding.item,
          due: binding.dueTerms,
          company,
        },
        recordId,
        told,
      );
    } catch (error) {
      if (error instanceof DueTermsRefusal)
        return refusedInWords('openItem.dueDateUnknown', error.message);
      throw error;
    }
  }

  async #draftAmounts(
    client: PoolClient,
    { context, view }: Pick<IssueReviewRequest, 'context' | 'view'>,
    binding: OpenItemIssueBinding,
    item: ItemStorage,
    recordId: string,
    row: Row,
    expectedLineSetDigest?: unknown,
  ) {
    const { scale } = binding.item;
    const tax = binding.tax;
    // The caller locked the header in one company. The same header ID can
    // name another company's draft and cannot identify this set of lines.
    const company = String(row[unquote(item.company)]);
    let total: bigint;
    let taxLines: TaxLine[] = [];
    let lineRows: readonly { record_id: string; revision: string }[] = [];
    let lineSetDigest: string | undefined;
    let named: readonly NamedLine[] = [];
    if (item.lines) {
      const lineEntity = this.#storage.entity(binding.item.lines!.entityId);
      const lineText = (fieldId: string | undefined) =>
        fieldId === undefined
          ? 'NULL'
          : `${this.#storage.column(lineEntity, fieldId)}::text`;
      // ASSET-LINES-1: the review of a supplier's bill names its lines too.
      const wordsOfLines = tax || binding.item.direction === 'payable';
      const lineNumber = lineEntity.columns.find(
        (c) =>
          wordsOfLines &&
          c.canonicalFieldId === docgenLineNumberFieldId(lineEntity.entityId),
      )?.canonicalFieldId;
      const lines = await client.query<{
        record_id: string;
        revision: string;
        amount: string | null;
        tax_code: string | null;
        exemption_reason: string | null;
        exempt_components: string | null;
        name: string | null;
        number: string | null;
      }>(
        `SELECT record_id::text, revision::text, ${wordsOfLines ? lineNameExpression(view, lineEntity) : 'NULL'} AS name,
                  ${lineText(lineNumber)} AS number, ${item.lines.amount}::text AS amount,
                  ${lineText(tax?.lineTaxCodeFieldId)} AS tax_code,
                  ${lineText(tax?.lineExemptionReasonFieldId)} AS exemption_reason,
                  ${lineText(tax?.lineExemptComponentsFieldId)} AS exempt_components
             FROM ${item.lines.table}
            WHERE tenant_id=$1 AND environment_id=$2 AND ${item.lines.parent}=$3
              AND ${this.#storage.company(lineEntity)}=$4 AND archived_at IS NULL
            ORDER BY record_id`,
        [context.tenantId, context.environmentId, recordId, company],
      );
      lineSetDigest = openItemLineSetDigest(
        lines.rows.map((line) => ({
          recordId: line.record_id,
          revision: Number(line.revision),
        })),
      );
      if (expectedLineSetDigest !== undefined) {
        if (lineSetDigest !== expectedLineSetDigest)
          return refused('openItem.linesChanged');
      }
      if (lines.rows.length === 0) return refused('openItem.noLines');
      lineRows = lines.rows;
      named = lines.rows;
      total = 0n;
      for (const line of lines.rows) {
        const amount = units(line.amount, scale);
        if (amount === null) return refused('openItem.lineAmountMissing');
        if (amount < 0n)
          // PREPAID-SPREAD-1: said in words where lines run over months.
          return refused(
            binding.item.posting?.counterRole.recognition
              ? 'recognition.lineNegative'
              : 'openItem.lineNegative',
          );
        total += amount;
      }
      // TAX-2: every line names its code from its STORED field; a blank
      // code refuses by name and is never taxed as nothing. SALES-TAX-T3A: a
      // credit of invoice lines names none, the database reads the invoice's.
      // SALES-TAX-T4A: with tax rules a blank code is theirs to answer.
      const blank =
        tax?.fromInvoice || tax?.rules
          ? []
          : lines.rows
              .filter((line) => tax && !line.tax_code?.trim())
              // As a person counts them; the rows come in the order of their IDs.
              .sort(byLineNumber);
      if (blank.length)
        return refusedInWords(
          'openItem.lineTaxCodeMissing',
          linesWithoutTaxCode(blank, lines.rows.length),
        );
      if (tax && !tax.fromInvoice)
        taxLines = lines.rows.map((line) => {
          const code = (line.tax_code ?? '').trim();
          const exemption = lineExemptions(
            line.record_id,
            line.exemption_reason,
            line.exempt_components,
          );
          if (!exemption.ok) return refused('openItem.taxExemptionInvalid');
          return {
            lineId: line.record_id,
            code,
            base: decimal(units(line.amount, scale)!, scale),
            exemptions: exemption.exemptions,
          };
        });
    } else {
      const amount = units(
        row[unquote(item.column(binding.item.amountFieldId!))] ?? null,
        scale,
      );
      if (amount === null) return refused('openItem.amountMissing');
      if (amount < 0n) return refused('openItem.amountNegative');
      total = amount;
    }
    // The dates and currency the assessment reads, from the STORED row
    // under the header lock, as text (never a client-side date).
    const stored = tax
      ? (
          await client.query<{
            document_date: string | null;
            tax_point: string | null;
            currency: string | null;
          }>(
            `SELECT ${item.column(tax.documentDateFieldId)}::text AS document_date,
                      ${tax.taxPointFieldId ? `${item.column(tax.taxPointFieldId)}::text` : 'NULL'} AS tax_point,
                      ${item.column(binding.item.currencyFieldId)}::text AS currency
                 FROM ${item.table}
                WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND ${item.company}=$4`,
            [context.tenantId, context.environmentId, recordId, company],
          )
        ).rows[0]
      : undefined;
    return { row, total, stored, taxLines, lineRows, lineSetDigest, named };
  }

  /**
   * SALES-TAX-T4A: on a type with tax rules one database check answers for
   * every line of the draft just read, however it arrived, and says why where
   * it cannot. The header is locked, and no rule of the company is entered
   * from here until the transaction ends.
   */
  async #byTaxRules<
    T extends {
      readonly taxLines: readonly TaxLine[];
      readonly named: readonly NamedLine[];
    },
  >(
    client: PoolClient,
    view: Execution['view'],
    binding: OpenItemIssueBinding,
    company: string,
    recordId: string,
    draft: T,
  ): Promise<T> {
    if (!binding.tax?.rules) return draft;
    const answers = await taxAnswers(
      client,
      view,
      binding.item.entityId,
      recordId,
      company,
    );
    const lines = [...draft.named].sort(byLineNumber).map((line) => ({
      ...line,
      answer: answers.get(line.record_id),
    }));
    if (answers.size !== lines.length || lines.some((line) => !line.answer))
      return refused('openItem.linesChanged');
    const words = taxAnswerRefusal(
      lines.map(({ name, number, amount, answer }) => ({
        name,
        number,
        ...(amount === undefined ? {} : { amount }),
        answer: answer!,
      })),
    );
    if (words) return refusedInWords('openItem.lineTaxAnswer', words);
    return {
      ...draft,
      taxLines: draft.taxLines.map((line) => ({
        ...line,
        code: answers.get(line.lineId)!.code!,
      })),
    };
  }

  /** STEPS-2 (c): told beside the review by a list that issues. */
  describeIssued(
    request: Parameters<
      NonNullable<RegisteredCapabilityOperationExecutor['describeIssued']>
    >[0],
  ): Promise<IssuedInvoice> {
    return readIssuedInvoice(this.context.queryGateway, request);
  }

  /** CURRENCY-1: the gain or loss of a use, or of taking it back, in words. */
  async reviewUse(request: UseReviewRequest): Promise<string> {
    const { openItem: binding, operationId } = request.definition;
    const input = request.input as {
      readonly recordId?: string;
      readonly arguments?: {
        readonly lines?: readonly { target: string; amount: string }[];
        readonly applicationIds?: readonly string[];
      };
    };
    const back = binding?.bindingVersion === 'openItem.unapply/v1';
    if (!back && binding?.bindingVersion !== 'openItem.apply/v1') return '';
    const uses = back
      ? (input.arguments?.applicationIds ?? []).map((id) => ({ id }))
      : (input.arguments?.lines ?? []).map(({ target, amount }) => ({
          target,
          amount,
        }));
    // Beside ticked rows the payment was issued in this very transaction.
    return withRecordWrite(this.context.pool, request.context, async (client) =>
      useResultWords(
        await this.#useResults(
          client,
          request.view.release.releaseId,
          operationId,
          request.company,
          input.recordId ?? '',
          uses,
        ),
        back,
      ),
    );
  }

  async #useResults(
    client: PoolClient,
    releaseId: string,
    operationId: string,
    company: string,
    source: string,
    uses: readonly object[],
  ): Promise<UseResults | null> {
    return (
      (
        await client.query<{ told: UseResults | null }>(
          'SELECT platform.open_item_settle_preview($1,$2,$3,$4,$5::jsonb) AS told',
          [releaseId, operationId, company, source, JSON.stringify(uses)],
        )
      ).rows[0]?.told ?? null
    );
  }

  async prepareIssueReview(
    request: IssueReviewRequest,
  ): Promise<OperationReview> {
    // A revision may change between the authorized query and the header lock.
    // Retry the scoped read before producing any plan or minting a grant.
    for (let attempt = 0; attempt < 2; attempt++) {
      const review = await this.#reviewVisibleDraft(request);
      if (review) return this.#sayWhatChanged(request, review);
    }
    return refused('openItem.recordChanged');
  }

  /** PAY-FILE-1: what stands on this Issue and is not met: a warning is said
   * beside the figures, a refusal is said instead of them. */
  async #sayWhatChanged(
    request: IssueReviewRequest,
    review: OperationReview,
  ): Promise<OperationReview> {
    const binding = isOpenItemTargetIssue(request.definition.openItem)
      ? request.definition.openItem.issue
      : request.definition.openItem;
    const asked =
      isOpenItemIssue(binding) &&
      issueConditionsIn(request.view, binding.item.entityId);
    if (!asked) return review;
    // As the review itself: inside a list, on what its steps before made.
    const unmet = await withRecordWrite(
      this.context.pool,
      request.context,
      (client) =>
        withModuleRuntimeRole(client, () =>
          unmetOnIssue(
            client,
            this.#storage.target,
            asked,
            request.recordId,
            request.company,
          ),
        ),
    );
    const facts: string[] = [];
    for (const one of unmet) {
      const sentence = one.say(await this.#nameToTell(request, one));
      if (one.stops) this.#refuseIssue(request.definition.label, sentence);
      facts.push(sentence);
    }
    return withWarnings(review, facts);
  }
  #refuseIssue(label: string | undefined, sentence: string): never {
    return refusedInWords(
      'openItem.waits',
      MOVE_CONDITION_SENTENCES.refused(label ?? 'Issue', sentence),
    );
  }
  /** What a record is called, by the person's own read of it; else null. */
  async #nameToTell(
    { view, company }: Pick<IssueReviewRequest, 'view' | 'company'>,
    { entityId, recordId }: UnmetOnIssue,
  ): Promise<string | null> {
    const name = (
      await readRecordLabels(
        this.context.queryGateway,
        view,
        entityId,
        [recordId],
        company,
      )
    ).get(recordId);
    return name === undefined ||
      name === UNOPENABLE_RECORD ||
      name === UNTITLED_RECORD
      ? null
      : name;
  }

  /**
   * CREDIT-PART-1 (review B1): the credits that already take something off the
   * invoice, from the plan the confirmation binds, and the part of the
   * customer's credit notes that is on no invoice, which only warns: also when
   * it was paid back, because then the money already went out once. Each is named under the
   * person's own read rights; one they may not read is said without details.
   */
  async #creditWarnings(
    request: IssueReviewRequest,
    currency: string,
    used: readonly CountedCredit[],
    unused: readonly UnusedCredit[],
    direction: OpenItemTypeBinding['direction'],
  ): Promise<string> {
    const operations = parsePinnedOperationCatalog(
      request.view.projections.operation.payload,
    );
    const nameOf = async (credit: CountedCredit | UnusedCredit) => {
      const issue = operations.find(
        (op) =>
          'openItem' in op &&
          isOpenItemIssue(op.openItem) &&
          op.openItem.item.entityId === credit.entity,
      );
      const binding = issue && 'openItem' in issue ? issue.openItem : undefined;
      const queryId = issue?.readBackQueryId;
      const query =
        queryId && registeredQueryFromPinnedView(request.view, queryId);
      if (!query || !query.legalEntityScope || !isOpenItemIssue(binding))
        return undefined;
      // Asked first, so a review writes no denied read into the audit.
      if (
        (await this.context.queryGateway.previewEligibility(
          request.view,
          query.queryId,
          request.company,
        )) !== 'eligible'
      )
        return undefined;
      try {
        const result = await this.context.queryGateway.invoke(request.view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: query.queryId,
          arguments: {
            [query.legalEntityScope.operand.parameterId]: request.company,
            recordId: credit.record,
          },
        });
        const number = result.records.find(
          (row) => row.recordId === credit.record,
        )?.values[binding.item.numberFieldId];
        const back =
          'paidBack' in credit
            ? (units(credit.paidBack, binding.item.scale) ?? 0n)
            : 0n;
        const gone =
          back <= 0n || !('paidBack' in credit)
            ? ''
            : back === units(credit.amount, binding.item.scale)
              ? ', paid back'
              : `, of which ${currency} ${credit.paidBack} paid back`;
        return typeof number === 'string' && number !== ''
          ? `${number} (${currency} ${credit.amount}${gone})`
          : undefined;
      } catch (error) {
        if (error instanceof SemanticQueryPolicyDeniedError) return undefined;
        throw error;
      }
    };
    const list = async (all: readonly CountedCredit[]) => {
      const named: string[] = [];
      for (const credit of all.slice(0, NAMED_CREDITS)) {
        const name = await nameOf(credit);
        if (name) named.push(name);
      }
      const hidden = all.length - named.length;
      if (hidden > 0)
        named.push(
          `${String(hidden)} ${named.length ? 'more' : hidden === 1 ? 'credit' : 'credits'} not shown here`,
        );
      return named.join(', ');
    };
    return [
      ...(used.length
        ? [
            `Credits already taken off this ${ofDirection(direction, 'invoice')}: ${await list(used)}. All credits together never take more than it billed.`,
          ]
        : []),
      ...(unused.length
        ? [
            `${ofDirection(direction, 'This customer also has credit not used on any invoice')}: ${await list(unused)}. If it was given for this ${ofDirection(direction, 'invoice')}, do not credit the same amount again.`,
          ]
        : []),
    ].join(' ');
  }

  /**
   * Every issued, not void credit note of the customer in one currency, for
   * the part that is on no invoice, whatever its state: free, held for a
   * record or paid back. One dated before the invoice is named only while some
   * of it is left to use: a business that bills later can give it first.
   */
  async #unusedCredits(
    client: PoolClient,
    request: IssueReviewRequest,
    credits: NonNullable<OpenItemTypeBinding['credits']>,
    company: string,
    counterparty: string,
    currency: string,
    invoice: string,
    direction: OpenItemTypeBinding['direction'],
  ): Promise<UnusedCredit[]> {
    const items = new Map<string, OpenItemTypeBinding>();
    const uses = new Map<string, OpenItemApplyEnds>();
    for (const op of parsePinnedOperationCatalog(
      request.view.projections.operation.payload,
    )) {
      const binding = 'openItem' in op ? op.openItem : undefined;
      if (!binding) continue;
      if (isOpenItemIssue(binding))
        items.set(binding.item.entityId, binding.item);
      const apply =
        isOpenItemIssueApply(binding) || isOpenItemTargetIssue(binding)
          ? binding.apply
          : binding.bindingVersion === 'openItem.apply/v1'
            ? binding
            : undefined;
      if (apply) uses.set(apply.application.entityId, apply);
    }
    const billed = this.#storage.entity(credits.invoice.entityId);
    const found: (UnusedCredit & { readonly day: string })[] = [];
    for (const item of items.values()) {
      if (
        item.direction !== direction ||
        item.side !== 'credit' ||
        !item.posting ||
        !countsAsCredit(item) ||
        // A line credit names its own invoice, so it was not given for this one.
        item.credits
      )
        continue;
      const {
        table,
        company: owner,
        column,
        counterparty: party,
      } = this.#storage.item(item);
      const taken = (what: 'invoice' | 'paidBack') =>
        [...uses.values()]
          .filter(
            ({ source, target }) =>
              source.entityId === item.entityId &&
              creditUsedFor(target) === what,
          )
          .map(({ application }) => {
            const entity = this.#storage.entity(application.entityId);
            return ` + coalesce((SELECT sum(a.${this.#storage.column(entity, application.amountFieldId)})
              FROM ${this.#storage.table(entity)} a
             WHERE (a.tenant_id,a.environment_id,a.${this.#storage.relation(entity, application.sourceRelationId)})
                 =(h.tenant_id,h.environment_id,h.record_id) AND a.archived_at IS NULL
               AND a.${this.#storage.company(entity)}=h.${owner}),0)`;
          })
          .join('');
      const total = `h.${column(item.totalFieldId)}`;
      const day = `h.${column(item.posting.documentDateFieldId)}`;
      const { rows } = await client.query<{
        record: string;
        amount: string;
        paid_back: string;
        day: string;
      }>(
        `SELECT record, amount::text, paid_back::text, day FROM (
           SELECT h.record_id::text AS record, ${total} - (0${taken('invoice')}) AS amount,
                  0${taken('paidBack')} AS paid_back, ${day}::text AS day
             FROM ${table} h
            WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.${owner}=$3
              AND h.${party}=$4 AND h.${column(item.currencyFieldId)}=$5
              AND h.${column(item.stateFieldId)} = ANY($6) AND h.archived_at IS NULL
              AND (h.${column(item.stateFieldId)} = ANY($8) OR ${day} >= (SELECT i.${this.#storage.column(billed, credits.invoice.documentDateFieldId)}
                    FROM ${this.#storage.table(billed)} i
                   WHERE i.tenant_id=$1 AND i.environment_id=$2 AND i.record_id=$7
                     AND i.${this.#storage.company(billed)}=$3))) c
          WHERE amount > 0`,
        [
          request.context.tenantId,
          request.context.environmentId,
          company,
          counterparty,
          currency,
          [item.states.open, item.states.partiallySettled, item.states.settled],
          invoice,
          [item.states.open, item.states.partiallySettled],
        ],
      );
      for (const row of rows)
        found.push({
          entity: item.entityId,
          record: row.record,
          amount: row.amount,
          paidBack: row.paid_back,
          day: row.day,
        });
    }
    // The newest first: only so many are named.
    return found.sort(
      (left, right) =>
        right.day.localeCompare(left.day) ||
        left.record.localeCompare(right.record),
    );
  }

  /**
   * The credits already taken off an invoice, for a review whose plan does not
   * list them because the books have not started. What limits a credit stays
   * the database's own count (`open_item_invoice_credits`, 0241).
   */
  async #creditsOnInvoice(
    client: PoolClient,
    context: IssueReviewRequest['context'],
    credits: NonNullable<OpenItemTypeBinding['credits']>,
    company: string,
    invoice: string,
    own: string,
  ): Promise<CountedCredit[]> {
    const found = new Map<string, CountedCredit>();
    const scope = [context.tenantId, context.environmentId, company, invoice];
    type Taken = { record: string; amount: string };
    for (const creditor of credits.creditors) {
      const head = this.#storage.entity(creditor.entityId);
      const line = this.#storage.entity(creditor.lines.entityId);
      const { rows } = await client.query<Taken>(
        `SELECT h.record_id::text AS record, sum(l.${this.#storage.column(line, creditor.lines.amountFieldId)})::text AS amount
           FROM ${this.#storage.table(head)} h JOIN ${this.#storage.table(line)} l
             ON (l.tenant_id,l.environment_id,l.${this.#storage.relation(line, creditor.lines.relationId)})
               =(h.tenant_id,h.environment_id,h.record_id)
          WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.${this.#storage.company(head)}=$3
            AND h.${this.#storage.relation(head, creditor.invoiceRelationId)}=$4 AND h.record_id<>$5
            AND h.${this.#storage.column(head, creditor.stateFieldId)} = ANY($6)
            AND h.archived_at IS NULL AND l.archived_at IS NULL GROUP BY 1 ORDER BY 1`,
        [...scope, own, creditor.live],
      );
      for (const row of rows)
        found.set(row.record, { entity: creditor.entityId, ...row });
    }
    const lined = new Set(found.keys());
    for (const { application, credit } of credits.uses) {
      const entity = this.#storage.entity(application.entityId);
      const source = this.#storage.relation(
        entity,
        application.sourceRelationId,
      );
      const { rows } = await client.query<Taken>(
        `SELECT ${source}::text AS record, sum(${this.#storage.column(entity, application.amountFieldId)})::text AS amount
           FROM ${this.#storage.table(entity)}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${this.#storage.company(entity)}=$3
            AND ${this.#storage.relation(entity, application.targetRelationId)}=$4
            AND ${source}<>$5 AND archived_at IS NULL GROUP BY 1 ORDER BY 1`,
        [...scope, own],
      );
      for (const row of rows)
        if (!lined.has(row.record))
          found.set(row.record, { entity: credit.entityId, ...row });
    }
    return [...found.values()];
  }

  /** PART-FOR-JOB-1: a line whose goods cost its record at their take. */
  async #costedTwice(
    client: PoolClient,
    view: IssueReviewRequest['view'],
    { item }: OpenItemIssueBinding,
    company: string,
    recordId: string,
  ): Promise<CostedTwice | null> {
    const cost = item.posting?.counterRole.costObjectLink;
    if (!cost || !item.lines) return null;
    // BATCH-260: only a supplier's bill brings a cost to a record. What a
    // customer is billed or credited is no cost of it, and a supplier's credit
    // takes one away, also one that came twice.
    if (item.direction !== 'payable' || item.side !== 'debit') return null;
    const bill = {
      recordId,
      company,
      parentRelationId: item.lines.relationId,
      costRelationId: cost,
    };
    return withModuleRuntimeRole(client, () =>
      costedTwice(client, this.#storage.target, view, bill),
    );
  }

  /**
   * SHOP-RESULT-1A: the review says which shop, department or place each income
   * and cost is booked for, by the name this person may read. A paper that gives
   * no such kind keeps the columns it had.
   */
  async #withMarks(
    view: IssueReviewRequest['view'],
    company: string,
    { item }: OpenItemIssueBinding,
    reviewed: OperationReview | undefined,
    marked: MarkedReview | undefined,
  ): Promise<OperationReview | undefined> {
    const given = (
      item.posting?.counterRole.dimensionLinks ??
      item.credits?.invoice.dimensionLinks ??
      // SHOP-RESULT-2, BILL-PRICE-1: a price difference takes the mark of the goods.
      (item.returned || marked?.legs.some(({ dimensions }) => dimensions)
        ? goodsKinds(view).map((dimensionId) => ({ dimensionId }))
        : [])
    ).map(({ dimensionId }) => dimensionId);
    if (!reviewed || !marked || given.length === 0) return reviewed;
    const { columns, cells } = await resultMarkColumns(
      this.context.queryGateway,
      view,
      company,
      given,
      marked.legs,
    );
    const nameOf = await resultMarkNames(
      this.context.queryGateway,
      view,
      company,
      marked.months,
    );
    const months = marked.months
      .filter(({ dimensions }) => dimensions.length > 0)
      .map(
        ({ amount, dimensions }) =>
          ` The months of ${amount} are booked for ${dimensions.map(nameOf).join(', ')}.`,
      );
    return {
      ...reviewed,
      summary: reviewed.summary + months.join(''),
      columns: [...reviewed.columns, ...columns],
      rows: reviewed.rows.map((row, at) => [...row, ...cells[at]!]),
    };
  }

  /** BILL-TWICE-1: one delivery is billed once, asked under the bill's lock and
   * in the turn of each arrival line it names. The turn of its number series
   * comes first, as in a list that issues several (STEPS-2). */
  async #onceBilled(
    client: PoolClient,
    { view, context }: Pick<Execution, 'view' | 'context'>,
    item: OpenItemTypeBinding,
    company: string,
    recordId: string,
    /** The older bills this person read of before the yes, and that cannot be
     * made void. Null where an older bill itself comes in: nobody reviews it. */
    read: readonly string[] | null,
  ): Promise<readonly OlderBilled[]> {
    if (!item.posting?.counterRole.stockLines) return [];
    await lockIssueNumbers(client, context, company, [item.number.sequenceId]);
    const { lines, outside, mayGoOn } = await billedLines(
      client,
      this.#storage.target,
      view,
      item,
      company,
      recordId,
      true,
    );
    const own = billKey(item.entityId, recordId);
    const { beyond, told } = beyondOlder(
      lines,
      own,
      new Set(mayGoOn ? read?.filter((one) => outside.has(one)) : []),
    );
    if (!beyond) return told;
    const olderAlone = !beyondOlder(lines, own, new Set(outside.keys())).beyond;
    // Goods went back since, say: an older bill it meets now was not there to read.
    if (read && mayGoOn && olderAlone) return olderBillUnread();
    throw new BilledBeyondError({
      ...beyond,
      ownPage: read !== null && olderAlone,
    });
  }
  /** BILL-TWICE-CURE: what was read still holds: each of these older bills that
   * is in no books cannot be made void. Asked before the write opens. */
  async #olderStillStand(
    { view, context }: Execution,
    item: OpenItemTypeBinding,
    { company, recordId, arguments: given }: Prepared,
  ): Promise<void> {
    const read = given[OLDER_BILLS] as readonly string[] | undefined;
    if (!read || recordWriterAttempt(this.context.pool, context)) return;
    const { outside } = await withRecordWrite(
      this.context.pool,
      context,
      (client) =>
        billedLines(
          client,
          this.#storage.target,
          view,
          item,
          company,
          recordId,
          false,
        ),
    );
    const asked = new Map([...outside].filter(([id]) => read.includes(id)));
    const stuck = await cannotBeVoid(this.context.pool, view, company, asked);
    if (stuck.size < asked.size) olderBillUnread();
  }
  /** It in the names this person may read, on no open transaction. */
  async #sayBilled(
    view: IssueReviewRequest['view'],
    company: string,
    beyond: BilledBeyond,
  ): Promise<never> {
    return refused(
      billedBeyondWords(
        beyond,
        await namesOfBills(this.context.queryGateway, view, company, [
          beyond.line,
        ]),
      ),
    );
  }
  /** The same before the yes, and what this person then reads of older bills. */
  async #refuseBilledTwice(
    { view, context }: IssueReviewRequest,
    { item }: OpenItemIssueBinding,
    company: string,
    recordId: string,
  ): Promise<{ readonly says: string; readonly bills: string[] } | null> {
    const { lines, outside, mayGoOn } = await withRecordWrite(
      this.context.pool,
      context,
      (client) =>
        billedLines(
          client,
          this.#storage.target,
          view,
          item,
          company,
          recordId,
          false,
        ),
    );
    // Inside a list nothing can be asked beside its open transaction: there an
    // older bill stops the new one, which then is issued from its own page. So
    // it is for work that runs by itself.
    const asks = mayGoOn && !recordWriterAttempt(this.context.pool, context);
    const stuck =
      outside.size && asks
        ? await cannotBeVoid(this.context.pool, view, company, outside)
        : new Set<string>();
    const own = billKey(item.entityId, recordId);
    const { beyond, told } = beyondOlder(lines, own, stuck);
    if (beyond)
      await this.#sayBilled(view, company, {
        ...beyond,
        ownPage:
          !asks && !beyondOlder(lines, own, new Set(outside.keys())).beyond,
      });
    if (!told.length) return null;
    const nameOf = await namesOfBills(
      this.context.queryGateway,
      view,
      company,
      told.map(({ line, older }) => ({ header: line.header, bills: older })),
    );
    return {
      says: olderBilledWords(told, nameOf),
      bills: olderBillsOf(told).map(({ entityId, recordId: id }) =>
        billKey(entityId, id),
      ),
    };
  }

  /** The same before the yes, naming what this person may read. */
  async #refuseCostedTwice(
    { view, context }: IssueReviewRequest,
    binding: OpenItemIssueBinding,
    company: string,
    recordId: string,
  ): Promise<void> {
    const twice = await withRecordWrite(this.context.pool, context, (client) =>
      this.#costedTwice(client, view, binding, company, recordId),
    );
    if (!twice) return;
    const name = async (of: CostedTwice['order']) =>
      (
        await readRecordLabels(
          this.context.queryGateway,
          view,
          of.entityId,
          [of.recordId],
          company,
        )
      ).get(of.recordId)!;
    refused(
      costedTwiceWords(
        twice,
        {
          record: await name(twice.record),
          order: await name(twice.order),
        },
        addsCostsToStock(view, binding.item.entityId),
      ),
    );
  }

  /** BILL-ACCOUNT-1: the accounts lines may say, under the person's own right
   * to issue. The same database read a cash account is picked from. */
  async lineAccounts(
    request: Omit<LineAccountRequest, 'recordId'>,
  ): Promise<readonly LineAccountOffer[] | null> {
    return withTrustedRequestTransaction(
      this.context.pool,
      request.context,
      async (client) =>
        (
          await client.query<{ choices: LineAccountOffer[] | null }>(
            'SELECT platform.open_item_cash_choices($1,$2,$3) AS choices',
            [
              request.view.release.releaseId,
              request.definition.operationId,
              request.company,
            ],
          )
        ).rows[0]?.choices ?? null,
    );
  }

  /** BILL-ACCOUNT-1: the lines of a draft that must say their account before
   * it can be issued, in words; null where none must, or it is no draft. */
  async lineAccountsToChoose(
    request: LineAccountRequest,
  ): Promise<string | null> {
    const bound = request.definition.openItem;
    const issue = bound && 'issue' in bound ? bound.issue : bound;
    // A credit note on months takes theirs; only Issue knows whether it does.
    if (
      !isOpenItemIssue(issue) ||
      creditsMonths(issue.item.posting?.counterRole.recognition)
    )
      return null;
    const lines = await this.#saidAccounts(request, issue);
    return lines ? this.#accountsMissing(request, issue, lines) : null;
  }

  /** What each line of a document says of its account; null once issued. */
  async #saidAccounts(
    { view, context, recordId, company }: LineAccountRequest,
    { item: type }: OpenItemIssueBinding,
  ) {
    const role = type.posting?.counterRole;
    if (!(role?.lineAccountFieldId ?? role?.lineRoleFieldId) || !type.lines)
      return null;
    const item = this.#storage.item(type);
    const entity = this.#storage.entity(type.lines.entityId);
    const column = (fieldId: string | undefined) =>
      entity.columns.some((c) => c.canonicalFieldId === fieldId)
        ? `l.${this.#storage.column(entity, fieldId!)}::text`
        : 'NULL';
    const { rows } = await withTrustedRequestTransaction(
      this.context.pool,
      context,
      (client) =>
        withModuleRuntimeRole(client, () =>
          client.query<
            NamedLine & { role: string | null; said: string | null }
          >(
            `SELECT l.record_id::text, l.name, ${column(docgenLineNumberFieldId(entity.entityId))} AS number,
                    ${column(role.lineRoleFieldId)} AS role, ${column(role.lineAccountFieldId)} AS said
               FROM (SELECT *, ${lineNameExpression(view, entity)} AS name FROM ${item.lines!.table}) l
               JOIN ${item.table} h ON (h.tenant_id,h.environment_id,h.record_id)=(l.tenant_id,l.environment_id,l.${item.lines!.parent})
              WHERE l.tenant_id=$1 AND l.environment_id=$2 AND h.record_id=$3 AND h.${item.company}=$4
                AND l.${this.#storage.company(entity)}=$4
                AND h.${item.column(type.stateFieldId)}=$5 AND h.archived_at IS NULL AND l.archived_at IS NULL`,
            [
              context.tenantId,
              context.environmentId,
              recordId,
              company,
              type.states.draft,
            ],
          ),
        ),
    );
    return rows
      .sort(byLineNumber)
      .map(({ record_id, name, number, role: own, said }) => ({
        lineId: record_id,
        called: number ? `line ${number}` : name ? `“${name}”` : 'a line',
        // SMALL-CURES-1: a line that chooses its kind and has not; a credit's
        // line takes the one it was billed as.
        roleId:
          own || (role.lineRoleFieldId && !type.credits)
            ? (own ?? '')
            : role.defaultRoleId,
        said: said?.trim() ?? '',
      }));
  }

  async #accountsMissing(
    request: LineAccountRequest,
    { item }: OpenItemIssueBinding,
    lines: readonly {
      readonly called: string;
      readonly roleId: string;
      readonly said: string;
    }[],
  ): Promise<string | null> {
    const silent = lines.filter(({ said }) => !said);
    if (!silent.length) return null;
    const { allowedRoleIds, lineAccountFieldId } = item.posting!.counterRole;
    const unkind = silent.filter(({ roleId }) => roleId === '');
    if (unkind.length)
      return lineKindsMissing(
        unkind.map(({ called }) => called),
        allowedRoleIds,
        lineAccountFieldId !== undefined,
      );
    const offers = (await this.lineAccounts(request)) ?? [];
    const missing = allowedRoleIds.flatMap((kind) => {
      const asked = accountsAsked(offers, kind);
      const of = silent.filter(({ roleId }) => roleId === kind);
      return asked.length && of.length
        ? [
            lineAccountsMissing(
              of.map(({ called }) => called),
              asked,
            ),
          ]
        : [];
    });
    return missing.length ? missing.join(' ') : null;
  }

  /** BILL-ACCOUNT-1: which line the database refused, in words. */
  async #lineAccountWords(
    error: unknown,
    request: IssueReviewRequest,
    binding: OpenItemIssueBinding,
  ): Promise<string | undefined> {
    const role = binding.item.posting?.counterRole;
    if (!(error instanceof Error)) return undefined;
    if (error.message === 'openItemPost.lineRoleInvalid') {
      const lines = (await this.#saidAccounts(request, binding)) ?? [];
      return (
        (lines.length
          ? await this.#accountsMissing(request, binding, lines)
          : null) ?? undefined
      );
    }
    // A credit note on months may have no such field of its own.
    if (!role?.lineAccountFieldId) return lineAccountSentence(error.message);
    const open = /^ledger\.ambiguousRole: (\S+)$/u.exec(error.message)?.[1];
    const about = lineOfAccountRefusal(error.message);
    if (!about && !(open && role.allowedRoleIds.includes(open)))
      return lineAccountSentence(error.message);
    const lines = (await this.#saidAccounts(request, binding)) ?? [];
    return about
      ? lineAccountSentence(
          error.message,
          lines.find(({ lineId }) => lineId === about)?.called,
        )
      : ((await this.#accountsMissing(request, binding, lines)) ?? undefined);
  }

  async #reviewVisibleDraft(
    request: IssueReviewRequest,
  ): Promise<OperationReview | undefined> {
    const { definition, view, recordId, company, readBackDefinition, context } =
      request;
    const target = isOpenItemTargetIssue(definition.openItem)
      ? definition.openItem
      : undefined;
    const binding = target ? target.issue : definition.openItem;
    const scope = readBackDefinition.legalEntityScope;
    if (
      !binding ||
      !isOpenItemIssue(binding) ||
      !scope ||
      readBackDefinition.sourceEntityId !== binding.item.entityId ||
      !UUID.test(recordId) ||
      !UUID.test(company)
    )
      return refused('openItem.unavailable');
    const visible = await this.context.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: readBackDefinition.queryId,
      arguments: { [scope.operand.parameterId]: company, recordId },
    });
    const authorized = visible.records.find(
      (record) => record.recordId === recordId,
    );
    if (!authorized) return refused('openItem.unavailable');
    if (
      !cashAccountAdmitted(request.cashAccount) ||
      !cashMovedAdmitted(request.cashAccount, request.cashMoved)
    )
      return refused('openItem.unavailable');
    const application = request.application;
    const reviewSource = async () => {
      if (!target) return undefined;
      if (
        !application ||
        typeof application.source !== 'string' ||
        !UUID.test(application.source) ||
        (target.apply.source.entityId === binding.item.entityId &&
          application.source === recordId) ||
        typeof application.applicationId !== 'string' ||
        !UUID.test(application.applicationId) ||
        Object.keys(application).some(
          (key) => !['source', 'applicationId', 'sourceRevision'].includes(key),
        )
      )
        return refused('openItem.unavailable');
      const visibleSource = await this.#visibleCredit(
        request,
        target,
        company,
        application.source,
      );
      const sourceRevision = visibleSource.revision;
      if (
        application.sourceRevision !== undefined &&
        sourceRevision !== application.sourceRevision
      )
        return refused('openItem.recordChanged');
      return {
        source: application.source,
        applicationId: application.applicationId,
        sourceRevision,
        visibleSource,
      };
    };
    const reviewedSource = await reviewSource();
    const credit = reviewedSource && {
      source: reviewedSource.source,
      applicationId: reviewedSource.applicationId,
      sourceRevision: reviewedSource.sourceRevision,
    };
    await this.#refuseCostedTwice(request, binding, company, recordId);
    const older = await this.#refuseBilledTwice(
      request,
      binding,
      company,
      recordId,
    );
    const item = this.#storage.item(binding.item);
    const credits = binding.item.credits;
    let paperCurrency: string | undefined;
    let homeRate: HomeRate | undefined;
    let marked: MarkedReview | undefined;
    let accountsUntold = false;
    // STANDING-YES-1: what a person reads before it goes on, and no program passes.
    const differs: string[] = [];
    let counted:
      | {
          currency: string;
          scale: number;
          frees: string;
          used: readonly CountedCredit[];
          unused: readonly UnusedCredit[];
        }
      | undefined;
    let goods: readonly PressSentence[] = [];
    // CREDIT-FREES-1: the billed lines this credit takes back whole.
    let whole: readonly {
      readonly line: string;
      readonly item: string;
      readonly earlier: string;
    }[] = [];
    const told = await this.#unusedTold(view, binding.item, company);
    // MONEY-ASKS-1: a hold is compared with what its record is worth.
    const worth = target && this.#heldWorthPlan(view, target);
    const toldWorth = await readableRecordTypes(
      view,
      this.context.queryGateway,
      company,
      worth?.reads ?? [],
    );
    // SUPPLIER-CREDIT-1: said after the review's own transaction, as the reader.
    let otherPrice:
      | { difference: PriceDifference; currency: string; minorUnit: number }
      | undefined;
    // BILL-TWICE-1: outside the books the same, only told.
    let priced: Awaited<ReturnType<typeof pricedLines>> = [];
    let creditedGoods:
      { goods: CreditedGoods; currency: string; minorUnit: number } | undefined;
    // STEPS-2 (c): inside a confirmed list, on what its steps before made.
    const dueShown =
      binding.dueTerms !== undefined &&
      !authorized.withheldFieldIds?.includes(binding.dueTerms.dueDateFieldId);
    const dueTold = await dueReaders(
      view,
      this.context.queryGateway,
      this.#storage.target,
      company,
      binding.dueTerms,
    );
    const review = withRecordWrite(
      this.context.pool,
      context,
      async (client) => {
        // Line writers lock their parent FOR SHARE. Hold the conflicting header lock
        // through the preview so its SQL plan and this revision set describe one draft.
        const drafted = await withModuleRuntimeRole(client, async () => {
          const row = (
            await client.query<Row>(
              `SELECT * FROM ${item.table} WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND ${item.company}=$4 AND archived_at IS NULL FOR NO KEY UPDATE`,
              [context.tenantId, context.environmentId, recordId, company],
            )
          ).rows[0];
          if (
            !row ||
            row[unquote(item.column(binding.item.stateFieldId))] !==
              binding.item.states.draft
          )
            return refused('openItem.unavailable');
          if (Number(row.revision) !== authorized.revision) return undefined;
          return this.#draftAmounts(
            client,
            request,
            binding,
            item,
            recordId,
            row,
          );
        });
        if (!drafted) return undefined;
        const owner = String(drafted.row[unquote(item.company)]);
        const draft = await this.#byTaxRules(
          client,
          view,
          binding,
          owner,
          recordId,
          drafted,
        );
        goods = await this.#returnedQuantity(
          client,
          request,
          binding.item,
          owner,
          recordId,
        );
        for (const one of this.#unusedTime(
          client,
          request,
          binding.item,
          owner,
          recordId,
        )) {
          const problem = await unusedTimeProblem({ ...one, told });
          if (problem !== null) return refused(problem);
        }
        await this.#workedCredited(
          client,
          request,
          binding.item,
          owner,
          recordId,
          told,
        );
        const currency = String(
          draft.row[unquote(item.column(binding.item.currencyFieldId))],
        );
        const scale = binding.item.scale;
        priced = await pricedLines(
          client,
          this.#storage.target,
          binding.item,
          owner,
          recordId,
        );
        const due = await this.#due(
          client,
          context,
          binding,
          owner,
          recordId,
          dueShown ? dueTold : undefined,
        );
        let total = decimal(draft.total, scale);
        let detail = '';
        let columns: string[] = [];
        let rows: string[][] = [];
        let postingDigest: string | undefined;
        // SALES-TAX-T5: a credit of invoice lines follows its invoice instead.
        const held =
          binding.tax?.direction === 'output' && !binding.tax.fromInvoice
            ? await billProofs(client, {
                releaseId: view.release.releaseId,
                operationId: definition.operationId,
                recordId,
                company: owner,
                day:
                  draft.stored?.tax_point ??
                  draft.stored?.document_date ??
                  null,
                codes: draft.taxLines.map(({ code }) => code),
              })
            : undefined;
        if (binding.bindingVersion === 'openItem.issue/v2') {
          paperCurrency = currency;
          // CURRENCY-1: what the bank shows is part of this one review.
          const saysMoved = (moved: string) =>
            client.query(
              "SELECT set_config('north_star.reviewed_cash_moved',$1,true)",
              [moved],
            );
          if (request.cashMoved !== undefined)
            await saysMoved(request.cashMoved);
          const { plan } = (
            await client.query<{
              plan: {
                currency: string;
                minorUnit: number;
                total: string;
                mapVersion: number;
                disposition: string;
                postingDigest: string;
                otherCredits?: readonly CountedCredit[];
                returnedGoods?: CreditedGoods;
                /** BILL-PRICE-1: where a bill's other price goes. */
                priceDifference?: PriceDifference;
                /** TAX-IN-COST-1: tax not claimed back, part of the goods' cost. */
                taxInCost?: string;
                /** SALES-TAX-T7A: each tax typed as printed, and ours. */
                printedTax?: readonly {
                  name: string;
                  printed: string;
                  computed: string;
                }[];
                creditedClaims?: readonly CreditedClaim[];
                /** CURRENCY-1: what the paper is worth in the currency of the books. */
                homeRate?: HomeRate;
                recognition?: {
                  lines: {
                    roleId: string;
                    amount: string;
                    periods: { month: string; date: string; amount: string }[];
                    /** JOB-MARK-1: the record every month is booked on. */
                    costObject?: { recordId: string };
                    /** SHOP-RESULT-1A: the marks every month is booked with. */
                    dimensions?: readonly ResultMark[];
                  }[];
                };
                legs: {
                  code: string;
                  label: string;
                  roleId: string;
                  qualifier: string | null;
                  /** SALES-TAX-T3A: what the tax of this leg is called. */
                  taxName?: string;
                  side: 'D' | 'C';
                  amount: string;
                  /** JOB-PROFITABILITY-2: the record a line names. */
                  costObject?: { entityId: string; recordId: string };
                  /** TAX-IN-COST-1: a record this person cannot open. */
                  recordClosed?: true;
                  /** All this bill adds to its goods, in one row: the person
                   * may not read what they cost, nor where they are. */
                  goodsOfTheBill?: true;
                  /** SHOP-RESULT-1A: the shop, department or place. */
                  dimensions?: readonly ResultMark[];
                }[];
              };
            }>(
              request.cashAccount === undefined
                ? 'SELECT platform.open_item_issue_posting_review($1,$2,$3,$4) AS plan'
                : 'SELECT platform.open_item_issue_posting_review($1,$2,$3,$4,$5) AS plan',
              [
                view.release.releaseId,
                definition.operationId,
                recordId,
                owner,
                ...(request.cashAccount === undefined
                  ? []
                  : [request.cashAccount]),
              ],
            )
          ).rows[0]!;
          if (request.cashMoved !== undefined) await saysMoved('');
          total = decimal(units(plan.total, scale)!, scale);
          postingDigest = plan.postingDigest;
          homeRate = plan.homeRate;
          if (credits) {
            const invoice = String(
              draft.row[
                unquote(
                  this.#storage.relation(
                    item.entity,
                    credits.invoiceRelationId,
                  ),
                )
              ],
            );
            counted = await withModuleRuntimeRole(client, async () => ({
              currency,
              scale,
              // What a supplier billed is billed again by the supplier alone.
              frees:
                item.binding.direction === 'payable'
                  ? ''
                  : creditFreesSentence(currency, plan.creditedClaims ?? []),
              used:
                plan.otherCredits ??
                (await this.#creditsOnInvoice(
                  client,
                  context,
                  credits,
                  owner,
                  invoice,
                  recordId,
                )),
              unused: await this.#unusedCredits(
                client,
                request,
                credits,
                owner,
                String(draft.row[unquote(item.counterparty)]),
                currency,
                invoice,
                item.binding.direction,
              ),
            }));
          }
          if (plan.returnedGoods)
            creditedGoods = {
              goods: plan.returnedGoods,
              currency,
              minorUnit: plan.minorUnit,
            };
          if (plan.priceDifference)
            otherPrice = {
              difference: plan.priceDifference,
              currency,
              minorUnit: plan.minorUnit,
            };
          if (target && (units(total, scale) ?? 0n) <= 0n)
            return refused('openItem.amountInvalid');
          // BOOKS-WORDS-1: without a first day nothing is said of books, and the
          // accounts are told to who may read the journal.
          const books = await firstDayOf(client, owner);
          accountsUntold = !books.readsJournal || plan.legs.length === 0;
          if (target && plan.disposition === 'booksNotStarted')
            return refusedInWords(
              'openItem.postingRequired',
              firstDayWords('firstDay.step', books),
            );
          if (target && plan.disposition !== 'posted')
            return refused('openItem.postingRequired');
          if (plan.disposition === 'zeroTotal')
            detail = 'Zero total. No journal entry.';
          // ADOPT-4: who sets up the books reads what waits for this paper.
          if (plan.disposition === 'booksNotStarted')
            detail += beforeTheFirstDay(books, binding.tax !== undefined);
          for (const { name, printed, computed } of plan.printedTax ?? [])
            if (printed === computed)
              detail += ` ${name} is ${currency} ${printed}, as printed.`;
            else
              differs.push(
                `${name} is ${currency} ${printed} as printed; our own figure is ${computed}.`,
              );
          if (plan.homeRate)
            detail += homeWords(currency, total, plan.homeRate);
          // TAX-BOXES-1: tax to pay in the entry of a purchase is on no
          // supplier's paper; the company owes it itself.
          if (binding.item.direction === 'payable')
            for (const leg of plan.legs)
              if (leg.roleId === 'northstar.ledger:role.tax_payable')
                detail += ` ${leg.taxName ?? leg.qualifier ?? 'A tax'} of ${currency} ${decimal(BigInt(leg.amount), plan.minorUnit)} is not on this paper: the company ${leg.side === 'C' ? 'owes it itself' : 'owed it itself, and it is taken back'}.`;
          if (plan.taxInCost !== undefined)
            detail += ` ${taxInCostSentence(plan.taxInCost, currency, plan.minorUnit)}`;
          // DEFERRED-REVENUE-1: the frozen schedule the digest covers.
          const role = binding.item.posting?.counterRole.recognition as
            { readonly holdingRoleId?: string } | undefined;
          for (const line of plan.recognition?.lines ?? []) {
            const first = line.periods[0];
            const last = line.periods.at(-1);
            const on = line.costObject
              ? ` on Record ${line.costObject.recordId}`
              : '';
            if (first && last && role?.holdingRoleId !== undefined)
              // PREPAID-SPREAD-1: equal shares; odd cents fall inside the row.
              detail += ` ${currency} ${decimal(BigInt(line.amount), plan.minorUnit)} waits in ${plan.legs.find((leg) => leg.roleId === role.holdingRoleId)?.label ?? 'the chosen asset account'} and is booked as a cost${on} in ${String(line.periods.length)} monthly ${line.periods.length === 1 ? 'share' : 'shares'}, ${first.month.slice(0, 7)} to ${last.month.slice(0, 7)}: ${monthlyShares(line, (amount) => decimal(BigInt(amount), plan.minorUnit))}. Each month waits for a yes under ${buttonNamed('recognizeOverTime')}.`;
            else if (first && last)
              detail += ` Deferred ${currency} ${decimal(BigInt(line.amount), plan.minorUnit)}, recognized monthly${on} over ${String(line.periods.length)} periods from ${first.month.slice(0, 7)} to ${last.month.slice(0, 7)}.`;
          }
          columns = [
            'Account',
            'Role',
            'Component',
            `Debit ${currency}`,
            `Credit ${currency}`,
          ];
          marked = {
            legs: plan.legs,
            months: (plan.recognition?.lines ?? []).map((line) => ({
              dimensions: line.dimensions ?? [],
              amount: `${currency} ${decimal(BigInt(line.amount), plan.minorUnit)}`,
            })),
          };
          rows = plan.legs.map((leg) => {
            if (!leg.label || (!leg.code && !leg.goodsOfTheBill))
              return refused('ledger.accountUnavailable');
            const amount = decimal(BigInt(leg.amount), plan.minorUnit);
            return [
              (leg.code + ' ' + leg.label).trim(),
              leg.roleId.split('.').at(-1)!.replaceAll('_', ' '),
              leg.taxName ??
                billLineWords(draft.named, leg.qualifier) ??
                leg.qualifier ??
                (leg.costObject
                  ? 'Record ' + leg.costObject.recordId
                  : leg.recordClosed
                    ? UNOPENABLE_RECORD
                    : ''),
              leg.side === 'D' ? amount : '',
              leg.side === 'C' ? amount : '',
            ];
          });
        } else if (binding.tax) {
          const tax = binding.tax;
          const { assessment } = (
            await client.query<{
              assessment: {
                grandTotal: string;
                subtotal: string;
                components: {
                  componentId: string;
                  tax: string;
                  recoverable: string;
                  self?: true;
                }[];
              };
            }>(
              'SELECT platform.document_tax_preview($1,$2,$3,$4,$5,$6,$7,$8,$9) AS assessment',
              [
                owner,
                tax.direction,
                tax.effect,
                currency,
                draft.stored?.tax_point,
                draft.stored?.document_date,
                scale,
                JSON.stringify(
                  draft.taxLines.map(({ lineId, code, base }) => ({
                    lineId,
                    code,
                    base,
                  })),
                ),
                JSON.stringify([
                  ...draft.taxLines.flatMap((line) => line.exemptions),
                  ...(held?.exemptions ?? []),
                ]),
              ],
            )
          ).rows[0]!;
          total = decimal(units(assessment.grandTotal, scale)!, scale);
          detail = `Subtotal ${currency} ${decimal(units(assessment.subtotal, scale)!, scale)}.`;
          columns = [
            'Tax component',
            `Tax ${currency}`,
            `Recoverable ${currency}`,
          ];
          rows = assessment.components.map((c) => [
            c.self
              ? `${c.componentId}, owed by the company itself`
              : c.componentId,
            decimal(units(c.tax, scale)!, scale),
            decimal(units(c.recoverable, scale)!, scale),
          ]);
        }
        // Only our own bill to a customer can be billed again by us; what a
        // supplier billed and we credited is the supplier's to bill.
        const billedByUs =
          credits && !target && binding.item.direction === 'receivable';
        if (billedByUs) {
          whole = (
            await client.query<(typeof whole)[number]>(
              `SELECT line_id::text AS line, item_id::text AS item, earlier::text
                 FROM platform.open_item_credit_due($1,$2,$3,$4) ORDER BY 1`,
              [view.release.releaseId, definition.operationId, recordId, owner],
            )
          ).rows;
          if (whole.length && request.creditAgain === 'ask')
            throw new CreditAgainChoiceNeeded(
              credits.invoice.entityId,
              whole[0]!.item,
              whole.map(({ line }) => line),
              earlierWords(currency, scale, whole),
            );
          if (!whole.length && request.creditAgain === 'bill')
            return refused('openItem.creditDueChanged');
        }
        if (held?.proofs.length)
          detail =
            `${detail} ${proofWords(held.proofs, binding.tax?.effect === 'credit')}`.trim();
        if (target && credit && reviewedSource) {
          const source = this.#storage.item(target.apply.source);
          const fields = target.apply.source;
          // Read the just-authorized revision without a second lock. Execution
          // locks both rows in record-id order and rechecks both revisions.
          const row = await withModuleRuntimeRole(
            client,
            async () =>
              (
                await client.query<Row>(
                  `SELECT * FROM ${source.table} WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND ${source.company}=$4 AND archived_at IS NULL`,
                  [
                    context.tenantId,
                    context.environmentId,
                    credit.source,
                    owner,
                  ],
                )
              ).rows[0],
          );
          if (!row || Number(row.revision) !== credit.sourceRevision)
            return undefined;
          const state = row[unquote(source.column(fields.stateFieldId))];
          if (
            state !== fields.states.open &&
            state !== fields.states.partiallySettled
          )
            return refused('openItem.sourceNotOpen');
          await withModuleRuntimeRole(client, () =>
            this.#refuseUnvoidedHold(
              client,
              view,
              context,
              fields.entityId,
              credit.source,
              owner,
            ),
          );
          if (
            row[unquote(source.counterparty)] !==
            draft.row[unquote(item.counterparty)]
          )
            return refused('openItem.counterpartyMismatch');
          if (
            row[unquote(source.column(fields.currencyFieldId))] !== currency ||
            fields.scale !== scale
          )
            return refused('openItem.currencyMismatch');
          // Only the authorized query may supply figures or labels to the review.
          const visibleValues = reviewedSource.visibleSource.values;
          const available = units(visibleValues[fields.balanceFieldId], scale);
          if (
            available === null ||
            available !==
              units(row[unquote(source.column(fields.balanceFieldId))], scale)
          )
            return refused('openItem.unavailable');
          const amount = units(total, scale);
          if (amount === null || amount <= 0n)
            return refused('openItem.amountInvalid');
          if (available < amount) return refused('openItem.exceedsBalance');
          const number = visibleValues[fields.numberFieldId];
          detail += ` Apply ${currency} ${total} from ${String(number || credit.source)}. Available ${currency} ${decimal(available, scale)}. Remaining ${currency} ${decimal(available - amount, scale)}.`;
          if (homeRate)
            detail += ` ${useResultWords(
              await this.#useResults(
                client,
                view.release.releaseId,
                definition.operationId,
                owner,
                credit.source,
                [
                  {
                    target: recordId,
                    amount: total,
                    pending: String(homeRate.homeTotal),
                  },
                ],
              ),
            )}`.trimEnd();
          const said = await withModuleRuntimeRole(client, () =>
            this.#withinWorth(
              client,
              context,
              worth,
              toldWorth,
              {
                company: owner,
                entityId: target.issue.item.entityId,
                holdId: recordId,
                currency,
                amount: total,
              },
              false,
            ),
          );
          if (said) detail += ` ${said.said}`;
        }
        return {
          input: {
            recordId,
            expectedRevision: Number(draft.row.revision),
            arguments: {
              ...(credit ? { application: credit } : {}),
              total,
              ...(draft.lineSetDigest
                ? { lineSetDigest: draft.lineSetDigest }
                : {}),
              ...(postingDigest ? { postingDigest } : {}),
              ...(due ? { dueDate: due.date } : {}),
              ...(older && { [OLDER_BILLS]: older.bills }),
              // What was credited whole when this was read, also nothing.
              ...(billedByUs
                ? {
                    ...(whole.length && {
                      again:
                        request.creditAgain === 'bill' ? 'bill' : 'notBilled',
                    }),
                    dueLines: whole.map(({ line }) => line),
                  }
                : {}),
              ...(postingDigest && request.cashAccount !== undefined
                ? { cashAccount: request.cashAccount }
                : {}),
              ...(postingDigest && request.cashMoved !== undefined
                ? { cashMoved: request.cashMoved }
                : {}),
            },
          },
          summary: `Total ${currency} ${total}. ${detail.trimStart()}`.trim(),
          ...(due && {
            dueWords: dueShown
              ? due.words
              : 'Its due date is not shown to you.',
          }),
          ...(homeRate && {
            worth: homeWords(currency, total, homeRate).trim(),
          }),
          ...(homeRate?.farFrom && {
            lookAgain: homeWords(currency, total, homeRate).trim(),
          }),
          money: { currency, total },
          columns,
          rows,
          // LOST-SAYS-1: the code each line gets, where the rules give it.
          ...(binding.tax?.rules && binding.tax.lineTaxCodeFieldId
            ? {
                lineCells: {
                  fieldId: binding.tax.lineTaxCodeFieldId,
                  values: Object.fromEntries(
                    draft.taxLines.map(({ lineId, code }) => [lineId, code]),
                  ),
                },
              }
            : {}),
        };
      },
    );
    // Only after the original posting refusal rolled back. No privileged
    // comparison runs on a record GET and no result can reach grant issuance.
    try {
      const drafted = await this.#withMarks(
        view,
        company,
        binding,
        await review,
        marked,
      );
      if (!drafted) return drafted;
      // Both the older bill and any tax difference require a person's review.
      const read = older ? withWarnings(drafted, [older.says]) : drafted;
      const reviewed = withWarnings(
        accountsUntold ? { ...read, columns: [], rows: [] } : read,
        differs,
      );
      if (creditedGoods)
        return {
          ...reviewed,
          summary: `${reviewed.summary} ${await creditedGoodsSummary(
            this.context.queryGateway,
            view,
            company,
            creditedGoods.goods,
            creditedGoods.currency,
            creditedGoods.minorUnit,
          )}`,
        };
      if (otherPrice)
        return withWarnings(reviewed, [
          await priceDifferenceSummary(
            this.context.queryGateway,
            view,
            company,
            binding.item.entityId,
            otherPrice.difference,
            otherPrice.currency,
            otherPrice.minorUnit,
          ),
        ]);
      if (priced.length && reviewed.money) {
        const other = await otherPrices(
          this.context.queryGateway,
          view,
          this.#storage.target,
          binding.item,
          company,
          { currency: reviewed.money.currency, scale: binding.item.scale },
          priced,
        );
        if (other) return withWarnings(reviewed, [other]);
      }
      if (!credits || !counted) return reviewed;
      const { currency, frees, used, unused } = counted;
      return {
        ...reviewed,
        summary: [
          reviewed.summary,
          ...sayFor(
            goods,
            await readableRecordTypes(
              view,
              this.context.queryGateway,
              company,
              goods.flatMap(({ about }) => about),
            ),
          ).map(({ text }) => text),
          await this.#creditWarnings(
            request,
            currency,
            used,
            unused,
            binding.item.direction,
          ),
          whole.length
            ? `${creditAgainSentence(whole.length, request.creditAgain)} ${earlierWords(currency, counted.scale, whole)}`.trim()
            : frees,
        ]
          .filter(Boolean)
          .join(' '),
        ...(unused.length ? { otherCreditNamed: true as const } : {}),
      };
    } catch (error) {
      const credit = creditLineRefusal(error, binding.item.direction);
      if (credit) return refused(credit);
      // STEPS-2 (c): the refusal ended the list's own transaction; nothing more
      // can be read in it, and the list says what this review said.
      if (recordWriterAttempt(this.context.pool, context)?.whole) {
        const goods = supplierCreditRefusal(error);
        return goods ? refused(goods) : Promise.reject(error as Error);
      }
      const account = await this.#lineAccountWords(error, request, binding);
      if (account) return refused(account);
      if (
        error instanceof Error &&
        (error.message === CASH_ACCOUNT_OPEN ||
          error.message.startsWith('ledger.cashMovedNeeded:'))
      ) {
        const choices = await withTrustedRequestTransaction(
          this.context.pool,
          context,
          async (client) =>
            (
              await client.query<{ choices: CashAccountChoice[] | null }>(
                'SELECT platform.open_item_cash_choices($1,$2,$3) AS choices',
                [view.release.releaseId, definition.operationId, company],
              )
            ).rows[0]?.choices ?? [],
        );
        if (choices.length > 0)
          throw new CashAccountChoiceNeeded(
            error.message,
            choices,
            paperCurrency,
          );
      }
      const goods = supplierCreditRefusal(error);
      if (goods) return refused(goods);
      if (
        !isStaffRequest(context) ||
        !(error instanceof Error) ||
        error.message !==
          'openItemPost.stockLineExpense: northstar.ledger:role.expense' ||
        binding.bindingVersion !== 'openItem.issue/v2' ||
        !binding.item.posting?.counterRole.stockLines
      )
        throw error;
      // SQL verifies the released reads. A live policy can narrow them
      // further, so do not even request an aggregate unless explicitly safe.
      if (this.context.unfilteredQueries !== true)
        throw new ReceiptCostRefusal(error.message);
      const cost = await withTrustedRequestTransaction(
        this.context.pool,
        context,
        async (client) => {
          const { rows } = await client.query<{
            cost: {
              currency: string;
              amount: string;
              minorUnit: number;
              lines: number;
            } | null;
          }>(
            'SELECT platform.open_item_receipt_cost($1,$2,$3,$4,$5,$6,$7) AS cost',
            [
              view.pointer.pointerId,
              view.release.releaseId,
              view.pointer.fence,
              definition.operationId,
              company,
              recordId,
              authorized.revision,
            ],
          );
          const detail = rows[0]?.cost;
          if (!detail) return undefined;
          return {
            currency: detail.currency,
            amount: decimal(BigInt(detail.amount), detail.minorUnit),
            lines: detail.lines,
          };
        },
        'read committed',
      );
      throw new ReceiptCostRefusal(error.message, cost);
    }
  }

  /** The core's one posting call for a confirmed issue or void. */
  async #post(
    client: PoolClient,
    request: Execution,
    prepared: Prepared,
    grant: string,
    direction?: OpenItemTypeBinding['direction'],
  ): Promise<void> {
    await client
      .query('SELECT platform.open_item_post($1,$2,$3,$4)', [
        grant,
        request.view.release.releaseId,
        request.definition.operationId,
        prepared.recordId,
      ])
      .catch((error: unknown) => {
        if (
          error instanceof Error &&
          /^(openItemPost\.(previewChanged|unearnedSuppliedLine)|billClaim\.(voidUnavailable|alreadyVoided|originChanged))$/u.test(
            error.message,
          )
        )
          return refused(error.message);
        const credit = creditLineRefusal(error, direction);
        if (credit) return refused(credit);
        const goods = supplierCreditRefusal(error);
        if (goods) return refused(goods);
        const asset = assetSourceRefusal(error);
        if (asset) return refused(asset);
        throw error;
      });
  }

  /** RETURN-CREDIT-1: `run` for each button that drafts this credit type. */
  async #returnCredits<T>(
    client: PoolClient,
    request: Pick<IssueReviewRequest, 'context' | 'view'>,
    item: OpenItemTypeBinding,
    company: string,
    creditId: string,
    run: (asked: Parameters<typeof returnedQuantity>[0]) => Promise<T>,
  ): Promise<readonly T[]> {
    if (!item.credits) return [];
    const answers: T[] = [];
    for (const binding of returnCreditBindings(request.view.projections))
      if (binding.credit.entityId === item.entityId)
        answers.push(
          await run({
            client,
            storage: this.context.projection(
              PROJECTION_FAMILY_IDS.storageTarget,
            ).payload as StorageTargetPayloadV1,
            context: request.context,
            binding,
            company,
            creditId,
          }),
        );
    return answers;
  }

  /** What a refusal about time not used may name to this person. Asked before
   * a transaction opens: one request never holds two connections. */
  async #unusedTold(
    view: Execution['view'],
    item: OpenItemTypeBinding,
    company: string,
  ): Promise<ReadonlySet<string>> {
    const buttons = item.credits
      ? unusedTimeBindings(view).filter(
          (binding) => binding.credit.entityId === item.entityId,
        )
      : [];
    return readableRecordTypes(view, this.context.queryGateway, company, [
      ...buttons.flatMap(unusedTimeTells),
      ...(item.credits
        ? [item.credits.invoice.entityId, item.credits.invoice.lines.entityId]
        : []),
    ]);
  }

  /** TIME-PRICE-1: lines go back with what was worked out from them. */
  async #workedCredited(
    client: PoolClient,
    { context, view }: Pick<IssueReviewRequest, 'context' | 'view'>,
    item: OpenItemTypeBinding,
    company: string,
    creditId: string,
    told: ReadonlySet<string>,
  ): Promise<void> {
    const problem =
      item.credits &&
      (await workedCreditProblem(
        client,
        {
          storage: this.#storage.target,
          operations: (
            view.projections.operation.payload as { operations: unknown }
          ).operations,
          scope: {
            tenantId: context.tenantId,
            environmentId: context.environmentId,
            company,
          },
        },
        item,
        creditId,
        told,
      ));
    if (problem) return refused(problem);
  }

  /** CREDIT-AHEAD-1: the buttons for time not used that draft this type. */
  #unusedTime(
    client: PoolClient,
    request: Pick<IssueReviewRequest, 'context' | 'view'>,
    item: OpenItemTypeBinding,
    company: string,
    creditId: string,
  ) {
    if (!item.credits) return [];
    return unusedTimeBindings(request.view)
      .filter((binding) => binding.credit.entityId === item.entityId)
      .map((binding) => ({
        ctx: this.context,
        client,
        storage: this.context.projection(PROJECTION_FAMILY_IDS.storageTarget)
          .payload as StorageTargetPayloadV1,
        context: request.context,
        view: request.view,
        binding,
        company,
        creditId,
      }));
  }

  /** What a credit by quantity says about goods, at its review and again at
   * Issue, where the invoice is locked; refused when it no longer holds. */
  async #returnedQuantity(
    client: PoolClient,
    request: Pick<IssueReviewRequest, 'context' | 'view'>,
    item: OpenItemTypeBinding,
    company: string,
    creditId: string,
  ): Promise<readonly PressSentence[]> {
    const notes: PressSentence[] = [];
    for (const answer of await this.#returnCredits(
      client,
      request,
      item,
      company,
      creditId,
      returnedQuantity,
    ))
      if (answer.problem !== null) return refused(answer.problem);
      else notes.push(...answer.notes);
    return notes;
  }

  /**
   * CREDIT-PART-1: before a line credit is issued, the customer, then the
   * credit and its invoice in record order, as apply locks them. Two credits
   * of one invoice then run one after the other, and 0241 counts the first
   * when it checks the second. The stored link is read again under the lock.
   */
  async #lockCreditedInvoice(
    client: PoolClient,
    request: Execution,
    prepared: Prepared,
    binding: OpenItemTypeBinding,
    /** On void the customer is already locked, before the drafts are read. */
    draftsToLock?: readonly string[],
  ): Promise<void> {
    const credits = binding.credits;
    if (!credits) return;
    const item = this.#storage.item(binding);
    const link = this.#storage.relation(item.entity, credits.invoiceRelationId);
    const invoice = this.#storage.entity(credits.invoice.entityId);
    const scope = [request.context.tenantId, request.context.environmentId];
    await withModuleRuntimeRole(client, async () => {
      if (!draftsToLock)
        await this.#counterparty(client, request, item, prepared);
      const read = async () =>
        (
          await client.query<{ invoice: string | null }>(
            `SELECT ${link}::text AS invoice FROM ${item.table}
              WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND ${item.company}=$4`,
            [...scope, prepared.recordId, prepared.company],
          )
        ).rows[0]?.invoice;
      const named = await read();
      if (!named)
        return refused(
          ofDirection(
            binding.direction,
            CREDIT_REFUSALS.creditInvoiceUnavailable!,
          ),
        );
      // The invoice and the credit are different types even when they
      // have the same ID. Lock the invoice first in a tie, as on issue.
      const bills = new Set([named, ...(draftsToLock ?? [])]);
      const locks = [
        ...[...bills].map((id) => ({ id, credit: false })),
        { id: prepared.recordId, credit: true },
      ].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      for (const { id, credit } of locks) {
        if (credit) {
          await this.#lock(client, request, item, prepared.company, id);
          continue;
        }
        const held = await client.query(
          `SELECT 1 FROM ${this.#storage.table(invoice)}
            WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
              AND ${this.#storage.company(invoice)}=$4
            FOR NO KEY UPDATE`,
          [...scope, id, prepared.company],
        );
        if (id === named && held.rows.length !== 1)
          return refused(
            ofDirection(
              binding.direction,
              CREDIT_REFUSALS.creditInvoiceUnavailable!,
            ),
          );
      }
      if ((await read()) !== named) return refused('openItem.recordChanged');
    });
  }

  /**
   * ACCT-DOC-CORE: issue the source, post its one entry, then apply its whole
   * total to the one target, in this transaction. Lock order, as every other
   * posting path: the counterparty, then the item rows in apply's sorted
   * order (source and target), then the journal writer's counter. Applying
   * writes no entry. A zero total refuses before any write. Any refusal rolls
   * back both legs.
   */
  async #issueApply(
    client: PoolClient,
    request: Execution,
    prepared: Prepared,
    binding: Bound<'openItem.issueApply/v1'>,
    { issue: grant, use }: { readonly issue: string; readonly use: string },
    moves: ItemMove[],
    told: ReadonlySet<string>,
  ): Promise<Applied> {
    if (units(prepared.arguments.total, binding.issue.item.scale) === 0n)
      return refused('openItem.amountInvalid');
    // CREDIT-AHEAD-1: its record comes before the credit and its invoice.
    for (const one of this.#unusedTime(
      client,
      request,
      binding.issue.item,
      prepared.company,
      prepared.recordId,
    ))
      await lockUnusedTimeRecord(one);
    const source = this.#storage.item(binding.issue.item);
    await withModuleRuntimeRole(client, async () => {
      await this.#counterparty(client, request, source, prepared);
      await this.#lockApplicationEnds(
        client,
        request,
        prepared.company,
        { item: source, id: prepared.recordId },
        {
          item: this.#storage.item(binding.apply.target),
          ids: prepared.applications.map((line) => line.target),
        },
      );
    });
    const issued = await this.#issue(
      client,
      request,
      prepared,
      binding.issue,
      grant,
      moves,
      told,
    );
    await this.#post(client, request, prepared, grant);
    const applied = await this.#apply(
      client,
      request,
      { ...prepared, expectedRevision: issued.revision },
      binding.apply,
      moves,
      use,
    );
    const after = new Map(
      applied.changes.map((change) => [change.fieldId, change.after]),
    );
    return {
      revision: applied.revision,
      changes: issued.changes.map((change) =>
        after.has(change.fieldId)
          ? { ...change, after: after.get(change.fieldId)! }
          : change,
      ),
      metadata: { ...issued.metadata, ...applied.metadata },
    };
  }

  async #visibleCredit(
    request: IssueReviewRequest | Preparation,
    binding: Bound<typeof TARGET_ISSUE_BINDING_VERSION>,
    company: string,
    recordId: string,
  ) {
    const read = request.targetIssueSourceRead;
    if (
      !read ||
      read.sourceEntityId !== binding.apply.source.entityId ||
      read.queryType !== 'get' ||
      read.legalEntityScope?.cardinality !== 'exactlyOne'
    )
      return refused('openItem.unavailable');
    const result = await this.context.queryGateway.invoke(request.view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: read.queryId,
      arguments: {
        [read.legalEntityScope.operand.parameterId]: company,
        recordId,
      },
    });
    const record = result.records.find((row) => row.recordId === recordId);
    if (!record) return refused('openItem.recordMissing');
    if (!Object.hasOwn(record.values, binding.apply.source.balanceFieldId))
      return refused('openItem.unavailable');
    return record;
  }

  /**
   * OPEN-ITEM-TARGET-EXECUTE-1: issue and post the target, then apply the
   * bound, existing posted source to it for its whole total, in this
   * transaction. Lock order, as every other posting path: the counterparty
   * (read from the target), then both item rows in sorted order, then the
   * journal writer's counter. Every end check refuses before the first
   * write; the posting is required (a plan that would write no entry
   * refuses), and the target must end settled. Any refusal rolls back both
   * legs. The source's own posting is checked at commit (the apply leg's
   * deferred end check, once the store resolves this binding's legs).
   */
  /**
   * LINK-SET-LATER S3: the record money is held for, before the hold and the
   * payment: whose it is and what it is worth stay as they were read until the
   * hold stands, and who changes its customer meanwhile finds the hold.
   */
  async #holdHeldFor(
    client: PoolClient,
    request: Execution,
    hold: ItemStorage,
    prepared: Prepared,
  ): Promise<void> {
    const { entities, relations } = this.context.projection(
      PROJECTION_FAMILY_IDS.storageTarget,
    ).payload as StorageTargetPayloadV1;
    const link = relations.find(
      (one) =>
        one.relationId === heldForRelationId(hold.binding.entityId) &&
        one.sourceEntityId === hold.binding.entityId,
    );
    const heldFor = entities.find(
      (one) => one.entityId === link?.targetEntityId,
    );
    if (!link || !heldFor) return;
    await client.query(
      `SELECT FROM ${fulfillmentTable(heldFor)} r
        WHERE r.tenant_id=$1 AND r.environment_id=$2 AND r.record_id=
          (SELECT h.${quoteFulfillmentIdentifier(link.relationColumn.physicalName)} FROM ${hold.table} h
            WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.record_id=$3 AND h.${hold.company}=$4)
          ${heldFor.legalEntity ? `AND r.${this.#storage.company(heldFor)}=$4` : ''}
        FOR SHARE`,
      [
        request.context.tenantId,
        request.context.environmentId,
        prepared.recordId,
        prepared.company,
      ],
    );
  }

  async #issueTarget(
    client: PoolClient,
    request: Execution,
    prepared: Prepared,
    binding: Bound<typeof TARGET_ISSUE_BINDING_VERSION>,
    { issue: grant, use }: { readonly issue: string; readonly use: string },
    moves: ItemMove[],
    /** What this person may read of the amounts a hold is compared with. */
    told: ReadonlySet<string>,
  ): Promise<Applied> {
    const end = prepared.source ?? refused();
    const { scale, states } = binding.issue.item;
    const total = units(prepared.arguments.total, scale);
    if (total === null || total <= 0n) return refused('openItem.amountInvalid');
    const target = this.#storage.item(binding.issue.item);
    const source = this.#storage.item(binding.apply.source);
    const sourceStates = binding.apply.source.states;
    /** MONEY-ASKS-1: the figures of a hold above what its record bills. */
    let above: string | null | undefined;
    await withModuleRuntimeRole(client, async () => {
      // BATCH-278: the customer's turn first, as a list of steps takes it before
      // its rows; who changes the customer of that record never waits for it.
      const counterparty = await this.#counterparty(
        client,
        request,
        target,
        prepared,
      );
      await this.#holdHeldFor(client, request, target, prepared);
      const { sourceEnd, targetEnds } = await this.#lockApplicationEnds(
        client,
        request,
        prepared.company,
        { item: source, id: end.recordId },
        { item: target, ids: [prepared.recordId] },
      );
      const targetRow = targetEnds.get(prepared.recordId)!.row;
      const sourceRow = sourceEnd.row;
      const stateOf = (item: ItemStorage, row: Row) =>
        row[unquote(item.column(item.binding.stateFieldId))];
      const currencyOf = (item: ItemStorage, row: Row) =>
        row[unquote(item.column(item.binding.currencyFieldId))];
      const partyOf = (item: ItemStorage, row: Row) =>
        String(row[unquote(item.counterparty)]);
      if (Number(targetRow.revision) !== prepared.expectedRevision)
        return refused('openItem.recordChanged');
      if (stateOf(target, targetRow) !== states.draft)
        return refused('openItem.notDraft');
      if (partyOf(target, targetRow) !== counterparty)
        return refused('openItem.recordChanged');
      if (Number(sourceRow.revision) !== end.expectedRevision)
        return refused('openItem.recordChanged');
      const sourceState = stateOf(source, sourceRow);
      if (
        sourceState !== sourceStates.open &&
        sourceState !== sourceStates.partiallySettled
      )
        return refused('openItem.sourceNotOpen');
      if (partyOf(source, sourceRow) !== counterparty)
        return refused('openItem.counterpartyMismatch');
      const currency = currencyOf(target, targetRow);
      if (typeof currency !== 'string' || currency === '')
        return refused('openItem.currencyMissing');
      if (currencyOf(source, sourceRow) !== currency)
        return refused('openItem.currencyMismatch');
      const available = units(
        sourceRow[
          unquote(source.column(binding.apply.source.balanceFieldId))
        ] ?? null,
        binding.apply.source.scale,
      );
      if (available === null) return refused('openItem.figureMissing');
      if (available < total) return refused('openItem.exceedsBalance');
      // MONEY-ASKS-1: the last lock before the books: of two holds for one
      // record, the second counts the first.
      above = (
        await this.#withinWorth(
          client,
          request.context,
          this.#heldWorthPlan(request.view, binding),
          told,
          {
            company: prepared.company,
            entityId: binding.issue.item.entityId,
            holdId: prepared.recordId,
            currency,
            amount: decimal(total, scale),
          },
          true,
        )
      )?.above;
    });
    // The target always posts: a plan that would write no entry (books not
    // started, or a zero total) refuses, and the plan must be the one the
    // person reviewed. The store re-derives and re-compares it on posting.
    const { plan } = (
      await client.query<{
        plan: { disposition: string; postingDigest: string };
      }>('SELECT platform.open_item_post_preview($1,$2,$3,$4) AS plan', [
        request.view.release.releaseId,
        request.definition.operationId,
        prepared.recordId,
        prepared.company,
      ])
    ).rows[0]!;
    if (plan.disposition !== 'posted')
      return refused('openItem.postingRequired');
    if (plan.postingDigest !== prepared.arguments.postingDigest)
      return refused('openItemPost.previewChanged');
    const issued = await this.#issue(
      client,
      request,
      prepared,
      binding.issue,
      grant,
      moves,
    );
    await this.#post(client, request, prepared, grant);
    const applied = await this.#apply(
      client,
      request,
      {
        ...prepared,
        recordId: end.recordId,
        expectedRevision: end.expectedRevision,
      },
      binding.apply,
      moves,
      use,
    );
    // Read back under the held lock: the target is settled by the source
    // for exactly its issued total, or the whole command rolls back.
    const settled = await withModuleRuntimeRole(
      client,
      async () =>
        (
          await client.query<Row>(
            `SELECT * FROM ${target.table}
              WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND ${target.company}=$4`,
            [
              request.context.tenantId,
              request.context.environmentId,
              prepared.recordId,
              prepared.company,
            ],
          )
        ).rows[0],
    );
    const figure = (fieldId: string) =>
      units(settled?.[unquote(target.column(fieldId))] ?? null, scale);
    if (
      !settled ||
      figure(binding.issue.item.totalFieldId) !== total ||
      figure(binding.issue.item.appliedFieldId) !== total ||
      figure(binding.issue.item.balanceFieldId) !== 0n ||
      settled[unquote(target.column(binding.issue.item.stateFieldId))] !==
        states.settled
    )
      throw new Error('a target issue did not settle its target');
    const after = new Map<string, string>([
      [binding.issue.item.appliedFieldId, decimal(total, scale)],
      [binding.issue.item.balanceFieldId, decimal(0n, scale)],
      [binding.issue.item.stateFieldId, states.settled],
    ]);
    return {
      revision: Number(settled.revision),
      changes: issued.changes.map((change) =>
        after.has(change.fieldId)
          ? { ...change, after: after.get(change.fieldId)! }
          : change,
      ),
      metadata: {
        ...issued.metadata,
        ...applied.metadata,
        source: end.recordId,
        sourceRevision: String(applied.revision),
        ...(above && { [HELD_ABOVE_WORTH]: above }),
      },
    };
  }

  /** CREDIT-FREES-1: what the locks and reads of both its presses go by. */
  #credited(request: Execution, prepared: Prepared) {
    return [
      request.view.release.releaseId,
      request.definition.operationId,
      prepared.recordId,
    ] as const;
  }

  /**
   * CREDIT-FREES-1: "Bill it again" at a credit. The lines it takes back whole
   * get the mark a void sets, under the same rule: shares of one agreed price
   * are taken back last first. Whatever was answered, they are the lines the
   * review showed.
   */
  async #creditFrees(
    client: PoolClient,
    request: Execution,
    prepared: Prepared,
    grant: string,
    told: ReadonlySet<string>,
  ): Promise<void> {
    if (prepared.arguments.again === 'bill') {
      const shown = prepared.arguments.dueLines as readonly string[];
      if (!isOpenItemIssue(prepared.binding) || !prepared.binding.item.credits)
        return refused('openItem.creditDueChanged');
      const invoiceType = prepared.binding.item.credits.invoice.entityId;
      const { rows } = await client.query<{ item: string }>(
        `SELECT DISTINCT item_id::text AS item FROM platform.open_item_supplied_state($1::uuid[]) ORDER BY 1`,
        [shown],
      );
      for (const { item } of rows) {
        const later = await withModuleRuntimeRole(client, () =>
          laterSharesStand(
            {
              client,
              storage: this.#storage.target,
              view: request.view,
              company: prepared.company,
            },
            item,
            invoiceType,
            // The customer's turn is held since the invoice was locked.
            () => Promise.resolve(),
            {
              company: () => Promise.resolve(prepared.company),
              mayOpen: (queryId) => Promise.resolve(told.has(queryId)),
            },
            'this is billed again',
            shown,
          ),
        );
        if (later) return refusedInWords('openItem.creditDueChanged', later);
      }
    }
    await client
      .query('SELECT platform.open_item_credit_free($1,$2)', [
        grant,
        prepared.recordId,
      ])
      .catch((error: unknown) => {
        if (
          error instanceof Error &&
          error.message === 'openItem.creditDueChanged'
        )
          return refused(error.message);
        throw error;
      });
  }

  /** CREDIT-FREES-1: what bills the work this credit set free. */
  async #billedSince(
    client: PoolClient,
    request: Execution,
    prepared: Prepared,
  ) {
    return (
      await client.query<{
        line: string;
        item: string;
        issued: boolean;
        gone: boolean;
      }>(
        `SELECT line_id::text AS line, item_id::text AS item, issued, gone
           FROM platform.open_item_credit_billed_since($1,$2,$3,$4)`,
        [...this.#credited(request, prepared), prepared.company],
      )
    ).rows;
  }

  /**
   * CREDIT-FREES-1: before a credit is void, what it set free is billed as it
   * was. In the one order of every press that bills: the coverage rows and the
   * customer (already taken), the documents by ID (the credit, its invoice, the
   * drafts that bill the work now), then the origin keys. A draft that came
   * between is not waited for: the person opens the credit again.
   */
  async #creditDocuments(
    client: PoolClient,
    request: Execution,
    prepared: Prepared,
    binding: OpenItemTypeBinding,
  ): Promise<void> {
    const { credits } = binding;
    if (!credits) return;
    const now = await this.#billedSince(client, request, prepared);
    await this.#lockCreditedInvoice(
      client,
      request,
      prepared,
      binding,
      now.flatMap((row) => (row.issued ? [] : [row.item])),
    );
    await client.query(
      'SELECT platform.open_item_credit_origins($1,$2,$3)',
      this.#credited(request, prepared) as unknown as string[],
    );
    const known = new Set(now.map(({ line }) => line));
    if (
      (await this.#billedSince(client, request, prepared)).some(
        (row) => !row.issued && !known.has(row.line),
      )
    )
      return refused('openItem.creditVoidCrossed');
  }

  /** CREDIT-FREES-1: under those locks. Refused, with the bill, when the work
   * was billed again since. */
  async #creditTakesBack(
    client: PoolClient,
    request: Execution,
    prepared: Prepared,
    grant: string,
    told: ReadonlySet<string>,
  ): Promise<void> {
    const rows = (await this.#billedSince(client, request, prepared)).filter(
      (row) => !row.gone,
    );
    const issued = rows.flatMap((row) => (row.issued ? [row.line] : []));
    if (issued.length) {
      const waived = [...(await letGoLines(client, issued)).keys()];
      const named = await withModuleRuntimeRole(client, () =>
        invoiceNamed(
          client,
          this.#storage.target,
          {
            operation: request.view.projections.operation.payload,
            query: request.view.projections.query.payload,
          },
          waived.length ? waived : issued,
          {
            company: () => Promise.resolve(prepared.company),
            mayOpen: (queryId) => Promise.resolve(told.has(queryId)),
          },
        ),
      );
      return refusedInWords(
        'openItem.creditVoidBilledAgain',
        creditVoidWords(named, waived.length > 0),
      );
    }
    if (rows.length) return refused('openItem.creditVoidBilledAgain');
    await client.query('SELECT platform.open_item_credit_take_back($1,$2)', [
      grant,
      prepared.recordId,
    ]);
  }

  async #issue(
    client: PoolClient,
    request: Execution,
    prepared: Prepared,
    binding: OpenItemIssueBinding,
    grant: string,
    moves: ItemMove[],
    /** The record types this person may read, for a refusal. */
    told: ReadonlySet<string> = new Set(),
  ): Promise<Applied> {
    const item = this.#storage.item(binding.item);
    const { scale, states } = binding.item;
    const tax = binding.tax;
    if (isWriteOff(binding.item))
      await refuseWriteOff(
        client,
        request.view,
        prepared.company,
        binding.item.entityId,
      );
    const stateColumn = item.column(binding.item.stateFieldId);
    const unused = this.#unusedTime(
      client,
      request,
      binding.item,
      prepared.company,
      prepared.recordId,
    );
    // CREDIT-FREES-1: the coverage rows first, as Generate takes them. Only a
    // credit that frees work: any other waits for no press of Generate.
    const frees = prepared.arguments.again === 'bill';
    if (frees)
      await client.query(
        'SELECT platform.open_item_credit_coverage($1,$2,$3,$4)',
        [...this.#credited(request, prepared), prepared.company],
      );
    for (const one of unused) await lockUnusedTimeRecord(one);
    await this.#lockCreditedInvoice(client, request, prepared, binding.item);
    // RETURN-CREDIT-1: never two credits for the same goods that came back.
    await this.#returnedQuantity(
      client,
      request,
      binding.item,
      prepared.company,
      prepared.recordId,
    );
    // Header lock first; a line writer takes the header FOR SHARE before its
    // line (the parent guard), so the line set is frozen from here on, and
    // no line is ever locked after a header.
    const read = await withModuleRuntimeRole(client, async () => {
      const row = await this.#lock(
        client,
        request,
        item,
        prepared.company,
        prepared.recordId,
      );
      if (Number(row.revision) !== prepared.expectedRevision)
        return refused('openItem.recordChanged');
      if (row[unquote(stateColumn)] !== states.draft)
        return refused('openItem.notDraft');
      await this.#useApproval(client, request, prepared);
      // PAY-FILE-1: whatever act issues it, under the document's own lock.
      const asked = issueConditionsIn(request.view, binding.item.entityId);
      if (asked)
        for (const one of await unmetOnIssue(
          client,
          this.#storage.target,
          asked,
          prepared.recordId,
          prepared.company,
        ))
          if (one.stops)
            this.#refuseIssue(request.definition.label, one.say(null));
      return this.#draftAmounts(
        client,
        request,
        binding,
        item,
        prepared.recordId,
        row,
        prepared.arguments.lineSetDigest,
      );
    });
    const header = await this.#byTaxRules(
      client,
      request.view,
      binding,
      prepared.company,
      prepared.recordId,
      read,
    );
    const twice = await this.#costedTwice(
      client,
      request.view,
      binding,
      prepared.company,
      prepared.recordId,
    );
    if (twice)
      return refused(
        costedTwiceWords(
          twice,
          undefined,
          addsCostsToStock(request.view, binding.item.entityId),
        ),
      );
    const older = await this.#onceBilled(
      client,
      request,
      binding.item,
      prepared.company,
      prepared.recordId,
      (prepared.arguments[OLDER_BILLS] ?? []) as readonly string[],
    );
    if (!tax && units(prepared.arguments.total, scale) !== header.total)
      return refused('openItem.totalChanged');
    // TAX-2: assessed after the line-set check and before the counter, as
    // the issue's own confirmed grant (the open-item guard refuses any
    // other), from the stored lines, company, dates and currency.
    let taxTotal = 0n;
    let grand = header.total;
    if (tax) {
      const assessed = await client.query<{
        assessment: { subtotal: string; taxTotal: string; grandTotal: string };
      }>(
        'SELECT platform.open_item_assess_tax($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) AS assessment',
        [
          grant,
          prepared.company,
          binding.item.entityId,
          prepared.recordId,
          tax.direction,
          tax.effect,
          header.stored?.currency ?? null,
          header.stored?.tax_point ?? null,
          header.stored?.document_date ?? null,
          scale,
          JSON.stringify(
            header.taxLines.map(({ lineId, code, base }) => ({
              lineId,
              code,
              base,
            })),
          ),
          JSON.stringify(header.taxLines.flatMap((line) => line.exemptions)),
        ],
      );
      // Why each line has its code, kept with the bill (SALES-TAX-T4A).
      if (tax.rules)
        await client.query(
          'SELECT platform.open_item_keep_tax_rules($1,$2,$3)',
          [grant, prepared.company, prepared.recordId],
        );
      const assessment = assessed.rows[0]?.assessment;
      const subtotal = units(assessment?.subtotal ?? null, scale);
      const taxed = units(assessment?.taxTotal ?? null, scale);
      const total = units(assessment?.grandTotal ?? null, scale);
      if (
        subtotal !== header.total ||
        taxed === null ||
        total === null ||
        total !== header.total + taxed
      )
        throw new Error('the tax assessment disagrees with the stored lines');
      taxTotal = taxed;
      grand = total;
      if (units(prepared.arguments.total, scale) !== grand)
        return refused('openItem.totalChanged');
    }
    // CUSTOMER-TERMS-1: the due date the person read is the one stored.
    const due = await this.#due(
      client,
      request.context,
      binding,
      prepared.company,
      prepared.recordId,
    );
    if (due && due.date !== prepared.arguments.dueDate)
      return refusedInWords(
        'openItem.dueDateChanged',
        'The days to pay changed since you read this, so it would be due on another day. Read it again, then issue it. Nothing was issued.',
      );
    // BILLING-1 s3b: a supplied line is issued only as it was supplied, from
    // sources that have not moved (the issue fence), and exactly the issued
    // set is marked issued.
    const supplied = await this.#suppliedFence(
      client,
      request,
      item,
      binding,
      header.row,
      header.lineRows,
      prepared.company,
    );
    // CREDIT-AHEAD-1: its dates stand; whether somebody else gave the same
    // time back since is asked under the lock of the invoice.
    for (const one of unused) {
      const problem = await unusedTimeProblem({ ...one, told });
      if (problem !== null) return refused(problem);
    }
    await this.#workedCredited(
      client,
      request,
      binding.item,
      prepared.company,
      prepared.recordId,
      told,
    );
    // CREDIT-FREES-1: all origin keys in one order, before the books' counter.
    if (frees)
      await client.query(
        'SELECT platform.open_item_credit_origins($1,$2,$3)',
        this.#credited(request, prepared) as unknown as string[],
      );
    await client
      .query('SELECT platform.open_item_mark_supplied($1,$2,$3)', [
        grant,
        prepared.recordId,
        supplied,
      ])
      .catch((error: unknown) => {
        // BILL-TAKEN-1: what the bill charges for came back to stock.
        if (
          error instanceof Error &&
          error.message === 'openItem.supplyOverTaken'
        )
          return refused(error.message);
        const credit = creditLineRefusal(error, binding.item.direction);
        if (credit) return refused(credit);
        throw error;
      });
    // STEPS-2: the turn of its series first, which a list takes before it posts.
    await lockIssueNumbers(client, request.context, prepared.company, [
      binding.item.number.sequenceId,
    ]);
    // Counter last: the number, drawn for this confirmed issue only.
    const numbered = await client.query<{ number: string }>(
      'SELECT platform.open_item_allocate_number($1,$2,$3,$4,$5,$6,$7) AS number',
      [
        grant,
        prepared.company,
        prepared.recordId,
        binding.item.number.sequenceId,
        binding.item.number.prefix,
        binding.item.number.minimumDigits,
        binding.item.number.start,
      ],
    );
    const number = numbered.rows[0]?.number;
    if (typeof number !== 'string') return refused('openItem.numberUnbound');
    const subtotal = decimal(header.total, scale);
    const total = decimal(grand, scale);
    const zero = decimal(0n, scale);
    const state = grand === 0n ? states.settled : states.open;
    const figures: readonly (readonly [string, string])[] = [
      [binding.item.numberFieldId, number],
      [binding.item.subtotalFieldId, subtotal],
      ...(tax
        ? [[tax.taxTotalFieldId, decimal(taxTotal, scale)] as const]
        : []),
      [binding.item.totalFieldId, total],
      [binding.item.appliedFieldId, zero],
      [binding.item.balanceFieldId, total],
      ...(due && !due.typed && binding.dueTerms
        ? [[binding.dueTerms.dueDateFieldId, due.date] as const]
        : []),
      [binding.item.stateFieldId, state],
    ];
    const revision = await withModuleRuntimeRole(client, () =>
      this.#update(
        client,
        request,
        item,
        prepared.recordId,
        header.row,
        moves,
        figures.map(([fieldId, value]) => [item.column(fieldId), value]),
      ),
    );
    return {
      revision,
      changes: [
        ...figures.map(([fieldId, after]) => {
          const before = header.row[unquote(item.column(fieldId))];
          return {
            fieldId,
            before:
              before === null || before === undefined ? null : String(before),
            after,
          };
        }),
        // BILL-TWICE-CURE: who went on in spite of which older bills.
        ...(older.length
          ? [
              {
                fieldId: OLDER_BILLS_KEPT,
                before: null,
                after: olderBillsKept(olderBillsOf(older)),
              },
            ]
          : []),
      ],
      metadata: {
        number,
        total,
        // CREDIT-FREES-1: the answer the person confirmed.
        ...(typeof prepared.arguments.again === 'string' && {
          again: prepared.arguments.again,
        }),
      },
    };
  }

  /**
   * The issue fence over supplied lines (BILLING-1 s3b, engine-neutral): a
   * line written by no supplier (a person's extra charge) is issued as it
   * stands. A supplied line is refused `openItem.lineSourceChanged` when its
   * row is released or issued, its revision moved, the header's counterparty
   * or currency differ from the supplied ones, a source record moved revision
   * or was archived (each held FOR SHARE to commit), or a service-use cursor
   * moved (compared through its registered fence). A supplied line still
   * drafted on the item but not in the issued set refuses too (fix 5).
   * INVOICE-WORDS-1: its words may be corrected (`editsSinceClaim`); every
   * refusal names the line and the way out (`suppliedLineRefusal`). All lines
   * are looked at before one reason is said: what a person did to the invoice,
   * then a stage its record is not billed in (its move raises the record's own
   * revision, and the button does not help there), then a source that moved.
   * Returns the supplied line IDs of the issued set.
   */
  async #suppliedFence(
    client: PoolClient,
    request: Execution,
    item: ItemStorage,
    issue: OpenItemIssueBinding,
    header: Row,
    lines: readonly { record_id: string; revision: string }[],
    company: string,
  ): Promise<string[]> {
    const { item: binding } = issue;
    // A type without a line table cannot own supplies. A bill in the
    // same company can have this header ID and supplies of its own.
    if (!binding.lines) return [];
    const rows = await client.query<{
      line_id: string;
      line_revision: string;
      counterparty_id: string;
      currency: string;
      // No revision: a source that is only required to be live (clocked time,
      // whose record moves on while its hours stay as billed).
      sources: {
        entityId: string;
        recordId: string;
        revision?: number;
        difference?: { of?: string };
      }[];
      use_fences: {
        binding: string;
        queryId: string;
        entityId: string;
        recordId: string;
        cursor: string;
      }[];
      issued: boolean;
      released: boolean;
    }>(
      'SELECT line_id::text, line_revision::text, counterparty_id::text, currency, sources, use_fences, issued, released FROM platform.open_item_supplied_of($1) WHERE legal_entity_id=$2',
      [String(header.record_id), company],
    );
    if (!rows.rows.length) return [];
    const lineEntity = this.#storage.entity(binding.lines.entityId);
    const names = await namesOfLines(
      client,
      request,
      company,
      lineEntity,
      lines.map((line) => line.record_id),
    );
    const said: {
      first?: {
        readonly row: { readonly line_id: string };
        readonly why: SuppliedLineProblem;
      };
    } = {};
    const changed = (
      row: { readonly line_id: string },
      why: SuppliedLineProblem,
    ): void => {
      if (
        !said.first ||
        LINE_REFUSAL_ORDER[why.kind] < LINE_REFUSAL_ORDER[said.first.why.kind]
      )
        said.first = { row, why };
    };
    const refuseChanged = (): void => {
      if (!said.first) return;
      const { row, why } = said.first;
      const source = rows.rows.find((x) => x.line_id === row.line_id)
        ?.sources[0]?.entityId;
      throw suppliedLineRefusal({
        view: request.view,
        storage: this.#storage.target,
        document: binding.entityId,
        line: lineEntity,
        name: names.get(row.line_id),
        source,
        why,
      });
    };
    const live = new Map(lines.map((line) => [line.record_id, line]));
    // INVOICE-WORDS-1: only words changed on a line leave its claim standing.
    const edits = await editsSinceClaim(
      client,
      {
        view: request.view,
        line: lineEntity,
        tenantId: request.context.tenantId,
        environmentId: request.context.environmentId,
      },
      rows.rows.flatMap((row) => {
        const line = live.get(row.line_id);
        return line
          ? [
              {
                lineId: row.line_id,
                company,
                claimed: Number(row.line_revision),
                current: Number(line.revision),
              },
            ]
          : [];
      }),
    );
    const party = String(header[unquote(item.counterparty)]);
    const currency = String(
      header[unquote(item.column(binding.currencyFieldId))],
    );
    const issued: string[] = [];
    for (const row of rows.rows) {
      const line = live.get(row.line_id);
      if (!line) {
        if (!row.released && !row.issued) changed(row, { kind: 'removed' });
        continue;
      }
      if (
        row.line_revision !== line.revision &&
        !edits.get(row.line_id)?.wordsOnly
      )
        changed(row, {
          kind: 'edited',
          fields: edits.get(row.line_id)?.claimed ?? [],
        });
      if (row.counterparty_id !== party || row.currency !== currency)
        changed(row, { kind: 'header' });
      if (row.released || row.issued) changed(row, { kind: 'source' });
      issued.push(row.line_id);
    }
    // Nothing is said before these, so nothing more is read or locked.
    if (said.first && LINE_REFUSAL_ORDER[said.first.why.kind] === 0)
      refuseChanged();
    // SEVERAL-UNITS-1: each source once, lines by ID before what they belong
    // to, as every writer of a line and its record does (ADR-0094 point 9).
    const billing = rows.rows.filter((row) => live.has(row.line_id));
    const sources = new Map<string, { revision: string; archived: boolean }>();
    const keyOf = (source: { entityId: string; recordId: string }) =>
      `${source.entityId} ${source.recordId}`;
    const above = new Set(
      billing.flatMap((row) => row.sources.slice(1).map(keyOf)),
    );
    for (const parent of [false, true])
      for (const source of billing
        .flatMap((row) => row.sources)
        .filter((one) => above.has(keyOf(one)) === parent)
        .sort((a, b) => (a.recordId < b.recordId ? -1 : 1))) {
        if (sources.has(keyOf(source))) continue;
        const entity = this.#storage.entity(source.entityId);
        const held = await withModuleRuntimeRole(client, () =>
          client.query<{ revision: string; archived: boolean }>(
            `SELECT revision::text, archived_at IS NOT NULL AS archived
               FROM north_star_module.${quote(entity.physicalTableName)}
              WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
                ${entity.legalEntity ? `AND ${quote(entity.legalEntity.column)}=$4` : ''}
              FOR SHARE`,
            [
              request.context.tenantId,
              request.context.environmentId,
              source.recordId,
              ...(entity.legalEntity ? [company] : []),
            ],
          ),
        );
        sources.set(
          keyOf(source),
          held.rows[0] ?? { revision: '', archived: true },
        );
      }
    for (const row of billing)
      if (
        row.sources.some((source) => {
          const current = sources.get(keyOf(source))!;
          return (
            current.archived ||
            (source.revision !== undefined &&
              current.revision !== String(source.revision))
          );
        })
      )
        changed(row, { kind: 'source' });
    // CLOCK-FIX-1: the clocked time a line billed is still what it was. Asked
    // after the records, and held from here on, so a correction waits.
    const movedTime = await linesOfMovedTime(
      client,
      request.view,
      company,
      rows.rows.filter((row) => live.has(row.line_id)),
    );
    for (const row of rows.rows)
      if (movedTime.has(row.line_id)) changed(row, { kind: 'source' });
    // LAST-RULES-1: nor may the supplier's bill have moved that a difference
    // was worked out from.
    const movedCosts = await withModuleRuntimeRole(client, () =>
      movedDifferences(
        {
          client,
          storage: this.#storage.target,
          view: request.view,
          company,
        },
        billing,
      ),
    );
    for (const row of rows.rows)
      if (movedCosts.has(row.line_id)) changed(row, { kind: 'source' });
    // X5-DOCGEN slice 2 (A3, N4, N5): a row fenced on source header cells
    // issues only while each cell holds the value it was drafted with, and a
    // held row only while its source is in one of its hold states.
    const fenced = await client.query<{
      line_id: string;
      header_fence: SuppliedHeaderCell[];
      hold: SuppliedHold | null;
    }>(
      // The supplied-line key is unique in this environment (0082). Only
      // the live claims checked in this company can contribute a condition.
      'SELECT line_id::text, header_fence, hold FROM platform.open_item_supplied_fences($1) WHERE line_id=ANY($2::uuid[])',
      [String(header.record_id), billing.map((row) => row.line_id)],
    );
    for (const row of fenced.rows) {
      for (const cell of row.header_fence)
        if (
          (await this.#sourceCell(client, request, company, cell)) !==
          cell.value
        )
          changed(row, { kind: 'source' });
      if (row.hold) {
        const state = await this.#sourceCell(client, request, company, {
          entityId: row.hold.entityId,
          recordId: row.hold.recordId,
          key: row.hold.fieldId,
        });
        if (state === undefined) changed(row, { kind: 'source' });
        else if (state === null || !row.hold.states.includes(state))
          changed(row, {
            kind: 'stage',
            entityId: row.hold.entityId,
            state,
            states: row.hold.states,
          });
      }
    }
    // BILLED-STANDS-1: nor of a record that was cancelled since, also where its
    // button names no stages, nor once the work it was started for was.
    const off = new Map<string, SuppliedLineProblem | null>();
    for (const row of fenced.rows) {
      // TIME-PRICE-1: what ended an amount says nothing of the record's stage.
      const record =
        row.header_fence.find(({ key }) => !isEndCell(key)) ?? row.hold;
      if (!record || !live.has(row.line_id)) continue;
      const key = `${keyOf(record)} ${row.hold ? 'held' : ''}`;
      if (!off.has(key)) {
        const scope = {
          client,
          storage: this.#storage.target,
          view: request.view,
          company,
        };
        const fieldId = stageFieldOf(request.view, record.entityId);
        const state = fieldId
          ? await this.#sourceCell(client, request, company, {
              entityId: record.entityId,
              recordId: record.recordId,
              key: fieldId,
            })
          : undefined;
        const states =
          row.hold || !state
            ? null
            : liveStagesIn(request.view, this.#storage.target, record.entityId);
        const gone = state
          ? await withModuleRuntimeRole(client, () =>
              workGone(scope, record, state),
            )
          : null;
        off.set(
          key,
          states && !states.includes(state!)
            ? {
                kind: 'stage',
                entityId: record.entityId,
                state: state!,
                states,
              }
            : gone && {
                kind: 'work',
                entityId: record.entityId,
                record: await withModuleRuntimeRole(client, () =>
                  recordName(scope, record),
                ),
                workEntityId: gone.entityId,
                work: gone.words,
              },
        );
      }
      const why = off.get(key);
      if (why) changed(row, why);
    }
    // STAGE-BILLS-1: an agreed total and the work it stands for are never both
    // issued, whichever of the two is issued first.
    const fencedOn = new Map(
      fenced.rows.map((row) => [row.line_id, [...row.header_fence, row.hold]]),
    );
    interface Totalled {
      readonly record: { entityId: string; recordId: string };
      readonly total: AgreedTotal;
      readonly sources: {
        line_id: string;
        of: { entityId: string; recordId: string };
      }[];
    }
    const totals = new Map<string, Totalled | null>();
    const totalScope = {
      client,
      storage: this.#storage.target,
      view: request.view,
      company,
    };
    for (const row of rows.rows) {
      if (!live.has(row.line_id)) continue;
      // Every record the row names: the charge of one unit of an order names
      // its line first, and the total stands on the order behind it.
      for (const record of [
        ...(fencedOn.get(row.line_id) ?? []),
        ...row.sources,
      ]) {
        if (!record) continue;
        const key = keyOf(record);
        if (!totals.has(key)) {
          const total = await withModuleRuntimeRole(client, () =>
            agreedTotalOf(totalScope, record),
          );
          totals.set(key, total && { record, total, sources: [] });
        }
        const found = totals.get(key);
        if (!found) continue;
        found.sources.push({
          line_id: row.line_id,
          of: row.sources[0]!,
        });
        break;
      }
    }
    for (const found of totals.values()) {
      if (!found) continue;
      const { record, total, sources } = found;
      const billsTotal = (of: { entityId: string; recordId: string }) =>
        total.entityId === of.entityId && total.lineIds.includes(of.recordId);
      const [coveredBy, billed, called] = await withModuleRuntimeRole(
        client,
        async () =>
          [
            await coveredSources(totalScope, record),
            sources.some(({ of }) => billsTotal(of))
              ? await billedBeforeTotal(totalScope, record)
              : [],
            await recordName(totalScope, record),
          ] as const,
      );
      for (const { line_id, of } of sources) {
        const bills = billsTotal(of)
          ? [...new Set(billed.map(({ number }) => number))]
          : [];
        if (coveredBy.has(of) || bills.length)
          changed(
            { line_id },
            {
              kind: 'covered',
              entityId: record.entityId,
              record: called,
              total: total.name,
              totalEntityId: total.entityId,
              ...(bills.length && { bills }),
            },
          );
      }
    }
    // TIME-PRICE-1: a line worked out from the others is what they make now,
    // and none of them is missing.
    if (!said.first) {
      const moved = await staleWorked(
        totalScope,
        issue,
        String(header.record_id),
        fenced.rows.flatMap((row) =>
          row.header_fence.filter(({ key }) => !isEndCell(key)).slice(0, 1),
        ),
      );
      if (moved) throw refusedInWords('openItem.lineSourceChanged', moved);
    }
    for (const { row, bill } of await this.#billedOnAnother(
      client,
      request,
      rows.rows.filter((row) => live.has(row.line_id)),
      String(header[unquote(item.company)]),
    ))
      changed(row, { kind: 'twice', ...bill });
    refuseChanged();
    // Last, after every record: a refused fence may leave the transaction
    // unable to read anything more.
    // SEVERAL-UNITS-1: the uses of all lines in one call for each provider, the
    // agreed prices after them: two drafts that share two units, issued at
    // once, wait for each other in one order and never in a circle.
    const uses = useFencesTogether(
      billing.flatMap((row) => row.use_fences),
      [AGREED_PRICE_BINDING],
    );
    /** The lines that bill one of these records' use; all, when unknown. */
    const staleLines = (recordIds?: readonly string[]) => {
      for (const row of billing)
        if (
          row.use_fences.some(
            (use) => !recordIds || recordIds.includes(use.recordId),
          )
        )
          changed(row, { kind: 'source' });
      refuseChanged();
    };
    if (!uses) staleLines();
    for (const [binding, owners] of uses ?? []) {
      const fence = serviceUseFence(binding);
      try {
        if (!fence) throw new Error('No service-use fence');
        await fence(
          client,
          request.view.release.releaseId,
          request.view.pointer.fence,
          owners,
        );
      } catch (error) {
        staleLines(
          error instanceof StaleUseError ? error.recordIds : undefined,
        );
      }
    }
    return issued.sort();
  }

  /**
   * MANY-MAKERS-1: the lines whose record another, issued bill holds whole:
   * two drafts of one line from before the database refused the second (0275).
   * The first is issued; the other is not.
   */
  async #billedOnAnother<
    Supplied extends {
      readonly line_id: string;
      readonly sources: readonly { readonly recordId: string }[];
    },
  >(
    client: PoolClient,
    request: Execution,
    rows: readonly Supplied[],
    company: string,
  ): Promise<
    readonly {
      readonly row: Supplied;
      readonly bill: { readonly bill: string; readonly billType?: string };
    }[]
  > {
    const records = rows.flatMap((row) => row.sources[0]?.recordId ?? []);
    const others = async () =>
      (
        await client.query<{ record: string; item: string; issued: boolean }>(
          `SELECT record_id::text AS record, item_id::text AS item, issued
             FROM platform.open_item_billed_twice($1,$2::text[]) WHERE line_id <> ALL($3::uuid[])`,
          [company, records, rows.map((row) => row.line_id)],
        )
      ).rows;
    const drafted = await others();
    if (!drafted.length) return [];
    // Under the key a new bill of such a line takes: of two issued at once,
    // the second reads the first.
    const { tenantId, environmentId } = request.context;
    for (const record of [...new Set(drafted.map((x) => x.record))].sort())
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended('northstar.openitem.origin:' || $1, 0))",
        [[tenantId, environmentId, record].join(':')],
      );
    const found = [];
    for (const { record, item, issued } of await others()) {
      if (!issued) continue;
      const row = rows.find((one) => one.sources[0]?.recordId === record);
      if (!row) continue;
      let bill: { bill: string; billType?: string } = { bill: 'another bill' };
      for (const type of invoiceTypesOf(
        request.view.projections.operation.payload,
        '',
      )) {
        const number = (
          await recordNumbers(
            client,
            this.#storage.target,
            [type],
            { ...request.context, company },
            [item],
          )
        ).get(item);
        if (number) bill = { bill: number, billType: type.item.entityId };
      }
      found.push({ row, bill });
    }
    return found;
  }

  /** One stored source header cell as text, held FOR SHARE to commit. */
  async #sourceCell(
    client: PoolClient,
    request: Execution,
    company: string,
    cell: Pick<SuppliedHeaderCell, 'entityId' | 'recordId' | 'key'>,
  ): Promise<string | null | undefined> {
    // TIME-PRICE-1: what ended an amount that repeats is no field of a record.
    const ended = await endCellNow(
      client,
      this.#storage.target,
      [request.context.tenantId, request.context.environmentId, company],
      cell,
    );
    if (ended) return ended.value;
    const entity = this.#storage.entity(cell.entityId);
    const column =
      cell.key === '$company'
        ? quote(entity.legalEntity!.column)
        : this.#storage.cell(entity, cell.key);
    const held = await withModuleRuntimeRole(client, () =>
      client.query<{ value: string | null }>(
        `SELECT ${column}::text AS value FROM north_star_module.${quote(entity.physicalTableName)}
          WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL
            AND ${this.#storage.company(entity)}=$4
          FOR SHARE`,
        [
          request.context.tenantId,
          request.context.environmentId,
          cell.recordId,
          company,
        ],
      ),
    );
    const row = held.rows[0];
    return row ? (row.value === '' ? null : row.value) : undefined;
  }

  async #apply(
    client: PoolClient,
    request: Execution,
    prepared: Prepared,
    binding: Bound<'openItem.apply/v1'>,
    moves: ItemMove[],
    /** The used-up yes of this very use. */
    grant: string,
  ): Promise<Applied> {
    const source = this.#storage.item(binding.source);
    const target = this.#storage.item(binding.target);
    if (isWriteOff(binding.source))
      await refuseWriteOff(
        client,
        request.view,
        prepared.company,
        binding.source.entityId,
        {
          entityId: binding.target.entityId,
          recordIds: prepared.applications.map((line) => line.target),
        },
      );
    const lines = this.#application(binding.application);
    const applicationEntity = lines.entity;
    const applicationTable = lines.table;
    const sourceColumn = lines.source;
    const targetColumn = lines.target;
    const amountColumn = lines.amount;
    const scale = binding.source.scale;
    const scope = [request.context.tenantId, request.context.environmentId];
    const written = await withModuleRuntimeRole(client, async () => {
      const counterparty = await this.#counterparty(
        client,
        request,
        source,
        prepared,
      );
      const { sourceEnd, targetEnds } = await this.#lockApplicationEnds(
        client,
        request,
        prepared.company,
        { item: source, id: prepared.recordId },
        { item: target, ids: prepared.applications.map((line) => line.target) },
      );
      const sourceRow = sourceEnd.row;
      if (Number(sourceRow.revision) !== prepared.expectedRevision)
        return refused('openItem.recordChanged');
      const live = (item: ItemStorage, row: Row) => {
        const state = row[unquote(item.column(item.binding.stateFieldId))];
        return (
          state === item.binding.states.open ||
          state === item.binding.states.partiallySettled
        );
      };
      // A draft source's amount is still editable, and a void or settled one
      // has nothing to give.
      if (!live(source, sourceRow)) return refused('openItem.sourceNotOpen');
      await this.#refuseUnvoidedHold(
        client,
        request.view,
        request.context,
        binding.source.entityId,
        prepared.recordId,
        prepared.company,
      );
      const currencyOf = (item: ItemStorage, row: Row) =>
        row[unquote(item.column(item.binding.currencyFieldId))];
      const partyOf = (item: ItemStorage, row: Row) =>
        String(row[unquote(item.counterparty)]);
      if (partyOf(source, sourceRow) !== counterparty)
        return refused('openItem.recordChanged');
      const sourceCurrency = currencyOf(source, sourceRow);
      if (typeof sourceCurrency !== 'string' || sourceCurrency === '')
        return refused('openItem.currencyMissing');
      const figure = (item: ItemStorage, row: Row, fieldId: string) => {
        const value = units(row[unquote(item.column(fieldId))] ?? null, scale);
        if (value === null) return refused('openItem.figureMissing');
        return value;
      };
      let given = 0n;
      const updates: (LockedEnd & { moved: bigint })[] = [];
      for (const line of prepared.applications) {
        const end = targetEnds.get(line.target)!;
        const { row } = end;
        if (!live(target, row)) return refused('openItem.targetNotOpen');
        if (partyOf(target, row) !== counterparty)
          return refused('openItem.counterpartyMismatch');
        if (currencyOf(target, row) !== currencyOf(source, sourceRow))
          return refused('openItem.currencyMismatch');
        const amount = units(line.amount, scale);
        if (amount === null || amount <= 0n)
          return refused('openItem.amountInvalid');
        if (amount > figure(target, row, binding.target.balanceFieldId))
          return refused('openItem.exceedsBalance');
        given += amount;
        updates.push({ ...end, moved: amount });
      }
      if (given > figure(source, sourceRow, binding.source.balanceFieldId))
        return refused('openItem.exceedsBalance');
      updates.push({ ...sourceEnd, moved: given });
      // The application lines: append-only, one per target.
      const absent = absentColumns(
        this.#storage.target,
        request.view.projections.operation.payload,
        applicationEntity.entityId,
      );
      for (const line of prepared.applications) {
        const cells = absent.cells([
          [sourceColumn, prepared.recordId],
          [targetColumn, line.target],
          [amountColumn, decimal(units(line.amount, scale)!, scale)],
        ]);
        const sql = cellsSql(cells, 4);
        await client.query(
          `INSERT INTO ${applicationTable}
             (tenant_id,environment_id,${quote(applicationEntity.legalEntity!.column)},record_id,revision,archived_at${sql.columns})
           VALUES ($1,$2,$3,$4,1,NULL${sql.values})`,
          [
            ...scope,
            prepared.company,
            line.applicationId,
            ...cells.map(([, value]) => value),
          ],
        );
      }
      await recordCreations(
        client,
        applicationEntity,
        prepared.company,
        prepared.applications.map((line) => line.applicationId),
      );
      let sourceRevision = 0;
      let sourceChanges: Change[] = [];
      for (const update of updates) {
        const b = update.item.binding;
        const appliedBefore = figure(update.item, update.row, b.appliedFieldId);
        const balanceBefore = figure(update.item, update.row, b.balanceFieldId);
        const applied = appliedBefore + update.moved;
        const balance = balanceBefore - update.moved;
        const stateBefore = String(
          update.row[unquote(update.item.column(b.stateFieldId))],
        );
        const state =
          balance === 0n ? b.states.settled : b.states.partiallySettled;
        const revision = await this.#update(
          client,
          request,
          update.item,
          update.id,
          update.row,
          moves,
          [
            [update.item.column(b.appliedFieldId), decimal(applied, scale)],
            [update.item.column(b.balanceFieldId), decimal(balance, scale)],
            [update.item.column(b.stateFieldId), state],
          ],
        );
        if (update.isSource) {
          sourceRevision = revision;
          sourceChanges = [
            {
              fieldId: b.appliedFieldId,
              before: decimal(appliedBefore, scale),
              after: decimal(applied, scale),
            },
            {
              fieldId: b.balanceFieldId,
              before: decimal(balanceBefore, scale),
              after: decimal(balance, scale),
            },
            { fieldId: b.stateFieldId, before: stateBefore, after: state },
          ];
        }
      }
      // The gate observes the fact: each touched item's applied equals the
      // sum of its live application lines across its whole ledger, re-read
      // under the held locks.
      for (const update of updates)
        await this.#gate(
          client,
          request,
          update.item,
          update.isSource ? binding.sourceLedger : binding.targetLedger,
          update.id,
          prepared.company,
        );
      return {
        revision: sourceRevision,
        changes: sourceChanges,
        metadata: {
          targets: prepared.applications.map((line) => line.target),
          applications: prepared.applications.map((line) => line.applicationId),
          amount: decimal(given, scale),
        },
      };
    });
    // CREDIT-PART-1 (review B1): 0241 checks at commit that all credits of an
    // invoice stay within what it billed. Asked now, while its refusal can be
    // said in words, then deferred again for a later step's own grant.
    if (binding.creditors) {
      await client
        .query('SET CONSTRAINTS platform.open_item_verify_credits IMMEDIATE')
        .catch((error: unknown) => {
          const credit = creditLineRefusal(error, binding.target.direction);
          if (credit) return refused(credit);
          throw error;
        });
      await client.query(
        'SET CONSTRAINTS platform.open_item_verify_credits DEFERRED',
      );
    }
    await this.#settle(client, request, grant);
    return written;
  }

  /**
   * CURRENCY-1, THE ONE PLACE: what a use means for the books, behind its rows
   * and under the locks of both papers. The database works out what each of the
   * two lets go of at home and books the gain or loss; in home money it does
   * nothing. Every way to put a payment on its paper, or to take it off, ends here.
   */
  async #settle(client: PoolClient, request: Execution, grant: string) {
    await client.query('SELECT platform.open_item_settle($1,$2)', [
      grant,
      request.view.release.releaseId,
    ]);
  }

  /**
   * Void: apply's locks in apply's order (counterparty, then the item row),
   * so a void racing an apply either sees the apply committed and refuses,
   * or commits first and the apply finds the item void. Only an open item
   * with nothing applied (its stored applied AND its live ledger) is voided;
   * it keeps its number, and nothing is owed on it (balance zero).
   */
  /**
   * MOVE-IN-1: a bill that was open when the books start. Its draft takes the
   * old number and what is left of it as its whole amount, opens, and the
   * kernel (0155) books that once, against opening balance equity, on the day
   * before the books start. No line, no tax, no number of the type's series.
   * ADOPT-4: where no books have begun it keeps the old number and books nothing.
   */
  async #carryIn(
    client: PoolClient,
    request: Execution,
    prepared: Prepared,
    binding: Bound<typeof CARRY_IN_BINDING_VERSION>,
    grant: string,
    moves: ItemMove[],
  ): Promise<Applied> {
    const item = this.#storage.item(binding.item);
    const { scale, states } = binding.item;
    const outstanding = units(prepared.arguments.outstanding, scale);
    if (outstanding === null || outstanding <= 0n)
      return refused('openItemCarryIn.amountNotPositive');
    const amount = decimal(outstanding, scale);
    const applied = await withModuleRuntimeRole(client, async () => {
      const counterparty = await this.#counterparty(
        client,
        request,
        item,
        prepared,
      );
      const row = await this.#lock(
        client,
        request,
        item,
        prepared.company,
        prepared.recordId,
      );
      if (
        Number(row.revision) !== prepared.expectedRevision ||
        String(row[unquote(item.counterparty)]) !== counterparty
      )
        return refused('openItem.recordChanged');
      if (row[unquote(item.column(binding.item.stateFieldId))] !== states.draft)
        return refused('openItem.notDraft');
      const figures: readonly (readonly [string, string])[] = [
        [binding.item.numberFieldId, String(prepared.arguments.number)],
        [binding.item.subtotalFieldId, amount],
        [binding.item.totalFieldId, amount],
        [binding.item.appliedFieldId, decimal(0n, scale)],
        [binding.item.balanceFieldId, amount],
        [binding.item.stateFieldId, states.open],
      ];
      const revision = await this.#update(
        client,
        request,
        item,
        prepared.recordId,
        row,
        moves,
        figures.map(([fieldId, value]) => [item.column(fieldId), value]),
      );
      return {
        revision,
        changes: figures.map(([fieldId, after]) => {
          const before = row[unquote(item.column(fieldId))];
          return {
            fieldId,
            before:
              before === null || before === undefined ? null : String(before),
            after,
          };
        }),
        metadata: { number: String(prepared.arguments.number) },
      };
    });
    await this.#onceBilled(
      client,
      request,
      binding.item,
      prepared.company,
      prepared.recordId,
      null,
    );
    await client
      .query('SELECT platform.open_item_carry_in($1,$2,$3,$4)', [
        grant,
        request.view.release.releaseId,
        request.definition.operationId,
        prepared.recordId,
      ])
      .catch((error: unknown) => {
        const sentence = openingBillSentence(
          error instanceof Error ? error.message : '',
        );
        if (sentence) return refusedInWords((error as Error).message, sentence);
        throw error;
      });
    return applied;
  }

  async #void(
    client: PoolClient,
    request: Execution,
    prepared: Prepared,
    binding: Bound<'openItem.void/v1'>,
    grant: string,
    moves: ItemMove[],
    /** The credit types, or the lists of bills, this person may read, for a
     * refusal that names one. */
    told: ReadonlySet<string>,
  ): Promise<Applied> {
    const item = this.#storage.item(binding.item);
    const { scale, states } = binding.item;
    // RETURN-CREDIT-1: the records whose goods it credits, as a press that
    // drafts a credit for them locks them; then the customer, as an Issue
    // does. What stands on this credit is read under both.
    const credited = [
      client,
      request,
      binding.item,
      prepared.company,
      prepared.recordId,
    ] as const;
    // CREDIT-FREES-1: before anything else, as Generate takes them.
    if (binding.item.credits)
      await client.query(
        'SELECT platform.open_item_credit_coverage($1,$2,$3,$4)',
        [...this.#credited(request, prepared), prepared.company],
      );
    if ((await this.#returnCredits(...credited, lockCreditedRecords)).length) {
      await withModuleRuntimeRole(client, () =>
        this.#counterparty(client, request, item, prepared),
      );
      for (const problem of await this.#returnCredits(
        ...credited,
        creditVoidProblem,
      ))
        if (problem !== null) return refused(sayFor([problem], told)[0]!.text);
    }
    // BILLED-STANDS-1: shares of one agreed price are taken back last first.
    // A paper without a line type owns no shares. Its ID alone can also
    // name a bill whose shares must still be checked on that bill's void.
    if (binding.item.lines) {
      const later = await withModuleRuntimeRole(client, () =>
        laterSharesStand(
          {
            client,
            storage: this.#storage.target,
            view: request.view,
            company: prepared.company,
          },
          prepared.recordId,
          binding.item.entityId,
          () => this.#counterparty(client, request, item, prepared),
          {
            company: () => Promise.resolve(prepared.company),
            mayOpen: (queryId) => Promise.resolve(told.has(queryId)),
          },
        ),
      );
      if (later) return refusedInWords('openItem.notOpen', later);
    }
    // A voided item's supplied lines are released (their supplier bills that
    // coverage again on current evidence, BILLING-1 s3b), as the serving
    // role: a refusal below rolls this back with the void.
    const release = async () => {
      // MONEY-ASKS-1: its stage is the reason, before what stands on it.
      if (prepared.arguments.again === 'notBilled') {
        const { rows } = await withModuleRuntimeRole(client, () =>
          client.query<{ state: string }>(
            `SELECT ${item.column(binding.item.stateFieldId)}::text AS state FROM ${item.table}
              WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND ${item.company}=$4`,
            [
              request.context.tenantId,
              request.context.environmentId,
              prepared.recordId,
              prepared.company,
            ],
          ),
        );
        if (rows[0]?.state === states.void) return refused('openItem.notOpen');
      }
      return client
        .query('SELECT platform.open_item_mark_supplied($1,$2,NULL)', [
          grant,
          prepared.recordId,
        ])
        .catch((error: unknown) => {
          // BILL-TAKEN-1: something was billed in place of what it credited.
          const sentence = supplyRefusalSentence(error);
          if (sentence) return refused(sentence);
          if (
            error instanceof Error &&
            error.message === 'openItem.voidNothingDue'
          )
            return refused(error.message);
          throw error;
        });
    };
    // A credit note takes the order lines' locks after its customer's, as its
    // issue does; any other void releases first, as before.
    const credits = binding.item.credits !== undefined;
    if (credits) {
      await withModuleRuntimeRole(client, () =>
        this.#counterparty(client, request, item, prepared),
      );
      await this.#creditDocuments(client, request, prepared, binding.item);
    } else await release();
    const applied = await withModuleRuntimeRole(client, async () => {
      const counterparty = await this.#counterparty(
        client,
        request,
        item,
        prepared,
      );
      const row = await this.#lock(
        client,
        request,
        item,
        prepared.company,
        prepared.recordId,
      );
      if (
        Number(row.revision) !== prepared.expectedRevision ||
        String(row[unquote(item.counterparty)]) !== counterparty
      )
        return refused('openItem.recordChanged');
      const stateColumn = item.column(binding.item.stateFieldId);
      const balanceColumn = item.column(binding.item.balanceFieldId);
      // ACCT-DOC-CORE: an item issued at zero is settled with nothing
      // applied; voiding it releases what it claimed (every declared type).
      const stateBefore = String(row[unquote(stateColumn)]);
      // HIRE-RIGHT-1: the commonest reason first, with what is applied and the
      // way out. The amounts are this record's own.
      const inUse = await this.#appliedWords(
        client,
        request,
        binding,
        item,
        row,
        prepared.recordId,
      );
      if (inUse) return refusedInWords('openItem.notOpen', inUse);
      if (
        stateBefore !== states.open &&
        !(
          stateBefore === states.settled &&
          units(
            row[unquote(item.column(binding.item.totalFieldId))] ?? null,
            scale,
          ) === 0n
        )
      )
        return refused('openItem.notOpen');
      const applied = units(
        row[unquote(item.column(binding.item.appliedFieldId))] ?? null,
        scale,
      );
      if (applied === null) return refused('openItem.figureMissing');
      if (
        applied !== 0n ||
        (await this.#ledgerSum(
          client,
          request,
          binding.ledger,
          prepared.recordId,
          scale,
          prepared.company,
        )) !== 0n
      )
        return refused('openItem.applied');
      for (const creditor of binding.creditors ?? []) {
        const credit = this.#storage.entity(creditor.entityId);
        const live = await client.query(
          `SELECT 1 FROM ${this.#storage.table(credit)}
            WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL
              AND ${this.#storage.relation(credit, creditor.invoiceRelationId)}=$3
              AND ${this.#storage.column(credit, creditor.stateFieldId)} = ANY($4)
              AND ${this.#storage.company(credit)}=$5
            LIMIT 1`,
          [
            request.context.tenantId,
            request.context.environmentId,
            prepared.recordId,
            creditor.live,
            prepared.company,
          ],
        );
        if (live.rows.length)
          return refused(ofDirection(binding.item.direction, INVOICE_CREDITED));
      }
      const zero = decimal(0n, scale);
      const balanceBefore = row[unquote(balanceColumn)];
      const revision = await this.#update(
        client,
        request,
        item,
        prepared.recordId,
        row,
        moves,
        [
          [balanceColumn, zero],
          [stateColumn, states.void],
        ],
      );
      const number = row[unquote(item.column(binding.item.numberFieldId))];
      return {
        revision,
        changes: [
          {
            fieldId: binding.item.balanceFieldId,
            before:
              balanceBefore === null || balanceBefore === undefined
                ? null
                : String(balanceBefore),
            after: zero,
          },
          {
            fieldId: binding.item.stateFieldId,
            before: stateBefore,
            after: states.void,
          },
        ],
        metadata: { number: String(number) },
      };
    });
    if (credits) {
      // CREDIT-FREES-1: first, so the check of goods sees the line as billed.
      await this.#creditTakesBack(client, request, prepared, grant, told);
      await release();
    }
    // TAX-2 (E9): a voided document's tax assessment, if it has one, is
    // marked withdrawn under this void's own confirmed grant. It keeps its
    // number and is never reissued, so the assessment stays as evidence.
    await client.query('SELECT platform.open_item_withdraw_tax($1,$2,$3)', [
      grant,
      binding.item.entityId,
      prepared.recordId,
    ]);
    // MONEY-ASKS-1: the words the person confirmed, kept beside the document.
    await client.query('SELECT platform.open_item_note_void($1,$2)', [
      grant,
      prepared.recordId,
    ]);
    const { reason, again } = prepared.arguments;
    return typeof reason === 'string'
      ? {
          ...applied,
          metadata: {
            ...applied.metadata,
            reason,
            again: again === 'notBilled' ? 'notBilled' : 'bill',
          },
        }
      : applied;
  }

  /**
   * Unapply: application lines of one source are archived (kept, never
   * deleted; the archive and this change document are the reversal) and
   * their amounts return to the source and each target. The lines' targets
   * come from the stored lines, read once to sort the item locks and again
   * under them (locks: counterparty, items by record ID, then the lines,
   * after the items as apply's inserts are).
   */
  async #unapply(
    client: PoolClient,
    request: Execution,
    prepared: Prepared,
    binding: Bound<'openItem.unapply/v1'>,
    moves: ItemMove[],
    grant: string,
  ): Promise<Applied> {
    const source = this.#storage.item(binding.source);
    const target = this.#storage.item(binding.target);
    const lines = this.#application(binding.application);
    const scale = binding.source.scale;
    const scope = [request.context.tenantId, request.context.environmentId];
    const read = async (lock: boolean) =>
      (
        await client.query<{
          record_id: string;
          company: string;
          source: string;
          target: string;
          amount: string | null;
          archived: boolean;
        }>(
          `SELECT record_id::text, ${lines.company}::text AS company,
                  ${lines.source}::text AS source, ${lines.target}::text AS target,
                  ${lines.amount}::text AS amount, archived_at IS NOT NULL AS archived
             FROM ${lines.table}
            WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[])
              AND ${lines.company}=$4
            ORDER BY record_id${lock ? ' FOR NO KEY UPDATE' : ''}`,
          [...scope, prepared.unapplied, prepared.company],
        )
      ).rows;
    const taken = await withModuleRuntimeRole(client, async () => {
      const counterparty = await this.#counterparty(
        client,
        request,
        source,
        prepared,
      );
      const seen = await read(false);
      if (seen.length !== prepared.unapplied.length)
        return refused('openItem.recordMissing');
      const targets = [...new Set(seen.map((line) => line.target))];
      const { sourceEnd, targetEnds, touched } =
        await this.#lockApplicationEnds(
          client,
          request,
          prepared.company,
          { item: source, id: prepared.recordId },
          { item: target, ids: targets },
        );
      const sourceRow = sourceEnd.row;
      if (
        Number(sourceRow.revision) !== prepared.expectedRevision ||
        String(sourceRow[unquote(source.counterparty)]) !== counterparty
      )
        return refused('openItem.recordChanged');
      // Under the item locks: each line still live, of this source, in this
      // company, naming a target that is locked.
      const moved = new Map<string, bigint>();
      const locked = await read(true);
      if (locked.length !== prepared.unapplied.length)
        return refused('openItem.recordChanged');
      for (const line of locked) {
        if (line.archived) return refused('openItem.alreadyUnapplied');
        if (line.source !== prepared.recordId)
          return refused('openItem.applicationMismatch');
        if (line.company !== prepared.company)
          return refused('openItem.companyMismatch');
        if (!targetEnds.has(line.target))
          return refused('openItem.recordChanged');
        const amount = units(line.amount, scale);
        if (amount === null || amount <= 0n)
          return refused('openItem.figureMissing');
        moved.set(line.target, (moved.get(line.target) ?? 0n) + amount);
      }
      const given = [...moved.values()].reduce((sum, value) => sum + value, 0n);
      const archived = await client.query(
        `UPDATE ${lines.table} SET archived_at=clock_timestamp(), revision=revision+1
          WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[])
            AND ${lines.company}=$4 AND ${lines.source}=$5 AND archived_at IS NULL`,
        [...scope, prepared.unapplied, prepared.company, prepared.recordId],
      );
      if (archived.rowCount !== prepared.unapplied.length)
        return refused('openItem.alreadyUnapplied');
      const figure = (item: ItemStorage, row: Row, fieldId: string) => {
        const value = units(row[unquote(item.column(fieldId))] ?? null, scale);
        if (value === null) return refused('openItem.figureMissing');
        return value;
      };
      let sourceRevision = 0;
      let sourceChanges: Change[] = [];
      for (const { id, item, row, isSource } of touched) {
        const b = item.binding;
        const stateBefore = String(row[unquote(item.column(b.stateFieldId))]);
        if (
          stateBefore !== b.states.open &&
          stateBefore !== b.states.partiallySettled &&
          stateBefore !== b.states.settled
        )
          return refused('openItem.notApplied');
        const amount = isSource ? given : moved.get(id)!;
        const appliedBefore = figure(item, row, b.appliedFieldId);
        const balanceBefore = figure(item, row, b.balanceFieldId);
        const applied = appliedBefore - amount;
        const balance = balanceBefore + amount;
        if (applied < 0n) return refused('openItem.appliedDiverged');
        const state =
          applied === 0n
            ? b.states.open
            : balance === 0n
              ? b.states.settled
              : b.states.partiallySettled;
        const revision = await this.#update(
          client,
          request,
          item,
          id,
          row,
          moves,
          [
            [item.column(b.appliedFieldId), decimal(applied, scale)],
            [item.column(b.balanceFieldId), decimal(balance, scale)],
            [item.column(b.stateFieldId), state],
          ],
        );
        if (isSource) {
          sourceRevision = revision;
          sourceChanges = [
            {
              fieldId: b.appliedFieldId,
              before: decimal(appliedBefore, scale),
              after: decimal(applied, scale),
            },
            {
              fieldId: b.balanceFieldId,
              before: decimal(balanceBefore, scale),
              after: decimal(balance, scale),
            },
            { fieldId: b.stateFieldId, before: stateBefore, after: state },
          ];
        }
      }
      for (const { id, item, isSource } of touched)
        await this.#gate(
          client,
          request,
          item,
          isSource ? binding.sourceLedger : binding.targetLedger,
          id,
          prepared.company,
        );
      return {
        revision: sourceRevision,
        changes: sourceChanges,
        metadata: {
          targets,
          unapplied: [...prepared.unapplied],
          amount: decimal(given, scale),
        },
      };
    });
    // The settlement writer checks the exact archived rows under their locks.
    // The right to take a payment off a paper says nothing about whose time it is.
    await this.#settle(client, request, grant).catch((error: unknown) => {
      if (error instanceof Error && error.message === CLOCK_RUNS)
        return refusedInWords(
          CLOCK_RUNS,
          clockRunsSentence(request.view, binding.application.entityId, null),
        );
      throw error;
    });
    return taken;
  }
}

/**
 * The core's supply API (engine-neutral): a supplier capability drafts lines
 * on a draft item of a declared type, inside its own accepted operation. The
 * supplier never writes item rows: `writeSuppliedDraft` (before the receipt)
 * creates the draft header when none is reused, archives the supplier's
 * withdrawn lines and inserts the new ones; `recordSuppliedLines` (after the
 * receipt, in the same transaction) writes their supplied rows, the fence
 * issue reads. A reused draft must still be a live draft of the same company,
 * counterparty and currency, held FOR SHARE before its lines are written.
 *
 * BILLING-SUPPLY-SEAM: a supplied line writes every classification the type
 * declares (`suppliedLineCells`): its posting role into the line role field,
 * its tax code into the line tax code field. The supplier passes the type's
 * whole compiled issue binding, so a taxed type's tax block cannot be left
 * out; issue stays the authority over what it posts and assesses.
 */
export type OpenItemIssueBinding = Extract<
  OpenItemOperationBinding,
  { bindingVersion: 'openItem.issue/v1' | 'openItem.issue/v2' }
>;

/** SALES-TAX-T4A: a code and its reason as a person typed them, and the kind
 * where the button names none. Never checked here: Issue does. */
export interface TaxChoice {
  readonly code: string | null;
  readonly reason: string | null;
  readonly kind: string | null;
}

export interface SuppliedLine {
  readonly lineId: string;
  /** Amount in minor units of two decimals (cents). */
  readonly cents: string;
  /** The posting role, on a type whose posting has a line role field. */
  readonly roleId?: string | undefined;
  /** The tax code, on a taxed type: written exactly as given. */
  readonly taxCode?: string | undefined;
  /** SALES-TAX-T4A: the kind of line the company's tax rules answer for. */
  readonly taxKind?: string | undefined;
  /** What a person chose on the line this one replaces (`keepTaxChoices`). */
  readonly taxChoice?: TaxChoice | undefined;
  /**
   * SALES-TAX-T4A: the withdrawn line this one goes on from where it stands for
   * none (`replaces`): the same charge over some of the same time. Its words are
   * not kept, the tax code a person chose for that charge is.
   */
  readonly goesOnFrom?: string | undefined;
  /**
   * X5-DOCGEN slice 2 (A11): plain line cells copied from the supplier's
   * source, the same field IDs on every line of one supply (null is blank).
   * The supplier's binder refuses amounts, classifications, calculated and
   * totalled fields (PRICED-SUPPLY-1: except what a priced line computes its
   * amount from, and what the supplier computed by its rules); the core refuses a field the line type does not store.
   */
  readonly cells?:
    | readonly { readonly fieldId: string; readonly value: string | null }[]
    | undefined;
  /**
   * INVOICE-WORDS-1: the withdrawn line this one stands for; undefined when
   * there is none. Words a person typed on it are kept while the button would
   * still say the same (`keepTypedWords`). Never optional: a supplier that
   * forgot it would lose typed words.
   */
  readonly replaces: ReplacedLine | undefined;
}
/**
 * INVOICE-WORDS-1: on a line that carries a person's words over from the one
 * it replaced, a digest of what the button itself would have written, by
 * field. Kept with the line's claim, so the next press can still tell the
 * person's words from the button's, and whether the button says the same.
 */
export type SaidByButton = ReadonlyMap<
  string,
  Readonly<Record<string, string>>
>;
const saidDigest = (text: string | null | undefined): string =>
  createHash('sha256')
    .update(text ?? '')
    .digest('hex');
/** INVOICE-WORDS-1: a line that is drafted again. */
export interface ReplacedLine {
  readonly lineId: string;
  /** The record it bills, as it stands now. */
  readonly record: {
    readonly entityId: string;
    readonly recordId: string;
    readonly revision: number;
  };
  /**
   * Whether the new line bills the same numbers as the old one (a quantity, a
   * price): the supplier's own answer, or the fields of the record that count
   * (`fieldsMoved`). Two at 20.00 and four at 10.00 come to one amount and
   * are not the same.
   */
  readonly bills: 'same' | 'another' | readonly string[];
  /**
   * Whether the words the supplier writes name the thing that is billed, so
   * that comparing them tells another machine from the same one. The rates a
   * charge used, or a quantity on a slip, do not: there the record itself is
   * compared as well (`describedFields`). Never optional.
   */
  readonly names: boolean;
}

/** A3, N4: one source header cell a supplied row is fenced on at issue: a
 * field ID, a link ID, or `$company`, with its stored text (null: blank). */
export interface SuppliedHeaderCell {
  readonly entityId: string;
  readonly recordId: string;
  readonly key: string;
  readonly value: string | null;
}
/** N5: the source must be in one of `states` (its state field) at issue. */
export interface SuppliedHold {
  readonly entityId: string;
  readonly recordId: string;
  readonly fieldId: string;
  readonly states: readonly string[];
}

export interface SuppliedDraft {
  readonly storage: StorageTargetPayloadV1;
  /** PARTS-1: the operations of the same release; they say what is not there. */
  readonly catalog: unknown;
  readonly issue: OpenItemIssueBinding;
  readonly tenantId: string;
  readonly environmentId: string;
  readonly company: string;
  readonly counterpartyId: string;
  readonly currency: string;
  /** A draft to add to; absent creates a new one (no number). */
  readonly documentId?: string | undefined;
  readonly lines: readonly SuppliedLine[];
  readonly withdraw: readonly string[];
  /** INVOICE-WORDS-1: what a new draft is called until it has a number. */
  readonly name?:
    { readonly fieldId: string; readonly value: string } | null | undefined;
  /** The claims of every line it withdraws or replaces (`suppliedClaims`). */
  readonly claims: SuppliedClaims;
  /** REPEAT-BILL-1: the date of a new draft nobody is there to date. */
  readonly documentDate?: string | undefined;
  /** CUSTOMER-TERMS-1: cells (a field or a link) a new draft takes over from
   * the one the person pressed on. */
  readonly header?:
    | readonly { readonly key: string; readonly value: string | null }[]
    | undefined;
}

/**
 * The classification cells one supplied line writes, in a fixed order for a
 * binding: the role when the posting has a line role field (one of its
 * allowed roles, else `openItem.supplyRoleInvalid`), the tax code when the
 * type is taxed (in the catalog grammar, never trimmed, else
 * `openItem.supplyTaxCodeMissing`; blank where the charge names none). A role or code the type cannot store
 * refuses (`supplyRoleUnbound`, `supplyTaxCodeUnbound`): it is never dropped,
 * so a component's role is never booked to the default. Exemptions are not
 * supplied: an exempt component takes an exempt code.
 */
export function suppliedLineCells(
  issue: OpenItemIssueBinding,
  line: Pick<
    SuppliedLine,
    'roleId' | 'taxCode' | 'taxKind' | 'taxChoice' | 'cells'
  >,
): readonly { readonly fieldId: string; readonly value: string | null }[] {
  const cells: { fieldId: string; value: string | null }[] = [];
  const role = issue.item.posting?.counterRole;
  if (role?.lineRoleFieldId !== undefined) {
    if (line.roleId === undefined || !role.allowedRoleIds.includes(line.roleId))
      return refused('openItem.supplyRoleInvalid');
    cells.push({ fieldId: role.lineRoleFieldId, value: line.roleId });
  } else if (line.roleId !== undefined)
    return refused('openItem.supplyRoleUnbound');
  if (issue.tax && !issue.tax.fromInvoice) {
    // SALES-TAX-T3A: a charge that names none leaves the cell blank, which
    // Issue refuses by the line's name; a wrong one is never written.
    if (line.taxCode !== undefined && !TAX_CODE_PATTERN.test(line.taxCode))
      return refused('openItem.supplyTaxCodeMissing');
    cells.push({
      fieldId: issue.tax.lineTaxCodeFieldId!,
      // Also a code a person cleared: the button does not put it back.
      value: line.taxChoice ? line.taxChoice.code : (line.taxCode ?? null),
    });
    // SALES-TAX-T4A: every line of one supply writes the same cells. A button
    // that copies the kind from its record does so with its other cells.
    const { rules } = issue.tax;
    if (!rules && line.taxKind !== undefined)
      return refused('openItem.supplyTaxCodeUnbound');
    if (rules) {
      if (!line.cells?.some(({ fieldId }) => fieldId === rules.lineKindFieldId))
        cells.push({
          fieldId: rules.lineKindFieldId,
          value: line.taxKind ?? line.taxChoice?.kind ?? null,
        });
      cells.push({
        fieldId: rules.lineReasonFieldId,
        value: line.taxChoice?.reason ?? null,
      });
    }
  } else if (line.taxCode !== undefined || line.taxKind !== undefined)
    return refused('openItem.supplyTaxCodeUnbound');
  return cells;
}

/**
 * SALES-TAX-T4A: a tax code and its reason are a person's choice, so they stay
 * when the button drafts the line again, whatever it bills now, as long as the
 * line is of the same kind. Where they cannot stay they are returned, so that
 * the press can name them. A code is a person's when it has a reason, when it
 * was typed over what the button wrote, or when the button writes none.
 */
export function keepTaxChoices(
  supply: Pick<SuppliedDraft, 'issue' | 'lines'>,
  old: readonly string[],
  cell: (lineId: string, fieldId: string) => string | null,
  chosenOn: (lineId: string) => readonly string[],
): {
  readonly lines: readonly SuppliedLine[];
  readonly dropped: readonly string[];
} {
  const { tax } = supply.issue;
  if (!tax?.rules || tax.lineTaxCodeFieldId === undefined)
    return { lines: supply.lines, dropped: [] };
  const { lineKindFieldId, lineReasonFieldId } = tax.rules;
  const codeFieldId = tax.lineTaxCodeFieldId;
  const choice = (lineId: string, wrote: string | undefined) => {
    const code = cell(lineId, codeFieldId);
    const reason = cell(lineId, lineReasonFieldId);
    const own =
      reason !== null ||
      (code !== null &&
        (wrote === undefined || chosenOn(lineId).includes(codeFieldId)));
    return own ? { code, reason, kind: cell(lineId, lineKindFieldId) } : null;
  };
  const say = ({ code, reason }: TaxChoice) =>
    [code, reason].filter(Boolean).join(', ');
  const dropped: string[] = [];
  const replaced = new Set<string>();
  const lines = supply.lines.map((line) => {
    const lineId = line.replaces?.lineId ?? line.goesOnFrom;
    if (lineId === undefined || !old.includes(lineId)) return line;
    replaced.add(lineId);
    const found = choice(lineId, line.taxCode);
    if (!found) return line;
    const names =
      line.taxKind ??
      line.cells?.find(({ fieldId }) => fieldId === lineKindFieldId)?.value ??
      null;
    if (
      names !== null &&
      names.trim().toLowerCase() !== (found.kind ?? '').toLowerCase()
    ) {
      dropped.push(say(found));
      return line;
    }
    return { ...line, taxChoice: found };
  });
  for (const lineId of old) {
    if (replaced.has(lineId)) continue;
    // Taken off: only what has a reason or was typed is known to be a person's.
    const found = choice(lineId, '');
    if (found) dropped.push(say(found));
  }
  return { lines, dropped };
}

/** A line was supplied to one particular draft. A button may have changed
 * which kind of draft it makes since then. The line ID alone does not say
 * which table to read or which record to put away. */
interface SuppliedPlace {
  readonly line_id: string;
  readonly item_id: string;
  readonly legal_entity_id: string;
}

interface SuppliedOrigin extends SuppliedPlace {
  readonly sources: readonly {
    readonly recordId?: string;
    readonly revision?: number;
    readonly said?: Readonly<Record<string, string>>;
  }[];
}

async function suppliedOrigins(
  client: PoolClient,
  ids: readonly string[],
  withWords: boolean,
): Promise<readonly SuppliedOrigin[]> {
  return (
    await client.query<SuppliedOrigin>(
      `SELECT line_id::text, item_id::text, legal_entity_id::text,
              CASE WHEN $2 THEN sources ELSE '[]'::jsonb END AS sources
         FROM platform.open_item_supplied_state($1::uuid[])`,
      [ids, withWords],
    )
  ).rows;
}

const placesOf = (rows: readonly SuppliedPlace[]) =>
  JSON.stringify(
    rows.map(({ line_id, item_id, legal_entity_id }) => ({
      line_id,
      item_id,
      legal_entity_id,
    })),
  );

const suppliedAt = (parent: string) =>
  `JOIN jsonb_to_recordset($3::jsonb) k(line_id uuid, item_id uuid, legal_entity_id uuid)
     ON (k.line_id,k.item_id,k.legal_entity_id)=(l.record_id,l.${parent},l.legal_entity_id)`;

/** Older claims do not store the line type. If even the parent, company and
 * line together match two types, neither is safe to use. */
function anotherLineType(
  storage: Storage,
  view: SuppliedClaims['view'],
  entityId: string,
): string {
  const others = invoiceTypesOf(view.projections.operation.payload, entityId)
    .filter(({ item }) => item.entityId !== entityId)
    .map(({ item }) => {
      const { table, parent } = storage.item(item).lines!;
      return `EXISTS (SELECT FROM ${table} other
        WHERE (other.tenant_id,other.environment_id,other.legal_entity_id,other.${parent},other.record_id)
          =(l.tenant_id,l.environment_id,k.legal_entity_id,k.item_id,k.line_id))`;
    });
  return others.join(' OR ') || 'false';
}

/**
 * INVOICE-WORDS-1, for every supplier: the lines to write, each with the words
 * a person typed on the line it replaces, while the button would still say
 * the same: only words were changed on that line, both claim one amount,
 * classification and set of copied values, the record bills the same numbers,
 * and the words the button writes now are those it wrote then. A button that
 * says nothing there, or whose words never name what is billed (`names`),
 * cannot tell, so then the record itself must be as it was
 * in everything a person could have described (`describedFields`). Anything else
 * gives nothing on, because the typed words may no longer be true; they are
 * returned, so that the press can quote them.
 */
async function keepTypedWords(
  client: PoolClient,
  supply: SuppliedDraft,
  storage: Storage,
): Promise<{
  readonly lines: readonly SuppliedLine[];
  readonly locked: readonly SuppliedPlace[];
  /** Typed words that go with a line taken off: said, never lost unsaid. */
  readonly dropped: DroppedWords;
  readonly said: SaidByButton;
}> {
  const { view, at } = supply.claims;
  const binding = supply.issue.item;
  const old = [
    ...new Set([
      ...supply.lines.flatMap((line) => line.replaces?.lineId ?? []),
      ...supply.withdraw,
    ]),
  ].filter((lineId) => at.has(lineId));
  if (!old.length || !binding.lines)
    return {
      lines: supply.lines,
      dropped: NOTHING_DROPPED,
      said: new Map(),
      locked: [],
    };
  const origins = (await suppliedOrigins(client, old, true)).filter(
    (row) => row.legal_entity_id === supply.company,
  );
  const declared = storage.item(binding).lines!;
  const lineEntity = storage.entity(binding.lines.entityId);
  const scope = {
    tenantId: supply.tenantId,
    environmentId: supply.environmentId,
    company: supply.company,
  };
  const words = lineWordFields(view, lineEntity);
  const read = new Set([
    binding.lines.amountFieldId,
    ...(supply.issue.tax?.rules ? taxLineFieldIds(supply.issue.tax) : []),
    ...words,
    ...supply.lines.flatMap((line) => [
      ...suppliedLineCells(supply.issue, line).map((cell) => cell.fieldId),
      ...(line.cells ?? []).map((cell) => cell.fieldId),
    ]),
  ]);
  const stored = await withModuleRuntimeRole(client, () =>
    client.query<{
      record_id: string;
      revision: string;
      cells: Record<string, string | null>;
      ambiguous: boolean;
    }>(
      `SELECT l.record_id::text, l.revision::text,
              (${anotherLineType(storage, view, binding.entityId)}) AS ambiguous,
              jsonb_build_object(${[...read]
                .map(
                  (fieldId) =>
                    `'${fieldId}', l.${storage.column(lineEntity, fieldId)}::text`,
                )
                .join(', ')}) AS cells
         FROM ${declared.table} l
         ${suppliedAt(declared.parent)}
        WHERE l.tenant_id=$1 AND l.environment_id=$2 AND l.archived_at IS NULL
        ORDER BY l.record_id FOR UPDATE OF l`,
      [scope.tenantId, scope.environmentId, placesOf(origins)],
    ),
  );
  if (stored.rows.some((row) => row.ambiguous))
    return refused('openItem.supplyTargetChanged');
  const rows = new Map(stored.rows.map((row) => [row.record_id, row]));
  const edits = await editsSinceClaim(
    client,
    { view, line: lineEntity, ...scope },
    stored.rows.map((row) => ({
      lineId: row.record_id,
      company: supply.company,
      claimed: at.get(row.record_id)!,
      current: Number(row.revision),
    })),
  );
  // SALES-TAX-T4A: first the tax code a person chose, so that what is compared
  // below is the line as it will be written.
  const chosen = keepTaxChoices(
    supply,
    old,
    (lineId, fieldId) => rows.get(lineId)?.cells[fieldId]?.trim() || null,
    (lineId) => edits.get(lineId)?.chosen ?? [],
  );
  // The claim as it was recorded: the records it bills, and, on a line that
  // took typed words over from an earlier one, what the button said there.
  const locked = origins.filter((row) => rows.has(row.line_id));
  const claims = new Map(locked.map((row) => [row.line_id, row.sources]));
  /** Of those, the words that are still not the button's own. */
  const saidOn = (lineId: string) =>
    Object.entries(claims.get(lineId)?.[0]?.said ?? {}).filter(
      ([fieldId, digest]) =>
        words.has(fieldId) &&
        saidDigest(rows.get(lineId)?.cells[fieldId]) !== digest,
    );
  /** The fields that hold a person's words, not the button's. */
  const typedOn = (lineId: string): readonly string[] => [
    ...new Set([
      ...(edits.get(lineId)?.words ?? []),
      ...saidOn(lineId).map(([fieldId]) => fieldId),
    ]),
  ];
  const same = (a: string | null | undefined, b: string | null | undefined) =>
    (a || null) === (b || null) ||
    (units(a, binding.scale) !== null &&
      units(a, binding.scale) === units(b, binding.scale));
  // What each line would keep, were nothing it says or bills another now.
  const kept = chosen.lines.flatMap((line) => {
    const lineId = line.replaces?.lineId ?? '';
    const row = rows.get(lineId);
    const mine = typedOn(lineId);
    if (!line.replaces || !row || !mine.length) return [];
    // A line whose revision did not move is as it was drafted.
    if (edits.get(lineId)?.wordsOnly === false) return [];
    const cells = line.cells ?? [];
    const claim = [
      {
        fieldId: binding.lines!.amountFieldId,
        value: decimal(
          BigInt(line.cents) * 10n ** BigInt(binding.scale - 2),
          binding.scale,
        ),
      },
      ...suppliedLineCells(supply.issue, line),
      ...cells.filter(({ fieldId }) => !words.has(fieldId)),
    ];
    if (!claim.every(({ fieldId, value }) => same(row.cells[fieldId], value)))
      return [];
    const saysNow = (fieldId: string) =>
      cells.find((cell) => cell.fieldId === fieldId)?.value ?? null;
    // A text nobody typed over still says what the button wrote.
    if (
      cells.some(
        ({ fieldId, value }) =>
          words.has(fieldId) &&
          !mine.includes(fieldId) &&
          (row.cells[fieldId] || null) !== (value || null),
      )
    )
      return [];
    const before = new Map(saidOn(lineId));
    if (
      [...before].some(
        ([fieldId, digest]) => saidDigest(saysNow(fieldId)) !== digest,
      )
    )
      return [];
    return [
      {
        line: line.lineId,
        old: lineId,
        replaces: line.replaces,
        says:
          line.replaces.names &&
          cells.some(({ fieldId, value }) => words.has(fieldId) && value),
        typed: mine,
        /** Typed on this very line: its own history says what stood there. */
        typedHere: mine.filter((fieldId) => !before.has(fieldId)),
        saysNow,
      },
    ];
  });
  const another = await saysAnother(
    client,
    { line: lineEntity, ...scope },
    kept.flatMap(({ old: lineId, typedHere, saysNow }) =>
      typedHere.map((fieldId) => ({
        lineId,
        claimed: at.get(lineId)!,
        fieldId,
        now: saysNow(fieldId),
      })),
    ),
  );
  for (const { old: lineId, says, replaces } of kept) {
    if (another.has(lineId)) continue;
    const { record, bills } = replaces;
    const entity = storage.entity(record.entityId);
    const fieldIds = [
      ...(typeof bills === 'string' ? [] : bills),
      ...(says ? [] : describedFields(view, storage.target, entity)),
    ];
    if (
      bills === 'another' ||
      (fieldIds.length &&
        (await fieldsMoved(
          client,
          { entity, ...scope },
          {
            recordId: record.recordId,
            claimed: claims
              .get(lineId)
              ?.find(({ recordId }) => recordId === record.recordId)?.revision,
            current: record.revision,
            fieldIds,
          },
        )))
    )
      another.add(lineId);
  }
  const typed = chosen.lines.map((line) => {
    const found = kept.find((one) => one.line === line.lineId);
    return !found || another.has(found.old)
      ? []
      : found.typed.map((fieldId) => ({
          fieldId,
          value: rows.get(found.old)!.cells[fieldId] || null,
        }));
  });
  // Every line of one supply writes the same fields.
  const fields = [
    ...new Set([
      ...(chosen.lines[0]?.cells ?? []).map((cell) => cell.fieldId),
      ...typed.flat().map((cell) => cell.fieldId),
    ]),
  ];
  const lines = chosen.lines.map((line, k) => ({
    ...line,
    ...(fields.length && {
      cells: fields.map((fieldId) => {
        const own = typed[k]!.find((cell) => cell.fieldId === fieldId);
        return (
          own ??
          line.cells?.find((cell) => cell.fieldId === fieldId) ?? {
            fieldId,
            value: null,
          }
        );
      }),
    }),
  }));
  const carried = new Set(
    chosen.lines.flatMap((line, k) =>
      typed[k]!.length && line.replaces ? [line.replaces.lineId] : [],
    ),
  );
  // Words that the new line says all the same are not lost.
  const lost = (lineId: string, now?: SuppliedLine) =>
    typedOn(lineId).flatMap((fieldId) => {
      const text = rows.get(lineId)?.cells[fieldId]?.trim();
      const says = now?.cells?.find((cell) => cell.fieldId === fieldId)?.value;
      return text && text !== says ? [text] : [];
    });
  const drafted = new Map(
    chosen.lines.flatMap((line) =>
      line.replaces ? [[line.replaces.lineId, line] as const] : [],
    ),
  );
  const dropped = {
    anew: [...drafted].flatMap(([lineId, line]) =>
      carried.has(lineId) ? [] : lost(lineId, line),
    ),
    gone: old
      .filter((lineId) => !drafted.has(lineId))
      .flatMap((lineId) => lost(lineId)),
    codes: chosen.dropped,
  };
  const said = new Map(
    kept
      .filter(({ old: lineId }) => !another.has(lineId))
      .map(({ line, typed: mine, saysNow }) => [
        line,
        Object.fromEntries(
          mine.map((fieldId) => [fieldId, saidDigest(saysNow(fieldId))]),
        ),
      ]),
  );
  return { lines, dropped, said, locked };
}

export async function writeSuppliedDraft(
  client: PoolClient,
  asked: SuppliedDraft,
): Promise<{
  readonly documentId: string | null;
  readonly created: boolean;
  readonly lines: readonly {
    readonly lineId: string;
    readonly revision: number;
  }[];
  /** INVOICE-WORDS-1: typed words that could not be kept (`droppedWordsNotes`). */
  readonly wordsDropped: DroppedWords;
  /** For `recordSuppliedLines`. */
  readonly said: SaidByButton;
}> {
  const storage = new Storage(asked.storage);
  const binding = asked.issue.item;
  const item = storage.item(binding);
  if (!item.lines || !binding.lines || binding.scale < 2)
    return refused('openItem.supplyUnbound');
  const lines = item.lines;
  const kept = await keepTypedWords(client, asked, storage);
  const withdrawing = new Set(asked.withdraw);
  const withdrawn = kept.locked.filter((row) => withdrawing.has(row.line_id));
  const supply: SuppliedDraft = { ...asked, lines: kept.lines };
  const lineEntity = storage.entity(binding.lines.entityId);
  // Every classification is checked before anything is written.
  const cells = supply.lines.map((line) =>
    suppliedLineCells(supply.issue, line),
  );
  const copied = supply.lines.map((line) => line.cells ?? []);
  const copiedIds = (copied[0] ?? []).map(({ fieldId }) => fieldId);
  if (
    copied.some(
      (row) =>
        row.length !== copiedIds.length ||
        row.some(
          ({ fieldId }, k) =>
            fieldId !== copiedIds[k] ||
            fieldId === binding.lines!.amountFieldId ||
            (cells[0] ?? []).some((cell) => cell.fieldId === fieldId),
        ),
    )
  )
    return refused('openItem.supplyUnbound');
  const cellColumns = [
    ...(cells[0] ?? []).map(({ fieldId }) => fieldId),
    ...copiedIds,
  ].map((fieldId) => storage.column(lineEntity, fieldId));
  const scope = [supply.tenantId, supply.environmentId];
  const currencyColumn = item.column(binding.currencyFieldId);
  const stateColumn = item.column(binding.stateFieldId);
  const dateField = binding.posting?.documentDateFieldId;
  const extra: readonly (readonly [string, string | null])[] = [
    ...(supply.name
      ? [[item.column(supply.name.fieldId), supply.name.value] as const]
      : []),
    ...(supply.documentDate !== undefined && dateField
      ? [[item.column(dateField), supply.documentDate] as const]
      : []),
    ...(supply.header ?? []).map(
      ({ key, value }) => [storage.cell(item.entity, key), value] as const,
    ),
  ];
  return withModuleRuntimeRole(client, async () => {
    if (!supply.lines.length) {
      // Only withdrawn lines: no draft is created or locked.
      await withdrawLines(client, lines, scope, withdrawn);
      return {
        documentId: null,
        created: false,
        lines: [],
        wordsDropped: kept.dropped,
        said: kept.said,
      };
    }
    await requireLiveNames(client, supply);
    let documentId = supply.documentId;
    const created = documentId === undefined;
    if (documentId === undefined) {
      documentId = randomUUID();
      // PARTS-1: a draft bill in a currency the company does not have is refused
      // by name, and never made without a word of it.
      const made = absentColumns(
        supply.storage,
        supply.catalog,
        item.entity.entityId,
      ).cells<string | null>([
        [item.counterparty, supply.counterpartyId],
        [currencyColumn, supply.currency],
        [stateColumn, binding.states.draft],
        ...extra,
      ]);
      const sql = cellsSql(made, 4);
      await client.query(
        `INSERT INTO ${item.table}
           (tenant_id,environment_id,${item.company},record_id,revision,archived_at${sql.columns})
         VALUES ($1,$2,$3,$4,1,NULL${sql.values})`,
        [
          ...scope,
          supply.company,
          documentId,
          ...made.map(([, value]) => value),
        ],
      );
      await recordCreations(client, item.entity, supply.company, [documentId]);
    } else {
      const held = await client.query<Row>(
        `SELECT * FROM ${item.table}
          WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND legal_entity_id=$4 FOR SHARE`,
        [...scope, documentId, supply.company],
      );
      const row = held.rows[0];
      if (
        !row ||
        row.archived_at !== null ||
        row[unquote(stateColumn)] !== binding.states.draft ||
        String(row[unquote(item.company)]) !== supply.company ||
        String(row[unquote(item.counterparty)]) !== supply.counterpartyId ||
        row[unquote(currencyColumn)] !== supply.currency
      )
        return refused('openItem.supplyTargetChanged');
    }
    await withdrawLines(client, lines, scope, withdrawn);
    const factor = 10n ** BigInt(binding.scale - 2);
    const lineAbsent = absentColumns(
      supply.storage,
      supply.catalog,
      lineEntity.entityId,
    );
    for (const [index, line] of supply.lines.entries()) {
      const given = [...cells[index]!, ...copied[index]!];
      const made = lineAbsent.cells<string | null>([
        [lines.parent, documentId],
        [lines.amount, decimal(BigInt(line.cents) * factor, binding.scale)],
        ...cellColumns.map((column, at) => [column, given[at]!.value] as const),
      ]);
      const sql = cellsSql(made, 4);
      await client.query(
        `INSERT INTO ${lines.table}
           (tenant_id,environment_id,${quote(lineEntity.legalEntity!.column)},record_id,revision,archived_at${sql.columns})
         VALUES ($1,$2,$3,$4,1,NULL${sql.values})`,
        [
          ...scope,
          supply.company,
          line.lineId,
          ...made.map(([, value]) => value),
        ],
      );
    }
    await recordCreations(
      client,
      lineEntity,
      supply.company,
      supply.lines.map((line) => line.lineId),
    );
    return {
      documentId,
      created,
      lines: supply.lines.map((line) => ({ lineId: line.lineId, revision: 1 })),
      wordsDropped: kept.dropped,
      said: kept.said,
    };
  });
}

/**
 * MERGE-RECORDS-1, review round 1: a supplied draft names a customer, and
 * its lines may name records, that nobody typed now. Each is held live to the
 * commit, so a merge or an archive of it and this draft never both commit.
 */
async function requireLiveNames(client: PoolClient, supply: SuppliedDraft) {
  const { item } = supply.issue;
  const named = new Map<string, Set<string>>();
  const name = (relationId: string, recordId: string | null) => {
    const target = supply.storage.relations.find(
      (r) => r.relationId === relationId,
    )?.targetEntityId;
    if (target && recordId)
      named.set(target, (named.get(target) ?? new Set()).add(recordId));
  };
  name(item.counterpartyRelationId, supply.counterpartyId);
  for (const { cells } of supply.lines)
    for (const { fieldId, value } of cells ?? []) name(fieldId, value);
  for (const [entityId, ids] of [...named].sort(([a], [b]) =>
    a < b ? -1 : 1,
  )) {
    const entity = supply.storage.entities.find((e) => e.entityId === entityId);
    if (!entity) return refused('openItem.supplyUnbound');
    const id = quote(entity.recordIdentity.column);
    const { rowCount } = await client.query(
      `SELECT ${id} FROM north_star_module.${quote(entity.physicalTableName)}
        WHERE tenant_id=$1 AND environment_id=$2 AND ${id}=ANY($3::uuid[])
          ${entity.legalEntity ? `AND ${quote(entity.legalEntity.column)}=$4` : ''}
          AND ${quote(entity.archive.archivedAtColumn)} IS NULL
        ORDER BY ${id} FOR SHARE`,
      [
        supply.tenantId,
        supply.environmentId,
        [...ids],
        ...(entity.legalEntity ? [supply.company] : []),
      ],
    );
    if (rowCount !== ids.size)
      return refused(
        'This names a customer or another record that was archived or merged into another one, so nothing was drafted. Open that record: restore it, or bill the one that stayed.',
      );
  }
}

/** Withdrawn supplied lines are archived (kept, never deleted). */
async function withdrawLines(
  client: PoolClient,
  lines: NonNullable<ItemStorage['lines']>,
  scope: readonly string[],
  withdraw: readonly SuppliedPlace[],
) {
  if (!withdraw.length) return;
  const changed = await client.query(
    `UPDATE ${lines.table} l SET archived_at=clock_timestamp(), revision=l.revision+1
       FROM jsonb_to_recordset($3::jsonb) k(line_id uuid, item_id uuid, legal_entity_id uuid)
      WHERE l.tenant_id=$1 AND l.environment_id=$2 AND l.archived_at IS NULL
        AND (l.record_id,l.${lines.parent},l.legal_entity_id)=(k.line_id,k.item_id,k.legal_entity_id)`,
    [...scope, placesOf(withdraw)],
  );
  if (changed.rowCount !== withdraw.length)
    return refused('openItem.supplyTargetChanged');
}

export async function recordSuppliedLines(
  client: PoolClient,
  supply: {
    readonly supplier: string;
    readonly operationId: string;
    readonly requestKey: string;
    readonly rows: readonly {
      readonly legalEntityId: string;
      readonly itemId: string;
      readonly lineId: string;
      readonly lineRevision: number;
      /** Last earned company business day, or the exclusive instant ending the service period. */
      readonly earnedThrough?: string;
      readonly earnedPeriodEnd?: string;
      readonly counterpartyId: string;
      readonly currency: string;
      readonly supplyKey: string;
      readonly sources: readonly {
        readonly entityId: string;
        readonly recordId: string;
        readonly revision?: number;
        /** HOURS-TO-BILL-1: the clocked entries billed, as they were read. */
        readonly entries?: Readonly<Record<string, object>>;
      }[];
      readonly useFences: readonly {
        readonly binding: string;
        readonly queryId: string;
        readonly entityId: string;
        readonly recordId: string;
        readonly cursor: string;
      }[];
      /** X5-DOCGEN slice 2 (0159): consumed among draft and issued rows. */
      readonly consumeOnce?: boolean;
      /** BILL-TAKEN-1 (supplied_quantity_claims): the stock quantity this line bills, once. */
      readonly claim?: {
        readonly quantityLineId: string;
        readonly originLineId: string;
        readonly quantity: string;
        readonly amountMinor: string;
      };
      /** EVERY-LINKED-1: the share of one source line this line bills. */
      readonly share?: {
        readonly shareLineId: string;
        readonly shareFrom: string;
        readonly sharePercent: string;
        readonly shareAgreedMinor: string;
        readonly shareMinor: string;
        readonly shareDepositAgreedMinor?: string;
        readonly shareDepositMinor?: string;
      };
      readonly headerFence?: readonly SuppliedHeaderCell[];
      readonly hold?: SuppliedHold;
      readonly declarationDigest?: string;
    }[];
    readonly withdrawn: readonly string[];
    /** INVOICE-WORDS-1: as `writeSuppliedDraft` answered. */
    readonly said: SaidByButton;
  },
): Promise<void> {
  await client.query(
    'SELECT platform.open_item_supply_lines($1,$2,$3,$4::jsonb,$5::uuid[])',
    [
      supply.supplier,
      supply.operationId,
      supply.requestKey,
      JSON.stringify(
        supply.rows.map(({ claim, share, ...row }) => {
          const said = supply.said.get(row.lineId);
          const [first, ...rest] = row.sources;
          return {
            ...row,
            ...(said && { sources: [{ ...first!, said }, ...rest] }),
            ...claim,
            ...share,
          };
        }),
      ),
      [...supply.withdrawn],
    ],
  );
}

/** INVOICE-WORDS-1: what tells corrected words from a changed claim: the
 * serving release, and the revision each line was supplied at. */
export interface SuppliedClaims {
  readonly view: Pick<Execution['view'], 'projections'>;
  readonly at: ReadonlyMap<string, number>;
  /** Only rows this transaction just inserted, before recording its claims. */
  readonly written?: readonly SuppliedPlace[];
}
/** The claims of stored supplied rows, as the core's readers return them. */
export const suppliedClaims = (
  view: SuppliedClaims['view'],
  rows: readonly {
    readonly line_id: string;
    readonly line_revision: string;
  }[],
): SuppliedClaims => ({
  view,
  at: new Map(rows.map((row) => [row.line_id, Number(row.line_revision)])),
});

/** The supplied lines' items, revisions and archive state as the item tables
 * hold them now (a supplier's view of hand edits to its drafts). By `claims`,
 * a line on which only words changed still has the revision it was supplied
 * at, so no supplier takes corrected words for a changed line. */
export async function suppliedLineStates(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  issue: OpenItemIssueBinding,
  scope: { readonly tenantId: string; readonly environmentId: string },
  lineIds: readonly string[],
  claims: SuppliedClaims,
): Promise<
  ReadonlyMap<
    string,
    {
      /** The line's revision, or the claim's when only words changed since. */
      readonly revision: number;
      /** The stored line role and tax code (null when blank or undeclared):
       * a supplier compares them with what it would supply now. */
      readonly roleId: string | null;
      readonly taxCode: string | null;
      readonly taxKind: string | null;
      readonly taxReason: string | null;
      readonly archived: boolean;
      readonly documentArchived: boolean;
      readonly documentDraft: boolean;
      readonly counterpartyId: string;
      readonly currency: string;
      readonly company: string;
    }
  >
> {
  if (!lineIds.length) return new Map();
  const item = issue.item;
  const storageOf = new Storage(storage);
  const target = storageOf.item(item);
  if (!target.lines || !item.lines) return refused('openItem.supplyUnbound');
  const lineEntity = storageOf.entity(item.lines.entityId);
  const lineText = (fieldId: string | undefined) =>
    fieldId === undefined
      ? 'NULL'
      : `l.${storageOf.column(lineEntity, fieldId)}::text`;
  const origins = await suppliedOrigins(client, lineIds, false);
  const places: readonly SuppliedPlace[] = [
    ...origins,
    ...(claims.written ?? []),
  ];
  if (!places.length) return new Map();
  const result = await withModuleRuntimeRole(client, () =>
    client.query<{
      record_id: string;
      revision: string;
      role: string | null;
      tax_code: string | null;
      tax_kind: string | null;
      tax_reason: string | null;
      archived: boolean;
      document_archived: boolean;
      ambiguous: boolean;
      state: string | null;
      party: string | null;
      currency: string | null;
      company: string;
    }>(
      `SELECT l.record_id::text, l.revision::text, l.archived_at IS NOT NULL AS archived,
              ${lineText(item.posting?.counterRole.lineRoleFieldId)} AS role,
              ${lineText(issue.tax?.lineTaxCodeFieldId)} AS tax_code,
              ${lineText(issue.tax?.rules?.lineKindFieldId)} AS tax_kind,
              ${lineText(issue.tax?.rules?.lineReasonFieldId)} AS tax_reason,
              (${anotherLineType(storageOf, claims.view, item.entityId)}) AS ambiguous,
              h.archived_at IS NOT NULL AS document_archived,
              h.${target.column(item.stateFieldId)}::text AS state,
              h.${target.counterparty}::text AS party,
              h.${target.column(item.currencyFieldId)}::text AS currency,
              h.${target.company}::text AS company
         FROM ${target.lines!.table} l
         ${suppliedAt(target.lines!.parent)}
         JOIN ${target.table} h ON (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=(l.tenant_id,l.environment_id,l.legal_entity_id,l.${target.lines!.parent})
        WHERE l.tenant_id=$1 AND l.environment_id=$2`,
      [scope.tenantId, scope.environmentId, placesOf(places)],
    ),
  );
  if (result.rows.some((row) => row.ambiguous))
    return refused('openItem.supplyTargetChanged');
  const edits = await editsSinceClaim(
    client,
    { view: claims.view, line: lineEntity, ...scope },
    result.rows.flatMap((row) => {
      const claimed = claims.at.get(row.record_id);
      return claimed === undefined
        ? []
        : [
            {
              lineId: row.record_id,
              company: row.company,
              claimed,
              current: Number(row.revision),
            },
          ];
    }),
  );
  return new Map(
    result.rows.map((row) => [
      row.record_id,
      {
        revision: edits.get(row.record_id)?.wordsOnly
          ? claims.at.get(row.record_id)!
          : Number(row.revision),
        roleId: row.role === '' ? null : row.role,
        taxCode: row.tax_code === '' ? null : row.tax_code,
        taxKind: row.tax_kind === '' ? null : row.tax_kind,
        taxReason: row.tax_reason?.trim() ? row.tax_reason : null,
        archived: row.archived,
        documentArchived: row.document_archived,
        documentDraft: row.state === item.states.draft,
        counterpartyId: row.party ?? '',
        currency: row.currency ?? '',
        company: row.company,
      },
    ]),
  );
}

/** BILL-AT-CAP-1: these items as they are stored now, with every line on
 * them. A supplier never changes a header it wrote, so a later revision is a
 * person's. `lock` holds the headers still for the write that follows. */
export async function draftDocumentStates(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  issue: OpenItemIssueBinding,
  scope: {
    readonly tenantId: string;
    readonly environmentId: string;
    readonly company: string;
  },
  documentIds: readonly string[],
  lock: boolean,
): Promise<
  ReadonlyMap<
    string,
    {
      readonly revision: number;
      readonly archived: boolean;
      readonly draft: boolean;
      readonly lines: readonly {
        readonly lineId: string;
        readonly revision: number;
        readonly archived: boolean;
      }[];
    }
  >
> {
  if (!documentIds.length) return new Map();
  const target = new Storage(storage).item(issue.item);
  if (!target.lines) return refused('openItem.supplyUnbound');
  const lines = target.lines;
  const at = [
    scope.tenantId,
    scope.environmentId,
    [...documentIds],
    scope.company,
  ];
  return withModuleRuntimeRole(client, async () => {
    const headers = await client.query<{
      id: string;
      revision: string;
      archived: boolean;
      state: string | null;
    }>(
      `SELECT h.record_id::text AS id, h.revision::text, h.archived_at IS NOT NULL AS archived,
              h.${target.column(issue.item.stateFieldId)}::text AS state
         FROM ${target.table} h
        WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.record_id = ANY($3::uuid[]) AND h.${target.company}=$4
        ORDER BY h.record_id${lock ? ' FOR SHARE' : ''}`,
      at,
    );
    const rows = await client.query<{
      item: string;
      id: string;
      revision: string;
      archived: boolean;
    }>(
      `SELECT l.${lines.parent}::text AS item, l.record_id::text AS id, l.revision::text, l.archived_at IS NOT NULL AS archived
         FROM ${lines.table} l
        WHERE l.tenant_id=$1 AND l.environment_id=$2 AND l.${lines.parent} = ANY($3::uuid[]) AND l.legal_entity_id=$4`,
      at,
    );
    return new Map(
      headers.rows.map((header) => [
        header.id,
        {
          revision: Number(header.revision),
          archived: header.archived,
          draft: header.state === issue.item.states.draft,
          lines: rows.rows
            .filter((line) => line.item === header.id)
            .map((line) => ({
              lineId: line.id,
              revision: Number(line.revision),
              archived: line.archived,
            })),
        },
      ]),
    );
  });
}

const factory = (kind: Kind): PostgresCapabilityOperationExecutorFactory =>
  Object.freeze({
    capabilityId: CAPABILITY[kind],
    singleUseConfirmation: true,
    verificationRefusal: {
      code: 'SEMANTIC_OPERATION_INPUT_INVALID',
      reason: INVALID,
    },
    create(context: PostgresCapabilityOperationExecutorContext) {
      const storage = context.projection(PROJECTION_FAMILY_IDS.storageTarget)
        .payload as StorageTargetPayloadV1;
      if (storage.kind !== 'storageTargetPayload')
        throw new Error('open-item core expected the active storage target');
      return new OpenItemCapabilityExecutor(context, storage, kind);
    },
  });

/** The open-item core's capabilities, each a general engine (rule 19). */
export const OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES: readonly PostgresCapabilityOperationExecutorFactory[] =
  Object.freeze([
    factory('issue'),
    factory('apply'),
    factory('void'),
    factory('unapply'),
    factory('carryIn'),
  ]);
