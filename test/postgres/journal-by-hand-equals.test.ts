// postgres-suite: postgres-919 (estimate 130 s)
/**
 * PICK-2: a journal by hand and its opposite, as choices, against what they are
 * today: every way of them pressed with the boxes it shows and no other, then each
 * must left out; and journals drawn from a fixed seed, with the same rows in the
 * books and the same refusals. Made-up accounts; two designs, one of which books
 * its lines for a made-up record.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  assertActPress,
  checkAct,
  heldBehaviors,
  type ActContract,
  type ChosenBehaviors,
} from '../../packages/canonical-model/src/act-behavior.js';
import {
  chosenForJournal,
  chosenForTurnBack,
  journalByHand,
  journalOf,
  TURN_JOURNAL_BACK,
} from '../../packages/postgres-provider/src/journal-by-hand-behavior.js';
import { together } from '../../packages/canonical-model/src/config-check.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireBase, type Row } from '../helpers/company-rule-fixture.js';
import { id } from '../helpers/config-made-up.js';
import {
  atTheLedger,
  type LedgerDesk,
} from '../helpers/config-ledger-world.js';
import {
  journalDesk,
  outcomeOf,
  type TypedJournal,
  type TypedLine,
} from '../helpers/journal-behavior-world.js';
import {
  manualRepairDefinition,
  UNIT_LINK,
} from '../helpers/ledger-cost-object-fixture.js';

const DAY = '2026-06-01';
const LATER = '2026-07-01';
const NEVER = '2031-01-01';
const WITHOUT = '(left out)';

const boxesOf = (contract: ActContract, chosen: ChosenBehaviors) =>
  heldBehaviors(contract, chosen).boxes.map(({ value, said }) => ({
    value,
    must: said.must === true,
  }));

const pressed =
  (bookedFor: boolean, design: Row) =>
  async (desk: LedgerDesk): Promise<void> => {
    const { books, driver, note } = desk;
    const w = journalDesk(desk, design);
    const contracts = journalByHand(design);
    // Another company, whose books began and are kept in other money: first, so
    // that whoever reads without naming the company finds this one.
    const sister = randomUUID();
    await books.trusted(
      ['SELECT north_star_internal.ledger_provision_company($1)', [sister]],
      [
        "UPDATE platform.ledger_companies SET books_start='2020-01-01', home_currency='EUR' WHERE company_id=$1",
        [sister],
      ],
      ['SELECT north_star_internal.ledger_provision_company($1)', [COMPANY]],
    );
    await books.home('CAD');
    for (const [code, kind] of [
      ['1000', 'cash'],
      ['1200', 'receivable'],
      ['2100', 'accrued_liability'],
      ['6000', 'expense'],
      ['6100', 'expense'],
    ] as const)
      await books.account(kind, code);
    await books.retire('6100');
    const unit = randomUUID();
    if (bookedFor)
      assert.equal(
        await driver.invoke(
          driver.owner(),
          id('operation.custom_unit_create'),
          {
            ...{ recordId: unit, legalEntityId: COMPANY, relations: {} },
            values: { [id('field.custom_unit_name')]: 'Kiln' },
          },
          false,
        ),
        'succeeded',
      );
    const LINES: readonly TypedLine[] = [
      {
        ...{ account: '6000', side: 'debit', amount: '40' },
        ...(bookedFor && { [UNIT_LINK]: unit }),
      },
      { account: '1000', side: 'credit', amount: '40' },
    ];

    /** The bank account is kept in the money of the books only. */
    const OWED = [LINES[0]!, { ...LINES[1]!, account: '2100' }];

    // ------------------------------------------- what the description says
    for (const contract of [
      contracts.journal,
      contracts.line,
      TURN_JOURNAL_BACK,
    ])
      assert.deepEqual(checkAct(contract).faults, [], contract.act);
    assert.deepEqual(
      journalOf(design)!.bookedFor.map(({ relationId }) => relationId),
      bookedFor ? [UNIT_LINK] : [],
    );

    const met = new Set<string>();
    /** The same press twice, as today and by the choices: the same came of it. */
    const both = async (given: TypedJournal, said: string) => {
      const [old, now] = [randomUUID(), randomUUID()];
      const today = await outcomeOf(w.today.post(old, given));
      const blocks = await outcomeOf(w.blocks.post(now, given));
      assert.deepEqual(await w.wrote(now), await w.wrote(old), said);
      assert.equal(
        (await w.wrote(old)).length,
        today === 'went' ? 1 : 0,
        `${said}: ${today}`,
      );
      // A press that is refused half way leaves a draft today; the choices are
      // refused before anything is saved.
      if (today === 'went')
        assert.deepEqual(await w.saved(now), await w.saved(old), said);
      else met.add(today);
      return { old, now, today, blocks };
    };

    // -------------------------------------- every way, with only its boxes
    let ways = 0;
    /** One way: with its boxes alone, then each must left out, then a box that
     * it does not have. What came of it today is what its description says. */
    const everyBox = async (way: ChosenBehaviors, currency: string) => {
      const all: Required<TypedJournal> = {
        ...{
          kind: 'manual',
          currency,
          day: way.money === 'noRate' ? '2026-03-01' : DAY,
        },
        ...{ memo: 'Kiln bricks', reverseOn: LATER },
        lines: way.money === 'own' ? LINES : OWED,
      };
      const shown = boxesOf(contracts.journal, way);
      const given = Object.fromEntries(
        shown.map(({ value }) => [value, all[value as 'memo']]),
      ) as TypedJournal;
      assert.deepEqual(
        await chosenForJournal(w.read, design, COMPANY, given),
        way,
      );
      const check = async (
        what: string,
        one: TypedJournal,
        /** What is missing, or has no place. */
        value: string | null,
      ) => {
        const said = `${JSON.stringify(way)}, ${what}`;
        const { today, blocks } = await both(one, said);
        assert.equal(blocks, today, said);
        assert.equal(
          today === 'went',
          value === null && way.money !== 'none',
          `${said}: ${today}`,
        );
        // The lines are an act of their own; the money of one that is known to
        // nobody is refused by the Post, which no description repeats.
        if (today !== 'ledger.unknownCurrency')
          await assertActPress(
            contracts.journal,
            // Without a currency there is no answer yet.
            one.currency === undefined ? { ...way, money: 'own' } : way,
            one,
            value === null ? null : { value, code: today },
            { typedByHand: () => 'manual' },
          );
        ways += 1;
      };
      const stopped =
        way.books === 'notBegun'
          ? 'firstDayOfTheBooks'
          : way.money === 'noRate'
            ? 'rate'
            : way.money === 'notSetUp'
              ? 'otherCurrencies'
              : null;
      await check('with its boxes', given, stopped);
      if (stopped || way.money === 'none') return;
      for (const { value, must } of shown) {
        const rest = Object.fromEntries(
          Object.entries(given).filter(([box]) => box !== value),
        ) as TypedJournal;
        await check(`without ${value}`, rest, must ? value : null);
      }
      if (!shown.some(({ value }) => value === 'reverseOn'))
        await check(
          'with a box it has not',
          { ...given, reverseOn: LATER },
          'reverseOn',
        );
    };
    const way = (money: string, begun = 'begun'): ChosenBehaviors => ({
      ...{ books: begun, money, bookedFor: bookedFor ? 'each' : 'nothing' },
    });
    await everyBox(way('own', 'notBegun'), 'CAD');
    await books.start('2026-01-01');
    await books.dollars([DAY, '1.35'], ['2026-06-02', '1.36']);
    await everyBox(way('own'), 'CAD');
    await everyBox(way('other'), 'USD');
    await everyBox(way('noRate'), 'USD');
    await everyBox(way('notSetUp'), 'EUR');
    await everyBox(way('none'), 'XYZ');

    // Each box of a line, left out.
    const line = { bookedFor: bookedFor ? 'each' : 'nothing' };
    for (const { value, must } of [
      ...boxesOf(contracts.line, line),
      { value: 'number', must: false },
    ]) {
      const { [value]: left, ...rest } = LINES[0]!;
      const { today, blocks } = await both(
        { currency: 'CAD', day: DAY, lines: [rest, LINES[1]!] },
        `a line without ${value}`,
      );
      assert.equal(blocks, today, `a line without ${value}`);
      await assertActPress(
        contracts.line,
        line,
        rest,
        must ? { value, code: today } : null,
        { theNextPlace: () => '1' },
      );
      assert.ok(left !== undefined || value === 'number');
      ways += 1;
    }

    // ------------------------------------------------------- its opposite
    /** The same journal, posted twice, and turned back in the two ways. */
    const opposite = async (
      given: TypedJournal,
      typed: { readonly day?: string },
      stands: 'yes' | 'no',
      came: string,
      said: string,
    ) => {
      const { old, now, today } = await both(given, said);
      assert.equal(today, 'went', said);
      const { chosen, namedDay } = await chosenForTurnBack(
        w.read,
        COMPANY,
        now,
      );
      assert.deepEqual(chosen, { saysItself: stands }, said);
      const was = await outcomeOf(
        stands === 'yes' && typed.day === undefined
          ? w.today.onItsNamedDay(old)
          : w.today.onADay(old, typed.day),
      );
      const is = await outcomeOf(w.blocks.back(now, typed));
      assert.deepEqual([was, is], [came, came], said);
      assert.deepEqual(await w.wrote(now), await w.wrote(old), said);
      assert.equal((await w.wrote(now)).length, was === 'went' ? 2 : 1, said);
      return { old, now, was, chosen, namedDay };
    };
    const OWN: TypedJournal = { currency: 'CAD', day: DAY, lines: LINES };
    for (const [typed, missing, came] of [
      [{ day: '2026-06-02' }, null, 'went'],
      [{}, 'day', 'SEMANTIC_OPERATION_CONFIRMATION_REQUIRED'],
    ] as const) {
      const { old, now, was, chosen } = await opposite(
        OWN,
        typed,
        'no',
        came,
        `turned back ${JSON.stringify(typed)}`,
      );
      await assertActPress(
        TURN_JOURNAL_BACK,
        chosen,
        typed,
        missing && { value: missing, code: was },
        { thePressedJournal: () => now },
      );
      ways += 1;
      if (missing) continue;
      // It happens once.
      assert.deepEqual(
        [
          await outcomeOf(w.blocks.back(now, typed)),
          await outcomeOf(w.today.onADay(old, typed.day)),
        ],
        ['ledger.reversalPosted', 'ledger.reversalPosted'],
      );
    }
    if (bookedFor)
      for (const [typed, refused, came] of [
        [{}, null, 'went'],
        [{ day: '2026-06-10' }, 'day', 'ledger.reversalNamed'],
      ] as const) {
        const { was, now, chosen, namedDay } = await opposite(
          { ...OWN, reverseOn: '2026-06-20' },
          typed,
          'yes',
          came,
          `it names its day ${JSON.stringify(typed)}`,
        );
        assert.equal(namedDay, '2026-06-20');
        await assertActPress(
          TURN_JOURNAL_BACK,
          chosen,
          typed,
          refused && { value: refused, code: was },
          { thePressedJournal: () => now, theDayItNames: () => namedDay },
        );
        ways += 1;
      }
    note(`${String(ways)} presses of every way, each twice`);

    // --------------------------------------------- drawn from a fixed seed
    await books.close('2026-02-28');
    let seed = bookedFor ? 312 : 313;
    const dice = <T>(some: readonly T[]): T => {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      return some[Math.floor((seed / 2 ** 32) * some.length)]!;
    };
    /** One in nine is another one than the first. */
    const mostly = <T>(usual: T, ...others: readonly T[]): T =>
      dice([0, 0, 0, 0, 0, 0, 0, 0, 1]) ? dice(others) : usual;
    const names = new Map<string, number>();
    let [went, back, many] = [0, 0, 0];
    for (let n = 0; n < 80; n++) {
      const amount = mostly('40', '0', '1.005', '12.34', WITHOUT);
      const typed = {
        kind: mostly('manual', 'opening'),
        currency: mostly('CAD', 'USD', 'EUR', 'XYZ', WITHOUT),
        day: mostly(
          DAY,
          '2026-02-10',
          '2025-12-31',
          '2026-06-20',
          NEVER,
          WITHOUT,
        ),
        memo: dice(['Kiln bricks', WITHOUT]),
        reverseOn: mostly(WITHOUT, LATER, DAY, '2026-05-01'),
        account: mostly('6000', '9999', '6100', '1200', WITHOUT),
        side: mostly('debit', 'credit', WITHOUT),
        other: mostly(amount === WITHOUT ? '40' : amount, '39'),
        lines: mostly(2, 1, 0, 3),
      };
      const given = Object.fromEntries(
        (['kind', 'currency', 'day', 'memo', 'reverseOn'] as const).flatMap(
          (box) => (typed[box] === WITHOUT ? [] : [[box, typed[box]]]),
        ),
      ) as TypedJournal;
      const first = Object.fromEntries(
        Object.entries({
          ...LINES[0]!,
          ...{ account: typed.account, side: typed.side, amount },
          ...(bookedFor && { [UNIT_LINK]: dice([unit, WITHOUT]) }),
        }).filter(([, one]) => one !== WITHOUT),
      );
      const lines = [
        first,
        { ...LINES[1]!, amount: typed.other },
        // A line of nothing, which the Post takes from nobody.
        { ...LINES[1]!, amount: '0' },
      ].slice(0, typed.lines);
      const said = JSON.stringify(typed);
      const one = await both({ ...given, lines }, said);
      if (one.today === 'went') {
        went += 1;
        const day = mostly(
          '2026-06-21',
          '2026-06-25',
          '2026-02-10',
          NEVER,
          '2026-05-31',
        );
        const { was } = {
          was: await outcomeOf(w.today.onADay(one.old, day)),
        };
        assert.equal(
          await outcomeOf(w.blocks.back(one.now, { day })),
          was,
          `${said}, back on ${day}`,
        );
        assert.deepEqual(await w.wrote(one.now), await w.wrote(one.old), said);
        if (was === 'went') back += 1;
        else met.add(was);
      }
      if (one.today === one.blocks) continue;
      // Only where more than one thing is wrong may another one be named first.
      many += 1;
      const key = `${one.today} -> ${one.blocks}`;
      names.set(key, (names.get(key) ?? 0) + 1);
      assert.ok(
        one.today !== 'went' && one.blocks !== 'went',
        `${said}: ${key}`,
      );
      const wrong = [
        typed.kind !== 'manual',
        !['CAD', 'USD'].includes(typed.currency),
        typed.currency === 'USD' && typed.day !== DAY,
        typed.day !== DAY && typed.day !== '2026-06-20',
        typed.reverseOn !== WITHOUT,
        // No box for it, and no day after the journal either.
        !bookedFor && [DAY, '2026-05-01'].includes(typed.reverseOn),
        typed.account !== '6000',
        typed.side !== 'debit',
        !['40', '12.34'].includes(amount),
        typed.other !== amount,
        typed.lines !== 2,
      ].filter(Boolean).length;
      assert.ok(
        wrong > 1,
        `one thing is wrong, and two names: ${said}: ${key}`,
      );
    }
    note(
      `80 journals: ${String(went)} posted, ${String(back)} turned back, ${String(many)} refused by another name: ${JSON.stringify([...names])}`,
    );
    // None of them is new: each is asked for above, or stated in the statement of
    // the books, which also names what nobody had pressed.
    const { acts, open } = together(design);
    const { operationId } = journalOf(design)!;
    const stated = JSON.stringify([
      ...[contracts.journal, contracts.line, TURN_JOURNAL_BACK],
      ...[acts.get(operationId), acts.get(`turnBack ${operationId}`), open],
    ]);
    assert.deepEqual(
      [...met].filter((code) => !stated.includes(code)),
      // What a line may say it is for is an engine of its own.
      bookedFor ? ['ledger.costObjectRole'] : [],
    );
    note(`refusals met: ${[...met].sort().join(', ')}`);
    assert.ok(
      went >= 12 && back >= 8 && met.size >= 9,
      `${String(went)}, ${String(back)}, ${[...met].join()}`,
    );
  };

const withJobs = () => manualRepairDefinition().authored as unknown as Row;
atTheLedger(
  'A journal by hand, by choices',
  hireBase,
  pressed(false, hireBase()),
);
atTheLedger(
  'A journal whose lines say what they are for, by choices',
  withJobs,
  pressed(true, withJobs()),
);
