import {
  canonicalize,
  logicBlockExamplePassed,
  type LogicBlockDefinition,
  type Picture,
} from '@north-star/canonical-model';

import { exampleRingProblem } from './code-ring-held.js';
import {
  compileLogicBlock,
  LogicBlockCompileRefusal,
} from './logic-block-compile.js';
import {
  evaluateCompiledLogicBlock,
  refusedLogicBlock as refused,
  deepFreezeLogicBlockValue as deepFreeze,
  type LogicBlockEvaluation,
  type LogicBlockOptions,
  type LogicBlockRefusalCode,
} from './logic-block-runtime.js';

export * from './logic-block-runtime.js';

/**
 * SANDBOXED-LOGIC-1: compile, admit and check a logic block. This half loads
 * the TypeScript compiler, so it runs only in the forked sandbox child (draft
 * and approval) and in tests; the serving process uses
 * `logic-block-runtime.ts` with the executable stored at drafting.
 */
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
  block: Pick<
    LogicBlockDefinition,
    'inputs' | 'outputs' | 'body' | 'looksUp' | 'draws'
  >,
  readable: Readonly<Record<string, unknown>>,
  options: LogicBlockOptions = {},
): Promise<LogicBlockEvaluation> {
  const program = compiled(block);
  if ('status' in program) return program;
  return evaluateCompiledLogicBlock(
    block,
    program.executable,
    readable,
    options,
  );
}

export interface LogicBlockExampleResult {
  readonly label: string;
  readonly passed: boolean;
  readonly expected: Readonly<Record<string, unknown>>;
  /** What the block returned, or why it returned nothing. */
  readonly actual:
    | {
        /** Of a drawing: what it links to, says and had left out. */
        readonly values: Readonly<Record<string, unknown>>;
        /** Of a drawing: the picture itself, for the author to look at. */
        readonly picture?: Picture;
      }
    | { readonly code: LogicBlockRefusalCode; readonly message: string };
}

export type LogicBlockCheck =
  | {
      readonly status: 'passed' | 'failed';
      readonly examples: readonly LogicBlockExampleResult[];
      /**
       * SANDBOXED-LOGIC-2: what the body compiled to; drafting stores it on
       * the block and approval refuses a stored one that differs.
       */
      readonly executable?: string;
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
    const evaluation = await evaluateCompiledLogicBlock(
      block,
      program.executable,
      example.input,
      options,
    );
    const problem =
      evaluation.status === 'evaluated'
        ? exampleRingProblem(block, evaluation.values)
        : null;
    examples.push(
      evaluation.status === 'evaluated'
        ? {
            label: example.label,
            passed:
              !problem &&
              logicBlockExamplePassed(block, example, evaluation.values),
            expected: example.output,
            // The picture itself: the parent judges it, and draws it.
            actual: problem ?? { values: evaluation.values },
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
    executable: program.executable,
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
