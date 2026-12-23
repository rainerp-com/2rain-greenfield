import { isDeepStrictEqual } from 'node:util';
import { COMPANY_ACCESS_INDEX } from '@north-star/canonical-model';

import { applyCustomizationPatches } from './apply.js';
import { recordTypeEntityId, slug } from './apply/shared.js';
import {
  draftRatePlanBinding,
  ratePlanBindingTargets,
  type BindingChoice,
} from './billing-binding-draft.js';
import {
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookableResource,
  draftBookingSlot,
} from './booking-slot.js';
import { openDocument } from './linked-document-draft.js';
import {
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  type CustomizationPatch,
} from './patch.js';
import { catalogDefinition } from './document-generation-draft.js';
import {
  EACH_PERIOD_WORDS,
  PRICE_LENGTH_WORDS,
  PRICE_REACHED_WORDS,
  PRICING_WINDOW_WORDS,
} from './pricing-window-words.js';

/**
 * RENTAL-FORMS-1: two choices a signed-in owner makes by clicking, each
 * turned into one ordinary change set of members Customize and the AI drafter
 * already have. No member kind, no permission and no price is added here.
 *
 * - `draftBookedRecord`: a record type with a customer, a currency and an
 *   agreed start and end, that books one named record of another type
 *   (existing or new) with Hand over and Return.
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
}

export const PRICE_UNITS = [
  'hour',
  'day',
  'week',
  'fourWeek',
  'month',
  'atStart',
  'atEnd',
] as const;
export type PriceUnit = (typeof PRICE_UNITS)[number];
export const isPriceUnit = (value: unknown): value is PriceUnit =>
  PRICE_UNITS.some((unit) => unit === value);

/** RATE-CARD-1: the time prices one rule can hold together, shortest first. */
export const TIME_PRICE_UNITS = [
  'hour',
  'day',
  'week',
  'fourWeek',
  'month',
] as const;
export type TimePriceUnit = (typeof TIME_PRICE_UNITS)[number];

/** What one price buys, in the words every screen shows beside an amount. */
export const PRICE_UNIT_WORDS: Record<PriceUnit, string> = {
  hour: 'per hour',
  day: 'per day',
  week: 'per week',
  fourWeek: 'per 4 weeks (28 days)',
  month: 'per month',
  atStart: 'once, at the start',
  atEnd: 'once, at the end',
};

export const PRICE_SCHEDULES = [
  'end',
  'days28Reached',
  'days7',
  'days28',
  'month',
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
};
const SCHEDULES = {
  end: { kind: 'onServiceEnd' },
  days28Reached: { kind: 'fixedDays', days: 28, orWhen: 'priceReached' },
  days7: { kind: 'fixedDays', days: 7 },
  days28: { kind: 'fixedDays', days: 28 },
  month: { kind: 'anniversary', months: 1 },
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
  /** RATE-START-1: price each month (without a month price, each 4 weeks) from
   * the agreed start on its own, not the whole time as one stretch. Read only
   * for several time prices. */
  readonly eachPeriod?: boolean;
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

/** Throws the sentence to show when the choices cannot be drafted. */
export function draftBookedRecord(
  authored: unknown,
  choice: BookedRecordChoice,
): CustomizationPatch {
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
    {
      kind: 'addRecordType',
      label,
      companyOwnership: 'entityOwned',
      companyAccessIndex: COMPANY_ACCESS_INDEX,
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
      ],
    },
    {
      kind: 'addLink',
      entity,
      label: customer,
      target: choice.customer.target,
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
  const before = applied(authored, base).authored;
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
  if (!resource) return parsedSet([...base, slot]);
  return applied(authored, [...base, resource, slot]).patch;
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
  const probe = {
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
  };
  const offered = ratePlanBindingTargets(probe);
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
      'A price charged once is a rule of its own: choose no further time prices with it.',
    );
  return units;
}

const pricesFourWeeks = (units: readonly PriceUnit[]) =>
  units.length > 1 && !units.includes('month');
/** The pricing window a rule states: none for one price and for month by
 * month, which is what a plan that states none has. */
const windowOf = (
  units: readonly PriceUnit[],
  eachPeriod: boolean | undefined,
) =>
  units.length > 1 && !eachPeriod
    ? 'serviceTerm'
    : pricesFourWeeks(units)
      ? 'fourWeek'
      : undefined;

/** BILL-AT-CAP-1: when a rule is billed if the form leaves it open. A price
 * for 4 weeks beside others is the usual long price: at least every 28 days,
 * and as soon as that price is reached. Any other rule: once, at the end. */
export const usualPriceSchedule = (
  choice: Pick<PriceRuleChoice, 'unit' | 'also' | 'eachPeriod'>,
): PriceSchedule =>
  choice.also?.length &&
  !choice.eachPeriod &&
  [choice.unit, ...choice.also].includes('fourWeek')
    ? 'days28Reached'
    : 'end';

/** The rate plan of a rule: one component, one money slot for each price.
 * Several time prices state no way to combine them, which is the engine's
 * cheapest combination, over the whole time as one stretch (`serviceTerm`).
 * Month by month instead, a set without a month price is priced 4 weeks at a
 * time, which no week is cut by. */
export function pricePlan(
  choice: Pick<
    PriceRuleChoice,
    'name' | 'unit' | 'also' | 'eachPeriod' | 'schedule' | 'currency'
  >,
) {
  const name = choice.name.trim();
  const units = priceRuleUnits(choice);
  // One price keeps the slot name, and so the bytes, it always had.
  const slotOf = (unit: PriceUnit) => (units.length === 1 ? 'price' : unit);
  const fee = choice.unit === 'atStart' || choice.unit === 'atEnd';
  const pricingWindow = windowOf(units, choice.eachPeriod);
  return {
    schemaVersion: 'v6',
    id: name,
    version: '1',
    currency: choice.currency,
    // The unit a booking of a named record counts.
    serviceUnit: 'each',
    ...(pricingWindow && { pricingWindow }),
    schedule: SCHEDULES[choice.schedule],
    slots: units.map((unit) => ({
      kind: 'money',
      id: slotOf(unit),
      currency: choice.currency,
      scale: 2,
    })),
    components: [
      fee
        ? {
            id: slug(name),
            kind: 'fixed',
            base: 'enrollment',
            stage: 'afterCapBeforeTax',
            taxClassification: 'standard',
            amount: 'price',
            occurrence: {
              kind: 'oneOff',
              at: choice.unit === 'atStart' ? 'serviceStart' : 'serviceEnd',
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
          },
    ],
  };
}

interface PricedPlan {
  readonly components: readonly {
    readonly kind: string;
    readonly rates?: object;
    readonly amount?: string;
    readonly occurrence?: { readonly kind: string; readonly at?: string };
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
  'amount',
  'occurrence',
  'timing',
  // Read only beside a minimum, which is not listed.
  'minimumScope',
  // Named beside the price by `planPriceWords`.
  'perQuantity',
]);

/** What each money slot of a plan buys, shortest time first, or null when the
 * plan has any other term, which "CAD 45.00 per day" would leave out. */
export function planPriceUnits(
  plan: PricedPlan,
): readonly { readonly slot: string; readonly unit: PriceUnit }[] | null {
  const [component, ...more] = plan.components;
  if (
    !component ||
    more.length ||
    Object.entries(component).some(
      ([term, value]) =>
        value !== undefined &&
        !PLAIN_TERMS.has(term) &&
        // The default a release states: a started period is charged whole.
        !(term === 'partialTime' && value === 'wholeStarted') &&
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
      return slot === undefined ? [] : [{ slot, unit }];
    });
    // One amount for two units has no one unit to be shown beside.
    return units.length &&
      new Set(units.map((u) => u.slot)).size === units.length
      ? units
      : null;
  }
  if (component.kind !== 'fixed' || component.occurrence?.kind !== 'oneOff')
    return null;
  return [
    {
      slot: component.amount ?? '',
      unit: component.occurrence.at === 'serviceEnd' ? 'atEnd' : 'atStart',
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
  const unit = planPriceUnits(plan)?.find((u) => u.slot === slot)?.unit;
  if (!unit) return null;
  const component = plan.components[0]!;
  const each =
    component.kind === 'time'
      ? plan.bindings?.agreedInterval?.quantityFieldId !== undefined
      : 'perQuantity' in component && component.perQuantity === true;
  return `${each ? 'per unit, ' : ''}${PRICE_UNIT_WORDS[unit]}`;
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
    choice.schedule === 'days28Reached' &&
    (priceRuleUnits(choice).length < 2 ||
      !priceRuleUnits(choice).includes('fourWeek') ||
      choice.eachPeriod)
  )
    return sentence(
      'Billing as soon as the 28-day price is reached needs a price per 4 weeks (28 days) beside another time price in this rule, priced as one stretch. Add it, or choose another time to bill.',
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
  // the first plain text field its lines have.
  const wordsField =
    planPatch.ratePlan.slots.length > 1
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
        }
      : { kind: 'agreedInterval' },
    drafts: {
      documentType: invoice.target,
      ...(invoice.roleId && {
        lines: [
          {
            componentId: planPatch.ratePlan.components[0]!.id,
            roleId: invoice.roleId,
          },
        ],
      }),
      ...(wordsField && { wordsField }),
    },
  });
  return applied(authored, [...base, member]).patch;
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

export function matchesBookedRecord(
  authored: unknown,
  patch: unknown,
): boolean {
  const parsed = parseCustomizationPatch(patch);
  if (parsed.status !== 'parsed' || parsed.patch.kind !== 'changeSet')
    return false;
  const members = parsed.patch.patches;
  const slot = members.at(-1);
  const link = members.find((m) => m.kind === 'addLink');
  const types = members.filter((m) => m.kind === 'addRecordType');
  const owner = types.at(-1);
  if (
    slot?.kind !== 'declareBookingSlot' ||
    link?.kind !== 'addLink' ||
    owner?.kind !== 'addRecordType' ||
    types.length > 2 ||
    (types.length === 1 &&
      !ownBookableTypes(authored).has(slot.choices.resource.entityId))
  )
    return false;
  return sameChange(authored, patch, () =>
    draftBookedRecord(authored, {
      label: owner.label,
      customer: { target: link.target, label: link.label },
      booked:
        types.length === 2
          ? { newLabel: types[0]!.label }
          : { target: slot.choices.resource.entityId },
    }),
  );
}

export function matchesPriceRule(authored: unknown, patch: unknown): boolean {
  const parsed = parseCustomizationPatch(patch);
  if (parsed.status !== 'parsed' || parsed.patch.kind !== 'changeSet')
    return false;
  const members = parsed.patch.patches;
  const bind = members.at(-1);
  const plan = members.at(-2);
  if (bind?.kind !== 'bindRatePlan' || plan?.kind !== 'addRatePlanVersion')
    return false;
  const [unit, ...also] = (planPriceUnits(plan.ratePlan) ?? []).map(
    (price) => price.unit,
  );
  const schedule = PRICE_SCHEDULES.find((key) =>
    isDeepStrictEqual(SCHEDULES[key], plan.ratePlan.schedule),
  );
  const drafts = bind.drafts;
  if (!unit || !schedule || !drafts) return false;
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
      schedule,
      currency: plan.ratePlan.currency,
      customer: bind.roles.customer,
      currencyField: bind.roles.currency,
      start: bind.roles.start,
      end: bind.roles.end,
      zone: bind.roles.zone,
      ...(bind.source.kind === 'bookingPossession' && {
        slot: bind.source.slotId,
        ...(bind.source.earlyReturn && {
          early: bind.source.earlyReturn.bill,
        }),
      }),
      invoice:
        document?.kind === 'addRecordType' && item?.kind === 'declareOpenItem'
          ? { newLabel: document.label, prefix: item.numbering.prefix }
          : { target: drafts.documentType, ...(roleId && { roleId }) },
    }),
  );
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
    'This does not move stock and does not set a price.',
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
  const units = prices.map((unit) => PRICE_UNIT_WORDS[unit]);
  const slot = choice.slot
    ? priceRuleTargets(authored, everyEntity(authored))
        .find((t) => t.record === choice.record)
        ?.slots.find((s) => s.id === choice.slot)?.label
    : undefined;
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
    fee
      ? `It counts the ${choice.unit === 'atStart' ? 'start' : 'end'} of ${slot ? `the time ${slot} was out, from hand-over to return` : `the agreed time, ${labelOf(choice.start)} to ${labelOf(choice.end)}`}.`
      : slot
        ? `It bills the actual time: each hand-over to its return of ${slot}.`
        : `It bills the agreed time: ${labelOf(choice.start)} to ${labelOf(choice.end)}.`,
    ...(slot
      ? [
          `If it comes back early: ${EARLY_RETURN_WORDS[choice.early ?? 'actualEnd'].toLowerCase()}.`,
        ]
      : []),
    `When it is billed: ${PRICE_SCHEDULE_WORDS[choice.schedule].toLowerCase()}. Days are counted in ${choice.zone.trim()}.`,
    ...(choice.schedule === 'days28Reached' ? [PRICE_REACHED_WORDS] : []),
    'newLabel' in choice.invoice
      ? `Create ${invoice} with number prefix ${choice.invoice.prefix}. Issuing it debits receivables and credits revenue.`
      : `Its charges go onto a draft ${invoice}.`,
    `A person presses Generate charges on the record. That drafts every price rule of ${record} onto one ${invoice}, and never the same time or fee twice. Issuing the invoice is a separate step.`,
    ...(units.length > 1 ? [reasonSentence(authored, choice, invoice)] : []),
    units.length === 1
      ? 'This sets no price. After it is live, publish the price on one of the records.'
      : 'This sets no price. After it is live, publish all its prices together on one of the records.',
  ];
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
