"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.deployedEnvironment = deployedEnvironment;
exports.startDeployedStaffProcess = startDeployedStaffProcess;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_tls_1 = require("node:tls");
const node_https_1 = require("node:https");
/** Settings a staff process must not inherit from the test's environment. */
const WITHHELD = [
    'NORTH_STAR_LOCAL_DEMO_IDENTITY',
    'STAFF_ERP_DRAFTING',
    'STAFF_ERP_ASSISTANT',
    'STAFF_WORKER_HOUSEKEEPING',
    'STAFF_ERP_CUSTOMIZE',
    // SIGNIN-KEY-1: the chat, and the AI provider's settings.
    'STAFF_ERP_CHAT',
    'NORTH_STAR_AGENT_KEY_FILE',
    'NORTH_STAR_CUSTOMIZE_MODEL',
    'ANTHROPIC_API_KEY',
    'ANTHROPIC_BASE_URL',
    'STAFF_COMPILED_APPLICATION_FILE',
    'STAFF_AUTHORED_APPLICATION_FILE',
    'CONTACT_ORIGIN',
    'STAFF_TRUSTED_INGRESS_ADDRESSES',
    // SIGN-HOSTED-PROOF-1: signing settings reach a process only by its `env`.
    'CONTACT_RP_ID',
    'CONTACT_RESTORE_GENERATION',
    'CONTACT_SIGNING_KEY_FILE',
    'CONTACT_CHANNEL_KEY_FILE',
    'CONTACT_READER_DATABASE_URL',
    'DOCUMENT_SCANNER_DATABASE_URL',
    'DOCUMENT_SCANNER_SOCKET',
    'DOCUMENT_SCANNER_POLICY_REVISION',
    'DOCUMENT_CLAMD_SOCKET',
    'NORTHSTAR_RECEIPT_ROOT_KIDS',
    'RECEIPT_SIGNER_DATABASE_URL',
    'RECEIPT_SEALER_DIR',
];
/** The test's environment without any withheld setting. */
function deployedEnvironment() {
    const inherited = { ...process.env };
    for (const name of WITHHELD)
        delete inherited[name];
    return inherited;
}
async function startDeployedStaffProcess(input) {
    const inherited = deployedEnvironment();
    const child = (0, node_child_process_1.spawn)(process.execPath, ['--import', 'tsx', 'apps/api/src/staff-main.ts', input.mode], {
        env: {
            ...inherited,
            ...input.env,
            ...(input.clientAddresses && {
                STAFF_TRUSTED_INGRESS_ADDRESSES: '127.0.0.1',
            }),
            STAFF_BIND_ADDRESS: input.address,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const keep = (chunk) => {
        output = (output + String(chunk)).slice(-20_000);
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    const exit = new Promise((resolve) => child.once('exit', () => resolve()));
    const stop = async () => {
        if (child.exitCode !== null || child.signalCode !== null)
            return;
        child.kill('SIGTERM');
        let timer;
        await Promise.race([
            exit,
            new Promise((resolve) => {
                timer = setTimeout(() => {
                    child.kill('SIGKILL');
                    resolve();
                }, 10_000);
            }),
        ]);
        clearTimeout(timer);
    };
    // Listening: a TLS handshake on its address and port succeeds.
    const deadline = Date.now() + 90_000;
    for (;;) {
        strict_1.default.equal(child.exitCode, null, 'the staff ' + input.mode + ' process ended: ' + output);
        const ready = await new Promise((resolve) => {
            const socket = (0, node_tls_1.connect)({
                host: input.address,
                port: input.port,
                servername: input.host,
                ca: input.ca,
            });
            socket.once('secureConnect', () => {
                socket.end();
                resolve(true);
            });
            socket.once('error', () => resolve(false));
        });
        if (ready)
            break;
        if (Date.now() > deadline) {
            await stop();
            strict_1.default.fail('the staff ' + input.mode + ' process did not listen: ' + output);
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
    }
    // One connection per request. A kept connection can be closed by the server
    // (5 s idle) in the moment this proxy re-uses it: that answered 502 for a
    // stylesheet on GitHub (run 50984685790), a fault of this helper, not of the
    // process under test.
    const agent = new node_https_1.Agent({ keepAlive: false, maxSockets: 32 });
    const forward = (req, res) => {
        const upstream = (0, node_https_1.request)({
            host: input.address,
            port: input.port,
            servername: input.host,
            ca: input.ca,
            agent,
            method: req.method,
            path: req.url,
            headers: input.clientAddresses
                ? { ...req.headers, 'x-real-ip': req.socket.remoteAddress ?? '' }
                : req.headers,
        }, (answer) => {
            // Raw headers keep every Set-Cookie line as the process wrote it.
            const headers = [];
            for (let i = 0; i < answer.rawHeaders.length; i += 2) {
                const name = answer.rawHeaders[i].toLowerCase();
                if (name === 'connection' || name === 'keep-alive')
                    continue;
                headers.push(answer.rawHeaders[i], answer.rawHeaders[i + 1]);
            }
            res.writeHead(answer.statusCode ?? 502, headers);
            answer.pipe(res);
        });
        upstream.on('error', () => {
            if (!res.headersSent)
                res.writeHead(502);
            res.end();
        });
        req.pipe(upstream);
    };
    return {
        mode: input.mode,
        output: () => output,
        stop: async () => {
            agent.destroy();
            await stop();
        },
        forward,
    };
}
