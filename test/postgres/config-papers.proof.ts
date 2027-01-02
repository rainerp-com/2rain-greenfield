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
  CURRENCY_NONE,
  CURRENCY_SETTING,
} from '../../packages/canonical-model/src/config-blocks-papers.js';
import {
  NUMBERS_SETTING,
  STOCK_OUTSIDE,
  STOCK_SETTING,
} from '../../packages/canonical-model/src/config-blocks-goods.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import {
  designOf,
  field,
  operation,
  relation,
} from '../helpers/config-made-up.js';
import { booksOf, goodsOf, papersOf } from '../helpers/config-papers-world.js';
import {
  eachLineSays,
  jobCredits,
  jobsWith,
  kindOfAccount,
  LINE_KINDS,
  namedJobs,
  oilCredits,
  oilPapers,
  papersDesign,
  signOf,
  wickGoods,
  wickJobs,
  wickPapers,
  withRightsOnly,
  withRole,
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

const KINDS = [
  ...['expense', 'payable', 'cash', 'revenue', 'receivable'],
  'undeposited_funds',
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
  'openItemPost.lineAccountReserved': 'is set aside for dealings with another',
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
    /** None: the button that bills the job. */
    does: string | null,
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
  /** All that came out otherwise so far. */
  readonly no: readonly string[];
  /** Whether the check says “not known” of an act, all being set up. */
  readonly open: (actId: string) => boolean;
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
            [CURRENCY_SETTING]: CURRENCY_NONE,
            [NUMBERS_SETTING]: 'yes',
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
        ...{ papers, press, driver, met, no, books: booksOf(world) },
        open: (actId) =>
          checkConfig(made, company(BOOKS_BEGUN, KINDS)).findings.some(
            ({ subject, answer }) => subject === actId && answer === 'notKnown',
          ),
        goes: (type, does, begun, ...kinds) =>
          !checkConfig(made, company(begun, kinds)).findings.some(
            ({ subject, answer }) =>
              subject ===
                (does === null
                  ? operation('wick_jobs_job_bills_generate')
                  : operation(`${type}_action_${does}`)) &&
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
/** A job billed by its button, with the day on its bill, as a draft. */
const drafted = async (
  { papers }: Desk,
  row: Record<string, string> = DONE,
  before: readonly string[] = [],
) => {
  const { id: job, lineIds } = await papers.job('wick_jobs', { rows: [row] });
  const does = async (act: string) => {
    assert.equal(
      await papers.act('wick_jobs', `action_${act}`, job),
      'succeeded',
      act,
    );
  };
  for (const act of before) await does(act);
  const again = () => papers.act('wick_jobs', 'job_bills_generate', job);
  const bill = await papers.madeBy('job_bills', async () => {
    assert.equal(await again(), 'succeeded');
  });
  assert.equal(
    await papers.act('job_bills', 'update', bill, { document_date: DAY }),
    'succeeded',
  );
  return { job, line: lineIds[0]!, bill, does, again };
};
const sold = async ({ books }: Desk) => {
  await books.start('2026-01-01');
  for (const one of ['revenue', 'receivable']) await books.account(one);
};
/** What was billed goes on: to a stage that holds it, and is changed there. */
const movedOn = async (desk: Desk) => {
  await sold(desk);
  await desk.ways(BOOKS_BEGUN, 'revenue', 'receivable');
  const { papers, press, met } = desk;
  const issue = (what: string, bill: string, code: string | null) =>
    press(what, 'job_bills', 'issue', bill, code);
  const held = await drafted(desk, DONE, ['finish']);
  await held.does('close');
  await issue('its job is closed since, and holds it', held.bill, null);
  const other = await drafted(desk);
  assert.equal(
    await papers.act('wick_jobs', 'update', other.job, { their_number: '7' }),
    'succeeded',
  );
  await issue('a frozen value changed', other.bill, `${SAID}lineSourceChanged`);
  assert.equal(await other.again(), 'succeeded');
  await issue('and pressed once more', other.bill, null);
  const late = await drafted(desk, DONE, ['finish']);
  await late.does('close');
  // Its last stage locks its lines, so nothing can change there.
  assert.match(
    await papers.act('wick_jobs_lines', 'update', late.line, { amount: '7' }),
    /PRECONDITION_REFUSED/u,
  );
  await issue('nor can it be changed there', late.bill, null);

  const { part, amount } = DONE;
  const call = await papers.job('wick_calls', { rows: [{ part, amount }] });
  const bill = await papers.madeBy('call_bills', async () => {
    met(
      'all there',
      operation('wick_calls_call_bills_generate'),
      await papers.act('wick_calls', 'call_bills_generate', call.id),
      null,
    );
  });
  const document_date = new Date().toISOString().slice(0, 10);
  await papers.act('call_bills', 'update', bill, { document_date });
  assert.equal(
    await papers.act('wick_calls', 'action_call_off', call.id),
    'succeeded',
  );
  await press('called off since', 'call_bills', 'issue', bill, `${SAID}line`);
};
/** W1 and LATER: a button that holds in too few stages. The check cannot say
 * that the bill goes, and the application refuses it for good. */
const lost =
  (before: readonly string[], after: readonly string[]) =>
  async (desk: Desk) => {
    await sold(desk);
    const one = await drafted(desk, DONE, before);
    for (const act of after) await one.does(act);
    const issue = (what: string, code: string) =>
      desk.press(what, 'job_bills', 'issue', one.bill, code);
    await issue('its job stands where it is not held', `${SAID}lineSource`);
    // The button once more takes the line off: no cure.
    assert.equal(await one.again(), 'succeeded');
    await issue('pressed once more', 'openItem.noLines');
    assert.ok(desk.open(operation('job_bills_action_issue')));
  };
/** A line that says what it is by what it chose, which may have no name. */
const named = async (desk: Desk) => {
  await sold(desk);
  const { papers, met } = desk;
  const kind = async (short_name: string) =>
    (
      await papers.create(operation('wick_kinds_create'), {
        [field('wick_kinds_name')]: 'A kind',
        ...(short_name && { [field('wick_kinds_short_name')]: short_name }),
      })
    ).recordId;
  const JOB = operation('wick_jobs_job_bills_generate');
  for (const [what, name, code] of [
    ['what it chose has a name', 'Long', null],
    ['what it chose has none', '', `${SAID}has no words for`],
  ] as const) {
    const { id } = await papers.job('wick_jobs', {
      rows: [DONE],
      links: { [relation('wick_jobs_lines_kind')]: await kind(name) },
    });
    met(
      what,
      JOB,
      await papers.act('wick_jobs', 'job_bills_generate', id),
      code,
    );
  }
};
/** W3E and W4: a check of the company's own that asks for the opposite. */
const opposed = async ({ papers, books, press, met, goes }: Desk) => {
  await books.start('2026-01-01');
  for (const one of ['revenue', 'receivable', 'expense', 'payable', 'cash'])
    await books.account(one);
  const JOB = operation('wick_jobs_job_bills_generate');
  const { id } = await papers.job('wick_jobs', {
    rows: [{ ...DONE, amount: '-5' }],
  });
  met(
    'below nothing, as its check asks',
    JOB,
    await papers.act('wick_jobs', 'job_bills_generate', id),
    `${SAID}has a negative amount`,
  );
  const out = await papers.paper('oil_paid', {
    values: { document_date: DAY, amount: '-3' },
  });
  await press(
    'below nothing, as its check asks',
    ...(['oil_paid', 'issue', out, 'openItem.amountNegative'] as const),
  );
  await assert.rejects(papers.paper('oil_paid', PAID));
  // The check said so before: no amount passes both.
  for (const act of ['wick_jobs', 'oil_paid'] as const)
    assert.ok(
      !goes(act, act === 'oil_paid' ? 'issue' : null, BOOKS_BEGUN, ...KINDS),
      act,
    );
};
/** Other currencies, a statement of the bank, an account that is kept for
 * another company, and books that are closed: of each act that books. */
const DOLLARS = { currency: 'USD' };
const abroad = async (desk: Desk) => {
  const { papers, books, press, met, use, issue } = desk;
  const today = new Date().toISOString().slice(0, 10);
  await books.start('2026-01-01');
  for (const one of ['revenue', 'receivable', 'undeposited_funds'])
    await books.account(one);
  await books.account('cash', '1000');
  await books.home('CAD');
  // In the money of the books a use books nothing, closed books or not.
  const home = await issue('at home', 'wick_bills', BILL, null);
  const paid = await issue('at home', 'wick_money', PAID, null);
  const banked = await issue('at home', 'wick_bank', PAID, null);
  const finished = await issue('at home', 'wick_bank', PAID, null);
  await books.retire('1000');
  await press(
    'its account is used no more',
    ...(['wick_bank', 'void'] as const),
    await issue(
      'no account for it',
      'wick_bank',
      PAID,
      'ledger.unmappedRole',
    ).then(() => finished),
    null,
  );
  await books.account('cash', '1001');
  const matched = await issue('at home', 'wick_bank', PAID, null);
  await books.onStatement(banked, false);
  await press(
    'matched to the statement',
    ...(['wick_bank', 'void', banked, 'bank.entryMatched'] as const),
  );
  await books.onStatement(matched, true);
  await press(
    'on a statement that is finished',
    ...(['wick_bank', 'void', matched, 'bank.entryFinished'] as const),
  );
  await books.dollars([DAY, '1.3'], ['2026-06-03', '1.4'], [today, '1.4']);
  const bill = await issue(
    'in dollars',
    'wick_bills',
    { values: { document_date: DAY, ...DOLLARS }, amounts: ['5'] },
    null,
  );
  const money = await issue(
    'in dollars',
    'wick_money',
    { values: { document_date: '2026-06-03', amount: '3', ...DOLLARS } },
    null,
  );
  const used = await use('in dollars', 'wick_uses', money, bill, '3', null);
  // Straight to a bank account in the money of the books.
  const direct = await papers.paper('wick_bank', {
    values: { document_date: '2026-06-03', amount: '2', ...DOLLARS },
  });
  assert.match(
    await papers.press('wick_bank', 'issue', direct),
    /ambiguousRole|more than one|which/u,
  );
  await books.closeAnyhow(today);
  const applied = await use('at home', 'wick_uses', paid, home, '1', null);
  met(
    'at home, the books closed',
    operation('wick_uses_archive'),
    await papers.takeOff('wick_uses', paid, applied),
    null,
  );
  met(
    'in dollars, the books closed',
    operation('wick_uses_archive'),
    await papers.takeOff('wick_uses', money, used),
    'ledger.closedBooks',
  );
};
const keptAccount = async ({ books, issue }: Desk) => {
  await books.start('2026-01-01');
  await books.account('receivable');
  await books.account('other_income', '7000');
  await books.account('other_income', '7100');
  await books.keepForOther('7000', '7100');
  await issue(
    'an account that is kept for another company',
    'wick_bills',
    {
      ...BILL,
      line: {
        posting_role: kindOfAccount('other_income'),
        account_number: '7000',
      },
    },
    'openItemPost.lineAccountReserved',
  );
};
/** Everybody holds the rights that the check says an act takes, and not one
 * more; `less`: and somebody else all but these. */
const clerksOf = (
  design: Row,
  acts: readonly string[],
  less: Readonly<Record<string, readonly string[]>> = {},
): Row => {
  const known = together(design).acts;
  const rightsOf = (act: string) => {
    const { by } = known.get(operation(act))!;
    assert.ok(by.kind === 'person');
    return by.rights.map(({ permissionId }) => permissionId);
  };
  return designOf(
    [
      ...acts.map((act, n) =>
        withRightsOnly(`clerk${String(n)}`, act, rightsOf(act)),
      ),
      ...Object.entries(less).map(([act, without], n) => {
        const all = rightsOf(act);
        const left = all.filter(
          (right) => !without.some((one) => right.endsWith(one)),
        );
        assert.equal(left.length, all.length - without.length, all.join(' '));
        return withRightsOnly(`less${String(n)}`, `less ${act}`, left);
      }),
    ],
    design,
  );
};
const PAPER_ACTS = [
  ...['oil_bills_action_issue', 'oil_bills_action_void', 'oil_uses_create'],
  ...['oil_uses_archive', 'oil_credits_action_issue'],
  ...['oil_credits_action_void', 'wick_calls_call_bills_generate'],
  'wick_jobs_job_bills_generate',
];
const PAPER_LESS = {
  wick_calls_call_bills_generate: ['wick_calls_lines_read'],
};
const clerks = async (desk: Desk) => {
  const { papers, books, met, issue } = desk;
  await books.start('2026-01-01');
  for (const one of ['revenue', 'receivable', 'expense', 'payable', 'cash'])
    await books.account(one);
  /** As the clerk of this act; `less`: as the one who lacks a right. */
  const as = async (
    act: string,
    press: () => Promise<string>,
    less = false,
  ) => {
    papers.be(withRole(`${less ? 'less ' : ''}${act}`));
    const said = await press();
    papers.be();
    if (less) assert.notEqual(said, 'succeeded', act);
    else met('with these rights alone', operation(act), said, null);
    return said;
  };
  const bill = await papers.paper('oil_bills', BILL);
  await as('oil_bills_action_issue', () =>
    papers.press('oil_bills', 'issue', bill),
  );
  const paid = await issue('all there', 'oil_paid', PAID, null);
  let use = '';
  await as('oil_uses_create', async () => {
    const made = await papers.use('oil_uses', paid, bill, '1');
    use = made.recordId;
    return made.said;
  });
  await as('oil_uses_archive', () => papers.takeOff('oil_uses', paid, use));
  const [line] = await papers.linesOf('oil_bills', bill);
  const credit = await papers.credit('oil_credits', bill, [[line!, '1']], {
    document_date: DAY,
  });
  for (const does of ['issue', 'void'])
    await as(`oil_credits_action_${does}`, () =>
      papers.press('oil_credits', does, credit),
    );
  await as('oil_bills_action_void', () =>
    papers.press('oil_bills', 'void', bill),
  );
  const { part, amount } = DONE;
  const job = await papers.job('wick_jobs', { rows: [DONE] });
  await as('wick_jobs_job_bills_generate', () =>
    papers.act('wick_jobs', 'job_bills_generate', job.id),
  );
  const call = await papers.job('wick_calls', { rows: [{ part, amount }] });
  const billing = () =>
    papers.act('wick_calls', 'call_bills_generate', call.id);
  await as('wick_calls_call_bills_generate', billing, true);
  await as('wick_calls_call_bills_generate', billing);
};
/** R3 and W2: goods at a cost, taken in by a keeper; the switch for numbers;
 * and what a draft names, that nobody can put away. */
const RECEIVES = 'wick_arrivals_action_receive_stock';
const keepers = async ({ papers, books, met, press }: Desk) => {
  const { recordId: order } = await papers.create(
    operation('wick_orders_create'),
    { [field('wick_orders_name')]: 'An order' },
  );
  let codes = 0;
  const day = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const ware = (more: Record<string, string> = {}) =>
    papers.common('item', {
      ...{ sku: `P${String((codes += 1))}`, name: 'A ware', base_unit: 'ea' },
      ...more,
    });
  const place = () =>
    papers.common('location', {
      ...{ code: `W${String((codes += 1))}`, name: 'A place' },
      type: 'northstar.app:option.warehouse',
    });
  const shelf = await place();
  const ready = async (item: string, at = shelf, more = {}) => {
    const id = await papers.arrival(
      ...([order, at, day] as const),
      [[item, { unit_cost: '3', ...more }]],
      { currency: 'CAD' },
    );
    assert.equal(
      await papers.act('wick_arrivals', 'action_mark_ready', id),
      'succeeded',
    );
    return id;
  };
  const receive = (id: string) =>
    papers.press('wick_arrivals', 'receive_stock', id);
  const one = await ready(await ware());
  papers.be(withRole(`less ${RECEIVES}`));
  assert.match(await receive(one), /stockCost/u);
  papers.be(withRole(RECEIVES));
  met('with these rights alone', operation(RECEIVES), await receive(one), null);
  papers.be();

  const refused = async (
    what: string,
    id: string,
    code: string | null,
  ): Promise<void> => press(what, 'wick_arrivals', 'receive_stock', id, code);
  // What a draft of an arrival names is put away by nobody.
  const kept = await ware();
  await ready(kept);
  for (const said of [
    await papers.putAway('item', kept),
    await papers.putAway('location', shelf),
  ])
    assert.match(said, /MODULE_ARCHIVE_RESTRICTED/u);

  await books.trackNumbers();
  const lot = await ware({
    tracking: 'northstar.app:option.item_tracking_batch',
  });
  const [off, on] = [
    await ready(lot, shelf, { lot: 'X1' }),
    await ready(lot, shelf, { lot: 'X2' }),
  ];
  await refused('numbers turned on', on, null);
  await books.noNumbers();
  await refused('never turned on', off, 'INVENTORY_TRACKING_SWITCH_OFF');
};
const BACK = 'oil_returned_action_move_goods';
const backKeeper = async ({ papers, met }: Desk) => {
  const day = (back: number) =>
    new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
  const ware = await papers.common('item', {
    ...{ sku: 'P1', name: 'A ware', base_unit: 'ea' },
  });
  const place = await papers.common('location', {
    ...{ code: 'W1', name: 'A place', type: 'northstar.app:option.warehouse' },
  });
  const goods = goodsOf(papers, place);
  const came = await goods.came(await goods.seller(), ware, day(3));
  const back = await goods.back(
    ...(['oil_returned', came.arrival, `${day(2)}T10:00`] as const),
    [[came.came, came.asked, '1']],
  );
  await papers.act('oil_returned', 'action_mark_ready', back.id);
  papers.be(withRole(`less ${BACK}`));
  assert.match(
    await papers.press('oil_returned', 'move_goods', back.id),
    /stockCost/u,
  );
  papers.be(withRole(BACK));
  met(
    'with these rights alone',
    operation(BACK),
    await papers.press('oil_returned', 'move_goods', back.id),
    null,
  );
};
void describe('papers', { concurrency: 3 }, () => {
  at(
    'Billed, and the job goes on',
    () => papersDesign(jobsWith(['open', 'done'], ['open', 'done', 'closed'])),
    movedOn,
  );
  at(
    'Billed when closed, held while open',
    () => papersDesign(jobsWith(['closed'], ['open'])),
    lost(['finish', 'close'], []),
  );
  at(
    'Billed when done, closed before it is issued',
    () => papersDesign(jobsWith(['done'])),
    lost(['finish'], ['close']),
  );
  at(
    'Lines named by what they chose',
    () => papersDesign(namedJobs(false)),
    named,
  );
  at(
    'A check that asks for the opposite',
    () =>
      papersDesign([
        ...wickJobs(true),
        signOf('wick_jobs_lines', 'amount', 'lessThan'),
        ...oilPapers(),
        signOf('oil_paid', 'amount', 'lessThan'),
      ]),
    opposed,
  );
  at(
    'Other currencies, the bank, closed books',
    () => papersDesign(wickPapers()),
    abroad,
  );
  at(
    'An account that is kept for another company',
    () =>
      papersDesign(
        eachLineSays(
          wickPapers().filter(
            (one) => !JSON.stringify(one).includes('wick_bank'),
          ),
        ),
      ),
    keptAccount,
  );
  at(
    'Clerks, papers',
    () =>
      clerksOf(
        papersDesign([...oilPapers(), ...oilCredits(), ...wickJobs(true)]),
        ...([PAPER_ACTS, PAPER_LESS] as const),
      ),
    clerks,
  );
  at(
    'Keepers, goods that come in',
    () =>
      clerksOf(papersDesign(wickGoods(true)), [RECEIVES], {
        [RECEIVES]: ['inventory_movement_read'],
      }),
    keepers,
  );
  at(
    'Keepers, goods sent back',
    () =>
      clerksOf(goodsBillsDesign(true), [BACK], {
        [BACK]: ['inventory_movement_read'],
      }),
    backKeeper,
  );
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
