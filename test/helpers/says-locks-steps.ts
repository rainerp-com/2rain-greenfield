/**
 * LOST-SAYS-1, part 7: the order of `LOST_OF_SEVERAL`, whose lines have a second,
 * shorter pair of actions: a unit is charged and gone, with no rent, and that is
 * taken back. Such a list takes no coverage; for two products it shares no stock
 * key either, so only the order of the rows keeps two of them apart.
 */
import { doesOn } from './lost-unit-design.js';
import { LOST_OF_SEVERAL, planVisit } from './lost-of-several-steps.js';
import { ORDER, UNIT } from './several-units-steps.js';
import {
  entity,
  field,
  link,
  recordType,
  set,
  type Step,
} from './three-in-one-setup.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
export const CHARGE = `${NS}:operation.${UNIT}_action_charge_it`;
export const FOUND = `${NS}:operation.${UNIT}_action_it_is_found`;
const CHECK = entity('custom_checks');
const step = doesOn(entity(UNIT));
export const LOCK_STEPS: readonly Step[] = [
  // Without the visit that follows a unit: a list with followers waits for the
  // company first, which would hide what is proven here.
  ...LOST_OF_SEVERAL.filter((one) => !planVisit.includes(one)),
  {
    name: 'Charge it, and back, on the unit',
    draft: (authored) => {
      const back = (authored.operations as Row[]).find(
        (op) => op.operationId === `${NS}:operation.${UNIT}_pump_return`,
      )!;
      const right = (back.permission as Row).targetId;
      return {
        kind: 'extendLifecycle',
        entity: entity(UNIT),
        states: [{ label: 'Charged', role: 'attention' }],
        transitions: [
          {
            label: 'Charge it',
            from: 'Agreed',
            to: 'Charged',
            asks: [field(`${UNIT}_lost_on`)],
            right,
          },
          { label: 'It is found', from: 'Charged', to: 'Agreed', right },
        ],
      };
    },
  },
  {
    name: 'An order has a button that makes a check of it',
    draft: () =>
      set([
        recordType('Checks', [{ label: 'Name', type: 'text' }]),
        link(CHECK, 'Order', entity(ORDER), false),
        {
          kind: 'declareDocumentGeneration',
          schemaVersion: 'v6',
          label: 'Plan a check',
          source: entity(ORDER),
          target: {
            kind: 'create',
            entity: CHECK,
            backLink: `${CHECK.replace(':entity.', ':relation.')}_order`,
            header: [
              {
                from: field(`${ORDER}_name`),
                to: field('custom_checks_name'),
              },
            ],
            repeat: 'eachPress',
          },
        },
      ]),
  },
  step('Charge it', 'End the booking: the Pumps is lost, on Lost on'),
  step('Charge it', 'Write off on the booked Pumps'),
  step('Charge it', 'Add a line to Losses, charged at Replacement price'),
  step('Charge it', 'Take losses from stock', { whenNothing: 'goOn' }),
  step('Charge it', 'Take from stock'),
  step('Charge it', 'Bill losses', { whenNothing: 'goOn' }),
  step('Charge it', 'Issue', {}, 'Bill losses'),
  step('It is found', 'Take back Charge it'),
];
