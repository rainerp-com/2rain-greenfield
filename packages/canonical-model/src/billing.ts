import { z } from 'zod';
import { SERVICE_USE_PROTOCOL } from './service-evidence.js';
import { canonicalize } from './canonicalize.js';
import {
  rhythmFieldsSchema,
  rhythmRefusals,
  type RhythmSay,
} from './billing-rhythm.js';

export const BILLING_CALCULATION_VERSION = 'northstar.billing-calculation/v2';
export const BILLING_SURFACE_READER = 30;
export const BILLING_READER = BILLING_SURFACE_READER;
export const BILLING_INTERVAL_READER = 36;
export const BILLING_ALLOCATION_READER = 41;
export const BILLING_ARREARS_READER = 45;
/** The most unbilled periods one press for a record drafts together. Here, in
 * a file that imports no provider: the Generate press and the figures of a page
 * both read it while they load, and each imports the other. */
export const MOST_PERIODS = 60;

export const BILLING_CYCLE_CALCULATION = 'northstar.billing-calculation/v3';
/** Rate rules (combination, per-rate partials, a cap as a multiple of a
 * rate, per-quantity fees, record quantities, early return) and the
 * service-use evidence source. A plan that declares none of them keeps v2/v3
 * and its earlier reader. Provisional: renumbered at merge. */
export const BILLING_RULES_READER = 54;
export const BILLING_RULES_CALCULATION = 'northstar.billing-calculation/v4';
/** Per-component timing (B2): a recurring fixed fee may bill in advance under
 * keepPaidPeriod. A plan that states no timing keeps v2-v4 and its earlier
 * reader. Assigned at TRAIN-Z (55 is WORKFLOW-3 s1). */
export const BILLING_TIMING_READER = 56;
export const BILLING_TIMING_CALCULATION = 'northstar.billing-calculation/v5';
/** TIME-PRICE-1: a price for a block of hours (`rates.hourBlock`), and a fee
 * that ends with an event (`bindings.serviceEnds`). It rates every earlier key
 * as v5 does; a plan without the two keeps its version, bytes and digest. */
export const BILLING_BLOCK_CALCULATION = 'northstar.billing-calculation/v6';
/** Pricing adjustments under calculation v5 (BILLING-1 s3a-ii-b): a minimum
 * term on a recurring fixed fee, percent discounts, percentage components and
 * percentage slots. Rung 56 admits timing only, so a plan that declares any of
 * these takes its own rung. Provisional: renumbered at merge. */
export const BILLING_PRICING_READER = 57;
/** Time billed in advance under calculation v5 (BILLING-1 s3a-ii-c): rung 57
 * refuses a time component declared in advance, so a plan that declares one
 * takes its own rung. 59, assigned at TRAIN-AC (provisional 58; WORKFLOW-3
 * s1b's engine-fact trigger took 58). */
export const BILLING_ADVANCE_TIME_READER = 59;
// Rung 59 also admits amount discounts (slice f, same packet): rung 57
// parses only percent discounts.
/** G1: a role read beyond a stored value of the billed record (a customer
 * link, a logical dateTime start or end, a billed line's parent). The plan's
 * calculation is unchanged; only the read is new, so a release that reads
 * every role as before keeps its bytes and reader. Rung 60, assigned at
 * TRAIN-AE (57-59 are BILLING-1 s3a-ii-b/c and WORKFLOW-3 s1b). */
export const BILLING_ROLE_SOURCE_READER = 60;
/** RUNNING-CHARGE: a declared List shows a running charge column, read per row
 * through a bound plan's quote query after paging. An older reader would show
 * the quote's raw explanation or drop the column. Provisional: renumbered at
 * merge (node scripts/renumber-rungs.mjs). */
export const RUNNING_CHARGE_SURFACE_READER = 144;
/** Cumulative meter readings on the billed record beside an interval or
 * service-use source (BILLING-G8): time and metered use on one plan. Rung 59
 * refuses the key, and so does rung 60, so a plan that declares it takes its
 * own rung. Rung 64, kept at TRAIN-AF (61-63 are LINE-ROWS-1; gaps are
 * allowed). */
export const BILLING_METER_READINGS_READER = 64;
/** BILLING-1 s3b: a plan whose charges are drafted as lines of a declared
 * receivable document type (`bindings.drafts`). Older readers refuse it by
 * name: they would quote it statelessly, ignoring what is already drafted.
 * Rung 68 (claimed as 65; renumbered above LINE-ROWS-1 at TRAIN-AH). */
export const BILLING_DRAFT_READER = 68;
/** BILLING-SUPPLY-SEAM: a plan whose drafts declare each component's line
 * role and tax code (`bindings.drafts.lines`). Rung 68 strict-parses `drafts`
 * and would refuse the key unnamed, so a plan that declares it takes its own
 * rung. Provisional 69 (top + 1): renumbered at merge. */
export const BILLING_DRAFT_LINES_READER = 69;
/** BILLING-MANY-1 fix round 1: several plans of one record type share one
 * Generate operation, which drafts all of them. An older reader binds the
 * operation to the first plan alone and would leave the others' charges
 * undrafted without a word. The surface top + 1 (119). */
export const BILLING_SHARED_GENERATE_SURFACE_READER = 119;
/** RATE-CARD-1: a plan's drafts name the text field of the invoice line that
 * takes the reason for each amount (`bindings.drafts.wordsFieldId`). An older
 * reader strict-parses `drafts` and would refuse the release unnamed. The
 * surface top + 1 (149). */
export const BILLING_LINE_WORDS_SURFACE_READER = 149;
/** RATE-START-1: a plan prices its time in one continuous window from the
 * first charged moment (`pricingWindow: 'serviceTerm'`). An older reader does
 * not know the value and would refuse the release unnamed. */
export const BILLING_SERVICE_TERM_SURFACE_READER = 161;
/** BILL-AT-CAP-1: an invoice period is also owed as soon as its price can no
 * longer change (`schedule.orWhen: 'priceReached'`). An older reader would
 * refuse the key unnamed. */
export const BILLING_PRICE_REACHED_SURFACE_READER = 162;
/** EARLY-OUT-1: a plan billed by the actual time says what a hand-over before
 * the agreed start charges from (`arrearsSource.earlyHandOver`). An older
 * reader strict-parses the source and would refuse the release unnamed.
 * Provisional: renumbered at merge. */
export const BILLING_EARLY_START_SURFACE_READER = 165;
/**
 * PRICE-KIND-1: a plan that says what it prices by (`bindings.pricedBy`). Its
 * rate tables may be for one record, item or group and may leave a time price
 * out, which an older program would neither read nor charge.
 */
export const BILLING_PRICED_BY_SURFACE_READER = 206;
/** FEE-28-1: such a plan also charges percentages of its time price. An older
 * reader admits only the time price and would refuse the release unnamed.
 * Provisional: renumbered at merge. */
export const BILLING_REACHED_PERCENTAGE_SURFACE_READER = 196;
/** CREDIT-AHEAD-1: time billed in advance whose unused part is given back
 * after an early end (`earlyEnd: 'prorateAndRefund'`), and the button that
 * drafts that credit. An older reader refuses the value unnamed. Provisional:
 * renumbered at merge. */
export const BILLING_UNUSED_TIME_SURFACE_READER = 200;
/** REPEAT-BILL-1: a plan's drafts may be prepared by the daily run on the day
 * they are due (`bindings.drafts.prepared`). An older reader strict-parses
 * `drafts` and would refuse the release unnamed. Provisional: renumbered at
 * merge. */
export const BILLING_PREPARED_SURFACE_READER = 204;
/** SEVERAL-UNITS-1: a plan that bills a line and is drafted with the line's
 * record, by that record's one Generate (`bindings.drafts.within`). An older
 * reader strict-parses `drafts` and would refuse the release unnamed.
 * Provisional: renumbered at merge. */
export const BILLING_WITHIN_SURFACE_READER = 227;
/** RHYTHM-CUSTOMER-1: how often a plan is billed follows the record, then the
 * customer (`bindings.rhythm`), and a month may end with another day than its
 * last (`schedule.closingDay`). An older reader would bill by the plan's own
 * schedule alone. Provisional: renumbered at merge. */
export const BILLING_RHYTHM_SURFACE_READER = 240;
/** PRICE-DAYS-1: a plan charges a share of a price by started days
 * (`partialBy`), or a price per month by the days of the calendar month
 * (`pricingWindow: 'calendarMonth'`). An older reader would refuse either
 * unnamed. Provisional: renumbered at merge. */
export const BILLING_STARTED_DAYS_SURFACE_READER = 241;
/** FEE-AT-28-1: a fee charged once is billed with the first bill of the time
 * it belongs to (`schedule.orWith: 'firstTimeBill'`). An older reader refuses
 * the key unnamed. Provisional: renumbered at merge. */
export const BILLING_WITH_TIME_SURFACE_READER = 262;
/** TIME-PRICE-1: a plan has a price for a block of hours, or says what ends the
 * amounts it repeats. An older reader strict-parses both and would refuse the
 * release unnamed. Provisional: renumbered at merge. */
export const BILLING_BLOCK_SURFACE_READER = 326;
/** The longest reason written on a line; its field holds at least this. */
export const BILLING_LINE_WORDS_LIMIT = 240;
/** The Generate charges operation's capability (s3b). */
export const BILLING_GENERATE_CAPABILITY =
  'northstar.billing:capability.generate';
export const BILLING_QUOTE_CAPABILITY = 'northstar.billing:capability.quote';
export const BILLING_TERMS_CAPABILITY = 'northstar.billing:capability.terms';
export const billingPeriods = [
  'hour',
  // TIME-PRICE-1: a block of `blockHours` hours, always charged whole.
  'hourBlock',
  'day',
  'week',
  'fourWeek',
  'month',
] as const;
export type BillingPeriod = (typeof billingPeriods)[number];
/** The periods a length of time is stated in, without a rule of its own. */
export const lengthPeriods = [
  'hour',
  'day',
  'week',
  'fourWeek',
  'month',
] as const;
/** The most hours of a block: a longer one is a price per day. */
export const MOST_BLOCK_HOURS = 23;
const id = z.string().min(1).max(160);
const currency = z.enum(['CAD', 'USD', 'EUR']);
const period = z.enum(lengthPeriods);
const pricingWindow = z.enum([
  'day',
  'week',
  'fourWeek',
  'month',
  'serviceTerm',
  'calendarMonth',
]);
const proration = z.enum(['activeCoverage', 'none']);
const periodSlots = z.partialRecord(z.enum(billingPeriods), id);
const term = z.strictObject({ period, count: z.int().min(1).max(744) });
// B13: a discount reduces the base of its own line (after the minimum and
// the cap, before tax); the line stores the net, the discount is evidence.
// The rate names a percentage slot, so per-customer and price-list discounts
// come from the ordinary override tables. Absent, never null, when unused.
// An amount discount (s3a-ii-c) names a money slot: it is taken once per
// occurrence after quantity, never prorated, and clamped so the net is at
// least zero. It is refused on time, whose line is one cumulative occurrence.
const percentOff = z.strictObject({
  kind: z.literal('percent'),
  rate: id,
  reason: id,
});
const discount = z
  .discriminatedUnion('kind', [
    percentOff,
    z.strictObject({ kind: z.literal('amount'), amount: id, reason: id }),
  ])
  .optional();
const common = { id, taxClassification: id };
// B2. Absent means arrears, so v2-v4 bytes replay unchanged; a plan that
// states timing on any component states it on every time and recurring fixed
// component. earlyEnd absent means keepPaidPeriod: no opened cycle is
// refunded. prorateAndRefund (CREDIT-AHEAD-1, time only): once the service has
// ended, an opened cycle is no floor any more, and the part of it that is
// billed and not used is given back by a credit note a person issues.
const timed = z.strictObject({
  when: z.enum(['advance', 'arrears']),
  earlyEnd: z.enum(['keepPaidPeriod', 'prorateAndRefund']).optional(),
});
const timing = timed.optional();
const cadence = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('anniversary'),
    months: z.int().min(1).max(120),
  }),
  z.strictObject({
    kind: z.literal('fixedDays'),
    days: z.int().min(1).max(3660),
  }),
  z.strictObject({
    kind: z.literal('calendarMonth'),
    boundaryMinutes: z.int().min(0).max(1439),
  }),
]);
// BILL-AT-CAP-1: an invoice period is owed when it has ended, or already when
// the time so far costs what the whole period costs. Absent: when it ended.
const orWhen = z.literal('priceReached').optional();
const [anniversary, fixedDays, calendarMonth] = cadence.options;
const schedule = z.discriminatedUnion('kind', [
  anniversary.extend({ orWhen }),
  fixedDays.extend({ orWhen }),
  calendarMonth.extend({
    orWhen,
    // RHYTHM-CUSTOMER-1: the last day billed in each month; in a shorter month
    // its last one. Absent: the last day of every month.
    closingDay: z.int().min(1).max(30).optional(),
  }),
  z.strictObject({
    kind: z.literal('onServiceEnd'),
    // FEE-AT-28-1: or sooner, with the first bill of the time it belongs to.
    orWith: z.literal('firstTimeBill').optional(),
  }),
]);
const component = z.discriminatedUnion('kind', [
  z.strictObject({
    ...common,
    kind: z.literal('time'),
    base: z.literal('serviceInterval'),
    stage: z.literal('beforeMinimum'),
    rates: periodSlots,
    // TIME-PRICE-1: how many hours `rates.hourBlock` buys; with it alone.
    blockHours: z.int().min(2).max(MOST_BLOCK_HOURS).optional(),
    minimumMoney: id.optional(),
    minimumDuration: z
      .strictObject({ period, count: z.int().min(1).max(744) })
      .optional(),
    minimumScope: z.enum(['perEnrollment', 'perPricingWindow']).optional(),
    // A money slot, or a whole multiple of an offered rate ("2 x weekly").
    cap: z
      .union([
        id,
        z.strictObject({ rate: period, times: z.int().min(1).max(1000) }),
      ])
      .optional(),
    partialTime: z.enum(['wholeStarted', 'prorateShortestTail']).optional(),
    // How offered rates combine to cover a pricing window's active time.
    // Absent is bestPrice, the least exact price of any cover (calculation
    // v2/v3 behaviour). ladder fills whole blocks from the longest rate down;
    // capAtNextTier never lets the shorter rates exceed one more block of the
    // rate above. prorate charges the longest rate one whole block of which
    // fits, pro rata for the whole active time.
    combination: z
      .discriminatedUnion('rule', [
        z.strictObject({ rule: z.literal('bestPrice') }),
        z.strictObject({
          rule: z.literal('ladder'),
          capAtNextTier: z.boolean(),
        }),
        z.strictObject({ rule: z.literal('prorate') }),
      ])
      .optional(),
    // Per offered rate: is a final, partly used block charged whole or pro
    // rata? Absent rates are whole under bestPrice and ladder, and pro rata
    // under prorate.
    partial: z.partialRecord(period, z.enum(['whole', 'prorate'])).optional(),
    // PRICE-DAYS-1: what a share of a price is counted in. Absent: the time
    // used, to the millisecond, as every rule approved before was billed.
    partialBy: z.literal('startedDays').optional(),
    timing,
    discount,
  }),
  z.strictObject({
    ...common,
    kind: z.literal('fixed'),
    base: z.literal('enrollment'),
    stage: z.literal('afterCapBeforeTax'),
    amount: id,
    // The amount is per unit of the service's one commercial quantity.
    perQuantity: z.literal(true).optional(),
    timing,
    // A minimum charge from the agreed start (B2, calculation v5): when the
    // service ends before the term has elapsed, the fee for the cycles up to
    // the term's end falls due at the service end. Recurring fees only.
    minimumTerm: term.optional(),
    discount,
    occurrence: z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('oneOff'),
        at: z.enum(['serviceStart', 'serviceEnd']),
      }),
      z.strictObject({
        kind: z.literal('recurring'),
        cadence,
        fixedFeeDuringPause: z.enum(['suspend', 'continue']).optional(),
        feeProration: proration.optional(),
      }),
    ]),
  }),
  z.strictObject({
    ...common,
    kind: z.literal('meter'),
    stage: z.literal('afterCapBeforeTax'),
    streamId: id,
    unit: id,
    overageRate: id,
    allowanceProration: proration.optional(),
    discount,
    allowanceBasis: z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('perCycle'), quantity: id }),
      z.strictObject({ kind: z.literal('perPricingWindow'), quantity: id }),
      z.strictObject({
        kind: z.literal('perBilledPeriod'),
        timeComponent: id,
        quantities: periodSlots,
      }),
    ]),
  }),
  // The reserved percentage row (ADR-0083): a rate on one earlier
  // component's line, before tax. gross is that line after its minimum, cap,
  // proration and quantity; net is after its discount. No default stage, and
  // tax is never a base. It mirrors its base's occurrences and timing.
  z.strictObject(
    {
      ...common,
      kind: z.literal('percentage'),
      stage: z.literal('afterCapBeforeTax'),
      rate: id,
      base: z.strictObject({
        componentId: id,
        stage: z.enum(['gross', 'net']),
      }),
    },
    {
      error: (issue) =>
        issue.code === 'unrecognized_keys'
          ? `A percentage is charged on the whole of one component and holds no ${issue.keys.join(' or ')}: a minimum could bill it where nothing else is billed, a maximum does not say for which bill it counts, and a part of the lines has no amount of its own`
          : undefined,
    },
  ),
]);
/** Where a record type's name is read: its own exact get and one text field. */
const named = { entityId: id, queryId: id, nameFieldId: id };
const PricedBySchema = z
  .strictObject({
    item: z
      .strictObject({
        source: z.discriminatedUnion('kind', [
          z.strictObject({ kind: z.literal('booked'), slotId: id }),
          z.strictObject({ kind: z.literal('link'), relationId: id }),
        ]),
        ...named,
      })
      .optional(),
    group: z
      .strictObject({
        /** On the item, when there is one; else on the billed record. */
        relationId: id,
        ...named,
      })
      .optional(),
    // A price a set leaves out is not charged. `fromList`: it is taken from
    // the price list, or the price for everyone, instead.
    gaps: z.literal('fromList').optional(),
  })
  .refine((by) => by.item ?? by.group, 'Prices by nothing');
export type BillingPricedBy = z.infer<typeof PricedBySchema>;
export const BillingPlanSchema = z
  .strictObject({
    schemaVersion: z.literal('v6'),
    id,
    version: id,
    currency,
    serviceUnit: id,
    schedule,
    // `serviceTerm` (RATE-START-1): one continuous window for the whole time,
    // from the first charged moment. `calendarMonth` (PRICE-DAYS-1): each month
    // of the calendar, for a price per month alone.
    pricingWindow: pricingWindow.optional(),
    bindings: z
      .strictObject({
        quoteQueryId: id,
        evidenceQueryId: id,
        // Historical declarations parse so the compiler can explain their refusal.
        evidenceFieldId: id.optional(),
        agreedInterval: z
          .strictObject({
            customerFieldId: id,
            currencyFieldId: id,
            startFieldId: id,
            endFieldId: id,
            // A required number on the billed record: its commercial quantity.
            quantityFieldId: id.optional(),
            zone: z.string().min(1).max(100),
          })
          .optional(),
        arrearsSource: z
          .discriminatedUnion('kind', [
            z.strictObject({ kind: z.literal('agreedInterval') }),
            z.strictObject({
              kind: z.literal('periodMeter'),
              streamId: id,
              unit: id,
              openingReadingFieldId: id,
              closingReadingFieldId: id,
              openingInstantFieldId: id,
              closingInstantFieldId: id,
            }),
            // Persisted at reader 45 before the protocol existed. Read through
            // the replay rule below, never rewritten: rate tables are keyed
            // by the plan digest.
            z.strictObject({
              kind: z.literal('bookingActuals'),
              queryId: id,
              slotId: id,
            }),
            z.strictObject({
              kind: z.literal('evidenceQuery'),
              queryId: id,
              protocol: z.literal(SERVICE_USE_PROTOCOL),
              subjectId: id,
              // Absent keeps calculation v3: the agreed end still closes the
              // service and only use inside it is rated. agreedEnd keeps the
              // service open to the agreed end; actualEnd ends it at the last
              // return. A minimum term in periods from service start holds
              // the service end at least that late. Committed time runs from
              // the LAST RETURN to the service end: time before the first
              // pickup and gaps between legs are not committed.
              earlyReturn: z
                .strictObject({
                  bill: z.enum(['agreedEnd', 'actualEnd']),
                  minimumTerm: z
                    .strictObject({ period, count: z.int().min(1).max(744) })
                    .optional(),
                })
                .optional(),
              // EARLY-OUT-1: a hand-over before the agreed start. Absent, the
              // charges are refused until the start is changed. agreedStart
              // charges nothing before the agreed start; handOver starts the
              // whole service, its billing periods included, at the hand-over.
              earlyHandOver: z.enum(['agreedStart', 'handOver']).optional(),
            }),
          ])
          .optional(),
        // BILLING-G8: cumulative readings of each meter stream, as reading
        // and instant field pairs on the billed record (pickup, checkpoints,
        // return). A pair with either value empty is not a reading yet.
        meterReadings: z
          .array(
            z.strictObject({
              streamId: id,
              unit: id,
              readings: z
                .array(
                  z.strictObject({ readingFieldId: id, instantFieldId: id }),
                )
                .min(1)
                .max(16),
            }),
          )
          .min(1)
          .max(8)
          .optional(),
        // s3b: Generate charges drafts this plan's due charges as lines of a
        // declared receivable document type with lines (resolved by the
        // compiler, never by name). Absent keeps every earlier plan's bytes.
        // BILLING-SUPPLY-SEAM: each component's line classifications, by
        // component ID: the posting role (a stable role ID) and the tax code
        // (a literal catalog code, or a stored text field of the billed
        // record). The compiler checks them against the document type; the
        // tax code is the only tax input (taxClassification is a label).
        drafts: z
          .strictObject({
            generateOperationId: id,
            documentEntityId: id,
            lines: z
              .array(
                z.strictObject({
                  componentId: id,
                  roleId: id.optional(),
                  taxCode: z
                    .union([
                      z.strictObject({ code: id }),
                      z.strictObject({ fieldId: id }),
                      // SALES-TAX-T4A: the tax rules answer for this kind.
                      z.strictObject({ kind: z.string().min(1).max(120) }),
                    ])
                    .optional(),
                }),
              )
              .min(1)
              .max(32)
              .optional(),
            // RATE-CARD-1: an optional text field of the invoice's lines, in
            // which Generate writes which rates a time charge used and why.
            // Part of the plan's identity (billingPricingPlan keeps it, as 0084
            // does): it is chosen once, with the rule, before any price.
            wordsFieldId: id.optional(),
            // REPEAT-BILL-1: the daily run may prepare these drafts when they
            // are due. Not part of the plan's identity: it changes no amount.
            prepared: z.literal('whenDue').optional(),
            // SEVERAL-UNITS-1: the plan bills a line, and is drafted with the
            // record that line belongs to, by the record's own Generate:
            // `relationId` is the line's link to that record. `stages`: the
            // stages of the line in which it is billed; those of the record
            // are the condition of the Generate. Part of the plan's identity.
            within: z
              .strictObject({
                relationId: id,
                stages: z
                  .strictObject({
                    fieldId: id,
                    states: z.array(id).min(1).max(50),
                  })
                  .optional(),
              })
              .optional(),
          })
          .optional(),
        // PRICE-KIND-1: what the prices of this plan may differ by, by stable
        // ID. `item`: what a tracked role of the billed record hands over, or
        // a link of the record. `group`: a link of that item, or of the record
        // itself. Absent: one set of prices for everything, as before.
        pricedBy: PricedBySchema.optional(),
        // RHYTHM-CUSTOMER-1: whose own answer to "how often is it billed" comes
        // before the schedule of this plan: the billed record, then the one it
        // belongs to, then the customer.
        rhythm: z
          .strictObject({
            records: z.array(rhythmFieldsSchema(id)).min(1).max(2),
            customer: rhythmFieldsSchema(id),
            /** Only on a plan an answer was put on, never declared: what the
             * plan says itself, so its identity stays what it was. */
            company: z
              .strictObject({
                schedule,
                timing: z.record(id, timed),
              })
              .optional(),
          })
          .optional(),
        // TIME-PRICE-1: what ends the amounts this plan repeats, instead of the
        // agreed end. `onDay`: a date of the billed record, whose day is the
        // last one charged. `firstBack`, `allBack`: when the first, or the last,
        // of the things handed over for the record and its lines is back.
        serviceEnds: z
          .discriminatedUnion('kind', [
            z.strictObject({ kind: z.literal('onDay'), fieldId: id }),
            z.strictObject({ kind: z.literal('firstBack') }),
            z.strictObject({ kind: z.literal('allBack') }),
          ])
          .optional(),
        publishOperationId: id,
        overrideOperationId: id,
        assignmentOperationId: id,
        termsQueryId: id,
        termsFieldId: id,
      })
      .optional(),
    slots: z
      .array(
        z.discriminatedUnion('kind', [
          z.strictObject({
            id,
            kind: z.literal('money'),
            currency,
            scale: z.int().min(0).max(9),
          }),
          z.strictObject({
            id,
            kind: z.literal('quantity'),
            unit: id,
            scale: z.int().min(0).max(9),
          }),
          // A percentage, 0 to 100 (publishRateTable refuses more).
          z.strictObject({
            id,
            kind: z.literal('percentage'),
            scale: z.int().min(0).max(4),
          }),
        ]),
      )
      .min(1)
      .max(256),
    components: z.array(component).min(1).max(32),
  })
  .superRefine((plan, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: 'custom', message });
    const slots = new Map(plan.slots.map((s) => [s.id, s]));
    const used = new Set<string>();
    if (
      slots.size !== plan.slots.length ||
      new Set(plan.components.map((c) => c.id)).size !== plan.components.length
    )
      issue('Duplicate billing ID');
    for (const slot of slots.values())
      if (slot.kind === 'money' && slot.currency !== plan.currency)
        issue('Mixed billing currencies');
    function check(
      key: string,
      want: 'money' | 'percentage' | { unit: string } = 'money',
    ) {
      const slot = slots.get(key);
      if (
        !slot ||
        (typeof want === 'string'
          ? slot.kind !== want
          : slot.kind !== 'quantity' || slot.unit !== want.unit)
      )
        issue('Incompatible billing slot ' + key);
      used.add(key);
    }
    for (const c of plan.components) {
      if (c.kind === 'time') {
        if (!Object.keys(c.rates).length) issue('Missing time offer');
        for (const ref of Object.values(c.rates)) check(ref);
        if (c.minimumMoney) check(c.minimumMoney);
        if (typeof c.cap === 'string') check(c.cap);
        else if (c.cap && !c.rates[c.cap.rate])
          issue('A cap multiple must name an offered rate');
        if (Object.keys(c.partial ?? {}).some((p) => !(p in c.rates)))
          issue('A partial rule must name an offered rate');
        // A ladder charges a partial block only in its shortest offered rate;
        // a partial rule on a longer rate would be declared and never read.
        const shortest = billingPeriods.find((p) => p in c.rates);
        if (
          c.combination?.rule === 'ladder' &&
          Object.keys(c.partial ?? {}).some((p) => p !== shortest)
        )
          issue('Under ladder a partial rule names only the shortest rate');
        if (
          c.partialTime === 'prorateShortestTail' &&
          (c.combination || c.partial)
        )
          issue('partialTime is replaced by partial under a combination');
        for (const reason of startedDaysRefusals(c, plan.pricingWindow))
          issue(reason);
        for (const reason of hourBlockRefusals(c)) issue(reason);
      } else if (c.kind === 'fixed') check(c.amount);
      else if (c.kind === 'percentage') {
        check(c.rate, 'percentage');
        const base = plan.components.find((b) => b.id === c.base.componentId);
        // One earlier-stage base: never itself, another percentage or tax.
        if (!base || base.kind === 'percentage')
          issue('A percentage names one non-percentage component as its base');
        continue;
      } else {
        check(c.overageRate);
        const basis = c.allowanceBasis;
        if (basis.kind === 'perBilledPeriod') {
          const time = plan.components.find(
            (t) => t.id === basis.timeComponent,
          );
          if (
            time?.kind !== 'time' ||
            Object.keys(time.rates).sort().join() !==
              Object.keys(basis.quantities).sort().join()
          )
            issue('Allowance must name every offer of one time component');
          for (const ref of Object.values(basis.quantities))
            check(ref, { unit: c.unit });
        } else check(basis.quantity, { unit: c.unit });
      }
      if (c.discount?.kind === 'percent') check(c.discount.rate, 'percentage');
      else if (c.discount) {
        check(c.discount.amount);
        // "Once per what" is ambiguous on the cumulative time line.
        if (c.kind === 'time')
          issue('An amount discount applies to a fee or a meter, not to time');
        // A meter's occurrence is its allowance period: per pricing window,
        // CAD 10 off over 30 day windows would take 300.00 off a monthly
        // invoice. Refused until the owner rules on per-window amounts.
        if (c.kind === 'meter' && c.allowanceBasis.kind !== 'perCycle')
          issue('An amount discount on a meter needs a perCycle allowance');
      }
    }
    if (used.size !== slots.size) issue('Unused or unknown billing slots');
    if (hasBillingPriceReached(plan))
      for (const reason of priceReachedRefusals(plan)) issue(reason);
    if (billedWithTime(plan))
      for (const reason of withTimeRefusals(plan)) issue(reason);
    if (plan.bindings?.rhythm)
      for (const reason of rhythmRefusals(plan)) issue(reason);
    if (plan.bindings?.serviceEnds)
      for (const reason of serviceEndsRefusals(plan)) issue(reason);
    // BILLING-G8: every declared reading stream is one meter's stream and
    // unit, and every meter beside readings has its stream declared.
    const readings = plan.bindings?.meterReadings;
    if (readings) {
      const meters = plan.components.filter((c) => c.kind === 'meter');
      const key = (s: { streamId: string; unit: string }) =>
        JSON.stringify([s.streamId, s.unit]);
      const declared = new Set(readings.map(key));
      if (
        declared.size !== readings.length ||
        new Set(readings.map((r) => r.streamId)).size !== readings.length ||
        readings.some((r) => !meters.some((m) => key(m) === key(r))) ||
        meters.some((m) => !declared.has(key(m)))
      )
        issue('Meter readings declare each meter stream once');
      // A periodMeter record is one cycle's readings: two meter sources.
      if (plan.bindings?.arrearsSource?.kind === 'periodMeter')
        issue('Meter readings replace a period meter source');
    }
    // Calculation v5 (B2 timing, then the s3a-ii-b pricing keys). Only a
    // recurring fixed fee bills in advance; every other admitted key is rated.
    // Any v5 key requires stated timing (no implicit timing under v5).
    if (hasBillingV5Keys(plan)) {
      const arrears = plan.bindings?.arrearsSource;
      const source = arrears?.kind;
      for (const c of plan.components) {
        if (c.kind === 'meter' || c.kind === 'percentage') continue;
        if (c.kind === 'time' && c.minimumDuration)
          minimumFits(c.minimumDuration, plan.pricingWindow ?? 'month');
        const t = c.timing;
        if (c.kind === 'fixed' && c.occurrence.kind === 'oneOff') {
          if (t) issue('A one-off fee has no billing timing');
          // A one-off is due once; a term has no cycles to hold.
          if (c.minimumTerm) issue('A one-off fee has no minimum term');
          continue;
        }
        // Two forms for one rule: the fee's term and the early-return term
        // would each hold a different end (the read's amendment 6 keeps the
        // early-return form admitted on its own).
        if (
          c.kind === 'fixed' &&
          c.minimumTerm &&
          arrears?.kind === 'evidenceQuery' &&
          arrears.earlyReturn?.minimumTerm
        )
          issue('A plan states one minimum term form');
        // A minimum term charges exactly the term, prorated, never more
        // (ruling 2026-11-28). feeProration none would bill a partly held
        // cycle whole, so it refuses beside either term form on a fee.
        if (
          c.kind === 'fixed' &&
          c.occurrence.kind === 'recurring' &&
          c.occurrence.feeProration === 'none' &&
          (c.minimumTerm ||
            (t?.when === 'advance' &&
              arrears?.kind === 'evidenceQuery' &&
              arrears.earlyReturn?.minimumTerm))
        )
          issue('A minimum term prorates its last cycle');
        if (!t) {
          issue(
            'A plan that states billing timing states it on every component',
          );
          continue;
        }
        if (t.earlyEnd === 'prorateAndRefund' && c.kind !== 'time')
          issue(
            'Only a time price can give back what was not used: a fee names no cheaper price for fewer days',
          );
        if (
          t.earlyEnd === 'prorateAndRefund' &&
          arrears?.kind === 'evidenceQuery' &&
          arrears.earlyReturn?.bill === 'agreedEnd'
        )
          issue(
            'A rule that charges an early return to the agreed end has nothing to give back',
          );
        if (t.when !== 'advance') {
          // keepPaidPeriod governs an opened advance cycle; arrears never
          // opens one, so the rule would be declared and never read.
          if (t.earlyEnd !== undefined)
            issue('An early-end rule applies only to an advance component');
          continue;
        }
        // Suspending an advance fee during a pause would need a refund.
        if (
          c.kind === 'fixed' &&
          c.occurrence.kind === 'recurring' &&
          c.occurrence.fixedFeeDuringPause !== 'continue'
        )
          issue('An advance fee continues during a pause');
        if (c.kind === 'time') {
          // Advance time is billed per invoice cycle (s3a-ii-c): it needs
          // cycles, and an allowance earned per billed block would earn on
          // blocks not yet elapsed.
          if (plan.schedule.kind === 'onServiceEnd')
            issue('Advance time requires an invoice cadence');
          // A per-window minimum would charge a whole window's minimum on a
          // window the floor only touches because a cycle ends inside it
          // (review note 2): never more than the term.
          if (c.minimumScope === 'perPricingWindow')
            issue('Advance time takes an enrollment minimum');
          if (
            plan.components.some(
              (m) =>
                m.kind === 'meter' &&
                m.allowanceBasis.kind === 'perBilledPeriod' &&
                m.allowanceBasis.timeComponent === c.id,
            )
          )
            issue('A billed-period allowance cannot name advance time');
        }
        if (source === undefined || source === 'periodMeter')
          issue('Advance billing requires an interval or service-use source');
        // Without a declared early return, service use holds the service
        // open to the agreed end, so cycles after a return would keep
        // opening at the full rate (no commitment was declared). The
        // persisted reader-45 form declares none either.
        else if (
          source !== 'agreedInterval' &&
          !(arrears?.kind === 'evidenceQuery' && arrears.earlyReturn)
        )
          issue('Advance on service use requires a declared early return');
      }
    }
    // A minimum duration is priced inside one pricing window (cover.ts), so
    // one that can never fit any window would refuse every review. Only the
    // certain cases refuse here; month lengths decide the rest at rating.
    function minimumFits(
      duration: { period: Exclude<BillingPeriod, 'hourBlock'>; count: number },
      window: z.infer<typeof pricingWindow>,
    ) {
      // A continuous window has no length to exceed; a calendar month takes no
      // minimum duration at all (`startedDaysRefusals`).
      if (window === 'serviceTerm' || window === 'calendarMonth') return;
      const longestWindowDays = { day: 1, week: 7, fourWeek: 28, month: 31 }[
        window
      ];
      const fits =
        duration.period === 'hour'
          ? duration.count <= (longestWindowDays + 1) * 24
          : duration.count *
              { day: 1, week: 7, fourWeek: 28, month: 28 }[duration.period] <=
            longestWindowDays;
      if (!fits) issue('A minimum duration can never fit its pricing window');
    }
  });
type TimeTerms = Extract<z.infer<typeof component>, { kind: 'time' }>;
/** The offered prices a time component charges a share of, longest last. */
export function sharedPeriods(
  c: Pick<TimeTerms, 'rates' | 'combination' | 'partial' | 'partialTime'>,
): readonly BillingPeriod[] {
  const offered = billingPeriods.filter((p) => c.rates[p] !== undefined);
  return offered.filter((p, k) => {
    // A block of hours is never charged by its share.
    if (p === 'hourBlock') return false;
    const declared = c.partial?.[p];
    if (declared) return declared === 'prorate';
    return (
      c.combination?.rule === 'prorate' ||
      (k === 0 && c.partialTime === 'prorateShortestTail')
    );
  });
}
const longerThanADay = (p: BillingPeriod) =>
  p !== 'hour' && p !== 'hourBlock' && p !== 'day';
/**
 * PRICE-DAYS-1: why a time price may not count its share in started days, or
 * may not go by the calendar month. Asked of the declared values only, so a
 * rule approved before them is never asked.
 */
function startedDaysRefusals(
  c: TimeTerms,
  window: string | undefined,
): string[] {
  const out: string[] = [];
  const shared = sharedPeriods(c);
  if (c.partialBy) {
    if (!shared.some(longerThanADay))
      out.push(
        'Only a share of a price for a week, 4 weeks or a month is counted in started days: this rule charges no such share',
      );
    if (c.partial?.hour === 'prorate' || c.partial?.day === 'prorate')
      out.push(
        'A share of a price is counted in started days, so an hour or a day that has started is charged whole: a price for an hour or a day has no share',
      );
    if (window !== 'serviceTerm' && window !== 'calendarMonth')
      out.push(
        'A share of a price counts started days from the hand-over, so the whole time is priced as one stretch (serviceTerm), or a price per month alone by the calendar month (calendarMonth): in weeks or months of their own a day at each edge would count twice',
      );
  }
  if (window === 'calendarMonth') {
    if (Object.keys(c.rates).join() !== 'month')
      out.push(
        'The calendar month is for a price per month alone: beside a shorter price a month runs from the day it begins, as a part of the cheapest combination',
      );
    else if (!c.partialBy || !shared.includes('month'))
      out.push(
        'A price per month by the calendar charges a month that is not whole by its started days',
      );
    if (c.minimumDuration)
      out.push(
        'A least time does not go with a price by the calendar month, whose first month can be shorter than it: give a least amount instead',
      );
  }
  return out;
}
/** TIME-PRICE-1: why a plan may not say what ends it. Only amounts that repeat
 * have periods to stop at such a moment; time ends when it is over by itself. */
function serviceEndsRefusals(plan: {
  readonly components: readonly z.infer<typeof component>[];
  readonly bindings?:
    | { readonly arrearsSource?: { readonly kind: string } | undefined }
    | undefined;
}): string[] {
  const out: string[] = [];
  const fees = plan.components.filter((c) => c.kind !== 'percentage');
  if (fees.some((c) => c.kind !== 'fixed' || c.occurrence.kind !== 'recurring'))
    out.push(
      'Only a rule of amounts that repeat says when they end: time is charged while it lasts, and what is charged once has no end',
    );
  if (fees.some((c) => c.kind === 'fixed' && c.minimumTerm))
    out.push('A rule that says when its amounts end has no minimum term');
  if (plan.bindings?.arrearsSource?.kind !== 'agreedInterval')
    out.push(
      'A rule that says when its amounts end counts from the agreed start of the record',
    );
  return out;
}
/** TIME-PRICE-1: why a rule may not hold a price for a block of hours. */
function hourBlockRefusals(c: TimeTerms): string[] {
  if ((c.rates.hourBlock === undefined) !== (c.blockHours === undefined))
    return ['A price for a block of hours says how many hours it buys'];
  if (c.blockHours === undefined) return [];
  const out: string[] = [];
  if (c.combination && c.combination.rule !== 'bestPrice')
    out.push(
      'A price for a block of hours is one of several prices of which the cheapest combination is charged',
    );
  if (c.partialTime === 'prorateShortestTail' || c.partial)
    out.push(
      'A block of hours that has started is charged whole, and so is every other price beside it',
    );
  return out;
}
/**
 * PRICE-DAYS-1: what the owner decided on 25 December 2026, asked only of a
 * plan that a change now being saved brings in. A plan recorded before is read,
 * compiled and billed as it always was, and is never asked.
 */
export function newPlanShareProblem(plan: {
  readonly pricingWindow?: string | undefined;
  readonly components: readonly z.infer<typeof component>[];
}): string | null {
  for (const c of plan.components) {
    if (c.kind !== 'time') continue;
    const monthly = Object.keys(c.rates).join() === 'month';
    if (monthly && plan.pricingWindow !== 'calendarMonth')
      return 'A price per month alone goes by the days of the calendar month. State pricingWindow calendarMonth, and on the time price partial {month: prorate} and partialBy startedDays.';
    const shared = sharedPeriods(c);
    if (shared.some(longerThanADay) && !c.partialBy)
      return 'A share of a price counts started days, never the time to the minute. State partialBy startedDays beside it, with pricingWindow serviceTerm.';
    // A share of an hour is no share of a longer price: it stays as it was.
    if (!c.partialBy && shared.includes('day'))
      return 'A day that has started is charged whole. Leave out what charges a share of it: partial, partialTime or the prorate combination.';
  }
  return null;
}
/** The same of a whole design: the first plan `next` holds and `live` does not
 * that is not in the owner's way, by its name and version. */
export function newShareProblem(live: object, next: object): string | null {
  const nameOf = (plan: unknown) =>
    isRecord(plan) ? JSON.stringify([plan.id, plan.version]) : '';
  const plansOf = (design: unknown): readonly unknown[] =>
    isRecord(design) && Array.isArray(design.billingPlans)
      ? design.billingPlans
      : [];
  const known = new Set(plansOf(live).map(nameOf));
  for (const plan of plansOf(next)) {
    if (known.has(nameOf(plan))) continue;
    const reason = newPlanShareProblem(
      plan as Parameters<typeof newPlanShareProblem>[0],
    );
    if (reason)
      return `Rate plan ${String((plan as { id: unknown }).id)}: ${reason}`;
  }
  return null;
}
/**
 * BILL-AT-CAP-1: why a plan may not bill a period before it has ended. The
 * setting rests on one fact: with every price fixed on the day the time
 * begins, and the cheapest combination of whole blocks, more time never costs
 * less. So once the time so far costs what the whole period costs, nothing
 * that happens later in the period changes it. What breaks that fact is
 * refused, and so is what the words of the bill could not account for.
 */
function priceReachedRefusals(plan: {
  readonly pricingWindow?: string | undefined;
  readonly components: readonly z.infer<typeof component>[];
  readonly bindings?:
    { readonly arrearsSource?: object | undefined } | undefined;
}): string[] {
  const start = 'Billing as soon as the price is reached ';
  const out: string[] = [];
  const refuse = (reason: string) => out.push(start + reason);
  if (plan.pricingWindow !== 'serviceTerm')
    refuse(
      'needs the whole time priced as one stretch: in months or weeks of their own, a new price can still arrive before the period ends',
    );
  if (plan.bindings && !plan.bindings.arrearsSource)
    refuse('needs a rule that bills each period in turn');
  const source = plan.bindings?.arrearsSource;
  if (
    source &&
    'earlyReturn' in source &&
    isRecord(source.earlyReturn) &&
    source.earlyReturn.minimumTerm !== undefined
  )
    refuse(
      'does not go with a minimum: the bill could not say which price was reached',
    );
  // FEE-28-1: a percentage of a final amount is final too, and it is on the
  // same bill as that amount. Another percentage as its base is refused above.
  const [c, ...more] = plan.components.filter((c) => c.kind !== 'percentage');
  if (more.length || c?.kind !== 'time') {
    refuse(
      'is for a rule of time prices, and percentages of them, only: metered use is not known before the period ends, and a fee of a fixed amount is a rule of its own',
    );
    return out;
  }
  if (Object.keys(c.rates).length < 2)
    refuse('needs several time prices, of which the cheapest is charged');
  if (c.timing?.when === 'advance')
    refuse('does not go with time billed in advance, which is billed earlier');
  if (
    (c.combination && c.combination.rule !== 'bestPrice') ||
    c.partial ||
    c.partialTime === 'prorateShortestTail'
  )
    refuse(
      'needs the cheapest combination of whole started periods: under any other way of adding prices up, more time can cost less, or the price moves with every minute',
    );
  if (c.minimumMoney || c.minimumDuration)
    refuse(
      'does not go with a minimum: the bill could not say which price was reached',
    );
  if (c.cap)
    refuse(
      'does not go with a cap, which is for the whole time and not for each period',
    );
  if (c.discount)
    refuse(
      'does not go with a discount: the bill could not say which price was reached',
    );
  return out;
}

/**
 * FEE-AT-28-1: why a plan may not be billed with the first bill of its time.
 * What is charged once at the start is known from the start, so it can stand on
 * any bill; every other charge grows, or is known only when something is over.
 */
function withTimeRefusals(plan: {
  readonly components: readonly z.infer<typeof component>[];
  readonly bindings?:
    | {
        readonly arrearsSource?: { readonly kind: string } | undefined;
        readonly rhythm?: object | undefined;
      }
    | undefined;
}): string[] {
  const start = 'Billing with the first bill of the time ';
  const out: string[] = [];
  if (
    plan.components.some(
      (c) =>
        c.kind !== 'fixed' ||
        c.occurrence.kind !== 'oneOff' ||
        c.occurrence.at !== 'serviceStart',
    )
  )
    out.push(
      start +
        'is for a rule of amounts charged once, at the start: time, metered use, a percentage or an amount that repeats has bills of its own, and what is charged at the end is not known before it',
    );
  if (
    plan.bindings &&
    (!plan.bindings.arrearsSource ||
      plan.bindings.arrearsSource.kind === 'periodMeter')
  )
    out.push(start + 'needs a rule that follows the agreed or the actual time');
  if (plan.bindings?.rhythm)
    out.push(
      start +
        'follows the rules of that time, so how often it is billed is said there',
    );
  return out;
}

export const BillingPlansSchema = z
  .array(BillingPlanSchema)
  .min(1)
  .max(32)
  .superRefine((plans, ctx) => {
    if (
      new Set(plans.map((p) => JSON.stringify([p.id, p.version]))).size !==
      plans.length
    )
      ctx.addIssue({ code: 'custom', message: 'Duplicate rate plan version' });
  });
export type AuthoredBillingPlan = z.infer<typeof BillingPlanSchema>;
export type { BillingPlan, TimeComponent } from './billing-normalization.js';
export type BillingSchedule = z.infer<typeof schedule>;
const rateValues = z.record(
  id,
  z.string().regex(/^(0|[1-9]\d{0,17})(\.\d{1,9})?$/u),
);
export const BillingRateTableSchema = z.strictObject({
  schemaVersion: z.literal('northstar.billing-rate-table/v1'),
  version: id,
  planDigest: z.string().regex(/^[a-f0-9]{64}$/u),
  currency,
  effectiveFrom: z.iso.datetime(),
  effectiveEnd: z.iso.datetime().optional(),
  selector: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('base') }),
    z.strictObject({ kind: z.literal('customer'), customerId: id }),
    z.strictObject({ kind: z.literal('priceList'), listId: id }),
    // PRICE-KIND-1, only for a plan with `bindings.pricedBy`.
    z.strictObject({ kind: z.literal('record'), recordId: id }),
    z.strictObject({ kind: z.literal('item'), itemId: id }),
    z.strictObject({ kind: z.literal('group'), groupId: id }),
    z.strictObject({
      kind: z.literal('customerItem'),
      customerId: id,
      itemId: id,
    }),
    z.strictObject({
      kind: z.literal('customerGroup'),
      customerId: id,
      groupId: id,
    }),
    z.strictObject({ kind: z.literal('listGroup'), listId: id, groupId: id }),
  ]),
  values: rateValues,
  // PRICE-KIND-1, only on one record's prices: what was on the record when
  // they were agreed (they are for that and nothing else), that they are
  // taken back from their first day on, and the percentage
  // and the prices it was taken off. The values must be exactly that.
  agreedFor: z
    .strictObject({ itemId: id.optional(), groupId: id.optional() })
    .optional(),
  takenBack: z.literal(true).optional(),
  agreed: z
    .strictObject({
      percentOff: z.string().regex(/^(0|[1-9]\d{0,2})(\.\d{1,4})?$/u),
      before: rateValues,
    })
    .optional(),
});
export type BillingRateTable = z.infer<typeof BillingRateTableSchema>;

export const BillingListAssignmentSchema = z
  .strictObject({
    schemaVersion: z.literal('northstar.billing-list-assignment/v1'),
    customerId: id,
    listId: id,
    revision: id,
    priority: z.int(),
    effectiveFrom: z.iso.datetime({ precision: 3 }),
    effectiveEnd: z.iso.datetime({ precision: 3 }).optional(),
  })
  .refine(
    (a) => !a.effectiveEnd || a.effectiveEnd > a.effectiveFrom,
    'Invalid list assignment interval',
  );

/**
 * RHYTHM-CUSTOMER-1: the plan as it is billed for one record, whose own answer,
 * or its customer's, is `answer`. Only when time is billed changes: the
 * schedule, and whether its time is billed ahead. What the plan says itself is
 * kept beside it, so prices, charges and pins of the plan stay its own.
 */
export function withRhythm<P extends AuthoredBillingPlan>(
  plan: P,
  answer: RhythmSay,
): P {
  const rhythm = plan.bindings?.rhythm;
  if (!rhythm) return plan;
  // Where nobody is asked whether ahead, the plan's own terms stay; asked and
  // left empty is not ahead. What is done at the end is never ahead.
  const ahead =
    answer.kind !== 'done' &&
    (rhythm.customer.aheadFieldId === undefined ? undefined : answer.ahead);
  const own = plan.schedule;
  const schedule: BillingSchedule =
    answer.kind === 'done'
      ? { kind: 'onServiceEnd' }
      : answer.kind === 'month'
        ? {
            kind: 'calendarMonth',
            boundaryMinutes: 0,
            ...(answer.day <= 30 && { closingDay: answer.day }),
          }
        : // The plan's own number of days is the plan's own rule, whole: also
          // "or as soon as its price is reached".
          own.kind === 'fixedDays' && own.days === answer.days && !ahead
          ? own
          : { kind: 'fixedDays', days: answer.days };
  const timing: Record<string, z.infer<typeof timed>> = {};
  const components = plan.components.map((c) => {
    if (c.kind !== 'time') return c;
    if (c.timing) timing[c.id] = c.timing;
    if (ahead === undefined || (!ahead && !c.timing)) return c;
    return {
      ...c,
      timing: !ahead
        ? { when: 'arrears' as const }
        : c.timing?.when === 'advance'
          ? c.timing
          : {
              when: 'advance' as const,
              earlyEnd: 'prorateAndRefund' as const,
            },
    };
  });
  return {
    ...plan,
    schedule,
    components,
    bindings: {
      ...plan.bindings,
      rhythm: { ...rhythm, company: { schedule: plan.schedule, timing } },
    },
  };
}

/** Why a plan could not be billed under every answer it lets a record or a
 * customer give, in the plan's own words; null: it can. Asked when it is
 * designed, so no answer typed later is refused by the calculation. */
export function rhythmProblem(plan: AuthoredBillingPlan): string | null {
  const rhythm = plan.bindings?.rhythm;
  if (!rhythm) return null;
  if (rhythm.company) return 'What the plan says itself is never declared';
  const ahead = rhythm.customer.aheadFieldId !== undefined;
  if (rhythm.records.some((one) => (one.aheadFieldId !== undefined) !== ahead))
    return 'Everybody asked how often it is billed can say the same things';
  for (const answer of [
    { kind: 'days', days: 28, ahead: false },
    { kind: 'month', day: 15, ahead: false },
    { kind: 'done', ahead: false },
    ...(ahead ? [{ kind: 'days', days: 28, ahead: true } as const] : []),
  ] as const) {
    const read = BillingPlanSchema.safeParse(withRhythm(plan, answer));
    if (!read.success)
      return read.error.issues[0]?.message ?? 'A plan that cannot be billed';
  }
  return null;
}

type ArrearsSource = NonNullable<
  NonNullable<AuthoredBillingPlan['bindings']>['arrearsSource']
>;
export type BillingEvidenceQuery = Extract<
  ArrearsSource,
  { kind: 'evidenceQuery' }
>;

/** The service-use evidence source a plan reads, if any. Replay rule: the
 * provider-named declaration persisted at reader 45 reads as the service-use
 * protocol with its slot as the subject, so its bytes, digest, reader and
 * calculation stay what they were. */
export function billingEvidenceQuery(
  source: ArrearsSource | undefined,
): BillingEvidenceQuery | undefined {
  if (
    !source ||
    source.kind === 'agreedInterval' ||
    source.kind === 'periodMeter'
  )
    return undefined;
  if (source.kind === 'evidenceQuery') return source;
  return {
    kind: 'evidenceQuery',
    queryId: source.queryId,
    protocol: SERVICE_USE_PROTOCOL,
    subjectId: source.slotId,
  };
}

/** Whether a plan declares anything that needs calculation v4 and the rules
 * reader. Absent keys keep every earlier plan's bytes and floor. It reads the
 * stored JSON shape, so the release loader can ask it before parsing. */
export function hasBillingRules(plan: unknown): boolean {
  const record = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v);
  if (!record(plan)) return false;
  const bindings = record(plan.bindings) ? plan.bindings : {};
  const source = record(bindings.arrearsSource) ? bindings.arrearsSource : {};
  const interval = record(bindings.agreedInterval)
    ? bindings.agreedInterval
    : {};
  const components = Array.isArray(plan.components) ? plan.components : [];
  return (
    source.kind === 'evidenceQuery' ||
    interval.quantityFieldId !== undefined ||
    components.some(
      (c) =>
        record(c) &&
        (c.combination !== undefined ||
          c.partial !== undefined ||
          c.partialBy !== undefined ||
          record(c.cap) ||
          c.perQuantity !== undefined),
    )
  );
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Whether a plan states per-component timing (calculation v5 and the timing
 * reader). It reads the stored JSON shape, as hasBillingRules does. */
export function hasBillingTiming(plan: unknown): boolean {
  if (!isRecord(plan) || !Array.isArray(plan.components)) return false;
  return plan.components.some((c) => isRecord(c) && c.timing !== undefined);
}

/** Whether a plan declares a calculation v5 pricing key (the pricing reader):
 * a minimum term on a fixed fee, a discount, a percentage component or a
 * percentage slot. It reads the stored JSON shape, as hasBillingRules does. */
export function hasBillingPricing(plan: unknown): boolean {
  if (!isRecord(plan)) return false;
  const components = Array.isArray(plan.components) ? plan.components : [];
  const slots = Array.isArray(plan.slots) ? plan.slots : [];
  return (
    components.some(
      (c) =>
        isRecord(c) &&
        (c.kind === 'percentage' ||
          c.minimumTerm !== undefined ||
          c.discount !== undefined),
    ) || slots.some((s) => isRecord(s) && s.kind === 'percentage')
  );
}

/** Whether a plan bills a time component in advance (the advance-time
 * reader). It reads the stored JSON shape, as hasBillingRules does. */
export function hasBillingAdvanceTime(plan: unknown): boolean {
  if (!isRecord(plan) || !Array.isArray(plan.components)) return false;
  return plan.components.some(
    (c) =>
      isRecord(c) &&
      c.kind === 'time' &&
      isRecord(c.timing) &&
      c.timing.when === 'advance',
  );
}

/** Whether a plan gives back time billed in advance and not used (the
 * unused-time reader). It reads the stored JSON shape. */
export function hasBillingUnusedTimeCredit(plan: unknown): boolean {
  if (!isRecord(plan) || !Array.isArray(plan.components)) return false;
  return plan.components.some(
    (c) =>
      isRecord(c) &&
      isRecord(c.timing) &&
      c.timing.earlyEnd === 'prorateAndRefund',
  );
}

/** Whether a plan declares an amount discount (the advance-time reader, which
 * s3a-ii-c's slice f shares). It reads the stored JSON shape. */
export function hasBillingAmountDiscount(plan: unknown): boolean {
  if (!isRecord(plan) || !Array.isArray(plan.components)) return false;
  return plan.components.some(
    (c) => isRecord(c) && isRecord(c.discount) && c.discount.kind === 'amount',
  );
}

/** Whether a plan declares meter readings on its source (BILLING-G8, the
 * meter-readings reader). It reads the stored JSON shape. */
export function hasBillingMeterReadings(plan: unknown): boolean {
  return (
    isRecord(plan) &&
    isRecord(plan.bindings) &&
    plan.bindings.meterReadings !== undefined
  );
}

/** Whether a plan's charges are drafted as document lines (s3b). It reads
 * the stored JSON shape, as hasBillingRules does. */
export function hasBillingDrafts(plan: unknown): boolean {
  return (
    isRecord(plan) && isRecord(plan.bindings) && isRecord(plan.bindings.drafts)
  );
}

/** Whether a plan's drafts declare line classifications (the draft-lines
 * reader). It reads the stored JSON shape, as hasBillingDrafts does. */
export function hasBillingDraftLines(plan: unknown): boolean {
  return (
    isRecord(plan) &&
    isRecord(plan.bindings) &&
    isRecord(plan.bindings.drafts) &&
    plan.bindings.drafts.lines !== undefined
  );
}

/** Whether a plan's drafts name a field for the reason of each amount (the
 * line-words reader). It reads the stored JSON shape. */
export function hasBillingLineWords(plan: unknown): boolean {
  return (
    isRecord(plan) &&
    isRecord(plan.bindings) &&
    isRecord(plan.bindings.drafts) &&
    plan.bindings.drafts.wordsFieldId !== undefined
  );
}

/** Whether a plan's drafts may be prepared by the daily run (the prepared
 * reader). It reads the stored JSON shape. */
export function hasBillingPrepared(plan: unknown): boolean {
  return (
    isRecord(plan) &&
    isRecord(plan.bindings) &&
    isRecord(plan.bindings.drafts) &&
    plan.bindings.drafts.prepared !== undefined
  );
}

/** Whether a plan bills a line and is drafted with its record (the within
 * reader). It reads the stored JSON shape. */
export function hasBillingWithin(plan: unknown): boolean {
  return (
    isRecord(plan) &&
    isRecord(plan.bindings) &&
    isRecord(plan.bindings.drafts) &&
    plan.bindings.drafts.within !== undefined
  );
}

/** Whether how often a plan is billed may be said elsewhere, or its months end
 * with a day of their own (the rhythm reader). It reads the stored JSON shape. */
export function hasBillingRhythm(plan: unknown): boolean {
  return (
    isRecord(plan) &&
    ((isRecord(plan.bindings) && plan.bindings.rhythm !== undefined) ||
      (isRecord(plan.schedule) && plan.schedule.closingDay !== undefined))
  );
}

/** Whether a customer or a record may ask to be billed ahead under a plan. It
 * reads the stored JSON shape. */
const rhythmAhead = (plan: unknown): boolean =>
  isRecord(plan) &&
  isRecord(plan.bindings) &&
  isRecord(plan.bindings.rhythm) &&
  isRecord(plan.bindings.rhythm.customer) &&
  plan.bindings.rhythm.customer.aheadFieldId !== undefined;

/** Whether time under a plan can be billed ahead for one record or another, so
 * that what is not used has to be given back: its own terms say so, or whoever
 * says how often it is billed may. `hasBillingUnusedTimeCredit` says it of the
 * terms that apply to one record. */
export const mayGiveTimeBack = (plan: unknown): boolean =>
  hasBillingUnusedTimeCredit(plan) || rhythmAhead(plan);

/** The Generate charges operations of a release whose drafts may be prepared:
 * one price rule that says so is enough, because one press drafts them all. */
export function preparedGenerates(surface: unknown): readonly string[] {
  const plans = isRecord(surface) ? surface.billingPlans : undefined;
  return [
    ...new Set(
      (Array.isArray(plans) ? plans : [])
        .filter(hasBillingPrepared)
        .map((plan) =>
          String(
            (plan as { bindings: { drafts: { generateOperationId: unknown } } })
              .bindings.drafts.generateOperationId,
          ),
        ),
    ),
  ];
}

/** Whether a plan prices its time in one continuous window (the service-term
 * reader). It reads the stored JSON shape. */
export function hasBillingServiceTerm(plan: unknown): boolean {
  return isRecord(plan) && plan.pricingWindow === 'serviceTerm';
}

/** Whether a plan counts a share of a price in started days, or a month by
 * the calendar (the started-days reader). It reads the stored JSON shape. */
export function hasBillingStartedDays(plan: unknown): boolean {
  return (
    isRecord(plan) &&
    (plan.pricingWindow === 'calendarMonth' ||
      (Array.isArray(plan.components) &&
        plan.components.some((c) => isRecord(c) && c.partialBy !== undefined)))
  );
}

/** Whether a plan says what a hand-over before the agreed start charges from
 * (the early-start reader). It reads the stored JSON shape. */
export function hasBillingEarlyHandOver(plan: unknown): boolean {
  return (
    isRecord(plan) &&
    isRecord(plan.bindings) &&
    isRecord(plan.bindings.arrearsSource) &&
    plan.bindings.arrearsSource.earlyHandOver !== undefined
  );
}

/** Whether a plan says what its prices differ by (the priced-by reader). It
 * reads the stored JSON shape. */
export function hasBillingPricedBy(plan: unknown): boolean {
  return (
    isRecord(plan) &&
    isRecord(plan.bindings) &&
    plan.bindings.pricedBy !== undefined
  );
}

/** Whether a plan also bills a period as soon as its price is reached (the
 * price-reached reader). It reads the stored JSON shape. */
export function hasBillingPriceReached(plan: unknown): boolean {
  return (
    isRecord(plan) &&
    isRecord(plan.schedule) &&
    plan.schedule.orWhen !== undefined
  );
}

/** FEE-AT-28-1: whether a plan's fee goes with the first bill of the time it
 * belongs to (the with-time reader). It reads the stored JSON shape. */
export function billedWithTime(plan: unknown): boolean {
  return (
    isRecord(plan) &&
    isRecord(plan.schedule) &&
    plan.schedule.orWith !== undefined
  );
}

/** FEE-28-1: the percentages charged beside the time price of a plan that also
 * bills a period as soon as its price is reached, by their component IDs in
 * order; none for any other plan. It reads the stored JSON shape. */
export function reachedPercentages(plan: unknown): readonly string[] {
  return hasBillingPriceReached(plan) &&
    isRecord(plan) &&
    Array.isArray(plan.components)
    ? plan.components
        .flatMap((c) =>
          isRecord(c) && c.kind === 'percentage' ? [String(c.id)] : [],
        )
        .sort()
    : [];
}

/** Whether several plans share one Generate operation (the shared-generate
 * reader). It reads the stored JSON shape, as hasBillingDrafts does. */
export function hasSharedBillingGenerate(plans: readonly unknown[]): boolean {
  const seen = new Set<unknown>();
  for (const plan of plans) {
    if (!isRecord(plan) || !isRecord(plan.bindings)) continue;
    const drafts = plan.bindings.drafts;
    if (!isRecord(drafts)) continue;
    if (seen.has(drafts.generateOperationId)) return true;
    seen.add(drafts.generateOperationId);
  }
  return false;
}

/** TIME-PRICE-1: whether a plan has a price for a block of hours, or says what
 * ends its amounts (calculation v6 and the block reader). It reads the stored
 * JSON shape, as hasBillingRules does. */
export function hasBillingBlockKeys(plan: unknown): boolean {
  return (
    isRecord(plan) &&
    ((isRecord(plan.bindings) && plan.bindings.serviceEnds !== undefined) ||
      (Array.isArray(plan.components) &&
        plan.components.some((c) => isRecord(c) && c.blockHours !== undefined)))
  );
}

/** Whether a plan needs calculation v5: timing or a pricing key. */
export function hasBillingV5Keys(plan: unknown): boolean {
  return hasBillingTiming(plan) || hasBillingPricing(plan);
}

/** The calculation version and reader floor a set of stored plans requires.
 * `calculation` is undefined when no plan binds an agreed interval. A plan
 * whose roles read beyond the billed record (`roleBindings`, the surface
 * manifest's compiled reads) needs the role-source reader. */
export function billingReleaseTerms(
  plans: unknown,
  roleBindings: unknown = undefined,
) {
  const list = Array.isArray(plans) ? plans : [];
  const bound = (key: string) =>
    list.some((p) => isRecord(p) && isRecord(p.bindings) && p.bindings[key]);
  const agreed = bound('agreedInterval');
  const arrears = bound('arrearsSource');
  const rules = list.some(hasBillingRules);
  const timed = list.some(hasBillingV5Keys);
  const priced = list.some(hasBillingPricing);
  const advanceTime = list.some(
    (p) => hasBillingAdvanceTime(p) || hasBillingAmountDiscount(p),
  );
  const meterReadings = list.some(hasBillingMeterReadings);
  return {
    agreed,
    calculation: !agreed
      ? undefined
      : list.some(hasBillingBlockKeys)
        ? BILLING_BLOCK_CALCULATION
        : timed
          ? BILLING_TIMING_CALCULATION
          : rules
            ? BILLING_RULES_CALCULATION
            : arrears
              ? BILLING_CYCLE_CALCULATION
              : BILLING_CALCULATION_VERSION,
    floor: Math.max(
      Array.isArray(roleBindings) && roleBindings.length > 0
        ? BILLING_ROLE_SOURCE_READER
        : 0,
      hasSharedBillingGenerate(list)
        ? BILLING_SHARED_GENERATE_SURFACE_READER
        : 0,
      list.some((plan) => reachedPercentages(plan).length > 0)
        ? BILLING_REACHED_PERCENTAGE_SURFACE_READER
        : 0,
      list.some(hasBillingPriceReached)
        ? BILLING_PRICE_REACHED_SURFACE_READER
        : 0,
      list.some(hasBillingServiceTerm)
        ? BILLING_SERVICE_TERM_SURFACE_READER
        : 0,
      list.some(hasBillingPricedBy) ? BILLING_PRICED_BY_SURFACE_READER : 0,
      list.some(hasBillingStartedDays)
        ? BILLING_STARTED_DAYS_SURFACE_READER
        : 0,
      list.some(hasBillingEarlyHandOver)
        ? BILLING_EARLY_START_SURFACE_READER
        : 0,
      list.some(hasBillingPrepared) ? BILLING_PREPARED_SURFACE_READER : 0,
      list.some(hasBillingWithin) ? BILLING_WITHIN_SURFACE_READER : 0,
      list.some(hasBillingLineWords) ? BILLING_LINE_WORDS_SURFACE_READER : 0,
      list.some(hasBillingRhythm) ? BILLING_RHYTHM_SURFACE_READER : 0,
      list.some(billedWithTime) ? BILLING_WITH_TIME_SURFACE_READER : 0,
      list.some(hasBillingBlockKeys) ? BILLING_BLOCK_SURFACE_READER : 0,
      list.some(mayGiveTimeBack) ? BILLING_UNUSED_TIME_SURFACE_READER : 0,
      list.some(hasBillingDraftLines)
        ? BILLING_DRAFT_LINES_READER
        : list.some(hasBillingDrafts)
          ? BILLING_DRAFT_READER
          : 0,
      billingPlanFloor(
        agreed,
        arrears,
        rules,
        timed,
        priced,
        advanceTime,
        meterReadings,
      ),
    ),
  };
}

function billingPlanFloor(
  agreed: boolean,
  arrears: boolean,
  rules: boolean,
  timed: boolean,
  priced: boolean,
  advanceTime: boolean,
  meterReadings: boolean,
): number {
  return meterReadings
    ? BILLING_METER_READINGS_READER
    : advanceTime
      ? BILLING_ADVANCE_TIME_READER
      : priced
        ? BILLING_PRICING_READER
        : timed
          ? BILLING_TIMING_READER
          : rules
            ? BILLING_RULES_READER
            : arrears
              ? BILLING_ARREARS_READER
              : agreed
                ? BILLING_ALLOCATION_READER
                : BILLING_SURFACE_READER;
}

/** The release loader's admission of billing (BILLING_PLAN_MISMATCH): the
 * surface carries exactly the declared plans, the calculation version they
 * need, and a reader floor at least theirs; a release without plans never
 * claims a billing reader. A surface floor below the allocation reader with
 * no calculation version is the interval reader. */
export function billingReleaseMismatch(
  declared: unknown,
  payload: Record<string, unknown>,
  surfaceFloor: number,
  // G1: the role reads the definition resolves to (billingRoleBindings), or
  // null when its roles cannot bind. The manifest carries exactly these.
  roleBindings: readonly unknown[] | null = [],
): boolean {
  const terms = billingReleaseTerms(declared, roleBindings);
  const hasCalculation = Object.hasOwn(payload, 'billingCalculationVersion');
  const floor =
    terms.floor === BILLING_ALLOCATION_READER && !hasCalculation
      ? BILLING_INTERVAL_READER
      : terms.floor;
  return (
    roleBindings === null ||
    canonicalize(payload.billingRoleSources ?? null) !==
      canonicalize(roleBindings.length ? roleBindings : null) ||
    canonicalize(payload.billingPlans ?? null) !==
      canonicalize(declared ?? null) ||
    (hasCalculation &&
      (!terms.agreed ||
        payload.billingCalculationVersion !== terms.calculation)) ||
    (terms.agreed &&
      surfaceFloor >= BILLING_ALLOCATION_READER &&
      !hasCalculation) ||
    (Boolean(declared) && surfaceFloor < floor) ||
    (!declared &&
      [
        BILLING_SURFACE_READER,
        BILLING_INTERVAL_READER,
        BILLING_ALLOCATION_READER,
        BILLING_ARREARS_READER,
        BILLING_RULES_READER,
        BILLING_TIMING_READER,
        BILLING_PRICING_READER,
        BILLING_ADVANCE_TIME_READER,
        BILLING_ROLE_SOURCE_READER,
        BILLING_METER_READINGS_READER,
        BILLING_DRAFT_READER,
        BILLING_DRAFT_LINES_READER,
        BILLING_SHARED_GENERATE_SURFACE_READER,
        BILLING_LINE_WORDS_SURFACE_READER,
        BILLING_SERVICE_TERM_SURFACE_READER,
        BILLING_PRICE_REACHED_SURFACE_READER,
        BILLING_EARLY_START_SURFACE_READER,
        BILLING_PRICED_BY_SURFACE_READER,
        BILLING_REACHED_PERCENTAGE_SURFACE_READER,
        BILLING_UNUSED_TIME_SURFACE_READER,
        BILLING_PREPARED_SURFACE_READER,
        BILLING_WITHIN_SURFACE_READER,
        BILLING_RHYTHM_SURFACE_READER,
        BILLING_STARTED_DAYS_SURFACE_READER,
        BILLING_WITH_TIME_SURFACE_READER,
        BILLING_BLOCK_SURFACE_READER,
      ].includes(surfaceFloor))
  );
}
