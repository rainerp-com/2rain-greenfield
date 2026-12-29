/**
 * PAGES-1 on PostgreSQL: a yard with rounds that leave and come back, made up
 * here and named by no code: buttons beside its rows, a report with bars, and a
 * page of the company's own over both. Every name and figure is invented.
 */
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { tickedButton } from './ticked-buttons.js';
import { ownPageChoices } from '../../packages/canonical-model/src/own-page.js';
import { presentationTargets } from '../../packages/customization/src/presentation-revision.js';
import { reportTargets } from '../../packages/customization/src/report-revision.js';
import { draftReport } from '../../packages/customization/src/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { presentationMember } from '../../packages/customization/src/presentation-revision.js';
import {
  HELPER,
  MORE,
  OFFICE,
  PART,
  ROUND,
  TRADES,
  callsHelper,
  helperKeeps,
  officeRole,
  roundsReport,
  state,
  surface,
} from './first-page-fixture.js';
import { FIND_SOURCE } from '../../packages/canonical-model/src/find-source.js';
import { readyList } from './source-lists.js';
import {
  entity,
  field,
  JOB,
  ownJobs,
  roleReadsRelease,
  TECHNICIAN,
} from './role-reads-fixture.js';

type Row = Record<string, unknown>;
const N = 'northstar.app:';
/** The stage of a round, as every list shows it. */
export const STAGE = `${N}derived_state_field.machine.${ROUND}`;
export const YARD = `${N}page.custom_yard`;
export const own = <M extends Row>(more: M) => ({
  kind: 'declareFirstPage',
  ...more,
});

/** How many rounds stand in each stage, as bars. */
export const roundsByStage = (authored: Row) =>
  stagesNamed(authored, 'Rounds by stage');
const stagesNamed = (authored: Row, label: string, of: string = ROUND) => {
  const target = reportTargets(
    normalizeApplicationPackage(structuredClone(authored) as never) as never,
  ).find(({ source }) => source.listSurfaceId === surface(`${of}_list`))!;
  return draftReport(target, label, {
    dimensions: [{ kind: 'direct', fieldId: STAGE.replace(ROUND, of) }],
    filters: [],
    measures: [
      {
        kind: 'inline',
        measureId: `${N}measure.custom_count`,
        label: 'Count',
        operator: { kind: 'count' },
      },
    ],
    outputs: [
      { kind: 'table' },
      { kind: 'csv' },
      { kind: 'chart', shape: 'bars', measureId: `${N}measure.custom_count` },
    ],
  } as never);
};
/** The rounds still in the yard, as a view of their list. */
export const inTheYard = (authored: Row) => ({
  kind: 'saveListView',
  surface: surface(`${ROUND}_list`),
  label: 'In the yard',
  columns: (
    authored.surfaces as {
      surfaceId: string;
      list?: { columns: { columnId: string }[] };
    }[]
  )
    .find((one) => one.surfaceId === surface(`${ROUND}_list`))!
    .list!.columns.map(({ columnId }) => columnId),
  sort: [],
  filters: [{ field: STAGE, value: state(`${ROUND}_loading`) }],
});
/** A button of the company's own that asks for the day a round leaves. */
export const setTheDay = (authored: Row) => {
  const option = allPopupOptions(authored as never).find(
    (one) =>
      one.surface === surface(`${ROUND}_detail`) &&
      one.target.kind === 'update',
  )!;
  return popupCommand([option], {
    option: popupOptionId(option),
    label: 'Set the day',
    inputs: [{ binding: field(`${ROUND}_leaves`), source: 'entry' }],
  });
};
/** It stands beside each row, with the way to the round's own form. */
export const besideRows = (authored: Row) => {
  const pages = presentationTargets(authored as never);
  const page = pages.find(
    (one) => one.surfaceId === surface(`${ROUND}_detail`),
  )!.page!;
  return presentationMember(pages, {
    kind: 'addPresentationRevision',
    surface: surface(`${ROUND}_detail`),
    buttons: page.buttons
      .filter(({ label }) => ['Set the day', 'Edit'].includes(label))
      .map(({ id }) => ({ button: id, at: 'rows' })),
  });
};
/** The ticked rounds leave, each by itself. */
export const sendOff = (authored: Row) =>
  tickedButton(authored, {
    list: surface(`${ROUND}_list`),
    label: 'Send off',
    action: `${N}operation.${ROUND}_action_leave`,
    together: 'each',
  });
export const partOf = (authored: Row, label: string): string => {
  const found = ownPageChoices(authored).find((one) => one.label === label);
  if (!found)
    throw new Error(
      `${label}: ${ownPageChoices(authored)
        .map((one) => one.label)
        .join(' | ')}`,
    );
  return found.value;
};
export const YARD_PARTS = [
  'Number of records: Rounds',
  'Number of records: Rounds, In the yard',
  'Report: Rounds by stage',
  'List: Rounds',
  'Button: new rounds',
] as const;
export const yardPage = (authored: Row) =>
  own({
    title: 'Yard',
    roles: [OFFICE, TECHNICIAN],
    opensFirstFor: [OFFICE],
    menu: 'top',
    texts: ['# Today\nWhat leaves first stands on top.'],
    parts: ['text 1', ...YARD_PARTS.map((label) => partOf(authored, label))],
  });
export const BASE: readonly unknown[] = [
  ...TRADES,
  officeRole,
  roundsByStage,
  inTheYard,
  setTheDay,
  besideRows,
  sendOff,
];
export const ownPageRelease = (...more: readonly unknown[]) =>
  roleReadsRelease(...BASE, ...more);
export { OFFICE, PART, ROUND, TECHNICIAN };

/** What else is tried: two lists of one record type, a view cut by a field a
 * role does not see, a sum, and a second page for the office alone. */
export const DESK = `${N}page.custom_desk`;
export const WIDE_PARTS = [
  'Number of records: Rounds, In the yard',
  'Number of records: Jobs, Urgent',
  'Sum of Price (CAD): Items',
  'Report: Rounds by stage',
  'List: Rounds',
  'List: Rounds, In the yard',
  'List: Jobs, Urgent',
  'List: Jobs',
  'Button: new rounds',
] as const;
/** Bars that a list can be kept to, bars it cannot, and one search over all. */
const DESK_PARTS = [
  'Report: Jobs by stage',
  'Report: Rounds by day',
  'List: Jobs, Urgent',
  'List: Rounds',
  'List: Find anything',
  'List: Clients',
];
/** Records every company shares, with a choice that is kept from the helper. */
export const CLIENT = 'custom_clients';
const clients = [
  {
    kind: 'addRecordType',
    label: 'Clients',
    companyOwnership: 'tenantShared',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Credit', type: 'choice', options: ['Open', 'On hold'] },
    ],
  },
  {
    kind: 'saveListView',
    surface: surface(`${CLIENT}_list`),
    label: 'Held back',
    columns: [`${N}list_column.${CLIENT}_list_name`],
    sort: [],
    filters: [
      {
        field: field(`${CLIENT}_credit`),
        value: `${N}option.${CLIENT}_credit_on_hold`,
      },
    ],
  },
  {
    kind: 'declareRoleReads',
    roleKey: HELPER,
    entity: entity(CLIENT),
    hiddenFields: [field(`${CLIENT}_credit`)],
  },
];
export const widePage = (authored: Row) =>
  own({
    title: 'Yard',
    roles: [OFFICE, HELPER],
    opensFirstFor: [OFFICE],
    menu: 'top',
    texts: ['# Today\nWhat leaves first <b>stands</b> on top.'],
    parts: [
      'text 1',
      ...WIDE_PARTS.map((label) => partOf(authored, label)),
      `page ${DESK}`,
    ],
  });
export const wideRelease = () =>
  ownPageRelease(
    ...MORE,
    callsHelper,
    ownJobs,
    ...helperKeeps,
    (authored: Row) => stagesNamed(authored, 'Jobs by stage', JOB),
    roundsReport,
    readyList(FIND_SOURCE),
    ...clients,
    (authored: Row) =>
      own({
        title: 'Desk',
        roles: [OFFICE],
        menu: `${N}module.catalog`,
        parts: [
          PART.machines,
          ...DESK_PARTS.map((label) => partOf(authored, label)),
        ],
      }),
    widePage,
  );
export { HELPER };

/** The yard with the list of rounds twice, for clicking. */
export const twoLists = (authored: Row) =>
  own({
    title: 'Yard',
    roles: [OFFICE],
    opensFirstFor: [OFFICE],
    parts: [
      'Number of records: Rounds',
      'Number of records: Rounds, In the yard',
      'Report: Rounds by stage',
      'List: Rounds',
      'List: Rounds, In the yard',
      'Button: new rounds',
    ].map((label) => partOf(authored, label)),
  });

export const MANY = `${N}page.custom_many`;
export const FULL = `${N}page.custom_full`;
const MANY_PARTS = [
  'Number of records: Rounds',
  'Number of records: Rounds, In the yard',
  'Number of records: Jobs',
  'Number of records: Machines',
  'Report: Rounds by stage',
  'Report: Stages again',
  'List: Rounds',
  'List: Rounds, In the yard',
];
const named = (title: string, labels: readonly string[]) => (authored: Row) =>
  own({
    title,
    roles: [OFFICE],
    parts: labels.map((label) => partOf(authored, label)),
  });
/** Four tiles, two charts and two lists; and the fullest page there can be. */
export const speedRelease = () =>
  ownPageRelease(
    ...['Stages again', 'Stages a third time', 'Stages a fourth time'].map(
      (label) => (authored: Row) => stagesNamed(authored, label),
    ),
    named('Many', MANY_PARTS),
    named('Full', [
      ...MANY_PARTS,
      'Report: Stages a third time',
      'Report: Stages a fourth time',
      'List: Jobs',
      'List: Machines',
    ]),
  );
