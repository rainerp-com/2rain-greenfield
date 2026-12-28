/** CODE-SCREEN-1: the shop of READ-SCOPE-1, with three of its views drawn. */
import type { LogicBlockDefinition } from '../../packages/canonical-model/src/index.js';
import {
  companyQueryColumnId,
  companyQueryTitleId,
} from '../../packages/canonical-model/src/index.js';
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
import { supplierTypes } from './monthly-books-designs.js';
import { WHO_OWES, whoOwes } from './who-owes-fixture.js';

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

/** A fare, and the currency it is paid in: the one is hidden with the other. */
export const FARE = 'custom_fare';
const fares: Row = {
  kind: 'addRecordType',
  label: 'Fare',
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Name', type: 'text', required: true },
    { label: 'Paid in', type: 'currency' },
    {
      label: 'Fee',
      type: 'money',
      currency: { kind: 'stored', fieldLabel: 'Paid in' },
    },
  ],
};

export async function releaseWithDrawings() {
  const views = [
    fares,
    viewOf(FARE, 'Till'),
    viewOf(MACHINE, 'Yard'),
    viewOf(MACHINE, 'Prices'),
    viewOf(MACHINE, 'Wall'),
    viewOf(JOB, 'Board'),
    viewOf(VISIT, 'Round'),
  ];
  const { authored, said } = shop(...views);
  if (said) throw new Error(said);
  const drawings = [
    await startedDrawing(authored, listOf(FARE), 'Till'),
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
    hide(FARE, `${NS}:field.${FARE}_paid_in`),
    ownJobs,
    firstPage,
  );
}

/** CODE-READ-1 joined: a pottery's own query, a list of its rows, and a drawing
 * of that list. The rows say which kiln each stands for. */
export const KILNS_DRAWN = `${NS}:surface.cold_kilns_list`;
/** BATCH-284: and who owes them, over an engine that names customers. */
export const OWED_DRAWN = `${NS}:surface.who_owes_list`;
export async function releaseWithDrawnQuery() {
  const changes = [
    ...TRADES,
    supplierTypes(),
    { kind: 'saveLogicBlock', block: coldKilns() },
    { kind: 'saveLogicBlock', block: whoOwes() },
  ];
  const { authored, said } = shop(...changes);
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
    // The other query stands for no record: its own column is the first one.
    const owed = JSON.parse(
      JSON.stringify(listOverQuery(now, WHO_OWES, 'bill', 'who')).replaceAll(
        companyQueryTitleId(WHO_OWES, 'bill'),
        companyQueryColumnId(WHO_OWES, 'bill'),
      ),
    ) as Row;
    return { ...now, surfaces: [...(now.surfaces as Row[]), surface, owed] };
  };
  const blocks = await Promise.all(
    [KILNS_DRAWN, OWED_DRAWN].map(
      async (surface) =>
        (
          (await startedDrawing(listed(authored), surface, 'All')) as {
            block: LogicBlockDefinition;
          }
        ).block,
    ),
  );
  return installed((now) => {
    const next = listed(now);
    return {
      ...next,
      logicBlocks: [...(next.logicBlocks as Row[]), ...blocks],
    };
  }, changes);
}
export { KILN };
