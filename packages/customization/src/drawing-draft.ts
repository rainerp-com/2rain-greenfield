import { drawnListOf } from '../../canonical-model/src/drawing-design.js';
import type { LogicBlockDefinition } from '../../canonical-model/src/logic-block.js';
import { arrangeLayout } from './apply/list-view.js';
import {
  type Json,
  type Outcome,
  isListWithoutColumns,
  list,
  refusal,
} from './apply/shared.js';
import { declareArranged } from './apply/workflow.js';
import type { CustomizationPatch } from './patch.js';

/**
 * CODE-SCREEN-1: what is asked of a drawing when it is drafted, and never when
 * it is applied: whether it goes with the design as it stands, and that its
 * view has no other. A list nobody arranged yet gets its columns written into
 * the change itself, so that applying it again only copies them (BATCH-283
 * rulings 32, 35 and 37). Any other change comes back as it is.
 */
export function draftedDrawing(
  design: Readonly<Json>,
  patch: CustomizationPatch,
):
  | { readonly status: 'drafted'; readonly change: CustomizationPatch }
  | Outcome {
  if (patch.kind !== 'saveLogicBlock')
    return { status: 'drafted', change: patch };
  const { block } = patch;
  const { draws } = block;
  if (!draws) return { status: 'drafted', change: { kind: patch.kind, block } };
  const after = structuredClone(design) as Json;
  let change: typeof patch = { kind: patch.kind, block };
  if (
    list(after, 'surfaces').some((one) =>
      isListWithoutColumns(one, draws.surfaceId),
    )
  ) {
    const refused = arrangeLayout(after, {
      kind: 'arrangeLayout',
      surface: draws.surfaceId,
    });
    if (refused) return refused;
    const made = list(after, 'surfaces').find(
      (one) => one.surfaceId === draws.surfaceId,
    )!.list as NonNullable<typeof patch.arranged>;
    change = {
      ...change,
      arranged: { columns: made.columns, pageSize: made.pageSize },
    };
  }
  // Asked of the list as applying the change will leave it.
  const applied = structuredClone(design) as Json;
  declareArranged(applied, change);
  const drawn = drawnListOf(applied, block);
  if (typeof drawn === 'string')
    return refusal('CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED', drawn);
  const other = (
    applied.logicBlocks as readonly LogicBlockDefinition[] | undefined
  )?.find(
    (one) =>
      one.logicBlockId !== block.logicBlockId &&
      one.draws?.surfaceId === draws.surfaceId &&
      one.draws.viewId === draws.viewId,
  );
  return other
    ? refusal(
        'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED',
        `“${drawn.label}${drawn.view ? `, ${drawn.view}` : ''}” is drawn by “${other.label}” already. Change that drawing, or take it off first.`,
      )
    : { status: 'drafted', change };
}
