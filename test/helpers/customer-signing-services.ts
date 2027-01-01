import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  X509Certificate,
} from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer as createSecureServer, type Server } from 'node:https';
import { connect, createServer } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type pg from 'pg';
import { scannerProbe } from '../../apps/api/src/scanner-limits.js';
import type { StaffRealm } from '../../apps/api/src/staff-protocol.js';
import {
  fixtureGrantsSigningPermissions,
  type DebtLedger,
} from './from-blank-debts.js';
import {
  deployedEnvironment,
  startDeployedStaffProcess,
} from './staff-deployed-processes.js';

/**
 * SIGN-HOSTED-PROOF-1. Everything beside the staff ERP and identity processes
 * that a deployment runs for customer signatures: `staff contact` (the
 * customer origin), `staff scanner` and the receipt sealer, each its own
 * process on its own database login, set up by the documented hosting steps
 * (`staff contact-provision`, `sealer:init-root`; docs/operations/
 * staff-signin.md and receipt-keys.md). The one stand-in is the virus scanner
 * behind `staff scanner`'s ClamAV socket. The customer origin has its own TLS
 * certificate, so a customer's browser that trusts only that one cannot reach
 * a staff page.
 *
 * Ruling O3 (the owner may still change it): the hosting company runs the
 * sealer as its own account and gives the business the root key ID. Here only
 * the sealer process is given the key directory and the signer login; the ERP
 * and the customer origin get the root key ID, and no other process gets any
 * of it. Every key is made for this run in
 * the fixture's temporary directory, which the fixture deletes.
 */
export interface CustomerSigning {
  readonly origin: string;
  /** Pins the customer origin's certificate, and no other. */
  readonly spki: string;
  /** What the hosting company hands the business: the root key's ID. */
  readonly rootKid: string;
  /** Every request the customer origin received, in order. */
  readonly requests: { method: string; path: string }[];
  /** SHA-256 of each file the virus-scanner stand-in was shown. */
  readonly inspected: string[];
  readonly settings: {
    readonly identity: Readonly<Record<string, string>>;
    readonly erp: Readonly<Record<string, string>>;
  };
  /** Start the customer origin once the identity service listens. */
  readonly start: () => Promise<void>;
  /** The last output of the processes started here, for a failure. */
  readonly output: () => string;
}

const HOST = 'contact.customer.test';
const POLICY = 'hosted-proof';

/** What clamd says of a file it did not look at whole. */
const LEFT_OUT = 'stream: Heuristics.Limits.Exceeded.MaxFileSize FOUND\0';
/** Speaks clamd's INSTREAM on a local socket and finds every file clean. */
export async function virusScannerStandIn(path: string, inspected: string[]) {
  const daemon = createServer((socket) => {
    let frame = Buffer.alloc(0);
    socket.on('error', () => socket.destroy());
    socket.on('data', (data: Buffer) => {
      frame = Buffer.concat([frame, data]);
      if (frame.length < 14) return;
      const length = frame.readUInt32BE(10);
      if (frame.length < 18 + length) return;
      if (
        frame.subarray(0, 10).toString() !== 'zINSTREAM\0' ||
        frame.readUInt32BE(14 + length) !== 0
      )
        return void socket.destroy();
      const asked = frame.subarray(14, 14 + length);
      void scannerProbe().then((probe) => {
        if (asked.equals(probe)) return socket.end(LEFT_OUT);
        inspected.push(createHash('sha256').update(asked).digest('hex'));
        socket.end('stream: OK\0');
      });
    });
  });
  await new Promise<void>((resolve, reject) =>
    daemon.once('error', reject).listen(path, resolve),
  );
  return () => new Promise<void>((resolve) => daemon.close(() => resolve()));
}

/** A long-running process that serves no HTTPS of its own. */
export function background(
  args: readonly string[],
  env: Record<string, string>,
) {
  const child = spawn(process.execPath, ['--import', 'tsx', ...args], {
    env: { ...deployedEnvironment(), ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (chunk: unknown) => {
      output = (output + String(chunk)).slice(-20_000);
    });
  const exit = new Promise<void>((resolve) =>
    child.once('exit', () => resolve()),
  );
  const ended = () => child.exitCode !== null || child.signalCode !== null;
  return {
    output: () => output,
    ended,
    stop: async () => {
      if (ended()) return;
      child.kill('SIGTERM');
      const timer = setTimeout(() => child.kill('SIGKILL'), 10_000);
      await exit;
      clearTimeout(timer);
    },
  };
}

/** One hosting step: runs to its end and must succeed. */
async function hostingStep(
  args: readonly string[],
  env: Record<string, string>,
) {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['--import', 'tsx', ...args],
    { env: { ...deployedEnvironment(), ...env } },
  );
  return stdout.trim();
}

export async function prepareCustomerSigning(input: {
  readonly pool: pg.Pool;
  readonly realm: StaffRealm;
  readonly databaseUrl: (user: string) => string;
  /** The fixture's temporary directory; it deletes it. */
  readonly directory: string;
  /** The realm settings every staff process shares. */
  readonly settings: Readonly<Record<string, string>>;
  /** Permission and resource pairs the owner's seat lacks; [] for none. */
  readonly permissions: readonly (readonly [string, string])[];
  readonly debts: DebtLedger | undefined;
  readonly onClose: (close: () => Promise<unknown>) => void;
}): Promise<CustomerSigning> {
  const { realm, databaseUrl: db } = input;
  // BOOKED-STAGES-1: an owner whose design went live by clicking holds these
  // rights already (DOC-GRANTS-1); an empty list gives none and owes nothing.
  const { permissions } = input;
  const grant = async () => {
    for (const [permission, resource] of permissions) {
      const granted = await input.pool.query(
        `INSERT INTO platform.current_policy_permission_grants
           (tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT tenant_id,environment_id,role_id,$3,$4 FROM platform.current_policy_roles
          WHERE tenant_id=$1 AND environment_id=$2 AND role_key='staff-owner' AND revoked_at IS NULL`,
        [realm.tenantId, realm.environmentId, permission, resource],
      );
      // A permission the seat already has would fail here: drop the debt.
      assert.equal(granted.rowCount, 1, 'no owner seat for ' + permission);
    }
  };
  if (permissions.length)
    await fixtureGrantsSigningPermissions(input.debts, grant);

  const dir = join(input.directory, 'signing');
  const sealerDirectory = join(dir, 'sealer');
  await mkdir(sealerDirectory, { recursive: true, mode: 0o700 });
  const at = (name: string) => join(dir, name);
  await promisify(execFile)('openssl', [
    ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1'],
    ...['-keyout', at('contact.key'), '-out', at('contact.cert')],
    ...['-subj', '/CN=' + HOST, '-addext', 'subjectAltName=DNS:' + HOST],
  ]);
  const tls = {
    key: await readFile(at('contact.key')),
    cert: await readFile(at('contact.cert')),
  };
  await writeFile(
    at('invitations'),
    generateKeyPairSync('ed25519').privateKey.export({
      type: 'pkcs8',
      format: 'pem',
    }),
    { mode: 0o600 },
  );
  await writeFile(at('channel'), randomBytes(32), { mode: 0o600 });

  // The test's listener stands where the ingress does; it sees each request.
  const requests: CustomerSigning['requests'] = [];
  const front: Server = createSecureServer(tls);
  await new Promise<void>((resolve, reject) =>
    front.once('error', reject).listen(0, '127.0.0.1', resolve),
  );
  input.onClose(async () => {
    front.closeAllConnections();
    await new Promise<void>((resolve) => front.close(() => resolve()));
  });
  const address = front.address();
  assert.ok(address && typeof address === 'object');
  const origin = 'https://' + HOST + ':' + String(address.port);
  const contactRealm = {
    CONTACT_ORIGIN: origin,
    CONTACT_RP_ID: 'customer.test',
    CONTACT_RESTORE_GENERATION: randomUUID(),
  };
  const sealer = {
    RECEIPT_SIGNER_DATABASE_URL: db('north_star_receipt_signer'),
    RECEIPT_SEALER_DIR: sealerDirectory,
    RECEIPT_SEALER_OPERATOR: 'hosting company',
  };
  const inspected: string[] = [];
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
  assert.match(rootKid, /^[0-9a-f]{64}$/u);
  const sealing = background(
    ['apps/api/src/receipt-sealer.ts', 'start'],
    sealer,
  );
  input.onClose(sealing.stop);

  for (const deadline = Date.now() + 90_000; ;) {
    assert.ok(!scanner.ended(), 'the scanner ended: ' + scanner.output());
    const ready = await new Promise<boolean>((resolve) => {
      const socket = connect(at('scan'));
      socket.once('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.once('error', () => resolve(false));
    });
    if (ready) break;
    assert.ok(Date.now() < deadline, 'the scanner did not listen');
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.ok(!sealing.ended(), 'the sealer ended: ' + sealing.output());

  const documents = {
    DOCUMENT_SCANNER_SOCKET: at('scan'),
    DOCUMENT_SCANNER_POLICY_REVISION: POLICY,
  };
  const roots = { NORTHSTAR_RECEIPT_ROOT_KIDS: rootKid };
  let contactOutput = () => '';
  return {
    origin,
    spki: createHash('sha256')
      .update(
        new X509Certificate(tls.cert).publicKey.export({
          type: 'spki',
          format: 'der',
        }),
      )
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
      const contact = await startDeployedStaffProcess({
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
          STAFF_IDENTITY_CA_FILE: join(input.directory, 'cert'),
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
    output: () =>
      JSON.stringify({
        contact: contactOutput(),
        scanner: scanner.output(),
        sealer: sealing.output(),
      }),
  };
}
