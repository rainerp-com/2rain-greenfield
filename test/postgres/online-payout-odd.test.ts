// postgres-suite: postgres-613 (estimate 128 s)
/**
 * PAY-ONLINE-1: payouts that are not as everybody expects them. One that waits for good and goes
 * by a journal entry, one whose return is taken back days later, one of which only the fee is
 * left, a fee that is given back, one in a closed month. After each 0.00 is left in what waits
 * for the bank. And who never books: a robot, and whoever has not the right. Invented names and
 * figures.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { PAY } from '../../packages/canonical-model/src/online-payment-types.js';
import { COMPANY } from '../agent/agent-world.js';
import { NS } from '../helpers/monthly-books-world.js';
import { refusal } from '../helpers/online-payment-world.js';
import { main, today, withPayouts } from '../helpers/online-payout-world.js';
import { MOORING, mooringTransfer } from '../helpers/write-off-designs.js';

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
const dayOf = (date: Date) => date.toISOString().slice(0, 10);

test(
  'odd payouts end with nothing left in what waits for the bank',
  { timeout: 600_000 },
  async (t) => {
    await withPayouts(
      'online-payout-odd',
      async (p, w) => {
        const { acts, ada, bank, http, paths, look, press, payment } = p;
        const { onAccount, waiting, paid, payout, row, way, line, entryOf } = p;
        const at = await w.connect(undefined, { days: 30 });
        const first =
          'First book the payments in it, and take back what went back, under the payments online. Then this row says the journal entry.';
        const brought = 'Brought to the bank';
        const waits = 'Paid out, waits to be brought to the bank';

        await t.test(
          '50.00 is held back of three payments, one is booked: no figure is named; all booked: a journal entry with its figures ends it at 0.00',
          async () => {
            const before = await waiting();
            const three = [
              await paid(at, 50000, 1480),
              await paid(at, 20000, 610, false),
              await paid(at, 80000, 2320, false),
            ];
            const id = await payout(
              at,
              at.there.payOut(three, [{ kind: 'held', gross: -5000n }]),
            );
            assert.deepEqual(await row(id), [
              waits,
              'The service holds a part of it back',
            ]);
            assert.equal(await way(id), first);
            await press(paths.payments, acts.book, await payment(three[1]!), {
              use: 'yes',
            });
            assert.equal(await way(id), first);
            await press(paths.payments, acts.book, await payment(three[2]!), {
              use: 'yes',
            });
            assert.equal(
              await way(id),
              'Look at the payout at the service. It is not brought to the bank here any more: book it with a journal entry, if that was not done already, 1,405.90 CAD to the bank account and 1,500.00 CAD off the money that waits for the bank, the 94.10 CAD between them to where it belongs: what the service kept is a cost, what it holds back is still yours. Then match the entry with the line of the bank.',
            );
            assert.match(
              (await look(paths.payouts, acts.bring, id, { account: bank }))
                .says,
              /Its row says why, and what to do/u,
            );
            await w.asOwner(
              'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
              [
                COMPANY,
                randomUUID(),
                '1300',
                'northstar.ledger:role.other_current_asset',
                'Held back by others',
              ],
            );
            const memo = 'Payout with 50.00 held back';
            const draft = await w.g.posted(today(), memo, [
              ['1010', 'D', '1405.9'],
              ['6100', 'D', '44.1'],
              ['1300', 'D', '50'],
              ['1050', 'C', '1500'],
            ]);
            assert.equal(await waiting(), before);
            const [entry] = await w.asOwner<{ key: string }>(
              `SELECT x.entry_id || '_' || l.line_number AS key FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
              WHERE x.record_id = $1 AND l.account_id = $2`,
              [draft, bank],
            );
            await press(paths.lines, acts.match, await line(140590), {
              entries: entry!.key,
            });
            assert.equal(await onAccount('1300'), 5000);
          },
        );

        await t.test(
          'held back, with 200.00 of 500.00 given back: no figure until that is taken back; and none until the service confirmed all',
          async () => {
            const one = await paid(at, 50000, 0);
            const back = at.there.giveBack(one, 20000n);
            const id = await payout(
              at,
              at.there.payOut([one], [back, { kind: 'held', gross: -5000n }]),
            );
            await w.work(at.there);
            assert.equal(await way(id), first);
            await press(paths.payments, acts.back, await payment(one));
            assert.equal(
              await way(id),
              'Look at the payout at the service. It is not brought to the bank here any more: book it with a journal entry, if that was not done already, 250.00 CAD to the bank account and 300.00 CAD off the money that waits for the bank, the 50.00 CAD between them to where it belongs: what the service kept is a cost, what it holds back is still yours. Then match the entry with the line of the bank.',
            );

            const slow = at.there.payWithoutPage(4000n, 'CAD');
            slow.state = 'pending';
            const later = await payout(
              at,
              at.there.payOut([slow], [{ kind: 'held', gross: -500n }]),
            );
            assert.equal(
              await way(later),
              'The service has not confirmed a payment or a return in it yet: wait for that. Then this row says the journal entry.',
            );
            const mixed = await payout(
              at,
              at.there.payOut(
                [slow, await paid(at, 1000, 0, false)],
                [{ kind: 'held', gross: -500n }],
              ),
            );
            assert.equal(
              await way(mixed),
              'First book the payments in it, and take back what went back, under the payments online. The service has still to confirm a part of it: wait for that too. Then this row says the journal entry.',
            );
          },
        );

        await t.test(
          'a payment confirmed in another currency than its payout is named in its own',
          async () => {
            const one = await paid(at, 50000, 1480);
            const id = await payout(
              at,
              at.there.payOut([one], [], { currency: 'USD' }),
            );
            assert.equal(
              await way(id),
              'Look at the payout at the service. It is not brought to the bank here any more: book it with a journal entry, if that was not done already, 485.20 USD to the bank account and 500.00 CAD off the money that waits for the bank. These are different currencies: whoever keeps your books says how the difference is booked. Then match the entry with the line of the bank.',
            );
          },
        );

        for (const [days, warned] of [
          [3, false],
          [6, true],
        ] as const)
          await t.test(
            `a return is taken back ${String(days)} days after the day of its payout: the deposit has the later day`,
            async () => {
              const before = await waiting();
              const one = await paid(at, 50000, 1480, true, ago(days + 0.4));
              const back = at.there.giveBack(one, 20000n);
              const made = at.there.payOut([one], [back]);
              made.at = ago(days);
              const id = await payout(at, made);
              await w.work(at.there);
              await press(paths.payments, acts.back, await payment(one));
              assert.equal((await waiting()) - before, 30000);
              const says = await press(paths.payouts, acts.bring, id, {
                account: bank,
              });
              assert.match(
                says,
                new RegExp(
                  `300\\.00 CAD goes from .*, dated ${today()}\\.`,
                  'u',
                ),
              );
              assert.equal(await waiting(), before);
              const late =
                /It is dated 6 days after the payout, and your company matches a line only with entries up to 5 days later/u;
              const of = await line(30000 - 1480, dayOf(made.at));
              if (warned) {
                assert.match(says, late);
                // As it was told: the match refuses that day until more are allowed.
                const no = await look(paths.lines, acts.match, of, {
                  entries: await entryOf(id),
                });
                assert.equal(no.form.stepDigest, undefined, no.says);
                return;
              }
              assert.doesNotMatch(says, late);
              await press(paths.lines, acts.match, of, {
                entries: await entryOf(id),
              });
              assert.deepEqual(await row(id), [brought, null]);
            },
          );

        await t.test(
          'as much back as came, and the service keeps its fee: it says that this is in no book yet',
          async () => {
            const before = await waiting();
            const one = await paid(at, 50000, 1480);
            const id = await payout(
              at,
              at.there.payOut([one], [at.there.giveBack(one)]),
            );
            await w.work(at.there);
            await press(paths.payments, acts.back, await payment(one));
            const says = await press(paths.payouts, acts.bring, id, {
              account: bank,
            });
            assert.match(
              says,
              /The 14\.80 CAD that the service kept is not booked by this, for there is no entry to match: post its line of the bank as a cost/u,
            );
            assert.equal(await waiting(), before);
            assert.deepEqual(await row(id), [
              brought,
              'What the service kept is not in the books: post its line of the bank as a cost',
            ]);
          },
        );

        await t.test(
          'a fee is given back: the line of the bank is higher than the entry',
          async () => {
            const before = await waiting();
            const fees = await onAccount('6000');
            const one = await paid(at, 50000, 0);
            const first = await payout(at, at.there.payOut([one]));
            await press(paths.payouts, acts.bring, first, { account: bank });
            const back = at.there.giveBack(one, 20000n);
            const next = await paid(at, 80000, 0);
            const id = await payout(
              at,
              at.there.payOut([next], [{ ...back, fee: -590n }]),
            );
            await w.work(at.there);
            await press(paths.payments, acts.back, await payment(one));
            const says = await press(paths.payouts, acts.bring, id, {
              account: bank,
            });
            assert.match(
              says,
              /600\.00 CAD goes from .* The 5\.90 CAD that the service gave back of its fees is booked on 6000/u,
            );
            assert.equal(await waiting(), before);
            const of = await line(60590);
            assert.match(
              main(
                (await http.open(paths.lines, acts.match.actionId, of)).html,
              ),
              /600\.00, and it gave back 5\.90 of its fees/u,
            );
            await press(paths.lines, acts.match, of, {
              entries: await entryOf(id),
            });
            assert.equal((await onAccount('6000')) - fees, -590);
          },
        );

        await t.test(
          'the days of a payout are closed in the books: it stands on the first open one',
          async () => {
            const before = await waiting();
            const one = await paid(at, 40000, 0, true, ago(4));
            const made = at.there.payOut([one]);
            made.at = ago(3);
            const id = await payout(at, made);
            await w.closeThrough(dayOf(ago(2)));
            try {
              const says = await press(paths.payouts, acts.bring, id, {
                account: bank,
              });
              assert.match(says, new RegExp(`dated ${dayOf(ago(1))}\\.`, 'u'));
              assert.equal(await waiting(), before);
              await press(
                paths.lines,
                acts.match,
                await line(40000, dayOf(made.at)),
                { entries: await entryOf(id) },
              );
            } finally {
              await w.closeThrough(null);
            }
          },
        );

        await t.test(
          'paid twice on one link, the slower one with the earlier time: a person looks at each',
          async () => {
            const invoice = await w.invoice(ada, '500');
            const link = await w.open(at, invoice, 20000);
            await w.work(at.there);
            const page = at.there.pages.get((await w.link(link)).reference!)!;
            const first = at.there.pay(page);
            await p.hear(at);
            await press(paths.payments, acts.book, await payment(first), {
              use: 'yes',
            });
            const slow = at.there.pay(page, { at: ago(0.1) });
            await w.tell(at, at.there.tell(slow));
            await w.work(at.there);
            const id = await payment(slow);
            const seen = (await p.listed('payments')).find(
              ({ rowId }) => rowId === id,
            )!;
            assert.equal(seen.text[PAY.why], 'This link was paid twice');
            const fitting = await w.asPerson<{ payment: string }>(
              'SELECT payment FROM platform.pay_book_fitting($1)',
              [COMPANY],
            );
            assert.ok(!fitting.some((one) => one.payment === id));
            await press(paths.payments, acts.book, id, { use: 'yes' });
          },
        );

        await t.test(
          'an invoice that was paid online is not ticked beforehand for the money of its payout',
          async () => {
            const one = await paid(at, 12345, 0, false);
            const [mine] = await w.asOwner<{ number: string }>(
              'SELECT north_star_internal.pay_paper(north_star_internal.pay_shape($1,$2),$3,$4,false)->>$5 AS number',
              [
                w.releaseId,
                `${NS}:entity.${MOORING}`,
                COMPANY,
                one.invoice,
                'number',
              ],
            );
            const words = `ADA MOSS ${mine!.number}`;
            const of = await line(12345, today(), words);
            const checked = async () => {
              const { html } = await http.open(
                paths.lines,
                acts.match.actionId,
                of,
              );
              const box = [...html.matchAll(/<input[^>]*>/gu)]
                .map(([tag]) => tag)
                .find((tag) => tag.includes(`paper_${one.invoice}`));
              assert.ok(box, main(html));
              return { ticked: / checked/u.test(box), says: main(html) };
            };
            const now = await checked();
            assert.equal(now.ticked, false);
            assert.match(
              now.says,
              /123\.45 CAD came for it online and waits to be booked/u,
            );
            assert.match(
              now.says,
              /money came online already and waits to be booked\. This may be that very money/u,
            );
            await press(paths.payments, acts.book, await payment(one), {
              use: 'yes',
            });
            const id = await payout(at, at.there.payOut([one]));
            await press(paths.payouts, acts.bring, id, { account: bank });
            await press(paths.lines, acts.match, of, {
              entries: await entryOf(id),
            });
          },
        );

        await t.test(
          'a robot without the yes of a person books nothing, takes nothing back and brings nothing',
          async () => {
            const one = await paid(at, 9000, 0, false);
            const booked = await paid(at, 8000, 0);
            const id = await payout(at, at.there.payOut([booked]));
            at.there.giveBack(one);
            const actor = await w.robot();
            const entity = `${NS}:entity.${MOORING}`;
            const before = await w.entries();
            const { rows: pointer } = await w.pool.query<{ fence: string }>(
              'SELECT fence::text FROM platform.active_release_pointers WHERE release_id=$1',
              [w.releaseId],
            );
            const deposit = JSON.stringify({
              recordId: COMPANY,
              expectedRevision: 1,
              arguments: {
                depositId: randomUUID(),
                date: today(),
                bankAccountId: bank,
                receipts: [],
                expectedTotal: 8000,
                payout: id,
              },
            });
            for (const [sql, values, person, machine] of [
              [
                'SELECT platform.pay_book_done($1,$2,$3,$4,$5)',
                [COMPANY, await payment(one), entity, randomUUID(), ada],
                /pay\.bookedOtherwise/u,
                /pay\.unavailable/u,
              ],
              [
                'SELECT platform.pay_return_done($1,$2,9000,$3,NULL)',
                [COMPANY, await payment(one), entity],
                /pay\.bookedOtherwise/u,
                /pay\.unavailable/u,
              ],
              // Without a yes that was given for just this nobody brings one, neither person nor robot.
              [
                "SELECT platform.bank_apply_deposit($1,$2,$3,'northstar.app:operation.bookkeeping_bank_deposit',$4,'AGENT','x',$5)",
                [
                  randomUUID(),
                  w.releaseId,
                  pointer[0]!.fence,
                  randomUUID(),
                  deposit,
                ],
                /^ledger\.approvalRequired$/u,
                /^ledger\.approvalRequired$/u,
              ],
            ] as const) {
              await assert.rejects(w.asPerson(sql, values), (error) => {
                assert.match(refusal(error), person, sql);
                return true;
              });
              await assert.rejects(w.asPerson(sql, values, actor), (error) => {
                t.diagnostic(refusal(error));
                assert.match(refusal(error), machine, sql);
                return true;
              });
            }
            assert.equal(await w.entries(), before);
            assert.deepEqual(await row(id), [waits, null]);
          },
        );

        await t.test(
          'who may ask for payments and not bring money to the bank is told no account of it',
          async () => {
            await w.mayAsk('buyer');
            const made = await payout(at, at.there.payOut([]));
            const told = async () =>
              (
                await w.asPerson<{ told: { accounts: unknown[] } | null }>(
                  'SELECT platform.pay_payout_review($1,$2,$3) AS told',
                  [COMPANY, w.releaseId, made],
                  'buyer',
                )
              )[0]!.told;
            assert.equal(await told(), null);
            await w.may(
              'northstar.ledger:permission.bank_deposit',
              'northstar.ledger:capability.bank',
              'buyer',
            );
            assert.ok((await told())!.accounts.length > 0);
          },
        );
      },
      (chain) => [mooringTransfer(chain)],
    );
  },
);
