// postgres-suite: postgres-745 (estimate 90 s)
/**
 * The limits of a company's AI on the page of that company, all of it from the
 * general blocks: the list is a part an engine fills, "Add" and "Lift" are two
 * buttons the company put there in Customize. An owner of the business adds and
 * lifts. Somebody with every other right sees the list and has no button, and a
 * press sent by hand is refused, also when the right goes away in between.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { aiLimitButtons } from '../helpers/ai-limit-buttons.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  booksAuthored,
  NS,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import {
  ADD_LIMIT,
  COMPANY_PAGE,
  LIFT_LIMIT,
  notAnOwner,
} from '../helpers/not-an-owner.js';
import { visibleText } from '../helpers/visible-text.js';

const NOT_THEIRS =
  'Only an owner of the business adds and lifts the limits of the AI. Nothing was changed.';
const NO_LIMIT = 'No limit is set. The AI may do everything';

test(
  'an owner adds and lifts the limits of the AI on the page of the company',
  { timeout: 600_000 },
  async (t) => {
    const chain = aiLimitButtons(booksAuthored([]));
    const [add, lift] = chain.map(({ actionId }) => actionId) as [
      string,
      string,
    ];
    await withMonthlyBooks('ai-limits-button', chain, async (books) => {
      const w = await ledgerFileWorld(books);
      const [mill, other] = [
        await w.company('MILL', 'River Mill'),
        await w.company('BARN', 'Old Barn'),
      ];
      const pageOf = (company: string) =>
        `/?${new URLSearchParams({
          surface: COMPANY_PAGE,
          record: company,
        }).toString()}`;
      const as = (actor: string, company = mill) => {
        const headers = { cookie: `northstar-demo-actor=${actor}` };
        const http = engineHttp(w.app.baseUrl, headers);
        const page = pageOf(company);
        return {
          page: async () =>
            (await fetch(new URL(page, w.app.baseUrl), { headers })).text(),
          open: (action: string, on?: string) => http.open(page, action, on),
          review: (typed: Readonly<Record<string, string>>) =>
            http.review(page, add, typed),
          yes: (html: string) => http.post(page, engineForm(html, 'review')),
        };
      };
      const kept = async (company = mill) =>
        (
          await w.pool.query<{ limit_id: string; lifted: boolean }>(
            'SELECT limit_id,lifted_at IS NOT NULL AS lifted FROM platform.agent_limits WHERE company_id=$1 ORDER BY added_at',
            [company],
          )
        ).rows;
      const ORDERS = {
        how: 'ask',
        deeds: 'moneyMoving',
        records: `${NS}:entity.purchase_order`,
        when: 'always',
        above: '5000',
        currency: 'CAD',
      };
      const owner = as('manager');

      await t.test(
        'nothing is set, and the page says what that means',
        async () => {
          const html = await owner.page();
          const words = visibleText(html);
          assert.ok(words.includes(NO_LIMIT), words.slice(0, 3000));
          assert.ok(html.includes(ADD_LIMIT));
        },
      );

      await t.test(
        'an owner adds one; the same form twice adds one',
        async () => {
          const form = await owner.open(add);
          assert.equal(form.status, 200, visibleText(form.html).slice(0, 600));
          for (const word of [
            'Asks first',
            'Never does it',
            '>Purchase order<',
          ])
            assert.ok(form.html.includes(word), word);
          assert.match(
            visibleText(form.html),
            /A step that posts nothing, moves no stock and has no amount set for its approval, such as placing an order, is “Adding and changing records”\./u,
          );
          for (const [wrong, says] of [
            [{ above: '10', currency: '' }, /with its currency/u],
            [{ deeds: 'signForBusiness' }, /Choose what the limit is about/u],
            [{ records: 'x:nothing' }, /Choose which records/u],
          ] as const) {
            const refused = await owner.review({ ...ORDERS, ...wrong });
            assert.match(visibleText(refused.html), says);
          }
          const review = await owner.review(ORDERS);
          const words = visibleText(review.html);
          assert.match(words, /Only above\s*5,000\.00 CAD in one chat/u);
          // What is not added together is said before the yes.
          assert.match(
            words,
            /A second chat, a routine that begins a new chat each day, and each job over many records are counted by themselves/u,
          );
          assert.match(words, /for the AI of everybody in this company/u);
          const done = await owner.yes(review.html);
          assert.match(visibleText(done.html), /This holds now\./u);
          await owner.yes(review.html);
          assert.equal((await kept()).length, 1);
          const page = visibleText(await owner.page());
          assert.match(
            page,
            /Asks first\s*Money, stock and postings\s*Purchase order\s*Always\s*5,000\.00 CAD/u,
          );
          // Another company of the same owner has limits of its own.
          assert.ok(
            visibleText(await as('manager', other).page()).includes(NO_LIMIT),
          );
        },
      );

      await t.test('who is no owner sees it and cannot change it', async () => {
        const principal = await w.as('buyer', (view) =>
          Promise.resolve(
            trustedContextForRequestRuntimeView(view).principalId,
          ),
        );
        await notAnOwner(w.pool, w, principal);
        const buyer = as('buyer');
        const html = await buyer.page();
        assert.match(visibleText(html), /5,000\.00 CAD/u);
        for (const label of [ADD_LIMIT, LIFT_LIMIT])
          assert.ok(!html.includes(label), label);
        const limit = (await kept())[0]!.limit_id;
        for (const pressed of [
          await buyer.open(add),
          await buyer.review(ORDERS),
          await buyer.open(lift, limit),
          // The form an owner filled in, sent by somebody else.
          await buyer.yes((await owner.review(ORDERS)).html),
          await buyer.yes((await owner.open(lift, limit)).html),
        ]) {
          assert.ok(pressed.status >= 403, String(pressed.status));
          assert.ok(visibleText(pressed.html).includes(NOT_THEIRS));
        }
        assert.deepEqual(await kept(), [{ limit_id: limit, lifted: false }]);
      });

      await t.test(
        'an owner lifts it, once, and it stays on record',
        async () => {
          const limit = (await kept())[0]!.limit_id;
          assert.ok((await owner.page()).includes(LIFT_LIMIT));
          // The limit of one company is not there on the page of another.
          const elsewhere = await as('manager', other).open(lift, limit);
          assert.equal(elsewhere.status, 404);
          const review = await owner.open(lift, limit);
          assert.match(visibleText(review.html), /This limit ends now/u);
          const done = await owner.yes(review.html);
          assert.match(visibleText(done.html), /It does not hold any more/u);
          const again = await owner.yes(review.html);
          assert.match(visibleText(again.html), /does not hold any more/u);
          assert.deepEqual(await kept(), [{ limit_id: limit, lifted: true }]);
          assert.ok(visibleText(await owner.page()).includes(NO_LIMIT));
        },
      );
    });
  },
);
