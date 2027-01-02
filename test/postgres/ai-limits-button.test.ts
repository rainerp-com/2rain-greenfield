// postgres-suite: postgres-548 (estimate 116 s)
/**
 * The limits of a company's AI on the page of that company, all of it from the
 * general blocks: the list is a part an engine fills, "Add" and "Lift" are two
 * buttons the company put there in Customize. An owner of the business adds and
 * lifts. Somebody with every other right sees the list and has no button, and a
 * press sent by hand is refused, also when the right goes away in between.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { aiLimitButtons } from '../helpers/ai-limit-buttons.js';
import {
  barrelOrders,
  ORDER,
  ORDER_TOTAL,
  PLACE_ORDER,
} from '../helpers/barrel-orders.js';
import { NO_OTHER_CURRENCIES } from '../helpers/books-design.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  booksAuthored,
  NS,
  type Json,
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
/** A type of the company's own, with a step that it gets later. */
const ENTRY = `${NS}:entity.custom_site_entry`;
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
    const own: Json[] = [
      {
        kind: 'addRecordType',
        label: 'Site entry',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
      },
      {
        kind: 'declareLifecycle',
        entity: ENTRY,
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Agreed' }, { label: 'Parked' }],
        transitions: [
          { label: 'Agree', from: 'Draft', to: 'Agreed' },
          { label: 'Park', from: 'Draft', to: 'Parked' },
        ],
      },
    ];
    const design = [
      NO_OTHER_CURRENCIES,
      ...chain,
      ...own,
      ...(barrelOrders as unknown as Json[]),
    ];
    await withMonthlyBooks('ai-limits-button', design, async (books) => {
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
          edit: (typed: Readonly<Record<string, string>>) =>
            http.post(page, {
              stepButton: add,
              stepStage: 'edit',
              ...Object.fromEntries(
                Object.entries(typed).map(([id, value]) => [
                  `ask:${id}`,
                  value,
                ]),
              ),
            }),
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
        records: ORDER,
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
          for (const word of ['Asks first', 'Never does it', '>Barrel order<'])
            assert.ok(form.html.includes(word), word);
          assert.match(
            visibleText(form.html),
            /That amount goes by \(empty: only by an amount that the step itself names or books\)/u,
          );
          assert.match(
            visibleText(form.html),
            /A limit on a step such as “Place order” is not about changing the lines of an order that is placed: those are steps of the lines\./u,
          );
          assert.match(
            visibleText(form.html),
            /Not every step of an order is “Money, stock and postings”: one that only changes its stage, such as placing the order, can be “Adding and changing records”\. “Everything it does” covers every step\./u,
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
            /A change to many records counts whole from its beginning, also when it was stopped\. A second chat, and a routine that begins a new chat each day, are counted by themselves/u,
          );
          assert.match(words, /for the AI of everybody in this company/u);
          const done = await owner.yes(review.html);
          assert.match(visibleText(done.html), /This holds now\./u);
          await owner.yes(review.html);
          assert.equal((await kept()).length, 1);
          const page = visibleText(await owner.page());
          assert.match(
            page,
            /Asks first\s*Money, stock and postings\s*Barrel order\s*Always\s*5,000\.00 CAD/u,
          );
          // Another company of the same owner has limits of its own.
          assert.ok(
            visibleText(await as('manager', other).page()).includes(NO_LIMIT),
          );
        },
      );

      await t.test(
        'an owner names the step, and the amount it goes by',
        async () => {
          const about = { ...ORDERS, deeds: 'all' };
          // Nothing to choose from before there is one kind of record.
          const first = await owner.open(add);
          assert.ok(first.html.includes('Show what goes with it'));
          assert.ok(!first.html.includes(PLACE_ORDER));
          const choices = await owner.edit({ ...about });
          assert.match(
            choices.html,
            new RegExp(
              `<option value="${PLACE_ORDER}">Place order</option>`,
              'u',
            ),
          );
          assert.match(
            choices.html,
            new RegExp(`<option value="${ORDER_TOTAL}">Total</option>`, 'u'),
          );
          // What was filled in is still there.
          assert.match(choices.html, /value="5000"/u);
          const named = {
            ...about,
            'steps.0.step': PLACE_ORDER,
            goesBy: ORDER_TOTAL,
          };
          for (const [wrong, says] of [
            [{ deeds: 'moneyMoving' }, /choose “Everything it does” under/u],
            [{ records: `${NS}:entity.item` }, /Choose steps of the kind/u],
            [{ records: 'all', 'steps.0.step': '' }, /Choose an amount of/u],
            [{ above: '' }, /Say above which amount/u],
          ] as const) {
            const refused = await owner.review({ ...named, ...wrong });
            assert.match(visibleText(refused.html), says);
          }
          const review = await owner.review(named);
          assert.match(
            visibleText(review.html),
            /What\s*Place order\s*On\s*Barrel order.*By\s*Total\s*What happens/su,
          );
          assert.match(
            visibleText(review.html),
            /counts once for each record and step/u,
          );
          assert.match(
            visibleText(review.html),
            /A step that this kind of record gets later is held as well, and is named on this page\. If that is not meant, lift the limit and add it again\./u,
          );
          const done = await owner.yes(review.html);
          assert.ok(
            visibleText(done.html).includes(
              'Asks first before Place order on barrel orders, above 5,000.00 CAD by Total. This holds now.',
            ),
            visibleText(done.html),
          );
          await owner.yes(review.html);
          assert.equal((await kept()).length, 2);
          assert.match(
            visibleText(await owner.page()),
            /Place order\s*Barrel order\s*Always\s*5,000\.00 CAD in one chat\s*Total/u,
          );
          // The other tests go on with the first one alone.
          const which = (await kept())[1]!.limit_id;
          await owner.yes((await owner.open(lift, which)).html);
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
        assert.deepEqual((await kept())[0], {
          limit_id: limit,
          lifted: false,
        });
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
          assert.deepEqual((await kept())[0], {
            limit_id: limit,
            lifted: true,
          });
          assert.ok(visibleText(await owner.page()).includes(NO_LIMIT));
        },
      );

      await t.test(
        'the page names a step that the design got after the limit was set',
        async () => {
          const about = {
            how: 'never',
            deeds: 'all',
            records: ENTRY,
            when: 'always',
            above: '',
            currency: 'CAD',
            'steps.0.step': `${NS}:operation.custom_site_entry_action_agree`,
          };
          const done = await owner.yes((await owner.review(about)).html);
          assert.match(
            visibleText(done.html),
            /Never does Agree on site entries\. This holds now\./u,
          );
          assert.doesNotMatch(
            visibleText(await owner.page()),
            /New since then/u,
          );
          // Read before the design changed, and said yes to after it.
          const early = await owner.review(about);
          const customize = await openCustomizeService({
            compiledApplication: w.compiledApplication,
            databaseUrl: w.world.databaseUrl,
            tenantSlug: w.world.tenantSlug,
          });
          try {
            const drafted = await customize.service.draft(
              {
                kind: 'extendLifecycle',
                entity: ENTRY,
                states: [],
                transitions: [
                  { label: 'Agree at once', from: 'Draft', to: 'Agreed' },
                ],
              },
              'visualBuilder',
            );
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await customize.service.approve(drafted.patchId);
            const live = await customize.service.activate(drafted.patchId);
            assert.equal(live.status, 'activated', JSON.stringify(live));
          } finally {
            await customize.close();
          }
          assert.match(
            visibleText(await owner.page()),
            /Agree\. New since then, and held as well: Agree at once\s*Site entry/u,
          );
          const before = await kept();
          await owner.yes(early.html);
          assert.deepEqual(await kept(), before, 'the new step was not read');
          // Who lifts it reads the same.
          const which = before.at(-1)!.limit_id;
          assert.match(
            visibleText((await owner.open(lift, which)).html),
            /New since then, and held as well: Agree at once/u,
          );
        },
      );
    });
  },
);
