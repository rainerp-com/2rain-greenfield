/**
 * CODE-ROOM-1: what the keeper asks of the server around it, all of it read
 * from `/proc` and the control groups: the limits of its own group, the first
 * process of a room, and rooms that an earlier keeper left behind.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const text = (path: string): string | null => {
  try {
    return readFileSync(path, 'utf8').trim();
  } catch {
    return null;
  }
};
const number = (path: string): number => {
  const said = text(path);
  return said && /^\d+$/u.test(said) && Number(said) < 2 ** 53
    ? Number(said)
    : Infinity;
};

/** The control groups of a process, by controller; '' is the one tree of all. */
const groupsOf = (pid: number | 'self') =>
  new Map(
    (text(`/proc/${pid}/cgroup`) ?? '').split('\n').flatMap((line) => {
      const [, names = '', path = ''] = /^\d+:([^:]*):(.*)$/u.exec(line) ?? [];
      return names.split(',').map((name) => [name, path] as const);
    }),
  );

/** The least that one limit is, over a group and all that hold it. */
function least(tree: string, group: string | undefined, file: string): number {
  let most = Infinity;
  if (group === undefined) return most;
  for (let at = join(tree, group); at.startsWith(tree); at = dirname(at)) {
    most = Math.min(most, number(join(at, file)));
    if (at === tree) break;
  }
  return most;
}

/**
 * What all rooms and the keeper may take together. A limit for each process
 * does not hold a room that shares memory between many; only the server can,
 * around the whole service.
 */
export function groupLimits(): {
  readonly memoryBytes: number;
  readonly tasks: number;
} {
  const tree = '/sys/fs/cgroup';
  const groups = groupsOf('self');
  return {
    memoryBytes: Math.min(
      least(tree, groups.get(''), 'memory.max'),
      least(`${tree}/memory`, groups.get('memory'), 'memory.limit_in_bytes'),
    ),
    tasks: Math.min(
      least(tree, groups.get(''), 'pids.max'),
      least(`${tree}/pids`, groups.get('pids'), 'pids.max'),
    ),
  };
}

/** The first process of a room as the server numbers it, or null. */
export function firstInside(outer: number): number | null {
  const child = text(`/proc/${outer}/task/${outer}/children`);
  return child && /^\d+$/u.test(child) ? Number(child) : null;
}
const parentOf = (pid: number): number | null => {
  const stat = text(`/proc/${pid}/stat`);
  const after = stat?.slice(stat.lastIndexOf(')') + 2).split(' ');
  return after ? Number(after[1]) : null;
};
/** Whether this first process still stands under its own `unshare`. */
export const standsUnder = (pid: number, outer: number): boolean =>
  parentOf(pid) === outer;

/** Resident memory of the first process of a room. */
export const residentBytes = (pid: number): number =>
  Number(text(`/proc/${pid}/statm`)?.split(' ')[1] ?? 0) * 4096;

const depthOf = (status: string) =>
  /^NSpid:\s+(.*)$/mu.exec(status)?.[1]?.split(/\s+/u).length ?? 1;

/**
 * First processes of rooms that nobody keeps: of this account, in the very
 * group of this keeper, one process namespace deeper, and number one there. A
 * room cannot leave its group or its namespace, whatever it does.
 */
export function roomsLeftBehind(): number[] {
  const own = text('/proc/self/status') ?? '';
  const group = [...groupsOf('self')].join();
  const account = process.getuid!();
  return readdirSync('/proc')
    .filter((name) => /^\d+$/u.test(name))
    .map(Number)
    .filter((pid) => {
      const status = text(`/proc/${pid}/status`);
      if (!status) return false;
      const numbers = /^NSpid:\s+(.*)$/mu.exec(status)?.[1]?.split(/\s+/u);
      return (
        Number(/^Uid:\s+(\d+)/mu.exec(status)?.[1]) === account &&
        depthOf(status) === depthOf(own) + 1 &&
        numbers?.at(-1) === '1' &&
        !/^State:\s+Z/mu.test(status) &&
        [...groupsOf(pid)].join() === group
      );
    });
}
