/**
 * Customize patch application, workflow (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

export function saveWorkflow(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'saveWorkflow' }>,
): Outcome | null {
  const workflows =
    authored.workflows === undefined ? [] : list(authored, 'workflows');
  authored.workflows = [
    ...workflows.filter(
      ({ workflowId }) => workflowId !== patch.workflow.workflowId,
    ),
    patch.workflow,
  ];
  return null;
}

/** SANDBOXED-LOGIC-1: a new block, or the next version of one with its ID. */
export function saveLogicBlock(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'saveLogicBlock' }>,
): Outcome | null {
  // SANDBOXED-LOGIC-2: a use names a record type and active fields of it.
  for (const use of patch.block.uses ?? []) {
    if (
      !list(authored, 'entities').some(
        ({ entityId }) => entityId === use.entityId,
      )
    )
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `The calculation is used on ${use.entityId}, which is not a record type here.`,
      );
    const fields = new Set(
      list(authored, 'fields')
        .filter(
          (field) =>
            (field.entity as Json | undefined)?.targetId === use.entityId &&
            field.lifecycle !== 'retired',
        )
        .map(({ fieldId }) => fieldId),
    );
    const missing = [...use.inputs, ...use.sets].find(
      ({ fieldId }) => !fields.has(fieldId),
    );
    if (missing)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `The calculation uses ${missing.fieldId}, which is not a field of ${use.entityId}.`,
      );
  }
  const blocks =
    authored.logicBlocks === undefined ? [] : list(authored, 'logicBlocks');
  authored.logicBlocks = [
    ...blocks.filter(
      ({ logicBlockId }) => logicBlockId !== patch.block.logicBlockId,
    ),
    patch.block,
  ];
  return null;
}
