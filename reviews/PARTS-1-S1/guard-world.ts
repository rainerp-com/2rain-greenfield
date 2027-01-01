/** A kite stand that may only be sold when it was inspected. Invented. */
import assert from 'node:assert/strict';
import { applyChain, baseAuthored, shows } from '../../test/helpers/change-history-fixture.js';
import { box, kiteDesign, kitePart, N, STAND } from '../../test/helpers/parts-away-world.js';
type Row = Record<string, unknown>;
export const SELL = `${N}operation.custom_kite_stand_action_sell`;
export const GUARD_WORDS = 'A stand is sold only after it was inspected.';
export const INSPECTED_PART = kitePart('Inspections', { boxes: () => [{ fieldId: box('inspected') }] });
const v6 = { schemaVersion: 'v6' };
export const guardedDesign = (): Row => {
  const design = kiteDesign([
    shows(STAND),
    { kind: 'addField', entity: STAND, field: { label: 'Inspected', type: 'yesNo' } },
    {
      kind: 'declareLifecycle', entity: STAND, initial: 'Ready',
      states: [{ label: 'Ready' }, { label: 'Sold' }],
      transitions: [{ from: 'Ready', to: 'Sold', label: 'Sell' }],
    },
  ]);
  const applied = applyChain([{
    kind: 'addValidation',
    rule: {
      kind: 'validationRule', ...v6, ruleId: `${N}rule.custom_kite_sell_guard`, targetId: STAND,
      boundOperationIds: [SELL],
      trigger: { kind: 'afterDefaultsOrChangedFields', ...v6 },
      absence: { kind: 'validationThreeValued', ...v6 },
      effect: 'refuse', existingRecords: 'grandfather', message: GUARD_WORDS,
      fieldAnchors: [box('inspected')],
      predicate: {
        kind: 'comparison', ...v6, operator: 'equal',
        left: { kind: 'field', ...v6, fieldId: box('inspected'), select: 'value' },
        right: { kind: 'literal', ...v6, scalar: { kind: 'boolean', value: true } },
      },
    },
  }], design);
  assert.ok(applied.status === 'applied', JSON.stringify(applied).slice(0, 900));
  return { ...(applied.authored as Row), package: baseAuthored().package };
};
