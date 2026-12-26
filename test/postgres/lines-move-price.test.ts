// postgres-suite: postgres-684 (estimate 120 s)
/**
 * LINES-MOVE-1 on PostgreSQL: a repair with a price agreed for all of it. The
 * price covers its other lines, so none of them goes, the price neither, and
 * none comes in, while the price stands. 150.00 agreed for costs of 134.00
 * and 80.00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AGREED,
  COSTS,
  FREE_STEPS,
  REPAIR,
} from '../helpers/billed-stands-fixture.js';
import { standsWorld } from '../helpers/billed-stands-world.js';
import { moveChange } from '../helpers/lines-move-change.js';
import { linesMover } from '../helpers/lines-mover.js';
import { entity, N, relation } from '../helpers/proof-names.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';

test('an agreed price keeps the lines it covers', { timeout: 900_000 }, (t) =>
  withMakeWorld(
    'lines-move-price',
    [
      ...FREE_STEPS,
      ...[COSTS, AGREED].map((lines) => ({
        name: `Lines of ${lines} go to another repair`,
        draft: (authored: Parameters<typeof moveChange>[0]) =>
          moveChange(authored, entity(REPAIR), relation(`${lines}_parent`)),
      })),
    ],
    async (company) => {
      const o = await standsWorld(company);
      const mover = (lines: string) =>
        linesMover(
          o.app.runtime,
          `${N}operation.${REPAIR}_move_${lines.replace('custom_', '')}_generate`,
          (id) => o.revision(REPAIR, id),
        );
      const costs = mover(COSTS);
      const lines = async (type: string, parent: string) =>
        (
          await o.world.list(`${N}query.${type}_list`, {
            parentScope: {
              recordId: parent,
              relationId: relation(`${type}_parent`),
            },
          })
        ).map(({ recordId }) => recordId);
      const agreed = await o.repair('R-1', ['134', '80'], '150');
      const open = await o.repair('R-2', ['10', '20']);
      const covered = (await lines(COSTS, agreed.id))[0]!;
      const STAYS =
        /the lines of R-1 stay as they are: the agreed price “Agreed price” stands for all of it\. Nothing was moved\./u;
      await t.test('a line it covers does not go', async () => {
        for (const into of [open.id, 'new'])
          assert.match(
            await costs.move(agreed.id, {
              lines: [covered],
              into,
              ...(into === 'new' && { name: 'R-3' }),
            }),
            STAYS,
            'a line under an agreed price went where it is billed beside it',
          );
        const offer = await costs.review(agreed.id);
        assert.match(JSON.stringify(offer), /stands for all of it/u);
      });
      await t.test('nor does the line that carries the price', async () => {
        assert.match(
          await mover(AGREED).move(agreed.id, {
            lines: [agreed.line!],
            into: open.id,
          }),
          STAYS,
          'an agreed price left the lines it covers',
        );
      });
      await t.test('nor does one come in, to be covered', async () => {
        const [one] = await lines(COSTS, open.id);
        assert.match(
          await costs.move(open.id, { lines: [one!], into: agreed.id }),
          STAYS,
          'a line came in under an agreed price, to be billed never',
        );
      });
      await t.test('the price taken off, it goes', async () => {
        await o.press(
          `${AGREED}_archive`,
          await o.onRecord(AGREED, agreed.line!),
        );
        assert.equal(
          await costs.move(agreed.id, { lines: [covered], into: open.id }),
          'Moved: 1 line to R-2.',
        );
        assert.equal((await lines(COSTS, open.id)).length, 3);
      });
    },
  ),
);
