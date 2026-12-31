/**
 * SAY-1: what the engines of papers state, pressed. With everything there an act
 * goes; without each thing it is stated to need it is refused, and by the code
 * that the statement gives. By hand, on made-up papers that no code names.
 */
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import {
  checkConfig,
  together,
} from '../../packages/canonical-model/src/config-check.js';
import {
  accountFor,
  BOOKS_BEGUN,
  BOOKS_SETTING,
} from '../../packages/canonical-model/src/config-blocks-papers.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import { operation } from '../helpers/config-made-up.js';
import {
  booksOf,
  kindOfAccount,
  oilPapers,
  papersDesign,
  papersOf,
  wickPapers,
} from '../helpers/config-papers.js';
import {
  ConfigDriver,
  withConfigWorld,
  type ConfigWorld,
} from '../helpers/config-world.js';

const DAY = '2026-06-01';
const BILL = { values: { document_date: DAY }, amounts: ['5', '2.5'] };
const PAID = { values: { document_date: DAY, amount: '3' } };
type Given = Parameters<ReturnType<typeof papersOf>['paper']>[1];
/** What each of the two papers lacks, and by which code it is refused then. */
const LACKING: readonly (readonly [
  what: string,
  lined: boolean,
  Given,
  string,
])[] = [
  ['no day', true, { amounts: ['5'] }, 'openItemPost.documentDateMissing'],
  ['no line', true, { ...BILL, amounts: [] }, 'openItem.noLines'],
  [
    ...(['a line without its amount', true] as const),
    { ...BILL, amounts: ['5', ''] },
    'openItem.lineAmountMissing',
  ],
  [
    ...(['a line below nothing', true] as const),
    { ...BILL, amounts: ['5', '-1'] },
    'openItem.lineNegative',
  ],
  [
    ...(['a day to come', true] as const),
    { ...BILL, values: { document_date: '2031-01-01' } },
    'openItemPost.forwardDate',
  ],
  [
    ...(['no day', false] as const),
    { values: { amount: '3' } },
    'openItemPost.documentDateMissing',
  ],
  [
    ...(['no amount', false] as const),
    { values: { document_date: DAY } },
    'openItem.amountMissing',
  ],
  [
    ...(['an amount below nothing', false] as const),
    { values: { document_date: DAY, amount: '-3' } },
    'openItem.amountNegative',
  ],
];

interface Desk {
  readonly papers: ReturnType<typeof papersOf>;
  readonly books: ReturnType<typeof booksOf>;
  /** Whether the check lets an act go in a company with this set up. */
  readonly goes: (
    type: string,
    does: string,
    begun: string,
    ...kinds: readonly string[]
  ) => boolean;
  /** Pressed on a paper: it goes, or is refused by a code that is stated. */
  readonly press: (
    what: string,
    type: string,
    does: string,
    id: string,
    code: string | null,
  ) => Promise<void>;
  /** The same of Issue, on a new paper. */
  readonly issue: (
    what: string,
    type: string,
    given: Given,
    code: string | null,
  ) => Promise<string>;
}
const at = (
  name: string,
  design: () => Row,
  work: (desk: Desk) => Promise<void>,
) =>
  test(name, { timeout: 500_000 }, async (t) => {
    const made = design();
    const { acts } = together(made);
    const live = async (world: ConfigWorld) => {
      const papers = papersOf(
        world,
        new ConfigDriver(world, made, checkConfig(made), true),
      );
      const press: Desk['press'] = async (what, type, does, id, code) => {
        const said = await papers.press(type, does, id);
        t.diagnostic(`${type}, ${does}, ${what}: ${said}`);
        if (code === null) return assert.equal(said, 'succeeded', what);
        assert.ok(said.includes(`: ${code}`), `${what}: ${said}`);
        assert.ok(
          acts
            .get(operation(`${type}_action_${does}`))!
            .needs.some(({ refusal }) => refusal === code),
          `${what}: ${code} is stated by nobody`,
        );
      };
      await work({
        ...{ papers, press, books: booksOf(world) },
        goes: (type, does, begun, ...kinds) =>
          !checkConfig(made, {
            companies: [
              {
                name: 'north',
                settings: { [BOOKS_SETTING]: begun },
                setUp: [
                  CALENDAR.id,
                  ...kinds.map((one) => accountFor(kindOfAccount(one))),
                ],
              },
            ],
          }).findings.some(
            ({ subject, answer }) =>
              subject === operation(`${type}_action_${does}`) &&
              answer === 'doesNotHold',
          ),
        issue: async (what, type, given, code) => {
          const id = await papers.paper(type, given);
          await press(what, type, 'issue', id, code);
          return id;
        },
      });
    };
    await withConfigWorld(
      `papers-${name.replaceAll(/\W+/gu, '-').toLowerCase()}`,
      made,
      hireRelease(made),
      live,
    );
  });

/** One side: its bill, its money, and the kinds of account each books on. */
const issues =
  (bill: string, income: string, owed: string, money: string, cash: string) =>
  async ({ papers, books, issue, goes }: Desk) => {
    // Before the books begin nothing is booked, and no account is asked for.
    assert.ok(goes(bill, 'issue', 'notBegun'));
    await issue('all there, no books', bill, BILL, null);
    await issue('all there, no books', money, PAID, null);
    const none = await issue(
      'an amount of nothing',
      bill,
      { ...BILL, amounts: ['0'] },
      null,
    );
    assert.match((await papers.stage(bill, none))!, /_settled$/u);
    for (const [what, lined, given, code] of LACKING)
      await issue(what, lined ? bill : money, given, code);

    // Once they have begun, an account for each kind it books on.
    await books.start('2026-01-01');
    const missing = 'ledger.unmappedRole';
    assert.ok(!goes(bill, 'issue', BOOKS_BEGUN));
    await issue('no account', bill, BILL, missing);
    await books.account(income);
    assert.ok(!goes(bill, 'issue', BOOKS_BEGUN, income));
    await issue('no account for what is owed', bill, BILL, missing);
    await books.account(owed);
    assert.ok(goes(bill, 'issue', BOOKS_BEGUN, income, owed));
    await issue('all there', bill, BILL, null);
    assert.ok(!goes(money, 'issue', BOOKS_BEGUN, income, owed));
    await issue('no account for money', money, PAID, missing);
    await books.account(cash);
    assert.ok(goes(money, 'issue', BOOKS_BEGUN, cash, owed));
    await issue('all there', money, PAID, null);
    await issue(
      'a day before the books',
      bill,
      { ...BILL, values: { document_date: '2025-12-31' } },
      'ledger.beforeBooksStart',
    );
    await books.home('CAD');
    await issue(
      'another currency',
      bill,
      { ...BILL, values: { document_date: DAY, currency: 'USD' } },
      'ledger.currencyNotSetUp',
    );
    const two = 'ledger.ambiguousRole';
    await books.account(income);
    await issue('two accounts of one kind', bill, BILL, two);
    await books.account(cash);
    await issue('two accounts for money', money, PAID, two);
    await books.close('2026-06-30');
    await issue('a closed month', bill, BILL, 'ledger.closedBooks');
    await books.noCalendar();
    await issue('no calendar', bill, BILL, 'calendar.undeclared');
    await issue('no calendar', money, PAID, 'calendar.undeclared');
  };
void describe('papers', { concurrency: 3 }, () => {
  at(
    'Issue, what the office buys',
    () => papersDesign(oilPapers()),
    issues('oil_bills', 'expense', 'payable', 'oil_paid', 'cash'),
  );
  at(
    'Issue, what it sells',
    () => papersDesign(wickPapers()),
    issues(
      'wick_bills',
      'revenue',
      'receivable',
      'wick_money',
      'undeposited_funds',
    ),
  );
  at(
    'Issue, money straight to the bank',
    () => papersDesign(wickPapers()),
    issues('wick_bills', 'revenue', 'receivable', 'wick_bank', 'cash'),
  );
});
