/**
 * SAY-LEDGER: what the ledger states of its own acts, pressed on the company:
 * the first day of the books, accounts, closing and opening, the bank, things
 * that are kept; and a journal that is typed by hand, with its opposite. With
 * everything there an act goes; without each thing it is refused, by the code
 * that the statement gives.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import pg from 'pg';

import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { repeatingJournals } from '../../packages/postgres-provider/src/repeating-journals.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireBase } from '../helpers/company-rule-fixture.js';
import {
  costs,
  guarded,
  ledgerDesign,
  repeating,
} from '../helpers/config-ledger.js';
import { id } from '../helpers/config-made-up.js';
import {
  atTheLedger,
  type LedgerDesk,
} from '../helpers/config-ledger-world.js';

const DAY = '2026-06-01';
type Line = readonly [
  account: string,
  side: 'debit' | 'credit',
  amount: string,
];
const PAIR: readonly Line[] = [
  ['6000', 'debit', '40'],
  ['1000', 'credit', '40'],
];
/** A journal by hand; it stands ready. */
async function journal(
  { driver, at }: LedgerDesk,
  lines: readonly Line[] = PAIR,
  values: Readonly<Record<string, string>> = {},
): Promise<string> {
  const recordId = randomUUID();
  const { kind = 'manual', ...more } = values;
  const press = async (act: string, input: object) =>
    assert.equal(
      await driver.invoke(
        driver.owner(),
        id(`operation.bookkeeping_draft${act}`),
        input as never,
        false,
      ),
      'succeeded',
      act,
    );
  await press('_create', {
    ...{ recordId, legalEntityId: COMPANY, relations: {} },
    values: Object.fromEntries([
      [
        id('field.bookkeeping_draft_kind'),
        id(`option.bookkeeping_draft_kind_${kind}`),
      ],
      ...Object.entries({ currency: 'CAD', date: DAY, ...more }).map(
        ([key, one]) => [id(`field.bookkeeping_draft_${key}`), one],
      ),
    ]),
  });
  for (const [n, [account, side, amount]] of lines.entries())
    await press('_line_create', {
      ...{ recordId: randomUUID(), legalEntityId: COMPANY },
      values: {
        [id('field.bookkeeping_draft_line_number')]: String(n + 1),
        [id('field.bookkeeping_draft_line_account_code')]: account,
        [id('field.bookkeeping_draft_line_side')]: id(
          `option.bookkeeping_draft_line_side_${side}`,
        ),
        [id('field.bookkeeping_draft_line_amount')]: amount,
      },
      relations: { [id('relation.bookkeeping_draft_line_draft')]: recordId },
    });
  const { revision } = await at.world.read('bookkeeping_draft', recordId);
  await press('_ready', { recordId, expectedRevision: revision });
  return recordId;
}
const POST = id('operation.bookkeeping_draft_post');
const post = async (
  { driver, at }: LedgerDesk,
  recordId: string,
  says?: Readonly<Record<string, string>>,
) =>
  driver.invoke(
    driver.owner(),
    POST,
    {
      recordId,
      expectedRevision: (await at.world.read('bookkeeping_draft', recordId))
        .revision,
      ...(says ? { arguments: says } : {}),
    },
    false,
  );
type BackOn = readonly [
  what: string,
  recordId: string,
  day: string,
  code: string | null,
];
/** A posted journal turned back on a day, as its page does it. */
const turnedBack = async (
  desk: LedgerDesk,
  ...[what, recordId, day, code]: BackOn
) => {
  const [plan] = await desk.books.trusted([
    'SELECT digest FROM north_star_internal.ledger_turn_back_plan($1,$2,$3,$4::date)',
    [COMPANY, id('entity.bookkeeping_draft'), recordId, day],
  ]);
  desk.met(
    what,
    `turnBack ${POST}`,
    await post(desk, recordId, {
      reversalDigest: String(plan!.digest),
      reverseOn: day,
    }),
    code,
  );
};
/** An account switched off on its own page, or on again. */
const turned =
  (active: 'yes' | 'no') =>
  async ({ books, company }: LedgerDesk, code: string) => {
    const [one] = await books.trusted([
      `SELECT split_part(kind_role_id, 'role.', 2) AS kind, label FROM platform.ledger_accounts WHERE account_code = $1`,
      [code],
    ]);
    const { kind, label } = one as { kind: string; label: string };
    assert.equal(
      await company('account_put', {
        ...{ code, kind, label, active, expectedLabel: label },
        expectedActive: active === 'yes' ? 'no' : 'yes',
      }),
      'succeeded',
    );
  };
const [switchedOff, switchedOn] = [turned('no'), turned('yes')];
const accounts = async (
  { books }: LedgerDesk,
  all: Readonly<Record<string, string>>,
) => {
  for (const [code, kind] of Object.entries(all))
    await books.account(kind, code);
};

atTheLedger('A journal by hand', hireBase, async (desk) => {
  const { books, met } = desk;
  const tried = async (
    what: string,
    code: string | null,
    lines?: readonly Line[],
    values?: Readonly<Record<string, string>>,
  ) => {
    const one = await journal(desk, lines, values);
    met(what, POST, await post(desk, one), code);
    return one;
  };
  await books.trusted([
    'SELECT north_star_internal.ledger_provision_company($1)',
    [COMPANY],
  ]);
  await accounts(desk, {
    ...{ '1000': 'cash', '1200': 'receivable', '2000': 'payable' },
    ...{ '2100': 'accrued_liability', '6000': 'expense', '6100': 'expense' },
    '2200': 'tax_payable',
  });
  await tried('no books yet', 'ledger.booksNotStarted');
  await books.start('2026-01-01');
  await books.home('CAD');
  const first = await tried('all there', null);
  await tried('a day to come', null, PAIR, { date: '2031-01-01' });
  await tried('an opening', 'ledger.openingNotYet', PAIR, { kind: 'opening' });
  await tried('one line', 'ledger.lineCount', [PAIR[0]!]);
  await tried('sides that differ', 'ledger.unbalanced', [
    PAIR[0]!,
    ['1000', 'credit', '39'],
  ]);
  await tried('an amount of nothing', 'ledger.amountNotPositive', [
    ...PAIR,
    ['6000', 'debit', '0'],
  ]);
  await tried('half a cent', 'ledger.unrepresentableAmount', [
    ['6000', 'debit', '1.005'],
    ['1000', 'credit', '1.005'],
  ]);
  const to = (account: string): readonly Line[] => [
    [account, 'debit', '40'],
    PAIR[1]!,
  ];
  await tried('no such account', 'ledger.accountUnavailable', to('9999'));
  await books.retire('6100');
  await tried('an account that is off', 'ledger.accountInactive', to('6100'));
  await tried('what customers owe', 'ledger.controlRoleRefused', to('1200'));
  await tried('what is owed', 'ledger.controlRoleRefused', to('2000'));
  await books.trusted([
    `INSERT INTO platform.ledger_origin_accounts SELECT tenant_id, environment_id, company_id, account_id FROM platform.ledger_accounts
      WHERE (tenant_id, environment_id) = (:scope) AND account_code = '2100'`,
    [],
  ]);
  await tried('the account of stock', 'ledger.originClaimRequired', to('2100'));
  await tried('before the books', 'ledger.beforeBooksStart', PAIR, {
    date: '2025-12-31',
  });
  await tried('a currency nobody has', 'ledger.unknownCurrency', PAIR, {
    currency: 'XYZ',
  });
  await tried('another currency', 'ledger.currencyNotSetUp', PAIR, {
    currency: 'USD',
  });
  await tried('its own opposite', 'ledger.reverseOnNeedsReview', PAIR, {
    reverse_on: '2026-07-01',
  });
  await tried('its opposite that very day', 'ledger.reverseOnNotAfter', PAIR, {
    reverse_on: DAY,
  });

  await books.trusted([
    `INSERT INTO platform.tax_components(tenant_id,environment_id,component_id,jurisdiction_id,label)
     VALUES (:scope,'a-tax','ca','A tax')`,
    [],
  ]);
  await books.trusted([
    `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,qualifier,account_id)
     SELECT tenant_id,environment_id,company_id,kind_role_id,'a-tax',account_id FROM platform.ledger_accounts
      WHERE (tenant_id,environment_id)=(:scope) AND account_code='2200'`,
    [],
  ]);
  await tried('the account of a tax', 'ledger.handTaxNoPlace', to('2200'));

  // Turned back on a day that somebody names.
  const back = (...[what, one, day, code]: BackOn) =>
    turnedBack(desk, what, one, day, code);
  await back(
    'a day before it',
    first,
    '2026-05-31',
    'ledger.reversalBeforeEntry',
  );
  await back('a day to come', first, '2031-01-01', 'ledger.reversalNotDue');
  await back('all there', first, '2026-06-02', null);
  await back('a second time', first, '2026-06-02', 'ledger.reversalPosted');
  const second = await tried('all there', null);
  // Only a journal for a job says such a day itself; here it is written down.
  const named = await tried('all there', null);
  await books.trusted([
    `INSERT INTO platform.ledger_scheduled_reversals (tenant_id, environment_id, company_id, original_entry_id, currency_code, reverse_on, state)
     SELECT tenant_id, environment_id, company_id, entry_id, currency_code, '2026-06-20', 'due' FROM platform.ledger_entries WHERE record_id = $1`,
    [named],
  ]);
  await back(
    'a day is named already',
    named,
    '2026-06-10',
    'ledger.reversalNamed',
  );
  const third = await tried('all there', null);
  const late = await journal(desk);
  await books.close('2026-06-30');
  met('a closed month', POST, await post(desk, late), 'ledger.closedBooks');
  await back('a closed month', second, '2026-06-30', 'ledger.closedBooks');
  await back('after that month', second, '2026-07-01', null);
  await books.noCalendar();
  await back('no calendar', third, '2026-07-01', 'calendar.undeclared');
  await tried('a journal without a calendar', null, PAIR, {
    date: '2026-07-02',
  });
});

atTheLedger('The first day, accounts and closing', hireBase, async (desk) => {
  const { act, emptied, books } = desk;
  const ACCOUNT = {
    code: '9901',
    kind: 'expense',
    label: 'Costs',
    active: 'yes',
  };
  const NEW = { expectedLabel: '', expectedActive: '' };
  const CHART = { starter: 'canada', version: '3', jurisdiction: 'CA' };
  await act(
    'no books yet',
    'account_put',
    { ...ACCOUNT, ...NEW },
    'ledger.booksNotStarted',
  );
  await act(
    'no books yet',
    'chart_setup',
    CHART,
    'ledger.chartBeforeBooksStart',
  );
  await act(
    'no books yet',
    'books_close',
    { date: '2026-01-31', expectedPrior: '', span: 'period' },
    'ledger.booksNotStarted',
  );
  await act(
    'no books yet',
    'books_reopen',
    { date: '2026-01-31', expectedPrior: '', reason: 'x' },
    'ledger.booksNotStarted',
  );
  await emptied(
    'books_start_set',
    { date: '2026-01-01' },
    { date: 'ledger.invalidEntry' },
  );
  await act(
    'all there',
    'books_start_set',
    { date: '2026-01-01', expectedPrior: '' },
    null,
  );
  await act(
    'the day as it was',
    'books_start_set',
    { date: '2026-02-01', expectedPrior: '' },
    'ledger.priorChanged',
  );
  await act(
    'another day',
    'books_start_set',
    { date: '2026-01-15', expectedPrior: '2026-01-01' },
    null,
  );
  await act(
    'and back',
    'books_start_set',
    { date: '2026-01-01', expectedPrior: '2026-01-15' },
    null,
  );

  await emptied('account_put', ACCOUNT);
  await act('all there', 'account_put', { ...ACCOUNT, ...NEW }, null);
  await act(
    'a number that is there',
    'account_put',
    { ...ACCOUNT, ...NEW },
    'ledger.priorChanged',
  );
  await act(
    'another kind',
    'account_put',
    { ...ACCOUNT, kind: 'cash', expectedLabel: 'Costs', expectedActive: 'yes' },
    'ledger.accountKindFixed',
  );
  await act(
    'a kind nobody has',
    'account_put',
    { ...ACCOUNT, ...NEW, code: '9902', kind: 'lamp' },
    'ledger.unknownAccountKind',
  );
  await act(
    'another name',
    'account_put',
    {
      ...ACCOUNT,
      label: 'Lamp costs',
      expectedLabel: 'Costs',
      expectedActive: 'yes',
    },
    null,
  );
  await act(
    'all there',
    'account_put',
    { ...ACCOUNT, ...NEW, code: '9903', kind: 'cash' },
    null,
  );
  const EMPTY = {
    ...{ bankAccountId: '9903', currency: 'CAD' },
    ...{ periodStart: '2026-01-01', periodEnd: '2026-01-31' },
    ...{ openingBalance: '0', closingBalance: '0' },
    statementCsv: 'Date,Amount,Description\n',
  };
  await act('a statement of nothing', 'bank_statement', EMPTY, null);
  await act(
    'a bank statement is there',
    'books_start_set',
    { date: '2026-01-15', expectedPrior: '2026-01-01' },
    'ledger.booksStartUsed',
  );
  await act(
    'all there',
    'bank_discard',
    { bankAccountId: '9903', reason: 'x' },
    null,
  );
  await emptied('chart_setup', CHART);
  await act(
    'a version nobody has',
    'chart_setup',
    { ...CHART, version: '99' },
    'ledger.unknownStarter',
  );
  await act('all there', 'chart_setup', CHART, null);
  await act('a second time', 'chart_setup', CHART, 'ledger.chartCodeTaken');

  const own = (
    await books.trusted([
      "SELECT account_code AS code FROM platform.ledger_accounts WHERE kind_role_id LIKE '%role.expense' ORDER BY 1 LIMIT 2",
      [],
    ])
  ).map(({ code }, n): Line => [String(code), n ? 'debit' : 'credit', '40']);
  desk.met('all there', POST, await post(desk, await journal(desk, own)), null);
  await act(
    'something is booked',
    'books_start_set',
    { date: '2026-02-01', expectedPrior: '2026-01-01' },
    'ledger.booksStartLocked',
  );

  const close = (
    date: string,
    expectedPrior = '',
    more: Record<string, string> = {},
  ) => ({ date, expectedPrior, span: 'period', ...more });
  await emptied(
    'books_close',
    { date: '2026-01-31' },
    { date: 'ledger.invalidEntry' },
  );
  await act(
    'a day to come',
    'books_close',
    close('2031-01-31'),
    'ledger.closeFuture',
  );
  await act(
    'before the books',
    'books_close',
    close('2025-06-30'),
    'ledger.closeBeforeBooksStart',
  );
  await act(
    'no end of a year',
    'books_close',
    close('2026-01-31', '', { span: 'year' }),
    'ledger.closeNotYearEnd',
  );
  await act(
    'papers agreed to that are none',
    'books_close',
    close('2026-01-31', '', { acknowledged: 'a'.repeat(64) }),
    'ledger.closeExceptionsChanged',
  );
  await act('all there', 'books_close', close('2026-01-31'), null);
  await act(
    'the day as it was',
    'books_close',
    close('2026-02-28'),
    'ledger.closePriorChanged',
  );
  await act(
    'the same day',
    'books_close',
    close('2026-01-31', '2026-01-31'),
    'ledger.closeNotForward',
  );
  await act(
    'the next month',
    'books_close',
    close('2026-02-28', '2026-01-31'),
    null,
  );
  await emptied(
    'books_reopen',
    { date: '2026-01-31', expectedPrior: '2026-02-28', reason: 'x' },
    {
      ...{ date: 'ledger.invalidEntry', reason: 'ledger.reopenReasonRequired' },
      expectedPrior: 'ledger.closePriorChanged',
    },
  );
  await act(
    'the day as it was',
    'books_reopen',
    { date: '2026-01-31', expectedPrior: '2026-01-31', reason: 'x' },
    'ledger.closePriorChanged',
  );
  await act(
    'no reason',
    'books_reopen',
    { date: '2026-01-31', expectedPrior: '2026-02-28', reason: '' },
    'ledger.reopenReasonRequired',
  );
  await act(
    'a later day',
    'books_reopen',
    { date: '2026-03-31', expectedPrior: '2026-02-28', reason: 'x' },
    'ledger.reopenNotBack',
  );
  await act(
    'all there',
    'books_reopen',
    {
      date: '2026-01-31',
      expectedPrior: '2026-02-28',
      reason: 'A bill came late',
    },
    null,
  );
  await books.noCalendar();
  await act(
    'no calendar',
    'books_close',
    close('2026-02-28', '2026-01-31'),
    'calendar.undeclared',
  );
  await act(
    'no calendar',
    'books_reopen',
    { date: '2026-01-15', expectedPrior: '2026-01-31', reason: 'x' },
    null,
  );
});

atTheLedger(
  'The bank',
  () => ledgerDesign(guarded()),
  async (desk) => {
    const { act, emptied, books, make } = desk;
    await books.start('2026-01-01');
    await books.home('CAD');
    const STATEMENT = {
      ...{ bankAccountId: '1000', currency: 'CAD' },
      ...{ periodStart: '2026-06-01', periodEnd: '2026-06-30' },
      ...{ openingBalance: '0', closingBalance: '74.75' },
      statementCsv:
        'Date,Amount,Description\n2026-06-03,60.00,Deposit\n2026-06-04,15.00,Lamp\n2026-06-30,-0.25,Fee\n',
    };
    await act('no account', 'bank_statement', STATEMENT, 'bank.accountUnknown');
    await act(
      'no account',
      'bank_deposit',
      { date: DAY, bankAccountId: '1000', receipts: '1:1', expectedTotal: '1' },
      'bank.accountUnknown',
    );
    await accounts(desk, {
      ...{
        '1000': 'cash',
        '4900': 'other_income',
        '6000': 'expense',
        '6100': 'bank_fees',
      },
      ...{ '1001': 'cash', '1002': 'cash', '6900': 'other_expense' },
      ...{ '1003': 'cash', '1004': 'cash' },
    });
    await books.named('undeposited_funds', '1050');
    await books.named('revenue', '4000');
    const entry = async (lines: readonly Line[], date = DAY) => {
      const one = await journal(desk, lines, { date });
      assert.equal(await post(desk, one), 'succeeded');
      return (await books.numbersOf(one))[0]!;
    };
    // What came in and waits: of a paper or of a rule, and of no journal by hand.
    const came = async (amount: string, day = DAY) => {
      const one = await make('lamp_till', {
        ...{ name: 'Lamp', currency: 'CAD', day, amount },
      });
      await desk.does('all there', 'lamp_till', 'book', one, null);
      return (await books.numbersOf(one))[0]!;
    };
    const [one, two, late] = [
      await came('40'),
      await came('20'),
      await came('5', '2026-06-20'),
    ];
    const costs = await entry([
      ['6000', 'debit', '7'],
      ['4000', 'credit', '7'],
    ]);

    // Money that goes to the bank.
    const deposit = (
      receipts: string,
      expectedTotal: string,
      more: Record<string, string> = {},
    ) => ({
      ...{ date: '2026-06-02', bankAccountId: '1000', receipts, expectedTotal },
      ...more,
    });
    await emptied('bank_deposit', deposit(`${one}:1`, '40.00'), {});
    await act(
      'no bank account',
      'bank_deposit',
      deposit(`${one}:1`, '40.00', { bankAccountId: '6000' }),
      'bank.accountNotBank',
    );
    await act(
      'no such entry',
      'bank_deposit',
      deposit('999:1', '40.00'),
      'bank.amountInvalid',
    );
    await act(
      'no money that waits',
      'bank_deposit',
      deposit(`${costs}:1`, '7.00'),
      'bank.notUndepositedReceipt',
    );
    await act(
      'a day before it',
      'bank_deposit',
      deposit(`${late}:1`, '5.00'),
      'bank.depositBeforeReceipt',
    );
    await act(
      'a line that this entry does not have',
      'bank_deposit',
      deposit(`${one}:1, ${two}:9`, '40.00'),
      'bank.receiptUnavailable',
    );
    await switchedOff(desk, '1050');
    await act(
      'the account where it waits is off',
      'bank_deposit',
      deposit(`${one}:1`, '40.00'),
      'ledger.accountInactive',
    );
    await switchedOn(desk, '1050');
    await act(
      'another total',
      'bank_deposit',
      deposit(`${one}:1`, '41.00'),
      'bank.depositTotalChanged',
    );
    await act(
      'all there',
      'bank_deposit',
      deposit(`${one}:1, ${two}:1`, '60.00'),
      null,
    );
    await act(
      'in a deposit already',
      'bank_deposit',
      deposit(`${one}:1`, '40.00'),
      'bank.receiptAlreadyDeposited',
    );
    const standing = async () =>
      String(
        (
          await books.trusted([
            `SELECT x.entry_number::text AS n FROM platform.bank_deposits d JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id) ORDER BY x.entry_number DESC LIMIT 1`,
            [],
          ])
        )[0]!.n,
      );
    const undo = (depositId: string, date = '2026-06-10') => ({
      depositId,
      date,
      reason: 'Slip lost',
    });
    const first = await standing();
    await emptied('bank_deposit_void', undo(first), {
      reason: 'bank.reasonRequired',
    });
    await act(
      'no such deposit',
      'bank_deposit_void',
      undo('999'),
      'bank.depositUnavailable',
    );
    await act(
      'a day before it',
      'bank_deposit_void',
      undo(first, DAY),
      'bank.voidBeforeDeposit',
    );
    await switchedOff(desk, '1050');
    await act(
      'the account where it waited is off',
      'bank_deposit_void',
      undo(first),
      'bank.accountRetired',
    );
    await switchedOn(desk, '1050');
    await act('all there', 'bank_deposit_void', undo(first), null);
    await act(
      'void already',
      'bank_deposit_void',
      undo(first),
      'bank.depositVoided',
    );
    await act(
      'all there again',
      'bank_deposit',
      deposit(`${one}:1, ${two}:1`, '60.00'),
      null,
    );
    const stands = await standing();

    // A statement, its lines, and the end of the month.
    const ACCOUNT = { bankAccountId: '1000' };
    await act(
      'no statement',
      'bank_match',
      { ...ACCOUNT, pairs: `1=${stands}` },
      'bank.reconciliationUnavailable',
    );
    await act(
      'no statement',
      'bank_line_post',
      { ...ACCOUNT, statementLine: '3', accountId: '6100' },
      'bank.reconciliationUnavailable',
    );
    await act(
      'no statement',
      'bank_complete',
      ACCOUNT,
      'bank.reconciliationUnavailable',
    );
    await act(
      'no statement',
      'bank_reopen',
      { ...ACCOUNT, reason: 'x' },
      'bank.reconciliationUnavailable',
    );
    await act(
      'no statement',
      'bank_discard',
      { ...ACCOUNT, reason: 'x' },
      'bank.reconciliationUnavailable',
    );
    await emptied('bank_statement', STATEMENT, {
      statementCsv: 'bank.statementDoesNotAddUp',
    });
    await act(
      'no bank account',
      'bank_statement',
      { ...STATEMENT, bankAccountId: '6000' },
      'bank.accountNotBank',
    );
    await act(
      'the end before the start',
      'bank_statement',
      { ...STATEMENT, periodEnd: '2026-05-31' },
      'bank.periodInvalid',
    );
    await act(
      'a line of another month',
      'bank_statement',
      { ...STATEMENT, periodStart: '2026-07-01', periodEnd: '2026-07-31' },
      'bank.statementLineInvalid',
    );
    await act(
      'a sum that is off',
      'bank_statement',
      { ...STATEMENT, closingBalance: '74.76' },
      'bank.statementDoesNotAddUp',
    );
    await act('all there', 'bank_statement', STATEMENT, null);
    await act(
      'one is open',
      'bank_statement',
      STATEMENT,
      'bank.reconciliationOpen',
    );
    await act(
      'nothing chosen',
      'bank_match',
      { ...ACCOUNT, pairs: '' },
      'ledger.invalidOperation',
    );
    await act(
      'no account said',
      'bank_match',
      { bankAccountId: '', pairs: `1=${stands}` },
      'ledger.invalidOperation',
    );
    await act(
      'no such line',
      'bank_match',
      { ...ACCOUNT, pairs: `9=${stands}` },
      'bank.statementLineUnavailable',
    );
    await act(
      'no such entry',
      'bank_match',
      { ...ACCOUNT, pairs: '1=999' },
      'bank.entryUnknown',
    );
    await act(
      'an entry that is on no bank account',
      'bank_match',
      { ...ACCOUNT, pairs: `1=${costs}` },
      'bank.entryUnavailable',
    );
    for (const [name, more] of [
      ['bank_match', { pairs: `1=${stands}` }],
      ['bank_complete', {}],
      ['bank_reopen', { reason: 'x' }],
      ['bank_discard', { reason: 'x' }],
    ] as const)
      await act(
        'no such account',
        name,
        { bankAccountId: '9999', ...more },
        'bank.accountUnknown',
      );
    await act(
      'a void deposit',
      'bank_match',
      { ...ACCOUNT, pairs: `1=${first}` },
      'bank.depositVoided',
    );
    await act(
      'another amount',
      'bank_match',
      { ...ACCOUNT, pairs: `2=${stands}` },
      'bank.amountMismatch',
    );
    await act(
      'all there',
      'bank_match',
      { ...ACCOUNT, pairs: `1=${stands}` },
      null,
    );
    await act(
      'matched already',
      'bank_match',
      { ...ACCOUNT, pairs: `1=${stands}` },
      'bank.statementLineMatched',
    );
    await act(
      'its deposit',
      'bank_deposit_void',
      undo(stands),
      'bank.depositReconciled',
    );
    await act(
      'the entry is matched',
      'bank_match',
      { ...ACCOUNT, pairs: `2=${stands}` },
      'bank.entryAlreadyMatched',
    );
    const after = await entry(
      [
        ['1000', 'debit', '15'],
        ['4000', 'credit', '15'],
      ],
      '2026-07-05',
    );
    await act(
      'an entry after the month',
      'bank_match',
      { ...ACCOUNT, pairs: `2=${after}` },
      'bank.entryAfterPeriod',
    );
    await act(
      'what is not matched taken back',
      'bank_match',
      { ...ACCOUNT, unmatch: '2' },
      'bank.notMatched',
    );
    await act('taken back', 'bank_match', { ...ACCOUNT, unmatch: '1' }, null);
    await act(
      'and again',
      'bank_match',
      { ...ACCOUNT, pairs: `1=${stands}` },
      null,
    );
    const FEE = { ...ACCOUNT, statementLine: '3', accountId: '6100' };
    await emptied('bank_line_post', FEE, {});
    await act(
      'no such line',
      'bank_line_post',
      { ...FEE, statementLine: '9' },
      'bank.statementLineUnavailable',
    );
    await act(
      'no such account',
      'bank_line_post',
      { ...FEE, accountId: '9999' },
      'bank.accountUnknown',
    );
    await act(
      'a fee as income',
      'bank_line_post',
      { ...FEE, accountId: '4900' },
      'bank.feeAccountRefused',
    );
    await act(
      'interest as a cost',
      'bank_line_post',
      { ...FEE, statementLine: '2' },
      'bank.interestAccountRefused',
    );
    await switchedOff(desk, '6100');
    await act(
      'the account of the fee is off',
      'bank_line_post',
      FEE,
      'bank.feeAccountRefused',
    );
    await switchedOn(desk, '6100');
    await switchedOff(desk, '1000');
    await act(
      'the bank account is off',
      'bank_line_post',
      FEE,
      'bank.accountNotBank',
    );
    await act(
      'the bank account is off',
      'bank_complete',
      ACCOUNT,
      'bank.accountNotBank',
    );
    await switchedOn(desk, '1000');
    await act('all there', 'bank_line_post', FEE, null);
    await act(
      'booked already',
      'bank_line_post',
      FEE,
      'bank.statementLineMatched',
    );
    await act(
      'its fee is booked',
      'bank_discard',
      { ...ACCOUNT, reason: 'x' },
      'bank.postedLinesBound',
    );
    await act(
      'no account said',
      'bank_complete',
      { bankAccountId: '' },
      'ledger.invalidOperation',
    );
    await act(
      'a line is left',
      'bank_complete',
      ACCOUNT,
      'bank.statementLinesUnmatched',
    );
    await act(
      'all there',
      'bank_line_post',
      { ...FEE, statementLine: '2', accountId: '4900' },
      null,
    );
    await act(
      'two that are booked, taken back at once',
      'bank_match',
      { ...ACCOUNT, unmatch: '2,3' },
      'bank.onePostedLinePerStep',
    );
    await switchedOff(desk, '6100');
    await act(
      'the account of the fee is off',
      'bank_match',
      { ...ACCOUNT, unmatch: '3' },
      'ledger.accountInactive',
    );
    await switchedOn(desk, '6100');
    // A journal by hand is a paper too that can stand on a line.
    const beside = await journal(desk, [
      ['1000', 'debit', '3'],
      ['4000', 'credit', '3'],
    ]);
    await books.trusted([
      `INSERT INTO platform.bank_line_papers (tenant_id, environment_id, company_id, line_id, entity_id, record_id, added_by, added_key)
       SELECT l.tenant_id, l.environment_id, l.company_id, l.line_id, $1, $2, gen_random_uuid(), gen_random_uuid() FROM platform.bank_lines l
        WHERE (l.tenant_id, l.environment_id) = (:scope) AND l.live AND l.amount = -25`,
      [id('entity.bookkeeping_draft'), beside],
    ]);
    desk.met(
      'on a line that is booked',
      POST,
      await post(desk, beside),
      'bank.paperLineBooked',
    );
    await act(
      'nobody read it',
      'bank_complete',
      ACCOUNT,
      'bank.outstandingConfirmationRequired',
    );
    const finish = async (account = '1000') => {
      const [read] = await books.trusted([
        `SELECT north_star_internal.bank_review_token(r, north_star_internal.bank_outstanding(r, '[]')) AS token,
              north_star_internal.bank_figures(r, north_star_internal.bank_outstanding(r, '[]')) AS figures
         FROM platform.bank_reconciliations r
         JOIN platform.ledger_accounts a ON (a.company_id, a.account_id) = (r.company_id, r.bank_account_id)
        WHERE r.state = 'open' AND a.account_code = $1`,
        [account],
      ]);
      const figures = read!.figures as Record<string, unknown>;
      return {
        ...ACCOUNT,
        expectedOutstandingCount: String(figures.outstandingItems),
        expectedOutstandingTotal: (Number(figures.outstanding) / 100).toFixed(
          2,
        ),
        expectedReview: String(read!.token),
      };
    };
    await act('all there', 'bank_complete', await finish(), null);
    await act(
      'a finished one',
      'bank_match',
      { ...ACCOUNT, unmatch: '1' },
      'bank.reconciliationUnavailable',
    );
    const JULY = {
      ...STATEMENT,
      periodStart: '2026-07-01',
      periodEnd: '2026-07-31',
      openingBalance: '74.75',
      closingBalance: '73.75',
      statementCsv: 'Date,Amount,Description\n2026-07-02,-1.00,Lamp\n',
    };
    await act(
      'days that are done',
      'bank_statement',
      { ...JULY, periodStart: '2026-06-15' },
      'bank.periodOverlaps',
    );
    await act(
      'another start',
      'bank_statement',
      { ...JULY, openingBalance: '1', closingBalance: '0' },
      'bank.openingMismatch',
    );
    await act('all there', 'bank_statement', JULY, null);
    await act(
      'a later one stands on it',
      'bank_reopen',
      { ...ACCOUNT, reason: 'x' },
      'bank.laterReconciliationExists',
    );
    await emptied(
      'bank_discard',
      { ...ACCOUNT, reason: 'Wrong file' },
      { reason: 'bank.reasonRequired' },
    );
    await act(
      'all there',
      'bank_discard',
      { ...ACCOUNT, reason: 'Wrong file' },
      null,
    );
    await emptied(
      'bank_reopen',
      { ...ACCOUNT, reason: 'A line was wrong' },
      { reason: 'bank.reasonRequired' },
    );
    await act(
      'all there',
      'bank_reopen',
      { ...ACCOUNT, reason: 'A line was wrong' },
      null,
    );
    // Money at the bank that no entry says: an account of its own.
    const OTHER = {
      ...STATEMENT,
      bankAccountId: '1001',
      openingBalance: '5',
      closingBalance: '4',
      statementCsv: 'Date,Amount,Description\n2026-06-03,-1.00,Fee\n',
    };
    await act('all there', 'bank_statement', OTHER, null);
    await act(
      'all there',
      'bank_line_post',
      { ...FEE, bankAccountId: '1001', statementLine: '1' },
      null,
    );
    await act(
      'more at the bank than in the books',
      'bank_complete',
      { bankAccountId: '1001' },
      'bank.differenceNotZero',
    );
    const THIRD = { ...OTHER, bankAccountId: '1002' };
    await act('all there', 'bank_statement', THIRD, null);

    // A journal that a line of the bank shows, and that month finished.
    const own = await journal(desk, [
      ['1003', 'debit', '15'],
      ['4900', 'credit', '15'],
    ]);
    assert.equal(await post(desk, own), 'succeeded');
    const FOURTH = { bankAccountId: '1003' };
    await act(
      'all there',
      'bank_statement',
      {
        ...{ ...STATEMENT, ...FOURTH, closingBalance: '15.00' },
        statementCsv: 'Date,Amount,Description\n2026-06-03,15.00,Lamp\n',
      },
      null,
    );
    const [shown] = await books.numbersOf(own);
    await act(
      'all there',
      'bank_match',
      { ...FOURTH, pairs: `1=${shown!}` },
      null,
    );
    await turnedBack(
      desk,
      'matched with the bank',
      own,
      '2026-07-01',
      'bank.entryMatched',
    );
    await act(
      'all there',
      'bank_complete',
      { ...(await finish('1003')), ...FOURTH },
      null,
    );
    await turnedBack(
      desk,
      'in a finished bank month',
      own,
      '2026-06-30',
      'bank.entryFinished',
    );
    await turnedBack(desk, 'after that month', own, '2026-07-01', null);
    // The statement is taken without a word; its line cannot be booked then.
    const EARLY = { bankAccountId: '1004' };
    await act(
      'it begins before the books',
      'bank_statement',
      {
        ...{ ...STATEMENT, ...EARLY, closingBalance: '-0.25' },
        ...{ periodStart: '2025-12-15', periodEnd: '2026-01-14' },
        statementCsv: 'Date,Amount,Description\n2025-12-28,-0.25,Fee\n',
      },
      null,
    );
    await act(
      'a fee from before the books',
      'bank_line_post',
      { ...FEE, ...EARLY, statementLine: '1' },
      'ledger.beforeBooksStart',
    );
    await books.close('2026-06-30');
    const closed = 'ledger.closedBooks';
    await act(
      'a closed month',
      'bank_deposit',
      deposit(`${late}:1`, '5.00', { date: '2026-06-21' }),
      closed,
    );
    await act(
      'a closed month',
      'bank_line_post',
      { ...FEE, bankAccountId: '1002', statementLine: '1' },
      closed,
    );
    await act(
      'a fee booked in a closed month',
      'bank_match',
      { ...ACCOUNT, unmatch: '3' },
      closed,
    );
    await act(
      'a match in a closed month',
      'bank_match',
      { ...ACCOUNT, unmatch: '1' },
      null,
    );
    await act('a closed month', 'bank_deposit_void', undo(stands), closed);
    await books.retire('1000');
    await act(
      'an account that is off',
      'bank_deposit_void',
      undo(stands, '2026-07-01'),
      'bank.accountRetired',
    );
    await books.trusted([
      "UPDATE platform.ledger_accounts SET active=true WHERE (tenant_id,environment_id)=(:scope) AND account_code='1000'",
      [],
    ]);
    await books.noCalendar();
    await act(
      'no calendar',
      'bank_deposit',
      deposit(`${late}:1`, '5.00', { date: '2026-07-01' }),
      null,
    );
    await act(
      'no calendar',
      'bank_deposit_void',
      undo(stands, '2026-07-01'),
      null,
    );
  },
);

atTheLedger('Things that are kept', hireBase, async (desk) => {
  const { act, emptied, books } = desk;
  await books.start('2026-01-01');
  await books.home('CAD');
  await accounts(desk, {
    ...{ '1000': 'cash', '1500': 'fixed_asset', '6000': 'expense' },
    ...{ '4900': 'other_income' },
  });
  const CHOSEN = {
    accumulatedAccountCode: '1590',
    expenseAccountCode: '6000',
    disposalAccountCode: '4900',
  };
  await act(
    'no such account',
    'fixed_asset_accounts',
    CHOSEN,
    'fixedAsset.accountUnknown',
  );
  await accounts(desk, { '1590': 'accumulated_depreciation' });
  const records = new Map<string, string>();
  const bought = async (amount: string, date = '2026-02-10') => {
    const one = await journal(
      desk,
      [
        ['1500', 'debit', amount],
        ['1000', 'credit', amount],
      ],
      { date },
    );
    assert.equal(await post(desk, one), 'succeeded');
    const number = (await books.numbersOf(one))[0]!;
    records.set(number, one);
    return number;
  };
  const press = await bought('1200');
  const TERMS = {
    description: 'A press',
    entryNumber: press,
    lineNumber: '1',
    inService: '2026-02-10',
    lifeMonths: '12',
    residual: '0',
  };
  await act(
    'no accounts chosen',
    'fixed_asset_register',
    TERMS,
    'fixedAsset.accountsNotSet',
  );
  const none = 'fixedAsset.accountUnknown';
  await emptied('fixed_asset_accounts', CHOSEN, {
    accumulatedAccountCode: none,
    expenseAccountCode: none,
    disposalAccountCode: none,
  });
  await act(
    'an account of another kind',
    'fixed_asset_accounts',
    { ...CHOSEN, accumulatedAccountCode: '1500' },
    'fixedAsset.accountRefused',
  );
  await act(
    'one account for both',
    'fixed_asset_accounts',
    { ...CHOSEN, disposalAccountCode: '6000' },
    'fixedAsset.accountRefused',
  );
  await accounts(desk, { '5100': 'purchase_price_variance' });
  await act(
    'an account that stock posts to',
    'fixed_asset_accounts',
    { ...CHOSEN, expenseAccountCode: '5100' },
    'fixedAsset.accountRefused',
  );
  await act('all there', 'fixed_asset_accounts', CHOSEN, null);

  await act(
    'no months',
    'fixed_asset_register',
    { ...TERMS, lifeMonths: '' },
    'fixedAsset.invalidTerms',
  );
  await act(
    'no words',
    'fixed_asset_register',
    { ...TERMS, description: '' },
    'fixedAsset.invalidTerms',
  );
  await act(
    'worth all of it at the end',
    'fixed_asset_register',
    { ...TERMS, residual: '1200' },
    'fixedAsset.invalidTerms',
  );
  await act(
    'no cost of a thing',
    'fixed_asset_register',
    { ...TERMS, lineNumber: '2' },
    'fixedAsset.costLineRefused',
  );
  await act(
    'used before it was bought',
    'fixed_asset_register',
    { ...TERMS, inService: '2026-02-01' },
    'fixedAsset.inServiceBeforeCost',
  );
  for (const code of ['1500', '1590', '6000', '4900']) {
    await switchedOff(desk, code);
    await act(
      `account ${code} is off`,
      'fixed_asset_register',
      TERMS,
      'fixedAsset.accountRefused',
    );
    await switchedOn(desk, code);
  }
  await act('all there', 'fixed_asset_register', TERMS, null);
  await turnedBack(
    desk,
    'its cost stands in the register',
    records.get(press)!,
    '2026-06-01',
    'fixedAsset.sourceCapitalized|registered as a fixed asset',
  );
  await act(
    'there already',
    'fixed_asset_register',
    TERMS,
    'fixedAsset.costLineRegistered',
  );
  await act(
    'no such thing taken back',
    'fixed_asset_register',
    { withdrawAssetNumber: '99' },
    'fixedAsset.assetUnknown',
  );
  await act(
    'taken back',
    'fixed_asset_register',
    { withdrawAssetNumber: '1' },
    null,
  );
  await act(
    'taken back already',
    'fixed_asset_register',
    { withdrawAssetNumber: '1' },
    'fixedAsset.withdrawn',
  );
  await act('and put there again', 'fixed_asset_register', TERMS, null);

  await emptied(
    'fixed_asset_run',
    { month: '2026-02', digest: 'a'.repeat(64) },
    { month: 'fixedAsset.invalidMonth', digest: 'fixedAsset.reviewChanged' },
  );
  await act(
    'nobody read it',
    'fixed_asset_run',
    { month: '2026-02' },
    'fixedAsset.reviewChanged',
  );
  const seen = async (month: string) => {
    // The page reads it as whoever presses.
    const who = await desk.driver.owner()((view) =>
      Promise.resolve(String(view.principalId)),
    );
    const [read] = await books.trusted(
      ["SELECT set_config('north_star.principal_id',$1,true)", [who]],
      [
        'SELECT north_star_internal.fixed_asset_run_plan($1,$2) AS plan',
        [COMPANY, month],
      ],
    );
    return {
      month,
      digest: String((read!.plan as Record<string, unknown>).digest),
    };
  };
  await act(
    'nothing due',
    'fixed_asset_run',
    await seen('2026-01'),
    'fixedAsset.nothingDue',
  );
  const GONE = {
    assetNumber: '2',
    date: '2026-04-15',
    proceeds: '',
    proceedsAccountCode: '',
    expectedGain: '-1000.00',
  };
  await act(
    'a month is missing',
    'fixed_asset_dispose',
    GONE,
    'fixedAsset.periodSkipped',
  );
  await act(
    'one that was taken back is sold',
    'fixed_asset_dispose',
    { assetNumber: '1', date: '2026-02-20', expectedGain: '-1200.00' },
    'fixedAsset.withdrawn',
  );
  for (const code of ['1590', '6000']) {
    await switchedOff(desk, code);
    await act(
      `account ${code} is off`,
      'fixed_asset_run',
      await seen('2026-02'),
      'fixedAsset.accountRefused',
    );
    await act(
      `account ${code} is off, as a whole`,
      'fixed_asset_run',
      await seen('2026-02'),
      'fixedAsset.runIncomplete',
    );
    await switchedOn(desk, code);
  }
  await act(
    'a month of wear is half booked',
    'books_close',
    { date: '2026-02-28', expectedPrior: '', span: 'period' },
    'ledger.closeDepreciationUnfinished',
  );
  await act(
    'a month to come',
    'fixed_asset_run',
    await seen('2031-01'),
    'fixedAsset.nothingDue',
  );
  await act('all there', 'fixed_asset_run', await seen('2026-02'), null);
  await act(
    'its wear is booked',
    'fixed_asset_register',
    { withdrawAssetNumber: '2' },
    'fixedAsset.depreciationLive',
  );
  await act('all there', 'fixed_asset_run', await seen('2026-03'), null);
  const alone = async (month: string) => ({
    ...(await seen(month)),
    reverseAssetNumber: '2',
  });
  await act(
    'one month of two',
    'fixed_asset_run',
    await alone('2026-02'),
    'fixedAsset.laterPeriodPosted',
  );
  await act(
    'a month that is not booked',
    'fixed_asset_run',
    await alone('2026-04'),
    'fixedAsset.notPosted',
  );
  await act(
    'no such thing',
    'fixed_asset_run',
    { ...(await seen('2026-03')), reverseAssetNumber: '99' },
    'fixedAsset.assetUnknown',
  );
  // The opposite of an entry takes the accounts as they are.
  await switchedOff(desk, '6000');
  await act(
    'undone while its account is off',
    'fixed_asset_run',
    await alone('2026-03'),
    null,
  );
  await switchedOn(desk, '6000');
  await act('and booked again', 'fixed_asset_run', await seen('2026-03'), null);
  await act(
    'undone for one thing',
    'fixed_asset_run',
    await alone('2026-03'),
    null,
  );
  await act('and booked again', 'fixed_asset_run', await seen('2026-03'), null);
  await emptied(
    'fixed_asset_dispose',
    { assetNumber: '2', date: '2026-04-15', expectedGain: '-1000.00' },
    {
      ...{ assetNumber: 'fixedAsset.assetUnknown' },
      date: 'fixedAsset.invalidDisposal',
      expectedGain: 'fixedAsset.invalidDisposal',
    },
  );
  await act(
    'another loss than was read',
    'fixed_asset_dispose',
    { ...GONE, expectedGain: '-999.00' },
    'fixedAsset.previewChanged',
  );
  await act(
    'before a month that is booked',
    'fixed_asset_dispose',
    { ...GONE, date: '2026-03-15' },
    'fixedAsset.laterPeriodPosted',
  );
  await act(
    'no such thing',
    'fixed_asset_dispose',
    { ...GONE, assetNumber: '99' },
    'fixedAsset.assetUnknown',
  );
  await act(
    'a day to come',
    'fixed_asset_dispose',
    { ...GONE, date: '2031-01-01' },
    'fixedAsset.invalidDisposal',
  );
  await act(
    'money, and no account',
    'fixed_asset_dispose',
    { ...GONE, proceeds: '500' },
    'fixedAsset.invalidDisposal',
  );
  await act(
    'money to an account of costs',
    'fixed_asset_dispose',
    {
      ...GONE,
      proceeds: '500',
      proceedsAccountCode: '6000',
      expectedGain: '-500.00',
    },
    'fixedAsset.accountRefused',
  );
  await act(
    'money to an account nobody has',
    'fixed_asset_dispose',
    { ...GONE, proceeds: '500', proceedsAccountCode: '9999' },
    'fixedAsset.accountUnknown',
  );
  for (const code of ['1500', '1590', '4900']) {
    await switchedOff(desk, code);
    await act(
      `account ${code} is off`,
      'fixed_asset_dispose',
      GONE,
      'fixedAsset.accountRefused',
    );
    await switchedOn(desk, code);
  }
  await books.close('2026-04-30');
  await act(
    'a closed month',
    'fixed_asset_run',
    await seen('2026-04'),
    'ledger.closedBooks',
  );
  const lamp = await bought('600', '2026-05-02');
  await act(
    'a first month that is closed',
    'fixed_asset_register',
    { ...TERMS, entryNumber: press, inService: '2026-03-10' },
    'fixedAsset.inServiceClosed',
  );
  await act(
    'all there',
    'fixed_asset_register',
    { ...TERMS, entryNumber: lamp, inService: '2026-05-02' },
    null,
  );
  await act(
    'a closed month',
    'fixed_asset_dispose',
    GONE,
    'ledger.closedBooks',
  );
  await act(
    'all there',
    'fixed_asset_dispose',
    {
      assetNumber: '3',
      date: '2026-05-20',
      proceeds: '700',
      proceedsAccountCode: '1000',
      expectedGain: '100.00',
    },
    null,
  );
  await act(
    'gone already',
    'fixed_asset_dispose',
    { assetNumber: '3', date: '2026-05-20', expectedGain: '-600.00' },
    'fixedAsset.disposed',
  );
  await turnedBack(
    desk,
    'what it brought is sold',
    records.get(lamp)!,
    '2026-06-01',
    'fixedAsset.sourceDisposed|since sold or scrapped',
  );
  await act(
    'the wear of one that is gone is undone',
    'fixed_asset_run',
    { ...(await seen('2026-05')), reverseAssetNumber: '3' },
    'fixedAsset.disposed',
  );
  await act(
    'one that is gone',
    'fixed_asset_register',
    { withdrawAssetNumber: '3' },
    'fixedAsset.disposed',
  );
  await books.noCalendar();
  await act(
    'no calendar',
    'fixed_asset_dispose',
    { assetNumber: '2', date: '2026-05-20', expectedGain: '-1000.00' },
    'calendar.undeclared',
  );
  await act(
    'no calendar',
    'fixed_asset_run',
    { month: '2026-04', digest: 'a'.repeat(64) },
    'calendar.undeclared',
  );
});

atTheLedger('A journal that repeats', repeating, async (desk) => {
  const { at, books, driver, met } = desk;
  const pool = new pg.Pool({
    ...at.pool.options,
    ...{ user: 'north_star_runtime', max: 4 },
  });
  const { queryGateway, operationGateway, operationMediation } = at.runtime;
  const repeats = repeatingJournals(
    pool,
    new PostgresCurrentPolicyGateway(pool, []),
    queryGateway,
    operationGateway,
    operationMediation,
  );
  const SET_UP = `repeat ${id('entity.bookkeeping_draft')}`;
  const LINES = [
    { account: '6000', side: 'D' as const, amount: '20' },
    { account: '1000', side: 'C' as const, amount: '20' },
  ];
  await books.start('2026-01-01');
  await books.home('CAD');
  await accounts(desk, {
    '1000': 'cash',
    '6000': 'expense',
    '6100': 'expense',
  });
  type Words = Parameters<typeof repeats.put>[2];
  const put = async (
    what: string,
    code: string | null,
    more: Partial<Words> = {},
    lines:
      | readonly (typeof LINES)[number][]
      | readonly { account: string; side: 'D' | 'C'; amount: string }[] = LINES,
    currency = 'CAD',
  ) => {
    const words: Words = {
      ...{ repeatId: randomUUID(), expected: 0, source: await journal(desk) },
      ...{ from: '2026-03-01', until: '2027-02-01', day: 5, byRun: false },
      journal: { currency, memo: 'Rent', lines },
      ...more,
    };
    const said = await driver
      .owner()((view) => repeats.put(view, COMPANY, words))
      .then(
        (is) => (is === 'withheld' ? is : 'succeeded'),
        (error: unknown) => String((error as Error).message),
      );
    met(what, SET_UP, said, code);
    return words;
  };
  const rent = await put('all there', null);
  await put('it repeats already', 'ledger.repeatTwice', {
    source: rent.source,
  });
  await put('the last before the first', 'ledger_journal_repeats_check', {
    until: '2026-02-01',
  });
  await put('one line', 'ledger.repeatInvalid', {}, [LINES[0]!]);
  await put('sides that differ', 'ledger.repeatUnbalanced', {}, [
    LINES[0]!,
    { ...LINES[1]!, amount: '19' },
  ]);
  await put(
    'half a cent',
    'ledger.repeatAmount',
    {},
    LINES.map((one) => ({ ...one, amount: '1.005' })),
  );
  await put('no such account', 'ledger.repeatAccount', {}, [
    { ...LINES[0]!, account: '9999' },
    LINES[1]!,
  ]);
  await put(
    'a currency nobody has',
    'ledger.unknownCurrency',
    {},
    LINES,
    'XYZ',
  );

  // The same one, read and changed.
  const kept = { source: rent.source, repeatId: rent.repeatId };
  await put('another version than was read', 'ledger.repeatChanged', {
    ...{ ...kept, expected: 7 },
  });
  await put('from before its first month', 'ledger.repeatBeforeFirst', {
    ...{ ...kept, expected: 1, from: '2026-02-01' },
  });

  // The ledger gave the month, and the draft waits for the application's own
  // connection: that it is made is pressed in `repeating-journals.test.ts`.
  const GIVEN = 'Record writer transaction belongs to a different request';
  const MONTH = `${SET_UP} month`;
  const make = async (
    what: string,
    words: Words,
    month: string,
    code: string | null,
    version = 1,
  ) => {
    const said = await driver.owner()((view) =>
      repeats.make(view, COMPANY, { repeatId: words.repeatId, month, version }),
    );
    met(
      what,
      MONTH,
      said === 'withheld'
        ? said
        : said.status === 'refused'
          ? String((said.error as Error).message).replace(GIVEN, 'succeeded')
          : 'succeeded',
      code,
    );
  };
  await make('all there', rent, '2026-03-01', null);
  await make('the same month again', rent, '2026-03-01', null);
  const took = await put('all there', null);
  await books.trusted([
    `INSERT INTO platform.ledger_journal_repeat_drafts (tenant_id, environment_id, company_id, repeat_id, month, version, record_id, principal_id)
     SELECT tenant_id, environment_id, company_id, repeat_id, '2026-04-01', version, gen_random_uuid(), principal_id
       FROM platform.ledger_journal_repeats WHERE repeat_id = $1`,
    [took.repeatId],
  ]);
  await put('a month whose draft was made', 'ledger.repeatMonthMade', {
    ...{ source: took.source, repeatId: took.repeatId, expected: 1 },
    from: '2026-04-01',
  });
  await make(
    'another version than was read',
    rent,
    '2026-04-01',
    'ledger.repeatChanged',
    2,
  );
  await make(
    'nobody lets it repeat',
    { ...rent, repeatId: randomUUID() },
    '2026-04-01',
    'ledger.repeatChanged',
  );
  const late = await put('all there', null, {
    from: '2027-06-01',
    until: '2028-05-01',
  });
  await make('a month to come', late, '2027-06-01', 'ledger.repeatNotDue');
  const early = await put('all there', null, {
    from: '2025-11-01',
    until: '2026-05-01',
  });
  await make(
    'before the books',
    early,
    '2025-11-01',
    'ledger.beforeBooksStart',
  );
  const other = await put('all there', null, {}, [
    { ...LINES[0]!, account: '6100' },
    LINES[1]!,
  ]);
  await books.retire('6100');
  await make(
    'an account that is off',
    other,
    '2026-04-01',
    'ledger.repeatAccount',
  );
  await books.close('2026-04-30');
  await make('a closed month', rent, '2026-04-01', 'ledger.closedBooks');
  await make('the month after', rent, '2026-05-01', null);
  await books.noCalendar();
  await make('no calendar', rent, '2026-06-01', 'calendar.undeclared');
  await pool.end();
});

atTheLedger(
  'Stock in the books',
  () => ledgerDesign(costs()),
  async (desk) => {
    const { act, books } = desk;
    const token = async (code: string, name?: string) => {
      const [found] = await books.trusted([
        'SELECT account_id::text AS id, label FROM platform.ledger_accounts WHERE account_code = $1',
        [code],
      ]);
      return JSON.stringify({
        accountId: String(found?.id ?? randomUUID()),
        ...{ code, name: name ?? String(found?.label) },
      });
    };
    await books.trusted([
      'SELECT north_star_internal.ledger_provision_company($1)',
      [COMPANY],
    ]);
    await accounts(desk, {
      ...{ '1300': 'inventory_asset', '1301': 'inventory_asset' },
      ...{ '2100': 'accrued_liability', '6000': 'expense', '1000': 'cash' },
      '5000': 'cost_of_sales',
    });
    const CHOSEN = {
      operationId: 'accountsOnly',
      inventoryAccount: await token('1300'),
      clearingAccount: await token('2100'),
      ...{ costOfSalesAccount: '', permanent: 'yes' },
    };
    const tried = (
      what: string,
      code: string | null,
      more: Record<string, string> = {},
    ) => act(what, 'stock_setup', { ...CHOSEN, ...more }, code);
    const review = (why: string) => `stockSetup.reviewRefused|${why}`;
    await tried('nobody opened it', 'stockSetup.openingNotOpen');
    // Whoever runs the program opens the count of opening stock.
    await books.trusted(
      ['SET LOCAL session_replication_role = replica', []],
      [
        `INSERT INTO north_star_internal.staff_change_admissions(tenant_id,environment_id,change_kind,opened,ruling)
     VALUES (:scope,'openingStock',true,'a proof of the check')`,
        [],
      ],
    );
    await tried('no books yet', 'stockAccounting.unavailable');
    await books.start('2026-01-01');
    await tried('no action', review('notPublished'), { operationId: '' });
    await tried('no account of goods', review('missingSelection'), {
      inventoryAccount: '',
    });
    await tried('no account in between', review('missingSelection'), {
      clearingAccount: '',
    });
    await tried('nobody said yes', 'stockSetup.permanenceNotConfirmed', {
      permanent: 'no',
    });
    await tried('an account nobody read', 'stockSetup.notConfirmed', {
      inventoryAccount: '1300',
    });
    await tried('an account of another name', 'stockSetup.accountChanged', {
      inventoryAccount: await token('1300', 'Other'),
    });
    await tried('an account of another kind', review('notCandidate'), {
      inventoryAccount: await token('6000'),
    });
    await tried('a cost of sales nobody uses', 'stockSetup.notNeeded', {
      costOfSalesAccount: await token('5000'),
    });
    await tried('an action nobody has', review('notPublished'), {
      operationId: 'northstar.app:operation.nothing',
    });
    const booked = await journal(desk, [
      ['1301', 'debit', '5'],
      ['1000', 'credit', '5'],
    ]);
    assert.equal(await post(desk, booked), 'succeeded');
    await tried(
      'something stands on that account',
      review('blockedCandidate'),
      { inventoryAccount: await token('1301') },
    );
    await tried('all there', null);
    await tried('chosen already', 'stockSetup.alreadySetUp');
    await tried('another account', 'stockSetup.alreadyChosen', {
      inventoryAccount: await token('1301'),
    });
  },
);
