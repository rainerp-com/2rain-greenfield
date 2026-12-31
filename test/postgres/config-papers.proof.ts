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
import {
  STOCK_OUTSIDE,
  STOCK_SETTING,
} from '../../packages/canonical-model/src/config-blocks-goods.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import { field, operation } from '../helpers/config-made-up.js';
import { booksOf, goodsOf, papersOf } from '../helpers/config-papers-world.js';
import {
  eachLineSays,
  jobCredits,
  kindOfAccount,
  LINE_KINDS,
  oilCredits,
  oilPapers,
  papersDesign,
  wickGoods,
  wickJobs,
  wickPapers,
} from '../helpers/config-papers.js';
import { goodsBillsDesign } from '../helpers/config-goods-bills.js';
import { pressWay, sayWay } from '../helpers/config-ways.js';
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

/** A kind of account, or several of which one will do. */
type Kind = string | readonly string[];
/** What a person reads where the engine turns the code into a sentence. */
const IN_WORDS: Readonly<Record<string, string>> = {
  'openItemPost.lineRoleInvalid': 'do not say what they are booked as',
  'openItemPost.lineAccountUnknown': 'has no account with that number',
  'openItemPost.lineAccountRetired': 'is switched off',
  'openItemPost.lineAccountKind': 'is not of the kind',
  'openItemPost.lineAccountRole': 'which this document does not post to',
  'ledger.ambiguousRole': 'has more than one of the kind',
  'openItemPost.creditInvoiceNotPosted': 'has no entry in the books',
  'openItemPost.creditInvoiceUnavailable': 'is not an issued',
  'openItemPost.creditLineOfAnotherInvoice': 'names a line of another',
  'openItemPost.creditAmountMissing': 'has no amount to take back',
  'openItemPost.creditBeforeInvoice': 'is dated before the',
  'openItemPost.creditCurrencyDiffers': 'is in another currency',
  'openItemPost.creditPartyDiffers': 'belongs to another',
  'openItemPost.creditOverLine': 'line is left to credit',
  'openItemPost.creditOverInvoice': 'Credits already take the rest',
  'openItemPost.creditUseOverInvoice': 'of what it billed is left to credit',
};
interface Desk {
  readonly papers: ReturnType<typeof papersOf>;
  readonly books: ReturnType<typeof booksOf>;
  /** Whether the check lets an act go in a company with this set up. */
  readonly goes: (
    type: string,
    does: string,
    begun: string,
    ...kinds: readonly Kind[]
  ) => boolean;
  /** Pressed on a paper: it goes, or is refused by a code that is stated. */
  readonly press: (
    what: string,
    type: string,
    does: string,
    id: string,
    code: string | null,
  ) => Promise<void>;
  /** The same of money that is used on a paper; the use, where it went. */
  readonly use: (
    what: string,
    type: string,
    money: string,
    paper: string,
    amount: string,
    code: string | null,
  ) => Promise<string>;
  readonly met: (
    what: string,
    actId: string,
    said: string,
    code: string | null,
  ) => void;
  /** The driver itself, and every way that the check gives. */
  readonly driver: ConfigDriver;
  readonly ways: (begun: string, ...kinds: readonly Kind[]) => Promise<void>;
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
    const company = (begun: string, kinds: readonly Kind[]) => ({
      companies: [
        {
          name: 'north',
          settings: {
            [BOOKS_SETTING]: begun,
            [STOCK_SETTING]: STOCK_OUTSIDE,
          },
          setUp: [
            CALENDAR.id,
            ...kinds.map((one) =>
              accountFor(...[one].flat().map(kindOfAccount)),
            ),
          ],
        },
      ],
    });
    /** All that came out otherwise, told together. */
    const no: string[] = [];
    /** It goes, or is refused by a code that this act is stated to give. */
    const met = (
      what: string,
      actId: string,
      said: string,
      code: string | null,
    ) => {
      t.diagnostic(`${actId.split('custom_')[1]!}, ${what}: ${said}`);
      const [stated, words] = (code ?? '').split('|') as [string, string?];
      const is = (one: string) =>
        words !== undefined
          ? said.includes(stated) && said.includes(words)
          : said.includes(`: ${one}`) ||
            (IN_WORDS[one] !== undefined && said.includes(IN_WORDS[one]));
      if (code === null ? said !== 'succeeded' : !is(code))
        no.push(`${actId}, ${what}: ${said}`);
      else if (
        code !== null &&
        !acts.get(actId)!.needs.some(({ refusal }) => refusal === stated)
      )
        no.push(`${actId}, ${what}: ${code} is stated by nobody`);
    };
    const live = async (world: ConfigWorld) => {
      const driver = new ConfigDriver(world, made, checkConfig(made), true);
      const papers = papersOf(world, driver);
      const press: Desk['press'] = async (what, type, does, id, code) =>
        met(
          what,
          operation(`${type}_action_${does}`),
          await papers.press(type, does, id),
          code,
        );
      await work({
        ...{ papers, press, driver, met, books: booksOf(world) },
        goes: (type, does, begun, ...kinds) =>
          !checkConfig(made, company(begun, kinds)).findings.some(
            ({ subject, answer }) =>
              subject === operation(`${type}_action_${does}`) &&
              answer === 'doesNotHold',
          ),
        use: async (what, type, money, paper, amount, code) => {
          const { recordId, said } = await papers.use(
            ...([type, money, paper, amount] as const),
          );
          met(what, operation(`${type}_create`), said, code);
          return recordId;
        },
        ways: async (begun, ...kinds) => {
          const own = [
            ...checkConfig(made, company(begun, kinds)).ways,
          ].flatMap(([id, all]) => (id.includes('custom_') ? all : []));
          assert.ok(own.length >= 7, String(own.length));
          for (const way of own) {
            const said = await pressWay(world, driver, way);
            if (said) no.push(`${sayWay(way)}: ${said}`);
          }
          t.diagnostic(`${String(own.length)} ways, books ${begun}`);
        },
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
    assert.deepEqual(no, []);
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
/** What becomes of issued papers: money used on them, taken off, and Void. */
const uses =
  (bill: string, money: string, use: string, kinds: readonly string[]) =>
  async ({ papers, books, driver, ways, ...desk }: Desk) => {
    const { issue, press } = desk;
    const stage = async (type: string, id: string) =>
      (await papers.stage(type, id))!.split(`${type}_`)[1];
    await ways('notBegun');
    const early = await issue('before the books', bill, BILL, null);
    const old = await issue('before the books', bill, BILL, null);
    const other = await issue('before the books', bill, BILL, null);
    await press('before the books', bill, 'void', other, null);
    // The first entry fixes the money of the books; until then any will do.
    const dollars = { ...BILL, values: { ...BILL.values, currency: 'USD' } };
    const foreign = await issue('in dollars', bill, dollars, null);
    const sooner = await issue('before the books', money, PAID, null);
    await desk.use(
      ...(['another currency', use, sooner, foreign] as const),
      ...(['1', 'openItem.currencyMismatch'] as const),
    );
    await desk.use(
      ...(['before the books', use, sooner, early] as const),
      ...(['1', null] as const),
    );
    await books.start('2026-01-01');
    for (const one of kinds) await books.account(one);
    await ways(BOOKS_BEGUN, ...kinds);

    const paid = await issue('all there', money, PAID, null);
    const first = await issue('all there', bill, BILL, null);
    const on = (
      what: string,
      paper: string,
      amount: string,
      code: string | null,
    ) => desk.use(what, use, paid, paper, amount, code);
    const draft = await papers.paper(bill, BILL);
    await on(
      'a bill that is no more than a draft',
      draft,
      '1',
      'openItem.targetNotOpen',
    );
    await desk.use(
      ...(['money that is no more than a draft', use] as const),
      await papers.paper(money, PAID),
      ...([first, '1', 'openItem.sourceNotOpen'] as const),
    );
    await on('nothing', first, '0', 'openItem.amountInvalid');
    await on('more than was paid', first, '4', 'openItem.exceedsBalance');
    await on(
      'one from before the books',
      old,
      '1',
      'openItemPost.carryInRequired',
    );
    papers.another();
    const theirs = await issue('of somebody else', bill, BILL, null);
    await on(
      'one of somebody else',
      theirs,
      '1',
      'openItem.counterpartyMismatch',
    );

    const used = await on('all there', first, '2', null);
    assert.equal(await stage(bill, first), 'partially_settled');
    assert.notEqual(await papers.press(bill, 'void', first), 'succeeded');
    assert.equal(await papers.takeOff(use, paid, used), 'succeeded');
    assert.equal(await stage(bill, first), 'open');
    await press('all there', bill, 'void', first, null);
    await on('one that is void', first, '1', 'openItem.targetNotOpen');

    await press(
      'one from before the books',
      bill,
      'void',
      old,
      'openItemPost.voidBeforeBooks',
    );
    if (money !== 'oil_paid') {
      await books.account('cash');
      assert.equal(await books.deposit(driver, paid, '3.00'), 'succeeded');
      await press(
        'money that is in the bank',
        money,
        'void',
        paid,
        'bank.receiptDeposited',
      );
    } else await press('all there', money, 'void', paid, null);
    await books.close(new Date().toISOString().slice(0, 10));
    await press(
      'closed through today',
      bill,
      'void',
      theirs,
      'ledger.closedBooks',
    );
    await books.noCalendar();
    await press('no calendar', bill, 'void', theirs, 'calendar.undeclared');
  };
/** Papers whose lines say a kind, an account, or both. */
const saying =
  (bill: string, owed: string, money: string) =>
  async ({ books, ways, issue, goes }: Desk) => {
    const [first, second] = LINE_KINDS[bill]! as readonly [string, string];
    const line = (posting_role?: string, account_number?: string): Given => ({
      ...BILL,
      line: {
        ...(posting_role && { posting_role: kindOfAccount(posting_role) }),
        ...(account_number && { account_number }),
      },
    });
    await ways('notBegun');
    await books.start('2026-01-01');
    await books.account(owed);
    await books.account(money);
    await issue('no account at all', bill, line(first), 'ledger.unmappedRole');
    await books.account(second, '7000');
    // An account for one of the kinds will do, for whoever says that kind.
    await issue('the other kind', bill, line(second), null);
    await issue(
      'no account of its kind',
      bill,
      line(first),
      'ledger.unmappedRole',
    );
    await books.account(first, '7001');
    assert.ok(goes(bill, 'issue', BOOKS_BEGUN, owed, LINE_KINDS[bill]!));
    await ways(BOOKS_BEGUN, owed, money, LINE_KINDS[bill]!);
    await issue('the kind', bill, line(first), null);
    await issue('the account alone', bill, line(undefined, '7001'), null);
    await issue('both', bill, line(first, '7001'), null);
    const invalid = 'openItemPost.lineRoleInvalid';
    await issue('neither', bill, line(), invalid);
    await issue('a kind it may not use', bill, line('loan'), invalid);
    await issue(
      'no such account',
      bill,
      line(first, '9'),
      'openItemPost.lineAccountUnknown',
    );
    await issue(
      'an account of another kind',
      bill,
      line(first, '7000'),
      'openItemPost.lineAccountKind',
    );
    await books.account('loan', '7002');
    await issue(
      'an account it may not use',
      bill,
      line(undefined, '7002'),
      'openItemPost.lineAccountRole',
    );
    await books.account(first, '7003');
    await issue('two of its kind', bill, line(first), 'ledger.ambiguousRole');
    await issue('two of its kind, and said', bill, line(first, '7003'), null);
    await books.retire('7003');
    await issue(
      'an account that is used no more',
      bill,
      line(first, '7003'),
      'openItemPost.lineAccountRetired',
    );
  };
/** Credits that take back lines of a paper, their Void, and their use. */
const credited =
  (bill: string, credit: string, kinds: readonly string[]) =>
  async ({ papers, books, ways, ...desk }: Desk) => {
    const { issue, press } = desk;
    const day = { document_date: DAY };
    const early = await issue('before the books', bill, BILL, null);
    const line = async (paper: string, n = 0) =>
      (await papers.linesOf(bill, paper))[n]!;
    const back = async (
      what: string,
      paper: string,
      rows: readonly (readonly [string, string])[],
      code: string | null,
      values: Parameters<typeof papers.credit>[3] = day,
    ) => {
      const id = await papers.credit(credit, paper, rows, values);
      await press(what, credit, 'issue', id, code);
      return id;
    };
    const code = (one: string) => `openItemPost.${one}`;
    await back('before the books', early, [[await line(early), '1']], null);
    await ways('notBegun');
    await books.start('2026-01-01');
    for (const one of kinds) await books.account(one);
    await ways(BOOKS_BEGUN, ...kinds);

    await back(
      'a paper from before the books',
      early,
      [[await line(early), '1']],
      code('creditInvoiceNotPosted'),
    );
    const paper = await issue('all there', bill, BILL, null);
    const [one, two] = [await line(paper), await line(paper, 1)];
    const draft = await papers.paper(bill, BILL);
    await back(
      'a paper that is a draft',
      draft,
      [[await line(draft), '1']],
      code('creditInvoiceUnavailable'),
    );
    await back('no line', paper, [], 'openItem.noLines');
    await back(
      'a line of another paper',
      paper,
      [[await line(early), '1']],
      code('creditLineOfAnotherInvoice'),
    );
    await back(
      'nothing of it',
      paper,
      [[one, '0']],
      code('creditAmountMissing'),
    );
    await back(
      'the day before it',
      paper,
      [[one, '1']],
      code('creditBeforeInvoice'),
      { document_date: '2026-05-31' },
    );
    await back(
      'another currency',
      paper,
      [[one, '1']],
      code('creditCurrencyDiffers'),
      { ...day, currency: 'USD' },
    );
    await back(
      'more than the line',
      paper,
      [[one, '9']],
      code('creditOverLine'),
    );
    const first = await back('all there', paper, [[one, '1']], null);
    const uses = `${credit}_uses`;
    const other = await issue('of the same one', bill, BILL, null);
    // All that is credited of a paper counts together.
    const large = await issue(
      'one of more',
      bill,
      { ...BILL, amounts: ['9'] },
      null,
    );
    const much = await back('much', large, [[await line(large), '9']], null);
    await desk.use(
      'more than it billed',
      uses,
      much,
      paper,
      '7',
      code('creditUseOverInvoice'),
    );
    await desk.use('all there', uses, much, other, '7', null);
    const [rest] = [await line(other), await line(other, 1)];
    await back(
      'more than is left',
      other,
      [[rest!, '2']],
      code('creditOverInvoice'),
    );
    await press(
      'one that is credited',
      bill,
      'void',
      paper,
      'SEMANTIC_OPERATION_INPUT_INVALID|takes back lines of this',
    );
    papers.another();
    await back(
      'a paper of somebody else',
      paper,
      [[two, '1']],
      code('creditPartyDiffers'),
    );
    await press('all there', credit, 'void', first, null);
    await press('credited no more', bill, 'void', paper, null);
  };
/** The lines of a record billed by a button, and what is changed after it. */
const DONE = { part: 'A wick', amount: '5', done_on: DAY };
const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID|';
const billed = async ({ papers, books, ways, met, press }: Desk) => {
  await books.start('2026-01-01');
  for (const one of ['revenue', 'receivable']) await books.account(one);
  await ways(BOOKS_BEGUN, 'revenue', 'receivable');
  const JOB = operation('wick_jobs_job_bills_generate');
  const CALL = operation('wick_calls_call_bills_generate');
  const bill = async (
    what: string,
    type: 'wick_jobs' | 'wick_calls',
    given: Parameters<typeof papers.job>[1],
    code: string | null,
  ) => {
    const [act, does] =
      type === 'wick_jobs'
        ? [JOB, 'job_bills_generate']
        : [CALL, 'call_bills_generate'];
    const made = await papers.job(type, given);
    const again = async (what: string, code: string | null) =>
      met(what, act, await papers.act(type, does, made.id), code);
    await again(what, code && `${SAID}${code}`);
    return { ...made, again };
  };
  const none = 'has no customer or currency to bill';
  const jobs = 'wick_jobs';
  const rows = [DONE];
  await bill('nobody to bill', jobs, { rows, nobody: true }, none);
  await bill('no currency', jobs, { rows, values: { currency: '' } }, none);
  await bill('no line', jobs, {}, 'Nothing new to bill');
  for (const [what, amount, code] of [
    ['a line without an amount', '', 'is 0.00 or blank'],
    ['a line of nothing', '0', 'is 0.00 or blank'],
    ['a line below nothing', '-1', 'has a negative amount'],
  ] as const)
    await bill(what, jobs, { rows: [{ ...DONE, amount }] }, code);
  await bill(
    'a line of nothing beside another',
    jobs,
    { rows: [DONE, { ...DONE, amount: '' }] },
    null,
  );
  await bill(
    'a line without its day',
    jobs,
    { rows: [DONE, { ...DONE, done_on: '' }] },
    'has no date it was earned',
  );
  await bill(
    'a line without what the paper needs',
    jobs,
    { rows: [{ ...DONE, part: '' }] },
    'which the invoice line requires',
  );
  const calls = 'wick_calls';
  const called = { part: DONE.part, amount: DONE.amount };
  await bill(
    'a line without words',
    calls,
    { rows: [{ ...called, part: '' }] },
    'has no words for',
  );

  // What it made is issued, and what it was made from is held.
  for (const [type, paper] of [
    [jobs, 'job_bills'],
    [calls, 'call_bills'],
  ] as const) {
    let done: Awaited<ReturnType<typeof bill>> | undefined;
    const made = await papers.madeBy(paper, async () => {
      done = await bill(
        'all there',
        type,
        { rows: [type === jobs ? DONE : called] },
        null,
      );
    });
    const all = done!;
    await all.again('billed already', `${SAID}Nothing new to bill`);
    const line = all.lineIds[0]!;
    const update = operation(`${type}_lines_update`);
    const more = () =>
      papers.act(`${type}_lines`, 'update', line, { amount: '7' });
    const issue = (what: string, code: string | null) =>
      press(what, paper, 'issue', made, code);
    await issue('made, and no day yet', 'openItemPost.documentDateMissing');
    assert.equal(
      await papers.act(paper, 'update', made, { document_date: DAY }),
      'succeeded',
    );
    if (type === jobs) {
      met('a line on a draft', update, await more(), null);
      await issue('its line changed since', `${SAID}lineSourceChanged`);
      await all.again('and pressed once more', null);
    } else
      met('a line on a draft', update, await more(), 'DOCGEN_LINE_INVOICED|');
    if (type === calls) {
      // It was earned on the day it was pressed.
      await issue('a day before', 'openItemPost.unearnedSuppliedLine');
      const document_date = new Date().toISOString().slice(0, 10);
      assert.equal(
        await papers.act(paper, 'update', made, { document_date }),
        'succeeded',
      );
    }
    await issue('all there', null);
    const held = 'DOCGEN_LINE_INVOICED|';
    met('a line that is issued', update, await more(), held);
    met(
      'put away once it is issued',
      operation(`${type}_lines_archive`),
      await papers.act(`${type}_lines`, 'archive', line),
      held,
    );
    if (type === calls)
      met(
        'called off once it is issued',
        operation(`${type}_action_call_off`),
        await papers.act(type, 'action_call_off', all.id),
        held,
      );
    await press('all there', paper, 'void', made, null);
    await all.again('billed again once that is void', null);
  }
  const off = await papers.job(calls, { rows: [called] });
  assert.equal(await papers.act(calls, 'action_call_off', off.id), 'succeeded');
  met(
    'one that is called off',
    CALL,
    await papers.act(calls, 'call_bills_generate', off.id),
    `${SAID}nothing more is billed`,
  );
};
/** A credit of all that a button billed sets it free to be billed again. */
const creditedJobs = async ({ papers, books, ways, met, press }: Desk) => {
  await books.start('2026-01-01');
  for (const one of ['revenue', 'receivable']) await books.account(one);
  await ways(BOOKS_BEGUN, 'revenue', 'receivable');
  const day = { document_date: DAY };
  const { id } = await papers.job('wick_jobs', { rows: [DONE] });
  const bill = () => papers.act('wick_jobs', 'job_bills_generate', id);
  const first = await papers.madeBy('job_bills', async () => {
    assert.equal(await bill(), 'succeeded');
  });
  assert.equal(
    await papers.act('job_bills', 'update', first, day),
    'succeeded',
  );
  await press('all there', 'job_bills', 'issue', first, null);
  const [line] = await papers.linesOf('job_bills', first);
  const credit = await papers.credit('job_credits', first, [[line!, '5']], day);
  met(
    'all of a line',
    operation('job_credits_action_issue'),
    await papers.press('job_credits', 'issue', credit, { again: 'bill' }),
    null,
  );
  met(
    'billed again',
    operation('wick_jobs_job_bills_generate'),
    await bill(),
    null,
  );
  await press(
    'billed again since',
    'job_credits',
    'void',
    credit,
    'openItem.creditVoidBilledAgain',
  );
};
/** Goods that come in on a record with lines; `priced`: with cost and number. */
const received =
  (priced: boolean) =>
  async ({ papers, books, driver, goes, press }: Desk) => {
    const RECEIVE = 'receive_stock';
    // The check gives no way here: it does not follow the check of a line, that
    // compares its unit with that of the ware it names.
    assert.ok(goes('wick_arrivals', RECEIVE, 'notBegun'));
    const { said, recordId: order } = await papers.create(
      operation('wick_orders_create'),
      { [field('wick_orders_name')]: 'An order' },
    );
    assert.equal(said, 'succeeded');
    const ware = (sku: string, tracking?: string) =>
      papers.common('item', {
        ...{ sku, name: 'A ware', base_unit: 'ea' },
        ...(tracking && { tracking: `northstar.app:option.${tracking}` }),
      });
    const place = await papers.common('location', {
      ...{
        code: 'W1',
        name: 'A place',
        type: 'northstar.app:option.warehouse',
      },
    });
    const day = (back: number) =>
      new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
    const receive = async (
      what: string,
      rows: readonly (readonly [string, Record<string, string>?])[],
      code: string | null,
      on = day(1),
      before?: () => Promise<void>,
    ) => {
      const id = await papers.arrival(
        ...([order, place, on] as const),
        rows.map(([one, more]) => [
          one,
          { ...(priced && { unit_cost: '3' }), ...more },
        ]),
        priced ? { currency: 'CAD' } : {},
      );
      assert.equal(
        await papers.act('wick_arrivals', 'action_mark_ready', id),
        'succeeded',
      );
      await before?.();
      await press(what, 'wick_arrivals', RECEIVE, id, code);
    };
    const plain = await ware('P1');
    await receive('all there', [[plain], [plain]], null);
    await receive('no line', [], 'INVENTORY_DOCUMENT_REVIEW_CHANGED');
    await receive(
      'a day to come',
      [[plain]],
      'INVENTORY_FORWARD_DATE_REFUSED',
      '2031-01-01',
    );
    await receive(
      'long ago',
      [[await ware('P0')]],
      'INVENTORY_BACKDATE_LIMIT_EXCEEDED',
      '2020-01-01',
    );
    if (priced)
      await receive(
        'before it moved, and with a cost',
        [[plain]],
        'INVENTORY_DOCUMENT_COST_ORDER',
        day(2),
      );
    const other = await ware('P2');
    await receive(
      'counted in another unit since',
      [[other]],
      'INVENTORY_ITEM_UNIT_MISMATCH',
      day(1),
      async () => {
        const { revision } = await driver.at.world.read('item', other);
        assert.equal(
          await driver.invoke(
            driver.owner(),
            'northstar.app:operation.item_update',
            {
              ...{ recordId: other, expectedRevision: revision },
              patch: { 'northstar.app:field.item_base_unit': 'kg' },
            },
            false,
          ),
          'succeeded',
        );
      },
    );
    await books.trackNumbers();
    const lot = await ware('L1', 'item_tracking_batch');
    const refused = 'INVENTORY_STOCK_ACCOUNTING_REFUSED|';
    await receive(
      'no lot number',
      [[lot]],
      `${refused}goes into stock with a lot number`,
    );
    if (priced) {
      await receive('a lot number', [[lot, { lot: 'X1' }]], null);
      await receive(
        'a number for a ware without',
        [[plain, { lot: 'X1' }]],
        'INVENTORY_TRACKING_NUMBER_NOT_TRACKED',
      );
      const one = await ware('S1', 'item_tracking_unit');
      const serial = { lot: 'S1', arrived: '1' };
      await receive(
        'two of a serial number',
        [[one, { lot: 'S1' }]],
        `${refused}stands for one piece`,
      );
      await receive('a serial number', [[one, serial]], null);
      await receive(
        'the same serial number',
        [[one, serial]],
        `${refused}is in stock already`,
      );
    }
    await books.closeStock(`${day(1)}T23:59:00Z`);
    await receive('a closed month', [[plain]], 'INVENTORY_PERIOD_CLOSED');
    await receive(
      'no calendar',
      [[plain]],
      'Company calendar unavailable',
      day(0),
      async () => {
        await books.noCalendar();
      },
    );
  };
/** A bill of goods, where the stock is not in the books: it is compared with
 * nothing, however far it is from its order and its arrival. */
const goodsBilled = async ({ papers, books, goes, press }: Desk) => {
  const day = (back: number) =>
    new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
  const ware = (sku: string) =>
    papers.common('item', { sku, name: 'A ware', base_unit: 'ea' });
  const place = await papers.common('location', {
    ...{ code: 'W1', name: 'A place', type: 'northstar.app:option.warehouse' },
  });
  const goods = goodsOf(papers, place);
  const [ours, theirs] = [await goods.seller(), await goods.seller()];
  const [first, other] = [await ware('P1'), await ware('P2')];
  const came = await goods.came(ours, first, day(3));
  const issue = async (
    what: string,
    code: string | null,
    ...[seller, line, more]: [string, typeof came, Record<string, string>?]
  ) => {
    const id = await goods.bill(seller, day(1), line, more);
    await press(what, 'oil_bills', 'issue', id, code);
    return id;
  };
  assert.ok(goes('oil_bills', 'issue', 'notBegun'));
  await issue('all there, no books', null, ours, came);
  await books.start('2026-01-01');
  const missing = 'ledger.unmappedRole';
  assert.ok(!goes('oil_bills', 'issue', BOOKS_BEGUN));
  await issue('no account', missing, ours, came);
  await books.account('expense');
  await books.account('payable');
  assert.ok(goes('oil_bills', 'issue', BOOKS_BEGUN, 'expense', 'payable'));
  const all = await issue('all there', null, ours, came);
  await issue('the same goods once more', null, ours, came);
  await issue('at another price', null, ours, came, {
    price: '9',
    amount: '18',
  });
  await issue('more than came in', null, ours, came, {
    billed: '7',
    amount: '21',
  });
  await issue('an amount of its own', null, ours, came, { amount: '1' });
  await issue('from somebody else', null, theirs, came);
  await issue('of another ware', null, ours, { ...came, ware: other });
  const late = await goods.came(ours, other, day(2), false);
  await issue('before it was received', null, ours, late);
  await issue('named with the order of others', null, ours, {
    ...late,
    came: came.came,
  });
  await press('all there', 'oil_bills', 'void', all, null);
};
/** Goods that go back to whoever sold them, and come in again. The count beside
 * it looks first at the whole order, so two arrivals stand on one. */
const sentBack = async ({ papers, books, goes, press }: Desk) => {
  const at = (back: number, time = '10:00') =>
    `${new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10)}T${time}`;
  const ware = await papers.common('item', {
    ...{ sku: 'P1', name: 'A ware', base_unit: 'ea' },
  });
  const place = await papers.common('location', {
    ...{ code: 'W1', name: 'A place', type: 'northstar.app:option.warehouse' },
  });
  const goods = goodsOf(papers, place);
  const seller = await goods.seller();
  const day = at(3).slice(0, 10);
  const one = await goods.came(seller, ware, day);
  const two = await goods.came(seller, ware, day, true, one);
  const { asked } = one;
  const move = async (
    what: string,
    code: string | null,
    ...given: Parameters<typeof goods.back>
  ) => {
    const made = await goods.back(...given);
    const [type] = given;
    const does = (act: string) => papers.act(type, `action_${act}`, made.id);
    assert.equal(await does('mark_ready'), 'succeeded', what);
    await press(what, type, 'move_goods', made.id, code);
    // Until then the count counts it.
    if (code !== null) assert.equal(await does('reopen'), 'succeeded');
    return made;
  };
  const [out, again] = ['oil_returned', 'oil_again'] as const;
  assert.ok(goes(out, 'move_goods', 'notBegun'));
  const quantity = (words: string) =>
    `INVENTORY_DOCUMENT_RETURN_QUANTITY|${words}`;
  const some = (line: string, many = '1') => [line, asked, many] as const;
  const back = (
    what: string,
    code: string | null,
    moment: string,
    ...rows: Parameters<typeof goods.back>[3]
  ) => move(what, code, out, one.arrival, moment, rows);

  const waiting = await goods.came(seller, ware, day, false, one);
  await move(
    'an arrival not received',
    'INVENTORY_DOCUMENT_UNAVAILABLE|Unavailable',
    ...([out, waiting.arrival, at(2), [some(waiting.came)]] as const),
  );
  await back(
    'a line of another arrival',
    quantity('is not a line of this arrival'),
    at(2),
    some(two.came),
  );
  await back(
    'the same line twice',
    quantity('once on one return'),
    at(2),
    ...[some(one.came), some(one.came)],
  );
  await back(
    'a day to come',
    'INVENTORY_FORWARD_DATE_REFUSED',
    '2031-01-01T09:00',
    some(one.came),
  );
  await back(
    'before it came in',
    'INVENTORY_DOCUMENT_COST_ORDER',
    at(4),
    some(one.came),
  );
  const first = await back('one of two', null, at(2), some(one.came));
  await back(
    'more than is left',
    quantity('can still be sent back'),
    at(1),
    some(one.came, '2'),
  );
  await back('the rest', null, at(1), some(one.came));
  await back(
    'nothing is left',
    quantity('has already been sent back'),
    at(1, '11:00'),
    some(one.came),
  );
  // Nothing waits for a credit here, so nothing can come in again: that act is
  // stated by nobody, and pressed only to know that it is so.
  const more = await goods.back(again, first.id, at(1, '12:00'), [
    some(first.lines[0]!),
  ]);
  for (const [act, said] of [
    ['mark_ready', /^succeeded$/u],
    ['move_goods', /credited or back in stock already/u],
  ] as const)
    assert.match(await papers.act(again, `action_${act}`, more.id), said);
  await books.closeStock(`${at(1).slice(0, 10)}T23:59:00Z`);
  const other = (what: string, code: string, moment: string) =>
    move(what, code, out, two.arrival, moment, [some(two.came)]);
  await other('a closed month', 'INVENTORY_PERIOD_CLOSED', at(1, '14:00'));
};
void describe('papers', { concurrency: 3 }, () => {
  at('Goods sent back', () => goodsBillsDesign(true), sentBack);
  at('Bills of goods', () => goodsBillsDesign(), goodsBilled);
  at(
    'Goods that come in',
    () => papersDesign(wickGoods(false)),
    received(false),
  );
  at(
    'Goods that come in, with cost and number',
    () => papersDesign(wickGoods(true)),
    received(true),
  );
  at('Bills of the lines of a record', () => papersDesign(wickJobs()), billed);
  at(
    'Credits, what the office buys',
    () => papersDesign([...oilPapers(), ...oilCredits()]),
    credited('oil_bills', 'oil_credits', ['expense', 'payable', 'cash']),
  );
  at(
    'Credits, what it sells',
    () => papersDesign([...wickJobs(true), ...jobCredits()]),
    creditedJobs,
  );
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
  at(
    'Lines that say, what the office buys',
    () => papersDesign(eachLineSays(oilPapers())),
    saying('oil_bills', 'payable', 'cash'),
  );
  at(
    'Lines that say, what it sells',
    () =>
      papersDesign(
        eachLineSays(
          wickPapers().filter(
            (one) => !JSON.stringify(one).includes('wick_bank'),
          ),
        ),
      ),
    saying('wick_bills', 'receivable', 'undeposited_funds'),
  );
  at(
    'Use and Void, what the office buys',
    () => papersDesign(oilPapers()),
    uses('oil_bills', 'oil_paid', 'oil_uses', ['expense', 'payable', 'cash']),
  );
  at(
    'Use and Void, what it sells',
    () =>
      papersDesign(
        wickPapers().filter(
          (one) => !JSON.stringify(one).includes('wick_bank'),
        ),
      ),
    uses('wick_bills', 'wick_money', 'wick_uses', [
      ...['revenue', 'receivable', 'undeposited_funds'],
    ]),
  );
});
