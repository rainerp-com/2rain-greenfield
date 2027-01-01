/**
 * CODE-ROOM-1: the walls of one room. A room is a process with its own user,
 * mount, network, process, IPC, host-name and control-group namespace, made by
 * `unshare` of the system. Its whole disk is one folder that the keeper filled
 * at its start with single files: Node, its libraries, the engine and our two
 * isolate programs; a room sees it read only.
 *
 * The order counts, and the script stops at the first step that fails:
 * namespaces; the disk; a mark that says "end this one first" when memory runs
 * out; no further namespace of any kind; the old disk and `/proc` away; the
 * limits; every right dropped for good; only then Node, with its two pipes. The
 * keeper proves the walls from the inside before it listens
 * (`code-room-probe.mjs`).
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  cpSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { release } from 'node:os';
import { basename, dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ENGINE_FILE } from './code-room-wire.js';

/**
 * No old kind of shared memory (System V) and no such queues. Since Linux 6.9 a
 * room may switch them off for itself, and there a failure ends it. Before, only
 * the server's own root may: there the line may fail, and what a room takes in
 * this way counts against the service's limit on memory, without which the
 * keeper has already refused. The proof says which of the two holds.
 */
const SHUTS_SHARED_MEMORY_ITSELF = 6_009;
const noSharedMemory = (linux: number) =>
  ['shmmni', 'msgmni']
    .map(
      (name) =>
        `echo 0 > /proc/sys/kernel/${name}${linux < SHUTS_SHARED_MEMORY_ITSELF ? ' || :' : ''}`,
    )
    .join('\n');

const raise = (linux: number) => `
set -eu
disk=$1; root=$2; shift 2
mount --make-rprivate /
mount -o bind,ro,nosuid,nodev "$disk" "$root"
while [ "$1" != -- ]; do
  mount -o bind,ro,nosuid,nodev,noexec "$1" "$root$2"
  shift 2
done
shift
mount -t proc -o nosuid,nodev,noexec proc "$root/proc"
echo 1000 > /proc/self/oom_score_adj
for kind in user mnt pid net ipc uts cgroup time; do
  echo 0 > /proc/sys/user/max_\${kind}_namespaces
done
${noSharedMemory(linux)}
cd "$root"
pivot_root . old
umount -l /old
umount -l /proc
cd /
unset PATH PWD OLDPWD
exec "$@"
`;

/** Where the system's own programs are; nothing of the caller is used. */
const SYSTEM_PATH = '/usr/sbin:/usr/bin:/sbin:/bin';
const TOOLS = ['/usr/bin/setpriv', '/usr/bin/umount'];
/** What the proof tries with beside them. */
const TRIED_WITH = ['/usr/bin/unshare', '/usr/bin/mount', '/usr/bin/ipcmk'];
/** Our files in a room, and the source that a compile reads. */
const HOME = '/room';
const SOURCE = '/source';
const NODE = `${HOME}/node`;

const root = fileURLToPath(
  new URL(
    import.meta.url.endsWith('.ts') ? '../../../' : '../../../../',
    import.meta.url,
  ),
);
const own = (file: string) =>
  join(root, 'packages/postgres-provider/src', file);

/** One wall that cannot be built or did not hold: the keeper does not listen. */
export class RoomWallsMissing extends Error {
  override readonly name = 'RoomWallsMissing';
}

/** The library files that these programs load, where the loader finds them. */
function libraries(programs: readonly string[]): string[] {
  const told = spawnSync('ldd', [...programs], {
    encoding: 'utf8',
    env: { PATH: SYSTEM_PATH },
  });
  if (told.status !== 0) throw new RoomWallsMissing('ldd cannot be asked');
  const files = [...new Set(told.stdout.match(/\/\S+\.so[^\s:]*/gu) ?? [])];
  const odd = files.find((one) => !/^\/(?:usr\/)?lib(?:64)?\//u.test(one));
  if (odd)
    throw new RoomWallsMissing(
      `a program loads a library from outside the system: ${odd}`,
    );
  return files;
}

/** The engine's package and all it depends on: by name, its folder. */
function enginePackages(): ReadonlyMap<string, string> {
  const found = new Map<string, string>();
  const follow = (folder: string) => {
    const at = folder.lastIndexOf(`${sep}node_modules${sep}`);
    const beside = folder.slice(0, at + '/node_modules'.length);
    const name = folder.slice(beside.length + 1);
    if (found.has(name)) return;
    found.set(name, folder);
    // pnpm lays what a package needs beside it, as links.
    for (const scope of readdirSync(beside))
      for (const one of scope.startsWith('@')
        ? readdirSync(join(beside, scope)).map((part) => join(scope, part))
        : [scope])
        if (lstatSync(join(beside, one)).isSymbolicLink())
          follow(realpathSync(join(beside, one)));
  };
  follow(dirname(dirname(realpathSync(ENGINE_FILE))));
  return found;
}

/** One file onto the disk of a room. */
const placeOn = (disk: string) => (from: string, to: string) => {
  mkdirSync(dirname(join(disk, to)), { recursive: true, mode: 0o755 });
  copyFileSync(from, join(disk, to));
  chmodSync(join(disk, to), 0o555);
};

/** The disk of any room: these programs of the system, each with the libraries it
 * loads, what builds the walls, and nothing else. */
export function fillBareDisk(
  disk: string,
  programs: readonly (readonly [from: string, to: string])[],
): void {
  const place = placeOn(disk);
  for (const empty of ['old', 'proc'])
    mkdirSync(join(disk, empty), { recursive: true, mode: 0o755 });
  const all = [...programs, ...TOOLS.map((one) => [one, one] as const)];
  for (const [from, to] of all) place(from, to);
  for (const file of libraries(all.map(([from]) => from))) place(file, file);
}

/** Fills the one disk that all rooms see: single files, nothing of a company. */
function fillDisk(disk: string): void {
  const place = placeOn(disk);
  for (const empty of ['source/packages', 'source/node_modules'])
    mkdirSync(join(disk, empty), { recursive: true, mode: 0o755 });
  fillBareDisk(disk, [
    [process.execPath, NODE],
    ...TRIED_WITH.map((one) => [one, one] as const),
  ]);
  for (const [name, folder] of enginePackages())
    cpSync(folder, join(disk, HOME, 'node_modules', name), {
      recursive: true,
      dereference: true,
    });
  writeFileSync(join(disk, HOME, 'package.json'), '{"type":"module"}');
  for (const name of [
    'code-room-pipe.mjs',
    'code-room-inside.mjs',
    'code-room-probe.mjs',
  ])
    place(own(name), join(HOME, name));
  for (const name of ISOLATES) {
    // The very program of the thread; only the thread's own names come from the
    // file that stands around it here.
    const parts = readFileSync(own(`${name}.ts`), 'utf8').split(
      "from 'node:worker_threads'",
    );
    if (parts.length !== 2)
      throw new RoomWallsMissing(`${name} is not the program it was`);
    writeFileSync(
      join(disk, HOME, `${name}.js`),
      stripTypeScriptTypes(parts.join("from './code-room-inside.mjs'")),
    );
  }
  // An empty file to lay the project's own over.
  writeFileSync(join(disk, 'source/package.json'), '{}');
}
const ISOLATES = ['logic-block-isolate-worker', 'workflow-isolate-worker'];

export type RoomUse = 'run' | 'step' | 'compile' | 'probe';
interface RoomLimits {
  /** For each process; the group's own limit stands over all of them. */
  readonly dataBytes: number;
  /** Processes and threads together; Node takes five by itself. */
  readonly processes: number;
  readonly cpuSeconds: number;
}
interface Fitting extends RoomLimits {
  /** Laid over the disk, read only: from where, to where. */
  readonly lays: readonly (readonly [string, string])[];
  readonly program: readonly string[];
}

const MEGABYTE = 1024 * 1024;
const isolate = (name: string): Fitting => ({
  lays: [],
  program: [
    '--v8-pool-size=1',
    '--max-old-space-size=48',
    '--permission',
    `--allow-fs-read=${HOME}`,
    `${HOME}/${name}.js`,
    `${HOME}/node_modules/${basename(dirname(dirname(ENGINE_FILE)))}/${ENGINE_FILE.slice(dirname(dirname(ENGINE_FILE)).length + 1)}`,
  ],
  dataBytes: 192 * MEGABYTE,
  processes: 5,
  cpuSeconds: 15,
});
const FITTINGS: Readonly<Record<RoomUse, Fitting>> = {
  run: isolate('logic-block-isolate-worker'),
  step: isolate('workflow-isolate-worker'),
  compile: {
    lays: ['packages', 'node_modules', 'package.json'].map(
      (name) => [join(root, name), `${SOURCE}/${name}`] as const,
    ),
    program: [
      '--max-old-space-size=512',
      '--permission',
      `--allow-fs-read=${SOURCE}`,
      '--experimental-transform-types',
      '--import',
      `file://${SOURCE}/packages/customization/src/sandbox-loader.mjs`,
      `${SOURCE}/packages/postgres-provider/src/code-room-compile.ts`,
    ],
    dataBytes: 1536 * MEGABYTE,
    processes: 24,
    cpuSeconds: 90,
  },
  // Node without its own permission check and with processes to spare: what a
  // program meets that has broken out of the engine, and more.
  probe: {
    lays: [],
    program: ['--v8-pool-size=1', `${HOME}/code-room-probe.mjs`],
    dataBytes: 192 * MEGABYTE,
    processes: 12,
    cpuSeconds: 30,
  },
};

export interface RoomBuilder {
  /** Whether each room can and must switch shared memory off for itself. */
  readonly shutsSharedMemory: boolean;
  /** Starts one room; its standard input and output are its only way out. What
   * it writes as errors is thrown away. */
  raise(use: RoomUse): ChildProcess;
}

/** The version of Linux as one number, when rooms can be made on it. */
export function linuxForRooms(version: string = release()): number {
  // Counted in a room's own user namespace only since Linux 5.14: before, the
  // limit of processes would count all rooms together.
  const [major = 0, minor = 0] = version.split('.').map(Number);
  const linux = major * 1000 + minor;
  if (process.platform !== 'linux' || !(linux >= 5014))
    throw new RoomWallsMissing(
      `rooms need Linux 5.14 or later, this is ${version}`,
    );
  return linux;
}

/** Starts one program behind the walls, on `disk`; `place` is an empty folder. */
export function raiseRoom(room: {
  readonly disk: string;
  readonly place: string;
  readonly linux: number;
  readonly lays?: readonly (readonly [string, string])[];
  /** The program as the room's disk has it, and what it is asked. */
  readonly program: readonly string[];
  readonly limits: RoomLimits;
  /** Settings of the program; never one of the caller's. */
  readonly settings?: Readonly<Record<string, string>>;
}): ChildProcess {
  const { dataBytes, processes, cpuSeconds } = room.limits;
  return spawn(
    'prlimit',
    [
      // One byte and not none: a server that hands crashes to a program
      // takes no notice of none, and one byte is "no" to it.
      ...['--core=1', '--fsize=0', '--nofile=64'],
      ...['--memlock=0', '--msgqueue=0'],
      `--data=${String(dataBytes)}`,
      `--cpu=${String(cpuSeconds)}`,
      ...['--', 'unshare', '--user', '--map-root-user', '--mount'],
      ...['--net', '--pid', '--ipc', '--uts', '--cgroup'],
      ...['--fork', '--kill-child'],
      ...['prlimit', `--nproc=${String(processes)}`, '--'],
      ...[
        'sh',
        '-c',
        raise(room.linux),
        'sh',
        room.disk,
        room.place,
        ...(room.lays ?? []).flat(),
        '--',
      ],
      ...['/usr/bin/setpriv', '--bounding-set=-all', '--inh-caps=-all'],
      ...['--ambient-caps=-all', '--no-new-privs'],
      ...['--securebits=+noroot,+noroot_locked', ...room.program],
    ],
    {
      cwd: '/',
      env: { ...room.settings, PATH: SYSTEM_PATH },
      stdio: ['pipe', 'pipe', 'ignore'],
    },
  );
}

/** `folder` is the keeper's own and empty. */
export function roomBuilder(
  folder: string,
  /** Test seam: other fittings, or a program that already holds its process. */
  change: (use: RoomUse, disk: string) => Partial<Fitting> = () => ({}),
  /** Test seam: the version that the server says it has. */
  version: string = release(),
): RoomBuilder {
  const linux = linuxForRooms(version);
  const disk = join(folder, 'disk');
  const place = join(folder, 'place');
  mkdirSync(place, { mode: 0o755 });
  mkdirSync(disk, { mode: 0o755 });
  fillDisk(disk);
  return {
    shutsSharedMemory: linux >= SHUTS_SHARED_MEMORY_ITSELF,
    raise(use) {
      const { lays, program, ...limits } = {
        ...FITTINGS[use],
        ...change(use, disk),
      };
      return raiseRoom({
        ...{ disk, place, linux, lays, limits },
        program: [NODE, ...program],
      });
    },
  };
}
