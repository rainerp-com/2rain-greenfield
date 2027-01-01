import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { connect } from 'node:tls';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Agent, request } from 'node:https';

/**
 * OWNER-JOURNEYS-5. A staff listener started as a deployment starts it:
 * `node apps/api/src/staff-main.ts <mode>` (`erp`, `identity` or, since
 * SIGN-HOSTED-PROOF-1, `contact`) in its own
 * process, configured only through the documented deployment settings (its
 * own database login, TLS files, rate key file), bound to `address` on the
 * realm's port. The test's listener on 127.0.0.1 then forwards each request
 * unchanged to it, as a deployment's ingress does, and sees every request
 * (the one-for-one log). Nothing here hands the process a service, a pool or
 * a draft writer.
 */
export interface DeployedStaffProcess {
  readonly mode: string;
  readonly output: () => string;
  readonly stop: () => Promise<void>;
  /** Forward one request to the process, unchanged; streams both ways. */
  readonly forward: (req: IncomingMessage, res: ServerResponse) => void;
}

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
  // OPEN-FOUR-1: the reader of files.
  'NORTH_STAR_FILE_TEXT',
  'NORTH_STAR_FILE_TEXT_DATABASE_URL',
  'NORTHSTAR_RECEIPT_ROOT_KIDS',
  'RECEIPT_SIGNER_DATABASE_URL',
  'RECEIPT_SEALER_DIR',
];

/** The test's environment without any withheld setting. */
export function deployedEnvironment(): NodeJS.ProcessEnv {
  const inherited = { ...process.env };
  for (const name of WITHHELD) delete inherited[name];
  return inherited;
}

export async function startDeployedStaffProcess(input: {
  readonly mode: 'erp' | 'identity' | 'contact';
  readonly host: string;
  readonly port: number;
  readonly address: string;
  readonly ca: Buffer;
  readonly env: Readonly<Record<string, string>>;
  /**
   * OWNER-REPAIR-1: forward as the documented ingress does (docs/operations/
   * staff-signin.md): X-Real-IP is overwritten with the address the browser
   * connected from, and the process is told this listener is its ingress.
   */
  readonly clientAddresses?: boolean;
}): Promise<DeployedStaffProcess> {
  const inherited = deployedEnvironment();
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', 'apps/api/src/staff-main.ts', input.mode],
    {
      env: {
        ...inherited,
        ...input.env,
        ...(input.clientAddresses && {
          STAFF_TRUSTED_INGRESS_ADDRESSES: '127.0.0.1',
        }),
        STAFF_BIND_ADDRESS: input.address,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let output = '';
  const keep = (chunk: unknown) => {
    output = (output + String(chunk)).slice(-20_000);
  };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  const exit = new Promise<void>((resolve) =>
    child.once('exit', () => resolve()),
  );
  const stop = async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    child.kill('SIGTERM');
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      exit,
      new Promise<void>((resolve) => {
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
    assert.equal(
      child.exitCode,
      null,
      'the staff ' + input.mode + ' process ended: ' + output,
    );
    const ready = await new Promise<boolean>((resolve) => {
      const socket = connect({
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
    if (ready) break;
    if (Date.now() > deadline) {
      await stop();
      assert.fail(
        'the staff ' + input.mode + ' process did not listen: ' + output,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  // One connection per request. A kept connection can be closed by the server
  // (5 s idle) in the moment this proxy re-uses it: that answered 502 for a
  // stylesheet on GitHub (run 50984685790), a fault of this helper, not of the
  // process under test.
  const agent = new Agent({ keepAlive: false, maxSockets: 32 });
  const forward = (req: IncomingMessage, res: ServerResponse) => {
    const upstream = request(
      {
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
      },
      (answer) => {
        // Raw headers keep every Set-Cookie line as the process wrote it.
        const headers: string[] = [];
        for (let i = 0; i < answer.rawHeaders.length; i += 2) {
          const name = answer.rawHeaders[i]!.toLowerCase();
          if (name === 'connection' || name === 'keep-alive') continue;
          headers.push(answer.rawHeaders[i]!, answer.rawHeaders[i + 1]!);
        }
        res.writeHead(answer.statusCode ?? 502, headers);
        answer.pipe(res);
      },
    );
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502);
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
