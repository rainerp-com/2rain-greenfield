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
import { projectionPayload } from './module-storage-retire-harness.js';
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
    outputs: [{ kind: 'table' }, { kind: 'csv' }],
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
  jobs: `card ${surface(`${JOB}_list`)}`,
  jobsList: `list ${surface(`${JOB}_list`)}`,
  machines: `card ${surface(`${MACHINE}_list`)}`,
  roundsList: `list ${surface(`${ROUND}_list`)}`,
  newJob: `create ${surface(`${JOB}_form`)}`,
  newRound: `create ${surface(`${ROUND}_form`)}`,
} as const;
export const technicianPage = page(
  TECHNICIAN,
  'late',
  PART.jobs,
  PART.jobsList,
  PART.newJob,
);
export const officePage = page(
  OFFICE,
  PART.newRound,
  PART.machines,
  PART.roundsList,
  'late',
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
  return {
    payload: projectionPayload(
      compiled as never,
      PROJECTION_FAMILY_IDS.surfaceManifest,
    ) as Row,
    floor: Number(projection.requiredRuntimeCapability.minimumVersion),
  };
}
