"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STAFF_ERP_PROCESS_APPLICATION = void 0;
exports.startStaffErpProcess = startStaffErpProcess;
/**
 * TASKS-SURVIVE-3: the staff ERP (`createPilotApplication`, what `staff erp`
 * starts) in a Node process of its own, on the staff fixture's database and
 * realm, so a test can SIGKILL it the way a host dies or a deploy replaces it.
 * The fixture's HTTPS front forwards each request to the process it chooses;
 * the process sees the same headers, cookies and client address as an
 * in-process listener. Run directly, the module is the child: it reads its
 * settings from the environment and prints one READY line.
 */
const node_child_process_1 = require("node:child_process");
const node_http_1 = require("node:http");
const node_path_1 = require("node:path");
const node_readline_1 = require("node:readline");
/** The `application_name` of every database connection a staff ERP process opens. */
exports.STAFF_ERP_PROCESS_APPLICATION = 'staff-erp-process';
async function startStaffErpProcess(settings) {
    const child = (0, node_child_process_1.spawn)(process.execPath, ['--import', 'tsx', (0, node_path_1.join)(__dirname, 'staff-erp-process.ts'), '--serve'], {
        env: {
            ...process.env,
            // Names its database connections, so a test can find this process's.
            PGAPPNAME: exports.STAFF_ERP_PROCESS_APPLICATION,
            STAFF_ERP_PROCESS_SETTINGS: JSON.stringify({
                runtimeDatabaseUrl: settings.runtimeDatabaseUrl,
                approvalDatabaseUrl: settings.approvalDatabaseUrl,
                realm: settings.realm,
                rateKey: settings.rateKey.toString('base64'),
                identityCa: settings.identityCa.toString('base64'),
                confirmationGrantRows: settings.confirmationGrantRows,
            }),
        },
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    const written = [];
    child.stderr.on('data', (chunk) => {
        written.push(chunk.toString('utf8'));
    });
    const exited = new Promise((resolve) => child.once('exit', () => resolve()));
    const port = await new Promise((resolve, reject) => {
        const lines = (0, node_readline_1.createInterface)({ input: child.stdout });
        lines.on('line', (line) => {
            written.push(`${line}\n`);
            const ready = /^STAFF-ERP-PROCESS READY (\d+)$/u.exec(line);
            if (ready)
                resolve(Number(ready[1]));
        });
        child.once('exit', (code) => reject(new Error(`staff ERP process exited before it listened: ${String(code)} ${written.join('')}`)));
    });
    return {
        port,
        child,
        output: () => written.join(''),
        async kill() {
            if (child.exitCode === null && child.signalCode === null)
                child.kill('SIGKILL');
            await exited;
        },
        forward(req, res) {
            const upstream = (0, node_http_1.request)({
                hostname: '127.0.0.1',
                port,
                path: req.url,
                method: req.method,
                headers: req.headers,
            }, (answer) => {
                res.writeHead(answer.statusCode ?? 502, answer.headers);
                answer.pipe(res);
            });
            upstream.on('error', () => {
                if (!res.headersSent)
                    res.writeHead(502);
                res.end();
            });
            req.pipe(upstream);
        },
    };
}
if (process.argv.includes('--serve')) {
    void import('../../apps/api/src/pilot-composition-root.js').then(async ({ createPilotApplication }) => {
        const settings = JSON.parse(process.env.STAFF_ERP_PROCESS_SETTINGS);
        const pilot = await createPilotApplication({
            runtimeDatabaseUrl: settings.runtimeDatabaseUrl,
            ...(settings.approvalDatabaseUrl
                ? { approvalDatabaseUrl: settings.approvalDatabaseUrl }
                : {}),
            ...(settings.confirmationGrantRows
                ? { confirmationGrantRows: settings.confirmationGrantRows }
                : {}),
            realm: settings.realm,
            rateKey: Buffer.from(settings.rateKey, 'base64'),
            identityCa: Buffer.from(settings.identityCa, 'base64'),
        });
        pilot.server.listen(0, '127.0.0.1', () => {
            const address = pilot.server.address();
            if (!address || typeof address === 'string')
                process.exit(1);
            process.stdout.write(`STAFF-ERP-PROCESS READY ${address.port}\n`);
        });
    });
}
