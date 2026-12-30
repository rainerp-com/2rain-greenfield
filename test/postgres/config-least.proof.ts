/**
 * SETUP-CHECK-2, the harder pass: the same small and real designs, pressed with
 * the least a person can give. Boxes that may stay empty stay empty, linked
 * records stay where they stand, no value is taken from the check. Much is
 * refused then, and rightly; each refusal has to have been told by the check, as
 * a fault, as a hint, or as “not known”. `PART=0 OF=3` takes a share.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import { REAL_DESIGNS, realDesign } from '../helpers/config-designs.js';
import { designOf, entity, MADE_UP } from '../helpers/config-made-up.js';
import { PAIRS } from '../helpers/config-reader.js';
import {
  ConfigDriver,
  refused,
  toldOf,
  withConfigWorld,
} from '../helpers/config-world.js';

const { PART = '0', OF = '1', ONLY = '' } = process.env;
const DESIGNS: readonly (readonly [string, () => Promise<Row> | Row])[] = [
  ...MADE_UP.map(
    ({ name, patches }) => [name, () => designOf(patches())] as const,
  ),
  ...REAL_DESIGNS.map((name) => [name, () => realDesign(name)] as const),
  // And the wrong designs of the reader that can be built: does this pass meet
  // what the first one could not?
  ...PAIRS.filter(({ key }) =>
    /^(?:01|02|03|04|07|08|09|10|11|13|15|18|26|30|33|34) /u.test(key),
  ).map(({ key, wrong }) => [`reader ${key}`, () => wrong()[0]] as const),
];
for (const [at, [name, made]] of DESIGNS.entries()) {
  if (at % Number(OF) !== Number(PART) || !name.includes(ONLY)) continue;
  test(name, { timeout: 500_000 }, async (t) => {
    const design = await made();
    const report = checkConfig(design);
    const types = [...report.types.keys()].filter((one) =>
      one.startsWith(entity('')),
    );
    await withConfigWorld(
      `config-least-${String(at)}`,
      design,
      hireRelease(design),
      async (world) => {
        const driver = new ConfigDriver(world, design, report, true);
        const pressed = await driver.everything(types);
        const tried = [
          ...new Map(
            [...pressed, ...driver.onTheWay.values()].map((one) => [
              `${one.act} ${String(one.stage)} ${one.who}`,
              one,
            ]),
          ).values(),
        ];
        const no = refused(tried);
        const told = no.filter((one) => toldOf(one, report) !== null);
        t.diagnostic(
          `${name}: ${String(tried.length)} pressed, ${String(no.length)} refused, ${String(told.length)} told`,
        );
        const lines = new Set(
          no.map(
            (one) =>
              `${one.act.split(':')[1]!} at ${String(one.stage).split(':').at(-1)!}\n    REFUSED ${one.said.slice(0, 330)}\n    TOLD ${String(toldOf(one, report)).slice(0, 330)}`,
          ),
        );
        for (const line of lines) t.diagnostic(line);
        assert.ok(tried.length > 0);
        assert.deepEqual(
          no.filter((one) => toldOf(one, report) === null),
          [],
        );
      },
    );
  });
}
