// postgres-suite: postgres-142 (estimate 100 s)
/**
 * SANDBOXED-LOGIC-2, owner ruling 3, on PostgreSQL: release verification
 * runs every logic block of a release against its own examples through the
 * stored program the serving process would run. A release carrying a block
 * whose stored program fails one of its examples is never admitted, so it
 * cannot go live by any route (here: a compiled install, which no Customize
 * approval re-checks). The assertion names the check whose removal reds it
 * (test/evidence/SANDBOXED-LOGIC-2.expected-red.json).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { LogicBlockDefinitionSchema } from '../../packages/canonical-model/src/index.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  rentalApplication,
  rentalContractAuthored,
} from '../helpers/line-totals-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const BLOCK = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'doubled',
  label: 'Doubled',
  description: 'Twice the number it is given.',
  inputs: [{ key: 'n', label: 'Number', type: 'integer' }],
  outputs: [{ key: 'twice', label: 'Twice', type: 'integer' }],
  body: 'return { twice: input.n * 2 };',
  examples: [{ label: 'Two', input: { n: 2 }, output: { twice: 4 } }],
});
const good = { ...BLOCK, compiled: compileLogicBlock(BLOCK) };
/** Its stored program disagrees with its own example (gives 6 for 2). */
const forged = {
  ...good,
  compiled: {
    executable: good.compiled.executable.replace('input.n * 2', 'input.n * 3'),
  },
};

test(
  'a release whose calculation fails its own examples is not admitted',
  { timeout: 900_000 },
  async () => {
    assert.notEqual(forged.compiled.executable, good.compiled.executable);
    await withEphemeralPostgres(
      'logic-block-release',
      async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const authored = rentalContractAuthored();
        await assert.rejects(
          async () => {
            const runtime = await startRuntime(
              databaseUrl,
              'logic-block-release',
              {
                compiledApplication: rentalApplication({
                  ...authored,
                  logicBlocks: [forged],
                }) as never,
              },
            );
            await runtime.close();
          },
          (error: { code?: string; message?: string }) => {
            assert.equal(
              error.code,
              'RELEASE_LOGIC_BLOCK_EXAMPLE_FAILED',
              String(error.message),
            );
            assert.match(
              String(error.message),
              /“Doubled”, example “Two”: gave \{"twice":6\}, expected \{"twice":4\}/u,
            );
            return true;
          },
          'a release whose calculation fails its own example was admitted',
        );
      },
    );
  },
);
