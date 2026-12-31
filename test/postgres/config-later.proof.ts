/**
 * CHECK-JOIN-1: a slip that is written and sent off in one press, on PostgreSQL:
 * the ways of the check go, and without the value that the second step asks the
 * whole press is refused. By hand, on made-up types that no code names.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import { mill } from '../helpers/config-later.js';
import { entity, field, operation } from '../helpers/config-made-up.js';
import { pressWay, sayWay } from '../helpers/config-ways.js';
import { ConfigDriver, withConfigWorld } from '../helpers/config-world.js';

const GRIND = operation('sack_action_grind');
for (const [name, told, settled] of [
  ['a sack says where it goes', true, false],
  ['and the same press settles it', true, true],
  ['that may stay empty', false, false],
] as const)
  test(
    name,
    {
      timeout: 500_000,
    },
    async (t) => {
      const design = mill(told, settled);
      const report = checkConfig(design);
      const ways = ['sack', 'slip'].flatMap(
        (one) => report.ways.get(entity(one)) ?? [],
      );
      const grind = ways.find((way) => way.at(-1)!.act.actId === GRIND)!;
      await withConfigWorld(
        `later-${String(told)}-${String(settled)}`,
        design,
        hireRelease(design),
        async (at) => {
          const driver = new ConfigDriver(at, design, report, true);
          const no: string[] = [];
          for (const way of ways) {
            const said = await pressWay(at, driver, way);
            if (said) no.push(`${sayWay(way)}\n    ${said}`);
          }
          t.diagnostic(
            `${String(ways.length)} ways, ${String(ways.flat().length)} steps, ${String(no.length)} refused`,
          );
          assert.deepEqual(no, []);
          if (told) return;
          // The same way without that value: weighed, and then never ground.
          const [first, ...rest] = grind;
          const { [field('sack_goes_to')]: goes, ...values } = first!.values;
          assert.ok(goes);
          const said = await pressWay(at, driver, [
            { ...first!, values },
            ...rest,
          ]);
          t.diagnostic(String(said));
          assert.match(said ?? '', /^step 3 of 3, “Grind”/u);
        },
      );
    },
  );
