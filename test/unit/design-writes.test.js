"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * COST-FOLLOW-1: the list of every way a design writes into a field forgets
 * none. Every step of the catalogue, every kind of change and every part of the
 * language either writes in that list, shown by an example, or stands here
 * with the reason why it writes nothing. One added tomorrow is red here first.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const design_writes_js_1 = require("../../packages/canonical-model/src/design-writes.js");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const step_catalog_js_1 = require("../../packages/canonical-model/src/step-catalog.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const agreed_prices_js_1 = require("../../packages/runtime/src/agreed-prices.js");
const added_line_costs_fixture_js_1 = require("../helpers/added-line-costs-fixture.js");
const change_kind_cases_js_1 = require("../helpers/change-kind-cases.js");
const stored_start_js_1 = require("../helpers/stored-start.js");
const T = (local) => `t.app:${local}`;
const ref = (targetId) => ({ targetId });
const reasonOf = (exempt) => new Map(Object.entries(exempt).flatMap(([reason, names]) => names.split(' ').map((name) => [name, reason])));
/** Each of `all` stands in one of the two, and nothing else does. */
function ruledOn(all, writes, exempt, what) {
    const listed = [
        ...writes,
        ...Object.values(exempt).flatMap((names) => names.split(' ')),
    ].sort();
    strict_1.default.equal(new Set(listed).size, listed.length, `${what} is ruled on twice`);
    strict_1.default.deepEqual(listed, [...new Set(all)].sort(), `${what}: does it write into a field? Put it in design-writes.ts, or here with the reason why not`);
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
];
const STEP_EXEMPT = {
    'it moves a record, a booking or goods, and fills in no field': 'handOver return move moveMade collect moveBooked endLost takeStock moveGoods mergeDuplicate',
    'it copies how many pieces of what onto a slip, never an amount': 'makeSlip moveLine moveToCompany takeMoveBack',
    'the price rule of the design works out what it charges, on a bill': 'billTime prepareDue',
    'it posts what is written already': 'issueBill settle postJournal openBooks',
    'the engine’s own record of what a cost waits on, or of the asset register: what it comes to is worked out in the books, and told to who may see it there': 'chooseCosts costsWait costsBack becomeEquipment backToStock',
    'it takes back what an earlier press did': 'takeBack turnBack',
    'a person types or chooses it, and reads it before the yes': 'carryIn putAccount correctTime removeTime orderItems nameOwnCompany moveMoney addAiLimit liftAiLimit',
    'what is left to pay of an invoice goes onto its own credit note: what its customer was charged, never what it cost': 'writeOff',
    'a person chooses the link; what follows from it is what a field starts from, read apart by those who ask': 'changeLink',
    'a person asked for the change and typed it; the steps of an action it lets through are on the list': 'approveRequest',
    'it opens the form of the record with one more on a line: what that form fills in is on the list': 'countLine',
    'what is said of a clocked time is kept with the time, never written on a record': 'fillInTime putBreakBack approveHours takeHoursBack',
    'the engine’s own record of a paper sent, a lot or a code, as a person says it': 'markSent takeBackSent dateLot allowExpiredLot addCode makeCode takeOffCode moveCode',
    'the clock says it': 'clockIn clockOut',
    'the next number is no value of a field': 'giveNumbers',
    'it reads, or answers, and writes no record': 'sendReminder ledgerFile sayYes sayNo stopRun stopBulkJob tryAgain emailPaper sendBackRequest customerAccess openLabels goTo openCamera',
};
(0, node_test_1.default)('every step of the catalogue is on the list, or has a reason', () => {
    ruledOn(Object.keys(step_catalog_js_1.STEP_CATALOG), STEP_WRITES, STEP_EXEMPT, 'a step');
});
const bare = (node) => {
    const { type, innerType, in: into } = node.def;
    return innerType && type !== 'array'
        ? bare(innerType)
        : type === 'pipe'
            ? bare(into)
            : node;
};
const shapes = (node) => {
    const one = bare(node);
    return one.def.type === 'union'
        ? one.def.options.flatMap(shapes)
        : one.shape
            ? [one.shape]
            : [];
};
const keys = (node) => [
    ...new Set(shapes(node).flatMap((shape) => Object.keys(shape))),
];
const element = (node) => bare(node).def.element;
const under = (node, key) => shapes(node).flatMap((shape) => (key in shape ? [shape[key]] : []));
const kindsOf = (node, key = 'kind') => under(node, key).flatMap((one) => {
    const { values, entries } = bare(one).def;
    return [...(values ?? []), ...Object.values(entries ?? {})];
});
const language = schemas_js_1.VersionedNormalizedApplicationPackageSchema.options.at(-1)
    .shape;
const SECTION_WRITES = 'billingPlans documentGenerations fields lineFills logicBlocks openItems operations ownCompanyBills quantityEntries recordFollowers stateMachines surfaces'.split(' ');
const SECTION_EXEMPT = {
    'what a field starts from, read apart by those who ask': 'resolvedValues',
    'worked out from other fields, read apart by those who ask': 'calculatedDisplayFields derivedDecimals derivedTotals formulaRules rollups',
    'it describes a type, a link, a read or a right, and holds no value': 'capabilityRequirements connectorBindings createOnlyFields dateTimeFields entities logicalFields modules operationRoleNarrowings package permissions queries relations roleReads staffRoles storageMappings',
    'it says of the design itself what it is, or how it was tried': 'assertions canonicalizationProfileVersion hashAlgorithm impactAnalyses kind languageVersion normalizationProfileVersion schemaVersion',
    'it shows, finds, prints or sends what is there': 'changeHistories companyBudget companyLook customerLinks documentEmails documentTemplatePointers documentTemplateRevisions dueRules farDates firstPages mapPlacements monthlyBooks orderedCosts stepDeadlines',
    'which records can have codes; a code is no field of theirs': 'recordCodes',
    'how many days back goods may be dated: a limit, and no field': 'stockBack',
    'a person types or uploads it': 'documentCategories documentFields fileImports meterReadings timeClockRules',
    'an engine works it out, on a bill or in the books, by rules of its own': 'cardCollections costObjects documentMatches documentTaxes ledgerDimensions openItemApplications openItemPostings postingRules progressLinks progressMeasures',
    'which prices a priced line looks in: what it finds is a starting value': 'catalogPricing',
    'a company’s own code: the design names what it may do, never which value': 'workflows',
};
const OPERATION_WRITES = ['booking', 'lineStock', 'opens', 'timeClock'];
const OPERATION_EXEMPT = {
    'it says what the operation is, and who may do it when': 'changeApproval confirmation effect kind label lifecycle module operationId permission precondition readBack schemaVersion tier',
    'the engine’s own record of stock, money or time': 'custody documentPosting gatheredCost orderAction stagedChangeWriter stockBinding stockCost structure workLog',
    'which fields a button may fill: the button itself is on the list': 'generationTarget',
};
const STEP_PART_WRITES = ['addLine', 'setField'];
const STEP_PART_EXEMPT = {
    'it says which step it is, on what, and when': 'booked keeps kind madeBy onDay operationId operationKind relationId schemaVersion stepId time undoes whenLinkEmpty whenNothing whenRefused',
};
const TARGET_WRITES = ['bill', 'collect', 'create', 'moveLines'];
const TARGET_EXEMPT = {
    'it gives back money of a bill at the bill’s own price': 'correctedTime credit unusedTime',
    'it calls off what an earlier press made': 'takeBack',
};
(0, node_test_1.default)('every part of the language is on the list, or has a reason', () => {
    ruledOn(Object.keys(language), SECTION_WRITES, SECTION_EXEMPT, 'a section');
    ruledOn(keys(element(language.operations)), OPERATION_WRITES, OPERATION_EXEMPT, 'a part of an action');
    const steps = under(element(language.stateMachines), 'transitions').flatMap((one) => under(element(one), 'linkedSteps'));
    ruledOn(steps.flatMap((one) => keys(element(one))), STEP_PART_WRITES, STEP_PART_EXEMPT, 'a part of a step');
    ruledOn(under(element(language.documentGenerations), 'target').flatMap((one) => kindsOf(one)), TARGET_WRITES, TARGET_EXEMPT, 'what a button makes');
    // What a column of an added line, and an input of a button, may come from.
    ruledOn(kindsOf(linked_step_js_1.StepLineValue), ['bookedField', 'bookedLink', 'itemUnit', 'pieceInStock', 'placeItStands'], {}, 'a value of an added line');
    ruledOn(under(element(popup_actions_js_1.PopupRevisionSchema.shape.inputs), 'source').flatMap((one) => kindsOf(one)), ['constant', 'recordField'], { 'the person types it': 'userEntry' }, 'what an input of a button starts with');
});
const SURFACE_WRITES = [
    'composition',
    'documentEditor',
    'list',
    'popupActions',
];
const SURFACE_EXEMPT = {
    'it says what the page is, and how it is found and laid out': 'archetype dataSource kind label layouts lifecycle module presentation renderer schemaVersion slots statusRoles surfaceId surfaceRole workspace',
    'it shows what is there': 'board calendar calendarResourceRows form launcher map measure openItemAccount recordTemplateBinding report',
    'a person uploads it': 'recordImport',
};
const FORM_WRITES = 'createValues headerFields lineCreateValues lineFields lineNumberFieldId parentRelationId'.split(' ');
const FORM_EXEMPT = {
    'it says what the form is of, and what it is called': 'headerFormSurfaceId headerLabel kind lineFormSurfaceId lineQueryId linesLabel recordSurfaceId saveDescription saveMode scope',
    'which stage may still be changed': 'editableStateIds stateFieldId',
    'a person chooses the record': 'headerRelations lineRelations',
    'the act after the save, with what stands in the form': 'saveThen',
};
const ENTRY_WRITES = 'defaultDaysFromToday defaultFrom defaultNow presentation reference'.split(' ');
const ENTRY_EXEMPT = {
    'which field it is, and how it looks': 'dateOnly disclosure fieldId label',
};
const START_WRITES = 'headerFieldId sourceByHeader sourceFieldId tiers'.split(' ');
const START_EXEMPT = {
    'the chosen record the value is read from': 'referenceFieldId',
};
const TASK_WRITES = ['inputs', 'steps'];
const TASK_EXEMPT = {
    'it says what the task is, where it stands and when': 'actionId conditions datasetId description label navigate orderKey presentation rows stockImpacts',
};
const INPUT_WRITES = 'defaultFrom perRow periodFrom periodOf presentation'.split(' ');
const INPUT_EXEMPT = {
    'which input it is, and what a person may choose': 'eligibility excludeRecord inputId label labelField orderKey query required type',
};
(0, node_test_1.default)('every part of a form and of a task on a page is on the list, or has a reason', () => {
    const surfaces = element(language.surfaces);
    ruledOn(keys(surfaces), SURFACE_WRITES, SURFACE_EXEMPT, 'a part of a page');
    const [editor] = under(surfaces, 'documentEditor');
    ruledOn(keys(editor), FORM_WRITES, FORM_EXEMPT, 'a part of a form');
    for (const fields of ['headerFields', 'lineFields']) {
        const field = element(under(editor, fields)[0]);
        ruledOn(keys(field), ENTRY_WRITES, ENTRY_EXEMPT, 'a part of a form field');
        ruledOn(under(field, 'defaultFrom').flatMap(keys), START_WRITES, START_EXEMPT, 'what a form field starts from');
        const shown = under(field, 'presentation')[0];
        ruledOn(kindsOf(shown), ['choice', 'derived'], { 'only how it looks': 'multiline' }, 'how a form field is shown');
    }
    const task = element(under(under(surfaces, 'composition')[0], 'actions')[0]);
    ruledOn(keys(task), TASK_WRITES, TASK_EXEMPT, 'a part of a task');
    const input = element(under(task, 'inputs')[0]);
    ruledOn(keys(input), INPUT_WRITES, INPUT_EXEMPT, 'a part of a task input');
    ruledOn(kindsOf(under(input, 'presentation')[0]), ['choice', 'derived'], { 'a person types it': 'multiline stockNumbers' }, 'how a task input is shown');
    const binding = element(under(element(under(task, 'steps')[0]), 'bindings')[0]);
    ruledOn(kindsOf(under(binding, 'value')[0], 'source'), 'booking generated input literal record selected step timeClock viewer'.split(' '), {}, 'what a step of a task writes');
});
/** Every place of the language that says by its name that it is written into. */
const NAMED_AS_WRITTEN = /(?:^|\.)(?:to|\w*[tT]oFieldId|describeFieldId|draftNameFieldId|backLinkRelationId|stampFieldIds\[\]|wordsFieldId|(?:sets\[\]|setField|mark|\w*[cC]reateValues\[\])\.fieldId|(?:addLine|documentEditor)\.\w+Id|asks\.record\.(?:\w+RelationId|dayFieldId|reasonFieldId)|timeClock\.(?:named|startsWithJob)\.(?:relationId|textFieldId|nameFieldId)|madePlan\.\w+|path\[\])$/u;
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
    'surfaces[].popupActions[].inputs[].binding',
];
const WRITTEN = [
    'billingPlans[].bindings.drafts.wordsFieldId',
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
const NOT_WRITTEN = {
    'the end of days, or of rows that are looked in': 'catalogPricing.selectionPolicy.assignmentRange.toFieldId catalogPricing.selectionPolicy.rowRange.toFieldId documentGenerations[].target(collect).periodToFieldId operations[].booking(class).resourcePlan.timeOff.toFieldId operations[].booking(unit).resourcePlan.timeOff.toFieldId operations[].booking(unit|pool|class).resourcePlan.timeOff.toFieldId resolvedValues[](start).bands.upToFieldId resolvedValues[](start).prices.source(lists).assignment.range.toFieldId resolvedValues[](start).prices.source(lists).range.toFieldId resolvedValues[](start).prices.source(offers).range.toFieldId resolvedValues[].selectionPolicy.assignmentRange.toFieldId resolvedValues[].selectionPolicy.rowRange.toFieldId stepDeadlines[].by(workingDays).closed.toFieldId',
    'the stage a paper goes to': 'operations[].documentPosting.state.to',
    'until when a day is worked': 'operations[].booking(class).resourcePlan.calendar.to operations[].booking(unit).resourcePlan.calendar.to operations[].booking(unit|pool|class).resourcePlan.calendar.to',
    'which record a link names: the link itself is on the list': 'operations[].opens.links[].to',
    'a company’s own code: the design does not say which value': 'logicBlocks[].uses[].sets[].fieldId',
    'which booking the step takes it from': 'logicBlocks[].uses[].proposes.steps[].step.addLine.slotId stateMachines[].transitions[].linkedSteps[].addLine.slotId',
    'what the form is of, and which stage may be changed': 'surfaces[].documentEditor.headerFormSurfaceId surfaces[].documentEditor.lineFormSurfaceId surfaces[].documentEditor.lineQueryId surfaces[].documentEditor.recordSurfaceId surfaces[].documentEditor.stateFieldId',
    'what the plan reads, and the stage a new record starts in anyway': 'surfaces[].list.madePlan.draft surfaces[].list.madePlan.figure surfaces[].list.madePlan.neededOn',
};
/** The places of the language: `target(bill)` is the one of that kind. */
const PLACES = (() => {
    const found = new Set();
    const seen = new Map();
    const kindOf = (option) => {
        const kind = bare(option).shape?.kind;
        const { values, entries } = kind ? bare(kind).def : {};
        return [
            ...(values ?? []),
            ...Object.values((entries ?? {})),
        ].join('|');
    };
    const walk = (given, path) => {
        const node = bare(given);
        const at = seen.get(node) ?? new Set();
        // A formula holds itself.
        if (at.has(path) || path.length > 200 || node.def.type === 'lazy')
            return;
        seen.set(node, at.add(path));
        const { type, options, element: one, valueType } = node.def;
        if (node.shape)
            for (const [key, value] of Object.entries(node.shape))
                walk(value, path ? `${path}.${key}` : key);
        else if (type === 'union')
            for (const option of options) {
                const kind = options.length > 1 && kindOf(option);
                walk(option, kind ? `${path}(${kind})` : path);
            }
        else if (type === 'array')
            walk(one, `${path}[]`);
        else if (type === 'record')
            walk(valueType, `${path}{}`);
        else
            found.add(path);
    };
    for (const [key, value] of Object.entries(language))
        if (!['assertions', 'workflows'].includes(key))
            walk(value, key);
    return found;
})();
(0, node_test_1.default)('a place that is named as written into is on the list', () => {
    ruledOn([...PLACES].filter((path) => NAMED_AS_WRITTEN.test(path)), WRITTEN, NOT_WRITTEN, 'a place that is written into');
    for (const path of WRITTEN_UNNAMED)
        strict_1.default.ok(PLACES.has(path), `the language has no ${path}`);
});
/** One example of each place, on plain records or all on a bill: what is
 * written is called `x_…`, and what it comes from `from_…`. */
const X = 'northstar.app:';
const into = (local) => `${X}field.custom_x_${local}`;
const linkTo = (local) => `${X}relation.custom_x_${local}`;
const from = (local) => `${X}field.custom_from_${local}`;
const takes = (local) => ({ from: from(local), to: into(local) });
const RECORD_TYPE = `${X}entity.custom_kilns`;
const LINE_TYPE = `${X}entity.custom_kilns_lines`;
const LINES = `${X}relation.custom_kilns_lines_parent`;
const madeBy = (id, kind, entityId) => ({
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
            evidence: Object.fromEntries('numerator denominator direction sourceId revision ownerId companyId enteredPlaces basePlaces'
                .split(' ')
                .map((key) => [key, into(`by_${key.toLowerCase()}`)])),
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
                madePlan: Object.fromEntries('makes quantity name due place partsList lineNumber description unit'
                    .split(' ')
                    .map((key) => [key, into(`plan_${key.toLowerCase()}`)])),
            },
        },
    ],
};
/** What stands in a design at a place of the language. */
const standsAt = (design, path) => {
    let at = [design];
    for (const [, key, kind, many] of path.matchAll(/([^.()[\]]+)(?:\(([^)]*)\))?((?:\[\])*)(?:\.|$)/gu)) {
        at = at.flatMap((one) => {
            const next = one?.[key];
            return next === undefined ? [] : many ? next : [next];
        });
        if (kind)
            at = at.filter((one) => kind.split('|').includes(String(one.kind)));
    }
    return at;
};
(0, node_test_1.default)('each place that is written into has an example, and the list gives it', () => {
    const given = new Set((0, design_writes_js_1.designWrites)(EXAMPLE).map(({ to }) => to));
    const seen = new Set();
    for (const path of [...WRITTEN, ...WRITTEN_UNNAMED]) {
        const ids = standsAt(EXAMPLE, path);
        // Each kind of a place has one of its own: both that give time back.
        const kinds = /\(([^)]*)\)/u.exec(path)?.[1]?.split('|') ?? [];
        const needs = kinds.includes('unusedTime') ? kinds.length : 1;
        strict_1.default.ok(ids.length >= needs, `no example for ${path}`);
        for (const id of ids) {
            strict_1.default.ok(given.has(id), `the list does not give ${path}: ${id}`);
            seen.add(id);
        }
    }
    // The columns of an added line are keys, so no path names them.
    strict_1.default.deepEqual([...given].filter((id) => !seen.has(id)), [into('added')], 'an example no place names');
});
/** All the ways a value of the chosen record or of the page comes into a field
 * of a form or of a task: one line for each. */
(0, node_test_1.default)('a form and a task say each field a value comes from', () => {
    const form = (field) => ({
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
    const task = (value, input = {}) => ({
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
    const cases = [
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
        strict_1.default.deepEqual(says(design).map(([to, value]) => [to, value]), expected.map((one) => ['a', one]), JSON.stringify(design));
    // A command takes a plain word, and no field.
    strict_1.default.deepEqual(says({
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
    }), []);
});
// ---- the kinds of change
/** Their recorded example writes into a field, and the list says so. */
const EXAMPLE_WRITES = 'addLineTable declareClockStart declareDocumentGeneration declareDueTerms declareLineFill declareMadePlan declareOwnCompanyBills'.split(' ');
/** They may; their example does not, and a test here or beside does. */
const MAY_WRITE = {
    addLinkedStep: 'the kilns of this file, and the design below',
    addPopupActionRevision: 'the design below',
    changeSet: 'each of its members',
    declareBookingSlot: 'an exchange that is written down, below',
    declareFollower: 'a date that goes along, below',
    declareLifecycle: 'a receipt in the unit it is typed in, below',
    declareLineStock: 'the address of a direct delivery, below',
    extendLifecycle: 'a receipt in the unit it is typed in, below',
    saveLogicBlock: 'the steps a rule proposes, below',
};
const CHANGE_EXEMPT = {
    'what a field starts from or is worked out from, read apart': 'addCalculatedDisplayField addDerivedValue declareStartingValue',
    'it shows, orders, finds or lays out what is there': 'addBoardViewRevision addCalendarResourceRowsRevision addCalendarViewRevision addLayoutRevision addMapPlacement addMapViewRevision addMeasureRevision addMetricCard addPresentationRevision addRecordTemplateBindingRevision addReportRevision addTimelineViewRevision addWorkPlan arrangeLayout declareBudget declareChangeHistory declareCompanyLook declareDue declareFarDates declareFirstPage declareMonthlyBooks declareOrderedCost declareStepDeadline saveListView',
    'it adds a type, a field, a link or a choice, and a person fills it': 'addAddressField addChoice addDateTimeField addDocumentField addField addLink addMeterReading addRecordType addUploadCategory declareFileImport declareLinkLater declareResultMark',
    'it says who may do or see something, and when': 'addValidation declareKeptLinks declareKeptWhile declarePermissionByName declareRecordCodes declareResourceBlock declareResourceEligibility declareRoleReads guardMove limitBookingStates narrowPermission removeCompanyRule requireApproval saveStaffRole unNarrowPermission',
    'an engine works it out, on a bill, in the books or in stock': 'addPostingRule addRatePlanVersion bindRatePlan declareCostLines declareCostPlan declareDocumentMatch declareDocumentTax declareHeldMoney declareItemFlow declareJournalCostObject declareJournalTax declareLabourCost declareOpenItem declareOpenItemApplication declareOpenItemCarryIn declareOpenItemPosting declarePreparedBills declareStockCosts declareStructure endPostingRule',
    'the clock, the diary or the next number says it': 'addBookingSlotTasks addTimeEntries addWorkLog declareBookableResource declareBookingClass declareBookingSet declareClockAsks declareClockStages declareDayClock declareNumbering declareTimeCorrections setTimeClockRules',
    'it prints, sends or shows somebody outside what is there': 'addDocumentTemplateRevision amendSignatureConsent declareCustomerLink declareDocumentEmail retireDocumentTemplate retireSignatureSlot',
    'a person reads each price on the form, and it starts as the same field did': 'declareBuyingOrders',
    'a company’s own code: the design names what it may do, never which value': 'saveWorkflow',
};
(0, node_test_1.default)('every kind of change is on the list, or has a reason', () => {
    const cases = Object.entries(change_kind_cases_js_1.changeKindCases);
    ruledOn(cases.map(([kind]) => kind), [...EXAMPLE_WRITES, ...Object.keys(MAY_WRITE)], CHANGE_EXEMPT, 'a kind of change');
    const reasons = reasonOf(CHANGE_EXEMPT);
    for (const [kind, { source, prefix = [], change }] of cases) {
        const writes = (chain) => {
            const done = (0, index_js_2.applyCustomizationPatches)(source ?? change_kind_cases_js_1.changeKindBase, (0, stored_start_js_1.recordedChanges)(chain), undefined, true);
            strict_1.default.ok(done.status === 'applied', JSON.stringify(done));
            return (0, design_writes_js_1.designWrites)(done.authored).map((one) => JSON.stringify(one));
        };
        const before = new Set(prefix.length
            ? writes(prefix)
            : (0, design_writes_js_1.designWrites)(source ?? change_kind_cases_js_1.changeKindBase).map((one) => JSON.stringify(one)));
        const more = writes([...prefix, change]).filter((one) => !before.has(one));
        if (EXAMPLE_WRITES.includes(kind))
            strict_1.default.ok(more.length, `${kind} writes, and the list does not say so`);
        else if (reasons.has(kind))
            strict_1.default.deepEqual(more, [], `${kind} writes: ${reasons.get(kind)}`);
    }
});
// ---- each way, once
const edit = {
    operationId: T('operation.pot_update'),
    label: 'Edit',
    effect: { kind: 'updateRecordEffect', entity: ref(T('entity.pot')) },
};
const says = (design) => (0, design_writes_js_1.designWrites)(design).map((one) => [
    one.to.replace(/^t\.app:/u, ''),
    'from' in one ? one.from.replace(/^t\.app:/u, '') : one.value,
    one.by,
]);
const pair = (from, to) => ({ from: T(from), to: T(to) });
(0, node_test_1.default)('each way of writing says the field, what comes into it and what does it', () => {
    const button = (target, more = {}) => ({
        documentGenerations: [{ label: 'Make', target, ...more }],
    });
    const design = [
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
        strict_1.default.deepEqual(says(def), expected, name);
    strict_1.default.deepEqual((0, design_writes_js_1.designWrites)({}), []);
    strict_1.default.deepEqual((0, design_writes_js_1.designWrites)(undefined), []);
});
(0, node_test_1.default)('the two questions part the list, and its order is not that of the design', () => {
    const design = (0, added_line_costs_fixture_js_1.kilnDesign)();
    strict_1.default.deepEqual([...(0, design_writes_js_1.copiesFromFields)(design), ...(0, design_writes_js_1.fixedValues)(design)].length, (0, design_writes_js_1.designWrites)(design).length);
    const turned = {
        ...design,
        operations: [...design.operations].reverse(),
        fields: [...design.fields].reverse(),
        surfaces: [...design.surfaces].reverse(),
    };
    strict_1.default.deepEqual((0, design_writes_js_1.designWrites)(turned), (0, design_writes_js_1.designWrites)(design));
});
// ---- who asks it: a cost and an agreed price
const viewOf = (release) => {
    const { compiled } = (0, composed_application_runtime_js_1.parseCompiledApplication)(release).application;
    const of = (family) => (0, serving_gateways_js_1.projectionBinding)(compiled, family);
    return {
        projections: {
            operation: of(index_js_1.PROJECTION_FAMILY_IDS.operationCatalog),
            query: of(index_js_1.PROJECTION_FAMILY_IDS.queryCatalog),
            surface: of(index_js_1.PROJECTION_FAMILY_IDS.surfaceManifest),
        },
    };
};
(0, node_test_1.default)('a cost and an agreed price are followed onto the line a step adds, and into its totals', () => {
    const view = viewOf((0, added_line_costs_fixture_js_1.kilnRelease)());
    const guarded = (0, agreed_prices_js_1.guardedFieldIds)(view);
    strict_1.default.ok(guarded.has(added_line_costs_fixture_js_1.WORTH) && guarded.has(added_line_costs_fixture_js_1.RATE));
    for (const id of [added_line_costs_fixture_js_1.WEAR, added_line_costs_fixture_js_1.USE])
        strict_1.default.ok(guarded.has(id), `the added line gives it away: ${id}`);
    for (const id of [added_line_costs_fixture_js_1.WEAR_TOTAL, added_line_costs_fixture_js_1.USE_TOTAL])
        strict_1.default.ok(guarded.has(id), `the total gives it away: ${id}`);
    // A running release says the same of itself as the design it was made from.
    strict_1.default.deepEqual((0, design_writes_js_1.designWrites)((0, design_writes_js_1.releaseDesign)(view.projections)), (0, design_writes_js_1.designWrites)((0, added_line_costs_fixture_js_1.kilnDesign)()).filter(({ by }) => !by.startsWith('the value')));
});
(0, node_test_1.default)('a line a step adds to an invoice keeps its price for whoever reads the invoice', () => {
    const release = viewOf((0, added_line_costs_fixture_js_1.kilnRelease)());
    const operation = structuredClone(release.projections.operation.payload);
    // The firings are what is owed, and their lines what it is for.
    operation.operations[0].openItem = {
        item: {
            entityId: 'northstar.app:entity.custom_firings',
            lines: {
                relationId: 'northstar.app:relation.custom_firings_lines_parent',
            },
        },
    };
    const guarded = (0, agreed_prices_js_1.guardedFieldIds)({
        projections: { ...release.projections, operation: { payload: operation } },
    });
    strict_1.default.ok(guarded.has(added_line_costs_fixture_js_1.WORTH));
    for (const id of [added_line_costs_fixture_js_1.WEAR, added_line_costs_fixture_js_1.USE, added_line_costs_fixture_js_1.WEAR_TOTAL, added_line_costs_fixture_js_1.USE_TOTAL])
        strict_1.default.ok(!guarded.has(id), `an invoice hides its own price: ${id}`);
});
(0, node_test_1.default)('a cost that a fill copies onto the lines of an invoice stays withheld there', () => {
    const guarded = (0, agreed_prices_js_1.guardedFieldIds)(viewOf((0, added_line_costs_fixture_js_1.kilnRelease)()));
    strict_1.default.ok(guarded.has(added_line_costs_fixture_js_1.PART_COST));
    strict_1.default.ok(guarded.has(added_line_costs_fixture_js_1.BILLED_COST), 'the invoice tells what the item costs');
    strict_1.default.ok(!guarded.has(added_line_costs_fixture_js_1.BILLED), 'an invoice hides what it charges');
});
/** What main (5d5a975ddf) followed, word for word: a button that makes a
 * record, a step that opens one and the amounts of a fill. */
function followedOnMain(projections) {
    const rowsAt = (value, key) => (value?.[key] ?? []);
    const { operations } = projections.operation.payload;
    const invoices = new Set(operations.map((o) => o.openItem?.item?.entityId));
    return [
        ...rowsAt(projections.surface.payload, 'documentGenerations').map((generation) => generation.target),
        ...operations.map((o) => o.opens),
        ...operations.map(({ lineFill }) => {
            const fill = lineFill;
            return (fill && {
                entityId: fill.targetLineEntity,
                lines: { map: rowsAt(fill, 'amounts') },
            });
        }),
    ].flatMap((made) => {
        if (typeof made !== 'object' || made === null)
            return [];
        const { entityId, header, lines } = made;
        if (invoices.has(entityId))
            return [];
        return [...rowsAt({ header }, 'header'), ...rowsAt(lines, 'map')]
            .map(({ to }) => String(to))
            .filter((to) => to.includes(':field.custom_'));
    });
}
(0, node_test_1.default)('nothing that main withholds is shown: each way, on a record and on an invoice', () => {
    const COST = `${X}field.item_standard_cost_cad`;
    /** The example as a running release has it, each amount from the cost. */
    const answers = (invoice) => {
        const told = JSON.parse(JSON.stringify(EXAMPLE).replaceAll(/northstar\.app:field\.custom_from_\w+/gu, COST));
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
                                    linkedSteps: told.stateMachines[0].transitions[0].linkedSteps,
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
        const short = (id) => id.replace(`${X}field.custom_x_`, '');
        const now = [...(0, agreed_prices_js_1.guardedFieldIds)({ projections })]
            .filter((id) => id.includes('custom_x_'))
            .map(short);
        return {
            main: followedOnMain(projections)
                .map(short)
                .sort(),
            now: now.sort(),
        };
    };
    const record = answers(false);
    strict_1.default.deepEqual(record.main, ['fill_amount', 'made', 'made_line', 'opened', 'opened_line'], 'the example does not have each way main followed');
    const invoice = answers(true);
    strict_1.default.deepEqual(invoice.main, ['fill_amount']);
    for (const [name, { main, now }] of Object.entries({ record, invoice }))
        strict_1.default.deepEqual(main.filter((id) => !now.includes(id)), [], `main withholds it on this ${name}, and now it is shown`);
    // And what is withheld beyond that, so that no way comes or goes unseen.
    const more = ({ main, now }) => now.filter((id) => !main.includes(id));
    strict_1.default.deepEqual(more(record), 'added address day_copied exchanged filled follows form form_line own_line own_unit pressed quantity short tasked unit_price'.split(' '), 'a way is withheld that was not, or no longer');
    strict_1.default.deepEqual(more(invoice), 'address follows'.split(' '), 'a way is withheld that was not, or no longer');
});
