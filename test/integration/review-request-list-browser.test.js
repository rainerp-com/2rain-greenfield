"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_http_1 = require("node:http");
const promises_1 = require("node:timers/promises");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const surface_client_js_1 = require("../../apps/web/src/surface-client.js");
// BATCH-250B (OWNER-JOURNEYS-5 review R4, R8). The Customize request list
// fetches its own page while a request waits for the staff worker. A failed
// answer is tried again a bounded number of times, then the list says it
// stopped and to reload; a good answer replaces only the list, keeps the
// keyboard on the same control of the same line, and announces the change
// once in the section's own status line. Served by a plain HTTP server with
// the page's real script; the browser's clock is driven by the test.
const line = (title, status, words, waiting = '') => `<li data-review-request="${status}"><strong>${title}</strong>: ${words}${waiting ? ` <span data-review-waiting>Waiting for: ${waiting}</span>` : ''}${status === 'REQUESTED' || status === 'PREPARING' ? '<form method="post" action="/?customize=withdraw-review"><button type="submit" class="secondary-action">Withdraw</button></form>' : ''}</li>`;
const page = (waiting, lines) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Customize</title><link rel="icon" href="data:,"></head><body><main><section class="panel" data-review-requests${waiting ? ' data-review-requests-waiting' : ''}><h2>Your review requests</h2><ul>${lines.join('')}</ul><p class="sr-only" role="status" data-review-requests-announce></p><p data-review-requests-stopped hidden></p></section></main><script>${surface_client_js_1.SURFACE_CLIENT_SCRIPT}</script></body></html>`;
const A = 'Arrivals: new record type and 3 more changes';
const B = 'Source requests: new record type and 5 more changes';
const first = page(true, [
    line(A, 'REQUESTED', 'Sent.', 'the staff worker to prepare it for review.'),
    line(B, 'APPROVED', 'Approved.', 'the staff worker to make it live.'),
]);
let firstPage = first;
// Every server started, closed whatever the test's outcome.
const servers = [];
async function serve(answers) {
    let served = 0;
    const server = (0, node_http_1.createServer)((request, response) => {
        if (!request.url?.startsWith('/?')) {
            response.writeHead(404);
            response.end();
            return;
        }
        const answer = served === 0
            ? { status: 200, html: firstPage }
            : (answers.shift()?.() ?? { status: 503, html: '' });
        served++;
        response.writeHead(answer.status, {
            'content-type': 'text/html; charset=utf-8',
        });
        response.end(answer.html);
    });
    servers.push(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${String(server.address().port)}/?surface=x`;
    return { server, url, served: () => served };
}
/** What a person reads in the first element `selector` names. */
const read = (p, selector, index = 0) => p.evaluate(([chosen, at]) => (document.querySelectorAll(chosen)[at]?.innerText ?? '')
    .replace(/\s+/gu, ' ')
    .trim(), [selector, index]);
const shownAt = (p, selector) => p.evaluate((chosen) => !document.querySelector(chosen).hidden, selector);
/** Advance the page's clock by `ms`, then let its fetch answer land. */
async function tick(p, ms, served) {
    const before = served();
    await p.clock.runFor(ms);
    for (let i = 0; i < 100 && served() === before; i++)
        await (0, promises_1.setTimeout)(20);
    await (0, promises_1.setTimeout)(150);
}
(0, node_test_1.default)('the request list retries a failed answer, keeps focus, announces once, and stops with a sentence after five failures', async () => {
    const browser = await test_1.chromium.launch({
        ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
        args: ['--no-proxy-server'],
    });
    try {
        // 1. Two failed answers (a 404 as a release switch once gave, then a
        // network-level 500), then a good one: the list changes by itself.
        {
            const changed = page(true, [
                line(A, 'PREPARING', 'Being prepared.', 'the staff worker to finish preparing it for review.'),
                line(B, 'APPROVED', 'Approved.', 'the staff worker to make it live.'),
            ]);
            const done = page(false, [
                line(A, 'PREPARED', 'Ready on Decisions.', 'an approval on Decisions.'),
                line(B, 'LIVE', 'Live: approved and made live by the staff worker.'),
            ]);
            const { server, url, served } = await serve([
                () => ({ status: 404, html: '' }),
                () => ({ status: 500, html: '' }),
                () => ({ status: 200, html: changed }),
                () => ({ status: 200, html: done }),
            ]);
            const p = await browser.newPage();
            await p.clock.install();
            await p.goto(url);
            // The keyboard is on the first line's Withdraw.
            await p.getByRole('button', { name: 'Withdraw' }).focus();
            await tick(p, 4000, served); // 404
            await tick(p, 4000, served); // 500, after a pause of 4 s
            strict_1.default.equal(served(), 3);
            strict_1.default.equal(await shownAt(p, '[data-review-requests-stopped]'), false);
            await tick(p, 8000, served); // the good answer, after 8 s
            strict_1.default.equal(served(), 4);
            strict_1.default.match(await read(p, 'li'), /Being prepared\./u);
            // Focus is back on the same control of the same line.
            strict_1.default.deepEqual(await p.evaluate(() => [
                document.activeElement?.textContent,
                document.activeElement?.closest('li')?.querySelector('strong')
                    ?.textContent,
            ]), ['Withdraw', A]);
            // One sentence for the one changed line; the section is no live region.
            strict_1.default.equal(await read(p, '[data-review-requests-announce]'), `${A}: Being prepared. Waiting for: the staff worker to finish preparing it for review.`);
            strict_1.default.equal(await p.evaluate(() => document.querySelectorAll('section[role="status"]').length), 0);
            await tick(p, 4000, served);
            strict_1.default.equal(served(), 5);
            strict_1.default.match(await read(p, 'li', 1), /Live: approved/u);
            // Nothing waits any more: no further fetch.
            await p.clock.runFor(60_000);
            await (0, promises_1.setTimeout)(300);
            strict_1.default.equal(served(), 5);
            server.closeAllConnections();
            server.close();
        }
        // 2. A line ready on Decisions waits for a person: the list watches at
        // 15 s, not 4, and changes once the approval was applied elsewhere.
        {
            const ready = page(false, [
                line(A, 'PREPARED', 'Ready on Decisions.', 'an approval on Decisions.'),
            ]).replace('data-review-requests>', 'data-review-requests data-review-requests-watching>');
            const approved = page(true, [
                line(A, 'APPROVED', 'Approved.', 'the staff worker to make it live.'),
            ]);
            const { server, url, served } = await serve([
                () => ({ status: 200, html: approved }),
            ]);
            firstPage = ready;
            const p = await browser.newPage();
            await p.clock.install();
            await p.goto(url);
            await p.clock.runFor(4000);
            await (0, promises_1.setTimeout)(300);
            strict_1.default.equal(served(), 1, 'a line waiting for a person fetched at 4 s');
            await tick(p, 11_000, served);
            strict_1.default.equal(served(), 2);
            strict_1.default.match(await read(p, 'li'), /Approved\./u);
            strict_1.default.equal(await p.evaluate(() => document
                .querySelector('[data-review-requests]')
                .hasAttribute('data-review-requests-waiting')), true);
            server.closeAllConnections();
            server.close();
            firstPage = first;
        }
        // 3. Every answer fails: five tries again, then the sentence, then quiet.
        {
            const { server, url, served } = await serve([]);
            const p = await browser.newPage();
            await p.clock.install();
            await p.goto(url);
            for (const pause of [4000, 4000, 8000, 12_000, 16_000, 20_000])
                await tick(p, pause, served);
            strict_1.default.equal(served(), 7, 'the first answer and six failed ones');
            strict_1.default.equal(await shownAt(p, '[data-review-requests-stopped]'), true);
            strict_1.default.equal(await read(p, '[data-review-requests-stopped]'), 'This list stopped changing by itself after the server did not answer. Reload the page to see the latest.');
            strict_1.default.equal(await read(p, '[data-review-requests-announce]'), 'The list stopped changing by itself. Reload the page.');
            await p.clock.runFor(10 * 60_000);
            await (0, promises_1.setTimeout)(300);
            strict_1.default.equal(served(), 7, 'it fetched again after it said it stopped');
            server.closeAllConnections();
            server.close();
        }
        // 4. BATCH-250 (review W5): the list empties while it is watched (the
        // last request withdrawn in another tab): the server answered, so the
        // list goes and nothing says that it did not. Before any line shows (a
        // change just sent), the same answer means "not listed yet".
        {
            const title = '<h1>Customize</h1>';
            const listed = first.replace('<main>', '<main>' + title);
            const none = listed.replace(/<section.*<\/section>/su, '');
            const sent = page(true, []).replace('<main>', '<main>' + title);
            const { url, served } = await serve([
                () => ({ status: 200, html: none }),
                () => ({ status: 200, html: listed }),
                () => ({ status: 200, html: none }),
            ]);
            firstPage = sent;
            const p = await browser.newPage();
            await p.clock.install();
            await p.goto(url);
            await tick(p, 4000, served);
            strict_1.default.equal(await shownAt(p, '[data-review-requests-stopped]'), false);
            await tick(p, 4000, served);
            strict_1.default.match(await read(p, 'li'), /Sent\./u);
            await p.getByRole('button', { name: 'Withdraw' }).focus();
            await tick(p, 4000, served);
            strict_1.default.equal(served(), 4);
            await p.clock.runFor(10 * 60_000);
            await (0, promises_1.setTimeout)(300);
            strict_1.default.doesNotMatch(await read(p, 'main'), /did not answer|review requests/u, 'an emptied list still stands, or blames the server');
            strict_1.default.equal(served(), 4, 'an emptied list was fetched again');
            strict_1.default.equal(await p.evaluate(() => document.activeElement?.textContent), 'Customize');
            firstPage = first;
        }
    }
    finally {
        await browser.close();
        for (const server of servers) {
            server.closeAllConnections();
            server.close();
        }
    }
});
// GO-LIVE-WAIT-1 (4): a read that failed never empties the list a person is
// looking at. The lines stay, the list says it could not refresh, and that
// goes once a read succeeds. The server marks a list it could not read
// (`data-review-requests-unread`), which is not the same as having none.
(0, node_test_1.default)('a failed or unread refresh keeps the last lines and says so until a read succeeds', async () => {
    const browser = await test_1.chromium.launch({
        ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
        args: ['--no-proxy-server'],
    });
    const stale = '[data-review-requests-stale]';
    const unread = page(true, []).replace('data-review-requests data-review-requests-waiting', 'data-review-requests data-review-requests-unread data-review-requests-waiting');
    const kept = 'This list could not be refreshed just now. It shows what was last read and tries again by itself.';
    try {
        const { url, served } = await serve([
            () => ({ status: 200, html: unread }),
            () => ({ status: 503, html: '' }),
            () => ({ status: 200, html: first }),
            () => ({ status: 200, html: unread }),
        ]);
        firstPage = first;
        const p = await browser.newPage();
        await p.clock.install();
        await p.goto(url);
        const lines = await read(p, 'ul');
        strict_1.default.match(lines, /Sent\..*Approved\./u);
        await tick(p, 4000, served); // 200, but the server could not read it
        strict_1.default.equal(await read(p, 'ul'), lines, 'an unread list lost its lines');
        strict_1.default.equal(await read(p, stale), kept);
        await tick(p, 4000, served); // 503
        strict_1.default.equal(await read(p, 'ul'), lines, 'a failed read lost the lines');
        strict_1.default.equal(await read(p, stale), kept);
        strict_1.default.equal(await p.evaluate((chosen) => document.querySelectorAll(chosen).length, stale), 1);
        await tick(p, 8000, served); // read again: the sentence goes
        strict_1.default.equal(served(), 4);
        strict_1.default.equal(await read(p, 'ul'), lines);
        strict_1.default.equal(await read(p, stale), '');
        // Opened while it could not be read: it says that, then fills in.
        const second = await serve([() => ({ status: 200, html: first })]);
        firstPage = unread;
        const q = await browser.newPage();
        await q.clock.install();
        await q.goto(second.url);
        await tick(q, 4000, second.served);
        strict_1.default.equal(await read(q, 'ul'), lines);
        strict_1.default.equal(await q.evaluate(() => document
            .querySelector('[data-review-requests]')
            .hasAttribute('data-review-requests-unread')), false);
    }
    finally {
        firstPage = first;
        await browser.close();
        for (const server of servers) {
            server.closeAllConnections();
            server.close();
        }
    }
});
