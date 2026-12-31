/**
 * SETUP-CHECK-4: every “nothing found” is pressed. For each design: every type of
 * which the check found nothing, and on it each way the check gives, step by
 * step. Not one step may be refused. By hand; `PART=0 OF=3` takes a share, and
 * `ONLY=T04` the designs whose name has that in it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  type CheckInput,
} from '../../packages/canonical-model/src/config-check.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import { REAL_DESIGNS, realDesign } from '../helpers/config-designs.js';
import { designOf, MADE_UP } from '../helpers/config-made-up.js';
import { DESIGNS } from '../helpers/config-reader-three.js';
import { SECOND } from '../helpers/config-reader-two.js';
import { PAIRS } from '../helpers/config-reader.js';
import { WORKED } from '../helpers/config-worked.js';
import {
  pressWay,
  prefixOf,
  sayWay,
  sideBySide,
} from '../helpers/config-ways.js';
import { ConfigDriver, withConfigWorld } from '../helpers/config-world.js';

type Made = readonly [Row, CheckInput?];
const { PART = '0', OF = '1', ONLY = '' } = process.env;
/** What the test database has: its company has a calendar. */
const HERE: CheckInput = {
  companies: [{ name: 'north', setUp: ['businessCalendar'] }],
};
const twins = (
  one: { readonly key: string } & Partial<
    Record<'wrong' | 'right', () => Made>
  >,
) =>
  (['wrong', 'right'] as const).flatMap((which) =>
    one[which]
      ? [
          [
            `${one.key} (${which})`,
            () => Promise.resolve(one[which]!()),
          ] as const,
        ]
      : [],
  );
const ALL: readonly (readonly [string, () => Promise<Made>])[] = [
  ...MADE_UP.map(
    ({ name, patches }) =>
      [
        `small: ${name}`,
        () => Promise.resolve([designOf(patches())] as const),
      ] as const,
  ),
  ...REAL_DESIGNS.map(
    (name) =>
      [`real: ${name}`, async () => [await realDesign(name)] as const] as const,
  ),
  ...[...DESIGNS, ...SECOND, ...PAIRS].flatMap(twins),
  ...WORKED.flatMap(({ key, wrong, right }) =>
    twins({ key, wrong: () => [wrong()], right: () => [right()] }),
  ),
].filter(([name]) => name.includes(ONLY));
/** So many small designs stand side by side in one application. */
const BESIDE = 24;
const small = ALL.filter(([name]) => !name.startsWith('real: '));
const shares = [
  ...ALL.filter(([name]) => name.startsWith('real: ')).map((one) => [one]),
  ...Array.from({ length: Math.ceil(small.length / BESIDE) }, (_, at) =>
    small.slice(at * BESIDE, (at + 1) * BESIDE),
  ),
];
for (const [at, share] of shares.entries()) {
  if (at % Number(OF) !== Number(PART)) continue;
  test(
    `${share[0]![0]}${share.length > 1 ? ` and ${String(share.length - 1)} more` : ''}`,
    {
      timeout: 1_500_000,
    },
    async (t) => {
      const made: (readonly [string, Row])[] = [];
      for (const [name, make] of share)
        try {
          const [design] = await make();
          hireRelease(design);
          made.push([name, design]);
        } catch {
          t.diagnostic(`${name}: Customize or the compiler refuses it`);
        }
      const alone = share.length === 1 && share[0]![0].startsWith('real: ');
      const design = alone
        ? made[0]![1]
        : sideBySide(made.map(([, one]) => one));
      // The people of the application are one for each role, and the owner.
      const report = checkConfig(design, HERE);
      await withConfigWorld(
        `config-ways-${PART}-${String(at)}`,
        design,
        hireRelease(design),
        async (world) => {
          const driver = new ConfigDriver(world, design, report, true);
          const all: string[] = [];
          for (const [n, [name]] of made.entries()) {
            const own = [...report.ways].filter(([id]) =>
              id.includes(`:entity.${alone ? 'custom_' : prefixOf(n)}`),
            );
            const no: string[] = [];
            let steps = 0;
            for (const way of own.flatMap(([, ways]) => ways)) {
              steps += way.length;
              const said = await pressWay(world, driver, way);
              if (said) no.push(`${name}: ${sayWay(way)}\n    ${said}`);
            }
            t.diagnostic(
              `${name}: ${String(own.length)} types, ${String(own.flatMap(([, ways]) => ways).length)} ways, ${String(steps)} steps, ${String(no.length)} refused`,
            );
            all.push(...no);
          }
          assert.deepEqual(all, []);
        },
      );
    },
  );
}
