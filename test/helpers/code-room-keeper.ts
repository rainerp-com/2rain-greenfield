/**
 * CODE-ROOM-1: a keeper as its own process, for `test/helpers/code-room.ts`. With
 * `hostile` its rooms hold a program that has already broken out; with a wall's
 * name one step is taken out of the building of a room.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';

import { startCodeRoom } from '../../packages/postgres-provider/src/code-room.js';
import { roomBuilder } from '../../packages/postgres-provider/src/code-room-walls.js';

const [socket = '', folder = '', how = ''] = process.argv.slice(2);

void startCodeRoom(socket, {
  folder,
  ...(how === 'hostile' && {
    builder: (own: string) =>
      roomBuilder(own, (use, disk) => {
        if (use !== 'run') return {};
        copyFileSync(
          join(__dirname, 'code-room-hostile.mjs'),
          join(disk, 'room/hostile.mjs'),
        );
        return {
          program: ['--v8-pool-size=1', '/room/hostile.mjs'],
          processes: 12,
        };
      }),
  }),
  ...(how.startsWith('without ') && {
    builder: (own: string) => {
      const whole = roomBuilder(own);
      return {
        raise: (use) => withoutWall(whole.raise(use), how.slice(8)),
      };
    },
  }),
}).then(
  (keeper) => {
    process.stdout.write(`UP ${JSON.stringify(keeper.health())}\n`);
    process.once('SIGTERM', () => {
      void keeper.close().then(() => process.exit(0));
    });
  },
  (error: unknown) => {
    process.stdout.write(
      `REFUSED ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}\n`,
    );
    process.exit(3);
  },
);

/** The same room, raised once more with one part of its command taken out. */
function withoutWall(whole: ChildProcess, wall: string): ChildProcess {
  whole.on('error', () => undefined);
  whole.kill('SIGKILL');
  const given = whole.spawnargs.slice(1).flatMap((one) => {
    if (wall === 'environment' && one.startsWith('--bounding-set')) return one;
    if (one === `--${wall}` || one.startsWith(`--${wall}=`)) return [];
    return wall === 'script' ? one : one.replaceAll(wall, ':');
  });
  return spawn(whole.spawnfile, given, {
    cwd: '/',
    env: { PATH: '/usr/sbin:/usr/bin:/sbin:/bin' },
    stdio: ['pipe', 'pipe', 'ignore'],
  });
}
