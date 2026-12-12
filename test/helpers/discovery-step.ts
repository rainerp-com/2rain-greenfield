import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';

/** A new registry entry alone does not prove the drafter can build this variant. */
export function checkDiscoveryStep(
  t: Pick<TestContext, 'diagnostic'>,
  step: {
    id: string;
    text: string;
    refusalCode?: string;
    drafter: boolean;
    registered?: boolean;
  },
  text: string,
  kind: string,
  registered: boolean,
) {
  if (step.refusalCode) {
    const prefix = step.refusalCode + ': ';
    assert.ok(
      text.startsWith(prefix) && text.slice(prefix.length).trim(),
      step.id +
        ': expected ' +
        step.refusalCode +
        ' with an explanation, got ' +
        text,
    );
    t.diagnostic(step.id + ': ' + text);
  } else {
    assert.equal(text, step.text, step.id + ': refusal text changed');
  }
  if (step.registered ?? step.drafter) {
    assert.ok(registered, step.id + ': lost drafter coverage of ' + kind);
  } else if (registered) {
    t.diagnostic(
      step.id +
        ': newly registered kind ' +
        kind +
        ', verify this variant separately',
    );
  }
}
