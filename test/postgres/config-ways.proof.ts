/**
 * SETUP-CHECK-4: every “nothing found” is pressed. For each design: every type of
 * which the check found nothing, and on it each way the check gives, step by
 * step. Not one step may be refused. And every fault that says where it stops:
 * its way goes, and the act after it is refused. By hand; `PART=0 OF=3` takes a
 * share, `ONLY=T04` the designs whose name has that in it, and `FOLDER` those
 * that `config-designs.ts` wrote there, each fault of them once.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

import {
  checkConfig,
  together,
  type CheckInput,
} from '../../packages/canonical-model/src/config-check.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import { realDesign } from '../helpers/config-designs.js';
import { designOf, MADE_UP } from '../helpers/config-made-up.js';
import { FOURTH } from '../helpers/config-reader-four.js';
import { ORDINARY } from '../helpers/config-ordinary.js';
import { DESIGNS } from '../helpers/config-reader-three.js';
import { SECOND } from '../helpers/config-reader-two.js';
import { PAIRS } from '../helpers/config-reader.js';
import { WORKED } from '../helpers/config-worked.js';
import {
  pressFault,
  pressWay,
  prefixOf,
  sayWay,
  sideBySide,
} from '../helpers/config-ways.js';
import {
  ConfigDriver,
  withConfigWorld,
  type ConfigWorld,
} from '../helpers/config-world.js';

type Made = readonly [Row, CheckInput?];
const { PART = '0', OF = '1', ONLY = '', FOLDER } = process.env;
/** Designs of the repository with the most types that read “nothing
 * found”. */
const MOST = [
  ...['CREDIT_STEPS', 'SHOP_STEPS', 'ROUND_STEPS'].map(
    (one) => `link-later-shop#${one}`,
  ),
  'two-sides-design#AUTHORED',
  'starting-values-fixture#STARTING_SETUP',
  'workflow-flow-world#flowRelease',
  'facts-of-dates-steps#DATE_STEPS',
  'when-then-steps#RECORD_STEPS',
  'proof-make-price#PRICE_STEPS',
  'proof2-repair-records#RECORD_STEPS',
  // KIND-1: these read “nothing found” of most of their types now.
  'link-later-shop#CHAIN_STEPS',
  'small-cures-design#KETTLES',
  'outside-customer-world#crewDesign',
];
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
const OWN = (): readonly (readonly [string, () => Promise<Made>])[] => [
  ...MADE_UP.map(
    ({ name, patches }) =>
      [
        `small: ${name}`,
        () => Promise.resolve([designOf(patches())] as const),
      ] as const,
  ),
  ...MOST.map(
    (name) =>
      [`real: ${name}`, async () => [await realDesign(name)] as const] as const,
  ),
  ...[...FOURTH, ...DESIGNS, ...SECOND, ...PAIRS, ...ORDINARY].flatMap(twins),
  ...WORKED.flatMap(({ key, wrong, right }) =>
    twins({ key, wrong: () => [wrong()], right: () => [right()] }),
  ),
];
/** Of the designs in a folder, those with a fault that none before them has. */
const seen = new Set<string>();
const faulty = (FOLDER ? readdirSync(FOLDER) : []).flatMap((file) => {
  if (!/^[0-9a-f]{16}\.json$/u.test(file)) return [];
  const design = JSON.parse(readFileSync(`${FOLDER!}/${file}`, 'utf8')) as Row;
  const told = checkConfig(design, HERE).findings.filter((one) => one.way);
  const fresh = told.filter(
    ({ subject, block, of }) => !seen.has(`${subject} ${block} ${of ?? ''}`),
  );
  for (const { subject, block, of } of fresh)
    seen.add(`${subject} ${block} ${of ?? ''}`);
  return fresh.length
    ? [[`real: ${file}`, () => Promise.resolve([design] as const)] as const]
    : [];
});
const ALL: readonly (readonly [string, () => Promise<Made>])[] = [
  ...faulty,
  ...(FOLDER ? [] : OWN()),
].filter(([name]) => new RegExp(ONLY, 'u').test(name));
/** So many small designs stand side by side in one application. */
const BESIDE = 16;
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
      /** Of the fourth reader's, those with people of their own stand alone. */
      const staffed: (readonly [string, Row, CheckInput])[] = [];
      for (const [name, make] of share)
        try {
          const [design, more] = await make();
          hireRelease(design);
          if (more?.people && /^[UV]\d/u.test(name))
            staffed.push([name, design, { ...HERE, ...more }]);
          else made.push([name, design]);
        } catch {
          t.diagnostic(`${name}: Customize or the compiler refuses it`);
        }
      const no: string[] = [];
      /** One that cannot go live stops the installation of all beside it: then
       * each half is tried by itself. */
      const press = async (
        some: typeof made,
        name: string,
        input = HERE,
      ): Promise<void> => {
        const alone = input !== HERE || some[0]![0].startsWith('real: ');
        const design = alone
          ? some[0]![1]
          : sideBySide(some.map(([, one]) => one));
        // The people of the application are one for each role, and the owner.
        const report = checkConfig(design, input);
        const { acts } = together(design, HERE.companies![0]!);
        let live = false;
        const work = async (at: ConfigWorld) => {
          live = true;
          // Each of them by the role they hold.
          const named = (of: ConfigWorld['people']) =>
            new Map([
              ...of,
              ...(input.people ?? []).map(({ name, roles }) => {
                const { label } = (design.staffRoles as Row[]).find(
                  ({ roleKey }) => roleKey === roles[0]!.roleKey,
                )!;
                return [
                  name,
                  of.get(`somebody with the role “${String(label)}”`)!,
                ] as const;
              }),
            ]);
          const world = {
            ...at,
            people: named(at.people),
            second: named(at.second),
          };
          const driver = new ConfigDriver(world, design, report, true);
          for (const [n, [of]] of some.entries()) {
            const own = [...report.ways].filter(([id]) =>
              id.includes(`:entity.${alone ? 'custom_' : prefixOf(n)}`),
            );
            const ways = own.flatMap(([, all]) => all);
            let [steps, refused] = [0, 0];
            for (const way of ways) {
              steps += way.length;
              const said = await pressWay(world, driver, way);
              if (!said) continue;
              refused += 1;
              no.push(`${of}: ${sayWay(way)}\n    ${said}`);
            }
            const faults = report.findings.filter(
              ({ way, subject }) =>
                way &&
                acts.has(subject) &&
                subject.includes(alone ? 'custom_' : prefixOf(n)),
            );
            for (const one of faults) {
              const { told, said } = await pressFault(
                world,
                driver,
                acts.get(one.subject)!,
                one,
              );
              t.diagnostic(`${of}: ${told ? 'told' : 'FALSE'}: ${said}`);
              if (!told) no.push(`${of}: ${one.story}\n    ${said}`);
            }
            t.diagnostic(
              `${of}: ${String(own.length)} types, ${String(ways.length)} ways, ${String(steps)} steps, ${String(refused)} refused`,
            );
          }
        };
        try {
          await withConfigWorld(name, design, hireRelease(design), work);
        } catch (error) {
          if (live) throw error;
          if (some.length === 1) {
            t.diagnostic(
              `${some[0]![0]}: cannot go live: ${(error as Error).message.slice(0, 120)}`,
            );
            return;
          }
          const half = some.length >> 1;
          await press(some.slice(0, half), `${name}a`);
          await press(some.slice(half), `${name}b`);
        }
      };
      const app = `config-ways-${PART}-${String(at)}`;
      if (made.length) await press(made, app);
      for (const [n, [name, design, input]] of staffed.entries())
        await press([[name, design]], `${app}-${String(n)}`, input);
      assert.deepEqual(no, []);
    },
  );
}
