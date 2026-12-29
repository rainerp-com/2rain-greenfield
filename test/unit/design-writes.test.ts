/**
 * COST-FOLLOW-1: the list of every way a design writes into a field forgets
 * none. Every step of the catalogue, every kind of change and every part of the
 * language either writes in that list, shown by an example, or stands here
 * with the reason why it writes nothing. One added tomorrow is red here first.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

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
import { projectionBinding } from '../../packages/postgres-provider/src/serving-gateways.js';
import { guardedFieldIds } from '../../packages/runtime/src/agreed-prices.js';
import {
  kilnDesign,
  kilnRelease,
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
  'addLine',
  'makeRecord',
  'billLines',
  'makeBillThere',
  'draftNeeds',
];
const STEP_EXEMPT: Exempt = {
  'it moves a record, a booking or goods, and fills in no field':
    'handOver return move collect moveBooked endLost takeStock',
  'it copies how many pieces of what onto a slip, never an amount':
    'makeSlip moveLine moveToCompany takeMoveBack',
  'the price rule of the design works out what it charges, on a bill':
    'billTime prepareDue',
  'it posts what is written already': 'issueBill settle',
  'it takes back what an earlier press did': 'takeBack',
  'a person types or chooses it, and reads it before the yes':
    'carryIn correctTime removeTime orderItems nameOwnCompany',
  'the clock says it': 'clockIn clockOut',
  'the next number is no value of a field': 'giveNumbers',
  'it reads, or answers, and writes no record':
    'sendReminder ledgerFile sayYes sayNo stopRun tryAgain',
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
const kindsOf = (node: unknown) =>
  under(node, 'kind').flatMap((one) => {
    const { values, entries } = bare(one as Node).def;
    return [...((values ?? []) as string[]), ...Object.values(entries ?? {})];
  }) as string[];
const language = VersionedNormalizedApplicationPackageSchema.options.at(-1)!
  .shape as unknown as Row;

const SECTION_WRITES =
  'documentGenerations fields lineFills logicBlocks openItems operations ownCompanyBills quantityEntries recordFollowers stateMachines surfaces'.split(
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
    'changeHistories companyBudget companyLook customerLinks documentEmails documentTemplatePointers documentTemplateRevisions dueRules farDates firstPages mapPlacements monthlyBooks orderedCosts stepDeadlines',
  'a person types or uploads it':
    'documentCategories documentFields fileImports meterReadings timeClockRules',
  'an engine works it out, on a bill or in the books, by rules of its own':
    'billingPlans cardCollections costObjects documentMatches documentTaxes ledgerDimensions openItemApplications openItemPostings postingRules progressLinks progressMeasures',
  'which prices a priced line looks in: what it finds is a starting value':
    'catalogPricing',
  'a company’s own code: the design names what it may do, never which value':
    'workflows',
};
const OPERATION_WRITES = ['booking', 'lineStock', 'opens'];
const OPERATION_EXEMPT: Exempt = {
  'it says what the operation is, and who may do it when':
    'changeApproval confirmation effect kind label lifecycle module operationId permission precondition readBack schemaVersion tier',
  'the engine’s own record of stock, money or time':
    'custody documentPosting orderAction stagedChangeWriter stockBinding stockCost structure timeClock workLog',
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
    under(element(language.documentGenerations), 'target').flatMap(kindsOf),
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
    under(element(PopupRevisionSchema.shape.inputs), 'source').flatMap(kindsOf),
    ['constant', 'recordField'],
    { 'the person types it': 'userEntry' },
    'what an input of a button starts with',
  );
});

/** Every place of the language that says by its name that it is written into. */
const NAMED_AS_WRITTEN =
  /(?:^|\.)(?:to|\w*[tT]oFieldId|describeFieldId|sets\[\]\.fieldId)$/u;
const WRITTEN = [
  'documentGenerations[].target.describeFieldId',
  'documentGenerations[].target.header[].to',
  'documentGenerations[].target.lines.copy[].to',
  'documentGenerations[].target.lines.describeFieldId',
  'documentGenerations[].target.lines.map[].to',
  'documentGenerations[].target.lines.share.describeFieldId',
  'documentGenerations[].target.lines.shortfall.toFieldId',
  'documentGenerations[].target.lines.words.toFieldId',
  'documentGenerations[].target.ownLine.map[].to',
  'documentGenerations[].target.ownLine.unit.toFieldId',
  'documentGenerations[].target.sources[].copy[].to',
  'documentGenerations[].target.sources[].words.toFieldId',
  'lineFills[].amounts[].to',
  'lineFills[].map[].to',
  'operations[].booking.asks.record.header[].to',
  'operations[].lineStock.host.orderedOn.direct.address.to',
  'operations[].opens.header[].to',
  'operations[].opens.lines.map[].to',
  'ownCompanyBills[].copies[].to',
  'recordFollowers[].date.to',
];
const NOT_WRITTEN: Exempt = {
  'the end of days, or of rows that are looked in':
    'catalogPricing.selectionPolicy.assignmentRange.toFieldId catalogPricing.selectionPolicy.rowRange.toFieldId documentGenerations[].target.periodToFieldId operations[].booking.resourcePlan.timeOff.toFieldId resolvedValues[].bands.upToFieldId resolvedValues[].prices.source.assignment.range.toFieldId resolvedValues[].prices.source.range.toFieldId resolvedValues[].selectionPolicy.assignmentRange.toFieldId resolvedValues[].selectionPolicy.rowRange.toFieldId stepDeadlines[].by.closed.toFieldId',
  'the stage a paper goes to': 'operations[].documentPosting.state.to',
  'until when a day is worked': 'operations[].booking.resourcePlan.calendar.to',
  'which record a link names: the link itself is on the list':
    'operations[].opens.links[].to',
  'a company’s own code: the design does not say which value':
    'logicBlocks[].uses[].sets[].fieldId',
};
test('a place that is named as written into is on the list', () => {
  const found = new Set<string>();
  const seen = new Map<Node, Set<string>>();
  const walk = (given: unknown, path: string) => {
    const node = bare(given as Node);
    const at = seen.get(node) ?? new Set();
    // A formula holds itself; a page writes by its buttons alone.
    if (at.has(path) || path.length > 200 || node.def.type === 'lazy') return;
    seen.set(node, at.add(path));
    const { type, options, element: one, valueType } = node.def;
    if (node.shape)
      for (const [key, value] of Object.entries(node.shape))
        walk(value, path ? `${path}.${key}` : key);
    else if (type === 'union')
      (options as unknown[]).forEach((o) => walk(o, path));
    else if (type === 'array') walk(one, `${path}[]`);
    else if (type === 'record') walk(valueType, `${path}{}`);
    else if (NAMED_AS_WRITTEN.test(path)) found.add(path);
  };
  for (const [key, value] of Object.entries(language))
    if (!['surfaces', 'assertions', 'workflows'].includes(key))
      walk(value, key);
  ruledOn(found, WRITTEN, NOT_WRITTEN, 'a place that is written into');
});

// ---- the kinds of change

/** Their recorded example writes into a field, and the list says so. */
const EXAMPLE_WRITES =
  'declareDocumentGeneration declareDueTerms declareLineFill declareMadePlan declareOwnCompanyBills'.split(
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
  declareLineStock: 'the address of a direct delivery, below',
  extendLifecycle: 'a receipt in the unit it is typed in, below',
  saveLogicBlock: 'the steps a rule proposes, below',
};
const CHANGE_EXEMPT: Exempt = {
  'what a field starts from or is worked out from, read apart':
    'addCalculatedDisplayField addDerivedValue declareStartingValue',
  'it shows, orders, finds or lays out what is there':
    'addBoardViewRevision addCalendarResourceRowsRevision addCalendarViewRevision addLayoutRevision addMapPlacement addMapViewRevision addMeasureRevision addMetricCard addPresentationRevision addRecordTemplateBindingRevision addReportRevision addTimelineViewRevision addWorkPlan arrangeLayout declareBudget declareChangeHistory declareCompanyLook declareDue declareFarDates declareFirstPage declareMonthlyBooks declareOrderedCost declareStepDeadline saveListView',
  'it adds a type, a field, a link or a choice, and a person fills it':
    'addAddressField addChoice addDateTimeField addDocumentField addField addLineTable addLink addMeterReading addRecordType addUploadCategory declareFileImport declareLinkLater declareResultMark',
  'it says who may do or see something, and when':
    'addValidation declareKeptLinks declareKeptWhile declarePermissionByName declareResourceBlock declareResourceEligibility declareRoleReads guardMove limitBookingStates narrowPermission removeCompanyRule requireApproval saveStaffRole unNarrowPermission',
  'an engine works it out, on a bill, in the books or in stock':
    'addPostingRule addRatePlanVersion bindRatePlan declareCostPlan declareDocumentMatch declareDocumentTax declareHeldMoney declareItemFlow declareJournalCostObject declareJournalTax declareLabourCost declareOpenItem declareOpenItemApplication declareOpenItemCarryIn declareOpenItemPosting declarePreparedBills declareStockCosts declareStructure endPostingRule',
  'the clock, the diary or the next number says it':
    'addBookingSlotTasks addTimeEntries addWorkLog declareBookableResource declareBookingClass declareBookingSet declareClockStages declareClockStart declareDayClock declareNumbering declareTimeCorrections setTimeClockRules',
  'it prints, sends or shows somebody outside what is there':
    'addDocumentTemplateRevision amendSignatureConsent declareCustomerLink declareDocumentEmail retireDocumentTemplate retireSignatureSlot',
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

const T = (local: string) => `t.app:${local}`;
const ref = (targetId: string) => ({ targetId });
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
