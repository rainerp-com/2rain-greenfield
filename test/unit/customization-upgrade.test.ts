import '../helpers/use-orders-design.js';
import { HARNESS, kennelTypes, named } from '../helpers/other-names-types.js';
import { gardenTypes, TAGS_ARE_CODES } from '../helpers/partner-codes-types.js';
import {
  BEFORE_OWN_BILLS,
  becomesBill,
  ownBillsDesign,
} from '../helpers/own-company-bills-design.js';
import {
  HAULAGE,
  names,
  placed,
  placePlan,
  placeTypes,
  whatFits,
} from '../helpers/place-plan-fixture.js';
import { BUYING, withoutBuying } from '../helpers/buying-orders.js';
import {
  BUDGET,
  budgetType,
  isBudget,
} from '../helpers/company-budget-fixture.js';
import {
  assemblyChain,
  changed,
  countsForAssemblies,
} from '../helpers/ordered-cost-designs.js';
import { EXPECTED, KILN_LISTS } from '../helpers/expected.js';
import { KEEPING, PLANNING_DAYS, withoutPlan } from '../helpers/made-plan.js';
import { WORKSHOP, shopWithPlan } from '../helpers/work-plan-shop.js';
import {
  DUE,
  dueTypes,
  jobReading,
  plainReading,
  serviceDue,
} from '../helpers/due-changes.js';
import {
  hourlyRule,
  startingPatches,
} from '../helpers/starting-values-fixture.js';
import { KEPT, keptPatches } from '../helpers/kept-records-fixture.js';
import { deliveryId, linkedStepChain } from '../helpers/linked-step-fixture.js';
import {
  bookingRuleChain,
  bookingRuleBase,
  bookingRuleDrafts,
  holdId,
  statusId,
  zoneId,
} from '../helpers/booking-rule-fixture.js';
import { DRAFTER_EXCEPTIONS } from '../../packages/customization/src/ai-draft-kinds.js';
import { STAGED_CHANGE_WRITER_OPERATION_READER } from '../../packages/canonical-model/src/move-approval.js';
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';
import {
  RECORD_TEMPLATE_CASES,
  templateBindingMisses,
} from '../agent/build-eval-cases.js';
import { TemplateBindingChoicesSchema } from '../../packages/customization/src/record-template-binding.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import nodeTest from 'node:test';
import {
  CLEANING_RULE,
  cleaningRule,
  hireAuthored,
  RETURNED,
  takeOffCleaningRule,
} from '../helpers/company-rule-fixture.js';
import {
  discloseUpgradeReport,
  type UpgradeReport,
} from '../../packages/postgres-provider/src/customization-service.js';
import { recordCopyOffers } from '../../packages/customization/src/change-kinds/declare-record-copy.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import {
  BookingSlotPatch,
  slotRevision,
} from '../../packages/customization/src/booking-slot.js';
import { clockedJobs, COST_LINES } from '../helpers/made-cost-designs.js';
import { HELD, MONEY_STEPS } from '../helpers/money-asks-design.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';
import {
  CASK,
  CASK_RULES,
  CASKS,
  withCasks,
} from '../helpers/odd-entries-design.js';
import * as customization from '../../packages/customization/src/index.js';
import * as openItemFixture from '../helpers/open-item-fixture.js';
import * as postingRuleFixture from '../helpers/posting-rule-fixture.js';
import * as matchFixture from '../fixtures/document-match.js';
import * as lineStockFixture from '../helpers/line-stock-fixture.js';
import { fillHostPatches } from '../helpers/line-fill-fixture.js';
import { fillMember } from '../helpers/bom-fill-fixture.js';
import * as structureFixture from '../helpers/structure-fixture.js';
import { itemFlowMember } from '../helpers/item-flow-fixture.js';
import {
  billingDraftsAuthored,
  bindRatePlanMember,
  POSSESSION_SLOT,
} from '../helpers/billing-drafts-fixture.js';
import {
  normalizeApplicationPackage,
  ReportChoicesSchema,
  type SurfaceLayout,
} from '../../packages/canonical-model/src/index.js';
import { VALIDATION_NODE_VERSION } from '../../packages/canonical-model/src/formula-validation.js';
import { DOCUMENT_POSTING_OPERATION_READER } from '../../packages/canonical-model/src/document-posting.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  NOTE as FEE_NOTE,
  openItemAuthored,
} from '../helpers/open-item-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  DOCGEN,
  docgenTypes,
  raiseRepairOrder,
} from '../helpers/docgen-fixture.js';
import { withoutDocumentPosting } from '../helpers/without-document-posting.js';
import { withoutCommerceReaders } from '../helpers/without-stated-total.js';
import { DELIVERY, rolesChain } from '../helpers/resource-rows-fixture.js';
import { setFixture } from '../helpers/booking-set-fixture.js';
import {
  EMAIL,
  quoteEmail,
  quoteTypes,
} from '../helpers/document-email-changes.js';
import {
  lifecycle as statesLifecycle,
  limitTo,
} from '../helpers/booking-states-fixture.js';
import {
  assemblyFollower,
  followButtons,
  followTypes,
} from '../helpers/record-follows-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Base = Record<string, unknown>;
/**
 * WRITTEN-AT-APPLY-1: `test/helpers/change-kind-cases.ts` reads `cases` from
 * this file, so a new kind has its case in one place; then no test here runs.
 */
const test = (
  process.env.CHANGE_KIND_CASES_ONLY ? () => undefined : nodeTest
) as typeof nodeTest;

const file = 'apps/web/release/app.authored.json';
const base: Base = JSON.parse(readFileSync(file, 'utf8'));
const tip = parseCompiledApplication(
  readCompiledRelease('apps/web/release/app.compiled'),
).application;
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  file,
  'northstar.app:package.application',
);
const patch = (input: unknown) =>
  customization.CustomizationPatchSchema.parse(input);
function applied(source: Base, changes: unknown[]) {
  const result = customization.applyCustomizationPatches(
    source,
    changes.map(patch),
  );
  assert.ok(
    result.status === 'applied',
    JSON.stringify(result.status === 'applied' ? null : result),
  );
  return result.authored;
}
/** BANK-RULES-1: rent, once a month, from a line of the bank. */
const ROW_RULE = {
  kind: 'declareRowRule',
  label: 'Rent',
  source: 'northstar.bank:source.lines',
  make: 'northstar.app:entity.bookkeeping_draft',
  direction: 'out',
  words: 'RENT',
  exactly: '850.00',
  currency: 'CAD',
  once: 'month',
  parts: '6050',
};
const id = (s: string) => 'northstar.app:' + s;
const equipment = id('entity.custom_equipment');
const record = {
  kind: 'addRecordType',
  label: 'Equipment',
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Name', type: 'text', required: true },
    { label: 'Status', type: 'choice', options: ['Ready', 'Held'] },
  ],
};

const extended = applied(base, [record]);
const bookingOffers = (source: Base) =>
  customization.customizationTargets(normalizeApplicationPackage(source))
    .bookingClasses!;
const bookingDraft = {
  kind: 'declareBookingClass',
  bookingClass: {
    action: 'declare',
    resource: { entityId: equipment },
    member: { entityId: id('entity.item') },
    owner: { entityId: id('entity.party') },
  },
};
const booking = customization.draftBookingClass(
  bookingOffers(extended),
  bookingDraft,
);
const field = {
  kind: 'addField',
  entity: equipment,
  field: { label: 'Bay', type: 'text' },
  screens: 'record',
};
const action = { kind: 'operation', id: id('operation.item_update') };
const limit = { kind: 'narrowPermission', target: action, roleKey: 'viewer' };
const files = {
  kind: 'addDocumentField',
  schemaVersion: 'northstar.document-field/v1',
  entityId: equipment,
  fieldId: id('field.custom_equipment_photos'),
  label: 'Evidence',
  type: 'files',
  maxCount: 1,
  required: false,
  allowedCategoryIds: [],
};
const schemaVersion = VALIDATION_NODE_VERSION;
const price = id('field.item_price_cad');
const rule = {
  kind: 'addValidation',
  rule: {
    kind: 'validationRule',
    schemaVersion,
    ruleId: id('rule.custom_minimum_item_price'),
    targetId: id('entity.item'),
    boundOperationIds: [
      id('operation.item_create'),
      id('operation.item_update'),
    ],
    trigger: { schemaVersion, kind: 'afterDefaultsOrChangedFields' },
    absence: { schemaVersion, kind: 'validationThreeValued' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: 'Enter a price of at least $10.',
    fieldAnchors: [price],
    predicate: {
      schemaVersion,
      kind: 'comparison',
      operator: 'greaterThanOrEqual',
      left: { schemaVersion, kind: 'field', fieldId: price, select: 'value' },
      right: {
        schemaVersion,
        kind: 'literal',
        scalar: {
          kind: 'decimal',
          value: '10',
          precision: 38,
          scale: 4,
          currency: null,
          unit: null,
        },
      },
    },
  },
};
const targets = customization.customizationTargets(
  normalizeApplicationPackage(base),
);
const calculated = customization.calculatedDisplayDraft(
  targets.calculatedDisplayTargets!.find(
    (t) => t.recordSurfaceId === id('surface.item_detail'),
  )!,
  {
    label: 'Margin CAD',
    operator: 'subtract',
    leftFieldId: price,
    rightFieldId: id('field.item_standard_cost_cad'),
    listSurfaceId: id('surface.item_list'),
  },
);
const template = {
  kind: 'addDocumentTemplateRevision',
  schemaVersion: 'northstar.document-template-revision/v1',
  templateId: id('template.custom_equipment_sheet'),
  revisionId: id('revision.custom_equipment_sheet_1'),
  previousRevisionId: null,
  entityId: equipment,
  label: 'Equipment sheet',
  documentKind: 'workOrder',
  headerQueryId: id('query.custom_equipment_get'),
  identityFieldId: id('field.custom_equipment_name'),
  currencyFieldId: null,
  format: {
    locale: 'en-CA',
    timeZone: 'America/Edmonton',
    currency: 'CAD',
    dateStyle: 'medium',
    numberGrouping: true,
    pageSize: 'LETTER',
  },
  layout: [{ kind: 'heading', text: 'Equipment sheet' }],
  pageNumbers: true,
};
const templated = applied(extended, [template]);
function declaration(def: Base, table: string, key: string, subject: string) {
  const found = (def[table] as Base[]).find((row) => row[key] === subject);
  assert.ok(found, subject);
  return found;
}
const assemblies = assemblyChain().reduce<Base>(
  (authored, one) => changed(authored, one) as Base,
  base,
);
const retiredAssemblies = structuredClone(assemblies);
declaration(
  retiredAssemblies,
  'entities',
  'entityId',
  countsForAssemblies.entity,
).lifecycle = 'retired';
const YARD_SET = {
  kind: 'declareReadySet',
  show: true,
  set: {
    setId: id('ready_set.custom_open_the_berth_yard'),
    label: 'Open the berth yard',
    about: 'The first day of a new yard.',
    status: 'active',
    questions: [
      {
        questionId: 'day',
        label: 'First day',
        type: 'day',
        required: true,
      },
    ],
    steps: [
      {
        stepId: 'start',
        label: 'First day',
        act: 'setBooksStart',
        answers: [{ ask: 'date', answer: 'day' }],
      },
    ],
  },
};
const BANK_PART = {
  kind: 'declareEnginePart',
  part: 'northstar.ledger:part.bank',
  page: id('surface.legal_entity_detail'),
  show: true,
};
interface ReplayCase {
  source?: Base;
  prefix?: unknown[];
  conflict: Base;
  change: unknown;
  code: string;
  subject: string;
  /** What it names may be gone there: it is made without that, in silence. */
  goesOn?: true;
  /** CHANGE-1: on a newer version it is no change of its own. */
  noneOfItsOwn?: true;
}
function retirement(
  table: string,
  key: string,
  subject: string,
  change: unknown,
): ReplayCase {
  const conflict = structuredClone(base);
  declaration(conflict, table, key, subject).lifecycle = 'retired';
  return { conflict, change, subject, code: 'RETIRED_TARGET' };
}
function collision(
  change: unknown,
  subject: string,
  mutate: (target: Base) => void,
  code = 'ID_COLLISION',
): ReplayCase {
  const conflict = structuredClone(base);
  mutate(conflict);
  return { conflict, change, subject, code };
}
const changeSet = (...patches: unknown[]) => ({ kind: 'changeSet', patches });
const blueLook = {
  accent: 'blue',
  ground: 'grey',
  corners: 'round',
  rows: 'compact',
  mode: 'dark',
};
const logicBlock = {
  kind: 'saveLogicBlock',
  block: {
    logicBlockId: 'weekend-rate',
    label: 'Weekend rate',
    description: 'Doubles the day rate on a weekend.',
    inputs: [{ key: 'rate', label: 'Day rate', type: 'integer' }],
    outputs: [{ key: 'charge', label: 'Charge', type: 'integer' }],
    body: 'return { charge: input.rate * 2 };',
    examples: [
      { label: 'Saturday', input: { rate: 100 }, output: { charge: 200 } },
    ],
  },
} as const;
/** A design that has this workflow already. */
const afterReceiving = (design: Base): Base => ({
  ...structuredClone(design),
  workflows: [
    {
      workflowId: 'after-receiving',
      schemaVersion: 'v6',
      trigger: 'goodsReceiptPosted',
      bodyDigest: 'a'.repeat(64),
      grants: { queries: [id('query.item_list')], operations: [] },
    },
  ],
});
const ruleHosts = hireAuthored() as Base;
const withoutReturned = structuredClone(ruleHosts);
for (const machine of withoutReturned.stateMachines as Base[])
  machine.transitions = (machine.transitions as Base[]).filter(
    (transition) => transition.transitionId !== RETURNED,
  );
const item = id('entity.item');
const itemList = id('surface.item_list');
const itemSku = id('field.item_sku');
const feePlan = {
  kind: 'addRatePlanVersion',
  schemaVersion: 'v6',
  ratePlan: {
    schemaVersion: 'v6',
    id: 'service-fee',
    version: '1',
    currency: 'CAD',
    serviceUnit: 'service',
    schedule: { kind: 'anniversary', months: 1 },
    slots: [{ id: 'fee', kind: 'money', currency: 'CAD', scale: 2 }],
    components: [
      {
        kind: 'fixed',
        id: 'retainer',
        base: 'enrollment',
        stage: 'afterCapBeforeTax',
        amount: 'fee',
        taxClassification: 'untaxed',
        occurrence: {
          kind: 'recurring',
          cadence: { kind: 'anniversary', months: 1 },
        },
      },
    ],
  },
};
const itemFiles = {
  ...files,
  entityId: item,
  fieldId: id('field.custom_item_photos'),
};
const itemRetired = (change: unknown) =>
  retirement('entities', 'entityId', item, change);
const listRetired = (change: unknown) =>
  retirement('surfaces', 'surfaceId', itemList, change);
const retiredAction = (change: unknown) =>
  retirement('operations', 'operationId', action.id, change);
const calendar = targets.calendars!.find((t) =>
  t.points.some(
    (p) => p.point.fieldId === id('field.location_status_changed_at'),
  ),
)!;
const calendarStart = id('field.location_status_changed_at');
const board = targets.boards!.find(
  (t) => t.frame.listSurfaceId === id('surface.purchase_order_list'),
)!;
const form = targets.layouts!.find(
  (l) =>
    l.body.surfaceId === id('surface.sales_order_form') &&
    l.body.mode === 'create',
)!;
const address = {
  kind: 'addAddressField',
  schemaVersion: 'v6',
  entity: id('entity.item'),
  fieldId: id('field.custom_item_site'),
  label: 'Site',
  required: false,
};
const mapSurface = id('surface.item_detail');
const map = {
  kind: 'addMapPlacement',
  schemaVersion: 'v6',
  fieldId: address.fieldId,
  surfaceId: mapSurface,
  placementId: id('placement.custom_site_map'),
  sectionId:
    mapSurface + '/detail/northstar.app:slot.item_detail_sections/details',
};
const depotAddress = {
  ...address,
  entity: equipment,
  fieldId: id('field.custom_equipment_depot'),
};
const depotBase = applied(extended, [depotAddress]);
const depotMap = customization
  .customizationTargets(normalizeApplicationPackage(depotBase))
  .maps!.find((t) => t.frame.entityId === equipment)!;

const equipmentPopup = customization
  .customizationTargets(normalizeApplicationPackage(extended))
  .popupActions!.find(
    (o) =>
      o.surface === id('surface.custom_equipment_detail') &&
      o.target.kind === 'update',
  )!;
const appointment = {
  kind: 'addDateTimeField',
  schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: equipment },
  fieldId: id('field.custom_equipment_service_at'),
  label: 'Service appointment',
  required: false,
  zoneSource: { kind: 'perRecordIana', version: 'v1' },
};
const equipmentReports = (definition: Base) =>
  customization
    .customizationTargets(normalizeApplicationPackage(definition))
    .reports!.find((target) => target.source.entityId === equipment)!;
const equipmentReport = customization.draftReport(
  equipmentReports(extended),
  'Equipment counts',
  ReportChoicesSchema.parse({
    dimensions: [
      { kind: 'direct', fieldId: id('field.custom_equipment_status') },
    ],
    measures: [
      {
        kind: 'inline',
        measureId: id('measure.custom_count'),
        label: 'Count',
        operator: { kind: 'count' },
      },
    ],
    filters: [],
    outputs: [{ kind: 'table' }],
  }),
);
const cancel = id('operation.purchase_order_draft_cancel');
const newOption = id('option.custom_equipment_status_loaned');
const terms = id('field.sales_order_payment_terms');
function appendOption(target: Base, optionId: string, label: string) {
  const type = declaration(target, 'fields', 'fieldId', terms).fieldType as {
    options: Base[];
  };
  type.options.push({ ...type.options[0], optionId, label, orderKey: 90 });
}
const collectionBase = applied(extended, [
  {
    kind: 'addLineTable',
    entity: equipment,
    label: 'Steps',
    fields: [
      { label: 'Step', type: 'text' },
      { label: 'Copies', type: 'number' },
    ],
  },
]);
const collection = customization
  .customizationTargets(normalizeApplicationPackage(collectionBase))
  .templateBindings!.find((o) => o.frame.entityId === equipment)!;
const copies = collection.columns.find((c) => c.label === 'Copies')!.fieldId;
const changedCopies = structuredClone(collectionBase);
declaration(changedCopies, 'fields', 'fieldId', copies).fieldType = {
  kind: 'textFieldType',
  schemaVersion: 'v6',
  maximumLength: 240,
};
const reportOperand = id('field.custom_equipment_status');
const missingReportOperand = structuredClone(extended);
missingReportOperand.fields = (missingReportOperand.fields as Base[]).filter(
  (field) => field.fieldId !== reportOperand,
);
const equipmentList = id('surface.custom_equipment_list');
const equipmentPresentation = customization.presentationMember(
  customization
    .customizationTargets(normalizeApplicationPackage(extended))
    .presentation!.filter((t) => t.surfaceId === equipmentList),
  {
    kind: 'addPresentationRevision',
    surface: equipmentList,
    tones: [
      {
        target: 'row',
        fieldId: reportOperand,
        operator: 'equal',
        compareTo: { value: 'Held' },
        tone: 'blocked',
        reason: 'On hold',
      },
    ],
  },
);
/** X12: a computed value over an operand the destination retired. */
function derivedValueCase(): ReplayCase {
  const meter = {
    ...record,
    label: 'Meter',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Hours', type: 'decimal', scale: 2 },
      { label: 'Billed', type: 'decimal', scale: 2 },
    ],
  };
  const source = applied(base, [meter]);
  const hours = id('field.custom_meter_hours');
  // The destination does not carry the Meter type the source built.
  return {
    source,
    conflict: extended,
    change: {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: id('entity.custom_meter'),
      value: {
        kind: 'derived',
        fieldId: id('field.custom_meter_billed'),
        expression: {
          kind: 'arithmetic',
          operator: 'multiply',
          left: { kind: 'field', fieldId: hours },
          right: { kind: 'decimalLiteral', value: '2' },
        },
      },
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_meter'),
  };
}

/** TOTALS-RULE-1: a limit on a type the destination does not carry. */
function takenLimitCase(): ReplayCase {
  const fields = [
    { label: 'Name', type: 'text' },
    { label: 'Agreed', type: 'decimal', scale: 2, required: true },
  ];
  return {
    source: applied(base, [
      { ...record, label: 'Pool', fields },
      { ...record, label: 'Draw', fields },
      {
        kind: 'addLink',
        entity: id('entity.custom_draw'),
        target: id('entity.custom_pool'),
        label: 'Pool',
      },
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: id('entity.custom_pool'),
        value: {
          kind: 'total',
          label: 'Drawn',
          relationId: id('relation.custom_draw_pool'),
          operator: 'sum',
          aggregandFieldId: id('field.custom_draw_agreed'),
        },
      },
    ]),
    conflict: extended,
    change: {
      kind: 'declareTakenLimit',
      entity: id('entity.custom_pool'),
      total: id('field.custom_pool_drawn'),
      atMost: id('field.custom_pool_agreed'),
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_pool'),
  };
}

/** A fee note and a receipt, then the receipt's application, declared. */
function openItemCase(table: string, subject: string): ReplayCase {
  const built = openItemFixture.patches;
  const conflict = structuredClone(base);
  conflict[table] = [{ schemaVersion: 'v6', entityId: subject }];
  return {
    prefix: [changeSet(...built.slice(0, 5))],
    conflict,
    change: changeSet(
      ...built.slice(5, 11),
      openItemFixture.rolePatches[0],
      openItemFixture.rolePatches[1],
      openItemFixture.rolePatches[3],
    ),
    code: 'ID_COLLISION',
    subject,
  };
}
const taxableFeeNotes = openItemAuthored().authored as Base;
(taxableFeeNotes.openItems as Base[]).find(
  (entry) => entry.entityId === FEE_NOTE,
)!.documentDateFieldId = id('field.custom_fee_note_document_date');
// OO-2a: posted fee notes, and the same with the carry-in already declared.
const postedFeeNotes = openItemAuthored({ posting: true }).authored as Base;
const DUE_DAYS = { companyDays: '30' };
const dueFeeNotes = applied(postedFeeNotes, [
  { kind: 'declareDueTerms', entity: openItemFixture.NOTE, ...DUE_DAYS },
]) as Base;
const carriedFeeNotes = openItemAuthored({ posting: true, carryIn: true })
  .authored as Base;
// POSTING-RULES-1: owner-built deposits, and the same with deposits retired.
const deposits = postingRuleFixture.postingRuleCustomized().authored as Base;
// A destination whose deposits already carry the forfeiture rule.
const postedDeposits = postingRuleFixture.postingRuleCustomized([
  postingRuleFixture.forfeitMember,
]).authored as Base;
const retiredDeposits = structuredClone(deposits);
declaration(
  retiredDeposits,
  'entities',
  'entityId',
  postingRuleFixture.DEPOSIT,
).lifecycle = 'retired';
const retiredFeeNotes = structuredClone(taxableFeeNotes);
declaration(retiredFeeNotes, 'entities', 'entityId', FEE_NOTE).lifecycle =
  'retired';
// P2P-1: a charging document with order lines, and the same retired.
// REPEAT-BILL-1: agreements billed a fixed amount every month on an invoice.
const agreements = applied(base, [
  customization.draftBookedRecord(base, {
    label: 'Agreements',
    customer: { target: id('entity.party'), label: 'Customer' },
    booked: { newLabel: 'Places' },
  }),
]);
const billedAgreements = applied(agreements, [
  customization.draftPriceRule(agreements, {
    record: id('entity.custom_agreements'),
    name: 'Monthly amount',
    unit: 'eachMonth',
    schedule: 'month',
    currency: 'CAD',
    customer: id('relation.custom_agreements_customer'),
    currencyField: id('field.custom_agreements_currency'),
    start: id('field.custom_agreements_starts_at'),
    end: id('field.custom_agreements_ends_at'),
    zone: 'America/Edmonton',
    invoice: { newLabel: 'Agreement invoice', prefix: 'AI' },
  }),
]);
const buyableOrders = withoutBuying() as Base;
const retiredOrders = structuredClone(buyableOrders);
declaration(retiredOrders, 'entities', 'entityId', BUYING.entity).lifecycle =
  'retired';
const plannable = withoutPlan() as Base;
const retiredPlannable = structuredClone(plannable);
declaration(
  retiredPlannable,
  'entities',
  'entityId',
  PLANNING_DAYS.entity,
).lifecycle = 'retired';
// DEMAND-1: the lists of the past and of the numbers, and the latter retired.
const kilnLists = applied(plannable, [KILN_LISTS]) as Base;
const retiredOutlook = structuredClone(kilnLists);
declaration(retiredOutlook, 'entities', 'entityId', EXPECTED.entity).lifecycle =
  'retired';
const retiredRepeatBilled = structuredClone(billedAgreements);
declaration(
  retiredRepeatBilled,
  'entities',
  'entityId',
  id('entity.custom_agreements'),
).lifecycle = 'retired';
const matchableCharges = matchFixture.matchCustomized(matchFixture.MILL)
  .authored as Base;
const retiredCharges = structuredClone(matchableCharges);
declaration(
  retiredCharges,
  'entities',
  'entityId',
  matchFixture.ids(matchFixture.MILL).charge,
).lifecycle = 'retired';
const orderMatch = (() => {
  const d = matchFixture.matchDeclaration(matchableCharges, matchFixture.MILL);
  return {
    kind: 'declareDocumentMatch',
    schemaVersion: 'v6',
    entity: d.entityId,
    line: {
      quantityFieldId: d.line.quantityFieldId,
      unitPriceFieldId: d.line.unitPriceFieldId,
      discountFieldId: d.line.discountFieldId,
    },
    order: Object.fromEntries(
      Object.entries(d.order).filter(([key]) => key !== 'unitFieldId'),
    ),
    priceBasis: 'order',
    deciderPermissionId: d.deciderPermissionId,
  };
})();
const flippedFeeNotes = structuredClone(taxableFeeNotes);
(flippedFeeNotes.openItems as Base[]).find(
  (i) => i.entityId === FEE_NOTE,
)!.side = 'credit';
// BILLING-BINDINGS 1a: an agreement billed onto the fee note, unbound.
const unboundAgreements = billingDraftsAuthored({ unbound: true })
  .authored as Base;
const retiredAgreements = structuredClone(unboundAgreements);
declaration(
  retiredAgreements,
  'entities',
  'entityId',
  id('entity.custom_agreement'),
).lifecycle = 'retired';
// PARTS-FROM-STOCK slice 1: a repair order with lines, before its lines take
// stock, and the same with the repair order retired.
const repairOrders = applied(base, [lineStockFixture.hostChange()]) as Base;
const retiredRepairOrders = structuredClone(repairOrders);
// RECORD-TREE-1: the link of a place to the place it is in, retired.
const retiredPlaces = structuredClone(repairOrders);
declaration(
  retiredPlaces,
  'relations',
  'relationId',
  id('relation.location_parent'),
).lifecycle = 'retired';
// EXPLAIN-1: casks by litres, and the same retired.
const casks = withCasks(base as never) as unknown as Base;
const retiredCasks = structuredClone(casks);
declaration(retiredCasks, 'entities', 'entityId', CASK).lifecycle = 'retired';
// MADE-COST-1: jobs whose hours have a cost rate, and the same retired.
const clockedBase = clockedJobs() as Base;
const retiredClockedBase = structuredClone(clockedBase);
declaration(
  retiredClockedBase,
  'entities',
  'entityId',
  COST_LINES.entity as string,
).lifecycle = 'retired';
// COPY-RECORD-1: everything of it that may go along.
const repairOrderParts = recordCopyOffers(repairOrders as never)
  .find((one) => one.entityId === id('entity.custom_repair_order'))!
  .parts.map(({ value }) => value);
// BOOKS-MONTH-1: the journal draft, and the same retired.
const retiredJournal = structuredClone(base);
declaration(
  retiredJournal,
  'entities',
  'entityId',
  id('entity.bookkeeping_draft'),
).lifecycle = 'retired';
const shownOutside = applied(repairOrders, [
  {
    kind: 'declareOutsideView',
    entity: id('entity.custom_repair_order'),
    audience: 'everyone',
    fields: [id('field.custom_repair_order_name')],
    stages: [id('state.custom_repair_order_done')],
  },
]) as Base;
const OUTSIDE_VIEW = String((shownOutside.outsideViews as Base[])[0]!.viewId);
/** The same with one list more, which the next version does not have. */
const withLadders = applied(repairOrders, [
  {
    kind: 'addRecordType',
    label: 'Ladders',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
]) as Base;
const LADDERS = id('surface.custom_ladders_list');
const withoutRepairList = structuredClone(repairOrders);
declaration(
  withoutRepairList,
  'surfaces',
  'surfaceId',
  id('surface.custom_repair_order_list'),
).lifecycle = 'retired';
// BOM-3a: a parts list whose lines may name another parts list.
const partsLists = applied(base, [structureFixture.listChange()]) as Base;
const retiredPartsLists = structuredClone(partsLists);
declaration(
  retiredPartsLists,
  'entities',
  'entityId',
  structureFixture.LIST,
).lifecycle = 'retired';
declaration(
  retiredRepairOrders,
  'entities',
  'entityId',
  id('entity.custom_repair_order'),
).lifecycle = 'retired';
// RECORD-FOLLOWS-1: the types and buttons, before one record follows another.
const followHosts = applied(base, [
  ...followTypes(),
  ...followButtons(),
]) as Base;
const retiredFollowHosts = structuredClone(followHosts);
declaration(
  retiredFollowHosts,
  'entities',
  'entityId',
  id('entity.custom_unit'),
).lifecycle = 'retired';
// PARTNER-CODES-1: the types, before the rows of one are codes.
const tagTypes = applied(base, gardenTypes()) as Base;
const retiredTagTypes = structuredClone(tagTypes);
declaration(
  retiredTagTypes,
  'entities',
  'entityId',
  TAGS_ARE_CODES.entity,
).lifecycle = 'retired';
// OTHER-NAMES-1: the types, before the records of one have other names.
const harnessTypes = applied(base, kennelTypes()) as Base;
const retiredHarnessTypes = structuredClone(harnessTypes);
declaration(retiredHarnessTypes, 'entities', 'entityId', HARNESS).lifecycle =
  'retired';
// BUDGET-CHARTS-1: the owner's own budget rows, before they are named.
const budgetRows = applied(base, [budgetType()]) as Base;
const retiredBudgetRows = structuredClone(budgetRows);
declaration(retiredBudgetRows, 'entities', 'entityId', BUDGET).lifecycle =
  'retired';
// INTERCO-BILL-1: invoices, credit notes and office bills before the part.
const ownBillPapers = ownBillsDesign(BEFORE_OWN_BILLS)
  .authored as unknown as Base;
const retiredOwnBillPapers = structuredClone(ownBillPapers);
declaration(
  retiredOwnBillPapers,
  'entities',
  'entityId',
  becomesBill().invoice,
).lifecycle = 'retired';
// SEND-MAIL-1: a quote with its customer and PDF, before it is sent by email.
const quotes = applied(base, quoteTypes()) as Base;
const retiredQuotes = structuredClone(quotes);
declaration(retiredQuotes, 'entities', 'entityId', EMAIL.quote).lifecycle =
  'retired';
// SERVICE-DUE-1: the four types before a Job reads a meter, and with both
// readings before a Plan is due again; each with its own type retired.
const dueHosts = applied(base, [
  { kind: 'changeSet', patches: dueTypes() },
]) as Base;
const dueReadings = applied(dueHosts, [jobReading(), plainReading()]) as Base;
const [retiredDueJob, retiredDuePlan] = (
  [
    [dueHosts, DUE.job],
    [dueReadings, DUE.plan],
  ] as const
).map(([from, entityId]) => {
  const copy = structuredClone(from);
  declaration(copy, 'entities', 'entityId', entityId).lifecycle = 'retired';
  return copy;
}) as [Base, Base];
// LOOKUP-KEEP-1: jobs that start at their customer's hourly price.
const startTypes = applied(base, [
  { kind: 'changeSet', patches: startingPatches() },
]) as Base;
const retiredStart = structuredClone(startTypes);
declaration(retiredStart, 'entities', 'entityId', hourlyRule.entity).lifecycle =
  'retired';
// JOB-RIGHT-1: jobs, their sections and the kinds of work a section names.
const keptTypes = applied(base, [
  { kind: 'changeSet', patches: keptPatches() },
]) as Base;
const [retiredKept, retiredEnding] = [KEPT.while.entity, KEPT.links.entity].map(
  (entityId) => {
    const copy = structuredClone(keptTypes);
    declaration(copy, 'entities', 'entityId', entityId).lifecycle = 'retired';
    return copy;
  },
) as [Base, Base];
// BOM-1: the Pattern and Sheet record types before the Sheet fills its
// lines from its Pattern, and the same with the Sheet retired.
const fillHosts = applied(base, fillHostPatches()) as Base;
const retiredFillHosts = structuredClone(fillHosts);
declaration(
  retiredFillHosts,
  'entities',
  'entityId',
  id('entity.custom_sheet'),
).lifecycle = 'retired';
// TIME-CLOCK slice 1: a time block on the repair order (with its rules
// member first), and the rules alone over a base whose rules no member wrote.
const [timeBlock, timeRules] = customization.draftTimeEntries(
  repairOrders as never,
  { entityId: id('entity.custom_repair_order') },
) as readonly [
  customization.TimeEntriesPatch,
  customization.TimeClockRulesPatch,
];
// LABOUR-COST-2: pay rates on a clocked repair order that is a cost object.
// FREIGHT-COST-1: a supplier bill that posts to expense, and the same retired.
const supplierBills = applied(base, [
  customization.draftSupplierSettlement(base, 'Other bill', {
    target: id('entity.party'),
    prefix: 'OB',
    paymentLabel: 'Money out',
    paymentPrefix: 'MO',
    applicationLabel: 'Pay a bill',
  }),
]) as Base;
const retiredSupplierBills = structuredClone(supplierBills);
declaration(
  retiredSupplierBills,
  'entities',
  'entityId',
  id('entity.custom_other_bill'),
).lifecycle = 'retired';
const clockedRepairOrders = applied(repairOrders, [
  changeSet(timeBlock, timeRules),
  {
    kind: 'declareJournalCostObject',
    entityId: id('entity.custom_repair_order'),
    scope: 'line',
    relationId: id('relation.custom_journal_repair_order'),
    operationId: id('operation.bookkeeping_draft_post'),
  },
]) as Base;
const retiredClockedRepairOrders = structuredClone(clockedRepairOrders);
declaration(
  retiredClockedRepairOrders,
  'entities',
  'entityId',
  id('entity.custom_repair_order'),
).lifecycle = 'retired';
const goneTo = placed(
  base as never,
  placeTypes(HAULAGE),
) as typeof repairOrders;
const plannedGoneTo = placed(goneTo as never, [
  placePlan(HAULAGE),
]) as typeof repairOrders;
const retiredStop = (from: typeof repairOrders) => {
  const retired = structuredClone(from);
  declaration(
    retired,
    'entities',
    'entityId',
    names(HAULAGE).stopType,
  ).lifecycle = 'retired';
  return retired;
};
const retiredGoneTo = retiredStop(goneTo);
const retiredPlannedGoneTo = retiredStop(plannedGoneTo);
const retiredJobJournal = structuredClone(repairOrders);
declaration(
  retiredJobJournal,
  'entities',
  'entityId',
  id('entity.bookkeeping_draft'),
).lifecycle = 'retired';
// CLOCK-FIX-1: a day clock stands on a type of its own, beside the job's.
const withWorkDays = applied(clockedRepairOrders, [
  {
    kind: 'addRecordType',
    label: 'Work day',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
]) as Base;
const retiredWorkDays = structuredClone(withWorkDays);
declaration(
  retiredWorkDays,
  'entities',
  'entityId',
  id('entity.custom_work_day'),
).lifecycle = 'retired';
// MONEY-ASKS-1: a company that holds deposits, and the same with them retired.
const withHeldMoney = composeSteps(MONEY_STEPS).authored as unknown as Base;
const retiredHeldMoney = structuredClone(withHeldMoney);
declaration(
  retiredHeldMoney,
  'entities',
  'entityId',
  id(`entity.${HELD}`),
).lifecycle = 'retired';
// WORK-LOG slice 1: the block replays over the same retired-type destination.
const workLogBlock = customization.draftWorkLog(repairOrders as never, {
  entityId: id('entity.custom_repair_order'),
  categories: { required: true, labels: ['Found', 'Did', 'Next'] },
  writers: 'permitted',
});
const foreignRules = structuredClone(base);
foreignRules.timeClockRules = {
  revision: id('revision.tcr_foreign'),
  overlap: 'refuse',
  flagOpenAfterHours: 8,
  selfCorrect: 'none',
};
// LINKED-STEP S1: the step replays over its Delivery -> Visit chain; a
// destination that retired the moved record type names it.
const linkedChain = linkedStepChain(base as never);
const linkedSource = applied(base, linkedChain.before) as Base;
const retiredDelivery = structuredClone(linkedSource);
declaration(retiredDelivery, 'entities', 'entityId', deliveryId).lifecycle =
  'retired';
// CROSS-RECORD-RULES S1: a guardMove replays by labels; a destination that
// retired the linked record type identifies it.
const fabrication = id('entity.custom_fabrication');
const guardSource = applied(base, [
  changeSet(
    {
      kind: 'addRecordType',
      label: 'Fabrication',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addRecordType',
      label: 'Assembly',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLink',
      entity: id('entity.custom_assembly'),
      label: 'Fabrication',
      target: fabrication,
      required: false,
    },
    {
      kind: 'declareLifecycle',
      entity: fabrication,
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Done' }],
      transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
    },
    {
      kind: 'declareLifecycle',
      entity: id('entity.custom_assembly'),
      initial: 'Planned',
      states: [{ label: 'Planned' }, { label: 'Started' }],
      transitions: [{ label: 'Start', from: 'Planned', to: 'Started' }],
    },
  ),
]) as Base;
const retiredFabrication = structuredClone(guardSource);
declaration(retiredFabrication, 'entities', 'entityId', fabrication).lifecycle =
  'retired';
// CLOSE-LIST-1: the type whose step waits, retired.
const retiredAssembly = structuredClone(guardSource);
declaration(
  retiredAssembly,
  'entities',
  'entityId',
  id('entity.custom_assembly'),
).lifecycle = 'retired';
// X5-DOCGEN: the Raise member replays over its two types; a retired source
// is named.
const docgenBase = applied(base, [docgenTypes()]);
const retiredInspection = structuredClone(docgenBase);
declaration(
  retiredInspection,
  'entities',
  'entityId',
  DOCGEN.inspection,
).lifecycle = 'retired';
const retiredEquipment = structuredClone(extended);
declaration(retiredEquipment, 'entities', 'entityId', equipment).lifecycle =
  'retired';

const rulesBase = bookingRuleBase(base);
// BOOKING-SLOT-1: the members replay on a new base; a retired owner update
// permission or resource read is named by its ID.
const slotChain = bookingRuleChain(base);
const slotTypes = applied(base, slotChain.slice(0, 3));
/** The same role as BOOKING-SLOT-1 recorded it: booking.slot/v1, no Tasks. */
const v1Slot = (() => {
  const v3 = slotChain[4] as {
    kind: 'declareBookingSlot';
    slotId: string;
    slotRevision: string;
    choices: Record<string, unknown>;
  };
  const choices: Record<string, unknown> = { ...v3.choices };
  delete choices.taskIds;
  delete choices.bookings;
  // BOOKING-SLOT-2: the drafter now records booking.slot/v3 (Change hours);
  // a v1 role had Hold, Confirm and Cancel only.
  choices.operationIds = Object.fromEntries(
    Object.entries(choices.operationIds as Record<string, string>).filter(
      ([verb]) => verb !== 'changeInterval',
    ),
  );
  return BookingSlotPatch.parse({
    ...v3,
    choices,
    slotRevision: slotRevision(v3.slotId, choices as never),
  });
})();
function slotReplay(
  subject: string,
  change: unknown,
  prefix: unknown[] = [],
): ReplayCase {
  const conflict = structuredClone(slotTypes);
  declaration(conflict, 'permissions', 'permissionId', subject).lifecycle =
    'retired';
  return {
    source: slotTypes,
    prefix,
    change,
    conflict,
    subject,
    code: 'RETIRED_TARGET',
  };
}
const ruleOffers = (b: Base) =>
  customization.customizationTargets(normalizeApplicationPackage(b))
    .bookingRules!;
const block = customization.draftResourceBlock(
  ruleOffers(rulesBase),
  bookingRuleDrafts.RB02,
);
const eligibility = customization.draftResourceEligibility(
  ruleOffers(rulesBase),
  bookingRuleDrafts.RE01,
);
function retiredRuleField(
  change: typeof block | typeof eligibility,
  subject: string,
): ReplayCase {
  const conflict = structuredClone(rulesBase);
  declaration(conflict, 'fields', 'fieldId', subject).lifecycle = 'retired';
  return {
    source: rulesBase,
    change,
    conflict,
    subject,
    code: 'RETIRED_TARGET',
  };
}
const linkedEquipment = applied(base, [
  changeSet(record, {
    kind: 'addLink',
    entity: equipment,
    target: id('entity.party'),
    label: 'Recipient',
    recipientScope: 'tenantShared',
    required: false,
  }),
]);
const linkedPublication = applied(linkedEquipment, [template]);
// SIGN-SLOT-CUSTOMIZE S1: a tenant signature slot the two new kinds edit.
const equipmentSlot = {
  kind: 'addDocumentField',
  schemaVersion: 'northstar.document-field/v1',
  type: 'signature',
  entityId: equipment,
  fieldId: id('field.custom_equipment_signature'),
  label: 'Recipient signature',
  source: { kind: 'template', templateId: template.templateId },
  consent: {
    consentId: id('consent.custom_equipment_signature'),
    revision: 1,
    locale: 'en-CA',
    title: 'Equipment sheet consent',
    text: 'By typing my name and pressing Sign I accept the equipment sheet.',
  },
  order: 'sequential',
  signers: [
    {
      position: 1,
      roleId: id('signer.custom_equipment_recipient'),
      label: 'Recipient',
      party: {
        kind: 'contact',
        relationId: id('relation.custom_equipment_recipient'),
      },
      capacityLabel: 'Authorized representative',
    },
  ],
  completion: { kind: 'none' },
};
const signedPublication = applied(linkedPublication, [equipmentSlot]);
const cases = {
  amendSignatureConsent: {
    source: signedPublication,
    conflict: linkedPublication,
    subject: equipmentSlot.fieldId,
    code: 'RETIRED_TARGET',
    change: {
      kind: 'amendSignatureConsent',
      schemaVersion: 'northstar.signature-consent-amend/v1',
      fieldId: equipmentSlot.fieldId,
      fromRevision: 1,
      revision: 2,
      locale: 'en-CA',
      title: 'Equipment sheet consent',
      text: 'By typing my name and pressing Sign I accept the equipment sheet and its damage waiver.',
    },
  },
  retireSignatureSlot: {
    source: signedPublication,
    conflict: linkedPublication,
    subject: equipmentSlot.fieldId,
    code: 'RETIRED_TARGET',
    change: {
      kind: 'retireSignatureSlot',
      schemaVersion: 'northstar.signature-slot-retire/v1',
      fieldId: equipmentSlot.fieldId,
    },
  },
  declareCustomerLink: {
    source: linkedPublication,
    conflict: linkedEquipment,
    subject: template.templateId,
    code: 'RETIRED_TARGET',
    change: {
      kind: 'declareCustomerLink',
      schemaVersion: 'northstar.customer-link/v1',
      definitionId: id('link.custom_publication'),
      label: 'Read the issued sheet',
      entityId: equipment,
      contactRelationId: id('relation.custom_equipment_recipient'),
      maximumLifetimeHours: 8,
      purpose: {
        kind: 'view',
        templateId: template.templateId,
        revisionId: template.revisionId,
        disclosedFieldIds: [template.identityFieldId],
        includeCompanyName: true,
      },
    },
  },
  declareResourceBlock: retiredRuleField(block, statusId),
  declareResourceEligibility: retiredRuleField(eligibility, zoneId),
  addRecordTemplateBindingRevision: {
    source: collectionBase,
    conflict: changedCopies,
    subject: copies,
    code: 'INCOMPATIBLE_TYPE',
    change: customization.draftTemplateBinding([collection], {
      formId: collection.frame.formId,
      lifecycle: 'active',
      required: true,
      contextId: null,
      fields: collection.columns.map((c) => ({
        fieldId: c.fieldId,
        copyEligible: true,
      })),
    }),
  },
  addPresentationRevision: {
    source: extended,
    conflict: missingReportOperand,
    change: equipmentPresentation,
    subject: reportOperand,
    code: 'RETIRED_TARGET',
  },
  addReportRevision: {
    source: extended,
    conflict: missingReportOperand,
    change: equipmentReport,
    subject: reportOperand,
    code: 'RETIRED_TARGET',
  },
  // REPORTS-1 s2: a named measure replays like a report, by stable operand.
  addMeasureRevision: {
    source: extended,
    conflict: missingReportOperand,
    change: customization.draftMeasure(
      equipmentReports(extended),
      'Statuses',
      'trial',
      { kind: 'distinctCount', fieldId: reportOperand as never },
    ),
    subject: reportOperand,
    code: 'RETIRED_TARGET',
  },
  addPopupActionRevision: {
    source: extended,
    conflict: base,
    change: popupCommand([equipmentPopup], {
      option: popupOptionId(equipmentPopup),
      label: 'Edit equipment name',
      inputs: [{ binding: id('field.custom_equipment_name'), source: 'entry' }],
    }),
    code: 'RETIRED_TARGET',
    subject: equipmentPopup.surface,
  },
  addDateTimeField: {
    source: extended,
    conflict: applied(extended, [appointment]),
    change: appointment,
    code: 'FIELD_COLLISION',
    subject: appointment.fieldId,
  },
  addCalendarViewRevision: retirement(
    'fields',
    'fieldId',
    calendarStart,
    customization.draftCalendarRevision(calendar, 'Location changes', {
      axis: { kind: 'iana', zone: 'America/Toronto' },
      startFieldId: calendarStart,
      factFieldIds: [],
    }),
  ),
  addBoardViewRevision: retirement(
    'operations',
    'operationId',
    cancel,
    customization.draftBoardRevision(
      board,
      'Purchasing stages',
      customization.defaultBoardChoices(board),
    ),
  ),
  addMapViewRevision: {
    source: depotBase,
    conflict: extended,
    change: customization.draftMapRevision(depotMap, {
      kind: 'addMapViewRevision',
      surface: depotMap.frame.listSurfaceId,
      label: 'Depot map',
      addressFieldId: depotAddress.fieldId,
      orderFieldId: depotMap.frame.label.fieldId,
      direction: 'asc',
    }),
    code: 'RETIRED_TARGET',
    subject: depotAddress.fieldId,
  },
  addAddressField: itemRetired(address),
  addMapPlacement: retirement(
    'surfaces',
    'surfaceId',
    mapSurface,
    changeSet(address, map),
  ),
  addRecordType: collision(
    record,
    String((base.modules as Base[])[0]!.moduleId),
    (target) => {
      (target.modules as Base[])[0]!.label = 'Equipment';
    },
  ),
  addRatePlanVersion: collision(feePlan, feePlan.ratePlan.id, (target) => {
    target.billingPlans = [{ ...feePlan.ratePlan, serviceUnit: 'different' }];
  }),
  addField: itemRetired({ ...field, entity: item }),
  addChoice: collision(
    changeSet(record, {
      kind: 'addChoice',
      enumField: id('field.custom_equipment_status'),
      option: 'Loaned',
    }),
    newOption,
    (target) => appendOption(target, newOption, 'Loan terms'),
  ),
  addLink: itemRetired(
    changeSet(record, {
      kind: 'addLink',
      entity: equipment,
      target: item,
      label: 'Product',
    }),
  ),
  addLineTable: collision(
    changeSet(record, {
      kind: 'addLineTable',
      entity: equipment,
      label: 'Parts',
      fields: [{ label: 'Part', type: 'text' }],
    }),
    id('entity.custom_equipment_lines'),
    (target) => {
      (target.entities as Base[]).push({
        ...(target.entities as Base[])[0],
        entityId: id('entity.custom_equipment_lines'),
        label: 'Equipment lines',
      });
    },
  ),
  declareLifecycle: collision(
    changeSet(record, {
      kind: 'declareLifecycle',
      entity: equipment,
      initial: 'Pending',
      states: [{ label: 'Pending' }, { label: 'Passed' }],
      transitions: [{ from: 'Pending', to: 'Passed', label: 'Pass' }],
    }),
    id('permission.custom_equipment_action_pass'),
    (target) => {
      (target.permissions as Base[]).push({
        ...(target.permissions as Base[])[0],
        permissionId: id('permission.custom_equipment_action_pass'),
      });
    },
  ),
  // LINE-ROWS-1: an add-only extension replays as applied; a base that
  // gained one of its ids reports the collision by name.
  extendLifecycle: collision(
    changeSet(
      record,
      {
        kind: 'declareLifecycle',
        entity: equipment,
        initial: 'Pending',
        states: [{ label: 'Pending' }, { label: 'Passed' }],
        transitions: [{ from: 'Pending', to: 'Passed', label: 'Pass' }],
      },
      {
        kind: 'extendLifecycle',
        entity: equipment,
        states: [{ label: 'On hold' }],
        transitions: [{ from: 'Pending', to: 'On hold', label: 'Hold' }],
      },
    ),
    id('permission.custom_equipment_action_hold'),
    (target) => {
      (target.permissions as Base[]).push({
        ...(target.permissions as Base[])[0],
        permissionId: id('permission.custom_equipment_action_hold'),
      });
    },
  ),
  // X30-APPROVAL-BLOCK: the approval mints one decider permission; a base
  // that gained its id reports the collision by name.
  requireApproval: collision(
    changeSet(
      record,
      {
        kind: 'declareLifecycle',
        entity: equipment,
        initial: 'Pending',
        states: [{ label: 'Pending' }, { label: 'Passed' }],
        transitions: [{ from: 'Pending', to: 'Passed', label: 'Pass' }],
      },
      { kind: 'requireApproval', entity: equipment, action: 'Pass' },
    ),
    id('permission.custom_equipment_approve_pass'),
    (target) => {
      (target.permissions as Base[]).push({
        ...(target.permissions as Base[])[0],
        permissionId: id('permission.custom_equipment_approve_pass'),
      });
    },
  ),
  arrangeLayout: listRetired({
    kind: 'arrangeLayout',
    surface: itemList,
    relabel: [{ field: itemSku, label: 'Code' }],
  }),
  addLayoutRevision: retirement(
    'surfaces',
    'surfaceId',
    form.body.surfaceId,
    customization.layoutCommand(form, { action: 'create', label: 'Delivery' }),
  ),
  saveListView: listRetired({
    kind: 'saveListView',
    surface: itemList,
    label: 'Stock codes',
    columns: [id('list_column.item_list_sku')],
    sort: [],
    filters: [],
  }),
  addValidation: retirement('fields', 'fieldId', price, rule),
  addCalculatedDisplayField: retirement('fields', 'fieldId', price, calculated),
  // X12: a computed value over a retired operand replays as RETIRED_TARGET.
  addDerivedValue: derivedValueCase(),
  addMetricCard: listRetired({
    kind: 'addMetricCard',
    surface: itemList,
    label: 'Stock count',
  }),
  addDocumentField: itemRetired(itemFiles),
  addUploadCategory: itemRetired(
    changeSet(
      {
        kind: 'addUploadCategory',
        schemaVersion: 'northstar.document-category/v1',
        entityId: item,
        fieldId: itemFiles.fieldId,
        categoryId: id('category.custom_item_evidence'),
        label: 'Evidence',
        contentTypes: ['image/png'],
        maxBytes: 1024,
        maxCount: 1,
        required: false,
        retentionClass: 'northstar.documents:retention.manual',
        visibility: 'internal',
        documentExpiryDate: null,
      },
      {
        ...itemFiles,
        allowedCategoryIds: [id('category.custom_item_evidence')],
      },
    ),
  ),
  addDocumentTemplateRevision: {
    source: extended,
    conflict: base,
    change: template,
    code: 'RETIRED_TARGET',
    subject: equipment,
  },
  retireDocumentTemplate: {
    source: templated,
    conflict: extended,
    change: {
      kind: 'retireDocumentTemplate',
      schemaVersion: 'northstar.document-template-retire/v1',
      templateId: template.templateId,
      previousRevisionId: template.revisionId,
    },
    code: 'RETIRED_TARGET',
    subject: template.templateId,
  },
  guardMove: {
    source: guardSource,
    conflict: retiredFabrication,
    change: {
      kind: 'guardMove',
      entity: id('entity.custom_assembly'),
      action: 'Start',
      requires: {
        kind: 'linkedIn',
        link: id('relation.custom_assembly_fabrication'),
        states: ['Done'],
      },
    },
    code: 'RETIRED_TARGET',
    subject: fabrication,
  },
  narrowPermission: retiredAction(limit),
  unNarrowPermission: {
    ...retiredAction({ ...limit, kind: 'unNarrowPermission' }),
    prefix: [limit],
  },
  // ROLE-PUBLISH-SIGNED-1: a destination that retired a selected permission.
  saveStaffRole: retirement(
    'permissions',
    'permissionId',
    id('permission.inventory_transaction_read'),
    {
      kind: 'saveStaffRole',
      role: {
        roleKey: 'count-desk',
        label: 'Count desk',
        applicationPermissions: [
          id('permission.inventory_transaction_create'),
          id('permission.inventory_transaction_read'),
        ],
      },
    },
  ),
  // CODE-FLOW-1 (ruling 1 of batch 284): what a workflow names stops no upgrade,
  // see the test of its own below. One that is taken off has to be there.
  saveWorkflow: {
    source: afterReceiving(base),
    conflict: base,
    change: {
      kind: 'saveWorkflow',
      workflow: { workflowId: 'after-receiving', takenOff: true },
    },
    code: 'RETIRED_TARGET',
    subject: 'after-receiving',
  },
  // SANDBOXED-LOGIC-1: a destination that already holds a block of that ID.
  saveLogicBlock: collision(
    logicBlock,
    logicBlock.block.logicBlockId,
    (target) => {
      target.logicBlocks = [{ ...logicBlock.block, label: 'Another rate' }];
    },
  ),
  // COMPANY-RULES-1: a destination without the action the rule stood on never
  // held the rule, so there is none to take off.
  removeCompanyRule: {
    source: ruleHosts,
    prefix: [cleaningRule()],
    conflict: withoutReturned,
    change: takeOffCleaningRule,
    code: 'RETIRED_TARGET',
    subject: CLEANING_RULE,
  },
  // OPEN-ITEM-1 s3: a destination that already declares the role of the
  // type collides; the compatible replay compiles the tenant-declared role
  // in the sandbox (the in-app path).
  declareOpenItem: openItemCase('openItems', openItemFixture.NOTE),
  declareOpenItemApplication: openItemCase(
    'openItemApplications',
    openItemFixture.APPLICATION,
  ),
  changeSet: itemRetired(changeSet({ ...field, entity: item }, itemFiles)),
  declareBookableResource: slotReplay(
    id('permission.custom_equipment_read'),
    slotChain[3],
  ),
  declareBookingSlot: slotReplay(
    id('permission.custom_visit_update'),
    slotChain[4],
    [slotChain[3]],
  ),
  // BOOKING-SLOT-UI: a v1 role gains its Tasks; a destination whose owner
  // page is retired names that page.
  addBookingSlotTasks: (() => {
    const conflict = structuredClone(slotTypes);
    declaration(
      conflict,
      'surfaces',
      'surfaceId',
      id('surface.custom_visit_detail'),
    ).lifecycle = 'retired';
    return {
      source: slotTypes,
      prefix: [slotChain[3], v1Slot],
      change: customization.draftBookingSlotTasks([v1Slot], {
        kind: 'addBookingSlotTasks',
        bookingSlotTasks: { action: 'add', slotId: v1Slot.slotId },
      }),
      conflict,
      subject: id('surface.custom_visit_detail'),
      code: 'INCOMPATIBLE_TYPE',
    };
  })(),
  // BOOKING-SLOT-UI-3: a state limit replays on a new base; a destination
  // whose owner lost its lifecycle names the owner.
  limitBookingStates: (() => {
    const source = applied(base, [...slotChain.slice(0, 3), statesLifecycle]);
    const conflict = structuredClone(source);
    declaration(
      conflict,
      'stateMachines',
      'machineId',
      id('machine.custom_visit'),
    ).lifecycle = 'retired';
    return {
      source,
      prefix: [slotChain[3], slotChain[4]],
      change: limitTo(
        applied(source, [slotChain[3]!, slotChain[4]!] as never),
        ['Contract'],
      )[0],
      conflict,
      subject: id('entity.custom_visit'),
      code: 'INCOMPATIBLE_TYPE',
    };
  })(),
  // X17-S4a: the resource-row calendar replays on a new base; a destination
  // whose owner lost its bookings read names that permission.
  addCalendarResourceRowsRevision: (() => {
    const roles = applied(base, rolesChain(base));
    const conflict = structuredClone(roles);
    const bookings = id('permission.custom_delivery_work_order_bookings');
    declaration(conflict, 'permissions', 'permissionId', bookings).lifecycle =
      'retired';
    return {
      source: roles,
      change: customization.draftResourceRowsRevision(roles, {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Dispatch day',
        entity: DELIVERY,
      }),
      conflict,
      subject: bookings,
      code: 'INCOMPATIBLE_TYPE',
    };
  })(),
  // TIMELINE-VIEW-S1: a timeline replays on a new base; a destination whose
  // link was retired names the link.
  addTimelineViewRevision: (() => {
    const task = 'northstar.app:entity.custom_task';
    const shop = applied(base, [
      {
        kind: 'addRecordType',
        label: 'Project',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addRecordType',
        label: 'Task',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Start date', type: 'date' },
          { label: 'Finish date', type: 'date' },
        ],
      },
      {
        kind: 'addLink',
        label: 'Project',
        entity: task,
        target: 'northstar.app:entity.custom_project',
      },
    ]);
    const link = id('relation.custom_task_project');
    const conflict = structuredClone(shop);
    declaration(conflict, 'relations', 'relationId', link).lifecycle =
      'retired';
    return {
      source: shop,
      change: customization.draftTimelineViewFromInput(shop, {
        kind: 'addTimelineViewRevision',
        label: 'Shop timeline',
        entity: task,
      }),
      conflict,
      subject: link,
      code: 'INCOMPATIBLE_TYPE',
    };
  })(),
  // X17-S4b1: the booking set replays on a new base; a destination whose
  // owner lost its bookings list names that read.
  declareBookingSet: (() => {
    const { viewed, crew } = setFixture(base);
    const conflict = structuredClone(viewed);
    const usage = id('query.custom_delivery_work_order_bookings');
    declaration(conflict, 'queries', 'queryId', usage).lifecycle = 'retired';
    return {
      source: viewed,
      change: crew,
      conflict,
      subject: usage,
      code: 'RETIRED_TARGET',
    };
  })(),
  declareBookingClass: {
    ...itemRetired(booking),
    source: extended,
    conflict: applied(itemRetired(booking).conflict, [record]),
  },
  // TAX-2: tax on the open-item fixture's fee note replays by its stable
  // entity; a destination that retired the type identifies it.
  declareOpenItemPosting: {
    source: taxableFeeNotes,
    conflict: flippedFeeNotes,
    change: customization.preparePatchForRecording(
      patch({
        kind: 'declareOpenItemPosting',
        entity: FEE_NOTE,
        defaultRoleId: 'northstar.ledger:role.revenue',
        allowedRoleIds: ['northstar.ledger:role.revenue'],
      }),
      taxableFeeNotes,
    ),
    code: 'INCOMPATIBLE_TYPE',
    subject: FEE_NOTE,
  },
  // POSTING-RULES-1: the rule replays verbatim; a destination that retired
  // the record type identifies it.
  addPostingRule: {
    source: deposits,
    conflict: retiredDeposits,
    change: postingRuleFixture.forfeitMember,
    code: 'RETIRED_TARGET',
    subject: postingRuleFixture.DEPOSIT,
  },
  // POSTING-RULES-1: ending a rule replays onto a destination with the rule;
  // one without a rule in force names the type.
  endPostingRule: {
    source: postedDeposits,
    conflict: deposits,
    change: {
      kind: 'endPostingRule',
      schemaVersion: 'v6',
      entity: postingRuleFixture.DEPOSIT,
    },
    code: 'INCOMPATIBLE_TYPE',
    subject: postingRuleFixture.DEPOSIT,
  },
  // OO-2a: the carry-in replays onto posted fee notes; a destination that
  // already declares one collides on its action.
  declareOpenItemCarryIn: {
    source: postedFeeNotes,
    conflict: carriedFeeNotes,
    change: customization.preparePatchForRecording(
      patch({ kind: 'declareOpenItemCarryIn', entity: FEE_NOTE }),
    ),
    code: 'ID_COLLISION',
    subject: openItemFixture.CARRY_IN_NOTE,
  },
  // BILLING-BINDINGS 1a: the recorded binding replays verbatim; a
  // destination that retired the billed type identifies it.
  bindRatePlan: {
    source: unboundAgreements,
    conflict: retiredAgreements,
    change: customization.preparePatchForRecording(patch(bindRatePlanMember())),
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_agreement'),
  },
  // PARTS-FROM-STOCK slice 1: the recorded stock IDs replay verbatim; a
  // destination that retired the record type identifies it.
  declareLineStock: {
    source: repairOrders,
    conflict: retiredRepairOrders,
    change: customization.preparePatchForRecording(
      patch(lineStockFixture.lineStockMember({ noun: 'parts' })),
    ),
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  // BOM-1: the recorded fill ID replays verbatim; a destination that
  // retired the record being filled identifies it.
  declareLineFill: {
    source: fillHosts,
    conflict: retiredFillHosts,
    change: customization.preparePatchForRecording(patch(fillMember())),
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_sheet'),
  },
  // BOM-3a: the member replays verbatim; a retired parts list identifies it.
  declareStructure: {
    source: partsLists,
    conflict: retiredPartsLists,
    change: patch(structureFixture.structureMember()),
    code: 'RETIRED_TARGET',
    subject: structureFixture.LIST,
  },
  // BOM-5: a flow replays by its names; a destination that retired the
  // record type identifies it.
  declareItemFlow: {
    source: repairOrders,
    conflict: retiredRepairOrders,
    change: patch(itemFlowMember()),
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  declareJournalCostObject: {
    source: extended,
    conflict: retiredEquipment,
    change: {
      kind: 'declareJournalCostObject',
      entityId: equipment,
      scope: 'line',
      relationId: id('relation.custom_journal_equipment'),
      operationId: id('operation.bookkeeping_draft_post'),
    },
    code: 'RETIRED_TARGET',
    subject: equipment,
  },
  declareDocumentTax: {
    source: taxableFeeNotes,
    conflict: retiredFeeNotes,
    change: {
      kind: 'declareDocumentTax',
      schemaVersion: 'v6',
      entity: FEE_NOTE,
      taxPoint: true,
    },
    code: 'RETIRED_TARGET',
    subject: FEE_NOTE,
  },
  // TIME-CLOCK slice 1: the recorded block replays verbatim; a destination
  // that retired the record type identifies it.
  addTimeEntries: {
    source: repairOrders,
    conflict: retiredRepairOrders,
    prefix: [timeRules],
    change: timeBlock,
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  // The rules supersede only rules a member wrote; a destination carrying
  // rules of its own identifies this member's revision.
  setTimeClockRules: {
    source: base,
    conflict: foreignRules,
    change: timeRules,
    code: 'INCOMPATIBLE_TYPE',
    subject: timeRules!.revision,
  },
  // WORK-LOG slice 1: the recorded block replays verbatim; a destination that
  // retired the record type identifies it.
  addWorkLog: {
    source: repairOrders,
    conflict: retiredRepairOrders,
    change: workLogBlock,
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  addLinkedStep: {
    source: linkedSource,
    conflict: retiredDelivery,
    change: linkedChain.step,
    code: 'RETIRED_TARGET',
    subject: deliveryId,
  },
  declareDocumentMatch: {
    source: matchableCharges,
    conflict: retiredCharges,
    change: orderMatch,
    code: 'RETIRED_TARGET',
    subject: orderMatch.entity,
  },
  declareDocumentGeneration: {
    source: docgenBase,
    conflict: retiredInspection,
    change: customization.preparePatchForRecording(patch(raiseRepairOrder())),
    code: 'RETIRED_TARGET',
    subject: DOCGEN.inspection,
  },
  // LABOUR-COST-1: a destination that retired the marked permission names it.
  declarePermissionByName: (() => {
    const read = id('permission.custom_repair_order_read');
    const conflict = structuredClone(repairOrders);
    declaration(conflict, 'permissions', 'permissionId', read).lifecycle =
      'retired';
    return {
      source: repairOrders,
      conflict,
      change: {
        kind: 'declarePermissionByName',
        permission: read,
        mark: 'byName',
      },
      code: 'RETIRED_TARGET',
      subject: read,
    };
  })(),
  // LABOUR-COST-2: a retired record type identifies it.
  declareLabourCost: {
    source: clockedRepairOrders,
    conflict: retiredClockedRepairOrders,
    change: {
      kind: 'declareLabourCost',
      entity: id('entity.custom_repair_order'),
      worker: id('entity.party'),
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  // SERVICE-DUE-1: a retired record type identifies each.
  addMeterReading: {
    source: dueHosts,
    conflict: retiredDueJob,
    change: jobReading(),
    code: 'RETIRED_TARGET',
    subject: DUE.job,
  },
  declareDue: {
    source: dueReadings,
    conflict: retiredDuePlan,
    change: serviceDue(),
    code: 'RETIRED_TARGET',
    subject: DUE.plan,
  },
  // FREIGHT-COST-1: a retired supplier bill identifies it.
  declareStockCosts: {
    source: supplierBills,
    conflict: retiredSupplierBills,
    change: {
      kind: 'declareStockCosts',
      entity: id('entity.custom_other_bill'),
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_other_bill'),
  },
  // REPEAT-BILL-1: a retired record type with a price rule identifies it.
  declarePreparedBills: {
    source: billedAgreements,
    conflict: retiredRepeatBilled,
    change: {
      kind: 'declarePreparedBills',
      entity: id('entity.custom_agreements'),
      prepare: 'whenDue',
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_agreements'),
  },
  // LOOKUP-KEEP-1: a retired record type identifies it.
  declareStartingValue: {
    source: startTypes,
    conflict: retiredStart,
    change: hourlyRule,
    code: 'RETIRED_TARGET',
    subject: hourlyRule.entity,
  },
  // JOB-RIGHT-1: a retired record type identifies each.
  declareKeptWhile: {
    source: keptTypes,
    conflict: retiredKept,
    change: KEPT.while,
    code: 'RETIRED_TARGET',
    subject: KEPT.while.entity,
  },
  declareKeptLinks: {
    source: keptTypes,
    conflict: retiredEnding,
    change: KEPT.links,
    code: 'RETIRED_TARGET',
    subject: KEPT.links.entity,
  },
  // LINK-SET-LATER S3: a retired record type identifies it.
  declareLinkLater: {
    source: keptTypes,
    conflict: retiredKept,
    change: {
      kind: 'declareLinkLater',
      entity: KEPT.while.entity,
      links: [KEPT.while.link],
      change: 'yes',
    },
    code: 'RETIRED_TARGET',
    subject: KEPT.while.entity,
  },
  // READ-SCOPE-1: a retired record type identifies it.
  declareRoleReads: {
    source: keptTypes,
    conflict: retiredKept,
    change: {
      kind: 'declareRoleReads',
      roleKey: 'mechanic-driver',
      entity: KEPT.while.entity,
      hiddenFields: [id('field.custom_sections_amount')],
    },
    code: 'RETIRED_TARGET',
    subject: KEPT.while.entity,
  },
  // SEND-MAIL-1: a retired record type identifies it.
  declareDocumentEmail: {
    source: quotes,
    conflict: retiredQuotes,
    change: quoteEmail(),
    code: 'RETIRED_TARGET',
    subject: EMAIL.quote,
  },
  // SHOP-PLAN-1: a destination whose link to the machine was retired names it.
  addWorkPlan: (() => {
    const { chain, revision } = shopWithPlan(base, WORKSHOP);
    const source = applied(base, chain.slice(0, -1));
    const link = id('relation.custom_job_station');
    const conflict = structuredClone(source);
    declaration(conflict, 'relations', 'relationId', link).lifecycle =
      'retired';
    return {
      source,
      change: revision,
      conflict,
      subject: link,
      code: 'INCOMPATIBLE_TYPE',
    };
  })(),
  // HISTORY-1: a retired record type identifies it.
  declareChangeHistory: {
    source: repairOrders,
    conflict: retiredRepairOrders,
    change: {
      kind: 'declareChangeHistory',
      entity: id('entity.custom_repair_order'),
      show: true,
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  // IMPORT-FILE-1: a retired record type identifies it.
  declareFileImport: {
    source: repairOrders,
    conflict: retiredRepairOrders,
    change: {
      kind: 'declareFileImport',
      entity: id('entity.custom_repair_order'),
      take: true,
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  // SCAN-1: a retired record type identifies it.
  declareRecordCodes: {
    source: repairOrders,
    conflict: retiredRepairOrders,
    change: {
      kind: 'declareRecordCodes',
      entity: id('entity.custom_repair_order'),
      codes: 'addAndMake',
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  // PARTNER-CODES-1: a retired type of codes identifies it.
  declarePartnerCodes: {
    source: tagTypes,
    conflict: retiredTagTypes,
    change: { ...TAGS_ARE_CODES },
    code: 'RETIRED_TARGET',
    subject: TAGS_ARE_CODES.entity,
  },
  // OTHER-NAMES-1: a retired type identifies the names of its records.
  declareOtherNames: {
    source: harnessTypes,
    conflict: retiredHarnessTypes,
    change: named(HARNESS),
    code: 'RETIRED_TARGET',
    subject: HARNESS,
  },
  // BUY-FROM-LIST-1: a retired kind of order identifies it.
  declareBuyingOrders: {
    source: buyableOrders,
    conflict: retiredOrders,
    change: { ...BUYING },
    code: 'RETIRED_TARGET',
    subject: BUYING.entity,
  },
  // MADE-PLAN-1: likewise the one whose planned cost is kept.
  declareCostPlan: {
    source: plannable,
    conflict: retiredPlannable,
    change: { ...KEEPING },
    code: 'RETIRED_TARGET',
    subject: KEEPING.entity,
  },
  // MADE-PLAN-1: a retired kind of record identifies it.
  declareMadePlan: {
    source: plannable,
    conflict: retiredPlannable,
    change: { ...PLANNING_DAYS },
    code: 'RETIRED_TARGET',
    subject: PLANNING_DAYS.entity,
  },
  // NUMBER-OWN-1: a retired record type identifies it.
  declareNumbering: {
    source: repairOrders,
    conflict: retiredRepairOrders,
    change: {
      kind: 'declareNumbering',
      entity: id('entity.custom_repair_order'),
      label: 'Order number',
      prefix: 'R',
      start: '0101',
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  // CLOCK-FIX-1: a destination that retired the record type names it.
  declareClockStages: {
    source: clockedRepairOrders,
    conflict: retiredClockedRepairOrders,
    change: {
      kind: 'declareClockStages',
      entity: id('entity.custom_repair_order'),
      of: id('entity.custom_repair_order'),
      states: [id('state.custom_repair_order_open')],
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  declareDayClock: {
    source: withWorkDays,
    conflict: retiredWorkDays,
    change: {
      kind: 'declareDayClock',
      entity: id('entity.custom_work_day'),
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_work_day'),
  },
  declareTimeCorrections: {
    source: clockedRepairOrders,
    conflict: retiredClockedRepairOrders,
    change: {
      kind: 'declareTimeCorrections',
      entity: id('entity.custom_repair_order'),
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  // SALES-TAX-T7A: the journal itself is a shipped record type.
  declareJournalTax: {
    source: repairOrders,
    conflict: retiredJobJournal,
    change: {
      kind: 'declareJournalTax',
      entity: id('entity.bookkeeping_draft'),
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.bookkeeping_draft'),
  },
  // BUDGET-CHARTS-1: a retired record type identifies it.
  declareBudget: {
    source: budgetRows,
    conflict: retiredBudgetRows,
    change: isBudget,
    code: 'RETIRED_TARGET',
    subject: BUDGET,
  },
  // BOOKS-MONTH-1: a retired record type identifies it.
  declareMonthlyBooks: {
    source: base,
    conflict: retiredJournal,
    change: {
      kind: 'declareMonthlyBooks',
      part: 'repeatingJournal',
      entity: id('entity.bookkeeping_draft'),
      show: true,
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.bookkeeping_draft'),
  },
  // ACCRUE-1: a record type that is looked at identifies it.
  declareNoBillYet: {
    source: base,
    conflict: retiredJournal,
    change: {
      kind: 'declareNoBillYet',
      label: 'Monthly journals',
      entity: id('entity.bookkeeping_draft'),
      day: id('field.bookkeeping_draft_date'),
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.bookkeeping_draft'),
  },
  // SMALL-GAPS-271: the record type whose cost is told identifies it.
  declareOrderedCost: {
    source: assemblies,
    conflict: retiredAssemblies,
    change: countsForAssemblies,
    code: 'RETIRED_TARGET',
    subject: countsForAssemblies.entity,
  },
  // OUTSIDE-1: the record type that is shown outside identifies it.
  declareOutsideView: {
    source: repairOrders,
    conflict: retiredRepairOrders,
    change: {
      kind: 'declareOutsideView',
      entity: id('entity.custom_repair_order'),
      audience: 'everyone',
      fields: [id('field.custom_repair_order_name')],
      lines: [id('field.custom_repair_order_lines_qty')],
      stages: [id('state.custom_repair_order_done')],
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  // OUTSIDE-1: a view the destination does not have cannot stand on a page.
  declareOutsidePage: {
    source: shownOutside,
    conflict: repairOrders,
    change: {
      kind: 'declareOutsidePage',
      audience: 'everyone',
      title: 'What we repaired',
      parts: [`cards ${OUTSIDE_VIEW}`],
    },
    code: 'RETIRED_TARGET',
    subject: OUTSIDE_VIEW,
  },
  // OUTSIDE-1-C6: the record type a form makes identifies it.
  declareOutsideForm: {
    source: repairOrders,
    conflict: retiredRepairOrders,
    change: {
      kind: 'declareOutsideForm',
      entity: id('entity.custom_repair_order'),
      fields: [id('field.custom_repair_order_name')],
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  // OUTSIDE-1, E: the record type whose words are kept so long identifies it.
  declareErasing: {
    source: repairOrders,
    conflict: retiredRepairOrders,
    change: {
      kind: 'declareErasing',
      entity: id('entity.custom_repair_order'),
      title: 'Old repairs',
      parts: ['notes'],
      after: `stage ${id('state.custom_repair_order_done')}`,
      days: '180',
      stages: [id('state.custom_repair_order_done')],
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  // FIRST-PAGE-1: a list the destination took away cannot stand on a page.
  declareFirstPage: {
    source: repairOrders,
    conflict: withoutRepairList,
    change: {
      kind: 'declareFirstPage',
      roleKey: 'mechanic-driver',
      parts: [`list ${id('surface.custom_repair_order_list')}`],
    },
    code: 'RETIRED_TARGET',
    subject: id('surface.custom_repair_order_list'),
  },
  // SCREENS-UPGRADE-1: it names no part; a destination that already looks
  // like this is told so.
  declareCompanyLook: {
    conflict: { ...base, companyLook: { schemaVersion: 'v6', ...blueLook } },
    change: { kind: 'declareCompanyLook', ...blueLook },
    code: 'RETIRED_TARGET',
    subject: 'declareCompanyLook',
  },
  declareStepDeadline: {
    source: clockedRepairOrders,
    conflict: retiredClockedRepairOrders,
    change: {
      kind: 'declareStepDeadline',
      entity: id('entity.custom_repair_order'),
      state: id('state.custom_repair_order_open'),
      days: '2',
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  // MONEY-ASKS-1: a retired kind of held money identifies it.
  declareHeldMoney: {
    source: withHeldMoney,
    conflict: retiredHeldMoney,
    change: {
      kind: 'declareHeldMoney',
      entity: id(`entity.${HELD}`),
      partOfPrice: true,
    },
    code: 'RETIRED_TARGET',
    subject: id(`entity.${HELD}`),
  },
  // CUSTOMER-TERMS-1: the destination has its fields already.
  declareDueTerms: {
    source: postedFeeNotes,
    conflict: dueFeeNotes,
    change: patch({
      kind: 'declareDueTerms',
      entity: openItemFixture.NOTE,
      ...DUE_DAYS,
    }),
    code: 'FIELD_COLLISION',
    subject: id('field.custom_account_days_to_pay'),
  },
  // RECORD-FOLLOWS-1: the retired type of the first record identifies it.
  declareFollower: {
    source: followHosts,
    conflict: retiredFollowHosts,
    change: assemblyFollower(),
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_unit'),
  },
  // SHOP-RESULT-1A: the list that holds the shops identifies it.
  declareResultMark: {
    source: repairOrders,
    conflict: retiredRepairOrders,
    change: {
      kind: 'declareResultMark',
      entity: id('entity.custom_repair_order'),
      name: 'Shop',
      sources: [id('entity.bookkeeping_draft')],
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  // CLOCKS-1: a retired record type identifies it.
  declareClockStart: {
    source: applied(withWorkDays, [
      { kind: 'declareDayClock', entity: id('entity.custom_work_day') },
    ]) as Base,
    conflict: retiredWorkDays,
    change: {
      kind: 'declareClockStart',
      entity: id('entity.custom_work_day'),
      wordsField: id('field.custom_work_day_name'),
      jobAtEnd: 'ends',
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_work_day'),
  },
  // TIME-RULES-1: a retired record type identifies it.
  declareClockAsks: {
    source: applied(withWorkDays, [
      { kind: 'declareDayClock', entity: id('entity.custom_work_day') },
    ]) as Base,
    conflict: retiredWorkDays,
    change: {
      kind: 'declareClockAsks',
      entity: id('entity.custom_work_day'),
      breakAfter: '5.00',
      breakOff: '0.50',
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_work_day'),
  },
  // INTERCO-BILL-1: the invoice type that becomes a bill identifies it.
  declareOwnCompanyBills: {
    source: ownBillPapers,
    conflict: retiredOwnBillPapers,
    change: becomesBill(),
    code: 'RETIRED_TARGET',
    subject: becomesBill().invoice,
  },
  // GOING-OUT-1: a retired record type identifies it.
  declareFarDates: {
    source: repairOrders,
    conflict: retiredRepairOrders,
    change: {
      kind: 'declareFarDates',
      entity: id('entity.custom_repair_order'),
      days: '90',
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  declareCostLines: {
    source: clockedBase,
    conflict: retiredClockedBase,
    change: COST_LINES,
    code: 'RETIRED_TARGET',
    subject: COST_LINES.entity as string,
  },
  // EXPLAIN-1: the list a rule goes over identifies it; here its type retired.
  declareOddRule: {
    source: casks,
    conflict: retiredCasks,
    change: CASK_RULES.twice,
    code: 'RETIRED_TARGET',
    subject: CASKS,
  },
  // DEMAND-1: a retired record type of expected numbers identifies it.
  declareExpectedNeed: {
    source: kilnLists,
    conflict: retiredOutlook,
    change: { ...EXPECTED },
    code: 'RETIRED_TARGET',
    subject: EXPECTED.entity,
  },
  // COPY-RECORD-1: a retired record type identifies it.
  declareRecordCopy: {
    source: repairOrders,
    conflict: retiredRepairOrders,
    change: {
      kind: 'declareRecordCopy',
      entity: id('entity.custom_repair_order'),
      name: 'Again',
      along: repairOrderParts,
      starts: 'asTheyWere',
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  // TOTALS-RULE-1: the destination has no such record type.
  declareTakenLimit: takenLimitCase(),
  // NEW-BESIDE-1: a retired record type identifies it. Something links to it.
  declareNewBeside: {
    source: applied(repairOrders, [
      changeSet(record, {
        kind: 'addLink',
        entity: equipment,
        target: id('entity.custom_repair_order'),
        label: 'Repair',
      }),
    ]),
    conflict: retiredRepairOrders,
    change: {
      kind: 'declareNewBeside',
      entity: id('entity.custom_repair_order'),
      where: 'everywhere',
    },
    code: 'RETIRED_TARGET',
    subject: id('entity.custom_repair_order'),
  },
  // MENU-COUNT-1: a list the destination took away cannot be counted.
  declareMenuCount: {
    source: repairOrders,
    conflict: withoutRepairList,
    change: {
      kind: 'declareMenuCount',
      entry: id('surface.item_list'),
      counts: `card ${id('surface.custom_repair_order_list')}`,
    },
    code: 'RETIRED_TARGET',
    subject: id('surface.custom_repair_order_list'),
  },
  // BOOKS-PARTS-1: on a base whose page has the part already. Only a change
  // that was never drafted meets this: a stored one says what it writes.
  declareEnginePart: {
    conflict: applied(base, [BANK_PART]),
    change: BANK_PART,
    code: 'ID_COLLISION',
    subject: BANK_PART.page,
  },
  // CLOSE-LIST-1: the step that waits identifies it; here its type retired.
  declareReadyBefore: {
    source: guardSource,
    conflict: retiredAssembly,
    change: {
      kind: 'declareReadyBefore',
      step: id('operation.custom_assembly_action_start'),
      list: id('surface.custom_assembly_list'),
    },
    code: 'RETIRED_TARGET',
    subject: id('operation.custom_assembly_action_start'),
  },
  // BANK-MATCH-1: what the new base says already is refused, as in Customize.
  declareMatching: {
    conflict: { ...base, amountMatching: [{ account: null, after: 3 }] },
    change: { kind: 'declareMatching', days: '3' },
    code: 'RETIRED_TARGET',
    subject: 'declareMatching',
  },
  // BOOKS-START-1: on a base that has the very same set already.
  declareReadySet: {
    conflict: applied(base, [YARD_SET]),
    change: YARD_SET,
    code: 'ID_COLLISION',
    subject: id('ready_set.custom_open_the_berth_yard'),
  },
  // BANK-RULES-1: another rule of that name stands in the new base.
  declareRowRule: {
    conflict: applied(base, [ROW_RULE]) as Base,
    change: ROW_RULE,
    code: 'RETIRED_TARGET',
    subject: 'declareRowRule',
  },
  // ROUTES-3: a retired stop identifies both.
  declarePlacePlan: {
    source: goneTo,
    conflict: retiredGoneTo,
    change: placePlan(HAULAGE),
    code: 'RETIRED_TARGET',
    subject: names(HAULAGE).stopType,
  },
  declareLoadLimits: {
    source: plannedGoneTo,
    conflict: retiredPlannedGoneTo,
    change: whatFits(HAULAGE)[0]!,
    code: 'RETIRED_TARGET',
    subject: names(HAULAGE).stopType,
  },
  // RECORD-TREE-1: a retired link identifies it.
  declareRecordTree: {
    source: repairOrders,
    conflict: retiredPlaces,
    change: {
      kind: 'declareRecordTree',
      stands: 'yes',
      name: 'Where it is',
      links: [id('relation.location_parent')],
    },
    code: 'RETIRED_TARGET',
    subject: id('relation.location_parent'),
  },
  // ARRANGE-MENU-1: a list the destination took away leaves the menu, and the
  // upgrade goes on.
  declareMenu: {
    source: withLadders,
    conflict: repairOrders,
    goesOn: true,
    change: {
      kind: 'declareMenu',
      groups: [
        { name: 'Work', entries: [id('surface.custom_repair_order_list')] },
        { name: 'Things', entries: [id('surface.item_list'), LADDERS] },
      ],
    },
    code: '',
    subject: LADDERS,
  },
  // CHANGE-1: on a newer version it is no change of its own: the one it names is
  // left out there, or stands in the other form (`what-stands.ts`). Its tests on
  // a newer version are `live-change` and the 300 designs of `live-chance`.
  declareLiveChange: {
    conflict: base,
    change: {
      kind: 'declareLiveChange',
      of: '00000000-0000-4000-8000-000000000001',
      difference: [
        {
          at: ['entities', { one: `entityId ${id('entity.item')}` }, 'label'],
          was: '2743a0e9d27438078dcb1e3d820434eed2b1fcfbbf7f27a3e8129c88538c534b',
          now: 'Thing',
        },
      ],
    },
    code: 'WHOLE_PACKAGE_FAILURE',
    subject: id('entity.item'),
    noneOfItsOwn: true,
  },
} satisfies Record<customization.CustomizationPatchKind, ReplayCase>;

test('booking rules replay active and retired over label edits, a new field and a list arrangement', async () => {
  const live = applied(rulesBase, [block, eligibility]);
  const offers = ruleOffers(live);
  const retireBlock = customization.draftResourceBlock(offers, {
    kind: block.kind,
    resourceBlock: { action: 'retire', resourceEntity: equipment },
  });
  const retireEligibility = customization.draftResourceEligibility(offers, {
    kind: eligibility.kind,
    eligibility: { action: 'retire', holdOperationId: holdId },
  });
  const renamed = structuredClone(rulesBase);
  declaration(renamed, 'entities', 'entityId', equipment).label = 'Machine';
  declaration(renamed, 'fields', 'fieldId', zoneId).label = 'Service region';
  const status = declaration(renamed, 'fields', 'fieldId', statusId);
  ((status.fieldType as Base).options as Base[]).find(
    (o) => o.optionId === bookingRuleDrafts.RB02.resourceBlock.values[0],
  )!.label = 'Out of service';
  declaration(
    renamed,
    'permissions',
    'permissionId',
    block.choices!.anchors[0]!.resourceReadPermission,
  ).label = 'View machine';
  assert.deepEqual(
    customization.draftResourceBlock(
      ruleOffers(renamed),
      bookingRuleDrafts.RB02,
    ),
    block,
  );
  assert.deepEqual(
    customization.draftResourceEligibility(
      ruleOffers(renamed),
      bookingRuleDrafts.RE01,
    ),
    eligibility,
  );
  const edits = changeSet(field, {
    kind: 'arrangeLayout',
    surface: id('surface.custom_equipment_list'),
    relabel: [{ field: zoneId, label: 'Dispatch region' }],
  });
  for (const retired of [false, true]) {
    const chain = [
      block,
      eligibility,
      ...(retired ? [retireBlock, retireEligibility] : []),
      edits,
    ].map(patch);
    const result = await customization.compileInSandbox({
      acknowledgement,
      base: renamed,
      chain,
      tip: customization.serializeRelease(tip),
      upgradeBaseRoot: tip.compiled.releaseRoot,
      origins: chain.map((_, i) => ({
        patchId: String(i + 1),
        differentBase: true,
        ...(i === 0 && { parent: rulesBase }),
      })),
    });
    assert.ok(
      result.status === 'compiled',
      JSON.stringify(result.status === 'compiled' ? null : result),
    );
    const last = result.steps.at(-1)!;
    const definition = JSON.parse(
      Buffer.from(
        last.release.normalizedDefinitionBytesBase64,
        'base64',
      ).toString(),
    ) as Base;
    const ops = (definition.operations as Base[])
      .filter((op) => op.booking)
      .map((op) => op.booking as Base);
    // Hold, Confirm, Cancel and (BOOKING-SLOT-2) Change hours.
    assert.equal(ops.length, 4);
    assert.equal(
      ops.some((b) => b.resourceBlocks),
      !retired,
    );
    assert.equal(
      ops.some((b) => b.resourceEligibility),
      !retired,
    );
    if (!retired) assert.match(last.rendered.text, /no candidate is eligible/u);
  }
  for (const [declaration, retirement] of [
    [block, retireBlock],
    [eligibility, retireEligibility],
  ] as const) {
    const stale = { ...retirement, declarationRevision: id('revision.stale') };
    const duplicate = customization.applyCustomizationPatches(rulesBase, [
      declaration,
      declaration,
    ]);
    assert.ok(
      duplicate.status === 'refused' &&
        duplicate.code === 'CUSTOMIZE_BOOKING_RULE_CONFLICT',
    );
    assert.equal(
      customization.applyCustomizationPatches(rulesBase, [declaration, stale])
        .status,
      'refused',
    );
    assert.equal(
      customization.applyCustomizationPatches(rulesBase, [
        declaration,
        retirement,
        declaration,
      ]).status,
      'applied',
    );
    const missing = retiredRuleField(
      declaration,
      declaration.choices!.predicate!.fieldId,
    ).conflict;
    assert.equal(
      replayCustomizationPatches(missing, [declaration, retirement]).status,
      'applied',
    );
  }
  const rel = bookingRuleDrafts.RE02;
  assert.throws(() =>
    customization.draftResourceEligibility(ruleOffers(rulesBase), {
      ...rel,
      eligibility: {
        ...rel.eligibility,
        condition: { ...rel.eligibility.condition, required: true },
      },
    }),
  );
});
test('a reservable class pins endpoint authority and survives field, list and label edits, active and retired', async () => {
  const live = applied(extended, [booking]);
  const retire = customization.draftBookingClass(bookingOffers(live), {
    kind: booking.kind,
    bookingClass: { action: 'retire', classEntity: equipment },
  });
  const renamed = structuredClone(extended);
  declaration(renamed, 'entities', 'entityId', equipment).label =
    'Equipment category';
  declaration(
    renamed,
    'permissions',
    'permissionId',
    booking.choices!.member.readPermission,
  ).label = 'View a unit';
  assert.deepEqual(
    customization.draftBookingClass(bookingOffers(renamed), bookingDraft),
    booking,
  );
  const operations = (
    live.operations as {
      operationId: string;
      permission: { targetId: string };
      booking?: {
        operation: string;
        memberEntity?: string;
        ownerEntity: string;
      };
    }[]
  ).filter((o) => o.booking);
  assert.equal(operations.length, 9);
  for (const op of operations) {
    const membership = ['addMember', 'removeMember'].includes(
      op.booking!.operation,
    );
    assert.equal(
      op.booking!.ownerEntity,
      membership ? equipment : booking.choices!.owner.entityId,
    );
    assert.equal(
      op.permission.targetId,
      (membership ? booking.choices!.resource : booking.choices!.owner)
        .writePermission,
    );
    assert.ok(
      Object.values(booking.choices!.operationIds).includes(op.operationId),
    );
  }
  const edits = changeSet(field, {
    kind: 'arrangeLayout',
    surface: id('surface.custom_equipment_list'),
    relabel: [
      { field: id('field.custom_equipment_name'), label: 'Class name' },
    ],
  });
  for (const revisions of [[booking], [booking, retire]]) {
    const chain = [...revisions, edits].map(patch);
    const result = await customization.compileInSandbox({
      acknowledgement,
      base: renamed,
      chain,
      tip: customization.serializeRelease(tip),
      upgradeBaseRoot: tip.compiled.releaseRoot,
      origins: chain.map((_, i) => ({
        patchId: String(i + 1),
        differentBase: true,
        ...(i === 0 && { parent: extended }),
      })),
    });
    assert.ok(
      result.status === 'compiled',
      JSON.stringify(result.status === 'compiled' ? null : result),
    );
    const last = result.steps.at(-1)!;
    const compiled = JSON.parse(
      Buffer.from(
        last.release.normalizedDefinitionBytesBase64,
        'base64',
      ).toString(),
    );
    assert.equal(
      compiled.operations.filter((op: Base) => op.booking).length,
      revisions.length === 1 ? 9 : 0,
    );
    if (revisions.length === 1)
      assert.match(last.rendered.text, /Equipment category.*Item.*Party/iu);
  }
  const changed = structuredClone(extended);
  declaration(
    changed,
    'permissions',
    'permissionId',
    booking.choices!.resource.writePermission,
  ).action = 'read';
  assert.equal(
    replayCustomizationPatches(changed, [booking]).status,
    'replayConflict',
  );
  assert.equal(
    replayCustomizationPatches(changed, [booking, retire]).status,
    'applied',
  );
  assert.equal(
    customization.applyCustomizationPatches(extended, [
      { ...booking, choices: { ...booking.choices!, holdSeconds: 1 } },
    ]).status,
    'refused',
  );
  assert.equal(
    customization.applyCustomizationPatches(extended, [
      booking,
      { ...retire, declarationRevision: id('revision.stale') },
    ]).status,
    'refused',
  );
});

test('active and retired reports allow further fields and list layout edits on their source', async () => {
  const retire = customization.draftReport(
    equipmentReports(applied(extended, [equipmentReport])),
    equipmentReport.label,
    undefined,
    equipmentReport.reportId,
    'retired',
  );
  for (const reports of [[equipmentReport], [equipmentReport, retire]]) {
    const result = await customization.compileInSandbox({
      acknowledgement,
      base: extended,
      chain: [
        ...reports,
        field,
        {
          kind: 'arrangeLayout',
          surface: id('surface.custom_equipment_list'),
          relabel: [{ field: reportOperand, label: 'Condition' }],
        },
      ].map(patch),
      tip: customization.serializeRelease(tip),
    });
    assert.ok(
      result.status === 'compiled',
      JSON.stringify(result.status === 'compiled' ? null : result),
    );
  }
});

test('an active or retired template never blocks editing its record type', async () => {
  const retire = {
    kind: 'retireDocumentTemplate',
    schemaVersion: 'northstar.document-template-retire/v1',
    templateId: template.templateId,
    previousRevisionId: template.revisionId,
  };
  const arrange = {
    kind: 'arrangeLayout',
    surface: id('surface.custom_equipment_list'),
    relabel: [{ field: id('field.custom_equipment_name'), label: 'Tool' }],
  };
  for (const state of [[template], [template, retire]])
    for (const edit of [field, arrange]) {
      const result = await customization.compileInSandbox({
        acknowledgement,
        base: extended,
        chain: [...state, edit].map(patch),
        tip: customization.serializeRelease(tip),
      });
      assert.equal(
        result.status,
        'compiled',
        `${state.length === 1 ? 'active' : 'retired'} template, ${edit.kind}: ${JSON.stringify(result)}`.slice(
          0,
          2000,
        ),
      );
    }
});
test('record template bindings reproduce their authoring root and survive independent edits in both states', async () => {
  const active = cases.addRecordTemplateBindingRevision.change;
  const retired = customization.draftTemplateBinding(
    [{ ...collection, previous: active }],
    {
      formId: collection.frame.formId,
      contextId: null,
      required: true,
      lifecycle: 'retired',
      fields: active.body.columns.map(({ fieldId, copyEligible }) => ({
        fieldId,
        copyEligible,
      })),
    },
  );
  const arrange = {
    kind: 'arrangeLayout',
    surface: id('surface.custom_equipment_list'),
    relabel: [{ field: id('field.custom_equipment_name'), label: 'Tool' }],
  };
  const rebased = structuredClone(collectionBase);
  declaration(rebased, 'fields', 'fieldId', copies).label = 'Number of copies';
  for (const state of [[active], [active, retired]]) {
    const chain = [...state, field, arrange].map(patch);
    const build = (base: Base, upgrade: boolean) =>
      customization.compileInSandbox({
        acknowledgement,
        base,
        chain,
        tip: customization.serializeRelease(tip),
        ...(upgrade && {
          upgradeBaseRoot: tip.compiled.releaseRoot,
          origins: chain.map((_, i) => ({
            patchId: String(i + 1),
            differentBase: base !== collectionBase,
            ...(i === 0 && { parent: collectionBase }),
          })),
        }),
      });
    const authored = await build(collectionBase, false),
      reproduced = await customization.compileInSandbox({
        acknowledgement,
        base: structuredClone(collectionBase),
        chain: chain.map((m) => patch(JSON.parse(JSON.stringify(m)))),
        tip: customization.serializeRelease(tip),
      });
    assert.ok(
      authored.status === 'compiled' && reproduced.status === 'compiled',
      JSON.stringify([
        authored.status === 'compiled' ? null : authored,
        reproduced.status === 'compiled' ? null : reproduced,
      ]).slice(0, 2500),
    );
    if (state.length === 1) {
      const proposal = await customization.draftPatchFromRequest(
        {
          modelId: 'template-builder-parity',
          next: async ({ tools }) =>
            choosesKinds({ tools })
              ? kindChoice([{ kind: active.kind }])
              : {
                  text: '',
                  toolCalls: [
                    {
                      id: 'binding',
                      name: tools[0]!.name,
                      input: {
                        kind: active.kind,
                        templateBinding: {
                          formId: active.body.formId,
                          contextId: null,
                          required: true,
                          lifecycle: 'active',
                          fields: active.body.columns.map(
                            ({ fieldId, copyEligible }) => ({
                              fieldId,
                              copyEligible,
                            }),
                          ),
                        },
                      },
                    },
                  ],
                },
        },
        'Use reviewed templates for the steps in this collection.',
        customization.customizationTargets(
          normalizeApplicationPackage(collectionBase),
        ),
      );
      assert.ok(proposal.status === 'parsed');
      const english = await customization.compileInSandbox({
        acknowledgement,
        base: collectionBase,
        chain: [proposal.patch],
        tip: customization.serializeRelease(tip),
      });
      assert.ok(english.status === 'compiled');
      assert.equal(
        english.steps[0]!.rendered.text,
        authored.steps[0]!.rendered.text,
      );
    }
    assert.equal(
      authored.steps.at(-1)!.release.releaseRoot,
      reproduced.steps.at(-1)!.release.releaseRoot,
    );
    const moved = await build(rebased, true);
    assert.ok(
      moved.status === 'compiled',
      JSON.stringify(moved.status === 'compiled' ? null : moved),
    );
  }
});
test('rule 10: a new choice on a bound choice column compiles with the binding active and retired', async () => {
  const resultsBase = applied(extended, [
    {
      kind: 'addLineTable',
      entity: equipment,
      label: 'Results',
      fields: [
        { label: 'Caption', type: 'text' },
        { label: 'Result', type: 'choice', options: ['Pass', 'Fail', 'N/A'] },
      ],
    },
  ]);
  const offer = customization
    .customizationTargets(normalizeApplicationPackage(resultsBase))
    .templateBindings!.find((o) => o.frame.entityId === equipment)!;
  const result = offer.columns.find((c) => c.label === 'Result')!.fieldId;
  const choices = (lifecycle: 'active' | 'retired') => ({
    formId: offer.frame.formId,
    lifecycle,
    required: true,
    contextId: null,
    fields: offer.columns.map((c) => ({
      fieldId: c.fieldId,
      copyEligible: true,
    })),
  });
  const active = customization.draftTemplateBinding([offer], choices('active'));
  const retired = customization.draftTemplateBinding(
    [{ ...offer, previous: active }],
    choices('retired'),
  );
  const addChoice = {
    kind: 'addChoice',
    enumField: result,
    option: 'Deferred',
  };
  for (const state of [[active], [active, retired]]) {
    const compiled = await customization.compileInSandbox({
      acknowledgement,
      base: resultsBase,
      chain: [...state, addChoice].map(patch),
      tip: customization.serializeRelease(tip),
    });
    assert.ok(
      compiled.status === 'compiled',
      `${state.length === 1 ? 'active' : 'retired'}: ${JSON.stringify(compiled.status === 'compiled' ? null : compiled).slice(0, 1500)}`,
    );
  }
  // The binding still matches its offer after the choice: nothing to re-review.
  const after = customization
    .customizationTargets(
      normalizeApplicationPackage(applied(resultsBase, [active, addChoice])),
    )
    .templateBindings!.find((o) => o.frame.entityId === equipment)!;
  assert.deepEqual(
    after.columns.map((c) => c.contract),
    offer.columns.map((c) => c.contract),
  );
});
test('a record template binding compiles beside a validation rule in either order, and after it retires', async () => {
  const isolateTemplateReader = (source: Base) =>
    withoutCommerceReaders(withoutDocumentPosting(source));
  const templateTip = parseCompiledApplication(
    rentalApplication(isolateTemplateReader(base), []),
  ).application;
  const templateBase = isolateTemplateReader(collectionBase);
  const active = cases.addRecordTemplateBindingRevision.change;
  const retired = customization.draftTemplateBinding(
    [{ ...collection, previous: active }],
    {
      formId: collection.frame.formId,
      contextId: null,
      required: true,
      lifecycle: 'retired',
      fields: active.body.columns.map(({ fieldId, copyEligible }) => ({
        fieldId,
        copyEligible,
      })),
    },
  );
  // The template operation reader (7) claims the validation readers below it.
  for (const [label, chain] of [
    ['[rule, binding]', [rule, active]],
    ['[binding, rule]', [active, rule]],
    ['[binding, retired binding, rule]', [active, retired, rule]],
  ] as const) {
    const result = await customization.compileInSandbox({
      acknowledgement,
      base: templateBase,
      chain: chain.map(patch),
      tip: customization.serializeRelease(templateTip),
    });
    assert.ok(
      result.status === 'compiled',
      `${label}: ${JSON.stringify(result.status === 'compiled' ? null : result).slice(0, 1500)}`,
    );
    const manifest = result.steps.at(-1)!.release.releaseManifest as {
      projections: {
        familyId: string;
        requiredRuntimeCapability: { minimumVersion: number };
      }[];
    };
    const operation = manifest.projections.find((p) =>
      p.familyId.endsWith('operation-catalog'),
    )!;
    // The highest operation reader present wins: the composed base carries
    // Books' document-posting block (DOCUMENT-POSTING), above templates, and
    // (X30, X17) the purchase order's declared amendment writer above both.
    assert.ok(
      DOCUMENT_POSTING_OPERATION_READER < STAGED_CHANGE_WRITER_OPERATION_READER,
    );
    assert.equal(
      operation.requiredRuntimeCapability.minimumVersion,
      STAGED_CHANGE_WRITER_OPERATION_READER,
      label,
    );
  }
});
test('the Customize tool admits the parsed vocabulary and declares template selections from their schema', () => {
  const schema = customization.draftingToolInputSchema() as {
    properties: {
      kind: { enum: string[] };
      patches: { items: { properties: { kind: { enum: string[] } } } };
      templateBinding: unknown;
    };
  };
  assert.deepEqual(
    schema.properties.kind.enum.filter((k) => k !== 'unsupported').sort(),
    customization.CUSTOMIZATION_PATCH_KINDS.filter(
      (k) => !(k in DRAFTER_EXCEPTIONS),
    ).sort(),
  );
  assert.deepEqual(
    [...schema.properties.patches.items.properties.kind.enum].sort(),
    customization.CUSTOMIZATION_CHANGE_MEMBER_KINDS.filter(
      (k) => !(k in DRAFTER_EXCEPTIONS),
    ).sort(),
  );
  assert.deepEqual(
    (schema.properties.templateBinding as { properties: unknown }).properties,
    TemplateBindingChoicesSchema.toJSONSchema().properties,
  );
});
test('upgrade replay admission and its named cases cover the independently parsed vocabulary', () => {
  const admitted = [...customization.UPGRADE_PATCH_KINDS].sort();
  assert.deepEqual(
    admitted,
    [...customization.CUSTOMIZATION_PATCH_KINDS].sort(),
  );
  const [single, changeSet] = customization.CustomizationPatchSchema.options;
  assert.deepEqual(
    [
      ...single.options.map(customization.customizationMemberKind),
      changeSet.shape.kind.value,
    ].sort(),
    admitted,
  );
  assert.deepEqual(Object.keys(cases).sort(), admitted);
  assert.deepEqual(
    customization.unadmittedMembers({
      kind: 'changeSet',
      patches: [{ kind: 'addField' }, { kind: 'futureKind' }],
    }),
    [{ kind: 'futureKind', memberIndex: 1 }],
  );
});
test('upgrade diagnostic codes and meanings match v1', () => {
  assert.deepEqual(customization.UPGRADE_CODES_V1, {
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
    CHANGED_ACTION_SIGNATURE:
      'A bound workflow action has a different contract.',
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
});
const replays = Object.entries<ReplayCase>(cases);
const originsOf = (
  chain: readonly unknown[],
  source: NonNullable<ReplayCase['source']>,
) =>
  chain.map((_, index) => ({
    patchId: String(index + 1),
    differentBase: true,
    ...(index === 0 && { parent: source }),
  }));
const chainOf = (example: ReplayCase) =>
  [...(example.prefix ?? []), example.change].map(patch);
const compiles = new Map<
  string,
  ReturnType<typeof customization.compileInSandbox>
>();
/** A replay on its compatible base. Each compiles in a process of its own, so
 * the next two are started while this one is waited for: one after another they
 * took 13 of the job's 25 minutes and left three of its four processors idle. */
function compatibleReplay(at: number) {
  for (const [kind, example] of replays.slice(at, at + 3)) {
    if (compiles.has(kind)) continue;
    const source = example.source ?? base;
    const chain = chainOf(example);
    const compatible = structuredClone(source);
    declaration(compatible, 'fields', 'fieldId', itemSku).label =
      'Stock identifier';
    if (kind === 'addReportRevision' || kind === 'addMeasureRevision')
      declaration(compatible, 'fields', 'fieldId', reportOperand).label =
        'Equipment condition';
    const started = customization.compileInSandbox({
      acknowledgement,
      base: compatible,
      chain,
      origins: originsOf(chain, source),
      tip: customization.serializeRelease(tip),
      upgradeBaseRoot: tip.compiled.releaseRoot,
    });
    // Its own test awaits it and says what went wrong.
    started.catch(() => undefined);
    compiles.set(kind, started);
  }
  return compiles.get(replays[at]![0])!;
}
for (const [at, [kind, example]] of replays.entries()) {
  test(`upgrade replay of ${kind} accepts a compatible base and identifies a conflicting base`, async () => {
    const compiling = compatibleReplay(at);
    const chain = chainOf(example);
    const origins = originsOf(chain, example.source ?? base);
    if (example.goesOn) {
      const made = await Promise.all([
        compiling,
        customization.compileInSandbox({
          acknowledgement,
          base: example.conflict,
          chain,
          origins,
          tip: customization.serializeRelease(tip),
          upgradeBaseRoot: tip.compiled.releaseRoot,
        }),
      ]);
      for (const one of made)
        assert.equal(one.status, 'compiled', JSON.stringify(one).slice(0, 900));
      return;
    }
    const conflict = customization.compileCustomizationCandidate({
      acknowledgement,
      base: example.conflict,
      chain,
      parent: tip,
      origins,
      upgradeReplay: true,
    });
    if (example.noneOfItsOwn) {
      // Nothing is made of it there, so nothing of ours stands in its way.
      assert.notEqual(conflict.status, 'replayConflict');
      assert.equal((await compiling).status, 'compiled');
      return;
    }
    assert.equal(conflict.status, 'replayConflict');
    assert.ok(
      conflict.findings.some(
        (f) =>
          (kind === 'changeSet' || f.patchKind === kind) &&
          f.subject === example.subject &&
          f.code === example.code &&
          f.patchId === origins.at(-1)!.patchId,
      ),
      JSON.stringify(conflict),
    );
    const result = await compiling;
    assert.ok(
      result.status === 'compiled',
      JSON.stringify(result.status === 'compiled' ? null : result),
    );
  });
}

// BOM-1 review 7: a destination that retired the record type the fill's
// link names (the Pattern) identifies it as a retired target too.
test('upgrade replay of a line fill identifies a destination that retired its source type', () => {
  const retiredSource = structuredClone(fillHosts);
  declaration(
    retiredSource,
    'entities',
    'entityId',
    id('entity.custom_pattern'),
  ).lifecycle = 'retired';
  const conflict = inspectReplay(
    retiredSource,
    [customization.preparePatchForRecording(patch(fillMember()))],
    fillHosts,
  );
  assert.equal(conflict.status, 'replayConflict');
  assert.ok(
    conflict.findings.some(
      (f) =>
        f.patchKind === 'declareLineFill' &&
        f.code === 'RETIRED_TARGET' &&
        f.subject === id('entity.custom_pattern'),
    ),
    JSON.stringify(conflict),
  );
});

// OUTSIDE-1: the lines a view shows are carried, and a field of them that the
// destination took away is named, though the record type itself is there.
test('upgrade replay of a view shown outside carries its lines and finds a line field that went', () => {
  const QTY = id('field.custom_repair_order_lines_qty');
  const { change } = cases.declareOutsideView;
  const recorded = customization.preparePatchForRecording(patch(change));
  const gone = structuredClone(repairOrders);
  declaration(gone, 'fields', 'fieldId', QTY).lifecycle = 'retired';
  const conflict = inspectReplay(gone, [recorded], repairOrders);
  assert.equal(conflict.status, 'replayConflict');
  assert.ok(
    conflict.findings.some(
      (f) =>
        f.patchKind === 'declareOutsideView' &&
        f.code === 'RETIRED_TARGET' &&
        f.subject === QTY,
    ),
    JSON.stringify(conflict),
  );
  const [view] = (applied(repairOrders, [recorded]) as Base).outsideViews as {
    parts: unknown[];
  }[];
  assert.deepEqual(view!.parts.at(-1), {
    kind: 'lines',
    relationId: id('relation.custom_repair_order_lines_parent'),
    parts: [{ kind: 'field', fieldId: QTY }],
  });
});

// A field of a linked record is one word in the change, and both of its IDs
// are found: the link, and the field at its end.
test('upgrade replay of a view shown outside finds a link or a linked field that went', () => {
  const [LINK, NAME] = [
    id('relation.custom_repair_order_lines_item'),
    id('field.item_name'),
  ];
  const { change } = cases.declareOutsideView;
  const recorded = customization.preparePatchForRecording(
    patch({ ...change, lines: [`${LINK}>${NAME}`] }),
  );
  const same = inspectReplay(repairOrders, [recorded], repairOrders);
  assert.notEqual(same.status, 'replayConflict', JSON.stringify(same));
  for (const [section, key, subject] of [
    ['relations', 'relationId', LINK],
    ['fields', 'fieldId', NAME],
  ] as const) {
    const gone = structuredClone(repairOrders);
    declaration(gone, section, key, subject).lifecycle = 'retired';
    const conflict = inspectReplay(gone, [recorded], repairOrders);
    assert.equal(conflict.status, 'replayConflict');
    assert.ok(
      conflict.findings.some(
        (f) => f.code === 'RETIRED_TARGET' && f.subject === subject,
      ),
      JSON.stringify(conflict),
    );
  }
});

// BILLING-BINDINGS-1B2 fix round 1 (review nit, design §5.1): a possession
// binding replays over its tracked slot. The slot member has no retire
// action, so a retired slot is an absent one: the destination lacks the
// slot's bookings read, named RETIRED_TARGET. A slot the destination holds
// as scheduled is a changed contract (INCOMPATIBLE_TYPE on the billed type).
test('upgrade replay of a possession binding identifies a destination without its tracked slot', async () => {
  const possession = { maxBackdateDays: 2 };
  const slotted = billingDraftsAuthored({ unbound: true, possession })
    .authored as Base;
  const withoutSlot = billingDraftsAuthored({ unbound: true }).authored as Base;
  assert.ok(
    !(withoutSlot.operations as Base[]).some(
      (op) => (op.booking as Base | undefined)?.slotId === POSSESSION_SLOT,
    ),
  );
  const change = customization.preparePatchForRecording(
    patch(bindRatePlanMember({ possession })),
  );
  const conflict = inspectReplay(withoutSlot, [change], slotted);
  assert.equal(conflict.status, 'replayConflict');
  assert.ok(
    conflict.findings.some(
      (f) =>
        f.patchKind === 'bindRatePlan' &&
        f.code === 'RETIRED_TARGET' &&
        f.subject === id('query.custom_agreement_bookings'),
    ),
    JSON.stringify(conflict),
  );
  const scheduled = inspectReplay(
    billingDraftsAuthored({
      unbound: true,
      possession: { fulfilment: 'scheduled' },
    }).authored as Base,
    [change],
    slotted,
  );
  assert.ok(
    scheduled.status === 'replayConflict' &&
      scheduled.findings.some(
        (f) =>
          f.patchKind === 'bindRatePlan' &&
          f.code === 'INCOMPATIBLE_TYPE' &&
          f.subject === id('entity.custom_agreement'),
      ),
    JSON.stringify(scheduled),
  );
  const chain = [change].map(patch);
  const result = await customization.compileInSandbox({
    acknowledgement,
    base: slotted,
    chain,
    origins: [{ patchId: '1', differentBase: true, parent: slotted }],
    tip: customization.serializeRelease(tip),
    upgradeBaseRoot: tip.compiled.releaseRoot,
  });
  assert.ok(
    result.status === 'compiled',
    JSON.stringify(result.status === 'compiled' ? null : result),
  );
});

function inspectReplay(target: Base, changes: unknown[], source = base) {
  const chain = changes.map(patch);
  return customization.compileCustomizationCandidate({
    acknowledgement,
    base: target,
    chain,
    parent: tip,
    upgradeReplay: true,
    origins: chain.map((_, i) => ({
      patchId: String(i + 1),
      differentBase: true,
      ...(i === 0 && { parent: source }),
    })),
  });
}
const salesPage = targets.layouts!.find(
  (l) =>
    l.body.surfaceId === id('surface.sales_order_detail') &&
    l.body.mode === 'detail',
)!;
const city = id('field.sales_order_ship_to_city');
const cityEdit = customization.layoutCommand(salesPage, {
  action: 'move',
  member: city,
  destination: salesPage.body.sections[0]!.id,
});
function salesDefinition(change: 'moved' | 'retired' | 'retyped') {
  const target = structuredClone(base);
  const surfaces = target.surfaces as {
    surfaceId: string;
    composition: {
      fields: { field: string; columnId: string }[];
      presentation: { blocks: { columns: string[] }[] };
    };
  }[];
  const composition = surfaces.find(
    (s) => s.surfaceId === salesPage.body.surfaceId,
  )!.composition;
  if (change === 'retyped') {
    const fields = target.fields as {
      fieldId: string;
      fieldType: { maxLength?: number };
    }[];
    fields.find((f) => f.fieldId === city)!.fieldType.maxLength = 42;
  } else {
    const group = composition.presentation.blocks[0]!;
    group.columns = group.columns.filter(
      (c) => c !== id('column.ship_to_city'),
    );
    if (change === 'retired')
      composition.fields = composition.fields.filter((c) => c.field !== city);
  }
  return target;
}
for (const [variant, code] of [
  ['moved', 'MOVED_MEMBER'],
  ['retired', 'RETIRED_TARGET'],
  ['retyped', 'INCOMPATIBLE_TYPE'],
] as const) {
  test(`structural layout replay identifies a ${variant} binding on the destination`, () => {
    const result = inspectReplay(salesDefinition(variant), [cityEdit]);
    assert.equal(result.status, 'replayConflict');
    assert.deepEqual(
      result.findings.map((f) => [f.subject, f.code, f.editIndex]),
      [[city, code, 0]],
    );
    assert.notDeepEqual(
      result.findings[0]!.expected,
      result.findings[0]!.observed,
    );
  });
}
test('one replay reports independent changes and points blocked changes at their originating edits', () => {
  const collision = {
    ...field,
    entity: id('entity.item'),
    field: { label: 'Shelf code', type: 'text' },
  };
  const target = applied(salesDefinition('moved'), [collision]);
  const sourceAfter = applied(base, [cityEdit]);
  const layout = customization
    .customizationTargets(normalizeApplicationPackage(sourceAfter))
    .layouts!.find(
      (l) =>
        l.body.surfaceId === salesPage.body.surfaceId &&
        l.body.mode === 'detail',
    )!;
  const successor = customization.layoutCommand(layout, {
    action: 'rename',
    member: city,
    label: 'Destination city',
  });
  const result = inspectReplay(target, [cityEdit, collision, successor]);
  assert.equal(result.status, 'replayConflict');
  assert.deepEqual(
    result.findings.map((f) => [f.patchId, f.code]),
    [
      ['1', 'MOVED_MEMBER'],
      ['2', 'FIELD_COLLISION'],
    ],
  );
  assert.deepEqual(
    result.blocked.map((b) => [b.patchId, b.blockedBy.patchId]),
    [['3', '1']],
  );
});
test('a changeSet member depending on a failed creation is blocked while unrelated members are checked', () => {
  const collision = {
    ...field,
    entity: id('entity.item'),
    field: { label: 'Shelf code', type: 'text' },
  };
  const target = applied(base, [collision]);
  // A base module has taken the tenant type's proposed name.
  (target.modules as { label: string }[])[0]!.label = 'Equipment';
  const result = inspectReplay(target, [
    { kind: 'changeSet', patches: [record, field, collision] },
  ]);
  assert.equal(result.status, 'replayConflict');
  assert.deepEqual(
    result.findings.map((f) => f.memberIndex),
    [0, 2],
  );
  assert.deepEqual(
    result.blocked.map((b) => [b.memberIndex, b.blockedBy.memberIndex]),
    [[1, 0]],
  );
});
test('a failed validation witness identifies the tenant rule and the conflicting base constraint', () => {
  const stricter = structuredClone(rule);
  stricter.rule.ruleId = id('rule.custom_platform_price_floor');
  stricter.rule.predicate.right.scalar.value = '20';
  const target = applied(base, [stricter]);
  const result = inspectReplay(target, [rule]);
  assert.equal(result.status, 'replayConflict');
  const finding = result.findings[0]!;
  assert.equal(finding.code, 'UNSATISFIABLE_RULE');
  assert.equal(finding.subject, rule.rule.ruleId);
  assert.deepEqual(
    (finding.observed as { constraints: string[] }).constraints,
    [stricter.rule.ruleId],
  );
});

test('an unrelated layout edit is still checked when its sibling refers to a failed field creation', () => {
  const added = {
    ...field,
    entity: id('entity.sales_order'),
    field: { type: 'text', label: 'Loading bay' },
  };
  const source = applied(base, [added]);
  const target = applied(salesDefinition('moved'), [added]);
  const page = customization
    .customizationTargets(normalizeApplicationPackage(source))
    .layouts!.find(
      (l) =>
        l.body.surfaceId === salesPage.body.surfaceId &&
        l.body.mode === 'detail',
    )!;
  const edits = [id('field.custom_sales_order_loading_bay'), city].map(
    (member) => {
      const parent = page.body.sections.find((s) =>
        s.fields.some((f) => f.id === member),
      )!;
      return {
        kind: 'rename' as const,
        schemaVersion: 'v6' as const,
        id: member,
        parent: parent.id,
        label: { schemaVersion: 'v6' as const, text: 'Destination' },
      };
    },
  );
  const result = inspectReplay(target, [
    added,
    customization.draftLayoutRevision(page, edits),
  ]);
  assert.equal(result.status, 'replayConflict');
  assert.deepEqual(
    result.findings.map((f) => [f.patchId, f.editIndex, f.code]),
    [
      ['1', 0, 'FIELD_COLLISION'],
      ['2', 1, 'MOVED_MEMBER'],
    ],
  );
  assert.deepEqual(
    result.blocked.map((b) => [b.patchId, b.editIndex, b.blockedBy.patchId]),
    [['2', 0, '1']],
  );
});

function replayApplied(target: Base, change: unknown) {
  const result = replayCustomizationPatches(
    target,
    [patch(change)],
    [{ parent: base, differentBase: true, patchId: 'saved' }],
  );
  assert.ok(
    result.status === 'applied',
    JSON.stringify(result.status === 'applied' ? null : result),
  );
  return result.authored;
}
function replayedLayout(target: Base, revision: customization.LayoutRevision) {
  const result = replayApplied(target, revision);
  const surface = declaration(
    result,
    'surfaces',
    'surfaceId',
    revision.surface,
  );
  return (surface.layouts as SurfaceLayout[]).find(
    (l) => l.body.mode === revision.mode,
  )!;
}
function salesColumns(target: Base) {
  const page = declaration(
    target,
    'surfaces',
    'surfaceId',
    salesPage.body.surfaceId,
  );
  return (page.composition as { fields: { field: string; orderKey: number }[] })
    .fields;
}
function rename(target: customization.LayoutTarget, member: string) {
  return customization.layoutCommand(target, {
    action: 'rename',
    member,
    label: 'Office label',
  });
}
test('an appended choice preserves a list column and a form override', () => {
  const target = structuredClone(base);
  appendOption(target, id('option.sales_order_payment_terms_net_90'), 'Net 90');
  const edited = replayApplied(target, {
    kind: 'arrangeLayout',
    surface: id('surface.sales_order_list'),
    order: [terms],
    relabel: [{ field: terms, label: 'Due terms' }],
  });
  const list = declaration(
    edited,
    'surfaces',
    'surfaceId',
    id('surface.sales_order_list'),
  ).list as { columns: Base[] };
  assert.equal(list.columns.find((c) => c.field === terms)?.label, 'Due terms');
  const layout = replayedLayout(target, rename(form, terms));
  assert.equal(
    layout.body.sections.flatMap((s) => s.fields).find((f) => f.id === terms)!
      .label.text,
    'Office label',
  );
});
test('a document header label preserves the tenant override on a different base', () => {
  const target = structuredClone(base);
  const customer = id('field.sales_order_customer_party_id');
  for (const surface of target.surfaces as Base[]) {
    const editor = surface.documentEditor as
      { headerFormSurfaceId: string; headerFields: Base[] } | undefined;
    if (editor?.headerFormSurfaceId === form.body.surfaceId)
      editor.headerFields.find((f) => f.fieldId === customer)!.label = 'Client';
  }
  const layout = replayedLayout(target, rename(form, customer));
  assert.equal(
    layout.body.sections.flatMap((s) => s.fields).find((f) => f.id === customer)
      ?.label.text,
    'Office label',
  );
});
function shiftedDetailsFold() {
  const target = applied(base, [
    {
      ...field,
      entity: id('entity.sales_order'),
      field: { label: 'Dock code', type: 'text' },
    },
  ]);
  const added = id('field.custom_sales_order_dock_code');
  salesColumns(target).find((c) => c.field === added)!.orderKey = 1;
  return { target, added };
}

test('an early optional detail field changes the eighth field tier and goes last when it has no predecessor', () => {
  const { target, added } = shiftedDetailsFold();
  const eighth = salesPage.body.sections[0]!.fields[7]!;
  assert.equal(eighth.tier, 'always');
  const layout = replayedLayout(target, rename(salesPage, eighth.id));
  const fields = layout.body.sections[0]!.fields;
  assert.equal(fields.find((f) => f.id === eighth.id)!.tier, 'progressive');
  assert.equal(
    fields.find((f) => f.id === eighth.id)!.label.text,
    'Office label',
  );
  assert.equal(fields.at(-1)!.id, added);
  assert.equal(layout.placementRuleVersion, 1);
});
test('a move across a shifted Details fold names the affected tenant edit', () => {
  const { target } = shiftedDetailsFold();
  const fields = salesPage.body.sections[0]!.fields;
  for (const [member, action] of [
    [fields[7]!.id, 'up'],
    [fields[6]!.id, 'down'],
  ] as const) {
    const move = customization.layoutCommand(salesPage, { action, member });
    replayApplied(base, move);
    const result = inspectReplay(target, [move]);
    assert.equal(result.status, 'replayConflict');
    assert.deepEqual(
      result.findings.map((f) => [f.patchId, f.editIndex, f.subject, f.code]),
      [['1', 0, member, 'MOVED_MEMBER']],
    );
  }
});

function customerLookupFixture() {
  const target = structuredClone(base);
  const customer = id('field.sales_order_customer_party_id');
  const editor = (target.surfaces as Base[])
    .map(
      (s) =>
        s.documentEditor as
          { headerFormSurfaceId: string; headerFields: Base[] } | undefined,
    )
    .find((e) => e?.headerFormSurfaceId === form.body.surfaceId)!;
  const reference = editor.headerFields.find((f) => f.fieldId === customer)!
    .reference as Base;
  return { target, customer, reference };
}

test('a changed document lookup query conflicts with the tenant field override', () => {
  const { target, customer, reference } = customerLookupFixture();
  reference.queryId = id('query.item_list');
  const result = inspectReplay(target, [rename(form, customer)]);
  assert.equal(result.status, 'replayConflict');
  assert.deepEqual(
    result.findings.map((f) => [f.subject, f.code]),
    [[customer, 'INCOMPATIBLE_TYPE']],
  );
});

test('a future binding named label outside the display paths still conflicts', () => {
  const { target, customer, reference } = customerLookupFixture();
  reference.label = id('field.item_sku');
  const result = replayCustomizationPatches(
    target,
    [patch(rename(form, customer))],
    [{ parent: base, differentBase: true, patchId: 'saved' }],
  );
  assert.equal(result.status, 'replayConflict');
  assert.deepEqual(
    result.findings.map((f) => [f.subject, f.code]),
    [[customer, 'INCOMPATIBLE_TYPE']],
  );
});

test('moving a section does not bind its untouched children', () => {
  const shipping = salesPage.body.sections.find((s) =>
    s.fields.some((f) => f.id === city),
  )!;
  const layout = replayedLayout(
    salesDefinition('retired'),
    customization.layoutCommand(salesPage, {
      action: 'up',
      member: shipping.id,
    }),
  );
  assert.ok(
    !layout.body.sections.flatMap((s) => s.fields).some((f) => f.id === city),
  );
  assert.equal(
    layout.body.order.indexOf(shipping.id),
    salesPage.body.order.indexOf(shipping.id) - 1,
  );
});
test('a renamed member may cross an untouched sibling on its base', () => {
  const target = structuredClone(base);
  const region = id('field.sales_order_ship_to_region');
  const fields = salesColumns(target);
  const a = fields.find((c) => c.field === city)!;
  const b = fields.find((c) => c.field === region)!;
  [a.orderKey, b.orderKey] = [b.orderKey, a.orderKey];
  const layout = replayedLayout(target, rename(salesPage, region));
  const group = layout.body.sections.find((s) =>
    s.fields.some((f) => f.id === region),
  )!.fields;
  assert.ok(
    group.findIndex((f) => f.id === region) <
      group.findIndex((f) => f.id === city),
  );
  assert.equal(group.find((f) => f.id === region)!.label.text, 'Office label');
});
test('a change of scope reports the expected and observed classification', () => {
  const target = structuredClone(base);
  declaration(target, 'fields', 'fieldId', price).classification =
    'confidential';
  const result = inspectReplay(target, [rule]);
  assert.equal(result.status, 'replayConflict');
  assert.deepEqual(
    result.findings.map((f) => [f.code, f.subject, f.expected, f.observed]),
    [['INCOMPATIBLE_SCOPE', price, 'internal', 'confidential']],
  );
});
test('a valid historical edit must reproduce on its recorded parent', () => {
  const revision = rename(form, terms);
  revision.resultLayoutDigest = '0'.repeat(64);
  const result = inspectReplay(base, [revision]);
  assert.equal(result.status, 'replayConflict');
  assert.deepEqual(
    result.findings.map((f) => [f.patchId, f.code]),
    [['1', 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE']],
  );
  assert.match(String(result.findings[0]!.observed), /digest/u);
});
test('an ordinary draft needs the authoring parent of each different-base layout', () => {
  const result = customization.applyCustomizationPatches(
    base,
    [rename(form, terms)],
    [{ patchId: 'saved', differentBase: true }],
  );
  assert.equal(result.status, 'refused');
  assert.match(result.message, /authoring parent is missing/u);
});
test('report subjects are sorted inside each edit before moving to the next patch', () => {
  const target = structuredClone(base);
  const sku = id('field.item_sku'),
    name = id('field.item_name');
  for (const subject of [sku, name])
    declaration(target, 'fields', 'fieldId', subject).lifecycle = 'retired';
  const result = inspectReplay(target, [
    {
      kind: 'arrangeLayout',
      surface: itemList,
      relabel: [
        { field: sku, label: 'Code' },
        { field: name, label: 'Title' },
      ],
    },
    {
      kind: 'arrangeLayout',
      surface: itemList,
      relabel: [{ field: name, label: 'Stock' }],
    },
  ]);
  assert.equal(result.status, 'replayConflict');
  assert.deepEqual(
    result.findings.map((f) => [f.patchIndex, f.editIndex, f.subject]),
    [
      [0, 0, name],
      [0, 0, sku],
      [1, 0, name],
    ],
  );
});

test('the final formula check identifies retired and retyped operands of rules and calculations', () => {
  const original = normalizeApplicationPackage(base);
  for (const change of [rule, calculated]) {
    const source = normalizeApplicationPackage(applied(base, [change]));
    for (const retired of [true, false]) {
      const destination = structuredClone(original);
      const operand = destination.fields.find((f) => f.fieldId === price)!;
      if (retired) operand.lifecycle = 'retired';
      else
        operand.fieldType = {
          ...operand.fieldType,
          kind: 'textFieldType',
          maximumLength: 64,
        } as typeof operand.fieldType;
      const finding = customization.finalFormulaConflict(
        source,
        destination,
        original,
        [patch(change)],
        [{ patchId: 'formula' }],
      );
      assert.deepEqual(
        [finding?.patchId, finding?.subject, finding?.code],
        ['formula', price, retired ? 'RETIRED_TARGET' : 'INCOMPATIBLE_TYPE'],
      );
    }
  }
});

test('a removed or reordered choice keeps its field conflict on lists and forms', () => {
  for (const change of ['remove', 'reorder']) {
    const target = structuredClone(base);
    const type = declaration(target, 'fields', 'fieldId', terms).fieldType as {
      options: Base[];
    };
    if (change === 'remove') type.options.pop();
    else type.options[0]!.orderKey = 5;
    for (const edit of [
      {
        kind: 'arrangeLayout',
        surface: id('surface.sales_order_list'),
        order: [terms],
      },
      rename(form, terms),
    ]) {
      const result = inspectReplay(target, [edit]);
      assert.equal(result.status, 'replayConflict');
      assert.deepEqual(
        result.findings.map((f) => [f.subject, f.code]),
        [[terms, 'INCOMPATIBLE_TYPE']],
      );
    }
  }
});

test('permission replay distinguishes an occupied restriction from a missing operation or restriction', () => {
  const retired = structuredClone(base);
  declaration(retired, 'operations', 'operationId', action.id).lifecycle =
    'retired';
  for (const [target, edit, code] of [
    [applied(base, [limit]), limit, 'ID_COLLISION'],
    [retired, limit, 'RETIRED_TARGET'],
    [base, { ...limit, kind: 'unNarrowPermission' }, 'RETIRED_TARGET'],
  ] as const) {
    const result = replayCustomizationPatches(target, [patch(edit)]);
    assert.equal(result.status, 'replayConflict');
    assert.deepEqual(
      result.findings.map((f) => [f.code, f.subject]),
      [[code, action.id]],
    );
  }
});

// UPGRADE-REPAIR-1: the company answers for one change, whatever its code.
test('an unclassified refusal of one change carries the package ID and names that change', () => {
  const target = applied(
    base,
    Array.from({ length: 8 }, (_, i) => ({
      kind: 'addMetricCard',
      label: 'Platform count ' + i,
      surface: itemList,
    })),
  );
  const result = inspectReplay(target, [
    { kind: 'addMetricCard', surface: itemList, label: 'Office count' },
  ]);
  assert.equal(result.status, 'replayConflict');
  assert.deepEqual(
    result.findings.map((f) => [
      f.code,
      f.subject,
      f.patchId,
      f.patchIndex,
      f.patchKind,
    ]),
    [
      [
        'WHOLE_PACKAGE_FAILURE',
        id('package.application'),
        '1',
        0,
        'addMetricCard',
      ],
    ],
  );
});

test('a refused report redacts protected evidence on either side, its issue and summary', () => {
  const report: UpgradeReport = {
    version: 'northstar.upgrade-report/v1',
    upgradeId: 'upgrade',
    tenantId: 'tenant',
    environmentId: 'env',
    sourceReleaseId: 'source',
    sourceFence: '2',
    targetPackageId: 'pkg',
    targetVersion: '3',
    targetRoot: 'root',
    approvalMode: 'Manual',
    blocked: [],
    findings: [
      {
        code: 'INCOMPATIBLE_SCOPE',
        subject: 'one',
        expected: { field: 'private-id' },
        observed: 'public',
      },
      {
        code: 'INCOMPATIBLE_SCOPE',
        subject: 'two',
        expected: null,
        observed: { label: 'Confidential label' },
      },
      {
        code: 'INCOMPATIBLE_SCOPE',
        subject: 'three',
        expected: 'internal',
        observed: 'public',
      },
    ],
  };
  const fields = [
    { fieldId: 'private-id', label: 'Private', classification: 'restricted' },
    {
      fieldId: 'sensitive-id',
      label: 'Confidential label',
      classification: 'confidential',
    },
    { fieldId: 'three', label: 'Public label', classification: 'public' },
  ];
  const visible = discloseUpgradeReport(
    report,
    'Changed private-id',
    'INCOMPATIBLE_SCOPE',
    fields,
  );
  assert.equal(
    visible.message,
    customization.UPGRADE_CODES_V1.INCOMPATIBLE_SCOPE,
  );
  assert.deepEqual(
    visible.report.findings.map((f) => [f.subject, f.expected, f.observed]),
    [
      ['Restricted field', 'Restricted', 'Restricted'],
      ['Restricted field', 'Restricted', 'Restricted'],
      ['three', 'internal', 'public'],
    ],
  );
  assert.deepEqual(
    visible.issues.map((i) => JSON.parse(i)),
    visible.report.findings,
  );
  assert.doesNotMatch(
    JSON.stringify(visible),
    /private-id|Confidential label/u,
  );
  const historical = discloseUpgradeReport(
    report,
    'Detailed refusal',
    'INCOMPATIBLE_SCOPE',
    null,
  );
  assert.ok(
    historical.report.findings.every((f) => f.subject === 'Restricted field'),
  );
});

test('the record template eval cases score a drafted binding in three businesses and fail a wrong one', async () => {
  assert.deepEqual(
    RECORD_TEMPLATE_CASES.map((c) => c.id),
    ['R01', 'R02', 'R03'],
  );
  const local = (v: string) => v.slice(v.indexOf('.', v.indexOf(':')) + 1);
  for (const c of RECORD_TEMPLATE_CASES) {
    const expect = c.expect;
    assert.ok(expect.outcome === 'templateBinding');
    const source = applied(base, [...(c.base ?? [])]);
    const before = customization.customizationTargets(
      normalizeApplicationPackage(source),
    );
    const offer = before.templateBindings!.find((o) =>
      local(o.frame.formId).startsWith(expect.form),
    );
    assert.ok(offer, c.id + ' offers its collection');
    const selector = offer.contexts.find(
      ({ selector: s }) =>
        (s.kind === 'choice'
          ? local(s.fieldId)
          : s.kind === 'link'
            ? local(s.relationId)
            : null) === expect.context,
    )?.selector;
    assert.ok(selector, c.id + ' offers its context');
    const choices = (required: boolean, contextId: string | null) => ({
      formId: offer.frame.formId,
      contextId,
      required,
      lifecycle: 'active' as const,
      fields: offer.columns.map((col) => ({
        fieldId: col.fieldId,
        copyEligible: true,
      })),
    });
    const score = async (input: ReturnType<typeof choices>) => {
      const drafted = await customization.draftPatchFromRequest(
        {
          modelId: 'template-eval-scripted',
          next: async ({ tools }) =>
            choosesKinds({ tools })
              ? kindChoice([{ kind: 'addRecordTemplateBindingRevision' }])
              : {
                  text: '',
                  toolCalls: [
                    {
                      id: 'binding',
                      name: tools[0]!.name,
                      input: {
                        kind: 'addRecordTemplateBindingRevision',
                        templateBinding: input,
                      },
                    },
                  ],
                },
        },
        c.request,
        before,
      );
      assert.ok(drafted.status === 'parsed', JSON.stringify(drafted));
      const after = customization.customizationTargets(
        normalizeApplicationPackage(applied(source, [drafted.patch])),
      );
      return templateBindingMisses(expect, before, after);
    };
    const contextId =
      selector.kind === 'choice'
        ? selector.fieldId
        : selector.kind === 'link'
          ? selector.relationId
          : null;
    assert.deepEqual(await score(choices(expect.required, contextId)), []);
    assert.deepEqual(await score(choices(!expect.required, contextId)), [
      expect.required ? 'binding is optional' : 'binding is required',
    ]);
    assert.deepEqual(await score(choices(expect.required, null)), [
      `assigned by null, expected ${String(expect.context)}`,
    ]);
    assert.deepEqual(templateBindingMisses(expect, before, before), [
      'no active template binding on the form',
    ]);
  }
});

test('a retired presentation revision is replayed by identity only, so the old rules it carries never refuse an upgrade', () => {
  // "Remove the colours": the retire carries v1's rules, which read the status.
  const retire = customization.presentationMember(
    customization
      .customizationTargets(
        normalizeApplicationPackage(applied(extended, [equipmentPresentation])),
      )
      .presentation!.filter((t) => t.surfaceId === equipmentList),
    { kind: 'addPresentationRevision', surface: equipmentList, retire: true },
  );
  assert.equal(retire.status, 'retired');
  assert.ok(JSON.stringify(retire).includes(reportOperand));
  // A clean base: the same record type without the status field.
  const withoutStatus = applied(base, [
    { ...record, fields: record.fields.slice(0, 1) },
  ]);
  const chain = [equipmentPresentation, retire];
  const replayed = replayCustomizationPatches(
    withoutStatus,
    chain.map(patch),
    chain.map((_, index) => ({
      patchId: String(index + 1),
      differentBase: true,
      ...(index === 0 && { parent: extended }),
    })),
  );
  assert.equal(replayed.status, 'applied', JSON.stringify(replayed));
});

test('a superseded presentation revision is replayed by identity only, so a value only it read never refuses an upgrade', () => {
  const nameField = id('field.custom_equipment_name');
  // v2 replaces every rule of v1 and no longer reads the status.
  const v2 = customization.presentationMember(
    customization
      .customizationTargets(
        normalizeApplicationPackage(applied(extended, [equipmentPresentation])),
      )
      .presentation!.filter((t) => t.surfaceId === equipmentList),
    {
      kind: 'addPresentationRevision',
      surface: equipmentList,
      replaceCurrent: true,
      tones: [
        {
          target: 'row',
          fieldId: nameField,
          operator: 'equal',
          compareTo: { value: 'Spare' },
          tone: 'attention',
          reason: 'Spare',
        },
      ],
    },
  );
  assert.ok(!JSON.stringify(v2).includes(reportOperand));
  // A clean base: the same record type without the status field.
  const withoutStatus = applied(base, [
    { ...record, fields: record.fields.slice(0, 1) },
  ]);
  const replay = (chain: unknown[]) =>
    replayCustomizationPatches(
      withoutStatus,
      chain.map(patch),
      chain.map((_, index) => ({
        patchId: String(index + 1),
        differentBase: true,
        ...(index === 0 && { parent: extended }),
      })),
    );
  const replayed = replay([equipmentPresentation, v2]);
  assert.equal(replayed.status, 'applied', JSON.stringify(replayed));
  // Control: the latest revision is still checked in full and names the ID.
  const latest = replay([equipmentPresentation]);
  assert.ok(
    latest.status === 'replayConflict' &&
      latest.findings.some(
        (f) => f.code === 'RETIRED_TARGET' && f.subject === reportOperand,
      ),
    JSON.stringify(latest),
  );
});

export { cases as changeKindCases, base as changeKindBase };
export type { ReplayCase };
