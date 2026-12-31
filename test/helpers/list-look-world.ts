/**
 * LIST-LOOK-1 on PostgreSQL: a made-up record type with twelve columns and
 * views with long names, and a page of the company's own with three lists.
 * No code names the type. Every name and figure is invented.
 */
import {
  OFFICE,
  own,
  ownPageRelease,
  partOf,
  ROUND,
  STAGE,
} from './own-page-world.js';
import { surface } from './first-page-fixture.js';
import { MACHINE } from './role-reads-fixture.js';

export const KILN = 'custom_kiln_loads';
export const LOADS = 'Kiln loads';
export const THREE = 'northstar.app:page.custom_three';
const N = 'northstar.app:';
export const HEADINGS = [
  'Name',
  'Fired on',
  'Glaze',
  'Shelf plan',
  'Pieces',
  'Highest heat',
  'Hours held',
  'Opened on',
  'Potter',
  'Clay body',
  'What was seen',
] as const;
const kilnLoads = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: LOADS,
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Fired on', type: 'date' },
        { label: 'Glaze', type: 'text' },
        { label: 'Shelf plan', type: 'text' },
        { label: 'Pieces', type: 'number' },
        { label: 'Highest heat', type: 'number' },
        { label: 'Hours held', type: 'number' },
        { label: 'Opened on', type: 'date' },
        { label: 'Potter', type: 'text' },
        { label: 'Clay body', type: 'text' },
        { label: 'What was seen', type: 'text' },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: `${N}entity.${KILN}`,
      initial: 'Being stacked',
      states: [
        { label: 'Being stacked' },
        { label: 'In the fire' },
        { label: 'Cooling down' },
      ],
      transitions: [
        { label: 'Light', from: 'Being stacked', to: 'In the fire' },
        { label: 'Put out', from: 'In the fire', to: 'Cooling down' },
      ],
    },
  ],
};
type Row = Record<string, unknown>;
const columnsOf = (authored: Row, list: string) =>
  (
    authored.surfaces as {
      surfaceId: string;
      list?: { columns: { columnId: string }[] };
    }[]
  )
    .find((one) => one.surfaceId === surface(`${list}_list`))!
    .list!.columns.map(({ columnId }) => columnId);
const view = (label: string, stage: string) => (authored: Row) => ({
  kind: 'saveListView',
  surface: surface(`${KILN}_list`),
  label,
  columns: columnsOf(authored, KILN),
  sort: [],
  filters: [
    {
      field: STAGE.replace(ROUND, KILN),
      value: `${N}state.${KILN}_${stage}`,
    },
  ],
});
/** What a company types for a view: long, short, and with its list's name. */
export const LONG = `Still being stacked and not lit yet: ${LOADS}`;
export const VIEWS = [
  LONG,
  'Hot',
  'Cooling down since the last firing',
] as const;
const threeLists = (authored: Row) =>
  own({
    title: 'Three',
    roles: [OFFICE],
    parts: [
      'Number of records: Rounds',
      'Button: new kiln loads',
      `List: ${LOADS}`,
      'List: Rounds, In the yard',
      'List: Machines',
    ].map((label) => partOf(authored, label)),
  });
export const listLookRelease = () =>
  ownPageRelease(
    kilnLoads,
    view(VIEWS[0], 'being_stacked'),
    view(VIEWS[1], 'in_the_fire'),
    view(VIEWS[2], 'cooling_down'),
    threeLists,
  );
export { MACHINE, ROUND };
