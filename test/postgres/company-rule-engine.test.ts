// postgres-suite: postgres-346 (estimate 60 s)
/**
 * COMPANY-RULES-1 slice 1 on PostgreSQL: a release whose company rule answers
 * otherwise than its own examples is refused by the rule's name, whoever
 * installs or updates it. An update of the platform goes through the same
 * admission, so a changed engine stops it before it goes live.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import {
  cleaningRuleBlock,
  hireAuthored,
  hireRelease,
} from '../helpers/company-rule-fixture.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

test(
  'a release whose rule answers otherwise than its examples is refused by the rule’s name',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'company-rule-engine',
      async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const block = cleaningRuleBlock();
        const { executable } = compileLogicBlock(block as never);
        const changed = executable.replace('2500', '2400');
        assert.notEqual(changed, executable);
        await assert.rejects(
          async () => {
            const runtime = await startRuntime(databaseUrl, 'rule-c', {
              compiledApplication: hireRelease(
                hireAuthored([
                  {
                    kind: 'saveLogicBlock',
                    block: { ...block, compiled: { executable: changed } },
                  },
                ]),
              ) as never,
            });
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
              /“Cleaning rule”, example “249 hours”/u,
            );
            return true;
          },
          'a release whose rule fails its own example was admitted',
        );
      },
    );
  },
);
