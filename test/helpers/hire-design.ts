/**
 * RATE-CARD-1, moved here by CREDIT-AHEAD-1: the hires of the PostgreSQL tests
 * as a design only, drafted as the forms draft it. It starts no database, so
 * a unit test may use it. Hires and tools are a test case only (rule 17).
 */
import {
  PREPARED_DRAFTS_SOURCE,
  PREPARED_LEFT_SOURCE,
  PREPARED_RUNS_SOURCE,
} from '../../packages/canonical-model/src/prepared-source.js';
import { readyList } from './source-lists.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import { slotPeriodRevision } from '../../packages/customization/src/booking-slot-period.js';
import { slotPauseMember } from '../../packages/customization/src/booking-slot-pause.js';
import { slotMomentsMember } from '../../packages/customization/src/booking-slot-moments.js';
import { slotStopMember } from '../../packages/customization/src/booking-slot-stop.js';
import {
  applyCustomizationPatches,
  bookingStatesTargets,
  draftBookedRecord,
  draftBookingStates,
  draftPriceRule,
  draftRatePlanBinding,
  draftSettlement,
  pricePlan,
  ratePlanBindingTargets,
  withUnusedTimeCredit,
  type CustomizationPatch,
  type EarlyStart,
  type PriceRuleChoice,
  type TimePriceUnit,
} from '../../packages/customization/src/index.js';
import { AHEAD_PLAN, aheadPlan } from './credit-ahead-plan.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app:';
export const ZONE = 'America/Edmonton';
/** A record type with its price rule, billed on the time out. */
export interface HireRule {
  readonly local: string;
  readonly label: string;
  readonly tools: string;
  readonly schedule: PriceRuleChoice['schedule'];
  readonly rule: string;
  readonly units: readonly TimePriceUnit[];
  readonly prices: readonly string[];
  /** Month by month from the agreed start, whatever the other rules are. */
  readonly eachPeriod?: boolean;
  /** EARLY-OUT-1: what an early hand-over charges from. */
  readonly earlyStart?: EarlyStart;
  /** Booked only once it is contracted, by a stage of its own. */
  readonly contracted?: boolean;
  /** What an early return bills; the time until the return unless said. */
  readonly early?: PriceRuleChoice['early'];
  /** A second rule of the same record: one amount, due when it is back. */
  readonly fee?: string;
  /** FEE-AT-28-1: that amount goes with the first bill of the time instead. */
  readonly feeWithTime?: true;
  /** UNIT-EXCHANGE-1: the booked one can be exchanged for another. */
  readonly exchange?: true;
  /** HIRE-CORRECT-1: a hand-over or return can be put right on its page. */
  readonly corrections?: true;
  /** HIRE-CORRECT-1: the dates of a booking can be changed on its page. */
  readonly dates?: true;
  /** It bills the agreed time, whenever it goes out and comes back. */
  readonly agreed?: true;
  /** CREDIT-AHEAD-1: billed 28 days ahead by a rate plan bound as the Customize
   * form binds it, instead of the price rule of the other form. */
  readonly ahead?: { readonly keeps?: true; readonly minimumDays?: number };
  /** PAUSE-RENT-1: it is recorded when the booked one does not work. */
  readonly downTime?: true;
  /** HIRE-RIGHT-1: Hold takes its hours from the two dates of the record. */
  readonly hours?: true;
  /** PAUSE-RENT-1: and its charge can stop before the return. */
  readonly chargeStop?: true;
  /** RENT-STOPS-1: and it is collected before it is back. */
  readonly moments?: true;
  /** FEE-28-1: names of percentages of the time in the same rule. */
  readonly percentages?: readonly string[];
  /** PRICE-KIND-1: a record type of kinds that each booked one links to; the
   * prices of the rule go by the booked one and its kind. */
  readonly kinds?: string;
  /** With it: a price a set leaves out comes from the list. */
  readonly fillGaps?: true;
  /** Its price rule goes live in a release of its own, which `remake`
   * rolls back. Never for the first type, whose rule brings the invoice. */
  readonly later?: true;
  /** TIME-PRICE-1: its price rule, drafted another way from the same choices. */
  readonly drafted?: (
    authored: Record<string, unknown>,
    rule: PriceRuleChoice,
  ) => CustomizationPatch;
}
/** Billed for its agreed time, times the units it states. */
export const UNITS = { local: 'custom_unit_orders', tools: '' } as const;
/** PRICE-KIND-1: a visit billed for its agreed hours at the price of its kind
 * of work, a link of the visit itself. */
export const VISITS = { local: 'custom_visits', tools: '' } as const;
export type HireType =
  | HireRule
  | typeof UNITS
  | typeof VISITS
  /** A type a test makes itself, with the same fields. */
  | { readonly local: string; readonly tools: '' };
export const slotOf = (type: HireType) => type.tools.toLowerCase();

/** Hold of this role takes its hours from the record's own two dates. */
function slotHoursMember(slotId: string, local: string) {
  const choices = {
    period: {
      start: `${NS}field.${local}_starts_at`,
      end: `${NS}field.${local}_ends_at`,
    },
  };
  return {
    kind: 'addBookingSlotTasks' as const,
    slotId,
    revision: slotPeriodRevision(slotId, choices),
    choices,
  };
}

/** A change, or what a form drafts from the design as it is by then. */
export type DesignChange =
  | CustomizationPatch
  | ((authored: Record<string, unknown>) => CustomizationPatch);
/** What the design has besides the hires. */
export interface DesignOptions {
  readonly unitRates?: Pick<PriceRuleChoice, 'schedule' | 'unit' | 'also'>;
  /** PRICE-KIND-1: also `VISITS`. */
  readonly visits?: boolean;
  /** CREDIT-PART-1: also a credit note that takes invoice lines back. */
  readonly credits?: boolean;
  /** CREDIT-AHEAD-1: also a payment, and a credit note with typed lines. */
  readonly payments?: boolean;
  /** BATCH-264: more changes, live with the rules above. */
  readonly more?: readonly DesignChange[];
  /** OUTSIDE-1-B2: changes made last, once every rule is bound. */
  readonly last?: readonly DesignChange[];
  /** REPEAT-BILL-1: the drafts of these record types are prepared when due. */
  readonly prepared?: readonly string[];
}
/** The two forms' own drafts, for two record types, in one change. */
export function composeHires(
  types: readonly HireRule[],
  eachPeriod: boolean,
  {
    unitRates,
    credits,
    payments,
    visits,
    more = [],
    last = [],
    prepared = [],
  }: DesignOptions = {},
) {
  let authored = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  let members: CustomizationPatch[] = [];
  const later: PriceRuleChoice[] = [];
  const add = (change: CustomizationPatch) => {
    const applied = applyCustomizationPatches(
      authored,
      [change],
      undefined,
      true,
    );
    assert.ok(applied.status === 'applied', JSON.stringify(applied));
    authored = applied.authored as Row;
    members.push(...(change.kind === 'changeSet' ? change.patches : [change]));
  };
  for (const type of types) {
    const booked = draftBookedRecord(authored, {
      label: type.label,
      customer: { target: NS + 'entity.party', label: 'Customer' },
      booked: { newLabel: type.tools },
      ...(type.exchange && { exchange: true as const }),
      ...(type.corrections && { corrections: true as const }),
      ...(type.dates && { dates: true as const }),
    });
    assert.ok(booked.kind === 'changeSet');
    const slot = `${NS}slot.${type.local}_${slotOf(type)}`;
    add({
      ...booked,
      patches: [
        ...booked.patches,
        ...(type.downTime ? [slotPauseMember(slot, true)] : []),
        ...(type.hours ? [slotHoursMember(slot, type.local)] : []),
        ...(type.chargeStop ? [slotStopMember(slot, true)] : []),
        ...(type.moments ? [slotMomentsMember(slot, true)] : []),
      ],
    });
    if (type.kinds)
      add({
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType',
            label: type.kinds,
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
          },
          {
            kind: 'addLink',
            entity: `${NS}entity.custom_${slotOf(type)}`,
            label: 'Kind',
            target: `${NS}entity.custom_${type.kinds.toLowerCase()}`,
          },
        ],
      } as unknown as CustomizationPatch);
    if (type.contracted) {
      add({
        kind: 'declareLifecycle',
        entity: `${NS}entity.${type.local}`,
        initial: 'Quote',
        states: [{ label: 'Quote' }, { label: 'Contracted' }],
        transitions: [{ label: 'Contract', from: 'Quote', to: 'Contracted' }],
      } as unknown as CustomizationPatch);
      const [limit] = draftBookingStates(bookingStatesTargets(authored), {
        kind: 'limitBookingStates',
        bookingStates: {
          action: 'limit',
          slotId: `${NS}slot.${type.local}_${slotOf(type)}`,
          states: ['Contracted'],
        },
      });
      add(limit!);
    }
    const rule: PriceRuleChoice = {
      record: `${NS}entity.${type.local}`,
      name: type.rule,
      unit: type.units[0]!,
      also: type.units.slice(1),
      eachPeriod: type.eachPeriod ?? eachPeriod,
      schedule: type.schedule,
      currency: 'CAD',
      customer: `${NS}relation.${type.local}_customer`,
      currencyField: `${NS}field.${type.local}_currency`,
      start: `${NS}field.${type.local}_starts_at`,
      end: `${NS}field.${type.local}_ends_at`,
      zone: ZONE,
      ...(!type.agreed && {
        slot: `${NS}slot.${type.local}_${slotOf(type)}`,
        early: type.early ?? 'actualEnd',
      }),
      ...(type.percentages && { percentages: type.percentages }),
      ...(type.earlyStart && { earlyStart: type.earlyStart }),
      ...(type.kinds && {
        pricedBy: {
          item: { slotId: slot },
          group: `${NS}relation.custom_${slotOf(type)}_kind`,
        },
        ...(type.fillGaps && { fillGaps: true as const }),
      }),
      invoice:
        type === types[0]
          ? { newLabel: 'Hire invoice', prefix: 'HI' }
          : { target: NS + 'entity.custom_hire_invoice' },
    };
    if (!type.ahead)
      if (type.later) later.push(rule);
      else add((type.drafted ?? draftPriceRule)(authored, rule));
    if (type.fee)
      add(
        draftPriceRule(authored, {
          ...rule,
          percentages: [],
          name: type.fee,
          unit: 'atStart',
          also: [],
          schedule: type.feeWithTime ? 'withTime' : 'end',
          early: 'actualEnd',
          invoice: { target: NS + 'entity.custom_hire_invoice' },
        }),
      );
  }
  const units = (kind: string, local: string) =>
    `${NS}${kind}.${UNITS.local}_${local}`;
  add({
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Unit orders',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Currency', type: 'currency', required: true },
          { label: 'Units', type: 'number', required: true },
        ],
      },
      {
        kind: 'addLink',
        entity: `${NS}entity.${UNITS.local}`,
        label: 'Customer',
        target: NS + 'entity.party',
        required: true,
      },
      ...['Starts at', 'Ends at'].map((label) => ({
        kind: 'addDateTimeField',
        schemaVersion: 'northstar.date-time-field/v1',
        target: {
          kind: 'tenantRecordType',
          recordTypeId: `${NS}entity.${UNITS.local}`,
        },
        fieldId: units(
          'field',
          label === 'Starts at' ? 'starts_at' : 'ends_at',
        ),
        label,
        required: true,
        zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
      })),
      {
        kind: 'addRatePlanVersion',
        schemaVersion: 'v6',
        ratePlan: pricePlan({
          name: 'Unit rates',
          unit: 'hour',
          also: ['day', 'week', 'month'],
          schedule: 'end',
          ...unitRates,
          eachPeriod,
          currency: 'CAD',
        }),
      },
      {
        kind: 'bindRatePlan',
        schemaVersion: 'v6',
        binding: 'unit_rates',
        plan: { id: 'Unit rates', version: '1' },
        billedType: `${NS}entity.${UNITS.local}`,
        roles: {
          customer: units('relation', 'customer'),
          currency: units('field', 'currency'),
          start: units('field', 'starts_at'),
          end: units('field', 'ends_at'),
          quantity: units('field', 'units'),
          zone: ZONE,
        },
        source: { kind: 'agreedInterval' },
        drafts: {
          documentType: NS + 'entity.custom_hire_invoice',
          wordsField: NS + 'field.custom_hire_invoice_lines_item',
        },
      },
    ],
  } as CustomizationPatch);
  if (visits) {
    const entity = `${NS}entity.${VISITS.local}`;
    add({
      kind: 'changeSet',
      patches: [
        {
          kind: 'addRecordType',
          label: 'Work',
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
          kind: 'addRecordType',
          label: 'Visits',
          companyOwnership: 'entityOwned',
          fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
          ],
        },
        ...[
          ['Customer', NS + 'entity.party'],
          ['Kind of work', NS + 'entity.custom_work'],
        ].map(([label, target]) => ({
          kind: 'addLink',
          entity,
          label,
          target,
          required: true,
        })),
        ...['starts_at', 'ends_at'].map((local) => ({
          kind: 'addDateTimeField',
          schemaVersion: 'northstar.date-time-field/v1',
          target: { kind: 'tenantRecordType', recordTypeId: entity },
          fieldId: `${NS}field.${VISITS.local}_${local}`,
          label: local === 'starts_at' ? 'Starts at' : 'Ends at',
          required: true,
          zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
        })),
      ],
    } as unknown as CustomizationPatch);
    add(
      draftPriceRule(authored, {
        record: entity,
        name: 'Work rate',
        unit: 'hour',
        schedule: 'end',
        currency: 'CAD',
        customer: `${NS}relation.${VISITS.local}_customer`,
        currencyField: `${NS}field.${VISITS.local}_currency`,
        start: `${NS}field.${VISITS.local}_starts_at`,
        end: `${NS}field.${VISITS.local}_ends_at`,
        zone: ZONE,
        pricedBy: { group: `${NS}relation.${VISITS.local}_kind_of_work` },
        invoice: { target: NS + 'entity.custom_hire_invoice' },
      }),
    );
  }
  if (credits)
    add(
      draftSettlement(authored, 'Hire credit', {
        target: NS + 'entity.custom_hire_invoice',
        applicationLabel: 'Use hire credit',
        prefix: 'HC',
        creditRole: CREDIT_INVOICE_LINES,
      }) as CustomizationPatch,
    );
  if (payments) {
    add(
      draftSettlement(authored, 'Hire payment', {
        target: NS + 'entity.custom_hire_invoice',
        applicationLabel: 'Use hire payment',
        prefix: 'HP',
      }) as CustomizationPatch,
    );
    add(
      draftSettlement(authored, 'Goodwill', {
        target: NS + 'entity.custom_hire_invoice',
        applicationLabel: 'Use goodwill',
        prefix: 'GW',
        creditRole: 'northstar.ledger:role.revenue' as never,
      }) as CustomizationPatch,
    );
  }
  for (const change of more)
    add(typeof change === 'function' ? change(authored) : change);
  const bindAhead = (type: HireRule) => {
    if (!type.ahead) return;
    add({
      kind: 'addRatePlanVersion',
      schemaVersion: 'v6',
      ratePlan: aheadPlan({ ...type.ahead, bound: false }),
    } as CustomizationPatch);
    const own = (name: string) => `${NS}field.${type.local}_${name}`;
    const targets = ratePlanBindingTargets(authored);
    add({
      kind: 'changeSet',
      patches: withUnusedTimeCredit(
        targets,
        draftRatePlanBinding(targets, {
          kind: 'bindRatePlan',
          plan: { id: AHEAD_PLAN, version: '1' },
          billedType: `${NS}entity.${type.local}`,
          roles: {
            customer: `${NS}relation.${type.local}_customer`,
            currency: own('currency'),
            start: own('starts_at'),
            end: own('ends_at'),
            zone: ZONE,
          },
          source: type.agreed
            ? { kind: 'agreedInterval' }
            : {
                kind: 'bookingPossession',
                slotId: `${NS}slot.${type.local}_${slotOf(type)}`,
                earlyReturn: { bill: 'actualEnd' },
              },
          ...(type.kinds && {
            pricedBy: {
              item: { slotId: `${NS}slot.${type.local}_${slotOf(type)}` },
              group: `${NS}relation.custom_${slotOf(type)}_kind`,
            },
          }),
          timing: {
            time: {
              when: 'advance',
              earlyEnd: type.ahead.keeps
                ? 'keepPaidPeriod'
                : 'prorateAndRefund',
            },
          },
          drafts: {
            documentType: NS + 'entity.custom_hire_invoice',
            wordsField: NS + 'field.custom_hire_invoice_lines_item',
          },
        }),
      ),
    } as CustomizationPatch);
  };
  for (const type of types) if (!type.later) bindAhead(type);
  for (const change of last)
    add(typeof change === 'function' ? change(authored) : change);
  for (const local of prepared)
    add({
      kind: 'declarePreparedBills',
      entity: `${NS}entity.${local}`,
      prepare: 'whenDue',
    });
  // TICK-ACT-1: the ready-made lists a company adds with it.
  if (prepared.length)
    for (const source of [
      PREPARED_DRAFTS_SOURCE,
      PREPARED_LEFT_SOURCE,
      PREPARED_RUNS_SOURCE,
    ])
      add(readyList(source)(authored) as unknown as CustomizationPatch);
  const first = members;
  const before = authored;
  members = [];
  for (const rule of later) add(draftPriceRule(authored, rule));
  for (const type of types) if (type.later) bindAhead(type);
  return { first, second: members, before, authored };
}
