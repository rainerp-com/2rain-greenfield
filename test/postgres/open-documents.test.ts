// postgres-suite: postgres-228 (estimate 70 s)
/**
 * TICK-ACT-1: a list over the source "open documents", made in Customize from
 * its ready design, with a button over its ticked rows: bills of two types of
 * one supplier are paid with one payment.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  OPEN_DOCUMENT_WHAT,
  OPEN_DOCUMENTS_SOURCE,
} from '../../packages/canonical-model/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import {
  booksAuthored,
  freightTypes,
} from '../helpers/monthly-books-designs.js';
import {
  BILL_TYPE,
  firstOf,
  NS,
  PAYMENT_TYPE,
  supplierTypes,
  today,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';

const LIST = 'custom_bills_to_pay';
const SURFACE = `${NS}:surface.${LIST}_list`;
const FREIGHT = 'custom_freight_bill';

test(
  'TICK-ACT-1: bills of two types stand in one list, and one payment settles both',
  { timeout: 900_000 },
  async (t) => {
    const types = [supplierTypes(), freightTypes()];
    // The ready list brings its button "Pay".
    const list = readyList(OPEN_DOCUMENTS_SOURCE)(booksAuthored(types));
    await withMonthlyBooks('open-documents', [...types, list], async (w) => {
      const a = await w.supplier('Supplier A');
      const b = await w.supplier('Supplier B');
      const bank = w.accounts.get(`${COMPANY} 1010`)!;
      const day = firstOf(-1);
      const goods = await w.bill(a, 'A goods', '100', day);
      const freight = await w.bill(
        a,
        'A freight',
        '50',
        day,
        COMPANY,
        undefined,
        FREIGHT,
      );
      const other = await w.bill(b, 'B goods', '25', day);
      const read = () =>
        w.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            readSourceView(
              w.app.runtime.queryGateway,
              view,
              SURFACE,
              'To pay',
              COMPANY,
            ),
        );
      const page = `${w.app.baseUrl}/?${new URLSearchParams({ surface: SURFACE, [`${NS}:parameter.custom_office_bill_list_legal_entity_scope`]: COMPANY }).toString()}`;

      await t.test(
        'without one list, each in turn, no other bill',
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
          assert.deepEqual(asked, ['northstar.documents:source.open']);
        },
      );

      await t.test('the list holds both types, with their sum', async () => {
        const shown = await read();
        assert.equal(shown.total, 3);
        assert.deepEqual(
          shown.rows
            .map(({ entityId, recordId }) => `${entityId!} ${recordId!}`)
            .sort(),
          [
            `${BILL_TYPE} ${goods}`,
            `${BILL_TYPE} ${other}`,
            `${NS}:entity.${FREIGHT} ${freight}`,
          ].sort(),
        );
        assert.deepEqual(
          shown.totals.map(({ sums }) => sums),
          [[{ in: 'CAD', value: '175' }]],
        );
        const open = await w.visit(page);
        for (const words of ['A goods', 'A freight', 'Supplier A', '175.00'])
          assert.ok(open.text.includes(words), open.text.slice(0, 900));
        for (const id of [goods, freight, other])
          assert.match(open.html, new RegExp(`name="tick_${id}"`, 'u'));
      });

      await t.test(
        'ticked and paid: 150.00 to A for two types, 25.00 to B, bank −175.00',
        async () => {
          const ticked = {
            tickButton: 'Pay',
            ...Object.fromEntries(
              (await read()).rows.map(({ entityId, recordId }) => [
                `tick_${recordId!}`,
                `0 ${entityId!}`,
              ]),
            ),
          };
          const asked = await w.visit(page, ticked);
          assert.equal(asked.status, 200, asked.text.slice(0, 600));
          const review = await w.visit(page, {
            ...asked.fields,
            ask_date: today(),
            ask_account: bank,
            tickStep: 'review',
          });
          assert.match(review.text, /3 rows, CAD 175\.00/u);
          assert.match(review.text, /Supplier A: CAD 150\.00/u);
          assert.match(review.text, /Supplier B: CAD 25\.00/u);
          assert.equal((await w.documents(PAYMENT_TYPE)).length, 0);
          const yes = { ...review.fields, tickStep: 'press' };
          const done = await w.visit(page, yes);
          assert.match(done.text, /Done: 3 rows, CAD 175\.00/u);
          assert.deepEqual(
            (await w.documents(PAYMENT_TYPE)).map((p) => [
              p.total,
              p.balance,
              p.state,
            ]),
            [
              ['150', '0', 'settled'],
              ['25', '0', 'settled'],
            ],
          );
          for (const type of [BILL_TYPE, `${NS}:entity.${FREIGHT}`])
            for (const bill of await w.documents(type))
              assert.equal(bill.balance, '0', bill.name);
          assert.deepEqual(await w.books(), {
            '1010': '-17500',
            '2000': '0',
            '6000': '17500',
          });
          assert.equal(await w.entries(), 5);
          assert.match(
            (await w.visit(page, yes)).text,
            /This form was sent before/u,
          );
          assert.equal(await w.entries(), 5, 'a bill was paid twice');
          assert.equal((await read()).total, 0);
        },
      );

      await t.test(
        'an open payment stands in the source and has no box',
        async () => {
          const paid = crypto.randomUUID();
          const own = (local: string) =>
            `${NS}:field.custom_office_payment_${local}`;
          await w.world.invoke('custom_office_payment_create', {
            recordId: paid,
            legalEntityId: COMPANY,
            values: {
              [own('name')]: 'In advance',
              [own('currency')]: 'CAD',
              [own('document_date')]: today(),
              [own('amount')]: '40',
            },
            relations: {
              [`${NS}:relation.custom_office_payment_supplier`]: b,
            },
          } as never);
          await w.issue('custom_office_payment', paid, bank);
          // Not among what is owed; a made-up tick of it does nothing.
          assert.equal((await read()).total, 0);
          assert.ok(OPEN_DOCUMENT_WHAT.paid);
          const refused = await w.visit(page, {
            tickButton: 'Pay',
            [`tick_${paid}`]: `2 ${PAYMENT_TYPE}`,
          });
          assert.equal(refused.status, 422);
          assert.match(refused.text, /None of the rows you ticked/u);
        },
      );

      await t.test(
        'on page 2 of the list: its own rows are ticked, read and paid',
        async () => {
          for (let at = 0; at < 53; at++)
            await w.bill(
              b,
              `Small ${String(at + 1).padStart(2, '0')}`,
              '1',
              day,
            );
          const next = `${page}&page=2`;
          const second = await w.visit(next);
          assert.equal(second.status, 200, second.text.slice(0, 600));
          assert.match(second.text, /Page 2 of 2/u);
          const boxes = Object.fromEntries(
            [
              ...second.html.matchAll(
                /name="(tick_[^"]+)" type="checkbox" value="([^"]+)"/gu,
              ),
            ].map(([, name, value]) => [name!, value!]),
          );
          // By hand: 53 bills, 50 on page 1.
          assert.equal(Object.keys(boxes).length, 3);
          const before = await w.books();
          const asked = await w.visit(next, { tickButton: 'Pay', ...boxes });
          assert.equal(asked.status, 200, asked.text.slice(0, 600));
          const review = await w.visit(next, {
            ...asked.fields,
            ask_date: today(),
            ask_account: bank,
            tickStep: 'review',
          });
          assert.match(review.text, /3 rows, CAD 3\.00/u);
          const paid = await w.visit(next, {
            ...review.fields,
            tickStep: 'press',
          });
          assert.match(paid.text, /Done: 3 rows, CAD 3\.00/u);
          assert.equal(
            Number((await w.books())['1010']) - Number(before['1010']),
            -300,
          );
          assert.equal((await read()).total, 50);
        },
      );
    });
  },
);
