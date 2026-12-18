/**
 * Customize patch application, workflow (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list } from './shared.js';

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
