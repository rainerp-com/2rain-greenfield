// postgres-suite: postgres-842 (estimate 480 s)
/**
 * FORTY-AGAIN-1: tasks 12, 16, 33 and 34 of the forty everyday tasks, by
 * clicking in the real sign-in, by Omar with the role of the shop floor: what
 * five frames need, the goods in two parts, the frames into stock with their
 * numbers, and out in two parts. Each is taken back and done once more. The
 * record is docs/execution/packets/FORTY-AGAIN-1.md.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { MAKING_STEPS } from '../helpers/forty-again-design.js';
import * as making from '../helpers/forty-again-making.js';
import { balances } from '../helpers/forty-again-ten.js';
import { withThreeInOne } from '../helpers/three-in-one.js';
import { threeInOneInitial } from '../helpers/three-in-one-setup.js';

test('Omar makes five frames and ships four', { timeout: 1_200_000 }, (t) =>
  withThreeInOne(
    t,
    async (shop) => {
      const maker = await making.openMakingShop(shop);
      shop.mark('the shop and Omar');
      const work = await making.whatFiveNeed(shop, maker);
      shop.mark('12');
      await making.inTwoParts(shop, maker);
      shop.mark('16');
      await making.freightAndMaterial(shop, maker, work);
      shop.mark('22 and 25, in short');
      await making.framesIntoStock(shop, maker, work);
      shop.mark('33');
      await making.shippedInTwo(shop, maker);
      shop.mark('34');
      // 58.80 of bars, a kit at 23.10 and a frame at 96.90 are left; the goods
      // are received and not billed, the carrier and the galvaniser not paid.
      assert.deepEqual(await balances(shop), {
        '1100': '1240.00',
        '1200': '178.80',
        '2000': '-98.40',
        '2400': '-468.00',
        '4000': '-1240.00',
        '5000': '387.60',
      });
    },
    { worker: true, initial: () => threeInOneInitial(MAKING_STEPS()) },
  ),
);
