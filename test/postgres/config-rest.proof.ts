/**
 * KIND-2: what the blocks of `config-rest.ts` say they need, pressed at the
 * gateway. All designs stand side by side in one application. Each way of the
 * check goes; where all is there the press goes, and what is left out is refused
 * by the code that the statement names. By hand; `ONLY=R0` takes some of them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  together,
} from '../../packages/canonical-model/src/config-check.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import { designOf } from '../helpers/config-made-up.js';
import { handOf, PRESSED } from '../helpers/config-rest-presses.js';
import { places, REST, trees } from '../helpers/config-rest.js';
import {
  pressFault,
  pressWay,
  prefixOf,
  sayWay,
  sideBySide,
} from '../helpers/config-ways.js';
import { ConfigDriver, withConfigWorld } from '../helpers/config-world.js';

const { ONLY = '', PART = '0', OF = '1' } = process.env;
const HERE = { companies: [{ name: 'north', setUp: ['businessCalendar'] }] };
/** An owner adds a tree to what is live: the first start writes a row of each type
 * with every link filled in, and such a row stands in two places. */
const ALONE = /^R01 /u;
const ALL = REST.filter(({ key }) => new RegExp(ONLY, 'u').test(key))
  .flatMap(({ key, right, wrong }) => [
    [`${key} (right)`, right()[0]] as const,
    ...(wrong ? [[`${key} (wrong)`, wrong()[0]] as const] : []),
  ])
  .filter(([name]) => !ALONE.test(name))
  .filter((_, at) => at % Number(OF) === Number(PART));

const beside = ALL.length ? test : test.skip;
beside('the blocks that were left', { timeout: 1_500_000 }, async (t) => {
  const made = ALL.filter(([name, design]) => {
    try {
      hireRelease(design);
      return true;
    } catch {
      t.diagnostic(`${name}: Customize or the compiler refuses it`);
      return false;
    }
  });
  const design = sideBySide(made.map(([, one]) => one));
  const report = checkConfig(design, HERE);
  const { acts } = together(design, HERE.companies[0]!);
  const no: string[] = [];
  await withConfigWorld(
    `config-rest-${PART}`,
    design,
    hireRelease(design),
    async (world) => {
      const driver = new ConfigDriver(world, design, report, true);
      for (const [n, [name]] of made.entries()) {
        const at = prefixOf(n).replace('custom_', '');
        const own = [...report.ways].filter(([id]) =>
          id.includes(`:entity.${prefixOf(n)}`),
        );
        let steps = 0;
        for (const way of own.flatMap(([, all]) => all)) {
          steps += way.length;
          const said = await pressWay(world, driver, way);
          if (said) no.push(`${name}: ${sayWay(way)}\n    ${said}`);
        }
        for (const one of report.findings) {
          const act = acts.get(one.subject);
          if (!one.way || !act || !one.subject.includes(`.${prefixOf(n)}`))
            continue;
          const { told, said } = await pressFault(world, driver, act, one);
          t.diagnostic(`${name}: ${told ? 'told' : 'FALSE'}: ${said}`);
          if (!told) no.push(`${name}: ${one.story}\n    ${said}`);
        }
        let count = 0;
        const hand = handOf(world, driver, at, (what, said, expect) => {
          count += 1;
          t.diagnostic(`${name}: ${what}: ${said.slice(0, 260)}`);
          if (expect === 'goes' ? said !== 'succeeded' : !expect.test(said))
            no.push(`${name}: ${what}: ${said.slice(0, 600)}`);
        });
        await PRESSED[name]?.(hand);
        t.diagnostic(
          `${name}: ${String(own.length)} types, ${String(steps)} steps of ways, ${String(count)} presses`,
        );
      }
    },
  );
  assert.deepEqual(no, []);
});

const TREE = 'R01 a record stands in one place of a tree (right)';
if (new RegExp(ONLY, 'u').test(TREE) && PART === '0')
  test(TREE, { timeout: 500_000 }, async (t) => {
    const before = designOf(places());
    const design = designOf([...places(), ...trees]);
    const report = checkConfig(design, HERE);
    const no: string[] = [];
    await withConfigWorld(
      'config-rest-tree',
      before,
      hireRelease(before),
      async (world) => {
        // Both in one change, as an owner sends a set.
        await world.publish({ kind: 'changeSet', patches: [...trees] });
        const driver = new ConfigDriver(world, design, report, true);
        for (const way of [...report.ways]
          .filter(([id]) => id.includes(':entity.custom_'))
          .flatMap(([, all]) => all)) {
          const said = await pressWay(world, driver, way);
          t.diagnostic(`${sayWay(way)}: ${said ?? 'goes'}`);
          if (said) no.push(`${sayWay(way)}\n    ${said}`);
        }
        await PRESSED[TREE]!(
          handOf(world, driver, '', (what, said, expect) => {
            t.diagnostic(`${what}: ${said.slice(0, 260)}`);
            if (expect === 'goes' ? said !== 'succeeded' : !expect.test(said))
              no.push(`${what}: ${said.slice(0, 600)}`);
          }),
        );
      },
    );
    assert.deepEqual(no, []);
  });
/** What the check tells of the wrong one is true from the first day on: it does
 * not even go live, for the release tries each type with its musts. */
if (
  new RegExp(ONLY, 'u').test('R01 (wrong)') &&
  PART === String(Number(OF) - 1)
)
  test('R01 both links are musts', { timeout: 500_000 }, async () => {
    const design = designOf([...places(true), ...trees]);
    await assert.rejects(
      withConfigWorld('config-rest-both', design, hireRelease(design), () =>
        Promise.resolve(),
      ),
      /stands in two places of the tree/u,
    );
  });
