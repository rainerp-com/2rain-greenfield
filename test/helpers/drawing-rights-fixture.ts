/** CODE-SCREEN-1: the shop of READ-SCOPE-1, with three of its views drawn. */
import type { LogicBlockDefinition } from '../../packages/canonical-model/src/index.js';
import { companyQueryColumnId } from '../../packages/canonical-model/src/index.js';
import { firstPageChoices } from '../../packages/canonical-model/src/first-page.js';
import { NS } from '../agent/agent-world.js';
import {
  coldKilns,
  KILN,
  listOverQuery,
  TRADES,
} from './company-query-fixture.js';
import { startedDrawing } from './drawing-start.js';
import {
  hide,
  installed,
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

/** CODE-READ-1 joined: a pottery's own query, a list of its rows, and a drawing
 * of that list. The rows say which kiln each stands for. */
export const KILNS_DRAWN = `${NS}:surface.cold_kilns_list`;
export async function releaseWithDrawnQuery() {
  const change = { kind: 'saveLogicBlock', block: coldKilns() };
  const { authored, said } = shop(...TRADES, change);
  if (said) throw new Error(said);
  const listed = (now: Row): Row => {
    const surface = listOverQuery(now, 'cold-kilns', 'kiln', 'days');
    const list = surface.list as { columns: Row[] };
    const [first] = list.columns;
    list.columns.push({
      ...first,
      columnId: companyQueryColumnId('cold-kilns', 'kiln'),
      field: companyQueryColumnId('cold-kilns', 'kiln'),
      label: 'Kiln',
      orderKey: 30,
      priority: 2,
      role: 'value',
      sortable: false,
    });
    return { ...now, surfaces: [...(now.surfaces as Row[]), surface] };
  };
  const { block } = (await startedDrawing(
    listed(authored),
    KILNS_DRAWN,
    'All',
  )) as { block: LogicBlockDefinition };
  return installed(
    (now) => {
      const next = listed(now);
      return { ...next, logicBlocks: [...(next.logicBlocks as Row[]), block] };
    },
    [...TRADES, change],
  );
}
export { KILN };
