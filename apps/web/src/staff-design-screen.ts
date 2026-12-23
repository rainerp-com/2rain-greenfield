import { isEarlyStart } from '../../../packages/customization/src/early-start-words.js';
import { CanonicalIdSchema } from '@north-star/canonical-model';
import {
  isEarlyReturn,
  isPriceCurrency,
  isPriceSchedule,
  isPriceUnit,
  TIME_PRICE_UNITS,
  type BookedRecordChoice,
  type PriceRuleChoice,
  type PriceRuleTarget,
} from '../../../packages/customization/src/booked-record-draft.js';

/**
 * RENTAL-FORMS-1: the private staff web types of two forms in the signed-in
 * Builder, a record type with a booked period and a price rule, and the one
 * reader of their posted controls. The provider rebuilds the change from the
 * active release on every request; the web host carries only the person's
 * choices, the display it returns and its save token. The markup is in the
 * component registry.
 */
export type StaffDesignChoice =
  | ({ readonly kind: 'bookedRecord' } & BookedRecordChoice)
  | ({ readonly kind: 'priceRule' } & PriceRuleChoice);

export interface StaffDesignReference {
  readonly target: string;
  readonly label: string;
}

export interface StaffDesignOffers {
  readonly parties: readonly StaffDesignReference[];
  readonly bookable: readonly StaffDesignReference[];
  readonly rules: readonly PriceRuleTarget[];
}

type Notice = { readonly status: 'notSent'; readonly message: string };

/** The provider's answer for one signed-in Builder request. */
export type StaffDesignResult =
  | {
      readonly status: 'ready';
      readonly entityLabel: string;
      readonly offers: StaffDesignOffers;
    }
  | {
      readonly status: 'invalid';
      readonly entityLabel: string;
      readonly offers: StaffDesignOffers;
      readonly message: string;
    }
  | {
      readonly status: 'preview';
      readonly entityLabel: string;
      readonly offers: StaffDesignOffers;
      readonly request: StaffDesignChoice;
      readonly sentences: readonly string[];
      readonly draft?: {
        readonly token: string;
        save(token: string): Promise<
          | 'saved'
          | 'reused'
          | 'stale'
          | 'refused'
          | {
              readonly status: 'saved' | 'reused';
              readonly reviewToken: string;
            }
          | { readonly status: 'saved' | 'reused'; readonly withheld: string }
          | Notice
        >;
        submit?(
          token: string,
        ): Promise<'submitted' | 'stale' | 'refused' | Notice>;
      };
    };

/** What the Builder renders for the two forms. */
export interface StaffDesignScreen {
  readonly offers: StaffDesignOffers;
  readonly request?: StaffDesignChoice;
  readonly sentences?: readonly string[];
  /** Why the submitted choices cannot be drafted. */
  readonly refusal?: string;
  readonly offer?: string;
}

const COMMON = [
  'previewBase',
  'previewLabel',
  'previewSave',
  'previewReview',
  'designKind',
] as const;
const CONTROLS = {
  bookedRecord: [
    'designParty',
    'designPartyLabel',
    'designBooked',
    'designBookedLabel',
  ],
  priceRule: [
    'designRecord',
    'designUnit',
    'designSchedule',
    'designCurrency',
    'designCustomer',
    'designCurrencyField',
    'designStart',
    'designEnd',
    'designZone',
    'designSource',
    'designEarly',
    'designInvoice',
    'designInvoiceLabel',
    'designInvoicePrefix',
  ],
} as const;
/** RATE-CARD-1: a tick for each further time price; a browser posts only the
 * ticked ones. */
export const alsoControl = (unit: string) => `designAlso_${unit}`;
/** RATE-START-1: a tick for the other pricing window. */
export const EACH_PERIOD_CONTROL = 'designEachPeriod';
/** EARLY-OUT-1: a form drawn before the choice existed posts without it, and
 * then keeps what it said: the start is asked for. */
export const EARLY_START_CONTROL = 'designEarlyStart';
const TICKS = [...TIME_PRICE_UNITS.map(alsoControl), EACH_PERIOD_CONTROL];
export const DESIGN_CONTROLS: readonly string[] = [
  'designKind',
  ...TICKS,
  EARLY_START_CONTROL,
  ...CONTROLS.bookedRecord,
  ...CONTROLS.priceRule,
];

const id = (value: string | undefined, kind: string) =>
  !!value &&
  value.includes(`:${kind}.`) &&
  CanonicalIdSchema.safeParse(value).success;

/** The posted choice, or null when the form is not one the Builder drew. The
 * provider checks every choice again. */
export function staffDesignChoice(
  form: Readonly<Record<string, string>>,
): StaffDesignChoice | null {
  const kind = form.designKind;
  if (kind !== 'bookedRecord' && kind !== 'priceRule') return null;
  const controls: readonly string[] = CONTROLS[kind];
  const label = form.previewLabel?.trim();
  if (
    !label ||
    label.length > 80 ||
    controls.some((key) => form[key] === undefined || form[key].length > 200) ||
    Object.keys(form).some(
      (key) =>
        !controls.includes(key) &&
        !(COMMON as readonly string[]).includes(key) &&
        !(kind === 'priceRule' && key === EARLY_START_CONTROL) &&
        !(kind === 'priceRule' && TICKS.includes(key) && form[key] === '1'),
    )
  )
    return null;
  const value = (key: string) => form[key]!.trim();
  if (kind === 'bookedRecord') {
    const booked = value('designBooked');
    if (!id(form.designParty, 'entity') || (booked && !id(booked, 'entity')))
      return null;
    return {
      kind,
      label,
      customer: {
        target: value('designParty'),
        label: value('designPartyLabel'),
      },
      booked: booked
        ? { target: booked }
        : { newLabel: value('designBookedLabel') },
    };
  }
  const unit = value('designUnit');
  const also = TIME_PRICE_UNITS.filter(
    (time) => form[alsoControl(time)] !== undefined && time !== unit,
  );
  const schedule = value('designSchedule');
  const currency = value('designCurrency');
  const slot = value('designSource');
  const early = value('designEarly');
  const earlyStart = form[EARLY_START_CONTROL] ?? 'ask';
  const [invoice = '', roleId, extra] = value('designInvoice').split(' ');
  if (
    !id(form.designRecord, 'entity') ||
    !isPriceUnit(unit) ||
    !isPriceSchedule(schedule) ||
    !isPriceCurrency(currency) ||
    !id(form.designCustomer, 'relation') ||
    (slot && !id(slot, 'slot')) ||
    !isEarlyReturn(early) ||
    !isEarlyStart(earlyStart) ||
    (invoice && !id(invoice, 'entity')) ||
    (roleId !== undefined && !id(roleId, 'role')) ||
    extra !== undefined
  )
    return null;
  return {
    kind,
    record: value('designRecord'),
    name: label,
    unit,
    ...(also.length && { also }),
    ...(also.length &&
      form[EACH_PERIOD_CONTROL] !== undefined && { eachPeriod: true }),
    schedule,
    currency,
    customer: value('designCustomer'),
    currencyField: value('designCurrencyField'),
    start: value('designStart'),
    end: value('designEnd'),
    zone: value('designZone'),
    ...(slot && {
      slot,
      early,
      ...(earlyStart !== 'ask' && { earlyStart }),
    }),
    invoice: invoice
      ? { target: invoice, ...(roleId && { roleId }) }
      : {
          newLabel: value('designInvoiceLabel'),
          prefix: value('designInvoicePrefix'),
        },
  };
}

/** The controls that post `choice` again, for Save draft and Send for review. */
export function staffDesignControls(
  choice: StaffDesignChoice,
): readonly (readonly [name: string, value: string])[] {
  if (choice.kind === 'bookedRecord')
    return [
      ['designKind', choice.kind],
      ['previewLabel', choice.label],
      ['designParty', choice.customer.target],
      ['designPartyLabel', choice.customer.label],
      ['designBooked', 'target' in choice.booked ? choice.booked.target : ''],
      [
        'designBookedLabel',
        'newLabel' in choice.booked ? choice.booked.newLabel : '',
      ],
    ];
  const { invoice } = choice;
  return [
    ['designKind', choice.kind],
    ['previewLabel', choice.name],
    ['designRecord', choice.record],
    ['designUnit', choice.unit],
    ...(choice.also ?? []).map((unit) => [alsoControl(unit), '1'] as const),
    ...(choice.eachPeriod ? [[EACH_PERIOD_CONTROL, '1'] as const] : []),
    ['designSchedule', choice.schedule],
    ['designCurrency', choice.currency],
    ['designCustomer', choice.customer],
    ['designCurrencyField', choice.currencyField],
    ['designStart', choice.start],
    ['designEnd', choice.end],
    ['designZone', choice.zone],
    ['designSource', choice.slot ?? ''],
    ['designEarly', choice.early ?? 'actualEnd'],
    ...(choice.slot
      ? [[EARLY_START_CONTROL, choice.earlyStart ?? 'ask'] as const]
      : []),
    ['designInvoice', 'target' in invoice ? invoiceKey(invoice) : ''],
    ['designInvoiceLabel', 'newLabel' in invoice ? invoice.newLabel : ''],
    ['designInvoicePrefix', 'newLabel' in invoice ? invoice.prefix : ''],
  ];
}

export const invoiceKey = (invoice: {
  readonly target: string;
  readonly roleId?: string;
}) => invoice.target + (invoice.roleId ? ' ' + invoice.roleId : '');
