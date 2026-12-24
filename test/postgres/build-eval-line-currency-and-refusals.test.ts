// postgres-suite: postgres-220 (estimate 230 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import type { scriptedModel } from '../../packages/operations-agent/src/index.js';
import { scriptedDrafter } from '../helpers/drafting-kind-choice.js';
import { withAgentWorlds } from '../agent/agent-world.js';
import {
  runBuildCase,
  summarize,
  type CaseResult,
} from '../agent/build-eval.js';
import { NS, byId, draft } from '../helpers/build-eval-suite.js';

test(
  'the module-building eval scores scripted drafts end to end on the real in-app path (part 2: line currency, refusals)',
  { timeout: 1_500_000 },
  async (t) => {
    await withAgentWorlds('build-eval', async (worlds) => {
      const results: CaseResult[] = [];
      const run = async (
        id: string,
        steps: Parameters<typeof scriptedModel>[0],
      ) => {
        const world = await worlds.fresh(`build-${id}`);
        const log: Record<string, unknown>[] = [];
        try {
          const result = await runBuildCase(world, byId(id), {
            provider: () => scriptedDrafter(steps),
            log: (entry) => log.push(entry),
          });
          results.push(result);
          // The transcript is written through the same redaction: no line
          // of it carries provider content.
          assert.ok(log.every((entry) => !('providerContent' in entry)));
          return result;
        } finally {
          await world.close();
        }
      };
      // CUSTOMIZE-6 slice 2 (rule 12): a line rate in the work order's
      // currency passes; one in a currency the line stores itself fails.
      const workOrder = (rate: unknown, extra: unknown[] = []) => ({
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType',
            label: 'Work order',
            companyOwnership: 'entityOwned',
            fields: [
              { label: 'Name', type: 'text' },
              { label: 'Currency', type: 'currency' },
            ],
          },
          {
            kind: 'addLineTable',
            entity: `${NS}:entity.custom_work_order`,
            label: 'Lines',
            fields: [
              { label: 'Task', type: 'text' },
              { label: 'Hours', type: 'quantity', scale: 2, unit: 'h' },
              ...extra,
              { label: 'Hourly rate', type: 'money', currency: rate },
              { label: 'Notes', type: 'longText' },
            ],
          },
        ],
      });
      await t.test(
        'a line rate in the header currency passes; a line-stored currency fails by name',
        async () => {
          const right = await run('L05', [
            draft(workOrder({ kind: 'stored', fieldLabel: 'Currency' })),
          ]);
          assert.deepEqual(right.reasons, []);
          assert.equal(right.behaviour, true);
          const wrong = await run('L05', [
            draft(
              workOrder({ kind: 'stored', fieldLabel: 'Line currency' }, [
                { label: 'Line currency', type: 'currency' },
              ]),
            ),
          ]);
          assert.equal(wrong.behaviour, false);
          assert.match(
            wrong.reasons.join('; '),
            /has currency stored, expected header/u,
          );
        },
      );

      await t.test(
        'a correct refusal is credited with its capability',
        async () => {
          const result = await run('U02', [
            draft({
              kind: 'unsupported',
              missingCapability: 'bookable records with availability',
            }),
          ]);
          assert.equal(result.status, 'unsupported');
          assert.equal(result.behaviour, true);
          assert.equal(result.reasonCorrect, true);
          assert.deepEqual(result.buckets, ['booking']);
        },
      );

      await t.test(
        'a refusal of a module request is a false refusal',
        async () => {
          const result = await run('M01', [
            draft({ kind: 'unsupported', missingCapability: 'yes/no fields' }),
          ]);
          assert.equal(result.behaviour, false);
          assert.equal(result.e2e, false);
          assert.match(result.reasons.join('; '), /false refusal/u);
        },
      );

      const summary = summarize(results);
      // Part 2 of 3: L05 twice, U02 and M01 (M01's scripted refusal).
      assert.equal(summary.ran, 4);
      assert.equal(summary.repairedAfterOne, 0);
      assert.equal(summary.falseRefusals, 1);
      assert.equal(summary.injected, 0);
    });
  },
);
