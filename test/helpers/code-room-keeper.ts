/**
 * CODE-ROOM-1: a keeper as its own process, for `test/helpers/code-room.ts`.
 * `hostile`: its rooms hold a program that has already broken out. `lying`: they
 * say that all went well and send a program of their own. JSON: one step is
 * taken out of the building of every room, or fails there. `older`: hostile rooms
 * on a server that cannot let them switch shared memory off. `stuck`: while a
 * file `stuck` stands beside the socket, no process of a room can be started.
 */
import { spawn } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { startCodeRoom } from '../../packages/postgres-provider/src/code-room.js';
import {
  roomBuilder,
  type RoomBuilder,
} from '../../packages/postgres-provider/src/code-room-walls.js';

const [socket = '', folder = '', how = ''] = process.argv.slice(2);

function instead(own: string): RoomBuilder {
  let laid = false;
  const older = how === 'older';
  const change = (use: string, disk: string) => {
    if (use !== 'run') return {};
    const name = join(disk, 'room/hostile.mjs');
    if (laid) {
      // The disk is filled once for all rooms.
    } else if (how === 'lying')
      writeFileSync(
        name,
        `import { say, theQuestion } from './code-room-pipe.mjs';
         say('w'); theQuestion(); say('b');
         say('o', JSON.stringify({ kind: 'done', status: 'passed',
           output: '{"twice":4}', executable: 'another program' }));`,
      );
    else {
      copyFileSync(join(__dirname, 'code-room-hostile.mjs'), name);
      // Something to call the kernel with: Node alone asks for little.
      copyFileSync('/usr/bin/perl', join(disk, 'room/perl'));
      chmodSync(join(disk, 'room/perl'), 0o555);
      for (const library of ['libcrypt.so.1'])
        copyFileSync(
          `/lib/x86_64-linux-gnu/${library}`,
          join(disk, 'lib/x86_64-linux-gnu', library),
        );
    }
    laid = true;
    return {
      program: ['--v8-pool-size=1', '/room/hostile.mjs'],
      processes: 12,
    };
  };
  return older
    ? changed(roomBuilder(own, change, '6.8.0-45-generic'), {
        fails: ['shmmni', 'msgmni'],
      })
    : roomBuilder(own, change);
}

/** It counts as a call that itself throws, as where no process is to be had. */
function stuck(own: string): RoomBuilder {
  const whole = roomBuilder(own);
  return {
    ...whole,
    raise(use) {
      if (existsSync(join(folder, 'stuck'))) throw new Error('spawn EAGAIN');
      return whole.raise(use);
    },
  };
}

/** The same room, raised once more with one part of its command taken out. */
interface Missing {
  readonly drop?: readonly string[];
  readonly text?: readonly string[];
  /** Settings of the kernel that cannot be written. */
  readonly fails?: readonly string[];
  /** The Linux that the server says it has. */
  readonly version?: string;
}
function without(own: string): RoomBuilder {
  const missing = JSON.parse(how) as Missing;
  return changed(roomBuilder(own, undefined, missing.version), missing);
}
function changed(
  whole: RoomBuilder,
  { drop = [], text = [], fails = [] }: Missing,
): RoomBuilder {
  return {
    ...whole,
    raise(use) {
      const first = whole.raise(use);
      first.once('error', () => undefined);
      first.kill('SIGKILL');
      const given = first.spawnargs
        .slice(1)
        .filter((one) => !drop.some((part) => one.startsWith(part)))
        .map((one) => text.reduce((all, part) => all.replace(part, ':'), one))
        .map((one) =>
          fails.reduce(
            (all, name) => all.replace(`/kernel/${name}`, `/kernel/no-${name}`),
            one,
          ),
        );
      return spawn(first.spawnfile, given, {
        cwd: '/',
        env: { PATH: '/usr/sbin:/usr/bin:/sbin:/bin' },
        stdio: ['pipe', 'pipe', 'ignore'],
      });
    },
  };
}

void startCodeRoom(socket, {
  folder,
  ...(how === ''
    ? {}
    : {
        builder: how.startsWith('{')
          ? without
          : how === 'stuck'
            ? stuck
            : instead,
      }),
}).then(
  (keeper) => {
    process.stdout.write(
      `UP ${JSON.stringify({ ...keeper.health(), sharedMemory: keeper.sharedMemory })}\n`,
    );
    process.once('SIGTERM', () => {
      void keeper.close().then(() => process.exit(0));
    });
  },
  (error: unknown) => {
    process.stdout.write(
      `REFUSED ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 3;
  },
);
