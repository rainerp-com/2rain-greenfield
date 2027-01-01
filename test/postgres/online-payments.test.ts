// postgres-suite: postgres-907 (estimate 90 s)
/**
 * PAY-ONLINE-1, slice 1: asking for money online, hearing the service and asking it, on a
 * type the test made and two made-up services. What is left can never be asked twice; only
 * what the service itself confirms counts; and a stranger learns nothing.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  type Connected,
  PAPER,
  refusal,
  withOnlinePayments,
} from '../helpers/online-payment-world.js';
import { firstOf, NS } from '../helpers/monthly-books-world.js';
import {
  NORTH_PAY,
  SOUTH_MONEY,
  StandInService,
} from '../helpers/payment-stand-ins.js';

const refused = (code: string) => (error: unknown) => {
  assert.match(
    refusal(error),
    new RegExp(`^${code.replaceAll('.', String.raw`\.`)}`, 'u'),
  );
  return true;
};

test(
  'a payment is asked for online, heard and confirmed',
  { timeout: 500_000 },
  async (t) => {
    await withOnlinePayments('online-payments', async (w) => {
      const customer = await w.supplier('Ada Moss');
      const pageOf = async (at: Connected, id: string) =>
        at.there.pages.get((await w.link(id)).reference!)!;

      await w.mayConnect();
      await t.test('without the right nobody asks, reads or ends', async () => {
        const paper = await w.invoice(customer, '500');
        assert.equal(await w.review(paper), null);
        const at = await w.connect();
        await assert.rejects(
          w.open(at, paper, 50000, { revision: 1 }),
          refused('pay.unavailable'),
        );
        await assert.rejects(
          w.asPerson('SELECT platform.pay_link_end($1,$2)', [
            COMPANY,
            randomUUID(),
          ]),
          refused('pay.unavailable'),
        );
      });

      await w.mayAsk();
      await t.test(
        'with the right it says what is left to ask for',
        async () => {
          const paper = await w.invoice(customer, '500');
          assert.deepEqual(
            {
              ...(await w.review(paper)),
              connections: 1,
              party: 0,
              number: 0,
              cameAt: 0,
              places: 0,
              open: 0,
              revision: 0,
            },
            {
              left: 50000,
              asked: 0,
              came: 0,
              free: 50000,
              currency: 'CAD',
              refused: null,
              connections: 1,
              party: 0,
              number: 0,
              cameAt: 0,
              places: 0,
              open: 0,
              revision: 0,
            },
          );
        },
      );

      await t.test(
        'ADOPT-4: a first day that is still to come is in the way of no payment',
        async () => {
          const at = randomUUID();
          const own = (local: string) => `${NS}:field.legal_entity_${local}`;
          await w.g.done('legal_entity_create', {
            recordId: at,
            relations: {},
            values: {
              [own('code')]: 'TOCOME',
              [own('name')]: 'Harbour to come',
              [own('is_default')]: false,
              [own('status')]: `${NS}:option.legal_entity_status_active`,
            },
          });
          await w.openBooks(at, firstOf(2));
          const paper = await w.invoice(customer, '500', at);
          const told = async () =>
            (await w.review(paper, { company: at }))?.refused;
          assert.equal(await told(), null);
          await w.asOwner(
            'SELECT north_star_internal.ledger_set_books_start($1,$2)',
            [at, firstOf(-1)],
          );
          // It is an older paper now, until it is brought into the books.
          assert.equal(await told(), 'pay.books');
        },
      );

      for (const declared of [NORTH_PAY, SOUTH_MONEY])
        await t.test(
          `${declared.transport.connectorId}: 200.00 of 500.00, paid, heard once, confirmed once`,
          async () => {
            const at = await w.connect(new StandInService(declared));
            const paper = await w.invoice(customer, '500');
            const id = await w.open(at, paper, 20000);
            await w.work(at.there);
            const standing = await w.link(id);
            assert.equal(standing.state, 'open');
            assert.ok(
              standing.page?.startsWith(`https://${declared.pageHosts[0]!}/`),
            );
            const page = await pageOf(at, id);
            assert.equal(page.amount, 20000n);
            assert.match(page.words, /^Harbour Works, MI/u);
            const made = at.there.pay(page, { fee: 610n });
            const message = at.there.tell(made);
            assert.deepEqual(
              await Promise.all([1, 2, 3].map(() => w.tell(at, message))),
              ['kept', 'kept', 'kept'],
            );
            // Heard only: it is not said to be there, and the paper is taken up all the same.
            assert.equal((await w.review(paper))?.free, 30000);
            await Promise.all([w.work(at.there), w.work(at.there)]);
            assert.equal((await w.link(id)).state, 'paid');
            const mine = (await w.payments()).filter(
              (one) => one.link_id === id,
            );
            assert.deepEqual(
              mine.map(
                ({ state, amount, currency, trial, differs, reference }) => [
                  state,
                  amount,
                  currency,
                  trial,
                  differs,
                  reference,
                ],
              ),
              [['confirmed', '20000', 'CAD', false, null, made.id]],
            );
            // The rest, and no more, can be asked for.
            assert.equal((await w.review(paper))?.came, 20000);
            await assert.rejects(
              w.open(at, paper, 30001),
              refused('pay.more: 30000 0 20000'),
            );
            await w.open(at, paper, 30000);
            await w.work(at.there);
          },
        );

      await t.test(
        'paid at night and not booked: nobody asks for it again',
        async () => {
          const at = await w.connect();
          const paper = await w.invoice(customer, '500');
          const id = await w.open(at, paper, 50000);
          await w.work(at.there);
          await assert.rejects(
            w.open(at, paper, 1),
            refused('pay.more: 0 50000 0'),
          );
          at.there.pay(await pageOf(at, id));
          // No message came at all: the daily round finds it.
          await w.work(at.there);
          assert.equal((await w.link(id)).state, 'open');
          await w.wait(1);
          await w.work(at.there);
          assert.equal((await w.link(id)).state, 'paid');
          await assert.rejects(
            w.open(at, paper, 50000),
            refused('pay.more: 0 0 50000'),
          );
        },
      );

      await t.test(
        'two people ask at once: together never more than is left',
        async () => {
          const at = await w.connect();
          const paper = await w.invoice(customer, '500');
          const revision = (await w.review(paper))!.revision;
          const asked = await Promise.allSettled(
            [1, 2, 3, 4].map(() => w.open(at, paper, 30000, { revision })),
          );
          assert.equal(
            asked.filter(({ status }) => status === 'fulfilled').length,
            1,
          );
          assert.equal((await w.review(paper))?.asked, 30000);
          // The same form twice is one link; the same key for something else is refused.
          const key = randomUUID();
          const first = await w.open(at, paper, 10000, { key });
          assert.equal(await w.open(at, paper, 10000, { key }), first);
          await assert.rejects(
            w.open(at, paper, 5000, { key }),
            refused('pay.requestConflict'),
          );
          await w.work(at.there);
        },
      );

      await t.test(
        'a link that was ended counts until the service says closed',
        async () => {
          const at = await w.connect();
          const paper = await w.invoice(customer, '500');
          const end = (link: string) =>
            w.asPerson<{ said: string }>(
              'SELECT platform.pay_link_end($1,$2) AS said',
              [COMPANY, link],
            );
          const never = await w.open(at, paper, 50000);
          assert.equal((await end(never))[0]!.said, 'closed');
          assert.equal((await w.review(paper))?.free, 50000);
          const id = await w.open(at, paper, 50000);
          await w.work(at.there);
          at.there.away = true;
          assert.equal((await end(id))[0]!.said, 'open');
          await w.work(at.there);
          assert.equal((await w.link(id)).trouble, 'away');
          await assert.rejects(w.open(at, paper, 50000), refused('pay.more'));
          at.there.away = false;
          await w.wait(1);
          await w.work(at.there);
          assert.equal((await w.link(id)).state, 'closed');
          assert.equal((await w.review(paper))?.free, 50000);
          // Somebody paid while it was being ended: that is a payment that came.
          const late = await w.open(at, paper, 50000);
          await w.work(at.there);
          at.there.pay(await pageOf(at, late));
          await end(late);
          await w.work(at.there);
          assert.equal((await w.link(late)).state, 'paid');
          assert.equal((await w.review(paper))?.came, 50000);
        },
      );

      await t.test('an answer that was lost opens no second page', async () => {
        const at = await w.connect();
        const paper = await w.invoice(customer, '500');
        // Nothing else is left to ask, so the lost answer is this one.
        await w.work(at.there);
        const id = await w.open(at, paper, 50000);
        at.there.loseAnswer = true;
        await w.work(at.there);
        assert.equal((await w.link(id)).state, 'waiting');
        await w.wait(1);
        await w.work(at.there);
        assert.equal((await w.link(id)).state, 'open');
        assert.equal(
          [...at.there.pages.values()].filter(({ key }) => key === id).length,
          1,
        );
      });

      await t.test('the paper changes: the link ends by itself', async () => {
        const at = await w.connect();
        const paper = await w.invoice(customer, '500');
        const id = await w.open(at, paper, 50000);
        await w.work(at.there);
        const table = w.table(PAPER);
        const balance = table.column(
          w.storage.entities
            .find(({ entityId }) => entityId === PAPER)!
            .columns.map(({ canonicalFieldId }) => canonicalFieldId)
            .find((field) => field.endsWith('_balance'))!,
        );
        const client = await w.pool.connect();
        try {
          await client.query("SET session_replication_role = 'replica'");
          await client.query(
            `UPDATE ${table.name} SET ${balance} = 300 WHERE record_id = $1`,
            [paper],
          );
        } finally {
          await client.query("SET session_replication_role = 'origin'");
          client.release();
        }
        await w.work(at.there);
        const standing = await w.link(id);
        assert.deepEqual(
          [standing.state, standing.end_why],
          ['closed', 'less'],
        );
      });

      await t.test(
        'a message is refused, kept, or changes nothing by itself',
        async () => {
          const at = await w.connect();
          const other = await w.connect();
          const paper = await w.invoice(customer, '500');
          const id = await w.open(at, paper, 50000);
          await w.work(at.there);
          const page = await pageOf(at, id);
          const invented = {
            id: `py_${randomBytes(8).toString('hex')}`,
            page: page.id,
            amount: 50000n,
            currency: 'CAD',
          };
          const before = (await w.payments()).length;
          const say = (message = at.there.tell(invented), to = at.id) =>
            w.hear()(to, message.headers, message.body);
          // Wrong key, the key of another connection, old, too long, not there.
          assert.equal(
            await say(at.there.tell(invented, { key: 'guess' })),
            'refused',
          );
          assert.equal(
            await say(at.there.tell(invented, { key: other.there.signingKey })),
            'refused',
          );
          assert.equal(
            await say(at.there.tell(invented, { sent: Date.now() - 301_000 })),
            'refused',
          );
          assert.equal(
            await say({ headers: {}, body: Buffer.alloc(70_000, 32) }),
            'refused',
          );
          assert.equal(
            await say(at.there.tell(invented), randomUUID()),
            'refused',
          );
          assert.equal(await say(at.there.tell(invented), 'x'), 'refused');
          await w.counted();
          const [knocks] = await w.asOwner<{
            refused: string;
            at_other: string;
          }>(
            'SELECT refused::text, coalesce((SELECT refused::text FROM platform.pay_knocks WHERE connection_id=$2), 0::text) AS at_other FROM platform.pay_knocks WHERE connection_id=$1',
            [at.id, other.id],
          );
          assert.deepEqual(knocks, { refused: '3', at_other: '0' });
          // Well signed, and the service knows nothing of it: it is never offered.
          assert.equal(await say(), 'kept');
          await w.work(at.there);
          assert.equal((await w.link(id)).state, 'open');
          assert.equal((await w.payments()).length, before);
          // A payment nobody here asked for: confirmed, and of no paper.
          const loose = at.there.payWithoutPage(1234n, 'CAD');
          at.there.pages.set(loose.id, {
            id: loose.id,
            key: 'x',
            amount: 1234n,
            currency: 'CAD',
            words: 'x',
            until: new Date(Date.now() + 1e9),
            state: 'paid',
          });
          Object.assign(loose, { page: loose.id });
          assert.equal(await say(at.there.tell(loose)), 'kept');
          await w.work(at.there);
          const found = (await w.payments()).filter(
            ({ reference, about }) =>
              reference === loose.id && about === 'payment',
          );
          assert.deepEqual(
            found.map(({ state, link_id, amount }) => [state, link_id, amount]),
            [['confirmed', null, '1234']],
          );
        },
      );

      await t.test(
        'two different messages with one number, and an amount that differs',
        async () => {
          const at = await w.connect(new StandInService(SOUTH_MONEY));
          const paper = await w.invoice(customer, '500');
          const id = await w.open(at, paper, 50000);
          await w.work(at.there);
          const made = at.there.pay(await pageOf(at, id));
          await w.tell(
            at,
            at.there.tell(made, { number: 'one', amount: 40000n }),
          );
          await w.tell(at, at.there.tell(made, { number: 'one' }));
          await w.work(at.there);
          const [one] = (await w.payments()).filter(
            ({ link_id }) => link_id === id,
          );
          assert.deepEqual(
            [one!.state, one!.amount, one!.differs],
            ['confirmed', '50000', 'messages'],
          );
        },
      );

      await t.test(
        'a trial or another account is never shown to a payer',
        async () => {
          for (const odd of [
            (there: StandInService) => {
              there.trial = true;
            },
            (there: StandInService) => {
              there.account = 'somebody-else';
            },
          ]) {
            const at = await w.connect();
            const paper = await w.invoice(customer, '500');
            odd(at.there);
            const id = await w.open(at, paper, 50000);
            await w.work(at.there);
            const standing = await w.link(id);
            assert.deepEqual(
              [standing.state, standing.end_why],
              ['closed', 'differs'],
            );
          }
        },
      );

      await t.test(
        'paid twice on one link: both stand, and the paper is not asked again',
        async () => {
          const at = await w.connect();
          const paper = await w.invoice(customer, '500');
          const id = await w.open(at, paper, 20000);
          await w.work(at.there);
          const page = await pageOf(at, id);
          at.there.pay(page);
          await w.tell(at, at.there.tell(at.there.pay(page)));
          await w.work(at.there);
          assert.equal(
            (await w.payments()).filter(
              ({ link_id, state }) => link_id === id && state === 'confirmed',
            ).length,
            2,
          );
          assert.equal((await w.review(paper))?.free, 10000);
        },
      );

      await t.test('money on its way is neither taken nor gone', async () => {
        const at = await w.connect();
        const paper = await w.invoice(customer, '500');
        const id = await w.open(at, paper, 50000);
        await w.work(at.there);
        const page = await pageOf(at, id);
        const slow = at.there.pay(page, { state: 'pending' });
        await w.wait(1);
        await w.work(at.there);
        assert.equal((await w.link(id)).state, 'open');
        assert.equal((await w.review(paper))?.free, 0);
        // It failed, and the page takes money again: the link still counts.
        slow.state = 'failed';
        page.state = 'open';
        await w.wait(1);
        await w.work(at.there);
        assert.equal((await w.link(id)).state, 'open');
        assert.deepEqual(
          [(await w.review(paper))?.asked, (await w.review(paper))?.came],
          [50000, 0],
        );
        at.there.pay(page);
        await w.wait(1);
        await w.work(at.there);
        assert.equal((await w.link(id)).state, 'paid');
        assert.equal((await w.review(paper))?.came, 50000);
      });

      await t.test(
        'ending the connection closes its pages first, and a payment meanwhile is kept',
        async () => {
          const at = await w.connect();
          const [one, two] = [
            await w.invoice(customer, '500'),
            await w.invoice(customer, '80'),
          ];
          const paid = await w.open(at, one, 50000);
          const free = await w.open(at, two, 8000);
          await w.work(at.there);
          const revision = async () =>
            (
              await w.asOwner<{ r: string }>(
                'SELECT revision::text AS r FROM platform.connections WHERE connection_id=$1',
                [at.id],
              )
            )[0]!.r;
          const status = async () =>
            (
              await w.asOwner<{ s: string; keys: string }>(
                'SELECT status AS s, (SELECT count(*)::text FROM platform.connection_secret_slots x WHERE x.connection_id=c.connection_id AND retired_at IS NULL) AS keys FROM platform.connections c WHERE connection_id=$1',
                [at.id],
              )
            )[0]!;
          await assert.rejects(
            w.asPerson(
              "SELECT platform.connection_set_status($1,$2,'revoked',$3)",
              [COMPANY, at.id, await revision()],
            ),
            refused('pay.pagesOpen'),
          );
          at.there.away = true;
          const end = async (knowingly: boolean) =>
            (
              await w.asPerson<{ said: string }>(
                'SELECT platform.pay_connection_end($1,$2,$3,$4) AS said',
                [COMPANY, at.id, await revision(), knowingly],
              )
            )[0]!.said;
          assert.equal(await end(false), 'closing');
          await assert.rejects(
            w.open(at, await w.invoice(customer, '10'), 1000),
            refused('pay.connection'),
          );
          await w.work(at.there);
          assert.deepEqual(await status(), { s: 'active', keys: '2' });
          const money = at.there.pay(await pageOf(at, paid));
          at.there.away = false;
          await w.wait(1);
          await w.work(at.there);
          assert.equal((await w.link(paid)).state, 'paid');
          assert.equal((await w.link(free)).state, 'closed');
          assert.equal((await w.review(one))?.came, 50000);
          // Its pages are closed, and the money it took is not paid out yet: it goes on.
          assert.deepEqual(await status(), { s: 'active', keys: '2' });
          assert.equal(await end(false), 'closing');
          await assert.rejects(
            w.asPerson(
              "SELECT platform.connection_set_status($1,$2,'revoked',$3)",
              [COMPANY, at.id, await revision()],
            ),
            refused('pay.payoutsToCome'),
          );
          // Only its payouts are asked for: not what somebody pays there without us.
          const loose = at.there.payWithoutPage(700n, 'CAD');
          await w.tell(at, at.there.tell(loose));
          at.there.asked.length = 0;
          await w.wait(1, at);
          await w.work(at.there);
          assert.deepEqual([...new Set(at.there.asked)], ['payouts']);
          at.there.payOut([money]);
          await w.wait(1, at);
          await w.work(at.there);
          assert.deepEqual(await status(), { s: 'revoked', keys: '0' });
          assert.equal(
            await w.tell(
              at,
              at.there.tell({
                id: 'x',
                page: 'y',
                amount: 1n,
                currency: 'CAD',
              }),
            ),
            'refused',
          );
        },
      );

      await t.test(
        'the owner may end it knowingly while the service is away',
        async () => {
          const at = await w.connect();
          const paper = await w.invoice(customer, '500');
          await w.open(at, paper, 50000);
          await w.work(at.there);
          at.there.away = true;
          const [{ r }] = (await w.asOwner<{ r: string }>(
            'SELECT revision::text AS r FROM platform.connections WHERE connection_id=$1',
            [at.id],
          )) as [{ r: string }];
          const [said] = await w.asPerson<{ said: string }>(
            'SELECT platform.pay_connection_end($1,$2,$3,true) AS said',
            [COMPANY, at.id, r],
          );
          assert.equal(said!.said, 'ended');
          // What it left stays said: one page, and no money that came.
          const [left] = await w.asPerson<{ told: Record<string, unknown> }>(
            'SELECT platform.pay_connection_end_review($1,$2) AS told',
            [COMPANY, at.id],
          );
          assert.deepEqual(
            [left!.told.stands, left!.told.pages, left!.told.stays],
            ['ended', [{ currency: 'CAD', count: 1, amount: '50000' }], []],
          );
          // Nobody can be asked there any more, so it counts until its last day.
          assert.equal((await w.review(paper))?.free, 0);
          await w.wait(8);
          assert.equal((await w.review(paper))?.free, 50000);
          // The program asks there no more.
          await w.work(at.there);
          assert.deepEqual(
            await w.asOwner(
              'SELECT state, next_at FROM platform.pay_links WHERE connection_id=$1',
              [at.id],
            ),
            [{ state: 'open', next_at: null }],
          );
        },
      );

      await t.test(
        'the owner goes on knowingly while money of it is not paid out: which payments stay, and how much',
        async () => {
          const at = await w.connect(new StandInService(SOUTH_MONEY));
          const loose = at.there.payWithoutPage(80000n, 'CAD');
          await w.tell(at, at.there.tell(loose));
          await w.work(at.there);
          const review = async () =>
            (
              await w.asPerson<{
                told: { stands: string; revision: number; stays: unknown };
              }>('SELECT platform.pay_connection_end_review($1,$2) AS told', [
                COMPANY,
                at.id,
              ])
            )[0]!.told;
          const end = async (knowingly: boolean) =>
            (
              await w.asPerson<{ said: string }>(
                'SELECT platform.pay_connection_end($1,$2,$3,$4) AS said',
                [COMPANY, at.id, (await review()).revision, knowingly],
              )
            )[0]!.said;
          const stays = [{ currency: 'CAD', count: 1, amount: '80000' }];
          assert.equal(await end(false), 'closing');
          assert.deepEqual((await review()).stays, stays);
          assert.equal(await end(true), 'ended');
          const after = await review();
          assert.deepEqual([after.stands, after.stays], ['ended', stays]);
          // Whoever may not make connections reads nothing of it.
          await assert.rejects(
            w.asPerson(
              'SELECT platform.pay_connection_end_review($1,$2)',
              [COMPANY, at.id],
              'buyer',
            ),
            refused('connection.denied'),
          );
        },
      );

      for (const declared of [NORTH_PAY, SOUTH_MONEY])
        await t.test(
          `${declared.transport.connectorId}: three payments and their fees in one payout, asked for every day, kept once`,
          async () => {
            const at = await w.connect(new StandInService(declared));
            const paid = (
              [
                [50000n, 1480n],
                [20000n, 610n],
                [80000n, 2320n],
              ] as const
            ).map(([amount, fee]) =>
              Object.assign(at.there.payWithoutPage(amount, 'CAD'), { fee }),
            );
            const made = at.there.payOut(paid);
            // No message came: the days' round finds it, and its payments by it.
            await w.work(at.there);
            const [one, ...others] = await w.payouts(at);
            assert.deepEqual(others, []);
            assert.deepEqual(one, {
              reference: made.id,
              state: 'sent',
              net: '145590',
              currency: 'CAD',
              trial: false,
              differs: null,
              parts: [
                'payment 50000 1480',
                'payment 20000 610',
                'payment 80000 2320',
              ],
            });
            const known = async () =>
              (await w.payments())
                .filter(({ reference }) =>
                  paid.some(({ id }) => id === reference),
                )
                .map(({ state, amount }) => [state, amount]);
            const all = [
              ['confirmed', '50000'],
              ['confirmed', '20000'],
              ['confirmed', '80000'],
            ];
            assert.deepEqual((await known()).sort(), all.sort());
            // Every day it is read again, and it stays one.
            at.there.asked.length = 0;
            await w.wait(1, at);
            await w.work(at.there);
            assert.equal(at.there.asked.length, 2, at.there.asked.join());
            assert.deepEqual(await w.payouts(at), [one]);
            assert.deepEqual((await known()).sort(), all.sort());
            // The same parts in another order, and the day of arrival put right: it is the same payout.
            made.parts.reverse();
            made.at = new Date(made.at.getTime() + 3_600_000);
            await w.wait(1, at);
            await w.work(at.there);
            assert.deepEqual(await w.payouts(at), [one]);
            // Then the service says something else: the first word stands, a person looks.
            made.parts[0]!.fee += 1n;
            made.net -= 1n;
            await w.wait(1, at);
            await w.work(at.there);
            assert.deepEqual(await w.payouts(at), [
              { ...one, differs: 'later' },
            ]);
          },
        );

      await t.test(
        'a payout that does not add up, or holds what nobody knows, waits',
        async () => {
          const said = async (
            make: (at: Connected) => void,
            expected: Readonly<Record<string, unknown>>,
          ) => {
            const at = await w.connect();
            make(at);
            await w.work(at.there);
            const [one] = await w.payouts(at);
            for (const [name, value] of Object.entries(expected))
              assert.equal(one![name as keyof typeof one], value, name);
            return at;
          };
          const one = (at: Connected, amount = 50000n, currency = 'CAD') =>
            Object.assign(at.there.payWithoutPage(amount, currency), {
              fee: 1480n,
            });
          await said((at) => at.there.payOut([one(at)], [], { net: 48521n }), {
            differs: 'sum',
            net: '48521',
          });
          await said(
            (at) =>
              at.there.payOut([one(at)], [{ kind: 'held', gross: -5000n }]),
            { differs: 'held', net: '43520' },
          );
          await said(
            (at) =>
              at.there.payOut([one(at)], [{ kind: 'other', gross: 700n }]),
            { differs: 'other', net: '49220' },
          );
          await said((at) => at.there.payOut([one(at, 50000n, 'USD')]), {
            differs: 'currency',
          });
          // A return greater than what was paid, and a monthly charge: money goes back.
          await said(
            (at) => {
              const gone = one(at);
              at.there.payOut(
                [one(at, 20000n)],
                [
                  { kind: 'return', of: gone.id, gross: -50000n },
                  { kind: 'charge', gross: -900n },
                ],
              );
            },
            { differs: null, net: '-32380', state: 'sent' },
          );
          await said(
            (at) => {
              at.there.payOut([one(at)]);
              at.there.trial = true;
            },
            { trial: true, state: 'sent' },
          );
          // Of another account: nothing in it is asked for here.
          const before = (await w.payments()).length;
          await said(
            (at) => {
              at.there.payOut([one(at)]);
              at.there.account = 'acct-of-somebody';
            },
            { differs: 'account' },
          );
          assert.equal((await w.payments()).length, before);

          // One payment in two payouts.
          const twice = await w.connect();
          const paid = one(twice);
          twice.there.payOut([paid]);
          await w.work(twice.there);
          twice.there.payOut([paid]);
          await w.wait(1, twice);
          await w.work(twice.there);
          assert.deepEqual(
            (await w.payouts(twice)).map(({ differs }) => differs),
            [null, 'again'],
          );
        },
      );

      await t.test(
        'a payout on its way is asked again, and a message only makes it sooner',
        async () => {
          const at = await w.connect();
          await w.work(at.there);
          const made = at.there.payOut([at.there.payWithoutPage(3000n, 'CAD')]);
          made.state = 'pending';
          await w.work(at.there);
          assert.deepEqual(await w.payouts(at), []);
          assert.equal(
            await w.tell(
              at,
              at.there.tell(
                { id: made.id, page: null, amount: made.net, currency: 'CAD' },
                { what: 'payout.paid' },
              ),
            ),
            'kept',
          );
          await w.work(at.there);
          const states = async () =>
            (await w.payouts(at)).map(({ state, parts }) => [
              state,
              parts.length,
            ]);
          assert.deepEqual(await states(), [['heard', 0]]);
          made.state = 'sent';
          await w.wait(1, at);
          await w.work(at.there);
          assert.deepEqual(await states(), [['sent', 1]]);
          // The service is away for the round: it is asked again later, and nothing is lost.
          at.there.away = true;
          await w.wait(1, at);
          await w.work(at.there);
          at.there.away = false;
          at.there.payOut([at.there.payWithoutPage(4000n, 'CAD')]);
          await w.wait(1, at);
          await w.work(at.there);
          assert.deepEqual(await states(), [
            ['sent', 1],
            ['sent', 1],
          ]);
        },
      );

      await t.test(
        'another company sees and gets nothing, whatever it names',
        async () => {
          const at = await w.connect();
          const paper = await w.invoice(customer, '500');
          const id = await w.open(at, paper, 50000);
          const elsewhere = randomUUID();
          assert.equal(
            await w
              .review(paper, { company: elsewhere })
              .then((one) => one?.refused ?? null),
            'pay.changed',
          );
          await assert.rejects(
            w.open(at, paper, 1, { company: elsewhere, revision: 1 }),
            refused('pay.changed'),
          );
          await assert.rejects(
            w.asPerson('SELECT platform.pay_link_end($1,$2)', [elsewhere, id]),
            refused('pay.unavailable'),
          );
          assert.equal((await w.link(id)).state, 'waiting');
          await w.work(at.there);
        },
      );

      await t.test(
        'each login has its own few words and no table',
        async () => {
          const tryAs = (login: keyof typeof w.logins, sql: string) =>
            w.logins[login].query(sql).then(() => 'did it', refusal);
          for (const login of ['runtime', 'worker', 'listener'] as const)
            for (const table of [
              'pay_links',
              'pay_payments',
              'pay_knocks',
              'pay_payouts',
              'pay_payout_parts',
              'connection_secret_slots',
            ])
              assert.match(
                await tryAs(login, `SELECT * FROM platform.${table}`),
                /permission denied/u,
              );
          const id = randomUUID();
          for (const sql of [
            `SELECT platform.pay_message_put('${id}','1','${'a'.repeat(64)}','v1','{}')`,
            `SELECT * FROM platform.pay_listen_key('${id}')`,
            `SELECT platform.pay_message_refused('${id}')`,
          ])
            for (const login of ['runtime', 'worker'] as const)
              assert.match(await tryAs(login, sql), /permission denied/u);
          for (const login of ['runtime', 'listener'] as const) {
            assert.match(
              await tryAs(login, 'SELECT platform.pay_work_next()'),
              /permission denied/u,
            );
            assert.match(
              await tryAs(login, `SELECT platform.pay_work_told('${id}','{}')`),
              /permission denied/u,
            );
          }
          assert.match(
            await tryAs(
              'listener',
              `SELECT * FROM platform.connection_secret_read('${id}','${id}','calling')`,
            ),
            /permission denied/u,
          );
          // The worker opens the calling key and never the one that checks messages.
          const at = await w.connect();
          const client = await w.logins.worker.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
              [w.tenantId, w.environmentId],
            );
            const read = async (slot: string) =>
              (
                await client.query(
                  'SELECT * FROM platform.connection_secret_read($1,$2,$3)',
                  [COMPANY, at.id, slot],
                )
              ).rowCount;
            assert.deepEqual(
              [await read('calling'), await read('signing')],
              [1, 0],
            );
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        },
      );

      await t.test(
        'what was asked and confirmed stands, also for the owner of the tables',
        async () => {
          for (const sql of [
            'UPDATE platform.pay_links SET amount = amount + 1',
            'DELETE FROM platform.pay_links',
            "UPDATE platform.pay_payments SET amount = 1 WHERE state = 'confirmed'",
            'DELETE FROM platform.pay_payments',
            "UPDATE platform.pay_payouts SET net = net + 1 WHERE state = 'sent'",
            'DELETE FROM platform.pay_payouts',
            'UPDATE platform.pay_payout_parts SET fee = 0',
            'DELETE FROM platform.pay_payout_parts',
            "UPDATE platform.connections SET takes_payments_in = '{USD}' WHERE takes_payments_in IS NOT NULL",
          ])
            await assert.rejects(
              w.pool.query(sql),
              /pay\.(rowsStand|connectionStands)/u,
            );
        },
      );
    });
  },
);
