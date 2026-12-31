// postgres-suite: postgres-873 (estimate 560 s)
/**
 * OUTSIDE-1: "this field once held what an item costs", with every change
 * drafted, approved and made live as an owner does. A rule wrote the cost on a
 * line; the company then goes back to the release before it, whose view shows
 * that field. Jobs and parts are made up in the test.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { outsideViewsOf } from '../../packages/canonical-model/src/index.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import type { OutsideViewOffer } from '../../packages/customization/src/change-kinds/declare-outside-view.js';
import { withProofWorld, words } from '../helpers/proof-world.js';
import {
  entity,
  field,
  ITEM_PRICE,
  ITEM_TYPES,
  JOBS,
  PARTS,
  relation,
  STARTING_SETUP,
} from '../helpers/starting-values-fixture.js';

type Json = Record<string, unknown>;
const step = (name: string, draft: unknown) => ({ name, draft: () => draft });
const TITLE = 'Your jobs';
const view = {
  kind: 'declareOutsideView',
  entity: entity(JOBS),
  audience: 'customer',
  title: TITLE,
  ownBy: relation(`${JOBS}_customer`),
  fields: [field(`${JOBS}_name`)],
  lines: [field(`${PARTS}_task`), ITEM_PRICE],
};
const bareCost = {
  kind: 'declareStartingValue',
  entity: entity(PARTS),
  fieldId: ITEM_PRICE,
  from: `${relation(`${PARTS}_item`)} ${field('item_standard_cost_cad')}`,
};

test(
  'a cost that a rule of a former release wrote is not offered, and is told where it is shown',
  { timeout: 1_200_000 },
  (t) =>
    withProofWorld(
      'outside-former-costs',
      [
        STARTING_SETUP[0]!,
        step('Parts that are items', ITEM_TYPES),
        step('A customer sees the parts', view),
      ],
      async (w) => {
        const viewId = () =>
          outsideViewsOf(w.authored()).find(({ title }) => title === TITLE)!
            .viewId;
        const id = viewId();
        const offer = async (standing: boolean) =>
          ((await w.service.targets()).outsideViewOffers ?? []).find(
            (one: OutsideViewOffer) =>
              one.entity === entity(JOBS) &&
              one.audience === 'customer' &&
              (one.now !== undefined) === standing,
          )!;
        const preview = async () => {
          const answer = await fetch(
            `${w.app.baseUrl}/?${new URLSearchParams({ outside: id }).toString()}`,
            { headers: { cookie: 'northstar-demo-actor=manager' } },
          );
          assert.equal(answer.status, 200);
          return words(await answer.text());
        };
        const draft = (patch: Json) =>
          w.service.draft(
            patch as never as CustomizationPatch,
            'visualBuilder',
          );
        const refusedFor = async (patch: Json) => {
          const outcome = await draft(patch);
          assert.equal(outcome.status, 'refused', JSON.stringify(outcome));
          return outcome as { code: string; message: string };
        };

        // No rule wrote anything yet: offered, and nothing is said of it.
        const before = await offer(true);
        assert.ok(before.lines.some((one) => one.id === ITEM_PRICE));
        assert.equal(before.once, undefined);
        assert.doesNotMatch(await preview(), /what an item costs/u);

        // The view goes and the rule comes, in one change; a line is saved.
        await w.ship([
          step('An item goes at its cost', {
            kind: 'changeSet',
            patches: [
              {
                kind: 'declareOutsideView',
                entity: entity(JOBS),
                audience: 'customer',
                view: id,
                fields: [],
              },
              bareCost,
            ],
          }),
        ]);
        const item = await w.create('item', {
          sku: 'BRG-7',
          name: 'Bearing 7',
          standard_cost_cad: '20',
          price_cad: '25',
          base_unit: 'EA',
          description: 'Test bearing',
        });
        const job = await w.create(
          JOBS,
          { name: 'Fence' },
          { customer: await w.party('Ada') },
        );
        const line = await w.create(
          PARTS,
          { line_number: '1', task: 'Fit', quantity: '1' },
          { parent: job, item },
        );
        const price = async () =>
          Number((await w.world.read(PARTS, line)).values[ITEM_PRICE]);
        assert.equal(await price(), 20);

        // Back to the design from before: the cost stays, and so does the view.
        await w.ship([], 'instead');
        assert.equal(await price(), 20);
        await t.test('the form offers it no more, and says why', async () => {
          const standing = await offer(true);
          assert.ok(!standing.lines.some((one) => one.id === ITEM_PRICE));
          assert.deepEqual(
            standing.once?.filter((one) => one.id === ITEM_PRICE),
            [
              {
                id: ITEM_PRICE,
                label: 'Parts: Item price',
                by: standing.once?.find((one) => one.id === ITEM_PRICE)?.by,
              },
            ],
          );
          assert.match(
            standing.once!.find((one) => one.id === ITEM_PRICE)!.by,
            /^the starting value from “.*Standard cost/iu,
          );
        });
        await t.test('the preview names it', async () => {
          assert.match(
            await preview(),
            /records may still hold what an item costs, or a value made of it: “Item price” \(by the starting value from/u,
          );
        });
        await t.test(
          'a view with it is refused, and nothing else',
          async () => {
            // Another view with it, and this one as it is, are refused; without it,
            // or with a change of something else, it is no hindrance.
            const second = await refusedFor({ ...view, title: 'More' });
            assert.equal(second.code, 'CUSTOMIZE_OUTSIDE_VIEW_INVALID');
            assert.match(
              second.message,
              /“More” under “Show outside” shows “Item price”, which once held what an item costs/u,
            );
            assert.match(
              (await refusedFor({ ...view, view: id, title: 'Your work' }))
                .message,
              /“Your work” under “Show outside” shows “Item price”/u,
            );
            const other = await draft({
              kind: 'addField',
              entity: entity(JOBS),
              field: { label: 'Second note', type: 'text' },
            });
            assert.equal(other.status, 'drafted', JSON.stringify(other));
            const without = await draft({
              ...view,
              view: id,
              lines: [field(`${PARTS}_task`)],
            });
            assert.equal(without.status, 'drafted', JSON.stringify(without));
          },
        );
      },
    ),
);
