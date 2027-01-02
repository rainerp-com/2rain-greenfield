// postgres-suite: postgres-847 (estimate 120 s)
/**
 * BATCH-281: ROLE-LINE-1 where it meets LINK-SET-LATER-S3. An offer names its
 * product and says its name; a rule compares the two. Whoever may read items
 * changes the product later, and the rule reads the product that is named from
 * now on. A role of one company that sees items by the tick alone, or not at
 * all, does not change it, and no rule tells them what the other product is.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { mayChange } from '../helpers/link-later-change.js';
import { linkLaterPages } from '../helpers/link-later-world.js';
import { COMPANY, lineWorld, OFFER } from '../helpers/role-line-world.js';

test(
  'BATCH-281: a rule reads the record a link names from now on, by the tick of whoever changes it',
  { timeout: 600_000 },
  async () => {
    const w = await lineWorld('batch-281-later-link', [
      mayChange(OFFER, ['product']),
    ]);
    try {
      const item = (sku: string, name: string) =>
        w.sharedOne('item', {
          item_sku: sku,
          item_name: name,
          item_base_unit: 'EA',
        });
      const [twin, hose] = [
        await item('PUMP-8', 'Fuel pump'),
        await item('HOSE-2', 'Water hose'),
      ];
      const pages = linkLaterPages({
        run: (actor, body) =>
          w.world.runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
            body,
          ),
        gateway: w.world.runtime.linkChanges,
      });
      const offer = () =>
        w.made(
          OFFER,
          { name: 'Offer', item_said: 'Fuel pump' },
          { product: w.pump },
        );
      const change = (who: typeof w.ana, id: string, to: string) =>
        pages
          .change(pages.ask(OFFER, 'product', id, to, COMPANY), who.actor)
          .then(
            (answer) =>
              answer.kind === 'refused'
                ? (answer.sentence ?? answer.reason)
                : answer.kind,
            (error: unknown) => (error as Error).message,
          );
      /** The product it names now, as its own page says. */
      const product = async (id: string) => {
        const seen = await pages.look(
          pages.ask(OFFER, 'product', id, undefined, COMPANY),
        );
        return seen.about?.from?.recordId;
      };
      const RULE = /That is not the name of this product\./u;

      const [owners, his, not] = [await offer(), await offer(), await offer()];
      assert.match(await change(w.ana, owners, hose), RULE);
      assert.equal(await change(w.ana, owners, twin), 'changed');

      await w.benHolds({ company: null, names: ['item'] });
      assert.match(await change(w.ben, his, hose), RULE);
      assert.equal(
        await change(w.ben, his, twin),
        'changed',
        'the rule does not read the product that is named now',
      );

      for (const ticks of [['items'], []] as const) {
        await w.benHolds({ company: COMPANY, ticks });
        for (const to of [hose, twin]) {
          const said = await change(w.ben, not, to);
          assert.notEqual(said, 'changed');
          assert.doesNotMatch(said, RULE, 'the rule tells what he may not see');
        }
      }
      assert.deepEqual(
        [await product(owners), await product(his), await product(not)],
        [twin, twin, w.pump],
      );
    } finally {
      await w.close();
    }
  },
);
