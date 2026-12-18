/**
 * RATED-SOURCES-1 test fixture (rule 17: a test case only, no business word
 * in runtime code). On top of the BILLABLE-SOURCES-1 invoice and client, the
 * owner builds:
 *
 * - Freight rate (a rate table): Zone, Sheet, From weight, Per kg; and a
 *   Shipment (Zone, Sheet, Weight) billed Weight x the Per kg of the row of
 *   its zone and sheet with the largest From weight at or below its weight
 *   (a zone and weight-break table; a second rate sheet is just more rows);
 * - Mileage rate (a rate table): From miles, Per mile; and a Trip (Start
 *   reading, End reading, Miles = End - Start, a formula) billed Miles x the
 *   band its Miles fall in (a meter delta as the quantity);
 * - Rental (Out, Back, Day rate, Weekend rate, Minimum days) whose
 *   Billable days = max(all days, Minimum days), Customer discount = the
 *   Discount percent of its Client (read from the customer record, never
 *   typed on the rental) and Day price = the weekend rate when the rental
 *   spans a weekend, less the customer discount, half even: all formulas,
 *   billed Billable days x Day price;
 * - Express shipment (Zone, Service, Weight) priced from the SAME Freight
 *   rate table, but its Express per kg column and matched on Sheet = its
 *   Service and Zone = its Zone (another read of one table);
 * - Visit (Hours) priced by the Visit price of the company-owned Price list
 *   record it links to (a linked price read only in the invoice's company).
 *
 * Every price is a calculation: a band, a zone and a weight break are
 * lookups the price formula reads. All five are collected by one "Collect
 * billable" button on the invoice.
 */
import assert from 'node:assert/strict';

import * as customization from '../../packages/customization/src/index.js';
import { BILLABLE } from './billable-fixture.js';

const NS = 'northstar.app:';
export const RATED = {
  ...BILLABLE,
  freightRate: `${NS}entity.custom_freight_rate`,
  mileageRate: `${NS}entity.custom_mileage_rate`,
  shipment: `${NS}entity.custom_shipment`,
  shipmentClient: `${NS}relation.custom_shipment_client`,
  trip: `${NS}entity.custom_trip`,
  tripClient: `${NS}relation.custom_trip_client`,
  rental: `${NS}entity.custom_rental`,
  rentalClient: `${NS}relation.custom_rental_client`,
  express: `${NS}entity.custom_express_shipment`,
  expressClient: `${NS}relation.custom_express_shipment_client`,
  priceList: `${NS}entity.custom_price_list`,
  visit: `${NS}entity.custom_visit`,
  visitClient: `${NS}relation.custom_visit_client`,
  visitPriceList: `${NS}relation.custom_visit_price_list`,
} as const;
const r = RATED;
const f = r.field;

function billable(
  label: string,
  entity: string,
  fields: readonly Record<string, unknown>[],
) {
  return [
    {
      kind: 'addRecordType',
      label,
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
        ...fields,
      ],
    },
    {
      kind: 'addLink',
      entity,
      label: 'Client',
      target: r.client,
      required: true,
    },
    {
      kind: 'declareLifecycle',
      entity,
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Done' }],
      transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
    },
  ];
}

/** The rate tables and the three billable types (one change set). */
export function ratedTypes() {
  return {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Freight rate',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Zone', type: 'text' },
          { label: 'Sheet', type: 'text' },
          { label: 'From weight', type: 'decimal', scale: 2 },
          { label: 'Per kg', type: 'decimal', scale: 4 },
          { label: 'Express per kg', type: 'decimal', scale: 4 },
        ],
      },
      // The customer's own discount, read by the rental's formula.
      {
        kind: 'addField',
        entity: r.client,
        field: { label: 'Discount percent', type: 'decimal', scale: 2 },
      },
      {
        kind: 'addRecordType',
        label: 'Mileage rate',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'From miles', type: 'decimal', scale: 1 },
          { label: 'Per mile', type: 'decimal', scale: 2 },
        ],
      },
      ...billable('Shipment', r.shipment, [
        { label: 'Zone', type: 'text' },
        { label: 'Sheet', type: 'text' },
        { label: 'Weight', type: 'decimal', scale: 2 },
        { label: 'Shipped on', type: 'date' },
      ]),
      ...billable('Trip', r.trip, [
        { label: 'Start reading', type: 'decimal', scale: 1 },
        { label: 'End reading', type: 'decimal', scale: 1 },
        { label: 'Miles', type: 'decimal', scale: 1 },
        { label: 'Driven on', type: 'date' },
      ]),
      ...billable('Rental', r.rental, [
        { label: 'Out', type: 'date' },
        { label: 'Back', type: 'date' },
        { label: 'Day rate', type: 'decimal', scale: 2 },
        { label: 'Weekend rate', type: 'decimal', scale: 2 },
        { label: 'Customer discount', type: 'decimal', scale: 2 },
        { label: 'Minimum days', type: 'decimal', scale: 0 },
        { label: 'Weekend days', type: 'decimal', scale: 0 },
        { label: 'Billable days', type: 'decimal', scale: 0 },
        { label: 'Base rate', type: 'decimal', scale: 2 },
        { label: 'Discount share', type: 'decimal', scale: 4 },
        { label: 'Day price', type: 'decimal', scale: 2 },
      ]),
      ...billable('Express shipment', r.express, [
        { label: 'Zone', type: 'text' },
        { label: 'Service', type: 'text' },
        { label: 'Weight', type: 'decimal', scale: 2 },
        { label: 'Shipped on', type: 'date' },
      ]),
    ],
  } as const;
}

/** A company-owned price list and a Visit priced through a link to it. */
export function ratedLinkedTypes() {
  return {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Price list',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Visit price', type: 'decimal', scale: 2 },
        ],
      },
      ...billable('Visit', r.visit, [
        { label: 'Hours', type: 'decimal', scale: 2 },
        { label: 'Visited on', type: 'date' },
      ]),
      {
        kind: 'addLink',
        entity: r.visit,
        label: 'Price list',
        target: r.priceList,
        required: true,
      },
    ],
  } as const;
}

const picker = (entity: string, labels: readonly string[]) =>
  labels.map((label) => ({
    label,
    fieldId: `${NS}field.custom_${entity.split('custom_')[1]!}_${label.toLowerCase().replaceAll(' ', '_')}`,
  }));
const TRIP = picker(r.trip, ['Start reading', 'End reading', 'Miles']);
const RENTAL = [
  ...picker(r.rental, [
    'Out',
    'Back',
    'Day rate',
    'Weekend rate',
    'Customer discount',
    'Minimum days',
    'Weekend days',
    'Billable days',
    'Base rate',
    'Discount share',
    'Day price',
  ]),
  // UNIVERSAL-CALCULATIONS-2 (a): a number of the record its link points to.
  {
    label: 'Discount percent',
    fieldId: `${NS}field.custom_client_discount_percent`,
    relationId: r.rentalClient,
    link: 'Client',
  },
];

/** The owner's formulas as typed in the formula editor (addDerivedValue). */
export const RATED_FORMULAS = [
  [r.trip, TRIP, 'Miles', '[End reading] - [Start reading]'],
  [r.rental, RENTAL, 'Weekend days', 'weekend_days([Out], [Back])'],
  [
    r.rental,
    RENTAL,
    'Billable days',
    'max(weekdays([Out], [Back]) + [Weekend days], [Minimum days])',
  ],
  [
    r.rental,
    RENTAL,
    'Base rate',
    'if([Weekend days] > 0, [Weekend rate], [Day rate])',
  ],
  [r.rental, RENTAL, 'Customer discount', '[Client].[Discount percent]'],
  [r.rental, RENTAL, 'Discount share', '[Customer discount] / 100'],
  [
    r.rental,
    RENTAL,
    'Day price',
    'round([Base rate] - [Base rate] * [Discount share], 2, half_even)',
  ],
] as const;

export function ratedFormulas() {
  return {
    kind: 'changeSet',
    patches: RATED_FORMULAS.map(([entity, fields, target, text]) => {
      const parsed = customization.parseFormula(text, fields);
      assert.equal(
        parsed.status,
        'parsed',
        `${target}: ${JSON.stringify(parsed)}`,
      );
      return {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity,
        value: {
          kind: 'derived',
          fieldId: fields.find((x) => x.label === target)!.fieldId,
          expression: (parsed as { term: unknown }).term,
        },
      };
    }),
  } as const;
}

const revenue = 'northstar.ledger:role.revenue';

/** The three rated sources, as the collect member names them. */
export function ratedSources() {
  return [
    {
      entity: r.shipment,
      counterparty: r.shipmentClient,
      currency: { fieldId: f('shipment_currency') },
      states: [r.state('shipment_done')],
      earned: f('shipment_shipped_on'),
      quantity: { fieldId: f('shipment_weight') },
      // The Per kg looked up in the band of its zone and sheet.
      price: {
        expression: { kind: 'field', fieldId: f('freight_rate_per_kg') },
        lookups: [
          {
            table: r.freightRate,
            value: f('freight_rate_per_kg'),
            from: f('freight_rate_from_weight'),
            match: [
              { table: f('freight_rate_zone'), record: f('shipment_zone') },
              { table: f('freight_rate_sheet'), record: f('shipment_sheet') },
            ],
          },
        ],
      },
      roleId: revenue,
      copy: [{ from: f('shipment_name'), to: f('invoice_lines_item') }],
    },
    {
      entity: r.trip,
      counterparty: r.tripClient,
      currency: { fieldId: f('trip_currency') },
      states: [r.state('trip_done')],
      earned: f('trip_driven_on'),
      quantity: { fieldId: f('trip_miles') },
      // The Per mile of the band its Miles fall in.
      price: {
        expression: { kind: 'field', fieldId: f('mileage_rate_per_mile') },
        lookups: [
          {
            table: r.mileageRate,
            value: f('mileage_rate_per_mile'),
            from: f('mileage_rate_from_miles'),
            on: f('trip_miles'),
          },
        ],
      },
      roleId: revenue,
      copy: [{ from: f('trip_name'), to: f('invoice_lines_item') }],
    },
    {
      entity: r.rental,
      counterparty: r.rentalClient,
      currency: { fieldId: f('rental_currency') },
      states: [r.state('rental_done')],
      earned: f('rental_back'),
      quantity: { fieldId: f('rental_billable_days') },
      price: { fieldId: f('rental_day_price') },
      roleId: revenue,
      copy: [{ from: f('rental_name'), to: f('invoice_lines_item') }],
    },
    {
      entity: r.express,
      counterparty: r.expressClient,
      currency: { fieldId: f('express_shipment_currency') },
      states: [r.state('express_shipment_done')],
      earned: f('express_shipment_shipped_on'),
      quantity: { fieldId: f('express_shipment_weight') },
      // The same Freight rate table, another column and other keys.
      price: {
        expression: {
          kind: 'field',
          fieldId: f('freight_rate_express_per_kg'),
        },
        lookups: [
          {
            table: r.freightRate,
            value: f('freight_rate_express_per_kg'),
            from: f('freight_rate_from_weight'),
            match: [
              {
                table: f('freight_rate_sheet'),
                record: f('express_shipment_service'),
              },
              {
                table: f('freight_rate_zone'),
                record: f('express_shipment_zone'),
              },
            ],
          },
        ],
      },
      roleId: revenue,
      copy: [{ from: f('express_shipment_name'), to: f('invoice_lines_item') }],
    },
    {
      entity: r.visit,
      counterparty: r.visitClient,
      currency: { fieldId: f('visit_currency') },
      states: [r.state('visit_done')],
      earned: f('visit_visited_on'),
      quantity: { fieldId: f('visit_hours') },
      price: { via: r.visitPriceList, fieldId: f('price_list_visit_price') },
      roleId: revenue,
      copy: [{ from: f('visit_name'), to: f('invoice_lines_item') }],
    },
  ];
}

/** "Collect billable" on the invoice over the three rated sources. */
export function collectRated(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Collect billable',
    source: r.invoice,
    target: {
      kind: 'collect',
      period: { from: f('invoice_period_from'), to: f('invoice_period_to') },
      sources: ratedSources(),
    },
    ...overrides,
  };
}
