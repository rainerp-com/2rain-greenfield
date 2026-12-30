/**
 * BEHAVE-1: what a company made itself, in the words of `act-behavior.ts`: the
 * boxes of its record type and its own code on them. Reading only; nothing about
 * how a calculation runs changes here.
 */
import type { Behavior } from './act-behavior.js';
import type { LogicBlockDefinition } from './logic-block.js';
import type { LogicBlockUseField } from './logic-block-use.js';

export function ownBehaviors(
  entityId: string,
  fields: readonly LogicBlockUseField[],
  blocks: readonly Pick<LogicBlockDefinition, 'label' | 'inputs' | 'uses'>[],
): { readonly own: Behavior[]; readonly values: Record<string, string> } {
  const mine = fields.filter(
    (f) => f.entity.targetId === entityId && f.lifecycle !== 'retired',
  );
  const uses = blocks.flatMap((block) =>
    (block.uses ?? [])
      .filter((use) => use.entityId === entityId)
      .map((use) => ({ block, use })),
  );
  // What a calculation always writes is written by the platform: no box.
  const written = new Set(
    uses.flatMap(({ use }) =>
      use.sets.filter((s) => s.when === 'always').map((s) => s.fieldId),
    ),
  );
  const form: Behavior = {
    id: 'record',
    label: 'The record type',
    needs: mine
      .filter((f) => f.presence === 'required')
      .map((f) => ({ value: f.fieldId, refusal: 'record.required' })),
    shows: mine
      .filter((f) => !written.has(f.fieldId))
      .map((f) =>
        f.presence === 'required'
          ? { value: f.fieldId, must: true }
          : {
              value: f.fieldId,
              must: false,
              empty: 'it is kept as not filled in',
            },
      ),
  };
  return {
    values: Object.fromEntries(
      mine.map((f) => [f.fieldId, f.label ? `“${f.label}”` : f.fieldId]),
    ),
    own: [
      form,
      ...uses.map(({ block, use }, index): Behavior => ({
        id: `code${String(index)}`,
        label: block.label,
        needs: use.inputs
          .filter((i) => {
            const port = block.inputs.find((p) => p.key === i.port);
            return port && port.type !== 'rows' && !port.optional && !i.link;
          })
          .map((i) => ({ value: i.fieldId, refusal: 'logicBlock.inputEmpty' })),
        fills: use.sets.map((s) => ({
          value: s.fieldId,
          with: `code${String(index)}`,
          ...(s.when === 'whenEmpty' && { whenEmpty: true as const }),
        })),
      })),
    ],
  };
}
