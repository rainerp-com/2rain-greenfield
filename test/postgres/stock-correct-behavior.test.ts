// postgres-suite: none (BEHAVE-1, a proof on a branch)
/**
 * BEHAVE-1: "correct stock" taken apart, through the shipped application on
 * PostgreSQL: its records, its rights, its Post.
 * 1. Today's dead end, and that the blocks have none there.
 * 2. Every combination of the choices with exactly the boxes the contract shows:
 *    nothing refuses. Then each shown must left out once: refused by its name.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BehaviorRefusal,
  heldBehaviors,
} from '../../packages/canonical-model/src/act-behavior.js';
import { CORRECT_STOCK } from '../../packages/postgres-provider/src/stock-correct-behavior.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import {
  stockBehaviorWorld,
  together,
  type Followed,
} from '../helpers/stock-behavior-world.js';

test(
  'correct stock, taken apart, on PostgreSQL',
  { timeout: 600_000 },
  async (t) => {
    await withOrderEntryFixture(async (fixture) => {
      const w = await stockBehaviorWorld(fixture);
      const main = fixture.location;
      try {
        const refusedAs = async (work: Promise<unknown>) =>
          work.then(
            () => 'posted',
            (error: unknown) => w.called(error),
          );
        await t.test(
          'the dead end of today: followed because of another own company, a number is demanded here and refused here',
          async () => {
            const other = await fixture.create(
              'legal_entity',
              {
                code: 'OTHER',
                name: 'Another own company',
                status: 'northstar.app:option.legal_entity_status_active',
                is_default: false,
              },
              {},
              false,
            );
            await w.numbersOn(other.recordId);
            const item = await w.newItem('batch');
            const press = {
              itemId: item,
              quantity: '1',
              toLocationId: main,
              reasonCode: 'FOUND',
              reasonNarrative: 'behind the shelf',
            };
            assert.equal(
              await refusedAs(w.today(press, fixture.scope)),
              'INVENTORY_TRACKING_NUMBER_REQUIRED',
            );
            assert.equal(
              await refusedAs(
                w.today({ ...press, trackingNumber: 'L-1' }, fixture.scope),
              ),
              'INVENTORY_TRACKING_SWITCH_OFF',
            );
            // The blocks: this company does not follow it, so nobody asks.
            const given = {
              item,
              quantity: '1',
              place: main,
              reasonCode: 'FOUND',
              reasonNarrative: 'behind the shelf',
            };
            await w.blocks('add', given);
            await w.blocks('takeOff', given);
            assert.equal(
              await refusedAs(w.blocks('add', { ...given, number: 'L-1' })),
              'INVENTORY_TRACKING_NUMBER_NOT_TRACKED',
            );
            assert.deepEqual(
              (await w.written(item)).movements.map((m) => [
                m.quantity.replace(/\.?0+$/u, ''),
                m.number,
              ]),
              [
                ['1', null],
                ['-1', null],
              ],
            );
            // Outside the act Post answers as ever: the one line in it is not held.
            assert.equal(
              await refusedAs(w.today(press, fixture.scope)),
              'INVENTORY_TRACKING_NUMBER_REQUIRED',
            );
          },
        );

        await w.numbersOn(fixture.scope);
        let combinations = 0;
        let leftOut = 0;
        await t.test(
          'every combination runs with exactly its boxes, and each must refuses by its name',
          async () => {
            const PUT: Record<string, string> = {
              quantity: '2',
              place: main,
              reasonCode: 'FOUND',
              reasonNarrative: 'behind the shelf',
            };
            for (const places of ['several', 'one'] as const) {
              await w.onePlace(places === 'one');
              for (const below of ['refused', 'allowed'] as const)
                for (const setting of [
                  'codeOnly',
                  'codeAndNarrative',
                ] as const) {
                  await w.settings({
                    reason: setting,
                    below: below === 'refused' ? 'reject' : 'allow',
                  });
                  const rows = (
                    setting === 'codeOnly'
                      ? ['nothing', 'code', 'codeAndMaybeMore']
                      : ['codeAndNarrative']
                  ).flatMap((reason) =>
                    (['none', 'batch', 'unit'] as const).flatMap((followed) =>
                      (['now', 'asked'] as const).map((day) => ({
                        reason,
                        followed,
                        day,
                      })),
                    ),
                  );
                  await together<{
                    reason: string;
                    followed: Followed;
                    day: string;
                  }>(rows, 4, async ({ reason, followed, day }) => {
                    const item = await w.newItem(followed);
                    // What was added is what can be taken off again.
                    for (const way of ['add', 'takeOff'] as const) {
                      const chosen = {
                        way,
                        followed,
                        places,
                        reason,
                        day,
                        below,
                      };
                      const { boxes, needs } = heldBehaviors(
                        CORRECT_STOCK,
                        chosen,
                      );
                      const given: Record<string, string> = Object.fromEntries(
                        boxes.map(({ value }) => [
                          value,
                          value === 'item'
                            ? item
                            : value === 'number'
                              ? 'N-1'
                              : value === 'day'
                                ? new Date().toISOString()
                                : PUT[value]!,
                        ]),
                      );
                      const label = JSON.stringify(chosen);
                      const answers = { reason, day };
                      for (const box of boxes) {
                        const rest = Object.fromEntries(
                          Object.entries(given).filter(
                            ([value]) => value !== box.value,
                          ),
                        );
                        if (!box.said.must) {
                          assert.ok(box.said.empty, label);
                          continue;
                        }
                        const need = needs.find((n) => n.value === box.value)!;
                        await assert.rejects(
                          w.blocks(way, rest, answers),
                          (error: unknown) =>
                            error instanceof BehaviorRefusal &&
                            error.value === box.value &&
                            error.code === need.said.refusal,
                          `${label} without ${box.value}`,
                        );
                        leftOut++;
                      }
                      await w
                        .blocks(way, given, answers)
                        .catch((error: unknown) => {
                          throw new Error(
                            `${label} with ${JSON.stringify(given)}: ${w.called(error)}`,
                            { cause: error },
                          );
                        });
                      combinations++;
                    }
                    const { movements } = await w.written(item);
                    assert.equal(movements.length, 2);
                    assert.equal(
                      movements[0].number,
                      followed === 'none' ? null : movements[0].number,
                    );
                    assert.equal(
                      movements[0].number !== null,
                      followed !== 'none',
                    );
                  });
                }
              await w.onePlace(false);
            }
            assert.equal(combinations, 192);
          },
        );
        t.diagnostic(
          `combinations run: ${String(combinations)}, musts left out once: ${String(leftOut)}`,
        );
      } finally {
        await w.close();
      }
    });
  },
);
