/**
 * READ-SCOPE-1: machines with a purchase price and jobs with tasks, on the
 * shipped application, and a role that is kept from some of it. Test words
 * only: no runtime code knows them.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  applyCustomizationPatches,
  withEngineButtons,
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookableResource,
  draftBookingSlot,
  draftResourceRowsRevision,
  draftTimeEntries,
  parseCustomizationPatch,
  preparePatchForRecording,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { keyedRelease } from './keyed-release.js';
import { releaseOf } from './time-billing-fixture.js';

type Row = Record<string, unknown>;
const N = 'northstar.app:';
export const entity = (local: string) => `${N}entity.${local}`;
export const field = (local: string) => `${N}field.${local}`;
export const relation = (local: string) => `${N}relation.${local}`;
export const permission = (local: string) => `${N}permission.${local}`;

export const MACHINE = 'custom_machines';
export const JOB = 'custom_jobs';
export const TASK = `${JOB}_lines`;
export const VISIT = 'custom_visits';
export const PRICE = field(`${MACHINE}_purchase_price`);
export const MARGIN = field(`${MACHINE}_margin`);
export const TECHNICIAN = 'technician';

const set = (patches: readonly unknown[]) => ({ kind: 'changeSet', patches });
const type = (label: string, more: readonly unknown[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...more],
});
const link = (from: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target: entity(to),
  required: false,
});
const number = (label: string) => ({ label, type: 'decimal', scale: 2 });
const total = (
  on: string,
  label: string,
  relationId: string,
  aggregandFieldId: string,
) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(on),
  value: { kind: 'total', label, relationId, aggregandFieldId },
});
const read = (fieldId: string) => ({ kind: 'field', fieldId });

export const SHOP: readonly unknown[] = [
  set([
    type('Machines', [
      number('Purchase price'),
      number('Sell price'),
      number('Margin'),
      { label: 'Remark', type: 'text' },
    ]),
    type('Jobs', [{ ...number('Value'), required: true }, number('Estimate')]),
    link(JOB, 'Technician', 'party'),
    link(JOB, 'Machine', MACHINE),
    {
      kind: 'addLineTable',
      entity: entity(JOB),
      label: 'Tasks',
      fields: [
        { label: 'What', type: 'text', required: true },
        { ...number('Hours'), required: true },
        number('Rate'),
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: entity(JOB),
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Done' }],
      transitions: [
        { label: 'Finish', from: 'Open', to: 'Done' },
        { label: 'Reopen', from: 'Done', to: 'Open' },
      ],
    },
    type('Visits'),
    link(VISIT, 'Job', JOB),
  ]),
  set([
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity(MACHINE),
      value: {
        kind: 'derived',
        fieldId: MARGIN,
        expression: {
          kind: 'arithmetic',
          operator: 'subtract',
          left: read(field(`${MACHINE}_sell_price`)),
          right: read(PRICE),
        },
      },
    },
    total(
      JOB,
      'Hours done',
      relation(`${TASK}_parent`),
      field(`${TASK}_hours`),
    ),
    total(
      MACHINE,
      'Worth of jobs',
      relation(`${JOB}_machine`),
      field(`${JOB}_value`),
    ),
  ]),
];

/** A role that may do everything with the three types. */
export const technicianRole = (
  authored: Row,
  also: readonly string[] = [],
) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey: TECHNICIAN,
    label: 'Technician',
    applicationPermissions: (authored.permissions as Row[])
      .map((one) => String(one.permissionId))
      .filter((id) => id.includes(':permission.custom_') || also.includes(id)),
  },
});
export const hide = (type: string, ...fields: readonly string[]) => ({
  kind: 'declareRoleReads',
  roleKey: TECHNICIAN,
  entity: entity(type),
  hiddenFields: fields,
});
export const ownJobs = {
  ...hide(JOB),
  ownBy: relation(`${JOB}_technician`),
};

export const ESTIMATE = field(`${JOB}_estimate`);
/** Finishing a job needs a yes, and so does a change of a finished one. */
export const jobApprovals = [
  { kind: 'requireApproval', entity: entity(JOB), action: 'Finish' },
  {
    kind: 'requireApproval',
    entity: entity(JOB),
    changes: true,
    whileIn: ['Done'],
  },
];

/** A visit books a machine. */
export const bookMachines = (authored: Row) => {
  const resources = bookableResourceTargets(authored as never);
  const machine = draftBookableResource(resources, {
    kind: 'declareBookableResource',
    bookableResource: { action: 'declare', entityId: entity(MACHINE) },
  } as never);
  return set([
    machine,
    draftBookingSlot(
      resources,
      bookingOwnerTargets(authored as never),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: entity(VISIT),
          resourceEntityId: entity(MACHINE),
          role: 'machine',
          roleLabel: 'Machine',
          writePermission: permission(`${VISIT}_update`),
          fulfilment: 'scheduled',
        },
      } as never,
      [machine] as never,
    ),
  ]);
};

export const FEE = field(`${VISIT}_fee`);
/** Visits have a fee, and a calendar of their bookings with its own right. */
export const visitCalendar = [
  bookMachines,
  { kind: 'addField', entity: entity(VISIT), field: number('Fee') },
  (authored: Row) =>
    draftResourceRowsRevision(
      authored as never,
      {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Machines day by day',
        entity: entity(VISIT),
      } as never,
    ),
];

/** Design data no change kind writes yet: a saved job is given to somebody. */
const giveJobs = (authored: Row): Row => {
  const operations = authored.operations as Row[];
  const { changeApproval, ...update } = operations.find(
    (one) => one.operationId === `${N}operation.${JOB}_update`,
  )!;
  void changeApproval;
  return {
    ...authored,
    operations: [
      ...operations,
      {
        ...update,
        operationId: `${N}operation.${JOB}_set_technician`,
        label: 'Give to somebody',
        confirmation: 'humanRequired',
        effect: {
          ...(update.effect as Row),
          kind: 'setRelationEffect',
          relationId: relation(`${JOB}_technician`),
        },
      },
    ],
  };
};

/** People clock in and out on a job. */
export const clockOnJobs = (
  authored: Row,
  chain: readonly CustomizationPatch[],
) => {
  const drafted = draftTimeEntries(
    authored as never,
    { entityId: entity(JOB) },
    chain as never,
  );
  return drafted.length === 1 ? drafted[0] : set(drafted);
};

let shipped: Row | undefined;
const recorded = (change: unknown): CustomizationPatch => {
  const parsed = parseCustomizationPatch(change);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return preparePatchForRecording(
    (parsed as { patch: CustomizationPatch }).patch,
  );
};
/** A change as it is, or one drafted on the shop as it then stands. */
type Drafted = (authored: Row, chain: readonly CustomizationPatch[]) => unknown;
type Change = unknown;
/** The shop after `changes`, or what the last one is refused with. */
export const shop = (...changes: readonly Change[]) =>
  shopOf(SHOP, technicianRole, ...changes);
export function shopOf(
  first: readonly unknown[],
  ...changes: readonly Change[]
): {
  readonly authored: Row;
  readonly said: string | null;
} {
  shipped ??= JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const chain = first.map(recorded);
  let done = applyCustomizationPatches(shipped, chain);
  assert.equal(done.status, 'applied', JSON.stringify(done).slice(0, 900));
  let authored = (done as unknown as { authored: Row }).authored;
  for (const given of changes) {
    const change =
      typeof given === 'function' ? (given as Drafted)(authored, chain) : given;
    chain.push(recorded(change));
    done = applyCustomizationPatches(shipped, chain);
    if (done.status !== 'applied')
      return { authored, said: (done as { message: string }).message };
    // As Save does: the buttons an engine brings are written into the change.
    const plain = chain.at(-1)!;
    const written = withEngineButtons(plain, authored, done.authored);
    if (written !== plain) {
      chain.splice(-1, 1, written);
      done = applyCustomizationPatches(shipped, chain);
      assert.equal(done.status, 'applied', JSON.stringify(done).slice(0, 900));
    }
    authored = (done as unknown as { authored: Row }).authored;
  }
  return { authored, said: null };
}
export const roleReadsRelease = (...changes: readonly Change[]) =>
  installed((authored) => authored, changes);
/** FIND-AND-NOTICE-1: the same, with the stored search key of every type. */
export const keyedRoleReadsRelease = (...changes: readonly Change[]) => {
  const { authored, said } = shop(...changes);
  assert.equal(said, null);
  return keyedRelease({ ...authored, package: shipped!.package });
};
export const releaseWithGiving = (...changes: readonly Change[]) =>
  installed(giveJobs, changes);
export const installed = (
  revise: (authored: Row) => Row,
  changes: readonly Change[],
) => {
  const { authored, said } = shop(...changes);
  assert.equal(said, null);
  // Installed as a next version of the shipped application.
  return releaseOf({ ...revise(authored), package: shipped!.package });
};
