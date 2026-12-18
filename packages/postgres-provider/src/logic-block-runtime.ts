import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';

import {
  canonicalize,
  logicBlockValuesProblem,
  projectLogicBlockInput,
  type LogicBlockDefinition,
} from '@north-star/canonical-model';

/**
 * SANDBOXED-LOGIC-2: the serving-process half of a logic block. It runs an
 * executable the platform compiled and checked at drafting and approval
 * (`LogicBlockDefinition.compiled`); it never loads the TypeScript compiler
 * (test/architecture/logic-block-authority.test.ts holds that). A block holds
 * no authority: it receives only its declared inputs, projected from what the
 * caller can already read; it runs in a fresh, instruction-, memory- and
 * time-bounded isolate with no clock, randomness or host object; it runs
 * twice and both outputs must be identical; and it returns plain, typed,
 * frozen values. The platform alone decides what a value is used for.
 */
/**
 * Guest interrupt ticks a block may use (QuickJS calls the interrupt handler
 * once per fixed count of guest operations). The rental example uses none;
 * an endless loop spends the budget in about 25 ms of an idle host's time,
 * inside the 50 ms wall-clock deadline this replaced, and the count does not
 * change with host load.
 */
export const LOGIC_BLOCK_INSTRUCTION_BUDGET = 1024;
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
    readonly instructionBudget?: number;
    readonly wallMs?: number;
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
        instructionBudget:
          options.instructionBudget ?? LOGIC_BLOCK_INSTRUCTION_BUDGET,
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
            // The isolate's own deadline stops a loop; this stops the worker
            // if the engine itself ever fails to.
            watchdog = setTimeout(
              () => resolve({ kind: 'time-limit' }),
              options.wallMs ?? 1_000,
            );
          } else if (message.kind === 'outcome' && watchdog) {
            const run = JSON.parse(message.outcome) as LogicBlockRun;
            // SANDBOXED-LOGIC-2: the output limit counts UTF-8 bytes.
            resolve(
              run.kind === 'done' &&
                Buffer.byteLength(run.output) > LOGIC_BLOCK_MAXIMUM_OUTPUT_BYTES
                ? { kind: 'invalid-output' }
                : run,
            );
          } else {
            reject(new Error('Unexpected logic block isolate response'));
          }
        },
      );
      // SANDBOXED-LOGIC-2: an engine abort (for example deep nesting that
      // fails while the runtime is freed) is a typed failure, not a throw.
      // A clean exit can be seen before the outcome message is, so only an
      // abnormal one decides; a clean exit without an outcome meets the
      // watchdog.
      worker.once('error', () => resolve({ kind: 'execution-failed' }));
      worker.once('exit', (code) => {
        if (code !== 0) resolve({ kind: 'execution-failed' });
      });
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

export function refusedLogicBlock(
  code: LogicBlockRefusalCode,
  message: string,
): LogicBlockEvaluation {
  return Object.freeze({ status: 'refused', code, message });
}

export function deepFreezeLogicBlockValue<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const entry of Object.values(value)) deepFreezeLogicBlockValue(entry);
    Object.freeze(value);
  }
  return value;
}

export async function evaluateCompiledLogicBlock(
  block: Pick<LogicBlockDefinition, 'inputs' | 'outputs'>,
  executable: string,
  readable: Readonly<Record<string, unknown>>,
  options: LogicBlockOptions,
): Promise<LogicBlockEvaluation> {
  const input = projectLogicBlockInput(block.inputs, readable);
  const inputProblem = logicBlockValuesProblem(block.inputs, input);
  if (inputProblem)
    return refusedLogicBlock(
      'LOGIC_BLOCK_INPUT_INVALID',
      `Input ${inputProblem}.`,
    );
  const encoded = canonicalize(input);
  if (Buffer.byteLength(encoded) > MAXIMUM_INPUT_BYTES)
    return refusedLogicBlock(
      'LOGIC_BLOCK_INPUT_INVALID',
      'The input is larger than a calculation may read.',
    );
  const execute = options.execute ?? runLogicBlockIsolate;
  // Same inputs, same outputs: every evaluation is repeated in a fresh
  // isolate and the two canonical outputs must be identical.
  const first = await execute(executable, encoded);
  const second = await execute(executable, encoded);
  for (const run of [first, second]) {
    if (run.kind === 'cpu-limit' || run.kind === 'time-limit')
      return refusedLogicBlock(
        'LOGIC_BLOCK_LIMIT_EXCEEDED',
        'The calculation ran longer than allowed and was stopped.',
      );
    if (run.kind === 'invalid-output')
      return refusedLogicBlock(
        'LOGIC_BLOCK_OUTPUT_INVALID',
        'The calculation returned something other than plain values.',
      );
    if (run.kind !== 'done')
      return refusedLogicBlock(
        'LOGIC_BLOCK_EXECUTION_FAILED',
        'The calculation stopped with an error.',
      );
  }
  if (
    first.kind !== 'done' ||
    second.kind !== 'done' ||
    first.output !== second.output
  )
    return refusedLogicBlock(
      'LOGIC_BLOCK_NONDETERMINISTIC',
      'The calculation gave different results for the same inputs.',
    );
  const output: unknown = JSON.parse(first.output);
  const outputProblem = logicBlockValuesProblem(block.outputs, output);
  if (outputProblem)
    return refusedLogicBlock(
      'LOGIC_BLOCK_OUTPUT_INVALID',
      `Output ${outputProblem}.`,
    );
  return deepFreezeLogicBlockValue({
    status: 'evaluated',
    values: output as Record<string, unknown>,
  });
}

/**
 * Evaluate an approved block in the serving process: only the executable the
 * platform compiled at drafting (and re-checked at approval) runs; a block
 * without one is refused, never compiled here.
 */
export function evaluateApprovedLogicBlock(
  block: Pick<LogicBlockDefinition, 'inputs' | 'outputs' | 'compiled'>,
  readable: Readonly<Record<string, unknown>>,
  options: LogicBlockOptions = {},
): Promise<LogicBlockEvaluation> {
  if (!block.compiled)
    return Promise.resolve(
      refusedLogicBlock(
        'LOGIC_BLOCK_COMPILE_REFUSED',
        'The calculation has no approved program.',
      ),
    );
  return evaluateCompiledLogicBlock(
    block,
    block.compiled.executable,
    readable,
    options,
  );
}
