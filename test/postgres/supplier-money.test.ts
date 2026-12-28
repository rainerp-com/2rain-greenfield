// postgres-suite: postgres-652 (estimate 110 s)
/**
 * BILL-CONTROL-1, point 3, through the pages: money paid to a supplier before the
 * bill. It stands on the account the company named, is shown beside what is
 * owed, is used on the bill in part, and the rest comes back.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY, NS } from '../agent/agent-world.js';
import { limits } from '../helpers/bill-control-designs.js';
import { formWith } from '../helpers/bill-control-world.js';
import {
  booksAuthored,
  PAYMENT_TYPE,
  supplierTypes,
  today,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import {
  AHEAD,
  aheadOn,
  BACK,
  supplierMoney,
} from '../helpers/supplier-money-designs.js';

const BILL = `${NS}:entity.custom_office_bill`;

test(
  'BILL-CONTROL-1: money paid before the bill stands on its own account until it is used or comes back',
  { timeout: 600_000 },
  async (t) => {
    await withMonthlyBooks('supplier-money', supplierMoney(), async (w) => {
      const prepaid = async (company: string) => {
        await w.asOwner(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
          [
            company,
            randomUUID(),
            '1300',
            'northstar.ledger:role.prepaid_expense',
            'Paid to suppliers in advance',
          ],
        );
      };
      const bank = w.accounts.get(`${COMPANY} 1010`)!;
      const a = await w.supplier('Supplier A');
      const b = await w.supplier('Supplier B');
      const draft = async (
        type: string,
        supplier: string,
        amount: string,
        company: string = COMPANY,
      ) => {
        const recordId = randomUUID();
        const own = (local: string) => `${NS}:field.${type}_${local}`;
        const done = await w.world.invoke(`${type}_create`, {
          recordId,
          legalEntityId: company,
          values: {
            [own('name')]: `${type} ${amount}`,
            [own('currency')]: 'CAD',
            [own('document_date')]: today(),
            [own('amount')]: amount,
          },
          relations: { [`${NS}:relation.${type}_supplier`]: supplier },
        } as never);
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return recordId;
      };
      const pay = async (
        supplier: string,
        amount: string,
        company: string = COMPANY,
        account = bank,
      ) => {
        const id = await draft(
          'custom_office_payment',
          supplier,
          amount,
          company,
        );
        await w.issue('custom_office_payment', id, account, company);
        return id;
      };
      /** Issue pressed on the document's own page: choose the payment, read, yes. */
      const issueFrom = async (
        type: string,
        id: string,
        payment: string,
        account?: string,
      ) => {
        const at = w.recordUrl(type, id);
        const open = await w.visit(at);
        const chosen = await w.visit(
          at,
          formWith(open.html, `${type}_action_issue`),
        );
        if (!chosen.html.includes(payment)) return chosen;
        const read = await w.visit(at, {
          ...formWith(chosen.html, 'targetIssueSource'),
          targetIssueSource: payment,
          ...(account && { cashAccount: account }),
        });
        if (!read.html.includes('confirmationGrant')) return read;
        return w.visit(at, formWith(read.html, 'confirmationGrant'));
      };
      const state = async (type: string, id: string) => {
        const one = (await w.documents(type)).find((row) => row.id === id);
        return `${one?.balance ?? 'none'} ${one?.state ?? 'gone'}`;
      };
      const owed = async () =>
        w.visit(
          `${w.app.baseUrl}/?${new URLSearchParams({ openAccounts: 'payable', company: COMPANY }).toString()}`,
        );
      /** The one press that takes money off its account and uses it on a bill. */
      const use = async (payment: string, target = '', amount = '') => {
        const at = w.recordUrl('custom_office_payment', payment, {
          openBalances: 'held',
        });
        const shown = await w.visit(at);
        return {
          shown,
          read: await w.visit(at, {
            ...formWith(shown.html, 'heldUseReview'),
            balanceTarget: target,
            balanceAmount: amount,
          }),
          at,
        };
      };

      let payment = '';
      let early = '';
      await t.test(
        'without the account the company named nothing is booked; with it 500.00 stands there and not on what is owed',
        async () => {
          payment = await pay(a, '500');
          await w.bill(a, 'Paper', '80');
          early = await draft('custom_early_money', a, '500');
          const books = await w.books();
          const refused = await issueFrom('custom_early_money', early, payment);
          assert.equal(await state(AHEAD, early), 'none draft', refused.text);
          assert.deepEqual(
            await w.books(),
            books,
            'BILL-CONTROL-1 ahead: an account was chosen silently',
          );
          await prepaid(COMPANY);
          const done = await issueFrom('custom_early_money', early, payment);
          assert.ok(done.status < 400, done.text);
          assert.equal(await state(AHEAD, early), '0 settled');
          assert.deepEqual(await w.books(), {
            '1010': '-50000',
            '1300': '50000',
            '2000': '-8000',
            '6000': '8000',
          });
          const page = await owed();
          assert.match(page.text, /Paid in advance/u);
          assert.match(page.html, /data-paid-ahead/u);
          assert.match(
            page.text,
            /Supplier A\s*80\.00\s*500\.00/u,
            'BILL-CONTROL-1 ahead: not shown beside what is owed',
          );
          assert.match(page.html, /data-ledger="agrees"/u);
        },
      );

      await t.test(
        'the same money is neither used twice nor paid back while it stands there; nor for another supplier',
        async () => {
          const twice = await draft('custom_early_money', a, '500');
          await issueFrom('custom_early_money', twice, payment);
          assert.equal(await state(AHEAD, twice), 'none draft');
          const back = await draft('custom_returned_money', a, '1');
          await issueFrom('custom_returned_money', back, payment, bank);
          assert.equal(await state(BACK, back), 'none draft');
          const theirs = await draft('custom_early_money', b, '10');
          const offered = await issueFrom(
            'custom_early_money',
            theirs,
            payment,
          );
          assert.match(offered.text, /cannot pay this in full now/u);
          assert.equal(await state(AHEAD, theirs), 'none draft');
        },
      );

      await t.test(
        'used on a bill in part with one yes: two people at once use it once, and the rest is an unused payment',
        async () => {
          const bill = await w.bill(a, 'Cloth', '320.5');
          const { shown, read, at } = await use(payment, bill, '320.5');
          assert.match(shown.text, /paid before the bill/u);
          assert.match(read.text, /CAD 179\.50/u);
          const yes = formWith(read.html, 'confirmationGrant');
          const both = await Promise.all([w.visit(at, yes), w.visit(at, yes)]);
          assert.ok(both.some((page) => page.status < 400));
          assert.equal(await state(BILL, bill), '0 settled');
          assert.equal(await state(AHEAD, early), '0 void');
          assert.equal(
            await state(PAYMENT_TYPE, payment),
            '179.5 partially_settled',
          );
          assert.deepEqual(
            await w.books(),
            {
              '1010': '-50000',
              '1300': '0',
              '2000': '9950',
              '6000': '40050',
            },
            'BILL-CONTROL-1 ahead: used twice or left on its account',
          );
          assert.doesNotMatch((await owed()).html, /data-paid-ahead/u);
        },
      );

      await t.test(
        'the rest stands as paid ahead again, or the supplier pays it back, never more than is left',
        async () => {
          const again = await draft('custom_early_money', a, '100');
          await issueFrom('custom_early_money', again, payment);
          assert.equal(await state(AHEAD, again), '0 settled');
          const much = await draft('custom_returned_money', a, '79.51');
          await issueFrom('custom_returned_money', much, payment, bank);
          assert.equal(await state(BACK, much), 'none draft');
          const back = await draft('custom_returned_money', a, '79.5');
          const done = await issueFrom(
            'custom_returned_money',
            back,
            payment,
            bank,
          );
          assert.equal(await state(BACK, back), '0 settled', done.text);
          assert.deepEqual(await w.books(), {
            '1010': '-42050',
            '1300': '10000',
            '2000': '-8000',
            '6000': '40050',
          });
          const page = await owed();
          assert.match(page.text, /Supplier A\s*80\.00\s*100\.00/u);
          assert.match(page.html, /data-ledger="agrees"/u);
        },
      );

      await t.test(
        'where people sign in, both changes wait for a yes to their own name',
        async () => {
          const waits = async (change: Json) =>
            (
              await w.asOwner<{ waits: boolean }>(
                'SELECT north_star_internal.staff_part_waits($1,$2,$3::jsonb) AS waits',
                [w.tenantId, w.environmentId, JSON.stringify(change)],
              )
            )[0]!.waits;
          const open = (kind: string) =>
            w.asOwner(
              `INSERT INTO north_star_internal.staff_change_admissions
                 (tenant_id,environment_id,change_kind,opened,ruling) VALUES ($1,$2,$3,true,'a ruling of this test')`,
              [w.tenantId, w.environmentId, kind],
            );
          const ahead = aheadOn(booksAuthored([supplierTypes()]));
          const lines = limits();
          await open('approvalAmount');
          assert.equal(
            await waits(ahead),
            true,
            'BILL-CONTROL-1 closed: a supplier’s money goes live with nothing opened',
          );
          assert.equal(
            await waits(lines),
            true,
            'BILL-CONTROL-1 closed: approval by lines goes live with nothing opened',
          );
          await open('supplierMoney');
          assert.equal(await waits(ahead), false);
          assert.equal(await waits(lines), true);
          await open('approvalLines');
          assert.equal(await waits(lines), false);
          const [shape] = await w.asOwner<{ exact: boolean; more: boolean }>(
            `SELECT north_star_internal.staff_reviewable_without_storage($1::jsonb) AS exact,
                    north_star_internal.staff_reviewable_without_storage($1::jsonb || '{"other":1}') AS more`,
            [JSON.stringify(lines)],
          );
          assert.deepEqual(shape, { exact: true, more: false });
        },
      );

      await t.test(
        'another company’s payment is not offered and not taken',
        async () => {
          const other = randomUUID();
          const made = await w.world.invoke('legal_entity_create', {
            recordId: other,
            relations: {},
            values: {
              [`${NS}:field.legal_entity_code`]: 'SECOND',
              [`${NS}:field.legal_entity_name`]: 'Second company',
              [`${NS}:field.legal_entity_is_default`]: false,
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
            },
          } as never);
          assert.equal(made.outcome, 'succeeded');
          await w.openBooks(other);
          await prepaid(other);
          const theirs = await pay(
            a,
            '60',
            other,
            w.accounts.get(`${other} 1010`)!,
          );
          const mine = await draft('custom_early_money', a, '60');
          const at = w.recordUrl('custom_early_money', mine);
          const chosen = await issueFrom('custom_early_money', mine, theirs);
          assert.ok(!chosen.html.includes(theirs));
          const forced: Json = formWith(
            (await w.visit(at)).html,
            'custom_early_money_action_issue',
          );
          await w.visit(at, { ...forced, targetIssueSource: theirs } as never);
          assert.equal(await state(AHEAD, mine), 'none draft');
          assert.equal((await w.books(other))['1300'], undefined);
        },
      );
    });
  },
);
