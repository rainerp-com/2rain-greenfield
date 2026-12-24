/**
 * NUMBER-OWN-1: three record types an owner builds. Jobs have a title and an
 * old number people typed; Visits link to a job; Agreements are called by a
 * number people typed. Zones are shared by every company. Test words only: no
 * runtime code knows them.
 */
const N = 'northstar.app:';
const entity = (local: string) => `${N}entity.${local}`;
const field = (local: string) => `${N}field.${local}`;

export const JOBS = 'custom_jobs';
export const VISITS = 'custom_visits';
export const AGREEMENTS = 'custom_agreements';
export const ZONES = 'custom_zones';

const text = (label: string, required = false) => ({
  label,
  type: 'text',
  required,
});
const type = (
  label: string,
  fields: readonly unknown[],
  companyOwnership = 'entityOwned',
) => ({ kind: 'addRecordType', label, companyOwnership, fields });

export const NUMBER_SETUP = [
  {
    name: 'Jobs, their visits, agreements and zones',
    draft: () => ({
      kind: 'changeSet',
      patches: [
        type('Jobs', [text('Title', true), text('Old number')]),
        type('Visits', [text('Name', true)]),
        {
          kind: 'addLink',
          entity: entity(VISITS),
          target: entity(JOBS),
          label: 'Job',
          required: false,
        },
        type('Agreements', [text('Agreement number', true), text('Place')]),
        type('Zones', [text('Name', true)], 'tenantShared'),
      ],
    }),
  },
] as const;

const step = (name: string, member: Record<string, unknown>) => ({
  name,
  draft: () => ({ kind: 'declareNumbering', ...member }),
});
export const NUMBERED = {
  jobs: step('Jobs are numbered', {
    entity: entity(JOBS),
    label: 'Job number',
    prefix: 'J',
    start: '0101',
    earlier: 'inOrder',
    name: 'yes',
  }),
  jobsStop: step('Jobs are no longer numbered', {
    entity: entity(JOBS),
    remove: 'yes',
  }),
  jobsAgain: step('Jobs are numbered again', {
    entity: entity(JOBS),
    field: field(`${JOBS}_job_number`),
    prefix: 'J',
    start: '0201',
    earlier: 'inOrder',
  }),
  agreements: step('Agreements are numbered', {
    entity: entity(AGREEMENTS),
    field: field(`${AGREEMENTS}_agreement_number`),
    prefix: 'A',
    start: '0151',
    earlier: 'keep',
  }),
  zones: step('Zones are numbered', {
    entity: entity(ZONES),
    label: 'Zone number',
    prefix: 'Z',
    start: '1',
    earlier: 'inOrder',
  }),
} as const;
