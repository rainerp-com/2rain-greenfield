import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { chromium } from '@playwright/test';
import { fakeHostedCheckout } from '../../apps/api/src/fake-hosted-checkout.js';
import {
  hostedCardProvider,
  verifyRegisteredHostedCapture,
  fakeHostedVerificationRoute,
  type CardCapture,
} from '../../packages/postgres-provider/src/hosted-card-provider.js';

test('a payer reviews one fixed synthetic checkout and redelivery retains the captured payment', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'hosted-browser-'));
  const provider = hostedCardProvider(
    'fake',
    join(directory, 'acceptance'),
    Date.now,
  );
  const merchant = randomUUID(),
    occurrence = randomUUID();
  const verification = join(directory, 'verification');
  const previous = await fakeHostedVerificationRoute(
    verification,
    merchant,
    'synthetic-1',
  );
  const route = await fakeHostedVerificationRoute(
    verification,
    merchant,
    'synthetic-2',
  );
  const events: CardCapture[] = [];
  const installation = randomUUID();
  const deliveries: CardCapture[] = [];
  const server = fakeHostedCheckout(
    provider,
    async (event) => {
      const { body, signature } = provider.sign(event, route);
      events.push(
        verifyRegisteredHostedCapture(route, body, signature, Date.now()).event,
      );
    },
    {
      installation,
      currencyMinorUnit: async () => 2,
      merchant,
      accept: async (body, signature) => {
        deliveries.push(
          verifyRegisteredHostedCapture(route, body, signature, Date.now())
            .event,
        );
      },
    },
  );
  try {
    assert.throws(
      () => hostedCardProvider('live', directory, Date.now),
      /card.providerUnavailable/u,
    );
    const { session, payment } = await provider.create({
      merchant,
      occurrence,
      providerKey: occurrence,
      minor: 16800,
      currency: 'CAD',
      expires: Date.now() + 3600_000,
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin =
      'http://127.0.0.1:' + String((server.address() as AddressInfo).port);
    const link = origin + (await provider.reveal(merchant, session));
    const browser = await chromium.launch({
      channel: 'chrome',
      headless: true,
    });
    try {
      const page = await browser.newPage();
      await page.goto(link);
      const pay = page.getByRole('button', { name: 'Pay CAD 168.00' });
      assert.equal(await pay.count(), 1);
      assert.equal(events.length, 0, 'opening checkout charged the payer');
      const [posted] = await Promise.all([
        page.waitForResponse(
          (response) => response.request().method() === 'POST',
        ),
        pay.click(),
      ]);
      assert.equal(
        posted.status(),
        200,
        'hosted checkout refused the payer form',
      );
      await page
        .getByRole('heading', { name: 'Fake payment captured' })
        .waitFor();
      await page.goto(link);
      await pay.click();
      await page
        .getByRole('heading', { name: 'Fake payment captured' })
        .waitFor();
      assert.deepEqual(
        events.map((e) => [e.payment, e.minor, e.occurrence]),
        [
          [payment, 16800, occurrence],
          [payment, 16800, occurrence],
        ],
      );
      assert.equal(events[0]!.capturedAt, events[1]!.capturedAt);
      assert.equal(events[0]!.eventId, events[1]!.eventId);
      const event = events[0]!;
      const endpoint = origin + '/capture/' + installation;
      const send = (signed: ReturnType<typeof provider.sign>) =>
        page.request.post(endpoint, {
          data: signed.body,
          headers: { 'x-fake-signature': signed.signature },
        });
      assert.equal(
        (
          await send(
            provider.sign(event, {
              ...route,
              verificationKey: randomBytes(32),
            }),
          )
        ).status(),
        400,
      );
      assert.equal(deliveries.length, 0);
      assert.equal((await send(provider.sign(event, route))).status(), 202);
      assert.deepEqual(deliveries, [event]);
      assert.equal((await send(provider.sign(event, previous))).status(), 202);
      const expired = route.previous!.until;
      const laterProvider = hostedCardProvider(
        'fake',
        join(directory, 'acceptance'),
        () => expired,
      );
      const later = laterProvider.sign(event, previous);
      assert.throws(
        () =>
          verifyRegisteredHostedCapture(
            route,
            later.body,
            later.signature,
            expired,
          ),
        /card.invalidSignature/u,
        'expired signing key authenticated a delivery',
      );
    } finally {
      await browser.close();
    }
  } finally {
    if (server.listening)
      await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(directory, { recursive: true, force: true });
  }
});

test('two merchant routes check their session before capture and retry unacknowledged funds after restart', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'hosted-routes-'));
  let now = Date.now();
  const provider = hostedCardProvider('fake', directory, () => now);
  const merchants = [randomUUID(), randomUUID()];
  const received: CardCapture[] = [];
  let offline = true;
  const checkout = (merchant: string) =>
    fakeHostedCheckout(
      provider,
      async (event) => {
        assert.equal(event.merchant, merchant);
        if (offline) throw new Error('verifier offline');
        received.push(event);
      },
      {
        merchant,
        currencyMinorUnit: async () => 2,
        installation: randomUUID(),
        accept: async () => {},
      },
    );
  const servers = merchants.map(checkout);
  const close = async (server: ReturnType<typeof checkout>) => {
    if (server.listening)
      await new Promise<void>((resolve) => server.close(() => resolve()));
  };
  try {
    for (const [i, server] of servers.entries()) {
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      await provider.registerCheckout(
        merchants[i]!,
        'http://127.0.0.1:' + String((server.address() as AddressInfo).port),
      );
    }
    const links: URL[] = [];
    const sessions: string[] = [];
    for (const merchant of merchants) {
      const { session } = await provider.create({
        merchant,
        occurrence: randomUUID(),
        providerKey: randomUUID(),
        currency: 'CAD',
        minor: 16800,
        expires: now + 3600_000,
      });
      sessions.push(session);
      links.push(new URL(await provider.checkoutUrl(merchant, session)));
    }
    assert.notEqual(links[0]!.origin, links[1]!.origin);
    const wrong = await fetch(links[0]!.origin + links[1]!.pathname, {
      method: 'POST',
    });
    assert.ok(
      !(await readdir(directory)).includes(sessions[1] + '.capture'),
      'wrong merchant route recorded a capture',
    );
    assert.equal(wrong.status, 409);
    assert.equal((await fetch(links[1]!, { method: 'POST' })).status, 200);
    assert.ok((await readdir(directory)).includes(sessions[1] + '.capture'));
    await close(servers[1]!);
    now += 24 * 3600_000;
    offline = false;
    const restarted = hostedCardProvider('fake', directory, () => now);
    const recoveryServer = fakeHostedCheckout(
      restarted,
      async (event) => {
        received.push(event);
      },
      {
        currencyMinorUnit: async () => 2,
        merchant: merchants[1]!,
        installation: randomUUID(),
        accept: async () => {},
      },
    );
    servers.push(recoveryServer);
    recoveryServer.listen(0, '127.0.0.1');
    await once(recoveryServer, 'listening');
    const newOrigin =
      'http://127.0.0.1:' +
      String((recoveryServer.address() as AddressInfo).port);
    await restarted.registerCheckout(merchants[1]!, newOrigin);
    assert.equal(
      new URL(await restarted.checkoutUrl(merchants[1]!, sessions[1]!)).origin,
      newOrigin,
    );
    const deadline = AbortSignal.timeout(10_000);
    while (
      !(await readdir(directory)).includes(sessions[1] + '.ack') &&
      !deadline.aborted
    )
      await delay(25);
    assert.deepEqual(
      received.map((e) => [e.merchant, e.session, e.minor]),
      [[merchants[1], sessions[1], 16800]],
      'expired checkout lost its pending callback',
    );
    let extra = 0;
    await restarted.retryPending(merchants[1]!, async () => {
      extra++;
    });
    assert.equal(extra, 0, 'acknowledged capture retried');
  } finally {
    await Promise.all(servers.map(close));
    await rm(directory, { recursive: true, force: true });
  }
});
