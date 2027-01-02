import type { CustomizationPatch, CustomizationPatchKind } from './patch.js';

/**
 * PUBLISH-SET-1: the plain title of one member of a change set, and the
 * effects its kind always has. A refusal names a member by its index and this
 * title; the set preview lists every member's effects at the top.
 */
export type ChangeSetMember = Extract<
  CustomizationPatch,
  { kind: 'changeSet' }
>['patches'][number];

/**
 * The effects a reviewer must see before reading a long diff. `price`
 * (orchestrator ruling 2, PUBLISH-SET-1 review M3): price and customer
 * access: rate plans, billing and document-generation buttons, documents,
 * signatures and links a customer outside the company sees or is charged by.
 */
export type ChangeSetEffect =
  'permission' | 'posting' | 'stock' | 'lifecycle' | 'price';

export const CHANGE_SET_EFFECTS: readonly ChangeSetEffect[] = Object.freeze([
  'permission',
  'posting',
  'stock',
  'lifecycle',
  'price',
]);

const NONE = [] as const;
const PERMISSION = ['permission'] as const;
const POSTING = ['posting'] as const;
const STOCK = ['stock'] as const;
const LIFECYCLE = ['lifecycle'] as const;
const PRICE = ['price'] as const;

/**
 * PUBLISH-SET-1 review M3 (orchestrator ruling 3): the effects every change
 * kind always has, whatever the diff shows, for EVERY kind (`[]` is an
 * explicit "none by its kind", never a missing entry). The record type makes
 * a new kind without an entry fail to compile; `changeKindEffects` names a
 * kind it meets without one, and a unit test walks every kind.
 */
const KIND_EFFECTS: Readonly<
  Record<CustomizationPatchKind, readonly ChangeSetEffect[]>
> = {
  declareLiveChange: NONE,
  declareResourceBlock: NONE,
  declareResourceEligibility: NONE,
  declareBookingClass: NONE,
  declareBookableResource: NONE,
  declareBookingSlot: NONE,
  addBookingSlotTasks: NONE,
  limitBookingStates: LIFECYCLE,
  addRatePlanVersion: PRICE,
  bindRatePlan: PRICE,
  declareLineStock: STOCK,
  declareLineFill: STOCK,
  declareStructure: STOCK,
  declareItemFlow: STOCK,
  addTimeEntries: NONE,
  setTimeClockRules: NONE,
  addWorkLog: NONE,
  // A button that makes a record: it can bill or collect from a customer.
  declareDocumentGeneration: PRICE,
  addDateTimeField: NONE,
  addAddressField: NONE,
  addMapPlacement: NONE,
  // A record type brings its own create, read and change permissions.
  addRecordType: PERMISSION,
  addField: NONE,
  addChoice: NONE,
  addLink: NONE,
  addLineTable: NONE,
  declareLifecycle: LIFECYCLE,
  extendLifecycle: LIFECYCLE,
  // OWNER-APPROVER-1: it also decides whose approval counts.
  requireApproval: ['permission', 'lifecycle'],
  addLinkedStep: LIFECYCLE,
  // Tax posts, and is what a customer is charged.
  declareDocumentTax: ['posting', 'price'],
  declareDocumentMatch: POSTING,
  declareJournalCostObject: POSTING,
  declareOpenItemPosting: POSTING,
  arrangeLayout: NONE,
  addLayoutRevision: NONE,
  addMapViewRevision: NONE,
  addPopupActionRevision: NONE,
  addPresentationRevision: NONE,
  addBoardViewRevision: NONE,
  addCalendarViewRevision: NONE,
  addCalendarResourceRowsRevision: NONE,
  addTimelineViewRevision: NONE,
  addWorkPlan: NONE,
  declareBookingSet: NONE,
  addRecordTemplateBindingRevision: NONE,
  addReportRevision: NONE,
  addMeasureRevision: NONE,
  saveListView: NONE,
  addValidation: NONE,
  guardMove: LIFECYCLE,
  addCalculatedDisplayField: NONE,
  addDerivedValue: NONE,
  addMetricCard: NONE,
  // Documents and signatures a customer sees and signs.
  addDocumentField: PRICE,
  amendSignatureConsent: PRICE,
  retireSignatureSlot: PRICE,
  addUploadCategory: NONE,
  declareOpenItem: POSTING,
  declareOpenItemApplication: POSTING,
  declareOpenItemCarryIn: POSTING,
  // POSTING-RULES-1: an owner's own rule posts and reverses on named steps.
  addPostingRule: POSTING,
  endPostingRule: POSTING,
  // Access for a customer outside the company.
  declareCustomerLink: PRICE,
  addDocumentTemplateRevision: PRICE,
  retireDocumentTemplate: PRICE,
  narrowPermission: PERMISSION,
  unNarrowPermission: PERMISSION,
  // LABOUR-COST-1: who may use a record type's permissions changes.
  declarePermissionByName: PERMISSION,
  // LABOUR-COST-2: two permissions given by name only.
  declareLabourCost: PERMISSION,
  // SERVICE-DUE-1: a check on readings, and what is shown as due.
  addMeterReading: NONE,
  declareDue: NONE,
  // HISTORY-1: what a record's page shows of its own changes.
  declareChangeHistory: NONE,
  // GOING-OUT-1: a word before the yes, never a refusal.
  declareFarDates: NONE,
  // TOTALS-RULE-1: a rule about what may be saved; nobody may do more.
  declareTakenLimit: NONE,
  declareMatching: NONE,
  declareRowRule: NONE,
  // ROUTES-3: what a list works out; no record is written.
  declarePlacePlan: NONE,
  declareLoadLimits: NONE,
  // IMPORT-FILE-1: whoever may add one record may add several from a file.
  declareFileImport: NONE,
  // SCAN-1: whoever may edit a record may put a code on it.
  declareRecordCodes: NONE,
  // EXPLAIN-1: a rule only finds rows; it gives and changes nothing.
  declareOddRule: NONE,
  // COPY-RECORD-1: whoever may add a record may start from one that is there.
  declareRecordCopy: NONE,
  // PARTNER-CODES-1: how records of a type are found, under its own rights.
  declarePartnerCodes: NONE,
  // OTHER-NAMES-1: likewise; the list it makes has rights of its own.
  declareOtherNames: NONE,
  declareRecordTree: NONE,
  declareNewBeside: NONE,
  declareReadyBefore: NONE,
  // BUDGET-CHARTS-1: what the income statement compares with.
  declareBudget: NONE,
  // NUMBER-OWN-1: who fills one text field, and what records are called by.
  declareNumbering: NONE,
  // SEND-MAIL-1: a document may leave the company, as with a customer link.
  declareDocumentEmail: PRICE,
  // FREIGHT-COST-1: two permissions given by name only, and a new posting.
  declareStockCosts: POSTING,
  // REPEAT-BILL-1: when an invoice is drafted, never an amount.
  declarePreparedBills: PRICE,
  // BUY-FROM-LIST-1: drafts a person confirms, with the rights they have.
  declareBuyingOrders: NONE,
  // SALES-TAX-T7A: what a journal by hand must say before it posts.
  declareJournalTax: POSTING,
  declareResultMark: POSTING,
  // BOOKS-MONTH-1: pages where a person makes drafts, pays and reads, with
  // the rights they have.
  declareNoBillYet: NONE,
  declareMonthlyBooks: NONE,
  declareEnginePart: NONE,
  // BOOKS-START-1: it does nothing until a person who may do each act says yes.
  declareReadySet: NONE,
  declareOwnCompanyBills: NONE,
  // SMALL-GAPS-271: a figure on a page; nothing is posted.
  declareOrderedCost: NONE,
  declareMadePlan: NONE,
  // DEMAND-1: numbers a person keeps; nothing is ordered by them alone.
  declareExpectedNeed: NONE,
  declareCostPlan: NONE,
  // JOB-RIGHT-1: what may still be changed or archived, and when.
  declareKeptWhile: LIFECYCLE,
  declareClockStages: LIFECYCLE,
  declareClockStart: LIFECYCLE,
  declareClockAsks: LIFECYCLE,
  declareCostLines: LIFECYCLE,
  declareTimeCorrections: PERMISSION,
  declareDayClock: PERMISSION,
  // MONEY-ASKS-1: more than the price is refused, or shown.
  declareHeldMoney: LIFECYCLE,
  declareKeptLinks: LIFECYCLE,
  declareLinkLater: LIFECYCLE,
  // READ-SCOPE-1: what a role of the company does not see.
  declareRoleReads: PERMISSION,
  // FIRST-PAGE-1: what a role meets first, and when a stage is late.
  declareFirstPage: NONE,
  // It opens nothing, but says what a customer may one day see.
  declareOutsideView: PRICE,
  declareOutsidePage: PRICE,
  declareOutsideForm: PRICE,
  // MENU-COUNT-1: a number each person may read already.
  declareMenuCount: NONE,
  declareMenu: NONE,
  // OUTSIDE-1, E: what words of a record are due to go, and when.
  declareErasing: LIFECYCLE,
  // SCREENS-UPGRADE-1: colours and spacing; no record, right or figure.
  declareCompanyLook: NONE,
  declareStepDeadline: NONE,
  declareFollower: NONE,
  // LOOKUP-KEEP-1: what an amount is when nobody typed one.
  declareStartingValue: PRICE,
  // CUSTOMER-TERMS-1: when an invoice is due, never an amount.
  declareDueTerms: PRICE,
  saveStaffRole: PERMISSION,
  saveWorkflow: LIFECYCLE,
  saveLogicBlock: NONE,
  // COMPANY-RULES-1: the action does less from then on.
  removeCompanyRule: LIFECYCLE,
  // A set's effects are its members' own.
  changeSet: NONE,
};

/**
 * Every member kind, so a kind added to the schema without a title fails to
 * compile here.
 */
const MEMBER_KINDS: Readonly<Record<ChangeSetMember['kind'], string>> = {
  guardMove: 'Adds a rule on an action',
  addPopupActionRevision: 'Adds a button',
  addPresentationRevision: 'Changes how values are shown',
  declareJournalCostObject: 'Posts a cost object to the journal',
  declareResourceBlock: 'Plans a resource',
  declareResourceEligibility: 'Sets who a resource may serve',
  declareBookingClass: 'Makes a record type reservable',
  declareBookableResource: 'Makes a resource bookable',
  declareBookingSlot: 'Adds a booking slot',
  addBookingSlotTasks: 'Adds tasks to a booking slot',
  limitBookingStates: 'Limits the stages a booking holds in',
  addRatePlanVersion: 'Adds a price plan version',
  bindRatePlan: 'Binds a price plan',
  declareLineStock: 'Moves stock from lines',
  declareLineFill: 'Fills lines from a list',
  declareStructure: 'Lets lines contain a list',
  declareItemFlow: 'Declares an item flow',
  addTimeEntries: 'Adds time entries',
  setTimeClockRules: 'Sets time clock rules',
  addWorkLog: 'Adds a work log',
  declareDocumentGeneration: 'Adds a button that makes a record',
  declareOpenItem: 'Tracks open amounts',
  declareOpenItemApplication: 'Applies payments to open amounts',
  declareOpenItemCarryIn: 'Carries in opening amounts',
  addPostingRule: 'Adds a posting rule',
  endPostingRule: 'Ends a posting rule',
  addDateTimeField: 'Adds a date and time field',
  addAddressField: 'Adds an address field',
  addMapPlacement: 'Places records on a map',
  addMapViewRevision: 'Changes a map view',
  addBoardViewRevision: 'Changes a board view',
  addCalendarViewRevision: 'Changes a calendar view',
  addCalendarResourceRowsRevision: 'Changes calendar rows',
  addTimelineViewRevision: 'Changes a timeline view',
  addWorkPlan: 'Plans work day by day',
  declareBookingSet: 'Books a set of resources together',
  addRecordTemplateBindingRevision: 'Binds a record template',
  addReportRevision: 'Changes a report',
  addMeasureRevision: 'Changes a measure',
  addDerivedValue: 'Adds a calculated value',
  addRecordType: 'Adds the record type',
  addField: 'Adds the field',
  addChoice: 'Adds the choice',
  addLink: 'Adds the link',
  addLineTable: 'Adds lines',
  declareLifecycle: 'Declares stages',
  extendLifecycle: 'Adds a stage',
  requireApproval: 'Requires approval',
  addLinkedStep: 'Adds a linked step between records',
  declareDocumentTax: 'Taxes a document',
  declareDocumentMatch: 'Matches documents',
  declareOpenItemPosting: 'Posts a document to the ledger',
  arrangeLayout: 'Arranges a layout',
  saveListView: 'Saves the list view',
  declareCustomerLink: 'Adds the customer link',
  addDocumentTemplateRevision: 'Changes the document template',
  retireDocumentTemplate: 'Retires a document template',
  addDocumentField: 'Adds the document field',
  amendSignatureConsent: 'Amends a signature consent',
  retireSignatureSlot: 'Retires a signature slot',
  addUploadCategory: 'Adds the upload category',
  addMetricCard: 'Adds the metric card',
  declarePermissionByName:
    'Gives a record type only to roles that name it, or to all again',
  declareLabourCost: 'Adds pay rates and labour cost',
  addMeterReading: 'Reads a meter',
  declareDue: 'Says when it is due again',
  declareNumbering: 'Numbers records by themselves',
  declarePreparedBills: 'Says when invoices are prepared',
  declareBuyingOrders: 'Makes orders from the buying list',
  declareJournalTax: 'Names the tax of a journal line',
  declareResultMark: 'Keeps income and costs apart by a list of your own',
  declareNoBillYet: 'Says what is expected',
  declareMonthlyBooks: 'Adds a part to the monthly books',
  declareEnginePart: 'Adds a part to a page, or takes it off',
  declareReadySet: 'Saves a ready-made set, or takes it off',
  declareOwnCompanyBills: 'Makes bills between your own companies',
  declareOrderedCost: 'Counts what is ordered beside the cost',
  declareMadePlan: 'Plans what open orders still need to be made and bought',
  declareExpectedNeed: 'Says what is likely to come',
  declareCostPlan: 'Keeps what a record was planned to cost',
  declareDocumentEmail: 'Sends a document by email',
  declareStockCosts: 'Lets a bill’s costs be added to stock',
  declareStartingValue: 'Says what a field starts as',
  declareKeptWhile: 'Keeps what was agreed as it is',
  declareClockStages: 'Limits where a clock may start',
  declareClockStart: 'Says how a clock starts',
  declareClockAsks: 'Says what a clock asks',
  declareCostLines: 'Says what goes into the cost of what is made',
  declareTimeCorrections: 'Lets named people correct time',
  declareDayClock: 'Adds a clock for the whole day',
  declareHeldMoney: 'Says whether held money is part of the price',
  declareKeptLinks: 'Lets a record end while old ones keep it',
  declareLinkLater: 'Lets a link change on a saved record',
  declareChangeHistory: 'Lists the changes on a record’s page',
  declareFarDates: 'Says how far away a date may be',
  declareTakenLimit: 'Limits what other records take from a record',
  declareMatching: 'Says what a match with the bank may miss',
  declareRowRule: 'Says what is made of a row of a list',
  declarePlacePlan: 'Works out the order and times of work at a place',
  declareLoadLimits: 'Says what fits on what',
  declareFileImport: 'Lets a list take a file of records',
  declareRecordCodes: 'Lets records have codes to scan',
  declareOddRule: 'Says which entries are worth a look',
  declareRecordCopy: 'Lets a record be copied with its lines',
  declarePartnerCodes: 'Finds things by the codes of a partner',
  declareOtherNames: 'Finds records by other names',
  declareRecordTree: 'Lets records stand in a tree',
  declareNewBeside: 'Lets a record be added from the form that links to it',
  declareReadyBefore: 'Holds a step back until a list is empty',
  declareBudget: 'Compares the income statement with a budget',
  declareRoleReads: 'Says what a role does not see',
  declareFirstPage: 'Makes a page of your own',
  declareOutsideView: 'Says what outsiders may see of a record type',
  declareOutsidePage: 'Makes a page for people outside the company',
  declareOutsideForm: 'Says what outsiders may ask for and send',
  declareMenuCount: 'Sets the number beside an entry of the menu',
  declareMenu: 'Arranges the menu',
  declareErasing: 'Says how long words and files of a record are kept',
  declareCompanyLook: 'Changes how the application looks',
  declareStepDeadline: 'Says by when a stage must be done',
  declareDueTerms: 'Says when an invoice or bill is due',
  declareFollower: 'Makes a record that follows',
};

const LABEL_PATHS: readonly (readonly string[])[] = [
  ['label'],
  ['title'],
  ['option'],
  ['field', 'label'],
  ['label', 'text'],
  ['ratePlan', 'id'],
  ['rule', 'message'],
  ['role', 'label'],
  ['block', 'label'],
  ['workflow', 'workflowId'],
  ['message'],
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
const REFUSED_IN_SETS: Readonly<
  Record<Exclude<CustomizationPatchKind, ChangeSetMember['kind']>, string>
> = {
  addLayoutRevision: 'Arranges a page',
  saveStaffRole: 'Makes or changes a staff role',
  saveWorkflow: 'Makes or changes a workflow',
  saveLogicBlock: 'Makes or changes a program of your own',
  changeSet: 'Makes several changes together',
  declareLiveChange: 'Changes, or ends from today, an earlier change',
  addCalculatedDisplayField: 'Adds a calculated display',
  addValidation: 'Adds a validation',
  narrowPermission: 'Restricts an action to a role',
  unNarrowPermission: 'Lifts an action restriction',
  removeCompanyRule: 'Takes off a program of your own',
};

/**
 * BATCH-249A (HOLD-EDIT-1 review I9): an `extendLifecycle` member is titled
 * by what it carries, so a change that only says what actions mean, or only
 * what they do to held stock, is not titled "Adds a stage".
 */
function lifecyclePhrase(member: { readonly kind: string }): string | null {
  if (member.kind !== 'extendLifecycle') return null;
  const m = member as {
    readonly states?: readonly unknown[];
    readonly transitions?: readonly unknown[];
    readonly meanings?: readonly unknown[];
    readonly asking?: readonly unknown[];
    readonly stock?: unknown;
    readonly editableIn?: readonly unknown[];
  };
  if ((m.states?.length ?? 0) + (m.transitions?.length ?? 0) > 0) return null;
  if (m.asking?.length) return 'Says what actions ask for';
  if (m.meanings?.length)
    return m.stock === undefined
      ? 'Says what actions mean'
      : 'Says what actions mean and what they do to held stock';
  if (m.stock === undefined)
    return m.editableIn ? 'Opens more stages for editing' : null;
  return 'Changes what actions do to held stock';
}

/** UNIT-STOCK-2: a booking role's stock setting, or null for its Tasks. */
function slotStockPhrase(member: { readonly kind: string }): string | null {
  if (member.kind !== 'addBookingSlotTasks') return null;
  const choices = (member as { readonly choices?: object }).choices;
  if (!choices || !('stock' in choices)) return null;
  return choices.stock === null
    ? 'Stops moving stock with a booking role'
    : 'Moves stock with a booking role';
}

/** BOOKING-EDGES-1: which dates a role's Hold starts from; or null. */
function slotPeriodPhrase(member: { readonly kind: string }): string | null {
  if (member.kind !== 'addBookingSlotTasks') return null;
  const choices = (member as { readonly choices?: object }).choices;
  if (!choices || !('period' in choices)) return null;
  return choices.period === null
    ? 'Stops taking the hours of a booking role from the record'
    : 'Takes the hours of a booking role from the record’s dates';
}

/** UNIT-EXCHANGE-1: a booking role's exchange, or null for its other choices. */
function slotExchangePhrase(member: { readonly kind: string }): string | null {
  if (member.kind !== 'addBookingSlotTasks') return null;
  const choices = (member as { readonly choices?: object }).choices;
  if (!choices || !('exchange' in choices)) return null;
  return choices.exchange === null
    ? 'Stops the exchange of a booked record'
    : 'Lets a booked record be exchanged for another';
}

/** HIRE-CORRECT-1: whether a role's hand-overs and returns can be put right;
 * or null. */
function slotCorrectionsPhrase(member: {
  readonly kind: string;
}): string | null {
  if (member.kind !== 'addBookingSlotTasks') return null;
  const choices = (member as { readonly choices?: object }).choices;
  if (!choices || !('corrections' in choices)) return null;
  return choices.corrections === null
    ? 'Stops the correction of a hand-over or return'
    : 'Lets a recorded hand-over or return be corrected';
}

/** LOST-UNIT-1B: whether what a role books can be reported lost; or null. */
function slotLossesPhrase(member: { readonly kind: string }): string | null {
  if (member.kind !== 'addBookingSlotTasks') return null;
  const choices = (member as { readonly choices?: object }).choices;
  if (!choices || !('losses' in choices)) return null;
  return choices.losses === null
    ? 'Stops the report that a booked record is lost'
    : 'Lets a booked record be reported lost';
}

/** GOING-OUT-1: a hand-over after the booked end, with a new one; or null. */
function slotLatePhrase(member: { readonly kind: string }): string | null {
  if (member.kind !== 'addBookingSlotTasks') return null;
  const choices = (member as { readonly choices?: object }).choices;
  if (!choices || !('late' in choices)) return null;
  return choices.late === null
    ? 'Stops the hand-over after the booked end'
    : 'Lets a booked record be handed over after its booked end, with a new end';
}

/** PICK-1: what of a booking is asked, and when it is firm; or null. */
function slotMakingPhrase(member: { readonly kind: string }): string | null {
  if (member.kind !== 'addBookingSlotTasks') return null;
  const choices = (member as { readonly choices?: object }).choices;
  if (!choices || !('making' in choices)) return null;
  return choices.making === null
    ? 'Asks for everything again when something is booked'
    : 'Changes what is asked when something is booked';
}

/** HIRE-CORRECT-1: a booking role's change of dates; or null. */
function slotDatesPhrase(member: { readonly kind: string }): string | null {
  if (member.kind !== 'addBookingSlotTasks') return null;
  const choices = (member as { readonly choices?: object }).choices;
  if (!choices || !('dates' in choices)) return null;
  return choices.dates === null
    ? 'Takes the change of dates off a booking role'
    : 'Lets the dates of a booking be changed on its page';
}

/** PAUSE-RENT-1: a booking role's down time, or null for its other choices. */
function slotPausePhrase(member: { readonly kind: string }): string | null {
  if (member.kind !== 'addBookingSlotTasks') return null;
  const choices = (member as { readonly choices?: object }).choices;
  if (!choices || !('downTime' in choices)) return null;
  return choices.downTime === null
    ? 'Stops recording when a booked record did not work'
    : 'Records when a booked record did not work, and does not charge it';
}

/** PAUSE-RENT-1: whether a booking role's charge can stop before the return. */
function slotStopPhrase(member: { readonly kind: string }): string | null {
  if (member.kind !== 'addBookingSlotTasks') return null;
  const choices = (member as { readonly choices?: object }).choices;
  if (!choices || !('chargeStop' in choices)) return null;
  return choices.chargeStop === null
    ? 'No longer lets a charge stop before the return'
    : 'Lets a charge stop before the booked record is back';
}

/** RENT-STOPS-1: whether what a role books is collected before its return. */
function slotMomentsPhrase(member: { readonly kind: string }): string | null {
  if (member.kind !== 'addBookingSlotTasks') return null;
  const choices = (member as { readonly choices?: object }).choices;
  if (!choices || !('moments' in choices)) return null;
  return choices.moments === null
    ? 'No longer records that a booked record was collected'
    : 'Records that a booked record was collected before it is back';
}

/** LINKED-STEP-MOVE-2 (review N2): a member that takes a step off says so. */
function linkedStepPhrase(member: { readonly kind: string }): string | null {
  if (member.kind !== 'addLinkedStep') return null;
  const { remove, opens, operation } = member as {
    readonly remove?: unknown;
    readonly opens?: unknown;
    readonly operation?: unknown;
  };
  // GREEN-TAG-1: a step that opens a record of another type.
  if (opens) return 'Makes a step open a linked record';
  if (remove !== true) return null;
  return operation
    ? 'Stops a step from opening a linked record'
    : 'Takes off a linked step between records';
}

/** INVOICE-WORDS-1: words on a live button add no button and bill nothing. */
function wordsPhrase(member: { readonly kind: string }): string | null {
  const { target } = member as {
    readonly target?: { readonly kind?: unknown; readonly words?: unknown };
  };
  if (member.kind !== 'declareDocumentGeneration') return null;
  // SMALL-GAPS-275: nor does the list of what is ready to bill.
  if (target?.kind === 'ready')
    return (target as { readonly states?: readonly unknown[] }).states?.length
      ? 'Says what is ready to bill with'
      : 'Takes from the list “Ready to bill” what is billed by';
  // PICK-1: nor does saying who types the day of a bill.
  if (target?.kind === 'dated')
    return (target as { readonly day?: unknown }).day === null
      ? 'Lets somebody type the day of a bill made with'
      : 'Gives a bill the day on which it is made with';
  if (target?.kind === 'condition')
    return (target as { readonly facts?: readonly unknown[] }).facts?.length
      ? 'Says when a button is there on'
      : 'Takes the condition off a button on';
  // OUTSIDE-1-A5: nor does saying what the answers it copies become.
  if (target?.kind === 'answers')
    return 'Says what the choices become that a button copies from';
  // OUTSIDE-1-A6: nor does saying which files go along.
  if (target?.kind === 'files')
    return (target as { readonly files?: readonly unknown[] }).files?.length
      ? 'Says which files go along with a button on'
      : 'Takes no files along any more with a button on';
  // STAGE-BILLS-1: nor does saying what its lines are.
  if (target?.kind === 'rules') return 'Says how the lines are billed of';
  if (target?.kind === 'takeBack')
    return 'Adds a button that undoes a press on';
  if (target?.kind === 'moveLines')
    return 'Adds a button that moves chosen lines of';
  if (target?.kind !== 'words') return null;
  return target.words === null
    ? 'Takes the words off the invoice lines of'
    : 'Changes the words on the invoice lines of';
}

/** KIND-COUNT-1: what a role asks for by kind, or null for its other choices. */
function slotKindPhrase(member: { readonly kind: string }): string | null {
  if (member.kind !== 'addBookingSlotTasks') return null;
  const choices = (member as { readonly choices?: object }).choices;
  if (!choices || !('byKind' in choices)) return null;
  return choices.byKind === null
    ? 'Stops asking for what is booked by its kind'
    : 'Lets what is booked be asked for by its kind';
}

/** "Adds the field “Due date”", or the kind's phrase alone. */
export function changeMemberTitle(member: { readonly kind: string }): string {
  const phrase =
    lifecyclePhrase(member) ??
    slotStockPhrase(member) ??
    slotPeriodPhrase(member) ??
    slotExchangePhrase(member) ??
    slotDatesPhrase(member) ??
    slotLatePhrase(member) ??
    slotMakingPhrase(member) ??
    slotCorrectionsPhrase(member) ??
    slotLossesPhrase(member) ??
    slotPausePhrase(member) ??
    slotStopPhrase(member) ??
    slotKindPhrase(member) ??
    slotMomentsPhrase(member) ??
    linkedStepPhrase(member) ??
    wordsPhrase(member) ??
    (Object.hasOwn(MEMBER_KINDS, member.kind)
      ? MEMBER_KINDS[member.kind as ChangeSetMember['kind']]
      : undefined) ??
    (REFUSED_IN_SETS as Readonly<Record<string, string>>)[member.kind] ??
    `Changes ${member.kind}`;
  const label = labelOf(member);
  return label ? `${phrase} “${label}”` : phrase;
}

/**
 * The effects a change kind always has, or null when the table has no entry
 * for the kind (the preview then says so by name; never "no effect").
 */
export function changeKindEffects(
  kind: string,
): readonly ChangeSetEffect[] | null {
  return Object.hasOwn(KIND_EFFECTS, kind)
    ? KIND_EFFECTS[kind as CustomizationPatchKind]
    : null;
}

/**
 * The effects a member always has: its kind's ([] when its kind has no
 * entry), plus `stock` for an `extendLifecycle` that carries the owner's
 * stock answer (BATCH-249A, HOLD-EDIT-1 review I9), and `stock` and
 * `permission` for a booking role's stock setting (UNIT-STOCK-2) or exchange
 * (UNIT-EXCHANGE-1), or its corrections, which put an existing right to use
 * (HIRE-CORRECT-1).
 */
export function changeMemberKindEffects(member: {
  readonly kind: string;
}): readonly ChangeSetEffect[] {
  const byKind = changeKindEffects(member.kind) ?? [];
  if (
    slotStockPhrase(member) !== null ||
    slotExchangePhrase(member) !== null ||
    slotCorrectionsPhrase(member) !== null ||
    slotLossesPhrase(member) !== null ||
    // Its read of how many are free is a right of its own.
    slotKindPhrase(member) !== null
  )
    return ['permission', 'stock'];
  // RENT-STOPS-1: the right to correct now changes what is charged.
  if (slotMomentsPhrase(member) !== null) return ['permission'];
  const carriesStock =
    member.kind === 'extendLifecycle' &&
    (member as { readonly stock?: unknown }).stock !== undefined;
  return carriesStock
    ? CHANGE_SET_EFFECTS.filter((e) => e === 'stock' || byKind.includes(e))
    : byKind;
}

/**
 * PUBLISH-SET-1 review M4: a refusal a check over every member of a set
 * finds names the first member it is about, by index and title; a single
 * change (or no matching member) names none.
 */
export function memberWhere(
  change: { readonly kind: string; readonly patches?: readonly unknown[] },
  test: (member: { readonly kind: string }) => boolean,
): { readonly memberIndex?: number; readonly memberTitle?: string } {
  if (change.kind !== 'changeSet') return {};
  const members = (change.patches ?? []) as readonly {
    readonly kind: string;
  }[];
  const memberIndex = members.findIndex((member) => test(member));
  return memberIndex < 0
    ? {}
    : { memberIndex, memberTitle: changeMemberTitle(members[memberIndex]!) };
}
