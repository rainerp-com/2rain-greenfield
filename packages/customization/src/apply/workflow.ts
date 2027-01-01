/**
 * Customize patch application, workflow (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { looksUp } from '../../../canonical-model/src/company-code.js';
import {
  logicBlockUseFieldProblem,
  type LogicBlockUseField,
} from '../../../canonical-model/src/logic-block-use.js';
import {
  isCompanyRule,
  isDrawing,
  type LogicBlockDefinition,
} from '../../../canonical-model/src/logic-block.js';
import { givesOldStart } from '../../../canonical-model/src/workflow-trigger-events.js';
import { wishWithoutAct } from '../../../canonical-model/src/standing-wish.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { declareList } from './editor.js';
import {
  type Json,
  type Outcome,
  isListWithoutColumns,
  list,
  refusal,
} from './shared.js';

/**
 * A workflow whose start nothing here gives. Asked of the change being saved
 * only: a recorded one is applied again as it was accepted, so a company that
 * has one saves its next change and moves to a new version as before.
 */
export function workflowNeverStarts(
  authored: Json,
  members: readonly SingleCustomizationPatch[],
): Outcome | null {
  return !givesOldStart(authored) &&
    members.some(
      (member) =>
        member.kind === 'saveWorkflow' &&
        !('takenOff' in member.workflow) &&
        typeof member.workflow.trigger === 'string',
    )
    ? refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        'No record here starts this workflow. Start it on one of your own record types: when a record is added, or when it moves to a stage.',
      )
    : null;
}

export function saveWorkflow(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'saveWorkflow' }>,
): Outcome | null {
  const workflows =
    authored.workflows === undefined ? [] : list(authored, 'workflows');
  const others = workflows.filter(
    ({ workflowId }) => workflowId !== patch.workflow.workflowId,
  );
  if (!('takenOff' in patch.workflow)) {
    const beyond = wishWithoutAct(patch.workflow);
    if (beyond !== null)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `The workflow would like to do ${beyond} by itself, and it does not propose it. Name the act in grants.proposes as well.`,
      );
    authored.workflows = [...others, patch.workflow];
    return null;
  }
  if (others.length === workflows.length)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no workflow ${patch.workflow.workflowId}.`,
    );
  // The last one takes the optional part with it, as a company rule does.
  if (others.length) authored.workflows = others;
  else delete authored.workflows;
  return null;
}

/**
 * CODE-SCREEN-1: the columns a drawing's change holds for a list nobody
 * arranged, copied. Whether the drawing goes with its list was asked when it
 * was drafted (`drawing-draft.ts`): here a list that is gone or arranged by now
 * is left alone, and so is a column of it that is gone, so that no upgrade ever
 * stops at a drawing.
 */
export function declareArranged(
  authored: Json,
  {
    block,
    arranged,
  }: Extract<SingleCustomizationPatch, { kind: 'saveLogicBlock' }>,
): void {
  const { draws } = block;
  if (!draws || !arranged) return;
  const surface = list(authored, 'surfaces').find((one) =>
    isListWithoutColumns(one, draws.surfaceId),
  );
  if (!surface || surface.layouts) return;
  const query = list(authored, 'queries').find(
    (one) => one.queryId === (surface.dataSource as Json).targetId,
  );
  const selected = new Set(
    ((query?.selections ?? []) as Json[]).map(
      (one) => (one.field as Json).targetId,
    ),
  );
  const dated = new Set(
    list(authored, 'fields')
      .filter(({ fieldType }) =>
        ['dateFieldType', 'dateTimeFieldType'].includes(
          String((fieldType as Json).kind),
        ),
      )
      .map(({ fieldId }) => fieldId),
  );
  // Nor one written as a day whose field holds a day no more.
  const columns = arranged.columns.filter(
    ({ field, format }) =>
      selected.has(field) && (format !== 'date' || dated.has(field)),
  );
  if (!query || !columns.length) return;
  const titled = columns.some(({ role }) => role === 'title');
  declareList(
    surface,
    columns.map((column, index) => ({
      ...structuredClone(column),
      ...(titled || index !== 0 ? {} : { role: 'title' }),
    })),
    Math.min(arranged.pageSize, Number(query.maximumResultCount)),
  );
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
  // CODE-READ-1: nor does a query turn into either, or either into a query:
  // whoever uses the one would silently get the other.
  if (before && looksUp(before) !== looksUp(patch.block))
    return refusal(
      'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED',
      `“${before.label}” is ${looksUp(before) ? 'a query' : 'no query'} already. Give this one an ID of its own.`,
    );
  declareArranged(authored, patch);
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
 * COMPANY-RULES-1: takes a company rule off, CODE-READ-1 a query, and
 * CODE-SCREEN-1 a drawing: its view is a table again. RING-1: and a calculation;
 * what it filled in stays, and its boxes are a person's from then on. The last block takes the optional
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
  if (!rule)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no company rule, query, drawing or calculation ${patch.logicBlockId}.`,
    );
  const left = blocks.filter((block) => block !== rule);
  if (left.length) authored.logicBlocks = left as unknown as Json[];
  else delete authored.logicBlocks;
  return null;
}
