/** CODE-SCREEN-1: the shop of READ-SCOPE-1, with three of its views drawn. */
import type { LogicBlockDefinition } from '../../packages/canonical-model/src/index.js';
import { firstPageChoices } from '../../packages/canonical-model/src/first-page.js';
import { NS } from '../agent/agent-world.js';
import { startedDrawing } from './drawing-world.js';
import {
  hide,
  JOB,
  MACHINE,
  ownJobs,
  PRICE,
  roleReadsRelease,
  shop,
  TECHNICIAN,
  VISIT,
} from './role-reads-fixture.js';

export { hide, JOB, MACHINE, ownJobs, PRICE, VISIT };
type Row = Record<string, unknown>;
const listOf = (type: string) => `${NS}:surface.${type}_list`;
const viewOf = (type: string, label: string) => (authored: Row) => ({
  kind: 'saveListView',
  surface: listOf(type),
  label,
  columns: (
    authored.surfaces as {
      surfaceId: string;
      list?: { columns: { columnId: string }[] };
    }[]
  )
    .find((one) => one.surfaceId === listOf(type))!
    .list!.columns.map(({ columnId }) => columnId),
  sort: [],
  filters: [],
});
/** A drawing that cannot do without the price: no word for "not shown". */
const needsThePrice = (block: LogicBlockDefinition): LogicBlockDefinition => {
  const { hidden } = block.draws!.columns.find(({ columnId }) =>
    columnId.endsWith('purchase_price'),
  )!;
  return JSON.parse(
    JSON.stringify(block, (key, value: unknown) =>
      Array.isArray(value)
        ? value.filter((one: { key?: string }) => one?.key !== hidden)
        : key === hidden || (key === 'hidden' && value === hidden)
          ? undefined
          : value,
    ).replaceAll(`row.${hidden!} ? 'not shown' : `, ''),
  ) as LogicBlockDefinition;
};

export async function releaseWithDrawings() {
  const views = [
    viewOf(MACHINE, 'Yard'),
    viewOf(MACHINE, 'Prices'),
    viewOf(MACHINE, 'Wall'),
    viewOf(JOB, 'Board'),
    viewOf(VISIT, 'Round'),
  ];
  const { authored, said } = shop(...views);
  if (said) throw new Error(said);
  const drawings = [
    await startedDrawing(authored, listOf(MACHINE), 'Yard'),
    await startedDrawing(authored, listOf(MACHINE), 'Prices', needsThePrice),
    await startedDrawing(authored, listOf(MACHINE), 'Wall'),
    await startedDrawing(authored, listOf(JOB), 'Board'),
    await startedDrawing(authored, listOf(VISIT), 'Round'),
  ];
  // FIRST-PAGE-1: the technician meets all four views, in the company's order.
  const firstPage = (now: Row) => ({
    kind: 'declareFirstPage',
    roleKey: TECHNICIAN,
    parts: ['Yard', 'Prices', 'Board', 'Wall'].map(
      (view) =>
        firstPageChoices(now).find(
          ({ value }) =>
            value.startsWith('list ') &&
            value.endsWith(`_list_${view.toLowerCase()}`),
        )!.value,
    ),
  });
  return roleReadsRelease(
    ...views,
    ...drawings,
    hide(MACHINE, PRICE),
    ownJobs,
    firstPage,
  );
}
