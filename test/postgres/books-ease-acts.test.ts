// postgres-suite: postgres-580 (estimate 137 s)
/**
 * BOOKS-EASE-1 on PostgreSQL: the acts of the books ask for what a person knows
 * and offer the rest, on the page of a record type no line of the program names.
 * Everything that is sent was picked from the form that was shown; an account
 * number, an entry number or a line number is never written down here.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { withTrustedRequestRead } from '../../packages/postgres-provider/src/request-context.js';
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
import {
  firstOf,
  NS,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { joinedOnce } from '../helpers/engine-joined.js';
import { boxOf, pick, ticksIn, wordsOf } from '../helpers/ask-boxes.js';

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
/** The same act once more, as a company words it: the reason is picked from its
 * own harbour logs, by their name. */
const given = bookButton(
  chain,
  LOG,
  'reopenBooks',
  'Open it for a reason',
  undefined,
  {
    Reason: { list: 'Harbour logs', column: 'Name' },
  },
);
chain.push(given.button);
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
      // Things kept and used, and steps between companies, are given by name.
      const COMPANY_TYPE = 'northstar.app:entity.legal_entity';
      const ASSETS = 'northstar.ledger:capability.fixed_assets';
      await g.holds(
        'manager',
        null,
        [],
        [],
        [
          ...['configure', 'depreciate', 'dispose'].flatMap(
            (one) =>
              [
                [
                  `northstar.app:permission.bookkeeping_fixed_asset_${one}`,
                  COMPANY_TYPE,
                ],
                [`northstar.ledger:permission.assets_${one}`, ASSETS],
              ] as const,
          ),
          [
            'northstar.ledger:permission.intercompany_post',
            'northstar.ledger:capability.journal',
          ],
        ],
      );
      const at = (kind: Kind, more = {}) =>
        g.at(LOG, record, actionOf.get(kind)!, more);
      const first = firstOf(-1);
      const last = dayBefore(firstOf(0));
      /** STANDING-YES-1: what the acts done inside one transaction stand on. */
      const thing = {
        entityId: `${NS}:entity.${LOG}`,
        recordId: record,
        company: COMPANY,
      };
      /** What a form would send, by the ask. */
      const plain = (sent: Readonly<Record<string, string>>) =>
        Object.fromEntries(
          Object.entries(sent).map(([id, value]) => [
            id.replace(/^ask:/u, ''),
            value,
          ]),
        );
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
          await at('putAccount').send({
            'ask:company': COMPANY,
            'ask:code': '6150',
            ...pick(form.html, 'kind', 'Costs'),
            'ask:label': 'Moorings',
            'ask:active': boxOf(form.html, 'active'),
          }),
        );
        // By a number that is there, it is that account that changes.
        const again = await at('putAccount').send({
          'ask:company': COMPANY,
          'ask:code': '6150',
          'ask:label': 'Mooring fees',
          'ask:active': 'yes',
          'ask:expectedActive': 'yes',
        });
        assert.match(again.text, /Moorings/u);
        await done('putAccount', again);
      });

      await t.test(
        'one that is switched off is offered for nothing',
        async () => {
          const till = (active: string) =>
            at('putAccount').send({
              'ask:company': COMPANY,
              'ask:code': '1030',
              'ask:kind': 'cash',
              'ask:label': 'Old till',
              'ask:active': active,
            });
          const banks = async () =>
            wordsOf((await open('startReconciliation')).html, 'bankAccountId');
          await done('putAccount', await till('yes'));
          assert.ok((await banks()).includes('1030 Old till'));
          await done('putAccount', await till('no'));
          assert.ok(!(await banks()).includes('1030 Old till'));
          // To switch it on again it is still there.
          const again = await open('putAccount');
          assert.match(again.html, /<option value="1030">1030 Old till</u);
          assert.match(
            (await till('yes')).text,
            /“1030 Old till” is there already/u,
          );
        },
      );

      await t.test('a bank month, from the statement to its end', async () => {
        const start = await open('startReconciliation');
        assert.equal(boxOf(start.html, 'periodStart'), first);
        assert.equal(boxOf(start.html, 'periodEnd'), last);
        assert.equal(boxOf(start.html, 'currency'), 'CAD');
        const bank = pick(start.html, 'bankAccountId', /Bank/u)[
          'ask:bankAccountId'
        ]!;
        // Only what holds money is offered.
        assert.deepEqual(wordsOf(start.html, 'bankAccountId'), [
          '1000 Till',
          '1010 Bank, 150.00 CAD',
        ]);
        await done(
          'startReconciliation',
          await at('startReconciliation').send({
            'ask:company': COMPANY,
            'ask:bankAccountId': bank,
            'ask:currency': 'CAD',
            'ask:periodStart': first,
            'ask:periodEnd': last,
            'ask:openingBalance': '1000.00',
            'ask:closingBalance': '143.00',
            'ask:statementCsv': `Date,Amount,Description\n${first},-850.00,Harbour rent\n${last},-5.00,Fee of the month\n${last},-2.00,Stamps\n`,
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
          await at('matchBankLines').send({
            'ask:company': COMPANY,
            'ask:bankAccountId': bank,
            'ask:pairs': ticks[0]!.id,
          }),
        );

        const fee = await open('postBankLine');
        await joinedOnce(
          w.app.runtime,
          'postBankLine',
          thing,
          {
            company: COMPANY,
            bankAccountId: bank,
            ...plain(pick(fee.html, 'statementLine', /Stamps/u)),
            ...plain(pick(fee.html, 'accountId', /Bank fees/u)),
          },
          async () => (await g.entries()).length,
        );
        await done(
          'postBankLine',
          await at('postBankLine').send({
            'ask:company': COMPANY,
            'ask:bankAccountId': bank,
            ...pick(fee.html, 'statementLine', /Fee of/u),
            ...pick(fee.html, 'accountId', /Bank fees/u),
          }),
        );
        const nothing = await at('matchBankLines').send({
          'ask:company': COMPANY,
          'ask:bankAccountId': bank,
        });
        assert.match(nothing.text, /Tick at least one line/u);

        const finish = await open('completeReconciliation');
        const review = await done(
          'completeReconciliation',
          await at('completeReconciliation').send({
            'ask:company': COMPANY,
            'ask:bankAccountId': boxOf(finish.html, 'bankAccountId'),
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
          await at('closeBooks').send({
            'ask:company': COMPANY,
            'ask:date': last,
          }),
        );
        const reopen = await open('reopenBooks');
        assert.equal(boxOf(reopen.html, 'date'), dayBefore(first));
        assert.match(reopen.text, /Closed up to and with/u);
        const stale = await at('reopenBooks').send({
          'ask:company': COMPANY,
          'ask:date': dayBefore(first),
          'ask:reason': 'A bill came late',
        });
        await done('reopenBooks', stale);
        // The same yes under another form: the books moved since.
        const late = await at('reopenBooks').yes(
          stale,
          '00000000-0000-4000-8000-0000000000aa',
        );
        assert.equal(late.status, 409, late.text.slice(0, 500));
      });

      await t.test('a reason picked from the company’s own list', async () => {
        await g.log('Storm in the bay');
        await g.log('Quiet in the cove', other);
        const pressed = (more = {}) => g.at(LOG, record, given.actionId, more);
        const form = await pressed().open();
        assert.equal(form.status, 200, form.text.slice(0, 900));
        assert.deepEqual(wordsOf(form.html, 'reason').toSorted(), [
          'Low water',
          'Storm in the bay',
        ]);
        await w.closeThrough(last);
        const sent = {
          'ask:company': COMPANY,
          'ask:date': dayBefore(first),
        };
        // One of the other company is no reason here, and nothing says why.
        for (const no of ['Quiet in the cove', 'Never written']) {
          const refused = await pressed().send({ ...sent, 'ask:reason': no });
          assert.equal(refused.status, 422, refused.text.slice(0, 500));
          assert.match(refused.text, /is not on the list, or not any more/u);
        }
        const review = await pressed().send({
          ...sent,
          'ask:reason': 'Storm in the bay',
        });
        assert.equal(review.status, 200, review.text.slice(0, 900));
        assert.match((await pressed().yes(review)).text, /Done: /u);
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
              await at('putAccount').send({
                'ask:company': company,
                'ask:code': code,
                ...pick(form.html, 'kind', kind),
                'ask:label': name,
                'ask:active': 'yes',
              }),
            );
          }
        for (const [company, partner] of [
          [COMPANY, other],
          [other, COMPANY],
        ] as const) {
          const form = await at('chooseBetweenAccounts').send({
            'ask:company': company,
          });
          await done(
            'chooseBetweenAccounts',
            await at('chooseBetweenAccounts').send({
              'ask:company': company,
              ...pick(
                form.html,
                'counterpartyCode',
                partner === other ? /NEAP/u : /^(?!NEAP)/u,
              ),
              ...pick(form.html, 'dueFromCode', /Lent/u),
              ...pick(form.html, 'dueToCode', /Owed/u),
            }),
          );
        }
        const partial = {
          'ask:company': COMPANY,
          'ask:counterpartyCode': other,
          'ask:currency': 'CAD',
          'ask:amount': '40.00',
          'ask:date': first,
        };
        const form = await at('postBetweenCompanies').send(partial);
        // The accounts of the other company are its own.
        assert.doesNotMatch(
          wordsOf(form.html, 'toAccountCode').join(),
          /150\.00|Mooring/u,
        );
        const review = await done(
          'postBetweenCompanies',
          await at('postBetweenCompanies').send({
            ...partial,
            ...pick(form.html, 'fromAccountCode', /Bank,/u),
            ...pick(form.html, 'toAccountCode', /Rent/u),
          }),
        );
        assert.match(review.text, /NEAP/u);
        // Somebody who may post such a step in one of the two is not told of it.
        const POST = [
          'northstar.ledger:permission.intercompany_post',
          'northstar.ledger:capability.journal',
        ] as const;
        const address = new URL(w.databaseUrl);
        address.username = 'north_star_runtime';
        const runtime = new pg.Pool({ connectionString: address.href, max: 1 });
        const stepsFor = (actor: string) =>
          w.app.runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
            (view) =>
              withTrustedRequestRead(
                runtime,
                trustedContextForRequestRuntimeView(view),
                async (client) =>
                  (
                    await client.query<{ told: { steps: unknown[] } | null }>(
                      'SELECT platform.ledger_intercompany_steps($1,$2,$3) AS told',
                      [COMPANY, view.release.releaseId, view.pointer.fence],
                    )
                  ).rows[0]!.told,
              ),
          );
        assert.equal((await stepsFor('manager'))?.steps.length, 1);
        await g.holds('buyer', COMPANY, [], [], [POST]);
        assert.deepEqual((await stepsFor('buyer'))?.steps, []);
        // And one who may in the other alone learns nothing here.
        await g.holds('buyer', other, [], [], [POST]);
        assert.equal(await stepsFor('buyer'), null);
        await runtime.end();
        await g.holds('buyer', null, [
          'northstar.ledger:permission.journal_read',
        ]);
        const back = await open('reverseBetweenCompanies');
        await done(
          'reverseBetweenCompanies',
          await at('reverseBetweenCompanies').send({
            'ask:company': COMPANY,
            ...pick(back.html, 'transactionId', /to NEAP, 40\.00 CAD/u),
            'ask:date': first,
          }),
        );
        // Taken back once, it is offered no more.
        const none = await open('reverseBetweenCompanies');
        assert.doesNotMatch(none.text, /to NEAP/u);
        assert.match(none.html, /<input[^>]*name="ask:transactionId"/u);
      });

      await t.test('things the company keeps', async () => {
        for (const [code, kind, name] of [
          ['1500', 'Fixed assets', 'Boats'],
          ['1590', 'Depreciation of fixed assets', 'Wear of boats'],
        ] as const) {
          const form = await open('putAccount');
          await done(
            'putAccount',
            await at('putAccount').send({
              'ask:company': COMPANY,
              'ask:code': code,
              ...pick(form.html, 'kind', kind),
              'ask:label': name,
              'ask:active': 'yes',
            }),
          );
        }
        const accounts = await open('chooseAssetAccounts');
        await done(
          'chooseAssetAccounts',
          await at('chooseAssetAccounts').send({
            'ask:company': COMPANY,
            'ask:accumulatedAccountCode': boxOf(
              accounts.html,
              'accumulatedAccountCode',
            ),
            ...pick(accounts.html, 'expenseAccountCode', /Mooring/u),
            ...pick(accounts.html, 'disposalAccountCode', /Sales/u),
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
        const inUse = async () => {
          const bought = await open('putAssetInService');
          await done(
            'putAssetInService',
            await at('putAssetInService').send({
              'ask:company': COMPANY,
              'ask:description': 'Skiff',
              ...pick(bought.html, 'entryNumber', /Boats, 600\.00/u),
              'ask:inService': first,
              'ask:lifeMonths': '60',
              'ask:residual': '0.00',
            }),
          );
        };
        await inUse();
        // Taken back alone, though the form filled a day in by itself.
        const wrong = await open('putAssetInService');
        assert.notEqual(boxOf(wrong.html, 'inService'), '');
        await done(
          'putAssetInService',
          await at('putAssetInService').send({
            'ask:company': COMPANY,
            'ask:inService': boxOf(wrong.html, 'inService'),
            ...pick(wrong.html, 'withdrawAssetNumber', /1 Skiff/u),
          }),
        );
        await inUse();
        const wear = await open('depreciateAssets');
        const month = boxOf(wear.html, 'month');
        assert.match(month, new RegExp(` ${first.slice(0, 4)}$`, 'u'));
        const review = await done(
          'depreciateAssets',
          await at('depreciateAssets').send({
            'ask:company': COMPANY,
            'find:month': month,
          }),
        );
        assert.match(review.text, /10\.00/u);
        const gone = await open('disposeOfAsset');
        assert.match(
          wordsOf(gone.html, 'assetNumber')[0]!,
          /2 Skiff, 590\.00 CAD, in service/u,
        );
        await joinedOnce(
          w.app.runtime,
          'disposeOfAsset',
          thing,
          { company: COMPANY, assetNumber: '2', date: firstOf(0) },
          async () => (await g.entries()).length,
        );
        const books = Object.values(await w.books()).map(BigInt);
        assert.equal(
          books.reduce((sum, one) => sum + one, 0n),
          0n,
          'the books do not balance',
        );
      });

      await t.test('no books yet is not the same as no right', async () => {
        const dry = randomUUID();
        await g.done('legal_entity_create', {
          recordId: dry,
          relations: {},
          values: {
            [`${NS}:field.legal_entity_code`]: 'DRY',
            [`${NS}:field.legal_entity_name`]: 'Dry Dock',
            [`${NS}:field.legal_entity_is_default`]: false,
            [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
          },
        });
        const form = await at('startReconciliation').send({
          'ask:company': dry,
        });
        assert.match(
          form.text,
          /The books of this company have not started\. Set their first day first\./u,
        );
        assert.doesNotMatch(form.text, /You may not see the list/u);
        assert.doesNotMatch(form.html, /1010 Bank/u);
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
          assert.deepEqual(wordsOf(names.html, 'bankAccountId'), [
            '1000 Till',
            '1010 Bank',
          ]);
          // Whoever may sees them at this very moment.
          assert.match(
            wordsOf(
              (await open('startReconciliation')).html,
              'bankAccountId',
            ).join(),
            /1010 Bank, [\d,.]+ CAD/u,
          );
        },
      );

      await t.test(
        'books too busy to add up now still have their list',
        async () => {
          // One month with more lines than the ledger adds up in one read. A
          // whole month stands added up already, so on its last day none is.
          const whole = new Date(Date.now() + 86_400_000).getUTCDate() === 1;
          const day = firstOf(0);
          for (let entry = 0; entry < 30; entry += 1)
            await f.write(
              COMPANY,
              day,
              Array.from({ length: 400 }, (_, line) => [
                line % 2 ? '1010' : '6000',
                line % 2 ? 'C' : 'D',
                1,
              ]),
            );
          const form = await open('startReconciliation');
          const names = wordsOf(form.html, 'bankAccountId');
          if (whole) assert.match(names.join(), /1010 Bank, -?[\d,.]+ CAD/u);
          else assert.deepEqual(names, ['1000 Till', '1010 Bank']);
          assert.equal(
            form.text.includes(
              'What the accounts hold is too much to read just now',
            ),
            !whole,
          );
        },
      );
    });
  },
);
