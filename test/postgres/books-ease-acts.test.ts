// postgres-suite: postgres-861 (estimate 60 s)
/**
 * BOOKS-EASE-1 on PostgreSQL: the acts of the books ask for what a person knows
 * and offer the rest, on the page of a record type no line of the program names.
 * Everything that is sent was picked from the form that was shown; an account
 * number, an entry number or a line number is never written down here.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  bookButton,
  booksGaps,
  LOG,
  logType,
  type Answered,
} from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import { firstOf, withMonthlyBooks } from '../helpers/monthly-books-world.js';
import { boxOf, choiceOf, choicesIn, ticksIn } from '../helpers/ask-boxes.js';

const KINDS = [
  'putAccount',
  'closeBooks',
  'reopenBooks',
  'startReconciliation',
  'matchBankLines',
  'postBankLine',
  'completeReconciliation',
  'reopenReconciliation',
  'chooseAssetAccounts',
  'putAssetInService',
  'depreciateAssets',
  'disposeOfAsset',
  'chooseBetweenAccounts',
  'postBetweenCompanies',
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

test(
  'the acts of the books offer what they need',
  { timeout: 600_000 },
  async (t) => {
    await withMonthlyBooks('books-ease-acts', chain, async (w) => {
      const g = booksGaps(w);
      const f = await ledgerFileWorld(w);
      const record = await g.log('Low water');
      const other = await f.company('NEAP', 'Neap Tide');
      await g.holds('manager', null);
      const at = (kind: Kind, more = {}) =>
        g.at(LOG, record, actionOf.get(kind)!, more);
      const first = firstOf(-1);
      const last = dayBefore(firstOf(0));
      const open = async (kind: Kind) => {
        const form = await at(kind).open();
        assert.equal(form.status, 200, form.text.slice(0, 900));
        return form;
      };
      const done = async (kind: Kind, review: Answered) => {
        assert.equal(review.status, 200, review.text.slice(0, 1_500));
        const said = await at(kind).yes(review);
        assert.match(said.text, /Done: /u, said.text.slice(0, 900));
        return review;
      };
      await f.write(COMPANY, firstOf(-2), [
        ['1010', 'D', 100_000],
        ['3000', 'C', 100_000],
      ]);
      await f.write(COMPANY, first, [
        ['6000', 'D', 85_000],
        ['1010', 'C', 85_000],
      ]);

      await t.test('a new account, its kind in words', async () => {
        const form = await open('putAccount');
        assert.match(
          form.html,
          /<option value="1010">1010 Bank, 150\.00 CAD</u,
        );
        await done(
          'putAccount',
          await at('putAccount').review({
            company: COMPANY,
            code: '6150',
            kind: choiceOf(form.html, 'kind', 'Costs'),
            label: 'Moorings',
            active: boxOf(form.html, 'active'),
          }),
        );
        // By a number that is there, it is that account that changes.
        const again = await at('putAccount').review({
          company: COMPANY,
          code: '6150',
          label: 'Mooring fees',
          active: 'yes',
          expectedActive: 'yes',
        });
        assert.match(again.text, /Moorings/u);
        await done('putAccount', again);
      });

      await t.test('a bank month, from the statement to its end', async () => {
        const start = await open('startReconciliation');
        assert.equal(boxOf(start.html, 'periodStart'), first);
        assert.equal(boxOf(start.html, 'periodEnd'), last);
        assert.equal(boxOf(start.html, 'currency'), 'CAD');
        const bank = choiceOf(start.html, 'bankAccountId', /Bank/u);
        // Only what holds money is offered.
        assert.deepEqual(
          choicesIn(start.html, 'bankAccountId').map(({ words }) => words),
          ['1000 Till', '1010 Bank, 150.00 CAD'],
        );
        await done(
          'startReconciliation',
          await at('startReconciliation').review({
            company: COMPANY,
            bankAccountId: bank,
            currency: 'CAD',
            periodStart: first,
            periodEnd: last,
            openingBalance: '1000.00',
            closingBalance: '145.00',
            statementCsv: `Date,Amount,Description\n${first},-850.00,Harbour rent\n${last},-5.00,Fee of the month\n`,
          }),
        );

        const match = await open('matchBankLines');
        // The one open statement, and the one entry its line can mean.
        assert.equal(boxOf(match.html, 'bankAccountId'), bank);
        const ticks = ticksIn(match.html, 'pairs');
        assert.equal(ticks.length, 1);
        assert.match(ticks[0]!.words, /Harbour rent.*Entry 2/u);
        assert.equal(ticks[0]!.ticked, true);
        assert.match(match.text, /1 ticked, CAD -850\.00/u);
        assert.match(match.text, /Nothing in the books is .*Fee of the month/u);
        await done(
          'matchBankLines',
          await at('matchBankLines').review({
            company: COMPANY,
            bankAccountId: bank,
            pairs: ticks[0]!.id,
          }),
        );

        const fee = await open('postBankLine');
        await done(
          'postBankLine',
          await at('postBankLine').review({
            company: COMPANY,
            bankAccountId: bank,
            statementLine: choiceOf(fee.html, 'statementLine', /Fee of/u),
            accountId: choiceOf(fee.html, 'accountId', /Bank fees/u),
          }),
        );
        const nothing = await at('matchBankLines').review({
          company: COMPANY,
          bankAccountId: bank,
        });
        assert.match(nothing.text, /Tick at least one line/u);

        const finish = await open('completeReconciliation');
        const review = await done(
          'completeReconciliation',
          await at('completeReconciliation').review({
            company: COMPANY,
            bankAccountId: boxOf(finish.html, 'bankAccountId'),
          }),
        );
        assert.match(review.text, /No outstanding items/u);
      });

      await t.test('a month is closed and opened again', async () => {
        const close = await open('closeBooks');
        assert.equal(boxOf(close.html, 'date'), last);
        assert.match(close.text, /No month is closed yet/u);
        await done(
          'closeBooks',
          await at('closeBooks').review({ company: COMPANY, date: last }),
        );
        const reopen = await open('reopenBooks');
        assert.equal(boxOf(reopen.html, 'date'), dayBefore(first));
        assert.match(reopen.text, /Closed up to and with/u);
        const stale = await at('reopenBooks').review({
          company: COMPANY,
          date: dayBefore(first),
          reason: 'A bill came late',
        });
        await done('reopenBooks', stale);
        // The same yes under another form: the books moved since.
        const late = await at('reopenBooks').yes(
          stale,
          '00000000-0000-4000-8000-0000000000aa',
        );
        assert.equal(late.status, 409, late.text.slice(0, 500));
      });

      await t.test('two own companies, each by its name', async () => {
        for (const [code, kind, name] of [
          ['1700', 'Other current assets', 'Lent to own companies'],
          ['2700', 'Other current debts', 'Owed to own companies'],
        ] as const)
          for (const company of [COMPANY, other]) {
            const form = await open('putAccount');
            await done(
              'putAccount',
              await at('putAccount').review({
                company,
                code,
                kind: choiceOf(form.html, 'kind', kind),
                label: name,
                active: 'yes',
              }),
            );
          }
        for (const [company, partner] of [
          [COMPANY, other],
          [other, COMPANY],
        ] as const) {
          const form = await at('chooseBetweenAccounts').review({ company });
          await done(
            'chooseBetweenAccounts',
            await at('chooseBetweenAccounts').review({
              company,
              counterpartyCode: choicesIn(form.html, 'counterpartyCode').find(
                ({ id }) => id === partner,
              )!.id,
              dueFromCode: choiceOf(form.html, 'dueFromCode', /Lent/u),
              dueToCode: choiceOf(form.html, 'dueToCode', /Owed/u),
            }),
          );
        }
        const partial = {
          company: COMPANY,
          counterpartyCode: other,
          currency: 'CAD',
          amount: '40.00',
          date: first,
        };
        const form = await at('postBetweenCompanies').review(partial);
        // The accounts of the other company are its own.
        assert.doesNotMatch(
          choicesIn(form.html, 'toAccountCode')
            .map(({ words }) => words)
            .join(),
          /150\.00|Mooring/u,
        );
        const review = await done(
          'postBetweenCompanies',
          await at('postBetweenCompanies').review({
            ...partial,
            fromAccountCode: choiceOf(form.html, 'fromAccountCode', /Bank,/u),
            toAccountCode: choiceOf(form.html, 'toAccountCode', /Rent/u),
          }),
        );
        assert.match(review.text, /Neap Tide/u);
      });

      await t.test('things the company keeps', async () => {
        for (const [code, kind, name] of [
          ['1500', 'Fixed assets', 'Boats'],
          ['1590', 'Depreciation of fixed assets', 'Wear of boats'],
        ] as const) {
          const form = await open('putAccount');
          await done(
            'putAccount',
            await at('putAccount').review({
              company: COMPANY,
              code,
              kind: choiceOf(form.html, 'kind', kind),
              label: name,
              active: 'yes',
            }),
          );
        }
        const accounts = await open('chooseAssetAccounts');
        await done(
          'chooseAssetAccounts',
          await at('chooseAssetAccounts').review({
            company: COMPANY,
            accumulatedAccountCode: boxOf(
              accounts.html,
              'accumulatedAccountCode',
            ),
            expenseAccountCode: choiceOf(
              accounts.html,
              'expenseAccountCode',
              /Mooring/u,
            ),
            disposalAccountCode: choiceOf(
              accounts.html,
              'disposalAccountCode',
              /Sales/u,
            ),
          }),
        );
        const id = (
          await w.asOwner<{ id: string }>(
            "SELECT account_id AS id FROM platform.ledger_accounts WHERE company_id=$1 AND account_code='1500'",
            [COMPANY],
          )
        )[0]!.id;
        w.accounts.set(`${COMPANY} 1500`, id);
        await f.write(COMPANY, first, [
          ['1500', 'D', 60_000],
          ['3000', 'C', 60_000],
        ]);
        const bought = await open('putAssetInService');
        await done(
          'putAssetInService',
          await at('putAssetInService').review({
            company: COMPANY,
            description: 'Skiff',
            entryNumber: choiceOf(
              bought.html,
              'entryNumber',
              /Boats, 600\.00/u,
            ),
            inService: first,
            lifeMonths: '60',
            residual: '0.00',
          }),
        );
        const wear = await open('depreciateAssets');
        const month = boxOf(wear.html, 'month');
        assert.equal(month, first.slice(0, 7));
        const review = await done(
          'depreciateAssets',
          await at('depreciateAssets').review({ company: COMPANY, month }),
        );
        assert.match(review.text, /10\.00/u);
        const gone = await open('disposeOfAsset');
        assert.match(
          choicesIn(gone.html, 'assetNumber')[0]!.words,
          /1 Skiff, 590\.00 CAD, in service/u,
        );
      });

      await t.test(
        'who may not read the books is offered none of it',
        async () => {
          await g.holds('buyer', null, [
            'northstar.app:permission.bookkeeping_report_read',
            'northstar.ledger:permission.journal_read',
          ]);
          const form = await at('startReconciliation', {
            actor: 'buyer',
          }).open();
          assert.equal(form.status, 200, form.text.slice(0, 500));
          assert.match(form.text, /You may not see the list/u);
          assert.doesNotMatch(form.text, /1010|Till/u);
          // With the ledger's own right, but not the statements': names, no sums.
          await g.holds('buyer', null, [
            'northstar.app:permission.bookkeeping_report_read',
          ]);
          const names = await at('startReconciliation', {
            actor: 'buyer',
          }).open();
          assert.deepEqual(
            choicesIn(names.html, 'bankAccountId').map(({ words }) => words),
            ['1000 Till', '1010 Bank'],
          );
        },
      );
    });
  },
);
