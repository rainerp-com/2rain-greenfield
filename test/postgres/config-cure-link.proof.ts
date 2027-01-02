/** CONFIG-2: an order was made without its place, and an arrival needs one. */
import test from 'node:test';

import { curedLive } from '../helpers/config-cure-live.js';
import {
  entity,
  field,
  link,
  relation,
  type,
} from '../helpers/config-made-up.js';

const makes = (
  label: string,
  source: string,
  goal: string,
  header: readonly (readonly [string, string])[],
) => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label,
  source: entity(source),
  target: {
    kind: 'create',
    entity: entity(goal),
    backLink: relation(`${goal}_${source}`),
    header: header.map(([from, to]) => ({ from, to })),
    repeat: 'once',
  },
});

test(
  'a link that could never be filled in, cured on a live design',
  { timeout: 300_000 },
  async (t) =>
    curedLive(t, {
      name: 'cure-link',
      patches: [
        type('Place'),
        type('Wish'),
        type('Order'),
        link('order', 'Wish', 'wish'),
        link('order', 'Place', 'place'),
        type('Arrival'),
        link('arrival', 'Order', 'order'),
        link('arrival', 'Place', 'place', true),
        makes('Order it', 'wish', 'order', [
          [field('wish_name'), field('order_name')],
        ]),
        makes('It came', 'order', 'arrival', [
          [field('order_name'), field('arrival_name')],
          [relation('order_place'), relation('arrival_place')],
        ]),
      ],
      sorts: ['alone', 'alone'],
      records: async ({ make, press, setLink }) => {
        const place = await make('place');
        const order = await make('order');
        const fill = () =>
          setLink('order', 'place', order.recordId, place.recordId);
        const came = () =>
          press('order', 'order_arrival_generate', order.recordId);
        return {
          ids: [place.recordId, order.recordId],
          before: [fill, came],
          after: [fill, came],
        };
      },
    }),
);
