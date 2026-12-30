"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-430 (estimate 180 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_http_1 = require("node:http");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_builder_preview_js_1 = require("../helpers/staff-builder-preview.js");
const staff_chat_client_js_1 = require("../helpers/staff-chat-client.js");
const staff_deployed_processes_js_1 = require("../helpers/staff-deployed-processes.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const KEY = 'made-up-key-of-a-test';
/** Stands in for the AI provider on this machine: no key, no network. */
async function standIn() {
    const seen = [];
    const server = (0, node_http_1.createServer)((req, res) => {
        let body = '';
        req.on('data', (part) => (body += String(part)));
        req.on('end', () => {
            seen.push({ key: req.headers.authorization, body });
            const events = [
                {
                    type: 'message_start',
                    message: {
                        id: 'made_up',
                        type: 'message',
                        role: 'assistant',
                        model: 'made-up',
                        content: [],
                        stop_reason: null,
                        stop_sequence: null,
                        usage: {
                            input_tokens: 1000,
                            output_tokens: 1,
                            cache_creation_input_tokens: 0,
                            cache_read_input_tokens: 0,
                        },
                    },
                },
                {
                    type: 'content_block_start',
                    index: 0,
                    content_block: { type: 'text', text: '' },
                },
                {
                    type: 'content_block_delta',
                    index: 0,
                    delta: { type: 'text_delta', text: 'Good morning.' },
                },
                { type: 'content_block_stop', index: 0 },
                {
                    type: 'message_delta',
                    delta: { stop_reason: 'end_turn', stop_sequence: null },
                    usage: { output_tokens: 100 },
                },
                { type: 'message_stop' },
            ];
            res.writeHead(200, { 'content-type': 'text/event-stream' });
            res.end(events
                .map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)
                .join(''));
        });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    return {
        seen,
        url: `http://127.0.0.1:${String(server.address().port)}`,
        close: () => new Promise((resolve) => server.close(resolve)),
    };
}
(0, node_test_1.default)('the deployed ERP: closed as installed also with a key; opened only by both the setting and the installer’s command', async () => {
    const provider = await standIn();
    const given = { ANTHROPIC_API_KEY: KEY, ANTHROPIC_BASE_URL: provider.url };
    try {
        await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
            const owner = await (0, staff_preview_client_js_1.ownerSession)(f);
            const page = (0, staff_builder_preview_js_1.previewPaths)(f).record;
            const client = (0, staff_chat_client_js_1.chatClient)(f, owner);
            const hello = {
                text: 'Good morning',
                page: page.slice(1),
                screen: null,
            };
            // 1. No setting: today's pages, and today's refusal of JSON.
            const shut = await (0, staff_preview_client_js_1.transport)(f, owner)(page);
            strict_1.default.equal(shut.status, 200);
            strict_1.default.doesNotMatch(shut.html, /data-assistant/u, 'a page offers the chat while it is off');
            for (const action of ['ask', 'history', 'decide', 'employee-admin'])
                strict_1.default.equal((await client.send(action, hello).done).status, 403, `${action} answered while the chat is off`);
            const builder = await (0, staff_preview_client_js_1.transport)(f, owner)((0, staff_builder_preview_js_1.previewPaths)(f).builder);
            strict_1.default.doesNotMatch(builder.html, /Describe a new record/u);
            strict_1.default.equal((await f.pool.query(`SELECT 1 FROM platform.assistant_spending_limits
               UNION ALL SELECT 1 FROM platform.assistant_chat_openings`)).rowCount, 0, 'the installation opened the assistant');
            // 2. A second server of the same company with the setting on.
            const env = { ...f.erpEnvironment, STAFF_ERP_CHAT: 'on' };
            const at = { address: '127.0.0.3' };
            const erp = new URL(f.realm.erpOrigin);
            const open = await (0, staff_deployed_processes_js_1.startDeployedStaffProcess)({
                mode: 'erp',
                host: erp.hostname,
                port: Number(erp.port),
                ca: f.ca,
                env,
                ...at,
            });
            try {
                const asked = async () => (0, staff_chat_client_js_1.answerOf)((await client.send('ask', hello, {}, at).done).events);
                strict_1.default.match((await asked()).text, /The chat is not open for this company/u);
                strict_1.default.equal(provider.seen.length, 0, 'the provider was called without a limit');
                // 3. The installer's command, as an installer runs it.
                const command = (settings, mode = 'assistant-limit') => (0, node_child_process_1.spawnSync)(process.execPath, ['--import', 'tsx', 'apps/api/src/staff-main.ts', mode], {
                    encoding: 'utf8',
                    timeout: 60_000,
                    env: {
                        ...(0, staff_deployed_processes_js_1.deployedEnvironment)(),
                        ...f.erpEnvironment,
                        STAFF_INSTALLER_DATABASE_URL: f.review.databaseUrl('postgres'),
                        ...settings,
                    },
                });
                strict_1.default.equal(command({}).status, 1, 'a limit was set without a ruling');
                const set = command({ STAFF_ASSISTANT_LIMIT_RULING: 'the ruling' });
                strict_1.default.equal(set.stdout, 'STAFF_ASSISTANT_LIMIT_SET 1\n', set.stderr);
                const { rows } = await f.pool.query('SELECT monthly_limit_micros::int AS micros FROM platform.assistant_spending_limits');
                strict_1.default.deepEqual(rows, [{ micros: 50_000_000 }], 'not the 50 dollars of the ruling');
                // A limit alone lets no record leave: the chat has its own opening,
                // which names the ruling and the company's agreement.
                strict_1.default.match((await asked()).text, /The chat is not open for this company/u);
                strict_1.default.equal(provider.seen.length, 0, 'a limit opened the chat');
                const agreed = {
                    STAFF_ASSISTANT_CHAT: 'open',
                    STAFF_ASSISTANT_CHAT_RULING: 'the ruling',
                    STAFF_ASSISTANT_CHAT_AGREED_ON: '2026-12-01',
                    STAFF_ASSISTANT_CHAT_AGREED_BY_ROLE: 'managing director',
                };
                for (const missing of Object.keys(agreed))
                    strict_1.default.equal(command({ ...agreed, [missing]: '' }, 'assistant-chat').status, 1, 'the chat was opened without ' + missing);
                const chat = command(agreed, 'assistant-chat');
                strict_1.default.equal(chat.stdout, 'STAFF_ASSISTANT_CHAT_SET 1\n', chat.stderr);
                strict_1.default.equal((await asked()).text, 'Good morning.');
                strict_1.default.equal(provider.seen.length, 1);
                strict_1.default.equal(provider.seen[0].key, 'Bearer ' + KEY);
                // 1,000 tokens in at 4 dollars and 100 out at 20 dollars a million.
                strict_1.default.deepEqual((await (0, staff_chat_client_js_1.spent)(f)).map((c) => c.settled), [6_000]);
                // 4. The panel says where the words go, and the key is nowhere.
                const html = await client.get(page, at);
                strict_1.default.match(html, /data-assistant-notice>What you write here, and the records the assistant reads for you, are sent to the AI provider/u);
                strict_1.default.ok(!(html + open.output()).includes(KEY), 'the key was shown');
                strict_1.default.ok(open
                    .output()
                    .includes('STAFF_ASSISTANT_PROVIDER ' + new URL(provider.url).host), 'the operator is not told where the words go');
                strict_1.default.equal(command({
                    STAFF_ASSISTANT_MONTHLY_LIMIT_USD: '0',
                    STAFF_ASSISTANT_LIMIT_RULING: 'closed',
                }).status, 0);
                strict_1.default.match((await asked()).text, /nothing was sent/u);
                strict_1.default.equal(provider.seen.length, 1, 'the closed assistant was called');
            }
            finally {
                await open.stop();
            }
        }, { drafts: true, deployed: true, erpSettings: given });
    }
    finally {
        await provider.close();
    }
});
