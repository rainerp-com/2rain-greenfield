/**
 * SAY-LEDGER: what the engines of the books state, pressed. With everything
 * there an act goes; without each thing it is stated to need it is refused, and
 * by the code that the statement gives. By hand, on made-up records.
 */
import assert from 'node:assert/strict';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY } from '../agent/agent-world.js';
import { entity, operation, relation } from '../helpers/config-made-up.js';
import {
  costs,
  guarded,
  ledgerDesign,
  pledges,
  splits,
  wages,
} from '../helpers/config-ledger.js';
import {
  atTheLedger,
  bookkeeping,
  type LedgerDesk,
} from '../helpers/config-ledger-world.js';
import {
  DESIGNS as READER,
  KINDS as READER_KINDS,
} from '../helpers/config-ledger-reader.js';

const HEAD = { name: 'Lamp', currency: 'CAD', day: '2026-06-01' };
/** What a person reads where the engine turns the code into a sentence. */
const SAID = {
  missing: 'postingRule.amountMissing|posts is empty',
  negative: 'postingRule.negativeAmount|is negative',
  decimals: 'postingRule.fractionalMinorUnit|more decimals than its currency',
  unnamed: 'postingRule.roleUnmapped|no active account for',
  ambiguous: 'postingRule.roleAmbiguous|active accounts for',
  forward: 'postingRule.forwardDate|date is after today',
  closed: 'ledger.closedBooks|books are closed through',
  shut: 'ledger.closedBooks|in a period that is closed through',
  before: 'ledger.beforeBooksStart|before the books start',
  notBegun: 'ledger.booksNotStarted|have not started',
  off: 'postingRule.namedOff|is switched off',
  posted: 'postingRule.recordPosted|This record is posted',
  left: 'postingRule.leftPosted|Only its reverse step',
} as const;
const pledge = ({ make }: LedgerDesk, more: Record<string, string> = {}) =>
  make('lamp_pledge', { ...HEAD, kept: '40', ...more });
const cost = async (
  { make }: LedgerDesk,
  amounts: readonly string[],
  more: Record<string, string> = {},
) => {
  const id = await make('lamp_costs', { ...HEAD, ...more });
  for (const [n, amount] of amounts.entries())
    await make(
      'lamp_costs_lines',
      { line_number: String(n + 1), amount },
      { parent: id },
    );
  return id;
};
const KINDS = [
  ...['other_current_liability', 'other_income', 'expense'],
  ...['prepaid_expense', 'revenue'],
];

atTheLedger(
  'A rule that books',
  () =>
    ledgerDesign(
      pledges([['Kept', 'Lost', 'Write it off']]),
      costs(),
      splits(),
    ),
  async (desk) => {
    const { books, does, make, met, company, note } = desk;
    // An amount of nothing books nothing, and asks for nothing of the books.
    await does(
      'nothing',
      'lamp_pledge',
      'keep_it',
      await pledge(desk, { kept: '0' }),
      null,
    );
    await does('no line', 'lamp_costs', 'book', await cost(desk, []), null);
    const first = await pledge(desk);
    await does('no account', 'lamp_pledge', 'keep_it', first, SAID.unnamed);
    // All that a person can do on the pages: the day, the accounts one by one.
    note(
      await company('books_start_set', {
        date: '2026-01-01',
        expectedPrior: '',
      }),
    );
    for (const [code, kind] of [
      ['2300', 'other_current_liability'],
      ['4900', 'other_income'],
    ] as const)
      note(
        await company('account_put', {
          ...{ code, kind, label: kind, active: 'yes' },
          expectedLabel: '',
          expectedActive: '',
        }),
      );
    await does(
      'only one account of each kind, none named',
      'lamp_pledge',
      'keep_it',
      await pledge(desk),
      null,
    );
    await books.account('other_income', '4901');
    await does(
      'two active accounts of the same kind, none named',
      'lamp_pledge',
      'keep_it',
      first,
      SAID.ambiguous,
    );
    for (const kind of KINDS) await books.named(kind);
    await does('all there', 'lamp_pledge', 'keep_it', first, null);
    note(`entries: ${String(await books.entries(first))}`);

    // While it is booked.
    await does('words of a booked one', 'lamp_pledge', 'update', first, null, {
      words: 'late',
    });
    await does('its amount', 'lamp_pledge', 'update', first, SAID.posted, {
      kept: '41',
    });
    await does('its day', 'lamp_pledge', 'update', first, SAID.posted, {
      day: '2026-06-02',
    });
    await does('its currency', 'lamp_pledge', 'update', first, SAID.posted, {
      currency: 'USD',
    });
    await does('put away', 'lamp_pledge', 'archive', first, SAID.posted);
    await does(
      'another way on',
      'lamp_pledge',
      'write_it_off',
      first,
      SAID.left,
    );
    await does('taken back', 'lamp_pledge', 'give_it_back', first, null);
    await does('its amount again', 'lamp_pledge', 'update', first, null, {
      kept: '42',
    });
    await does('booked again', 'lamp_pledge', 'keep_it', first, null);
    note(`entries: ${String(await books.entries(first))}`);

    for (const [what, more, code] of [
      ['no amount', { kept: '' }, SAID.missing],
      ['below nothing', { kept: '-1' }, SAID.negative],
      ['a day to come', { day: '2031-01-01' }, SAID.forward],
      ['before the books', { day: '2025-12-31' }, SAID.before],
    ] as const)
      await does(
        what,
        'lamp_pledge',
        'keep_it',
        await pledge(desk, more),
        code,
      );

    const booked = await cost(desk, ['5', '2.5']);
    await does('all there', 'lamp_costs', 'book', booked, null);
    const [line] = await desk.linesOf('lamp_costs', booked);
    await does(
      'a line of a booked one',
      'lamp_costs_lines',
      'archive',
      line!,
      SAID.posted,
    );
    await does('its amount', 'lamp_costs_lines', 'update', line!, SAID.posted, {
      amount: '9',
    });
    met(
      'a line more',
      operation('lamp_costs_lines_create'),
      await desk.tried(
        'lamp_costs_lines',
        { line_number: '9', amount: '1' },
        { parent: booked },
      ),
      SAID.posted,
    );
    await does('undone', 'lamp_costs', 'undo', booked, null);
    for (const [what, amounts, code] of [
      ['a line without its amount', ['5', ''], SAID.missing],
      ['a line below nothing', ['5', '-1'], SAID.negative],
    ] as const)
      await does(what, 'lamp_costs', 'book', await cost(desk, amounts), code);

    const split = (whole: string, part: string) =>
      make('lamp_split', { ...HEAD, whole, part });
    await does(
      'all there',
      'lamp_split',
      'split_it',
      await split('10', '4'),
      null,
    );
    await does(
      'a part above the whole',
      'lamp_split',
      'split_it',
      await split('10', '11'),
      SAID.negative,
    );
    await does(
      'half a cent',
      'lamp_split',
      'split_it',
      await split('10', '4.005'),
      SAID.decimals,
    );
    await does(
      'no part',
      'lamp_split',
      'split_it',
      await split('10', ''),
      SAID.missing,
    );

    await books.home('CAD');
    await does(
      'another currency',
      'lamp_pledge',
      'keep_it',
      await pledge(desk, { currency: 'USD' }),
      'ledger.currencyNotSetUp|Set up USD as another currency',
    );
    const last = await pledge(desk);
    await books.close('2026-06-30');
    await does('a closed month', 'lamp_pledge', 'keep_it', last, SAID.closed);
    await does(
      'taken back in a closed month',
      'lamp_pledge',
      'give_it_back',
      first,
      SAID.shut,
    );
    await books.noCalendar();
    await does(
      'no calendar',
      'lamp_pledge',
      'keep_it',
      last,
      'calendar.undeclared',
    );
    await does(
      'no calendar',
      'lamp_pledge',
      'give_it_back',
      first,
      'calendar.undeclared',
    );
  },
);

/** With all there every way that the check gives goes, in a design without a
 * fault; and an account that is switched off stops it. */
atTheLedger(
  'The ways of rules that book',
  () => ledgerDesign(pledges(), costs(), splits()),
  async (desk) => {
    const { books, does } = desk;
    await books.start('2026-01-01');
    for (const [n, kind] of KINDS.entries())
      await books.named(kind, String(7000 + n));
    await desk.ways(bookkeeping(KINDS), 8);
    await books.retire('7001');
    await does(
      'an account that is off',
      'lamp_pledge',
      'keep_it',
      await pledge(desk),
      SAID.off,
    );
  },
);

/** What stands on an entry already: the bank, the register, stock, currencies. */
atTheLedger(
  'What an entry of a rule may meet',
  () => ledgerDesign(guarded()),
  async (desk) => {
    const { books, does, make, company, note } = desk;
    const at = (
      type: string,
      amount: string,
      more: Record<string, string> = {},
    ) => make(type, { ...HEAD, amount, ...more });
    const done = async (act: string, says: Record<string, string>) => {
      const said = await company(act, says);
      note(`${act}: ${said}`);
      assert.equal(said, 'succeeded', act);
    };
    await books.start('2026-01-01');
    await books.home('CAD');
    for (const [code, kind] of [
      ['1000', 'cash'],
      ['1050', 'undeposited_funds'],
      ['1500', 'fixed_asset'],
      ['2100', 'accrued_liability'],
      ['4000', 'revenue'],
      ['6000', 'expense'],
    ] as const)
      await books.named(kind, code);
    for (const [code, kind] of [
      ['1590', 'accumulated_depreciation'],
      ['4900', 'other_income'],
      ['7100', 'exchange_gain'],
      ['7200', 'exchange_loss'],
    ] as const)
      await books.account(kind, code);

    const till = await at('lamp_till', '40');
    await does('all there', 'lamp_till', 'book', till, null);
    const number = (await books.numbersOf(till))[0]!;
    await done('bank_deposit', {
      date: '2026-06-02',
      bankAccountId: '1000',
      receipts: `${number}:1`,
      expectedTotal: '40.00',
    });
    await does(
      'in a deposit',
      'lamp_till',
      'undo',
      till,
      'bank.receiptDeposited|is in a bank deposit',
    );

    const card = await at('lamp_card', '15');
    await does('all there', 'lamp_card', 'book', card, null);
    const [shown] = await books.numbersOf(card);
    await done('bank_statement', {
      bankAccountId: '1000',
      currency: 'CAD',
      periodStart: '2026-06-01',
      periodEnd: '2026-06-30',
      openingBalance: '0',
      closingBalance: '15.00',
      statementCsv: 'Date,Amount,Description\n2026-06-03,15.00,Lamp\n',
    });
    await done('bank_match', {
      bankAccountId: '1000',
      pairs: `1=${shown!}`,
      unmatch: '',
    });
    await does(
      'matched with the bank',
      'lamp_card',
      'undo',
      card,
      'bank.entryMatched',
    );
    const beside = await at('lamp_card', '15');
    await books.trusted([
      `INSERT INTO platform.bank_line_papers (tenant_id, environment_id, company_id, line_id, entity_id, record_id, added_by, added_key)
       SELECT l.tenant_id, l.environment_id, l.company_id, l.line_id, $1, $2, gen_random_uuid(), gen_random_uuid() FROM platform.bank_lines l
        WHERE (l.tenant_id, l.environment_id) = (:scope) AND l.live LIMIT 1`,
      [entity('lamp_card'), beside],
    ]);
    await does(
      'on a line that is booked',
      'lamp_card',
      'book',
      beside,
      'bank.paperLineBooked|something else booked already',
    );
    const [review] = await books.trusted([
      `SELECT north_star_internal.bank_review_token(r, north_star_internal.bank_outstanding(r, '[]')) AS token,
              north_star_internal.bank_figures(r, north_star_internal.bank_outstanding(r, '[]')) AS figures
         FROM platform.bank_reconciliations r WHERE r.state = 'open'`,
      [],
    ]);
    note(JSON.stringify(review));
    const figures = review!.figures as Record<string, unknown>;
    await done('bank_complete', {
      bankAccountId: '1000',
      expectedOutstandingCount: String(figures.outstandingItems),
      expectedOutstandingTotal: (Number(figures.outstanding) / 100).toFixed(2),
      expectedReview: String(review!.token),
    });
    await does(
      'in a finished bank month',
      'lamp_card',
      'undo',
      card,
      'bank.entryFinishedReopen',
    );

    const thing = await at('lamp_press', '1200');
    await does('all there', 'lamp_press', 'book', thing, null);
    await done('fixed_asset_accounts', {
      accumulatedAccountCode: '1590',
      expenseAccountCode: '6000',
      disposalAccountCode: '4900',
    });
    await done('fixed_asset_register', {
      description: 'A press',
      entryNumber: (await books.numbersOf(thing))[0]!,
      lineNumber: '1',
      inService: '2026-06-01',
      lifeMonths: '12',
      residual: '0',
    });
    await does(
      'in the register',
      'lamp_press',
      'undo',
      thing,
      'fixedAsset.sourceCapitalized|registered as a fixed asset',
    );
    await done('fixed_asset_dispose', {
      ...{ assetNumber: '1', date: '2026-06-02', proceeds: '' },
      ...{ proceedsAccountCode: '', expectedGain: '-1200.00' },
    });
    await does(
      'what it brought is sold',
      'lamp_press',
      'undo',
      thing,
      'fixedAsset.sourceDisposed|since sold or scrapped',
    );

    await does(
      'all there',
      'lamp_owed',
      'book',
      await at('lamp_owed', '7'),
      null,
    );
    const dollars = await at('lamp_owed', '7', { currency: 'USD' });
    await done('currency_setup', {
      homeCurrency: 'CAD',
      currencies: 'USD',
      gainAccount: '7100',
      lossAccount: '7200',
      expectedSetup: '',
    });
    await does(
      'no rate',
      'lamp_owed',
      'book',
      dollars,
      'ledger.rateMissing|rate',
    );
    await done('currency_rate', {
      currency: 'USD',
      date: HEAD.day,
      rate: '1.35',
    });
    await does(
      'its rate, and nobody read it',
      'lamp_owed',
      'book',
      dollars,
      'postingRule.worthUnread|nobody read its rate',
    );
    await does(
      'its rate, read',
      'lamp_owed',
      'book',
      dollars,
      null,
      undefined,
      true,
    );
    const usd = (day: string, amount = '7') => ({
      ...HEAD,
      ...{ currency: 'USD', day, amount },
    });
    await does(
      'a rate that is old',
      'lamp_owed',
      'book',
      await make('lamp_owed', usd('2026-06-20')),
      'ledger.rateStale|rate',
    );
    await done('currency_rate', {
      currency: 'USD',
      date: '2026-06-20',
      rate: '0.3',
      sure: 'yes',
    });
    await does(
      'worth less than a cent',
      'lamp_owed',
      'book',
      await make('lamp_owed', usd('2026-06-20', '0.01')),
      'ledger.homeAmountZero',
    );
    await does(
      'a thing that is kept, in dollars',
      'lamp_press',
      'book',
      await make('lamp_press', usd(HEAD.day)),
      'ledger.currencyKept',
    );
    await does(
      'dollars to an account of the bank',
      'lamp_card',
      'book',
      await at('lamp_card', '3', { currency: 'USD' }),
      'ledger.accountCurrency|takes',
    );
    await books.trusted([
      `INSERT INTO platform.ledger_origin_accounts SELECT tenant_id, environment_id, company_id, account_id FROM platform.ledger_accounts
        WHERE (tenant_id, environment_id) = (:scope) AND account_code = '2100'`,
      [],
    ]);
    await does(
      'the account of stock',
      'lamp_owed',
      'book',
      await at('lamp_owed', '8'),
      'ledger.originClaimRequired',
    );
  },
);

/** An amount for a job, on the record and on each of its lines. */
atTheLedger(
  'A rule that books for a job',
  () => ledgerDesign(wages()),
  async (desk) => {
    const { books, does, make, note } = desk;
    await books.trusted([
      'SELECT north_star_internal.ledger_provision_company($1)',
      [COMPANY],
    ]);
    for (const kind of ['expense', 'prepaid_expense']) await books.named(kind);
    await does(
      'no first day of the books',
      'lamp_wages',
      'book',
      await make('lamp_wages', { ...HEAD, whole: '10' }),
      SAID.notBegun,
    );
    await books.start('2026-01-01');
    const job = (name: string) => make('lamp_job', { name });
    const [one, other, gone] = [await job('A'), await job('B'), await job('C')];
    const wage = async (links: Record<string, string>, line?: string) => {
      const id = await make('lamp_wages', { ...HEAD, whole: '10' }, links);
      await make(
        'lamp_wages_lines',
        { line_number: '1', amount: '3' },
        { parent: id, ...(line ? { job: line } : {}) },
      );
      return id;
    };
    await does('no job at all', 'lamp_wages', 'book', await wage({}), null);
    const full = await wage({ job: one }, other);
    await does('a job on both', 'lamp_wages', 'book', full, null);
    const marks = await books.trusted([
      `SELECT s.members->0->>'recordId' AS job, l.amount::text AS amount FROM platform.ledger_lines l
         JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
         JOIN platform.ledger_dimension_sets s ON s.set_id = l.dimension_set_id WHERE x.record_id = $1 ORDER BY 2`,
      [full],
    ]);
    note(JSON.stringify(marks));
    assert.deepEqual(marks, [
      { job: one, amount: '1000' },
      { job: other, amount: '300' },
    ]);
    const said = await desk.driver.setLink(
      desk.driver.owner(),
      entity('lamp_wages'),
      relation('lamp_wages_job'),
      full,
      other,
    );
    note(`another job while it is booked: ${said}`);
    assert.notEqual(said, 'succeeded');
    // Put away while a record that is not booked names it: the link holds it.
    const waits = await wage({ job: gone });
    note(
      await desk.tried('lamp_job', { name: 'D' }).then(async () => {
        const { revision: at } = await desk.at.world.read(
          'custom_lamp_job',
          gone,
        );
        return desk.driver.invoke(
          desk.driver.owner(),
          operation('lamp_job_archive'),
          { recordId: gone, expectedRevision: at },
          false,
        );
      }),
    );
    await books.trusted(
      ['SET LOCAL session_replication_role = replica', []],
      [
        `UPDATE north_star_module.${physicalNameFor('table', entity('lamp_job'))} SET archived_at = now() WHERE record_id = $1`,
        [gone],
      ],
    );
    await does(
      'a job that was put away',
      'lamp_wages',
      'book',
      waits,
      'ledger.costObjectUnavailable|cost object or dimension this company cannot post to',
    );
    await does('taken back', 'lamp_wages', 'undo', full, null);
    await desk.ways(bookkeeping(['expense', 'prepaid_expense']), 2);
  },
);

/** What a rule booked before it ended is held until it is taken back; what comes
 * after books nothing. */
atTheLedger(
  'A rule that ended',
  () => ledgerDesign(pledges([['Kept', 'Lost', 'Write it off']])),
  async (desk) => {
    const { books, does, note } = desk;
    await books.start('2026-01-01');
    for (const kind of ['other_current_liability', 'other_income'])
      await books.named(kind);
    const [first, second] = [await pledge(desk), await pledge(desk)];
    await does('all there', 'lamp_pledge', 'keep_it', first, null);
    await desk.at.publish({
      ...{ kind: 'endPostingRule', schemaVersion: 'v6' },
      entity: entity('lamp_pledge'),
    });
    await does('its amount', 'lamp_pledge', 'update', first, SAID.posted, {
      kept: '41',
    });
    await does('put away', 'lamp_pledge', 'archive', first, SAID.posted);
    await does(
      'another way on',
      'lamp_pledge',
      'write_it_off',
      first,
      SAID.left,
    );
    await does('taken back', 'lamp_pledge', 'give_it_back', first, null);
    await does('it books nothing more', 'lamp_pledge', 'keep_it', second, null);
    note(
      `entries: ${String(await books.entries(first))} ${String(await books.entries(second))}`,
    );
    assert.equal(await books.entries(second), 0);
    await does('its amount', 'lamp_pledge', 'update', second, null, {
      kept: '41',
    });
    await does('any way on', 'lamp_pledge', 'write_it_off', second, null);
    const last = await pledge(desk);
    await does('all there', 'lamp_pledge', 'keep_it', last, null);
    await books.noCalendar();
    await does(
      'no calendar',
      'lamp_pledge',
      'keep_it',
      await pledge(desk),
      'calendar.undeclared',
    );
    await does(
      'no calendar',
      'lamp_pledge',
      'give_it_back',
      last,
      'calendar.undeclared',
    );
  },
);

/** The reader's four designs (`config-ledger-reader.ts`), by the people they name. */
const BENCH = { name: 'Bench', currency: 'CAD', day: '2026-06-01' };
const bench = (name: string, work: (desk: LedgerDesk) => Promise<void>) =>
  atTheLedger(`The reader's design ${name}`, READER[name]!, async (desk) => {
    await desk.books.start('2026-01-01');
    await desk.books.home('CAD');
    for (const [n, kind] of READER_KINDS[name]!.entries())
      await desk.books.named(kind, String(7000 + n));
    await work(desk);
  });
/** Pressed by somebody at the desk. */
const atDesk = async (
  { driver, at }: LedgerDesk,
  does: string,
  recordId: string,
) =>
  driver.invoke(
    at.people.get('somebody with the role “Desk”')!,
    operation(`bench_hours_action_${does}`),
    {
      recordId,
      expectedRevision: (await at.world.read('custom_bench_hours', recordId))
        .revision,
    },
    false,
  );
const hoursFor = async (desk: LedgerDesk) => {
  const job = await desk.make('bench_repair', { name: 'A lamp' });
  const values = { ...BENCH, amount: '12' };
  return [
    await desk.make('bench_hours', values, { job }),
    await desk.make('bench_hours', values),
  ] as const;
};
bench('R1', (desk) => desk.ways(bookkeeping(READER_KINDS.R1!), 1));
bench('R2', async (desk) => {
  await desk.ways(bookkeeping(READER_KINDS.R2!), 3);
  const [hours] = await hoursFor(desk);
  for (const does of ['book_it', 'undo_it'])
    assert.equal(await atDesk(desk, does, hours), 'succeeded', does);
});
bench('W1', async ({ make, does, tried, note }) => {
  note(await tried('bench_refund', { ...BENCH, amount: '5' }));
  for (const amount of ['-5', '-0.01'])
    await does(
      'money back with a minus',
      'bench_refund',
      'give_it',
      await make('bench_refund', { ...BENCH, amount }),
      'postingRule.negativeAmount|is negative',
    );
});
bench('W2', async (desk) => {
  const [hours, alone] = await hoursFor(desk);
  desk.met(
    'Desk, a repair is named',
    operation('bench_hours_action_book_it'),
    await atDesk(desk, 'book_it', hours),
    'ledger.costObjectUnavailable|cost object or dimension this company cannot post to',
  );
  assert.equal(await atDesk(desk, 'book_it', alone), 'succeeded');
  await desk.does('the owner', 'bench_hours', 'book_it', hours, null);
});
