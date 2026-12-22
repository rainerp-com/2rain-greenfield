import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';

/**
 * Drafter coverage for one discovery walkthrough step. A step that needs its
 * kind must still find it in the drafter registry. A kind that is registered
 * although the step does not need it is only reported: a registry entry alone
 * does not show that the drafter can build this step's variant. The caller
 * keeps asserting the step's outcome and message.
 */
export function checkDiscoveryStep(
  t: Pick<TestContext, 'diagnostic'>,
  step: { id: string; drafter: boolean; registered?: boolean },
  kind: string,
  registered: boolean,
) {
  if (step.registered ?? step.drafter) {
    assert.ok(registered, `${step.id}: lost drafter coverage of ${kind}`);
  } else if (registered) {
    t.diagnostic(
      `${step.id}: newly registered kind ${kind}, verify this variant separately`,
    );
  }
}
