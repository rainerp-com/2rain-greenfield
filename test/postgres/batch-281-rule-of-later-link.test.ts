// postgres-suite: postgres-831 (estimate 120 s)
/**
 * BATCH-281: ROLE-LINE-1 where it meets LINK-SET-LATER-S3. An offer names its
 * product and says its name, which starts from the product; a rule compares the
 * two. Somebody of one company changes the product later: with the tick “Items”
 * the name follows and the rule reads the NEW product, as when they save the
 * offer; without the tick nothing is read and nothing is saved.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { NS } from '../agent/agent-world.js';
import { mayChange } from '../helpers/link-later-change.js';
import { linkLaterPages } from '../helpers/link-later-world.js';
import { COMPANY, lineWorld, OFFER } from '../helpers/role-line-world.js';
import { entity, field, relation } from '../helpers/role-reads-fixture.js';

test(
  'BATCH-281: a rule reads the record a link names from now on, by the tick of whoever changes it',
  { timeout: 600_000 },
  async () => {
    const w = await lineWorld('batch-281-later-link', [
      {
        kind: 'declareStartingValue',
        entity: entity(OFFER),
        fieldId: field(`${OFFER}_item_said`),
        from: `${relation(`${OFFER}_product`)} ${field('item_name')}`,
      },
      mayChange(OFFER, ['product']),
    ]);
    try {
      const hose = await w.sharedOne('item', {
        item_sku: 'HOSE-2',
        item_name: 'Water hose',
        item_base_unit: 'EA',
      });
      const pages = linkLaterPages({
        run: (actor, body) =>
          w.world.runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
            body,
          ),
        gateway: w.world.runtime.linkChanges,
      });
      const offer = (said = 'Fuel pump') =>
        w.made(OFFER, { name: 'Offer', item_said: said }, { product: w.pump });
      const says = async (id: string) =>
        (await w.get(w.ana, OFFER, id))!.values[
          `${NS}:field.${OFFER}_item_said`
        ];
      const change = (who: typeof w.ana, id: string) =>
        pages
          .change(pages.ask(OFFER, 'product', id, hose, COMPANY), who.actor)
          .then(
            (answer) =>
              answer.kind === 'refused' ? answer.reason : answer.kind,
            (error: unknown) => (error as Error).message,
          );

      const [owners, his, not] = [await offer(), await offer(), await offer()];
      assert.equal(await change(w.ana, owners), 'changed');
      assert.equal(await says(owners), 'Water hose');

      await w.benHolds({ company: COMPANY, ticks: ['items'] });
      assert.equal(
        await change(w.ben, his),
        'changed',
        'the tick does not let the rule read the product that is named now',
      );
      assert.equal(await says(his), 'Water hose');

      await w.benHolds({ company: COMPANY, ticks: [] });
      assert.notEqual(await change(w.ben, not), 'changed');
      assert.equal(await says(not), 'Fuel pump');
    } finally {
      await w.close();
    }
  },
);
