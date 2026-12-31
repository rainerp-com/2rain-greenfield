/**
 * PAY-ONLINE-1: the contract of a service that takes payments, asked of two made-up
 * services that name, write and sign everything differently.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  amountFor,
  at,
  messageIsSigned,
  minorOf,
  paymentService,
  type PaymentService,
  readMessage,
} from '../../packages/postgres-provider/src/payment-service.js';
import { paymentServices } from '../../packages/postgres-provider/src/payment-worker.js';
import {
  NORTH_PAY,
  placesOf,
  SOUTH_MONEY,
  StandInService,
} from '../helpers/payment-stand-ins.js';

const NOW = Date.parse('2027-05-03T16:00:00Z');
const asService = (stand: StandInService): PaymentService =>
  paymentService({
    service: stand.service,
    transport: stand,
    connection: { connectorId: stand.service.transport.connectorId },
    correlationId: 'test',
    placesOf,
  });
const asked = (amount = '50000', currency = 'CAD') => ({
  amount,
  currency,
  words: 'Harbour Works, INV-000012',
  key: randomUUID(),
  until: new Date(NOW + 5 * 86_400_000).toISOString(),
});
void test('a service has to say on which page a payment was made, whatever its messages are about', () => {
  assert.equal(paymentServices([NORTH_PAY, SOUTH_MONEY]).size, 2);
  const silent = (service: typeof SOUTH_MONEY) => {
    const { page, ...payment } = service.payment;
    assert.ok(page === undefined || page.length > 0);
    return { ...service, payment };
  };
  // Also where its messages name the page: by a payout a payment comes without a message.
  for (const service of [SOUTH_MONEY, NORTH_PAY])
    assert.throws(
      () => paymentServices([silent(service)]),
      new RegExp(
        `${service.transport.connectorId} never says on which page a payment was made`,
        'u',
      ),
    );
});
const code = (expected: string) => (error: unknown) =>
  error instanceof Error && error.message === expected;

for (const declared of [NORTH_PAY, SOUTH_MONEY]) {
  const name = declared.transport.connectorId;
  const stand = () => new StandInService(declared, () => NOW);

  void test(`${name}: a page is opened once for a key, paid, and found again`, async () => {
    const there = stand();
    const service = asService(there);
    const wanted = asked();
    const page = await service.open(wanted);
    assert.equal(page.state, 'open');
    assert.equal((await service.open(wanted)).reference, page.reference);
    assert.equal(there.pages.size, 1);
    assert.equal((await service.byKey(wanted.key))?.reference, page.reference);
    assert.equal(await service.byKey(randomUUID()), null);
    const made = there.pay(there.pages.get(page.reference)!, { fee: 1480n });
    const found = await service.page(page.reference);
    assert.equal(found?.state, 'paid');
    assert.deepEqual(found?.payments, [
      {
        reference: made.id,
        state: 'taken',
        amount: '50000',
        currency: 'CAD',
        at: '2027-05-03T16:00:00.000Z',
        account: there.account,
        trial: false,
        fee: '1480',
        returns: [],
        page: declared.payment.page === undefined ? null : page.reference,
      },
    ]);
    assert.deepEqual(await service.payment(made.id), found?.payments[0]);
  });

  void test(`${name}: ending a page says closed, or that it was paid`, async () => {
    const there = stand();
    const service = asService(there);
    const free = await service.open(asked());
    assert.equal((await service.end(free.reference))?.state, 'closed');
    const taken = await service.open(asked());
    there.pay(there.pages.get(taken.reference)!);
    const late = await service.end(taken.reference);
    assert.equal(late?.state, 'paid');
    assert.equal(late?.payments.length, 1);
    there.pages.clear();
    assert.equal(await service.end(free.reference), null);
  });

  void test(`${name}: a currency without cents, and an amount it cannot have`, async () => {
    const there = stand();
    const service = asService(there);
    const page = await service.open(asked('16800', 'JPY'));
    assert.equal(there.pages.get(page.reference)?.amount, 16800n);
    const before = there.asked.length;
    await assert.rejects(service.open(asked('100', 'XXX')), code('pay.amount'));
    assert.equal(there.asked.length, before);
  });

  void test(`${name}: only what was signed with its key just now is read`, () => {
    const there = stand();
    const told = there.tell({
      id: 'x',
      page: null,
      amount: 50000n,
      currency: 'CAD',
    });
    const signed = (
      message = told,
      { key = there.signingKey, now = NOW } = {},
    ) => messageIsSigned(declared, key, message.headers, message.body, now);
    assert.equal(signed(), true);
    assert.equal(signed(told, { key: 'another' }), false);
    assert.equal(signed(told, { now: NOW + 5 * 60_000 }), true);
    assert.equal(signed(told, { now: NOW + 5 * 60_000 + 1_000 }), false);
    assert.equal(signed(told, { now: NOW - 5 * 60_000 - 1_000 }), false);
    assert.equal(signed({ ...told, headers: {} }), false);
    const changed = Buffer.from(told.body);
    changed[changed.length - 2] = changed[changed.length - 2]! ^ 1;
    assert.equal(signed({ ...told, body: changed }), false);
    // A new time on an old signature.
    const later = there.tell(
      { id: 'x', page: null, amount: 1n, currency: 'CAD' },
      { sent: NOW + 60_000 },
    );
    assert.equal(signed({ body: told.body, headers: later.headers }), false);
    assert.equal(signed({ ...told, body: Buffer.alloc(65_537, 32) }), false);
    assert.equal(signed({ ...told, body: Buffer.alloc(0) }), false);
  });

  void test(`${name}: of a message only the fixed fields are kept`, () => {
    const there = stand();
    const made = there.payWithoutPage(50000n, 'CAD');
    const read = readMessage(declared, there.tell(made).body, placesOf);
    assert.deepEqual(read.kept, {
      kind: 'paid',
      about: declared.message.about,
      reference: made.id,
      account: there.account,
      trial: false,
      amount: '50000',
      currency: 'CAD',
    });
    assert.doesNotMatch(JSON.stringify(read), /Ada|example\.test/u);
    assert.equal(
      readMessage(
        declared,
        there.tell(made, { what: 'something.new' }).body,
        placesOf,
      ).kept.kind,
      'other',
    );
    // A word that every object has is no kind.
    assert.equal(
      readMessage(
        declared,
        there.tell(made, { what: 'constructor' }).body,
        placesOf,
      ).kept.kind,
      'other',
    );
    there.trial = true;
    assert.equal(
      readMessage(declared, there.tell(made).body, placesOf).kept.trial,
      true,
    );
    for (const broken of ['', '{', '[]', 'null', '{"id":{}}'])
      assert.throws(
        () => readMessage(declared, Buffer.from(broken), placesOf),
        code('pay.message'),
      );
  });

  void test(`${name}: a payout is told whole, part by part, to the cent`, async () => {
    const there = stand();
    const service = asService(there);
    const paid = [
      [50000n, 1480n],
      [20000n, 610n],
      [80000n, 2320n],
    ].map(([amount, fee]) => {
      const one = there.payWithoutPage(amount!, 'CAD');
      one.fee = fee!;
      return one;
    });
    const made = there.payOut(paid);
    assert.deepEqual(await service.payouts('2027-05-01T00:00:00Z'), [made.id]);
    assert.deepEqual(await service.payouts('2027-05-04T00:00:00Z'), []);
    const told = await service.payout(made.id);
    assert.equal(told?.net, '145590');
    assert.deepEqual(
      told?.parts.map(({ kind, reference, gross, fee }) => [
        kind,
        reference,
        gross,
        fee,
      ]),
      [
        ['payment', paid[0]!.id, '50000', '1480'],
        ['payment', paid[1]!.id, '20000', '610'],
        ['payment', paid[2]!.id, '80000', '2320'],
      ],
    );
    // More given back than paid, a charge of no payment, and a word nobody knows.
    const back = there.payOut(
      [paid[1]!],
      [
        { kind: 'return', of: paid[0]!.id, gross: -50000n, fee: 1500n },
        { kind: 'charge', gross: -1000n },
        { kind: 'other', gross: 5n },
      ],
    );
    const odd = await service.payout(back.id);
    assert.equal(
      odd?.net,
      (20000n - 610n - 50000n - 1500n - 1000n + 5n).toString(),
    );
    assert.deepEqual(
      odd?.parts.map(({ kind, of, gross }) => [kind, of, gross]),
      [
        ['payment', null, '20000'],
        ['return', paid[0]!.id, '-50000'],
        ['charge', null, '-1000'],
        ['other', null, '5'],
      ],
    );
    assert.equal(await service.payout(paid[0]!.id), null);
    if (declared.payout.more !== undefined) {
      there.twist = (_, answer) => ({ ...(answer as object), has_more: true });
      await assert.rejects(
        service.payouts('2027-05-01T00:00:00Z'),
        code('pay.answer'),
      );
    }
  });

  void test(`${name}: what went back is told each time apart, and never more than came`, async () => {
    const there = stand();
    const service = asService(there);
    const paid = there.payWithoutPage(50000n, 'CAD');
    there.giveBack(paid, 20000n);
    there.giveBack(paid, 10000n);
    const told = await service.payment(paid.id);
    assert.deepEqual(
      told?.returns,
      paid.back.map(({ id, amount }) => ({
        reference: id,
        amount: amount.toString(),
      })),
    );
    assert.equal(told?.state, 'taken');
    there.giveBack(paid, 20001n);
    await assert.rejects(service.payment(paid.id), code('pay.answer'));
    paid.back.pop();
    paid.back.push(paid.back[0]!);
    await assert.rejects(service.payment(paid.id), code('pay.answer'));
    paid.back.pop();
    paid.back.push({ ...paid.back[0]!, id: `${paid.id}00`, amount: 0n });
    await assert.rejects(service.payment(paid.id), code('pay.answer'));
  });

  void test(`${name}: an answer against the contract is no answer`, async () => {
    const there = stand();
    const service = asService(there);
    const page = await service.open(asked());
    const twist = (change: (answer: Record<string, unknown>) => void) => {
      there.twist = (_, answer) => {
        const copy = structuredClone(answer) as Record<string, unknown>;
        change(copy);
        return copy;
      };
    };
    const { address, reference, state, account } = declared.page;
    const set = (place: string, value: unknown) =>
      twist((answer) => {
        const names = place.split('.');
        const last = names.pop()!;
        (at(answer, names.join('.')) as Record<string, unknown>)[last] = value;
      });
    const host = declared.pageHosts[0]!;
    for (const elsewhere of [
      `http://${host}/x`,
      `https://${host}.evil.test/x`,
      `https://${host}:8443/x`,
      `https://ada@${host}/x`,
      'javascript:alert(1)',
      '',
      null,
    ]) {
      set(address, elsewhere);
      await assert.rejects(service.page(page.reference), code('pay.page'));
    }
    set(reference, 'pg_0000000000000000');
    await assert.rejects(service.page(page.reference), code('pay.answer'));
    set(state, 'unheard-of');
    await assert.rejects(service.page(page.reference), code('pay.answer'));
    set(account, undefined);
    await assert.rejects(service.page(page.reference), code('pay.answer'));
    set(declared.page.trial.place, 'maybe-1');
    await assert.rejects(service.page(page.reference), code('pay.answer'));
    there.twist = null;
    there.away = true;
    await assert.rejects(service.page(page.reference), code('pay.away'));
  });
}

void test('an amount is read to the cent or refused, never rounded', () => {
  assert.equal(minorOf('485.20', 'decimal', 2), 48520n);
  assert.equal(minorOf(485.2, 'decimal', 2), 48520n);
  assert.equal(minorOf('485.200', 'decimal', 2), 48520n);
  assert.equal(minorOf(48520, 'minor', 2), 48520n);
  assert.equal(amountFor(5n, 'decimal', 2), '0.05');
  assert.equal(amountFor(48520n, 'decimal', 2), '485.20');
  for (const [value, as] of [
    ['485.205', 'decimal'],
    ['-1.00', 'decimal'],
    ['1e3', 'decimal'],
    ['1,000.00', 'decimal'],
    ['485.20', 'minor'],
    [Number.NaN, 'minor'],
    [null, 'minor'],
    ['', 'decimal'],
  ] as const)
    assert.throws(() => minorOf(value, as, 2), code('pay.amount'));
});
