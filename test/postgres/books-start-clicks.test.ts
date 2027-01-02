// postgres-suite: postgres-573 (estimate 173 s)
/**
 * BOOKS-START-1 on PostgreSQL: "Start the books" as it ships, by clicking. A shop
 * without books takes the ready-made set in Customize, is offered the start on
 * Today, reads the accounts of its province, unticks one and adds its credit
 * card, says yes once, issues its first invoice and books its first bank line.
 * A company that has issued papers already is told why it cannot begin.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { START_THE_BOOKS } from '../../packages/domain/src/starters/start-the-books.js';
import { START_ACCOUNTS_SOURCE } from '../../packages/canonical-model/src/books-start-source.js';
import type { PopupRevision } from '../../packages/canonical-model/src/popup-actions.js';
import {
  firstOf,
  supplierTypes,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { addTo, partOn, withoutBooks } from '../helpers/no-books-design.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { readyList } from '../helpers/source-lists.js';
import { NEW_YARD, readySetWorld } from '../helpers/ready-set-world.js';

const INVOICE = 'custom_yard_invoice';
/** A paper a customer owes, of a type this company made. */
const invoiceType = {
  kind: 'changeSet',
  patches: (supplierTypes() as { patches: unknown[] }).patches.flatMap(
    (patch) => {
      const text = JSON.stringify(patch);
      return /allocation|office_payment|Office payment/u.test(text)
        ? []
        : [
            JSON.parse(
              text
                .replaceAll('custom_office_bill', INVOICE)
                .replaceAll('Office bill', 'Yard invoice')
                .replaceAll('"payable"', '"receivable"')
                .replaceAll('role.expense', 'role.revenue'),
            ) as unknown,
          ];
    },
  ),
};
const OTHER_YARD = '10000000-0000-4000-8000-0000000000ac';
const THIRD_YARD = '10000000-0000-4000-8000-0000000000ad';
const FOURTH_YARD = '10000000-0000-4000-8000-0000000000ae';
const FIFTH_YARD = '10000000-0000-4000-8000-0000000000af';
const SIXTH_YARD = '10000000-0000-4000-8000-0000000000b0';
const SEVENTH_YARD = '10000000-0000-4000-8000-0000000000b1';
const NS = 'northstar.app';

test(
  'a shop starts its books, issues its first invoice and books its first bank line',
  { timeout: 300_000 },
  async (t) => {
    await withMonthlyBooks(
      'books-start-clicks',
      [],
      async (w) => {
        const s = await readySetWorld(w);
        for (const [recordId, name] of [
          [OTHER_YARD, 'Second Yard'],
          [THIRD_YARD, 'Third Yard'],
          [FOURTH_YARD, 'Fourth Yard'],
          [FIFTH_YARD, 'Fifth Yard'],
          [SIXTH_YARD, 'Sixth Yard'],
          [SEVENTH_YARD, 'Seventh Yard'],
        ] as const) {
          const made = await w.world.invoke('legal_entity_create', {
            recordId,
            relations: {},
            values: {
              [`${NS}:field.legal_entity_name`]: name,
              [`${NS}:field.legal_entity_code`]: name.slice(0, 5).toUpperCase(),
              [`${NS}:field.legal_entity_is_default`]: false,
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
            },
          } as never);
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
        }
        const customer = await w.supplier('Heron Boats');
        const invoice = (name: string, amount: string, company: string) =>
          w.bill(
            customer,
            name,
            amount,
            firstOf(0),
            company,
            undefined,
            INVOICE,
          );
        await invoice('Before the books', '12', OTHER_YARD);
        const start = s.at(START_THE_BOOKS.setId);
        const day = firstOf(-1);
        const buttons = (
          addTo(
            withoutBooks(),
            invoiceType,
            partOn('books', 'legal_entity'),
            partOn('bank', 'legal_entity'),
          ).surfaces as {
            readonly surfaceId: string;
            readonly popupActions?: readonly PopupRevision[];
          }[]
        ).find(
          ({ surfaceId }) => surfaceId === `${NS}:surface.legal_entity_detail`,
        )!.popupActions!;
        /** An act of the books by its button on the page of the company. */
        const press = async (
          label: string,
          answers: Readonly<Record<string, string>>,
        ) => {
          const actionId = buttons.find(
            (one) => one.label.text === label,
          )!.actionId;
          const at = s.onPage('legal_entity', NEW_YARD, actionId, {
            company: NEW_YARD,
          });
          const review = await at.review({ company: NEW_YARD, ...answers });
          assert.equal(review.status, 200, review.text.slice(0, 900));
          return at.yes(review);
        };

        type Service = Awaited<
          ReturnType<typeof openCustomizeService>
        >['service'];
        /** One change, drafted, approved and published. */
        const publish = async <
          T extends {
            readonly outcome: Awaited<ReturnType<Service['draft']>>;
          },
        >(
          draft: (service: Service) => Promise<T>,
        ): Promise<T> => {
          const customize = await openCustomizeService({
            compiledApplication: w.compiledApplication,
            databaseUrl: w.databaseUrl,
            tenantSlug: 'books-start-clicks',
          });
          try {
            const drafted = await draft(customize.service);
            const { outcome } = drafted;
            assert.ok(
              outcome.status === 'drafted',
              JSON.stringify(outcome).slice(0, 900),
            );
            await customize.service.approve(outcome.patchId);
            await customize.service.activate(outcome.patchId);
            return drafted;
          } finally {
            await customize.close();
          }
        };

        await t.test('nobody is offered it before it was taken', async () => {
          assert.doesNotMatch((await s.today()).text, /books/iu);
          assert.equal((await start.open()).status, 404);
        });

        await t.test('it comes with the books of a small shop', async () => {
          const steps = await publish(async (service) => {
            const { outcome, steps } = await service.draftStarter(
              'small-shop',
              ['books', 'bank'].map((step) => ({ step })),
            );
            return { outcome, steps };
          });
          assert.equal(steps.steps.length, 2);
          assert.match(
            (await s.today()).text,
            /The books of this company have not begun yet\. Start them\?/u,
          );
        });

        await t.test('who issued papers already is told why not', async () => {
          const today = await s.today(OTHER_YARD);
          assert.match(today.text, /has issued papers already/u);
          const there = s.at(START_THE_BOOKS.setId, OTHER_YARD);
          const kept = await there.save(await there.open(), { place: 'CA' });
          assert.equal(kept.status, 409, kept.text.slice(0, 500));
          assert.match(kept.text, /has issued papers already/u);
          // Begun before, and a paper issued since: known before the yes.
          const third = s.at(START_THE_BOOKS.setId, THIRD_YARD);
          const begun = await third.save(await third.open(), {
            day,
            place: 'CA',
          });
          await invoice('In the meantime', '12', THIRD_YARD);
          const review = await third.save(
            begun,
            { day, place: 'CA' },
            'review',
          );
          assert.equal(review.status, 422);
          assert.match(review.text, /has issued papers already/u);
        });

        await t.test(
          'a yes of last week does not begin books over papers issued since',
          async () => {
            const fourth = s.at(START_THE_BOOKS.setId, FOURTH_YARD);
            const review = await fourth.save(
              await fourth.open(),
              { day, place: 'other' },
              'review',
            );
            assert.equal(review.status, 200, review.text.slice(0, 900));
            const heal = await s.cutAt('first day');
            assert.match((await fourth.yes(review)).text, /not known yet/u);
            await heal();
            await invoice('Since the yes', '12', FOURTH_YARD);
            const waits = await fourth.open();
            assert.match(waits.text, /Step 1 of 1/u);
            const goes = await fourth.press(waits.form('goOn'));
            assert.equal(goes.status, 409, goes.text.slice(0, 700));
            assert.match(goes.text, /has issued papers already/u);
            assert.equal(await s.firstDay(FOURTH_YARD), null);
            // The yes that can do nothing any more is put away.
            const away = await fourth.press(waits.form('putAway'));
            // A page of before that goes on is not told that it was done.
            const late = await fourth.press(waits.form('goOn'));
            assert.match(late.text, /taken back or put away/u);
            assert.doesNotMatch(away.text, /began this/u);
            const today = (await s.today(FOURTH_YARD)).text;
            assert.doesNotMatch(today, /begun and is not done yet/u);
            assert.match(today, /has issued papers already/u);
          },
        );

        /** Books that were begun and whose taking back was cut off: the first
         * day is gone, an account still stands. */
        const halfBack = async (company: string) => {
          const at = s.at(START_THE_BOOKS.setId, company);
          const review = await at.save(
            await at.open(),
            {
              day,
              place: 'other',
              'accounts.0.code': '1010',
              'accounts.0.name': 'Bank',
              'accounts.0.kind': 'cash',
            },
            'review',
          );
          assert.equal(review.status, 200, review.text.slice(0, 900));
          const done = await at.yes(review);
          assert.match(done.text, /All of it is done/u);
          const heal = await s.cutAt('1010', 'back');
          await at.yesBack(await at.press(done.form('reviewBack')));
          await heal();
          assert.equal(await s.firstDay(company), null);
          assert.deepEqual(await s.accounts(company), ['1010 Bank']);
          return at;
        };

        await t.test(
          'a start half taken back is not put back over papers issued since',
          async () => {
            const fifth = await halfBack(FIFTH_YARD);
            const half = await fifth.open();
            // Nothing holds it back yet.
            const free = await fifth.press(half.form('review'));
            assert.equal(free.status, 200, free.text.slice(0, 900));
            await invoice('Halfway back', '40', FIFTH_YARD);
            const review = await fifth.press(half.form('review'));
            assert.equal(review.status, 422);
            assert.match(review.text, /has issued papers already/u);
            assert.equal(await s.firstDay(FIFTH_YARD), null);
            // The way out is there: the rest is taken back.
            const over = await fifth.press(half.form('goOn'));
            assert.match(over.text, /It was taken back/u);
            assert.deepEqual(await s.accounts(FIFTH_YARD), ['1010 Bank off']);
          },
        );

        await t.test(
          'nor by a yes to putting back that was cut off before its step',
          async () => {
            const sixth = await halfBack(SIXTH_YARD);
            const half = await sixth.open();
            const review = await sixth.press(half.form('review'));
            const heal = await s.cutAt('first day');
            assert.match((await sixth.yes(review)).text, /not known yet/u);
            await heal();
            await invoice('After that yes', '40', SIXTH_YARD);
            const waits = await sixth.open();
            const goes = await sixth.press(waits.form('goOn'));
            assert.equal(goes.status, 409, goes.text.slice(0, 700));
            assert.match(goes.text, /has issued papers already/u);
            assert.equal(await s.firstDay(SIXTH_YARD), null);
            const back = await sixth.press(waits.form('reviewBack'));
            await sixth.yesBack(back);
            assert.deepEqual(await s.accounts(SIXTH_YARD), ['1010 Bank off']);
          },
        );

        await t.test('the accounts of its place are proposed', async () => {
          const first = await start.open();
          assert.match(first.text, /Your year begins in January/u);
          const none = await start.save(first, { day });
          assert.doesNotMatch(none.html, /value="1100"/u);
          const other = await start.save(none, { place: 'CA-SK' });
          assert.match(other.html, /PST payable \(SK\)/u);
          // Another place, and nothing was changed by hand: its own accounts.
          const mine = await start.save(other, { place: 'CA-BC' });
          assert.match(mine.html, /PST payable \(BC\)/u);
          assert.doesNotMatch(mine.html, /PST payable \(SK\)/u);
          assert.deepEqual(await s.accounts(), []);
        });

        await t.test('one is left out, a card is added, one yes', async () => {
          const now = await start.open();
          const rows = Object.entries(now.form('save')).filter(([key]) =>
            /^ask:accounts\.\d+\.code$/u.test(key),
          );
          const at = rows.filter(([, code]) => code).length;
          assert.ok(at > 25, String(at));
          const review = await start.save(
            now,
            {
              [`accounts.${String(at)}.code`]: '2510',
              [`accounts.${String(at)}.name`]: 'Harbour card',
              // As a person writes it, by a few letters of its name.
              [`accounts.${String(at)}.kind`]: 'credit card',
            },
            'review',
          );
          assert.equal(review.status, 200, review.text.slice(0, 900));
          const till = rows.findIndex(([, code]) => code === '1000');
          const { [`do:accounts:putAccount.${String(till)}`]: _till, ...rest } =
            review.form('yes');
          assert.equal(_till, 'yes');
          const read = await start.press({ ...rest, setThen: 'review' });
          assert.equal(read.status, 200, read.text.slice(0, 900));
          const done = await start.yes(read);
          assert.match(
            done.text,
            /All of it is done/u,
            done.text.slice(0, 900),
          );
          const accounts = await s.accounts();
          assert.equal(accounts.length, at);
          assert.ok(accounts.includes('2510 Harbour card'));
          assert.ok(accounts.includes('2110 PST payable (BC)'));
          assert.ok(!accounts.some((one) => one.startsWith('1000')));
          assert.equal(await s.firstDay(), day);
          assert.doesNotMatch((await s.today()).text, /Start them\?/u);
        });

        await t.test('the first invoice, and the first bank line', async () => {
          await invoice('Mooring for June', '99.99', NEW_YARD);
          await press('Bring in a bank statement (start reconciliation)', {
            bankAccountId: '1010',
            currency: 'CAD',
            periodStart: day,
            periodEnd: day,
            openingBalance: '0',
            closingBalance: '-4.50',
            statementCsv: `Date,Amount,Description\n${day},-4.50,Fee\n`,
          });
          const booked = await press('Book a bank fee or interest', {
            bankAccountId: '1010',
            currency: 'CAD',
            statementLine: '1',
            accountId: '6100',
          });
          assert.match(booked.text, /Done/u, booked.text.slice(0, 700));
          assert.deepEqual(await w.books(NEW_YARD), {
            '1010': '-450',
            '1100': '9999',
            '4000': '-9999',
            '6100': '450',
          });
        });

        await t.test(
          'the accounts to begin with are a list like any other, for who may read them',
          async () => {
            await publish(async (service) => ({
              outcome: await service.draft(
                readyList(START_ACCOUNTS_SOURCE)(
                  addTo(
                    withoutBooks(),
                    invoiceType,
                    partOn('books', 'legal_entity'),
                  ),
                ) as never,
                'visualBuilder',
              ),
            }));
            const { asked } = await oneListAway({
              admin: w.pool,
              gateway: w.app.runtime.queryGateway,
              run: (work) =>
                w.app.runtime.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  (view) => work(view),
                ),
              company: NEW_YARD,
            });
            assert.deepEqual(asked, ['northstar.start:source.accounts']);
            // The database asks for itself: nobody who is not signed in here,
            // and nobody without the right to set up the books.
            const told = async (principal: string) => {
              const client = await w.pool.connect();
              try {
                await client.query('BEGIN');
                await client.query(
                  `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
                          set_config('north_star.principal_id',$3,true)`,
                  [w.tenantId, w.environmentId, principal],
                );
                await client.query('SET LOCAL ROLE north_star_module_runtime');
                const { rows } = await client.query<{ a: number; b: number }>(
                  `SELECT (SELECT count(*)::int FROM north_star_internal.published_start_rows()) AS a,
                          (SELECT count(*)::int FROM north_star_internal.ledger_start_stands($1)) AS b`,
                  [OTHER_YARD],
                );
                return [rows[0]!.a > 0, rows[0]!.b];
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            };
            assert.deepEqual(await told(''), [false, 0]);
            assert.deepEqual(await told(OTHER_YARD), [true, 0]);
          },
        );

        await t.test(
          'what the bank held is typed, and the rest is told',
          async () => {
            const seventh = s.at(START_THE_BOOKS.setId, SEVENTH_YARD);
            const rows = {
              day,
              place: 'other',
              currency: 'CAD',
              ...Object.fromEntries(
                [
                  ['1010', 'Bank', 'cash', '5000.00', ''],
                  ['2510', 'Card', 'other_current_liability', '', '320.00'],
                  ['3900', 'Opening balances', 'opening_balance', '', ''],
                ].flatMap((row, at) =>
                  ['code', 'name', 'kind', 'holds', 'owes'].map(
                    (id, column) => [
                      `accounts.${String(at)}.${id}`,
                      row[column]!,
                    ],
                  ),
                ),
              ),
            };
            const none = await seventh.save(
              await seventh.open(),
              rows,
              'review',
            );
            assert.equal(none.status, 422);
            assert.match(none.text, /no page of this app brings them in/u);
            await publish(async (service) => {
              const { outcome } = await service.draftStarter('small-shop', [
                { step: 'old_books' },
              ]);
              return { outcome };
            });
            const review = await seventh.save(
              await seventh.open(),
              {},
              'review',
            );
            assert.equal(review.status, 200, review.text.slice(0, 2500));
            assert.match(review.text, /3900 takes the rest, 4680\.00 credit/u);
            let page = await seventh.yes(review);
            for (
              let times = 0;
              /data-step-go-on/u.test(page.html) && times < 20;
              times++
            )
              page = await seventh.press(page.form('goOn'));
            assert.match(
              page.text,
              /All of it is done/u,
              page.text.slice(0, 1500),
            );
            const sums = await w.asOwner<{ code: string; net: string }>(
              `SELECT a.account_code AS code,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
               FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
              WHERE l.company_id=$1 GROUP BY 1 ORDER BY 1`,
              [SEVENTH_YARD],
            );
            assert.deepEqual(
              sums.map(({ code, net }) => [code, Number(net)]),
              [
                ['1010', 500000],
                ['2510', -32000],
                ['3900', -468000],
              ],
            );
          },
        );
      },
      { authored: addTo(withoutBooks(), invoiceType) as never },
    );
  },
);
