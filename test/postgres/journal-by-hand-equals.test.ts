// postgres-suite: postgres-785 (estimate 130 s)
/**
 * PICK-2: a journal by hand and its opposite, as choices, against what they are
 * today: every way of them pressed with the boxes it shows and no other, then each
 * must left out; and journals drawn from a fixed seed, with the same rows in the
 * books and the same refusals. Made-up accounts; two designs, one of which books
 * its lines for a made-up record.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { type TestContext } from 'node:test';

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
  journalDesk,
  type TypedJournal,
  type TypedLine,
} from '../helpers/journal-behavior-world.js';
import {
  outcomeOf,
  seeded,
  sisterFirst,
  withLedger,
} from '../helpers/ledger-behavior-world.js';
import {
  manualRepairDefinition,
  UNIT_LINK,
} from '../helpers/ledger-cost-object-fixture.js';

const DAY = '2026-06-01';
const LATER = '2026-07-01';
const NEVER = '2031-01-01';
const WITHOUT = '(left out)';
const CAD = { currency: 'CAD' };
const NO_DAY = 'MODULE_FIELD_VALUE_INVALID';
const NOT_AFTER = 'ledger.reverseOnNotAfter';

const boxesOf = (contract: ActContract, chosen: ChosenBehaviors) =>
  heldBehaviors(contract, chosen).boxes.map(({ value, said }) => ({
    value,
    must: said.must === true,
  }));

/** What the released page of a journal asks, in our names for it. */
const pageOf = (design: Row) => {
  interface Asked {
    readonly fieldId?: string;
    readonly relationId?: string;
  }
  const { documentEditor: page } = (
    design.surfaces as {
      documentEditor?: {
        readonly headerFields: readonly Asked[];
        readonly lineFields: readonly Asked[];
        readonly lineRelations?: readonly Asked[];
      };
    }[]
  ).find(({ documentEditor }) =>
    documentEditor?.headerFields.some(
      ({ fieldId }) => fieldId === id('field.bookkeeping_draft_kind'),
    ),
  )!;
  const called = (all: readonly Asked[]) =>
    all.map(({ fieldId = '', relationId }) => {
      const name = fieldId.replace(/^.*bookkeeping_draft_(?:line_)?/u, '');
      return (
        relationId ?? { date: 'day', account_code: 'account' }[name] ?? name
      );
    });
  return {
    journal: called(page!.headerFields),
    line: called([...page!.lineFields, ...(page!.lineRelations ?? [])]),
  };
};

const pressed = (t: TestContext, design: Row, bookedFor: boolean) =>
  withLedger(
    `journal-${bookedFor ? 'for' : 'plain'}`,
    design,
    async (ledger) => {
      const { books, driver } = ledger;
      const note = (words: string) => t.diagnostic(words);
      const w = journalDesk(ledger, design);
      const contracts = journalByHand(design);
      await sisterFirst(books, randomUUID());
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

      // The boxes are those of its page, and one more that no page asks for: the
      // day of its opposite, which another way in may say where lines say theirs.
      const page = pageOf(design);
      const every = { ...{ books: 'begun', money: 'own', back: 'after' } };
      const inBoxes = (contract: ActContract, chosen: ChosenBehaviors) =>
        boxesOf(contract, chosen).map(({ value }) => value);
      const mark = { bookedFor: bookedFor ? 'each' : 'nothing' };
      assert.deepEqual(inBoxes(contracts.journal, { ...every, ...mark }), [
        ...page.journal,
        'lines',
        ...(bookedFor ? ['reverseOn'] : []),
      ]);
      assert.deepEqual(inBoxes(contracts.line, mark), page.line);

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
        ...{ books: begun, money, back: 'after' },
        bookedFor: bookedFor ? 'each' : 'nothing',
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

      // What only the day, the rate or the account of a line decides.
      const USD: TypedJournal = { currency: 'USD', day: DAY, lines: OWED };
      for (const [said, one, came] of [
        ['a day that there is not', { ...USD, day: '2026-02-31' }, NO_DAY],
        ['one in our own money', { ...USD, ...CAD, day: '2026-02-31' }, NO_DAY],
        ['a rate that is old', { ...USD, day: '2026-12-01' }, null],
        ['dollars on the bank account', { ...USD, lines: LINES }, null],
        [
          'its opposite on its own day',
          { ...USD, ...CAD, reverseOn: DAY },
          NOT_AFTER,
        ],
        ['a year that there was not', { ...USD, day: '0000-06-01' }, null],
        [
          'its opposite on no day',
          { ...USD, ...CAD, reverseOn: '2026-02-31' },
          NO_DAY,
        ],
        [
          'its opposite before',
          { ...USD, ...CAD, reverseOn: '2026-05-01' },
          NOT_AFTER,
        ],
      ] as const) {
        const { today, blocks } = await both(one, said);
        assert.equal(blocks, today, said);
        if (came) assert.equal(today, came, said);
        note(`${said}: ${today}`);
        ways += 1;
      }
      // What is sent for a box is taken as it is sent, also a number of a line and
      // blanks: the record writer judges them.
      const named: string[] = [];
      const sent = async (one: TypedJournal, said: string) => {
        const { today, blocks } = await both(one, said);
        if (today !== blocks) named.push(`${said}: ${today} -> ${blocks}`);
        ways += 1;
      };
      for (const blank of ['', ' ']) {
        for (const box of ['kind', 'currency', 'day', 'memo', 'reverseOn'])
          await sent({ ...USD, ...CAD, [box]: blank }, `${box} “${blank}”`);
        for (const box of ['number', 'account', 'side', 'amount', UNIT_LINK])
          await sent(
            {
              ...USD,
              ...CAD,
              lines: [{ ...LINES[0]!, [box]: blank }, LINES[1]!],
            },
            `${box} of a line “${blank}”`,
          );
      }
      await sent(
        { ...USD, ...CAD, lines: [{ ...LINES[0]!, number: '5' }, LINES[1]!] },
        'a line that says its number',
      );
      await sent(
        { ...USD, ...CAD, reverseOn: '0000-06-20' },
        'its opposite in the year 0000',
      );
      // A blank that is sent for what has to be there is no value today, and a
      // value that is missing by the choices. Both refuse.
      const EMPTY = 'MODULE_REQUIRED_FIELD_MISSING';
      assert.deepEqual(
        named,
        ['', ' ']
          .flatMap((blank) => [
            `day “${blank}”: ${NO_DAY} -> ${EMPTY}`,
            `side of a line “${blank}”: MODULE_ENUM_VALUE_INVALID -> ${EMPTY}`,
            `amount of a line “${blank}”: ${NO_DAY} -> ${EMPTY}`,
          ])
          .concat(
            bookedFor
              ? []
              : `its opposite in the year 0000: MODULE_PROVIDER_FAILURE -> ${NO_DAY}`,
          ),
      );
      const journals = ways;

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
          design,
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
      // In another money: at the rate that it was booked at, whatever the day.
      await opposite(USD, { day: '2026-06-02' }, 'no', 'went', 'dollars back');
      ways += 1;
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
      // Blanks are a day that somebody sent, and the journal names its own.
      if (bookedFor)
        for (const day of ['', ' ']) {
          await opposite(
            { ...OWN, reverseOn: '2026-06-20' },
            { day },
            'yes',
            'SEMANTIC_OPERATION_CONFIRMATION_REQUIRED',
            `it names its day, and “${day}”`,
          );
          ways += 1;
        }
      // The ID is not the journal: a type no longer offered by this design can
      // have the very same record ID in the same company. The fixture gives a
      // real, scheduled entry the identity of that older type. The live
      // ordinary journal must be turned back without borrowing that day.
      if (bookedFor) {
        const current = randomUUID();
        const former = randomUUID();
        const formerType = id('entity.custom_previous_journal');
        const { sourceTypeId } = journalOf(design)!;
        assert.equal(await outcomeOf(w.today.post(current, OWN)), 'went');
        assert.equal(
          await outcomeOf(
            w.today.post(former, { ...OWN, reverseOn: '2026-06-20' }),
          ),
          'went',
        );
        const moved = await books.trusted(
          ['SET LOCAL session_replication_role = replica', []],
          [
            `UPDATE platform.ledger_entries SET source_type_id = $1, record_id = $2
              WHERE (tenant_id, environment_id, company_id, source_type_id, record_id, entry_kind) =
                    (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
                     $3, $4, $5, 'manual') RETURNING entry_id`,
            [formerType, current, COMPANY, sourceTypeId, former],
          ],
        );
        assert.equal(moved.length, 1, 'the other journal type fixture');
        assert.deepEqual(
          await chosenForTurnBack(w.read, design, COMPANY, current),
          { chosen: { saysItself: 'no' }, namedDay: null },
          'the other journal type does not name this journal’s day',
        );
        assert.equal(
          await outcomeOf(w.blocks.back(current, { day: '2026-06-02' })),
          'went',
          'the other journal type does not prevent this journal being turned back',
        );
        const observed = await books.trusted([
          `SELECT x.source_type_id AS type, r.state
               FROM platform.ledger_scheduled_reversals r JOIN platform.ledger_entries x
                 ON (x.tenant_id, x.environment_id, x.company_id, x.entry_id) =
                    (r.tenant_id, r.environment_id, r.company_id, r.original_entry_id)
              WHERE (x.tenant_id, x.environment_id, x.company_id, x.record_id, x.entry_kind) =
                    (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
                     $1, $2, 'manual')`,
          [COMPANY, current],
        ]);
        assert.equal(observed.length, 2, 'the two typed journal reversals');
        const states = new Map(
          observed.map(({ type, state }) => [type, state]),
        );
        assert.equal(states.get(sourceTypeId), 'posted');
        assert.ok(
          states.has(formerType) && states.get(formerType) !== 'posted',
        );
        note('the other journal type keeps its own scheduled day');
      }
      note(
        `${String(journals)} ways of a journal and ${String(ways - journals)} of its opposite, each twice`,
      );

      // --------------------------------------------- drawn from a fixed seed
      await books.close('2026-02-28');
      const { dice, mostly } = seeded(bookedFor ? 312 : 313);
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
          assert.deepEqual(
            await w.wrote(one.now),
            await w.wrote(one.old),
            said,
          );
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
        // What is no value of its kind is the record writer's to refuse, and what a
        // line may say it is for is an engine of its own.
        [
          ...(stated.includes(NO_DAY) ? [] : [NO_DAY]),
          'MODULE_PROVIDER_FAILURE',
          'MODULE_ENUM_VALUE_INVALID',
          'MODULE_INPUT_MALFORMED',
          ...(bookedFor ? ['ledger.costObjectRole'] : []),
        ],
      );
      note(`refusals met: ${[...met].sort().join(', ')}`);
      assert.ok(
        went >= 12 && back >= 8 && met.size >= 9,
        `${String(went)}, ${String(back)}, ${[...met].join()}`,
      );
    },
  );

test('a journal by hand, by choices', { timeout: 500_000 }, (t) =>
  pressed(t, hireBase(), false),
);
test(
  'a journal whose lines say what they are for, by choices',
  { timeout: 500_000 },
  (t) => pressed(t, manualRepairDefinition().authored as unknown as Row, true),
);
test('a design with two kinds of journal is not described', () => {
  const design = hireBase();
  const operations = design.operations as Row[];
  const { operationId } = journalOf(design)!;
  const post = operations.find((one) => one.operationId === operationId)!;
  assert.equal(
    journalOf({
      ...design,
      operations: [
        ...operations,
        { ...post, operationId: id('operation.custom_second_post') },
      ],
    }),
    null,
    'not described',
  );
});
