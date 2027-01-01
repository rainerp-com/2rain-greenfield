// postgres-suite: postgres-692 (estimate 130 s)
/**
 * BOOKS-GAPS-1, point 3 on PostgreSQL: a harbour bills 100.00, 40.00 is paid and
 * 60.00 never will be. One press writes the 60.00 off to the account its company
 * named, with a reason: nobody owes it any more and the statement says so. When
 * 25.00 is paid after all, the write-off is taken back whole and 35.00 is written
 * off again. An invoice with sales tax on it is refused in words.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { OWNER } from '../helpers/bill-control-designs.js';
import { bookButton, booksGaps, cellsOf } from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  firstOf,
  NS,
  today,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import { PARTY_ACCOUNT } from '../helpers/bank-file-designs.js';
import { partyAccount, warnedIssue } from '../helpers/pay-file-designs.js';
import { supplierTaxes, TAX_A } from '../helpers/supplier-tax-world.js';
import { joinedOnce } from '../helpers/engine-joined.js';
import {
  LOST,
  MOORING,
  mooringInvoice,
  mooringPayment,
  neverPaid,
  PAID,
} from '../helpers/write-off-designs.js';

const type = (local: string) => `${NS}:entity.${local}`;
/** The form of a page that does this, with what it would send. */
const formOf = (html: string, does: string) => {
  const form = [...html.matchAll(/<form[^>]*>[\s\S]*?<\/form>/gu)]
    .map(([one]) => one)
    .find((one) => one.includes(`name="paymentAction" value="${does}"`));
  assert.ok(form, `nothing on the page does ${does}`);
  const plain = (text: string) =>
    text.replaceAll('&amp;', '&').replaceAll('&quot;', '"');
  return {
    action: plain(/ action="([^"]*)"/u.exec(form)?.[1] ?? ''),
    fields: Object.fromEntries(
      [...form.matchAll(/<input[^>]*? name="([^"]+)" value="([^"]*)"/gu)].map(
        ([, name, value]) => [name!, plain(value!)],
      ),
    ),
  };
};
const dayBefore = (day: string) =>
  new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);

test(
  'what a customer will never pay is written off, and taken back when they pay',
  { timeout: 700_000 },
  async (t) => {
    const chain: Json[] = [mooringInvoice()];
    chain.push(mooringPayment(chain));
    chain.push(neverPaid(chain));
    const off = bookButton(chain, MOORING, 'writeOff', 'This is never paid');
    const taxed: Json = {
      kind: 'declareDocumentTax',
      schemaVersion: 'v6',
      entity: type(MOORING),
    };
    await withMonthlyBooks(
      'books-gaps-write-off',
      [
        ...chain,
        off.button,
        taxed,
        // BILL-CONTROL-1: above 500.00 somebody says yes before its Issue.
        {
          kind: 'requireApproval',
          entity: type(LOST),
          action: 'Issue',
          amount: {
            fieldId: `${NS}:field.${LOST}_subtotal`,
            currencyCode: 'CAD',
          },
          steps: [{ above: '500.00', approver: OWNER }],
        },
        { kind: 'declareOpenItemCarryIn', entity: type(MOORING) },
        partyAccount(),
        warnedIssue(LOST, 'customer'),
      ],
      async (w) => {
        const g = booksGaps(w);
        const f = await ledgerFileWorld(w);
        const account = async (
          code: string,
          label: string,
          company = COMPANY as string,
        ) => {
          const id = randomUUID();
          await w.asOwner(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
            [company, id, code, 'northstar.ledger:role.other_expense', label],
          );
          return id;
        };
        const lost = await account('6950', 'Never paid by customers');
        await account('6960', 'Gifts');
        const taxes = await supplierTaxes(w.pool, [
          w.tenantId,
          w.environmentId,
          COMPANY,
        ]);
        await taxes.account('2300', [TAX_A], 'tax_payable');

        const member = await w.supplier('Member One');
        const day = firstOf(-1);
        const bill = async (
          amount: string,
          code = 'NONE',
          company: string = COMPANY,
        ) => {
          const recordId = randomUUID();
          const own = (local: string) => `${NS}:field.${MOORING}_${local}`;
          await g.done(`${MOORING}_create`, {
            recordId,
            legalEntityId: company,
            values: {
              [own('name')]: 'Berth 7',
              [own('currency')]: 'CAD',
              [own('document_date')]: day,
            },
            relations: { [`${NS}:relation.${MOORING}_customer`]: member },
          });
          await g.done(`${MOORING}_lines_create`, {
            recordId: randomUUID(),
            legalEntityId: company,
            values: {
              [own('lines_line_number')]: '1',
              [own('lines_item')]: 'Berth',
              [own('lines_amount')]: amount,
              [own('lines_tax_code')]: code,
            },
            relations: { [`${NS}:relation.${MOORING}_lines_parent`]: recordId },
          });
          await w.issue(MOORING, recordId, undefined, company);
          return recordId;
        };
        /** Money received and used on an invoice. */
        const paid = async (amount: string, invoice: string) => {
          const recordId = randomUUID();
          const own = (local: string) => `${NS}:field.${PAID}_${local}`;
          await g.done(`${PAID}_create`, {
            recordId,
            legalEntityId: COMPANY,
            values: {
              [own('name')]: 'Paid',
              [own('currency')]: 'CAD',
              [own('document_date')]: today(),
              [own('amount')]: amount,
            },
            relations: { [`${NS}:relation.${PAID}_customer`]: member },
          });
          await w.issue(PAID, recordId, w.accounts.get(`${COMPANY} 1010`));
          await g.done('custom_payment_use_create', {
            recordId,
            expectedRevision: 2,
            arguments: {
              lines: [{ applicationId: randomUUID(), target: invoice, amount }],
            },
          });
        };
        const at = (id: string, more = {}) =>
          g.at(MOORING, id, off.actionId, more);
        const asked = {
          reason: 'The member left the country',
          day: today(),
          account: lost,
        };
        /** A draft of the credit note on its own page, by hand. */
        const byHand = async () => {
          const recordId = randomUUID();
          const own = (local: string) => `${NS}:field.${LOST}_${local}`;
          await g.done(`${LOST}_create`, {
            recordId,
            legalEntityId: COMPANY,
            values: {
              [own('name')]: 'By hand',
              [own('currency')]: 'CAD',
              [own('document_date')]: today(),
            },
            relations: { [`${NS}:relation.${LOST}_customer`]: member },
          });
          await g.done(`${LOST}_lines_create`, {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [own('lines_line_number')]: '1',
              [own('lines_item')]: 'By hand',
              [own('lines_amount')]: '10',
              [own('lines_account_number')]: '6950',
            },
            relations: { [`${NS}:relation.${LOST}_lines_parent`]: recordId },
          });
          return recordId;
        };
        const state = async (id: string) => {
          const found = (await w.documents(type(MOORING))).find(
            (one) => one.id === id,
          )!;
          return [found.balance, found.state];
        };
        const owed = async (partyId?: string) =>
          w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (view) => {
              const answer = await w.app.runtime.openAccounts.read(
                view as never,
                {
                  direction: 'receivable',
                  company: COMPANY,
                  day: today(),
                  ...(partyId && { partyId, since: day }),
                },
              );
              assert.ok(answer.kind === 'accounts', JSON.stringify(answer));
              return answer;
            },
          );

        // A company of its own, so that the figures below stay as they are.
        const quay = await f.company('QUAY', 'New Quay');
        await t.test(
          'carried in before any paper was issued here: refused, for nobody can say its tax',
          async () => {
            const opening = randomUUID();
            const theirs = await account('6950', 'Never paid', quay);
            await w.asOwner(
              'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
              [
                quay,
                opening,
                '3900',
                'northstar.ledger:role.opening_balance',
                'Opening balances',
              ],
            );
            const old = randomUUID();
            const own = (local: string) => `${NS}:field.${MOORING}_${local}`;
            await g.done(`${MOORING}_create`, {
              recordId: old,
              legalEntityId: quay,
              values: {
                [own('name')]: 'From the old system',
                [own('currency')]: 'CAD',
                [own('document_date')]: '2015-03-02',
              },
              relations: { [`${NS}:relation.${MOORING}_customer`]: member },
            });
            await g.done(`${MOORING}_action_carry_in`, {
              recordId: old,
              expectedRevision: 1,
              arguments: {
                mode: 'create',
                number: 'OLD-0001',
                outstanding: '110',
              },
            });
            const { rows } = await w.pool.query<{ n: number }>(
              'SELECT count(*)::int AS n FROM platform.document_tax_assessments',
            );
            assert.equal(rows[0]!.n, 0, 'a paper was issued with tax already');
            const form = await at(old, { company: quay }).open();
            assert.match(
              form.text,
              /for your accountant to decide/u,
              `a carried-in invoice may be written off: ${form.text.slice(0, 400)}`,
            );
            const review = await at(old, { company: quay }).review({
              ...asked,
              account: theirs,
            });
            assert.match(review.text, /for your accountant to decide/u);
            assert.doesNotMatch(review.text, /What is posted/u);
          },
        );

        const berth = await bill('100');
        await paid('40', berth);

        await t.test(
          'what is left is read, written off and owed no more',
          async () => {
            assert.deepEqual(await state(berth), ['60', 'partially_settled']);
            const form = await at(berth).open();
            assert.match(
              form.text,
              /CAD 60\.00 is left to pay/u,
              form.text.slice(0, 500),
            );
            assert.match(form.html, /6950 Never paid by customers/u);
            assert.doesNotMatch(form.html, /6000 Rent|4000 Sales/u);
            const none = await at(berth).review({ ...asked, reason: '' });
            assert.match(none.text, /Fill in “Reason”/u);
            const review = await at(berth).review(asked);
            assert.equal(review.status, 200, review.text.slice(0, 800));
            assert.match(review.text, /The member left the country/u);
            assert.ok(
              cellsOf(review.html).some((cells) =>
                /60\.00/u.test(cells.join(' ')),
              ),
            );
            assert.equal(
              (await w.documents(type(LOST))).length,
              0,
              'the review wrote',
            );
            const before = await w.books();
            const key = randomUUID();
            const both = await Promise.all([
              at(berth).yes(review, key),
              at(berth).yes(review, key),
            ]);
            assert.ok(
              both.some(({ text }) =>
                /What was left is written off/u.test(text),
              ),
              both.map(({ text }) => text.slice(0, 400)).join('\n'),
            );
            assert.deepEqual(await state(berth), ['0', 'settled']);
            const [made, ...more] = await w.documents(type(LOST));
            assert.deepEqual(
              [made?.name, made?.total, made?.state, more.length],
              ['The member left the country', '60', 'settled', 0],
              'one press did not make exactly one credit note',
            );
            assert.deepEqual(await w.books(), {
              ...before,
              1100: '0',
              6950: '6000',
            });
            const { statement } = await owed(member);
            const { ledger } = await owed();
            assert.ok(ledger?.kind === 'compared');
            assert.ok(ledger.rows.every((row) => Number(row.difference) === 0));
            const lines = statement!.accounts[0]!.lines.map((line) =>
              JSON.stringify(line),
            );
            assert.ok(
              lines.some(
                (line) => /Never paid/u.test(line) && /60/u.test(line),
              ),
              `the statement does not say it: ${lines.join('\n')}`,
            );
            const again = await at(berth).open();
            assert.match(again.text, /Nothing is left to pay/u);
          },
        );

        await t.test(
          '25.00 is paid after all: taken back, used, 35.00 written off again',
          async () => {
            const [first] = await w.documents(type(LOST));
            // On the credit note's own page: Release, read, confirm.
            const page = w.recordUrl(LOST, first!.id, {
              openBalances: 'applied',
            });
            const shown = await w.visit(page);
            const release = formOf(shown.html, 'unapplyReview');
            const read = await w.visit(
              new URL(release.action, page).toString(),
              release.fields,
            );
            assert.match(
              read.text,
              /Release CAD 60\.00 applied from/u,
              read.text.slice(0, 400),
            );
            const yes = formOf(read.html, 'unapply');
            await w.visit(new URL(yes.action, page).toString(), yes.fields);
            await g.done(`${LOST}_action_void`, {
              recordId: first!.id,
              expectedRevision: 4,
              arguments: {},
            });
            assert.deepEqual(await state(berth), ['60', 'partially_settled']);
            await paid('25', berth);
            const review = await at(berth).review(asked);
            assert.match(review.text, /35\.00/u);
            await at(berth).yes(review);
            assert.deepEqual(await state(berth), ['0', 'settled']);
            const books = await w.books();
            assert.deepEqual(
              [books[1010], books[1100], books[6950], books[4000]],
              ['6500', '0', '3500', '-10000'],
            );
          },
        );

        await t.test(
          'paid between the review and the yes: nothing is written off',
          async () => {
            const second = await bill('50');
            const review = await at(second).review(asked);
            assert.equal(review.status, 200);
            await paid('20', second);
            const late = await at(second).yes(review);
            assert.notEqual(late.status, 200);
            assert.deepEqual(await state(second), ['30', 'partially_settled']);
            assert.equal((await w.documents(type(LOST))).length, 2);
          },
        );

        await t.test(
          'a closed month, a day before the invoice, another kind of account',
          async () => {
            const third = await bill('70');
            await w.closeThrough(dayBefore(firstOf(0)));
            const closed = await at(third).review({ ...asked, day });
            assert.match(
              closed.text,
              /The books are closed for that day/u,
              closed.text.slice(0, 400),
            );
            await w.closeThrough(null);
            const early = await at(third).review({
              ...asked,
              day: dayBefore(day),
            });
            assert.match(early.text, /the day of the invoice/u);
            const rent = await at(third).review({
              ...asked,
              account: w.accounts.get(`${COMPANY} 6000`)!,
            });
            assert.match(rent.text, /of the kind your credit note goes to/u);
            assert.deepEqual(await state(third), ['70', 'open']);
          },
        );

        await t.test(
          'sales tax on it: refused in words, by every door',
          async () => {
            const withTax = await bill('100', 'ONLY-A');
            assert.deepEqual(await state(withTax), ['110', 'open']);
            const form = await at(withTax).open();
            assert.match(
              form.text,
              /for your accountant to decide/u,
              form.text.slice(0, 400),
            );
            const review = await at(withTax).review(asked);
            assert.match(review.text, /for your accountant to decide/u);
            // By the credit note's own page: made and issued by hand, then used.
            const recordId = await byHand();
            await w.issue(LOST, recordId);
            await assert.rejects(
              g.done('custom_never_paid_use_create', {
                recordId,
                expectedRevision: 2,
                arguments: {
                  lines: [
                    {
                      applicationId: randomUUID(),
                      target: withTax,
                      amount: '10',
                    },
                  ],
                },
              }),
              /for your accountant to decide/u,
            );
            assert.deepEqual(
              await state(withTax),
              ['110', 'open'],
              'an invoice with sales tax was written off',
            );
          },
        );

        await t.test(
          'where such a credit note waits for an approval, the press says what to do and writes nothing',
          async () => {
            const large = await bill('600');
            const before = (await w.documents(type(LOST))).length;
            const review = await at(large).review(asked);
            assert.match(
              review.text,
              /asks for an approval before a credit note like this is issued.*ask for its approval there/u,
            );
            assert.doesNotMatch(review.text, /What is posted/u);
            assert.deepEqual(await state(large), ['600', 'open']);
            assert.equal((await w.documents(type(LOST))).length, before);
          },
        );

        await t.test(
          'who holds a part of the rights, and another company',
          async () => {
            const mine = await bill('80');
            const other = await f.company('SHED', 'Tool Shed');
            await account('6950', 'Never paid', other);
            const theirs = await bill('90', 'NONE', other);
            const buyer = (id: string, company: string = COMPANY) =>
              at(id, { actor: 'buyer', company });
            await g.holds('buyer', COMPANY);
            const review = await buyer(mine).review(asked);
            assert.equal(review.status, 200, review.text.slice(0, 400));
            for (const [id, company] of [
              [theirs, other],
              [theirs, COMPANY],
            ] as const) {
              const foreign = await buyer(id, company).review(asked);
              assert.notEqual(foreign.status, 200);
              assert.doesNotMatch(foreign.text, /90\.00/u);
            }
            for (const right of [
              'northstar.ledger:permission.journal_post',
              `${NS}:permission.${LOST}_action_issue`,
              `${NS}:permission.custom_never_paid_use_create`,
            ]) {
              await g.holds('buyer', COMPANY, [right]);
              assert.notEqual((await buyer(mine).yes(review)).status, 200);
              assert.deepEqual(
                await state(mine),
                ['80', 'open'],
                `written off without ${right}`,
              );
            }
            // Past the act, by the Issue of a credit note made by hand.
            const note = await byHand();
            const issued = () =>
              w.issue(LOST, note, undefined, COMPANY, 'buyer');
            await g.holds('buyer', COMPANY, [
              'northstar.ledger:permission.journal_post',
            ]);
            await assert.rejects(
              issued(),
              /Only somebody who may post journals/u,
              'a write-off made by hand was issued without the right to post journals',
            );
            const stands = async () =>
              (await w.documents(type(LOST))).find(({ id }) => id === note)
                ?.state;
            assert.equal(await stands(), 'draft');
            await g.holds('buyer', COMPANY);
            await issued();
            assert.equal(await stands(), 'open', 'with the right it is issued');
          },
        );

        await t.test(
          'STANDING-YES-1: it is whole in one transaction',
          async () => {
            const recordId = await bill('25');
            await joinedOnce(
              w.app.runtime,
              'writeOff',
              { entityId: type(MOORING), recordId, company: COMPANY },
              asked,
              async () => (await w.documents(type(LOST))).length,
            );
            assert.deepEqual((await state(recordId))[0], '0');
          },
        );

        await t.test(
          'AI-WARNS-1: a warning on the credit note is read before the yes, and one that came since ends it',
          async () => {
            const one = await bill('70');
            const calm = await at(one).review(asked);
            assert.equal(calm.status, 200, calm.text.slice(0, 400));
            assert.doesNotMatch(calm.text, /was changed on/u);
            await g.done('party_update', {
              recordId: member,
              expectedRevision: 1,
              patch: { [PARTY_ACCOUNT]: '00-4444444-44' },
            });
            const late = await at(one).yes(calm);
            assert.notEqual(late.status, 200);
            assert.deepEqual(await state(one), ['70', 'open']);
            const read = await at(one).review(asked);
            assert.match(
              read.text,
              /“Bank account” of .* was changed on .* You can still confirm\./u,
              'AI-WARNS-1: written off past a warning that nobody was shown',
            );
            await at(one).yes(read);
            assert.deepEqual(await state(one), ['0', 'settled']);
          },
        );
      },
    );
  },
);
