/**
 * CODE-ROOM-1: what the keeper asks of the server around it, all of it read
 * from `/proc` and the control groups: the limits of its own group, the first
 * process of a room, and rooms that an earlier keeper left behind.
 */
import type { ChildProcess } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { RoomWallsMissing } from './code-room-walls.js';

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
  /** Infinity only where the server has swap and nothing limits it. */
  readonly swapBytes: number;
  readonly tasks: number;
} {
  const tree = '/sys/fs/cgroup';
  const groups = groupsOf('self');
  return {
    memoryBytes: Math.min(
      least(tree, groups.get(''), 'memory.max'),
      least(`${tree}/memory`, groups.get('memory'), 'memory.limit_in_bytes'),
    ),
    swapBytes: hasSwap()
      ? Math.min(
          least(tree, groups.get(''), 'memory.swap.max'),
          // The older groups count memory and swap together.
          least(
            `${tree}/memory`,
            groups.get('memory'),
            'memory.memsw.limit_in_bytes',
          ),
        )
      : 0,
    tasks: Math.min(
      least(tree, groups.get(''), 'pids.max'),
      least(`${tree}/pids`, groups.get('pids'), 'pids.max'),
    ),
  };
}

/**
 * Whoever makes rooms asks this first and makes none where it throws. A limit for
 * each process does not count what processes share, so a room is held only where
 * the service around it is; and root would be root outside a room too.
 */
export function serviceHoldsRooms(
  who: string,
  /** Test seam: what the server says of this service. */
  service: Partial<ReturnType<typeof groupLimits>> & {
    readonly account?: number;
  } = {},
): void {
  if ((service.account ?? process.getuid?.()) === 0)
    throw new RoomWallsMissing(
      `${who} does not run as root: give it an account of its own`,
    );
  const around = { ...groupLimits(), ...service };
  for (const [what, limit] of [
    ['memory', around.memoryBytes],
    ['swap', around.swapBytes],
    ['processes', around.tasks],
  ] as const)
    if (!Number.isFinite(limit))
      throw new RoomWallsMissing(
        `the service has no limit on its ${what}: start it with the unit file (MemoryMax, MemorySwapMax, TasksMax)`,
      );
}

/** Whether anything can be put out of memory onto a disk of this server. */
const hasSwap = () => (text('/proc/swaps') ?? '').split('\n').length > 1;

/** How many processes of this service ended because its memory ran out. */
export function endedForMemory(): number {
  const tree = '/sys/fs/cgroup';
  const groups = groupsOf('self');
  const said =
    text(join(tree, groups.get('') ?? '', 'memory.events')) ??
    text(
      join(tree, 'memory', groups.get('memory') ?? '', 'memory.oom_control'),
    );
  return Number(/^oom_kill (\d+)$/mu.exec(said ?? '')?.[1] ?? 0);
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

const childrenOf = (pid: number): number[] => {
  try {
    return readdirSync(`/proc/${pid}/task`).flatMap((thread) =>
      (text(`/proc/${pid}/task/${thread}/children`) ?? '')
        .split(' ')
        .filter(Boolean)
        .map(Number),
    );
  } catch {
    return [];
  }
};
/** Resident memory of all processes of a room, by its first one. */
export const residentBytes = (first: number): number =>
  [first, ...childrenOf(first)].reduce(
    (all, pid) =>
      all +
      (pid === first
        ? Number(text(`/proc/${pid}/statm`)?.split(' ')[1] ?? 0) * 4096
        : residentBytes(pid)),
    0,
  );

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

/**
 * How a room is ended, whichever program runs in it: by its first process, for
 * when that one dies the kernel ends all others. A signal that hangs on `unshare`
 * is a setting of that very process, which whoever holds it can clear.
 */
export class RoomEnd {
  #first: number | null = null;

  /** `outer`: the `unshare` that made the room. */
  constructor(readonly outer: ChildProcess) {}

  /** The first process, learned while `unshare` still tells it. */
  first(): number | null {
    if (this.#first === null && this.outer.pid !== undefined)
      this.#first = firstInside(this.outer.pid);
    return this.#first;
  }

  /** Whether it lives, also after `unshare` itself is gone. */
  stands(): boolean {
    const first = this.first();
    return (
      first !== null &&
      (standsUnder(first, this.outer.pid!) || roomsLeftBehind().includes(first))
    );
  }

  now(): void {
    if (!this.stands()) {
      this.outer.kill('SIGKILL');
      return;
    }
    try {
      process.kill(this.#first!, 'SIGKILL');
    } catch {
      // It ended by itself in between.
    }
  }

  /** Until nothing of it is left; false where that took longer than `most`. */
  async whole(most = Infinity): Promise<boolean> {
    const start = performance.now();
    while (this.stands()) {
      if (performance.now() - start > most) return false;
      this.now();
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return true;
  }
}
