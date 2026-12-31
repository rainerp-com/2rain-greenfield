// MAIL-2: the process in which one received email is taken apart. Started by
// mail-parts.ts under `prlimit` (address space, CPU, no core file), with an empty
// environment and only stdin/stdout: it reads the message from stdin and writes
// one line of JSON. It holds no key, no connection and no name of a company.
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { readMailParts } from '@north-star/runtime/mail-parts';

const limits = JSON.parse(process.argv[3] ?? 'null');
try {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    // The caller checked the size already; a larger one is never read.
    if (!(size <= limits.messageBytes)) throw new Error('mail size');
    chunks.push(chunk);
  }
  const parts = readMailParts(Buffer.concat(chunks, size), {
    headOnly: process.argv[2] === 'head',
    limits,
  });
  process.stdout.write(`${JSON.stringify(parts)}\n`);
} catch {
  process.exitCode = 1;
}
