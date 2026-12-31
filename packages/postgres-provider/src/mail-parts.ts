/**
 * MAIL-2: takes a received email apart in a process of its own, as a spreadsheet
 * is read (`file-intake.ts`): `prlimit` bounds its memory (1 GiB of addresses)
 * and its CPU, a clock ends it, and it is given nothing but the message. A
 * message that kills it is a message that cannot be read, and nothing else.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import {
  MAIL_PART_LIMITS,
  type MailPartLimits,
  type MailParts,
} from '@north-star/runtime/mail-parts';

const WORKER = '@north-star/postgres-provider/mail-parts-worker';
export const MAIL_PARTS_MS = 10_000;

/** Null: this message cannot be read. */
export async function takeMailApart(
  message: Buffer,
  {
    headOnly = false,
    limits = MAIL_PART_LIMITS,
    signal,
    milliseconds = MAIL_PARTS_MS,
  }: {
    readonly headOnly?: boolean;
    readonly limits?: MailPartLimits;
    readonly signal?: AbortSignal;
    readonly milliseconds?: number;
  } = {},
): Promise<MailParts | null> {
  signal?.throwIfAborted();
  if (message.length > limits.messageBytes) return null;
  // The production loader resolves from the source twin of a compiled module.
  const workerPath =
    typeof import.meta.resolve === 'function'
      ? fileURLToPath(import.meta.resolve(WORKER))
      : createRequire(import.meta.url).resolve(WORKER);
  const worker = spawn(
    'prlimit',
    [
      ...['--as=1073741824', '--cpu=8', '--core=0', '--'],
      ...[process.execPath, '--jitless', '--max-old-space-size=512'],
      ...[workerPath, headOnly ? 'head' : 'whole', JSON.stringify(limits)],
    ],
    { stdio: ['pipe', 'pipe', 'ignore'], env: {} },
  );
  const stop = () => {
    worker.kill('SIGKILL');
  };
  const timer = setTimeout(stop, milliseconds);
  signal?.addEventListener('abort', stop, { once: true });
  // The kept files in base64, and as much again for every word escaped.
  const most = 2 * limits.filesBytes + 12 * limits.textLength + 1024 * 1024;
  try {
    const output = await new Promise<string | null>((resolve, reject) => {
      const chunks: Buffer[] = [];
      let size = 0;
      worker.once('error', reject);
      worker.stdout.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > most) stop();
        else chunks.push(chunk);
      });
      worker.once('close', (code) =>
        resolve(
          code === 0 && size <= most
            ? Buffer.concat(chunks).toString('utf8')
            : null,
        ),
      );
      worker.stdin.on('error', () => undefined);
      worker.stdin.end(message);
    });
    signal?.throwIfAborted();
    return output ? (JSON.parse(output) as MailParts) : null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}
