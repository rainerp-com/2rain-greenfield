import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { Worker } from 'node:worker_threads';

import { canonicalize } from '@north-star/canonical-model';

import {
  runTenantWorkflowChild,
  startWatchdog,
  WorkflowWatchdogExpired,
} from './workflow-isolate-child.js';
import type { WorkflowStepInput } from './workflow-isolate-worker.js';

export { WorkflowWatchdogExpired };
export const MAXIMUM_WORKFLOW_SOURCE_BYTES = 1024 * 1024;
export const MAXIMUM_WORKFLOW_EFFECT_BYTES = 16 * 1024;
export const MAXIMUM_WORKFLOW_EFFECTS = 64;
export const MAXIMUM_WORKFLOW_REPLAY_BYTES = 128 * 1024;

export interface WorkflowReplayEntry {
  readonly request: string;
  readonly result: string;
}

const outcomeSchema = z.union([
  z.strictObject({
    kind: z.enum(['execution-failed', 'invalid-call', 'cpu-limit']),
  }),
  z.strictObject({
    kind: z.literal('done'),
    sites: z.array(z.int().nonnegative()).optional(),
  }),
  z.strictObject({ kind: z.literal('call'), request: z.string() }),
  z.strictObject({
    kind: z.enum(['changed-request', 'unconsumed-prefix']),
    cursor: z.int().nonnegative(),
  }),
]);
export type WorkflowIsolateOutcome = z.infer<typeof outcomeSchema>;

export interface WorkflowIsolateOptions {
  readonly host?: 'child-process' | 'local-demo-thread';
  readonly cpuMs?: number;
  readonly legacyWait?: boolean;
  readonly traceMethods?: readonly string[];
  /** The supervisor arms this timer when the worker is ready to evaluate. */
  readonly startWatchdog?: (expire: () => void) => () => void;
}

export function prepareWorkflowStep(
  executable: string,
  input: string,
  options: WorkflowIsolateOptions = {},
): WorkflowStepInput {
  if (Buffer.byteLength(input) > MAXIMUM_WORKFLOW_REPLAY_BYTES) {
    throw new Error('Workflow replay exceeds the byte limit');
  }
  if (Buffer.byteLength(executable) > MAXIMUM_WORKFLOW_SOURCE_BYTES) {
    throw new Error('Workflow executable exceeds the byte limit');
  }
  return {
    ...(options.legacyWait !== undefined && { legacyWait: options.legacyWait }),
    ...(options.traceMethods && { traceMethods: options.traceMethods }),
    cpuMs: options.cpuMs ?? 100,
    executable,
    input,
    maximumCallBytes: MAXIMUM_WORKFLOW_EFFECT_BYTES,
  };
}

export async function runWorkflowIsolate(
  tenantId: string,
  executable: string,
  input: string,
  options: WorkflowIsolateOptions = {},
): Promise<WorkflowIsolateOutcome> {
  const step = prepareWorkflowStep(executable, input, options);
  if (options.host !== 'local-demo-thread') {
    const { outcome } = await runTenantWorkflowChild(
      tenantId,
      step,
      options.startWatchdog,
    );
    return outcomeSchema.parse(JSON.parse(outcome));
  }
  const extension = import.meta.url.endsWith('.ts') ? 'ts' : 'js';
  const worker = new Worker(
    new URL(`./workflow-isolate-entry.${extension}`, import.meta.url),
    {
      env: {},
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: 32, stackSizeMb: 2 },
      workerData: {
        step,
        engine:
          typeof import.meta.resolve === 'function'
            ? import.meta.resolve('quickjs-emscripten')
            : pathToFileURL(
                createRequire(import.meta.url).resolve('quickjs-emscripten'),
              ).href,
      },
    },
  );

  let cancelWatchdog: (() => void) | undefined;
  let startupTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<WorkflowIsolateOutcome>((resolve, reject) => {
      startupTimer = setTimeout(
        () => reject(new Error('Workflow isolate startup expired')),
        5_000,
      );
      worker.on(
        'message',
        (message: { kind: 'ready' } | { kind: 'outcome'; outcome: string }) => {
          try {
            if (message.kind === 'ready' && !cancelWatchdog) {
              clearTimeout(startupTimer);
              cancelWatchdog = (options.startWatchdog ?? startWatchdog)(() =>
                reject(new WorkflowWatchdogExpired()),
              );
            } else if (message.kind === 'outcome' && cancelWatchdog) {
              resolve(outcomeSchema.parse(JSON.parse(message.outcome)));
            } else {
              reject(new Error('Unexpected workflow isolate response'));
            }
          } catch (error) {
            reject(error);
          }
        },
      );
      worker.once('error', reject);
      worker.once('exit', (code) =>
        reject(
          new Error(`Workflow isolate exited without an outcome (${code})`),
        ),
      );
    });
  } finally {
    clearTimeout(startupTimer);
    cancelWatchdog?.();
    await worker.terminate();
  }
}

/** S5 calls this for a provisioned tenant before starting a pilot worker. */
export async function selfTestWorkflowIsolate(tenantId: string) {
  const { identity, outcome } = await runTenantWorkflowChild(tenantId, {
    cpuMs: 100,
    executable: 'function run() {}',
    input: '{"event":{},"prefix":[]}',
    maximumCallBytes: MAXIMUM_WORKFLOW_EFFECT_BYTES,
  });
  if (JSON.parse(outcome)?.kind !== 'done')
    throw new Error('Workflow isolate self-test failed');
  return identity;
}

export function decodeWorkflowRequest(request: string): unknown {
  if (Buffer.byteLength(request) > MAXIMUM_WORKFLOW_EFFECT_BYTES)
    throw new Error('Workflow request exceeds the byte limit');
  const value: unknown = JSON.parse(request);
  if (canonicalize(value) !== request)
    throw new Error('Workflow request is not canonical JSON');
  return value;
}
