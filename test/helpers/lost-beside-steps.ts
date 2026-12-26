/**
 * BATCH-276, LOST-UNIT-2 beside the pieces it was joined with: the company of
 * `lost-unit-design.ts` whose unit can be exchanged for a reason, written down
 * as a Swap (EXCHANGE-ASKS-1), and whose place may be changed on a saved one
 * (MOVE-IN-BOOKS-1). Drafts only, no database.
 */
import {
  draftSlotExchange,
  slotExchangeTargets,
} from '../../packages/customization/src/booking-slot-exchange.js';
import { resultMarkSources } from '../../packages/customization/src/apply/declare-result-mark.js';
import {
  draftPriceRule,
  draftSlotStock,
  slotStockTargets,
} from '../../packages/customization/src/index.js';
import {
  does,
  LOST_BARE_STEPS,
  LOST_SLOT,
  LOST_STEPS,
} from './lost-unit-design.js';
import { free } from './sell-home-steps.js';
import {
  entity,
  field,
  link,
  normalized,
  recordType,
  relation,
  set,
  TYPES,
  type Step,
} from './three-in-one-setup.js';

export const SWAP = 'custom_swap';
const swaps: Step = {
  name: 'An exchange is written down as a Swap',
  draft: () =>
    set([
      recordType('Swap', [
        { label: 'Name', type: 'text', required: true },
        { label: 'Day', type: 'date' },
        { label: 'Why', type: 'text' },
      ]),
      link(entity(SWAP), 'Order', entity(TYPES.rental), false),
      link(entity(SWAP), 'Came back', entity(TYPES.unit), false),
      link(entity(SWAP), 'Went out', entity(TYPES.unit), false),
      {
        kind: 'declareLifecycle',
        entity: entity(SWAP),
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Taken back', role: 'blocked' }],
        transitions: [
          { label: 'Take back', from: 'Open', to: 'Taken back', cancels: true },
        ],
      },
    ]),
};
const exchanged: Step = {
  name: 'An exchange asks why',
  draft: (authored) =>
    draftSlotExchange(slotExchangeTargets(normalized(authored)), {
      action: 'allowExchange',
      slotId: LOST_SLOT,
      askReason: true,
      writeDown: {
        record: entity(SWAP),
        link: relation(`${SWAP}_order`),
        cameBack: relation(`${SWAP}_came_back`),
        wentOut: relation(`${SWAP}_went_out`),
        copies: [
          {
            to: field(`${SWAP}_name`),
            from: field(`${TYPES.rental}_name`),
          },
        ],
        day: field(`${SWAP}_day`),
        reason: field(`${SWAP}_why`),
        undo: `northstar.app:operation.${SWAP}_action_take_back`,
      },
    }),
};
export const keptLater: Step = {
  name: 'Where a unit is kept may be changed later',
  draft: (authored) =>
    draftSlotStock(slotStockTargets(authored), {
      action: 'linkStock',
      slotId: LOST_SLOT,
      item: relation(`${TYPES.unit}_stock_item`),
      location: relation(`${TYPES.unit}_kept_at`),
      outLocation: relation(`${TYPES.unit}_out_at`),
      placeChanges: true,
    })[0],
};
export const LOST_BESIDE_STEPS: readonly Step[] = LOST_STEPS.flatMap((step) =>
  step.name === 'Hand over and Return move the unit in stock'
    ? [swaps, exchanged, step, keptLater]
    : [step],
);

export const SHOP = 'custom_shop';
const ORDER = TYPES.rental;
/** What costs and brings in money is told by shop (SHOP-RESULT-1A and 2): the
 * order says whose goods leave, and an invoice whose income it is. */
const shops: readonly Step[] = [
  {
    name: 'Shops, and the links to them',
    draft: () =>
      set([
        {
          kind: 'addRecordType',
          label: 'Shop',
          companyOwnership: 'tenantShared',
          fields: [{ type: 'text', label: 'Name' }],
        },
        ...[ORDER, TYPES.invoice].map((from) =>
          link(entity(from), 'Shop', entity(SHOP), false),
        ),
      ]),
  },
  {
    name: 'The result by shop',
    draft: (authored) => ({
      kind: 'declareResultMark',
      entity: entity(SHOP),
      name: 'Shop',
      sources: [
        ...new Set(
          resultMarkSources(authored)
            .filter(({ list }) => list === entity(SHOP))
            .map(({ id }) => id),
        ),
      ],
    }),
  },
];
/** A unit is sold only while nobody has it (SELL-HOME-1). */
const sold: readonly Step[] = [
  {
    name: 'A unit can be sold',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(TYPES.unit),
      states: [{ label: 'Sold', role: 'success' }],
      transitions: [{ label: 'Sell', from: 'Available', to: 'Sold' }],
    }),
  },
  {
    name: 'Sold only while free',
    draft: () => free('Sell', 'sale', undefined, TYPES.unit),
  },
];
/** The time by the day and the week, billed as the order says (RHYTHM-CUSTOMER-1). */
export const LOST_MONEY_STEPS: readonly Step[] = [
  ...LOST_STEPS.map((step) =>
    step.name === 'Time rates'
      ? {
          name: step.name,
          draft: (authored: Parameters<Step['draft']>[0]) =>
            draftPriceRule(authored, {
              record: entity(ORDER),
              name: 'Time rates',
              unit: 'day',
              also: ['week'],
              schedule: 'days28',
              rhythm: {},
              currency: 'CAD',
              customer: relation(`${ORDER}_customer`),
              currencyField: field(`${ORDER}_currency`),
              start: field(`${ORDER}_starts_at`),
              end: field(`${ORDER}_ends_at`),
              zone: 'America/Edmonton',
              slot: LOST_SLOT,
              early: 'actualEnd',
              invoice: { target: entity(TYPES.invoice) },
            }),
        }
      : step,
  ),
  ...shops,
  ...sold,
];

const FREE = 'Lost at no charge';
/** A second action of the owner's: the unit is gone, the rent until that day is
 * billed and the unit itself is not. No line of a loss is added, so the action
 * posts the invoice that its charges stand on. */
export const LOST_FREE_STEPS: readonly Step[] = [
  ...LOST_BARE_STEPS,
  {
    name: 'A loss that is not charged, and back',
    draft: (authored) => {
      const back = (
        authored.operations as {
          operationId: string;
          permission: { targetId: string };
        }[]
      ).find(
        ({ operationId }) =>
          operationId === `northstar.app:operation.${ORDER}_unit_return`,
      )!;
      const right = back.permission.targetId;
      return {
        kind: 'extendLifecycle',
        entity: entity(ORDER),
        states: [{ label: 'Lost free', role: 'attention' }],
        transitions: [
          {
            label: FREE,
            from: 'Agreed',
            to: 'Lost free',
            asks: [field(`${ORDER}_lost_on`)],
            right,
          },
          {
            label: `Undo ${FREE.toLowerCase()}`,
            from: 'Lost free',
            to: 'Agreed',
            right,
          },
        ],
      };
    },
  },
  does(FREE, 'End the booking: the Fleet units is lost, on Lost on'),
  does(FREE, 'Write off on the booked Fleet units'),
  does(FREE, 'Generate charges', { whenNothing: 'goOn' }),
  does(FREE, 'Bill losses', { whenNothing: 'goOn' }),
  does(FREE, 'Issue', {}, 'Bill losses'),
  does(`Undo ${FREE.toLowerCase()}`, `Take back ${FREE}`),
];
