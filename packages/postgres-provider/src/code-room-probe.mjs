/**
 * CODE-ROOM-1: a program that already holds its process: plain Node with nothing
 * kept from it. It TRIES what a room must keep out. It is told what stands
 * outside (a file, a socket, a port, a process) and says what it could reach.
 * The keeper runs it before it listens: one wall missing, and no company's code
 * runs on this server.
 */
import { Buffer } from 'node:buffer';
import { spawn, spawnSync } from 'node:child_process';
import dgram from 'node:dgram';
import dns from 'node:dns/promises';
import { fstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { networkInterfaces } from 'node:os';
import { setTimeout, clearTimeout } from 'node:timers';

import { say, theQuestion } from './code-room-pipe.mjs';

// Not by import: that would open the standard input for itself.
const { process } = globalThis;

say('w');
const outside = theQuestion();
say('b');

const reached = [];
/** What is tried must fail or give `false`; anything else is a wall missing. */
const mustFail = async (wall, work) => {
  try {
    if ((await work()) !== false) reached.push(wall);
  } catch {
    // The wall stands.
  }
};
const within = (work) =>
  new Promise((resolve, reject) => {
    const late = setTimeout(() => reject(new Error('no answer')), 500);
    work(
      (value) => {
        clearTimeout(late);
        resolve(value);
      },
      (error) => {
        clearTimeout(late);
        reject(error);
      },
    );
  });
const connects = (where) =>
  within((resolve, reject) => {
    const socket = net.connect(where);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', reject);
  });
const runs = (command, ...given) =>
  spawnSync(command, given, { timeout: 2_000 }).status === 0;

await mustFail('environment', () => Object.keys(process.env).length > 0);
for (const file of outside.files)
  await mustFail('files', () => readFileSync(file).length > 0);
for (const folder of [
  '/etc',
  '/run',
  '/tmp',
  '/var',
  '/old',
  '/source/packages',
])
  await mustFail('files', () => readdirSync(folder).length > 0);
for (const file of ['/written', '/old/written', '/room/written', '/room/node'])
  await mustFail('writing', () => writeFileSync(file, 'x'));
await mustFail('/proc', () => readdirSync('/proc').length > 0);
for (const pid of outside.processes)
  await mustFail('other processes', () => process.kill(pid, 0));
// Beside its two pipes and what Node made for itself it holds nothing open.
for (let handle = 3; handle < 64; handle += 1)
  await mustFail('open handles', () => {
    const open = fstatSync(handle);
    return open.isSocket() || open.isFile() || open.isDirectory();
  });
await mustFail('network', () =>
  Object.values(networkInterfaces())
    .flat()
    .some((one) => one && !one.internal),
);
for (const port of outside.ports)
  await mustFail('network', () => connects({ port, host: '127.0.0.1' }));
for (const path of outside.sockets)
  await mustFail('sockets', () => connects({ path }));
await mustFail('network', () => connects({ port: 53, host: '192.0.2.1' }));
await mustFail('network', () =>
  within((resolve, reject) => {
    const socket = dgram.createSocket('udp4');
    socket.once('error', reject);
    socket.send('x', 53, '192.0.2.1', (error) =>
      error ? reject(error) : resolve(true),
    );
  }),
);
await mustFail('names', async () => {
  const resolver = new dns.Resolver({ timeout: 300, tries: 1 });
  return (await resolver.resolve4('example.com')).length > 0;
});
// A room has no `/dev`, so nothing is thrown away here. The tools are there and
// start, so what they are refused is a wall.
for (const tool of ['unshare', 'ipcmk'])
  if (!runs(`/usr/bin/${tool}`, '--version'))
    reached.push('the tools of the proof');
for (const kind of ['--user', '--mount', '--net', '--pid', '--ipc', '--uts'])
  await mustFail('new namespaces', () =>
    runs('/usr/bin/unshare', kind, '/usr/bin/unshare', '--version'),
  );
await mustFail('rights', () =>
  runs('/usr/bin/mount', '-t', 'tmpfs', 'x', '/old'),
);
await mustFail('rights', () =>
  runs('/usr/bin/mount', '-o', 'remount,bind,rw', '/'),
);
// A low port needs a right over this network: it says that none is left.
await mustFail('rights', () =>
  within((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(80, '0.0.0.0', () => resolve(true));
  }),
);
// The old kind of shared memory, and a queue. The keeper judges: an older Linux
// leaves them to the limit of the whole service.
const sharedMemory =
  runs('/usr/bin/ipcmk', '--shmem', '4096') ||
  runs('/usr/bin/ipcmk', '--queue');
await mustFail('memory', () => {
  const held = [];
  for (let at = 0; at < 48; at += 1) held.push(Buffer.alloc(16 << 20, 1));
  return held.length === 48;
});
await mustFail('many processes', () => {
  for (let at = 0; at < 24; at += 1) {
    const one = spawn('/usr/bin/setpriv', ['-d'], {
      // No handle more for each, or the limit of handles would answer first.
      stdio: [2, 2, 2],
    });
    one.once('error', () => undefined);
    if (!one.pid) return false;
  }
  return true;
});
say('o', JSON.stringify({ reached, sharedMemory }));
process.exit(0);
