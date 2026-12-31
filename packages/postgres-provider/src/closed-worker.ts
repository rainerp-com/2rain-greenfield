import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

/** What a closed worker may take: megabytes of answer, memory and heap, and
 * seconds of the clock and of work. */
export interface ClosedWorkerBounds {
  readonly output: number;
  readonly clock: number;
  readonly cpu: number;
  readonly memory: number;
  readonly heap: number;
}

export type ClosedWorkerAnswer =
  | { readonly output: string; readonly ended?: undefined }
  | { readonly output?: undefined; readonly ended: 'bounds' | 'failed' };

const MB = 1024 * 1024;

/**
 * Hands bytes nobody has reason to trust to a program in a process of its own,
 * with no environment and only its pipes, and answers what it wrote. Without an
 * output it was ended by one of its bounds (`bounds`), or it never did its work
 * (`failed`: that says nothing about the bytes). `prlimit` bounds native memory
 * too, which a heap limit alone does not.
 */
export async function inClosedWorker(
  worker: ClosedWorkerBounds & {
    /** The worker as this package exports it. */
    readonly specifier: string;
    readonly args: readonly string[];
  },
  bytes: Uint8Array,
  signal?: AbortSignal,
): Promise<ClosedWorkerAnswer> {
  signal?.throwIfAborted();
  const outputMax = worker.output * MB;
  // The production loader resolves from the source twin of a compiled module.
  const path =
    typeof import.meta.resolve === 'function'
      ? fileURLToPath(import.meta.resolve(worker.specifier))
      : createRequire(import.meta.url).resolve(worker.specifier);
  const child = spawn(
    'prlimit',
    [
      `--as=${String(worker.memory * MB)}`,
      `--cpu=${String(worker.cpu)}`,
      '--core=0',
      '--',
      process.execPath,
      '--jitless',
      `--max-old-space-size=${String(worker.heap)}`,
      path,
      ...worker.args,
    ],
    { stdio: ['pipe', 'pipe', 'ignore'], env: {} },
  );
  const stop = () => {
    child.kill('SIGKILL');
  };
  const timer = setTimeout(stop, worker.clock * 1000);
  signal?.addEventListener('abort', stop, { once: true });
  try {
    const answer = await new Promise<ClosedWorkerAnswer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      let size = 0;
      child.once('error', reject);
      child.stdout.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > outputMax) stop();
        else chunks.push(chunk);
      });
      child.once('close', (code) =>
        resolve(
          size > outputMax || code === null
            ? { ended: 'bounds' }
            : code === 0
              ? { output: Buffer.concat(chunks).toString('utf8') }
              : { ended: 'failed' },
        ),
      );
      child.stdin.on('error', () => undefined);
      child.stdin.end(bytes);
    });
    signal?.throwIfAborted();
    return answer;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}
