/**
 * CODE-ROOM-1: starts a keeper of rooms the way a server does: as its own
 * process, under an account that holds nothing, in a control group with limits.
 *
 * - On a GitHub runner (`CODE_ROOM_TEST=unit`) systemd starts it with the limits
 *   and the AppArmor profile of the unit file that we ship.
 * - Where the tests run as root (a cloud sandbox) the group is made here.
 * - Anywhere else it says which of the two is missing, and the test is red: a
 *   wall that nobody could try is never counted as proved.
 */
import { spawn, type ChildProcess } from 'node:child_process';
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
  /** `hostile`, `lying`, or `{"drop":[…],"text":[…]}`: a wall taken out. */
  readonly how?: string;
  readonly memoryBytes?: number | null;
  readonly tasks?: number | null;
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
/** Whether this machine keeps rooms from programs without a profile. */
export const profileNeeded =
  byUnit &&
  readFileSync(
    '/proc/sys/kernel/apparmor_restrict_unprivileged_userns',
    'utf8',
  ).trim() === '1';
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
    ? [`${TREE}/system.slice/${group}.service`]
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
): ChildProcess {
  const properties = [
    ...unitSays([
      ...['MemorySwapMax', 'KillMode', 'OOMPolicy'],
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
