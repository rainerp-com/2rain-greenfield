// postgres-suite: postgres-922 (estimate 420 s)
/**
 * PICK-2: billing the lines of a record, as choices, held against the button as it
 * is. On PostgreSQL, through the gateway that a person presses at.
 * 1. Every way, with the shown boxes alone: what the blocks say will stand there
 *    is what the button wrote, to the cent, with what it is marked with.
 * 2. A line in shares: three bills add up to exactly its amount and its deposit,
 *    and what a share cannot be is refused by its name.
 * 3. Pressed again: what stands stays, what changed is written anew, what went
 *    away goes, and what cannot be written again waits on its draft.
 * 4. By the stage of the record: billed, kept on its draft, taken off, called off.
 * 5. Issued and made void: the books are even, and it is free to bill again.
 * 6. Two companies with the same names: one never changes the other.
 * What is missing, and cases from a fixed seed: `paper-bill-lines-cases.test.ts`.
 * What was taken from stock: `paper-bill-taken-equals.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { heldBehaviors } from '../../packages/canonical-model/src/act-behavior.js';
import { PAPER_BILL_LINES } from '../../packages/canonical-model/src/paper-bill-lines-behavior.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import { withConfigWorld } from '../helpers/config-world.js';
import {
  amountsOf,
  billLinesDesign,
  billOf,
  comesBack,
  FULL,
  LINE,
  linesProof,
  loomOf,
  paperBillLinesWorld,
  WAYS,
  type Written,
} from '../helpers/paper-bill-lines-world.js';
import type { Plain } from '../helpers/paper-pages-world.js';

const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
const design = billLinesDesign();
const wayAt = (says: Readonly<Record<string, string>>, skip = 0) => {
  const found = WAYS.flatMap((way, k) =>
    Object.entries(says).every(([asked, answer]) => way[asked] === answer)
      ? [k + 1]
      : [],
  );
  assert.ok(found.length > skip, JSON.stringify(says));
  return found[skip]!;
};
const shareOf = (row: Plain) =>
  (row.mark as { share: Record<string, string> }).share;

test(
  'what the blocks bill of a record is what the button bills',
  { timeout: 1_200_000 },
  async (t) => {
    await withConfigWorld(
      'paper-bill-lines',
      design,
      hireRelease(design),
      async (at) => {
        const w = await paperBillLinesWorld(at, design);
        const { both, met, twins } = linesProof(w);
        await w.books.start('2026-01-01');
        for (const kind of ['receivable', 'revenue', 'other_income'])
          await w.books.account(kind);

        await t.test(
          'every way makes the same line from the boxes it shows, to the cent',
          async () => {
            for (const [k, way] of WAYS.entries()) {
              const n = k + 1;
              const words = `${String(n)} ${JSON.stringify(way)}`;
              const { chosen, record, line } = w.billingFor(n);
              assert.deepEqual(chosen, way);
              assert.ok(heldBehaviors(PAPER_BILL_LINES, chosen).needs.length);
              const shown = [record, line].flatMap(({ contract }) =>
                contract.always[0]!.shows!.map(({ value }) => value),
              );
              const only = (of: string, values: typeof LINE) =>
                Object.fromEntries(
                  Object.entries(values).filter(([key]) =>
                    shown.some((id) => id.endsWith(`${of}_${key}`)),
                  ),
                );
              const shares = way.billed === 'shares';
              const { pressed } = await twins(
                {
                  n,
                  values: {
                    ...only(loomOf(n), FULL),
                    ...(way.earned === 'ofTheRecord'
                      ? { ready_on: FULL.ready_on }
                      : {}),
                  },
                  lines: [only(`${loomOf(n)}_lines`, LINE)],
                },
                words,
                shares ? { 0: '40' } : undefined,
              );
              assert.deepEqual(
                amountsOf(pressed.lines),
                [shares ? '40.00' : '100.01'],
                words,
              );
              if (shares)
                assert.equal(
                  shareOf(pressed.lines[0]!).shareDepositMinor,
                  way.deposit === 'inStep' ? '402' : undefined,
                );
              // And several lines by one press, with all that they can say.
              const all = await twins(
                {
                  n,
                  lines: ['0.01', '33.33', '1234567.89'].map((charge) => ({
                    ...LINE,
                    ...{ charge, ahead: '0.01' },
                  })),
                },
                words,
                shares ? { 0: '50', 1: '33.3333', 2: '100' } : undefined,
              );
              assert.deepEqual(
                amountsOf(all.pressed.lines),
                shares
                  ? ['0.01', '11.11', '1234567.89']
                  : ['0.01', '1234567.89', '33.33'],
                words,
              );
            }
            assert.ok(met.named >= 20, JSON.stringify(met));
          },
        );

        await t.test(
          'a line in shares: its bills add up to it and to its deposit, and come back one by one',
          async () => {
            for (const n of [
              wayAt({ billed: 'shares', deposit: 'inStep' }),
              wayAt({ billed: 'shares', deposit: 'inStep' }, 4),
              wayAt({ billed: 'shares', deposit: 'none' }),
            ]) {
              const way = WAYS[n - 1]!;
              const deposit = way.deposit === 'inStep';
              const one = await w.write({ n, lines: [LINE, LINE] });
              const none = await both(one, 'nothing typed');
              assert.deepEqual(
                [none.planned.code, none.planned.value],
                [SAID, 'upTo'],
              );
              const issued: string[] = [];
              const part = async (upTo: string, amount: string) => {
                const { planned, pressed } = await both(one, upTo, {
                  0: upTo,
                });
                assert.equal(planned.plan?.lines.length, 1, upTo);
                const row = pressed.lines.find(
                  ({ paperId }) => !issued.includes(String(paperId)),
                )!;
                assert.deepEqual(amountsOf([row]), [amount], upTo);
                return row;
              };
              // The draft is billed anew each time, until it is issued.
              await part('10', '10.00');
              const first = await part('33.3333', '33.34');
              const same = await both(one, 'the same again', { 0: '33.3333' });
              assert.equal(same.planned.value, 'line');
              const issue = async (row: Plain) => {
                const paperId = String(row.paperId);
                assert.equal(await w.send(one, 'issue', paperId), 'succeeded');
                issued.push(paperId);
                return shareOf(row);
              };
              const all = [await issue(first)];
              for (const [upTo, value] of [
                ['33.3333', 'line'],
                ['33.3332', 'upTo'],
                ['100.0001', 'upTo'],
                ['0', 'upTo'],
                ['12.34567', 'upTo'],
              ] as const) {
                const { planned } = await both(one, upTo, { 0: upTo });
                assert.deepEqual(
                  [planned.code, planned.value],
                  [SAID, value],
                  upTo,
                );
              }
              // One more comes to no cent: the line beside it is billed.
              const beside = await both(one, 'no cent more', {
                ...{ 0: '33.3334', 1: '1' },
              });
              assert.deepEqual(amountsOf(beside.pressed.lines), [
                ...['1.00', '33.34'],
              ]);
              assert.ok(
                beside.planned.plan!.notBilled.some(
                  ({ why }) => why === 'billedSoFar',
                ),
              );
              const ofOther = String(
                beside.pressed.lines.find(
                  ({ recordId }) => recordId === one.lineIds[1],
                )!.paperId,
              );
              assert.equal(await w.send(one, 'issue', ofOther), 'succeeded');
              issued.push(ofOther);
              all.push(await issue(await part('66.6667', '33.33')));
              all.push(await issue(await part('100', '33.34')));
              const sum = (key: string) =>
                all.reduce((n, one) => n + Number(one[key] ?? 0), 0);
              assert.equal(sum('shareMinor'), 10_001);
              assert.equal(sum('shareDepositMinor'), deposit ? 1_005 : 0);
              assert.equal(sum('sharePercent'), 100);
              // They are taken back last first, and each gives back its own.
              const [middle, last] = issued.slice(-2) as [string, string];
              assert.match(await w.send(one, 'void', middle), /notOpen/u);
              assert.equal(await w.send(one, 'void', last), 'succeeded');
              const anew = await both(one, 'its share again', { 0: '100' });
              assert.equal(anew.planned.plan?.lines.length, 1);
              const { shareMinor, shareDepositMinor } =
                anew.planned.plan.lines[0]!.mark.share!;
              assert.deepEqual(
                [shareMinor, shareDepositMinor],
                [all[2]!.shareMinor, all[2]!.shareDepositMinor],
              );
            }
          },
        );

        await t.test(
          'what is billed of a line in shares binds the rest of it',
          async () => {
            const n = wayAt({
              ...{ billed: 'shares', deposit: 'inStep', money: 'own' },
              stages: 'allButOff',
            });
            const local = `${loomOf(n)}_lines`;
            const begun = async () => {
              const one = await w.write({ n, lines: [LINE] });
              const { pressed } = await both(one, 'half', { 0: '50' });
              const paperId = String(pressed.lines[0]!.paperId);
              assert.equal(await w.send(one, 'issue', paperId), 'succeeded');
              return one;
            };
            const one = await begun();
            const line = one.lineIds[0]!;
            const refused = async (what: string, said: string, by: RegExp) => {
              assert.equal(said, 'succeeded', what);
              const { planned, pressed } = await both(one, what, { 0: '100' });
              assert.equal(planned.code, SAID, what);
              assert.match(planned.value!, by, what);
              assert.match(pressed.said, /^SEMANTIC_OPERATION_INPUT/u);
            };
            // Each is put right again before the next: the last one goes through.
            await refused(
              'agreed for less than is billed',
              await w.store(local, line, { charge: '40' }),
              /_charge$/u,
            );
            await refused(
              'a deposit above it',
              await w.store(local, line, { charge: '60', ahead: '60.01' }),
              /_ahead$/u,
            );
            await refused(
              'a deposit less than is used',
              await w.store(local, line, { charge: '100.01', ahead: '5' }),
              /_ahead$/u,
            );
            await w.store(local, line, { ahead: '10.05' });
            await refused(
              'in another money',
              await w.store(loomOf(n), one.recordId, { currency: 'USD' }),
              /_currency$/u,
            );
            await w.store(loomOf(n), one.recordId, { currency: 'CAD' });
            const other = await w.create(
              'loom_buyer',
              { name: 'Another' },
              {},
              null,
            );
            await refused(
              'of somebody else',
              await w.store(loomOf(n), one.recordId, {}, { buyer: other }),
              /_buyer$/u,
            );
            await w.store(loomOf(n), one.recordId, {}, { buyer: one.buyerId });
            // And its page lets nobody do so: what is billed is locked.
            assert.match(
              await w.change(local, line, { charge: '40' }),
              /^DOCGEN_LINE_INVOICED/u,
            );
            const rest = await both(one, 'the rest', { 0: '100' });
            assert.deepEqual(amountsOf(rest.pressed.lines), [
              ...['50.01', '50.00'].sort(),
            ]);
          },
        );

        await t.test(
          'pressed again: what stands stays, what changed is written anew, what went away goes, and what cannot be written waits',
          async () => {
            for (const billed of ['whole', 'shares']) {
              const n = wayAt({
                ...{ billed, stages: 'allButOff', money: 'own' },
                earned: 'ofTheLine',
              });
              const loom = loomOf(n);
              const local = `${loom}_lines`;
              const typed = billed === 'shares';
              const one = await w.write({ n, lines: [LINE, LINE, LINE, LINE] });
              const [a, b, c, d] = one.lineIds as [
                string,
                string,
                string,
                string,
              ];
              const first = await both(
                one,
                'the first',
                typed ? { 0: '50', 1: '50', 2: '50', 3: '50' } : undefined,
              );
              assert.equal(first.pressed.lines.length, 4);
              const again = await both(one, 'nothing changed');
              assert.equal(again.planned.value, typed ? 'upTo' : 'line');
              const onBill = async (recordId: string) =>
                String(
                  (await w.linesOf(one)).find(
                    (row) => row.recordId === recordId,
                  )!.lineId,
                );
              const step = async (
                what: string,
                said: string | Promise<string>,
                counts: readonly number[],
              ) => {
                assert.equal(await said, 'succeeded', what);
                const { planned } = await both(one, what);
                assert.ok(planned.plan, `${what}: ${String(planned.value)}`);
                const { lines, takenOff, waits } = planned.plan;
                assert.deepEqual(
                  [lines.length, takenOff.length, waits.length],
                  counts,
                  what,
                );
                return planned.plan;
              };
              const anew = await step(
                'another amount',
                w.change(local, a, { charge: '77.77' }),
                [1, 1, 0],
              );
              // Onto the draft that holds the others.
              assert.deepEqual(anew.paper, {
                recordId: String(first.pressed.lines[0]!.paperId),
              });
              // Its revision is another one, though it says the same.
              await step(
                'another shade',
                w.change(local, a, { shade: 'Blue' }),
                [1, 1, 0],
              );
              await step(
                'an amount that somebody typed over',
                w.change(`${billOf(n)}_lines`, await onBill(b), {
                  amount: '1',
                }),
                [1, 1, 0],
              );
              await step(
                'a line that somebody took off',
                w.archive(`${billOf(n)}_lines`, await onBill(b)),
                [1, 1, 0],
              );
              // It says nothing of what is written down of the record.
              assert.equal(
                await w.change(loom, one.recordId, { name: 'Another name' }),
                'succeeded',
              );
              assert.equal(
                (await both(one, 'its name')).planned.value,
                typed ? 'upTo' : 'line',
              );
              await step('a line put away', w.archive(local, c), [0, 1, 0]);
              // Its day is gone: it waits, and the one put away goes.
              await w.change(local, a, { made_on: undefined });
              const waits = await step(
                'no day, and another one gone',
                w.archive(local, d),
                [0, 1, 1],
              );
              assert.deepEqual(
                waits.refused.map(({ recordId }) => recordId),
                [a],
              );
              const { planned } = await both(one, 'and nothing to take off');
              assert.match(planned.value!, /_made_on$/u);
              await step(
                'the day again',
                w.change(local, a, { made_on: '2026-04-01' }),
                [1, 1, 0],
              );
              // To nothing: its line goes, and none comes in its place.
              const none = await step(
                'nothing to bill',
                w.change(local, a, { charge: '0' }),
                [0, 1, 0],
              );
              assert.deepEqual(none.notBilled, [
                { recordId: a, why: 'comesToNothing' },
              ]);
              // For somebody else: a draft of its own.
              const other = await w.create(
                'loom_buyer',
                { name: 'Another' },
                {},
                null,
              );
              const moved = await step(
                'another customer',
                w.store(loom, one.recordId, {}, { buyer: other }),
                [1, 1, 0],
              );
              assert.ok('values' in moved.paper!);
              const inDollars = await step(
                'another money',
                w.change(loom, one.recordId, { currency: 'USD' }),
                [1, 1, 0],
              );
              assert.ok('values' in inDollars.paper!);
              await step(
                'and back',
                w.change(loom, one.recordId, { currency: 'CAD' }),
                [1, 1, 0],
              );
              await w.change(local, a, { charge: '-0.01' });
              const less = await both(
                one,
                'less than nothing',
                typed ? { 0: '100', 1: '50' } : undefined,
              );
              assert.equal(less.planned.value, 'amount');
            }
          },
        );

        await t.test(
          'billed by its stage, kept on its draft by its stage, and never once it is called off',
          async () => {
            const seen = { billed: 0, refused: 0, kept: 0, off: 0 };
            for (const [k, way] of WAYS.entries()) {
              const n = k + 1;
              const words = `${String(n)} ${JSON.stringify(way)}`;
              const typed = way.billed === 'shares' ? { 0: '50' } : undefined;
              const write = async () => {
                const one = await w.write({ n, lines: [LINE] });
                return one;
              };
              const one = await write();
              if (way.stages === 'named') {
                await w.move(one, 'reopen');
                const { planned } = await both(one, `${words} open`, typed);
                assert.equal(planned.value, 'stage', words);
                seen.refused++;
                await w.move(one, 'finish');
              } else {
                assert.ok((await both(one, words, typed)).planned.plan);
                await w.move(one, 'finish');
              }
              // One that stands is no reason to refuse.
              const made = await both(one, `${words} ready`, typed);
              assert.ok(made.pressed.lines.length, words);
              seen.billed++;
              await w.move(one, 'close');
              const closed = await both(one, `${words} closed`);
              if (way.stages === 'named' && way.holds === 'asBilled') {
                assert.equal(closed.planned.plan?.takenOff.length, 1, words);
                seen.off++;
              } else {
                assert.ok(!closed.planned.plan, words);
                assert.equal(closed.pressed.lines.length, 1, words);
                seen.kept++;
              }
              const off = await write();
              if (way.stages !== 'named') await w.move(off, 'finish');
              await both(off, words, typed);
              await w.move(off, 'call_off');
              const called = await both(off, `${words} called off`, typed);
              assert.equal(called.planned.plan?.takenOff.length, 1, words);
              const { refused } = called.planned.plan;
              assert.deepEqual(
                refused.map(({ value }) => value),
                comesBack(n) ? [] : ['stage'],
                words,
              );
              assert.equal(
                (await both(off, `${words} and again`, typed)).planned.value,
                'stage',
                words,
              );
              if (!comesBack(n)) continue;
              await w.move(off, 'take_up');
              const back = await both(off, `${words} taken up`, typed);
              assert.equal(
                back.planned.value,
                way.stages === 'named' ? 'stage' : undefined,
                words,
              );
            }
            assert.deepEqual(seen.billed, WAYS.length);
            assert.ok(
              Object.values(seen).every((many) => many >= 3),
              JSON.stringify(seen),
            );
          },
        );

        await t.test(
          'issued it is billed once, made void it is free again, and the books are even',
          async () => {
            for (const n of [
              wayAt({ billed: 'whole', account: 'chosen' }),
              wayAt({ billed: 'whole', account: 'ofTheBill' }),
              wayAt({ billed: 'shares', account: 'said' }),
            ]) {
              const typed =
                WAYS[n - 1]!.billed === 'shares'
                  ? { 0: '100', 1: '100' }
                  : undefined;
              const one = await w.write({
                n,
                lines: [LINE, { ...LINE, kind: 'cloth', charge: '0.99' }],
              });
              const made = await both(one, 'made', typed);
              const paperId = String(made.pressed.lines[0]!.paperId);
              const act = (does: 'issue' | 'void') =>
                w.send(one, does, paperId);
              assert.equal(await act('issue'), 'succeeded');
              const { paper } = w.billingFor(n);
              const owed: Record<string, number> = {};
              for (const { values } of made.planned.plan!.lines) {
                const role =
                  (paper.accountId && values[paper.accountId]) ??
                  'northstar.ledger:role.revenue';
                owed[`C ${role}`] =
                  (owed[`C ${role}`] ?? 0) +
                  Number(values[paper.amountId]!.replace('.', ''));
              }
              assert.deepEqual(sumOf(await w.entriesOf(paperId)), {
                ...owed,
                'D northstar.ledger:role.receivable': 10_100,
              });
              const billed = await both(one, 'billed', typed);
              assert.equal(billed.planned.value, 'line');
              // One more line is billed on a draft of its own.
              const isNamed = WAYS[n - 1]!.stages === 'named';
              if (isNamed) await w.move(one, 'reopen');
              const more = await w.addLine(one, LINE, 3);
              if (isNamed) await w.move(one, 'finish');
              const all: Written = { ...one, lineIds: [...one.lineIds, more] };
              const next = await both(all, 'one more', typed && { 2: '100' });
              assert.ok('values' in next.planned.plan!.paper!);
              assert.equal(await act('void'), 'succeeded');
              const after = await w.entriesOf(paperId);
              const entries = [...new Set(after.map(({ entry }) => entry))];
              assert.equal(entries.length, 2);
              for (const entry of entries)
                assert.equal(
                  netOf(after.filter((one) => one.entry === entry)),
                  0,
                );
              const left = sumOf(after);
              for (const [key, cents] of Object.entries(left))
                assert.equal(
                  left[`${key.startsWith('D') ? 'C' : 'D'}${key.slice(1)}`],
                  cents,
                  key,
                );
              const anew = await both(all, 'free again', typed);
              assert.equal(anew.planned.plan?.lines.length, 2);
              assert.deepEqual(amountsOf(anew.pressed.lines), [
                ...['0.99', '100.01', '100.01'],
              ]);
            }
          },
        );

        await t.test(
          'two companies with the same names: one changes nothing for the other',
          async () => {
            const other = await w.another();
            const n = wayAt({ billed: 'whole', words: 'own' });
            const mine = await w.write({ n, lines: [LINE] });
            const theirs = await w.write({
              ...{ n, company: other, buyerId: mine.buyerId },
              lines: [{ ...LINE, charge: '9.99' }],
            });
            const of = async (company: string) =>
              JSON.stringify(
                await Promise.all(
                  [loomOf(n), `${loomOf(n)}_lines`, billOf(n)]
                    .concat(`${billOf(n)}_lines`)
                    .map(async (local) =>
                      (await w.found(local)).filter(
                        (one) => one.company === company,
                      ),
                    ),
                ),
              );
            const before = await of(other);
            const here = await both(mine, 'here');
            assert.deepEqual(amountsOf(here.pressed.lines), ['100.01']);
            assert.equal(await of(other), before);
            const now = await of(mine.company);
            const there = await both(theirs, 'there');
            assert.deepEqual(amountsOf(there.pressed.lines), ['9.99']);
            assert.equal(await of(mine.company), now);
            const marks = [here, there].map(
              ({ planned }) => planned.plan!.lines[0]!.mark.company,
            );
            assert.deepEqual(marks, [mine.company, other]);
          },
        );

        t.diagnostic(JSON.stringify(met));
        assert.ok(met.pressed >= 230, JSON.stringify(met));
        assert.ok(met.lines >= 150, JSON.stringify(met));
        assert.ok(met.takenOff >= 35, JSON.stringify(met));
        assert.ok(met.waits >= 2, JSON.stringify(met));
      },
    );
  },
);

type Entries = Awaited<
  ReturnType<Awaited<ReturnType<typeof paperBillLinesWorld>>['entriesOf']>
>;
const netOf = (all: Entries) =>
  all.reduce(
    (sum, { side, amount }) => sum + (side === 'D' ? 1 : -1) * Number(amount),
    0,
  );
const sumOf = (all: Entries): Record<string, number> => {
  const sums: Record<string, number> = {};
  for (const { side, role, amount } of all)
    sums[`${side} ${role}`] = (sums[`${side} ${role}`] ?? 0) + Number(amount);
  return sums;
};
