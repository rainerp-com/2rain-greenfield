/**
 * CODE-ROOM-1 (design read, 1): a room that compiles what a company wrote and
 * runs NOTHING of it. The program it gives back is the one that is read,
 * approved, stored and run, so it must come from a place where the company's
 * own code never had a say. Its examples run in rooms of their own, and the
 * caller judges them (`company-code-check.ts`).
 */
import { say, theQuestion } from '@north-star/postgres-provider/code-room-pipe';
import type { CompanyCodeCompile } from './company-code-place.js';
say('w');
const ask = theQuestion() as CompanyCodeCompile;
say('b');
let answer: object;
try {
  // Each compiler is loaded only where it is asked for: most of the time that
  // a compile takes is reading them.
  if (ask.what === 'logicBlock') {
    const { compileLogicBlock } = await import('./logic-block-compile.js');
    answer = { executable: compileLogicBlock(ask.block).executable };
  } else {
    const [{ compileWorkflowBody }, { WORKFLOW_SDK_VERSION }] =
      await Promise.all([
        import('./workflow-compile.js'),
        import('./workflow-sdk-version.js'),
      ]);
    const { executable, traced, sites } = compileWorkflowBody(ask.body, {
      version: WORKFLOW_SDK_VERSION,
      declarations: ask.declarations,
      // Named by what is run, never by what is compiled.
      release: {} as never,
      admitCall() {
        throw new Error('A room that compiles runs nothing');
      },
    });
    answer = { executable, traced, sites };
  }
} catch (error) {
  answer = {
    refused: String(error instanceof Error ? error.message : error).slice(
      0,
      8192,
    ),
    byRule: error instanceof Error && error.name === 'LogicBlockCompileRefusal',
    removedAction:
      error instanceof Error &&
      error.constructor.name === 'RemovedWorkflowAction',
  };
}
say('o', JSON.stringify(answer));
