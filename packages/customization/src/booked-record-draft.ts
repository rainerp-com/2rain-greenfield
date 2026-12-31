import { preparedBillsHosts } from './apply/declare-prepared-bills.js';
import { isDeepStrictEqual } from 'node:util';
import { COMPANY_ACCESS_INDEX } from '@north-star/canonical-model';
import {
  hasBillingPriceReached,
  type AuthoredBillingPlan,
  MOST_BLOCK_HOURS,
} from '../../canonical-model/src/billing.js';

import { applyCustomizationPatches } from './apply.js';
import { recordTypeEntityId, slug } from './apply/shared.js';
import { bindingWords, type BindRatePlan } from './billing-binding.js';
import { serviceEndSentences } from './service-ends.js';
import {
  draftRatePlanBinding,
  ratePlanBindingTargets,
  type BindingChoice,
} from './billing-binding-draft.js';
import {
  bookableResourceTargets,
  bookingOwnerTargets,
  DEFAULT_CORRECTION_AGE_DAYS,
  draftBookableResource,
  draftBookingSlot,
} from './booking-slot.js';
import { chargeStagesSentence, lineStagesSentence } from './charge-stages.js';
import { slotStockTargets } from './booking-slot-stock.js';
import { draftBookingStates } from './booking-states.js';
import {
  contractChoice,
  contractConsentId,
  contractConsentRevision,
  contractMembers,
  contractSentences,
  type ContractChoice,
} from './contract-draft.js';
import { stateFieldOf } from './guard-move.js';
import { editableStageLabels } from './signed-terms.js';
import { draftMoveApproval } from './move-approval-draft.js';
import { NAMED_APPROVER_WAITS } from './render.js';
import { CONSENT_REVISION_UNREAD } from './signature-consent.js';
import {
  slotExchangeMember,
  slotExchangeSentence,
} from './booking-slot-exchange.js';
import {
  slotCorrectionsMember,
  slotCorrectionsSentence,
} from './booking-slot-corrections.js';
import { slotDatesMember, slotDatesSentence } from './booking-slot-dates.js';
import { allowsExchange } from './stocked-booking-draft.js';
import { openDocument } from './linked-document-draft.js';
import {
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  type CustomizationPatch,
} from './patch.js';
import { catalogDefinition } from './document-generation-draft.js';
import { EARLY_START_EFFECTS, type EarlyStart } from './early-start-words.js';
import {
  slotStockMembers,
  stockLinkMembers,
  type StockLinkNames,
} from './stocked-booking-draft.js';
import {
  calendarMonthWords,
  closingDayWords,
  monthCountWords,
  EACH_PERIOD_WORDS,
  PRICE_LENGTH_WORDS,
  PERCENTAGES_REMADE_WORDS,
  PERCENTAGES_WORDS,
  FIRST_TIME_BILL_WORDS,
  HOUR_BLOCK_WORDS,
  PRICE_REACHED_WORDS,
  PRICING_WINDOW_WORDS,
} from './pricing-window-words.js';
import {
  pricedByKey,
  pricedBySentences,
  type PricedByChoice,
} from './priced-by-words.js';
import { oncePerRelease } from './release-authored.js';
import { rhythmSentences } from './rhythm-words.js';
import { withUnusedTimeCredit } from './unused-time-draft.js';

/**
 * RENTAL-FORMS-1: two choices a signed-in owner makes by clicking, each
 * turned into one ordinary change set of members Customize and the AI drafter
 * already have. No member kind, no permission and no price is added here.
 *
 * - `draftBookedRecord`: a record type with a customer, a currency and an
 *   agreed start and end, that books one named record of another type
 *   (existing or new) with Hand over and Return. BOOKED-STAGES-1: it may also
 *   move stock, carry stages with an approval, name up to three amounts, and
 *   print a contract the customer signs before the Contract action;
 *   a design without those is the same change, byte for byte, as before.
 * - `draftPriceRule`: one rate plan with one price (for a unit of time, or
 *   once), or with several time prices (RATE-CARD-1), and its named binding on a record type the owner built, drafting
 *   onto an invoice type (existing or new). Several rules may bill one record
 *   type; the refusals are the binding's own.
 *
 * `matchesBookedRecord` and `matchesPriceRule` rebuild a saved change from
 * those choices and compare it whole, as `matchesLinkedDocument` does: the
 * staff worker admits only a change that the same choices rebuild. What the
 * author may read is not known there: Save checks that, for the forms.
 */
type Json = Record<string, unknown>;

export interface BookedRecordChoice {
  readonly label: string;
  readonly customer: { readonly target: string; readonly label: string };
  /** What is booked: a listed record type, or a new one by its name. */
  readonly booked: { readonly target: string } | { readonly newLabel: string };
  /** BOOKED-STAGES-1: Hand over and Return also move stock. The names of the
   * three links the new booked record type gets. */
  readonly stock?: StockLinkNames;
  /** Quote, approval, contract and close; booking only at `Contracted`. */
  readonly stages?: true;
  /** Who decides Approve, as the approval form of Customize asks it. Absent:
   * anyone who may approve, but never the person who asks. */
  readonly approval?: BookedApproval;
  /** Names of amounts of money, in the record's own currency. */
  readonly amounts?: readonly string[];
  /** The document the customer signs; it needs the stages, and the action that
   * waits is always this design's own Contract. */
  readonly contract?: ContractChoice;
  /** UNIT-EXCHANGE-1: the booked one can be exchanged for another. */
  readonly exchange?: true;
  /** HIRE-CORRECT-1: the dates of a booking can be changed on its page, and
   * the record's own two dates with them. */
  readonly dates?: true;
  /** HIRE-CORRECT-1: what was recorded of a hand-over or return can be put
   * right on its page. */
  readonly corrections?: true;
}

export interface BookedApproval {
  /** The staff role that approves; absent: anyone who may. */
  readonly roleKey?: string;
  readonly requesterMayDecide?: true;
}

export const MAX_BOOKED_AMOUNTS = 3;

/** The stages a booked record can be given. Each action has its own name, so
 * the three ways to cancel do too. */
export const BOOKED_STAGES = Object.freeze({
  initial: 'Quote',
  approve: 'Approve',
  /** The action that makes the agreement, and the one stage that books. */
  contract: 'Contract',
  booking: 'Contracted',
  /** The way back of a contracted record whose dates or terms change. */
  change: 'Change the contract',
  states: [
    { label: 'Quote' },
    { label: 'Approved', role: 'inProgress', locked: true },
    { label: 'Contracted', role: 'inProgress', locked: true },
    { label: 'Closed', role: 'success', locked: true },
    { label: 'Cancelled', role: 'blocked', locked: true },
  ],
  transitions: [
    { label: 'Approve', from: 'Quote', to: 'Approved' },
    { label: 'Revise', from: 'Approved', to: 'Quote' },
    { label: 'Contract', from: 'Approved', to: 'Contracted' },
    // Refused while the unit is held, confirmed or out (the booking limit).
    { label: 'Change the contract', from: 'Contracted', to: 'Quote' },
    { label: 'Close', from: 'Contracted', to: 'Closed' },
    { label: 'Cancel quote', from: 'Quote', to: 'Cancelled', cancels: true },
    {
      label: 'Cancel approved',
      from: 'Approved',
      to: 'Cancelled',
      cancels: true,
    },
    {
      label: 'Cancel contract',
      from: 'Contracted',
      to: 'Cancelled',
      cancels: true,
    },
  ],
} as const);

export const PRICE_UNITS = [
  'hour',
  'hourBlock',
  'day',
  'week',
  'fourWeek',
  'month',
  'atStart',
  'atEnd',
  'eachMonth',
  'each28Days',
  'eachQuarter',
] as const;
export type PriceUnit = (typeof PRICE_UNITS)[number];
export const isPriceUnit = (value: unknown): value is PriceUnit =>
  PRICE_UNITS.some((unit) => unit === value);

/** RATE-CARD-1: the time prices one rule can hold together, shortest first. */
export const TIME_PRICE_UNITS = [
  'hour',
  'hourBlock',
  'day',
  'week',
  'fourWeek',
  'month',
] as const;
export type TimePriceUnit = (typeof TIME_PRICE_UNITS)[number];

/** What one price buys, in the words every screen shows beside an amount. */
export const PRICE_UNIT_WORDS: Record<PriceUnit, string> = {
  hour: 'per hour',
  hourBlock: 'per block of hours',
  day: 'per day',
  week: 'per week',
  fourWeek: 'per 4 weeks (28 days)',
  month: 'per month',
  atStart: 'once, at the start',
  atEnd: 'once, at the end',
  eachMonth: 'a fixed amount every month',
  each28Days: 'a fixed amount every 28 days',
  eachQuarter: 'a fixed amount every 3 months',
};

/** TIME-PRICE-1: the same, with how many hours a block has. */
export const priceUnitWords = (unit: PriceUnit, blockHours?: number): string =>
  unit === 'hourBlock' && blockHours !== undefined
    ? `per ${String(blockHours)} hours`
    : PRICE_UNIT_WORDS[unit];

/** REPEAT-BILL-1: a fixed amount that repeats is usually billed when each of
 * its periods has ended. */
const REPEATS = {
  eachMonth: 'month',
  each28Days: 'days28',
  eachQuarter: 'quarter',
} as const satisfies Partial<Record<PriceUnit, PriceSchedule>>;
const repeats = (unit: PriceUnit): unit is keyof typeof REPEATS =>
  Object.hasOwn(REPEATS, unit);
export const REPEATING_PRICE_WORDS =
  'A fixed amount that repeats counts from the start and is billed when its period has ended: the amount for January is billed on 1 February. One that starts on the 31st ends on the last day of a shorter month. A period that has started is charged whole, also when the agreement is stopped on its second day. The amount is the same whatever the quantity; “per month” is for each unit.';

export const PRICE_SCHEDULES = [
  'end',
  'days28Reached',
  'days7',
  'days28',
  'month',
  'calendarMonth',
  'quarter',
  'withTime',
] as const;
export type PriceSchedule = (typeof PRICE_SCHEDULES)[number];
export const isPriceSchedule = (value: unknown): value is PriceSchedule =>
  PRICE_SCHEDULES.some((schedule) => schedule === value);
export const PRICE_SCHEDULE_WORDS: Record<PriceSchedule, string> = {
  end: 'Once, when it has ended',
  days28Reached:
    'At least every 28 days, and as soon as the 28-day price is reached',
  days7: 'Every 7 days from the start',
  days28: 'Every 28 days from the start',
  month: 'Every month from the start',
  calendarMonth: 'Every calendar month, on its first day',
  quarter: 'Every 3 months from the start',
  withTime: 'With the first bill of the time it belongs to',
};
const SCHEDULES = {
  end: { kind: 'onServiceEnd' },
  days28Reached: { kind: 'fixedDays', days: 28, orWhen: 'priceReached' },
  days7: { kind: 'fixedDays', days: 7 },
  days28: { kind: 'fixedDays', days: 28 },
  month: { kind: 'anniversary', months: 1 },
  // FORM-GAPS-1: cut at midnight, in the rule's own time zone.
  calendarMonth: { kind: 'calendarMonth', boundaryMinutes: 0 },
  quarter: { kind: 'anniversary', months: 3 },
  withTime: { kind: 'onServiceEnd', orWith: 'firstTimeBill' },
} as const satisfies Record<PriceSchedule, object>;

export const EARLY_RETURNS = ['actualEnd', 'agreedEnd'] as const;
export type EarlyReturn = (typeof EARLY_RETURNS)[number];
export const isEarlyReturn = (value: unknown): value is EarlyReturn =>
  EARLY_RETURNS.some((early) => early === value);
export const EARLY_RETURN_WORDS: Record<EarlyReturn, string> = {
  actualEnd: 'Charge only until it is returned',
  agreedEnd: 'Charge until the agreed end',
};

export const PRICE_CURRENCIES = ['CAD', 'USD', 'EUR'] as const;
export type PriceCurrency = (typeof PRICE_CURRENCIES)[number];
export const isPriceCurrency = (value: unknown): value is PriceCurrency =>
  PRICE_CURRENCIES.some((currency) => currency === value);

export interface PriceRuleChoice {
  /** The record type it bills, by its ID. */
  readonly record: string;
  /** The rule's name: its rate plan, its binding and its price action. */
  readonly name: string;
  readonly unit: PriceUnit;
  /** RATE-CARD-1: more time prices beside `unit`, itself a time price. The
   * billing engine charges the cheapest combination of all of them. */
  readonly also?: readonly TimePriceUnit[];
  /** TIME-PRICE-1: how many hours the price per block of hours buys; with that
   * price, and only with it. */
  readonly blockHours?: number;
  /** RATE-START-1: price each month (without a month price, each 4 weeks) from
   * the agreed start on its own, not the whole time as one stretch. Read only
   * for several time prices. */
  readonly eachPeriod?: boolean;
  /** FEE-28-1: names of percentages charged on the time this rule charges, on
   * the same invoice. Only with `days28Reached`. */
  readonly percentages?: readonly string[];
  readonly schedule: PriceSchedule;
  readonly currency: PriceCurrency;
  readonly customer: string;
  readonly currencyField: string;
  readonly start: string;
  readonly end: string;
  readonly zone: string;
  /** A tracked booking role whose hand-over to return is billed; absent
   * bills the agreed start to end. */
  readonly slot?: string;
  /** With a slot: what an early return bills, to the return or to the agreed
   * end. The binding's own two choices. */
  readonly early?: EarlyReturn;
  /** EARLY-OUT-1, with a slot: what a hand-over before the agreed start
   * charges from. Absent is `ask`, what every rule did before the choice. */
  readonly earlyStart?: EarlyStart;
  /** PRICE-KIND-1: what its prices may differ by, one of the offers. Absent:
   * one set of prices for everything, what every rule had before. */
  readonly pricedBy?: PricedByChoice;
  /** With it: a price a set leaves out comes from the list. */
  readonly fillGaps?: true;
  /** TIME-PRICE-1, for an amount that repeats and is billed by the agreed time:
   * what ends it. Absent: the agreed end. */
  readonly serviceEnds?: BindRatePlan['serviceEnds'];
  /** RHYTHM-CUSTOMER-1: with `calendarMonth`, the last day billed in each month;
   * absent, the last day of every month. */
  readonly closingDay?: number;
  /** RHYTHM-CUSTOMER-1: how often it is billed follows the record, then its
   * customer, then this rule; `ahead`: each may also ask to be billed ahead. */
  readonly rhythm?: { readonly ahead?: true | undefined };
  /** REPEAT-BILL-1: its drafts are prepared when they are due. Every rule of the
   * record type shares this, so it is added once. */
  readonly prepared?: true;
  readonly invoice:
    | { readonly target: string; readonly roleId?: string }
    | { readonly newLabel: string; readonly prefix: string };
}

/** What the price rule form offers for one record type. */
export interface PriceRuleTarget {
  readonly record: string;
  readonly label: string;
  readonly customers: readonly BindingChoice[];
  readonly currencies: readonly BindingChoice[];
  readonly dateTimes: readonly BindingChoice[];
  readonly slots: readonly BindingChoice[];
  /** PRICE-KIND-1: what the prices of a rule on it may differ by. */
  readonly pricedBy?: readonly BindingChoice[];
  /** TIME-PRICE-1: what may end an amount that repeats. */
  readonly endDays?: readonly BindingChoice[];
  readonly handsOver?: true;
  /** SEVERAL-UNITS-1: the record whose lines it bills, by its label. */
  readonly within?: string;
  /** The rules it already carries, by rate plan. */
  readonly rules: readonly string[];
  readonly invoices: readonly {
    readonly target: string;
    readonly roleId?: string;
    readonly label: string;
  }[];
}

const NAME_LIMIT = 23;
const sentence = (text: string): never => {
  throw new Error(text);
};
const named = (value: string, what: string) => {
  const label = value.trim();
  if (!label || label.length > 80 || !/[\p{L}\p{N}]/u.test(label))
    return sentence(`Give ${what} a name of at most 80 characters.`);
  return label;
};

function parsedSet(patches: readonly unknown[]): CustomizationPatch {
  // A set holds two members or more.
  const parsed = parseCustomizationPatch(
    patches.length === 1 ? patches[0] : { kind: 'changeSet', patches },
  );
  if (parsed.status !== 'parsed')
    return sentence(
      parsed.status === 'invalid' ? parsed.issues.join('; ') : parsed.message,
    );
  return parsed.patch;
}

/** The set so far, applied; a refusal is the engine's own sentence. */
function applied(authored: unknown, patches: readonly unknown[]) {
  const patch = parsedSet(patches);
  const result = applyCustomizationPatches(
    authored as Json,
    [patch],
    undefined,
    true,
  );
  if (result.status !== 'applied') return sentence(result.message);
  return { authored: result.authored as Json, patch };
}

/** The existing record types the form offers to book: the owner's own. */
export function ownBookableTypes(authored: unknown): ReadonlySet<string> {
  const entities = (authored as Json).entities as Json[];
  return new Set(
    bookableResourceTargets(authored as never)
      .map((r) => r.entityId)
      .filter(
        (id) =>
          id.includes(':entity.custom_') &&
          entities.some(
            (e) => e.entityId === id && e.companyOwnership === 'entityOwned',
          ),
      ),
  );
}

/** The record types, links and fields of the choices, applied. */
function bookedRecordBase(authored: unknown, choice: BookedRecordChoice) {
  const label = named(choice.label, 'the record type');
  const customer = named(choice.customer.label, 'the customer link');
  const namespace = String(
    ((authored as Json).package as Json | undefined)?.namespace,
  );
  const entity = recordTypeEntityId(namespace, label);
  const bookedLabel =
    'newLabel' in choice.booked
      ? named(choice.booked.newLabel, 'what is booked')
      : String(
          ((authored as Json).entities as Json[]).find(
            (e) => e.entityId === (choice.booked as { target: string }).target,
          )?.label ?? '',
        );
  const booked =
    'newLabel' in choice.booked
      ? recordTypeEntityId(namespace, bookedLabel)
      : choice.booked.target;
  if (booked === entity)
    return sentence('Give the record type and what it books different names.');
  const { stock } = choice;
  if (stock && !('newLabel' in choice.booked))
    return sentence(
      'Stock moves only with a new record type that is booked, because its links to the item and the two places are made with it. Name a new one, or leave stock out.',
    );
  // Every role that hands a unit over must move its stock (the compiler's
  // rule); this design cannot add that to a type somebody else made.
  if (
    'target' in choice.booked &&
    slotStockTargets(authored).some((t) => t.resource === booked && t.linked)
  )
    return sentence(
      `${bookedLabel} already moves stock when it is handed over, so a second record type cannot book it from this form yet.`,
    );
  const links = stock && {
    itemLink: named(stock.itemLink, 'the link to the stock item'),
    homeLink: named(stock.homeLink, 'the link to where it is kept'),
    outLink: named(stock.outLink, 'the link to where it is when it is out'),
  };
  const amounts = (choice.amounts ?? []).map((name) =>
    named(name, 'every amount'),
  );
  if (amounts.length > MAX_BOOKED_AMOUNTS)
    return sentence(
      `Name at most ${String(MAX_BOOKED_AMOUNTS)} amounts of money.`,
    );
  const field = (local: string) =>
    entity.replace(':entity.', ':field.') + '_' + local;
  const base = [
    ...('newLabel' in choice.booked
      ? [
          {
            kind: 'addRecordType',
            label: bookedLabel,
            companyOwnership: 'entityOwned',
            companyAccessIndex: COMPANY_ACCESS_INDEX,
            fields: [{ label: 'Name', type: 'text', required: true }],
          },
        ]
      : []),
    ...(links ? stockLinkMembers(booked, links) : []),
    {
      kind: 'addRecordType',
      label,
      companyOwnership: 'entityOwned',
      companyAccessIndex: COMPANY_ACCESS_INDEX,
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
        ...amounts.map((name) => ({
          label: name,
          type: 'money',
          currency: { kind: 'stored', fieldLabel: 'Currency' },
        })),
      ],
    },
    {
      kind: 'addLink',
      entity,
      label: customer,
      target: choice.customer.target,
      // The customer who pays is the one who signs.
      ...(choice.contract && { recipientScope: 'tenantShared' }),
      required: true,
    },
    ...(['Starts at', 'Ends at'] as const).map((name) => ({
      kind: 'addDateTimeField',
      schemaVersion: 'northstar.date-time-field/v1',
      target: { kind: 'tenantRecordType', recordTypeId: entity },
      fieldId: field(slug(name)),
      label: name,
      required: true,
      zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
    })),
  ];
  if (choice.contract && !choice.stages)
    return sentence(
      'A contract is signed before the Contract action, so it needs the stages. Choose them, or leave the contract out.',
    );
  if (choice.approval && !choice.stages)
    return sentence(
      'Who approves is part of the stages. Choose them, or leave who approves as it is.',
    );
  if (
    choice.approval?.roleKey !== undefined &&
    approverLabel(authored, choice.approval.roleKey) === undefined
  )
    return sentence(
      'Choose a listed staff role to approve. A role that does not have all permissions cannot approve a record type that does not exist yet: name it afterwards, with “Approval of a move”.',
    );
  const before = applied(authored, base).authored;
  return { before, entity, label, base, booked, bookedLabel, links };
}

/**
 * The staff roles that can be named to approve on this form. The compiler
 * refuses an approver who may not approve or read the record, and a role that
 * lists its permissions cannot list those of a type that does not exist yet:
 * only a role with all permissions has them. Any other is named afterwards,
 * with "Approval of a move".
 */
export function bookedApproverRoles(
  authored: unknown,
): readonly { readonly roleKey: string; readonly label: string }[] {
  return (((authored as Json).staffRoles as Json[] | undefined) ?? [])
    .filter((role) => role.applicationPermissions === 'all')
    .map((role) => ({
      roleKey: String(role.roleKey),
      label: String(role.label),
    }));
}
const approverLabel = (authored: unknown, roleKey: string) =>
  bookedApproverRoles(authored).find((role) => role.roleKey === roleKey)?.label;

const stagesOf = (entity: string) => ({
  kind: 'declareLifecycle',
  entity,
  initial: BOOKED_STAGES.initial,
  states: BOOKED_STAGES.states,
  transitions: BOOKED_STAGES.transitions,
});
/** What a contract is drafted over: the record type with its stages. */
const staged = (before: Json, entity: string) =>
  applied(before, [stagesOf(entity)]).authored;
const waiting = (contract: ContractChoice): ContractChoice => ({
  ...contract,
  action: BOOKED_STAGES.contract,
});

/** The consent whose next revision a design with a contract needs from the
 * server; null when it has no contract. */
export function bookedConsentId(
  authored: unknown,
  choice: BookedRecordChoice,
): string | null {
  if (!choice.contract) return null;
  const { before, entity } = bookedRecordBase(authored, choice);
  return contractConsentId(
    staged(before, entity),
    entity,
    waiting(choice.contract),
  );
}

/** Throws the sentence to show when the choices cannot be drafted. A contract
 * needs the server's next revision of its consent (`bookedConsentId`). */
export function draftBookedRecord(
  authored: unknown,
  choice: BookedRecordChoice,
  consentRevision?: number,
): CustomizationPatch {
  const { before, entity, label, base, booked, bookedLabel, links } =
    bookedRecordBase(authored, choice);
  const resources = bookableResourceTargets(before as never);
  const offer = resources.find((r) => r.entityId === booked);
  const resource =
    offer?.declared === undefined
      ? draftBookableResource(resources, {
          kind: 'declareBookableResource',
          bookableResource: { action: 'declare', entityId: booked },
        })
      : undefined;
  const slot = draftBookingSlot(
    resources,
    bookingOwnerTargets(before as never),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: entity,
        resourceEntityId: booked,
        role: slug(bookedLabel).slice(0, 40).replace(/_+$/u, ''),
        roleLabel: bookedLabel,
        fulfilment: 'tracked',
        maxBackdateDays: 2,
      },
    },
    resource ? [resource] : [],
  );
  // A type made bookable by an earlier change is known to the change chain,
  // not to the release alone: the draft service checks that one on Save.
  const booking = resource ? [resource, slot] : [slot];
  const moved =
    links &&
    slotStockMembers(
      applied(authored, [...base, ...booking]).authored,
      slot.slotId,
      links,
    );
  if (moved === null)
    return sentence(
      'Give the item link and the two place links three different names.',
    );
  if (choice.contract && consentRevision === undefined)
    return sentence(CONSENT_REVISION_UNREAD);
  const drafted = [
    ...base,
    ...booking,
    ...(moved ?? []),
    // After the stock link: an exchange moves what the hand-over moves.
    ...(choice.exchange ? [slotExchangeMember(slot.slotId, true)] : []),
    ...(choice.dates ? [slotDatesMember(slot.slotId, ownDates(entity))] : []),
    ...(choice.corrections ? [slotCorrectionsMember(slot.slotId, true)] : []),
    ...(choice.stages
      ? stageMembers(before, entity, label, slot, choice.approval)
      : []),
    ...(choice.contract
      ? contractMembers(
          staged(before, entity),
          entity,
          waiting(choice.contract),
          consentRevision!,
        )
      : []),
  ];
  if (!resource) return parsedSet(drafted);
  return applied(authored, drafted).patch;
}

/** The two dates every such record has. */
const ownDates = (entity: string) => {
  const at = (name: string) =>
    `${entity.replace(':entity.', ':field.')}_${slug(name)}`;
  return { start: at('Starts at'), end: at('Ends at') };
};

/**
 * The stages, the approval of Approve, and the limit that lets the booking be
 * held, confirmed or moved only once contracted, and keeps the record there
 * while it is. All three are ordinary members; the limit is drafted by the
 * same function the Customize form uses, over the stages as they will be.
 */
function stageMembers(
  before: Json,
  entity: string,
  ownerLabel: string,
  slot: { readonly slotId: string; readonly choices: { roleLabel: string } },
  approval: BookedApproval | undefined,
): readonly unknown[] {
  const machine = (staged(before, entity).stateMachines as Json[]).find(
    (m) => (m.entity as Json).targetId === entity,
  )!;
  const limit = draftBookingStates(
    [
      {
        slotId: slot.slotId,
        ownerEntity: entity,
        ownerLabel,
        roleLabel: slot.choices.roleLabel,
        stateField: stateFieldOf(String(machine.machineId)),
        states: (machine.states as Json[]).map((s) => ({
          stateId: String(s.stateId),
          label: String(s.label),
        })),
        cancelledOnly: ['Cancelled'],
        current: null,
        moves: true,
        releases: false,
        canRelease: true,
      },
    ],
    {
      kind: 'limitBookingStates',
      bookingStates: {
        action: 'limit',
        slotId: slot.slotId,
        states: [BOOKED_STAGES.booking],
        release: true,
      },
    },
  );
  return [
    stagesOf(entity),
    draftMoveApproval({
      entity,
      action: BOOKED_STAGES.approve,
      required: true,
      ...(approval?.roleKey !== undefined && { roleKey: approval.roleKey }),
      requesterMayDecide: approval?.requesterMayDecide === true,
    }),
    ...limit,
  ];
}

/** Record types a price rule can bill, and the invoices each may use. */
export function priceRuleTargets(
  authored: unknown,
  /** Record types the person can read; a customer or booked type they cannot
   * read is not offered. */
  readable: ReadonlySet<string>,
): readonly PriceRuleTarget[] {
  // The binding's own catalog lists record types once a plan exists, so a
  // plan that is never saved stands in for the one the rule will add.
  const offered = oncePerRelease(authored, 'priceRuleOffers', () =>
    ratePlanBindingTargets({
      ...(authored as Json),
      billingPlans: [
        ...(((authored as Json).billingPlans as Json[] | undefined) ?? []),
        pricePlan({
          name: 'Offered price',
          unit: 'day',
          schedule: 'end',
          currency: 'CAD',
        }),
      ],
    }),
  );
  return offered.billedTypes
    .filter((t) => readable.has(t.entityId))
    .map((t) => {
      const customers = t.customers.filter(
        (c) => c.targetEntityId !== undefined && readable.has(c.targetEntityId),
      );
      const parties = new Set(customers.map((c) => c.targetEntityId));
      return {
        record: t.entityId,
        label: t.label,
        customers: customers.map(({ id, label }) => ({ id, label })),
        currencies: t.currencies,
        dateTimes: t.dateTimes,
        slots: t.slots,
        ...(t.pricedBy?.some((o) => o.reads.every((e) => readable.has(e))) && {
          pricedBy: t.pricedBy
            .filter((o) => o.reads.every((e) => readable.has(e)))
            .map((o) => ({ id: o.id, label: o.label })),
        }),
        ...(t.endDays && { endDays: t.endDays }),
        ...(t.handsOver && { handsOver: t.handsOver }),
        ...(t.within && { within: t.within.label }),
        rules: (t.bound ?? []).map((b) => b.planId).sort(),
        invoices: offered.invoices
          .filter(
            (i) =>
              parties.has(i.counterpartyEntityId) &&
              (t.boundInvoice === undefined || t.boundInvoice === i.entityId),
          )
          .flatMap((i) =>
            i.roleIds.length
              ? i.roleIds.map((roleId) => ({
                  target: i.entityId,
                  roleId,
                  label: i.label,
                }))
              : [{ target: i.entityId, label: i.label }],
          ),
      };
    })
    .filter((t) => t.customers.length);
}

/** Every price of a rule, shortest time first; the order of the choice and a
 * unit named twice make no other rule. */
export function priceRuleUnits(
  choice: Pick<PriceRuleChoice, 'unit' | 'also'>,
): readonly PriceUnit[] {
  const { unit, also = [] } = choice;
  if (!also.length) return [unit];
  const units = TIME_PRICE_UNITS.filter((u) => u === unit || also.includes(u));
  if (!units.some((u) => u === unit))
    return sentence(
      repeats(unit)
        ? 'A fixed amount that repeats is a rule of its own: choose no further time prices with it.'
        : 'A price charged once is a rule of its own: choose no further time prices with it.',
    );
  return units;
}

const pricesFourWeeks = (units: readonly PriceUnit[]) =>
  units.length > 1 && !units.includes('month');
/** The pricing window a rule states: none for one price and for month by
 * month, which is what a plan that states none has. A price per month alone
 * goes by the calendar (PRICE-DAYS-1); beside others it does not. */
const windowOf = (
  units: readonly PriceUnit[],
  eachPeriod: boolean | undefined,
) =>
  units.length > 1 && !eachPeriod
    ? 'serviceTerm'
    : units.length === 1 && units[0] === 'month'
      ? 'calendarMonth'
      : pricesFourWeeks(units)
        ? 'fourWeek'
        : undefined;

/** BILL-AT-CAP-1: when a rule is billed if the form leaves it open. A price
 * for 4 weeks beside others is the usual long price: at least every 28 days,
 * and as soon as that price is reached. Any other rule: once, at the end. */
export const usualPriceSchedule = (
  choice: Pick<PriceRuleChoice, 'unit' | 'also' | 'eachPeriod'>,
): PriceSchedule =>
  repeats(choice.unit)
    ? REPEATS[choice.unit]
    : choice.also?.length &&
        !choice.eachPeriod &&
        [choice.unit, ...choice.also].includes('fourWeek')
      ? 'days28Reached'
      : 'end';

/** FEE-28-1: the most percentages the form takes beside a rule's prices. */
export const MOST_PERCENTAGES = 3;
const percentageSlot = (id: string) => `${id}_percent`;
/** The component IDs of a rule's percentages, in the order chosen. */
function percentageIds(
  choice: Pick<PriceRuleChoice, 'name' | 'schedule' | 'percentages'>,
): readonly string[] {
  const names = choice.percentages ?? [];
  if (!names.length) return [];
  if (choice.schedule !== 'days28Reached')
    return sentence(
      `This form takes percentages only for prices that are billed ${PRICE_SCHEDULE_WORDS.days28Reached.toLowerCase()}. Choose that, or leave the percentages out.`,
    );
  if (names.length > MOST_PERCENTAGES)
    return sentence(
      `Name at most ${String(MOST_PERCENTAGES)} percentages in one price rule.`,
    );
  // Its name on the invoice is read back from its ID, so nothing may be lost.
  if (names.some((name) => !/^ *[A-Za-z][A-Za-z0-9 ]{0,39}$/u.test(name)))
    return sentence(
      'Name each percentage in at most 40 letters from A to Z, digits and spaces, starting with a letter, such as Waiver.',
    );
  const ids = names.map((name) => slug(name.trim()));
  if (new Set([slug(choice.name.trim()), ...ids]).size !== ids.length + 1)
    return sentence(
      'Give the price rule and each of its percentages different names.',
    );
  return ids;
}

/** The hours of a rule's block, or a sentence when they do not fit. */
function blockHoursOf(
  choice: Pick<PriceRuleChoice, 'unit' | 'also' | 'blockHours'>,
): number | undefined {
  const { blockHours: hours } = choice;
  if (!priceRuleUnits(choice).includes('hourBlock'))
    return hours === undefined
      ? undefined
      : sentence(
          'Only a price per block of hours says how many hours it buys. Choose that price too, or leave the hours out.',
        );
  return hours !== undefined &&
    Number.isInteger(hours) &&
    hours >= 2 &&
    hours <= MOST_BLOCK_HOURS
    ? hours
    : sentence(
        `Say how many hours the block has: a whole number from 2 to ${String(MOST_BLOCK_HOURS)}. For a longer one choose a price per day.`,
      );
}
/** How a price per month alone charges a month that is not whole. */
const CALENDAR_MONTH_TERMS = {
  partial: { month: 'prorate' },
  partialBy: 'startedDays',
} as const;
/** The rate plan of a rule: one component, one money slot for each price.
 * Several time prices state no way to combine them, which is the engine's
 * cheapest combination, over the whole time as one stretch (`serviceTerm`).
 * Month by month instead, a set without a month price is priced 4 weeks at a
 * time, which no week is cut by. */
export function pricePlan(
  choice: Pick<
    PriceRuleChoice,
    | 'name'
    | 'unit'
    | 'also'
    | 'blockHours'
    | 'eachPeriod'
    | 'schedule'
    | 'closingDay'
    | 'currency'
    | 'percentages'
  >,
) {
  const name = choice.name.trim();
  const units = priceRuleUnits(choice);
  // One price keeps the slot name, and so the bytes, it always had.
  const slotOf = (unit: PriceUnit) => (units.length === 1 ? 'price' : unit);
  const { unit } = choice;
  const fee = unit === 'atStart' || unit === 'atEnd' || repeats(unit);
  const pricingWindow = windowOf(units, choice.eachPeriod);
  const percentages = percentageIds(choice);
  const blockHours = blockHoursOf(choice);
  return {
    schemaVersion: 'v6',
    id: name,
    version: '1',
    currency: choice.currency,
    // The unit a booking of a named record counts.
    serviceUnit: 'each',
    ...(pricingWindow && { pricingWindow }),
    schedule: {
      ...SCHEDULES[choice.schedule],
      ...(choice.closingDay !== undefined && { closingDay: choice.closingDay }),
    },
    slots: [
      ...units.map((unit) => ({
        kind: 'money',
        id: slotOf(unit),
        currency: choice.currency,
        scale: 2,
      })),
      ...percentages.map((id) => ({
        kind: 'percentage',
        id: percentageSlot(id),
        scale: 2,
      })),
    ],
    components: [
      fee
        ? {
            id: slug(name),
            kind: 'fixed',
            base: 'enrollment',
            stage: 'afterCapBeforeTax',
            taxClassification: 'standard',
            amount: 'price',
            occurrence: repeats(unit)
              ? {
                  kind: 'recurring',
                  cadence: SCHEDULES[REPEATS[unit]],
                  feeProration: 'none',
                }
              : {
                  kind: 'oneOff',
                  at: unit === 'atStart' ? 'serviceStart' : 'serviceEnd',
                },
          }
        : {
            id: slug(name),
            kind: 'time',
            base: 'serviceInterval',
            stage: 'beforeMinimum',
            taxClassification: 'standard',
            rates: Object.fromEntries(
              units.map((unit) => [unit, slotOf(unit)]),
            ),
            ...(blockHours !== undefined && { blockHours }),
            ...(pricingWindow === 'calendarMonth' && CALENDAR_MONTH_TERMS),
            // A plan with a percentage states when its time is billed.
            ...(percentages.length && { timing: { when: 'arrears' } }),
          },
      ...percentages.map((id) => ({
        id,
        kind: 'percentage',
        stage: 'afterCapBeforeTax',
        taxClassification: 'standard',
        rate: percentageSlot(id),
        base: { componentId: slug(name), stage: 'gross' },
      })),
    ],
  };
}

interface PricedPlan {
  readonly schedule?: object | undefined;
  readonly pricingWindow?: string | undefined;
  readonly components: readonly {
    readonly kind: string;
    readonly rates?: object;
    readonly blockHours?: number | undefined;
    readonly amount?: string;
    readonly occurrence?: {
      readonly kind: string;
      readonly at?: string;
      readonly cadence?: object;
      readonly feeProration?: string | undefined;
      readonly fixedFeeDuringPause?: string | undefined;
    };
  }[];
  readonly bindings?:
    | {
        readonly agreedInterval?:
          { readonly quantityFieldId?: string | undefined } | undefined;
        readonly arrearsSource?: object | undefined;
      }
    | undefined;
}
/** What a component may state and still charge its plain price: a minimum, a
 * cap, a discount or a partial rule changes the amount, so it is not here. */
const PLAIN_TERMS: ReadonlySet<string> = new Set([
  'id',
  'kind',
  'base',
  'stage',
  'taxClassification',
  'rates',
  // Said with its price.
  'blockHours',
  'amount',
  'occurrence',
  'timing',
  // Read only beside a minimum, which is not listed.
  'minimumScope',
  // Named beside the price by `planPriceWords`.
  'perQuantity',
]);

/** The one component the prices of a plan are for. FEE-28-1: percentages beside
 * a price billed as soon as it is reached are told by themselves, each with its
 * own slot and its own invoice line, so the prices are told without them. */
const pricedComponents = (plan: PricedPlan) =>
  hasBillingPriceReached(plan)
    ? plan.components.filter((c) => c.kind !== 'percentage')
    : plan.components;

/** What each money slot of a plan buys, shortest time first, or null when the
 * plan has any other term, which "CAD 45.00 per day" would leave out. */
export function planPriceUnits(plan: PricedPlan):
  | readonly {
      readonly slot: string;
      readonly unit: PriceUnit;
      /** How many hours a block of hours is. */
      readonly blockHours?: number;
    }[]
  | null {
  const [component, ...more] = pricedComponents(plan);
  if (
    !component ||
    more.length ||
    Object.entries(component).some(
      ([term, value]) =>
        value !== undefined &&
        !PLAIN_TERMS.has(term) &&
        // The default a release states: a started period is charged whole.
        !(term === 'partialTime' && value === 'wholeStarted') &&
        // What a price per month by the calendar is.
        !(
          plan.pricingWindow === 'calendarMonth' &&
          isDeepStrictEqual(
            value,
            CALENDAR_MONTH_TERMS[term as keyof typeof CALENDAR_MONTH_TERMS],
          )
        ) &&
        // The combination a plan that states none has.
        !(
          term === 'combination' &&
          (value as { rule?: unknown }).rule === 'bestPrice'
        ),
    )
  )
    return null;
  const source = plan.bindings?.arrearsSource as
    { earlyReturn?: { minimumTerm?: unknown } } | undefined;
  if (source?.earlyReturn?.minimumTerm) return null;
  if (component.kind === 'time') {
    const rates = component.rates as Partial<Record<string, string>>;
    const units = TIME_PRICE_UNITS.flatMap((unit) => {
      const slot = rates[unit];
      return slot === undefined
        ? []
        : [
            {
              slot,
              unit,
              ...(unit === 'hourBlock' &&
                component.blockHours !== undefined && {
                  blockHours: component.blockHours,
                }),
            },
          ];
    });
    // One amount for two units has no one unit to be shown beside.
    return units.length &&
      new Set(units.map((u) => u.slot)).size === units.length
      ? units
      : null;
  }
  if (component.kind !== 'fixed') return null;
  const { occurrence } = component;
  if (occurrence?.kind === 'recurring') {
    // Only what the form writes: whole periods.
    const unit = PRICE_UNITS.filter(repeats).find((u) =>
      isDeepStrictEqual(occurrence.cadence, SCHEDULES[REPEATS[u]]),
    );
    return unit &&
      occurrence.feeProration === 'none' &&
      (occurrence.fixedFeeDuringPause ?? 'suspend') === 'suspend'
      ? [{ slot: component.amount ?? '', unit }]
      : null;
  }
  if (occurrence?.kind !== 'oneOff') return null;
  return [
    {
      slot: component.amount ?? '',
      unit: occurrence.at === 'serviceEnd' ? 'atEnd' : 'atStart',
    },
  ];
}

/** The unit of a plan's one money price, or null when it has several prices
 * or any other term. */
export function planPriceUnit(plan: PricedPlan): PriceUnit | null {
  const units = planPriceUnits(plan);
  return units?.length === 1 ? units[0]!.unit : null;
}

/** What one slot of a plan buys, in words, saying "per unit" when the engine
 * multiplies by the record's quantity: always for time, for a fee only when
 * it says so. */
export function planPriceWords(plan: PricedPlan, slot: string): string | null {
  const found = planPriceUnits(plan)?.find((u) => u.slot === slot);
  if (!found) return null;
  const component = pricedComponents(plan)[0]!;
  const each =
    component.kind === 'time'
      ? plan.bindings?.agreedInterval?.quantityFieldId !== undefined
      : 'perQuantity' in component && component.perQuantity === true;
  return `${each ? 'per unit, ' : ''}${priceUnitWords(found.unit, found.blockHours)}`;
}

/** Throws the sentence to show when the rule cannot be drafted. */
export function draftPriceRule(
  authored: unknown,
  choice: PriceRuleChoice,
): CustomizationPatch {
  const name = named(choice.name, 'the price rule');
  const binding = slug(name);
  if (binding.length > NAME_LIMIT || !/^[a-z][a-z0-9_]*$/u.test(binding))
    return sentence(
      `Name the price rule in at most ${String(NAME_LIMIT)} letters, digits and spaces, starting with a letter, such as Daily rate.`,
    );
  if (
    repeats(choice.unit) &&
    choice.schedule !== 'end' &&
    choice.schedule !== REPEATS[choice.unit]
  )
    return sentence(
      `The price is ${PRICE_UNIT_WORDS[choice.unit]}, so it is billed ${PRICE_SCHEDULE_WORDS[REPEATS[choice.unit]].toLowerCase()}, or once, when it has ended.`,
    );
  if (choice.schedule === 'withTime' && choice.unit !== 'atStart')
    return sentence(
      `Only an amount charged ${PRICE_UNIT_WORDS.atStart} is billed with the first bill of the time it belongs to. Choose that price, or choose another time to bill.`,
    );
  if (
    choice.schedule === 'days28Reached' &&
    (priceRuleUnits(choice).length < 2 ||
      !priceRuleUnits(choice).includes('fourWeek') ||
      choice.eachPeriod)
  )
    return sentence(
      'Billing as soon as the 28-day price is reached needs a price per 4 weeks (28 days) beside another time price in this rule, priced as one stretch. Add it, or choose another time to bill.',
    );
  if (
    choice.closingDay !== undefined &&
    (choice.schedule !== 'calendarMonth' ||
      !Number.isInteger(choice.closingDay) ||
      choice.closingDay < 1 ||
      choice.closingDay > 30)
  )
    return sentence(
      'The last day billed in a month is a day from 1 to 30, for a rule billed every calendar month. Leave it out for the last day of every month.',
    );
  if (choice.serviceEnds && (!repeats(choice.unit) || choice.slot))
    return sentence(
      'Only a fixed amount that repeats, billed by the agreed time, says what ends it. Time is charged while it lasts.',
    );
  const plans = ((authored as Json).billingPlans as Json[] | undefined) ?? [];
  if (plans.some((p) => slug(String(p.id)) === binding))
    return sentence(
      `A price rule named ${name} exists already; choose another name.`,
    );
  const planPatch = {
    kind: 'addRatePlanVersion',
    schemaVersion: 'v6',
    ratePlan: pricePlan({ ...choice, name }),
  };
  const entities = (authored as Json).entities as Json[];
  let invoice: { target: string; roleId?: string };
  let document: readonly unknown[] = [];
  if ('newLabel' in choice.invoice) {
    const label = named(choice.invoice.newLabel, 'the invoice');
    if (!/^[A-Z][A-Z0-9]{0,7}$/u.test(choice.invoice.prefix))
      return sentence(
        'Give the invoice a number prefix of up to 8 capital letters or digits, starting with a letter.',
      );
    const customer = (((authored as Json).relations ?? []) as Json[]).find(
      (r) => r.relationId === choice.customer,
    );
    const party = (customer?.targetEntity as Json | undefined)?.targetId;
    if (
      typeof party !== 'string' ||
      !entities.some((e) => e.entityId === party)
    )
      return sentence('Choose the customer link the invoice is addressed to.');
    const target = recordTypeEntityId(
      String(((authored as Json).package as Json).namespace),
      label,
    );
    document = openDocument(target, label, party, choice.invoice.prefix);
    // Its charges post to the one role the document names (revenue).
    invoice = { target };
  } else invoice = choice.invoice;
  const base = [...document, planPatch];
  const targets = ratePlanBindingTargets(applied(authored, base).authored);
  // Several prices: the invoice line says which of them made its amount, in
  // the first plain text field its lines have. So does time charged after an
  // early hand-over: the line says from when.
  const earlyStart = (choice.slot && choice.earlyStart) || 'ask';
  const time = planPatch.ratePlan.components[0]!.kind === 'time';
  const wordsField =
    planPatch.ratePlan.slots.length > 1 ||
    // PRICE-DAYS-1: which days of which month.
    planPatch.ratePlan.pricingWindow === 'calendarMonth' ||
    // SEVERAL-UNITS-1: a line's charge always says which line it is for.
    targets.billedTypes.some((t) => t.entityId === choice.record && t.within) ||
    choice.pricedBy ||
    choice.serviceEnds ||
    (time && earlyStart !== 'ask')
      ? targets.invoices.find((i) => i.entityId === invoice.target)
          ?.lineTexts?.[0]?.id
      : undefined;
  const member = draftRatePlanBinding(targets, {
    kind: 'bindRatePlan',
    binding,
    plan: { id: name, version: '1' },
    billedType: choice.record,
    roles: {
      customer: choice.customer,
      currency: choice.currencyField,
      start: choice.start,
      end: choice.end,
      zone: choice.zone.trim(),
    },
    source: choice.slot
      ? {
          kind: 'bookingPossession',
          slotId: choice.slot,
          earlyReturn: { bill: choice.early ?? 'actualEnd' },
          ...(earlyStart !== 'ask' && { earlyHandOver: earlyStart }),
        }
      : { kind: 'agreedInterval' },
    ...(choice.pricedBy && {
      pricedBy: {
        ...choice.pricedBy,
        ...(choice.fillGaps && { gaps: 'fromList' }),
      },
    }),
    ...(choice.rhythm && { rhythm: choice.rhythm }),
    ...(choice.serviceEnds && { serviceEnds: choice.serviceEnds }),
    drafts: {
      documentType: invoice.target,
      ...(invoice.roleId && {
        // A percentage of the time is posted as the time is.
        lines: planPatch.ratePlan.components.map(({ id }) => ({
          componentId: id,
          roleId: invoice.roleId,
        })),
      }),
      ...(wordsField && { wordsField }),
    },
  });
  const rule = [...base, ...withUnusedTimeCredit(targets, member)];
  // Prepared are the drafts of the record a line belongs to.
  const prepares = member.within?.record ?? choice.record;
  const already = preparedBillsHosts(authored as Json).some(
    (host) => host.entityId === prepares && host.prepared,
  );
  return applied(authored, [
    ...rule,
    ...(choice.prepared && !already
      ? [
          {
            kind: 'declarePreparedBills',
            entity: prepares,
            prepare: 'whenDue',
          },
        ]
      : []),
  ]).patch;
}

/** The saved change, rebuilt from the choices it states, or refused. */
function sameChange(
  authored: unknown,
  patch: unknown,
  rebuild: () => CustomizationPatch,
): boolean {
  try {
    const expected = preparePatchForRecording(rebuild());
    // Only a set that declares postings has account maps to pin.
    if (
      expected.kind === 'changeSet' &&
      !expected.patches.some((m) => m.kind === 'declareOpenItemPosting')
    )
      return isDeepStrictEqual(expected, patch);
    const model = applied(
      authored,
      (expected as Extract<CustomizationPatch, { kind: 'changeSet' }>).patches,
    ).authored;
    const pinned = pinCompiledPostings(expected, catalogDefinition(model));
    return !!pinned && isDeepStrictEqual(pinned, patch);
  } catch {
    return false;
  }
}

/** Whether a member lets a hand-over or return be put right. */
const putsRight = (member: { readonly kind: string }) =>
  member.kind === 'addBookingSlotTasks' &&
  !!(member as { choices?: { corrections?: unknown } }).choices?.corrections;

/** Whether a member lets the dates of a booking be changed. */
const changesDates = (member: { readonly kind: string }) =>
  member.kind === 'addBookingSlotTasks' &&
  !!(member as { choices?: { dates?: unknown } }).choices?.dates;

export function matchesBookedRecord(
  authored: unknown,
  patch: unknown,
): boolean {
  const parsed = parseCustomizationPatch(patch);
  if (parsed.status !== 'parsed' || parsed.patch.kind !== 'changeSet')
    return false;
  // Its parts by what they are, never by place; the rebuild below then
  // compares the whole change, so nothing found here is trusted.
  const members = parsed.patch.patches;
  const exchange = members.some((member) => allowsExchange(member));
  const slot = members.find((m) => m.kind === 'declareBookingSlot');
  if (slot?.kind !== 'declareBookingSlot') return false;
  const ownerId = slot.choices.owner.entityId;
  const bookedId = slot.choices.resource.entityId;
  const namespace = ownerId.split(':')[0]!;
  const typeOf = (entityId: string) =>
    members
      .filter((m) => m.kind === 'addRecordType')
      .find((m) => recordTypeEntityId(namespace, m.label) === entityId);
  const linksOf = (entityId: string) =>
    members
      .filter((m) => m.kind === 'addLink')
      .filter((m) => m.entity === entityId);
  const owner = typeOf(ownerId);
  const booked = typeOf(bookedId);
  const [customer] = linksOf(ownerId);
  if (
    !owner ||
    !customer ||
    (!booked && !ownBookableTypes(authored).has(bookedId))
  )
    return false;
  const [item, home, out] = linksOf(bookedId);
  const amounts = owner.fields
    .filter((f) => f.type === 'money')
    .map((f) => f.label);
  const decided = members.find((m) => m.kind === 'requireApproval');
  const approval = {
    ...(decided?.approver && { roleKey: decided.approver.roleKey }),
    ...(decided?.requesterMayDecide && { requesterMayDecide: true as const }),
  };
  // Its action is this design's own, so another one cannot be rebuilt.
  const contract = contractChoice(members);
  return sameChange(authored, patch, () =>
    draftBookedRecord(
      authored,
      {
        label: owner.label,
        customer: { target: customer.target, label: customer.label },
        booked: booked ? { newLabel: booked.label } : { target: bookedId },
        ...(item &&
          home &&
          out && {
            stock: {
              itemLink: item.label,
              homeLink: home.label,
              outLink: out.label,
            },
          }),
        ...(members.some((m) => m.kind === 'declareLifecycle') && {
          stages: true as const,
        }),
        ...(Object.keys(approval).length && { approval }),
        ...(amounts.length && { amounts }),
        ...(contract && { contract }),
        ...(exchange && { exchange: true as const }),
        ...(members.some(changesDates) && { dates: true as const }),
        ...(members.some(putsRight) && { corrections: true as const }),
      },
      contractConsentRevision(members) ?? undefined,
    ),
  );
}

/** The names a rule's percentages read back as; the same IDs come of them. */
const reachedPercentagesInOrder = (plan: {
  readonly components: readonly {
    readonly id: string;
    readonly kind: string;
  }[];
}) =>
  plan.components
    .filter((c) => c.kind === 'percentage')
    .map((c) => bindingWords(c.id));

export function matchesPriceRule(authored: unknown, patch: unknown): boolean {
  const parsed = parseCustomizationPatch(patch);
  if (parsed.status !== 'parsed' || parsed.patch.kind !== 'changeSet')
    return false;
  const prepared = parsed.patch.patches.at(-1)?.kind === 'declarePreparedBills';
  const told = parsed.patch.patches.slice(0, prepared ? -1 : undefined);
  // RHYTHM-CUSTOMER-1: a rule that may bill ahead brings its credit button.
  const members =
    told.at(-1)?.kind === 'declareDocumentGeneration'
      ? told.slice(0, -1)
      : told;
  const bind = members.at(-1);
  const plan = members.at(-2);
  if (bind?.kind !== 'bindRatePlan' || plan?.kind !== 'addRatePlanVersion')
    return false;
  const priced = planPriceUnits(plan.ratePlan) ?? [];
  const [unit, ...also] = priced.map((price) => price.unit);
  const blockHours = priced.find((price) => price.blockHours)?.blockHours;
  const { closingDay, ...own } = {
    closingDay: undefined,
    ...plan.ratePlan.schedule,
  } as { readonly closingDay?: number };
  const schedule = PRICE_SCHEDULES.find((key) =>
    isDeepStrictEqual(SCHEDULES[key], own),
  );
  const drafts = bind.drafts;
  if (!unit || !schedule || !drafts) return false;
  const percentages = reachedPercentagesInOrder(plan.ratePlan);
  const document = members[0];
  const item = members.find((m) => m.kind === 'declareOpenItem');
  const roleId = drafts.lines?.[0]?.roleId;
  return sameChange(authored, patch, () =>
    draftPriceRule(authored, {
      record: bind.billedType,
      name: plan.ratePlan.id,
      unit,
      ...(also.length && {
        also: also as TimePriceUnit[],
        eachPeriod: plan.ratePlan.pricingWindow !== 'serviceTerm',
      }),
      ...(blockHours !== undefined && { blockHours }),
      ...(percentages.length && { percentages }),
      schedule,
      ...(closingDay !== undefined && { closingDay }),
      ...(bind.rhythm && { rhythm: bind.rhythm }),
      ...(bind.serviceEnds && { serviceEnds: bind.serviceEnds }),
      currency: plan.ratePlan.currency,
      customer: bind.roles.customer,
      currencyField: bind.roles.currency,
      start: bind.roles.start,
      end: bind.roles.end,
      zone: bind.roles.zone,
      ...(prepared && { prepared: true as const }),
      ...(bind.source.kind === 'bookingPossession' && {
        slot: bind.source.slotId,
        ...(bind.source.earlyReturn && {
          early: bind.source.earlyReturn.bill,
        }),
        ...(bind.source.earlyHandOver && {
          earlyStart: bind.source.earlyHandOver,
        }),
      }),
      ...(bind.pricedBy && {
        pricedBy: {
          ...(bind.pricedBy.item && { item: bind.pricedBy.item }),
          ...(bind.pricedBy.group !== undefined && {
            group: bind.pricedBy.group,
          }),
        },
        ...(bind.pricedBy.gaps && { fillGaps: true as const }),
      }),
      invoice:
        document?.kind === 'addRecordType' && item?.kind === 'declareOpenItem'
          ? { newLabel: document.label, prefix: item.numbering.prefix }
          : { target: drafts.documentType, ...(roleId && { roleId }) },
    }),
  );
}

/** Who decides Approve, and what the owner still has to do for that. */
function approvalWords(authored: unknown, approval?: BookedApproval): string {
  const role =
    approval?.roleKey === undefined
      ? undefined
      : (approverLabel(authored, approval.roleKey) ?? approval.roleKey);
  const right = `When this goes live only the owner holds the right to approve it: add “Approve ${BOOKED_STAGES.approve}” to a staff role and give the role to the people who approve.`;
  if (role === undefined)
    return approval?.requesterMayDecide
      ? `Approve needs an approval. The person who asks may give it to themself, so no second person has to look. ${right}`
      : `Approve needs an approval, asked for by one person and given by another. ${right}`;
  return `Approve needs an approval, given by somebody in the staff role “${role}”. ${
    approval?.requesterMayDecide
      ? 'The person who asks may give it to themself, if they hold that role.'
      : 'The person who asks cannot give it.'
  } ${NAMED_APPROVER_WAITS}`;
}

/** What a drafted design would do, for the person who asked for it. The
 * labels come from the release and the choice, never from the page. */
export function bookedRecordSentences(
  authored: unknown,
  choice: BookedRecordChoice,
): readonly string[] {
  const label = choice.label.trim();
  const booked =
    'newLabel' in choice.booked
      ? choice.booked.newLabel.trim()
      : entityLabel(authored, choice.booked.target);
  return [
    `Create ${label}. Each one needs a Name, a Currency, a ${choice.customer.label.trim()} (${entityLabel(authored, choice.customer.target)}), and when it Starts at and Ends at.`,
    'newLabel' in choice.booked
      ? `Create ${booked}, a list of what can be booked. Each one needs a Name.`
      : `Use the existing ${booked}. Its records stay as they are.`,
    `Each of the ${label} can hold, confirm, hand over and take back one of the ${booked}. One of them cannot be booked twice for the same time.`,
    ...(choice.amounts?.length
      ? [
          `Each of the ${label} can also carry these amounts, in its own currency: ${choice.amounts.map((a) => a.trim()).join(', ')}. A person types them; they charge nothing by themselves.`,
        ]
      : []),
    ...(choice.stages
      ? [
          `Each of the ${label} starts as a Quote. ${approvalWords(authored, choice.approval)} Then Contract, then Close. An approved one can go back to Quote with Revise, and any of them can be cancelled before it is closed.`,
          `${booked} can be held, confirmed or moved only while the record is Contracted. While one is held, confirmed or out, the record cannot be closed or cancelled.`,
          `The fields of ${label} can be edited only while it is a Quote. To change an approved one, press Revise: it is a Quote again, the approval no longer counts, and it has to be approved again.`,
          `To change a contracted one, press ${BOOKED_STAGES.change}: it is a Quote again and has to be approved${choice.contract ? ' and signed' : ''} again. That is refused while ${booked} is held, confirmed or out. If the hours really used differ from the record’s own dates, change the record this way once ${booked} is back; only then can those hours be billed. Until it is Contracted again its charges cannot be generated.`,
          `One can be closed while time is not billed yet or a deposit is still held for it. The confirmation says so; it does not refuse. A closed one can still be billed, a cancelled one never.`,
          ...(choice.contract
            ? [
                `${choice.contract.title.trim()} can be made and sent only while the record is Approved. After Revise, one that was sent can no longer be signed, and one that was signed no longer counts: void that signature before you ask again.`,
              ]
            : []),
        ]
      : []),
    ...(choice.contract
      ? contractSentences(label, waiting(choice.contract))
      : []),
    ...(choice.exchange
      ? [
          slotExchangeSentence({
            role: booked,
            ownerLabel: label,
            resourceLabel: booked,
            ...(choice.stock && { movesStock: true as const }),
          }),
        ]
      : []),
    ...(choice.dates
      ? [
          slotDatesSentence({
            role: booked,
            ownerLabel: label,
            resourceLabel: booked,
            follows: ['Starts at', 'Ends at'],
          }),
        ]
      : []),
    ...(choice.corrections
      ? [
          slotCorrectionsSentence({
            role: booked,
            ownerLabel: label,
            resourceLabel: booked,
            days: DEFAULT_CORRECTION_AGE_DAYS,
            right: `Correct ${label} hand-overs and returns`,
            ...(choice.stock && { movesStock: true as const }),
          }),
        ]
      : []),
    ...(choice.stock
      ? [
          `Each of the ${booked} is one unit of a stock item. It needs a ${choice.stock.itemLink.trim()}, a ${choice.stock.homeLink.trim()} location and an ${choice.stock.outLink.trim()} location. Hand over moves one from the first place to the second, and Return moves it back. An item followed by lot or serial number moves under the Name of the ${booked}, so give each its own number as its Name. The value of stock does not change.`,
          'This does not set a price.',
        ]
      : ['This does not move stock and does not set a price.']),
  ];
}

export function priceRuleSentences(
  authored: unknown,
  choice: PriceRuleChoice,
): readonly string[] {
  const record = entityLabel(authored, choice.record);
  const labelOf = (id: string) => memberLabel(authored, id);
  const fee = choice.unit === 'atStart' || choice.unit === 'atEnd';
  const prices = priceRuleUnits(choice);
  const units = prices.map((unit) => priceUnitWords(unit, choice.blockHours));
  const target = priceRuleTargets(authored, everyEntity(authored)).find(
    (t) => t.record === choice.record,
  );
  const slot = choice.slot
    ? target?.slots.find((s) => s.id === choice.slot)?.label
    : undefined;
  const within = target?.within;
  const invoice =
    'newLabel' in choice.invoice
      ? choice.invoice.newLabel.trim()
      : entityLabel(authored, choice.invoice.target);
  return [
    ...(units.length === 1
      ? [
          `${choice.name.trim()} charges one ${choice.currency} price ${units[0]!} on each of the ${record}.`,
        ]
      : [
          `${choice.name.trim()} holds ${String(units.length)} ${choice.currency} prices for the time of each of the ${record}: ${units.slice(0, -1).join(', ')} and ${units.at(-1)!}.`,
          'The cheapest combination of them is charged, so a longer price is used as soon as it costs less than the shorter ones. A started hour, day, week or month counts as a whole one.',
          PRICING_WINDOW_WORDS[windowOf(prices, choice.eachPeriod) ?? 'month'],
          ...(choice.eachPeriod ? [EACH_PERIOD_WORDS] : []),
          PRICE_LENGTH_WORDS,
        ]),
    ...(prices.includes('hourBlock') ? [HOUR_BLOCK_WORDS] : []),
    ...(choice.percentages?.length
      ? [
          `Beside the time it charges ${choice.percentages.length === 1 ? 'a percentage' : 'percentages'} of it: ${percentageIds(choice).map(bindingWords).join(', ')}. ${PERCENTAGES_WORDS}`,
        ]
      : []),
    repeats(choice.unit)
      ? `${REPEATING_PRICE_WORDS} It counts from ${slot ? `the hand-over of ${slot} to its return` : `${labelOf(choice.start)} to ${labelOf(choice.end)}`}.`
      : fee
        ? `It counts the ${choice.unit === 'atStart' ? 'start' : 'end'} of ${slot ? `the time ${slot} was out, from hand-over to return` : `the agreed time, ${labelOf(choice.start)} to ${labelOf(choice.end)}`}.`
        : slot
          ? `It bills the actual time: each hand-over to its return of ${slot}.`
          : `It bills the agreed time: ${labelOf(choice.start)} to ${labelOf(choice.end)}.`,
    ...(choice.serviceEnds
      ? serviceEndSentences(
          choice.serviceEnds.kind,
          record,
          choice.serviceEnds.kind === 'onDay'
            ? labelOf(choice.serviceEnds.fieldId)
            : undefined,
        )
      : []),
    ...(slot
      ? [
          `If it comes back early: ${EARLY_RETURN_WORDS[choice.early ?? 'actualEnd'].toLowerCase()}.`,
          EARLY_START_EFFECTS[choice.earlyStart ?? 'ask'],
        ]
      : []),
    `When it is billed: ${choice.closingDay === undefined ? PRICE_SCHEDULE_WORDS[choice.schedule].toLowerCase() : closingDayWords(choice.closingDay)}. Days are counted in ${choice.zone.trim()}.`,
    ...rhythmOfRule(authored, choice, record),
    ...(choice.schedule === 'days28Reached'
      ? [PRICE_REACHED_WORDS, PERCENTAGES_REMADE_WORDS]
      : choice.schedule === 'withTime'
        ? [FIRST_TIME_BILL_WORDS]
        : []),
    ...pricePlan(choice).components.flatMap((component) =>
      // Only the time has rates, whatever percentages stand beside it.
      'rates' in component
        ? [
            ...calendarMonthWords(pricePlan(choice), component),
            ...monthCountWords(pricePlan(choice), component, units.length > 1),
          ]
        : [],
    ),
    'newLabel' in choice.invoice
      ? `Create ${invoice} with number prefix ${choice.invoice.prefix}. Issuing it debits receivables and credits revenue.`
      : `Its charges go onto a draft ${invoice}.`,
    ...(choice.prepared
      ? [
          `The draft ${invoice} of each period is prepared when it is due: by “Prepare what is due” on the list of ${invoice}, one draft for each period and never twice. A person checks each one in the list “Ready to check”, which you add under “Save a list view”, and issues it. Nothing is issued or sent by itself.`,
        ]
      : []),
    within === undefined
      ? `A person presses Generate charges on the record. That drafts every price rule of ${record} onto one ${invoice}, and never the same time or fee twice. Issuing the invoice is a separate step.`
      : `A person presses Generate charges on one of the ${within}. That drafts every price rule of it and of all its ${record} onto one ${invoice}, and never the same time or fee twice. Each line of the invoice says which of the ${record} it is for. Issuing the invoice is a separate step.`,
    ...(within === undefined
      ? []
      : withinWords(record, within, invoice, choice)),
    ...pricedByWords(authored, choice),
    ...(units.length > 1 ||
    choice.pricedBy ||
    pricePlan(choice).pricingWindow === 'calendarMonth'
      ? [reasonSentence(authored, choice, invoice)]
      : []),
    ...chargeStageWords(authored, choice, record),
    `This sets no price. After it is live, publish ${units.length === 1 ? 'the price' : 'all its prices together'} on one of the records${priceStages(authored, choice.record)}.`,
  ];
}

/** SEVERAL-UNITS-1: what billing several lines together means, before the yes. */
const withinWords = (
  record: string,
  within: string,
  invoice: string,
  choice: PriceRuleChoice,
): readonly string[] => [
  `One of the ${record} that was not handed over yet, or whose hand-over was taken back, is left out and named; the others are billed. Anything else that is not clear stops the whole press, and names it.`,
  `Each of the ${record} counts its days and periods from its own start.${choice.prepared ? ` Those whose periods end on the same day stand on one prepared ${invoice}; those that end on different days get one for each day.` : ''}`,
  `An approval that depends on the amount of an ${invoice} sees the sum of all ${record} on it.`,
  `Once one of the ${record} is on an issued ${invoice}, the customer of its record on ${within} can no longer be changed.`,
];

/** RHYTHM-CUSTOMER-1: who is asked, read from the change itself. */
function rhythmOfRule(
  authored: unknown,
  choice: PriceRuleChoice,
  record: string,
): readonly string[] {
  if (!choice.rhythm) return [];
  const change = draftPriceRule(authored, choice);
  const plan = (applied(authored, [change]).authored.billingPlans as Json[])
    .map((one) => one as unknown as AuthoredBillingPlan)
    .find(({ id }) => id === choice.name.trim());
  const rhythm = plan?.bindings?.rhythm;
  return rhythm
    ? rhythmSentences(
        rhythm,
        record,
        choice.slot !== undefined,
        SCHEDULES[choice.schedule],
      )
    : [];
}

/** What its prices go by, by the offer's own label. */
function pricedByWords(
  authored: unknown,
  choice: PriceRuleChoice,
): readonly string[] {
  const { pricedBy } = choice;
  if (!pricedBy) return [];
  const label = priceRuleTargets(authored, everyEntity(authored))
    .find((t) => t.record === choice.record)
    ?.pricedBy?.find((o) => o.id === pricedByKey(pricedBy))?.label;
  return pricedBySentences(label ?? 'what it names', {
    booked: !!pricedBy.item && 'slotId' in pricedBy.item,
    gaps: choice.fillGaps === true,
  });
}

/** In which stages its charges are generated, read from the change itself. */
function chargeStageWords(
  authored: unknown,
  choice: PriceRuleChoice,
  record: string,
): string[] {
  const change = draftPriceRule(authored, choice);
  if (change.kind !== 'changeSet') return [];
  const made = applied(authored, change.patches).authored;
  const plan = ((made.billingPlans ?? []) as Json[]).find(
    ({ id }) => id === choice.name.trim(),
  );
  const drafts = (plan?.bindings as Json | undefined)?.drafts;
  const generate = (made.operations as Json[]).find(
    (o) => o.operationId === (drafts as Json | undefined)?.generateOperationId,
  );
  const within = (drafts as Json | undefined)?.within as Json | undefined;
  const held = within
    ? (made.relations as Json[]).find((r) => r.relationId === within.relationId)
        ?.targetEntity
    : undefined;
  const holder = held ? String((held as Json).targetId) : choice.record;
  const said = [
    chargeStagesSentence(
      made,
      holder,
      held ? entityLabel(authored, holder) : record,
      String(generate?.label),
      generate?.precondition,
    ),
    lineStagesSentence(
      made,
      choice.record,
      record,
      (within?.stages as { states: string[] } | undefined)?.states,
    ),
  ];
  return said.flatMap((words) => words ?? []);
}

/** A price is published from a record that can still be edited: the price's
 * own action keeps the record's edit limit. Said only when there is one. */
function priceStages(authored: unknown, record: string): string {
  const stages = editableStageLabels(authored as never, record);
  return stages.length
    ? ` that is still “${stages.join('” or “')}”; in its other stages no price can be published from it`
    : '';
}

/** Where the reason of an amount is written, by the field's own name. */
function reasonSentence(
  authored: unknown,
  choice: PriceRuleChoice,
  invoice: string,
): string {
  const change = draftPriceRule(authored, choice);
  const bind = change.kind === 'changeSet' ? change.patches.at(-1) : undefined;
  const field =
    bind?.kind === 'bindRatePlan' ? bind.drafts?.wordsField : undefined;
  return (
    'The page that person confirms says which prices were used and why. ' +
    (field
      ? `The same words are written into “${memberLabel(applied(authored, [change]).authored, field)}” on each line of the ${invoice}.`
      : `The lines of the ${invoice} have no text field for them.`)
  );
}

const everyEntity = (authored: unknown) =>
  new Set(
    ((authored as Json).entities as Json[]).map((e) => String(e.entityId)),
  );
const entityLabel = (authored: unknown, id: string) =>
  String(
    ((authored as Json).entities as Json[]).find((e) => e.entityId === id)
      ?.label ?? id,
  );
const memberLabel = (authored: unknown, id: string) =>
  String(
    ((authored as Json).fields as Json[]).find((f) => f.fieldId === id)
      ?.label ?? id,
  );
