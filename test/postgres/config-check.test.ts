// postgres-suite: none (CONFIG-1, a proof on a branch: run by hand)
/**
 * CONFIG-1 section 6.3: the check against the application, not against itself.
 * Ten small designs of a made-up trade, all of which the check says hold: a
 * script does every act it calls possible, in every stage it names, as every
 * person it names. Each must go.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import { entity, MADE_UP, madeUpDesign } from '../helpers/config-made-up.js';
import {
  ConfigDriver,
  refused,
  withConfigWorld,
} from '../helpers/config-world.js';

test(
  'every act the check calls possible is done by the person it names',
  { timeout: 900_000 },
  async (t) => {
    const design = madeUpDesign();
    const report = checkConfig(design);
    await withConfigWorld(
      'config-holds',
      design,
      hireRelease(design),
      async (world) => {
        const driver = new ConfigDriver(world, design, report);
        for (const { name, types } of MADE_UP)
          await t.test(name, async (inner) => {
            const tried = await driver.everything(types.map(entity));
            inner.diagnostic(
              `${String(tried.length)} presses, ${String(refused(tried).length)} refused`,
            );
            assert.ok(tried.length > 0);
            assert.deepEqual(
              refused(tried).map((one) => Object.values(one).join(' | ')),
              [],
            );
          });
      },
    );
  },
);
