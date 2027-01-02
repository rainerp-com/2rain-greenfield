// postgres-suite: postgres-879 (estimate 120 s)
/**
 * BOOKS-WORDS-1 on PostgreSQL: somebody who gives lessons and keeps no books
 * issues, is paid, credits and voids, on the pages and through the assistant,
 * and no answer says books, account or journal. The same with documents they
 * make themselves in Customize. Once books stand, what is missing in them is
 * told. Lessons are words of this test only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import { draftSettlement } from '../../packages/customization/src/index.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';
import { COMPANY } from '../agent/agent-world.js';
import { CREDIT, CREDIT_STEPS } from '../helpers/credit-frees-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { BILL, PAYMENT } from '../helpers/money-asks-design.js';
import {
  formsOf,
  MANAGER,
  said,
  withMoneyWorld,
  type MoneyWorld,
} from '../helpers/money-asks-world.js';
import { N, ZONE, entity } from '../helpers/proof-names.js';
import { set, type Step } from '../helpers/three-in-one-setup.js';
import { pageText } from '../helpers/visible-text.js';

const SAYS_BOOKS = /\b(?:books?|accounts?|accounting|journals?|ledgers?)\b/iu;
const day = new Date().toLocaleDateString('en-CA', { timeZone: ZONE });

interface Papers {
  readonly bill: string;
  readonly payment: string;
  readonly credit: string;
}
const READY: Papers = { bill: BILL, payment: PAYMENT, credit: CREDIT };
/** Documents the teacher makes, under names the program never saw. */
const OWN: Papers = {
  bill: 'custom_lesson_slip',
  payment: 'custom_slip_money',
  credit: 'custom_slips_back',
};
const OWN_STEPS: readonly Step[] = [
  {
    name: 'Lesson slips',
    draft: () =>
      set(
        openDocument(
          entity(OWN.bill),
          'Lesson slip',
          entity('party'),
          'LS',
        ) as unknown as unknown[],
      ),
  },
  {
    name: 'Slip money',
    draft: (authored) =>
      draftSettlement(authored, 'Slip money', {
        target: entity(OWN.bill),
        applicationLabel: 'Slip money uses',
        prefix: 'SM',
      }),
  },
  {
    name: 'Slips back',
    draft: (authored) =>
      draftSettlement(authored, 'Slips back', {
        target: entity(OWN.bill),
        applicationLabel: 'Slips back uses',
        prefix: 'SB',
        creditRole: CREDIT_INVOICE_LINES as never,
      }),
  },
];

/** What a page says beside its menu, which names the parts of the company. */
const mainOf = (html: string) =>
  pageText(/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html);

function lessons(w: MoneyWorld) {
  const { create, customer } = w;
  const bill = async (papers: Papers, amount = '60') => {
    const id = await create(
      papers.bill,
      { name: 'Lessons', currency: 'CAD', document_date: day },
      { customer },
    );
    const line = await create(
      `${papers.bill}_lines`,
      { line_number: '1', item: 'Harp lesson', amount },
      { parent: id },
    );
    return { id, line };
  };
  const payment = (papers: Papers, amount = '60') =>
    create(
      papers.payment,
      { name: 'Paid', currency: 'CAD', document_date: day, amount },
      { customer },
    );
  const credit = async (
    papers: Papers,
    of: { readonly id: string; readonly line: string },
    amount = '20',
  ) => {
    const id = await create(
      papers.credit,
      { name: 'Taken back', currency: 'CAD', document_date: day },
      { customer, invoice: of.id },
    );
    await create(
      `${papers.credit}_lines`,
      { line_number: '1', amount },
      { parent: id, invoice_line: of.line },
    );
    return id;
  };
  /** An act pressed on the page of a record, to its end: every answer. */
  const pressed = async (
    type: string,
    id: string,
    act: string,
    answers: Readonly<Record<string, string>> = {},
  ) => {
    const texts: string[] = [];
    let page = await w.visit(w.urlOf(type, id));
    texts.push(mainOf(page.html));
    for (let turn = 0; turn < 3; turn += 1) {
      const form = formsOf(page.html).find((one) =>
        one.operationId?.endsWith(`:operation.${type}_${act}`),
      );
      // Its own page offers the act again once it is done or refused.
      if (!form || (turn > 0 && !/data-confirmation-step/u.test(page.html)))
        break;
      page = await w.visit(w.urlOf(type, id), { ...form, ...answers });
      texts.push(mainOf(page.html));
    }
    texts.push(mainOf((await w.visit(w.urlOf(type, id))).html));
    return texts;
  };
  /** Money that is there, used on a bill from the page of the payment. */
  const used = async (
    papers: Papers,
    payment: string,
    bill: string,
    amount: string,
  ) => {
    const at = w.urlOf(papers.payment, payment);
    at.searchParams.set('openBalances', '1');
    const offered = await w.visit(at);
    const form = formsOf(offered.html).find(
      (one) => one.paymentAction === 'review',
    );
    assert.ok(form, mainOf(offered.html));
    const review = await w.visit(at, {
      ...form,
      balanceTarget: bill,
      balanceAmount: amount,
    });
    const yes = formsOf(review.html).find(
      (one) => one.paymentAction === 'apply',
    );
    assert.ok(yes, mainOf(review.html));
    assert.equal((await w.visit(at, yes)).status, 303);
    return [offered, review, await w.visit(at)].map(({ html }) => mainOf(html));
  };
  /** The same through the assistant: every answer it is given. */
  const asked = async (
    type: string,
    act: string,
    target: string,
    args?: object,
  ) => {
    const heard: unknown[] = [];
    const agent = new OperationsAgentSession({
      runtime: w.runtime,
      companyId: COMPANY,
      personHeaders: MANAGER.headers,
      immediateEdits: [],
      approve: (card) => {
        heard.push(card);
        return Promise.resolve(true);
      },
    });
    heard.push(
      (
        await agent.call('erp_query', {
          queryId: `${type}_get`,
          arguments: { recordId: target },
        })
      ).content,
    );
    const planned = await agent.call('erp_plan', {
      intents: [
        {
          operationId: `${N}operation.${type}_${act}`,
          target,
          ...(args && { arguments: args }),
        },
      ],
    });
    heard.push(planned.content);
    const { planId } = planned.content as { planId?: string };
    if (planId)
      heard.push(
        (
          await agent.call('erp_execute', {
            planId,
            executionIdempotencyKey: randomUUID(),
          })
        ).content,
      );
    return heard.map((one) => JSON.stringify(one));
  };
  return { bill, payment, credit, pressed, used, asked };
}

/** The day the books start, put or taken away by the owner of the tables. */
const firstDay = (w: MoneyWorld, at: string | null) =>
  setClosedThroughAsOwner(
    w.pool,
    'UPDATE platform.ledger_companies SET books_start=$1 WHERE company_id=$2',
    [at, COMPANY],
  );

/** None of these words, in none of these answers. */
const silent = (what: string, answers: readonly string[]) => {
  for (const answer of answers) {
    const found = SAYS_BOOKS.exec(answer);
    assert.equal(
      found && answer.slice(Math.max(0, found.index - 150), found.index + 80),
      null,
      `${what} says a word of books`,
    );
  }
};
const CONFIGURE = 'northstar.ledger:permission.books_configure';
const READS = 'northstar.ledger:permission.journal_read';
const NOT_YET = 'This report cannot be made for this company yet.';

test(
  'a teacher without books reads nothing about books, and once they stand what is missing is told',
  { timeout: 900_000 },
  (t) =>
    withMoneyWorld(
      'words-without-books',
      async (w) => {
        const l = lessons(w);
        const main = async (query: string) =>
          mainOf((await w.visit(new URL(`/?${query}`, w.app.baseUrl))).html);
        const owed = `openAccounts=receivable&company=${COMPANY}`;
        const report = `taxReport=&company=${COMPANY}`;
        const taxes = `salesTax=&company=${COMPANY}`;
        await firstDay(w, null);

        for (const [whose, papers] of [
          ['ready', READY],
          ['their own', OWN],
        ] as const) {
          const open: { id: string; line: string }[] = [];
          await t.test(`on the pages, with ${whose} documents`, async () => {
            const bill = await l.bill(papers);
            open.push(bill);
            const issue = await l.pressed(papers.bill, bill.id, 'action_issue');
            assert.ok(
              issue.some((one) =>
                one.includes('then confirm. Total CAD 60.00. Confirm Issue'),
              ),
              issue.join('\n'),
            );
            assert.match(issue.at(-1)!, /Balance 60\.00 CAD/u);
            const paid = await l.payment(papers, '25');
            const pay = await l.pressed(papers.payment, paid, 'action_issue');
            const use = await l.used(papers, paid, bill.id, '25');
            const taken = await l.credit(papers, bill);
            const credit = await l.pressed(
              papers.credit,
              taken,
              'action_issue',
            );
            assert.match(
              (await w.page(papers.bill, bill.id)).replace(/\s+/gu, ' '),
              /Balance ?15\.00 CAD/u,
            );
            const wrong = await l.bill(papers, '70');
            await l.pressed(papers.bill, wrong.id, 'action_issue');
            const voided = await l.pressed(
              papers.bill,
              wrong.id,
              'action_void',
              { voidReason: 'Twice' },
            );
            assert.match(voided.at(-1)!, /Current Void/u);
            // Money is on it: why it cannot be voided says nothing either.
            const refused = await l.pressed(
              papers.bill,
              bill.id,
              'action_void',
              { voidReason: 'Twice' },
            );
            assert.match(refused.at(-1)!, /Current Partially settled/u);
            silent('a page', [
              ...issue,
              ...pay,
              ...use,
              ...credit,
              ...voided,
              ...refused,
            ]);
          });
          await t.test(
            `through the assistant, with ${whose} documents`,
            async () => {
              const bill = await l.bill(papers);
              const issue = await l.asked(papers.bill, 'action_issue', bill.id);
              assert.match(issue.join('\n'), /"effect":"Total CAD 60\.00\."/u);
              const paid = await l.payment(papers, '25');
              const pay = await l.asked(papers.payment, 'action_issue', paid);
              const taken = await l.credit(papers, bill);
              const credit = await l.asked(
                papers.credit,
                'action_issue',
                taken,
              );
              const wrong = await l.bill(papers, '70');
              await l.asked(papers.bill, 'action_issue', wrong.id);
              const voided = await l.asked(
                papers.bill,
                'action_void',
                wrong.id,
                { reason: 'Twice' },
              );
              for (const [what, heard] of Object.entries({
                issue,
                pay,
                credit,
              }))
                assert.match(
                  heard.at(-1)!,
                  /"outcome":"succeeded"/u,
                  `${what}: ${heard.join('\n')}`,
                );
              // A person voids on the page; the assistant says so, and no more.
              assert.match(voided.at(-1)!, /voids a document on its own page/u);
              silent('the assistant', [...issue, ...pay, ...credit, ...voided]);
            },
          );
        }

        await t.test('what is owed has no part about a ledger', async () => {
          const shown = await main(owed);
          assert.match(shown, /Customer A/u);
          silent('what is owed', [shown]);
          await w.without(READS, async () =>
            silent('what is owed', [await main(owed)]),
          );
        });
        await t.test(
          'money held or paid back is refused in words of its own',
          async () => {
            const payment = await l.payment(READY, '40');
            await l.pressed(PAYMENT, payment, 'action_issue');
            const job = await w.priced('custom_jobs', 'Harp', [
              ['Strings', '40'],
            ]);
            const why = () => said(w.hold(payment, job.id, '10'));
            assert.match(await why(), /set the books start before/u);
            await w.without(CONFIGURE, async () =>
              assert.equal(
                await why(),
                'This step cannot be done in this company yet. Ask who set it up.',
              ),
            );
          },
        );
        await t.test(
          'the tax report and the accounts of a tax speak of books to who sets them up',
          async () => {
            assert.match(
              await main(report),
              /has not started its books, so there is nothing to compare/u,
            );
            assert.match(await main(taxes), /Accounts of /u);
            await w.without(CONFIGURE, async () => {
              const shown = await main(report);
              assert.ok(shown.includes(NOT_YET), shown);
              silent('the tax report', [shown]);
              const settings = await main(taxes);
              assert.match(settings, /Tax numbers of/u);
              assert.doesNotMatch(settings, /Accounts of|see the accounts/u);
            });
            await w.without(READS, async () =>
              w.without(CONFIGURE, async () =>
                assert.ok((await main(report)).includes(NOT_YET)),
              ),
            );
          },
        );

        await firstDay(w, '2999-01-01');
        await t.test(
          'a first day that is still to come says nothing of books, but to who sets them up',
          async () => {
            const bill = await l.bill(READY);
            const paid = await l.payment(READY, '25');
            // Who sets up the books reads at Issue what will wait for the paper.
            const told = await l.pressed(BILL, bill.id, 'action_issue');
            assert.match(
              told.join(' '),
              /is still to come, so this is not booked\. From that day on it takes no new money until it is brought into the books\./u,
            );
            await w.without(CONFIGURE, async () => {
              const other = await l.bill(READY);
              const issue = [
                ...(await l.pressed(BILL, other.id, 'action_issue')),
                ...(await l.pressed(PAYMENT, paid, 'action_issue')),
              ];
              assert.match(issue.at(-1)!, /25\.00 CAD/u);
              silent('a page', issue);
            });
            silent('what is owed', [await main(owed)]);
            const AWAITED =
              /first day of this company's books is still to come/u;
            assert.match(await main(report), AWAITED);
            const job = await w.priced('custom_jobs', 'Harp', [
              ['Strings', '40'],
            ]);
            const why = () => said(w.hold(paid, job.id, '10'));
            assert.match(await why(), AWAITED);
            await w.without(CONFIGURE, async () => {
              assert.ok((await main(report)).includes(NOT_YET));
              assert.equal(
                await why(),
                'This step cannot be done in this company yet. Ask who set it up.',
              );
            });
          },
        );
        await firstDay(w, '2020-01-01');
        await t.test(
          'once books stand, the accounts are told to who may read the journal',
          async () => {
            const bill = await l.bill(READY);
            const told = async () =>
              (await w.review(`${BILL}_action_issue`, bill.id)).review;
            const all = await told();
            assert.equal(all.summary, 'Total CAD 60.00.');
            assert.equal(all.columns[0], 'Account');
            assert.deepEqual(
              all.rows.map((row) => [row[1], row[3], row[4]]),
              [
                ['receivable', '60.00', ''],
                ['revenue', '', '60.00'],
              ],
            );
            await w.without(READS, async () => {
              const { summary, columns, rows, money } = await told();
              assert.deepEqual(
                { summary, columns, rows, money },
                {
                  summary: 'Total CAD 60.00.',
                  columns: [],
                  rows: [],
                  money: { currency: 'CAD', total: '60.00' },
                },
              );
              assert.match(await main(owed), /Not compared with the ledger/u);
            });
            assert.match(await main(owed), /Compared with the ledger/u);
          },
        );
        await t.test('no account for sales is still told', async () => {
          const bill = await l.bill(READY);
          const revenue = (active: boolean) =>
            setClosedThroughAsOwner(
              w.pool,
              "UPDATE platform.ledger_accounts SET active=$1 WHERE kind_role_id='northstar.ledger:role.revenue'",
              [active],
            );
          await revenue(false);
          const page = await l.pressed(BILL, bill.id, 'action_issue');
          await revenue(true);
          assert.match(page.join('\n'), /account/iu);
          assert.match(page.at(-1)!, /Current Draft/u);
        });
      },
      [...CREDIT_STEPS, ...OWN_STEPS],
    ),
);
