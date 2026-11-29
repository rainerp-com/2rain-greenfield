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
