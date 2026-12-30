"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.answerOf = exports.spent = exports.PLAIN_PRICES = void 0;
exports.setLimit = setLimit;
exports.setChat = setChat;
exports.anotherEnvironment = anotherEnvironment;
exports.scriptedChat = scriptedChat;
exports.chatClient = chatClient;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_https_1 = require("node:https");
const index_js_1 = require("../../packages/operations-agent/src/index.js");
const staff_assistant_js_1 = require("../../apps/api/src/staff-assistant.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const assistant_spending_js_1 = require("../../packages/postgres-provider/src/assistant-spending.js");
/** A dollar a million tokens, each way: one token is one millionth. */
exports.PLAIN_PRICES = Object.freeze({
    input: 1,
    output: 1,
    cacheRead: 1,
    cacheWrite: 1,
});
/** What an installer sets, in millionths, below the command's whole cents. */
async function setLimit(f, micros) {
    await f.pool.query(`INSERT INTO platform.assistant_spending_limits
       SELECT $1, $2, coalesce(max(revision), 0) + 1, $3, 'a test limit'
         FROM platform.assistant_spending_limits WHERE (tenant_id, environment_id) = ($1, $2)`, [f.realm.tenantId, f.realm.environmentId, micros]);
}
/** The chat's own opening, as the installer's command writes it. */
async function setChat(f, opened) {
    await (0, assistant_spending_js_1.setAssistantChatOpening)(f.pool, f.realm, {
        ruling: 'a test ruling',
        ...(opened && {
            agreed: { on: '2026-12-01', byRole: 'managing director' },
        }),
    });
}
/** Another company of the same database, as far as the assistant knows it. */
async function anotherEnvironment(f, slug) {
    const environmentId = (0, node_crypto_1.randomUUID)();
    await f.pool.query('INSERT INTO platform.environments (tenant_id, id, slug) VALUES ($1,$2,$3)', [f.realm.tenantId, environmentId, slug]);
    return { pool: f.pool, realm: { ...f.realm, environmentId } };
}
const spent = async (f) => (await f.pool.query(`SELECT purpose, principal_id, reserved_micros::int AS reserved, settled_micros::int AS settled
         FROM platform.assistant_spending_calls WHERE environment_id=$1 ORDER BY started_at`, [f.realm.environmentId])).rows;
exports.spent = spent;
/** A made-up model whose answers a test writes; no key and no network. */
function scriptedChat() {
    const calls = [];
    let script = (0, index_js_1.scriptedModel)([]);
    let runtime;
    const model = {
        modelId: 'made-up',
        next: (turn) => {
            calls.push(structuredClone({
                ...turn,
                signal: undefined,
                onText: undefined,
            }));
            return script.next(turn);
        },
    };
    return {
        calls,
        say: (...steps) => {
            script = (0, index_js_1.scriptedModel)(steps);
        },
        /** The login the fixture opened; a chat counts its calls on it. */
        on: (pool) => {
            runtime = pool;
        },
        chat: {
            prices: exports.PLAIN_PRICES,
            chatModel: ((actor, purpose) => (0, staff_assistant_js_1.limitedModel)(model, exports.PLAIN_PRICES, 1_000, (0, assistant_spending_js_1.assistantSpending)(runtime))(actor, purpose)),
        },
    };
}
/** The panel's requests, as its script sends them, for one sign-in. */
function chatClient(f, handle) {
    const erp = new URL(f.realm.erpOrigin);
    const send = (action, body, changed = {}, options = {}) => {
        const events = [];
        const waiting = [];
        let status = 0;
        const headers = {};
        for (const [name, value] of Object.entries({
            host: erp.host,
            origin: f.realm.erpOrigin,
            'sec-fetch-site': 'same-origin',
            cookie: '__Host-erp-session=' + handle,
            'content-type': 'application/json',
            'x-northstar-assistant': '1',
            'x-erp-csrf': (0, staff_protocol_js_1.csrf)(handle),
            ...changed,
        }))
            if (value !== undefined)
                headers[name] = value;
        const done = new Promise((resolve, reject) => {
            const call = (0, node_https_1.request)({
                hostname: options.address ?? '127.0.0.1',
                port: erp.port,
                servername: erp.hostname,
                agent: false,
                ca: f.ca,
                path: options.path ?? '/?assistant=' + action,
                method: 'POST',
                headers,
            }, (res) => {
                status = res.statusCode;
                let text = '';
                let line = '';
                res.setEncoding('utf8');
                res.on('data', (part) => {
                    text += part;
                    line += part;
                    let end;
                    while ((end = line.indexOf('\n')) >= 0) {
                        const event = JSON.parse(line.slice(0, end));
                        line = line.slice(end + 1);
                        events.push(event);
                        for (const w of waiting)
                            if (w.type === event.type)
                                w.found(event);
                    }
                });
                res.on('error', reject);
                res.on('end', () => resolve({
                    status,
                    text,
                    events,
                    instance: String(res.headers['x-test-instance']),
                }));
            });
            call.on('error', reject);
            call.end(JSON.stringify(body));
        });
        return {
            done,
            /** The next event of a kind, while the answer is still being written. */
            until: (type) => Promise.race([
                new Promise((found) => {
                    const already = events.find((event) => event.type === type);
                    if (already)
                        found(already);
                    else
                        waiting.push({ type, found });
                }),
                done.then(({ status: ended, text }) => {
                    const last = events.find((event) => event.type === type);
                    strict_1.default.ok(last, `no ${type}: ${String(ended)} ${text.slice(0, 2_000)}`);
                    return last;
                }),
            ]),
        };
    };
    return {
        send,
        /** One page of a server at another address. */
        get: (path, { address }) => new Promise((resolve, reject) => {
            const call = (0, node_https_1.request)({
                hostname: address,
                port: erp.port,
                servername: erp.hostname,
                agent: false,
                ca: f.ca,
                path,
                headers: {
                    host: erp.host,
                    'sec-fetch-site': 'same-origin',
                    cookie: '__Host-erp-session=' + handle,
                },
            }, (res) => {
                let html = '';
                res.setEncoding('utf8');
                res.on('data', (part) => (html += part));
                res.on('end', () => resolve(html));
            });
            call.on('error', reject);
            call.end();
        }),
        ask: (text, page, more = {}) => send('ask', { text, page, screen: null, ...more }),
    };
}
const answerOf = (events) => {
    const answer = events.find((event) => event.type === 'answer');
    strict_1.default.ok(answer, 'no answer: ' + JSON.stringify(events).slice(0, 2_000));
    return answer;
};
exports.answerOf = answerOf;
