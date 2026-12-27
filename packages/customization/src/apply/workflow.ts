/**
 * Customize patch application, workflow (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { looksUp } from '../../../canonical-model/src/company-code.js';
import {
  logicBlockUseFieldProblem,
  type LogicBlockUseField,
} from '../../../canonical-model/src/logic-block-use.js';
import { drawnListOf } from '../../../canonical-model/src/drawing-design.js';
import {
  isCompanyRule,
  isDrawing,
  type LogicBlockDefinition,
} from '../../../canonical-model/src/logic-block.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { arrangeLayout } from './list-view.js';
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
  const what = isCompanyRule(patch.block)
    ? 'rule'
    : isDrawing(patch.block)
      ? 'drawing'
      : 'calculation';
  const before = (
    authored.logicBlocks as readonly LogicBlockDefinition[] | undefined
  )?.find(({ logicBlockId }) => logicBlockId === patch.block.logicBlockId);
  // The next version of a calculation is a calculation, and of a rule a rule.
  if (
    before &&
    (isCompanyRule(before) !== isCompanyRule(patch.block) ||
      isDrawing(before) !== isDrawing(patch.block))
  )
    return refusal(
      'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED',
      `“${before.label}” is a ${isCompanyRule(before) ? 'company rule' : isDrawing(before) ? 'drawing' : 'calculation'} already. Give the ${what} an ID of its own.`,
    );
  // CODE-READ-1: the contract is here before what reads; until then no query
  // is saved, so none stands in a design that nothing could run.
  if (looksUp(patch.block))
    return refusal(
      'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED',
      `“${patch.block.label}” looks records up. That is not open yet.`,
    );
  // CODE-SCREEN-1: a drawing goes with the list it draws, and a view has one.
  if (patch.block.draws) {
    const { draws, logicBlockId } = patch.block;
    // A list nobody arranged yet gets its columns written down, as a saved
    // view of it does.
    if (
      list(authored, 'surfaces').some(
        (one) =>
          one.surfaceId === draws.surfaceId &&
          one.surfaceRole === 'list' &&
          !one.list,
      )
    ) {
      const arranged = arrangeLayout(authored, {
        kind: 'arrangeLayout',
        surface: draws.surfaceId,
      });
      if (arranged) return arranged;
    }
    const drawn = drawnListOf(authored, patch.block);
    if (typeof drawn === 'string')
      return refusal('CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED', drawn);
    const other = (
      authored.logicBlocks as readonly LogicBlockDefinition[] | undefined
    )?.find(
      (one) =>
        one.logicBlockId !== logicBlockId &&
        one.draws?.surfaceId === draws.surfaceId &&
        one.draws.viewId === draws.viewId,
    );
    if (other)
      return refusal(
        'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED',
        `“${drawn.label}${drawn.view ? `, ${drawn.view}` : ''}” is drawn by “${other.label}” already. Change that drawing, or take it off first.`,
      );
  }
  // SANDBOXED-LOGIC-2: a use names a record type and active fields of it.
  for (const use of patch.block.uses ?? []) {
    if (
      !list(authored, 'entities').some(
        ({ entityId }) => entityId === use.entityId,
      )
    )
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `The ${what} is used on ${use.entityId}, which is not a record type here.`,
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
    // FACTS-OF-DATES-1: or a link of it, asked only whether it is filled in.
    const links = new Map(
      (authored.relations === undefined ? [] : list(authored, 'relations'))
        .filter(
          (relation) =>
            relation.lifecycle !== 'retired' &&
            relation.cardinality === 'manyToOne' &&
            (relation.sourceEntity as Json | undefined)?.targetId ===
              use.entityId,
        )
        .map((relation) => [relation.relationId, relation] as const),
    );
    const linked = use.inputs.filter(({ link }) => link);
    const asked = linked.find(
      ({ fieldId }) =>
        !links.has(fieldId) || links.get(fieldId)?.required === true,
    );
    if (asked)
      return refusal(
        'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED',
        links.has(asked.fieldId)
          ? `“${patch.block.label}”: the link ${asked.port} asks about must always be filled in, so asking changes nothing.`
          : `“${patch.block.label}”: ${asked.port} asks about ${asked.fieldId}, which is not a link of ${use.entityId}.`,
      );
    const missing = [
      ...use.inputs.filter(({ link }) => !link),
      ...use.sets,
    ].find(({ fieldId }) => !fields.has(fieldId));
    if (missing)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `The ${what} uses ${missing.fieldId}, which is not a field of ${use.entityId}.`,
      );
    // COMPANY-RULES-1: the action it stands on; whether the two go together is
    // the compiler's to say, in either order of adding (`companyRuleProblem`).
    const { proposes } = use;
    if (
      proposes &&
      !list(authored, 'stateMachines').some(
        (machine) =>
          (machine.entity as Json).targetId === use.entityId &&
          machine.lifecycle !== 'retired' &&
          (machine.transitions as Json[]).some(
            ({ transitionId }) => transitionId === proposes.transitionId,
          ),
      )
    )
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `The rule stands on ${proposes.transitionId}, which is not an action of ${use.entityId}.`,
      );
    // SANDBOXED-LOGIC-2 (review S5, S2): each port meets its field's kind
    // and scale, and no assigned number is a target. The full platform-owned
    // check runs again on the compiled candidate at drafting and approval.
    const fieldOf = (fieldId: string) =>
      list(authored, 'fields').find((field) => field.fieldId === fieldId) as
        (LogicBlockUseField & Json) | undefined;
    const problem = logicBlockUseFieldProblem(patch.block, use, fieldOf);
    if (problem)
      return refusal(
        'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED',
        `“${patch.block.label}”: ${problem}.`,
      );
    const numbered = use.sets.find(
      ({ fieldId }) => fieldOf(fieldId)?.numbering !== undefined,
    );
    if (numbered)
      return refusal(
        'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED',
        `“${patch.block.label}” cannot set “${String(fieldOf(numbered.fieldId)?.label)}”: it is a number the platform assigns.`,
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

/**
 * COMPANY-RULES-1: takes a company rule off; CODE-SCREEN-1: or a drawing, and
 * its view is a table again. The last block takes the optional
 * part with it, so the definition is byte for byte what it was before.
 */
export function removeCompanyRule(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'removeCompanyRule' }>,
): Outcome | null {
  const blocks = (authored.logicBlocks ??
    []) as unknown as readonly LogicBlockDefinition[];
  const rule = blocks.find(
    ({ logicBlockId }) => logicBlockId === patch.logicBlockId,
  );
  if (!rule || !(isCompanyRule(rule) || isDrawing(rule)))
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no company rule or drawing ${patch.logicBlockId}.`,
    );
  const left = blocks.filter((block) => block !== rule);
  if (left.length) authored.logicBlocks = left as unknown as Json[];
  else delete authored.logicBlocks;
  return null;
}
