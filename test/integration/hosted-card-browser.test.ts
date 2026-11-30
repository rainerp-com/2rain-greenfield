import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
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
      assert.notEqual(events[0]!.eventId, events[1]!.eventId);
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
