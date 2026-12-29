// postgres-suite: postgres-267 (estimate 386 s)
/**
 * READ-SCOPE-1 on PostgreSQL, beside LOOKUP-KEEP-1: a price that starts from
 * a cost the company hides from a role is hidden with it, and so is the note
 * of where it came from, also after the rule is taken off.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { withProofWorld } from '../helpers/proof-world.js';
import { hide } from '../helpers/role-reads-fixture.js';
import { readsJobs } from '../helpers/shown-prices-fixture.js';
import { technicianOf } from '../helpers/shown-prices-world.js';
import {
  entity,
  field,
  MATERIALS,
  PARTS,
  SELLING,
  sellingRule,
  STARTING_SETUP,
} from '../helpers/starting-values-fixture.js';
import { startingWorld } from '../helpers/starting-values-world.js';

test(
  'what starts from a hidden cost never tells it',
  { timeout: 1_200_000 },
  (t) =>
    withProofWorld('role-hidden-starts', STARTING_SETUP, async (w) => {
      const s = startingWorld(w);
      await w.ship([{ name: 'Technicians', draft: readsJobs }]);
      await s.band('60');
      const { read, ship } = await technicianOf(w);
      // A cost that the company hides itself, on a type of its own.
      const material = await s.material('20');
      await ship('A part sells at its cost, which technicians do not see', {
        kind: 'changeSet',
        patches: [sellingRule, hide(MATERIALS, field(`${MATERIALS}_cost`))],
      });
      const second = await s.part(await s.job(), material);
      const untold = async () => {
        const { values, withheldFieldIds = [] } = await read(PARTS, second);
        for (const id of [
          SELLING,
          `${SELLING}_comes_from`,
          `${SELLING}_looked_up`,
        ])
          assert.ok(withheldFieldIds.includes(id), id);
        assert.doesNotMatch(
          JSON.stringify(values),
          /"(?:32|20)(?:\.0+)?"|plus 60/u,
        );
      };
      await t.test('a price that starts from it is hidden with it', untold);
      await ship('No rule for materials', {
        kind: 'declareStartingValue',
        entity: entity(PARTS),
        fieldId: SELLING,
        remove: 'yes',
      });
      await t.test('and stays so when the rule is taken off', async () => {
        await untold();
        const { values } = await w.world.read(PARTS, second);
        assert.match(String(values[`${SELLING}_comes_from`]), /plus 60 %$/u);
      });
    }),
);
