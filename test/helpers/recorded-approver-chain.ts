/**
 * READ-RIGHT-1, review round 2: seven changes a company published before a
 * named approver had to be able to read what they approve. The fifth names a
 * role that holds the bookings right of the Visit and not its read, which the
 * compiler of that time accepted. `test/fixtures/stored-reads/
 * recorded-approver.json` holds them with the root each had then.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  draftResourceRowsRevision,
  preparePatchForRecording,
  serializeRelease,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { compileChain } from '../../packages/customization/src/sandbox-chain.js';
import { acknowledgement, base, tip } from './combined-business.js';
import { linkedMoveChain, visitId } from './linked-move-fixture.js';
import {
  APPROVE_LINES,
  VISIT_BOOKINGS,
  VISIT_READ,
  approveLineChanges,
} from './read-right-fixture.js';

const LINES = 'northstar.app:permission.custom_visit_lines';
export const RECORDED_APPROVER_PATH =
  'test/fixtures/stored-reads/recorded-approver.json';

export interface RecordedApprover {
  /** The shipped application they were made on. */
  readonly shipped: string;
  readonly changes: readonly {
    readonly change: CustomizationPatch;
    readonly releaseRoot: string;
  }[];
}
export const recordedApprover = (
  path = RECORDED_APPROVER_PATH,
): RecordedApprover =>
  JSON.parse(readFileSync(path, 'utf8')) as RecordedApprover;

/** A role that approves the edits of the Visit's lines. */
export const approverRole = (
  roleKey: string,
  label: string,
  ...extra: readonly string[]
) =>
  ({
    kind: 'saveStaffRole',
    role: {
      roleKey,
      label,
      applicationPermissions: [
        APPROVE_LINES,
        VISIT_BOOKINGS,
        `${LINES}_read`,
        `${LINES}_update`,
        ...extra,
      ],
    },
  }) as CustomizationPatch;

export const customerNote = {
  kind: 'addField',
  entity: visitId,
  field: { label: 'Customer note', type: 'text' },
} as CustomizationPatch;

/** The seven changes, made anew; `settled` numbers the drafted views' IDs. */
export function recordedApproverChanges(
  settled: <T>(value: T) => T,
): readonly CustomizationPatch[] {
  const { before, step } = linkedMoveChain(base);
  const visit = {
    kind: 'changeSet',
    patches: [
      // A rule cannot travel in a set; these changes do not need theirs.
      ...before.filter(({ kind }) => kind !== 'addValidation'),
      step,
      {
        kind: 'addLineTable',
        entity: visitId,
        label: 'Items',
        fields: [
          { label: 'Item', type: 'text' },
          { label: 'Quantity', type: 'number' },
        ],
      },
    ],
  } as CustomizationPatch;
  const applied = applyCustomizationPatches(base, [visit]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const calendar = draftResourceRowsRevision(
    (applied as { authored: Record<string, unknown> }).authored,
    {
      kind: 'addCalendarResourceRowsRevision',
      label: 'Visit day',
      entity: visitId,
    },
  ) as CustomizationPatch;
  return settled([
    visit,
    calendar,
    approveLineChanges(),
    approverRole('dispatcher', 'Dispatcher'),
    approveLineChanges('dispatcher'),
    approverRole('dispatcher', 'Dispatcher', VISIT_READ),
    customerNote,
  ]).map((change) =>
    preparePatchForRecording(CustomizationPatchSchema.parse(change)),
  );
}

/** What every save, review and upgrade does first with the recorded changes. */
export function replayed(chain: readonly CustomizationPatch[], startAt = 0) {
  return compileChain(
    {
      acknowledgement,
      base,
      chain,
      tip: serializeRelease(tip),
      startAt,
    },
    {
      kind: 'processIsolatedCompile',
      heapLimitBytes: 2 * 1024 * 1024 * 1024,
      wallClockLimitMilliseconds: 120_000,
    },
  );
}
