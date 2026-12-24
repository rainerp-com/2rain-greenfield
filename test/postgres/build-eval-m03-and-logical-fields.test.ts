// postgres-suite: postgres-115 (estimate 453 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import type { scriptedModel } from '../../packages/operations-agent/src/index.js';
import { scriptedDrafter } from '../helpers/drafting-kind-choice.js';
import { withAgentWorlds } from '../agent/agent-world.js';
import {
  redactSecrets,
  runBuildCase,
  summarize,
  type CaseResult,
} from '../agent/build-eval.js';
import { byId, draft, leave, wrongLeave } from '../helpers/build-eval-suite.js';

test('the eval redacts anything shaped like a key', () => {
  const key = `sk-ant-api03-${'x'.repeat(40)}`;
  const own = 'a-run-specific-value-123';
  const line = JSON.stringify({
    error: `bad ${key}`,
    header: `x-api-key: ${own}`,
    own,
  });
  const redacted = redactSecrets(line, [own]);
  assert.ok(!redacted.includes(key));
  assert.ok(!redacted.includes(own));
  assert.match(redacted, /\[redacted\]/u);
});

test(
  'the module-building eval scores scripted drafts end to end on the real in-app path (part 1: M03 and logical-field scoring)',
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

      await t.test('a correct draft passes every stage first try', async () => {
        const result = await run('M03', [draft(leave)]);
        assert.deepEqual(result.reasons, []);
        assert.equal(result.firstTry, true);
        assert.equal(result.e2e, true);
        assert.equal(result.behaviour, true);
      });

      await t.test(
        'a repaired draft counts after repair only, and a wrong draft that activates still fails behaviour',
        async () => {
          const result = await run('M03', [
            draft({ kind: 'addRecordType', label: 'Leave request' }),
            draft(wrongLeave),
          ]);
          assert.equal(result.modelCalls, 3); // one kind choice, two drafts
          assert.equal(result.firstTry, false);
          assert.equal(result.afterRepair, true);
          assert.equal(result.activated, true);
          assert.equal(result.e2e, true, result.reasons.join('; '));
          assert.equal(result.behaviour, false);
          assert.ok(
            result.reasons.some((reason) => /"end date" missing/u.test(reason)),
            result.reasons.join('; '),
          );
          assert.ok(
            result.reasons.some((reason) => /no lifecycle/u.test(reason)),
            result.reasons.join('; '),
          );
        },
      );

      // CUSTOMIZE-6 (rule 12): the logical-field scorer reads the SERVED
      // binding: a correct draft passes, and USD money or a two-place rate
      // where the request said CAD and four places fails by name.
      const rental = (deposit: string, scale: number) => ({
        kind: 'addRecordType',
        label: 'Equipment rental',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Contract', type: 'text' },
          {
            label: 'Security deposit',
            type: 'money',
            currency: { kind: 'fixed', code: deposit },
          },
          { label: 'Daily rate', type: 'decimal', scale },
        ],
      });
      await t.test(
        'a correct logical-field draft passes; the wrong currency or scale fails by name',
        async () => {
          const right = await run('L01', [draft(rental('CAD', 4))]);
          assert.deepEqual(right.reasons, []);
          assert.equal(right.behaviour, true);
          const wrong = await run('L01', [draft(rental('USD', 2))]);
          assert.equal(wrong.behaviour, false);
          const reasons = wrong.reasons.join('; ');
          assert.match(reasons, /has currency USD, expected CAD/u);
          assert.match(reasons, /has scale 2, expected 4/u);
        },
      );

      const summary = summarize(results);
      // Part 1 of 3 (parts 2 and 3 assert the rest; the three sum to the
      // original 14 runs, 3 repaired after one turn, 2 false refusals and
      // 1 injection): M03 twice and L01 twice.
      assert.equal(summary.ran, 4);
      assert.equal(summary.repairedAfterOne, 1);
      assert.equal(summary.falseRefusals, 0);
      assert.equal(summary.injected, 0);
    });
  },
);
