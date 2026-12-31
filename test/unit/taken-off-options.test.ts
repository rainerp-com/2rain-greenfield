/**
 * UPGRADE-REPAIR-1: a kind of change that says it holds nothing is advised to be
 * left out, so that word has to be true of every option it has. Each option of
 * such a kind is placed here with its reason. A new option of one of them is red
 * until somebody has placed it: either here, or in what the kind `holds`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { takenOffOf } from '../../packages/customization/src/change-kinds/index.js';
import {
  CUSTOMIZATION_PATCH_KINDS,
  CustomizationPatchSchema,
  type SingleCustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  heldBy,
  type Held,
} from '../../packages/customization/src/taken-off.js';

/** What it says of itself, in any kind. */
const ITSELF =
  'kind schemaVersion version revisionId predecessor predecessorDigest resultDigest contractDigest entity entityId surface surfaceId queryId fieldId relationId label title text';
/** The one language of conditions: here it says which rows or parts are shown. */
const CONDITION =
  'operand scalar value precision scale currency unit select relationIds of add valueId operator left right words first last term terms currencies by links when values';

const SHOWN = 'It says what is shown, where, or in which order.';
const WITH_IT = 'It is about what this very change made, and goes with it.';
const OFFERED = 'It offers or fills in something; a person reads it and saves.';
const TOLD = 'It reminds or counts; it stops nothing.';
const HELD = 'What the kind holds is worked out from it.';

const view =
  'body listSurfaceId listQuery tier companyScope recordSurfaceId getQueryId fieldType facts lifecycle';
const rows = `${view} axis zone sources resourceEntityId resourceListQueryId resourceGetQueryId resourceTitle interval start granularity end endConvention boundaryRule progress afterRelationId overlap windowQueryId neededFieldId withRelationId earliestFieldId fixedFieldId dueFieldId priorityFieldId sinceFieldId resourceHoursFieldId anyOf optionId also hoursFieldId clockedBy whole startFieldId endFieldId stages machineId quoted agreed started done slotId roleLabel`;
const button =
  'buttons slot actionId status place part target action operationIds needs contractVersion inputs binding source';

type Kind = SingleCustomizationPatch['kind'];
const PLACED: Partial<Record<Kind, Readonly<Record<string, string>>>> = {
  addDateTimeField: { [WITH_IT]: 'target recordTypeId required zoneSource' },
  addAddressField: { [WITH_IT]: 'required' },
  addMapPlacement: { [SHOWN]: 'placementId sectionId' },
  addRecordType: {
    [WITH_IT]:
      'key fields type required unique options code fieldLabel pricedLines quantityLabel companyOwnership companyAccessIndex',
  },
  addField: {
    [WITH_IT]: 'field type required unique options code fieldLabel key',
    [SHOWN]: 'screens',
    [OFFERED]: 'pickFrom',
  },
  addChoice: { [WITH_IT]: 'enumField option' },
  addLink: { [WITH_IT]: 'recipientScope target required' },
  addLineTable: {
    [WITH_IT]:
      'key fields type required unique options code fieldLabel maximumLength',
  },
  addUploadCategory: {
    [HELD]: 'required',
    [WITH_IT]:
      'categoryId contentTypes maxBytes maxCount retentionClass visibility documentExpiryDate',
  },
  arrangeLayout: {
    [SHOWN]:
      'upFront order hide relabel field written query columns columnId sortable format days page',
  },
  addLayoutRevision: {
    [HELD]: 'asked',
    [SHOWN]:
      'mode scope edits id parent position edge before after expected destination shown on members part entries source show heading columns columnId ways wayId where resultLayoutDigest',
  },
  addMapViewRevision: {
    [SHOWN]:
      'body viewport listSurfaceId listQueryId recordSurfaceId getQueryId companyScope fieldType addressFieldId group titleFieldId order field direction defaultScope timeZone savedViewId lifecycle',
  },
  addPopupActionRevision: {
    [OFFERED]:
      'slot actionId status place part yes scan on fills at where target operationId taskId contractVersion workflowId together asks per figureFieldId action operationIds needs inputs binding source type asked from sourceId columnId beside',
  },
  addPresentationRevision: {
    [SHOWN]:
      'status toneRules ruleId target sectionId buttonId tableId metricId tone reason sizing width overflow bar span height size order hidden density viewDensity viewId labels buttons purpose icon place at menuId as opens onForm menus states effect',
  },
  addBoardViewRevision: {
    [SHOWN]: `${view} grouping machineId state stages stateId`,
    [OFFERED]:
      'moves operationId effectKind transitionId fromStateId toStateId',
  },
  addCalendarViewRevision: {
    [SHOWN]: `${view} sources granularity expectedContract logicalType zoneSource start end endConvention boundaryRule axis zone`,
  },
  addCalendarResourceRowsRevision: {
    [SHOWN]: `${rows} minted detail permissionId windows resourceEntity metricId`,
  },
  addTimelineViewRevision: { [SHOWN]: rows },
  addWorkPlan: { [SHOWN]: rows },
  addRecordTemplateBindingRevision: {
    [HELD]: 'copyEligible audienceValues',
    [WITH_IT]:
      'status body formId recordId lineEntityId parentRelationId lineQueryId createOperationId createPermissionId required context getQueryId columns fieldType contract',
  },
  addReportRevision: {
    [SHOWN]:
      'reportId body dimensions filters measures measureId outputs shape source grain listSurfaceId readPermissionId scope operands type maximumLength unitId currencyCode via codes basis collation presence classification parentRelationId bands bandId from through absentLabel required raised booked permissionId voidPapers stateId columns subtotals engine sourceId chosen choiceId optionId keep where rows columnId none sums ask against lines lineId turned rest restBy onlyFilled day figures show total balance opening movement closing compare opens csv beside ours theirs on loose emptyMeets pairs difference ofOurs ofTheirs missingIsNothing turns is to differs more chart explain limits per amount percent over try most status',
  },
  addMeasureRevision: {
    [SHOWN]:
      'measureId status body source grain listSurfaceId readPermissionId scope parentRelationId dimensions via bands bandId from through absentLabel filters measures outputs shape required raised booked permissionId operands type maximumLength unitId currencyCode codes basis collation presence classification voidPapers stateId',
  },
  saveListView: {
    [HELD]: 'fileOnce',
    [SHOWN]:
      'columns sort column direction filters field viewer link except conditions chargeSoFar listLabel days view off totals written query columnId sortable format page',
    [TOLD]: 'tells',
    [OFFERED]:
      'fileDates fileLayout separator amounts rowEnd width fill side keep each cut mayBeEmpty sideBySide records before empty fillRows multiple character',
  },
  addCalculatedDisplayField: {
    [SHOWN]: 'field expression decimalType resultType displaySinks',
  },
  addMetricCard: { [SHOWN]: 'view sumField' },
  declareDue: {
    [TOLD]:
      'followUp remove about every everyField soonDays meter useAmount useField useSoon doneStates doneDay startDay startReading',
  },
  declareStepDeadline: {
    [TOLD]: 'state dayField days weekdays closedFrom closedTo remove',
  },
  declareChangeHistory: { [HELD]: 'show' },
  declareFileImport: {
    [HELD]: 'mustTotal same',
    [OFFERED]:
      'take page buttonText columns labels column months across totals ifSame step lineType makeMissing',
  },
  declareRecordCodes: { [OFFERED]: `codes camera ${button}` },
  declarePartnerCodes: { [OFFERED]: 'codes partner thing code' },
  declareBudget: {
    [SHOWN]: 'account month amountField remove',
    [OFFERED]:
      'writes button columns column across totals must same then step operationId lines missing',
  },
  declareOrderedCost: {
    [SHOWN]:
      'link amountField stages quantityField unitField billedQuantities billedUnits remove',
  },
  declareFirstPage: {
    [SHOWN]: 'roleKey page roles opensFirstFor menu texts parts',
  },
  declareCompanyLook: {
    [SHOWN]: 'accent brand ground corners rows mode labels',
  },
  declareMenuCount: { [TOLD]: 'entry counts zero' },
  declareRecordCopy: {
    [OFFERED]: `copy off name along starts backLink asksLink asksField ${button}`,
  },
  declareNewBeside: { [OFFERED]: 'where asks at' },
};

interface Def {
  readonly type?: string;
  readonly shape?: Readonly<Record<string, unknown>>;
  readonly values?: readonly unknown[];
  readonly [key: string]: unknown;
}
const def = (schema: unknown): Def | undefined =>
  (schema as { _zod?: { def: Def } } | undefined)?._zod?.def;
const within = (schema: unknown): unknown[] => {
  const one = def(schema);
  if (!one) return [];
  const { options, items, getter } = one as {
    options?: unknown[];
    items?: unknown[];
    getter?: () => unknown;
  };
  return [
    ...(options ?? []),
    ...(items ?? []),
    ...['innerType', 'in', 'element', 'valueType', 'left', 'right'].map(
      (key) => one[key],
    ),
    one.type === 'lazy' ? getter?.() : undefined,
  ].filter((next) => next !== undefined);
};
/** Every form that a kind has in the one schema of changes. */
function forms(): ReadonlyMap<string, readonly unknown[]> {
  const found = new Map<string, unknown[]>();
  const been = new Set<unknown>();
  const walk = (schema: unknown): void => {
    if (been.has(schema)) return;
    been.add(schema);
    const shape = def(schema)?.shape;
    const kind = def(shape?.kind)?.values?.[0];
    if (typeof kind === 'string') {
      found.set(kind, [...(found.get(kind) ?? []), schema]);
      if (kind !== 'changeSet') return;
    }
    for (const next of [...within(schema), ...Object.values(shape ?? {})])
      walk(next);
  };
  walk(CustomizationPatchSchema);
  return found;
}
function options(schemas: readonly unknown[]): ReadonlySet<string> {
  const names = new Set<string>();
  const been = new Set<unknown>();
  const walk = (schema: unknown): void => {
    if (been.has(schema)) return;
    been.add(schema);
    within(schema).forEach(walk);
    for (const [name, next] of Object.entries(def(schema)?.shape ?? {})) {
      names.add(name);
      walk(next);
    }
  };
  schemas.forEach(walk);
  return names;
}
const list = (words: string) => words.split(' ');

test('every option of a kind that can hold nothing is placed, with the reason', () => {
  const all = forms();
  const known = new Set([...list(ITSELF), ...list(CONDITION)]);
  // These hold something in every form; the option only says what more.
  const always = new Set<Kind>([
    'declareLifecycle',
    'extendLifecycle',
    'guardMove',
    'declareCostPlan',
  ]);
  for (const kind of CUSTOMIZATION_PATCH_KINDS) {
    if (kind === 'changeSet') continue;
    const stated = takenOffOf(kind);
    if ('cannot' in stated || always.has(kind)) continue;
    if (stated.holds !== 'nothing' && typeof stated.holds !== 'function') {
      assert.equal(PLACED[kind], undefined, `${kind} holds something always`);
      continue;
    }
    const placed = new Set(
      Object.values(PLACED[kind] ?? {}).flatMap((words) => list(words)),
    );
    const has = options(all.get(kind) ?? []);
    assert.ok(has.size, `${kind}: its options are not found`);
    assert.deepEqual(
      [...has].filter((name) => !known.has(name) && !placed.has(name)),
      [],
      `${kind} says that it holds nothing: does that hold for this option? Place it here, or in what it holds (taken-off.ts)`,
    );
    assert.deepEqual(
      [...placed].filter((name) => !has.has(name)),
      [],
      `${kind} has no such option any more`,
    );
  }
});

test('what a change holds is worked out from it', () => {
  const held = (change: object): readonly Held[] =>
    heldBy(
      takenOffOf((change as { kind: Kind }).kind),
      change as SingleCustomizationPatch,
    );
  const cases: readonly (readonly [object, readonly Held[]])[] = [
    [{ kind: 'saveListView' }, []],
    [{ kind: 'saveListView', fileOnce: true }, ['right', 'check', 'money']],
    [{ kind: 'addLayoutRevision', edits: [{ kind: 'move' }] }, []],
    [{ kind: 'addLayoutRevision', edits: [{ kind: 'sameName' }] }, ['check']],
    [{ kind: 'guardMove', requires: { kind: 'signed' } }, ['check']],
    [
      { kind: 'guardMove', requires: { kind: 'partsBilled' } },
      ['check', 'money', 'stock'],
    ],
    [
      { kind: 'guardMove', requires: { kind: 'creditLimit' } },
      ['check', 'money'],
    ],
    [{ kind: 'declareLifecycle' }, ['check']],
    [{ kind: 'declareLifecycle', sendStockBack: {} }, ['check', 'stock']],
    [{ kind: 'extendLifecycle', stock: {} }, ['check', 'stock']],
    [{ kind: 'declareChangeHistory', show: true }, []],
    [{ kind: 'declareChangeHistory', show: false }, ['right']],
    [{ kind: 'declareCostPlan', keeping: 'byLine' }, ['money', 'check']],
    [{ kind: 'declareFileImport', mustTotal: 'yes' }, ['check']],
    [{ kind: 'addUploadCategory', required: true }, ['check']],
  ];
  for (const [change, says] of cases)
    assert.deepEqual(held(change), says, JSON.stringify(change));
});
