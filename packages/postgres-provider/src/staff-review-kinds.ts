import '../../canonical-model/src/books-acts.js';
import { CUSTOMER_LINK_HOURS } from '../../canonical-model/src/documents.js';
import { DEFAULT_RECORD_PARTS } from '../../canonical-model/src/record-part-defaults.js';
import { isTreeSource } from '../../canonical-model/src/record-tree-level-source.js';
import { enginePart } from '../../canonical-model/src/engine-parts.js';
import {
  canonicalize,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import type { RoleChoice } from '../../canonical-model/src/role-choices.js';
import { onlyAddsParts } from '../../customization/src/layout-revision.js';
import type {
  CustomizationPatch,
  SingleCustomizationPatch,
} from '../../customization/src/patch.js';

/**
 * SIGNIN-KINDS-1: which changes a signed-in person may send for review. The
 * kinds below are what a staff review admits with nothing opened; every other
 * kind waits for a row in `staff_change_admissions`, written only by the
 * installer's `staff open-kinds`. The table is empty until the owner says yes.
 * The database asks the same rows itself (migration 0277): one list, two walls.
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
  'removeCompanyRule',
  // Posting rules and tax.
  'addPostingRule',
  'endPostingRule',
  'declareOpenItemPosting',
  'declareDocumentTax',
  'declareJournalTax',
  'declareResultMark',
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

/**
 * Money, stock and booking parts whose own review is done (`docs/execution/
 * packets`, the record named beside each). The installer's command takes them;
 * until it does so, with the owner's ruling by name, each stays closed.
 */
const REVIEWED_KINDS = [
  // PART-OPEN-1: the acts, lists and pages of an engine, put on a page or taken
  // off. It gives nobody a right and posts nothing: each act asks its own.
  'declareEnginePart',
  // ARRANGE-MENU-1: where the links of the menu stand. It gives and takes nobody
  // a right; the way back to Customize keeps its link.
  'declareMenu',
  // OTHER-NAMES-1: a list of names and how a search looks. It gives nobody a
  // right: who may not open the list, or the record, learns nothing by it.
  'declareOtherNames',
  // LINK-SET-LATER: whoever may edit a record changes this link of it, and the
  // history says so. What bills, money, the books, bookings, stock or signatures
  // go by keeps its link once one of them stands (`link-rests.ts`).
  'declareLinkLater',
  // HISTORY-1: it only shows, to whoever may open the record and read the field.
  // What was asked for and not to be had (`of=askedShort`) stays closed.
  'declareChangeHistory',
  // RECORD-TREE-1 to 6: which links make a tree. It gives nobody a right and
  // changes no record; who sees what in it is asked at each look.
  'declareRecordTree',
] as const;

/**
 * OPEN-MORE-1: reviewed kinds that whoever may change the application has from
 * the first day, with no word of the installer, until he closes them
 * (`staff close-kinds`). `staff_open_change_kinds` holds the same list and alone
 * says what is open; nothing here opens anything.
 */
export const STAFF_KINDS_OPEN_FROM_START: readonly string[] = Object.freeze([
  'declareOtherNames',
  'declareLinkLater',
  'declareChangeHistory',
  'declareRecordTree',
]);

/**
 * Owner's Q3: money, stock and booking parts, each opened only after a full
 * review of its own. None is done yet, so the command refuses them; the slice
 * that reviews one moves it to the list above. Also here: a step an action also
 * does (it may hand over a booking or draft an invoice), the two map kinds
 * (the page asks an outside map service), "Send by email" (it reaches somebody
 * outside the company) and the work plan (it reads the booking diary).
 */
export const STAFF_KINDS_AFTER_OWN_REVIEW: readonly string[] = Object.freeze([
  'addBookingSlotTasks',
  'addLinkedStep',
  'addMapPlacement',
  'addMapViewRevision',
  'addRatePlanVersion',
  'addWorkPlan',
  'bindRatePlan',
  'declareBookableResource',
  'declareBookingClass',
  'declareBookingSet',
  'declareBookingSlot',
  'declareBudget',
  'declareFarDates',
  // BANK-MATCH-1: what is booked with a match.
  'declareMatching',
  // BANK-RULES-1: what is made, and booked, of a row.
  'declareRowRule',
  'declareFileImport',
  // ROUTES-3: they read where people go, and bookings follow in a later slice.
  'declarePlacePlan',
  'declareLoadLimits',
  'declareRecordCodes',
  'declareOddRule',
  'declareRecordCopy',
  'declarePartnerCodes',
  // CHANGE-1: what ends is of any kind, those that are closed too.
  'declareLiveChange',
  'declareNewBeside',
  'declareReadyBefore',
  'declareClockStages',
  'declareClockStart',
  'declareClockAsks',
  'declareDayClock',
  'declareDocumentEmail',
  'declareDocumentGeneration',
  'declareDocumentMatch',
  'declareHeldMoney',
  'declareFollower',
  'declareItemFlow',
  'declareJournalCostObject',
  'declareKeptLinks',
  'declareKeptWhile',
  // MADE-COST-1: what goes into the books of what is made.
  'declareCostLines',
  'declareLabourCost',
  'declareLineFill',
  'declareLineStock',
  'declareNumbering',
  'declareOpenItem',
  'declareOpenItemApplication',
  'declareOpenItemCarryIn',
  'declarePreparedBills',
  'declareBuyingOrders',
  'declareMonthlyBooks',
  // ACCRUE-1: what is expected and not here.
  'declareNoBillYet',
  'declareOwnCompanyBills',
  // BOOKS-START-1: it stands here until its own review.
  'declareReadySet',
  'declareOrderedCost',
  'declareOutsideView',
  'declareOutsidePage',
  // OUTSIDE-1-C6: what a stranger may fill in and send.
  'declareOutsideForm',
  'declareErasing',
  'declareMadePlan',
  'declareExpectedNeed',
  'declareCostPlan',
  'declareStartingValue',
  'declareDueTerms',
  'declareResourceBlock',
  'declareResourceEligibility',
  'declareRoleReads',
  'declareStockCosts',
  'declareTimeCorrections',
  'declareStructure',
  'declareTakenLimit',
  'declareFirstPage',
  'declareMenuCount',
  'declareCompanyLook',
  'declareStepDeadline',
  'limitBookingStates',
]);

/**
 * PART-OPEN-1: the parts of engines whose review is done, each with the acts and
 * lists it had then. The yes to `declareEnginePart` is a yes to these: any other
 * part, and one of these with an act or a list more, is closed in the real sign-in
 * and not offered there, whatever is opened. A unit test fails when a part is
 * registered that stands neither here nor on the list below.
 */
export const REVIEWED_PARTS: Readonly<
  Record<
    string,
    { readonly acts: readonly string[]; readonly lists?: readonly string[] }
  >
> = Object.freeze({
  'northstar.ledger:part.bank': {
    acts: [
      'depositReceipts',
      'voidDeposit',
      'startReconciliation',
      'matchBankLines',
      'postBankLine',
      'completeReconciliation',
      'reopenReconciliation',
      'discardReconciliation',
    ],
  },
  'northstar.ledger:part.between_own_companies': {
    acts: [
      'chooseBetweenAccounts',
      'postBetweenCompanies',
      'reverseBetweenCompanies',
    ],
  },
  'northstar.ledger:part.books': {
    acts: [
      'setBooksStart',
      'putAccount',
      'setUpChart',
      'closeBooks',
      'closeYear',
      'reopenBooks',
    ],
  },
  'northstar.ledger:part.fixed_assets': {
    acts: [
      'chooseAssetAccounts',
      'putAssetInService',
      'chooseWear',
      'depreciateAssets',
      'disposeOfAsset',
    ],
  },
  'northstar.ledger:part.over_time': {
    acts: ['recognizeOverTime', 'reverseRecognized'],
  },
  'northstar.ledger:part.stock_in_books': { acts: ['setUpStockBooks'] },
});
/** Parts that wait for a review of their own. */
export const PARTS_AFTER_OWN_REVIEW: readonly string[] = Object.freeze([
  // CURRENCY-1 came after the review: it books gains and losses.
  'northstar.ledger:part.other_currencies',
  // RULE-ACCOUNT-1 too: it says where papers and rules book from then on.
  'northstar.ledger:part.which_account',
]);
/** Whether a part is one that was reviewed, with nothing in it that came since. */
export function isReviewedPart(partId: string): boolean {
  const known = Object.hasOwn(REVIEWED_PARTS, partId)
    ? REVIEWED_PARTS[partId]!
    : undefined;
  const part = enginePart(partId);
  if (!part) return false;
  const { acts = [], lists = [], boxes, choices } = part;
  return (
    !!known &&
    // A previously reviewed page cannot open company or item decisions,
    // finishing exceptions, current work checks or answers for an engine.
    (part.width ?? 'design') === 'design' &&
    !part.finishes &&
    !part.open &&
    !part.answers &&
    !part.stops &&
    // PARTS-1: no part with boxes or answers was reviewed yet.
    !boxes &&
    !choices &&
    acts.every((act) => known.acts.includes(act)) &&
    lists.every((list) => known.lists?.includes(list))
  );
}

/**
 * OPEN-MORE-1: what the three buttons for trips stand on. These kinds wait for a
 * review as the rest of the list they stand on, and have no word of their own:
 * they are open while the installer gave one of the words, and with them the
 * times and links of a set of bookings. `staff_open_change_kinds` holds both.
 */
export const STAFF_KINDS_WITH_TRIPS: {
  readonly words: readonly StaffPart[];
  readonly kinds: readonly string[];
} = Object.freeze({
  words: Object.freeze(['fitIn', 'bookNewTimes', 'planDay'] as const),
  kinds: Object.freeze([
    'declareBookableResource',
    'declareBookingSet',
    'declareBookingSlot',
    'declarePlacePlan',
  ]),
});
const tripsOpen = (opened: OpenedKinds) =>
  STAFF_KINDS_WITH_TRIPS.words.some((word) => opened.has(word));

/** What the installer's command may name. A new kind is on none of the three
 * lists, so it stays closed until somebody decides (a unit test asks for it). */
export const STAFF_KINDS_OPENABLE: readonly string[] = Object.freeze([
  ...EVERYDAY_KINDS,
  ...REVIEWED_KINDS,
]);

/** SOURCES-MORE-1: whether a signed-in owner can make a list over an engine's
 * rows. Until that part has its own review nothing leads there. */
export const staffMakesLists = (
  closed: typeof STAFF_PARTS_CLOSED = STAFF_PARTS_CLOSED,
): boolean =>
  !Object.values(closed).some((kinds) =>
    Object.entries(READY_LIST_PARTS).some(([kind, parts]) =>
      parts.some((part) => kinds[kind]?.includes(part)),
    ),
  );
/** Every part of a change that a ready list is made with. */
export const READY_LIST_PARTS: Readonly<Record<string, readonly string[]>> =
  Object.freeze({
    saveListView: ['listLabel', 'conditions', 'totals'],
    addPopupActionRevision: ['kind=tickedRows', 'kind=engineAction'],
  });

/**
 * A kind is judged by what it contains, not by its name: these parts of an
 * openable kind stay closed whatever is opened, in the worker here and in the
 * database (`staff_member_closed_part`, the same list). `field` is closed
 * wherever it stands in the change, `field=value` only with that value. A unit
 * test walks every field of every kind and fails on one that has no answer.
 */
export const STAFF_PARTS_CLOSED: Readonly<
  Record<
    'forGood' | 'untilOwnReview',
    Readonly<Record<string, readonly string[]>>
  >
> = Object.freeze({
  /** Owner's Q4, and what the reviewer of an approval is not told. */
  forGood: {
    addDocumentTemplateRevision: ['retireCustomerLinks'],
    retireDocumentTemplate: ['retireCustomerLinks'],
    addDocumentField: ['type=signature'],
    guardMove: ['kind=signed'],
    addUploadCategory: ['visibility=customer'],
    addLink: ['recipientScope'],
    addPopupActionRevision: ['kind=workflowStart'],
    declareDocumentGeneration: ['taxCode'],
    bindRatePlan: ['taxCode'],
    addRatePlanVersion: ['taxCode'],
    requireApproval: ['argumentFields', 'changes', 'whileIn'],
  },
  /** Q3 inside a kind that is not: priced lines, stock that moves or is
   * counted, what an action does to held stock and bookings, a step that posts,
   * one press that makes a document for each of many records, a line billed in
   * shares, a credit for time billed ahead (BATCH-266), invoices prepared by
   * themselves (BATCH-268). */
  untilOwnReview: {
    // RECORD-PARTS-1: what an engine knows of a record, placed on its page.
    addLayoutRevision: [
      'kind=arrangeParts',
      'kind=placePart',
      'kind=removePart',
    ],
    // The part itself and every new statement field wait for their own
    // review. Also close each declared width at the literal-value boundary.
    declareEnginePart: [
      'companies',
      'companyReview',
      'away',
      'back',
      'acts',
      'and',
      'answers',
      'finishes',
      'is',
      'open',
      'or',
      'pages',
      'question',
      'reads',
      'stops',
      'width',
      'width=company',
      'width=design',
      'width=item',
    ],
    // BUTTON-ACTS-1: a button that starts an engine's action.
    // TICK-ACT-1: one action on several rows with one yes.
    // SCAN-1: and one that a scan starts.
    addPopupActionRevision: ['kind=engineAction', 'kind=tickedRows', 'scan'],
    // IMPORT-BOOKS-1: a step on every record of a list, which may post.
    declareFileImport: ['step'],
    declareBudget: ['step'],
    // BANK-MATCH-1: what is booked with nobody asked.
    declareMatching: ['byItself'],
    // BANK-RULES-1: a rule that goes with nobody asked.
    declareRowRule: ['alone'],
    declareOpenItemCarryIn: ['step'],
    // PAPERS-LINKED-1: linked records and worked-out figures on a paper.
    // PAPER-NAMES-1: and a field of a linked record.
    // SCAN-1: and the code of the record, or a label.
    addDocumentTemplateRevision: [
      'kind=linkedTable',
      'kind=worked',
      'via',
      'kind=code',
      'documentKind=label',
      // PAY-FILE-1: an amount in words.
      'words',
      // YEAR-SLIPS-1: a layout for the rows of a report, its figures and
      // fields of the company.
      'documentKind=reportRow',
      'kind=row',
      'kind=company',
    ],
    // ROUTES-3B: a set whose times change, roles that book what a link names.
    declareBookingSet: ['times', 'links'],
    // SCAN-1: the camera of a phone.
    declareRecordCodes: ['camera'],
    // CHANGE-MUST: a box or a link of records in use that becomes a must.
    addRecordType: ['pricedLines', 'olderRecords'],
    addLineTable: ['olderRecords'],
    addField: ['olderRecords'],
    addLink: ['olderRecords'],
    declareLifecycle: ['receiveStock', 'sendStockBack', 'progress'],
    // WAITING-STOCK-1: from which step lines get free stock with nobody pressing.
    // LOST-UNIT-1B: an action that asks, and shares a right that is there.
    // LINES-FOLLOW-1: what held and taken stock does when its line changes.
    extendLifecycle: [
      'stock',
      'cancels',
      'waitsFrom',
      'linesFollow',
      'itemLater',
      'asks',
      'right',
      // CHANGE-ACT: what an action that is there asks for, and has to have.
      'asking',
      'mustFill',
    ],
    // ... and what is worked out at the press: a booking, stock and money.
    addLinkedStep: [
      'madeBy',
      'booked',
      'onDay',
      'addLine',
      'whenNothing',
      'undoes',
      'above',
      // BILL-FIRST-1: a step that posts a record which is there.
      'posts',
      // ... and a day copied into what a step makes.
      'kind=field',
    ],
    declareLineStock: ['beforeApproval'],
    // BILL-PRICE-1: a bill at another price than its goods came in at.
    // GOODS-ODD-1: and refused goods on the lines of an arrival.
    declareStockCosts: ['billPrice', 'refused'],
    // BILL-FIRST-1: how many days back stock may be dated.
    declareFarDates: ['of=stockBack'],
    // ASKED-SHORT-1: what was asked for and not to be had, kept.
    declareChangeHistory: ['of=askedShort'],
    // RECORD-FOLLOWS-2: two buttons that make one type, and dates with a time.
    declareDocumentGeneration: [
      'perLinked',
      'share',
      // TOGETHER-1: a customer of each line, one draft for each.
      'eachCustomer',
      'kind=unusedTime',
      'mark',
      'moments',
      // SMALL-GAPS-275: what is still to bill of many records, on one list.
      'kind=ready',
      // PICK-1: a bill that has its day by itself.
      'kind=dated',
      // START-UNDO-1: one yes that calls off all that a press made.
      'kind=takeBack',
      // FACTS-OF-DATES-1: when a button is there.
      'kind=condition',
      // LINES-MOVE-1: lines, their hours and held stock on another record.
      'kind=moveLines',
      // STAGE-BILLS-1: an agreed total, what waits, a difference, a deposit.
      'kind=rules',
      // TIME-PRICE-1: a line worked out from the other lines of its bill.
      'workedOut',
      // OUTSIDE-1-A5: several lists, chosen lines, and copied choices and
      // addresses.
      'moreLines',
      'only',
      'answers',
      'kind=answers',
      'addresses',
      // OUTSIDE-1-A6: files that go along.
      'files',
      'kind=files',
    ],
    // FACTS-OF-DATES-1: a rule about a link and the record behind it.
    // FORMULAS-1: and a rule with a formula.
    addValidation: ['whenThen', 'expression'],
    // SMALL-GAPS-275: a number that an action gives.
    declareNumbering: ['onMoves'],
    // REPEAT-BILL-1: drafts made with nobody pressing.
    declarePreparedBills: ['prepare'],
    // PRICE-KIND-1: prices that differ by what is billed.
    // RHYTHM-CUSTOMER-1: how often is billed as a customer or a record says.
    addRatePlanVersion: [
      'prepared',
      'pricedBy',
      'gaps',
      'within',
      'rhythm',
      'closingDay',
      // FEE-AT-28-1: a fee charged once, billed with the first bill of its time.
      'orWith',
      // TIME-PRICE-1: a price for a block of hours.
      'blockHours',
      'serviceEnds',
    ],
    // SEVERAL-UNITS-1: lines billed together with their record.
    // TIME-PRICE-1: and what ends an amount that repeats.
    bindRatePlan: ['pricedBy', 'gaps', 'within', 'rhythm', 'serviceEnds'],
    // CREDIT-LIMIT-2: who may agree work on credit, and who may pass the limit.
    // SMALL-GAPS-275: and what the linked records are.
    // PARTS-BY-SECTION-1: an action that waits for the record a line stands on.
    // JOB-GAPS-276: what an action needs on the record.
    // SELL-HOME-1: what may be sold or written off, and how its stock leaves.
    guardMove: [
      'kind=creditLimit',
      // GOING-OUT-1: what goes out only when it is paid, and who lets it go.
      'kind=billsPaid',
      'kind=linkedActive',
      'kind=linksAgree',
      'throughLines',
      'kind=hasLine',
      // BANK-MATCH-1: what waits until the bank showed its money.
      'kind=bankMatched',
      // BILL-FIRST-1: the same one is never dealt with twice.
      'kind=noOther',
      // PAY-FILE-1: who pays is told who changed a field, and when.
      'kind=unchangedFor',
      // ROUTES-3: an action that waits until a trip holds.
      'kind=planHolds',
      'kind=numberGiven',
      'kind=filesGiven',
      'kind=whenThen',
      // OUTSIDE-1-A4: words a person agrees to.
      'kind=wordsAgreed',
      // OUTSIDE-1-A1: of which records an action asks something at all.
      'askedWhen',
      // OUTSIDE-1-A3: a record of another type that has to name it.
      'kind=linkedHas',
      'nobodyHas',
      'stockLeaves',
    ],
    // JOB-GAPS-276: prices that come with a ready-made list.
    declareLineFill: ['amounts'],
    // SHOP-PLAN-3: work that waits for several others, for time to pass, and
    // for a place to stand.
    addWorkPlan: ['afterRows', 'intoRelationId', 'passing', 'stands'],
    // BUDGET-CHARTS-1: a report may open while its chart is not reviewed.
    // EXPLAIN-1: a report over a source may open while “say what changed” waits.
    addReportRevision: [
      'kind=chart',
      'raised',
      'booked',
      'sourceId',
      'explain',
      // YEAR-SLIPS-1: and one that makes a paper for each of its rows.
      'papers',
    ],
    addMeasureRevision: ['kind=chart', 'raised', 'booked'],
    // HIRE-CORRECT-1: booked hours that move, and use, stock and money that are
    // put right after the fact.
    // EXCHANGE-ASKS-1: and what an exchange asks and is written down as.
    // MOVE-IN-BOOKS-1: the place of booked stock, changed on a saved record.
    // LOST-UNIT-1B: and what is lost. KIND-COUNT-1: and what is asked for by kind.
    addBookingSlotTasks: [
      'corrections',
      'dates',
      'losses',
      // GOING-OUT-1: what goes out after its booked end.
      'late',
      // PICK-1: what of a booking is asked, and when it is firm.
      'making',
      'asks',
      'placeChanges',
      'byKind',
      // RENT-STOPS-1: a collection, and both moments put right.
      'moments',
    ],
    declareFollower: ['stopOf'],
    // FIRST-GUESS-1: words of a record go to the AI service at a save.
    declareStartingValue: ['guess'],
    // SMALL-GAPS-271: a list cut by the records its rows link to.
    // SMART-LIST-1: or by the values it compares.
    // And a list of its own over rows an engine gives, a view that is changed
    // or taken off, and what is added up under it.
    // `written`: whatever a change takes over of an engine.
    saveListView: [
      'link',
      'conditions',
      'listLabel',
      'view',
      'off',
      'totals',
      'written',
      // PAY-FILE-1: a file in a layout, and each record in one alone.
      'fileLayout',
      'fileOnce',
    ],
    arrangeLayout: ['written'],
    // MADE-PLAN-1: what was billed so far, and what is left, as a value.
    // PRICE-LIST-ANY-1: a formula over amounts people typed on saved records.
    // FACTS-OF-DATES-1: and the months, weeks and days between two dates.
    addDerivedValue: [
      'kind=made',
      'savedRecords',
      'kind=booking',
      'kind=calendarCount',
      // FORMULAS-1: texts, days and yes or no in a formula.
      'kind=call',
      'kind=choose',
      'kind=test',
      'kind=textLiteral',
      'kind=dateLiteral',
      'kind=yesNoLiteral',
      'kind=not',
      'kind=yes',
      'as',
      'gives',
      'emptyIs',
      'rounding=awayFromZero',
      'rounding=towardZero',
    ],
    // OUTSIDE-1-B1: a page that asks an engine a question (“Try it”).
    declareFirstPage: ['asks'],
    // BATCH-276: a credit that lowers the account each of its lines was billed
    // to: a supplier's bill, or an invoice whose lines choose their account.
    declareOpenItem: ['eachAccount'],
    // RECORD-TREE-6: what is a role's own passes down a tree of records.
    declareRoleReads: ['ownUnder'],
  },
});

/**
 * BATCH-267: the stock parts that stand on a ready form. The forms' shapes are
 * admitted without the list, so each of these is closed like the kinds of Q3
 * (owner, 2026-12-23: money, stock and bookings one by one) and opened by its
 * own name, with the same command, table and ruling; `staff_part_waits`
 * (migration 0289) asks the same.
 *   finishedGoods  "What it makes goes into stock" (MAKE-STOCK-1)
 *   goodsBack      "Goods can go back to the supplier" (SUPPLIER-CREDIT-1)
 *   approvalStock  an approval with the stages where Take works (PAIRS-FIX-1)
 * and BATCH-268, money, asked by the same function (last text: migration 0320):
 *   pricedBy       prices that differ by the record, its type or the customer
 *   fillGaps       a price that was left out comes from the price for everyone
 * and COUNT-BOOKS-1, no part of a design at all: whether a count, scrap or
 * damage may post into the books, asked by the posting itself (migration 0299):
 *   stockDifferences
 * and MOVE-IN-1, asked by the posting too (migration 0309): opening stock at its
 * cost against opening balance equity:
 *   openingStock
 * and MOVE-IN-BOOKS-1, asked by the posting too (migration 0346): a transfer by
 * hand in a company that keeps its stock in the books:
 *   stockTransfers
 * and INTERCO-STOCK-1, asked by its own functions (migration 0384): goods from
 * one of the customer's own companies to another at cost:
 *   companyMoves
 * and APPROVE-BY-AMOUNT-1, rights by money (migration 0300):
 *   approvalAmount who approves depends on the amount
 * and BILL-CONTROL-1, rights by what a line says (migration 0396):
 *   approvalLines  who lets a line through that is above what was agreed
 * and APPROVAL-STEPS-1, rights by any condition (migration `approval_steps`):
 *   approvalSteps  who says yes, in steps that follow each other
 * and money (migration 0396):
 *   supplierMoney  money paid to a supplier before the bill, or paid back
 * and ROLE-CHOICES-1, rights (migration 0301):
 *   roleChoices    what a company ticks for a role of its own
 * and ROLE-PDF-1 (migration 0364), one of those ticks, with a yes of its own:
 *   rolePapers     a role makes and opens papers of records it reads whole
 * and ONE-SHOP-ROLE-1, rights (migration 0365), beside the two above it stands on:
 *   ownResult      that tick for the result of one's own shop, and the link of
 *                  the list that says whose it is
 * and ROLE-SHARED-1 and 2, rights (migrations 0378, 0401), beside `roleChoices`:
 *   rolePartiesAdd the tick by which it adds customers and suppliers
 *   roleMonthPrepare the tick by which it books due costs and prepares the bank
 * and LOOK-ONLY-1 (migration 0408), beside `roleChoices`:
 *   roleBankRead   the tick by which it reads the bank lists and presses nothing
 *   roleCompanyPage the tick by which it opens the page of its own company
 *   roleMonthClose the tick by which it closes the books of its own company
 * and ROLE-SEND-1 (migration 0379), another of them, with its own as well:
 *   roleSends      a role sends customers the papers it can open
 * and DOOR-1 (migration 0469), another of them, with its own as well:
 *   roleForApps    a role is for an app that reads lists of the company
 * and SHOP-STOCK-1, no part of a design, asked by its own reads (migration 0306):
 *   lotExpiry      a date on a lot, and a yes with a reason for an expired one
 *   pickList       one list by place of what is to be taken next
 * and FILE-OFF-1, no part of a design, asked by its own door (migration 0370_file_off):
 *   takeOffFiles   a file is taken off a record with a reason, and put back
 * and FILE-ROOM-1, no part of a design, asked at every file (migration `file_room`):
 *   moreFiles      Word, Excel, text and CSV, files over 20 MB, and more room
 * and DROP-SHIP-1, stock and money (migration 0311):
 *   directDelivery the supplier delivers to the customer: goods in and out at once
 * and OUTSIDE-1, no part of a design, asked by the door itself (migration
 * `outside_door`): without it no page of a company opens to anybody outside:
 *   outsideDoor    an owner may open pages for people outside with a passkey
 * and beside it, asked at each question of a guest (migration `outside_guest`):
 *   outsideBasket  people outside may keep records of those pages in a basket
 * and OUTSIDE-1, E, no part of a design, asked by the rules themselves (migration
 * `erasing_rules`): without it no rule can be written down, signed or listed:
 *   eraseRules     an owner may sign how long words and files are kept, and a
 *                  company may tick who may press "Do not erase"
 * and GOODS-ODD-1, stock and money (migration `goods_odd`), asked by their own
 * functions, each with the tick on a role that goes with it:
 *   usedBeyond     goods used that the list of stock does not have, noted
 *   workCost       another cost of used goods, for one record only
 * and BOOKS-START-1, no part of a design, asked by the reader of old open papers
 * (migration `ready_set_lists`):
 *   openPapersHome whoever may bring them in reads which currency the books have
 * and BILL-FIRST-1, money (migration 0407):
 *   billArrivalAlone a supplier's bill is compared with its arrival, without an order
 * and CALENDAR-SET-1, one act of an engine behind a button (STAFF_ACTS_OPENABLE):
 *   setCalendar    an owner sets the time zone and the start of the day
 * and ROUTES-3, three more of them (migration `trip_acts_openable`), each by itself:
 *   fitIn          one piece of work is put into something that goes out already
 *   bookNewTimes   what goes along is booked for the time that its plan needs
 *   planDay        the work of one day is put into what goes out on it
 * and STOCK-REASON-1, two more of them (migration `stock_acts_openable`), each by itself:
 *   addStock       goods are put in by hand, by a button
 *   takeOffStock   goods are taken off by hand, by a button
 * and PICK-1, no part of a design, asked by its own function (migration
 * `stock_reason_alone`):
 *   reasonAlone    a company asks for a reason for a correction, and the words are free
 */
export const STAFF_PARTS_OPENABLE = Object.freeze([
  'finishedGoods',
  'goodsBack',
  'approvalStock',
  'pricedBy',
  'fillGaps',
  'stockDifferences',
  'openingStock',
  'stockTransfers',
  'companyMoves',
  'approvalAmount',
  'approvalLines',
  'approvalSteps',
  'supplierMoney',
  'roleChoices',
  'rolePapers',
  'ownResult',
  'roleMonthPrepare',
  'roleBankRead',
  'roleCompanyPage',
  'roleMonthClose',
  'rolePartiesAdd',
  'roleSends',
  'roleForApps',
  'lotExpiry',
  'pickList',
  'directDelivery',
  'billArrivalAlone',
  'takeOffFiles',
  'stockHold',
  'outsideDoor',
  'outsideBasket',
  'setCalendar',
  'fitIn',
  'bookNewTimes',
  'planDay',
  'addStock',
  'takeOffStock',
  'eraseRules',
  'moreFiles',
  'usedBeyond',
  'workCost',
  'openPapersHome',
  'reasonAlone',
] as const);
export type StaffPart = (typeof STAFF_PARTS_OPENABLE)[number];

/** `stockRelease` is no name of its own to open: it goes with `stockHold`. */
type TickPart = StaffPart | 'stockRelease';

/** A tick that waits for a yes of its own beside the ticks': ROLE-PDF-1,
 * ROLE-SEND-1, ONE-SHOP-ROLE-1 and ROLE-SHARED-1. */
export const ROLE_TICK_PARTS: Readonly<Partial<Record<RoleChoice, TickPart>>> =
  Object.freeze({
    addParties: 'rolePartiesAdd',
    closeMonth: 'roleMonthClose',
    holdStock: 'stockHold',
    app: 'roleForApps',
    appAlone: 'roleForApps',
    appShared: 'roleForApps',
    holdErasing: 'eraseRules',
    makePapers: 'rolePapers',
    ownResult: 'ownResult',
    prepareMonth: 'roleMonthPrepare',
    readBank: 'roleBankRead',
    // Open with `stockHold`, and while anything is held (`stock_holds`).
    releaseStock: 'stockRelease',
    seeCompany: 'roleCompanyPage',
    sendPapers: 'roleSends',
    setWorkCost: 'workCost',
    useBeyond: 'usedBeyond',
  });
const tickParts = (change: unknown): readonly TickPart[] => {
  const choices = (change as { role?: { choices?: unknown } }).role?.choices;
  return Array.isArray(choices)
    ? [
        ...new Set(
          choices.flatMap((tick) => ROLE_TICK_PARTS[tick as RoleChoice] ?? []),
        ),
      ]
    : [];
};

/** ONE-SHOP-ROLE-1: the person of a “Result by...”, alone or in a set. */
const namesResultPerson = (change: unknown): boolean => {
  const { patches } = change as { patches?: unknown };
  return (Array.isArray(patches) ? patches : [change]).some(
    (one: { kind?: unknown; person?: unknown }) =>
      one.kind === 'declareResultMark' && one.person !== undefined,
  );
};

const partsHeld = (change: unknown): readonly TickPart[] => {
  const makes = carries(change, 'gathers') || carries(change, 'ownLine');
  const members = (change as { patches?: unknown }).patches;
  return [
    ...(makes ? ['finishedGoods' as const] : []),
    // Finished goods bring the document that takes them out again.
    ...(!makes && carries(change, 'sendStockBack')
      ? ['goodsBack' as const]
      : []),
    ...(Array.isArray(members) &&
    members.some(
      (one: { kind?: unknown; stock?: unknown }) =>
        one.kind === 'extendLifecycle' && one.stock !== undefined,
    )
      ? ['approvalStock' as const]
      : []),
    ...(Array.isArray(members) &&
    members.some(
      (one: { kind?: unknown; direct?: unknown }) =>
        one.kind === 'declareLineStock' && one.direct !== undefined,
    )
      ? ['directDelivery' as const]
      : []),
    ...(carries(change, 'pricedBy') ? ['pricedBy' as const] : []),
    ...(carries(change, 'gaps') ? ['fillGaps' as const] : []),
    ...((Array.isArray(members) ? members : [change]).some(
      (one: { kind?: unknown; steps?: unknown }) =>
        one.kind === 'requireApproval' && one.steps !== undefined,
    )
      ? ['approvalAmount' as const]
      : []),
    ...((Array.isArray(members) ? members : [change]).some(
      (one: { kind?: unknown; lines?: unknown }) =>
        one.kind === 'requireApproval' && one.lines !== undefined,
    )
      ? ['approvalLines' as const]
      : []),
    ...((Array.isArray(members) ? members : [change]).some(
      (one: { kind?: unknown; inOrder?: unknown }) =>
        one.kind === 'requireApproval' && one.inOrder !== undefined,
    )
      ? ['approvalSteps' as const]
      : []),
    ...(carries(change, 'supplierMoney') ? ['supplierMoney' as const] : []),
    ...(carries(change, 'arrivalAccountRelationId')
      ? ['billArrivalAlone' as const]
      : []),
    ...((change as { role?: { choices?: unknown } }).role?.choices !== undefined
      ? ['roleChoices' as const]
      : []),
    ...tickParts(change),
    ...(namesResultPerson(change) ? ['ownResult' as const] : []),
  ];
};

/** The kinds of the forms of which no form writes a part that is closed for
 * good. The others do: a signature, and people shared by all companies. */
const CLOSED_FOR_GOOD_IN_SETS: readonly string[] = [
  'addDocumentTemplateRevision',
  'addRatePlanVersion',
  'bindRatePlan',
  'declareDocumentGeneration',
  'requireApproval',
];

/** The kinds that make a box or a link. */
const OLDER_RECORDS_KINDS: ReadonlySet<string> = new Set([
  'addRecordType',
  'addLineTable',
  'addField',
  'addLink',
]);
/**
 * Parts of kinds the forms use that no form writes (BATCH-264, BATCH-266,
 * BATCH-268, CLOCK-FIX-1): one press for each linked record, a line billed in
 * shares, a credit for unused or corrected time, time that is not charged,
 * booked hours that change, a hand-over put right, a rule that prepares its own
 * drafts, a price on a line, a rhythm a customer or a record says, a fee that goes
 * with the first bill of its time (FEE-AT-28-1), a bill's cost
 * or an invoice's income spread over months, a customer link that stays open for
 * days, the list of what is ready to bill (SMALL-GAPS-275), a credit that lowers
 * the account each of its lines was billed to (BATCH-276), a rule on an action
 * that is asked only of some records (OUTSIDE-1-A1), needs a record that names it
 * (OUTSIDE-1-A3) or asks a person to agree to words (OUTSIDE-1-A4). No name opens
 * them inside a set. A part closed for a kind on `STAFF_FORM_KINDS` belongs here
 * and in `staff_part_waits` too, or on the short list of
 * `closed-parts-kept.test.ts` with its reason (OUTSIDE-1-A5).
 */
const onNoForm = (change: unknown): boolean => {
  const { patches } = change as { patches?: unknown };
  return (
    Array.isArray(patches) &&
    patches.some(
      (one: { kind?: unknown }) =>
        (one.kind === 'declareDocumentGeneration' &&
          [
            'perLinked',
            'share',
            'mark',
            'moments',
            'kind=unusedTime',
            'kind=correctedTime',
            'kind=ready',
            // PICK-1: a bill that has its day by itself.
            'kind=dated',
            // START-UNDO-1: one yes that calls off all that a press made.
            'kind=takeBack',
            // FACTS-OF-DATES-1: when a button is there.
            'kind=condition',
            // LINES-MOVE-1: lines on another record.
            'kind=moveLines',
            // STAGE-BILLS-1: what the lines of a bill button are.
            'kind=rules',
            // OUTSIDE-1-A5: several lists, chosen lines, choices, addresses.
            'moreLines',
            'only',
            'answers',
            'kind=answers',
            'addresses',
            // TOGETHER-1: a customer of each line.
            'eachCustomer',
            // OUTSIDE-1-A6: files that go along.
            'files',
            'kind=files',
            // TIME-PRICE-1: a line worked out from the others.
            'workedOut',
          ].some((part) => carries(one, part))) ||
        (one.kind === 'addBookingSlotTasks' &&
          [
            'downTime',
            'chargeStop',
            'corrections',
            'dates',
            // EXCHANGE-ASKS-1: what an exchange asks, as the database says too.
            'asks',
            'placeChanges',
            'losses',
            // KIND-COUNT-1: what is booked by name asked for by kind too.
            'byKind',
            'moments',
            // GOING-OUT-1: what goes out after its booked end.
            'late',
            // PICK-1: what of a booking is asked.
            'making',
          ].some((part) => carries(one, part))) ||
        // CHANGE-MUST: a box or a link of records in use that becomes a must.
        (OLDER_RECORDS_KINDS.has(String(one.kind)) &&
          carries(one, 'olderRecords')) ||
        // OUTSIDE-1-A1: of which records an action asks something at all.
        (one.kind === 'guardMove' && carries(one, 'askedWhen')) ||
        // OUTSIDE-1-A3: a record of another type that has to name it.
        (one.kind === 'guardMove' && carries(one, 'kind=linkedHas')) ||
        // ROUTES-3: an action that waits until a trip holds, a set whose times
        // change, and roles that book what a link names.
        (one.kind === 'guardMove' && carries(one, 'kind=planHolds')) ||
        (one.kind === 'declareBookingSet' &&
          (carries(one, 'times') || carries(one, 'links'))) ||
        (one.kind === 'addRatePlanVersion' && carries(one, 'prepared')) ||
        // OUTSIDE-1-B1: a page that asks an engine a question.
        (one.kind === 'declareFirstPage' && carries(one, 'asks')) ||
        // OUTSIDE-1-A4: words a person agrees to.
        (one.kind === 'guardMove' && carries(one, 'kind=wordsAgreed')) ||
        ((one.kind === 'bindRatePlan' || one.kind === 'addRatePlanVersion') &&
          (carries(one, 'within') || carries(one, 'rhythm'))) ||
        // OUTSIDE-1-A5: what is closed for good is so inside a set as well.
        (CLOSED_FOR_GOOD_IN_SETS.includes(String(one.kind)) &&
          STAFF_PARTS_CLOSED.forGood[String(one.kind)]!.some((part) =>
            carries(one, part),
          )) ||
        (one.kind === 'addDocumentTemplateRevision' &&
          [
            'via',
            'kind=linkedTable',
            'kind=worked',
            'kind=code',
            'documentKind=label',
          ].some((part) => carries(one, part))) ||
        (one.kind === 'addRecordType' && carries(one, 'pricedLines')) ||
        // ASKED-SHORT-1: what was asked for and not to be had, kept.
        (one.kind === 'declareChangeHistory' &&
          carries(one, 'of=askedShort')) ||
        (one.kind === 'declareLineStock' && carries(one, 'beforeApproval')) ||
        (one.kind === 'addRatePlanVersion' &&
          (carries(one, 'closingDay') ||
            carries(one, 'orWith') ||
            carries(one, 'blockHours'))) ||
        ((one.kind === 'bindRatePlan' || one.kind === 'addRatePlanVersion') &&
          carries(one, 'serviceEnds')) ||
        // PREPAID-SPREAD-1: costs that are booked over months. BATCH-272: income too.
        // BILL-ACCOUNT-1: and lines that say which account they go to.
        (one.kind === 'declareOpenItemPosting' &&
          (carries(one, 'spreadCosts') ||
            carries(one, 'recognizeOverTime') ||
            carries(one, 'lineAccounts'))) ||
        // GOODS-ODD-1: refused goods on the lines of an arrival.
        (one.kind === 'declareStockCosts' && carries(one, 'refused')) ||
        // BATCH-276: a credit line by line on accounts its lines chose.
        (one.kind === 'declareOpenItem' && carries(one, 'eachAccount')) ||
        // BANK-MATCH-1: booked with nobody asked, or waiting for the bank.
        (one.kind === 'declareMatching' && carries(one, 'byItself')) ||
        (one.kind === 'guardMove' &&
          (carries(one, 'kind=bankMatched') ||
            // PAY-FILE-1: who changed a field; and below, a file in a layout or
            // kept, and an amount in words on a paper.
            carries(one, 'kind=unchangedFor'))) ||
        (one.kind === 'saveListView' &&
          (carries(one, 'fileLayout') || carries(one, 'fileOnce'))) ||
        (one.kind === 'addDocumentTemplateRevision' &&
          // YEAR-SLIPS-1: and a layout for the rows of a report.
          ['words', 'documentKind=reportRow', 'kind=row', 'kind=company'].some(
            (part) => carries(one, part),
          )) ||
        // SHOP-PLAN-3: work that waits for others, for time and for a place.
        (one.kind === 'addWorkPlan' &&
          STAFF_PARTS_CLOSED.untilOwnReview.addWorkPlan!.some((part) =>
            carries(one, part),
          )) ||
        // LINK-DAYS-1: a customer link that stays open for days.
        // READ-LINK-90-1: or readable for days.
        (one.kind === 'declareCustomerLink' &&
          (Number(
            (one as { maximumLifetimeHours?: unknown }).maximumLifetimeHours,
          ) > CUSTOMER_LINK_HOURS ||
            carries(one, 'readableDays'))),
    )
  );
};

/** READ-CHANGE-MUST: a kind that needs no yes of its own (`STAFF_REVIEWABLE`) is
 * asked for its closed parts here; every other one where its kind is asked. */
const closedAlone = (change: unknown): boolean =>
  Object.values(STAFF_REVIEWABLE).some((kinds) =>
    kinds.includes(String((change as { kind?: unknown }).kind)),
  ) && holdsClosedPart(change as SingleCustomizationPatch);

/** Whether a change holds a part that waits for a yes nobody gave here. */
export const partWaits = (change: unknown, opened: OpenedKinds): boolean =>
  onNoForm(change) ||
  closedAlone(change) ||
  partsHeld(change).some((part) => !opened.has(part));

/** Said in place of the part on its form while it is closed. */
export const STAFF_PART_CLOSED =
  'It decides about stock, so it is not open here yet. The owner can ask whoever set this system up to open it.';
export const STAFF_PRICE_PART_CLOSED =
  'It decides about money, so it is not open here yet. The owner can ask whoever set this system up to open it.';

/** The kinds opened for this customer, as the database's reader returned them. */
export type OpenedKinds = ReadonlySet<string>;

export const openedKinds = (kinds: readonly string[] | null | undefined) =>
  new Set(
    (kinds ?? [])
      .filter((kind) => !STAFF_KINDS_NEVER_OPENED.includes(kind))
      // LOT-TRACE-1: the tick to release is never closed where holding is open.
      .flatMap((kind) =>
        kind === 'stockHold' ? [kind, 'stockRelease'] : [kind],
      ),
  ) as OpenedKinds;

/** Whether a saved change of this kind and channel may be reviewed at all. */
export function staffReviewAdmits(
  record: { readonly channel: string; readonly kind: string },
  opened: OpenedKinds,
): boolean {
  const base = STAFF_REVIEWABLE[record.channel];
  // CALENDAR-SET-1: which act it is, `everyKindOpened` asks of the change itself.
  if (
    base &&
    record.kind === 'addPopupActionRevision' &&
    STAFF_ACTS_OPENABLE.some((act) => opened.has(act))
  )
    return true;
  // OPEN-MORE-1: and which part of a page it is.
  if (
    base &&
    record.kind === 'addLayoutRevision' &&
    opened.has('declareRecordTree')
  )
    return true;
  return !!base && (base.includes(record.kind) || opened.has(record.kind));
}

/**
 * BATCH-268: the kinds a ready form writes into one set, admitted with nothing
 * opened: a booked record, a price rule, a document. `staff_form_set_member`
 * holds the same list. A form that writes anything else is refused here, by the
 * same rule and before the design is prepared, not at its very end.
 */
export const STAFF_FORM_KINDS: readonly string[] = Object.freeze([
  'addDateTimeField',
  'addDocumentTemplateRevision',
  'addField',
  'addLineTable',
  'addLink',
  'addRatePlanVersion',
  'addRecordType',
  'addTimeEntries',
  'bindRatePlan',
  'declareBookableResource',
  'declareBookingSlot',
  'declareCustomerLink',
  'declareDocumentGeneration',
  'declareItemFlow',
  'declareJournalCostObject',
  'declareLifecycle',
  'declareLineStock',
  'declareOpenItem',
  'declareOpenItemApplication',
  'declareOpenItemPosting',
  'declareStockCosts',
  'limitBookingStates',
  'requireApproval',
  'setTimeClockRules',
]);
/** Whether a ready form may write this member: some kinds only in one shape. */
export function readyFormMember(member: SingleCustomizationPatch): boolean {
  const at = member as unknown as Readonly<Record<string, unknown>>;
  const object = (value: unknown) =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
  switch (member.kind) {
    case 'guardMove':
      return (at.requires as { kind?: unknown } | undefined)?.kind === 'signed';
    case 'addDocumentField':
      return at.type === 'signature';
    // BILL-PRICE-1: a bill at another price waits for its own review.
    case 'declareStockCosts':
      return !Object.hasOwn(at, 'billPrice') && !Object.hasOwn(at, 'refused');
    // What is exchanged and what is stock, never dates or corrections.
    case 'addBookingSlotTasks': {
      const choices = at.choices as Readonly<Record<string, unknown>>;
      return object(choices.exchange) || object(choices.stock);
    }
    default:
      return STAFF_FORM_KINDS.includes(member.kind);
  }
}

/** Whether `part` stands anywhere in a value. */
function carries(value: unknown, part: string): boolean {
  if (typeof value !== 'object' || value === null) return false;
  if (Array.isArray(value)) return value.some((item) => carries(item, part));
  const [field, wanted] = part.split('=');
  return Object.entries(value).some(
    ([key, held]) =>
      (key === field && (wanted === undefined || held === wanted)) ||
      carries(held, part),
  );
}

/** Whether a single change holds a part that stays closed. */
export const holdsClosedPart = (member: SingleCustomizationPatch): boolean =>
  (member.kind === 'declareEnginePart' && !isReviewedPart(member.part)) ||
  Object.values(STAFF_PARTS_CLOSED).some((kinds) =>
    kinds[member.kind]?.some((part) => carries(member, part)),
  );

/**
 * CALENDAR-SET-1: acts of engines that open by a name of their own, while
 * `engineAction` stays a closed part of every other button. The owner's yes of
 * 31 December 2026 is to the first four, each by itself; the two of stock were decided by the desk
 * the same day (STOCK-REASON-1). `staff_act_opened` holds the same list.
 */
export const STAFF_ACTS_OPENABLE: readonly StaffPart[] = Object.freeze([
  'setCalendar',
  'fitIn',
  'bookNewTimes',
  'planDay',
  'addStock',
  'takeOffStock',
]);
/** A button of such an act, with nothing else in it that is closed. */
export function isOpenedAct(
  member: SingleCustomizationPatch,
  opened: OpenedKinds,
): boolean {
  if (
    member.kind !== 'addPopupActionRevision' ||
    member.target?.kind !== 'engineAction'
  )
    return false;
  const { action } = member.target;
  return (
    (STAFF_ACTS_OPENABLE as readonly string[]).includes(action) &&
    opened.has(action) &&
    !holdsClosedPart({
      ...member,
      target: { ...member.target, kind: 'openedAct' },
    } as unknown as SingleCustomizationPatch)
  );
}

/**
 * OPEN-MORE-1: a set of bookings whose times change together, or whose roles book
 * what a link names, open with the words for trips; alone, for no form puts one
 * into a set. `staff_member_opened` says the same.
 */
export function isSetOfTrips(
  member: SingleCustomizationPatch,
  opened: OpenedKinds,
): boolean {
  if (member.kind !== 'declareBookingSet' || !tripsOpen(opened)) return false;
  const { times: _times, links: _links, ...choices } = member.choices ?? {};
  void [_times, _links];
  return (
    opened.has(member.kind) &&
    !holdsClosedPart({ ...member, choices } as SingleCustomizationPatch)
  );
}

const STANDS_BY_ITSELF: ReadonlySet<string> = new Set(
  DEFAULT_RECORD_PARTS.flatMap(({ entries }) =>
    entries.map(({ source }) => source),
  ),
);
/**
 * OPEN-MORE-1: a tree of records put on a page, open with `declareRecordTree`
 * while every other part of a page waits for its review. The first change of a
 * page writes down what stood on it by itself; such parts go along, and no
 * other. `staff_member_opened` asks for the shape: a part that is no tree goes
 * only with the writing down; which parts stand by themselves is asked here,
 * and whether all of them were written down by `treesOnlyAdded`.
 */
export function isTreeOnPage(
  member: SingleCustomizationPatch,
  opened: OpenedKinds,
): boolean {
  if (member.kind !== 'addLayoutRevision' || !opened.has('declareRecordTree'))
    return false;
  const first = member.edits.some(({ kind }) => kind === 'arrangeParts');
  if (
    !member.edits.every(
      ({ kind }) =>
        kind === 'placePart' ||
        (first && (kind === 'arrangeParts' || kind === 'move')),
    )
  )
    return false;
  const parts = member.edits.flatMap((edit) =>
    edit.kind === 'placePart'
      ? [edit.part.entries.map(({ source }) => source)]
      : [],
  );
  return (
    parts.some((sources) => sources.every(isTreeSource)) &&
    parts.every(
      (sources) =>
        sources.every(isTreeSource) ||
        (first && sources.every((one) => STANDS_BY_ITSELF.has(one))),
    )
  );
}

/**
 * OPEN-MORE-1: whether a tree that `isTreeOnPage` lets by only comes to its page.
 * Taking a part off and changing one stay closed, also by a change made by hand
 * that leaves a part out where the page is written down first, or that puts the
 * tree under the ID of a part that stands there. The shape does not tell, so it
 * is asked beside `everyKindOpened` wherever the design is at hand: at the draft
 * and by the staff worker. Alone: in a set another change could come first.
 */
export const treesOnlyAdded = (
  change: CustomizationPatch,
  opened: OpenedKinds,
  definition: unknown,
): boolean =>
  (change.kind === 'changeSet' ? change.patches : [change]).every(
    (member) =>
      !isTreeOnPage(member, opened) ||
      (change.kind !== 'changeSet' &&
        member.kind === 'addLayoutRevision' &&
        onlyAddsParts(definition, member, isTreeSource)),
  );

/** A figure of `record-under-source.ts`, but what the books hold as cost. */
const FROM_BELOW = /^northstar\.under:figure\.(?!.*(?<!\.of)\.cost(?:\.|$))/u;
/**
 * OPEN-MORE-1: a view with a total from below, where both views and trees are
 * open. A view takes such a column over from its engine (`written`), which is
 * closed for every other engine; the cost in the books stays closed as well.
 * `staff_member_opened` says the same.
 */
export function isTotalFromBelow(
  member: SingleCustomizationPatch,
  opened: OpenedKinds,
): boolean {
  if (
    member.kind !== 'saveListView' ||
    !opened.has(member.kind) ||
    !opened.has('declareRecordTree')
  )
    return false;
  const { written, ...view } = member;
  return (
    !!written?.columns?.length &&
    Object.keys(written).every((key) => ['columns', 'page'].includes(key)) &&
    written.columns.every(({ columnId }) => FROM_BELOW.test(columnId)) &&
    !holdsClosedPart(view)
  );
}

/** Whether every kind in a change was opened; one closed member closes a set. */
export function everyKindOpened(
  change: CustomizationPatch,
  opened: OpenedKinds,
): boolean {
  const all = change.kind === 'changeSet' ? change.patches : [change];
  // One that opens by a name of its own is asked by that name.
  const members = all.filter(
    (member) =>
      !isOpenedAct(member, opened) &&
      !isTreeOnPage(member, opened) &&
      !isTotalFromBelow(member, opened) &&
      // Alone, as `staff_part_waits` says it: inside a set its times wait.
      (change.kind === 'changeSet' || !isSetOfTrips(member, opened)),
  );
  return (
    all.length > 0 &&
    members.every(
      (member) => opened.has(member.kind) && !holdsClosedPart(member),
    )
  );
}

/** CHANGE-RIGHTS-1: check each effective form on the original channel.
 * A role, an approval and some fields can be reviewed without a separate
 * opening. Even then a closed part stays closed. This grants no admission
 * to the outer ending or to a set. */
export function staffEndingMemberAdmitted(
  channel: string,
  member: SingleCustomizationPatch,
  opened: OpenedKinds,
): boolean {
  if (partWaits(member, opened) || holdsClosedPart(member)) return false;
  const record = { channel, kind: member.kind };
  return (
    staffReviewAdmits(record, opened) &&
    (staffReviewAdmits(record, openedKinds(null)) ||
      everyKindOpened(member, opened))
  );
}

/** A version can be uncovered in place, even by ending a removal whose
 * payload holds no options. Inspect the effective designs too. These forms
 * are only for the read-only kind and part predicates, never for execution.
 * Keep the projections paired with staff_live_returns. */
export function staffReturningPartsAdmitted(
  channel: string,
  prior: VersionedNormalizedApplicationPackage,
  later: VersionedNormalizedApplicationPackage,
  opened: OpenedKinds,
): boolean {
  type Row = Record<string, unknown>;
  const list = (one: Row, field: string) => (one[field] ?? []) as Row[];
  const live = (one: Row) => one.lifecycle !== 'retired';
  const forms = (definition: VersionedNormalizedApplicationPackage) => {
    const design = definition as unknown as Row;
    const parts = new Map<string, SingleCustomizationPatch>();
    const put = (kind: SingleCustomizationPatch['kind'], value: Row) => {
      const form = { ...value, kind } as SingleCustomizationPatch;
      parts.set(canonicalize(form), form);
    };
    for (const role of list(design, 'staffRoles'))
      if ('choices' in role) put('saveStaffRole', { role });
    for (const row of list(design, 'roleReads'))
      if ('ownTreeId' in row)
        put('declareRoleReads', { ...row, ownUnder: row.ownTreeId });
    for (const machine of list(design, 'stateMachines').filter(live))
      for (const move of list(machine, 'transitions'))
        if (move.approval)
          put('requireApproval', {
            ...(move.approval as Row),
            transition: move.transitionId,
          });
    for (const op of list(design, 'operations').filter(live))
      if (op.changeApproval)
        put('requireApproval', {
          operation: op.operationId,
          changes: op.changeApproval,
        });
    for (const surface of list(design, 'surfaces').filter(live)) {
      if (surface.report) put('addReportRevision', surface.report as Row);
      if (surface.measure) put('addMeasureRevision', surface.measure as Row);
      const calendar = surface.calendarResourceRows as Row | undefined;
      const body = calendar?.body as Row | undefined;
      if (body)
        for (const source of list(body, 'sources'))
          if (source.kind === 'plannedWork')
            put('addWorkPlan', { surface: surface.surfaceId, source });
    }
    const templates = new Map(
      list(design, 'documentTemplateRevisions').map((row) => [
        JSON.stringify([row.templateId, row.revisionId]),
        row,
      ]),
    );
    for (const pointer of list(design, 'documentTemplatePointers')) {
      if (pointer.activeRevisionId == null) continue;
      const active = templates.get(
        JSON.stringify([pointer.templateId, pointer.activeRevisionId]),
      );
      if (!active) return null;
      put('addDocumentTemplateRevision', active);
    }
    for (const row of list(design, 'fileImports'))
      if ('step' in row) put('declareFileImport', row);
    for (const row of list(design, 'amountMatching'))
      if ('itself' in row)
        put('declareMatching', { ...row, byItself: row.itself });
    for (const row of list(design, 'rowRules'))
      if ('alone' in row) put('declareRowRule', row);
    for (const row of list(design, 'resolvedValues'))
      if ((row.remembers as Row | undefined)?.guess !== undefined)
        put('declareStartingValue', row);
    for (const row of list(design, 'recordCodes'))
      if ('camera' in row) put('declareRecordCodes', row);
    for (const field of list(design, 'fields').filter(live))
      if ((field.numbering as Row | undefined)?.onMoves !== undefined)
        put('declareNumbering', {
          fieldId: field.fieldId,
          numbering: field.numbering,
        });
    for (const row of list(design, 'recordFollowers'))
      if ((row.date as Row | undefined)?.stopOf !== undefined)
        put('declareFollower', row);
    for (const page of list(design, 'ownPages'))
      for (const part of list(page, 'parts'))
        if (part.kind === 'try')
          put('declareFirstPage', { page: page.pageId, asks: part });
    return parts;
  };
  const before = forms(prior);
  const after = forms(later);
  if (!before || !after) return false;
  for (const [key, member] of after)
    if (!before.has(key) && !staffEndingMemberAdmitted(channel, member, opened))
      return false;
  return true;
}

/** A named list, never "any change that happens to need no storage". */
export const reviewableWithoutStorage = (
  change: CustomizationPatch,
  opened: OpenedKinds,
): boolean =>
  WITHOUT_STORAGE_REVIEWABLE.includes(change.kind) ||
  everyKindOpened(change, opened);

/**
 * Whether a change may loosen an approval that is live: `extendLifecycle`, on
 * a record type where any action or edit needs an approval (a new action could
 * reach the same stage without it, or a stage where the edit is free), and inside a set an approval taken off or given to a
 * named approver. Its author then needs the owner seat; `staff_approvals_kept`
 * asks the same in the database.
 */
export function mayLoosenApproval(
  change:
    | CustomizationPatch
    | { kind: 'changeSet'; patches: readonly SingleCustomizationPatch[] },
  live: {
    readonly entities: readonly { readonly entityId: string }[];
    readonly stateMachines?: readonly {
      readonly entity: { readonly targetId: string };
      readonly states?: readonly { readonly stateId: string }[];
      readonly transitions: readonly { readonly approval?: unknown }[];
    }[];
    readonly operations?: readonly object[];
  },
): boolean {
  return (change.kind === 'changeSet' ? change.patches : [change]).some(
    (member) =>
      member.kind === 'extendLifecycle'
        ? (live.stateMachines ?? []).some(
            ({ entity, transitions, states }) =>
              entity.targetId === member.entity &&
              (transitions.some(({ approval }) => !!approval) ||
                // An edit that needs an approval in a stage of this type.
                (live.operations ?? []).some((operation) =>
                  (
                    operation as {
                      readonly changeApproval?: {
                        readonly whileIn: readonly {
                          readonly targetId: string;
                        }[];
                      };
                    }
                  ).changeApproval?.whileIn.some(({ targetId }) =>
                    states?.some(({ stateId }) => stateId === targetId),
                  ),
                )),
          )
        : member.kind === 'requireApproval' &&
          // APPROVE-BY-AMOUNT-1: limits name who approves, alone or in a set.
          (member.steps !== undefined ||
            member.lines !== undefined ||
            member.inOrder !== undefined ||
            (change.kind === 'changeSet' &&
              (member.required === false || member.approver !== undefined))) &&
          live.entities.some(({ entityId }) => entityId === member.entity),
  );
}
