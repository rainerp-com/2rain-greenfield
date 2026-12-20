import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * OWNER-ACTIVATION-2: the staff deployment's composition. `staff services`
 * starts each listed service (`STAFF_SERVICES`, default identity, erp and
 * worker) as its own child process running `staff <service>`, restarts one
 * that exits with back-off, and stops them all on SIGINT or SIGTERM. Each
 * child receives only its own database credentials: the identity and ERP
 * processes never see the worker's publishing, verifier or storage logins.
 */
export const SERVICE_DATABASE_SETTINGS = Object.freeze({
  identity: ['STAFF_IDENTITY_DATABASE_URL'],
  erp: ['STAFF_RUNTIME_DATABASE_URL', 'STAFF_APPROVAL_DATABASE_URL'],
  worker: [
    'STAFF_ACTIVATION_DATABASE_URL',
    'STAFF_PUBLISHING_DATABASE_URL',
    'STAFF_WORKER_RUNTIME_DATABASE_URL',
    'STAFF_MATERIALIZER_DATABASE_URL',
    'STAFF_MODULE_RUNTIME_DATABASE_URL',
    // TASKS-SURVIVE-3: the retention sweeps' login (north_star_workflow_worker).
    'STAFF_WORKFLOW_WORKER_DATABASE_URL',
  ],
  contact: ['CONTACT_READER_DATABASE_URL'],
  scanner: ['DOCUMENT_SCANNER_DATABASE_URL'],
} as const);

export type StaffService = keyof typeof SERVICE_DATABASE_SETTINGS;

const isService = (name: string): name is StaffService =>
  Object.hasOwn(SERVICE_DATABASE_SETTINGS, name);

/** Parse `STAFF_SERVICES`; an unknown or repeated name refuses. */
export function staffServices(value: string | undefined): StaffService[] {
  const names = (value ?? 'identity,erp,worker')
    .split(',')
    .map((name) => name.trim());
  if (
    names.length === 0 ||
    new Set(names).size !== names.length ||
    !names.every(isService)
  )
    throw new Error('STAFF_SERVICES lists an unknown or repeated service');
  return names as StaffService[];
}

/**
 * The child's environment: everything except database credentials, plus that
 * service's own. Any other `*_DATABASE_URL` (including the installer's) and
 * libpq's PG* variables are withheld.
 */
export function serviceEnvironment(
  service: StaffService,
  environment: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv {
  const own = new Set<string>(SERVICE_DATABASE_SETTINGS[service]);
  const child: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(environment)) {
    if (value === undefined) continue;
    if (/DATABASE_URL$/u.test(key) && !own.has(key)) continue;
    if (/^PG[A-Z]+$/u.test(key)) continue;
    child[key] = value;
  }
  return child;
}

const MAX_BACKOFF_MILLISECONDS = 60_000;

export async function superviseStaffServices(
  environment: NodeJS.ProcessEnv = process.env,
) {
  const services = staffServices(environment.STAFF_SERVICES);
  const entry = fileURLToPath(new URL('./staff-main.ts', import.meta.url));
  let stopping = false;
  const running = new Map<StaffService, ChildProcess>();
  // OWNER-ACTIVATION-3: a pending restart keeps the supervisor alive (its timer
  // is not un-ref'd), so the last child exiting is restarted rather than ending
  // the supervisor; a stop clears the pending restarts instead.
  const restarts = new Set<NodeJS.Timeout>();
  const exited: Promise<void>[] = [];
  const start = (service: StaffService, backoff: number) => {
    const started = Date.now();
    const child = spawn(
      process.execPath,
      [...process.execArgv, entry, service],
      { env: serviceEnvironment(service, environment), stdio: 'inherit' },
    );
    running.set(service, child);
    exited.push(
      new Promise<void>((resolve) => {
        child.once('exit', (code, signal) => {
          running.delete(service);
          resolve();
          if (stopping) return;
          // A service that ran a minute is healthy again: reset its back-off.
          const next =
            Date.now() - started > MAX_BACKOFF_MILLISECONDS
              ? 1000
              : Math.min(backoff * 2, MAX_BACKOFF_MILLISECONDS);
          process.stderr.write(
            `STAFF_SERVICE_EXITED ${JSON.stringify({ service, code, signal, restartInMilliseconds: backoff })}\n`,
          );
          const timer = setTimeout(() => {
            restarts.delete(timer);
            if (!stopping) start(service, next);
          }, backoff);
          restarts.add(timer);
        });
      }),
    );
  };
  for (const service of services) start(service, 1000);
  process.stdout.write(`STAFF_SERVICES_STARTED ${JSON.stringify(services)}\n`);
  await new Promise<void>((resolve) => {
    for (const signal of ['SIGINT', 'SIGTERM'] as const)
      process.once(signal, () => {
        stopping = true;
        for (const timer of restarts) clearTimeout(timer);
        restarts.clear();
        for (const child of running.values()) child.kill('SIGTERM');
        resolve();
      });
  });
  await Promise.all(exited);
}
