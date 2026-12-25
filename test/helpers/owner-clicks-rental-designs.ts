import type { ClickedDesign } from './owner-clicks-purchase-designs.js';

/**
 * RENTAL-FORMS-1. The designs of a record billed by time, as the owner clicks
 * them on Customize: every value is a word the owner types or an option they
 * pick by its visible text, and `says` is what the preview tells them.
 * Machines, orders and delivery are a test case only (rule 17).
 */
export type RentalDesign =
  | {
      readonly kind: 'form';
      readonly entry: string;
      /** The first word of its request line and Decisions row. */
      readonly name: string;
      readonly title: string;
      readonly section: string;
      readonly button: string;
      readonly fields: readonly (readonly [label: string, value: string])[];
      /** Boxes the owner ticks, by their labels. */
      readonly ticks?: readonly string[];
      readonly says: readonly string[];
    }
  | Extract<ClickedDesign, { kind: 'settlement' }>;

export const BOOKED_RECORD_DESIGN: Extract<RentalDesign, { kind: 'form' }> = {
  kind: 'form',
  entry: 'Rental orders',
  name: 'Machines',
  title: 'Machines and Rental orders: new record types and 5 more changes',
  section: 'New record with a booked period',
  button: 'Preview booking record',
  fields: [
    ['Booking record name', 'Rental orders'],
    ['Customer record type', 'Party'],
    ['Customer link name', 'Customer'],
    ['Name of what is booked', 'Machines'],
  ],
  says: [
    'Create Rental orders. Each one needs a Name, a Currency, a Customer (Party), and when it Starts at and Ends at.',
    'One of them cannot be booked twice for the same time.',
  ],
};

export const DAILY_RULE_DESIGN: Extract<RentalDesign, { kind: 'form' }> = {
  kind: 'form',
  entry: 'Rental invoice',
  name: 'Rental invoice',
  title: 'Rental invoice: new record type and 7 more changes',
  section: 'Price rule for Rental orders',
  button: 'Preview price rule',
  fields: [
    ['Price rule name', 'Daily rate'],
    ['The price is', 'per day'],
    ['Price currency', 'CAD'],
    ['Which time counts', 'The actual time, hand-over to return of Machines'],
    [
      'If it comes back early (actual time only)',
      'Charge only until it is returned',
    ],
    [
      'When it goes out earlier than agreed (actual time only)',
      'Charge from the agreed start',
    ],
    ['Time zone', 'America/Edmonton'],
    ['New invoice name', 'Rental invoice'],
    ['New invoice number prefix', 'RI'],
  ],
  says: [
    'Daily rate charges one CAD price per day on each of the Rental orders.',
    'It bills the actual time: each hand-over to its return of Machines.',
    'If it comes back early: charge only until it is returned.',
    'If it goes out earlier than agreed, it is charged from the agreed start: the time before is not charged.',
    'This sets no price.',
  ],
};

/** RATE-CARD-1: the same rule with four time prices instead of one. */
export const TIME_RATES_DESIGN: Extract<RentalDesign, { kind: 'form' }> = {
  ...DAILY_RULE_DESIGN,
  fields: DAILY_RULE_DESIGN.fields.map(([label, value]) =>
    label === 'Price rule name'
      ? [label, 'Time rates']
      : label === 'The price is'
        ? [label, 'per hour']
        : [label, value],
  ),
  ticks: ['Also per day', 'Also per week', 'Also per month'],
  says: [
    'Time rates holds 4 CAD prices for the time of each of the Rental orders: per hour, per day, per week and per month.',
    'The cheapest combination of them is charged',
    'The whole time is priced as one stretch from the first moment that is charged',
    '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.',
    'This sets no price. After it is live, publish all its prices together',
  ],
};

export const FEE_RULE_DESIGN: Extract<RentalDesign, { kind: 'form' }> = {
  kind: 'form',
  entry: 'Rental orders',
  name: 'Delivery fee',
  title: 'Delivery fee: new price rule and 1 more change',
  section: 'Price rule for Rental orders',
  button: 'Preview price rule',
  fields: [
    ['Price rule name', 'Delivery fee'],
    ['The price is', 'once, at the start'],
    ['Price currency', 'CAD'],
    ['Which time counts', 'The actual time, hand-over to return of Machines'],
    ['Time zone', 'America/Edmonton'],
    ['Invoice to use', 'Rental invoice'],
  ],
  says: [
    'Delivery fee charges one CAD price once, at the start on each of the Rental orders.',
    'Its charges go onto a draft Rental invoice.',
  ],
};

export const RENTAL_DESIGNS: readonly RentalDesign[] = [
  BOOKED_RECORD_DESIGN,
  DAILY_RULE_DESIGN,
  FEE_RULE_DESIGN,
  {
    kind: 'settlement',
    entry: 'Customer receipt',
    section: 'New customer receipt',
    button: 'Preview receipt',
    nameLabel: 'Receipt record name',
    name: 'Customer receipt',
    title:
      'Customer receipt and Payment allocation: new record types and 7 more changes',
    targetLabel: 'Invoice type',
    target: 'Rental invoice · Party',
    prefixLabel: 'Receipt number prefix',
    prefix: 'RC',
    application: 'Payment allocation',
  },
];
