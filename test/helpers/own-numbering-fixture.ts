/**
 * NUMBER-OWN-1: three record types an owner builds. Jobs have a title and an
 * old number people typed; Visits link to a job; Agreements are called by a
 * number people typed. Zones are shared by every company. Test words only: no
 * runtime code knows them.
 */
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { RECORD_IMPORT_COMPONENT } from '../../packages/canonical-model/src/schemas.js';
import {
  draftOpenedRecord,
  openedRecordTargets,
} from '../../packages/customization/src/index.js';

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
    numberField: field(`${JOBS}_job_number`),
    prefix: 'J',
    start: '0201',
    earlier: 'inOrder',
  }),
  agreements: step('Agreements are numbered', {
    entity: entity(AGREEMENTS),
    numberField: field(`${AGREEMENTS}_agreement_number`),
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

export const ORDERS = 'custom_orders';
const state = (local: string) => `${N}state.${local}`;
type Row = Record<string, unknown>;
const raise = (label: string) => (authored: Row) =>
  (
    authored.documentGenerations as { label: string; operationId: string }[]
  ).find((one) => one.label === label)!.operationId;
const onlyRaise = raise('Make job');

/** Every other way a job is made: from an Order, by its button, by a move that
 * presses that button, and by a move that opens one. */
export const WAYS_SETUP = [
  {
    name: 'Jobs with stages, and orders that make them',
    draft: () => ({
      kind: 'changeSet',
      patches: [
        type('Jobs', [text('Title', true)]),
        {
          kind: 'declareLifecycle',
          entity: entity(JOBS),
          initial: 'Planned',
          states: [
            { label: 'Planned' },
            { label: 'Closed', role: 'success', locked: true },
          ],
          transitions: [{ label: 'Close', from: 'Planned', to: 'Closed' }],
        },
        type('Orders', [text('Name', true)]),
        {
          kind: 'declareLifecycle',
          entity: entity(ORDERS),
          initial: 'New',
          states: [
            { label: 'New' },
            { label: 'Accepted', role: 'inProgress' },
            { label: 'Inspected', role: 'success' },
          ],
          transitions: [
            { label: 'Accept', from: 'New', to: 'Accepted' },
            { label: 'Inspect', from: 'New', to: 'Inspected' },
          ],
        },
        {
          kind: 'addLink',
          entity: entity(JOBS),
          target: entity(ORDERS),
          label: 'Order',
          required: false,
        },
        {
          kind: 'declareDocumentGeneration',
          schemaVersion: 'v6',
          label: 'Make job',
          source: entity(ORDERS),
          target: {
            kind: 'create',
            entity: entity(JOBS),
            backLink: `${N}relation.${JOBS}_order`,
            header: [
              { from: field(`${ORDERS}_name`), to: field(`${JOBS}_title`) },
            ],
            repeat: 'eachPress',
          },
        },
      ],
    }),
  },
  {
    name: 'A job that came from another job',
    draft: () => ({
      kind: 'addLink',
      entity: entity(JOBS),
      target: entity(JOBS),
      label: 'Copy of',
      required: false,
    }),
  },
  {
    // A new job is Planned, so a copy cannot copy itself.
    name: 'A closed job makes a copy of itself',
    draft: () => ({
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Copy job',
      source: entity(JOBS),
      gate: { states: [`${N}state.${JOBS}_closed`] },
      target: {
        kind: 'create',
        entity: entity(JOBS),
        backLink: `${N}relation.${JOBS}_copy_of`,
        header: [{ from: field(`${JOBS}_title`), to: field(`${JOBS}_title`) }],
        repeat: 'eachPress',
      },
    }),
  },
  {
    name: 'Accepting an order makes its job',
    draft: (authored: Row) => ({
      kind: 'addLinkedStep',
      entity: entity(ORDERS),
      action: 'Accept',
      operation: onlyRaise(authored),
    }),
  },
  {
    name: 'Inspecting an order opens a job',
    draft: (authored: Row) => {
      const targets = openedRecordTargets(
        normalizeApplicationPackage(authored),
      );
      const target = targets.find(
        (one) =>
          one.entityId === entity(ORDERS) &&
          one.opens.id === entity(JOBS) &&
          one.action === 'Inspect',
      )!;
      return draftOpenedRecord(targets, target.operation, {
        record: target.opens.id,
        link: target.links[0]!.id,
        copies: [{ to: field(`${JOBS}_title`), from: field(`${ORDERS}_name`) }],
      });
    },
  },
];
export const makeJob = onlyRaise;
export const copyJob = raise('Copy job');
export const CLOSED = state(`${JOBS}_closed`);

type Surface = Record<string, unknown> & {
  surfaceId: string;
  slots: { content: unknown }[];
};
/** The page that brings records of a type in from a file (no kind of change
 * writes one yet), beside their list. */
export const importPage = (
  authored: unknown,
  type: string,
  fields: readonly string[],
) => {
  const surfaces = (authored as { surfaces: Surface[] }).surfaces;
  const list = surfaces.find(
    (s) => s.surfaceId === `${N}surface.${type}_list`,
  )!;
  const { list: _columns, surfaceRole: _role, ...page } = list;
  void [_columns, _role];
  surfaces.push({
    ...page,
    archetype: 'task',
    workspace: { membership: 'contextual' },
    label: `Import ${type.replace('custom_', '')}`,
    surfaceId: `${N}surface.${type}_import`,
    slots: ['decision', 'scanInput', 'primaryAction'].map((slot, at) => ({
      kind: 'surfaceSlot',
      schemaVersion: 'v6',
      orderKey: at + 1,
      slot,
      slotId: `${N}slot.${type}_import_${String(at)}`,
      content: list.slots[0]!.content,
    })),
    recordImport: {
      component: RECORD_IMPORT_COMPONENT,
      mode: 'create',
      entityId: entity(type),
      operationId: `${N}operation.${type}_create`,
      fields: fields.map((name) => ({
        fieldId: field(`${type}_${name}`),
      })),
    },
  });
};

export const importsAgreements = (authored: unknown) =>
  importPage(authored, AGREEMENTS, ['agreement_number', 'place']);

/** What the form of "Give numbers" on a page sends, as a browser would. */
export const numbersForm = (html: string): Record<string, string> =>
  Object.fromEntries(
    [
      ...html.matchAll(
        /<input type="hidden" name="(numbers[A-Za-z_]+)" value="([^"]*)">/gu,
      ),
    ].map(([, name, value]) => [name!, value!]),
  );
