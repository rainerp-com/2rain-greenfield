import { spawn } from 'node:child_process';
export async function startFixtureProcess(options) {
    const child = spawn(options.command, [...options.args], {
        cwd: options.cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    let exitedAlready = false;
    let exitCode = null;
    let exitSignal = null;
    const exited = new Promise((resolve) => {
        child.once('exit', (code, signal) => {
            exitCode = code;
            exitSignal = signal;
            exitedAlready = true;
            resolve();
        });
        child.once('error', () => {
            exitedAlready = true;
            resolve();
        });
    });
    const stop = async () => {
        if (!exitedAlready)
            child.kill('SIGTERM');
        const stalled = await didNotSettleWithin(exited, options.stopMilliseconds);
        if (stalled) {
            child.kill('SIGKILL');
            await didNotSettleWithin(exited, 5_000);
        }
        return { exited: !stalled, code: exitCode, signal: exitSignal, output };
    };
    child.stdout.on('data', (chunk) => {
        output += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
        output += chunk.toString();
    });
    const url = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            reject(new Error(`the fixture printed no URL within ${String(options.startupMilliseconds)} ms; output so far:\n${output}`));
        }, options.startupMilliseconds);
        const look = () => {
            const match = options.readyPattern.exec(output);
            if (match?.[1] !== undefined) {
                clearTimeout(timer);
                resolve(match[1]);
            }
        };
        child.stdout.on('data', look);
        child.once('exit', () => {
            clearTimeout(timer);
            reject(new Error(`the fixture exited before it was ready:\n${output}`));
        });
        child.once('error', (error) => {
            clearTimeout(timer);
            reject(error);
        });
    }).catch(async (error) => {
        await stop();
        throw error;
    });
    return { url, output: () => output, stop };
}
/** True when the promise did NOT settle within the deadline. */
async function didNotSettleWithin(promise, milliseconds) {
    let timer;
    const deadline = new Promise((resolve) => {
        timer = setTimeout(() => resolve('late'), milliseconds);
    });
    try {
        return ((await Promise.race([promise.then(() => 'done'), deadline])) ===
            'late');
    }
    finally {
        clearTimeout(timer);
    }
}
