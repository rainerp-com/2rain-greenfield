// postgres-suite: postgres-467 (estimate 62 s)
/**
 * CURRENCY-1 slice 1 on PostgreSQL: other currencies are set up and rates typed
 * by buttons on a record type no line of the program knows. One form counts
 * once, of two people at once the second is told, a rate is corrected by its
 * next version, and nobody has the right to type one until a role names it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  RATES as RATE_COLUMNS,
  RATES_SOURCE,
} from '../../packages/canonical-model/src/currency-sources.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  bookButton,
  booksGaps,
  LOG,
  logType,
} from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  booksAuthored,
  firstOf,
  NS,
  today,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';

const RATES = 'northstar.ledger:permission.currency_rates_write';
const TYPE = 'northstar.app:permission.bookkeeping_currency_rate';

test(
  'other currencies are set up and rates typed by buttons',
  { timeout: 600_000 },
  async (t) => {
    const setUp = bookButton([logType], LOG, 'setUpCurrencies', 'Use dollars');
    const say = bookButton(
      [logType, setUp.button],
      LOG,
      'sayCurrency',
      'Our currency',
    );
    const rate = bookButton(
      [logType, setUp.button, say.button],
      LOG,
      'typeRate',
      'Rate of the day',
    );
    const made = [logType, setUp.button, say.button, rate.button] as Json[];
    const listed = readyList(RATES_SOURCE)(booksAuthored(made)) as Json;
    await withMonthlyBooks('currency-acts', [...made, listed], async (w) => {
      const g = booksGaps(w);
      const f = await ledgerFileWorld(w);
      const other = await f.company('SHED', 'Tool Shed');
      const record = await g.log('Slack water');
      const on = (action: string, more = {}) => g.at(LOG, record, action, more);
      const account = async (company: string, code: string, kind: string) => {
        const id = randomUUID();
        await w.asOwner(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
          [company, id, code, `northstar.ledger:role.${kind}`, `No ${code}`],
        );
        w.accounts.set(`${company} ${code}`, id);
      };
      await account(COMPANY, '7100', 'exchange_gain');
      await account(COMPANY, '7200', 'exchange_loss');
      const told = async (company: string = COMPANY) =>
        (
          await w.asOwner(
            `SELECT home_currency AS home, home_currency_from AS "from", (SELECT count(*)::int FROM platform.currency_setups s
               WHERE s.company_id=c.company_id) AS setups FROM platform.ledger_companies c WHERE company_id=$1`,
            [company],
          )
        )[0];
      const rates = async (company: string = COMPANY) =>
        (
          (await w.asOwner(
            `SELECT from_unit||' '||factor_date||' '||trim_scale(factor)||' v'||revision AS one FROM platform.dated_factors
                 WHERE company_id=$1 ORDER BY factor_date, revision`,
            [company],
          )) as unknown as readonly { readonly one: string }[]
        ).map(({ one }) => one);
      const day = firstOf(-1);
      const dollars = {
        company: COMPANY,
        homeCurrency: 'CAD',
        currencies: 'usd',
        gainAccount: '7100',
        lossAccount: '7200',
        monthGainAccount: '',
        monthLossAccount: '',
        rateDays: '',
      };
      const typed = {
        company: COMPANY,
        currency: 'USD',
        date: day,
        rate: '1.35',
        sure: '',
      };

      await t.test('no rate before the set-up, in words', async () => {
        const early = await on(rate.actionId).review(typed);
        assert.match(
          early.text,
          /kept in CAD, and USD is not set up\. Set up other currencies first/u,
        );
      });
      await t.test('refusals of the set-up name what is wrong', async () => {
        for (const [more, words] of [
          [{ homeCurrency: 'XYZ' }, /no currency “XYZ”/u],
          [{ lossAccount: '7100' }, /7100 is not in use for exchange losses/u],
          [{ gainAccount: '' }, /account for exchange gains/iu],
        ] as const) {
          const refused = await on(setUp.actionId).review({
            ...dollars,
            ...more,
          });
          assert.notEqual(refused.status, 200, refused.text.slice(0, 300));
          assert.match(refused.text, words);
        }
        assert.deepEqual(await told(), {
          home: 'CAD',
          from: 'found',
          setups: 0,
        });
      });
      await t.test(
        'one form counts once, and of two the second is told',
        async () => {
          const review = await on(setUp.actionId).review(dollars);
          assert.equal(review.status, 200, review.text.slice(0, 800));
          assert.match(review.text, /7100 No 7100/u);
          assert.equal(
            ((await told()) as { readonly setups: number }).setups,
            0,
            'the review wrote',
          );
          const second = await on(setUp.actionId).review({
            ...dollars,
            rateDays: '9',
          });
          const key = randomUUID();
          const done = await on(setUp.actionId).yes(review, key);
          assert.match(done.text, /Done/u, done.text.slice(0, 600));
          assert.match(
            (await on(setUp.actionId).yes(review, key)).text,
            /done already/u,
          );
          const late = await on(setUp.actionId).yes(second);
          assert.notEqual(late.status, 200, 'the second was not told');
          // And the ledger itself, for whoever is past the button's own reading.
          const behind = await w.world
            .invoke('bookkeeping_currency_setup', {
              recordId: COMPANY,
              expectedRevision: 1,
              arguments: {
                homeCurrency: 'CAD',
                currencies: 'USD',
                gainAccount: '7100',
                lossAccount: '7200',
                expectedSetup: '',
              },
            } as never)
            .then(
              () => 'the second was not told',
              (error: unknown) => (error as Error).message,
            );
          assert.match(behind, /^ledger\.priorChanged/u);
          assert.deepEqual(await told(), {
            home: 'CAD',
            from: 'said',
            setups: 1,
          });
        },
      );
      await t.test('nobody types a rate until a role names it', async () => {
        await g.holds('buyer', null, [TYPE, RATES]);
        const buyer = on(rate.actionId, { actor: 'buyer' });
        assert.match((await buyer.open()).text, /do not have the right/u);
        const review = await on(rate.actionId).review(typed);
        for (const kept of [TYPE, RATES]) {
          await g.holds('buyer', null, [kept]);
          assert.notEqual(
            (await buyer.yes(review)).status,
            200,
            `a rate was typed without ${kept}`,
          );
        }
        assert.deepEqual(await rates(), []);
        await g.holds('buyer', COMPANY);
      });
      await t.test('a rate, its correction, and one far off', async () => {
        const at = on(rate.actionId);
        const review = await at.review(typed);
        assert.match(review.text, /1 USD is worth 1\.35 CAD/u);
        assert.match(review.text, /first rate for USD/u);
        const key = randomUUID();
        await Promise.all([at.yes(review, key), at.yes(review, key)]);
        await at.yes(review, key);
        assert.deepEqual(await rates(), [`USD ${day} 1.35 v1`]);
        await f.write(
          COMPANY,
          day,
          [
            ['6000', 'D', 100_000],
            ['3000', 'C', 100_000],
          ],
          'USD',
        );
        const far = await at.review({ ...typed, rate: '13.50' });
        assert.match(
          far.text,
          /more than a tenth away from the last rate, 1\.35/u,
        );
        const next = await at.review({ ...typed, rate: '1.38' });
        assert.match(next.text, /For that day 1\.35 was typed already/u);
        assert.match(next.text, /1 entry stays at the old rate/u);
        assert.match((await at.yes(next)).text, /Done/u);
        assert.match(
          (await at.yes(await at.review({ ...typed, rate: '2', sure: 'yes' })))
            .text,
          /Done/u,
        );
        assert.deepEqual(await rates(), [
          `USD ${day} 1.35 v1`,
          `USD ${day} 1.38 v2`,
          `USD ${day} 2 v3`,
        ]);
        const [stands] = await w.asOwner(
          'SELECT sum(home_amount)::int AS home FROM platform.ledger_lines WHERE company_id=$1 AND currency_code=$2',
          [COMPANY, 'USD'],
        );
        assert.deepEqual(stands, { home: 270_000 });
        // The same in a list the company placed: every version, and which one counts.
        const list = (company: string) =>
          w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              readSourceView(
                w.app.runtime.queryGateway,
                view as never,
                `${NS}:surface.custom_exchange_rates_list`,
                'All',
                company,
              ),
          );
        const { rows } = await list(COMPANY);
        assert.deepEqual(
          rows.map(({ values }) =>
            [
              RATE_COLUMNS.rate,
              RATE_COLUMNS.home,
              RATE_COLUMNS.version,
              RATE_COLUMNS.counts,
              RATE_COLUMNS.booked,
            ].map((column) => String(values[column])),
          ),
          [
            ['2', 'CAD', '3', 'true', '0'],
            ['1.38', 'CAD', '2', 'false', '0'],
            ['1.35', 'CAD', '1', 'false', '1'],
          ],
        );
        assert.deepEqual((await list(other)).rows, []);
        for (const [more, words] of [
          [{ rate: '0' }, /number above 0/u],
          [{ rate: '1,35' }, /number above 0/u],
          [{ date: firstOf(1) }, new RegExp(`Today is ${today()}`, 'u')],
          [{ currency: 'EUR' }, /EUR is not set up/u],
        ] as const)
          assert.match((await at.review({ ...typed, ...more })).text, words);
      });
      await t.test(
        'the currency of the books stays once they hold an entry',
        async () => {
          const refused = await on(say.actionId).review({
            company: COMPANY,
            homeCurrency: 'USD',
          });
          assert.match(
            refused.text,
            /kept in CAD\. That cannot change once they hold an entry/u,
          );
        },
      );
      await t.test(
        'a currency that is left out while something in it is open is named before the yes',
        async () => {
          await account(COMPANY, '1040', 'loan');
          await f.write(
            COMPANY,
            day,
            [
              ['6000', 'D', 500],
              ['1040', 'C', 500],
            ],
            'USD',
          );
          const without = await on(setUp.actionId).review({
            ...dollars,
            currencies: 'EUR',
          });
          assert.match(
            without.text,
            /USD is not named any more, and something in it is still open: USD on 1040 No 1040\. .* refuse until USD is named again\./u,
            without.text.slice(0, 900),
          );
          assert.doesNotMatch(
            (
              await on(setUp.actionId).review({
                ...dollars,
                currencies: 'EUR, usd',
              })
            ).text,
            /still open/u,
          );
        },
      );
      await t.test(
        'the list without one list, each in turn: never another rate',
        async () => {
          const { asked } = await oneListAway({
            admin: w.pool,
            gateway: w.app.runtime.queryGateway,
            run: (work) =>
              w.app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                (view) => work(view as never),
              ),
            company: COMPANY,
          });
          assert.deepEqual(asked, ['northstar.currency:source.rates']);
        },
      );
      await t.test(
        'another company has its own, and says it in one press',
        async () => {
          assert.deepEqual(await rates(other), []);
          assert.deepEqual(await told(other), {
            home: 'CAD',
            from: 'found',
            setups: 0,
          });
          const at = on(say.actionId);
          const review = await at.review({
            company: other,
            homeCurrency: 'USD',
          });
          assert.match((await at.yes(review)).text, /Done/u);
          assert.deepEqual(await told(other), {
            home: 'USD',
            from: 'said',
            setups: 0,
          });
          await f.write(
            other,
            day,
            [
              ['6000', 'D', 500],
              ['1010', 'C', 500],
            ],
            'USD',
          );
          await assert.rejects(
            f.write(other, day, [
              ['6000', 'D', 500],
              ['1010', 'C', 500],
            ]),
            /ledger\.currencyNotSetUp: USD, CAD/u,
          );
        },
      );
    });
  },
);
