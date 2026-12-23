/**
 * TOTALS-KEPT-1: the configured company of THREE-IN-ONE-1 with a total on each
 * record type an engine works on, and on a type that one links to. Rentals
 * (a price rule) total their extras; units (their stock moves with a booking)
 * count their rentals; groups count their units; goods receipts total what
 * came in; purchase orders count their receipts.
 */
import { COST_STEPS, TYPES } from './three-in-one-setup.js';

type Step = (typeof COST_STEPS)[number];
const NS = 'northstar.app';
const entity = (local: string) => `${NS}:entity.${local}`;
const relation = (local: string) => `${NS}:relation.${local}`;
const field = (local: string) => `${NS}:field.${local}`;
export const GROUP = 'custom_unit_groups';
export const RECEIPT = 'custom_goods_receipts';
export const PURCHASE = 'custom_purchase_orders';

export const total = (
  local: string,
  value: Readonly<Record<string, unknown>>,
) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(local),
  value: { kind: 'total', ...value },
});

/** The records the totals read, before any total is asked for. */
export const HOSTS_STEP: Step = {
  name: 'Extras on rentals and groups of units',
  draft: () => ({
    kind: 'changeSet',
    patches: [
      {
        kind: 'addLineTable',
        entity: entity(TYPES.rental),
        label: 'Extras',
        fields: [
          { label: 'Description', type: 'text', required: true },
          {
            label: 'Amount',
            type: 'exactDecimal',
            precision: 20,
            scale: 2,
            required: true,
          },
        ],
      },
      {
        kind: 'addRecordType',
        label: 'Unit groups',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
      },
      {
        kind: 'addLink',
        entity: entity(TYPES.unit),
        label: 'Group',
        target: entity(GROUP),
        required: false,
      },
    ],
  }),
};

export const TOTALS = {
  /** The type with the price rule, and the one it links to. */
  extras: total(TYPES.rental, {
    label: 'Extras total',
    relationId: relation(`${TYPES.rental}_lines_parent`),
    operator: 'sum',
    aggregandFieldId: field(`${TYPES.rental}_lines_amount`),
  }),
  rentals: total(TYPES.unit, {
    label: 'Rentals so far',
    relationId: relation(`${TYPES.rental}_rented_unit`),
    operator: 'count',
  }),
  /** The type a booked unit's group is: the unit's stock moves. */
  units: total(GROUP, {
    label: 'Units in group',
    relationId: relation(`${TYPES.unit}_group`),
    operator: 'count',
  }),
  /** The goods receipt, and the order it links to. */
  received: total(RECEIPT, {
    label: 'Received in all',
    relationId: relation(`${RECEIPT}_lines_parent`),
    operator: 'sum',
    aggregandFieldId: field(`${RECEIPT}_lines_received`),
  }),
  arrivals: total(PURCHASE, {
    label: 'Arrivals',
    relationId: relation(`${RECEIPT}_purchase_order`),
    operator: 'count',
  }),
} as const;

/** The company without its costed supplies, which no total here reads. */
export const HOST_STEPS: readonly Step[] = [
  ...COST_STEPS.filter((s) => s.name !== 'Rentals and units collect cost too'),
  HOSTS_STEP,
];
export const TOTALS_STEPS: readonly Step[] = [
  ...HOST_STEPS,
  {
    name: 'Totals beside the engines',
    draft: () => ({ kind: 'changeSet', patches: Object.values(TOTALS) }),
  },
];
