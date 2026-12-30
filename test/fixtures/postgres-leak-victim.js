"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_child_process_1 = require("node:child_process");
const postgres_js_1 = require("../helpers/postgres.js");
const mode = process.argv[2] ?? 'worker';
async function main() {
    if (mode === 'parent') {
        (0, node_child_process_1.spawn)(process.execPath, ['--import', 'tsx', __filename, 'worker'], {
            stdio: ['ignore', 'inherit', 'inherit'],
        });
        process.stdin.resume();
    }
    else if (mode === 'worker') {
        process.once('SIGUSR2', () => {
            setImmediate(() => {
                throw new Error('POSTGRES_LEAK_VICTIM_UNCAUGHT');
            });
        });
        await (0, postgres_js_1.withEphemeralPostgres)('leak-guard-victim', async ({ containerName }) => {
            process.stdout.write(`POSTGRES_LEAK_VICTIM=${JSON.stringify({
                containerName,
                parentPid: process.ppid,
                pid: process.pid,
            })}\n`);
            await new Promise(() => {
                setInterval(() => undefined, 1_000);
            });
        });
    }
    else {
        throw new Error(`unknown PostgreSQL leak victim mode: ${mode}`);
    }
}
void main().catch((error) => {
    setImmediate(() => {
        throw error;
    });
});
