/** CODE-SCREEN-1: a drawing as Customize begins it. No database is stood up
 * here, so that a unit test may load it. */
import type { LogicBlockDefinition } from '../../packages/canonical-model/src/index.js';
import {
  customizationTargets,
  draftedDrawing,
  drawingStart,
  logicBlockFromForm,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  checkLogicBlock,
  logicBlockCheckIssues,
} from '../../packages/postgres-provider/src/logic-block.js';
import { withCompiledLogicBlock } from '../../packages/postgres-provider/src/logic-block-verification.js';

type Row = Record<string, unknown>;

/** A drawing begun from a list as Customize begins it, with its program made
 * from its code as drafting makes it. */
export async function startedDrawing(
  authored: unknown,
  surfaceId: string,
  viewLabel: string | null,
  change: (block: LogicBlockDefinition) => LogicBlockDefinition = (block) =>
    block,
): Promise<CustomizationPatch> {
  const { lists } = customizationTargets(authored as never);
  const list = lists.find((one) => one.surfaceId === surfaceId)!;
  const surface = (
    authored as {
      surfaces: {
        surfaceId: string;
        list?: { views: { viewId: string; label: string }[] };
      }[];
    }
  ).surfaces.find((one) => one.surfaceId === surfaceId)!;
  const view =
    surface.list?.views.find(({ label }) => label === viewLabel) ?? null;
  const member = logicBlockFromForm(
    drawingStart(
      { surfaceId, label: list.label, columns: list.savedView!.columns },
      view,
    ),
  );
  if (typeof member === 'string') throw new Error(member);
  const block = change(member.block);
  const check = await checkLogicBlock(block);
  if (check.status !== 'passed')
    throw new Error(logicBlockCheckIssues(check).join(' '));
  const drafted = draftedDrawing(authored as Row, {
    kind: 'saveLogicBlock',
    block: withCompiledLogicBlock(block, check),
  });
  if (drafted.status !== 'drafted') throw new Error(drafted.message);
  return drafted.change;
}
