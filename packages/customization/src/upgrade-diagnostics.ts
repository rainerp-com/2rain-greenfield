import type { CustomizationPatchKind } from './patch.js';
import { CHANGE_KINDS, upgradeKindNames } from './change-kinds/index.js';

/** Admission changes independently of the parser. Each entry has a replay fixture. */
export const UPGRADE_PATCH_KINDS: ReadonlySet<string> = new Set([
  'addRatePlanVersion',
  'bindRatePlan',
  'declareLineStock',
  'declareLineFill',
  'declareStructure',
  'declareItemFlow',
  'addTimeEntries',
  'setTimeClockRules',
  'addWorkLog',
  'declareDocumentGeneration',
  'addDateTimeField',
  'addAddressField',
  'addMapPlacement',
  'addMapViewRevision',
  // CHANGE-KIND-SCAFFOLD-1: every descriptor kind replay admits.
  ...upgradeKindNames(CHANGE_KINDS),
  'addRecordTemplateBindingRevision',
  'addReportRevision',
  'addMeasureRevision',
  'addPopupActionRevision',
  'addPresentationRevision',
  'addRecordType',
  'addField',
  'addChoice',
  'addLink',
  'addLineTable',
  'declareLifecycle',
  'extendLifecycle',
  'requireApproval',
  'addLinkedStep',
  'declareDocumentTax',
  'declareDocumentMatch',
  'declareJournalCostObject',
  'declareOpenItemPosting',
  'addPostingRule',
  'endPostingRule',
  'declareResourceBlock',
  'declareResourceEligibility',
  'declareBookingClass',
  'declareBookableResource',
  'declareBookingSlot',
  'addBookingSlotTasks',
  'limitBookingStates',
  'arrangeLayout',
  'addLayoutRevision',
  'saveListView',
  'addValidation',
  'guardMove',
  'addCalculatedDisplayField',
  'addDerivedValue',
  'addMetricCard',
  'addDocumentField',
  'amendSignatureConsent',
  'retireSignatureSlot',
  'addUploadCategory',
  'declareOpenItem',
  'declareOpenItemApplication',
  'declareOpenItemCarryIn',
  'declareCustomerLink',
  'addDocumentTemplateRevision',
  'retireDocumentTemplate',
  'narrowPermission',
  'unNarrowPermission',
  'saveStaffRole',
  'saveWorkflow',
  'saveLogicBlock',
  'removeCompanyRule',
  'changeSet',
] satisfies CustomizationPatchKind[]);

export const UPGRADE_CODES_V1 = Object.freeze({
  RETIRED_TARGET: 'A referenced subject is absent on the destination.',
  MOVED_MEMBER: 'A member or anchor has a different placement.',
  INCOMPATIBLE_TYPE: 'A bound subject has a different contract.',
  INCOMPATIBLE_SCOPE: 'A subject has a different scope.',
  FIELD_COLLISION:
    'A first-party field occupies the proposed tenant field ID or name.',
  ID_COLLISION:
    'A first-party declaration occupies the proposed tenant ID or name.',
  MISSING_BODY: 'A bound artifact body is missing.',
  REMOVED_ACTION: 'A workflow action is absent.',
  CHANGED_ACTION_SIGNATURE: 'A bound workflow action has a different contract.',
  REQUIRED_INPUT_CONCEALED: 'A tenant layout conceals a required input.',
  UNSATISFIABLE_RULE:
    'A destination constraint defeats a tenant validation witness.',
  WORKFLOW_FIXTURE_FAILED:
    'A workflow fixture fails verification under the destination SDK.',
  KIND_NOT_ADMITTED: 'A patch kind has no replay admission.',
  CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE:
    'The recorded source lineage cannot be reproduced.',
  WHOLE_PACKAGE_FAILURE:
    'The package cannot be replayed or the refusal is unclassified.',
});
export type UpgradeCode = keyof typeof UPGRADE_CODES_V1;
export interface ReplayConflict {
  code: UpgradeCode;
  subject: string;
  expected: unknown;
  observed: unknown;
}
export interface EditLocation {
  patchIndex: number;
  patchKind: string;
  memberIndex: number;
  editIndex: number;
  patchId?: string;
}
export type UpgradeFinding = ReplayConflict & Partial<EditLocation>;
export type BlockedEdit = EditLocation & { blockedBy: EditLocation };
export interface ReplayDiagnostics {
  findings: UpgradeFinding[];
  blocked: BlockedEdit[];
}
export interface ReplayOrigin {
  patchId: string;
  differentBase: boolean;
  /** The verified authoring parent at a discontinuity in the original chain. */
  parent?: Record<string, unknown>;
}
export function unadmittedMembers(
  change: unknown,
  memberIndex = 0,
): { kind: string; memberIndex: number }[] {
  if (
    !change ||
    typeof change !== 'object' ||
    !('kind' in change) ||
    typeof change.kind !== 'string'
  )
    return [];
  if (!UPGRADE_PATCH_KINDS.has(change.kind))
    return [{ kind: change.kind, memberIndex }];
  if (
    change.kind === 'changeSet' &&
    'patches' in change &&
    Array.isArray(change.patches)
  )
    return change.patches.flatMap((member, index) =>
      unadmittedMembers(member, index),
    );
  return [];
}

interface LineageSlot {
  readonly fieldId: string;
  readonly label: string;
  readonly consent: {
    readonly consentId: string;
    readonly revision: number;
    readonly locale: string;
    readonly title: string;
    readonly text: string;
  };
}

/** One broken lineage rule, with its sentence on each guarded edge. */
export interface SignatureLineageRefusal {
  readonly rule: 'L1' | 'L2' | 'L3' | 'L4';
  readonly fieldId: string;
  /** The sentence when the edge is a publish (C1-C4). */
  readonly publish: string;
  /** The sentence when the edge is a Roll back (R1, R2; C1/C2 otherwise). */
  readonly rollback: string;
}

function lineageSlots(definition: object | null): LineageSlot[] {
  return (
    (definition as { documentFields?: readonly unknown[] } | null)
      ?.documentFields ?? []
  ).flatMap((value) => {
    const field = value as Partial<LineageSlot> & { type?: unknown };
    return field.type === 'signature' && field.consent && field.fieldId
      ? [field as LineageSlot]
      : [];
  });
}

/**
 * SIGN-SLOT-CUSTOMIZE S1 (design note section 4.1): every guarded edge the
 * live pointer takes, publish (parent to candidate, and live to candidate at
 * activation) and Roll back (live to predecessor), keeps four rules, so they
 * hold along the whole lineage by induction:
 * L1 the same (consentId, revision) keeps the same (locale, title, text);
 * L2 a slot's consentId never changes;
 * L3 a slot's consent revision never goes down;
 * L4 every signature slot of `from` is still in `to`, active or retired.
 * Lifecycle is not read: a Roll back of a retire returns the same consent.
 */
export function signatureLineageRefusal(
  from: object | null,
  to: object,
): SignatureLineageRefusal | null {
  const before = lineageSlots(from);
  const after = new Map(lineageSlots(to).map((slot) => [slot.fieldId, slot]));
  for (const slot of before) {
    const next = after.get(slot.fieldId);
    if (!next) {
      return {
        rule: 'L4',
        fieldId: slot.fieldId,
        publish: `The signature slot “${slot.label}” cannot be deleted because signatures may refer to it; retire it instead.`,
        rollback: `Rolling back would delete the signature slot “${slot.label}”, which signatures may refer to; retire the slot instead.`,
      };
    }
    if (next.consent.consentId !== slot.consent.consentId) {
      const sentence = `The signature slot “${slot.label}” keeps its consent; add a new signature slot for a different consent.`;
      return {
        rule: 'L2',
        fieldId: slot.fieldId,
        publish: sentence,
        rollback: sentence,
      };
    }
    if (next.consent.revision < slot.consent.revision) {
      return {
        rule: 'L3',
        fieldId: slot.fieldId,
        publish: `Consent revision ${String(next.consent.revision)} is lower than the published revision ${String(slot.consent.revision)} of “${slot.consent.title}”; save the change as revision ${String(slot.consent.revision + 1)}.`,
        rollback: `Rolling back would return “${slot.consent.title}” to revision ${String(next.consent.revision)} after revision ${String(slot.consent.revision)} was published; use Change consent wording to save the words you want as a new revision.`,
      };
    }
  }
  const published = new Map(
    before.map(({ consent }) => [
      JSON.stringify([consent.consentId, consent.revision]),
      consent,
    ]),
  );
  for (const slot of after.values()) {
    const { consent } = slot;
    const prior = published.get(
      JSON.stringify([consent.consentId, consent.revision]),
    );
    if (
      prior &&
      JSON.stringify([prior.locale, prior.title, prior.text]) !==
        JSON.stringify([consent.locale, consent.title, consent.text])
    ) {
      const sentence = `Consent revision ${String(prior.revision)} of “${prior.title}” is already published; change the wording with Change consent wording, which saves it as revision ${String(prior.revision + 1)}.`;
      return {
        rule: 'L1',
        fieldId: slot.fieldId,
        publish: sentence,
        rollback: sentence,
      };
    }
  }
  return null;
}
