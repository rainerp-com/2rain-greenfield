import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDatabaseSetting, LIBPQ_HOME_FILES } from './database-settings.js';
import { programEnvironment } from './program-process.js';
import { isProviderSetting } from './provider-settings.js';
import { SITE_SETTINGS } from './site-settings.js';

/**
 * OWNER-ACTIVATION-2: the staff deployment's composition. `staff services`
 * starts each listed service (`STAFF_SERVICES`, default identity and erp) as
 * its own child process running `staff <service>`, restarts one that exits
 * with back-off, and stops them all on SIGINT or SIGTERM. Each child's
 * environment holds only its own database credentials.
 *
 * HARDEN-1 (M1): that filter is not isolation. Every child runs under the
 * supervisor's operating-system account and can read the supervisor's and
 * its siblings' environment (`/proc/<pid>/environ`). So the supervisor
 * refuses to start the worker (which holds the schema-owner publishing
 * login) beside an internet-facing service, or to start an internet-facing
 * service while its own environment holds a privileged database login (any
 * database setting no listed service owns), unless
 * `STAFF_SERVICES_SHARED_ACCOUNT=accept-worker-beside-internet-facing`.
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
  // PROGRAMS-SIGNED-1: starts and carries on a company's workflows. It answers
  // nobody and holds no login that can change a design or a right.
  programs: [
    'STAFF_PROGRAMS_WORKER_DATABASE_URL',
    'STAFF_PROGRAMS_RUNTIME_DATABASE_URL',
  ],
  contact: ['CONTACT_READER_DATABASE_URL'],
  scanner: ['DOCUMENT_SCANNER_DATABASE_URL'],
  // FILE-SEARCH-1: reads the words of files, on a login that can do nothing else.
  files: ['NORTH_STAR_FILE_TEXT_DATABASE_URL'],
  // CODE-ROOM-1: where a company's programs run. It never has a login.
  room: [],
  // OUTSIDE-1: the public site, on two logins of its own: the visitor's reads,
  // the guest's keeps a basket (site-main.ts).
  site: ['SITE_VISITOR_DATABASE_URL', 'SITE_GUEST_DATABASE_URL'],
  // PROGRAMS-APPS-SIGNED-1: the front that apps of others call, and the process
  // behind it that answers them, each on a login of its own.
  door: ['PROGRAM_DOOR_DATABASE_URL'],
  answer: ['PROGRAM_ANSWER_DATABASE_URL'],
} as const);

export type StaffService = keyof typeof SERVICE_DATABASE_SETTINGS;

const isService = (name: string): name is StaffService =>
  Object.hasOwn(SERVICE_DATABASE_SETTINGS, name);

/**
 * Services that answer requests from the internet, or parse what comes from
 * there (the scanner and the reader of files what people upload, `answer` what
 * apps send): none may share an account with a privileged login.
 */
export const INTERNET_FACING_SERVICES: readonly StaffService[] = Object.freeze([
  'identity',
  'erp',
  'contact',
  'scanner',
  'files',
  'site',
  'door',
  'answer',
]);

/** The one value that accepts the worker beside an internet-facing service. */
export const SHARED_ACCOUNT_ACCEPTANCE = 'accept-worker-beside-internet-facing';

/**
 * Services that run beside no other under one account, each with why. No setting
 * accepts it otherwise: the acceptance below counts nothing for them.
 */
export const SERVICES_ALONE: Partial<Record<StaffService, string>> =
  Object.freeze({
    // CODE-ROOM-1: whoever breaks out of a room must meet an account that holds nothing.
    room: "a company's programs run there, and the account must hold no login or key",
    site: 'anybody on the internet reaches it, and the account must hold no login or key but its own',
    door: 'any program on the internet reaches it, and the account must hold no login or key but its own',
    answer:
      'it works out what strangers send, and the account must hold no login or key but its own',
  });

/** HARDEN-1 r2 M2: the files libpq reads from a home without any setting. */
export { LIBPQ_HOME_FILES };

/**
 * HARDEN-1 r2 M1: with no worker in this composition nothing approved goes
 * live; the supervisor says so at start (the default starts none). BATCH-249B:
 * nor do the retention sweeps, which run in the worker.
 */
export function noWorkerNotice(
  services: readonly StaffService[],
): string | undefined {
  return services.includes('worker')
    ? undefined
    : 'STAFF_SERVICES_NO_WORKER no staff worker in this composition: approved designs and requested reviews wait, and nothing goes live, until STAFF_SERVICES=worker runs under its own account; the retention sweeps of confirmation grants and Task journals do not run either';
}

/** HARDEN-1: the supervisor's refusal; its message names settings, never values. */
export class StaffServicesRefusal extends Error {
  override readonly name = 'StaffServicesRefusal';
}

/**
 * HARDEN-1 (M1): refuse, before anything starts, a composition that puts a
 * privileged database login (the worker's, the installer's, libpq's PG*
 * settings or any database setting no listed service owns) within reach of an
 * internet-facing process on one account.
 */
export function assertSeparateWorkerAccount(
  services: readonly StaffService[],
  environment: NodeJS.ProcessEnv,
  /** HARDEN-1 r2 M2: the account's home, where libpq reads its files. */
  home: string | undefined = environment.HOME,
  exists: (path: string) => boolean = existsSync,
) {
  const alone = services.find((service) => SERVICES_ALONE[service]);
  if (alone && services.length > 1)
    throw new StaffServicesRefusal(
      `staff services will not start the ${alone} beside another service under one operating-system account: ` +
        `${SERVICES_ALONE[alone]!}. ` +
        `Run it as its own service under its own account (STAFF_SERVICES=${alone} there).`,
    );
  const accepted = alone
    ? undefined
    : environment.STAFF_SERVICES_SHARED_ACCOUNT;
  const orAccept = alone
    ? '.'
    : `, or set STAFF_SERVICES_SHARED_ACCOUNT=${SHARED_ACCOUNT_ACCEPTANCE} to accept the risk.`;
  const facing = services.filter((service) =>
    INTERNET_FACING_SERVICES.includes(service),
  );
  if (!facing.length) return;
  // HARDEN-1 r2 M2: node-postgres and psql read a password file and a
  // service file from the account's home without any setting; a privileged
  // login left there is in reach of the internet-facing process too.
  const files = home
    ? LIBPQ_HOME_FILES.map((name) => join(home, name)).filter((path) =>
        exists(path),
      )
    : [];
  if (files.length && accepted !== SHARED_ACCOUNT_ACCEPTANCE)
    throw new StaffServicesRefusal(
      `staff services will not start ${facing.join(', ')} while this account's home holds ${files.join(', ')}: ` +
        'libpq reads a password or service file there without any setting, so a privileged database login in it can be read by an internet-facing process on the same account. ' +
        "Remove the file from this account (keep it only under the installer's or the worker's own account)" +
        orAccept,
    );
  const owned = new Set<string>(
    services
      .filter((service) => service !== 'worker')
      .flatMap((service) => SERVICE_DATABASE_SETTINGS[service]),
  );
  const held = Object.keys(environment)
    .filter(
      (key) =>
        environment[key] !== undefined &&
        isDatabaseSetting(key) &&
        !owned.has(key),
    )
    .sort();
  if (!services.includes('worker') && !held.length) return;
  if (accepted === SHARED_ACCOUNT_ACCEPTANCE) return;
  throw new StaffServicesRefusal(
    (services.includes('worker')
      ? `staff services will not start the worker beside ${facing.join(', ')} under one operating-system account: ` +
        'the worker holds the schema-owner publishing login, and an internet-facing process on the same account can read it. '
      : `staff services will not start ${facing.join(', ')} while its environment holds ${held.join(', ')}: ` +
        "a privileged database login (the worker's, the installer's or another service's) in the supervisor's environment can be read by an internet-facing process on the same account. ") +
      'Run the worker as its own service under its own account (STAFF_SERVICES=worker there, STAFF_SERVICES=identity,erp here, ' +
      'with only their own database settings)' +
      orAccept +
      (accepted === undefined
        ? ''
        : ' STAFF_SERVICES_SHARED_ACCOUNT is set to another value and accepts nothing.'),
  );
}

/** Parse `STAFF_SERVICES`; an unknown or repeated name refuses. */
export function staffServices(value: string | undefined): StaffService[] {
  const names = (value ?? 'identity,erp').split(',').map((name) => name.trim());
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
 * libpq's PG* variables are withheld. SIGNIN-KEY-1: so is the AI provider's
 * key from every service but the ERP, the only one that calls a provider.
 * OUTSIDE-1: the site is given a closed list (site-settings.ts), and so are the
 * two processes for apps of others (program-process.ts).
 */
export function serviceEnvironment(
  service: StaffService,
  environment: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv {
  if (service === 'door' || service === 'answer')
    return programEnvironment(service, environment);
  if (service === 'site')
    return Object.fromEntries(
      SITE_SETTINGS.flatMap((key) =>
        environment[key] === undefined ? [] : [[key, environment[key]]],
      ),
    );
  const own = new Set<string>(SERVICE_DATABASE_SETTINGS[service]);
  const child: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(environment)) {
    if (value === undefined) continue;
    if (isDatabaseSetting(key) && !own.has(key)) continue;
    if (isProviderSetting(key) && service !== 'erp') continue;
    child[key] = value;
  }
  return child;
}

/** The file a service is started from. The site and the door have one of their
 * own, so that nothing of the application for staff is loaded beside what
 * strangers reach. */
export const serviceEntry = (service: StaffService): string =>
  fileURLToPath(
    new URL(
      service === 'site'
        ? './site-main.ts'
        : service === 'door'
          ? './door-main.ts'
          : './staff-main.ts',
      import.meta.url,
    ),
  );

/** OUTSIDE-1, `staff site`, and `staff door`: that file as a process of its own,
 * with only its own database login. It ends as that process ends. */
export async function runApart(
  service: 'site' | 'door',
  environment: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  assertSeparateWorkerAccount(
    [service],
    environment,
    environment.HOME ?? homedir(),
  );
  const child = spawn(
    process.execPath,
    [...process.execArgv, serviceEntry(service)],
    { env: serviceEnvironment(service, environment), stdio: 'inherit' },
  );
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.once(signal, () => child.kill('SIGTERM'));
  await new Promise<void>((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => {
      process.exitCode = code ?? 1;
      resolve();
    });
  });
}

const MAX_BACKOFF_MILLISECONDS = 60_000;

export async function superviseStaffServices(
  environment: NodeJS.ProcessEnv = process.env,
) {
  const services = staffServices(environment.STAFF_SERVICES);
  assertSeparateWorkerAccount(
    services,
    environment,
    environment.HOME ?? homedir(),
  );
  // Before anything starts: a forgotten setting is one sentence, and not a
  // service that ends and is started again for ever.
  if (services.includes('files'))
    (await import('./staff-file-reader.js')).fileReaderSettings(environment);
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
      [...process.execArgv, serviceEntry(service), service],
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
  // One that runs beside no other says nothing of a worker that is elsewhere.
  const notice = services.some((service) => SERVICES_ALONE[service])
    ? undefined
    : noWorkerNotice(services);
  if (notice) process.stderr.write(notice + '\n');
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
