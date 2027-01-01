// postgres-suite: postgres-437 (estimate 116 s)
/**
 * BOOKS-EASE-1 on PostgreSQL: no question of the books is an empty menu. Who may
 * not see a list, or needs what stands on none of it, writes the answer, and the
 * ledger judges it. And the review names what was picked as it stands at that
 * moment. A made-up record type holds the buttons; every amount is invented.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import { COMPANY } from '../agent/agent-world.js';
import { boxOf, pick, sentBy, wordsOf } from '../helpers/ask-boxes.js';
import {
  bookButton,
  booksGaps,
  LOG,
  logType,
  type Answered,
} from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import { firstOf, withMonthlyBooks } from '../helpers/monthly-books-world.js';
import { setUpOtherCurrencies } from '../helpers/other-currency.js';

const KINDS = [
  'putAccount',
  'voidDeposit',
  'startReconciliation',
  'matchBankLines',
  'postBankLine',
  'completeReconciliation',
  'discardReconciliation',
  'chooseAssetAccounts',
  'putAssetInService',
  'depreciateAssets',
  'disposeOfAsset',
  'chooseBetweenAccounts',
  'postBetweenCompanies',
  'reverseBetweenCompanies',
] as const satisfies readonly StepEngineKind[];
type Kind = (typeof KINDS)[number];
const chain: Parameters<typeof withMonthlyBooks>[1][number][] = [logType];
const actionOf = new Map<Kind, string>();
for (const kind of KINDS) {
  const made = bookButton(chain, LOG, kind, `Do ${kind}`);
  chain.push(made.button);
  actionOf.set(kind, made.actionId);
}
const dayBefore = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);
const LISTS = [
  'northstar.app:permission.bookkeeping_report_read',
  'northstar.ledger:permission.journal_read',
];
/** These lists, and each right over things that are kept but this one. */
const only = (right: 'configure' | 'depreciate' | 'dispose') => [
  ...LISTS,
  ...['configure', 'depreciate', 'dispose'].flatMap((one) =>
    one === right ? [] : [`northstar.ledger:permission.assets_${one}`],
  ),
];
const COMPANY_TYPE = 'northstar.app:entity.legal_entity';
const ASSETS = 'northstar.ledger:capability.fixed_assets';
const kept = (...rights: readonly ('configure' | 'depreciate' | 'dispose')[]) =>
  rights.flatMap(
    (one) =>
      [
        [
          `northstar.app:permission.bookkeeping_fixed_asset_${one}`,
          COMPANY_TYPE,
        ],
        [`northstar.ledger:permission.assets_${one}`, ASSETS],
      ] as const,
  );
const BETWEEN = [
  'northstar.ledger:permission.intercompany_post',
  'northstar.ledger:capability.journal',
] as const;

test('no question of the books is without a way to answer it', async (t) => {
  await withMonthlyBooks('books-ease-written', chain, async (w) => {
    const g = booksGaps(w);
    const f = await ledgerFileWorld(w);
    // Books that start long ago: more than two years of months.
    const old = await f.company('OLDQ', 'Old Quay');
    const here = {
      [COMPANY]: await g.log('Low water'),
      [old]: await g.log('High water', old),
    };
    await g.holds(
      'manager',
      null,
      [],
      [],
      [...kept('configure', 'depreciate', 'dispose'), BETWEEN],
    );
    const at = (kind: Kind, company: string = COMPANY, actor = 'manager') =>
      g.at(LOG, here[company]!, actionOf.get(kind)!, { company, actor });
    const send = (
      kind: Kind,
      form: Readonly<Record<string, string>>,
      company: string = COMPANY,
      actor?: string,
    ) =>
      at(kind, company, actor).send({
        'ask:company': company,
        ...Object.fromEntries(
          Object.entries(form).map(([name, value]) => [
            name.includes(':') || name === 'stepStage' ? name : `ask:${name}`,
            value,
          ]),
        ),
      });
    const open = async (kind: Kind, company?: string, actor?: string) => {
      const form = await at(kind, company, actor).open();
      assert.equal(form.status, 200, form.text.slice(0, 900));
      return form;
    };
    const review = (answer: Answered) => {
      assert.equal(answer.status, 200, answer.text.slice(0, 1_500));
      assert.match(answer.html, /name="stepYes"|value="confirm"/u, answer.text);
      return answer;
    };
    const done = async (
      kind: Kind,
      answer: Answered,
      company?: string,
      actor?: string,
    ) => {
      const said = await at(kind, company, actor).yes(review(answer));
      assert.match(said.text, /Done: /u, said.text.slice(0, 900));
    };
    /** A box a person types in, and no menu in its place. */
    const typed = (html: string, ask: string) => {
      assert.match(html, new RegExp(`<input[^>]*name="ask:${ask}"`, 'u'), ask);
      assert.doesNotMatch(html, new RegExp(`<select name="ask:${ask}"`, 'u'));
    };
    const [early, late] = [firstOf(-2), firstOf(-1)];
    const [earlyEnd, lateEnd] = [dayBefore(late), dayBefore(firstOf(0))];
    const statement = (
      bank: string,
      from: string,
      till: string,
      opening: string,
      closing: string,
      lines: string,
      currency = 'CAD',
    ) =>
      send('startReconciliation', {
        bankAccountId: bank,
        currency,
        periodStart: from,
        periodEnd: till,
        openingBalance: opening,
        closingBalance: closing,
        statementCsv: `Date,Amount,Description\n${lines}`,
      });
    const bank = w.accounts.get(`${COMPANY} 1010`)!;

    await t.test(
      'a bank fee is named by its day, words and amount, on the account of the form',
      async () => {
        const banks = await open('startReconciliation');
        const idOf = (words: RegExp) =>
          pick(banks.html, 'bankAccountId', words)['ask:bankAccountId']!;
        const [first, second] = [idOf(/Bank/u), idOf(/Till/u)];
        await done(
          'startReconciliation',
          await statement(
            first,
            early,
            earlyEnd,
            '0.00',
            '-5.00',
            `${earlyEnd},-5.00,Fee of the bank\n`,
          ),
        );
        await done(
          'startReconciliation',
          await statement(
            second,
            early,
            earlyEnd,
            '0.00',
            '-7.00',
            `${early},-7.00,Fee of the till\n`,
          ),
        );
        // Two statements wait: the first line of the one, then the other account.
        const chosen = await send('postBankLine', {
          stepStage: 'edit',
          bankAccountId: first,
        });
        const line = pick(chosen.html, 'statementLine', /Fee of the bank/u);
        const fees = pick(chosen.html, 'accountId', /Bank fees/u);
        const changed = review(
          await send('postBankLine', {
            bankAccountId: second,
            ...line,
            ...fees,
          }),
        );
        assert.match(changed.text, /Fee of the till.*-7\.00 CAD/u);
        assert.doesNotMatch(changed.text, /Fee of the bank|-5\.00/u);
        // Another statement under the same number, after the review was read.
        await done(
          'discardReconciliation',
          await send('discardReconciliation', {
            bankAccountId: second,
            reason: 'The wrong file',
          }),
        );
        await done(
          'startReconciliation',
          await statement(
            second,
            early,
            earlyEnd,
            '0.00',
            '-9.00',
            `${early},-9.00,Something else\n`,
          ),
        );
        await done(
          'postBankLine',
          await send('postBankLine', {
            bankAccountId: first,
            ...line,
            ...fees,
          }),
        );
        const stale = await at('postBankLine').yes(changed);
        assert.match(stale.text, /Something changed .*Nothing was done/u);
        // A line that is on none of them.
        const gone = await send('postBankLine', {
          bankAccountId: second,
          statementLine: '9',
          ...fees,
        });
        assert.match(gone.text, /not there any more|not on the list/u);
      },
    );

    await t.test(
      'a bank month ends though what it lacks stands on no list',
      async () => {
        await done(
          'completeReconciliation',
          await send('completeReconciliation', { bankAccountId: bank }),
        );
        // A cheque of the month that is finished, booked after it was.
        await f.write(COMPANY, early, [
          ['6000', 'D', 4_000],
          ['1010', 'C', 4_000],
        ]);
        const { n } = (
          await w.asOwner<{ n: string }>(
            'SELECT max(entry_number)::text AS n FROM platform.ledger_entries WHERE company_id=$1',
            [COMPANY],
          )
        )[0]!;
        await done(
          'startReconciliation',
          await statement(bank, late, lateEnd, '-5.00', '-5.00', ''),
        );
        const form = await send('completeReconciliation', {
          stepStage: 'edit',
          bankAccountId: bank,
        });
        assert.match(form.html, /name="ask:outstanding@\+"/u);
        assert.doesNotMatch(form.text, /None that has to be named/u);
        const named = await send('completeReconciliation', {
          bankAccountId: bank,
          'ask:outstanding@+': `${n}:2`,
        });
        assert.match(named.text, /-40\.00/u);
        await done('completeReconciliation', named);
        // Who may not see that list has the same box.
        await g.holds('buyer', null, LISTS);
        assert.match(
          (
            await send(
              'completeReconciliation',
              { stepStage: 'edit', bankAccountId: bank },
              COMPANY,
              'buyer',
            )
          ).html,
          /name="ask:outstanding@\+"/u,
        );
      },
    );

    await t.test(
      'two open statements on one account, each in its own currency',
      async () => {
        // CURRENCY-1: these books are in CAD, so dollars are set up first.
        await setUpOtherCurrencies(
          { query: (text, values) => w.asOwner(text, values) },
          COMPANY,
          { USD: [[early, '1.35']] },
          ['6970', '6980'],
        );
        // The till has one in CAD already, with “Something else” of -9.00.
        const till = w.accounts.get(`${COMPANY} 1000`)!;
        await done(
          'startReconciliation',
          await statement(
            till,
            early,
            earlyEnd,
            '0.00',
            '-3.00',
            `${early},-3.00,Fee in dollars\n`,
            'USD',
          ),
        );
        for (const kind of ['postBankLine', 'matchBankLines'] as const) {
          // What the form holds goes back, with what a person changes in it.
          const press = async (
            form: string,
            change: Readonly<Record<string, string>>,
            stepStage: 'edit' | 'review',
          ) => {
            const sent = await at(kind).send({
              ...sentBy(form),
              ...change,
              stepStage,
            });
            return sent;
          };
          const first = await open(kind);
          const account = pick(first.html, 'bankAccountId', /Till/u);
          const which = await press(first.html, account, 'edit');
          assert.match(which.text, /Choose the currency first/u);
          assert.doesNotMatch(which.text, /Nothing is listed here for you/u);
          // No review of a bare number: which statement is not known yet.
          const bare = await press(
            which.html,
            kind === 'postBankLine'
              ? {
                  'ask:statementLine': '1',
                  ...pick(which.html, 'accountId', /Bank fees/u),
                }
              : {},
            'review',
          );
          assert.match(
            bare.text,
            /open statements in more than one currency\. Choose the currency\./u,
          );
          const none = await press(
            which.html,
            { 'ask:currency': 'EUR' },
            'edit',
          );
          assert.match(none.text, /Choose the currency first/u);
          const chosen = await press(
            which.html,
            { 'ask:currency': 'USD' },
            'edit',
          );
          assert.equal(sentBy(chosen.html)['ask:currency'], 'USD');
          assert.match(chosen.text, /Fee in dollars/u);
          assert.doesNotMatch(chosen.text, /Something else|In USD\./u);
          if (kind === 'postBankLine') {
            const seen = review(
              await press(
                chosen.html,
                {
                  ...pick(chosen.html, 'statementLine', /Fee in dollars/u),
                  ...pick(chosen.html, 'accountId', /Bank fees/u),
                },
                'review',
              ),
            );
            assert.match(seen.text, /Fee in dollars, -3\.00 USD/u);
            // What it is worth in the books stands there before the yes.
            assert.match(seen.text, /4\.05/u);
            assert.doesNotMatch(seen.text, /Something else/u);
          }
          const other = await press(
            chosen.html,
            { 'ask:currency': 'CAD' },
            'edit',
          );
          assert.match(other.text, /Something else/u);
          assert.doesNotMatch(other.text, /Fee in dollars/u);
        }
      },
    );

    await t.test('an account behind the first thousand', async () => {
      await f.manyAccounts(COMPANY, 1_050);
      const last = review(
        await send('putAccount', {
          code: '8049',
          kind: 'expense',
          label: 'Named anew',
          active: 'yes',
        }),
      );
      assert.match(last.text, /“8049 Cost 8049” is there already/u);
      assert.doesNotMatch(last.text, /switched off/u);
      await done('putAccount', last);
      // Without the list the number is typed, and so is what is asked about it.
      const form = await open('putAccount', COMPANY, 'buyer');
      typed(form.html, 'code');
      assert.doesNotMatch(form.text, /8049|switched off/u);
    });

    await t.test('a thing bought long before many others', async () => {
      const accounts = [
        ['1500', 'fixed_asset', 'Boats'],
        ['1590', 'accumulated_depreciation', 'Wear of boats'],
      ] as const;
      for (const [code, kind, name] of accounts) {
        const id = randomUUID();
        w.accounts.set(`${old} ${code}`, id);
        await w.asOwner(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
          [old, id, code, `northstar.ledger:role.${kind}`, name],
        );
      }
      await done(
        'chooseAssetAccounts',
        await send(
          'chooseAssetAccounts',
          {
            accumulatedAccountCode: '1590',
            expenseAccountCode: '6000',
            disposalAccountCode: '4000',
          },
          old,
        ),
        old,
      );
      const bought = firstOf(-30);
      await f.write(old, bought, [
        ['1500', 'D', 60_000],
        ['3000', 'C', 60_000],
      ]);
      for (let entry = 0; entry < 3; entry += 1)
        await f.write(old, late, [
          ...Array.from({ length: 200 }, () => ['1500', 'D', 100] as const),
          ['3000', 'C', 20_000],
        ]);
      const form = await open('putAssetInService', old);
      assert.match(form.text, /The newest 500 stand here/u);
      const thing = {
        description: 'Skiff',
        inService: bought,
        lifeMonths: '60',
        residual: '0.00',
      };
      // Written as its entry; what only begins like it is not taken for it.
      await done(
        'putAssetInService',
        await send(
          'putAssetInService',
          { ...thing, 'find:entryNumber': '1:1' },
          old,
        ),
        old,
      );
      const newer = review(
        await send(
          'putAssetInService',
          { ...thing, 'find:entryNumber': 'entry 4, line 200' },
          old,
        ),
      );
      assert.match(newer.text, /debit 1\.00 CAD.*Its line there200/u);
      // One pick names one line, and says it once.
      for (const [entryNumber, lineNumber, says] of [
        ['4:200', '3', /“4:200” says line 200 and “3” stands beside it/u],
        ['4:200:1', '', /“4:200:1” is no entry and line/u],
        ['4:', '3', /“4:” is no entry and line/u],
      ] as const) {
        const twice = await send(
          'putAssetInService',
          { ...thing, entryNumber, lineNumber },
          old,
        );
        assert.match(twice.text, says);
        assert.doesNotMatch(twice.html, /name="stepYes"|value="confirm"/u);
      }
      review(
        await send(
          'putAssetInService',
          { ...thing, entryNumber: '4:200', lineNumber: '200' },
          old,
        ),
      );
      // With the right to choose such things, and none to read the journals.
      await g.holds('buyer', null, only('configure'));
      const bare = await open('putAssetInService', old, 'buyer');
      typed(bare.html, 'entryNumber');
      assert.match(bare.text, /its entry and line, such as 12:3/u);
      assert.doesNotMatch(bare.text, /Boats/u);
    });

    await t.test('the wear of a month from years ago', async () => {
      const month = firstOf(-30).slice(0, 7);
      const form = await open('depreciateAssets', old);
      const named = new Intl.DateTimeFormat('en', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(Date.parse(`${month}-01T00:00:00Z`));
      assert.equal(boxOf(form.html, 'month'), named);
      assert.ok(wordsOf(form.html, 'month').length > 24);
      // Who books the wear and may not read the journals writes the month.
      await g.holds('buyer', null, only('depreciate'));
      const bare = await open('depreciateAssets', old, 'buyer');
      typed(bare.html, 'month');
      assert.match(bare.text, /year and month, such as 2026-11/u);
      await done(
        'depreciateAssets',
        await send('depreciateAssets', { month }, old, 'buyer'),
        old,
        'buyer',
      );
      // It is older than all that are listed now, and is taken back all the same.
      const later = await open('depreciateAssets', old);
      assert.ok(!wordsOf(later.html, 'month').includes(named));
      assert.match(later.text, /An older month is written as year and month/u);
      await done(
        'depreciateAssets',
        await send(
          'depreciateAssets',
          { 'find:month': month, reverseAssetNumber: '1' },
          old,
        ),
        old,
      );
    });

    await t.test('a thing that goes, for who may only let it go', async () => {
      await g.holds('buyer', null, only('dispose'));
      const bare = await open('disposeOfAsset', old, 'buyer');
      typed(bare.html, 'assetNumber');
      assert.doesNotMatch(bare.text, /Skiff/u);
      const gone = await send(
        'disposeOfAsset',
        { assetNumber: '1', date: firstOf(0) },
        old,
        'buyer',
      );
      // The books judge the number: nothing calls it missing from a list.
      assert.match(
        gone.text,
        /earlier month of this asset is not depreciated/u,
      );
    });

    await t.test('an older deposit is written by its number', async () => {
      // Deposits by the row: only their places in time matter here.
      const client = await w.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SET LOCAL session_replication_role = replica');
        await client.query(
          `INSERT INTO platform.bank_deposits(tenant_id,environment_id,company_id,deposit_id,bank_account_id,currency_code,total,entry_id,state,invocation_id,principal_id)
           SELECT x.tenant_id,x.environment_id,x.company_id,gen_random_uuid(),$2,'CAD',100,x.entry_id,'posted',gen_random_uuid(),gen_random_uuid()
             FROM platform.ledger_entries x CROSS JOIN LATERAL generate_series(1, CASE WHEN x.entry_number=1 THEN 1 ELSE 60 END)
            WHERE x.company_id=$1 AND x.entry_number IN (1,2)`,
          [COMPANY, bank],
        );
        await client.query('COMMIT');
      } finally {
        client.release();
      }
      const form = await open('voidDeposit');
      assert.doesNotMatch(wordsOf(form.html, 'depositId').join(), /entry 1\b/u);
      const older = await send('voidDeposit', {
        'find:depositId': '1',
        date: firstOf(0),
        reason: 'It never came',
      });
      assert.doesNotMatch(older.text, /Nothing on the list|have “1”/u);
      assert.match(review(older).text, /1\.00/u);
    });

    await t.test('a step between two companies, older than all', async () => {
      for (const company of [COMPANY, old])
        for (const [code, kind] of [
          ['1700', 'other_current_asset'],
          ['2700', 'other_current_liability'],
        ] as const)
          await w.asOwner(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
            [
              company,
              randomUUID(),
              code,
              `northstar.ledger:role.${kind}`,
              `Between ${code}`,
            ],
          );
      for (const [company, partner] of [
        [COMPANY, old],
        [old, COMPANY],
      ] as const)
        await done(
          'chooseBetweenAccounts',
          await send(
            'chooseBetweenAccounts',
            {
              counterpartyCode: partner,
              dueFromCode: '1700',
              dueToCode: '2700',
            },
            company,
          ),
          company,
        );
      await done(
        'postBetweenCompanies',
        await send('postBetweenCompanies', {
          counterpartyCode: old,
          currency: 'CAD',
          amount: '40.00',
          date: firstOf(0),
          fromAccountCode: '1010',
          toAccountCode: '6000',
        }),
      );
      const { id } = (
        await w.asOwner<{ id: string }>(
          'SELECT transaction_id AS id FROM platform.ledger_intercompany_transactions',
        )
      )[0]!;
      const picked = pick(
        (await open('reverseBetweenCompanies')).html,
        'transactionId',
        /to OLDQ.*40\.00 CAD/u,
      );
      // The review says which one in words.
      assert.match(
        review(
          await send('reverseBetweenCompanies', {
            ...picked,
            date: firstOf(0),
          }),
        ).text,
        /to OLDQ.*40\.00 CAD/u,
      );
      const client = await w.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SET LOCAL session_replication_role = replica');
        await client.query(
          `INSERT INTO platform.ledger_intercompany_transactions(tenant_id,environment_id,transaction_id,request_key,request_digest,principal_id,from_company_id,to_company_id,currency_code,amount,from_entry_id,to_entry_id)
           SELECT tenant_id,environment_id,gen_random_uuid(),gen_random_uuid(),request_digest,principal_id,from_company_id,to_company_id,currency_code,amount,from_entry_id,to_entry_id
             FROM platform.ledger_intercompany_transactions, generate_series(1,5000)`,
        );
        await client.query('COMMIT');
      } finally {
        client.release();
      }
      const many = await open('reverseBetweenCompanies');
      assert.match(many.text, /The last 5000 stand here/u);
      await done(
        'reverseBetweenCompanies',
        await send('reverseBetweenCompanies', {
          'find:transactionId': id,
          date: firstOf(0),
        }),
      );
      // Who may do it in this company alone is told of none, and can write one.
      await g.holds('buyer', null, [BETWEEN[0]]);
      await w.pool.query(
        `WITH made AS (
           INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
           VALUES ($1,$2,gen_random_uuid(),'between-here') RETURNING role_id), may AS (
           INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT $1,$2,role_id,$3,$4 FROM made)
         INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
         SELECT $1,$2,gen_random_uuid(),$5,role_id,$6 FROM made`,
        [
          w.tenantId,
          w.environmentId,
          ...BETWEEN,
          await w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=buyer' } },
            (view) =>
              Promise.resolve(
                trustedContextForRequestRuntimeView(view).principalId,
              ),
          ),
          COMPANY,
        ],
      );
      const bare = await open('reverseBetweenCompanies', COMPANY, 'buyer');
      typed(bare.html, 'transactionId');
      assert.doesNotMatch(bare.text, /to OLDQ|40\.00/u);
    });
  });
});
