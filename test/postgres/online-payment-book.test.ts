// postgres-suite: postgres-868 (estimate 120 s)
/**
 * PAY-ONLINE-1 on real pages: what came online is booked by a person, for an invoice type and a
 * payment type a company made. The invoice is paid by the acts that pay any invoice, once,
 * whoever presses; what does not fit is asked about; and what was made void waits again.
 * Invented names and figures.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  PAY,
  PAY_SOURCE,
} from '../../packages/canonical-model/src/online-payment-types.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
} from '../../apps/web/src/surface-contract.js';
import { COMPANY } from '../agent/agent-world.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import {
  booksAuthored,
  type Json,
  NS,
} from '../helpers/monthly-books-world.js';
import {
  harbour,
  refusal,
  withOnlinePayments,
} from '../helpers/online-payment-world.js';
import {
  NORTH_PAY,
  SOUTH_MONEY,
  StandInService,
} from '../helpers/payment-stand-ins.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';
import { MOORING, PAID } from '../helpers/write-off-designs.js';

const LIST = `${NS}:surface.custom_payments_online_list`;
const DAYS = (ago: number) => new Date(Date.now() - ago * 86_400_000);
const day = (ago: number) => DAYS(ago).toISOString().slice(0, 10);
const text = (html: string) =>
  html
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll('&#39;', "'")
    .replaceAll(/\s+/gu, ' ');

/** What the page itself says, for a failure. */
const main = (html: string) =>
  text(html.slice(html.indexOf('<main'), html.indexOf('</main')));

test(
  'what came online is booked by a person, once',
  { timeout: 500_000 },
  async (t) => {
    const lists = [
      readyList(PAY_SOURCE)(booksAuthored(harbour()) as never),
    ] as unknown as Json[];
    const placed = [...harbour(), ...lists];
    const button = (surface: string, kind: string, label: string) => {
      const option = allPopupOptions(booksAuthored(placed) as never).find(
        (one) => one.surface === surface && one.engine?.kind === kind,
      );
      assert.ok(option, `${kind} is not offered on ${surface}`);
      return popupCommand([option], {
        option: popupOptionId(option),
        inputs: option.fields.map(({ id }) => ({
          binding: id,
          source: 'entry',
        })),
        label,
        yes: 'Yes, book it',
      });
    };
    const back = button(LIST, 'takeBackPayment', 'Take back what came back');
    const HARBOUR = `${NS}:surface.${MOORING}_detail`;
    const one = button(LIST, 'bookPayment', 'Book it');
    const all = button(HARBOUR, 'bookPayments', 'Book what came online');
    await withOnlinePayments(
      'online-payment-book',
      async (w) => {
        const cookie = { cookie: 'northstar-demo-actor=manager' };
        const http = engineHttp(w.app.baseUrl, cookie);
        await w.mayConnect();
        await w.mayAsk();
        await w.named('manager', 'Robin Hale');
        const ada = await w.supplier('Ada Moss');
        const at = await w.connect();
        const read = <T>(
          work: (view: never) => Promise<T>,
          headers: { cookie: string } = cookie,
        ) =>
          w.app.runtime.entry.run({ headers }, (view) => work(view as never));
        const scope = await read((view) =>
          Promise.resolve(
            readCompiledSurfaceDataBinding(
              view,
              readCompiledSurfaceManifest(view).surfaces.find(
                ({ surfaceId }) => surfaceId === LIST,
              )!,
            ).query.legalEntityScope!.operand.parameterId,
          ),
        );
        const path = `/?${new URLSearchParams({ surface: LIST, [scope]: COMPANY }).toString()}`;
        const rows = () =>
          read((view) =>
            readSourceView(
              w.app.runtime.queryGateway,
              view,
              LIST,
              'All',
              COMPANY,
            ),
          );
        const stands = async (payment: string) => {
          const row = (await rows()).rows.find(
            ({ rowId }) => rowId === payment,
          )!;
          return [row.text[PAY.stands], row.text[PAY.why] ?? null];
        };
        const paper = async (record: string) => {
          const [now] = await w.asOwner<{
            told: { left: number; open: boolean };
          }>(
            `SELECT north_star_internal.pay_paper(north_star_internal.pay_shape($1,$2),$3,$4,false) AS told`,
            [w.releaseId, `${NS}:entity.${MOORING}`, COMPANY, record],
          );
          return [now!.told.left, now!.told.open];
        };
        /** What stands in the books as money that waits to be brought to the bank. */
        const waiting = async () =>
          Number(
            (
              await w.asOwner<{ sum: string }>(
                `SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS sum FROM platform.ledger_lines l
                   JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
                  WHERE l.company_id=$1 AND a.kind_role_id='northstar.ledger:role.undeposited_funds'`,
                [COMPANY],
              )
            )[0]!.sum,
          );
        const came = async (
          amount: number,
          of: string,
          asked = amount,
          on: Date | null = null,
        ) => {
          const link = await w.open(at, of, asked);
          await w.work(at.there);
          const page = at.there.pages.get((await w.link(link)).reference!)!;
          const paid = at.there.pay(page);
          if (on) paid.at = on;
          await w.wait(1, at);
          await w.work(at.there);
          return paymentOf(paid.id);
        };
        const paymentOf = async (reference: string) =>
          (
            await w.asOwner<{ id: string }>(
              'SELECT payment_id AS id FROM platform.pay_payments WHERE reference=$1',
              [reference],
            )
          )[0]!.id;
        const bookedAs = async (payment: string) =>
          (
            await w.asOwner<{ record: string | null }>(
              'SELECT booked_record AS record FROM platform.pay_payments WHERE payment_id=$1',
              [payment],
            )
          )[0]!.record;
        const closeThrough = (on: string | null) =>
          setClosedThroughAsOwner(
            w.pool,
            'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
            [COMPANY, on],
          );
        const look = (
          payment: string,
          answers: Readonly<Record<string, string>> = {},
        ) => http.review(path, one.actionId, answers, payment);
        const press = async (
          payment: string,
          answers: Readonly<Record<string, string>> = {},
        ) => {
          const { html } = await look(payment, answers);
          const yes = engineForm(html, 'review');
          assert.ok(yes.stepDigest, main(html));
          const done = await http.post(path, yes);
          assert.ok(/What came is booked/u.test(done.html), main(done.html));
          return { html, yes, done };
        };

        await t.test(
          '500.00 of 500.00: the invoice is paid, and the money waits for the bank',
          async () => {
            const invoice = await w.invoice(ada, '500');
            const payment = await came(50000, invoice);
            const form = await http.open(path, one.actionId, payment);
            assert.match(text(form.html), /Came online 500\.00 CAD/u);
            const { html } = await look(payment, { use: 'yes' });
            assert.match(
              text(html),
              /A payment of 500\.00 CAD from Ada Moss \(ADA-MOSS\) is booked, dated \d{4}-\d{2}-\d{2}, and 500\.00 CAD of it is used on MI-\d+\./u,
            );
            const yes = engineForm(html, 'review');
            // Two presses of one yes, and a second person beside them.
            const other = engineForm(
              (await look(payment, { use: 'yes' })).html,
              'review',
            );
            const done = await Promise.all([
              http.post(path, yes),
              http.post(path, yes),
              http.post(path, other),
            ]);
            assert.ok(
              done.some(({ html: said }) => /What came is booked/u.test(said)),
              done.map(({ html: said }) => main(said)).join('\n'),
            );
            assert.deepEqual(await paper(invoice), [0, false]);
            assert.equal(await waiting(), 50000);
            assert.deepEqual(await stands(payment), ['Booked', null]);
            const again = await look(payment, { use: 'yes' });
            assert.match(text(again.html), /booked already/u);
          },
        );

        await t.test('200.00 of 500.00, and the rest later', async () => {
          const invoice = await w.invoice(ada, '500');
          const first = await came(20000, invoice);
          assert.equal((await w.review(invoice))?.free, 30000);
          await press(first, { use: 'yes' });
          assert.deepEqual(await paper(invoice), [30000, true]);
          assert.equal((await w.review(invoice))?.free, 30000);
          await press(await came(30000, invoice), { use: 'yes' });
          assert.deepEqual(await paper(invoice), [0, false]);
        });

        await t.test(
          'paid twice on one link, and more than is left: a person says what is used',
          async () => {
            const invoice = await w.invoice(ada, '300');
            const link = await w.open(at, invoice, 20000);
            await w.work(at.there);
            const page = at.there.pages.get((await w.link(link)).reference!)!;
            const [a, b] = [at.there.pay(page), at.there.pay(page)];
            b.at = new Date(a.at.getTime() + 1000);
            await w.wait(1, at);
            await w.work(at.there);
            const second = await paymentOf(b.id);
            assert.deepEqual(await stands(second), [
              'Paid, waits to be booked',
              'This link was paid twice',
            ]);
            await press(await paymentOf(a.id), { use: 'yes' });
            const { html } = await press(second, { use: 'yes' });
            assert.match(
              text(html),
              /100\.00 CAD of it is used on MI-\d+\. 100\.00 CAD stays open for this customer/u,
            );
            assert.deepEqual(await paper(invoice), [0, false]);
            assert.deepEqual(await stands(second), ['Booked', null]);
          },
        );

        await t.test(
          'money nobody asked for: a person names the customer, and it stays open',
          async () => {
            const south = await w.connect(new StandInService(SOUTH_MONEY));
            const loose = south.there.payWithoutPage(4500n, 'CAD');
            await w.tell(south, south.there.tell(loose));
            const payment = await paymentOf(loose.id);
            const early = await look(payment, { customer: ada });
            assert.match(
              text(early.html),
              /has not confirmed this payment yet/u,
            );
            await w.work(south.there);
            const nobody = await look(payment);
            assert.match(text(nobody.html), /Say whose payment it is/u);
            const { html } = await press(payment, { customer: ada });
            assert.match(
              text(html),
              /A payment of 45\.00 CAD from Ada Moss \(ADA-MOSS\) is booked, dated [\d-]+\. 45\.00 CAD stays open for this customer/u,
            );
            assert.deepEqual(await stands(payment), ['Booked', null]);
          },
        );

        await t.test(
          'a record answer that could not have been offered is refused',
          async () => {
            const south = await w.connect(new StandInService(SOUTH_MONEY));
            const loose = south.there.payWithoutPage(1700n, 'CAD');
            await w.tell(south, south.there.tell(loose));
            await w.work(south.there);
            const payment = await paymentOf(loose.id);
            const invoice = await w.invoice(ada, '60');
            for (const customer of [randomUUID(), invoice, COMPANY]) {
              const { html } = await look(payment, { customer });
              assert.equal(
                engineForm(html, 'review').stepDigest,
                undefined,
                main(html),
              );
            }
            // Of a paper its customer is known, and no other is taken.
            const other = await w.supplier('Bruno Falk');
            const asked = await came(6000, invoice);
            const { html } = await look(asked, { customer: other, use: 'yes' });
            assert.equal(engineForm(html, 'review').stepDigest, undefined);
          },
        );

        await t.test(
          'several at once: all that are ticked, or none of them',
          async () => {
            const [x, y, z] = [
              await w.invoice(ada, '10'),
              await w.invoice(await w.supplier('Carla Voss'), '20'),
              await w.invoice(ada, '30'),
            ];
            const payments = [
              await came(1000, x),
              await came(2000, y),
              await came(3000, z),
            ];
            const page = w.recordUrl(MOORING, x).slice(w.app.baseUrl.length);
            const { html } = await http.review(page, all.actionId, {
              company: COMPANY,
              payments: payments.join(','),
            });
            assert.match(
              text(html),
              /A payment of 20\.00 CAD from Carla Voss /u,
            );
            const yes = engineForm(html, 'review');
            assert.ok(yes.stepDigest, main(html));
            // One of them is booked by somebody else meanwhile: then none of the press is.
            await press(payments[2]!, { use: 'yes' });
            const late = await http.post(page, yes);
            assert.ok(!/What came is booked/u.test(late.html), main(late.html));
            assert.equal(await bookedAs(payments[0]!), null);
            const again = engineForm(
              (
                await http.review(page, all.actionId, {
                  company: COMPANY,
                  payments: payments.slice(0, 2).join(','),
                })
              ).html,
              'review',
            );
            const done = await http.post(page, again);
            assert.ok(/What came is booked/u.test(done.html), main(done.html));
            assert.deepEqual(await paper(x), [0, false]);
            assert.deepEqual(await paper(y), [0, false]);
          },
        );

        await t.test(
          'a payment that is made void waits again, and is booked once more',
          async () => {
            const invoice = await w.invoice(ada, '70');
            const payment = await came(7000, invoice);
            await press(payment, { use: 'yes' });
            const record = (await bookedAs(payment))!;
            const before = await waiting();
            const use = w.table(`${NS}:entity.custom_payment_use`);
            const { rows: uses } = await w.pool.query<{ id: string }>(
              `SELECT record_id AS id FROM ${use.name} WHERE ${use.column(`${NS}:relation.custom_payment_use_receipt`)}=$1 AND archived_at IS NULL`,
              [record],
            );
            const act = async (step: string, args: Json) => {
              const { rows: now } = await w.pool.query<{ revision: number }>(
                `SELECT revision::int AS revision FROM ${w.table(`${NS}:entity.${PAID}`).name} WHERE record_id=$1`,
                [record],
              );
              const done = await w.world.invoke(step, {
                recordId: record,
                expectedRevision: now[0]!.revision,
                arguments: args,
              } as never);
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            await act('custom_payment_use_archive', {
              applicationIds: uses.map(({ id }) => id),
            });
            await act(`${PAID}_action_void`, {});
            assert.equal(await waiting(), before - 7000);
            assert.equal(await bookedAs(payment), null);
            assert.equal((await w.review(invoice))?.came, 7000);
            await press(payment, { use: 'yes' });
            assert.notEqual(await bookedAs(payment), record);
            assert.equal(await waiting(), before);
          },
        );

        for (const declared of [NORTH_PAY, SOUTH_MONEY])
          await t.test(
            `${declared.transport.connectorId}: a part goes back, then the rest: the paper is open again for just that`,
            async () => {
              const there = await w.connect(new StandInService(declared));
              const invoice = await w.invoice(ada, '500');
              const link = await w.open(there, invoice, 50000);
              await w.work(there.there);
              const paid = there.there.pay(
                there.there.pages.get((await w.link(link)).reference!)!,
              );
              await w.wait(1, there);
              await w.work(there.there);
              const payment = await paymentOf(paid.id);
              const before = await waiting();
              const nothing = await http.review(
                path,
                back.actionId,
                {},
                payment,
              );
              assert.match(text(nothing.html), /Nothing of this payment went/u);
              // It goes back before it is booked: booked first, then taken back.
              const heard = async () => {
                await w.tell(
                  there,
                  there.there.tell(paid, {
                    what:
                      declared === NORTH_PAY
                        ? 'payment.refunded'
                        : 'MONEY_BACK',
                  }),
                );
                await w.work(there.there);
              };
              there.there.giveBack(paid, 20000n);
              await heard();
              assert.deepEqual(await stands(payment), [
                'Paid, waits to be booked',
                'It went back since: book it first, then take it back',
              ]);
              const early = await http.review(path, back.actionId, {}, payment);
              assert.match(text(early.html), /is not booked yet/u);
              const { html: whole } = await press(payment, { use: 'yes' });
              assert.match(text(whole), /A payment of 500\.00 CAD/u);
              assert.deepEqual(await stands(payment), [
                'Went back, waits to be taken back here',
                null,
              ]);
              const { html } = await http.review(
                path,
                back.actionId,
                {},
                payment,
              );
              assert.match(
                text(html),
                /Payment MP-\d+ is taken off MI-\d+ and made void today\. What stayed, 300\.00 CAD, is booked anew, dated [\d-]+, and used on MI-\d+: 300\.00 CAD\./u,
              );
              const yes = engineForm(html, 'review');
              const two = await Promise.all([
                http.post(path, yes),
                http.post(path, yes),
              ]);
              assert.ok(
                two.some(({ html: said }) =>
                  /is taken back in the books/u.test(said),
                ),
                two.map(({ html: said }) => main(said)).join('\n'),
              );
              assert.deepEqual(await paper(invoice), [20000, true]);
              assert.equal(await waiting(), before + 30000);
              assert.deepEqual(await stands(payment), ['Booked', null]);
              // What went back can be asked for again, and only that.
              assert.equal((await w.review(invoice))?.free, 20000);
              // Two more returns before anybody looked: each is taken back by itself.
              there.there.giveBack(paid, 10000n);
              there.there.giveBack(paid);
              await heard();
              const next = await http.review(path, back.actionId, {}, payment);
              assert.match(
                text(next.html),
                /What stayed, 200\.00 CAD.*200\.00 CAD more went back in another return/u,
              );
              await http.post(path, engineForm(next.html, 'review'));
              assert.deepEqual(await paper(invoice), [30000, true]);
              assert.deepEqual(await stands(payment), [
                'Went back, waits to be taken back here',
                null,
              ]);
              const last = engineForm(
                (await http.review(path, back.actionId, {}, payment)).html,
                'review',
              );
              const done = await http.post(path, last);
              assert.ok(
                /is taken back in the books/u.test(done.html),
                main(done.html),
              );
              // The same yes once more finds what it did.
              const again = await http.post(path, last);
              assert.ok(
                /is taken back in the books/u.test(again.html),
                main(again.html),
              );
              assert.deepEqual(await paper(invoice), [50000, true]);
              assert.equal(await waiting(), before);
              assert.deepEqual(await stands(payment), ['Went back', null]);
              assert.match(
                text((await look(payment, { use: 'yes' })).html),
                /All of this went back/u,
              );
              assert.equal((await w.review(invoice))?.free, 50000);
            },
          );

        await t.test(
          'the books of that day are closed: it stands on the first open one',
          async () => {
            const invoice = await w.invoice(ada, '80');
            const payment = await came(8000, invoice, 8000, DAYS(12));
            assert.match(
              text((await look(payment, { use: 'yes' })).html),
              new RegExp(`is booked, dated ${day(12)}, `, 'u'),
            );
            const stale = engineForm(
              (await look(payment, { use: 'yes' })).html,
              'review',
            );
            await closeThrough(day(5));
            // What was agreed to is not what stands now.
            const late = await http.post(path, stale);
            assert.ok(!/What came is booked/u.test(late.html), main(late.html));
            const { html } = await press(payment, { use: 'yes' });
            assert.match(
              text(html),
              new RegExp(
                `dated ${day(4)}, .*It was paid on ${day(12)}\\. The books are closed that day`,
                'u',
              ),
            );
            const [entry] = await w.asOwner<{ on: string }>(
              'SELECT accounting_date::text AS on FROM platform.ledger_entries WHERE record_id=$1',
              [await bookedAs(payment)],
            );
            assert.equal(entry!.on, day(4));
            await closeThrough(null);
          },
        );

        await t.test(
          'another payment of the books is never taken for it, and nobody without the right books',
          async () => {
            const invoice = await w.invoice(ada, '90');
            const payment = await came(9000, invoice);
            const entity = `${NS}:entity.${PAID}`;
            const other = (
              await w.asOwner<{ record: string }>(
                'SELECT booked_record AS record FROM platform.pay_payments WHERE booked_record IS NOT NULL LIMIT 1',
              )
            )[0]!.record;
            for (const [record, code] of [
              [other, 'pay.bookedOtherwise'],
              [randomUUID(), 'pay.bookedOtherwise'],
            ] as const)
              await assert.rejects(
                w.asPerson('SELECT platform.pay_book_done($1,$2,$3,$4,$5)', [
                  COMPANY,
                  payment,
                  entity,
                  record,
                  ada,
                ]),
                (error) => {
                  assert.match(refusal(error), new RegExp(code, 'u'));
                  return true;
                },
              );
            // Behind that, each thing the service said is compared with the books.
            const [stood] = await w.asOwner<{
              amount: string;
              on: string;
            }>(
              `SELECT (y.amount - y.gone)::text AS amount, x.accounting_date::text AS on FROM platform.pay_payments y JOIN platform.ledger_entries x
                 ON x.record_id = y.booked_record AND x.reason_code = 'openItem.issue' WHERE y.booked_record = $1`,
              [other],
            );
            const compared = (amount: number, on: string, whose: string) =>
              w
                .asOwner(
                  "SELECT north_star_internal.pay_booked_right($1,$2,$3,$4,'CAD',$5::date,ARRAY[$6]::uuid[],'{}')",
                  [COMPANY, entity, other, amount, on, whose],
                )
                .then(() => 'right', refusal);
            const amount = Number(stood!.amount);
            const whose = (
              await w.asOwner<{ id: string }>(
                `SELECT party_id AS id FROM platform.pay_links k JOIN platform.pay_payments y USING (link_id) WHERE y.booked_record = $1`,
                [other],
              )
            )[0]?.id;
            for (const [cents, on, who, why] of [
              [amount + 1, stood!.on, whose ?? ada, 'payment'],
              [amount, day(300), whose ?? ada, 'payment'],
              [amount, stood!.on, randomUUID(), 'payment'],
              // All of it is right, and it was not made in this press.
              [amount, stood!.on, whose ?? ada, 'press'],
            ] as const)
              assert.equal(
                await compared(cents, on, who),
                `pay.bookedOtherwise: ${why}`,
              );
            const buyer = engineHttp(w.app.baseUrl, {
              cookie: 'northstar-demo-actor=buyer',
            });
            const refused = await buyer.review(
              path,
              one.actionId,
              { use: 'yes' },
              payment,
            );
            assert.equal(
              engineForm(refused.html, 'review').stepDigest,
              undefined,
            );
            assert.equal(await bookedAs(payment), null);
          },
        );
      },
      () => [...lists, one, back, all] as unknown as Json[],
    );
  },
);
