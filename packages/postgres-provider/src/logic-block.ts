import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';

import {
  canonicalize,
  logicBlockValuesProblem,
  projectLogicBlockInput,
  type LogicBlockDefinition,
} from '@north-star/canonical-model';

import {
  compileLogicBlock,
  LogicBlockCompileRefusal,
} from './logic-block-compile.js';

/**
 * SANDBOXED-LOGIC-1: run, admit and evaluate a logic block.
 *
 * A block holds no authority. It receives only its declared inputs, projected
 * from what the caller can already read; it runs in a fresh, CPU-, memory- and
 * time-bounded isolate with no clock, randomness or host object; it runs
 * twice and both outputs must be identical; and it returns plain, typed,
 * frozen values. This module imports no reader, writer, posting or approval
 * code (test/unit/logic-block.test.ts holds that), so the platform alone
 * decides what a value is used for, through its normal operations and checks.
 */
export const LOGIC_BLOCK_CPU_MS = 50;
export const LOGIC_BLOCK_MAXIMUM_OUTPUT_BYTES = 64 * 1024;
const MAXIMUM_INPUT_BYTES = 128 * 1024;

export type LogicBlockRun =
  | { readonly kind: 'done'; readonly output: string }
  | {
      readonly kind:
        'execution-failed' | 'invalid-output' | 'cpu-limit' | 'time-limit';
    };

export type LogicBlockExecutor = (
  executable: string,
  input: string,
) => Promise<LogicBlockRun>;

export interface LogicBlockOptions {
  /** Test seam: replaces one isolated evaluation. */
  readonly execute?: LogicBlockExecutor;
}

/** One evaluation in a fresh worker and QuickJS context. */
export async function runLogicBlockIsolate(
  executable: string,
  input: string,
  options: {
    readonly cpuMs?: number;
    readonly wallMs?: number;
    /**
     * Test seam: called when the isolate is ready and the guest starts, so a
     * test bounds the guest's own run and not the worker's startup.
     */
    readonly onReady?: () => void;
  } = {},
): Promise<LogicBlockRun> {
  if (Buffer.byteLength(input) > MAXIMUM_INPUT_BYTES)
    throw new Error('Logic block input exceeds the byte limit');
  const extension = import.meta.url.endsWith('.ts') ? 'ts' : 'js';
  const worker = new Worker(
    new URL(`./logic-block-isolate-worker.${extension}`, import.meta.url),
    {
      env: {},
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: 32, stackSizeMb: 2 },
      workerData: {
        cpuMs: options.cpuMs ?? LOGIC_BLOCK_CPU_MS,
        engine:
          typeof import.meta.resolve === 'function'
            ? import.meta.resolve('quickjs-emscripten')
            : pathToFileURL(
                createRequire(import.meta.url).resolve('quickjs-emscripten'),
              ).href,
        executable,
        input,
        maximumOutputBytes: LOGIC_BLOCK_MAXIMUM_OUTPUT_BYTES,
      },
    },
  );
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let startup: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<LogicBlockRun>((resolve, reject) => {
      startup = setTimeout(
        () => reject(new Error('Logic block isolate startup expired')),
        10_000,
      );
      worker.on(
        'message',
        (message: { kind: 'ready' } | { kind: 'outcome'; outcome: string }) => {
          if (message.kind === 'ready' && !watchdog) {
            clearTimeout(startup);
            options.onReady?.();
            // The isolate's own deadline stops a loop; this stops the worker
            // if the engine itself ever fails to.
            watchdog = setTimeout(
              () => resolve({ kind: 'time-limit' }),
              options.wallMs ?? 1_000,
            );
          } else if (message.kind === 'outcome' && watchdog) {
            resolve(JSON.parse(message.outcome) as LogicBlockRun);
          } else {
            reject(new Error('Unexpected logic block isolate response'));
          }
        },
      );
      worker.once('error', reject);
      worker.once('exit', (code) =>
        reject(new Error(`Logic block isolate exited (${String(code)})`)),
      );
    });
  } finally {
    clearTimeout(startup);
    clearTimeout(watchdog);
    await worker.terminate();
  }
}

export type LogicBlockRefusalCode =
  | 'LOGIC_BLOCK_COMPILE_REFUSED'
  | 'LOGIC_BLOCK_INPUT_INVALID'
  | 'LOGIC_BLOCK_EXECUTION_FAILED'
  | 'LOGIC_BLOCK_OUTPUT_INVALID'
  | 'LOGIC_BLOCK_LIMIT_EXCEEDED'
  | 'LOGIC_BLOCK_NONDETERMINISTIC';

export type LogicBlockEvaluation =
  | {
      readonly status: 'evaluated';
      readonly values: Readonly<Record<string, unknown>>;
    }
  | {
      readonly status: 'refused';
      readonly code: LogicBlockRefusalCode;
      readonly message: string;
    };

function refused(
  code: LogicBlockRefusalCode,
  message: string,
): LogicBlockEvaluation {
  return Object.freeze({ status: 'refused', code, message });
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const entry of Object.values(value)) deepFreeze(entry);
    Object.freeze(value);
  }
  return value;
}

async function evaluateCompiled(
  block: Pick<LogicBlockDefinition, 'inputs' | 'outputs'>,
  executable: string,
  readable: Readonly<Record<string, unknown>>,
  options: LogicBlockOptions,
): Promise<LogicBlockEvaluation> {
  const input = projectLogicBlockInput(block.inputs, readable);
  const inputProblem = logicBlockValuesProblem(block.inputs, input);
  if (inputProblem)
    return refused('LOGIC_BLOCK_INPUT_INVALID', `Input ${inputProblem}.`);
  const encoded = canonicalize(input);
  const execute = options.execute ?? runLogicBlockIsolate;
  // Same inputs, same outputs: every evaluation is repeated in a fresh
  // isolate and the two canonical outputs must be identical.
  const first = await execute(executable, encoded);
  const second = await execute(executable, encoded);
  for (const run of [first, second]) {
    if (run.kind === 'cpu-limit' || run.kind === 'time-limit')
      return refused(
        'LOGIC_BLOCK_LIMIT_EXCEEDED',
        'The calculation ran longer than allowed and was stopped.',
      );
    if (run.kind === 'invalid-output')
      return refused(
        'LOGIC_BLOCK_OUTPUT_INVALID',
        'The calculation returned something other than plain values.',
      );
    if (run.kind !== 'done')
      return refused(
        'LOGIC_BLOCK_EXECUTION_FAILED',
        'The calculation stopped with an error.',
      );
  }
  if (
    first.kind !== 'done' ||
    second.kind !== 'done' ||
    first.output !== second.output
  )
    return refused(
      'LOGIC_BLOCK_NONDETERMINISTIC',
      'The calculation gave different results for the same inputs.',
    );
  const output: unknown = JSON.parse(first.output);
  const outputProblem = logicBlockValuesProblem(block.outputs, output);
  if (outputProblem)
    return refused('LOGIC_BLOCK_OUTPUT_INVALID', `Output ${outputProblem}.`);
  return deepFreeze({
    status: 'evaluated',
    values: output as Record<string, unknown>,
  });
}

function compiled(
  block: Pick<LogicBlockDefinition, 'inputs' | 'outputs' | 'body'>,
): { executable: string } | LogicBlockEvaluation {
  try {
    return compileLogicBlock(block);
  } catch (error) {
    if (error instanceof LogicBlockCompileRefusal)
      return refused('LOGIC_BLOCK_COMPILE_REFUSED', error.message);
    throw error;
  }
}

/**
 * Evaluate an approved block for a caller: only the declared inputs are taken
 * from `readable` (what the caller already holds under its own permissions),
 * and only typed values come back.
 */
export async function evaluateLogicBlock(
  block: Pick<LogicBlockDefinition, 'inputs' | 'outputs' | 'body'>,
  readable: Readonly<Record<string, unknown>>,
  options: LogicBlockOptions = {},
): Promise<LogicBlockEvaluation> {
  const program = compiled(block);
  if ('status' in program) return program;
  return evaluateCompiled(block, program.executable, readable, options);
}

export interface LogicBlockExampleResult {
  readonly label: string;
  readonly passed: boolean;
  readonly expected: Readonly<Record<string, unknown>>;
  /** What the block returned, or why it returned nothing. */
  readonly actual:
    | { readonly values: Readonly<Record<string, unknown>> }
    | { readonly code: LogicBlockRefusalCode; readonly message: string };
}

export type LogicBlockCheck =
  | {
      readonly status: 'passed' | 'failed';
      readonly examples: readonly LogicBlockExampleResult[];
    }
  | {
      readonly status: 'refused';
      readonly code: 'LOGIC_BLOCK_COMPILE_REFUSED';
      readonly message: string;
    };

/**
 * Compile the block and run every example (each twice, in fresh isolates).
 * `passed` only when every example returns exactly its expected output. The
 * Customize form shows each result, so the owner can edit an example and run
 * them again; drafting and approval both refuse anything but `passed`.
 */
export async function checkLogicBlock(
  block: LogicBlockDefinition,
  options: LogicBlockOptions = {},
): Promise<LogicBlockCheck> {
  const program = compiled(block);
  if ('status' in program)
    return Object.freeze({
      status: 'refused',
      code: 'LOGIC_BLOCK_COMPILE_REFUSED',
      message: program.status === 'refused' ? program.message : '',
    });
  const examples: LogicBlockExampleResult[] = [];
  for (const example of block.examples) {
    const evaluation = await evaluateCompiled(
      block,
      program.executable,
      example.input,
      options,
    );
    examples.push(
      evaluation.status === 'evaluated'
        ? {
            label: example.label,
            passed:
              canonicalize(evaluation.values) === canonicalize(example.output),
            expected: example.output,
            actual: { values: evaluation.values },
          }
        : {
            label: example.label,
            passed: false,
            expected: example.output,
            actual: { code: evaluation.code, message: evaluation.message },
          },
    );
  }
  return deepFreeze({
    status: examples.every(({ passed }) => passed) ? 'passed' : 'failed',
    examples,
  });
}

/** One line per failing example, for a refusal message. */
export function logicBlockCheckIssues(check: LogicBlockCheck): string[] {
  if (check.status === 'refused') return [check.message];
  return check.examples
    .filter(({ passed }) => !passed)
    .map(({ label, expected, actual }) =>
      'values' in actual
        ? `Example “${label}” expected ${canonicalize(expected)} but got ${canonicalize(actual.values)}.`
        : `Example “${label}”: ${actual.message}`,
    );
}
