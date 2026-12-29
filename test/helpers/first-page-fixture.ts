/**
 * FIRST-PAGE-1: the shop of READ-SCOPE-1 (jobs and machines) with a promised
 * date, a delivery round of another trade and the days the company is closed.
 * Test words only: no runtime code knows them.
 */
import assert from 'node:assert/strict';

import {
  firstPageChoices,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { draftReport } from '../../packages/customization/src/index.js';
import { reportTargets } from '../../packages/customization/src/report-revision.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { STEP_DUE_SOURCE } from '../../packages/canonical-model/src/step-deadline-source.js';
import { readyList } from './source-lists.js';
import {
  entity,
  field,
  JOB,
  MACHINE,
  relation,
  roleReadsRelease,
  TECHNICIAN,
} from './role-reads-fixture.js';

type Row = Record<string, unknown>;
const N = 'northstar.app:';
export const state = (local: string) => `${N}state.${local}`;
export const surface = (local: string) => `${N}surface.${local}`;
export const ROUND = 'custom_rounds';
export const CLOSED = 'custom_closed_days';
export const OFFICE = 'office';
export const OPEN = state(`${JOB}_open`);
export const PROMISED = field(`${JOB}_promised`);

/** Jobs get a promised date; deliveries and closed days are types beside. */
export const TRADES = [
  {
    kind: 'addField',
    entity: entity(JOB),
    field: { label: 'Promised', type: 'date' },
  },
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Rounds',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Leaves', type: 'date' },
        ],
      },
      {
        kind: 'declareLifecycle',
        entity: entity(ROUND),
        initial: 'Loading',
        states: [
          { label: 'Loading' },
          { label: 'On the road' },
          { label: 'Back' },
        ],
        transitions: [
          { label: 'Leave', from: 'Loading', to: 'On the road' },
          { label: 'Return', from: 'On the road', to: 'Back' },
          { label: 'Turn round', from: 'On the road', to: 'Loading' },
        ],
      },
      {
        kind: 'addRecordType',
        label: 'Closed days',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'From', type: 'date' },
          { label: 'Until', type: 'date' },
        ],
      },
    ],
  },
] as const;

/** How many rounds leave on each day. */
export const roundsReport = (authored: Row) => {
  const normal = normalizeApplicationPackage(
    structuredClone(authored) as never,
  );
  const target = reportTargets(normal as never).find(
    ({ source }) => source.listSurfaceId === surface(`${ROUND}_list`),
  );
  assert.ok(target, 'no report can be made on rounds');
  return draftReport(target, 'Rounds by day', {
    dimensions: [{ kind: 'direct', fieldId: field(`${ROUND}_leaves`) }],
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
      {
        kind: 'chart',
        shape: 'bars',
        measureId: `${N}measure.custom_count`,
      },
    ],
  } as never);
};

/** A second role, with all that has to do with the company's own types. */
export const officeRole = (authored: Row) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey: OFFICE,
    label: 'Office',
    applicationPermissions: (authored.permissions as Row[])
      .map((one) => String(one.permissionId))
      .filter((id) => id.includes(':permission.custom_')),
  },
});

/** A third role, which does not see the promised date. */
export const HELPER = 'helper';
export const helperRole = (authored: Row) => ({
  kind: 'saveStaffRole',
  role: {
    ...officeRole(authored).role,
    roleKey: HELPER,
    label: 'Helper',
  },
});
export const helperReads = {
  kind: 'declareRoleReads',
  roleKey: HELPER,
  entity: entity(JOB),
  hiddenFields: [PROMISED],
  // Its own jobs too: beside a role that sees all of them, a technician kept to
  // their own would lose the date as well (role-reads.ts, fieldsHiddenFromRoles).
  ownBy: relation(`${JOB}_technician`),
};

export const deadline = (local: string, stage: string, more: Row) => ({
  kind: 'declareStepDeadline',
  entity: entity(local),
  state: state(`${local}_${stage}`),
  ...more,
});
/** Two working days, Monday to Friday, without the days they are closed. */
export const TWO_DAYS = {
  days: '2',
  weekdays: ['1', '2', '3', '4', '5'],
  closedFrom: field(`${CLOSED}_from`),
  closedTo: field(`${CLOSED}_until`),
};
export const byPromise = deadline(JOB, 'open', { dayField: PROMISED });
export const roundsInTwo = deadline(ROUND, 'loading', TWO_DAYS);
export const roundsOut = deadline(ROUND, 'on_the_road', { days: '1' });

export const page = (roleKey: string, ...parts: readonly string[]) => ({
  kind: 'declareFirstPage',
  roleKey,
  parts,
});
export const PART = {
  late: `card ${surface('custom_late_list')} view=${N}list_view.custom_custom_late_list_late`,
  jobs: `card ${surface(`${JOB}_list`)}`,
  jobsList: `list ${surface(`${JOB}_list`)}`,
  machines: `card ${surface(`${MACHINE}_list`)}`,
  roundsList: `list ${surface(`${ROUND}_list`)}`,
  newJob: `create ${surface(`${JOB}_form`)}`,
  newRound: `create ${surface(`${ROUND}_form`)}`,
} as const;
/** What is late, as the company makes it with one press in Customize. */
export const LATE_LIST = surface('custom_late_list');
export const lateList = readyList(STEP_DUE_SOURCE);
export const technicianPage = page(
  TECHNICIAN,
  PART.late,
  PART.jobs,
  PART.jobsList,
  PART.newJob,
);
export const officePage = page(
  OFFICE,
  PART.newRound,
  PART.machines,
  PART.roundsList,
  PART.late,
);
export const ownBy = relation(`${JOB}_technician`);
/** The report's part, by the name the design gives it. */
export const reportPart = (authored: Row): string =>
  firstPageChoices(authored).find(
    ({ label }) => label === 'Report: Rounds by day',
  )!.value;
/** The office's page, with the report beside the button. */
export const officePageWithReport = (authored: Row) =>
  page(
    OFFICE,
    PART.newRound,
    reportPart(authored),
    ...officePage.parts.slice(1),
  );

/** The page manifest of the compiled design, and the reader it asks for. */
export function pageManifest(...changes: readonly unknown[]): {
  readonly payload: Row;
  readonly floor: number;
} {
  const { application } = parseCompiledApplication(
    roleReadsRelease(...changes),
  );
  const { compiled } = application;
  const projection = compiled.bundle.releaseManifest.projections.find(
    (one) => one.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
  )!;
  // Read here: the shared reader stands in a file that starts PostgreSQL, and
  // the unit lists take turns with nothing that does.
  const read = <T>(hash: string) =>
    JSON.parse(
      new TextDecoder().decode(
        compiled.bundle.artifacts.find((one) => one.contentHash === hash)!
          .canonicalBytes,
      ),
    ) as T;
  const { chunks } = read<{ chunks: { contentHash: string }[] }>(
    projection.artifactRoot,
  );
  return {
    payload: read<Row>(chunks[0]!.contentHash),
    floor: Number(projection.requiredRuntimeCapability.minimumVersion),
  };
}

/** Calls are found by their number; whose they are stands in a second name. */
export const CALL = 'custom_calls';
/** Work that goes through twelve stages, each with a day of its own. */
export const CRATE = 'custom_crates';
export const CRATE_STAGES = Array.from(
  { length: 12 },
  (_, at) => `Bench ${String(at + 1)}`,
);
const crateState = (at: number) => state(`${CRATE}_bench_${String(at + 1)}`);
/** What the first page is tried with beside the two trades. */
export const MORE: readonly unknown[] = [
  {
    kind: 'addField',
    entity: entity(JOB),
    field: {
      label: 'Priority',
      type: 'choice',
      options: ['High', 'Low'],
    },
  },
  {
    kind: 'saveListView',
    surface: surface(`${JOB}_list`),
    label: 'Urgent',
    columns: [`${N}list_column.${JOB}_list_name`],
    sort: [],
    filters: [
      {
        field: field(`${JOB}_priority`),
        value: `${N}option.${JOB}_priority_high`,
      },
    ],
  },
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Calls',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Call number', type: 'text', required: true },
          { label: 'Customer name', type: 'text', required: true },
          { label: 'Answer by', type: 'date' },
        ],
      },
      {
        kind: 'declareLifecycle',
        entity: entity(CALL),
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Answered' }],
        transitions: [{ label: 'Answer', from: 'Open', to: 'Answered' }],
      },
      {
        kind: 'addRecordType',
        label: 'Crates',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'declareLifecycle',
        entity: entity(CRATE),
        initial: CRATE_STAGES[0],
        states: CRATE_STAGES.map((label) => ({ label })),
        transitions: CRATE_STAGES.slice(1).map((to, at) => ({
          label: `To ${to}`,
          from: CRATE_STAGES[at],
          to,
        })),
      },
    ],
  },
];
export const MORE_DAYS: readonly unknown[] = [
  deadline(CALL, 'open', { dayField: field(`${CALL}_answer_by`) }),
  {
    kind: 'changeSet',
    patches: CRATE_STAGES.map((_, at) => ({
      kind: 'declareStepDeadline',
      entity: entity(CRATE),
      state: crateState(at),
      days: '1',
    })),
  },
];
/** The helper adds no calls, so that a required name can be kept from them. */
export const callsHelper = (authored: Row) => {
  const { role, ...patch } = helperRole(authored);
  return {
    ...patch,
    role: {
      ...role,
      applicationPermissions: role.applicationPermissions.filter(
        (id) => !id.endsWith(`${CALL}_create`),
      ),
    },
  };
};
export const helperKeeps = [
  { ...helperReads, hiddenFields: [PROMISED, field(`${JOB}_priority`)] },
  {
    kind: 'declareRoleReads',
    roleKey: HELPER,
    entity: entity(CALL),
    hiddenFields: [field(`${CALL}_customer_name`)],
  },
];
export const PRICES = `card ${surface('item_list')} sum=${field('item_price_cad')}`;
/** One saved view, one sum and a list, on the page of the office as well. */
export const urgentPart = (authored: Row): string =>
  firstPageChoices(authored).find(
    ({ label }) => label === 'Number of records: Jobs, Urgent',
  )!.value;
