// postgres-suite: postgres-916 (estimate 110 s)
/**
 * PICK-2: an account added or changed, and a month or a year closed and opened
 * again, as choices, against the pages of today: the boxes that each page has in
 * every way, each of them left out, and acts drawn from a fixed seed, with the same
 * rows and the same refusals. Made-up accounts and papers.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  assertActPress,
  checkAct,
  heldBehaviors,
  type ChosenBehaviors,
} from '../../packages/canonical-model/src/act-behavior.js';
import {
  booksAct,
  BOOKS_ACT_KINDS,
  chosenForBooksAct,
  type BooksActKind,
} from '../../packages/postgres-provider/src/books-act-behavior.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  withBooksActDesk,
  type BooksActDesk,
  type Typed,
} from '../helpers/books-act-world.js';
import { hireBase, type Row } from '../helpers/company-rule-fixture.js';
import { papersDesign, wickPapers } from '../helpers/config-papers.js';
import { papersOf } from '../helpers/config-papers-world.js';
import {
  outcomeOf,
  seeded,
  sisterFirst,
  withLedger,
  type BehaviorLedger,
} from '../helpers/ledger-behavior-world.js';

/** What its page says in a sentence alone, without the name of it: that the books
 * moved on since it was read. The operation itself says which. */
const MOVED_ON = ['ledger.priorChanged', 'ledger.closePriorChanged'];
const sameOf = (blocks: string, today: string, said: string) =>
  today === 'refused'
    ? assert.ok(MOVED_ON.includes(blocks), `${said}: ${blocks}`)
    : assert.equal(blocks, today, said);

/** An act that fails for a reason that nobody named is told so on both sides. */
const FAILS = 'SEMANTIC_OPERATION_EXECUTION_FAILED';
const endOf = (work: Promise<unknown>): Promise<string> =>
  outcomeOf(work).catch((error: unknown) => {
    if ((error as { code?: unknown }).code === FAILS) return FAILS;
    throw error;
  });

/** The name of a box in the description, which is that of its act and its own. */
const own = (value: string) => value.split(' ').at(-1)!;

test('each of these acts is one that nobody is stopped in', () => {
  const design = hireBase();
  for (const kind of BOOKS_ACT_KINDS)
    assert.deepEqual(checkAct(booksAct(design, kind)).faults, [], kind);
});

/** The boxes of the page are those of the description, for what is typed so far;
 * and what came of a press today is what the description says of it. */
const described = (w: BooksActDesk, design: Row) => ({
  async boxes(kind: BooksActKind, typed: Typed, way: ChosenBehaviors) {
    const { chosen } = await chosenForBooksAct(w.doors, kind, COMPANY, typed);
    assert.deepEqual(chosen, way, kind);
    const shown = heldBehaviors(booksAct(design, kind), chosen).boxes.map(
      ({ value }) => own(value),
    );
    // Before the books begin a page of closing cannot look at them: it also has
    // the boxes that it fills in by itself later, and refuses whatever is typed.
    const blind = way.books === 'notBegun' && kind !== 'putAccount';
    assert.deepEqual(
      [
        ...shown,
        ...(blind ? ['expectedPrior'] : []),
        ...(blind && kind !== 'reopenBooks' ? ['acknowledged'] : []),
      ].toSorted(),
      (await w.boxes(kind, typed)).toSorted(),
      `other boxes than its page: ${kind} ${JSON.stringify(way)}`,
    );
    return shown;
  },
  async says(
    kind: BooksActKind,
    way: ChosenBehaviors,
    typed: Typed,
    came: string,
    missing: string | null,
  ) {
    const contract = booksAct(design, kind);
    const act = contract.always[0]!.shows![0]!.value.split(' ')[0]!;
    const { known } = await chosenForBooksAct(w.doors, kind, COMPANY, typed);
    await assertActPress(
      contract,
      way,
      Object.fromEntries(
        Object.entries(typed).map(([id, one]) => [`${act} ${id}`, one]),
      ),
      missing === null
        ? null
        : {
            value: missing in contract.values ? missing : `${act} ${missing}`,
            code: came,
          },
      Object.fromEntries(
        [...Object.keys(known), 'period', 'year', 'closedThroughNow'].map(
          (name) => [name, () => known[name] ?? (name in known ? null : name)],
        ),
      ),
    );
  },
});

test(
  'an account is added and changed by choices as on its page',
  { timeout: 500_000 },
  (t) => {
    const design = hireBase();
    return withLedger(
      'books-account',
      design,
      async (ledger: BehaviorLedger) => {
        const { books } = ledger;
        await sisterFirst(books, randomUUID());
        await withBooksActDesk(ledger, design, async (w) => {
          const d = described(w, design);
          let codes = 9000;
          let ways = 0;
          /** Two accounts that stand alike, or two numbers that nobody has. */
          const pair = async (
            stands: string,
            label = 'Kiln bricks',
          ): Promise<readonly [string, string]> => {
            const two = [String((codes += 1)), String((codes += 1))] as const;
            if (stands !== 'new')
              for (const code of two)
                await books.trusted([
                  `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
               VALUES (:scope,$1,gen_random_uuid(),$2,'northstar.ledger:role.expense',$3,$4)`,
                  [COMPANY, code, stands === 'inUse', label],
                ]);
            return two;
          };
          /** The same on both: today on the one, by the choices on the other. */
          const both = async (
            stands: string,
            typed: Typed,
            said: string,
            label?: string,
          ) => {
            const [old, now] = await pair(stands, label);
            const at = (code: string) =>
              typed.code === undefined ? typed : { ...typed, code };
            const today = await outcomeOf(w.page('putAccount', at(old)));
            const blocks = await outcomeOf(w.choices('putAccount', at(now)));
            sameOf(blocks, today, said);
            assert.deepEqual(await w.account(now), await w.account(old), said);
            return { today, now };
          };
          const GIVEN: Typed = {
            ...{ code: 'here', kind: 'expense', label: 'Kiln sand' },
            active: 'yes',
          };
          const press = async (
            begun: string,
            stands: string,
            active: string,
          ) => {
            const way = { books: begun, there: stands };
            const [code] = await pair(stands);
            const shown = await d.boxes('putAccount', { code }, way);
            const typed = Object.fromEntries(
              shown.map((box) => [
                box,
                box === 'active' ? active : GIVEN[box]!,
              ]),
            );
            const said = JSON.stringify({ ...way, active });
            const stopped =
              begun === 'notBegun' && !(stands === 'inUse' && active === 'no');
            const { today } = await both(stands, typed, said);
            assert.equal(today === 'went', !stopped, `${said}: ${today}`);
            await d.says(
              'putAccount',
              way,
              { ...typed, code },
              today,
              stopped ? 'firstDayOfTheBooks' : null,
            );
            ways += 1;
            if (stopped) return;
            for (const box of shown) {
              const rest = Object.fromEntries(
                Object.entries(typed).filter(([one]) => one !== box),
              );
              const { today: came } = await both(
                stands,
                rest,
                `${said}, no ${box}`,
              );
              // Without its number there is no account yet, and its kind is asked.
              if (box !== 'code')
                await d.says('putAccount', way, { ...rest, code }, came, box);
              else assert.equal(came, 'ledger.invalidOperation');
              ways += 1;
            }
          };
          for (const begun of ['notBegun', 'begun']) {
            if (begun === 'begun') await books.start('2026-01-01');
            for (const stands of ['new', 'inUse', 'off'])
              for (const active of ['yes', 'no'])
                await press(begun, stands, active);
          }

          // What has no box and is sent all the same is sent on, and judged.
          const sent: [string, Typed, string, string?][] = [
            ['another kind', { kind: 'cash' }, 'ledger.accountKindFixed'],
            ['its own kind', { kind: 'expense' }, 'went'],
            ['another name before', { expectedLabel: 'Lamp oil' }, 'refused'],
            ['not in use before', { expectedActive: 'no' }, 'refused'],
            // Its page reads the name without the blanks around it, and is told
            // that somebody changed it: nobody can change such an account there.
            ['a blank after its name', {}, 'refused', 'Kiln bricks '],
            // A name that the act does not ask for is looked at by nobody.
            ['a name of something else', { taxId: 'x', note: 'x' }, 'went'],
          ];
          for (const [said, more, is, label] of sent) {
            const typed = { code: 'here', label: 'Kiln sand', active: 'yes' };
            const { today } = await both(
              ...(['inUse', { ...typed, ...more }, said, label] as const),
            );
            assert.equal(today, is, said);
            ways += 1;
          }
          // Somebody else is quicker than the yes: what was read is no longer so.
          for (const [stands, change] of [
            ['inUse', `UPDATE platform.ledger_accounts SET label = 'Lamp oil'`],
            ['inUse', 'UPDATE platform.ledger_accounts SET active = false'],
          ] as const) {
            const [old, now] = await pair(stands);
            const other = (code: string) => () =>
              books.trusted(
                ['SET LOCAL session_replication_role = replica', []],
                [
                  `${change} WHERE company_id = $1 AND account_code = $2`,
                  [COMPANY, code],
                ],
              );
            const typed = { label: 'Kiln sand', active: 'yes' };
            const today = await outcomeOf(
              w.page('putAccount', { ...typed, code: old }, other(old)),
            );
            assert.equal(today, 'refused', change);
            sameOf(
              await outcomeOf(
                w.choices('putAccount', { ...typed, code: now }, other(now)),
              ),
              today,
              change,
            );
            assert.deepEqual(await w.account(now), await w.account(old));
            ways += 1;
          }
          const { dice, mostly } = seeded(41);
          const came = new Map<string, number>();
          for (let n = 0; n < 50; n++) {
            const stands = dice(['new', 'inUse', 'off']);
            const typed = Object.fromEntries(
              Object.entries({
                code: 'here',
                // A kind that its page does not ask for is sent on, and judged.
                kind:
                  stands === 'new'
                    ? dice(['expense', 'expense', 'cash', 'lamp', ''])
                    : mostly('', 'expense', 'cash'),
                expectedLabel: mostly('', 'Lamp oil'),
                label: mostly(
                  'Kiln sand',
                  'Kiln bricks',
                  '',
                  ' ',
                  'K'.repeat(201),
                ),
                active: dice(['yes', 'yes', 'no', '']),
              }).filter(([, one]) => one !== ''),
            );
            const { today } = await both(stands, typed, JSON.stringify(typed));
            came.set(today, (came.get(today) ?? 0) + 1);
          }
          t.diagnostic(
            `${String(ways)} presses of every way, each twice; 50 accounts: ${JSON.stringify([...came])}`,
          );
          assert.ok(came.get('went')! >= 15 && came.size >= 3);
        });
      },
    );
  },
);

test(
  'a month and a year are closed and opened by choices as on their pages',
  { timeout: 500_000 },
  (t) => {
    const design = papersDesign(wickPapers());
    return withLedger('books-close', design, async (ledger: BehaviorLedger) => {
      const { books, driver, at } = ledger;
      const NO_LEDGER: [BooksActKind, ChosenBehaviors, Typed, string] = [
        'reopenBooks',
        { books: 'notBegun', closed: 'noBooks' },
        { date: '2026-01-31', reason: 'A bill came late' },
        'closedMonth',
      ];
      await withBooksActDesk(ledger, design, async (w) => {
        const d = described(w, design);
        let ways = 0;
        /** The same twice from the same books: today, undone, and by the choices. */
        const both = async (kind: BooksActKind, typed: Typed, said: string) => {
          const before = await w.closings();
          const [one] = before as unknown as {
            books: { closed_through: string | null };
            events: Row[] | null;
          }[];
          const today = await endOf(w.page(kind, typed));
          const after = await w.closings();
          if (today !== 'went') assert.deepEqual(after, before, said);
          const back = () =>
            w.unclose(
              one?.books.closed_through ?? null,
              one?.events?.length ?? 0,
            );
          if (today === 'went') await back();
          assert.deepEqual(await w.closings(), before, said);
          const blocks = await endOf(w.choices(kind, typed));
          assert.deepEqual(await w.closings(), after, said);
          return { today, blocks, back };
        };
        const press = async (
          kind: BooksActKind,
          way: ChosenBehaviors,
          all: Typed,
          stopped: string | null = null,
        ) => {
          const said = `${kind} ${JSON.stringify(way)}`;
          const first: Typed = all.date === undefined ? {} : { date: all.date };
          const shown = await d.boxes(kind, first, way);
          const typed = Object.fromEntries(
            shown.map((box) => [box, all[box]!]),
          );
          // What is left out first, so that nothing is closed by then.
          for (const box of stopped ? [] : shown) {
            const rest = Object.fromEntries(
              Object.entries(typed).filter(([one]) => one !== box),
            );
            const { today, blocks } = await both(
              kind,
              rest,
              `${said}, no ${box}`,
            );
            // The page refuses it too, by a name of its own: it sends nothing at
            // all for a box that is empty, looks at the month that it proposes
            // where there is no day, and asks again for a yes to papers that wait.
            assert.notEqual(today, 'went', `${said}, no ${box}`);
            const { known } = await chosenForBooksAct(
              w.doors,
              kind,
              COMPANY,
              {},
            );
            assert.equal(
              await outcomeOf(
                w.doors.press(kind, {
                  ...{ ...rest, [box]: '' },
                  expectedPrior: known.closedThroughNow ?? '',
                  ...(kind === 'reopenBooks'
                    ? {}
                    : { span: kind === 'closeYear' ? 'year' : 'period' }),
                }),
              ),
              blocks,
              `${said}, no ${box}`,
            );
            if (box !== 'date') await d.says(kind, way, rest, blocks, box);
            ways += 1;
          }
          if (!stopped && way.papers === 'all') {
            const more = { ...typed, acknowledged: 'yes' };
            const { today, blocks } = await both(kind, more, `${said}, a yes`);
            assert.equal(blocks, today, said);
            await d.says(kind, way, more, blocks, 'acknowledged');
            ways += 1;
          }
          const { today, blocks } = await both(kind, typed, said);
          assert.equal(blocks, today, said);
          assert.equal(today === 'went', stopped === null, `${said}: ${today}`);
          await d.says(...([kind, way, typed, today] as const), stopped);
          ways += 1;
        };

        // The ledger does not know the company at all yet.
        await press(...NO_LEDGER);
        await sisterFirst(books, randomUUID());
        await books.home('CAD');

        const JANUARY = { date: '2026-01-31', acknowledged: 'yes' };
        const REASON = { reason: 'A bill came late' };
        for (const kind of ['closeBooks', 'closeYear'] as const)
          await press(
            kind,
            { books: 'notBegun', papers: 'all' },
            JANUARY,
            'firstDayOfTheBooks',
          );
        await press(
          'reopenBooks',
          { books: 'notBegun', closed: 'none' },
          { ...JANUARY, ...REASON },
          'closedMonth',
        );
        // A paper that was issued before the books began is in none of them.
        const papers = papersOf(at, driver);
        const paper = await papers.paper('wick_bills', {
          values: { document_date: '2026-02-10' },
          amounts: ['5'],
        });
        assert.equal(
          await papers.press('wick_bills', 'issue', paper),
          'succeeded',
        );
        const begun = (first: string | null) =>
          books.trusted(
            ['SET LOCAL session_replication_role = replica', []],
            [
              'UPDATE platform.ledger_companies SET books_start = $2 WHERE company_id = $1',
              [COMPANY, first],
            ],
          );
        // By choices the books that have not begun are said first, whatever else is
        // wrong, and also where they begin between the reading and the yes.
        const JUNE = { date: '2024-06-30' };
        for (const [kind, typed, meanwhile, is] of [
          ['closeBooks', { date: '2024-02-31' }, null, FAILS],
          ['closeBooks', { date: 'soon' }, null, 'ledger.invalidEntry'],
          ['closeBooks', JUNE, () => begun('2024-01-01'), 'went'],
        ] as const) {
          const said = `${kind} ${JSON.stringify(typed)}, not begun`;
          const ends: string[] = [];
          for (const press of [w.page, w.choices]) {
            ends.push(await endOf(press(kind, typed, meanwhile ?? undefined)));
            await begun(null);
            await w.unclose(null, 0);
          }
          assert.deepEqual(ends, [is, 'ledger.booksNotStarted'], said);
          ways += 1;
        }
        await books.start('2024-01-01');

        await press(
          'reopenBooks',
          { books: 'begun', closed: 'none' },
          { date: '2024-01-31', ...REASON },
          'closedMonth',
        );
        await press(
          'closeYear',
          { books: 'begun', papers: 'all' },
          { date: '2024-12-31' },
        );
        await press('closeBooks', { books: 'begun', papers: 'all' }, JANUARY);
        const FEBRUARY = { date: '2026-02-28', acknowledged: 'yes' };
        // The act says itself whether it closes a month or a year.
        for (const [kind, typed, is] of [
          ['closeBooks', { ...FEBRUARY, span: 'year', note: 'x' }, 'went'],
          [
            'closeYear',
            { ...FEBRUARY, date: '2026-06-30', span: 'period' },
            'ledger.closeNotYearEnd',
          ],
          // A day that there is not.
          ['closeBooks', { date: '2026-02-31' }, FAILS],
          ['closeBooks', { date: '0000-01-31' }, FAILS],
          // No paper waits, and a yes of blanks is sent.
          [
            'closeBooks',
            { date: '2026-01-31', acknowledged: ' ' },
            'ledger.invalidOperation',
          ],
        ] as const) {
          const said = `${kind} ${JSON.stringify(typed)}`;
          const { today, blocks, back } = await both(kind, typed, said);
          assert.deepEqual([today, blocks], [is, is], said);
          await back();
          ways += 1;
        }
        // Between the reading and the yes another paper comes to wait, or somebody
        // opens a month: nothing is closed or opened that nobody read.
        const another = async () => {
          // A paper waits that was issued while the books had not begun.
          await begun(null);
          const one = await papers.paper('wick_bills', {
            values: { document_date: '2026-02-11' },
            amounts: ['7'],
          });
          assert.equal(
            await papers.press('wick_bills', 'issue', one),
            'succeeded',
          );
          await begun('2024-01-01');
        };
        const opened = () => w.unclose('2025-12-31', 1000);
        for (const [kind, typed, meanwhile] of [
          ['closeBooks', FEBRUARY, another],
          ['closeBooks', FEBRUARY, opened],
          ['reopenBooks', { date: '2025-06-30', ...REASON }, opened],
        ] as const) {
          const said = `${kind}, and then ${meanwhile.name}`;
          const before = await w.closings();
          const today = await outcomeOf(w.page(kind, typed, meanwhile));
          await w.unclose('2026-01-31', 1000);
          assert.deepEqual(await w.closings(), before, said);
          const blocks = await outcomeOf(w.choices(kind, typed, meanwhile));
          await w.unclose('2026-01-31', 1000);
          assert.deepEqual(await w.closings(), before, said);
          assert.notEqual(today, 'went', said);
          sameOf(blocks, today, said);
          t.diagnostic(`${said}: ${today}, ${blocks}`);
          ways += 1;
        }
        await press(
          'closeBooks',
          { books: 'begun', papers: 'missing' },
          FEBRUARY,
        );
        await press(
          'reopenBooks',
          { books: 'begun', closed: 'some' },
          { date: '2024-06-30', ...REASON },
        );
        await press(
          'closeYear',
          { books: 'begun', papers: 'missing' },
          { ...JANUARY, date: '2026-12-31' },
        );

        // What nobody is asked for and is sent all the same: another day up to
        // which the books would be closed.
        for (const [kind, typed, is] of [
          ['closeBooks', { date: '2025-01-31' }, 'refused'],
          ['closeYear', { date: '2025-12-31' }, 'refused'],
          ['reopenBooks', { date: '2024-06-30', ...REASON }, 'refused'],
        ] as const) {
          const said = `${kind}, closed up to another day`;
          const all = { ...typed, expectedPrior: '2020-01-31' };
          const { today, blocks } = await both(kind, all, said);
          assert.equal(today, is, said);
          sameOf(blocks, today, said);
          ways += 1;
        }

        const { dice, mostly } = seeded(97);
        const came = new Map<string, number>();
        for (let n = 0; n < 90; n++) {
          const kind = dice([
            ...['closeBooks', 'closeBooks', 'reopenBooks', 'reopenBooks'],
            'closeYear',
          ] as const);
          const date =
            kind === 'closeYear'
              ? mostly(dice(['2024-12-31', '2025-12-31']), '2025-06-30', '')
              : mostly(
                  dice([
                    ...['2024-03-31', '2024-11-30', '2025-07-31'],
                    ...['2025-10-31', '2026-01-31', '2026-03-31'],
                  ]),
                  ...['2031-01-31', '2023-12-15', '2024-02-10', ''],
                );
          const typed = Object.fromEntries(
            Object.entries({
              date,
              expectedPrior: mostly('', '2020-01-31'),
              ...(kind === 'reopenBooks'
                ? { reason: mostly('A bill came late', '', ' ') }
                : {
                    // The paper that waits is of February 2026.
                    acknowledged:
                      date > '2026-02'
                        ? mostly('yes', '', 'no')
                        : mostly('', 'yes'),
                  }),
            }).filter(([, one]) => one !== ''),
          );
          const { today, blocks } = await both(
            ...([kind, typed] as const),
            `${kind} ${JSON.stringify(typed)}`,
          );
          // Without a day its page looks at the month that it proposes, and for
          // papers that wait it asks again: the choices refuse the close.
          if (typed.date === undefined || today === 'asks acknowledged')
            assert.ok(today !== 'went' && blocks.startsWith('ledger.'), blocks);
          else sameOf(blocks, today, `${kind} ${JSON.stringify(typed)}`);
          came.set(today, (came.get(today) ?? 0) + 1);
        }
        t.diagnostic(
          `${String(ways)} presses of every way, each twice; 90 drawn: ${JSON.stringify([...came])}`,
        );
        assert.ok(came.get('went')! >= 15 && came.size >= 4);
      });
    });
  },
);
