import {
  applyCustomizationPatches,
  customPermissionBindings,
} from '../../packages/customization/src/index.js';
import { firstPartyAuthored } from './customization-fixture.js';
import {
  change,
  entity,
  field,
  pricedChanges,
  pricedDocument,
  pricingChange,
  relation,
  type PricedKind,
} from './line-pricing-fixture.js';
import { rentalApplication } from './line-totals-fixture.js';
import { withoutNumberInputs } from './without-line-numbers.js';

/**
 * PRICED-SUPPLY-1: orders whose lines Bill puts onto invoices, all made of
 * Customize changes (names are test cases only). `priced_order` prices its
 * own lines; `plain_order` keeps a typed Amount beside the same columns.
 * `priced_invoice` and `short_invoice` price their lines; `taxed_invoice` is
 * taxed with a typed Amount, `taxed_priced` is taxed and priced.
 */
const renamed = (value: unknown, from: PricedKind, to: string, label: string) =>
  JSON.parse(
    JSON.stringify(value)
      .replaceAll(from, to)
      .replaceAll(
        from === 'priced_order' ? 'Priced order' : 'Priced invoice',
        label,
      )
      .replaceAll(
        '"PI"',
        JSON.stringify(to.replaceAll('_', '').slice(0, 7).toUpperCase()),
      ),
  ) as unknown;

const invoice = (local: string, label: string, taxed: boolean) =>
  change({
    kind: 'changeSet',
    patches: [
      ...(renamed(
        pricedDocument('priced_invoice'),
        'priced_invoice',
        local,
        label,
      ) as unknown[]),
      ...(taxed
        ? [
            {
              kind: 'declareDocumentTax',
              schemaVersion: 'v6',
              entity: entity(local),
            },
          ]
        : []),
    ],
  });
const priced = (local: string) =>
  change(
    renamed(pricingChange('priced_invoice'), 'priced_invoice', local, local),
  );

export const RULE_COPIES = ['percent_off', 'amount_off', 'no_charge'] as const;
export const ALL_COPIES = [
  'item',
  'quantity',
  'unit_price',
  ...RULE_COPIES,
] as const;

/** "Bill" from an order's lines onto an invoice, copying the named columns. */
export function billOrder(
  order: string,
  document: string,
  copies: readonly string[] = ALL_COPIES,
  lines: Record<string, unknown> = {},
): Record<string, unknown> {
  const copy = copies.map((name) => ({
    from: field(`${order}_lines_${name}`),
    to: field(`${document}_lines_${name}`),
  }));
  return {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: `Bill onto ${document.replaceAll('_', ' ')}`,
    source: entity(order),
    target: {
      kind: 'bill',
      document: entity(document),
      counterparty: relation(`${order}_account`),
      currency: { fieldId: field(`${order}_currency`) },
      lines: {
        kind: 'relation',
        relation: relation(`${order}_lines_parent`),
        amount: field(`${order}_lines_amount`),
        ...(copy.length && { copy }),
        ...lines,
      },
      earned: { kind: 'pressDay' },
    },
  };
}

/**
 * Orders whose discount column has another name than the invoice's.
 * `named_order` keeps a typed Amount and no rules, so nothing says that
 * “Rebate percent” is a discount. `mixed_order` has a second amount, Net,
 * worked out from the typed Amount less it: its own rules say so.
 */
const RENAMED = [
  ['named_order', 'Named order', []],
  ['mixed_order', 'Mixed order', ['Net']],
] as const;
const otherNames = ([local, label, extra]: (typeof RENAMED)[number]) =>
  change({
    kind: 'changeSet',
    patches: JSON.parse(
      JSON.stringify(
        renamed(pricedDocument('priced_order'), 'priced_order', local, label),
      )
        .replaceAll('Percent off', 'Rebate percent')
        .replace(/(\{"label":"Amount",[^{}]*\{[^{}]*\}\})/u, (amount) =>
          [
            amount,
            ...extra.map((name) => amount.replace('"Amount"', `"${name}"`)),
          ].join(','),
        ),
    ) as unknown[],
  });
const net = () => {
  const at = (name: string) => field(`mixed_order_lines_${name}`);
  return change({
    ...pricingChange('priced_order'),
    entity: entity('mixed_order_lines'),
    value: {
      kind: 'derived',
      fieldId: at('net'),
      expression: { kind: 'field', fieldId: at('amount') },
      pricing: { percentOffFieldId: at('rebate_percent') },
    },
  });
};

/**
 * Orders with a buying side: a Cost less “Buying discount”, their only
 * pricing rule, beside a plain Amount for the customer. `cost_order` buys at
 * its own Buying price and has no other discount column; `both_order` buys at
 * a discount off the same Unit price and also has the customer's own
 * “Percent off”.
 */
const buyingOrder = (local: string, label: string, ownDiscount: boolean) => {
  const at = (name: string) => field(`${local}_lines_${name}`);
  const plain = '{"label":"Percent off","type":"decimal","scale":2}';
  const buying = plain.replace('Percent off', 'Buying discount');
  return [
    change({
      kind: 'changeSet',
      patches: JSON.parse(
        JSON.stringify(
          renamed(pricedDocument('priced_order'), 'priced_order', local, label),
        )
          .replace(plain, ownDiscount ? `${plain},${buying}` : buying)
          .replace(/(\{"label":"Amount",[^{}]*\{[^{}]*\}\})/u, (amount) =>
            ['Amount', 'Buying price', 'Cost']
              .map((name) => amount.replace('"Amount"', `"${name}"`))
              .join(','),
          ),
      ) as unknown[],
    }),
    change({
      ...pricingChange('priced_order'),
      entity: entity(`${local}_lines`),
      value: {
        kind: 'derived',
        fieldId: at('cost'),
        expression: {
          kind: 'arithmetic',
          operator: 'multiply',
          left: { kind: 'field', fieldId: at('quantity') },
          right: {
            kind: 'field',
            fieldId: at(ownDiscount ? 'unit_price' : 'buying_price'),
          },
        },
        pricing: { percentOffFieldId: at('buying_discount') },
      },
    }),
  ];
};

/**
 * An order whose Amount is calculated (Quantity x Unit price) with no rules,
 * beside discount columns it does not take off, and its Bill button. Kept out
 * of `supplyTypes`: a test that needs it installs it beside them.
 */
export const countedOrder = () => {
  const { value, ...rest } = pricingChange('priced_order');
  const plain = { ...value, pricing: undefined };
  return [
    change({
      kind: 'changeSet',
      patches: renamed(
        pricedDocument('priced_order'),
        'priced_order',
        'counted_order',
        'Counted order',
      ),
    }),
    change(
      renamed({ ...rest, value: plain }, 'priced_order', 'counted_order', ''),
    ),
  ];
};
export const countedBill = () => billOrder('counted_order', 'priced_invoice');

/** The record types, no Bill button yet. */
export const supplyTypes = () => [
  ...buyingOrder('cost_order', 'Cost order', false),
  ...buyingOrder('both_order', 'Both order', true),
  ...RENAMED.map(otherNames),
  net(),
  ...pricedChanges(['priced_order', 'priced_invoice']),
  change({
    kind: 'changeSet',
    patches: renamed(
      pricedDocument('priced_order'),
      'priced_order',
      'plain_order',
      'Plain order',
    ),
  }),
  invoice('short_invoice', 'Short invoice', false),
  priced('short_invoice'),
  invoice('taxed_invoice', 'Taxed invoice', true),
  invoice('taxed_priced', 'Taxed priced', true),
  priced('taxed_priced'),
];

const TAX = { taxCode: { code: 'TEST-GST' } };
const PRICE = ['item', 'quantity', 'unit_price'] as const;
/** Bill naming one source discount for the invoice's “Percent off”. */
export const billChoosing = (
  order: string,
  document: string,
  amount: string,
  discount?: string,
) =>
  billOrder(order, document, [], {
    amount: field(`${order}_lines_${amount}`),
    copy: [
      ...PRICE.map((name) => [name, name]),
      ...(discount === undefined ? [] : [[discount, 'percent_off']]),
    ].map(([from, to]) => ({
      from: field(`${order}_lines_${from!}`),
      to: field(`${document}_lines_${to!}`),
    })),
  });
/** Every Bill button the PostgreSQL journey presses; each order on one type. */
export const supplyButtons = () => [
  billOrder('priced_order', 'priced_invoice'),
  billOrder('plain_order', 'priced_invoice'),
  billOrder('priced_order', 'short_invoice', [
    'item',
    'quantity',
    'unit_price',
  ]),
  billOrder('priced_order', 'taxed_invoice', ['item'], TAX),
  billOrder('plain_order', 'taxed_priced', ALL_COPIES, TAX),
  billOrder('named_order', 'priced_invoice', [
    'item',
    'quantity',
    'unit_price',
  ]),
  // Round 3: Net with its rebate, Amount without one; and on an order with
  // two discounts off one price, the customer's own and (wrong) our supplier's.
  billChoosing('mixed_order', 'priced_invoice', 'net', 'rebate_percent'),
  billChoosing('mixed_order', 'short_invoice', 'amount'),
  billChoosing('both_order', 'priced_invoice', 'amount', 'percent_off'),
  billChoosing('both_order', 'short_invoice', 'amount', 'buying_discount'),
  // Last, so the check of a change being saved is asked of it: MANY-MAKERS-1
  // refuses a new button onto a second type of invoice. The ones above stand
  // as buttons recorded before that rule, which stay.
  billOrder('cost_order', 'priced_invoice', [
    'item',
    'quantity',
    'unit_price',
    'amount_off',
    'no_charge',
  ]),
];

export const applyTo = (on: unknown, members: readonly unknown[]) =>
  applyCustomizationPatches(on as never, members.map(change), undefined, true);

export function supplyAuthored(members: readonly unknown[] = supplyButtons()) {
  const result = applyTo(firstPartyAuthored, [
    ...supplyTypes(),
    ...members.map(change),
  ]);
  if (result.status !== 'applied') throw new Error(JSON.stringify(result));
  return result.authored;
}

/** `more`: other Customize changes installed beside the supply types. */
export function supplyApplication(
  more: readonly unknown[] = [],
  /** LOT-SERIAL-2: without its later reader rung, to measure this one's. */
  numbers = true,
) {
  const made = supplyAuthored([...supplyButtons(), ...more]);
  const authored = numbers ? made : withoutNumberInputs(made);
  return rentalApplication(authored, customPermissionBindings(authored));
}
