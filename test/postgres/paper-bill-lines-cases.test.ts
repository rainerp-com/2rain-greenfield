// postgres-suite: postgres-921 (estimate 230 s)
/**
 * PICK-2: billing the lines of a record, as choices, held against the button as it
 * is, where something is missing: each box of each way left empty, and cases from
 * a fixed seed, pressed again and again after something changed, with some of
 * their bills issued or made void. What the lines are, and what becomes of them,
 * stands in `paper-bill-lines-equals.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { hireRelease } from '../helpers/company-rule-fixture.js';
import { withConfigWorld } from '../helpers/config-world.js';
import {
  bare,
  billLinesDesign,
  FULL,
  LINE,
  linesProof,
  loomOf,
  paperBillLinesWorld,
  sorted,
  WAYS,
  type Loom,
  type Typed,
  type Written,
} from '../helpers/paper-bill-lines-world.js';
import type { Values } from '../helpers/paper-pages-world.js';

const design = billLinesDesign();

test(
  'where something is missing the blocks say what the button says',
  { timeout: 1_200_000 },
  async (t) => {
    await withConfigWorld(
      'paper-bill-lines-cases',
      design,
      hireRelease(design),
      async (at) => {
        const w = await paperBillLinesWorld(at, design);
        const { both, met } = linesProof(w);
        await w.books.start('2026-01-01');
        for (const kind of ['receivable', 'revenue', 'other_income'])
          await w.books.account(kind);

        const empty = { refused: 0, notBilled: 0, without: 0 };
        await t.test(
          'each shown box left empty: refused by its name with nothing written, not billed and told, or billed without',
          async () => {
            for (const [k, way] of WAYS.entries()) {
              const n = k + 1;
              const typed =
                way.billed === 'shares' ? { 0: '60', 1: '60' } : undefined;
              const { record, line } = w.billingFor(n);
              const less = (values: Values, key: string) => ({
                ...values,
                [key]: undefined,
              });
              const words = (key: string) =>
                `${String(n)} ${JSON.stringify(way)} without ${key}`;
              // Of the record: whom it is for, in which money, and its day.
              for (const key of ['buyer', 'currency', 'ready_on']) {
                const isAsked =
                  key === 'ready_on'
                    ? way.earned === 'ofTheRecord'
                    : record.contract.always[0]!.shows!.some(({ value }) =>
                        value.endsWith(`_${key}`),
                      );
                const { planned } = await both(
                  await w.write({
                    ...{ n, lines: [LINE, LINE] },
                    ...(key === 'buyer'
                      ? { nobody: true }
                      : { values: less(FULL, key) }),
                  }),
                  words(key),
                  typed,
                );
                assert.equal(!planned.plan, isAsked, words(key));
                if (!isAsked) continue;
                assert.ok(planned.value!.endsWith(`_${key}`), words(key));
                empty.refused++;
              }
              // Of a line, beside one that lacks nothing.
              const { needs = [], shows = [] } = line.contract.always[0]!;
              for (const key of Object.keys(LINE)) {
                if (
                  !shows.some(({ value }) =>
                    value.endsWith(`${loomOf(n)}_lines_${key}`),
                  )
                )
                  continue;
                const mine = await w.write({
                  ...{ n, lines: [LINE, less(LINE, key)] },
                });
                const { planned } = await both(mine, words(key), typed);
                const unsaid =
                  way.account === 'ofTheBill' &&
                  way.words === (key === 'part' ? 'own' : 'linked') &&
                  ['part', 'yarn'].includes(key);
                if (unsaid || ['kind', 'made_on'].includes(key)) {
                  assert.ok(!planned.plan, words(key));
                  assert.ok(
                    needs.some(({ value }) => value === planned.value),
                    words(key),
                  );
                  empty.refused++;
                } else if (key === 'charge') {
                  assert.deepEqual(planned.plan?.notBilled, [
                    { recordId: mine.lineIds[1], why: 'comesToNothing' },
                  ]);
                  empty.notBilled++;
                } else {
                  assert.equal(planned.plan?.lines.length, 2, words(key));
                  empty.without++;
                }
              }
            }
            assert.ok(empty.refused >= 50, JSON.stringify(empty));
            assert.ok(empty.notBilled >= 18, JSON.stringify(empty));
            assert.ok(empty.without >= 40, JSON.stringify(empty));
          },
        );

        const drawn = { made: 0, refused: 0, issued: 0, void: 0 };
        await t.test(
          'the same rows and the same no, 36 cases from a fixed seed, each pressed three times',
          async () => {
            for (const { loom, then } of casesOf(36)) {
              const { n } = loom;
              const all = [await w.write(loom), await w.write(loom)] as const;
              const [mine, today] = all;
              const words = JSON.stringify(loom);
              for (const [round, { change, typed, paper }] of then.entries()) {
                const more = `${words} ${String(round)} ${JSON.stringify(then[round])}`;
                if (change)
                  for (const one of all)
                    assert.equal(
                      await w.store(
                        'of' in change ? loomOf(n) : `${loomOf(n)}_lines`,
                        'of' in change ? one.recordId : one.lineIds[change.k]!,
                        change.values,
                      ),
                      'succeeded',
                      more,
                    );
                const blocks = await both(mine, more, typed);
                const pressed = await w.press(today, typed);
                assert.equal(blocks.pressed.code, pressed.code, more);
                assert.deepEqual(
                  sorted(w.placed(mine, bare(blocks.pressed.lines))),
                  sorted(w.placed(today, bare(pressed.lines))),
                  more,
                );
                if (blocks.planned.plan) drawn.made++;
                else drawn.refused++;
                // A bill of each goes out, or comes back.
                if (!paper) continue;
                const said = await Promise.all(
                  all.map(async (one) => {
                    const ids = await papersOfLines(one);
                    const done: string[] = [];
                    for (const id of ids)
                      done.push((await w.send(one, paper, id)).split(':')[0]!);
                    return done.sort();
                  }),
                );
                assert.deepEqual(said[0], said[1], more);
                drawn[paper === 'issue' ? 'issued' : 'void'] += said[0]!.filter(
                  (one) => one === 'succeeded',
                ).length;
              }
            }
            assert.ok(drawn.made >= 45, JSON.stringify(drawn));
            assert.ok(drawn.refused >= 25, JSON.stringify(drawn));
            assert.ok(drawn.issued >= 20, JSON.stringify(drawn));
            assert.ok(drawn.void >= 4, JSON.stringify(drawn));
          },
        );
        /** The bills that hold lines of this record, in one order. */
        async function papersOfLines(one: Written): Promise<readonly string[]> {
          return [
            ...new Set(
              (await w.linesOf(one)).map(({ paperId }) => String(paperId)),
            ),
          ].sort();
        }

        t.diagnostic(
          `${JSON.stringify(met)}, left empty: ${JSON.stringify(empty)}, drawn: ${JSON.stringify(drawn)}`,
        );
      },
    );
  },
);

interface Round {
  readonly typed?: Typed;
  readonly change?:
    | { readonly k: number; readonly values: Values }
    | { readonly of: 'the record'; readonly values: Values };
  readonly paper?: 'issue' | 'void';
}
/** Cases from a fixed seed: most lines lack nothing, and some do. */
function casesOf(count: number): readonly {
  readonly loom: Loom;
  readonly then: readonly Round[];
}[] {
  let seed = 733;
  const dice = <T>(some: readonly T[]): T => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return some[Math.floor((seed / 2 ** 32) * some.length)]!;
  };
  const mostly = <T extends string | undefined>(
    usual: readonly string[],
    ...rare: readonly T[]
  ): string | T =>
    dice<string | T>([
      ...Array.from({ length: 50 }, () => dice(usual)),
      ...rare,
    ]);
  const lineOf = (): Values => ({
    part: dice(['A beam', '  Two   words ', `${'Long words '.repeat(12)}x`]),
    charge: mostly(
      ['0.01', '0.03', '33.33', '100', '999.99', '1234567.89'],
      ...['0', '-1', undefined],
    ),
    ahead: mostly(['0', '0.01', '0.02'], '5', undefined),
    kind: mostly(['work', 'cloth'], undefined),
    made_on: mostly(['2026-03-11', '2026-02-28'], undefined),
    shade: dice(['Red', undefined]),
    length: dice(['2.125', '0', '-3.5', undefined]),
    yarn: mostly(['wool', 'plain', 'long'], undefined),
  });
  const percent = () =>
    mostly(
      ['10', '33.3333', '50', '66.6667', '99.9999', '100', '100'],
      ...['0.0001', '100.0001', '0'],
    );
  return Array.from({ length: count }, (_, at) => {
    const n = (at % WAYS.length) + 1;
    const shares = WAYS[n - 1]!.billed === 'shares';
    const lines = Array.from({ length: dice([1, 2, 3]) }, lineOf);
    const typed = (): Typed =>
      Object.fromEntries(
        lines.flatMap((_line, k) =>
          k === 0 || dice([0, 1, 1]) ? [[k, percent()]] : [],
        ),
      );
    return {
      loom: {
        ...{ n, lines },
        values: {
          currency: mostly(['CAD'], undefined),
          ready_on: mostly(['2026-03-09'], undefined),
          ticket: dice(['T-1', undefined]),
        },
      },
      then: Array.from({ length: 3 }, (_round, round): Round => {
        const fresh = lineOf();
        const change = dice<Round['change'] | undefined>([
          undefined,
          {
            k: dice(lines.map((_line, k) => k)),
            values: { charge: fresh.charge },
          },
          {
            k: dice(lines.map((_line, k) => k)),
            values: { made_on: '2026-03-12', shade: fresh.shade },
          },
          { of: 'the record', values: { ticket: dice(['T-2', 'T-3']) } },
          { of: 'the record', values: { ready_on: '2026-03-10' } },
        ]);
        const paper = dice([undefined, 'issue', 'issue', 'void'] as const);
        return {
          ...(shares && dice([0, 1, 1, 1]) ? { typed: typed() } : {}),
          ...(round && change ? { change } : {}),
          ...(paper ? { paper } : {}),
        };
      }),
    };
  });
}
