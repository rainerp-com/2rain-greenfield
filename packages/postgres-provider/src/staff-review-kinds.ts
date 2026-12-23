import type { CustomizationPatch } from '../../customization/src/patch.js';

/**
 * SIGNIN-KINDS-1: which changes a signed-in person may send for review. The
 * kinds below are what a staff review admits with nothing opened; every other
 * kind waits for a row in `staff_change_admissions`, written only by the
 * installer's `staff open-kinds`. The table is empty until the owner says yes.
 * The database asks the same rows itself (migration 0282): one list, two walls.
 */
const STAFF_REVIEWABLE: Readonly<Record<string, readonly string[]>> =
  Object.freeze({
    visualBuilder: Object.freeze([
      'addField',
      'changeSet',
      'saveStaffRole',
      'requireApproval',
    ]),
    conversationalAi: Object.freeze([
      'changeSet',
      'saveStaffRole',
      'requireApproval',
    ]),
  });

/**
 * APPROVAL-FORM-2: the only kinds a staff review admits without storage while
 * nothing is opened; `staff_reviewable_without_storage` holds the same list.
 */
const WITHOUT_STORAGE_REVIEWABLE: readonly string[] = Object.freeze([
  'saveStaffRole',
  'requireApproval',
]);

/**
 * Never opened through the table: a set is judged by its members, a staff role
 * is reviewed alone, and a workflow is not a staff review. `saveLogicBlock` is
 * the place COMPANY-RULES-1 slice 4 fills with its one shape.
 */
export const STAFF_KINDS_NEVER_OPENED: readonly string[] = Object.freeze([
  'changeSet',
  'saveLogicBlock',
  'saveStaffRole',
  'saveWorkflow',
]);

/** The kinds opened for this customer, as the database's reader returned them. */
export type OpenedKinds = ReadonlySet<string>;

export const openedKinds = (kinds: readonly string[] | null | undefined) =>
  new Set(
    (kinds ?? []).filter((kind) => !STAFF_KINDS_NEVER_OPENED.includes(kind)),
  ) as OpenedKinds;

/** Whether a saved change of this kind and channel may be reviewed at all. */
export function staffReviewAdmits(
  record: { readonly channel: string; readonly kind: string },
  opened: OpenedKinds,
): boolean {
  const base = STAFF_REVIEWABLE[record.channel];
  return !!base && (base.includes(record.kind) || opened.has(record.kind));
}

/** Whether every kind in a change was opened; one closed member closes a set. */
export function everyKindOpened(
  change: CustomizationPatch,
  opened: OpenedKinds,
): boolean {
  const members = change.kind === 'changeSet' ? change.patches : [change];
  return members.length > 0 && members.every(({ kind }) => opened.has(kind));
}

/** A named list, never "any change that happens to need no storage". */
export const reviewableWithoutStorage = (
  change: CustomizationPatch,
  opened: OpenedKinds,
): boolean =>
  WITHOUT_STORAGE_REVIEWABLE.includes(change.kind) ||
  everyKindOpened(change, opened);
