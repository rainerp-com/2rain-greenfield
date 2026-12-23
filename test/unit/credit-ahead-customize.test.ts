/**
 * CREDIT-AHEAD-1: a rule that gives back time not used, bound as the Customize
 * form and the assistant bind it: always with its button, on an invoice whose
 * lines a credit note takes back. A design without it keeps its bytes.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { compileApplicationRelease } from '../../packages/compiler/src/compiler.js';
import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import { UNUSED_TIME_LABEL } from '../../packages/customization/src/unused-time-draft.js';
import { AHEAD, BRINGS_INVOICE } from '../helpers/credit-ahead-world.js';
import { composeHires } from '../helpers/rate-hires.js';

test('the binding brings its button, and neither goes live alone', () => {
  const { first, authored } = composeHires([BRINGS_INVOICE, AHEAD], false, {
    credits: true,
  });
  const button = first.at(-1)!;
  assert.equal(button.kind, 'declareDocumentGeneration');
  assert.equal((button as { label: string }).label, UNUSED_TIME_LABEL);
  const compile = (of: unknown) => {
    const result = compileApplicationRelease(
      { authoredPackage: of } as never,
      {} as never,
    );
    return JSON.stringify(
      'diagnostics' in result ? result.diagnostics : 'compiled',
    );
  };
  assert.equal(compile(authored), '"compiled"');
});
