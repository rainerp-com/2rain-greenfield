// postgres-suite: postgres-926 (estimate 230 s)
/**
 * PICK-2: gathering what can be billed onto a draft, as choices, held against the
 * button as it is, where something is missing: each box of each way left empty,
 * and cases from a fixed seed, pressed again after something changed. What the
 * lines are, and what becomes of them, stands in `paper-gather-equals.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { hireRelease } from '../helpers/company-rule-fixture.js';
import { withConfigWorld } from '../helpers/config-world.js';
import {
  bare,
  billOf,
  FULL,
  gatherDesign,
  gatherProof,
  kiteName,
  kiteOf,
  paperGatherWorld,
  sorted,
  WAYS,
  type Kite,
  type Source,
} from '../helpers/paper-gather-world.js';

const design = gatherDesign();

test(
  'where something is missing the blocks say what the button says',
  { timeout: 1_200_000 },
  async (t) => {
    await withConfigWorld(
      'paper-gather-cases',
      design,
      hireRelease(design),
      async (at) => {
        const w = await paperGatherWorld(at, design);
        const { both, met, twins, whyOf } = gatherProof(w);
        const empty = { refused: 0, leftOut: 0, without: 0 };
        await t.test(
          'each shown box left empty: refused by its name with nothing written, left out and told, or billed without',
          async () => {
            for (const [k, way] of WAYS.entries()) {
              const n = k + 1;
              const { contract } = w.kindFor(n);
              const { needs = [], shows = [] } = contract.always[0]!;
              const keys = shows
                .map(({ value }) => value.split(`kite_${String(n)}_`)[1]!)
                .concat(way.counted === 'workedOut' ? ['long'] : []);
              assert.ok(keys.length >= 4);
              const less = (key: string): Kite =>
                key === 'flier'
                  ? { n, values: FULL, of: 'nobody' }
                  : { n, values: { ...FULL, [key]: undefined } };
              /** Those that the record can do without, by what comes of it. */
              const can: string[] = [];
              for (const key of keys) {
                const stops =
                  key in LACKS &&
                  !(key === 'tariff' && way.priced !== 'linked') &&
                  !(key === 'zone' && !/band|both/u.test(way.rates!)) &&
                  !(key === 'heft' && way.bandBy !== 'another');
                const unsaid =
                  way.account === 'ofTheBill' &&
                  way.words === (key === 'note' ? 'own' : 'linked') &&
                  ['note', 'tariff'].includes(key);
                if (!stops && !unsaid) {
                  can.push(key);
                  continue;
                }
                const words = `${JSON.stringify(way)} without ${key}`;
                const { planned, pressed } = await both(
                  // One beside it that lacks nothing.
                  await w.write({
                    n,
                    kites: [{ n, values: FULL }, less(key)],
                  }),
                  words,
                );
                // Refused by the must that is stated, and by a sentence that names
                // the record and says what it lacks.
                assert.ok(
                  needs.some(({ value }) => value === planned.value),
                  words,
                );
                assert.match(
                  pressed.said,
                  stops ? LACKS[key]! : /has no words/u,
                  words,
                );
                assert.ok(pressed.said.includes(kiteName(1)), words);
                assert.ok(!pressed.said.includes(kiteName(0)), words);
                empty.refused++;
              }
              const words = `${JSON.stringify(way)} without ${can.join()}`;
              const kites = [{ n, values: FULL }, ...can.map(less)];
              const all = await twins({ n, kites }, words);
              assert.deepEqual(
                Object.values(whyOf(all, all.mine)).slice(1),
                can.map(
                  (key) =>
                    ({
                      ...{ flown_on: 'noDay', currency: 'noMoney' },
                      flier: 'noCustomer',
                    })[key] ?? 'billed here',
                ),
                words,
              );
              empty.without += all.pressed.lines.length - 1;
              empty.leftOut += kites.length - all.pressed.lines.length;
              // What is of nobody is told at every press of anybody.
              for (const { kiteIds } of [all.mine, all.today])
                assert.equal(
                  await w.archive(
                    kiteOf(n),
                    kiteIds[can.indexOf('flier') + 1]!,
                  ),
                  'succeeded',
                );
            }
            assert.ok(empty.refused >= 60, JSON.stringify(empty));
            assert.ok(empty.leftOut >= 60, JSON.stringify(empty));
            assert.ok(empty.without >= 15, JSON.stringify(empty));
          },
        );

        const drawn = { made: 0, refused: 0, again: 0 };
        await t.test(
          'the same rows and the same no, 54 cases from a fixed seed, each pressed twice',
          async () => {
            for (const { source, then } of casesOf(54)) {
              const words = JSON.stringify(source);
              const { planned, mine, today } = await twins(source, words);
              if (planned.plan) drawn.made++;
              else drawn.refused++;
              if (!then || !source.kites[then.k]) continue;
              const { n } = source.kites[then.k]!;
              const local = kiteOf(n);
              const more = `${words} then ${JSON.stringify(then)}`;
              const values = Object.fromEntries(
                Object.entries(then.values).filter(
                  ([key]) =>
                    WAYS[n - 1]!.counted !== 'workedOut' || key !== 'count',
                ),
              );
              const asked = await Promise.all(
                [mine, today].map((one) =>
                  w.change(local, one.kiteIds[then.k]!, values),
                ),
              );
              assert.deepEqual(asked, ['succeeded', 'succeeded'], more);
              const blocks = await both(mine, more);
              const pressed = await w.press(today);
              assert.equal(blocks.pressed.code, pressed.code, more);
              assert.deepEqual(
                sorted(w.placed(mine, bare(blocks.pressed.lines))),
                sorted(w.placed(today, bare(pressed.lines))),
                more,
              );
              drawn.again++;
            }
            assert.ok(drawn.made >= 28, JSON.stringify(drawn));
            assert.ok(drawn.refused >= 10, JSON.stringify(drawn));
            assert.ok(drawn.again >= 28, JSON.stringify(drawn));
          },
        );

        t.diagnostic(
          `${JSON.stringify(met)}, left empty: ${JSON.stringify(empty)}, drawn: ${JSON.stringify(drawn)}`,
        );
      },
    );
  },
);

/** What the button says of a record that lacks this. */
const LACKS: Readonly<Record<string, RegExp>> = {
  ...{ count: /has no quantity/u, long: /has no quantity/u },
  ...{ begun_at: /has no quantity/u, ended_at: /has no quantity/u },
  ...{ price: /has no price/u, parts: /has no price/u },
  ...{ zone: /is matched on/u, grade: /is matched on/u },
  heft: /choose its rate by/u,
  tariff: /has no (?:price|words)/u,
};
/** Cases from a fixed seed: most records lack nothing, and some do. */
function casesOf(count: number): readonly {
  readonly source: Source;
  readonly then?: { readonly k: number; readonly values: Kite['values'] };
}[] {
  let seed = 417;
  const dice = <T>(some: readonly T[]): T => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return some[Math.floor((seed / 2 ** 32) * some.length)]!;
  };
  const mostly = (usual: readonly string[], ...rare: (string | undefined)[]) =>
    dice([...Array.from({ length: 80 }, () => dice(usual)), ...rare]);
  const valuesOf = () => {
    const begun = Date.UTC(2026, 2, 7, 20, dice([0, 7, 30]), dice([0, 1, 59]));
    return {
      currency: mostly(['CAD'], 'USD', undefined),
      flown_on: mostly(
        ['2026-03-01', '2026-03-31', '2026-03-09'],
        ...['2026-02-28', '2026-04-01', undefined],
      ),
      note: dice(['A note', '  Two   words ', undefined]),
      zone: mostly(['A', 'A', 'B'], 'twice', undefined),
      grade: mostly(['1', '2'], '3', undefined),
      count: mostly(
        ['2.5', '2.4999', '10', '0.3333', '12.3457', '1', '999.9999'],
        ...['0', '-1', undefined],
      ),
      long: mostly(['2.5', '0.01', '10', '33.33'], '0', undefined),
      wide: mostly(['1', '1.5', '0.5', '7.77'], '0'),
      price: mostly(
        ['3.3335', '0.005', '0.015', '0.0251', '19.99', '100'],
        ...['0', undefined],
      ),
      parts: mostly(['3', '7', '0.07', '1'], '0', undefined),
      heft: mostly(['2.49', '2.5', '9.99', '10', '1'], undefined),
      tariff: mostly(['dear', 'plain'], 'unsaid', undefined),
      begun_at: new Date(begun).toISOString(),
      ended_at: mostly(
        [1, 60_000, 3_600_000, 11_111_111, 86_400_000].map((more) =>
          new Date(begun + more).toISOString(),
        ),
        new Date(begun).toISOString(),
        undefined,
      ),
    };
  };
  return Array.from({ length: count }, (_, at) => {
    const n = (at % 3) + 1;
    const of = WAYS.flatMap((_way, k) =>
      billOf(k + 1) === billOf(n) ? [k + 1] : [],
    );
    const kites = Array.from({ length: dice([1, 2, 3, 4]) }, (): Kite => {
      const stage = dice([undefined, undefined, 'open', 'seen'] as const);
      const whose = dice([...Array<undefined>(8).fill(undefined), 'another']);
      return {
        ...{ n: dice(of), values: valuesOf() },
        ...(stage ? { stage } : {}),
        ...(whose ? { of: 'another' as const } : {}),
      };
    });
    const k = dice([0, 0, 1]);
    const fresh = valuesOf();
    return {
      source: { n, kites, off: dice(['0', '10', '33.33', '100']) },
      ...(dice([0, 1, 2])
        ? {
            then: {
              k,
              values: dice([
                { price: fresh.price, heft: fresh.heft },
                { flown_on: fresh.flown_on, zone: fresh.zone },
                { count: fresh.count, note: fresh.note },
              ]),
            },
          }
        : {}),
    };
  });
}
