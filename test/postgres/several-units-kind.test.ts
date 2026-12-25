// postgres-suite: postgres-488 (estimate 191 s)
/**
 * SEVERAL-UNITS-1, S17 on PostgreSQL: three pumps of a kind, one booked by
 * name, so two are free for whoever asks for the kind. Works today for units
 * that are not stock; `test/unit/several-units.test.ts` holds the refusal for
 * units that are.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withProofWorld, type Json } from '../helpers/proof-world.js';
import {
  KIND,
  NO_STOCK_STEPS,
  UNIT,
  kinds,
  severalUnits,
} from '../helpers/several-units.js';

test(
  'a kind and its named units share one count',
  { timeout: 900_000 },
  async () => {
    await withProofWorld(
      'several-units-kind',
      [...NO_STOCK_STEPS, ...kinds],
      async (w) => {
        const s = await severalUnits(w);
        const own = (w.authored().operations as Json[]).flatMap((o) => {
          const b = o.booking as Json | undefined;
          return b?.resourceEntity === `northstar.app:entity.${KIND}`
            ? [[String(b.operation), String(o.operationId).split('.').at(-1)!]]
            : [];
        });
        const op = Object.fromEntries(own) as Record<string, string>;
        const kind = await w.create(KIND, { name: 'Small' });
        for (const [k, pump] of s.pumps.entries())
          await w.press(op.addMember!, {
            ...(await w.onRecord(KIND, kind)),
            arguments: {
              resourceId: pump,
              membershipRevision: k,
              reason: 'Small',
            },
          });
        const from = '2027-06-10T09:00',
          to = '2027-06-12T09:00';
        await w.clock('2027-06-01T09:00');
        const alder = await (
          await s.order(await w.party('Alder'))
        ).unit(from, to);
        const birkOrder = await s.order(await w.party('Birk'));
        const ask = async (quantity: string, unit: string) =>
          w.tried(op.hold!, {
            ...(await w.onRecord(UNIT, unit)),
            arguments: {
              resourceId: kind,
              quantity,
              interval: { kind: 'time', start: from, end: to },
            },
          });
        await alder.move('agree');
        await alder.hold(s.pumps[0]!);
        await alder.confirm();
        const birk = await birkOrder.unit(from, to);
        await birk.move('agree');
        const three = await ask('3', birk.line);
        assert.match(three, /booking\.classCapacityTaken/u);
        assert.equal(await ask('2', birk.line), 'succeeded');
        // None is left, by kind or by name.
        const cedar = await birkOrder.unit(from, to);
        await cedar.move('agree');
        assert.match(await ask('1', cedar.line), /booking\./u);
        await assert.rejects(cedar.hold(s.pumps[1]!), /booking\./u);
      },
    );
  },
);
