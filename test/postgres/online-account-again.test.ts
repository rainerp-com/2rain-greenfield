// postgres-suite: postgres-364 (estimate 104 s)
/**
 * PAY-ONLINE-1: an account at a payment service that is connected a second time. What came and
 * was paid out is known by the account, not by the connection: in the same company nothing comes
 * twice and money left behind leaves with its later payout; another company is told nothing of
 * the time before. Invented names and figures.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PAY,
  PAYOUT,
} from '../../packages/canonical-model/src/online-payment-types.js';
import { COMPANY } from '../agent/agent-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import { type Json, NS } from '../helpers/monthly-books-world.js';
import { type Connected, refusal } from '../helpers/online-payment-world.js';
import { withPayouts } from '../helpers/online-payout-world.js';
import {
  NORTH_PAY,
  SOUTH_MONEY,
  StandInService,
} from '../helpers/payment-stand-ins.js';
import { MOORING } from '../helpers/write-off-designs.js';

const HOUR = 3_600_000;

test(
  'an account that is connected again brings nothing a second time, and nothing to another company',
  { timeout: 600_000 },
  async (t) => {
    await withPayouts('online-account-again', async (p, w) => {
      const { acts, bank, paths, look, press, payment, waiting, paid } = p;
      const { payout, row, way, line, entryOf, listed, hear } = p;
      const { company } = await ledgerFileWorld(w);
      /** Everything that is kept of one account, in whichever company. */
      const kept = (at: Connected) =>
        w.asOwner<Json>(
          `SELECT 'payment' AS what, y.payment_id AS id, y.company_id AS company, y.state, y.reference FROM platform.pay_payments y WHERE y.at_service = $1
           UNION ALL SELECT 'payout', o.payout_id, o.company_id, o.state, o.reference FROM platform.pay_payouts o WHERE o.at_service = $1
           UNION ALL SELECT 'part ' || r.kind, r.payout_id, r.company_id, r.gross::text, r.reference FROM platform.pay_payout_parts r WHERE r.at_service = $1 ORDER BY 1, 2, 5`,
          [
            `${at.there.service.transport.connectorId} ${at.there.account.toLowerCase()}`,
          ],
        );
      const statusOf = async (at: Connected) =>
        (
          await w.asOwner<{ status: string }>(
            'SELECT status FROM platform.connections WHERE connection_id=$1',
            [at.id],
          )
        )[0]!.status;

      for (const declared of [NORTH_PAY, SOUTH_MONEY])
        await t.test(
          `${declared.transport.connectorId}: paid, booked, brought and ended; connected again nothing is new`,
          async () => {
            const first = await w.connect(new StandInService(declared));
            const before = await waiting();
            const three = [
              await paid(first, 50000, 1480),
              await paid(first, 20000, 610),
              await paid(first, 80000, 2320),
            ];
            const id = await payout(first, first.there.payOut(three));
            await press(paths.payouts, acts.bring, id, { account: bank });
            await press(paths.lines, acts.match, await line(145590), {
              entries: await entryOf(id),
            });
            assert.equal(await waiting(), before);
            assert.equal(await w.end(first), 'ended');
            const stood = await kept(first);
            const rows = [
              (await listed('payments')).length,
              (await listed('payouts')).length,
            ];
            // Typed in capitals, as somebody may; the service says it as before.
            const again = await w.connect(first.there, {
              account: first.there.account.toUpperCase(),
            });
            // Two rounds at once, and one on another day.
            await Promise.all([w.work(again.there), w.work(again.there)]);
            await hear(again);
            assert.deepEqual(await kept(first), stood);
            assert.deepEqual(
              [
                (await listed('payments')).length,
                (await listed('payouts')).length,
              ],
              rows,
            );
            assert.deepEqual(await row(id), ['Brought to the bank', null]);
            for (const one of three)
              assert.match(
                (
                  await look(paths.payments, acts.book, await payment(one), {
                    use: 'yes',
                  })
                ).says,
                /booked already/u,
              );
            assert.match(
              (await look(paths.payouts, acts.bring, id, { account: bank }))
                .says,
              /brought to the bank already/u,
            );
            // A message about one of them, sent to the new address, is about that one.
            await w.tell(again, again.there.tell(three[0]!));
            await w.work(again.there);
            assert.deepEqual(await kept(first), stood);
            // And it takes money as any other: known once, by the new connection.
            const fresh = await paid(again, 3000, 0);
            const last = await payout(again, again.there.payOut([fresh]));
            await press(paths.payouts, acts.bring, last, { account: bank });
            assert.equal(await waiting(), before);
            assert.equal(await w.end(again), 'ended');
          },
        );

      await t.test(
        'ended knowingly with 500.00 booked: connected again its payout comes, once, and 0.00 is left',
        async () => {
          const first = await w.connect();
          const before = await waiting();
          const one = await paid(first, 50000, 1480);
          const back = first.there.giveBack(one, 20000n);
          // A page that nobody paid is left open there too.
          const open = await w.invoice(p.ada, '80');
          const link = await w.open(first, open, 8000);
          await w.work(first.there);
          const page = (await w.link(link)).reference!;
          first.there.away = true;
          assert.equal(await w.end(first, true), 'ended');
          first.there.away = false;
          assert.equal((await waiting()) - before, 50000);
          assert.equal((await w.link(link)).state, 'open');
          // A draft of the same account took nothing: it goes, by either way, and touches no page.
          const draft = async () =>
            (
              await w.asPerson<{ id: string }>(
                'SELECT platform.pay_connection_add($1,$2,1,$3,$4) AS id',
                [
                  COMPANY,
                  first.there.service.transport.connectorId,
                  first.there.account,
                  ['CAD'],
                ],
              )
            )[0]!.id;
          const ordinary = { ...first, id: await draft() };
          await w.asPerson(
            "SELECT platform.connection_set_status($1,$2,'revoked',1)",
            [COMPANY, ordinary.id],
          );
          assert.equal(await statusOf(ordinary), 'revoked');
          const ended = { ...first, id: await draft() };
          assert.equal(await w.end(ended), 'ended');
          assert.equal(await statusOf(ended), 'revoked');
          assert.deepEqual(
            [(await w.link(link)).state, (await waiting()) - before],
            ['open', 50000],
          );
          // Its payout went out while no connection stood; three weeks later it is asked for.
          const made = first.there.payOut([one], [back]);
          const again = await w.connect(first.there, {
            account: first.there.account,
          });
          const client = await w.pool.connect();
          try {
            await client.query("SET session_replication_role = 'replica'");
            for (const sql of [
              `UPDATE platform.connections SET created_at = created_at - interval '21 days' WHERE connection_id = '${first.id}'`,
              `UPDATE platform.pay_knocks SET payouts_from = payouts_from - interval '21 days' WHERE connection_id = '${first.id}'`,
            ])
              await client.query(sql);
          } finally {
            await client.query("SET session_replication_role = 'origin'");
            client.release();
          }
          made.at = new Date(Date.now() - 20 * 24 * HOUR);
          await Promise.all([w.work(again.there), w.work(again.there)]);
          await hear(again);
          const id = await p.idOf('pay_payouts', 'payout_id', made.id);
          // The page that was left is closed by the new connection.
          assert.deepEqual(
            [(await w.link(link)).state, again.there.pages.get(page)!.state],
            ['closed', 'closed'],
          );
          assert.equal((await w.review(open))?.free, 8000);
          await press(paths.payments, acts.back, await payment(one));
          await press(paths.payouts, acts.bring, id, { account: bank });
          assert.equal(await waiting(), before);
          assert.equal(
            (await kept(first)).filter(({ what }) => what !== 'part payment')
              .length,
            3,
          );
          assert.equal(await w.end(again), 'ended');
        },
      );

      for (const declared of [NORTH_PAY, SOUTH_MONEY])
        await t.test(
          `${declared.transport.connectorId}: another company connects it: it is told nothing of before, and books nothing of it`,
          async () => {
            const other = await company(
              `SHED-${declared.transport.connectorId}`,
              'Boat Shed Ltd',
            );
            const first = await w.connect(new StandInService(declared));
            const before = await waiting();
            const brought = await paid(first, 50000, 1480);
            const done = await payout(first, first.there.payOut([brought]));
            await press(paths.payouts, acts.bring, done, { account: bank });
            // Booked and never paid out while it stood here.
            const left = await paid(first, 20000, 0);
            // A page left open, and money that nobody booked: beside a paper of the first alone.
            const [asked, unbooked] = [
              await w.invoice(p.ada, '80'),
              await paid(first, 4000, 0, false),
            ];
            await w.open(first, asked, 8000);
            await w.work(first.there);
            const beside = async (of: string) =>
              (
                await w.asOwner<{
                  record: string;
                  page: string | null;
                  came: string | null;
                }>(
                  'SELECT record, page, came::text FROM north_star_internal.pay_source_papers($1,$2)',
                  [of, `${NS}:entity.${MOORING}`],
                )
              ).filter(({ record }) =>
                [asked, unbooked.invoice].some((one) => one === record),
              );
            const mine = await beside(COMPANY);
            assert.equal(mine.length, 2);
            assert.ok(mine.find(({ record }) => record === asked)!.page);
            assert.equal(
              mine.find(({ record }) => record === unbooked.invoice)!.came,
              '40.00',
            );
            assert.deepEqual(await beside(other), []);
            first.there.away = true;
            assert.equal(await w.end(first, true), 'ended');
            first.there.away = false;
            // The service has one more that nobody here ever heard of.
            const strange = Object.assign(
              first.there.payWithoutPage(12300n, 'CAD'),
              { at: new Date(Date.now() - 2 * HOUR) },
            );
            const old = first.there.payOut([
              Object.assign(first.there.payWithoutPage(4400n, 'CAD'), {
                at: new Date(Date.now() - 3 * HOUR),
              }),
            ]);
            old.at = new Date(Date.now() - 2 * HOUR);
            const stood = await kept(first);

            const second = await w.connect(first.there, {
              company: other,
              account: first.there.account,
            });
            await Promise.all([w.work(second.there), w.work(second.there)]);
            for (const one of [brought, left, strange])
              await w.tell(second, second.there.tell(one));
            await w.wait(1, second);
            await w.work(second.there);
            assert.deepEqual(await listed('payments', other), []);
            assert.deepEqual(await listed('payouts', other), []);
            // Beside its papers and at the end of its connection it reads nothing of the first either.
            assert.deepEqual(await beside(other), []);
            const [review] = await w.asPerson<{ told: Json }>(
              'SELECT platform.pay_connection_end_review($1,$2) AS told',
              [other, second.id],
            );
            assert.deepEqual(
              [review!.told.pages, review!.told.stays, review!.told.payments],
              [[], [], []],
            );
            await assert.rejects(
              w.asPerson('SELECT platform.pay_connection_end_review($1,$2)', [
                other,
                first.id,
              ]),
              /pay\.unavailable/u,
            );
            // What stood here is as it was, to the letter.
            assert.deepEqual(
              (await kept(first)).filter(({ company }) => company === COMPANY),
              stood,
            );

            // Two payouts hold one of its own beside one from before, that the first company knows,
            // or that nobody here ever heard of: they say that, and no more.
            const own = [7000n, 9000n].map((amount) =>
              Object.assign(second.there.payWithoutPage(amount, 'CAD'), {
                at: new Date(Date.now() + 2_000),
              }),
            );
            const mixed = [left, strange].map((one, n) =>
              Object.assign(second.there.payOut([one, own[n]!]), {
                at: new Date(Date.now() + 3_000),
              }),
            );
            await w.wait(1, second);
            await Promise.all([w.work(second.there), w.work(second.there)]);
            const held = await listed('payouts', other);
            const why =
              'It holds money from before this company connected the account, so it is not brought here';
            assert.deepEqual(
              held
                .map(({ text }) =>
                  [
                    PAYOUT.reference,
                    PAYOUT.why,
                    PAYOUT.payments,
                    PAYOUT.returned,
                    PAYOUT.fees,
                    PAYOUT.charges,
                    PAYOUT.many,
                  ].map((one) => text[one] ?? null),
                )
                .sort(),
              mixed
                .map(({ id }) => [id, why, null, null, null, null, null])
                .sort(),
            );
            assert.deepEqual(held.map(({ text }) => text[PAYOUT.way]).sort(), [
              ...mixed.map(
                () =>
                  'First book the payments in it, and take back what went back, under the payments online. Then this row says the journal entry.',
              ),
            ]);
            const only = held.find(
              ({ text }) => text[PAYOUT.reference] === mixed[0]!.id,
            );
            // Of the payments it sees its own and no other.
            assert.deepEqual(
              (await listed('payments', other))
                .map(({ text }) => [text[PAY.amount], text[PAY.stands]])
                .sort(),
              [
                ['70.00 CAD', 'Paid, waits to be booked'],
                ['90.00 CAD', 'Paid, waits to be booked'],
              ],
            );
            const [stands] = await w.asPerson<{ told: Json | null }>(
              'SELECT platform.pay_payout_review($1,$2,$3) AS told',
              [other, w.releaseId, only!.rowId],
            );
            assert.equal(stands!.told!.refused, 'pay.payoutBefore');
            const told = JSON.stringify([stands, held]);
            for (const one of [left, strange, brought])
              assert.ok(!told.includes(one.id), told);

            // Its own payments booked, each row says the figures; what is of before is not waited for.
            const theirPath = paths.payments.replace(COMPANY, other);
            for (const one of own)
              await press(theirPath, acts.book, await payment(one), {
                customer: p.ada,
              });
            assert.deepEqual(
              (await listed('payouts', other))
                .map(({ text }) => text[PAYOUT.way])
                .sort(),
              [
                ['213.00', '90.00'],
                ['270.00', '70.00'],
              ].map(
                ([arrived, booked]) =>
                  `Book what arrived, ${arrived!} CAD, with a journal entry, if that was not done already, and match it with the line of the bank. Payments booked in this company are in it with ${booked!} CAD: take that off the money that waits for the bank in the same entry.`,
              ),
            );

            // One of its own that is not booked beside one the service was not asked about yet: until
            // that is known nothing of the sums is told, on the row and on the form.
            const early = Object.assign(
              second.there.payWithoutPage(3100n, 'CAD'),
              { at: new Date(Date.now() - 2 * HOUR) },
            );
            const mineToo = Object.assign(
              second.there.payWithoutPage(6000n, 'CAD'),
              { at: new Date(Date.now() + 2_000) },
            );
            await w.tell(second, second.there.tell(mineToo));
            await w.work(second.there);
            const third = Object.assign(second.there.payOut([early, mineToo]), {
              at: new Date(Date.now() + 3_000),
            });
            await w.wait(1, second);
            for (let round = 0; ; round += 1) {
              assert.ok(round < 20);
              // Read once more, the two of before say the same; this one is read for the first time.
              await w.once(second.there);
              const [now] = await w.asOwner<{ state: string }>(
                'SELECT state FROM platform.pay_payouts WHERE reference=$1',
                [third.id],
              );
              if (now?.state === 'sent') break;
            }
            const thirdId = await p.idOf('pay_payouts', 'payout_id', third.id);
            const [form] = await w.asPerson<{ told: Json }>(
              'SELECT platform.pay_payout_review($1,$2,$3) AS told',
              [other, w.releaseId, thirdId],
            );
            assert.deepEqual(
              [form!.told.refused, Object.keys(form!.told).sort()],
              ['pay.payoutDiffers', ['accounts', 'reference', 'refused']],
            );
            const seen = (await listed('payouts', other)).find(
              ({ rowId }) => rowId === thirdId,
            )!.text;
            assert.deepEqual(
              [PAYOUT.why, PAYOUT.payments, PAYOUT.many, PAYOUT.way].map(
                (one) => seen[one] ?? null,
              ),
              [
                'The service has not confirmed a payment in it yet',
                null,
                null,
                null,
              ],
            );
            await w.work(second.there);
            mixed.push(third);

            // Nor does it reach what is of the first company, by whatever ID.
            const theirs = await payment(left);
            const entity = `${NS}:entity.${MOORING}`;
            for (const [sql, values] of [
              ['SELECT platform.pay_book_review($1,$2) AS told', [theirs]],
              ['SELECT platform.pay_return_review($1,$2) AS told', [theirs]],
              [
                'SELECT platform.pay_payout_review($1,$3,$2) AS told',
                [done, w.releaseId],
              ],
            ] as const) {
              const [answer] = await w.asPerson<{ told: unknown }>(sql, [
                other,
                ...values,
              ]);
              assert.equal(answer!.told, null, sql);
            }
            for (const [sql, values] of [
              [
                'SELECT * FROM platform.pay_book_hold($1,ARRAY[$2]::uuid[],false)',
                [theirs],
              ],
              [
                'SELECT platform.pay_book_done($1,$2,$3,gen_random_uuid(),gen_random_uuid())',
                [theirs, entity],
              ],
              [
                'SELECT platform.pay_return_done($1,$2,1,$3,NULL)',
                [theirs, entity],
              ],
              ["SELECT platform.pay_return_plan($1,$2,'x')", [theirs]],
            ] as const)
              await assert.rejects(
                w.asPerson(sql, [other, ...values]),
                (error) => {
                  assert.match(
                    refusal(error),
                    /pay\.(unavailable|bookedOtherwise)/u,
                  );
                  return true;
                },
                sql,
              );
            const fitting = await w.asPerson(
              'SELECT * FROM platform.pay_book_fitting($1)',
              [other],
            );
            assert.deepEqual(fitting, []);
            assert.equal((await waiting()) - before, 20000);

            // The other way round: it comes back to the first, whose own money it still knows.
            assert.equal(await w.end(second, true), 'ended');
            // Let the service never have sent those: else this money would go out twice.
            for (const { id } of mixed) first.there.payouts.delete(id);
            const again = await w.connect(first.there, {
              account: first.there.account,
            });
            const last = again.there.payOut([left]);
            last.at = new Date(Date.now() + 4_000);
            await w.work(again.there);
            const id = await p.idOf('pay_payouts', 'payout_id', last.id);
            assert.deepEqual(await row(id), [
              'Paid out, waits to be brought to the bank',
              null,
            ]);
            assert.equal(await way(id), null);
            await press(paths.payouts, acts.bring, id, { account: bank });
            assert.equal(await waiting(), before);
          },
        );

      await t.test(
        'the account goes to another company and comes back while a payout is on its way: with money of the other in it no sum is told; a return of a payment it confirmed is heard',
        async () => {
          const other = await company('QUAY', 'Boat Quay Ltd');
          const first = await w.connect(new StandInService(SOUTH_MONEY));
          const left = await paid(first, 20000, 0);
          // Typed in at the service, on a page this company never had.
          const strange = Object.assign(
            first.there.payWithoutPage(1500n, 'CAD'),
            { page: 'ABCDEF01-ABCDEF02' },
          );
          await w.tell(first, first.there.tell(strange));
          const slow = Object.assign(first.there.payOut([left]), {
            state: 'pending' as const,
          });
          await hear(first);
          const id = await p.idOf('pay_payouts', 'payout_id', slow.id);
          assert.equal(await w.end(first, true), 'ended');

          const second = await w.connect(first.there, {
            company: other,
            account: first.there.account,
          });
          const theirs = Object.assign(
            second.there.payWithoutPage(6600n, 'CAD'),
            { at: new Date(Date.now() + 1_000) },
          );
          await w.tell(second, second.there.tell(theirs));
          await w.work(second.there);
          // It heard of that same page by itself.
          await w.asOwner(
            `INSERT INTO platform.pay_payments (tenant_id, environment_id, company_id, connection_id, about, reference, state, next_at)
             VALUES ($1,$2,$3,$4,'page',$5,'none',NULL)`,
            [w.tenantId, w.environmentId, other, second.id, strange.page],
          );
          assert.equal(await w.end(second, true), 'ended');

          const again = await w.connect(first.there, {
            account: first.there.account,
          });
          slow.parts.push({
            kind: 'payment',
            id: theirs.id,
            of: null,
            gross: 6600n,
            fee: 0n,
          });
          Object.assign(slow, {
            state: 'sent',
            net: 26600n,
            at: new Date(Date.now() + 2_000),
          });
          const back = again.there.giveBack(strange, 500n);
          again.there.payOut([strange], [back]).at = new Date(
            Date.now() + 2_000,
          );
          await hear(again);
          const one = (await listed('payouts')).find(
            ({ rowId }) => rowId === id,
          )!.text;
          assert.deepEqual(
            [
              PAYOUT.why,
              PAYOUT.payments,
              PAYOUT.fees,
              PAYOUT.many,
              PAYOUT.way,
            ].map((column) => one[column] ?? null),
            [
              'It holds money from before this company connected the account, so it is not brought here',
              null,
              null,
              null,
              'Book what arrived, 266.00 CAD, with a journal entry, if that was not done already, and match it with the line of the bank. Payments booked in this company are in it with 200.00 CAD: take that off the money that waits for the bank in the same entry.',
            ],
          );
          assert.deepEqual(
            await w.asOwner(
              'SELECT state, returned::text, ticket FROM platform.pay_payments WHERE payment_id=$1',
              [await payment(strange)],
            ),
            [{ state: 'confirmed', returned: '500', ticket: null }],
          );
        },
      );

      await t.test(
        'a first connection asks for nothing from before it was made; the same company again asks since its first',
        async () => {
          const there = new StandInService(NORTH_PAY);
          const loose = (amount: bigint, days: number) =>
            Object.assign(there.payWithoutPage(amount, 'CAD'), {
              at: new Date(Date.now() - days * 24 * HOUR),
            });
          const out = (days: number, amount: bigint) =>
            Object.assign(there.payOut([loose(amount, days)]), {
              at: new Date(Date.now() - days * 24 * HOUR),
            });
          const [older, between] = [out(22, 2200n), out(20, 2000n)];
          const known = async () =>
            (await kept(first))
              .filter(({ what }) => what === 'payout')
              .map(({ reference }) => reference)
              .sort();
          const first = await w.connect(there);
          await hear(first);
          assert.deepEqual(await known(), []);
          // One made since that holds a payment of before: it waits, as any that is not booked.
          const mixed = there.payOut([loose(3300n, 5)]);
          mixed.at = new Date(Date.now() + 1_000);
          const id = await payout(first, mixed);
          assert.deepEqual(await row(id), [
            'Paid out, waits to be brought to the bank',
            'A payment in it is not booked yet',
          ]);
          assert.equal(await w.end(first, true), 'ended');

          // Another account, whose first connection never got to ask, three weeks ago.
          const old = await w.connect(there, { days: 21 });
          assert.equal(await w.end(old, true), 'ended');
          const again = await w.connect(there, { account: there.account });
          await w.work(there);
          const heard = (await kept(again))
            .filter(({ what }) => what === 'payout')
            .map(({ reference }) => reference);
          assert.ok(heard.includes(between.id), 'since its first connection');
          assert.ok(!heard.includes(older.id), 'and nothing from before that');
        },
      );

      await t.test(
        'an answer that was on its way when the account changed hands is nobody’s',
        async () => {
          const other = await company('YARD', 'Boat Yard Ltd');
          const first = await w.connect(new StandInService(NORTH_PAY));
          await w.work(first.there);
          const made = first.there.payOut([
            Object.assign(first.there.payWithoutPage(6600n, 'CAD'), {
              at: new Date(Date.now() + 1_000),
            }),
          ]);
          made.at = new Date(Date.now() + 2_000);
          await w.wait(1, first);
          // The first company asks which payouts there are; before it is answered, it ends.
          const ticket = await w.asWorker<{ ticket: string; do: string }>(
            'SELECT platform.pay_work_next() AS told',
          );
          assert.equal(ticket.do, 'payouts');
          assert.equal(await w.end(first, true), 'ended');
          const second = await w.connect(first.there, {
            company: other,
            account: first.there.account,
          });
          await w.asWorker('SELECT platform.pay_work_told($1,$2) AS told', [
            ticket.ticket,
            JSON.stringify({ payouts: [made.id] }),
          ]);
          assert.deepEqual(await kept(first), []);
          await w.work(second.there);
          assert.deepEqual(
            (await kept(first)).map(({ company, what }) => [company, what]),
            [
              [other, 'part payment'],
              [other, 'payment'],
              [other, 'payout'],
            ],
          );
          assert.equal(await statusOf(first), 'revoked');
        },
      );
    });
  },
);
