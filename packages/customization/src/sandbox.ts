import type { ReplayDiagnostics, ReplayOrigin } from './upgrade-diagnostics.js';
import { fork, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import type {
  CompilerSemanticProfileVersion,
  ReleaseDiffEnvelope,
} from '@north-star/compiler';

import type { AcknowledgementInput } from './candidate.js';
import type { CustomizationPatch } from './patch.js';
import type { ReplayAnswers } from './upgrade-replay.js';
import type { UpgradeAsk } from './upgrade-asks.js';
import type { RenderedReleaseDiff } from './render.js';
import type { ChangeSetPreview } from './change-set-preview.js';
import type { SerializedRelease } from './release-envelope.js';
import type { LiveChangeInput, LiveChangeWorked } from './live-change.js';
import type { LiveChange } from './what-stands.js';

/**
 * The untrusted-definition release gate's runner. Every tenant-authored
 * compile happens in a separate Node process started with a bounded heap and
 * killed at a wall-clock limit; the serving process -- the dev server, the
 * command line -- never compiles a tenant definition itself.
 */
export const SANDBOX_PROTOCOL_VERSION =
  'northstar.customization-sandbox/v2' as const;
export const SANDBOX_DEFAULT_LIMITS = Object.freeze({
  heapLimitMegabytes: 1024,
  wallClockLimitMilliseconds: 90_000,
});

export interface SandboxRequest {
  readonly acknowledgement: AcknowledgementInput;
  /**
   * The first-party authored application the chain applies to. WRITTEN-AT-
   * APPLY-1: or `'tip'`: each change from `startAt` is applied to the release
   * before it as that release is stored, and no change before it is applied
   * again; those are only what later changes may ask about.
   */
  readonly base: Readonly<Record<string, unknown>> | 'tip';
  /** Every patch from the base to the candidate, in order. */
  readonly chain: readonly CustomizationPatch[];
  /** The first-party release the base compiles to; the live one for `'tip'`. */
  readonly tip: SerializedRelease;
  /** Already reproduced chain prefix. The next step compiles its successor. */
  readonly startAt?: number;
  /** Reproducing an already recorded revision uses its own permission census. */
  readonly historical?: boolean;
  /**
   * BOOKING-EDGES-1 (review round 9): every step is a recorded change that is
   * compiled again, not one being saved. Questions that came after it was
   * accepted are not asked of it. Unlike `historical` it changes nothing else.
   */
  readonly recorded?: boolean;
  readonly stepAcknowledgements?: readonly AcknowledgementInput[];
  /** Per step from `startAt`: the profile each recorded step was compiled at. */
  readonly stepProfiles?: readonly CompilerSemanticProfileVersion[];
  /** Replay the entire chain once against tip, the previously live release. */
  readonly upgradeBaseRoot?: string;
  readonly origins?: readonly ReplayOrigin[];
  readonly activeRoleKeys?: readonly string[];
  /**
   * UPGRADE-REPAIR-1, with `upgradeBaseRoot`: the answers of the live design
   * and all that hold for this upgrade, and the shipped version the live design
   * stands on, on which is worked out what a change is worth.
   */
  readonly answers?: ReplayAnswers;
  readonly retained?: Readonly<Record<string, unknown>>;
  /** UPGRADE-REPAIR-1: nothing is compiled; only what the company is asked about
   * this upgrade is worked out. */
  readonly questions?: true;
  /** PUBLISH-SET-1: build the last step's change-set member sections. */
  readonly changeSetPreview?: boolean;
  /** Private service review only. The caller checks the author against the
   * resulting design before recording, preparing and activating an ending. */
  readonly reviewEndingOn?: string;
}

/** CHANGE-1: nothing is compiled; what an ending, or another form of an earlier
 * change, makes of the live design is worked out. */
export interface LiveChangeRequest {
  readonly liveChange: LiveChange;
  /** The live release. */
  readonly tip: SerializedRelease;
  readonly input: Omit<LiveChangeInput, 'tip'>;
}

export interface SandboxStep {
  /** PUBLISH-SET-1: the last step's member sections, when asked for. */
  readonly changeSet?: ChangeSetPreview;
  readonly diff: ReleaseDiffEnvelope;
  readonly release: SerializedRelease;
  readonly rendered: RenderedReleaseDiff;
}

export type SandboxResponse =
  | {
      readonly status: 'compiled';
      /** One per chain prefix: steps[i] applies chain[0..i]. */
      readonly steps: readonly SandboxStep[];
    }
  | {
      readonly code?: string;
      readonly replayDiagnostics?: ReplayDiagnostics;
      /** UPGRADE-REPAIR-1, to `questions`. None: no answer makes it fit. */
      readonly asks?: readonly UpgradeAsk[];
      readonly diagnostics?: readonly unknown[];
      readonly message: string;
      readonly missingCapability?: string;
      readonly patchIndex?: number;
      /** PUBLISH-SET-1: the refused member of a set, and its title. */
      readonly memberIndex?: number;
      readonly memberTitle?: string;
      readonly status: 'refused' | 'rejected' | 'unsupported';
    };

export class SandboxFailure extends Error {
  override readonly name = 'SandboxFailure';
  constructor(
    readonly code:
      | 'SANDBOX_CRASHED'
      | 'SANDBOX_PROTOCOL_INVALID'
      | 'SANDBOX_REFUSED_ENVIRONMENT'
      | 'SANDBOX_STOPPED'
      | 'SANDBOX_TIMED_OUT',
    message: string,
  ) {
    super(message);
  }
}

export interface SandboxRunnerOptions {
  /** The customer whose program is checked: a room counts places by it. */
  readonly company?: string;
  readonly heapLimitMegabytes?: number;
  /** Whoever asked has gone, as when the application stops. */
  readonly signal?: AbortSignal;
  /** Test seam: replaces the process launch. */
  readonly launch?: (
    workerPath: string,
    execArgv: readonly string[],
    environment: NodeJS.ProcessEnv,
  ) => ChildProcess;
  /** Test seam for the wall clock; returns a cancel function. */
  readonly startTimer?: (
    milliseconds: number,
    onExpiry: () => void,
  ) => () => void;
  readonly wallClockLimitMilliseconds?: number;
}

// The production entry lives under dist/. Its workspace dependencies and the
// fork's native TypeScript loader are installed alongside the source packages.
const root = new URL(
  import.meta.url.endsWith('.ts') ? '../../../' : '../../../../',
  import.meta.url,
);
const workers = {
  compile: 'packages/customization/src/sandbox-worker.ts',
  verifyWorkflowDraft:
    'packages/postgres-provider/src/workflow-draft-worker.ts',
  // SANDBOXED-LOGIC-1: compile a logic block and run its examples.
  verifyLogicBlock:
    'packages/postgres-provider/src/logic-block-draft-worker.ts',
} as const;

export async function compileInSandbox(
  request: SandboxRequest,
  options: SandboxRunnerOptions = {},
): Promise<SandboxResponse> {
  return runSandboxRequest(
    'compile',
    request,
    options,
    SANDBOX_DEFAULT_LIMITS,
    (value) => value as SandboxResponse,
  );
}

export const workOutInSandbox = (
  request: LiveChangeRequest,
  options: SandboxRunnerOptions = {},
): Promise<LiveChangeWorked> =>
  runSandboxRequest(
    'compile',
    request,
    options,
    SANDBOX_DEFAULT_LIMITS,
    (value) => value as LiveChangeWorked,
  );

/** A fresh fork and the same closed environment for every protocol request. */
export function runSandboxRequest<T>(
  kind: keyof typeof workers,
  request: unknown,
  options: SandboxRunnerOptions,
  limits: {
    readonly heapLimitMegabytes: number;
    readonly wallClockLimitMilliseconds: number;
  },
  parse: (response: unknown) => T,
): Promise<T> {
  const heap = Math.min(
    options.heapLimitMegabytes ?? Infinity,
    limits.heapLimitMegabytes,
  );
  const wallClock = Math.min(
    options.wallClockLimitMilliseconds ?? Infinity,
    limits.wallClockLimitMilliseconds,
  );
  const path = fileURLToPath(new URL(workers[kind], root));
  const execArgv = [
    `--max-old-space-size=${heap}`,
    '--permission',
    ...(kind === 'compile' ? [] : ['--allow-worker']),
    ...['packages', 'node_modules', 'package.json'].map(
      (name) => `--allow-fs-read=${fileURLToPath(new URL(name, root))}`,
    ),
    '--experimental-transform-types',
    '--import',
    new URL('packages/customization/src/sandbox-loader.mjs', root).href,
  ];
  const environment = { NORTH_STAR_SANDBOX_WALL_CLOCK_MS: String(wallClock) };
  const attempt = (first: boolean) =>
    new Promise<T | typeof NOT_STARTED>((resolve, reject) => {
      const child = (options.launch ?? defaultLaunch)(
        path,
        execArgv,
        environment,
      );
      let settled = false;
      let cancelStart = () => {};
      const settle = (action: () => void) => {
        if (settled) return;
        settled = true;
        cancel();
        cancelStart();
        options.signal?.removeEventListener('abort', stop);
        action();
      };
      const stop = () => {
        child.kill('SIGKILL');
        settle(() => {
          reject(
            new SandboxFailure(
              'SANDBOX_STOPPED',
              `the isolated ${kind} was stopped`,
            ),
          );
        });
      };
      const cancel = (options.startTimer ?? defaultTimer)(wallClock, () => {
        child.kill('SIGKILL');
        settle(() => {
          reject(
            new SandboxFailure(
              'SANDBOX_TIMED_OUT',
              kind === 'verifyWorkflowDraft'
                ? 'The workflow draft took too long to verify.'
                : kind === 'verifyLogicBlock'
                  ? 'The calculation took too long to check.'
                  : `the isolated compile did not finish within ${String(wallClock)} ms`,
            ),
          );
        });
      });
      // Rarely a process never comes up. It has done nothing then: it is stopped
      // and started once more after a third of its limit; the second has all of it.
      if (first)
        cancelStart = (options.startTimer ?? defaultTimer)(
          Math.floor(wallClock / 3),
          () => {
            settle(() => {
              child.kill('SIGKILL');
              resolve(NOT_STARTED);
            });
          },
        );
      child.on('message', (message: unknown) => {
        if (isStarted(message)) {
          cancelStart();
          return;
        }
        settle(() => {
          child.kill('SIGKILL');
          if (
            typeof message !== 'object' ||
            message === null ||
            (message as { protocol?: unknown }).protocol !==
              SANDBOX_PROTOCOL_VERSION
          ) {
            reject(
              new SandboxFailure(
                'SANDBOX_PROTOCOL_INVALID',
                'the sandbox answered outside its protocol',
              ),
            );
            return;
          }
          const answer = message as {
            environmentRefusal?: string;
            response?: unknown;
          };
          if (answer.environmentRefusal) {
            reject(
              new SandboxFailure(
                'SANDBOX_REFUSED_ENVIRONMENT',
                answer.environmentRefusal,
              ),
            );
            return;
          }
          if (!answer.response) {
            reject(
              new SandboxFailure(
                'SANDBOX_PROTOCOL_INVALID',
                'the sandbox sent no response',
              ),
            );
            return;
          }
          try {
            resolve(parse(answer.response));
          } catch (error) {
            reject(error);
          }
        });
      });
      child.once('exit', (code, signal) => {
        settle(() => {
          reject(
            new SandboxFailure(
              'SANDBOX_CRASHED',
              `the isolated ${kind} exited before answering (${String(code ?? signal)})`,
            ),
          );
        });
      });
      child.once('error', (error) => {
        settle(() => {
          reject(new SandboxFailure('SANDBOX_CRASHED', error.message));
        });
      });
      options.signal?.addEventListener('abort', stop);
      if (options.signal?.aborted) stop();
      else child.send({ protocol: SANDBOX_PROTOCOL_VERSION, kind, request });
    });
  return attempt(true).then((answer) =>
    answer === NOT_STARTED ? (attempt(false) as Promise<T>) : answer,
  );
}

const NOT_STARTED = Symbol('the process never came up');

const isStarted = (message: unknown): boolean =>
  typeof message === 'object' &&
  message !== null &&
  (message as { protocol?: unknown }).protocol === SANDBOX_PROTOCOL_VERSION &&
  (message as { started?: unknown }).started === true;

/** What each worker says once it listens. */
export function sayStarted(): void {
  process.send?.({ protocol: SANDBOX_PROTOCOL_VERSION, started: true });
}

function defaultLaunch(
  path: string,
  execArgv: readonly string[],
  environment: NodeJS.ProcessEnv,
): ChildProcess {
  return fork(path, [], {
    env: environment,
    execArgv: [...execArgv],
    serialization: 'advanced',
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  });
}

function defaultTimer(milliseconds: number, onExpiry: () => void) {
  const handle = setTimeout(onExpiry, milliseconds);
  return () => {
    clearTimeout(handle);
  };
}
