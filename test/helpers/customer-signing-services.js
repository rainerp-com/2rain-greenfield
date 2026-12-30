"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.prepareCustomerSigning = prepareCustomerSigning;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_https_1 = require("node:https");
const node_net_1 = require("node:net");
const node_path_1 = require("node:path");
const node_util_1 = require("node:util");
const from_blank_debts_js_1 = require("./from-blank-debts.js");
const staff_deployed_processes_js_1 = require("./staff-deployed-processes.js");
const HOST = 'contact.customer.test';
const POLICY = 'hosted-proof';
/** Speaks clamd's INSTREAM on a local socket and finds every file clean. */
async function virusScannerStandIn(path, inspected) {
    const daemon = (0, node_net_1.createServer)((socket) => {
        let frame = Buffer.alloc(0);
        socket.on('error', () => socket.destroy());
        socket.on('data', (data) => {
            frame = Buffer.concat([frame, data]);
            if (frame.length < 14)
                return;
            const length = frame.readUInt32BE(10);
            if (frame.length < 18 + length)
                return;
            if (frame.subarray(0, 10).toString() !== 'zINSTREAM\0' ||
                frame.readUInt32BE(14 + length) !== 0)
                return void socket.destroy();
            inspected.push((0, node_crypto_1.createHash)('sha256')
                .update(frame.subarray(14, 14 + length))
                .digest('hex'));
            socket.end('stream: OK\0');
        });
    });
    await new Promise((resolve, reject) => daemon.once('error', reject).listen(path, resolve));
    return () => new Promise((resolve) => daemon.close(() => resolve()));
}
/** A long-running process that serves no HTTPS of its own. */
function background(args, env) {
    const child = (0, node_child_process_1.spawn)(process.execPath, ['--import', 'tsx', ...args], {
        env: { ...(0, staff_deployed_processes_js_1.deployedEnvironment)(), ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    for (const stream of [child.stdout, child.stderr])
        stream.on('data', (chunk) => {
            output = (output + String(chunk)).slice(-20_000);
        });
    const exit = new Promise((resolve) => child.once('exit', () => resolve()));
    const ended = () => child.exitCode !== null || child.signalCode !== null;
    return {
        output: () => output,
        ended,
        stop: async () => {
            if (ended())
                return;
            child.kill('SIGTERM');
            const timer = setTimeout(() => child.kill('SIGKILL'), 10_000);
            await exit;
            clearTimeout(timer);
        },
    };
}
/** One hosting step: runs to its end and must succeed. */
async function hostingStep(args, env) {
    const { stdout } = await (0, node_util_1.promisify)(node_child_process_1.execFile)(process.execPath, ['--import', 'tsx', ...args], { env: { ...(0, staff_deployed_processes_js_1.deployedEnvironment)(), ...env } });
    return stdout.trim();
}
async function prepareCustomerSigning(input) {
    const { realm, databaseUrl: db } = input;
    // BOOKED-STAGES-1: an owner whose design went live by clicking holds these
    // rights already (DOC-GRANTS-1); an empty list gives none and owes nothing.
    const { permissions } = input;
    const grant = async () => {
        for (const [permission, resource] of permissions) {
            const granted = await input.pool.query(`INSERT INTO platform.current_policy_permission_grants
           (tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT tenant_id,environment_id,role_id,$3,$4 FROM platform.current_policy_roles
          WHERE tenant_id=$1 AND environment_id=$2 AND role_key='staff-owner' AND revoked_at IS NULL`, [realm.tenantId, realm.environmentId, permission, resource]);
            // A permission the seat already has would fail here: drop the debt.
            strict_1.default.equal(granted.rowCount, 1, 'no owner seat for ' + permission);
        }
    };
    if (permissions.length)
        await (0, from_blank_debts_js_1.fixtureGrantsSigningPermissions)(input.debts, grant);
    const dir = (0, node_path_1.join)(input.directory, 'signing');
    const sealerDirectory = (0, node_path_1.join)(dir, 'sealer');
    await (0, promises_1.mkdir)(sealerDirectory, { recursive: true, mode: 0o700 });
    const at = (name) => (0, node_path_1.join)(dir, name);
    await (0, node_util_1.promisify)(node_child_process_1.execFile)('openssl', [
        ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1'],
        ...['-keyout', at('contact.key'), '-out', at('contact.cert')],
        ...['-subj', '/CN=' + HOST, '-addext', 'subjectAltName=DNS:' + HOST],
    ]);
    const tls = {
        key: await (0, promises_1.readFile)(at('contact.key')),
        cert: await (0, promises_1.readFile)(at('contact.cert')),
    };
    await (0, promises_1.writeFile)(at('invitations'), (0, node_crypto_1.generateKeyPairSync)('ed25519').privateKey.export({
        type: 'pkcs8',
        format: 'pem',
    }), { mode: 0o600 });
    await (0, promises_1.writeFile)(at('channel'), (0, node_crypto_1.randomBytes)(32), { mode: 0o600 });
    // The test's listener stands where the ingress does; it sees each request.
    const requests = [];
    const front = (0, node_https_1.createServer)(tls);
    await new Promise((resolve, reject) => front.once('error', reject).listen(0, '127.0.0.1', resolve));
    input.onClose(async () => {
        front.closeAllConnections();
        await new Promise((resolve) => front.close(() => resolve()));
    });
    const address = front.address();
    strict_1.default.ok(address && typeof address === 'object');
    const origin = 'https://' + HOST + ':' + String(address.port);
    const contactRealm = {
        CONTACT_ORIGIN: origin,
        CONTACT_RP_ID: 'customer.test',
        CONTACT_RESTORE_GENERATION: (0, node_crypto_1.randomUUID)(),
    };
    const sealer = {
        RECEIPT_SIGNER_DATABASE_URL: db('north_star_receipt_signer'),
        RECEIPT_SEALER_DIR: sealerDirectory,
        RECEIPT_SEALER_OPERATOR: 'hosting company',
    };
    const inspected = [];
    input.onClose(await virusScannerStandIn(at('clamd'), inspected));
    const scanner = background(['apps/api/src/staff-main.ts', 'scanner'], {
        DOCUMENT_SCANNER_DATABASE_URL: db('north_star_document_scanner'),
        DOCUMENT_SCANNER_SOCKET: at('scan'),
        DOCUMENT_CLAMD_SOCKET: at('clamd'),
        DOCUMENT_SCANNER_POLICY_REVISION: POLICY,
    });
    input.onClose(scanner.stop);
    const [, rootKid] = await Promise.all([
        hostingStep(['apps/api/src/staff-main.ts', 'contact-provision'], {
            ...input.settings,
            ...contactRealm,
            STAFF_INSTALLER_DATABASE_URL: db('postgres'),
        }),
        hostingStep(['apps/api/src/receipt-sealer.ts', 'init-root'], sealer),
    ]);
    strict_1.default.match(rootKid, /^[0-9a-f]{64}$/u);
    const sealing = background(['apps/api/src/receipt-sealer.ts', 'start'], sealer);
    input.onClose(sealing.stop);
    for (const deadline = Date.now() + 90_000;;) {
        strict_1.default.ok(!scanner.ended(), 'the scanner ended: ' + scanner.output());
        const ready = await new Promise((resolve) => {
            const socket = (0, node_net_1.connect)(at('scan'));
            socket.once('connect', () => {
                socket.destroy();
                resolve(true);
            });
            socket.once('error', () => resolve(false));
        });
        if (ready)
            break;
        strict_1.default.ok(Date.now() < deadline, 'the scanner did not listen');
        await new Promise((resolve) => setTimeout(resolve, 250));
    }
    strict_1.default.ok(!sealing.ended(), 'the sealer ended: ' + sealing.output());
    const documents = {
        DOCUMENT_SCANNER_SOCKET: at('scan'),
        DOCUMENT_SCANNER_POLICY_REVISION: POLICY,
    };
    const roots = { NORTHSTAR_RECEIPT_ROOT_KIDS: rootKid };
    let contactOutput = () => '';
    return {
        origin,
        spki: (0, node_crypto_1.createHash)('sha256')
            .update(new node_crypto_1.X509Certificate(tls.cert).publicKey.export({
            type: 'spki',
            format: 'der',
        }))
            .digest('base64'),
        rootKid,
        requests,
        inspected,
        settings: {
            identity: {
                ...contactRealm,
                CONTACT_SIGNING_KEY_FILE: at('invitations'),
                CONTACT_CHANNEL_KEY_FILE: at('channel'),
            },
            erp: { CONTACT_ORIGIN: origin, ...documents, ...roots },
        },
        start: async () => {
            const contact = await (0, staff_deployed_processes_js_1.startDeployedStaffProcess)({
                mode: 'contact',
                host: HOST,
                port: address.port,
                address: '127.0.0.2',
                ca: tls.cert,
                env: {
                    ...input.settings,
                    ...contactRealm,
                    ...documents,
                    ...roots,
                    STAFF_TLS_KEY_FILE: at('contact.key'),
                    STAFF_TLS_CERT_FILE: at('contact.cert'),
                    STAFF_IDENTITY_CA_FILE: (0, node_path_1.join)(input.directory, 'cert'),
                    CONTACT_READER_DATABASE_URL: db('north_star_contact'),
                    CONTACT_CHANNEL_KEY_FILE: at('channel'),
                },
            });
            input.onClose(contact.stop);
            contactOutput = contact.output;
            front.on('request', (req, res) => {
                requests.push({ method: req.method ?? '', path: req.url ?? '' });
                contact.forward(req, res);
            });
        },
        output: () => JSON.stringify({
            contact: contactOutput(),
            scanner: scanner.output(),
            sealer: sealing.output(),
        }),
    };
}
