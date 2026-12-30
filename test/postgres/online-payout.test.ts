// postgres-suite: postgres-869 (estimate 140 s)
/**
 * PAY-ONLINE-1 on real pages: a payout of a payment service is brought to the bank whole, and one
 * line of the bank is matched with it, its fee booked. Each case ends with 0.00 in what waits for
 * the bank: three payments with one line, money that goes back before and after its payout, a part
 * of it, more back than came, nothing at all, a charge of no payment. A harbour's own invoices
 * and payments. Invented names and figures.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PAY_SOURCE,
  PAYOUT,
  PAYOUTS_SOURCE,
} from '../../packages/canonical-model/src/online-payment-types.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  BANK_LINES_SOURCE,
  BANK_MATCHES_SOURCE,
} from '../../packages/canonical-model/src/standing-open-sources.js';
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
import {
  booksAuthored,
  type Json,
  NS,
} from '../helpers/monthly-books-world.js';
import {
  type Connected,
  harbour,
  refusal,
  withOnlinePayments,
} from '../helpers/online-payment-world.js';
import {
  NORTH_PAY,
  SOUTH_MONEY,
  type StandInPayment,
  StandInService,
} from '../helpers/payment-stand-ins.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';
import { MOORING } from '../helpers/write-off-designs.js';

const page = (name: string) => `${NS}:surface.custom_${name}_list`;
const PAYMENTS = page('payments_online');
const PAYOUTS = page('payouts');
const LINES = page('bank_lines');
const MATCHES = page('matches_with_the_bank');
const text = (html: string) =>
  html
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll('&#39;', "'")
    .replaceAll(/\s+/gu, ' ');
const main = (html: string) =>
  text(html.slice(html.indexOf('<main'), html.indexOf('</main')));
const today = () => new Date().toISOString().slice(0, 10);

test(
  'a payout is brought to the bank, and one line of the bank matches it',
  { timeout: 600_000 },
  async (t) => {
    const lists: Json[] = [];
    for (const source of [
      PAY_SOURCE,
      PAYOUTS_SOURCE,
      BANK_LINES_SOURCE,
      BANK_MATCHES_SOURCE,
    ])
      lists.push(
        readyList(source)(
          booksAuthored([...harbour(), ...lists]) as never,
        ) as unknown as Json,
      );
    const placed = booksAuthored([...harbour(), ...lists]);
    const button = (surface: string, kind: string) => {
      const option = allPopupOptions(placed as never).find(
        (one) => one.surface === surface && one.engine?.kind === kind,
      );
      assert.ok(option, `${kind} is not offered on ${surface}`);
      return popupCommand([option], {
        option: popupOptionId(option),
        inputs: option.fields.map(({ id }) => ({
          binding: id,
          source: 'entry',
        })),
        label: 'Press',
        yes: 'Yes',
      });
    };
    const acts = {
      book: button(PAYMENTS, 'bookPayment'),
      back: button(PAYMENTS, 'takeBackPayment'),
      bring: button(PAYOUTS, 'bringPayout'),
      match: button(LINES, 'matchLine'),
      undo: button(MATCHES, 'undoMatch'),
    };
    const said = {
      kind: 'declareMatching',
      days: '5',
      most: '2.50',
      differenceAccount: '6000',
    };
    await withOnlinePayments(
      'online-payout',
      async (w) => {
        const cookie = { cookie: 'northstar-demo-actor=manager' };
        const http = engineHttp(w.app.baseUrl, cookie);
        await w.mayConnect();
        await w.mayAsk();
        for (const right of ['bank_deposit', 'bank_reconcile'])
          await w.may(
            `northstar.ledger:permission.${right}`,
            'northstar.ledger:capability.bank',
          );
        await w.named('manager', 'Robin Hale');
        const ada = await w.supplier('Ada Moss');
        const bank = w.accounts.get(`${COMPANY} 1010`)!;
        const read = <T>(work: (view: never) => Promise<T>) =>
          w.app.runtime.entry.run({ headers: cookie }, (view) =>
            work(view as never),
          );
        const pathOf = async (surface: string) => {
          const scope = await read((view) =>
            Promise.resolve(
              readCompiledSurfaceDataBinding(
                view,
                readCompiledSurfaceManifest(view).surfaces.find(
                  ({ surfaceId }) => surfaceId === surface,
                )!,
              ).query.legalEntityScope!.operand.parameterId,
            ),
          );
          return `/?${new URLSearchParams({ surface, [scope]: COMPANY }).toString()}`;
        };
        const paths = {
          payments: await pathOf(PAYMENTS),
          payouts: await pathOf(PAYOUTS),
          lines: await pathOf(LINES),
          matches: await pathOf(MATCHES),
        };
        const look = async (
          path: string,
          act: { readonly actionId: string },
          row: string,
          answers: Readonly<Record<string, string>> = {},
        ) => {
          const { html } = await http.review(path, act.actionId, answers, row);
          return { html, says: main(html), form: engineForm(html, 'review') };
        };
        const press = async (...args: Parameters<typeof look>) => {
          const { says, form } = await look(...args);
          assert.ok(form.stepDigest, says);
          const done = main((await http.post(args[0], form)).html);
          assert.match(
            done,
            /is booked|taken back in the books|brought to the bank in the books|line is matched|match is undone/u,
            done,
          );
          return says;
        };
        const idOf = async (table: string, id: string, reference: string) =>
          (
            await w.asOwner<{ id: string }>(
              `SELECT ${id} AS id FROM platform.${table} WHERE reference=$1`,
              [reference],
            )
          )[0]!.id;
        const payment = (one: StandInPayment) =>
          idOf('pay_payments', 'payment_id', one.id);
        const onAccount = async (code: string) =>
          Number(
            (
              await w.asOwner<{ sum: string }>(
                `SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS sum FROM platform.ledger_lines l
                   JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id) WHERE l.company_id=$1 AND a.account_code=$2`,
                [COMPANY, code],
              )
            )[0]!.sum,
          );
        const waiting = () => onAccount('1050');
        /** The service tells everything it has until now. */
        const hear = async (at: Connected) => {
          await w.wait(1, at);
          await w.work(at.there);
        };
        /** One invoice, asked for online, paid there and booked. */
        const paid = async (
          at: Connected,
          amount: number,
          fee: number,
          booked = true,
        ) => {
          const invoice = await w.invoice(ada, String(amount / 100));
          const link = await w.open(at, invoice, amount);
          await w.work(at.there);
          const one = at.there.pay(
            at.there.pages.get((await w.link(link)).reference!)!,
            { fee: BigInt(fee) },
          );
          await hear(at);
          if (booked)
            await press(paths.payments, acts.book, await payment(one), {
              use: 'yes',
            });
          return Object.assign(one, { invoice });
        };
        const payout = async (at: Connected, made: { readonly id: string }) => {
          await hear(at);
          return idOf('pay_payouts', 'payout_id', made.id);
        };
        const row = async (id: string) => {
          const one = (
            await read((view) =>
              readSourceView(
                w.app.runtime.queryGateway,
                view,
                PAYOUTS,
                'All',
                COMPANY,
              ),
            )
          ).rows.find(({ rowId }) => rowId === id)!;
          return [one.text[PAYOUT.stands], one.text[PAYOUT.why] ?? null];
        };
        const line = async (amount: number, day = today()) =>
          (
            await w.asOwner<{ id: string }>(
              `WITH i AS (INSERT INTO platform.bank_imports (tenant_id,environment_id,company_id,import_id,account_id,currency_code,way,file_name,file_sha256,
                   first_day,last_day,whole,lines_came,lines_here,principal_id,invocation_id)
                 SELECT p.tenant_id,p.environment_id,$1,gen_random_uuid(),$2,'CAD','file','bank.csv',repeat(replace(gen_random_uuid()::text,'-',''),2),$3,$3,false,
                   1,0,gen_random_uuid(),gen_random_uuid() FROM platform.active_release_pointers p WHERE p.release_id=$4 RETURNING *)
               INSERT INTO platform.bank_lines (tenant_id,environment_id,company_id,account_id,currency_code,import_id,place,day,amount,words)
                 SELECT i.tenant_id,i.environment_id,i.company_id,i.account_id,'CAD',i.import_id,1,$3,$5,'NORTH PAY PAYOUT' FROM i RETURNING line_id AS id`,
              [COMPANY, bank, day, w.releaseId, amount],
            )
          )[0]!.id;
        /** The entry a deposit wrote, as the match names it. */
        const entryOf = async (id: string) =>
          `${
            (
              await w.asOwner<{ entry: string }>(
                "SELECT entry_id AS entry FROM platform.bank_deposits WHERE payout_id=$1 AND state='posted'",
                [id],
              )
            )[0]!.entry
          }_1`;
        /** One step of the books, sent without any page. */
        const step = async (local: string, args: Json) => {
          const [now] = await w.asOwner<{ revision: string }>(
            'SELECT north_star_internal.ledger_company_live($1, false)::text AS revision',
            [COMPANY],
          );
          return w.world.invoke(local, {
            recordId: COMPANY,
            expectedRevision: Number(now!.revision),
            arguments: args,
          } as never);
        };
        const paper = async (record: string) =>
          (
            await w.asOwner<{ told: { left: number } }>(
              'SELECT north_star_internal.pay_paper(north_star_internal.pay_shape($1,$2),$3,$4,false) AS told',
              [w.releaseId, `${NS}:entity.${MOORING}`, COMPANY, record],
            )
          )[0]!.told.left;

        for (const declared of [NORTH_PAY, SOUTH_MONEY])
          await t.test(
            `${declared.transport.connectorId}: 500.00 is paid and 485.20 arrives: the invoice is paid, 14.80 is the fee`,
            async () => {
              const at = await w.connect(new StandInService(declared));
              const fees = await onAccount('6000');
              const banked = await onAccount('1010');
              const one = await paid(at, 50000, 1480);
              const id = await payout(at, at.there.payOut([one]));
              assert.equal(await paper(one.invoice), 0);
              assert.deepEqual(await row(id), [
                'Paid out, waits to be brought to the bank',
                null,
              ]);
              const says = await press(paths.payouts, acts.bring, id, {
                account: bank,
              });
              assert.match(
                says,
                /500\.00 CAD goes from the money that waits for the bank to 1010 .* The 14\.80 CAD that the service kept is booked on 6000 .* when you match the line of the bank, not now/u,
              );
              assert.equal(await waiting(), 0);
              assert.deepEqual(await row(id), [
                'Brought to the bank',
                'It is not matched with a line of the bank yet',
              ]);
              const of = await line(48520);
              const form = await http.open(
                paths.lines,
                acts.match.actionId,
                of,
              );
              assert.match(
                main(form.html),
                /is payout \S+ of a payment service: 500\.00, of which it kept 14\.80/u,
              );
              const matched = await press(paths.lines, acts.match, of, {
                entries: await entryOf(id),
              });
              assert.match(
                matched,
                /14\.80 is what the payment service kept of payout \S+, as it says itself\. It is booked whole, as a cost/u,
              );
              assert.equal((await onAccount('6000')) - fees, 1480);
              assert.equal((await onAccount('1010')) - banked, 48520);
              assert.deepEqual(await row(id), ['Brought to the bank', null]);
            },
          );

        const at = await w.connect(new StandInService(NORTH_PAY));
        await t.test(
          'three payments with their fees are one entry of 1,500.00 and one line of 1,455.90',
          async () => {
            const three = [
              await paid(at, 50000, 1480),
              await paid(at, 20000, 610),
              await paid(at, 80000, 2320, false),
            ];
            const id = await payout(at, at.there.payOut(three));
            assert.deepEqual(await row(id), [
              'Paid out, waits to be brought to the bank',
              'A payment in it is not booked yet',
            ]);
            const early = await look(paths.payouts, acts.bring, id, {
              account: bank,
            });
            assert.match(early.says, /A payment in it is not booked yet/u);
            await press(paths.payments, acts.book, await payment(three[2]!), {
              use: 'yes',
            });
            // Nobody brings one of them alone.
            const [plain] = await w.asOwner<{ found: string }>(
              `SELECT count(*)::text AS found FROM platform.pay_payments y JOIN platform.ledger_entries x ON x.record_id = y.booked_record
                WHERE y.payment_id = $1 AND EXISTS (SELECT FROM jsonb_array_elements(coalesce(
                  (SELECT platform.bank_deposit_candidates($2, $3, (SELECT fence FROM platform.active_release_pointers WHERE release_id = $3))), '[]')) c
                  WHERE (c->>'entryId')::uuid = x.entry_id)`,
              [await payment(three[0]!), COMPANY, w.releaseId],
            );
            assert.equal(plain!.found, '0');
            const [receipt] = await w.asOwner<{
              entry: string;
              line: number;
            }>(
              `SELECT x.entry_id AS entry, l.line_number AS line FROM platform.pay_payments y JOIN platform.ledger_entries x ON x.record_id = y.booked_record
                 JOIN platform.ledger_lines l ON l.entry_id = x.entry_id AND l.side = 'D' WHERE y.payment_id = $1`,
              [await payment(three[0]!)],
            );
            await assert.rejects(
              step('bookkeeping_bank_deposit', {
                date: today(),
                bankAccountId: bank,
                receipts: [
                  { entryId: receipt!.entry, lineNumber: receipt!.line },
                ],
                expectedTotal: 50000,
              }),
              (error) => {
                assert.match(refusal(error), /comes with|comesWithPayout/u);
                return true;
              },
            );
            // Two people at once: it is brought once.
            const forms = await Promise.all(
              [1, 2].map(() =>
                look(paths.payouts, acts.bring, id, { account: bank }),
              ),
            );
            await Promise.all(
              forms.map(({ form }) => http.post(paths.payouts, form)),
            );
            const deposits = await w.asOwner<{ total: string }>(
              'SELECT total::text FROM platform.bank_deposits WHERE payout_id=$1',
              [id],
            );
            assert.deepEqual(deposits, [{ total: '150000' }]);
            assert.equal(await waiting(), 0);
            // A cent beside it is no fee the service told of; nor is it with another entry.
            const wrong = await look(
              paths.lines,
              acts.match,
              await line(145589),
              { entries: await entryOf(id) },
            );
            assert.match(
              wrong.says,
              /What you ticked comes to|still to come|Left after it/u,
            );
            assert.doesNotMatch(wrong.says, /what the payment service kept/u);
            // The books refuse it too, whoever sends it.
            await assert.rejects(
              step('bookkeeping_bank_match', {
                act: 'match',
                parts: [
                  {
                    lineId: await line(145580),
                    entryId: (await entryOf(id)).slice(0, 36),
                    lineNumber: 1,
                    amount: 150000,
                  },
                ],
              }),
              (error) => {
                assert.match(refusal(error), /partsDoNotAddUp/u);
                return true;
              },
            );
            const right = await line(145590);
            assert.match(
              await press(paths.lines, acts.match, right, {
                entries: await entryOf(id),
              }),
              /44\.10 is what the payment service kept/u,
            );
          },
        );

        await t.test(
          'it goes back after its payout: the paper is open again, and the next payout takes it off',
          async () => {
            const before = await waiting();
            const one = await paid(at, 50000, 1480);
            const first = await payout(at, at.there.payOut([one]));
            await press(paths.payouts, acts.bring, first, { account: bank });
            const back = at.there.giveBack(one);
            const other = await paid(at, 20000, 0);
            const next = await payout(at, at.there.payOut([other], [back]));
            assert.deepEqual(await row(next), [
              'Paid out, waits to be brought to the bank',
              'Money went back in it that is not taken back here yet',
            ]);
            await w.work(at.there);
            await press(paths.payments, acts.back, await payment(one));
            assert.equal(await paper(one.invoice), 50000);
            assert.equal((await waiting()) - before, 20000 - 50000);
            const says = await press(paths.payouts, acts.bring, next, {
              account: bank,
            });
            assert.match(says, /The service takes 300\.00 CAD back/u);
            assert.equal((await waiting()) - before, 0);
            const of = await line(-30000);
            await press(paths.lines, acts.match, of, {
              entries: await entryOf(next),
            });
            assert.deepEqual(await row(next), ['Brought to the bank', null]);
          },
        );

        await t.test(
          'it goes back before its payout is brought, whole and in part; and a charge of no payment',
          async () => {
            const before = await waiting();
            const whole = await paid(at, 50000, 1480);
            const part = await paid(at, 50000, 1480);
            const gone = [
              at.there.giveBack(whole),
              at.there.giveBack(part, 20000n),
              { kind: 'charge' as const, gross: -900n },
            ];
            const id = await payout(at, at.there.payOut([whole, part], gone));
            await w.work(at.there);
            await press(paths.payments, acts.back, await payment(whole));
            await press(paths.payments, acts.back, await payment(part));
            assert.equal(await paper(whole.invoice), 50000);
            assert.equal(await paper(part.invoice), 20000);
            assert.equal((await waiting()) - before, 30000);
            const says = await press(paths.payouts, acts.bring, id, {
              account: bank,
            });
            // 500 + 500 - 500 - 200 = 300; kept 14.80 + 14.80 + 9.00.
            assert.match(says, /300\.00 CAD goes from .* The 38\.60 CAD/u);
            assert.equal((await waiting()) - before, 0);
            await press(paths.lines, acts.match, await line(30000 - 3860), {
              entries: await entryOf(id),
            });
          },
        );

        await t.test(
          'as much back as came: nothing is written, and its payments are done',
          async () => {
            const before = await waiting();
            const one = await paid(at, 7000, 0);
            const id = await payout(
              at,
              at.there.payOut([one], [at.there.giveBack(one)]),
            );
            await w.work(at.there);
            await press(paths.payments, acts.back, await payment(one));
            const entries = await w.entries();
            const says = await press(paths.payouts, acts.bring, id, {
              account: bank,
            });
            assert.match(says, /nothing is written into the books/u);
            assert.equal(await w.entries(), entries);
            assert.equal((await waiting()) - before, 0);
            assert.deepEqual(await row(id), ['Brought to the bank', null]);
            const again = await look(paths.payouts, acts.bring, id, {
              account: bank,
            });
            assert.match(again.says, /was brought to the bank already/u);
            // Only what the service charged: there is no money to bring.
            const month = await payout(
              at,
              at.there.payOut([], [{ kind: 'charge', gross: -900n }]),
            );
            assert.deepEqual(await row(month), [
              'Paid out, waits to be brought to the bank',
              'It holds only what the service charged: post its line of the bank as a cost',
            ]);
            const nothing = await look(paths.payouts, acts.bring, month, {
              account: bank,
            });
            assert.match(nothing.says, /There is nothing to bring/u);
          },
        );

        await t.test(
          'undone: the fee is turned back with the match, and the payout can be matched again',
          async () => {
            const one = await paid(at, 30000, 900);
            const id = await payout(at, at.there.payOut([one]));
            await press(paths.payouts, acts.bring, id, { account: bank });
            const fees = await onAccount('6000');
            const of = await line(29100);
            const entries = await entryOf(id);
            await press(paths.lines, acts.match, of, { entries });
            assert.equal((await onAccount('6000')) - fees, 900);
            const [set] = await w.asOwner<{ id: string }>(
              'SELECT match_set AS id FROM platform.bank_reconciliation_matches WHERE line_id=$1 AND live LIMIT 1',
              [of],
            );
            await press(paths.matches, acts.undo, set!.id);
            assert.equal(await onAccount('6000'), fees);
            assert.deepEqual(await row(id), [
              'Brought to the bank',
              'It is not matched with a line of the bank yet',
            ]);
            await press(paths.lines, acts.match, of, { entries });
            assert.equal((await onAccount('6000')) - fees, 900);
          },
        );

        for (const declared of [NORTH_PAY, SOUTH_MONEY])
          await t.test(
            `${declared.transport.connectorId}: ended while a payout is still to come: it comes, and the money leaves what waits for the bank`,
            async () => {
              const last = await w.connect(new StandInService(declared));
              const before = await waiting();
              const one = await paid(last, 50000, 1480);
              const two = await paid(last, 20000, 0);
              await payout(last, last.there.payOut([one]));
              const back = last.there.giveBack(two, 5000n);
              const [now] = await w.asOwner<{ revision: string }>(
                'SELECT revision::text FROM platform.connections WHERE connection_id=$1',
                [last.id],
              );
              const stands = async () =>
                (
                  await w.asPerson<{
                    told: {
                      stands: string;
                      stays: Json[];
                      payments: { reference: string; booked: boolean }[];
                    };
                  }>(
                    'SELECT platform.pay_connection_end_review($1,$2) AS told',
                    [COMPANY, last.id],
                  )
                )[0]!.told;
              const [said] = await w.asPerson<{ said: string }>(
                'SELECT platform.pay_connection_end($1,$2,$3,false) AS said',
                [COMPANY, last.id, now!.revision],
              );
              assert.equal(said!.said, 'closing');
              // What the owner reads before going on knowingly.
              const told = await stands();
              assert.deepEqual(
                [told.stands, told.stays],
                ['closing', [{ currency: 'CAD', count: 1, amount: '20000' }]],
              );
              assert.deepEqual(
                told.payments.map(({ reference, booked }) => [
                  reference,
                  booked,
                ]),
                [[two.id, true]],
              );
              const page = await w.invoice(ada, '10');
              await assert.rejects(w.open(last, page, 1000), (error) => {
                assert.match(refusal(error), /pay\.connection/u);
                return true;
              });
              const id = await payout(last, last.there.payOut([two], [back]));
              await w.work(last.there);
              assert.deepEqual(
                [(await stands()).stands, (await stands()).stays],
                ['ended', []],
              );
              // It is over, and everything is here that the books need.
              await press(paths.payments, acts.back, await payment(two));
              await press(paths.payouts, acts.bring, id, { account: bank });
              const [first] = await w.asOwner<{ id: string }>(
                'SELECT payout_id AS id FROM platform.pay_payouts WHERE connection_id=$1 AND payout_id<>$2',
                [last.id, id],
              );
              await press(paths.payouts, acts.bring, first!.id, {
                account: bank,
              });
              assert.equal((await waiting()) - before, 0);
              await press(paths.lines, acts.match, await line(15000), {
                entries: await entryOf(id),
              });
            },
          );

        await t.test(
          'a payment in a deposit is made void by nobody, unless the service gave it back',
          async () => {
            const before = await waiting();
            const one = await paid(at, 6000, 0);
            const id = await payout(at, at.there.payOut([one]));
            await press(paths.payouts, acts.bring, id, { account: bank });
            const nothing = await look(
              paths.payments,
              acts.back,
              await payment(one),
            );
            assert.match(nothing.says, /Nothing of this payment went back/u);
            const [record] = await w.asOwner<{ id: string }>(
              'SELECT booked_record AS id FROM platform.pay_payments WHERE reference=$1',
              [one.id],
            );
            const voidIt = async () => {
              const entity = 'custom_mooring_payment';
              const use = w.table(`${NS}:entity.custom_payment_use`);
              const revision = async () =>
                (
                  await w.pool.query<{ revision: number }>(
                    `SELECT revision::int AS revision FROM ${w.table(`${NS}:entity.${entity}`).name} WHERE record_id=$1`,
                    [record!.id],
                  )
                ).rows[0]!.revision;
              const { rows: uses } = await w.pool.query<{ id: string }>(
                `SELECT record_id AS id FROM ${use.name} WHERE ${use.column(`${NS}:relation.custom_payment_use_receipt`)}=$1 AND archived_at IS NULL`,
                [record!.id],
              );
              if (uses.length)
                await w.world.invoke('custom_payment_use_archive', {
                  recordId: record!.id,
                  expectedRevision: await revision(),
                  arguments: { applicationIds: uses.map(({ id: of }) => of) },
                } as never);
              return w.world
                .invoke(`${entity}_action_void`, {
                  recordId: record!.id,
                  expectedRevision: await revision(),
                  arguments: {},
                } as never)
                .then(
                  ({ outcome }) => outcome,
                  () => 'refused',
                );
            };
            assert.notEqual(await voidIt(), 'succeeded');
            // It went back there: by hand it still is not made void, only by the act.
            at.there.giveBack(one);
            await w.tell(at, at.there.tell(one, { what: 'payment.refunded' }));
            await w.work(at.there);
            assert.notEqual(await voidIt(), 'succeeded');
            await press(paths.payments, acts.back, await payment(one));
            assert.equal((await waiting()) - before, -6000);
            const next = await payout(
              at,
              at.there.payOut(
                [],
                [
                  {
                    kind: 'return',
                    id: one.back[0]!.id,
                    of: one.id,
                    gross: -6000n,
                  },
                ],
              ),
            );
            await press(paths.payouts, acts.bring, next, { account: bank });
            assert.equal((await waiting()) - before, 0);
          },
        );
      },
      () => [...lists, ...Object.values(acts), said] as unknown as Json[],
    );
  },
);
