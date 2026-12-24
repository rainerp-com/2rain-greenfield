import type {
  CustomizationPatch,
  SingleCustomizationPatch,
} from '../../customization/src/patch.js';

/**
 * SIGNIN-KINDS-1: which changes a signed-in person may send for review. The
 * kinds below are what a staff review admits with nothing opened; every other
 * kind waits for a row in `staff_change_admissions`, written only by the
 * installer's `staff open-kinds`. The table is empty until the owner says yes.
 * The database asks the same rows itself (migration 0272): one list, two walls.
 */
export const STAFF_REVIEWABLE: Readonly<Record<string, readonly string[]>> =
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
 * Never opened through the table, not even by the installer's command: a set
 * is judged by its members, a staff role is reviewed alone, and what the owner
 * keeps closed (2026-12-23, Q4). `staff_kind_never_opened` holds the same
 * list. `saveLogicBlock` is the place COMPANY-RULES-1 slice 4 fills with its
 * one shape.
 */
export const STAFF_KINDS_NEVER_OPENED: readonly string[] = Object.freeze([
  'changeSet',
  'saveStaffRole',
  // Automations and calculations.
  'saveWorkflow',
  'saveLogicBlock',
  // Posting rules and tax.
  'addPostingRule',
  'endPostingRule',
  'declareOpenItemPosting',
  'declareDocumentTax',
  // Customer links and their signatures.
  'declareCustomerLink',
  'amendSignatureConsent',
  'retireSignatureSlot',
  // The rest of access.
  'narrowPermission',
  'unNarrowPermission',
  'declarePermissionByName',
]);

/** Owner's Q1 and Q2 (2026-12-23): looks, reports and everyday parts. */
const EVERYDAY_KINDS = [
  'addAddressField',
  'addBoardViewRevision',
  'addCalculatedDisplayField',
  'addCalendarResourceRowsRevision',
  'addCalendarViewRevision',
  'addChoice',
  'addDateTimeField',
  'addDerivedValue',
  'addDocumentField',
  'addDocumentTemplateRevision',
  'addField',
  'addLayoutRevision',
  'addLineTable',
  'addLink',
  'addLinkedStep',
  'addMapPlacement',
  'addMapViewRevision',
  'addMeasureRevision',
  'addMeterReading',
  'addMetricCard',
  'addPopupActionRevision',
  'addPresentationRevision',
  'addRecordTemplateBindingRevision',
  'addRecordType',
  'addReportRevision',
  'addTimeEntries',
  'addTimelineViewRevision',
  'addUploadCategory',
  'addValidation',
  'addWorkLog',
  'arrangeLayout',
  'declareDue',
  'declareLifecycle',
  'extendLifecycle',
  'guardMove',
  'requireApproval',
  'retireDocumentTemplate',
  'saveListView',
  'setTimeClockRules',
] as const;

/** Owner's Q3: each opened only after a full review of its own. */
export const STAFF_KINDS_AFTER_OWN_REVIEW: readonly string[] = Object.freeze([
  'addBookingSlotTasks',
  'addRatePlanVersion',
  'bindRatePlan',
  'declareBookableResource',
  'declareBookingClass',
  'declareBookingSet',
  'declareBookingSlot',
  'declareDocumentGeneration',
  'declareDocumentMatch',
  'declareItemFlow',
  'declareJournalCostObject',
  'declareLabourCost',
  'declareLineFill',
  'declareLineStock',
  'declareOpenItem',
  'declareOpenItemApplication',
  'declareOpenItemCarryIn',
  'declareResourceBlock',
  'declareResourceEligibility',
  'declareStockCosts',
  'declareStructure',
  'limitBookingStates',
]);

/** What the installer's command may name. A new kind is on neither list, so
 * it stays closed until somebody decides (a unit test asks for it). */
export const STAFF_KINDS_OPENABLE: readonly string[] = Object.freeze([
  ...EVERYDAY_KINDS,
  ...STAFF_KINDS_AFTER_OWN_REVIEW,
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

/** Shapes of open kinds that stay closed with the owner's Q4: a button that
 * starts a workflow, and a signature slot. The database holds the same two. */
const closedShape = (member: SingleCustomizationPatch): boolean =>
  (member.kind === 'addPopupActionRevision' &&
    member.target.kind === 'workflowStart') ||
  (member.kind === 'addDocumentField' && member.type === 'signature');

/** Whether every kind in a change was opened; one closed member closes a set. */
export function everyKindOpened(
  change: CustomizationPatch,
  opened: OpenedKinds,
): boolean {
  const members = change.kind === 'changeSet' ? change.patches : [change];
  return (
    members.length > 0 &&
    members.every((member) => opened.has(member.kind) && !closedShape(member))
  );
}

/** A named list, never "any change that happens to need no storage". */
export const reviewableWithoutStorage = (
  change: CustomizationPatch,
  opened: OpenedKinds,
): boolean =>
  WITHOUT_STORAGE_REVIEWABLE.includes(change.kind) ||
  everyKindOpened(change, opened);
