import { spawn, type ChildProcess } from 'node:child_process';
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
/** Milliseconds in which a program that was ended must be gone. */
const GONE_MS = 5_000;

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
  const { output, code } = await overPipes(child, bytes, worker, signal);
  if (output === undefined || code === null) return { ended: 'bounds' };
  return code === 0 ? { output } : { ended: 'failed' };
}

/**
 * Gives a program its bytes, and takes what it writes and how it ended. Without
 * an output it said more than it may, or took too long, and was ended for it.
 */
export async function overPipes(
  child: ChildProcess,
  bytes: Uint8Array,
  most: Pick<ClosedWorkerBounds, 'output' | 'clock'>,
  signal?: AbortSignal,
  /** How it is ended, where killing the child itself is not enough. */
  end: () => void = () => {
    child.kill('SIGKILL');
  },
): Promise<{ readonly output?: string; readonly code: number | null }> {
  const outputMax = most.output * MB;
  let late = false;
  let giveUp: () => void = () => undefined;
  let left: NodeJS.Timeout | undefined;
  const stop = () => {
    end();
    // Whatever still holds its pipe, nobody waits for it for ever.
    left ??= setTimeout(() => giveUp(), GONE_MS);
  };
  const timer = setTimeout(() => {
    late = true;
    stop();
  }, most.clock * 1000);
  signal?.addEventListener('abort', stop, { once: true });
  try {
    const answer = await new Promise<{ output?: string; code: number | null }>(
      (resolve, reject) => {
        const chunks: Buffer[] = [];
        let size = 0;
        child.once('error', reject);
        giveUp = () => {
          child.stdout!.destroy();
          resolve({ code: null });
        };
        child.stdout!.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > outputMax) stop();
          else chunks.push(chunk);
        });
        child.once('close', (code) =>
          resolve(
            size > outputMax || late
              ? { code }
              : { output: Buffer.concat(chunks).toString('utf8'), code },
          ),
        );
        child.stdin!.on('error', () => undefined);
        child.stdin!.end(bytes);
      },
    );
    signal?.throwIfAborted();
    return answer;
  } finally {
    clearTimeout(timer);
    clearTimeout(left);
    signal?.removeEventListener('abort', stop);
  }
}
