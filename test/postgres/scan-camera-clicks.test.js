"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-695 (estimate 150 s)
/**
 * SCAN-1 slice 4 in Chromium, on a record type a tea house made up. The camera
 * opens in a window of its own, the only answer of the server that may use it.
 * The code it reads does what a handheld scanner's does. The browser's reader is
 * a stand-in and its camera is the test one of Chromium: no real phone is seen.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const postgres_js_1 = require("../helpers/postgres.js");
const scan_buttons_js_1 = require("../helpers/scan-buttons.js");
const N = 'northstar.app:';
const KETTLES = 'custom_kettles';
const ENTITY = `${N}entity.${KETTLES}`;
const type = (label) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
});
const design = (camera) => {
    const plain = [
        type('Kettles'),
        {
            kind: 'declareRecordCodes',
            entity: ENTITY,
            codes: 'addAndMake',
            ...(camera && { camera: 'on' }),
        },
    ];
    return camera
        ? (0, scan_buttons_js_1.withButtons)(plain, [
            {
                page: `${N}surface.${KETTLES}_detail`,
                act: 'openCamera',
                label: 'Read a tag',
                everyPage: true,
            },
        ])
        : plain;
};
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
for (const camera of [true, false])
    (0, node_test_1.default)(camera
        ? 'a kettle is found with the camera, in a window that can do nothing else'
        : 'a company that did not turn the camera on has none', { timeout: 600_000 }, async () => {
        const name = `scan-camera-${camera ? 'on' : 'off'}`;
        await (0, postgres_js_1.withEphemeralPostgres)(name, async ({ connection: c }) => {
            const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
            const app = await (0, composition_root_js_1.startComposedApplication)({
                compiledApplication: (0, combined_business_js_1.installableRelease)(design(camera)),
                databaseUrl,
                port: 0,
                tenantSlug: name,
            });
            const browser = await test_1.chromium.launch({
                args: [
                    '--use-fake-device-for-media-stream',
                    '--use-fake-ui-for-media-stream',
                ],
                ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome')
                    ? { channel: 'chrome' }
                    : {}),
            });
            try {
                const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database), databaseUrl);
                const recordId = (0, node_crypto_1.randomUUID)();
                const done = await world.invoke(`${KETTLES}_create`, {
                    recordId,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: { [`${N}field.${KETTLES}_name`]: 'Red kettle' },
                    relations: {},
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                await app.runtime.entry.run(MANAGER, (view) => app.runtime.recordCodes.add(view, agent_world_js_1.COMPANY, { entityId: ENTITY, recordId }, 'KT-100'));
                const list = `${app.baseUrl}/?surface=${N}surface.${KETTLES}_list`;
                const asked = (address) => fetch(address, MANAGER);
                const window = await asked(`${app.baseUrl}/scan-camera`);
                const other = await asked(list);
                // Every other page says that it uses no camera.
                strict_1.default.equal(other.headers.get('permissions-policy'), 'camera=()');
                const context = await browser.newContext();
                await context.addCookies([
                    {
                        name: 'northstar-demo-actor',
                        value: 'manager',
                        url: app.baseUrl,
                    },
                ]);
                const page = await context.newPage();
                page.setDefaultTimeout(30_000);
                await page.goto(list);
                if (!camera) {
                    strict_1.default.equal(window.status, 404);
                    strict_1.default.equal(window.headers.get('permissions-policy'), 'camera=()');
                    strict_1.default.equal(await page.locator('[data-opens-window]').count(), 0);
                    return;
                }
                strict_1.default.equal(window.status, 200);
                strict_1.default.equal(window.headers.get('permissions-policy'), 'camera=(self), microphone=(), geolocation=()');
                const policy = window.headers.get('content-security-policy');
                for (const none of [
                    "default-src 'none'",
                    "connect-src 'none'",
                    "img-src 'none'",
                    "form-action 'none'",
                    "frame-ancestors 'none'",
                ])
                    strict_1.default.ok(policy.includes(none), policy);
                strict_1.default.match(policy, /script-src 'sha256-[^' ]+';/u);
                strict_1.default.ok(!other.headers
                    .get('content-security-policy')
                    .includes(/'sha256-[^']+'/u.exec(policy)[0]), 'the script of the camera runs on another page too');
                // An ordinary page is refused the camera by the browser itself.
                strict_1.default.equal(await page.evaluate(() => navigator.mediaDevices.getUserMedia({ video: true }).then(() => 'opened', (error) => error.name)), 'NotAllowedError');
                const open = async () => {
                    const [opened] = await Promise.all([
                        context.waitForEvent('page'),
                        page.getByRole('link', { name: 'Read a tag' }).click(),
                    ]);
                    return opened;
                };
                // A phone whose browser reads no codes is told so.
                await context.addInitScript(() => {
                    Reflect.deleteProperty(globalThis, 'BarcodeDetector');
                });
                const without = await open();
                await without
                    .getByText('This browser cannot read codes with the camera.')
                    .waitFor();
                await without.close();
                await context.addInitScript({
                    // As text: a compiler may put helpers of its own into a function.
                    content: `globalThis.BarcodeDetector = class {
                static getSupportedFormats() { return Promise.resolve(['qr_code']); }
                detect(seen) { return Promise.resolve(seen.videoWidth ? [{ rawValue: 'KT-100' }] : []); }
              };`,
                });
                const sent = [];
                context.on('request', (one) => {
                    if (one.frame().page() !== page)
                        sent.push(`${one.method()} ${new URL(one.url()).pathname}`);
                });
                const reader = await open();
                await page.waitForURL(`**record=${recordId}**`);
                strict_1.default.match(await page.locator('main').innerText(), /Red kettle/u);
                if (!reader.isClosed())
                    await reader.waitForEvent('close');
                strict_1.default.ok(sent.includes('GET /scan-camera'), sent.join());
                // Its own page, sheet and letters: no picture and no code went out.
                strict_1.default.deepEqual(sent.filter((one) => one !== 'GET /scan-camera' &&
                    !/^GET \S+\.(?:css|woff2)$/u.test(one)), []);
            }
            finally {
                await browser.close();
                await app.close();
            }
        }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
    });
