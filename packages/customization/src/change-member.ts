import type { CustomizationPatch } from './patch.js';

/**
 * PUBLISH-SET-1: the plain title of one member of a change set, and the
 * effects its kind always has. A refusal names a member by its index and this
 * title; the set preview lists every member's effects at the top.
 */
export type ChangeSetMember = Extract<
  CustomizationPatch,
  { kind: 'changeSet' }
>['patches'][number];

/** The effects a reviewer must see before reading a long diff. */
export type ChangeSetEffect = 'permission' | 'posting' | 'stock' | 'lifecycle';

export const CHANGE_SET_EFFECTS: readonly ChangeSetEffect[] = Object.freeze([
  'permission',
  'posting',
  'stock',
  'lifecycle',
]);

interface MemberKind {
  readonly phrase: string;
  /** Effects the kind always has, whatever the diff shows. */
  readonly effects?: readonly ChangeSetEffect[];
}

const POSTING = ['posting'] as const;
const STOCK = ['stock'] as const;
const LIFECYCLE = ['lifecycle'] as const;

/**
 * Every member kind, so a kind added to the schema without a title and its
 * effects fails to compile here.
 */
const MEMBER_KINDS: Readonly<Record<ChangeSetMember['kind'], MemberKind>> = {
  declareJournalCostObject: {
    phrase: 'Posts a cost object to the journal',
    effects: POSTING,
  },
  declareResourceBlock: { phrase: 'Plans a resource' },
  declareResourceEligibility: { phrase: 'Sets who a resource may serve' },
  declareBookingClass: { phrase: 'Makes a record type reservable' },
  declareBookableResource: { phrase: 'Makes a resource bookable' },
  declareBookingSlot: { phrase: 'Adds a booking slot' },
  addBookingSlotTasks: { phrase: 'Adds tasks to a booking slot' },
  limitBookingStates: {
    phrase: 'Limits the stages a booking holds in',
    effects: LIFECYCLE,
  },
  addRatePlanVersion: { phrase: 'Adds a price plan version' },
  bindRatePlan: { phrase: 'Binds a price plan' },
  declareLineStock: { phrase: 'Moves stock from lines', effects: STOCK },
  declareLineFill: { phrase: 'Fills lines from a list', effects: STOCK },
  declareStructure: { phrase: 'Lets lines contain a list', effects: STOCK },
  declareItemFlow: { phrase: 'Declares an item flow', effects: STOCK },
  addTimeEntries: { phrase: 'Adds time entries' },
  setTimeClockRules: { phrase: 'Sets time clock rules' },
  addWorkLog: { phrase: 'Adds a work log' },
  declareDocumentGeneration: { phrase: 'Adds a button that makes a record' },
  declareOpenItem: { phrase: 'Tracks open amounts', effects: POSTING },
  declareOpenItemApplication: {
    phrase: 'Applies payments to open amounts',
    effects: POSTING,
  },
  declareOpenItemCarryIn: {
    phrase: 'Carries in opening amounts',
    effects: POSTING,
  },
  addDateTimeField: { phrase: 'Adds a date and time field' },
  addAddressField: { phrase: 'Adds an address field' },
  addMapPlacement: { phrase: 'Places records on a map' },
  addMapViewRevision: { phrase: 'Changes a map view' },
  addBoardViewRevision: { phrase: 'Changes a board view' },
  addCalendarViewRevision: { phrase: 'Changes a calendar view' },
  addCalendarResourceRowsRevision: { phrase: 'Changes calendar rows' },
  addTimelineViewRevision: { phrase: 'Changes a timeline view' },
  declareBookingSet: { phrase: 'Books a set of resources together' },
  addRecordTemplateBindingRevision: { phrase: 'Binds a record template' },
  addReportRevision: { phrase: 'Changes a report' },
  addMeasureRevision: { phrase: 'Changes a measure' },
  addDerivedValue: { phrase: 'Adds a calculated value' },
  addRecordType: { phrase: 'Adds the record type' },
  addField: { phrase: 'Adds the field' },
  addChoice: { phrase: 'Adds the choice' },
  addLink: { phrase: 'Adds the link' },
  addLineTable: { phrase: 'Adds lines' },
  declareLifecycle: { phrase: 'Declares stages', effects: LIFECYCLE },
  extendLifecycle: { phrase: 'Adds a stage', effects: LIFECYCLE },
  requireApproval: { phrase: 'Requires approval', effects: LIFECYCLE },
  addLinkedStep: {
    phrase: 'Adds a linked step between records',
    effects: LIFECYCLE,
  },
  declareDocumentTax: { phrase: 'Taxes a document', effects: POSTING },
  declareDocumentMatch: { phrase: 'Matches documents', effects: POSTING },
  declareOpenItemPosting: {
    phrase: 'Posts a document to the ledger',
    effects: POSTING,
  },
  arrangeLayout: { phrase: 'Arranges a layout' },
  saveListView: { phrase: 'Saves the list view' },
  declareCustomerLink: { phrase: 'Adds the customer link' },
  addDocumentTemplateRevision: { phrase: 'Changes the document template' },
  retireDocumentTemplate: { phrase: 'Retires a document template' },
  addDocumentField: { phrase: 'Adds the document field' },
  amendSignatureConsent: { phrase: 'Amends a signature consent' },
  retireSignatureSlot: { phrase: 'Retires a signature slot' },
  addUploadCategory: { phrase: 'Adds the upload category' },
  addMetricCard: { phrase: 'Adds the metric card' },
};

const LABEL_PATHS: readonly (readonly string[])[] = [
  ['label'],
  ['title'],
  ['option'],
  ['field', 'label'],
  ['label', 'text'],
  ['ratePlan', 'id'],
];

function labelOf(member: unknown): string | null {
  for (const path of LABEL_PATHS) {
    let value: unknown = member;
    for (const key of path)
      value =
        typeof value === 'object' && value !== null
          ? (value as Record<string, unknown>)[key]
          : undefined;
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return null;
}

/** Kinds a set refuses in this version, so their refusal still reads plainly. */
const REFUSED_IN_SETS: Readonly<Record<string, string>> = {
  addCalculatedDisplayField: 'Adds a calculated display',
  addValidation: 'Adds a validation',
  guardMove: 'Adds a rule on an action',
  narrowPermission: 'Restricts an action to a role',
  unNarrowPermission: 'Lifts an action restriction',
};

/** "Adds the field “Due date”", or the kind's phrase alone. */
export function changeMemberTitle(member: { readonly kind: string }): string {
  const phrase =
    MEMBER_KINDS[member.kind as ChangeSetMember['kind']]?.phrase ??
    REFUSED_IN_SETS[member.kind] ??
    `Changes ${member.kind}`;
  const label = labelOf(member);
  return label ? `${phrase} “${label}”` : phrase;
}

/** The effects a member's kind always has. */
export function changeMemberKindEffects(member: {
  readonly kind: string;
}): readonly ChangeSetEffect[] {
  return MEMBER_KINDS[member.kind as ChangeSetMember['kind']]?.effects ?? [];
}
