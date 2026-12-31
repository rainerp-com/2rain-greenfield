import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

/** OUTSIDE-1: why a picture has no small copy. `kind`: it cannot be read here;
 * `broken`: it is not what it says; `large`: it asks for more than is allowed. */
export const NO_COPY = ['kind', 'broken', 'large'] as const;
export type NoCopy = (typeof NO_COPY)[number];
export type SmallPicture = { readonly copy: Buffer } | { readonly why: NoCopy };

const MAX_COPY_BYTES = 512 * 1024;
/** A JPEG as `jpeg-js` writes it: nothing stands before its points but this. */
const JFIF = Buffer.from('ffd8ffe000104a46494600', 'hex');
/** Seconds of work for one picture, and of waiting on a busy machine. */
const WORK_SECONDS = 20;
const WAIT_MILLISECONDS = 40_000;

/**
 * The small copy of a picture nobody has reason to trust, made by
 * `small-picture-worker.mjs` in a process of its own, as a PDF is looked at:
 * PostgreSQL, the settings and the memory of the caller are out of its reach.
 * Throws only when the work itself could not be done, never for a picture.
 */
export async function smallPictureOf(
  bytes: Buffer,
  signal?: AbortSignal,
): Promise<SmallPicture> {
  signal?.throwIfAborted();
  const specifier = '@north-star/postgres-provider/small-picture-worker';
  // The production loader resolves from the source twin of a compiled module.
  const path =
    typeof import.meta.resolve === 'function'
      ? fileURLToPath(import.meta.resolve(specifier))
      : createRequire(import.meta.url).resolve(specifier);
  const worker = spawn(
    'prlimit',
    [
      `--as=${String(1536 * 1024 * 1024)}`,
      `--cpu=${String(WORK_SECONDS)}`,
      '--core=0',
      '--',
      process.execPath,
      '--max-old-space-size=256',
      path,
    ],
    { stdio: ['pipe', 'pipe', 'ignore'], env: {} },
  );
  const stop = () => {
    worker.kill('SIGKILL');
  };
  const timer = setTimeout(stop, WAIT_MILLISECONDS);
  signal?.addEventListener('abort', stop, { once: true });
  try {
    const answer = await new Promise<Buffer | null>((resolve, reject) => {
      const parts: Buffer[] = [];
      let length = 0;
      worker.once('error', reject);
      worker.stdout.on('data', (part: Buffer) => {
        length += part.length;
        if (length > MAX_COPY_BYTES + 1) stop();
        else parts.push(part);
      });
      worker.once('close', (code, ended) => {
        // Ended by a limit: this picture asks for too much.
        if (ended) resolve(null);
        else if (code === 0 && length > 0) resolve(Buffer.concat(parts));
        else reject(new Error('The small picture worker did not start'));
      });
      // An early end closes the pipe; how it ended says the rest.
      worker.stdin.on('error', () => undefined);
      worker.stdin.end(bytes);
    });
    signal?.throwIfAborted();
    if (!answer) return { why: 'large' };
    const copy = answer.subarray(1);
    if (answer[0] === 0 && copy.subarray(0, JFIF.length).equals(JFIF))
      return { copy };
    return { why: NO_COPY[answer[0]! - 1] ?? 'broken' };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}
