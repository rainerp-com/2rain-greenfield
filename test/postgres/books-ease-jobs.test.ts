// postgres-suite: postgres-394 (estimate 177 s)
/**
 * BOOKS-EASE-1 in Chromium: fifteen everyday jobs of somebody who keeps books,
 * clicked from the page where each begins. Nobody types a code, a number or a
 * version that stands on another screen: `Job.type` takes only what a person
 * brings (an amount, words, a day, a few letters, a pasted file) and refuses the
 * rest. The clicks and the typed values of each are counted; the record compares
 * them with the forms of before. Two jobs are done by the keys alone.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Locator, type Page } from '@playwright/test';

import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  BILL,
  BUDGET_ROW,
  COMPANY_TYPE,
  INVOICE,
  JOB_BUTTONS,
  JOURNAL,
  jobsDesign,
} from '../helpers/books-ease-jobs-design.js';
import { calledAct } from '../helpers/books-act-press.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  ACCOUNTS,
  firstOf,
  NS,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';

const dayBefore = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);
const [LAST, THIS] = [firstOf(-1), firstOf(0)];
const END = dayBefore(THIS);
/** What stands on another screen and nobody may have to copy. */
const COPIED = new Set<string>([
  ...ACCOUNTS.map(([code]) => code),
  '3900',
  ...['CAD', 'USD', 'EUR', 'canada', 'CA', 'CA-BC', 'cash'],
]);

test(
  'fifteen jobs of the books, and nobody types a code',
  { timeout: 1_200_000 },
  async (t) => {
    await withMonthlyBooks(
      'books-ease-jobs',
      [],
      async (w) => {
        const f = await ledgerFileWorld(w);
        const opening = randomUUID();
        await w.asOwner(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
          [
            COMPANY,
            opening,
            '3900',
            'northstar.ledger:role.opening_balance',
            'Opening balances',
          ],
        );
        await f.write(COMPANY, firstOf(-2), [
          ['1010', 'D', 500_000],
          ['3000', 'C', 500_000],
        ]);
        await w.supplier('Yard Lane');
        // A second own company, whose books nobody began.
        const fresh = randomUUID();
        const made = await w.world.invoke('legal_entity_create', {
          recordId: fresh,
          relations: {},
          values: {
            [`${NS}:field.legal_entity_code`]: 'COVE',
            [`${NS}:field.legal_entity_name`]: 'Cove Works',
            [`${NS}:field.legal_entity_is_default`]: false,
            [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
          },
        } as never);
        assert.equal(made.outcome, 'succeeded', JSON.stringify(made));

        const installed = [
          chromium.executablePath(),
          '/opt/pw-browsers/chromium',
          '/usr/bin/google-chrome',
        ].find((path) => existsSync(path));
        const browser = await chromium.launch(
          installed ? { executablePath: installed } : {},
        );
        try {
          const context = await browser.newContext({ locale: 'en-CA' });
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: w.app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          const counted: Record<string, string> = {};
          const job = (name: string, work: (j: Job) => Promise<void>) =>
            t.test(name, async () => {
              const j = new Job(page);
              await work(j).catch(async (error: Error) => {
                const text = await page.locator('main').innerText();
                error.message += `\nThe page: ${text.replace(/\s+/gu, ' ').slice(0, 1_500)}`;
                throw error;
              });
              counted[name] = j.counted();
              if (process.env.BOOKS_SHOTS)
                await page.screenshot({
                  path: `${process.env.BOOKS_SHOTS}/${name.replace(/\W+/gu, '-')}.png`,
                  fullPage: true,
                });
            });
          const company = (id: string = COMPANY) =>
            page.goto(w.recordUrl(COMPANY_TYPE, id));
          const list = (type: string) => page.goto(w.listUrl(type));
          const said = async (words: RegExp) => {
            const text = (await page.locator('main').innerText()).replace(
              /\s+/gu,
              ' ',
            );
            assert.match(text, words);
          };
          /** An act of the books: its button, its form, its review, its yes. */
          const act = async (
            j: Job,
            kind: StepEngineKind,
            fill: () => Promise<void>,
            read?: RegExp,
          ) => {
            await j.press(calledAct(kind));
            await fill();
            await j.press('Review');
            if (read) await said(read);
            await j.press(calledAct(kind));
            await said(/Done: /u);
          };

          await job('set up the accounts', async (j) => {
            await company(fresh);
            await act(
              j,
              'setBooksStart',
              () => j.day('Books start', firstOf(-3)),
              // ADOPT-4: what waits once that day has come is read before the yes.
              /takes no new money until it is brought into the books.*until your accountant has said/u,
            );
            await company(fresh);
            await act(j, 'setUpChart', () =>
              j.choose('Country or province', /^British Columbia/u),
            );
          });
          const { rows: chart } = await w.pool.query<{ n: number }>(
            'SELECT count(*)::int AS n FROM platform.ledger_accounts WHERE company_id=$1',
            [fresh],
          );
          assert.ok(chart[0]!.n > 20, 'the chart has no accounts');

          /** Papers of before the books start, from the list of the old system. */
          const old = async (j: Job, type: string, party: string) => {
            await list(type);
            await j.press(/^Open bills at the start day/u);
            await j.press('Or type a few rows');
            await j.choose('Currency of Amount left', /^CAD/u, 1);
            const before = dayBefore(firstOf(-8));
            for (const [at, [number, amount]] of (
              [
                ['Y-1', '100.00'],
                ['Y-2', '250.00'],
                ['Y-3', '300.00'],
              ] as const
            ).entries())
              for (const [column, value] of [
                [party, 'Yard Lane'],
                ['Number', number],
                ['Date', before],
                ['Amount left', amount],
              ] as const)
                await j.type(`${column}, row ${String(at + 1)}`, value);
            await j.press('Check the rows');
            await j.press(/^Bring in: 3 rows/u);
            await said(/Added 3 records/u);
          };
          await job('an opening bill (three of them)', (j) =>
            old(j, BILL, 'Supplier'),
          );
          await job('pay three bills', async (j) => {
            await list(BILL);
            for (const box of await page
              .locator('main tbody input[type=checkbox]')
              .all())
              await j.tick(box);
            await j.press(JOB_BUTTONS.pay);
            await j.press('Read what will happen');
            await j.tick(page.getByLabel('1010 Bank'));
            await j.press('Read what will happen');
            await said(/3 rows, CAD 650\.00/u);
            await j.press(/^Confirm: /u);
            await said(/Done: 3 rows, CAD 650\.00/u);
          });

          await old(new Job(page), INVOICE, 'Customer');
          await job('put a deposit on two invoices', async (j) => {
            await list('custom_customer_payments');
            await j.press('New');
            await j.choose('Customer', 'Yard Lane');
            await j.type('Name', 'Cheque of the yard');
            await j.choose('Currency', 'CAD');
            await j.day('Document date', END);
            await j.type('Amount', '350.00');
            await j.press('Save');
            await j.press('Cheque of the yard');
            await j.press('Issue');
            await said(/Undeposited funds|1050/u);
            await j.press('Confirm Issue');
            await j.press('Show open balances');
            for (const [invoice, amount] of [
              ['Y-1', '100'],
              ['Y-2', '250'],
            ] as const) {
              await j.choose('Document', new RegExp(invoice, 'u'));
              await j.type('Amount to apply (CAD)', amount);
              await j.press('Review payment');
              await j.press('Confirm payment application');
            }
            await said(/Balance 0\.00 CAD/u);
          });

          /** A journal typed on its own form, then posted. */
          const journal = async (
            j: Job,
            memo: string,
            day: string,
            lines: readonly (readonly [
              account: string,
              side: 'Debit' | 'Credit',
              amount: string,
            ])[],
          ) => {
            await list(JOURNAL);
            await j.press('New');
            await j.choose('Currency (CAD, USD, EUR)', 'CAD');
            await j.day('Date', day);
            await j.type('Memo', memo);
            for (const [at, [account, side, amount]] of lines.entries()) {
              const line = `Line ${String(at + 1)}`;
              if (at) await j.press('Add line');
              await j.choose(`${line} account code`, account);
              if (side === 'Credit') await j.choose(`${line} side`, side);
              await j.type(`${line} amount`, amount);
            }
            await j.press('Save draft');
            await j.press('Mark ready');
            await j.press('Post');
            if (await page.getByRole('button', { name: /^Confirm/u }).count())
              await j.press(/^Confirm/u);
            await said(/posted/iu);
          };
          await job('book the rent', (j) =>
            journal(j, 'Rent of the shop', LAST, [
              ['6000 Rent', 'Debit', '850'],
              ['1010 Bank', 'Credit', '850'],
            ]),
          );
          const rent = page.url();
          await job('repeat a journal each month', async (j) => {
            await page.goto(rent);
            await j.press('Repeat this journal');
            await j.month('Last month', firstOf(10).slice(0, 7));
            await j.press('Repeat it each month');
            await said(/CAD 850\.00/u);
          });
          await job('a journal of three lines', (j) =>
            journal(j, 'Shared costs', LAST, [
              ['6000 Rent', 'Debit', '60'],
              ['6100 Bank fees', 'Debit', '40'],
              ['3000 Owner', 'Credit', '100'],
            ]),
          );
          const shared = page.url();
          await job('take back an entry', async (j) => {
            await page.goto(shared);
            await j.press(JOB_BUTTONS.back);
            await j.press('Review');
            await said(/6000 Rent 60\.00/u);
            await j.press(JOB_BUTTONS.back);
            await said(/was turned back on/u);
          });

          await job('move money between two accounts', async (j) => {
            await company();
            await j.press(JOB_BUTTONS.move);
            await j.choose('From account', '1010 Bank');
            await j.choose('To account', '1000 Till');
            await j.type('Amount', '75');
            await j.press('Review');
            await said(/1000 Till 75\.00/u);
            await j.press(JOB_BUTTONS.move);
            await said(/The money is booked/u);
          });

          await job('bring in a bank file', async (j) => {
            await company();
            await act(
              j,
              'startReconciliation',
              async () => {
                await j.choose('Bank account', /^1010 Bank/u);
                // The month and the currency stand there already.
                assert.equal(
                  await page.getByLabel('First day of').inputValue(),
                  LAST,
                );
                assert.equal(
                  await page.getByLabel('Last day of').inputValue(),
                  END,
                );
                await j.type('Money at the start (opening balance)', '5000');
                await j.type('Money at the end (closing balance)', '4137.50');
                await j.type(
                  'Statement lines (CSV: paste the file, one line per row)',
                  `Date,Amount,Description\n${LAST},-850.00,Harbour rent\n${END},-12.50,Fee of the month\n`,
                );
              },
              /1010 Bank/u,
            );
          });
          await job('book a bank fee', async (j) => {
            await company();
            await act(j, 'postBankLine', async () => {
              await j.choose(
                'Which line of the statement',
                /Fee of the month/u,
              );
              await j.choose('What it is (account)', /Bank fees/u);
            });
          });
          await job('finish a bank month (by the keys alone)', async (j) => {
            await company();
            await j.keys(calledAct('matchBankLines'), 'Enter');
            await said(/1 ticked, CAD -850\.00/u);
            // The tick taken off and set again with the space bar, and added up.
            const row = /Harbour rent/u;
            await j.keys(row, 'Space');
            await j.keys(row, 'Space');
            await j.keys('Add up', 'Enter');
            await said(/1 ticked, CAD -850\.00/u);
            await j.keys('Review', 'Enter');
            await j.keys(calledAct('matchBankLines'), 'Enter');
            await said(/Done: /u);
            await company();
            await j.keys(calledAct('completeReconciliation'), 'Enter');
            await j.keys('Review', 'Enter');
            await said(/No outstanding items/u);
            await j.keys(calledAct('completeReconciliation'), 'Enter');
            await said(/Done: /u);
          });

          await job('close a month', async (j) => {
            await company();
            await act(j, 'closeBooks', async () => {
              assert.equal(
                await page.getByLabel('Close up to and with').inputValue(),
                END,
              );
            });
          });
          await job('open a month again', async (j) => {
            await company();
            await act(j, 'reopenBooks', () =>
              j.type('Reason', 'A bill came late'),
            );
          });
          await job('a budget row (by the keys alone)', async (j) => {
            await list(BUDGET_ROW);
            await j.keys('New', 'Enter');
            await j.keysInto('Account', 'rent');
            await j.dayByKeys('Month', THIS);
            await j.keysInto('Amount', '900');
            await j.keys('Save', 'Enter');
            await said(/6000/u);
          });

          assert.deepEqual(
            Object.keys(counted).length,
            15,
            Object.keys(counted).join('; '),
          );
          for (const [name, count] of Object.entries(counted))
            t.diagnostic(`${name}: ${count}`);
          // Worked out by hand from what was typed above, in cents.
          assert.deepEqual(
            Object.fromEntries(
              Object.entries(await w.books()).filter(([, net]) => net !== '0'),
            ),
            {
              // 5,000.00 less 650.00, 850.00, 75.00 and 12.50.
              '1010': '341250',
              '1000': '7500',
              '1050': '35000',
              // 650.00 of old invoices less the cheque of 350.00.
              '1100': '30000',
              '3000': '-500000',
              // The journal of 100.00 was taken back.
              '6000': '85000',
              '6100': '1250',
            },
          );

          // The same field without a browser: whose accounts, and for whom.
          const field = 'field.custom_budget_row_account';
          const form = async (owner: string, actor = 'manager') => {
            const { html, status } = await w.visit(
              `${w.app.baseUrl}/?${new URLSearchParams({
                surface: `${NS}:surface.${BUDGET_ROW}_form`,
                [`${NS}:parameter.${BUDGET_ROW}_get_legal_entity_scope`]: owner,
              }).toString()}`,
              undefined,
              actor,
            );
            assert.equal(status, 200, html.slice(0, 500));
            return html;
          };
          await t.test(
            'a field offers the accounts of its own company',
            async () => {
              assert.match(await form(COMPANY), /<option value="1000 Till">/u);
              const other = await form(fresh);
              assert.match(other, /<option value="1000 Cash on hand">/u);
              assert.doesNotMatch(other, /1000 Till|3900 Opening balances/u);
              // A row of two companies is saved in none: nothing is offered.
              const { html } = await w.visit(
                `${w.app.baseUrl}/?${new URLSearchParams([
                  ['surface', `${NS}:surface.${BUDGET_ROW}_form`],
                  ...[COMPANY, fresh].map((owner) => [
                    `${NS}:parameter.${BUDGET_ROW}_get_legal_entity_scope`,
                    owner,
                  ]),
                ]).toString()}`,
              );
              assert.doesNotMatch(html, /1000 Till|1000 Cash on hand/u);
            },
          );
          await t.test(
            'who may not read the books types it, as before',
            async () => {
              await booksGaps(w).holds('buyer', null, [
                'northstar.ledger:permission.journal_read',
              ]);
              const html = await form(COMPANY, 'buyer');
              assert.match(
                html,
                new RegExp(`<input type="text"[^>]*${field}`, 'u'),
              );
              assert.doesNotMatch(html, /datalist|Till/u);
            },
          );
          await t.test(
            'words that name no account, or several, are said beside it',
            async () => {
              const j = new Job(page);
              for (const [words, says] of [
                ['zeppelin', /Nothing on the list has “zeppelin”/u],
                [
                  'ban',
                  /2 have “ban”: 1010 Bank, 6100 Bank fees\. Choose one/u,
                ],
              ] as const) {
                await list(BUDGET_ROW);
                await j.press('New');
                await j.type('Account', words);
                await j.day('Month', THIS);
                await j.type('Amount', '1');
                await j.press('Save');
                await said(says);
              }
            },
          );
          await t.test(
            'a wrong number is refused in words, whatever name has it',
            async () => {
              for (const [code, name, active] of [
                ['6200', 'Rent of 1099 Main Street', true],
                ['1099', 'Old bank', false],
              ] as const)
                await w.asOwner(
                  'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,$6)',
                  [
                    COMPANY,
                    randomUUID(),
                    code,
                    'northstar.ledger:role.expense',
                    name,
                    active,
                  ],
                );
              const j = new Job(page);
              const save = async (words: string) => {
                await list(BUDGET_ROW);
                await j.press('New');
                await j.type('Account', words);
                await j.day('Month', THIS);
                await j.type('Amount', '77');
                await j.press('Save');
              };
              await save('1099');
              await said(/Nothing on the list has “1099”/u);
              await save('620');
              await said(
                /Nothing on the list is “620”\. If you mean 6200 Rent of 1099 Main Street/u,
              );
              await list(BUDGET_ROW);
              assert.doesNotMatch(
                await page.locator('main').innerText(),
                /6200|77\.00/u,
              );
            },
          );
          await t.test(
            'an account that is switched off stays on the record that has it',
            async () => {
              for (const [code, kind, name] of [
                ['6000', 'expense', 'Rent'],
                ['6100', 'bank_fees', 'Bank fees'],
              ] as const)
                await w.asOwner(
                  'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,false)',
                  [
                    COMPANY,
                    w.accounts.get(`${COMPANY} ${code}`),
                    code,
                    `northstar.ledger:role.${kind}`,
                    name,
                  ],
                );
              const j = new Job(page);
              const change = async (fill: () => Promise<void>) => {
                await list(BUDGET_ROW);
                await page.locator('main tbody a').first().click();
                await page.waitForLoadState();
                await j.press(/^Edit/u);
                await fill();
                await j.press('Save');
              };
              await change(() => j.type('Amount', '950'));
              await list(BUDGET_ROW);
              await said(/6000.*950/u);
              // No other one that is switched off comes in its place.
              await change(() => j.type('Account', 'fees'));
              await said(/Nothing on the list has “fees”/u);
            },
          );
        } finally {
          await browser.close();
        }
      },
      { authored: jobsDesign() },
    );
  },
);

/** One person at one job: what is clicked and what is typed. */
class Job {
  #clicks = 0;
  readonly #typed: string[] = [];
  readonly #page: Page;
  readonly #main: Locator;
  constructor(page: Page) {
    this.#page = page;
    this.#main = page.locator('main');
  }
  counted() {
    return `${String(this.#clicks)} clicks, ${String(this.#typed.length)} typed`;
  }
  #brings(value: string) {
    for (const word of value.split(/[\s=:,]+/u))
      assert.ok(!COPIED.has(word), `“${word}” stands on another screen`);
    this.#typed.push(value);
  }
  /** The box a person finds by the words over it, or that it is read out as. */
  async #one(label: string, at?: number): Promise<Locator> {
    const named = this.#main.getByLabel(label, { exact: true });
    if (at === undefined && (await named.count()) === 1) return named;
    const labels = this.#main.locator('label');
    const words = await labels.evaluateAll((all) =>
      all.map((one) => {
        const own = one.cloneNode(true) as HTMLElement;
        for (const inner of Array.from(
          own.querySelectorAll('select, input, textarea, datalist'),
        ))
          inner.remove();
        return (own.textContent ?? '').replace(/[\s*]+/gu, ' ').trim();
      }),
    );
    const found = words.flatMap((one, index) =>
      one === label || one === `${label} CAD` ? [index] : [],
    );
    assert.equal(
      found.length,
      at === undefined ? 1 : at + 1,
      `“${label}” among ${words.join(' / ')}`,
    );
    const one = labels.nth(found.at(-1)!);
    const target = await one.getAttribute('for');
    return target
      ? this.#main.locator(`[id="${target}"]`)
      : one.locator('input:not([type=hidden]), select, textarea');
  }
  async press(name: string | RegExp) {
    const what =
      typeof name === 'string'
        ? new RegExp(
            `^\\s*${name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}\\s*$`,
            'u',
          )
        : name;
    const named = this.#main
      .locator('button, a, summary')
      .filter({ hasText: what });
    const control = named.first();
    await control.waitFor({ state: 'attached' });
    if (!(await control.isVisible())) {
      for (const menu of await this.#main
        .locator('details:not([open])')
        .filter({ has: this.#page.locator('button, a', { hasText: what }) })
        .all()) {
        await menu.locator('summary').first().click();
        this.#clicks += 1;
      }
    }
    await control.click();
    this.#clicks += 1;
    await this.#page.waitForLoadState();
  }
  async tick(box: Locator) {
    await box.check();
    this.#clicks += 1;
  }
  /** Out of a menu, or by a few letters of it where the list is long. */
  async choose(label: string, words: string | RegExp, at?: number) {
    const box = await this.#one(label, at);
    const has = (text: string) =>
      typeof words === 'string'
        ? text === words || text.startsWith(`${words},`)
        : words.test(text);
    if (await box.evaluate((one) => one instanceof HTMLSelectElement)) {
      const all = (await box.locator('option').allInnerTexts()).map((one) =>
        one.trim(),
      );
      const found = all.filter(has);
      assert.equal(found.length, 1, `${label}: ${all.join(' / ')}`);
      await box.selectOption({ label: found[0]! });
      this.#clicks += 2;
      return;
    }
    const offered = await this.#page
      .locator(`datalist[id="${(await box.getAttribute('list'))!}"] option`)
      .evaluateAll((all) =>
        all.map((one) => [
          (one as HTMLOptionElement).value,
          (one as HTMLOptionElement).label,
        ]),
      );
    const found = offered.filter(([, text]) => has(text!));
    assert.equal(found.length, 1, `${label}: ${offered.join(' / ')}`);
    // The browser completes it: a click on the line it shows.
    await box.fill(found[0]![0]!);
    this.#clicks += 2;
  }
  async type(label: string, value: string) {
    this.#brings(value);
    await (await this.#one(label)).fill(value);
  }
  /** On a calendar: opened, and the day clicked. */
  async day(label: string, day: string) {
    const box = await this.#one(label);
    assert.equal(
      await box.getAttribute('type'),
      'date',
      `${label}: no calendar`,
    );
    if ((await box.inputValue()) === day) return;
    await box.fill(day);
    this.#clicks += 2;
  }
  async month(label: string, month: string) {
    const box = await this.#one(label);
    assert.equal(await box.getAttribute('type'), 'month');
    await box.fill(month);
    this.#clicks += 2;
  }
  /** The tabulator until what has the focus is called so. */
  async #tabTo(what: string | RegExp) {
    for (let step = 0; step < 150; step += 1) {
      const called = await this.#page.evaluate(() => {
        const one = document.activeElement as HTMLInputElement | null;
        return one && one !== document.body && one.closest('main')
          ? [
              one.getAttribute('aria-label') ?? '',
              ...[...(one.labels ?? [])].map((label) => label.innerText),
              ['BUTTON', 'A', 'SUMMARY'].includes(one.tagName)
                ? one.innerText
                : '',
            ]
              .map((words) => words.replace(/\*?\s+/gu, ' ').trim())
              .filter(Boolean)
          : [];
      });
      if (
        called.some((words) =>
          typeof what === 'string'
            ? words === what || words === `${what} CAD`
            : what.test(words),
        )
      )
        return;
      // A closed menu is opened on the way, as a person does who looks for it.
      const closed = await this.#page.evaluate(() =>
        document.activeElement?.matches('details:not([open]) > summary'),
      );
      if (closed) {
        await this.#page.keyboard.press('Enter');
        this.#clicks += 1;
      }
      await this.#page.keyboard.press('Tab');
    }
    throw new Error(`the keys never reach “${String(what)}”`);
  }
  async keys(what: string | RegExp, key: 'Enter' | 'Space') {
    await this.#tabTo(what);
    this.#clicks += 1;
    // As fast as a hand, not as a scanner that types.
    if (key === 'Space') return this.#page.keyboard.press(key, { delay: 80 });
    const answered = this.#page.waitForNavigation();
    await this.#page.keyboard.press(key);
    await answered;
  }
  /** Month, day, year: the order of the browser that the tests start. */
  async dayByKeys(label: string, day: string) {
    const [year, month, date] = day.split('-');
    await this.keysInto(label, `${month!}${date!}${year!}`);
    assert.equal(await (await this.#one(label)).inputValue(), day);
  }
  async keysInto(label: string, value: string) {
    this.#brings(value);
    await this.#tabTo(label);
    await this.#page.keyboard.type(value, { delay: 80 });
  }
}
