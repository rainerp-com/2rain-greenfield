import { canonicalize, logicBlockExamplePassed, } from '@north-star/canonical-model';
import { compileLogicBlock, LogicBlockCompileRefusal, } from './logic-block-compile.js';
import { evaluateCompiledLogicBlock, refusedLogicBlock as refused, deepFreezeLogicBlockValue as deepFreeze, } from './logic-block-runtime.js';
export * from './logic-block-runtime.js';
/**
 * SANDBOXED-LOGIC-1: compile, admit and check a logic block. This half loads
 * the TypeScript compiler, so it runs only in the forked sandbox child (draft
 * and approval) and in tests; the serving process uses
 * `logic-block-runtime.ts` with the executable stored at drafting.
 */
function compiled(block) {
    try {
        return compileLogicBlock(block);
    }
    catch (error) {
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
export async function evaluateLogicBlock(block, readable, options = {}) {
    const program = compiled(block);
    if ('status' in program)
        return program;
    return evaluateCompiledLogicBlock(block, program.executable, readable, options);
}
/**
 * Compile the block and run every example (each twice, in fresh isolates).
 * `passed` only when every example returns exactly its expected output. The
 * Customize form shows each result, so the owner can edit an example and run
 * them again; drafting and approval both refuse anything but `passed`.
 */
export async function checkLogicBlock(block, options = {}) {
    const program = compiled(block);
    if ('status' in program)
        return Object.freeze({
            status: 'refused',
            code: 'LOGIC_BLOCK_COMPILE_REFUSED',
            message: program.status === 'refused' ? program.message : '',
        });
    const examples = [];
    for (const example of block.examples) {
        const evaluation = await evaluateCompiledLogicBlock(block, program.executable, example.input, options);
        examples.push(evaluation.status === 'evaluated'
            ? {
                label: example.label,
                passed: logicBlockExamplePassed(block, example, evaluation.values),
                expected: example.output,
                // The picture itself: the parent judges it, and draws it.
                actual: { values: evaluation.values },
            }
            : {
                label: example.label,
                passed: false,
                expected: example.output,
                actual: { code: evaluation.code, message: evaluation.message },
            });
    }
    return deepFreeze({
        status: examples.every(({ passed }) => passed) ? 'passed' : 'failed',
        examples,
        executable: program.executable,
    });
}
/** One line per failing example, for a refusal message. */
export function logicBlockCheckIssues(check) {
    if (check.status === 'refused')
        return [check.message];
    return check.examples
        .filter(({ passed }) => !passed)
        .map(({ label, expected, actual }) => 'values' in actual
        ? `Example “${label}” expected ${canonicalize(expected)} but got ${canonicalize(actual.values)}.`
        : `Example “${label}”: ${actual.message}`);
}
