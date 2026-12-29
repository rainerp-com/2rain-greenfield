/**
 * CODE-ROOM-1: a keeper as its own process, for `test/helpers/code-room.ts`.
 * `hostile`: its rooms hold a program that has already broken out. `lying`: they
 * say that all went well and send a program of their own. JSON: one step is
 * taken out of the building of every room.
 */
import { spawn } from 'node:child_process';
import { chmodSync, copyFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { startCodeRoom } from '../../packages/postgres-provider/src/code-room.js';
import {
  roomBuilder,
  type RoomBuilder,
} from '../../packages/postgres-provider/src/code-room-walls.js';

const [socket = '', folder = '', how = ''] = process.argv.slice(2);

function instead(own: string): RoomBuilder {
  let laid = false;
  return roomBuilder(own, (use, disk) => {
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
  });
}

/** The same room, raised once more with one part of its command taken out. */
function without(own: string): RoomBuilder {
  const { drop = [], text = [] } = JSON.parse(how) as {
    drop?: readonly string[];
    text?: readonly string[];
  };
  const whole = roomBuilder(own);
  return {
    raise(use) {
      const first = whole.raise(use);
      first.once('error', () => undefined);
      first.kill('SIGKILL');
      const given = first.spawnargs
        .slice(1)
        .filter((one) => !drop.some((part) => one.startsWith(part)))
        .map((one) => text.reduce((all, part) => all.replace(part, ':'), one));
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
  ...(how === '' ? {} : { builder: how.startsWith('{') ? without : instead }),
}).then(
  (keeper) => {
    process.stdout.write(`UP ${JSON.stringify(keeper.health())}\n`);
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
