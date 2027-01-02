/** CONFIG-2: two cures that need a yes: a step is dropped, and whoever asks
 * may approve. Both on a live design, for an owner who works alone. */
import test from 'node:test';

import { curedLive } from '../helpers/config-cure-live.js';
import {
  entity,
  link,
  operation,
  relation,
  stages,
  type,
} from '../helpers/config-made-up.js';

test(
  'a step over an empty link, and an approval nobody can give',
  { timeout: 300_000 },
  async (t) =>
    curedLive(t, {
      name: 'cure-yes',
      patches: [
        type('Boat'),
        stages(
          'boat',
          ['Moored', 'At sea', 'Cast off'],
          ['At sea', 'Moored', 'Moor'],
        ),
        type('Trip'),
        link('trip', 'Boat', 'boat'),
        stages('trip', ['Planned', 'Out', 'Leave']),
        {
          kind: 'addLinkedStep',
          entity: entity('trip'),
          action: 'Leave',
          link: relation('trip_boat'),
          operation: operation('boat_action_cast_off'),
        },
        type('Oil order'),
        stages('oil_order', ['Written', 'Sent', 'Send']),
        {
          kind: 'requireApproval',
          entity: entity('oil_order'),
          action: 'Send',
        },
      ],
      sorts: ['yes', 'yes'],
      records: async ({ make, press, yesOfMyOwn }) => {
        const trip = await make('trip');
        const oil = await make('oil_order');
        // An action that does nothing else has no page of steps to look at.
        const leave = (reviewed: boolean) => () =>
          press('trip', 'trip_action_leave', trip.recordId, { reviewed });
        const yes = () =>
          yesOfMyOwn('oil_order', 'oil_order_action_send', oil.recordId);
        const send = () =>
          press('oil_order', 'oil_order_action_send', oil.recordId);
        return {
          ids: [trip.recordId, oil.recordId],
          before: [leave(true), leave(false), yes, send],
          after: [leave(false), yes, send],
        };
      },
    }),
);
