/** READ-SAY-LEDGER: the four designs, and what I found unstated in the engine,
 * pressed on PostgreSQL at the gateway. A press names the code the engine gives;
 * the helper of the packet then says “stated by nobody” where the act does not
 * state it, so a red test here IS the finding:
 * `node --import tsx --test --test-name-pattern='^W1' reviews/SAY-LEDGER/press.proof.ts`. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { COMPANY } from '../../test/agent/agent-world.js';
import { hireBase } from '../../test/helpers/company-rule-fixture.js';
import {
  atTheLedger,
  bookkeeping,
  type LedgerDesk,
} from '../../test/helpers/config-ledger-world.js';
import {
  field,
  id,
  operation,
  relation,
} from '../../test/helpers/config-made-up.js';
import { DESIGNS, KINDS } from './designs.js';

const HEAD = { name: 'Bench', currency: 'CAD', day: '2026-06-01' };
const DESK = 'somebody with the role “Desk”';
const POST = id('operation.bookkeeping_draft_post');
const open = async ({ books }: LedgerDesk, kinds: readonly string[]) => {
  await books.start('2026-01-01');
  await books.home('CAD');
  for (const [n, kind] of kinds.entries())
    await books.named(kind, String(7000 + n));
};
/** An act of the ledger that has to go. */
const done = async (
  { company, note }: LedgerDesk,
  act: string,
  says: Record<string, string>,
) => {
  const said = await company(act, says);
  note(`${act}: ${said.slice(0, 300)}`);
  assert.equal(said, 'succeeded', act);
};
const off = (desk: LedgerDesk, code: string, kind: string, label: string) =>
  done(desk, 'account_put', {
    ...{ code, kind, label, active: 'no' },
    ...{ expectedLabel: label, expectedActive: 'yes' },
  });
/** Pressed by somebody at the desk. */
const atDesk = async (
  { driver, at }: LedgerDesk,
  does: string,
  recordId: string,
) =>
  driver.invoke(
    at.people.get(DESK)!,
    operation(`bench_hours_action_${does}`),
    {
      recordId,
      expectedRevision: (await at.world.read('custom_bench_hours', recordId))
        .revision,
    },
    false,
  );

atTheLedger('R1', DESIGNS.R1!, async (desk) => {
  const { books, make, does, act } = desk;
  await open(desk, KINDS.R1!);
  await books.account('cash', '1000');
  await desk.ways(bookkeeping(KINDS.R1!), 1);
  const one = await make('bench_deposit', { ...HEAD, amount: '40' });
  await does('all there', 'bench_deposit', 'take_it_in', one, null);
  // The till is switched off on its page while money still waits in it.
  await off(desk, '7000', 'undeposited_funds', 'An account, undeposited_funds');
  await act(
    'the account where it waits is off',
    'bank_deposit',
    {
      ...{ date: '2026-06-02', bankAccountId: '1000', expectedTotal: '40.00' },
      receipts: `${(await books.numbersOf(one))[0]!}:1`,
    },
    'ledger.accountInactive',
  );
});

atTheLedger('R2', DESIGNS.R2!, async (desk) => {
  const { make, does, note } = desk;
  await open(desk, KINDS.R2!);
  await desk.ways(bookkeeping(KINDS.R2!), 3);
  const repair = await make('bench_repair', { name: 'A lamp' });
  const hours = await make(
    'bench_hours',
    { ...HEAD, amount: '12' },
    { job: repair },
  );
  note(
    `Desk books hours for a repair: ${await atDesk(desk, 'book_it', hours)}`,
  );
  note(`Desk undoes it: ${await atDesk(desk, 'undo_it', hours)}`);
  const spent = await make('bench_spent', HEAD);
  const [line] = [
    await make(
      'bench_spent_lines',
      { line_number: '1', amount: '5' },
      { parent: spent },
    ),
    await make(
      'bench_spent_lines',
      { line_number: '2', amount: '6' },
      { parent: spent },
    ),
  ];
  await does('a line put away', 'bench_spent_lines', 'archive', line, null);
  await does('all there', 'bench_spent', 'book_it', spent, null);
  note(
    `the line is brought back while it is booked: ${await desk.driver.invoke(
      desk.driver.owner(),
      operation('bench_spent_lines_restore'),
      { recordId: line, expectedRevision: 2 },
      false,
    )}`,
  );
});

atTheLedger('W1', DESIGNS.W1!, async (desk) => {
  const { does, make, tried, note } = desk;
  await open(desk, KINDS.W1!);
  await desk.ways(bookkeeping(KINDS.W1!), 1);
  note(
    `money back without a minus: ${await tried('bench_refund', { ...HEAD, amount: '5' })}`,
  );
  await does(
    'money back with a minus',
    'bench_refund',
    'give_it',
    await make('bench_refund', { ...HEAD, amount: '-5' }),
    'postingRule.negativeAmount|is negative',
  );
});

atTheLedger('W2', DESIGNS.W2!, async (desk) => {
  const { make, does, note } = desk;
  await open(desk, KINDS.W2!);
  const repair = await make('bench_repair', { name: 'A lamp' });
  const hours = (links = {}) =>
    make('bench_hours', { ...HEAD, amount: '12' }, links);
  const one = await hours({ job: repair });
  note(`Desk, a repair is named: ${await atDesk(desk, 'book_it', one)}`);
  note(`Desk, none is named: ${await atDesk(desk, 'book_it', await hours())}`);
  await does('the owner', 'bench_hours', 'book_it', one, null);
});

type Line = readonly [string, 'debit' | 'credit', string];
/** A journal by hand, posted: its record and its number in the books. */
async function journal(
  desk: LedgerDesk,
  lines: readonly Line[],
  date: string,
): Promise<{ recordId: string; number: string }> {
  const { driver, books } = desk;
  const recordId = randomUUID();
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
    values: {
      [id('field.bookkeeping_draft_kind')]: id(
        'option.bookkeeping_draft_kind_manual',
      ),
      [id('field.bookkeeping_draft_currency')]: 'CAD',
      [id('field.bookkeeping_draft_date')]: date,
    },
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
  await press('_ready', {
    recordId,
    expectedRevision: (await desk.at.world.read('bookkeeping_draft', recordId))
      .revision,
  });
  assert.equal(await turn(desk, recordId), 'succeeded');
  return { recordId, number: (await books.numbersOf(recordId))[0]! };
}
/** Posts it, or turns it back on this day. */
async function turn(
  { driver, at, books }: LedgerDesk,
  recordId: string,
  day?: string,
): Promise<string> {
  const [plan] = day
    ? await books.trusted([
        'SELECT digest FROM north_star_internal.ledger_turn_back_plan($1,$2,$3,$4::date)',
        [COMPANY, id('entity.bookkeeping_draft'), recordId, day],
      ])
    : [];
  return driver.invoke(
    driver.owner(),
    POST,
    {
      recordId,
      expectedRevision: (await at.world.read('bookkeeping_draft', recordId))
        .revision,
      ...(plan
        ? {
            arguments: { reversalDigest: String(plan.digest), reverseOn: day! },
          }
        : {}),
    },
    false,
  );
}
const back = async (
  desk: LedgerDesk,
  what: string,
  recordId: string,
  day: string,
  code: string | null,
) => desk.met(what, `turnBack ${POST}`, await turn(desk, recordId, day), code);
const accounts = async (desk: LedgerDesk) => {
  await desk.books.start('2026-01-01');
  await desk.books.home('CAD');
  for (const [code, kind] of [
    ...[['1000', 'cash'] as const, ['1001', 'cash'] as const],
    ...[['1500', 'fixed_asset'] as const, ['4900', 'other_income'] as const],
    ...[['1590', 'accumulated_depreciation'] as const],
    ...[['6000', 'expense'] as const, ['6100', 'bank_fees'] as const],
  ])
    await desk.books.account(kind, code);
};

atTheLedger('BANK', hireBase, async (desk) => {
  const { books, act } = desk;
  await accounts(desk);
  const came = await journal(
    desk,
    [
      ['1000', 'debit', '15'],
      ['4900', 'credit', '15'],
    ],
    '2026-06-01',
  );
  await done(desk, 'bank_statement', {
    ...{ bankAccountId: '1000', currency: 'CAD' },
    ...{ periodStart: '2026-06-01', periodEnd: '2026-06-30' },
    ...{ openingBalance: '0', closingBalance: '15.00' },
    statementCsv: 'Date,Amount,Description\n2026-06-03,15.00,Bench\n',
  });
  await done(desk, 'bank_match', {
    ...{ bankAccountId: '1000', pairs: `1=${came.number}`, unmatch: '' },
  });
  await back(
    desk,
    'matched with the bank',
    came.recordId,
    '2026-07-01',
    'bank.entryMatched',
  );
  const [review] = await books.trusted([
    `SELECT north_star_internal.bank_review_token(r, north_star_internal.bank_outstanding(r, '[]')) AS token
       FROM platform.bank_reconciliations r WHERE r.state = 'open'`,
    [],
  ]);
  await done(desk, 'bank_complete', {
    ...{ bankAccountId: '1000', expectedOutstandingCount: '0' },
    ...{ expectedOutstandingTotal: '0.00' },
    expectedReview: String(review!.token),
  });
  await back(
    desk,
    'in a finished bank month',
    came.recordId,
    '2026-06-30',
    'bank.entryFinished',
  );
  // A statement of the bank that begins before the books do.
  await done(desk, 'bank_statement', {
    ...{ bankAccountId: '1001', currency: 'CAD' },
    ...{ periodStart: '2025-12-15', periodEnd: '2026-01-14' },
    ...{ openingBalance: '0', closingBalance: '-0.25' },
    statementCsv: 'Date,Amount,Description\n2025-12-28,-0.25,Fee\n',
  });
  await act(
    'a fee from before the books',
    'bank_line_post',
    { bankAccountId: '1001', statementLine: '1', accountId: '6100' },
    'ledger.beforeBooksStart',
  );
});

/** What the page shows of the wear of a month, read by whoever presses. */
async function seen({ driver, books }: LedgerDesk, month: string) {
  const who = await driver.owner()((view) =>
    Promise.resolve(String(view.principalId)),
  );
  const [read] = await books.trusted(
    ["SELECT set_config('north_star.principal_id',$1,true)", [who]],
    [
      'SELECT north_star_internal.fixed_asset_run_plan($1,$2) AS plan',
      [COMPANY, month],
    ],
  );
  const { digest } = read!.plan as Record<string, unknown>;
  return { month, digest: String(digest) };
}

atTheLedger('THINGS', hireBase, async (desk) => {
  const { act } = desk;
  await accounts(desk);
  const bought = () =>
    journal(
      desk,
      [
        ['1500', 'debit', '1200'],
        ['1000', 'credit', '1200'],
      ],
      '2026-02-10',
    );
  await done(desk, 'fixed_asset_accounts', {
    accumulatedAccountCode: '1590',
    expenseAccountCode: '6000',
    disposalAccountCode: '4900',
  });
  const [press, other] = [await bought(), await bought()];
  const TERMS = {
    ...{ description: 'A press', lineNumber: '1', inService: '2026-02-10' },
    ...{ lifeMonths: '12', residual: '0' },
  };
  await done(desk, 'fixed_asset_register', {
    ...TERMS,
    entryNumber: press.number,
  });
  await back(
    desk,
    'its cost stands in the register',
    press.recordId,
    '2026-06-01',
    'fixedAsset.sourceCapitalized|registered as a fixed asset',
  );
  await off(desk, '6000', 'expense', 'An account, expense');
  await act(
    'the account of its wear is off',
    'fixed_asset_register',
    { ...TERMS, entryNumber: other.number },
    'fixedAsset.accountRefused',
  );
  await act(
    'the account of its wear is off',
    'fixed_asset_run',
    await seen(desk, '2026-02'),
    'fixedAsset.accountRefused',
  );
});
