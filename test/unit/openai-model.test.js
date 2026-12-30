"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * AI-BUILD-1 slice 3: the OpenAI drafting adapter against a local stand-in.
 * The tools go out as functions, a tool call comes back as a turn with its
 * usage (cached input split out), and a provider error never carries the key.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_http_1 = require("node:http");
const node_test_1 = __importDefault(require("node:test"));
const keys_js_1 = require("../../packages/operations-agent/src/keys.js");
const openai_model_js_1 = require("../../packages/operations-agent/src/openai-model.js");
// Not shaped like a provider key, so the repository secret scan stays clean.
const KEY = 'local-stand-in-credential-0123456789';
async function standIn(reply) {
    const seen = [];
    const server = (0, node_http_1.createServer)((request, response) => {
        let text = '';
        request.on('data', (chunk) => (text += chunk.toString()));
        request.on('end', () => {
            const body = JSON.parse(text);
            seen.push({ auth: request.headers.authorization, body });
            const answer = reply(body);
            response.writeHead(answer.status, { 'content-type': 'application/json' });
            response.end(JSON.stringify(answer.body));
        });
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address();
    return {
        baseURL: `http://127.0.0.1:${String(port)}`,
        seen,
        close: () => new Promise((done) => {
            server.closeAllConnections();
            server.close(() => done());
        }),
    };
}
(0, node_test_1.default)('the OpenAI adapter sends tools as functions and reads a tool call', async () => {
    const server = await standIn(() => ({
        status: 200,
        body: {
            status: 'completed',
            output: [
                { type: 'reasoning', id: 'rs_1', summary: [] },
                {
                    type: 'function_call',
                    call_id: 'call_1',
                    name: 'draft_customization',
                    arguments: '{"kind":"addField"}',
                },
            ],
            usage: {
                input_tokens: 1000,
                output_tokens: 50,
                input_tokens_details: { cached_tokens: 800 },
            },
        },
    }));
    try {
        const model = (0, openai_model_js_1.openAiModel)({
            key: new keys_js_1.ModelKey(KEY),
            modelId: 'gpt-test',
            effort: 'medium',
            baseURL: server.baseURL,
        });
        const turn = await model.next({
            system: 'system text',
            tools: [
                {
                    name: 'draft_customization',
                    description: 'Draft one change.',
                    inputSchema: { type: 'object', properties: {} },
                },
            ],
            conversation: [{ role: 'user', text: 'Add a field' }],
        });
        strict_1.default.deepEqual(turn.toolCalls, [
            {
                id: 'call_1',
                name: 'draft_customization',
                input: { kind: 'addField' },
            },
        ]);
        strict_1.default.equal(turn.stop, 'tools');
        strict_1.default.deepEqual(turn.usage, {
            inputTokens: 200,
            outputTokens: 50,
            cacheReadTokens: 800,
            cacheWriteTokens: 0,
        });
        const sent = server.seen[0];
        strict_1.default.equal(sent.auth, `Bearer ${KEY}`);
        strict_1.default.deepEqual(sent.body.reasoning, { effort: 'medium' });
        strict_1.default.equal(sent.body.instructions, 'system text');
        strict_1.default.deepEqual(sent.body.input, [
            { role: 'user', content: 'Add a field' },
        ]);
        strict_1.default.equal(sent.body.tools[0].name, 'draft_customization');
    }
    finally {
        await server.close();
    }
});
(0, node_test_1.default)('an OpenAI error never carries the key', async () => {
    const server = await standIn(() => ({
        status: 400,
        body: { error: { message: `bad request for key ${KEY}` } },
    }));
    try {
        const model = (0, openai_model_js_1.openAiModel)({
            key: new keys_js_1.ModelKey(KEY),
            modelId: 'gpt-test',
            baseURL: server.baseURL,
        });
        await strict_1.default.rejects(model.next({
            system: 's',
            tools: [],
            conversation: [{ role: 'user', text: 'x' }],
        }), (error) => {
            strict_1.default.equal(error.name, 'OpenAiAPIError');
            strict_1.default.ok(!error.message.includes(KEY));
            strict_1.default.match(error.message, /\[model key\]/u);
            return true;
        });
    }
    finally {
        await server.close();
    }
});
