/** CHECK-JOIN-2. Press every way the setup check offers for stock orders. */
import assert from 'node:assert/strict';

import {
  STOCK_OUTSIDE,
  STOCK_SETTING,
} from '../../packages/canonical-model/src/config-blocks-goods.js';
import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import { entity, id, operation } from '../helpers/config-made-up.js';
import { pressWay, sayWay } from '../helpers/config-ways.js';
import {
  at,
  CALLS,
  SALES,
  shop,
  WAITS,
  type Desk,
} from '../helpers/config-taken-world.js';

/** CHECK-JOIN-2: a slip begins where the button that writes it leaves it, so the
 * check can give a way for each act of it. Each goes. */
const everyWay =
  (...types: readonly string[]) =>
  async (desk: Desk) => {
    const { shelf, full } = await shop(desk);
    const report = checkConfig(desk.design, {
      companies: [
        {
          name: 'north',
          settings: { [STOCK_SETTING]: STOCK_OUTSIDE, books: 'notBegun' },
          setUp: [CALENDAR.id],
        },
      ],
    });
    const ways = types.flatMap((type) =>
      ['', '_lines', '_lines_stock_slip', '_lines_stock_return'].flatMap(
        (one) => {
          assert.equal(report.types.get(entity(type + one)), 'holds');
          return report.ways.get(entity(type + one)) ?? [];
        },
      ),
    );
    const no: string[] = [];
    let wares = 0;
    for (const way of ways) {
      const said = await pressWay(
        ...([desk.world, desk.driver, way] as const),
        async ({ act, yes, entityId }, recordId, who) => {
          // What comes back is asked beside the button, where a type asks it.
          if (act.actId.includes('_stock_draft_'))
            return desk.driver.invoke(
              who,
              act.actId,
              {
                recordId,
                ...(act.actId ===
                operation(`${WAITS}_lines_stock_draft_put_back`)
                  ? { sendAgain: true }
                  : {}),
              },
              false,
            );
          if (!yes || act.to === undefined) return undefined;
          // Somebody else says yes first.
          const type = entityId.split('custom_')[1]!;
          const does = act.actId.split(`custom_${type}_`)[1]!;
          const said = await desk.papers.yes(
            type,
            does.replace('action_', ''),
            recordId,
          );
          return said === 'decided'
            ? desk.papers.act(type, does, recordId)
            : said;
        },
        async ({ entityId }) =>
          entityId === id('entity.location')
            ? shelf
            : entityId === id('entity.item')
              ? full(`W${String((wares += 1))}`, 9)
              : undefined,
      );
      if (said) no.push(`${sayWay(way)}\n    ${said}`);
    }
    desk.told(
      `${String(ways.length)} ways, ${String(ways.flat().length)} steps, ${String(no.length)} refused`,
    );
    assert.deepEqual(no, []);
  };
at('every way of an order that holds, and its slips', everyWay(SALES));
at('every way of one that holds nothing', everyWay(CALLS));
at('every way of one that waits, and comes back in parts', everyWay(WAITS));
