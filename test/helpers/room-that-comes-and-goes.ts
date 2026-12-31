/**
 * CODE-ROOM-1: rooms for a test that asks what a CALLER does while there is
 * none: threads of the test stand in for them, and `away` takes them off. What
 * a room itself keeps out is proved in `test/integration/code-room.test.ts`.
 */
import {
  CompanyCodeNoRoom,
  type CompanyCodeRoom,
} from '../../packages/postgres-provider/src/company-code-place.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import { runLogicBlockIsolate } from '../../packages/postgres-provider/src/logic-block-runtime.js';
import { compileWorkflowBody } from '../../packages/postgres-provider/src/workflow-compile.js';
import { runWorkflowThread } from '../../packages/postgres-provider/src/workflow-isolate.js';
import { WORKFLOW_SDK_VERSION } from '../../packages/postgres-provider/src/workflow-sdk-version.js';

export function roomThatComesAndGoes() {
  const state = { away: false, asked: 0 };
  const there = () => {
    state.asked += 1;
    if (state.away) throw new CompanyCodeNoRoom();
  };
  const room: CompanyCodeRoom = {
    async run(_, program, input, limits) {
      state.asked += 1;
      return state.away
        ? { kind: 'no-room' }
        : runLogicBlockIsolate(program, input, limits);
    },
    async step(_, { executable, input, ...options }) {
      there();
      return {
        kind: 'outcome',
        outcome: JSON.stringify(
          await runWorkflowThread(executable, input, options),
        ),
      };
    },
    async compile(_, ask) {
      there();
      if (ask.what === 'logicBlock')
        return {
          kind: 'outcome',
          outcome: JSON.stringify({
            executable: compileLogicBlock(ask.block).executable,
          }),
        };
      const { executable, traced, sites } = compileWorkflowBody(ask.body, {
        version: WORKFLOW_SDK_VERSION,
        declarations: ask.declarations,
        release: {} as never,
        admitCall: () => assertNever(),
      });
      return {
        kind: 'outcome',
        outcome: JSON.stringify({ executable, traced, sites }),
      };
    },
  };
  return { room, state };
}
function assertNever(): never {
  throw new Error('A compile runs nothing');
}
