// postgres-suite: postgres-331 (estimate 135 s)
/**
 * TICK-ACT-1 on PostgreSQL ("Pay several bills" of BOOKS-MONTH-1, made again from
 * the block "Action on ticked rows"; the page of its own is gone): three bills of two suppliers, 100.00 and
 * 50.00 of one and 25.00 of the other, paid with one yes: 150.00 and 25.00, one
 * payment and one entry each, all of them or none. Never twice, never a bill that
 * was paid meanwhile, never into a closed month.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  BILL_TYPE,
  firstOf,
  NS,
  PAYMENT_TYPE,
  supplierTypes,
  ticksToPay,
  today,
  withMonthlyBooks,
  type Page,
} from '../helpers/monthly-books-world.js';

test(
  'TICK-ACT-1: several ticked bills are paid with one yes, whole or not at all, and once',
  { timeout: 900_000 },
  async (t) => {
    await withMonthlyBooks(
      'payment-run',
      [supplierTypes(), ticksToPay()],
      async (w) => {
        const page = w.listUrl('custom_office_bill');
        const a = await w.supplier('Supplier A');
        const b = await w.supplier('Supplier B');
        const bank = w.accounts.get(`${COMPANY} 1010`)!;
        const day = firstOf(-1);
        const a1 = await w.bill(a, 'A one', '100', day);
        const a2 = await w.bill(a, 'A two', '50', day);
        const b1 = await w.bill(b, 'B one', '25', day);
        const tick = (open: Page, ...bills: string[]) =>
          Object.fromEntries(
            bills.map((id) => [
              `tick_${id}`,
              new RegExp(
                `name="tick_${id}" type="checkbox" value="([^"]+)"`,
                'u',
                // Further down than the first page of the list: issued, no more.
              ).exec(open.html)?.[1] ?? '2',
            ]),
          );
        const pay = { tickButton: 'Pay the ticked bills' };
        /** From the list to the review, with the bank account picked. */
        const review = async (...bills: string[]) => {
          const open = await w.visit(page);
          return w.visit(page, {
            ...tick(open, ...bills),
            ...pay,
            ask_date: today(),
            ask_account: bank,
            tickStep: 'review',
          });
        };
        const confirm = (read: Page) =>
          w.visit(page, { ...read.fields, tickStep: 'press' });
        const payments = async () =>
          (await w.documents(PAYMENT_TYPE)).map((p) => [
            p.total,
            p.balance,
            p.state,
          ]);
        const bills = async () =>
          Object.fromEntries(
            (await w.documents(BILL_TYPE)).map((p) => [
              p.name,
              `${p.balance!} ${p.state}`,
            ]),
          );
        const owed = {
          'A one': '100 open',
          'A two': '50 open',
          'B one': '25 open',
        };

        await t.test(
          'the list has the button and a box for each bill, and asks the day and which account pays',
          async () => {
            const open = await w.visit(page);
            assert.equal(open.status, 200, open.text.slice(0, 500));
            assert.match(open.text, /Pay the ticked bills/u);
            const day = await w.visit(page, {
              ...pay,
              ...tick(open, a1, a2, b1),
            });
            assert.match(day.text, /Nothing is done yet/u);
            assert.equal(day.fields.ask_date, today());
            const asked = await w.visit(page, {
              ...day.fields,
              tickStep: 'review',
            });
            assert.match(asked.text, /more than one cash account/u);
            assert.match(asked.text, /1000 Till.*1010 Bank/u);
            const none = await w.visit(page, {
              ...pay,
              ask_date: today(),
              tickStep: 'review',
            });
            assert.match(none.text, /Tick the rows first/u);
            const ahead = await w.visit(page, {
              ...pay,
              ...tick(open, a1),
              ask_date: new Date(Date.now() + 2 * 86_400_000)
                .toISOString()
                .slice(0, 10),
              ask_account: bank,
              tickStep: 'review',
            });
            assert.equal(ahead.status, 422);
            assert.match(ahead.text, /The date is after today/u);
            assert.deepEqual(await payments(), []);
          },
        );

        await t.test(
          'one review with a total for each supplier; reading it changes nothing',
          async () => {
            const read = await review(a1, a2, b1);
            assert.equal(read.status, 200, read.text.slice(0, 900));
            assert.match(read.text, /3 rows, CAD 175\.00/u);
            assert.match(read.text, /Supplier A: CAD 150\.00/u);
            assert.match(read.text, /Supplier B: CAD 25\.00/u);
            for (const [who, bill, amount] of [
              ['Supplier A', 'A one', '100'],
              ['Supplier A', 'A two', '50'],
              ['Supplier B', 'B one', '25'],
            ])
              assert.match(
                read.text,
                new RegExp(`${who!} ${bill!} CAD ${amount!}\\.00`, 'u'),
              );
            assert.match(read.text, /All of it is done, or none/u);
            assert.deepEqual(await payments(), [], 'reading the review paid');
            assert.deepEqual(await bills(), owed);
            assert.equal(await w.entries(), 3);
          },
        );

        await t.test(
          'one refused payment: none is made, and it is named',
          async () => {
            const read = await review(a1, a2, b1);
            // The second payment's application is stopped by the database.
            await w.pool
              .query(`CREATE FUNCTION public.stop_b() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
            IF NEW.record_id = '${b1}' THEN RAISE EXCEPTION 'stopped for the test'; END IF; RETURN NEW; END $$`);
            const table = w.table(BILL_TYPE).name;
            await w.pool.query(
              `CREATE TRIGGER stop_b BEFORE UPDATE ON ${table} FOR EACH ROW EXECUTE FUNCTION public.stop_b()`,
            );
            const refused = await confirm(read);
            await w.pool.query(`DROP TRIGGER stop_b ON ${table}`);
            assert.equal(refused.status, 422, refused.text.slice(0, 600));
            assert.match(
              refused.text,
              /Nothing was done Supplier [AB] : It cannot be done now/u,
            );
            assert.deepEqual(await payments(), []);
            assert.deepEqual(await bills(), owed);
            assert.equal(await w.entries(), 3, 'a part of the run was posted');
          },
        );

        await t.test('a closed month pays nothing, in words', async () => {
          const read = await review(a1, b1);
          await w.closeThrough(today());
          const refused = await confirm(read);
          assert.equal(refused.status, 422);
          assert.match(refused.text, /The books are closed through/u);
          await w.closeThrough(null);
          assert.deepEqual(await payments(), []);
        });

        await t.test(
          'a bill paid meanwhile is left out in words, and the rest needs a new yes',
          async () => {
            const [mine, theirs] = [await review(a1, a2, b1), await review(a2)];
            assert.match(
              (await confirm(theirs)).text,
              /Done: 1 row, CAD 50\.00/u,
            );
            const again = await confirm(mine);
            assert.equal(again.status, 422);
            assert.match(
              again.text,
              /Nothing was done yet A two : it changed, was done or was taken off/u,
              'a bill paid meanwhile was not named',
            );
            assert.match(again.text, /2 rows, CAD 125\.00/u);
            assert.deepEqual(await payments(), [['50', '0', 'settled']]);
            const paid = await confirm(again);
            assert.match(paid.text, /Done: 2 rows, CAD 125\.00/u);
            assert.deepEqual(await payments(), [
              ['100', '0', 'settled'],
              ['25', '0', 'settled'],
              ['50', '0', 'settled'],
            ]);
            assert.deepEqual(await bills(), {
              'A one': '0 settled',
              'A two': '0 settled',
              'B one': '0 settled',
            });
            assert.deepEqual(await w.books(), {
              '1010': '-17500',
              '2000': '0',
              '6000': '17500',
            });
            assert.equal(await w.entries(), 6);
            // The same form once more, and the page of an hour ago.
            assert.match(
              (await confirm(again)).text,
              /This form was sent before/u,
            );
            assert.match(
              (await confirm(mine)).text,
              /it changed, was done or was taken off/u,
            );
            assert.equal(await w.entries(), 6, 'a bill was paid twice');
          },
        );

        await t.test(
          'two people pay the same bills at one moment: one payment stands for each supplier',
          async () => {
            const [c, d] = [
              await w.bill(a, 'C', '10.1'),
              await w.bill(b, 'D', '20.25'),
            ];
            const [one, two] = [await review(c, d), await review(d, c)];
            const both = await Promise.all([
              confirm(one),
              confirm(two),
              confirm(two),
            ]);
            const said = both.map((p) => p.text).join(' | ');
            const books = await w.books();
            assert.equal(books['1010'], String(-17500 - 1010 - 2025), said);
            assert.equal(books['2000'], '0');
            assert.equal((await payments()).length, 5, said);
            assert.match(said, /Done: 2 rows, CAD 30\.35/u);
          },
        );

        await t.test(
          'a bill partly paid is paid for the rest; one that changed is not paid at the old figure',
          async () => {
            const e = await w.bill(a, 'E', '80');
            const read = await review(e);
            // 30.00 of it is paid on the payment's own form meanwhile.
            const payment = crypto.randomUUID();
            const own = (local: string) =>
              `${NS}:field.custom_office_payment_${local}`;
            const made = await w.world.invoke('custom_office_payment_create', {
              recordId: payment,
              legalEntityId: COMPANY,
              values: {
                [own('name')]: 'By hand',
                [own('currency')]: 'CAD',
                [own('document_date')]: today(),
                [own('amount')]: '30',
              },
              relations: {
                [`${NS}:relation.custom_office_payment_supplier`]: a,
              },
            } as never);
            assert.equal(made.outcome, 'succeeded');
            await w.issue('custom_office_payment', payment, bank);
            const used = await w.world.invoke(
              'custom_office_allocation_create',
              {
                recordId: payment,
                expectedRevision: 2,
                arguments: {
                  lines: [
                    {
                      applicationId: crypto.randomUUID(),
                      target: e,
                      amount: '30',
                    },
                  ],
                },
              },
            );
            assert.equal(used.outcome, 'succeeded', JSON.stringify(used));
            const old = await confirm(read);
            assert.match(
              old.text,
              /E : it changed, was done or was taken off since you read it/u,
              'a bill that changed meanwhile was not named',
            );
            const rest = await confirm(await review(e));
            assert.match(rest.text, /Done: 1 row, CAD 50\.00/u);
            assert.equal((await bills()).E, '0 settled');
          },
        );

        await t.test(
          'figures that are not the ones that were read are not paid',
          async () => {
            const f = await w.bill(b, 'F', '5');
            const read = await review(f);
            const swapped = await w.visit(page, {
              ...read.fields,
              ask_account: w.accounts.get(`${COMPANY} 1000`)!,
              tickStep: 'press',
            });
            assert.equal(
              swapped.status,
              422,
              'paid from another account than the one that was read',
            );
            assert.match(swapped.text, /changed since you read it/u);
            assert.equal((await bills()).F, '5 open');
          },
        );

        await t.test(
          'a bill of another company sent with a run is refused, and stays open',
          async () => {
            const other = crypto.randomUUID();
            const company = await w.world.invoke('legal_entity_create', {
              recordId: other,
              relations: {},
              values: {
                [`${NS}:field.legal_entity_code`]: 'SECOND',
                [`${NS}:field.legal_entity_name`]: 'Second company',
                [`${NS}:field.legal_entity_is_default`]: false,
                [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
              },
            });
            assert.equal(company.outcome, 'succeeded');
            await w.openBooks(other);
            const theirs = await w.bill(b, 'Theirs', '40', today(), other);
            const own = await w.bill(b, 'G', '7');
            const before = (await payments()).length;
            const crossed = await w.visit(page, {
              ...pay,
              [`tick_${theirs}`]: '2',
              ask_date: today(),
              ask_account: bank,
              tickStep: 'review',
            });
            assert.equal(
              crossed.status,
              422,
              'a bill of another company was read into a run',
            );
            assert.match(
              crossed.text,
              /None of the rows you ticked can be opened now/u,
              'a bill of another company was read into a run',
            );
            assert.doesNotMatch(crossed.text, /Theirs/u);
            // Slipped into the yes to a bill of this company.
            const slipped = await w.visit(page, {
              ...(await review(own)).fields,
              [`tick_${theirs}`]: '2',
              tickStep: 'press',
            });
            assert.equal(slipped.status, 422);
            assert.match(
              slipped.text,
              /Nothing was done yet/u,
              'the review did not leave the bill of this company open',
            );
            assert.equal((await payments()).length, before);
            assert.equal((await bills()).Theirs, '40 open');
            assert.equal((await bills()).G, '7 open');
          },
        );

        await t.test(
          'a plan takes a supplier payment and nothing that looks like one',
          async () => {
            const [paid] = await w.documents(PAYMENT_TYPE);
            const line = (role: string, side: 'D' | 'C') => ({
              roleId: `northstar.ledger:role.${role}`,
              side,
            });
            const planned = async (lines: unknown[], series = true) => {
              const client = await w.pool.connect();
              try {
                await client.query('BEGIN');
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                  [w.tenantId, w.environmentId],
                );
                await client.query(
                  `INSERT INTO north_star_internal.ledger_entry_plans (tenant_id, environment_id, company_id, items, sequences)
                   SELECT $1, $2, $3, '{}', array_agg(DISTINCT CASE WHEN $5 THEN n.sequence_id ELSE 'another' END)
                     FROM platform.open_item_issued_numbers n WHERE n.record_id = $4`,
                  [w.tenantId, w.environmentId, COMPANY, paid!.id, series],
                );
                const { rows } = await client.query<{ yes: boolean }>(
                  `SELECT north_star_internal.ledger_entry_planned($1,'posting',$2::jsonb,$3::jsonb,NULL) AS yes`,
                  [
                    COMPANY,
                    JSON.stringify(lines),
                    JSON.stringify({
                      reasonCode: 'openItem.issue',
                      recordId: paid!.id,
                    }),
                  ],
                );
                return rows[0]!.yes;
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            };
            const payment = [line('payable', 'D'), line('cash', 'C')];
            assert.equal(await planned(payment), true);
            for (const [name, lines, series] of [
              ['another number series', payment, false],
              [
                'a supplier credit',
                [line('payable', 'D'), line('expense', 'C')],
                true,
              ],
              [
                'a supplier bill',
                [line('expense', 'D'), line('payable', 'C')],
                true,
              ],
              [
                'money back from a supplier',
                [line('cash', 'D'), line('payable', 'C')],
                true,
              ],
              [
                'a third line',
                [...payment, line('inventory_asset', 'D')],
                true,
              ],
            ] as const)
              assert.equal(
                await planned([...lines], series),
                false,
                `the plan took ${name}`,
              );
          },
        );

        await t.test(
          'a full run, 10 payments of 50 bills, is read and paid within its 15 seconds; an 11th supplier is one too many',
          async (full) => {
            const ids: string[] = [];
            for (let s = 0; s < 10; s += 1) {
              const supplier = await w.supplier(`Full ${String(s)}`);
              for (let n = 0; n < 5; n += 1)
                ids.push(
                  await w.bill(
                    supplier,
                    `Full ${String(s)} ${String(n)}`,
                    '10',
                  ),
                );
            }
            const eleventh = await w.bill(
              await w.supplier('Full eleventh'),
              'Eleventh',
              '10',
            );
            const more = await review(...ids.slice(1), eleventh);
            assert.match(more.text, /The ticked rows make 11 documents/u);
            const open = await w.visit(page);
            const timed = async (press: () => Promise<Page>) => {
              const began = performance.now();
              return [await press(), performance.now() - began] as const;
            };
            const [read, reading] = await timed(() =>
              w.visit(page, {
                ...tick(open, ...ids),
                ...pay,
                ask_date: today(),
                ask_account: bank,
                tickStep: 'review',
              }),
            );
            assert.match(read.text, /50 rows, CAD 500\.00/u);
            const [paid, paying] = await timed(() => confirm(read));
            assert.match(paid.text, /Done: 50 rows, CAD 500\.00/u);
            full.diagnostic(
              `read in ${reading.toFixed(0)} ms, paid in ${paying.toFixed(0)} ms`,
            );
            assert.ok(Math.max(reading, paying) < 15_000);
          },
        );

        await t.test('without the right to issue a payment', async () => {
          await w.pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at = transaction_timestamp()
              WHERE tenant_id = $1 AND permission_id LIKE '%custom_office_payment_action_issue' AND revoked_at IS NULL`,
            [w.tenantId],
          );
          await w.pool.query(
            'UPDATE platform.current_policy_epochs SET policy_version = policy_version + 1 WHERE tenant_id = $1',
            [w.tenantId],
          );
          const open = await w.visit(page);
          // No button for this person, so no box either.
          assert.doesNotMatch(open.text, /Pay the ticked bills/u);
          assert.doesNotMatch(open.html, /name="tick_/u);
          const [f] = (await w.documents(BILL_TYPE)).filter(
            (x) => x.name === 'F',
          );
          const denied = await w.visit(page, {
            ...pay,
            [`tick_${f!.id}`]: '2',
            ask_date: today(),
            ask_account: bank,
            tickStep: 'review',
          });
          assert.equal(denied.status, 403);
        });
      },
    );
  },
);
