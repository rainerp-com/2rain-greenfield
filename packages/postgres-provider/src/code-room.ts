/**
 * CODE-ROOM-1: the keeper of the rooms (`staff room`). It holds no login and
 * reaches no database. It hears one question on one connection of its socket,
 * puts it into a fresh room that was made ready beforehand, passes the room's
 * one answer back and destroys the room, whatever the answer was. A room is
 * never used twice, so nothing of one run can meet another.
 *
 * It believes and reads nothing a room says: an answer is so many bytes at most,
 * passed on as they are. Whose question it was, a room is never told.
 */
import type { ChildProcess } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer, connect, type Socket } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';

import { z } from 'zod';

import { RoomPlaces, type PlaceLimits } from './code-room-places.js';
import {
  endedForMemory,
  firstInside,
  groupLimits,
  residentBytes,
  roomsLeftBehind,
  standsUnder,
} from './code-room-server.js';
import {
  roomBuilder,
  RoomWallsMissing,
  type RoomBuilder,
  type RoomUse,
} from './code-room-walls.js';
import {
  framed,
  hear,
  MOST_ANSWERED_BYTES,
  MOST_ASKED_BYTES,
  ROOM_VERSION,
  RoomAsk,
  type KeeperSays,
  type RoomHealth,
} from './code-room-wire.js';

/** A compile runs nothing of a company and is slow, so it stands apart. */
export const ROOM_LIMITS = Object.freeze({
  runs: {
    places: 8,
    ofCompany: 3,
    kept: 2,
    keptOfCompany: 1,
    waiting: 8,
  } satisfies PlaceLimits,
  compiles: {
    places: 2,
    ofCompany: 1,
    kept: 0,
    keptOfCompany: 0,
    waiting: 2,
  } satisfies PlaceLimits,
  /** Empty rooms that stand ready, engine loaded. */
  ready: { run: 4, step: 1 },
  startMs: 10_000,
  /** A program's own time runs from when it says that it begins. */
  beginMs: 5_000,
  /** All processes of a room, seen from outside every 100 ms: it counts shared
   * memory too. */
  residentMegabytes: { run: 320, step: 320, compile: 1_600, probe: 1_600 },
  /** Each may send 16 MB, so together a third of the service's memory. */
  connections: 64,
});

type Said =
  | { readonly kind: 'outcome'; readonly text: Buffer }
  | { readonly kind: 'time-limit' | 'ended' | 'no-room' };

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** One room, from its first process to the end of its last. */
class Room {
  /** Whether its engine is loaded and it waits for its question. */
  readonly warm: Promise<boolean>;
  /** Every process of it has ended. */
  readonly gone: Promise<void>;
  over = false;
  readonly #outer: ChildProcess;
  /** Its first process: when that one dies the kernel ends all others. */
  #first: number | null = null;
  #ending = false;
  /** Seen over its own limit, and when it was last looked at. */
  #tooBig = false;
  #seenAt = 0;
  /** It ended, and not by the keeper. How its first process ended nobody says:
   * `unshare` tells it apart from an ordinary end in some versions only. */
  #endedAlone = false;
  #hears: (letter: string | null, body?: Buffer) => void = () => undefined;
  #most = 0;

  constructor(
    builder: RoomBuilder,
    readonly use: RoomUse,
  ) {
    this.#outer = builder.raise(use);
    const most = ROOM_LIMITS.residentMegabytes[use] * 1024 * 1024;
    const watch = setInterval(() => {
      if (this.#first === null) return;
      this.#tooBig ||= residentBytes(this.#first) > most;
      this.#seenAt = performance.now();
      if (this.#tooBig) this.end();
    }, 100);
    this.gone = new Promise((resolve) => {
      const ended = async () => {
        clearInterval(watch);
        // `unshare` ends after the room's first process, and that one after all
        // others; seen once more, whatever happened to `unshare` itself.
        while (this.#first !== null && this.#stands()) {
          this.#kill(this.#first);
          await pause(10);
        }
        this.over = true;
        this.#hears(null);
        resolve();
      };
      this.#outer.once('close', () => {
        this.#endedAlone = !this.#ending;
        void ended();
      });
      this.#outer.once('error', () => void ended());
    });
    // A room that is gone takes its input with it.
    this.#outer.stdin!.on('error', () => undefined);
    this.warm = new Promise((resolve) => {
      const late = setTimeout(() => {
        this.end();
        resolve(false);
      }, ROOM_LIMITS.startMs);
      this.#hears = (letter) => {
        clearTimeout(late);
        // Learned now, while nothing of a company has been in it.
        this.#first = this.#outer.pid ? firstInside(this.#outer.pid) : null;
        const warm = letter === 'w' && this.#first !== null;
        if (!warm) this.end();
        resolve(warm);
      };
    });
    hear(
      this.#outer.stdout!,
      () => this.#most,
      (letter, body) => this.#hears(letter, body),
      () => {
        this.end();
        this.#hears(null);
      },
    );
  }

  #stands(): boolean {
    return (
      this.#first !== null &&
      (standsUnder(this.#first, this.#outer.pid!) ||
        roomsLeftBehind().includes(this.#first))
    );
  }

  /**
   * It was ended because the memory of all rooms together ran out while it kept
   * within its own: another room's doing, and no word about its program. One
   * that nobody could look at just before is not excused.
   */
  #endedForOthers(before: number): boolean {
    return (
      this.#endedAlone &&
      !this.#tooBig &&
      performance.now() - this.#seenAt < 500 &&
      endedForMemory() > before
    );
  }

  /** Its one question. The first whole answer counts; then the room ends. */
  ask(question: object, wallMs: number, most: number): Promise<Said> {
    this.#most = most;
    const before = endedForMemory();
    return new Promise<Said>((resolve) => {
      let began = false;
      const answer = (one: Said) => {
        clearTimeout(clock);
        this.#hears = () => undefined;
        this.end();
        resolve(one);
      };
      let clock = setTimeout(
        () => answer({ kind: 'no-room' }),
        ROOM_LIMITS.beginMs,
      );
      this.#hears = (letter, body) => {
        if (letter === 'b' && !began) {
          began = true;
          clearTimeout(clock);
          clock = setTimeout(() => answer({ kind: 'time-limit' }), wallMs);
        } else if (letter === 'o' && began)
          answer({ kind: 'outcome', text: body! });
        else
          answer({
            kind:
              began && !(letter === null && this.#endedForOthers(before))
                ? 'ended'
                : 'no-room',
          });
      };
      if (this.over) answer({ kind: 'no-room' });
      else this.#outer.stdin!.end(framed('q', JSON.stringify(question)));
    });
  }

  /**
   * Ends the room by its first process. A signal that hangs on `unshare` is a
   * setting of that very process, which whoever holds it can clear.
   */
  end(): void {
    if (this.#ending || this.over) return;
    this.#ending = true;
    const outer = this.#outer.pid;
    const first = this.#first ?? (outer ? firstInside(outer) : null);
    if (first !== null && outer && standsUnder(first, outer))
      return this.#kill(first);
    this.#outer.kill('SIGKILL');
  }

  #kill(first: number): void {
    try {
      process.kill(first, 'SIGKILL');
    } catch {
      // It ended by itself in between.
    }
  }
}

/** Rooms made ready beforehand, each given away once. */
class ReadyRooms {
  readonly #standing: Room[] = [];
  readonly #coming = new Set<Room>();
  #again: NodeJS.Timeout | undefined;
  #failures = 0;
  #closed = false;

  constructor(
    readonly builder: RoomBuilder,
    readonly use: 'run' | 'step',
    readonly broken: () => void,
  ) {
    this.#fill();
  }

  get count(): number {
    return this.#standing.length;
  }

  async first(): Promise<boolean> {
    const [one] = this.#coming;
    return one ? one.warm : this.count > 0;
  }

  /** A ready one, or one that is made while the question waits. */
  take(): Room {
    // After this question is under way: making a room takes processor time too.
    setImmediate(() => this.#fill());
    return this.#standing.shift() ?? new Room(this.builder, this.use);
  }

  #fill(): void {
    if (this.#closed || this.#again) return;
    while (
      this.#standing.length + this.#coming.size <
      ROOM_LIMITS.ready[this.use]
    ) {
      let room: Room;
      try {
        room = new Room(this.builder, this.use);
      } catch {
        // The server starts no process at all just now.
        this.#failed();
        return;
      }
      this.#coming.add(room);
      void room.warm.then((warm) => this.#came(room, warm));
      void room.gone.then(() => {
        const at = this.#standing.indexOf(room);
        if (at < 0) return;
        this.#standing.splice(at, 1);
        this.#fill();
      });
    }
  }

  #came(room: Room, warm: boolean): void {
    this.#coming.delete(room);
    if (this.#closed) return;
    if (warm) {
      this.#failures = 0;
      this.#standing.push(room);
      return;
    }
    this.#failed();
  }

  #failed(): void {
    // Longer after each failure; then the keeper stops, to be started anew.
    this.#failures += 1;
    if (this.#failures > 12) this.broken();
    else
      this.#again ??= setTimeout(
        () => {
          this.#again = undefined;
          this.#fill();
        },
        Math.min(250 * 2 ** this.#failures, 10_000),
      );
  }

  async close(): Promise<void> {
    this.#closed = true;
    clearTimeout(this.#again);
    const all = [...this.#standing, ...this.#coming];
    for (const room of all) room.end();
    await Promise.all(all.map(({ gone }) => gone));
  }
}

/** What a keeper must not have in reach (names only, never a value). */
export function loginsInReach(
  environment: NodeJS.ProcessEnv,
  home: string | undefined = environment.HOME ?? homedir(),
  exists: (path: string) => boolean = existsSync,
): string[] {
  return [
    ...Object.keys(environment).filter(
      (name) =>
        environment[name] !== undefined &&
        (/DATABASE_URL$/u.test(name) ||
          /^PG[A-Z]+$/u.test(name) ||
          /(?:_KEY|_KEY_FILE|_SECRET|_TOKEN|PASSWORD)$/u.test(name)),
    ),
    ...(home
      ? ['.pgpass', '.pg_service.conf']
          .map((name) => join(home, name))
          .filter(exists)
      : []),
  ].sort();
}

/** How a room is kept from the old kind of shared memory; said at the start. */
export type SharedMemoryHeld =
  'off in each room' | 'held by the memory limit of the service';

/** The probe goes through a room of its own and names what it could reach. */
async function proveWalls(
  builder: RoomBuilder,
  folder: string,
): Promise<SharedMemoryHeld> {
  const file = join(folder, 'outside');
  writeFileSync(file, 'outside', { mode: 0o644 });
  // One by its name in the file system, one by a name of the network alone.
  const named = `\0code-room-${process.pid}`;
  const servers = [`${file}.sock`, named].map((path) =>
    createServer((socket) => socket.destroy()).listen(path),
  );
  const port = createServer((socket) => socket.destroy()).listen(
    0,
    '127.0.0.1',
  );
  const all = [...servers, port];
  try {
    await Promise.all(
      all.map(
        (server) =>
          new Promise<void>((resolve, reject) => {
            if (server.listening) return resolve();
            server.once('listening', resolve).once('error', reject);
          }),
      ),
    );
    const room = new Room(builder, 'probe');
    if (!(await room.warm))
      throw new RoomWallsMissing(
        'a room cannot be made here: this account may not make namespaces, or the control group is full (see docs/operations/code-room.md)',
      );
    const said = await room.ask(
      {
        files: [file, '/etc/passwd', '/etc/hostname'],
        // A small number can be one of the room's own.
        processes: [process.pid, process.ppid].filter((pid) => pid > 64),
        sockets: [`${file}.sock`, named],
        ports: [(port.address() as { port: number }).port],
      },
      20_000,
      64 * 1024,
    );
    await room.gone;
    if (said.kind !== 'outcome')
      throw new RoomWallsMissing(
        `the walls could not be proved (${said.kind})`,
      );
    const { reached, sharedMemory } = z
      .strictObject({ reached: z.array(z.string()), sharedMemory: z.boolean() })
      .parse(JSON.parse(said.text.toString('utf8')));
    if (sharedMemory && builder.shutsSharedMemory)
      reached.push('shared memory');
    if (reached.length)
      throw new RoomWallsMissing(
        `a room reaches ${[...new Set(reached)].join(', ')}`,
      );
    return sharedMemory
      ? 'held by the memory limit of the service'
      : 'off in each room';
  } finally {
    for (const server of all) server.close();
    rmSync(file, { force: true });
    rmSync(`${file}.sock`, { force: true });
  }
}

export interface CodeRoomKeeper {
  readonly health: () => RoomHealth;
  readonly sharedMemory: SharedMemoryHeld;
  /** Settles when the keeper can make no rooms any more. */
  readonly broken: Promise<void>;
  close(): Promise<void>;
}

export async function startCodeRoom(
  socketPath: string,
  options: {
    readonly environment?: NodeJS.ProcessEnv;
    /** Where the keeper fills the rooms' disk: about 130 MB, programs may run. */
    readonly folder?: string;
    /** Test seam: another way to raise a room; the walls are proved all the same. */
    readonly builder?: (folder: string) => RoomBuilder;
  } = {},
): Promise<CodeRoomKeeper> {
  if (!isAbsolute(socketPath))
    throw new RoomWallsMissing('CODE_ROOM_SOCKET must be an absolute path');
  if (process.getuid?.() === 0)
    throw new RoomWallsMissing(
      'the keeper of the rooms does not run as root: give it an account of its own',
    );
  const held = loginsInReach(options.environment ?? process.env);
  if (held.length)
    throw new RoomWallsMissing(
      `the keeper of the rooms holds no login, but ${held.join(', ')} is in its reach`,
    );
  const around = groupLimits();
  for (const [what, limit] of [
    ['memory', around.memoryBytes],
    ['swap', around.swapBytes],
    ['processes', around.tasks],
  ] as const)
    if (!Number.isFinite(limit))
      throw new RoomWallsMissing(
        `the service has no limit on its ${what}: start it with the unit file (MemoryMax, MemorySwapMax, TasksMax)`,
      );
  await clearSocket(socketPath);
  await endRoomsLeftBehind();
  // Made here, and holds only what this keeper writes.
  const folder = mkdtempSync(join(options.folder ?? tmpdir(), 'code-room-'));
  const clean = () => rmSync(folder, { recursive: true, force: true });
  let builder: RoomBuilder;
  let sharedMemory: SharedMemoryHeld;
  try {
    builder = (options.builder ?? roomBuilder)(folder);
    sharedMemory = await proveWalls(builder, folder);
  } catch (error) {
    clean();
    throw error;
  }
  let stop: () => void;
  const broken = new Promise<void>((resolve) => {
    stop = resolve;
  });
  const ready = {
    run: new ReadyRooms(builder, 'run', () => stop()),
    step: new ReadyRooms(builder, 'step', () => stop()),
  };
  const runs = new RoomPlaces(ROOM_LIMITS.runs);
  const compiles = new RoomPlaces(ROOM_LIMITS.compiles);
  let answered = 0;
  let stopped = 0;
  const alive = new Set<Room>();
  const sockets = new Set<Socket>();
  const health = (): RoomHealth => ({
    ready: ready.run.count + ready.step.count,
    running: runs.running + compiles.running,
    waiting: runs.waiting + compiles.waiting,
    answered,
    stopped,
  });

  async function answer(
    ask: Exclude<RoomAsk, { kind: 'health' }>,
    left: () => boolean,
    onLeave: (end: () => void) => void,
  ): Promise<{ said: Said; waitedMs: number }> {
    const came = performance.now();
    const release = await (ask.kind === 'compile' ? compiles : runs).take(
      ask.company,
      ask.rank,
      ask.waitMs,
      onLeave,
    );
    const waitedMs = performance.now() - came;
    const none = { said: { kind: 'no-room' } as const, waitedMs };
    if (!release) return none;
    if (left()) {
      release();
      return none;
    }
    let room: Room;
    try {
      room =
        ask.kind === 'compile'
          ? new Room(builder, 'compile')
          : ready[ask.kind].take();
    } catch {
      // Not even its process could be started; the next one may.
      release();
      return none;
    }
    alive.add(room);
    // The place is free when the last process of the room has ended.
    void room.gone.then(() => {
      alive.delete(room);
      release();
    });
    onLeave(() => room.end());
    try {
      if (!(await room.warm)) return none;
      // What a room is told is its question alone: no version, no company.
      const { asked, wallMs, most } = question(ask);
      const said = await room.ask(asked, wallMs, most);
      answered += 1;
      if (said.kind !== 'outcome') stopped += 1;
      return { said, waitedMs };
    } finally {
      room.end();
    }
  }

  const server = createServer({ allowHalfOpen: true }, (socket) => {
    let asked = false;
    let gone = false;
    let end = () => undefined as void;
    sockets.add(socket);
    const tell = (says: KeeperSays, text?: Buffer) => {
      if (gone) return;
      socket.write(framed('k', JSON.stringify(says)));
      if (text) {
        const length = Buffer.alloc(5);
        length.writeUInt32BE(text.length + 1, 0);
        length.write('o', 4);
        socket.write(length);
        socket.write(text);
      }
      socket.end();
    };
    socket.on('error', () => undefined);
    // A caller says nothing after its question, so its end is its going away.
    socket.once('end', () => socket.destroy());
    socket.once('close', () => {
      gone = true;
      sockets.delete(socket);
      // Nobody waits for it any more.
      end();
    });
    socket.setTimeout(5_000, () => {
      if (!asked) socket.destroy();
    });
    hear(
      socket,
      () => MOST_ASKED_BYTES,
      (_, body) => {
        if (asked) {
          socket.destroy();
          return;
        }
        asked = true;
        let ask: RoomAsk;
        try {
          const told = JSON.parse(body.toString('utf8')) as {
            version?: unknown;
          };
          if (told.version !== ROOM_VERSION) {
            tell({ kind: 'other-version', waitedMs: 0 });
            return;
          }
          ask = RoomAsk.parse(told);
        } catch {
          socket.destroy();
          return;
        }
        if (ask.kind === 'health') {
          tell({ kind: 'health', health: health() });
          return;
        }
        void answer(
          ask,
          () => gone,
          (how) => {
            end = how;
          },
        ).then(
          ({ said, waitedMs }) =>
            tell(
              { kind: said.kind, waitedMs },
              said.kind === 'outcome' ? said.text : undefined,
            ),
          () => tell({ kind: 'no-room', waitedMs: 0 }),
        );
      },
      () => socket.destroy(),
    );
  });
  server.maxConnections = ROOM_LIMITS.connections;
  // A room that is ready is the last word that this keeper can serve.
  const first = await Promise.all([ready.run.first(), ready.step.first()]);
  try {
    if (!first.every(Boolean))
      throw new RoomWallsMissing('a room could not be made ready');
    await new Promise<void>((resolve, reject) =>
      server.once('error', reject).listen(socketPath, resolve),
    );
    // The folder of the socket belongs to the keeper and its callers alone.
    chmodSync(socketPath, 0o660);
  } catch (error) {
    await Promise.all([ready.run.close(), ready.step.close()]);
    clean();
    throw error;
  }
  return {
    health,
    sharedMemory,
    broken,
    async close() {
      const closed = new Promise<void>((resolve) =>
        server.close(() => resolve()),
      );
      const running = [...alive];
      // The callers first: a room that is ended because the keeper stops says
      // nothing about its program.
      for (const socket of sockets) socket.destroy();
      for (const room of running) room.end();
      await Promise.all([
        closed,
        ready.run.close(),
        ready.step.close(),
        ...running.map((room) => room.gone),
      ]);
      clean();
    },
  };
}

function question(ask: Exclude<RoomAsk, { kind: 'health' }>): {
  readonly asked: object;
  readonly wallMs: number;
  readonly most: number;
} {
  if (ask.kind === 'compile')
    return {
      asked: ask.ask as object,
      wallMs: ask.wallMs,
      most: MOST_ANSWERED_BYTES,
    };
  const { executable, input } = ask;
  if (ask.kind === 'step')
    return {
      asked: {
        executable,
        input,
        cpuMs: ask.cpuMs,
        legacyWait: ask.legacyWait,
        ...(ask.traceMethods ? { traceMethods: ask.traceMethods } : {}),
        maximumCallBytes: ask.maximumCallBytes,
      },
      // What the thread of the local demo has.
      wallMs: 500,
      most: MOST_ANSWERED_BYTES,
    };
  const { instructionBudget, heapBytes, maximumOutputBytes, maximumDepth } =
    ask;
  return {
    asked: {
      ...{ executable, input, instructionBudget, heapBytes },
      ...{ maximumOutputBytes, maximumDepth, overSize: 'too-large' },
    },
    wallMs: ask.wallMs,
    // JSON inside JSON: at most six characters for one, and the frame.
    most: Math.min(MOST_ANSWERED_BYTES, maximumOutputBytes * 6 + 1024),
  };
}

/** Rooms of a keeper that was killed end before this one gives out places. */
async function endRoomsLeftBehind(): Promise<void> {
  for (let tries = 0; ; tries += 1) {
    const left = roomsLeftBehind();
    if (!left.length) return;
    if (tries === 100)
      throw new RoomWallsMissing('rooms of an earlier keeper do not end');
    for (const pid of left)
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // It ended by itself.
      }
    await pause(50);
  }
}

/** A socket left by a keeper that was killed is taken away; one that answers
 * belongs to a keeper that lives, and this one does not start. */
async function clearSocket(path: string): Promise<void> {
  if (!existsSync(path)) return;
  const lives = await new Promise<boolean>((resolve) => {
    const socket = connect(path);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
  if (lives) throw new RoomWallsMissing('another keeper is running');
  rmSync(path);
}
