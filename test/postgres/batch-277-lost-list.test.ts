// postgres-suite: postgres-697 (estimate 270 s)
/**
 * BATCH-277: PICK-LIST-1 beside LOST-UNIT-2. A machine is lost while a later
 * order has booked it: nobody is sent to fetch it, and that order does not
 * vanish from the list, which says that another one must be chosen. Its line
 * books a machine of its own and has no name: it is called by its first words.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { listOfLines } from '../helpers/batch-277-list.js';
import { LOST_OF_SEVERAL } from '../helpers/lost-of-several-steps.js';
import { lostOfSeveral } from '../helpers/lost-of-several.js';
import { at as wall } from '../helpers/lost-unit-world.js';
import { at, withProofWorld } from '../helpers/proof-world.js';
import { PUMP, RULE, UNIT } from '../helpers/several-units-steps.js';

test(
  'BATCH-277: a lost machine that a later order booked',
  { timeout: 900_000 },
  async () =>
    withProofWorld('batch-277-lost-list', LOST_OF_SEVERAL, async (w) => {
      const now = () => w.clock(Date.now());
      const start = wall(-3);
      const later = wall(10);
      await now();
      const l = await lostOfSeveral(w);
      const [p1] = l.pumps as [string, string, string];
      await w.edit(PUMP, p1, { replacement_price: '9400' });

      const first = await l.order(await w.party('Birk'));
      const early = await first.unit(start, wall(3));
      await w.publish(UNIT, early.line, RULE, {
        day: '90',
        week: '630',
        fourWeek: '2520',
      });
      await first.move('agree');
      await early.move('agree');
      // Only the hold itself is made on that day: the clock goes on.
      await w.clock(start);
      await early.hold(p1);
      await early.confirm();
      await now();
      await early.out(new Date(at(start)).toISOString());
      await now();

      const second = await l.order(await w.party('Cedar'));
      const next = await second.unit(later, wall(12));
      await second.move('agree');
      await next.move('agree');
      await next.hold(p1);
      await next.confirm();

      const list = await listOfLines(w, later.slice(0, 10));
      const booked = [['Depot (DEPOT)', 'P-1', next.line, null]];
      assert.deepEqual(await list.units(), booked);

      await l.report(early.line, wall(-1).slice(0, 10));
      const lost = [
        [null, 'The booked one is lost, choose another', next.line, 'lost'],
      ];
      for (const place of [null, l.depot, l.outAt])
        assert.deepEqual(await list.units(place), lost);
      const page = await list.page();
      assert.match(page, /The booked one is lost, choose another Unit 1/u);
      assert.doesNotMatch(page, /P-1|Nothing is to be taken/u);

      await l.undo(early.line);
      assert.deepEqual(await list.units(), booked);
    }),
);
