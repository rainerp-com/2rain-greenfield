import { CanonicalIdSchema } from '@north-star/canonical-model';
import {
  isEarlyReturn,
  isPriceCurrency,
  isPriceSchedule,
  isPriceUnit,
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
  /** The person can read items and locations, so a unit may also be stock. */
  readonly stock?: true;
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
/** BOOKED-STAGES-1: what a booked record may also carry. A form drawn before
 * these boxes existed posts none of them, which means none is chosen. */
const BOOKED_EXTRAS = [
  'designStock',
  'designStockItem',
  'designStockHome',
  'designStockOut',
  'designStages',
  'designAmount1',
  'designAmount2',
  'designAmount3',
  'designContract',
  'designContractTitle',
  'designContractText',
  'designContractFields',
  'designContractSlot',
  'designContractConsent',
  'designContractWords',
] as const;
/** The two boxes that hold a text; the drafting engine says its own limit. */
const LONG: Readonly<Record<string, number>> = {
  designContractText: 2000,
  designContractFields: 2000,
  designContractWords: 9000,
};
export const DESIGN_CONTROLS: readonly string[] = [
  'designKind',
  ...CONTROLS.bookedRecord,
  ...BOOKED_EXTRAS,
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
  const extras: readonly string[] =
    kind === 'bookedRecord' ? BOOKED_EXTRAS : [];
  const label = form.previewLabel?.trim();
  if (
    !label ||
    label.length > 80 ||
    controls.some((key) => form[key] === undefined || form[key].length > 200) ||
    extras.some((key) => (form[key]?.length ?? 0) > (LONG[key] ?? 200)) ||
    Object.keys(form).some(
      (key) =>
        !controls.includes(key) &&
        !extras.includes(key) &&
        !(COMMON as readonly string[]).includes(key),
    )
  )
    return null;
  const value = (key: string) => (form[key] ?? '').trim();
  if (kind === 'bookedRecord') {
    const booked = value('designBooked');
    if (!id(form.designParty, 'entity') || (booked && !id(booked, 'entity')))
      return null;
    const [stock, stages] = [value('designStock'), value('designStages')];
    if (!['', 'yes'].includes(stock) || !['', 'yes'].includes(stages))
      return null;
    const contract = value('designContract');
    if (!['', 'yes'].includes(contract)) return null;
    // A browser posts every line break as CR LF; the words are kept with LF,
    // so posting them again changes nothing.
    const words = (key: string) => value(key).replace(/\r\n?/gu, '\n');
    const amounts = ['designAmount1', 'designAmount2', 'designAmount3']
      .map(value)
      .filter((name) => name !== '');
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
      ...(stock && {
        stock: {
          itemLink: value('designStockItem'),
          homeLink: value('designStockHome'),
          outLink: value('designStockOut'),
        },
      }),
      ...(stages && { stages: true as const }),
      ...(amounts.length && { amounts }),
      ...(contract && {
        contract: {
          title: value('designContractTitle'),
          text: words('designContractText'),
          fields: value('designContractFields')
            .split(',')
            .map((name) => name.trim())
            .filter((name) => name !== ''),
          slotName: value('designContractSlot'),
          consentTitle: value('designContractConsent'),
          consentText: words('designContractWords'),
        },
      }),
    };
  }
  const unit = value('designUnit');
  const schedule = value('designSchedule');
  const currency = value('designCurrency');
  const slot = value('designSource');
  const early = value('designEarly');
  const [invoice = '', roleId, extra] = value('designInvoice').split(' ');
  if (
    !id(form.designRecord, 'entity') ||
    !isPriceUnit(unit) ||
    !isPriceSchedule(schedule) ||
    !isPriceCurrency(currency) ||
    !id(form.designCustomer, 'relation') ||
    (slot && !id(slot, 'slot')) ||
    !isEarlyReturn(early) ||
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
    schedule,
    currency,
    customer: value('designCustomer'),
    currencyField: value('designCurrencyField'),
    start: value('designStart'),
    end: value('designEnd'),
    zone: value('designZone'),
    ...(slot && { slot, early }),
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
      ...(choice.stock
        ? ([
            ['designStock', 'yes'],
            ['designStockItem', choice.stock.itemLink],
            ['designStockHome', choice.stock.homeLink],
            ['designStockOut', choice.stock.outLink],
          ] as const)
        : []),
      ...(choice.stages ? [['designStages', 'yes'] as const] : []),
      ...(choice.amounts ?? []).map(
        (name, at) => [`designAmount${String(at + 1)}`, name] as const,
      ),
      ...(choice.contract
        ? ([
            ['designContract', 'yes'],
            ['designContractTitle', choice.contract.title],
            ['designContractText', choice.contract.text],
            ['designContractFields', choice.contract.fields.join(', ')],
            ['designContractSlot', choice.contract.slotName],
            ['designContractConsent', choice.contract.consentTitle],
            ['designContractWords', choice.contract.consentText],
          ] as const)
        : []),
    ];
  const { invoice } = choice;
  return [
    ['designKind', choice.kind],
    ['previewLabel', choice.name],
    ['designRecord', choice.record],
    ['designUnit', choice.unit],
    ['designSchedule', choice.schedule],
    ['designCurrency', choice.currency],
    ['designCustomer', choice.customer],
    ['designCurrencyField', choice.currencyField],
    ['designStart', choice.start],
    ['designEnd', choice.end],
    ['designZone', choice.zone],
    ['designSource', choice.slot ?? ''],
    ['designEarly', choice.early ?? 'actualEnd'],
    ['designInvoice', 'target' in invoice ? invoiceKey(invoice) : ''],
    ['designInvoiceLabel', 'newLabel' in invoice ? invoice.newLabel : ''],
    ['designInvoicePrefix', 'newLabel' in invoice ? invoice.prefix : ''],
  ];
}

export const invoiceKey = (invoice: {
  readonly target: string;
  readonly roleId?: string;
}) => invoice.target + (invoice.roleId ? ' ' + invoice.roleId : '');
