"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.launchStaffBrowser = launchStaffBrowser;
exports.secondComputer = secondComputer;
exports.passkeyDevice = passkeyDevice;
exports.enroll = enroll;
exports.signIn = signIn;
exports.ownerPageFor = ownerPageFor;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_net_1 = require("node:net");
const test_1 = require("@playwright/test");
/**
 * BUILDER-STAFF-BOOKS-BROWSER-1. A real Chromium for the staff fixture,
 * using the fixture's
 * host names mapped to this machine and its TLS key pinned, no proxy.
 */
function launchStaffBrowser(f, 
/** The address the fixture's host names lead to (`secondComputer`). */
address = '127.0.0.1') {
    return test_1.chromium.launch({
        ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
        args: [
            '--no-proxy-server',
            '--host-resolver-rules=MAP erp.staff.test ' +
                address +
                ', MAP login.other.test ' +
                address +
                (address === '127.0.0.1' ? '' : ', MAP localhost ' + address),
            '--ignore-certificate-errors-spki-list=' + f.spki,
        ],
    });
}
/**
 * OWNER-REPAIR-1. A second person at a second computer: a Chromium whose
 * connections reach the fixture's listeners from `address`, not from the
 * owner's 127.0.0.1. A plain TCP relay on that address passes the bytes
 * through unread (TLS stays between the browser and the listener), so no
 * request is made, changed or answered here. Needs the fixture's
 * `clientAddresses`, which tells the staff processes who connected.
 */
async function secondComputer(f, address = '127.0.0.3') {
    const relays = [];
    for (const origin of [f.realm.erpOrigin, f.realm.identityOrigin]) {
        const port = Number(new URL(origin).port);
        const relay = (0, node_net_1.createServer)((near) => {
            const far = (0, node_net_1.connect)({ host: '127.0.0.1', port, localAddress: address });
            near.pipe(far).pipe(near);
            near.on('error', () => far.destroy());
            far.on('error', () => near.destroy());
        });
        await new Promise((resolve, reject) => {
            relay.once('error', reject);
            relay.listen(port, address, resolve);
        });
        relays.push(relay);
    }
    const browser = await launchStaffBrowser(f, address);
    f.review.onClose(async () => {
        await browser.close();
        for (const relay of relays)
            relay.close();
    }, 'the second computer’s browser');
    return browser;
}
async function passkeyDevice(context, page) {
    const devtools = await context.newCDPSession(page);
    await devtools.send('WebAuthn.enable');
    await devtools.send('WebAuthn.addVirtualAuthenticator', {
        options: {
            protocol: 'ctap2',
            transport: 'internal',
            hasResidentKey: true,
            hasUserVerification: true,
            isUserVerified: true,
            automaticPresenceSimulation: true,
        },
    });
}
async function enroll(page, f, token) {
    await page.goto(f.realm.identityOrigin + '/enroll#invite=' + token);
    const finish = page.waitForResponse((res) => res.url() === f.realm.identityOrigin + '/finish');
    await page.getByRole('button', { name: 'Create a passkey' }).click();
    strict_1.default.equal((await finish).status(), 200, 'the registration did not commit');
    await page.getByRole('link', { name: 'Sign in to the ERP' }).waitFor();
}
async function signIn(page, f) {
    await page.getByRole('link', { name: 'Sign in to the ERP' }).click();
    await page.getByRole('button', { name: 'Continue to staff sign-in' }).click();
    await page.getByRole('button', { name: 'Sign in with a passkey' }).click();
    await page.waitForURL((url) => url.origin === f.realm.erpOrigin && url.pathname === '/');
}
async function ownerPageFor(browser, f) {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await passkeyDevice(context, page);
    await enroll(page, f, f.invitation);
    await signIn(page, f);
    return { context, page };
}
