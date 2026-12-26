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
import {
  draftSlotStock,
  slotStockTargets,
} from '../../packages/customization/src/index.js';
import { LOST_SLOT, LOST_STEPS } from './lost-unit-design.js';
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
const keptLater: Step = {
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
