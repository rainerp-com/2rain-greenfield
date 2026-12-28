import {
  SANDBOX_PROTOCOL_VERSION,
  sayStarted,
} from '../../customization/src/sandbox.js';
import { LogicBlockDefinitionSchema } from '@north-star/canonical-model';

import { checkLogicBlock } from './logic-block.js';

// SANDBOXED-LOGIC-1: the tenant-authored TypeScript is type-checked and its
// examples run in this child, never in the serving process. The parent
// recomputes every verdict from the returned values.
process.once(
  'message',
  async (envelope: { protocol: string; kind: string; request: unknown }) => {
    let response;
    try {
      if (
        envelope.protocol !== SANDBOX_PROTOCOL_VERSION ||
        envelope.kind !== 'verifyLogicBlock'
      )
        throw new Error('Unexpected logic block request');
      const block = LogicBlockDefinitionSchema.parse(envelope.request);
      response = JSON.stringify(await checkLogicBlock(block));
      if (Buffer.byteLength(response) > 1024 * 1024)
        throw new Error('Logic block check output exceeds 1 MiB');
    } catch (error) {
      response = JSON.stringify({
        status: 'refused',
        code: 'LOGIC_BLOCK_COMPILE_REFUSED',
        message: String(error instanceof Error ? error.message : error).slice(
          0,
          8192,
        ),
      });
    }
    process.send?.({ protocol: SANDBOX_PROTOCOL_VERSION, response });
  },
);
sayStarted();
