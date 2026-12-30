"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const provider_settings_js_1 = require("../../apps/api/src/provider-settings.js");
const staff_services_js_1 = require("../../apps/api/src/staff-services.js");
// SIGNIN-KEY-1 (A0). Made-up values: no key is used or needed here.
const KEYS = {
    ANTHROPIC_API_KEY: 'made-up-key',
    ANTHROPIC_AUTH_TOKEN: 'made-up-token',
    ANTHROPIC_BASE_URL: 'http://127.0.0.1:9',
    OPENAI_API_KEY: 'made-up-other-key',
    CLUADE_API_KEY: 'made-up-file-key',
    NORTH_STAR_AGENT_KEY_FILE: '/made/up/key-file',
};
const services = Object.keys(staff_services_js_1.SERVICE_DATABASE_SETTINGS);
(0, node_test_1.default)('the key of the AI provider is given to the ERP service and to no other', () => {
    const all = { ...KEYS, STAFF_TENANT_ID: 'tenant', PATH: '/bin' };
    for (const service of services) {
        const child = (0, staff_services_js_1.serviceEnvironment)(service, all);
        strict_1.default.deepEqual(Object.keys(child).filter((key) => Object.hasOwn(KEYS, key)), service === 'erp' ? Object.keys(KEYS) : [], `${service} was given the wrong provider settings`);
        strict_1.default.equal(child.STAFF_TENANT_ID, 'tenant');
    }
    // A provider nobody named yet is withheld too.
    strict_1.default.ok((0, provider_settings_js_1.isProviderSetting)('SOME_NEW_PROVIDER_API_KEY'));
    strict_1.default.ok(!(0, provider_settings_js_1.isProviderSetting)('STAFF_ERP_ASSISTANT'));
});
(0, node_test_1.default)('a staff process takes the provider settings out of its own environment', () => {
    const environment = { ...KEYS, PATH: '/bin' };
    strict_1.default.deepEqual((0, provider_settings_js_1.takeProviderSettings)(environment), KEYS);
    strict_1.default.deepEqual(environment, { PATH: '/bin' });
});
/** Runs inside every staff process before the program does. */
const probe = 'data:text/javascript,' +
    encodeURIComponent(`const mode = process.argv[2];
     const held = () => Object.keys(process.env).filter((k) => ${JSON.stringify(Object.keys(KEYS))}.includes(k)).sort();
     const tell = (when, keys) => process.stdout.write('\\nHELD ' + JSON.stringify({ mode, when, keys }) + '\\n');
     tell('start', held());
     process.on('exit', () => tell('end', held()));`);
(0, node_test_1.default)('the running services: only the ERP process is started with the key, and none keeps it in its environment', async () => {
    const child = (0, node_child_process_1.spawn)(process.execPath, [
        '--import',
        'tsx',
        '--import',
        probe,
        'apps/api/src/staff-main.ts',
        'services',
    ], {
        env: {
            PATH: process.env.PATH,
            ICU_TIMEZONE_FILES_DIR: process.env.ICU_TIMEZONE_FILES_DIR,
            HOME: '/nonexistent',
            STAFF_SERVICES: services.join(','),
            STAFF_SERVICES_SHARED_ACCOUNT: staff_services_js_1.SHARED_ACCOUNT_ACCEPTANCE,
            ...KEYS,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += String(chunk)));
    child.stderr.on('data', (chunk) => (output += String(chunk)));
    const exit = new Promise((resolve) => child.once('exit', resolve));
    const held = () => [...output.matchAll(/^HELD (.*)$/gmu)].map(([, line]) => JSON.parse(line));
    try {
        // Without a realm each service refuses its setup and ends at once.
        const deadline = Date.now() + 60_000;
        while (!services.every((mode) => held().some((line) => line.mode === mode && line.when === 'end'))) {
            strict_1.default.ok(Date.now() < deadline, 'not every service started: ' + output);
            strict_1.default.equal(child.exitCode, null, output);
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
    }
    finally {
        child.kill('SIGTERM');
        await exit;
    }
    for (const { mode, when, keys } of held())
        strict_1.default.deepEqual(keys, when === 'start' && ['erp', 'services'].includes(mode)
            ? Object.keys(KEYS).sort()
            : [], `${mode} held provider settings at its ${when}`);
    strict_1.default.doesNotMatch(output, /made-up/u, 'a value was printed');
});
