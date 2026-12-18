import { z } from 'zod';

import {
  canonicalize,
  logicBlockValuesProblem,
  type LogicBlockDefinition,
} from '@north-star/canonical-model';
import {
  runSandboxRequest,
  type SandboxRunnerOptions,
} from '../../customization/src/sandbox.js';

import { logicBlockCheckIssues, type LogicBlockCheck } from './logic-block.js';

const values = z.record(z.string(), z.json());
const ResponseSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('refused'),
    code: z.literal('LOGIC_BLOCK_COMPILE_REFUSED'),
    message: z.string().max(8192),
  }),
  z.strictObject({
    status: z.enum(['passed', 'failed']),
    examples: z
      .array(
        z.strictObject({
          label: z.string(),
          passed: z.boolean(),
          expected: values,
          actual: z.union([
            z.strictObject({ values }),
            z.strictObject({ code: z.string(), message: z.string() }),
          ]),
        }),
      )
      .max(16),
  }),
]);

/**
 * SANDBOXED-LOGIC-1: compile a logic block and run its examples in the
 * isolated child (a fresh process with a bounded heap and wall clock), then
 * recompute each verdict here from the returned values: an example passes
 * only when it returned exactly its declared output, of the declared types.
 */
export async function verifyLogicBlockInSandbox(
  block: LogicBlockDefinition,
  options: SandboxRunnerOptions = {},
): Promise<LogicBlockCheck> {
  const response = await runSandboxRequest(
    'verifyLogicBlock',
    block,
    options,
    { heapLimitMegabytes: 512, wallClockLimitMilliseconds: 60_000 },
    (raw) => {
      if (typeof raw !== 'string' || Buffer.byteLength(raw) > 1024 * 1024)
        throw new Error('Invalid logic block check response');
      return ResponseSchema.parse(JSON.parse(raw));
    },
  );
  if (response.status === 'refused') return response;
  if (response.examples.length !== block.examples.length)
    throw new Error('The logic block check skipped an example');
  const examples = block.examples.map((example, index) => {
    const result = response.examples[index]!;
    const passed =
      'values' in result.actual &&
      logicBlockValuesProblem(block.outputs, result.actual.values) === null &&
      canonicalize(result.actual.values) === canonicalize(example.output);
    return {
      label: example.label,
      passed,
      expected: example.output,
      actual:
        'values' in result.actual
          ? { values: result.actual.values }
          : {
              code: result.actual.code as never,
              message: result.actual.message,
            },
    };
  });
  return Object.freeze({
    status: examples.every(({ passed }) => passed) ? 'passed' : 'failed',
    examples,
  });
}

/**
 * Every logic block the candidate adds or changes against the live
 * definition, re-checked in the sandbox. Approval refuses unless each
 * example of each such block passes again (the issues are empty).
 */
export async function changedLogicBlockIssues(
  live: object,
  candidate: object,
  options: SandboxRunnerOptions = {},
): Promise<string[]> {
  const blocks = (definition: object) =>
    ('logicBlocks' in definition
      ? (definition.logicBlocks as readonly LogicBlockDefinition[] | undefined)
      : undefined) ?? [];
  const issues: string[] = [];
  for (const block of blocks(candidate)) {
    const previous = blocks(live).find(
      ({ logicBlockId }) => logicBlockId === block.logicBlockId,
    );
    if (previous && canonicalize(previous) === canonicalize(block)) continue;
    const check = await verifyLogicBlockInSandbox(block, options);
    issues.push(
      ...logicBlockCheckIssues(check).map(
        (issue) => `“${block.label}”: ${issue}`,
      ),
    );
  }
  return issues;
}
