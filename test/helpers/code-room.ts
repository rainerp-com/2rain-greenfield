/**
 * CODE-ROOM-1: starts a keeper of rooms the way a server does: as its own
 * process, under an account that holds nothing, in a control group with limits.
 *
 * - On a GitHub runner (`CODE_ROOM_TEST=unit`) systemd starts it with the limits
 *   and the AppArmor profile of the unit file that we ship.
 * - Where the tests run as root (a cloud sandbox) the group is made here.
 * - On anybody's own machine without root the walls cannot be tried: those tests
 *   are skipped by name and say why (`notTriedHere`). On GitHub they never are: a
 *   wall that could not be tried there is red.
 */
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import {
  chownSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import { codeRoom } from '../../packages/postgres-provider/src/code-room-client.js';
import type { CompanyCodeRoom } from '../../packages/postgres-provider/src/company-code-place.js';

const NOBODY = 65534;
const KEEPER = resolve(__dirname, 'code-room-keeper.ts');
const UNIT = resolve(
  __dirname,
  '../../docs/operations/code-room/erp-code-room.service',
);
/** What the unit file says of the service, so that a test runs with that. */
const unitSays = (names: readonly string[]) =>
  readFileSync(UNIT, 'utf8')
    .split('\n')
    .filter((line) => names.some((name) => line.startsWith(`${name}=`)));

export interface KeeperOptions {
  /** `hostile`, `older`, `lying`, `stuck`, or JSON: a wall taken out. */
  readonly how?: string;
  readonly memoryBytes?: number | null;
  readonly tasks?: number | null;
  /** With systemd alone: swap as the server has it, without a limit. */
  readonly swapFree?: boolean;
  readonly environment?: Readonly<Record<string, string>>;
  readonly asRoot?: boolean;
  /** Only where the server asks for one (`profileNeeded`). */
  readonly withoutProfile?: boolean;
  /** An earlier keeper whose group, folder and socket this one takes over. */
  readonly after?: Keeper;
}
export interface Keeper {
  readonly socket: string;
  readonly folder: string;
  readonly group: string;
  readonly room: CompanyCodeRoom;
  /** `UP …`, or why it does not listen. */
  readonly said: string;
  readonly reports: string[];
  /** Processes of its group, by what they were started as. */
  processes(): string[];
  /** The keeper alone, at once, as when memory runs out. */
  killHard(): Promise<void>;
  stop(): Promise<void>;
}

const asRootHere = process.getuid?.() === 0;
const byUnit = process.env.CODE_ROOM_TEST === 'unit';
const onGitHub = process.env.GITHUB_ACTIONS === 'true';
/** Why the walls are not tried on this machine, or false: they are. */
export const notTriedHere =
  !asRootHere &&
  !byUnit &&
  !onGitHub &&
  'the walls of a room are tried only as root, or with CODE_ROOM_TEST=unit under systemd';
/** The same for the shipped service, which only systemd can start. */
export const notStartedHere =
  !byUnit &&
  !onGitHub &&
  'the shipped unit file is started only with CODE_ROOM_TEST=unit under systemd';
const RESTRICTED = '/proc/sys/kernel/apparmor_restrict_unprivileged_userns';
/** Whether this machine keeps rooms from programs without a profile. */
export const profileNeeded =
  byUnit &&
  existsSync(RESTRICTED) &&
  readFileSync(RESTRICTED, 'utf8').trim() === '1';
/** Whether a limit on memory alone leaves a way out onto the disk here. */
export const hasSwap =
  readFileSync('/proc/swaps', 'utf8').trim().split('\n').length > 1;
/** A wall that this machine cannot miss is named as not tried. On GitHub each is
 * tried, so one that is left out is red there. */
export function triedHere(can: boolean, wall: string, why: string): boolean {
  if (can) return true;
  const said = `not tried: ${wall} (${why})`;
  if (onGitHub) throw new Error(said);
  process.stdout.write(`# ${said}\n`);
  return false;
}
let count = 0;
/** Those that a failed test left: `stopKeepers` ends them. */
const standing = new Set<Keeper>();
export const stopKeepers = () =>
  Promise.all([...standing].map((one) => one.stop()));

export async function startKeeper(
  options: KeeperOptions = {},
): Promise<Keeper> {
  if (!asRootHere && !byUnit)
    throw new Error(
      'The walls of a room are not proved here: run this as root, or set CODE_ROOM_TEST=unit on a machine with systemd and the profile docs/operations/code-room/erp-code-room.apparmor loaded.',
    );
  const { after, how = '' } = options;
  const folder = after?.folder ?? mkdtempSync(join(tmpdir(), 'room-test-'));
  if (asRootHere) chownSync(folder, NOBODY, NOBODY);
  const socket = join(folder, 'room.sock');
  const group = after?.group ?? `code-room-test-${process.pid}-${(count += 1)}`;
  const memory =
    options.memoryBytes === undefined ? 3 * 1024 ** 3 : options.memoryBytes;
  const tasks = options.tasks === undefined ? 400 : options.tasks;
  const command = [
    process.execPath,
    ...['--no-warnings', '--import', 'tsx', KEEPER, socket, folder, how],
  ];
  const environment = {
    HOME: folder,
    PATH: '/usr/bin:/bin',
    ...options.environment,
  };
  const child = asRootHere
    ? inOwnGroup(group, memory, tasks, command, environment, options.asRoot)
    : byOwnUnit(
        group,
        memory,
        tasks,
        command,
        environment,
        options.withoutProfile,
        options.swapFree,
      );
  let heard = '';
  const said = await new Promise<string>((settle) => {
    const look = (part: Buffer) => {
      heard += part.toString();
      const line = /^(?:UP|REFUSED) .*$/mu.exec(heard);
      if (line) settle(line[0]);
    };
    child.stdout!.on('data', look);
    child.stderr!.on('data', look);
    child.once('close', () => settle(`ENDED ${heard}`));
  });
  const gone = new Promise<void>((settle) => {
    if (child.exitCode !== null || child.signalCode !== null) settle();
    else child.once('close', () => settle());
  });
  const reports: string[] = [];
  const pids = () =>
    groupFolders(group)
      .flatMap((one) => {
        try {
          return readFileSync(join(one, 'cgroup.procs'), 'utf8').split('\n');
        } catch {
          return [];
        }
      })
      .filter((pid, at, all) => pid !== '' && all.indexOf(pid) === at);
  const keeperPid = () =>
    pids().find((pid) => commandOf(pid).includes('code-room-keeper.ts'));
  const signal = async (how: 'SIGTERM' | 'SIGKILL') => {
    const pid = keeperPid();
    if (pid)
      await run(byUnit ? 'sudo' : 'kill', [
        ...(byUnit ? ['kill'] : []),
        how === 'SIGKILL' ? '-9' : '-15',
        pid,
      ]);
    await gone;
  };
  const keeper: Keeper = {
    ...{ socket, folder, group, said, reports },
    room: codeRoom(socket, (what) => reports.push(what)),
    processes: () => pids().map(commandOf).filter(Boolean),
    killHard: () => signal('SIGKILL'),
    async stop() {
      standing.delete(keeper);
      await signal('SIGTERM');
      for (const pid of pids())
        await run(byUnit ? 'sudo' : 'kill', [
          ...(byUnit ? ['kill'] : []),
          '-9',
          pid,
        ]);
      rmSync(folder, { recursive: true, force: true });
      if (asRootHere)
        for (const one of groupFolders(group))
          for (let tries = 0; tries < 50; tries += 1)
            try {
              rmdirSync(one);
              break;
            } catch {
              await new Promise((settle) => setTimeout(settle, 20));
            }
    },
  };
  standing.add(keeper);
  if (after) standing.delete(after);
  return keeper;
}

const commandOf = (pid: string): string => {
  try {
    return readFileSync(`/proc/${pid}/cmdline`, 'utf8').replaceAll('\0', ' ');
  } catch {
    return '';
  }
};
const run = (command: string, given: readonly string[]) =>
  new Promise<void>((settle) => {
    spawn(command, given, { stdio: 'ignore' }).once('close', () => settle());
  });

const TREE = '/sys/fs/cgroup';
const older = () => existsSync(`${TREE}/memory`);
const groupFolders = (group: string): string[] =>
  (byUnit
    ? ['', '/memory', '/pids'].map(
        (kind) => `${TREE}${kind}/system.slice/${group}.service`,
      )
    : older()
      ? [`${TREE}/memory/${group}`, `${TREE}/pids/${group}`]
      : [`${TREE}/${group}`]
  ).filter((one) => existsSync(one));

function inOwnGroup(
  group: string,
  memory: number | null,
  tasks: number | null,
  command: readonly string[],
  environment: Readonly<Record<string, string>>,
  asRoot = false,
): ChildProcess {
  const [memoryFolder, tasksFolder] = older()
    ? [`${TREE}/memory/${group}`, `${TREE}/pids/${group}`]
    : [`${TREE}/${group}`, `${TREE}/${group}`];
  for (const one of new Set([memoryFolder, tasksFolder]))
    mkdirSync(one, { recursive: true });
  if (memory !== null)
    writeFileSync(
      join(memoryFolder, older() ? 'memory.limit_in_bytes' : 'memory.max'),
      String(memory),
    );
  if (tasks !== null)
    writeFileSync(join(tasksFolder, 'pids.max'), String(tasks));
  return spawn(
    'sh',
    [
      '-c',
      'echo $$ > "$1/cgroup.procs"; echo $$ > "$2/cgroup.procs"; shift 2; exec "$@"',
      ...['sh', memoryFolder, tasksFolder],
      ...(asRoot
        ? []
        : [
            'setpriv',
            `--reuid=${NOBODY}`,
            `--regid=${NOBODY}`,
            '--clear-groups',
          ]),
      ...command,
    ],
    { env: environment, stdio: ['ignore', 'pipe', 'pipe'] },
  );
}

function byOwnUnit(
  group: string,
  memory: number | null,
  tasks: number | null,
  command: readonly string[],
  environment: Readonly<Record<string, string>>,
  withoutProfile = false,
  swapFree = false,
): ChildProcess {
  const properties = [
    ...unitSays([
      ...(swapFree ? [] : ['MemorySwapMax']),
      ...['KillMode', 'OOMPolicy'],
      ...(withoutProfile ? [] : ['AppArmorProfile']),
      ...['NoNewPrivileges', 'LimitCORE'],
    ]),
    `MemoryMax=${memory ?? 'infinity'}`,
    `TasksMax=${tasks ?? 'infinity'}`,
    ...Object.entries(environment).map(
      ([name, value]) => `Environment=${name}=${value}`,
    ),
  ];
  return spawn(
    'sudo',
    [
      ...['systemd-run', '--quiet', '--pipe', '--wait', '--collect'],
      // A `${…}` in what is given on is the program's, not systemd's to fill in.
      '--expand-environment=no',
      `--unit=${group}`,
      `--uid=${process.getuid!()}`,
      `--gid=${process.getgid!()}`,
      `--working-directory=${process.cwd()}`,
      ...properties.flatMap((one) => ['-p', one]),
      ...command,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
}

/** The places that the guide and the unit file name; made here, then taken away. */
const SERVER = '/srv/erp';
const SERVICE = 'erp-code-room';
const INSTALLED = `/etc/systemd/system/${SERVICE}.service`;
const ACCOUNT = 'erp-room';
const CALLER = 'erp-room-test-caller';
const does = promisify(execFile);
const asRoot = (...given: string[]) =>
  does('sudo', given, { maxBuffer: 16 * 1024 * 1024 });

/**
 * Starts THE SHIPPED unit file, not a letter of it changed, as the guide says: a
 * new account, the group of the socket, the program where the file expects it.
 * `check` asks `staff room-check` under an account of that group, or another.
 */
export async function shippedService() {
  if ([SERVER, INSTALLED].some((path) => existsSync(path)))
    throw new Error(`${SERVER} or ${INSTALLED} is there: nothing is replaced`);
  const undo: (readonly string[])[] = [];
  const step = async (back: readonly string[], ...given: string[]) => {
    await asRoot(...given);
    undo.unshift(back);
  };
  const check = async (account = CALLER) => {
    try {
      const { stdout } = await asRoot(
        ...['-u', account, 'env', '-C', SERVER],
        `CODE_ROOM_SOCKET=/run/${SERVICE}/room.sock`,
        `ICU_TIMEZONE_FILES_DIR=${SERVER}/zone-data/icu`,
        ...[`${SERVER}/node/bin/node`, '--import', 'tsx'],
        ...['apps/api/src/staff-main.ts', 'room-check'],
      );
      return stdout.trim();
    } catch (error) {
      return String((error as { stderr?: string }).stderr).trim();
    }
  };
  /** What the service itself said, for a test that is red. */
  const log = async () =>
    (
      await asRoot('journalctl', '--no-pager', '-n', '40', '-u', SERVICE).catch(
        (error: unknown) => ({ stdout: String(error) }),
      )
    ).stdout;
  const stop = async () => {
    for (const back of undo.splice(0)) await asRoot(...back);
  };
  try {
    await step(
      ['userdel', ACCOUNT],
      ...['useradd', '--system', '--no-create-home'],
      ...['--shell', '/usr/sbin/nologin', ACCOUNT],
    );
    await step(['groupdel', SERVICE], 'groupadd', '--system', SERVICE);
    await step(
      ['userdel', CALLER],
      ...['useradd', '--system', '--no-create-home', '-G', SERVICE],
      ...['--shell', '/usr/sbin/nologin', CALLER],
    );
    await step(
      ['rm', '-rf', '--one-file-system', '/srv/erp'],
      ...['mkdir', '-p', `${SERVER}/node/bin`],
    );
    await asRoot(
      ...['bash', '-c'],
      'set -eo pipefail; tar -C "$1" --exclude=./.git --exclude=./test-results -cf - . | tar -C "$2" --no-same-owner -xf -; chmod -R a+rX "$2"',
      ...['bash', process.cwd(), SERVER],
    );
    await asRoot(
      ...['install', '-m', '0755', process.execPath],
      `${SERVER}/node/bin/node`,
    );
    await step(
      ['systemctl', 'daemon-reload'],
      ...['install', '-m', '0644', UNIT, INSTALLED],
    );
    undo.unshift(['rm', '-f', INSTALLED]);
    await asRoot('systemctl', 'daemon-reload');
    await step(
      ['systemctl', 'disable', '--now', SERVICE],
      ...['systemctl', 'enable', '--now', SERVICE],
    );
  } catch (error) {
    await stop();
    throw error;
  }
  /** Whether it comes up again with the server. */
  const enabled = async () =>
    (
      await asRoot('systemctl', 'is-enabled', SERVICE).catch(
        (error: unknown) => error as { stdout: string },
      )
    ).stdout.trim();
  return { check, enabled, log, stop };
}
