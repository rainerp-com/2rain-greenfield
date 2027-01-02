/**
 * COST-FOLLOW-1: the list of every way a design writes into a field forgets
 * none. Every step of the catalogue, every kind of change and every part of the
 * language either writes in that list, shown by an example, or stands here
 * with the reason why it writes nothing. One added tomorrow is red here first.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { BOOKS_ACTS } from '../../packages/canonical-model/src/books-acts.js';
import {
  copiesFromFields,
  designWrites,
  fixedValues,
  releaseDesign,
} from '../../packages/canonical-model/src/design-writes.js';
import { StepLineValue } from '../../packages/canonical-model/src/linked-step.js';
import { PopupRevisionSchema } from '../../packages/canonical-model/src/popup-actions.js';
import { VersionedNormalizedApplicationPackageSchema } from '../../packages/canonical-model/src/schemas.js';
import { STEP_CATALOG } from '../../packages/canonical-model/src/step-catalog.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  formerValuesOf,
  WRITING_KINDS,
} from '../../packages/postgres-provider/src/former-starting-values.js';
import { projectionBinding } from '../../packages/postgres-provider/src/serving-gateways.js';
import {
  guardedFieldIds,
  heldByFormerCopy,
} from '../../packages/runtime/src/agreed-prices.js';
import {
  BILLED,
  BILLED_COST,
  kilnDesign,
  kilnRelease,
  PART_COST,
  RATE,
  USE,
  USE_TOTAL,
  WEAR,
  WEAR_TOTAL,
  WORTH,
} from '../helpers/added-line-costs-fixture.js';
import {
  changeKindBase,
  changeKindCases,
  type ReplayCase,
} from '../helpers/change-kind-cases.js';
import { recordedChanges } from '../helpers/stored-start.js';

type Row = Record<string, unknown>;
const T = (local: string) => `t.app:${local}`;
const ref = (targetId: string) => ({ targetId });
/** By reason: what writes into no field by the word of the design. */
type Exempt = Readonly<Record<string, string>>;
const reasonOf = (exempt: Exempt) =>
  new Map(
    Object.entries(exempt).flatMap(([reason, names]) =>
      names.split(' ').map((name) => [name, reason] as const),
    ),
  );
/** Each of `all` stands in one of the two, and nothing else does. */
function ruledOn(
  all: Iterable<string>,
  writes: Iterable<string>,
  exempt: Exempt,
  what: string,
) {
  const listed = [
    ...writes,
    ...Object.values(exempt).flatMap((names) => names.split(' ')),
  ].sort();
  assert.equal(
    new Set(listed).size,
    listed.length,
    `${what} is ruled on twice`,
  );
  assert.deepEqual(
    listed,
    [...new Set(all)].sort(),
    `${what}: does it write into a field? Put it in design-writes.ts, or here with the reason why not`,
  );
}

// ---- the steps of an action, and the acts behind a button

const STEP_WRITES = [
  'setField',
  // A day of the pressed record, into the one the list makes.
  'copyDay',
  'addLine',
  'makeRecord',
  'billLines',
  'makeBillThere',
  'draftNeeds',
  // It presses a fill, and names the work a clock starts on.
  'fillLines',
  'clockInNamed',
  // What was worked out from the past becomes a number of the company.
  'keepExpected',
  'takeSpare',
  'takeOver',
];
const STEP_EXEMPT: Exempt = {
  'it moves a record, a booking or goods, and fills in no field':
    'handOver return move moveMade collect moveBooked endLost takeStock moveGoods mergeDuplicate',
  'it writes each field from the same field of another record of that type: who may not read it there may not read it here':
    'copyRecord',
  'it copies how many pieces of what onto a slip, never an amount':
    'makeSlip moveLine moveToCompany takeMoveBack addStock takeOffStock',
  'the price rule of the design works out what it charges, on a bill':
    'billTime prepareDue',
  'it posts what is written already':
    'issueBill settle payWhole postJournal openBooks oldBooks bringOlderPapersIn',
  'the engine’s own record of what a cost waits on, or of the asset register: what it comes to is worked out in the books, and told to who may see it there':
    'chooseCosts costsWait costsBack becomeEquipment backToStock chooseWear',
  'the engine’s own note that a choice is not proposed any more: it changes no record':
    'forgetChoice',
  'it takes back what an earlier press did': 'takeBack turnBack undoTaxReturn',
  'the lines of a journal stand ready again on another day, each in the same field of the same kind of record':
    'repeat',
  'the engine’s own record of a tax return and its one entry: the boxes a person reads before the yes':
    'fileTaxReturn',
  'a person types or chooses it, and reads it before the yes':
    'carryIn putAccounts correctTime removeTime orderItems nameOwnCompany moveMoney',
  // BOOKS-PARTS-1: every act on a company as a whole.
  'the ledger’s own record, as a person types it; a review shows what it comes to':
    BOOKS_ACTS.map(({ kind }) => kind).join(' '),
  'what is left to pay of an invoice goes onto its own credit note: what its customer was charged, never what it cost':
    'writeOff',
  'a person chooses the link; what follows from it is what a field starts from, read apart by those who ask':
    'changeLink',
  // ROUTES-3B: the link to what goes out, turns of 1, 2, 3 and what is booked.
  'a person chooses the place and reads the new order and times before the yes: they are worked out, and no field or amount is copied':
    'fitIn bookNewTimes planDay',
  'a person asked for the change and typed it; the steps of an action it lets through are on the list':
    'approveRequest',
  'it opens the form of the record with one more on a line: what that form fills in is on the list':
    'countLine',
  'what is said of a clocked time is kept with the time, never written on a record':
    'fillInTime putBreakBack approveHours takeHoursBack',
  'the engine’s own record of a paper sent, a lot or a code, as a person says it':
    'markSent takeBackSent dateLot allowExpiredLot datesForLots expiredLotRule dateLotsFromList takesFromStock addCode makeCode takeOffCode moveCode',
  'what an owner lets the AI do, what a colleague answers it, and what one colleague tells another: kept by the engine, never on a record':
    'addAiLimit liftAiLimit answerAsk send',
  'the time zone and the start of the day are kept by the calendar, never on a record':
    'setCalendar',
  'the engine’s own row of a mailbox, an email or a stopped address: never a record':
    'connectMailbox renewMailbox connectOutlook signInMailbox wordMailbox testMailbox seeSender takeOverMailbox endMailbox readMailbox readersOfMailbox keepMailbox emptyMailbox blankMail mailWent mailDidNotGo takeBackMail stopAddress allowAddress',
  'at which mailbox a workflow begins; what it writes stands in its own acts':
    'startAtMailbox',
  'a journal draft, whose day and amounts are the books’ own; no field of a design is chosen for them':
    'draftNoBillYet',
  'what a person says of something expected is kept by the engine, never on a record':
    'answerNoBillYet sayNoBillYet',
  'what an owner says of an app, its role and its key is kept beside its connection, never on a record':
    'connectApp chooseAppRole newAppKey endAppKeys turnAppOff turnAppOn pauseApp endApp',
  'what a program may do by itself, and which role a workflow has, is kept beside its signature, never on a record':
    'letProgramAct stopPrograms endStandingYes giveWorkflowRole',
  'it writes again what stood there before, by the edit of the record that wrote it':
    'takeActBack undoAppAct',
  'the ID of the row and the reason a person typed: no amount and no day':
    'sayRight',
  'a note beside the stock, how it was settled, and what a used thing counts on one record; the stock and its cost are not touched':
    'useBeyond settleBeyond sayWorkCost',
  'the clock says it': 'clockIn clockOut',
  'the engine’s own record of goods on hold, of the clock of a workflow, or of who looks after one':
    'holdStock holdTraced releaseStock setClock holdClock startNow giveWorkflow answerFailed',
  'the next number is no value of a field': 'giveNumbers',
  'what a bank says of an account is kept as its own line, never on a record; the books are not touched':
    'nameStatementAccount bringInStatement takeStatementBack startFromLines',
  'a match is kept beside the line and the entry; no field of a record is written':
    'matchLine undoMatch',
  'a connection, its key, and what a person says of its rows are kept beside the lines, never on a record':
    'connectRows askRowsNow renewRowsKey endRows rowsKeyGone answerRow',
  'a link to pay is the engine’s own record beside the paper; no field of it is written':
    'payOnline endPayLink',
  'the amount a payment service confirmed, on the payment it became':
    'bookPayment bookPayments takeBackPayment bringPayout',
  'whose an account is, and which record proves a line, is kept beside both; no field of a record is written':
    'sayHolder unsayHolder tieToLine takeOffLine',
  'every field it writes is named in the rule, and read before the yes; the undo writes none':
    'makeFromRow bookByRules undoMake',
  'it reads, or answers, and writes no record':
    'sendReminder ledgerFile sayYes sayNo stopRun tryAgain emailPaper sendBackRequest customerAccess openLabels goTo openCamera stopBulkJob',
};
test('every step of the catalogue is on the list, or has a reason', () => {
  ruledOn(Object.keys(STEP_CATALOG), STEP_WRITES, STEP_EXEMPT, 'a step');
});

// ---- the parts of the language

interface Node {
  readonly def: Row;
  readonly shape?: Row;
}
const bare = (node: Node): Node => {
  const { type, innerType, in: into } = node.def;
  return innerType && type !== 'array'
    ? bare(innerType as Node)
    : type === 'pipe'
      ? bare(into as Node)
      : node;
};
const shapes = (node: unknown): Row[] => {
  const one = bare(node as Node);
  return one.def.type === 'union'
    ? (one.def.options as Node[]).flatMap(shapes)
    : one.shape
      ? [one.shape]
      : [];
};
const keys = (node: unknown) => [
  ...new Set(shapes(node).flatMap((shape) => Object.keys(shape))),
];
const element = (node: unknown) => bare(node as Node).def.element;
const under = (node: unknown, key: string) =>
  shapes(node).flatMap((shape) => (key in shape ? [shape[key]] : []));
const kindsOf = (node: unknown, key = 'kind') =>
  under(node, key).flatMap((one) => {
    const { values, entries } = bare(one as Node).def;
    return [...((values ?? []) as string[]), ...Object.values(entries ?? {})];
  }) as string[];
const language = VersionedNormalizedApplicationPackageSchema.options.at(-1)!
  .shape as unknown as Row;

const SECTION_WRITES =
  'billingPlans documentGenerations fields lineFills logicBlocks openItems operations ownCompanyBills quantityEntries recordFollowers stateMachines surfaces'.split(
    ' ',
  );
const SECTION_EXEMPT: Exempt = {
  'what a field starts from, read apart by those who ask': 'resolvedValues',
  'worked out from other fields, read apart by those who ask':
    'calculatedDisplayFields derivedDecimals derivedTotals formulaRules rollups',
  'it describes a type, a link, a read or a right, and holds no value':
    'capabilityRequirements connectorBindings createOnlyFields dateTimeFields entities logicalFields modules operationRoleNarrowings package permissions queries relations roleReads staffRoles storageMappings',
  'it says of the design itself what it is, or how it was tried':
    'assertions canonicalizationProfileVersion hashAlgorithm impactAnalyses kind languageVersion normalizationProfileVersion schemaVersion',
  'it shows, finds, prints or sends what is there':
    'changeHistories companyBudget companyLook customerLinks documentEmails documentTemplatePointers documentTemplateRevisions dueRules erasings farDates firstPages mapPlacements menuCounts monthlyBooks newBeside noBillYetRules orderedCosts otherNames ownMenu outsideForms outsidePages outsideViews ownPages partnerCodes recordTrees stepDeadlines',
  'which records can have codes; a code is no field of theirs': 'recordCodes',
  'the copy writes each field from the same field of the first record':
    'recordCopies',
  'which pages and statements of an engine a company placed': 'placedThings',
  'what is written for a box that was put away stands in the design, and is copied from no field':
    'partsAway',
  'in what order work at a place is reached and what may stand on what: it is worked out and read; its three buttons are ruled on as steps':
    'placePlans',
  'which lists have to be empty before a step: it only refuses': 'readyBefore',
  'what a ready-made set asks and which acts it does; the acts write, not it':
    'readySets',
  'how many days back goods may be dated: a limit, and no field': 'stockBack',
  'of which types an ask that was not to be had is kept: it reads an amount and a link, and writes no field':
    'askedShort',
  'what a match with the bank may miss: days, an amount and an account':
    'amountMatching',
  'what a rule writes into the fields of what it makes stands in it, field by field, and is read before the yes':
    'rowRules',
  'which entries are worth a look: it finds them and writes nothing':
    'oddRules',
  'a person types or uploads it':
    'documentCategories documentFields fileImports meterReadings timeClockRules',
  'an engine works it out, on a bill or in the books, by rules of its own':
    'cardCollections costObjects documentMatches documentTaxes ledgerDimensions openItemApplications openItemPostings postingRules progressLinks progressMeasures',
  'which prices a priced line looks in: what it finds is a starting value':
    'catalogPricing',
  'a company’s own code: the design names what it may do, never which value':
    'workflows',
};
const OPERATION_WRITES = ['booking', 'lineStock', 'opens', 'timeClock'];
const OPERATION_EXEMPT: Exempt = {
  'it says what the operation is, and who may do it when':
    'changeApproval confirmation effect kind label lifecycle module operationId permission precondition readBack schemaVersion tier',
  'the engine’s own record of stock, money or time':
    'custody documentPosting gatheredCost orderAction stagedChangeWriter stockBinding stockCost structure workLog',
  'which fields a button may fill: the button itself is on the list':
    'generationTarget',
};
const STEP_PART_WRITES = ['addLine', 'setField'];
const STEP_PART_EXEMPT: Exempt = {
  'it says which step it is, on what, and when':
    'booked keeps kind madeBy onDay operationId operationKind relationId schemaVersion stepId time undoes whenLinkEmpty whenNothing whenRefused',
};
const TARGET_WRITES = ['bill', 'collect', 'create', 'moveLines'];
const TARGET_EXEMPT: Exempt = {
  'it gives back money of a bill at the bill’s own price':
    'correctedTime credit unusedTime',
  'it calls off what an earlier press made': 'takeBack',
};
test('every part of the language is on the list, or has a reason', () => {
  ruledOn(Object.keys(language), SECTION_WRITES, SECTION_EXEMPT, 'a section');
  ruledOn(
    keys(element(language.operations)),
    OPERATION_WRITES,
    OPERATION_EXEMPT,
    'a part of an action',
  );
  const steps = under(element(language.stateMachines), 'transitions').flatMap(
    (one) => under(element(one), 'linkedSteps'),
  );
  ruledOn(
    steps.flatMap((one) => keys(element(one))),
    STEP_PART_WRITES,
    STEP_PART_EXEMPT,
    'a part of a step',
  );
  ruledOn(
    under(element(language.documentGenerations), 'target').flatMap((one) =>
      kindsOf(one),
    ),
    TARGET_WRITES,
    TARGET_EXEMPT,
    'what a button makes',
  );
  // What a column of an added line, and an input of a button, may come from.
  ruledOn(
    kindsOf(StepLineValue),
    ['bookedField', 'bookedLink', 'itemUnit', 'pieceInStock', 'placeItStands'],
    {},
    'a value of an added line',
  );
  ruledOn(
    under(element(PopupRevisionSchema.shape.inputs), 'source').flatMap((one) =>
      kindsOf(one),
    ),
    ['constant', 'recordField'],
    { 'the person types it': 'userEntry' },
    'what an input of a button starts with',
  );
});

const SURFACE_WRITES = [
  'composition',
  'documentEditor',
  'list',
  'popupActions',
];
const SURFACE_EXEMPT: Exempt = {
  'it says what the page is, and how it is found and laid out':
    'archetype dataSource kind label layouts lifecycle module presentation renderer schemaVersion slots statusRoles surfaceId surfaceRole workspace',
  'it shows what is there':
    'board calendar calendarResourceRows form launcher map measure openItemAccount recordTemplateBinding report',
  'a person uploads it': 'recordImport',
};
const FORM_WRITES =
  'createValues headerFields lineCreateValues lineFields lineNumberFieldId parentRelationId'.split(
    ' ',
  );
const FORM_EXEMPT: Exempt = {
  'it says what the form is of, and what it is called':
    'headerFormSurfaceId headerLabel kind lineFormSurfaceId lineQueryId linesLabel recordSurfaceId saveDescription saveMode scope',
  'which stage may still be changed': 'editableStateIds stateFieldId',
  'a person chooses the record': 'headerRelations lineRelations',
  'the act after the save, with what stands in the form': 'saveThen',
};
const ENTRY_WRITES =
  'defaultDaysFromToday defaultFrom defaultNow presentation reference'.split(
    ' ',
  );
const ENTRY_EXEMPT: Exempt = {
  'which field it is, and how it looks': 'dateOnly disclosure fieldId label',
};
const START_WRITES = 'headerFieldId sourceByHeader sourceFieldId tiers'.split(
  ' ',
);
const START_EXEMPT: Exempt = {
  'the chosen record the value is read from': 'referenceFieldId',
};
const TASK_WRITES = ['inputs', 'steps'];
const TASK_EXEMPT: Exempt = {
  'it says what the task is, where it stands and when':
    'actionId conditions datasetId description label navigate orderKey presentation rows stockImpacts',
};
const INPUT_WRITES =
  'defaultFrom perRow periodFrom periodOf presentation'.split(' ');
const INPUT_EXEMPT: Exempt = {
  'which input it is, and what a person may choose':
    'eligibility excludeRecord inputId label labelField orderKey query required type',
};
test('every part of a form and of a task on a page is on the list, or has a reason', () => {
  const surfaces = element(language.surfaces);
  ruledOn(keys(surfaces), SURFACE_WRITES, SURFACE_EXEMPT, 'a part of a page');
  const [editor] = under(surfaces, 'documentEditor');
  ruledOn(keys(editor), FORM_WRITES, FORM_EXEMPT, 'a part of a form');
  for (const fields of ['headerFields', 'lineFields']) {
    const field = element(under(editor, fields)[0]);
    ruledOn(keys(field), ENTRY_WRITES, ENTRY_EXEMPT, 'a part of a form field');
    ruledOn(
      under(field, 'defaultFrom').flatMap(keys),
      START_WRITES,
      START_EXEMPT,
      'what a form field starts from',
    );
    const shown = under(field, 'presentation')[0];
    ruledOn(
      kindsOf(shown),
      ['choice', 'derived'],
      { 'only how it looks': 'multiline' },
      'how a form field is shown',
    );
  }
  const task = element(under(under(surfaces, 'composition')[0], 'actions')[0]);
  ruledOn(keys(task), TASK_WRITES, TASK_EXEMPT, 'a part of a task');
  const input = element(under(task, 'inputs')[0]);
  ruledOn(keys(input), INPUT_WRITES, INPUT_EXEMPT, 'a part of a task input');
  ruledOn(
    kindsOf(under(input, 'presentation')[0]),
    ['choice', 'derived'],
    { 'a person types it': 'multiline stockNumbers' },
    'how a task input is shown',
  );
  const binding = element(
    under(element(under(task, 'steps')[0]), 'bindings')[0],
  );
  ruledOn(
    kindsOf(under(binding, 'value')[0], 'source'),
    'booking generated input literal record selected step timeClock viewer'.split(
      ' ',
    ),
    {},
    'what a step of a task writes',
  );
});

/** Every place of the language that says by its name that it is written into. */
const NAMED_AS_WRITTEN =
  /(?:^|\.)(?:to|\w*[tT]oFieldId|describeFieldId|draftNameFieldId|backLinkRelationId|stampFieldIds\[\]|wordsFieldId|(?:sets\[\]|setField|mark|\w*[cC]reateValues\[\])\.fieldId|(?:addLine|documentEditor)\.\w+Id|asks\.record\.(?:\w+RelationId|dayFieldId|reasonFieldId)|timeClock\.(?:named|startsWithJob)\.(?:relationId|textFieldId|nameFieldId)|madePlan\.\w+|path\[\])$/u;
/** And the others: no word of theirs says it. */
const WRITTEN_UNNAMED = [
  'documentGenerations[].target(moveLines).copyIds[]',
  'documentGenerations[].target(moveLines).sameIds[]',
  'documentTaxes[].lineTaxCodeFieldId',
  'fields[].fieldId',
  'openItemPostings[].counterRole.lineRoleFieldId',
  'openItems[].counterpartyRelationId',
  'openItems[].currencyFieldId',
  'openItems[].dueDateFieldId',
  'openItems[].lines.amountFieldId',
  'operations[].lineStock.host.item',
  'operations[].lineStock.host.lines',
  'operations[].lineStock.host.quantity',
  'operations[].lineStock.host.sets.each',
  'operations[].lineStock.host.sets.of',
  'operations[].opens.links[].relationId',
  'quantityEntries[].baseCodeId',
  'quantityEntries[].evidence.numerator',
  'quantityEntries[].evidence.denominator',
  'quantityEntries[].evidence.direction',
  'quantityEntries[].evidence.sourceId',
  'quantityEntries[].evidence.revision',
  'quantityEntries[].evidence.ownerId',
  'quantityEntries[].evidence.companyId',
  'quantityEntries[].evidence.enteredPlaces',
  'quantityEntries[].evidence.basePlaces',
  'quantityEntries[].fieldId',
  'quantityEntries[].price.fieldId',
  'surfaces[].composition.actions[].inputs[].periodOf.record.end',
  'surfaces[].composition.actions[].inputs[].periodOf.record.start',
  'surfaces[].documentEditor.headerFields[].fieldId',
  'surfaces[].documentEditor.headerFields[].reference.create.fields[].fieldId',
  'surfaces[].documentEditor.headerFields[].reference.create.steps[].fixed[].fieldId',
  'surfaces[].documentEditor.headerFields[].reference.create.steps[].relations[].relationId',
  'surfaces[].documentEditor.lineFields[].fieldId',
  'surfaces[].list.expected.day',
  'surfaces[].list.expected.high',
  'surfaces[].list.expected.likely',
  'surfaces[].list.expected.low',
  'surfaces[].list.expected.madeBy',
  'surfaces[].list.expected.until',
  'surfaces[].list.ordersInto.enough.spare.field',
  'surfaces[].popupActions[].inputs[].binding',
];
const WRITTEN = [
  'billingPlans[].bindings.drafts.wordsFieldId',
  'documentGenerations[].rules.workedOut[].describeFieldId',
  'documentGenerations[].target(bill).draftNameFieldId',
  'documentGenerations[].target(bill).lines(relation).copy[].to',
  'documentGenerations[].target(bill).lines(relation).share.describeFieldId',
  'documentGenerations[].target(bill).lines(relation).words.toFieldId',
  'documentGenerations[].target(bill).lines(taken).copy[].to',
  'documentGenerations[].target(bill).lines(taken).describeFieldId',
  'documentGenerations[].target(bill).lines(time).describeFieldId',
  'documentGenerations[].target(collect).sources[].copy[].to',
  'documentGenerations[].target(collect).sources[].words.toFieldId',
  'documentGenerations[].target(create).backLinkRelationId',
  'documentGenerations[].target(create).header[].to',
  'documentGenerations[].target(create).lines.backLinkRelationId',
  'documentGenerations[].target(create).lines.map[].to',
  'documentGenerations[].target(create).lines.shortfall.toFieldId',
  'documentGenerations[].target(create).mark.fieldId',
  'documentGenerations[].target(create).moreLines[].backLinkRelationId',
  'documentGenerations[].target(create).moreLines[].map[].to',
  'documentGenerations[].target(create).moreLines[].shortfall.toFieldId',
  'documentGenerations[].target(create).ownLine.map[].to',
  'documentGenerations[].target(create).ownLine.unit.toFieldId',
  'documentGenerations[].target(create).stampFieldIds[]',
  'documentGenerations[].target(credit).describeFieldId',
  'documentGenerations[].target(unusedTime|correctedTime).describeFieldId',
  'lineFills[].amounts[].to',
  'lineFills[].map[].to',
  'logicBlocks[].uses[].proposes.steps[].step.addLine.numberFieldId',
  'logicBlocks[].uses[].proposes.steps[].step.addLine.parentRelationId',
  'logicBlocks[].uses[].proposes.steps[].step.setField.fieldId',
  'operations[].booking(unit|pool|class).asks.record.backRelationId',
  'operations[].booking(unit|pool|class).asks.record.dayFieldId',
  'operations[].booking(unit|pool|class).asks.record.header[].to',
  'operations[].booking(unit|pool|class).asks.record.outRelationId',
  'operations[].booking(unit|pool|class).asks.record.ownerRelationId',
  'operations[].booking(unit|pool|class).asks.record.reasonFieldId',
  'operations[].lineStock.host.orderedOn.direct.address.to',
  'operations[].opens.header[].to',
  'operations[].opens.lines.map[].to',
  'operations[].timeClock.named.relationId',
  'operations[].timeClock.named.textFieldId',
  'operations[].timeClock.startsWithJob.nameFieldId',
  'ownCompanyBills[].copies[].to',
  'recordFollowers[].date.to',
  'stateMachines[].transitions[].linkedSteps[].addLine.numberFieldId',
  'stateMachines[].transitions[].linkedSteps[].addLine.parentRelationId',
  'stateMachines[].transitions[].linkedSteps[].setField.fieldId',
  'surfaces[].composition.actions[].steps[].bindings[].path[]',
  'surfaces[].documentEditor.createValues[].fieldId',
  'surfaces[].documentEditor.lineCreateValues[].fieldId',
  'surfaces[].documentEditor.lineNumberFieldId',
  'surfaces[].documentEditor.parentRelationId',
  'surfaces[].list.madePlan.description',
  'surfaces[].list.madePlan.due',
  'surfaces[].list.madePlan.lineNumber',
  'surfaces[].list.madePlan.makes',
  'surfaces[].list.madePlan.name',
  'surfaces[].list.madePlan.partsList',
  'surfaces[].list.madePlan.place',
  'surfaces[].list.madePlan.quantity',
  'surfaces[].list.madePlan.unit',
];
const NOT_WRITTEN: Exempt = {
  'by which links a place plan reads an amount':
    'placePlans[].limits[].amount[].path[] placePlans[].limits[].counts[].path[] placePlans[].limits[].most[].path[]',
  'an answer that a copied choice becomes, no field':
    'documentGenerations[].target(create).header[].options[].to documentGenerations[].target(create).lines.map[].options[].to documentGenerations[].target(create).moreLines[].map[].options[].to',
  'the end of days, or of rows that are looked in':
    'catalogPricing.selectionPolicy.assignmentRange.toFieldId catalogPricing.selectionPolicy.rowRange.toFieldId documentGenerations[].target(collect).periodToFieldId operations[].booking(class).resourcePlan.timeOff.toFieldId operations[].booking(unit).resourcePlan.timeOff.toFieldId operations[].booking(unit|pool|class).resourcePlan.timeOff.toFieldId resolvedValues[](start).bands.upToFieldId resolvedValues[](start).prices.source(lists).assignment.range.toFieldId resolvedValues[](start).prices.source(lists).range.toFieldId resolvedValues[](start).prices.source(offers).range.toFieldId resolvedValues[].selectionPolicy.assignmentRange.toFieldId resolvedValues[].selectionPolicy.rowRange.toFieldId stepDeadlines[].by(workingDays).closed.toFieldId',
  'the last day a paper says it is for: it is read there':
    'noBillYetRules[].period.toFieldId',
  'the stage a paper goes to': 'operations[].documentPosting.state.to',
  'where the partner’s words for a thing are read':
    'partnerCodes[].wordsFieldId',
  'until when a day is worked':
    'operations[].booking(class).resourcePlan.calendar.to operations[].booking(unit).resourcePlan.calendar.to operations[].booking(unit|pool|class).resourcePlan.calendar.to',
  'the unit a report counts another one as':
    'surfaces[].report.body.engine.beside.turns[].to',
  'which record a link names: the link itself is on the list':
    'operations[].opens.links[].to',
  'a company’s own code: the design does not say which value':
    'logicBlocks[].uses[].sets[].fieldId',
  'which booking the step takes it from':
    'logicBlocks[].uses[].proposes.steps[].step.addLine.slotId stateMachines[].transitions[].linkedSteps[].addLine.slotId',
  'what the form is of, and which stage may be changed':
    'surfaces[].documentEditor.headerFormSurfaceId surfaces[].documentEditor.lineFormSurfaceId surfaces[].documentEditor.lineQueryId surfaces[].documentEditor.recordSurfaceId surfaces[].documentEditor.stateFieldId',
  'what the plan reads, and the stage a new record starts in anyway':
    'surfaces[].list.madePlan.draft surfaces[].list.madePlan.figure surfaces[].list.madePlan.neededOn',
};
/** The places of the language: `target(bill)` is the one of that kind. */
const PLACES = (() => {
  const found = new Set<string>();
  const seen = new Map<Node, Set<string>>();
  const kindOf = (option: unknown) => {
    const kind = bare(option as Node).shape?.kind;
    const { values, entries } = kind ? bare(kind as Node).def : {};
    return [
      ...((values ?? []) as string[]),
      ...Object.values((entries ?? {}) as Row),
    ].join('|');
  };
  const walk = (given: unknown, path: string) => {
    const node = bare(given as Node);
    const at = seen.get(node) ?? new Set();
    // A formula holds itself.
    if (at.has(path) || path.length > 200 || node.def.type === 'lazy') return;
    seen.set(node, at.add(path));
    const { type, options, element: one, valueType } = node.def;
    if (node.shape)
      for (const [key, value] of Object.entries(node.shape))
        walk(value, path ? `${path}.${key}` : key);
    else if (type === 'union')
      for (const option of options as unknown[]) {
        const kind = (options as unknown[]).length > 1 && kindOf(option);
        walk(option, kind ? `${path}(${kind})` : path);
      }
    else if (type === 'array') walk(one, `${path}[]`);
    else if (type === 'record') walk(valueType, `${path}{}`);
    else found.add(path);
  };
  for (const [key, value] of Object.entries(language))
    if (!['assertions', 'workflows'].includes(key)) walk(value, key);
  return found;
})();
test('a place that is named as written into is on the list', () => {
  ruledOn(
    [...PLACES].filter((path) => NAMED_AS_WRITTEN.test(path)),
    WRITTEN,
    NOT_WRITTEN,
    'a place that is written into',
  );
  for (const path of WRITTEN_UNNAMED)
    assert.ok(PLACES.has(path), `the language has no ${path}`);
});

/** One example of each place, on plain records or all on a bill: what is
 * written is called `x_…`, and what it comes from `from_…`. */
const X = 'northstar.app:';
const into = (local: string) => `${X}field.custom_x_${local}`;
const linkTo = (local: string) => `${X}relation.custom_x_${local}`;
const from = (local: string) => `${X}field.custom_from_${local}`;
const takes = (local: string) => ({ from: from(local), to: into(local) });
const RECORD_TYPE = `${X}entity.custom_kilns`;
const LINE_TYPE = `${X}entity.custom_kilns_lines`;
const LINES = `${X}relation.custom_kilns_lines_parent`;
const madeBy = (id: string, kind: string, entityId: string) => ({
  operationId: `${X}operation.${id}`,
  label: id,
  effect: { kind, entity: ref(entityId) },
});
const EXAMPLE = {
  fields: [{ fieldId: into('default'), label: 'Size', defaultValue: 3 }],
  billingPlans: [
    { bindings: { drafts: { wordsFieldId: into('plan_words') } } },
  ],
  documentTaxes: [
    { entityId: `${X}entity.bill`, lineTaxCodeFieldId: into('tax') },
  ],
  openItemPostings: [
    {
      openItemEntityId: `${X}entity.bill`,
      counterRole: { lineRoleFieldId: into('role') },
    },
  ],
  openItems: [
    {
      entityId: `${X}entity.bill`,
      currencyFieldId: into('bill_currency'),
      counterpartyRelationId: linkTo('billed_to'),
      dueDateFieldId: into('due'),
      dueTerms: { counterparty: { daysFieldId: from('days') } },
      lines: { amountFieldId: into('charged') },
    },
  ],
  documentGenerations: [
    {
      target: {
        kind: 'create',
        entityId: RECORD_TYPE,
        stampFieldIds: [into('stamp')],
        backLinkRelationId: linkTo('back'),
        mark: { fieldId: into('mark'), optionId: 'x' },
        header: [takes('made')],
        lines: {
          map: [takes('made_line')],
          backLinkRelationId: linkTo('line_back'),
          shortfall: {
            neededFieldId: from('needed'),
            haveFieldId: from('have'),
            toFieldId: into('short'),
          },
        },
        moreLines: [
          {
            map: [takes('made_more')],
            backLinkRelationId: linkTo('more_back'),
            shortfall: {
              neededFieldId: from('more_needed'),
              haveFieldId: from('more_have'),
              toFieldId: into('more_short'),
            },
          },
        ],
        ownLine: {
          map: [takes('own_line')],
          unit: {
            toFieldId: into('own_unit'),
            baseUnitFieldId: from('own_unit'),
          },
        },
      },
    },
    ...[
      {
        kind: 'relation',
        amountFieldId: from('amount'),
        copy: [takes('bill_copy')],
        words: { toFieldId: into('bill_words'), ownFieldId: from('words') },
        share: { describeFieldId: into('share_says') },
        role: { roleId: 'x' },
        taxCode: { code: 'x' },
      },
      {
        kind: 'taken',
        priceFieldId: from('price'),
        copy: [takes('taken_copy')],
        describeFieldId: into('taken_says'),
      },
      {
        kind: 'time',
        rate: { kind: 'field', fieldId: from('rate') },
        describeFieldId: into('time_says'),
      },
    ].map((lines) => ({
      target: {
        kind: 'bill',
        documentEntityId: `${X}entity.bill`,
        counterpartyRelationId: `${X}relation.custom_from_client`,
        currency: { fieldId: from('currency') },
        draftNameFieldId: into(`${lines.kind}_draft`),
        lines,
      },
    })),
    {
      target: {
        kind: 'collect',
        sources: [
          {
            copy: [takes('collected')],
            words: { toFieldId: into('source_words'), ownFieldId: from('w') },
          },
        ],
      },
    },
    {
      target: {
        kind: 'bill',
        documentEntityId: `${X}entity.bill`,
        lines: { kind: 'time' },
      },
      rules: {
        workedOut: [
          {
            name: 'Packing',
            amount: { kind: 'percent', value: { fieldId: from('percent') } },
            of: [{ kind: 'time' }],
            describeFieldId: into('worked_says'),
          },
        ],
      },
    },
    { target: { kind: 'credit', describeFieldId: into('credit_says') } },
    { target: { kind: 'unusedTime', describeFieldId: into('unused_says') } },
    { target: { kind: 'correctedTime', describeFieldId: into('fixed_says') } },
    {
      target: {
        kind: 'moveLines',
        sameIds: [into('same')],
        copyIds: [into('copied')],
      },
    },
  ],
  lineFills: [
    {
      targetEntity: RECORD_TYPE,
      map: [{ ...takes('filled'), scaled: false }],
      amounts: [takes('fill_amount')],
    },
  ],
  operations: [
    madeBy('kiln_update', 'updateRecordEffect', RECORD_TYPE),
    {
      ...madeBy('line_create', 'createRecordEffect', LINE_TYPE),
      inputContract: { relationInputs: [{ relationId: LINES }] },
    },
    {
      label: 'Accept',
      opens: {
        entityId: RECORD_TYPE,
        links: [{ relationId: linkTo('about'), to: 'booked' }],
        header: [takes('opened')],
        lines: { map: [takes('opened_line')] },
      },
    },
    {
      label: 'Exchange',
      booking: {
        kind: 'unit',
        asks: {
          record: {
            entityId: RECORD_TYPE,
            ownerRelationId: linkTo('owner'),
            backRelationId: linkTo('comes_back'),
            outRelationId: linkTo('goes_out'),
            dayFieldId: into('exchange_day'),
            reasonFieldId: into('exchange_reason'),
            header: [takes('exchanged')],
          },
        },
      },
    },
    {
      label: 'Send',
      lineStock: {
        host: { orderedOn: { direct: { address: takes('address') } } },
      },
    },
    {
      label: 'Sell a set',
      lineStock: {
        host: {
          lines: linkTo('part_on'),
          item: linkTo('part_item'),
          quantity: into('part_quantity'),
          sets: {
            of: linkTo('part_of'),
            each: into('part_each'),
            quantity: from('part_quantity'),
          },
        },
      },
    },
    // The list that the parts come from.
    {
      label: 'List',
      structure: { quantity: from('part_each'), item: from('part_item') },
    },
    {
      label: 'Clock in',
      timeClock: {
        named: { relationId: linkTo('job'), textFieldId: into('clock_name') },
        startsWithJob: { nameFieldId: into('job_name') },
      },
    },
  ],
  ownCompanyBills: [{ copies: [takes('own_company')] }],
  recordFollowers: [{ date: takes('follows') }],
  quantityEntries: [
    {
      entityId: LINE_TYPE,
      fieldId: into('quantity'),
      baseCodeId: into('base_code'),
      evidence: Object.fromEntries(
        'numerator denominator direction sourceId revision ownerId companyId enteredPlaces basePlaces'
          .split(' ')
          .map((key) => [key, into(`by_${key.toLowerCase()}`)]),
      ),
      enteredFieldId: from('typed'),
      price: { fieldId: into('unit_price'), enteredFieldId: from('typed_at') },
    },
  ],
  stateMachines: [
    {
      transitions: [
        {
          transitionId: `${X}transition.close`,
          label: 'Close',
          linkedSteps: [
            {
              operationId: `${X}operation.kiln_update`,
              setField: { fieldId: into('set'), value: { kind: 'today' } },
            },
            {
              operationId: `${X}operation.kiln_update`,
              setField: {
                fieldId: into('day_copied'),
                value: { kind: 'field', fieldId: from('day_copied') },
              },
            },
            {
              operationId: `${X}operation.line_create`,
              addLine: {
                parentRelationId: linkTo('added_to'),
                numberFieldId: into('added_number'),
                values: {
                  [into('added')]: {
                    kind: 'bookedField',
                    fieldId: from('added'),
                  },
                },
              },
            },
          ],
        },
      ],
    },
  ],
  logicBlocks: [
    {
      logicBlockId: 'careful',
      uses: [
        {
          proposes: {
            transitionId: `${X}transition.close`,
            position: 1,
            steps: [
              {
                operationId: `${X}operation.kiln_update`,
                setField: {
                  fieldId: into('rule_set'),
                  value: { kind: 'today' },
                },
              },
              {
                operationId: `${X}operation.line_create`,
                addLine: {
                  parentRelationId: linkTo('rule_added_to'),
                  numberFieldId: into('rule_number'),
                },
              },
            ].map((step) => ({ port: 'yes', step })),
          },
        },
      ],
    },
  ],
  queries: [
    { queryId: `${X}query.kilns`, sourceEntityId: RECORD_TYPE },
    { queryId: `${X}query.lines`, sourceEntityId: LINE_TYPE },
    { queryId: `${X}query.items`, sourceEntityId: `${X}entity.item` },
  ],
  surfaces: [
    {
      surfaceId: `${X}surface.kiln_form`,
      label: 'New kiln',
      dataSourceQueryId: `${X}query.kilns`,
      documentEditor: {
        headerFormSurfaceId: `${X}surface.kiln_form`,
        lineQueryId: `${X}query.lines`,
        parentRelationId: linkTo('form_parent'),
        lineNumberFieldId: into('form_number'),
        createValues: [
          { fieldId: into('first'), value: { source: 'literal', value: 'x' } },
        ],
        lineCreateValues: [
          {
            fieldId: into('line_first'),
            value: { source: 'literal', value: 'x' },
          },
        ],
        headerFields: [
          {
            fieldId: into('form'),
            defaultFrom: { sourceFieldId: from('chosen') },
            reference: {
              create: {
                fields: [
                  {
                    fieldId: into('new_field'),
                    presentation: { kind: 'choice', defaultValue: 'x' },
                  },
                ],
                steps: [
                  {
                    fixed: [{ fieldId: into('new_fixed'), value: 'x' }],
                    relations: [{ relationId: linkTo('new_of') }],
                  },
                ],
              },
            },
          },
        ],
        lineFields: [
          {
            fieldId: into('form_line'),
            presentation: {
              kind: 'derived',
              sourceByHeader: {
                cases: [{ value: 'x', sourceFieldId: from('case') }],
              },
            },
          },
        ],
      },
      popupActions: [
        {
          status: 'active',
          label: { text: 'Set' },
          target: {
            kind: 'update',
            operationId: `${X}operation.kiln_update`,
          },
          inputs: [
            {
              binding: into('pressed'),
              source: { kind: 'recordField', fieldId: from('pressed') },
            },
          ],
        },
      ],
      composition: {
        actions: [
          {
            label: 'Receive',
            inputs: [
              {
                inputId: 'dates',
                periodOf: {
                  record: { start: into('starts'), end: into('ends') },
                },
              },
            ],
            steps: [
              {
                operation: ref(`${X}operation.kiln_update`),
                bindings: [
                  {
                    path: [into('tasked')],
                    value: { source: 'record', field: from('tasked') },
                  },
                ],
              },
            ],
          },
        ],
      },
      list: {
        madePlan: Object.fromEntries(
          'makes quantity name due place partsList lineNumber description unit'
            .split(' ')
            .map((key) => [key, into(`plan_${key.toLowerCase()}`)]),
        ),
        expected: {
          ...Object.fromEntries(
            'day until likely low high madeBy'
              .split(' ')
              .map((key) => [key, into(`expected_${key.toLowerCase()}`)]),
          ),
          past: { amount: from('past') },
        },
        ordersInto: { enough: { spare: { field: into('spare') } } },
      },
    },
  ],
};
/** What stands in a design at a place of the language. */
const standsAt = (design: unknown, path: string): string[] => {
  let at: unknown[] = [design];
  for (const [, key, kind, many] of path.matchAll(
    /([^.()[\]]+)(?:\(([^)]*)\))?((?:\[\])*)(?:\.|$)/gu,
  )) {
    at = at.flatMap((one) => {
      const next = (one as Row | undefined)?.[key!];
      return next === undefined ? [] : many ? (next as unknown[]) : [next];
    });
    if (kind)
      at = at.filter((one) =>
        kind.split('|').includes(String((one as Row).kind)),
      );
  }
  return at as string[];
};
test('each place that is written into has an example, and the list gives it', () => {
  const given = new Set(designWrites(EXAMPLE).map(({ to }) => to));
  const seen = new Set<string>();
  for (const path of [...WRITTEN, ...WRITTEN_UNNAMED]) {
    const ids = standsAt(EXAMPLE, path);
    // Each kind of a place has one of its own: both that give time back.
    const kinds = /\(([^)]*)\)/u.exec(path)?.[1]?.split('|') ?? [];
    const needs = kinds.includes('unusedTime') ? kinds.length : 1;
    assert.ok(ids.length >= needs, `no example for ${path}`);
    for (const id of ids) {
      assert.ok(given.has(id), `the list does not give ${path}: ${id}`);
      seen.add(id);
    }
  }
  // The columns of an added line are keys, so no path names them.
  assert.deepEqual(
    [...given].filter((id) => !seen.has(id)),
    [into('added')],
    'an example no place names',
  );
});

/** All the ways a value of the chosen record or of the page comes into a field
 * of a form or of a task: one line for each. */
test('a form and a task say each field a value comes from', () => {
  const form = (field: Row) => ({
    surfaces: [
      {
        label: 'New pot',
        documentEditor: { headerFields: [{ fieldId: T('a'), ...field }] },
      },
    ],
  });
  const byHeader = {
    sourceByHeader: {
      headerFieldId: T('money'),
      cases: ['b', 'c'].map((one) => ({ value: one, sourceFieldId: T(one) })),
    },
  };
  const table = { rows: { valueFieldId: T('listed') } };
  const task = (value: Row, input: Row = {}) => ({
    surfaces: [
      {
        composition: {
          children: [
            {
              datasetId: 'rows',
              columns: [{ columnId: 'c', field: T('col') }],
            },
          ],
          actions: [
            {
              label: 'Take in',
              inputs: [{ inputId: 'i', ...input }],
              steps: [{ bindings: [{ path: ['values', T('a')], value }] }],
            },
          ],
        },
      },
    ],
  });
  const typed = { source: 'input', inputId: 'i' };
  const column = { datasetId: 'rows', columnId: 'c' };
  const cases: [unknown, unknown[]][] = [
    [form({ defaultFrom: { sourceFieldId: T('b') } }), ['b']],
    [form({ defaultFrom: { headerFieldId: T('b') } }), ['b']],
    [
      form({ defaultFrom: { ...byHeader, tiers: table } }),
      ['b', 'c', 'listed'],
    ],
    [form({ presentation: { kind: 'derived', ...byHeader } }), ['b', 'c']],
    [form({ presentation: { kind: 'derived', sourceFieldId: T('b') } }), ['b']],
    [
      form({
        presentation: { kind: 'derived', tiers: { ...table, pick: 'table' } },
      }),
      [{ kind: 'table' }],
    ],
    [form({ presentation: { kind: 'choice', defaultValue: 'x' } }), ['x']],
    [form({ defaultDaysFromToday: 3 }), [{ kind: 'today', days: 3 }]],
    [form({ defaultNow: true }), [{ kind: 'now' }]],
    [task({ source: 'record', field: T('b') }), ['b']],
    [task({ source: 'selected', field: T('b') }), ['b']],
    [task({ source: 'step', stepId: 's', field: T('b') }), ['b']],
    [
      task({ source: 'record', field: 'recordId' }),
      [{ kind: 'record', field: 'recordId' }],
    ],
    [task({ source: 'literal', value: 'x' }), ['x']],
    [task({ source: 'generated', value: 'instant' }), [{ kind: 'instant' }]],
    [task(typed), []],
    [task(typed, { defaultFrom: { field: T('b') } }), ['b']],
    [
      task(typed, {
        defaultFrom: { field: T('b'), valueField: ref(T('c')) },
      }),
      ['b', 'c'],
    ],
    [
      task(typed, {
        presentation: { defaultFrom: { field: T('b') }, defaultValue: 'x' },
      }),
      ['b', 'x'],
    ],
    [task(typed, { presentation: { kind: 'derived', column } }), ['col']],
    [task(typed, { perRow: { fillFrom: column } }), ['col']],
    [task(typed, { periodFrom: { start: T('b'), end: T('c') } }), ['b', 'c']],
  ];
  for (const [design, expected] of cases)
    assert.deepEqual(
      says(design).map(([to, value]) => [to, value]),
      expected.map((one) => ['a', one]),
      JSON.stringify(design),
    );
  // A command takes a plain word, and no field.
  assert.deepEqual(
    says({
      surfaces: [
        {
          composition: {
            actions: [
              {
                steps: [
                  {
                    bindings: [
                      {
                        path: ['reason'],
                        value: { source: 'record', field: T('b') },
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
      ],
    }),
    [],
  );
});
// ---- the kinds of change

/** Their recorded example writes into a field, and the list says so. */
const EXAMPLE_WRITES =
  'addLineTable declareClockStart declareDocumentGeneration declareDueTerms declareExpectedNeed declareLineFill declareMadePlan declareOwnCompanyBills'.split(
    ' ',
  );
/** They may; their example does not, and a test here or beside does. */
const MAY_WRITE = {
  addLinkedStep: 'the kilns of this file, and the design below',
  addPopupActionRevision: 'the design below',
  changeSet: 'each of its members',
  declareBookingSlot: 'an exchange that is written down, below',
  declareFollower: 'a date that goes along, below',
  declareLifecycle: 'a receipt in the unit it is typed in, below',
  declareLiveChange:
    'whatever kind comes back by it: lines do in the designs of live-chance',
  declareLineStock:
    'the address of a direct delivery and the parts of a set, below',
  extendLifecycle: 'a receipt in the unit it is typed in, below',
  saveLogicBlock: 'the steps a rule proposes, below',
};
const CHANGE_EXEMPT: Exempt = {
  'it says what is read to work out an order, its times and what fits':
    'declarePlacePlan declareLoadLimits',
  'what a field starts from or is worked out from, read apart':
    'addCalculatedDisplayField addDerivedValue declareStartingValue',
  'it shows, orders, finds or lays out what is there':
    'addBoardViewRevision addCalendarResourceRowsRevision addCalendarViewRevision addLayoutRevision addMapPlacement addMapViewRevision addMeasureRevision addMetricCard addPresentationRevision addRecordTemplateBindingRevision addReportRevision addTimelineViewRevision addWorkPlan arrangeLayout declareBudget declareChangeHistory declareCompanyLook declareDue declareEnginePart declareErasing declareFarDates declareFirstPage declareMatching declareMenu declareMenuCount declareMonthlyBooks declareNewBeside declareNoBillYet declareOrderedCost declareOtherNames declareOutsideForm declareOutsidePage declareOutsideView declarePartnerCodes declareReadySet declareRecordTree declareStepDeadline saveListView',
  'it adds a type, a field, a link or a choice, and a person fills it':
    'addAddressField addChoice addDateTimeField addDocumentField addField addLink addMeterReading addRecordType addUploadCategory declareFileImport declareLinkLater declareResultMark',
  'it says who may do or see something, and when':
    'addValidation declareKeptLinks declareKeptWhile declareOddRule declarePermissionByName declareReadyBefore declareRecordCodes declareResourceBlock declareResourceEligibility declareRoleReads declareTakenLimit guardMove limitBookingStates narrowPermission removeCompanyRule requireApproval saveStaffRole unNarrowPermission',
  'a copy writes each field from the same field of the first record':
    'declareRecordCopy',
  'an engine works it out, on a bill, in the books or in stock':
    'addPostingRule addRatePlanVersion bindRatePlan declareCostLines declareCostPlan declareDocumentMatch declareDocumentTax declareHeldMoney declareItemFlow declareJournalCostObject declareJournalTax declareLabourCost declareOpenItem declareOpenItemApplication declareOpenItemCarryIn declareOpenItemPosting declarePreparedBills declareStockCosts declareStructure endPostingRule',
  'the clock, the diary or the next number says it':
    'addBookingSlotTasks addTimeEntries addWorkLog declareBookableResource declareBookingClass declareBookingSet declareClockAsks declareClockStages declareDayClock declareNumbering declareTimeCorrections setTimeClockRules',
  'it prints, sends or shows somebody outside what is there':
    'addDocumentTemplateRevision amendSignatureConsent declareCustomerLink declareDocumentEmail retireDocumentTemplate retireSignatureSlot',
  'a rule for rows: every field it writes is named in it, and what comes of a row is read before the yes':
    'declareRowRule',
  'a person reads each price on the form, and it starts as the same field did':
    'declareBuyingOrders',
  'a company’s own code: the design names what it may do, never which value':
    'saveWorkflow',
};
test('every kind of change is on the list, or has a reason', () => {
  const cases = Object.entries<ReplayCase>(changeKindCases);
  ruledOn(
    cases.map(([kind]) => kind),
    [...EXAMPLE_WRITES, ...Object.keys(MAY_WRITE)],
    CHANGE_EXEMPT,
    'a kind of change',
  );
  // COST-LATER-1: of older releases, those such a change made are read.
  assert.deepEqual(
    [...WRITING_KINDS].sort(),
    // Stored formulas have their own input reader, even when there is
    // no copy operation anywhere in the company's design.
    [...EXAMPLE_WRITES, ...Object.keys(MAY_WRITE), 'addDerivedValue']
      .filter((kind) => kind !== 'changeSet')
      .sort(),
  );
  const reasons = reasonOf(CHANGE_EXEMPT);
  for (const [kind, { source, prefix = [], change }] of cases) {
    const writes = (chain: readonly unknown[]) => {
      const done = applyCustomizationPatches(
        source ?? changeKindBase,
        recordedChanges(chain),
        undefined,
        true,
      );
      assert.ok(done.status === 'applied', JSON.stringify(done));
      return designWrites(done.authored).map((one) => JSON.stringify(one));
    };
    const before = new Set(
      prefix.length
        ? writes(prefix)
        : designWrites(source ?? changeKindBase).map((one) =>
            JSON.stringify(one),
          ),
    );
    const more = writes([...prefix, change]).filter((one) => !before.has(one));
    if (EXAMPLE_WRITES.includes(kind))
      assert.ok(more.length, `${kind} writes, and the list does not say so`);
    else if (reasons.has(kind))
      assert.deepEqual(more, [], `${kind} writes: ${reasons.get(kind)!}`);
  }
});

// ---- each way, once

const edit = {
  operationId: T('operation.pot_update'),
  label: 'Edit',
  effect: { kind: 'updateRecordEffect', entity: ref(T('entity.pot')) },
};
const says = (design: unknown) =>
  designWrites(design).map((one) => [
    one.to.replace(/^t\.app:/u, ''),
    'from' in one ? one.from.replace(/^t\.app:/u, '') : one.value,
    one.by,
  ]);
const pair = (from: string, to: string) => ({ from: T(from), to: T(to) });

test('each way of writing says the field, what comes into it and what does it', () => {
  const button = (target: Row, more: Row = {}) => ({
    documentGenerations: [{ label: 'Make', target, ...more }],
  });
  const design: [string, unknown, unknown[]][] = [
    [
      'the value a new record starts with',
      { fields: [{ fieldId: T('a'), label: 'Size', defaultValue: 3 }] },
      [['a', 3, 'the value a new record starts with in “Size”']],
    ],
    [
      'a button that makes a record',
      button({
        kind: 'create',
        entityId: T('entity.pot'),
        stampFieldIds: [T('at')],
        backLinkRelationId: T('made_from'),
        mark: { fieldId: T('way'), optionId: T('back') },
        header: [pair('a', 'b')],
        lines: {
          map: [pair('c', 'd')],
          shortfall: {
            neededFieldId: T('needed'),
            haveFieldId: T('have'),
            toFieldId: T('short'),
          },
        },
        ownLine: {
          map: [pair('e', 'f')],
          unit: { toFieldId: T('unit'), baseUnitFieldId: T('base') },
        },
      }),
      [
        ['at', { kind: 'now' }, 'the button “Make”'],
        ['b', 'a', 'the button “Make”'],
        ['d', 'c', 'the button “Make”'],
        ['f', 'e', 'the button “Make”'],
        ['made_from', { kind: 'record' }, 'the button “Make”'],
        ['short', 'have', 'the button “Make”'],
        ['short', 'needed', 'the button “Make”'],
        ['unit', 'base', 'the button “Make”'],
        ['way', T('back'), 'the button “Make”'],
      ],
    ],
    [
      'a button that bills',
      {
        ...button({
          kind: 'bill',
          documentEntityId: T('entity.bill'),
          counterpartyRelationId: T('buyer'),
          currency: { code: 'CAD' },
          lines: {
            amountFieldId: T('amount'),
            taxCode: { code: 'GST' },
            copy: [pair('a', 'b')],
            words: { toFieldId: T('words'), ownFieldId: T('own') },
            share: { describeFieldId: T('says') },
          },
        }),
        openItems: [
          {
            entityId: T('entity.bill'),
            currencyFieldId: T('currency'),
            counterpartyRelationId: T('billed_to'),
            lines: { amountFieldId: T('charged') },
          },
        ],
        documentTaxes: [
          { entityId: T('entity.bill'), lineTaxCodeFieldId: T('tax') },
        ],
      },
      [
        ['b', 'a', 'the button “Make”'],
        ['billed_to', 'buyer', 'the button “Make”'],
        ['charged', 'amount', 'the button “Make”'],
        ['currency', 'CAD', 'the button “Make”'],
        ['says', 'amount', 'the button “Make”'],
        ['says', { kind: 'words' }, 'the button “Make”'],
        ['tax', 'GST', 'the button “Make”'],
        ['words', 'own', 'the button “Make”'],
      ],
    ],
    [
      'a button that moves lines into a new record',
      button({ kind: 'moveLines', sameIds: [T('a')], copyIds: [T('b')] }),
      [
        ['a', 'a', 'the button “Make”'],
        ['b', 'b', 'the button “Make”'],
      ],
    ],
    [
      'an opened record, an exchange and a direct delivery',
      {
        operations: [
          {
            label: 'Accept',
            opens: {
              links: [{ relationId: T('about'), to: 'booked' }],
              header: [pair('a', 'b')],
              lines: { map: [pair('c', 'd')] },
            },
          },
          {
            label: 'Exchange',
            booking: { asks: { record: { header: [pair('e', 'f')] } } },
          },
          {
            label: 'Send',
            lineStock: {
              host: { orderedOn: { direct: { address: pair('g', 'h') } } },
            },
          },
        ],
      },
      [
        ['about', { kind: 'booked' }, 'the step “Accept”'],
        ['b', 'a', 'the step “Accept”'],
        ['d', 'c', 'the step “Accept”'],
        ['f', 'e', 'the exchange “Exchange”'],
        ['h', 'g', 'the step “Send”'],
      ],
    ],
    [
      'a fill',
      {
        lineFills: [
          {
            scale: { targetQuantityField: T('many') },
            map: [
              { ...pair('a', 'b'), scaled: false },
              { ...pair('c', 'd'), scaled: true },
            ],
            amounts: [pair('e', 'f')],
          },
        ],
      },
      [
        ['b', 'a', 'the fill'],
        ['d', 'c', 'the fill'],
        ['d', 'many', 'the fill'],
        ['f', 'e', 'the fill'],
      ],
    ],
    [
      'a step of an action, and one a company rule proposes',
      {
        operations: [edit],
        stateMachines: [
          {
            transitions: [
              {
                transitionId: T('close'),
                label: 'Close',
                linkedSteps: [
                  {
                    operationId: edit.operationId,
                    setField: { fieldId: T('a'), value: { kind: 'today' } },
                  },
                ],
              },
            ],
          },
        ],
        logicBlocks: [
          {
            logicBlockId: 'careful',
            uses: [
              {
                proposes: {
                  transitionId: T('close'),
                  position: 1,
                  steps: [
                    {
                      port: 'yes',
                      step: {
                        operationId: edit.operationId,
                        addLine: {
                          parentRelationId: T('of'),
                          numberFieldId: T('number'),
                          values: {
                            [T('b')]: { kind: 'bookedField', fieldId: T('c') },
                            [T('n')]: { kind: 'pieceInStock' },
                          },
                          relations: {
                            [T('at')]: {
                              kind: 'placeItStands',
                              relationId: T('home'),
                            },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
      [
        ['a', { kind: 'today' }, 'the step “Close”'],
        ['at', 'home', 'the step “Close”'],
        ['b', 'c', 'the step “Close”'],
        ['n', { kind: 'pieceInStock' }, 'the step “Close”'],
        ['number', { kind: 'nextNumber' }, 'the step “Close”'],
        ['of', { kind: 'record' }, 'the step “Close”'],
      ],
    ],
    [
      'a button on a page',
      {
        operations: [edit],
        surfaces: [
          {
            popupActions: [
              {
                status: 'active',
                label: { text: 'Set' },
                target: { kind: 'update', operationId: edit.operationId },
                inputs: [
                  {
                    binding: T('a'),
                    source: { kind: 'recordField', fieldId: T('b') },
                  },
                  { binding: T('c'), source: { kind: 'constant', value: 'x' } },
                  { binding: T('d'), source: { kind: 'userEntry' } },
                ],
              },
            ],
          },
        ],
      },
      [
        ['a', 'b', 'the button “Set”'],
        ['c', 'x', 'the button “Set”'],
      ],
    ],
    [
      'a record that follows, a typed unit and the bill to an own company',
      {
        recordFollowers: [{ date: pair('a', 'b') }, {}],
        quantityEntries: [
          {
            fieldId: T('c'),
            enteredFieldId: T('d'),
            price: { fieldId: T('e'), enteredFieldId: T('f') },
          },
        ],
        ownCompanyBills: [{ copies: [pair('g', 'h')] }],
      },
      [
        ['b', 'a', 'the record that follows'],
        ['c', 'd', 'the unit it is typed in'],
        ['e', 'f', 'the unit it is typed in'],
        ['h', 'g', 'the bill to an own company'],
      ],
    ],
    [
      'what a bill takes from fields: its tax code, its kind and when it is due',
      {
        ...button({
          kind: 'bill',
          documentEntityId: T('entity.bill'),
          lines: {
            taxCode: { fieldId: T('code') },
            role: { fieldId: T('kind') },
          },
        }),
        openItems: [
          {
            entityId: T('entity.bill'),
            dueDateFieldId: T('due'),
            dueTerms: {
              counterparty: {
                daysFieldId: T('days'),
                endOfNextMonthFieldId: T('month_end'),
              },
              orders: [{ daysFieldId: T('order_days') }],
            },
          },
        ],
        documentTaxes: [
          { entityId: T('entity.bill'), lineTaxCodeFieldId: T('tax') },
        ],
        openItemPostings: [
          {
            openItemEntityId: T('entity.bill'),
            counterRole: { lineRoleFieldId: T('role') },
          },
        ],
      },
      [
        ['due', 'days', 'when it is due'],
        ['due', 'month_end', 'when it is due'],
        ['due', 'order_days', 'when it is due'],
        ['role', 'kind', 'the button “Make”'],
        ['tax', 'code', 'the button “Make”'],
      ],
    ],
    [
      'the day a record to be made is due',
      { surfaces: [{ list: { madePlan: { due: T('a'), neededOn: T('b') } } }] },
      [
        ['a', 'b', 'the plan of what to make'],
        ['a', { kind: 'planned' }, 'the plan of what to make'],
      ],
    ],
  ];
  for (const [name, def, expected] of design)
    assert.deepEqual(says(def), expected, name);
  assert.deepEqual(designWrites({}), []);
  assert.deepEqual(designWrites(undefined), []);
});

test('the two questions part the list, and its order is not that of the design', () => {
  const design = kilnDesign();
  assert.deepEqual(
    [...copiesFromFields(design), ...fixedValues(design)].length,
    designWrites(design).length,
  );
  const turned = {
    ...design,
    operations: [...(design.operations as Row[])].reverse(),
    fields: [...(design.fields as Row[])].reverse(),
    surfaces: [...(design.surfaces as Row[])].reverse(),
  };
  assert.deepEqual(designWrites(turned), designWrites(design));
});

// ---- who asks it: a cost and an agreed price

const viewOf = (release: unknown) => {
  const { compiled } = parseCompiledApplication(release).application;
  const of = (family: string) => projectionBinding(compiled, family);
  return {
    projections: {
      operation: of(PROJECTION_FAMILY_IDS.operationCatalog),
      query: of(PROJECTION_FAMILY_IDS.queryCatalog),
      surface: of(PROJECTION_FAMILY_IDS.surfaceManifest),
    },
  };
};
test('a cost and an agreed price are followed onto the line a step adds, and into its totals', () => {
  const view = viewOf(kilnRelease());
  const guarded = guardedFieldIds(view as never);
  assert.ok(guarded.has(WORTH) && guarded.has(RATE));
  for (const id of [WEAR, USE])
    assert.ok(guarded.has(id), `the added line gives it away: ${id}`);
  for (const id of [WEAR_TOTAL, USE_TOTAL])
    assert.ok(guarded.has(id), `the total gives it away: ${id}`);
  // A running release says the same of itself as the design it was made from.
  assert.deepEqual(
    designWrites(releaseDesign(view.projections as never)),
    designWrites(kilnDesign()).filter(({ by }) => !by.startsWith('the value')),
  );
});

test('a line a step adds to an invoice keeps its price for whoever reads the invoice', () => {
  const release = viewOf(kilnRelease());
  const operation = structuredClone(release.projections.operation.payload) as {
    operations: Row[];
  };
  // The firings are what is owed, and their lines what it is for.
  operation.operations[0]!.openItem = {
    item: {
      entityId: 'northstar.app:entity.custom_firings',
      lines: {
        relationId: 'northstar.app:relation.custom_firings_lines_parent',
      },
    },
  };
  const guarded = guardedFieldIds({
    projections: { ...release.projections, operation: { payload: operation } },
  } as never);
  assert.ok(guarded.has(WORTH));
  for (const id of [WEAR, USE, WEAR_TOTAL, USE_TOTAL])
    assert.ok(!guarded.has(id), `an invoice hides its own price: ${id}`);
});

test('a cost that a fill copies onto the lines of an invoice stays withheld there', () => {
  const guarded = guardedFieldIds(viewOf(kilnRelease()) as never);
  assert.ok(guarded.has(PART_COST));
  assert.ok(guarded.has(BILLED_COST), 'the invoice tells what the item costs');
  assert.ok(!guarded.has(BILLED), 'an invoice hides what it charges');
});

test('what a step and a fill of an older release copied stays withheld, as it was then', async () => {
  const release = viewOf(kilnRelease());
  const operation = structuredClone(release.projections.operation.payload) as {
    operations: Row[];
  };
  // Today: the same design, without the step and without the fill.
  for (const one of operation.operations) {
    delete (one.effect as Row).linkedSteps;
    delete one.lineFill;
  }
  const live = {
    projections: { ...release.projections, operation: { payload: operation } },
  };
  const today = guardedFieldIds(live as never);
  for (const id of [WEAR, USE, WEAR_TOTAL, USE_TOTAL, BILLED_COST])
    assert.ok(!today.has(id), `the step or the fill is still live: ${id}`);
  const day = (at: number) => new Date(Date.UTC(2026, 0, at));
  const swap = (
    id: string,
    after: string | null,
    writes: boolean,
    at: number,
  ) => ({ id, after, writes, starts: false, since: day(at) });
  const older = async (swaps: unknown[]) =>
    formerValuesOf(
      {
        query: async (sql: string) => ({
          rows: sql.includes('desired_state')
            ? [
                {
                  id: 'kilns',
                  desired_state: Buffer.from(JSON.stringify(kilnDesign())),
                },
              ]
            : swaps,
        }),
      } as never,
      { tenantId: 't', environmentId: 'e' } as never,
      live as never,
    );
  const { copies, unread } = await older([
    swap('kilns', null, true, 1),
    // Pages alone: it still has the step, and is not read.
    swap('pages', 'kilns', false, 2),
    swap('empty', 'pages', false, 3),
  ]);
  assert.deepEqual(unread, []);
  const guarded = guardedFieldIds({ ...live, formerCopies: copies } as never);
  for (const id of [WEAR, USE, WEAR_TOTAL, USE_TOTAL, BILLED_COST])
    assert.ok(guarded.has(id), `what was copied before is shown: ${id}`);
  assert.ok(!guarded.has(BILLED), 'an invoice hides what it charged');
});

test('why a field keeps an amount back is said beside a former starting value too', () => {
  const release = viewOf(kilnRelease());
  const X = 'northstar.app:';
  const entityId = `${X}entity.custom_refits`;
  const kept = `${X}field.custom_refits_kept`;
  const copy = {
    entityId,
    fieldId: kept,
    from: PART_COST,
    by: 'the step “Fire”',
    prices: [],
  };
  // The starting value of some other field, changed or taken off.
  const start = {
    entityId,
    fieldId: `${X}field.custom_refits_other`,
    basisFieldId: `${X}field.custom_refits_other_basis`,
    sources: [entityId],
    from: [],
    copies: [],
    markUp: [],
    prices: [],
  };
  const formerStarts = [start];
  const view = { ...release, formerStarts, formerCopies: [copy] } as never;
  // Asked twice: neither answer is remembered as the other.
  for (const time of ['first', 'second']) {
    assert.deepEqual(
      heldByFormerCopy(view),
      [copy],
      `the ${time} time nothing says why the field is withheld`,
    );
    assert.ok(guardedFieldIds(view).has(kept), 'it is no longer withheld');
  }
  // Asked before any page of this release, and with nothing but the copy.
  const alone = { ...release, formerCopies: [copy] } as never;
  assert.deepEqual(heldByFormerCopy(alone), [copy]);
  assert.ok(!guardedFieldIds(release as never).has(kept));
  // A starting value that keeps it back as well: the copy alone does not.
  const both = [{ ...start, fieldId: kept, from: [PART_COST] }];
  assert.deepEqual(
    heldByFormerCopy({
      ...release,
      formerStarts: both,
      formerCopies: [copy],
    } as never),
    [],
  );
});

test('while older releases are unread, every number a company added is withheld', () => {
  const release = viewOf(kilnRelease());
  const size = 'northstar.app:field.custom_refits_size';
  assert.ok(!guardedFieldIds(release as never).has(size));
  const formerUnread = [
    { entityId: 'northstar.app:entity.custom_refits', fieldId: size },
  ];
  assert.ok(
    guardedFieldIds({ ...release, formerUnread } as never).has(size),
    'is shown before it is known',
  );
});

/** What main (5d5a975ddf) followed, word for word: a button that makes a
 * record, a step that opens one and the amounts of a fill. */
function followedOnMain(projections: {
  readonly operation: { readonly payload: { readonly operations: Row[] } };
  readonly surface: { readonly payload: unknown };
}): string[] {
  const rowsAt = (value: unknown, key: string) =>
    ((value as Row | null | undefined)?.[key] ?? []) as Row[];
  const { operations } = projections.operation.payload;
  const invoices = new Set(
    operations.map(
      (o) => ((o.openItem as Row | undefined)?.item as Row)?.entityId,
    ),
  );
  return [
    ...rowsAt(projections.surface.payload, 'documentGenerations').map(
      (generation) => generation.target,
    ),
    ...operations.map((o) => o.opens),
    ...operations.map(({ lineFill }) => {
      const fill = lineFill as Row | undefined;
      return (
        fill && {
          entityId: fill.targetLineEntity,
          lines: { map: rowsAt(fill, 'amounts') },
        }
      );
    }),
  ].flatMap((made) => {
    if (typeof made !== 'object' || made === null) return [];
    const { entityId, header, lines } = made as Row;
    if (invoices.has(entityId)) return [];
    return [...rowsAt({ header }, 'header'), ...rowsAt(lines, 'map')]
      .map(({ to }) => String(to))
      .filter((to) => to.includes(':field.custom_'));
  });
}
test('nothing that main withholds is shown: each way, on a record and on an invoice', () => {
  const COST = `${X}field.item_standard_cost_cad`;
  /** The example as a running release has it, each amount from the cost. */
  const answers = (invoice: boolean) => {
    const told = JSON.parse(
      JSON.stringify(EXAMPLE).replaceAll(
        /northstar\.app:field\.custom_from_\w+/gu,
        COST,
      ),
    ) as typeof EXAMPLE;
    const [fill] = told.lineFills;
    const projections = {
      query: { payload: { queries: told.queries } },
      operation: {
        payload: {
          operations: [
            ...told.operations.map((one, at) => ({
              ...one,
              ...(at === 0 && {
                openItem: invoice
                  ? {
                      item: {
                        entityId: RECORD_TYPE,
                        lines: { relationId: LINES },
                      },
                    }
                  : undefined,
                effect: {
                  ...madeBy('', 'updateRecordEffect', RECORD_TYPE).effect,
                  linkedSteps:
                    told.stateMachines[0]!.transitions[0]!.linkedSteps,
                },
              }),
            })),
            { lineFill: { ...fill, targetLineEntity: LINE_TYPE } },
            { inputContract: { quantityEntries: told.quantityEntries } },
          ],
        },
      },
      surface: {
        payload: {
          surfaces: told.surfaces,
          documentGenerations: told.documentGenerations,
          ownCompanyBills: told.ownCompanyBills,
          recordFollowers: told.recordFollowers,
        },
      },
    };
    const short = (id: string) => id.replace(`${X}field.custom_x_`, '');
    const now = [...guardedFieldIds({ projections } as never)]
      .filter((id) => id.includes('custom_x_'))
      .map(short);
    return {
      main: followedOnMain(projections as never)
        .map(short)
        .sort(),
      now: now.sort(),
    };
  };
  const record = answers(false);
  assert.deepEqual(
    record.main,
    ['fill_amount', 'made', 'made_line', 'opened', 'opened_line'],
    'the example does not have each way main followed',
  );
  const invoice = answers(true);
  assert.deepEqual(invoice.main, ['fill_amount']);
  for (const [name, { main, now }] of Object.entries({ record, invoice }))
    assert.deepEqual(
      main.filter((id) => !now.includes(id)),
      [],
      `main withholds it on this ${name}, and now it is shown`,
    );
  // And what is withheld beyond that, so that no way comes or goes unseen.
  const more = ({ main, now }: typeof record) =>
    now.filter((id) => !main.includes(id));
  assert.deepEqual(
    more(record),
    'added address day_copied exchanged expected_high expected_likely expected_low filled follows form form_line made_more more_short own_line own_unit part_each part_quantity pressed quantity short spare tasked unit_price'.split(
      ' ',
    ),
    'a way is withheld that was not, or no longer',
  );
  assert.deepEqual(
    more(invoice),
    'address expected_high expected_likely expected_low follows part_each part_quantity spare'.split(
      ' ',
    ),
    'a way is withheld that was not, or no longer',
  );
});
