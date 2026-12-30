"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_events_1 = require("node:events");
const promises_1 = require("node:fs/promises");
const node_os_1 = require("node:os");
const promises_2 = require("node:timers/promises");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const fake_hosted_checkout_js_1 = require("../../apps/api/src/fake-hosted-checkout.js");
const hosted_card_provider_js_1 = require("../../packages/postgres-provider/src/hosted-card-provider.js");
(0, node_test_1.default)('a payer reviews one fixed synthetic checkout and redelivery retains the captured payment', async () => {
    const directory = await (0, promises_1.mkdtemp)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'hosted-browser-'));
    const provider = (0, hosted_card_provider_js_1.hostedCardProvider)('fake', (0, node_path_1.join)(directory, 'acceptance'), Date.now);
    const merchant = (0, node_crypto_1.randomUUID)(), occurrence = (0, node_crypto_1.randomUUID)();
    const verification = (0, node_path_1.join)(directory, 'verification');
    const previous = await (0, hosted_card_provider_js_1.fakeHostedVerificationRoute)(verification, merchant, 'synthetic-1');
    const route = await (0, hosted_card_provider_js_1.fakeHostedVerificationRoute)(verification, merchant, 'synthetic-2');
    const events = [];
    const installation = (0, node_crypto_1.randomUUID)();
    const deliveries = [];
    const server = (0, fake_hosted_checkout_js_1.fakeHostedCheckout)(provider, async (event) => {
        const { body, signature } = provider.sign(event, route);
        events.push((0, hosted_card_provider_js_1.verifyRegisteredHostedCapture)(route, body, signature, Date.now()).event);
    }, {
        installation,
        currencyMinorUnit: async () => 2,
        merchant,
        accept: async (body, signature) => {
            deliveries.push((0, hosted_card_provider_js_1.verifyRegisteredHostedCapture)(route, body, signature, Date.now())
                .event);
        },
    });
    try {
        strict_1.default.throws(() => (0, hosted_card_provider_js_1.hostedCardProvider)('live', directory, Date.now), /card.providerUnavailable/u);
        const { session, payment } = await provider.create({
            merchant,
            occurrence,
            providerKey: occurrence,
            minor: 16800,
            currency: 'CAD',
            expires: Date.now() + 3600_000,
        });
        server.listen(0, '127.0.0.1');
        await (0, node_events_1.once)(server, 'listening');
        const origin = 'http://127.0.0.1:' + String(server.address().port);
        const link = origin + (await provider.reveal(merchant, session));
        const browser = await test_1.chromium.launch({
            channel: 'chrome',
            headless: true,
        });
        try {
            const page = await browser.newPage();
            await page.goto(link);
            const pay = page.getByRole('button', { name: 'Pay CAD 168.00' });
            strict_1.default.equal(await pay.count(), 1);
            strict_1.default.equal(events.length, 0, 'opening checkout charged the payer');
            const [posted] = await Promise.all([
                page.waitForResponse((response) => response.request().method() === 'POST'),
                pay.click(),
            ]);
            strict_1.default.equal(posted.status(), 200, 'hosted checkout refused the payer form');
            await page
                .getByRole('heading', { name: 'Fake payment captured' })
                .waitFor();
            await page.goto(link);
            await pay.click();
            await page
                .getByRole('heading', { name: 'Fake payment captured' })
                .waitFor();
            strict_1.default.deepEqual(events.map((e) => [e.payment, e.minor, e.occurrence]), [
                [payment, 16800, occurrence],
                [payment, 16800, occurrence],
            ]);
            strict_1.default.equal(events[0].capturedAt, events[1].capturedAt);
            strict_1.default.equal(events[0].eventId, events[1].eventId);
            const event = events[0];
            const endpoint = origin + '/capture/' + installation;
            const send = (signed) => page.request.post(endpoint, {
                data: signed.body,
                headers: { 'x-fake-signature': signed.signature },
            });
            strict_1.default.equal((await send(provider.sign(event, {
                ...route,
                verificationKey: (0, node_crypto_1.randomBytes)(32),
            }))).status(), 400);
            strict_1.default.equal(deliveries.length, 0);
            strict_1.default.equal((await send(provider.sign(event, route))).status(), 202);
            strict_1.default.deepEqual(deliveries, [event]);
            strict_1.default.equal((await send(provider.sign(event, previous))).status(), 202);
            const expired = route.previous.until;
            const laterProvider = (0, hosted_card_provider_js_1.hostedCardProvider)('fake', (0, node_path_1.join)(directory, 'acceptance'), () => expired);
            const later = laterProvider.sign(event, previous);
            strict_1.default.throws(() => (0, hosted_card_provider_js_1.verifyRegisteredHostedCapture)(route, later.body, later.signature, expired), /card.invalidSignature/u, 'expired signing key authenticated a delivery');
        }
        finally {
            await browser.close();
        }
    }
    finally {
        if (server.listening)
            await new Promise((resolve) => server.close(() => resolve()));
        await (0, promises_1.rm)(directory, { recursive: true, force: true });
    }
});
(0, node_test_1.default)('two merchant routes check their session before capture and retry unacknowledged funds after restart', async () => {
    const directory = await (0, promises_1.mkdtemp)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'hosted-routes-'));
    let now = Date.now();
    const provider = (0, hosted_card_provider_js_1.hostedCardProvider)('fake', directory, () => now);
    const merchants = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
    const received = [];
    let offline = true;
    const checkout = (merchant) => (0, fake_hosted_checkout_js_1.fakeHostedCheckout)(provider, async (event) => {
        strict_1.default.equal(event.merchant, merchant);
        if (offline)
            throw new Error('verifier offline');
        received.push(event);
    }, {
        merchant,
        currencyMinorUnit: async () => 2,
        installation: (0, node_crypto_1.randomUUID)(),
        accept: async () => { },
    });
    const servers = merchants.map(checkout);
    const close = async (server) => {
        if (server.listening)
            await new Promise((resolve) => server.close(() => resolve()));
    };
    try {
        for (const [i, server] of servers.entries()) {
            server.listen(0, '127.0.0.1');
            await (0, node_events_1.once)(server, 'listening');
            await provider.registerCheckout(merchants[i], 'http://127.0.0.1:' + String(server.address().port));
        }
        const links = [];
        const sessions = [];
        for (const merchant of merchants) {
            const { session } = await provider.create({
                merchant,
                occurrence: (0, node_crypto_1.randomUUID)(),
                providerKey: (0, node_crypto_1.randomUUID)(),
                currency: 'CAD',
                minor: 16800,
                expires: now + 3600_000,
            });
            sessions.push(session);
            links.push(new URL(await provider.checkoutUrl(merchant, session)));
        }
        strict_1.default.notEqual(links[0].origin, links[1].origin);
        const wrong = await fetch(links[0].origin + links[1].pathname, {
            method: 'POST',
        });
        strict_1.default.ok(!(await (0, promises_1.readdir)(directory)).includes(sessions[1] + '.capture'), 'wrong merchant route recorded a capture');
        strict_1.default.equal(wrong.status, 409);
        strict_1.default.equal((await fetch(links[1], { method: 'POST' })).status, 200);
        strict_1.default.ok((await (0, promises_1.readdir)(directory)).includes(sessions[1] + '.capture'));
        await close(servers[1]);
        now += 24 * 3600_000;
        offline = false;
        const restarted = (0, hosted_card_provider_js_1.hostedCardProvider)('fake', directory, () => now);
        const recoveryServer = (0, fake_hosted_checkout_js_1.fakeHostedCheckout)(restarted, async (event) => {
            received.push(event);
        }, {
            currencyMinorUnit: async () => 2,
            merchant: merchants[1],
            installation: (0, node_crypto_1.randomUUID)(),
            accept: async () => { },
        });
        servers.push(recoveryServer);
        recoveryServer.listen(0, '127.0.0.1');
        await (0, node_events_1.once)(recoveryServer, 'listening');
        const newOrigin = 'http://127.0.0.1:' +
            String(recoveryServer.address().port);
        await restarted.registerCheckout(merchants[1], newOrigin);
        strict_1.default.equal(new URL(await restarted.checkoutUrl(merchants[1], sessions[1])).origin, newOrigin);
        const deadline = AbortSignal.timeout(10_000);
        while (!(await (0, promises_1.readdir)(directory)).includes(sessions[1] + '.ack') &&
            !deadline.aborted)
            await (0, promises_2.setTimeout)(25);
        strict_1.default.deepEqual(received.map((e) => [e.merchant, e.session, e.minor]), [[merchants[1], sessions[1], 16800]], 'expired checkout lost its pending callback');
        let extra = 0;
        await restarted.retryPending(merchants[1], async () => {
            extra++;
        });
        strict_1.default.equal(extra, 0, 'acknowledged capture retried');
    }
    finally {
        await Promise.all(servers.map(close));
        await (0, promises_1.rm)(directory, { recursive: true, force: true });
    }
});
