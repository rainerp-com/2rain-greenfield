/**
 * UPGRADE-REPAIR-1: a kind of change that says it holds nothing is advised to be
 * left out, so that word has to be true of every option it has. Each option of
 * such a kind is placed here with its reason. A new option of one of them is red
 * until somebody has placed it: either here, or in what the kind `holds`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { takenOffOf } from '../../packages/customization/src/change-kinds/index.js';
import { GuardMovePatch } from '../../packages/customization/src/guard-move.js';
import {
  MONEY_EFFECTS,
  MONEY_UNDER_WAY,
  moneyEffectOf,
} from '../../packages/customization/src/live-money.js';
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
  'operand scalar value precision scale currency unit select relationIds of add valueId operator left right words first last term terms currencies by links when values ' +
  'kind:required kind:literal kind:text kind:boolean kind:integer kind:date kind:decimal kind:field kind:path kind:link kind:today kind:engine kind:comparison kind:hasWords kind:dayOfMonth kind:not kind:all kind:any';

const SHOWN = 'It says what is shown, where, or in which order.';
const WITH_IT = 'It is about what this very change made, and goes with it.';
const OFFERED = 'It offers or fills in something; a person reads it and saves.';
const TOLD = 'It reminds or counts; it stops nothing.';
const HELD = 'What the kind holds is worked out from it.';

const view =
  'body listSurfaceId listQuery tier companyScope recordSurfaceId getQueryId fieldType facts lifecycle';
const rows = `${view} axis zone sources resourceEntityId resourceListQueryId resourceGetQueryId resourceTitle interval start granularity end endConvention boundaryRule progress afterRelationId overlap windowQueryId neededFieldId withRelationId earliestFieldId fixedFieldId dueFieldId priorityFieldId sinceFieldId resourceHoursFieldId anyOf optionId also hoursFieldId clockedBy whole startFieldId endFieldId stages machineId quoted agreed started done slotId roleLabel afterRows rowRelationId intoRelationId passing withinFieldId stands how placesFieldId kind:iana kind:companyBusinessCalendar kind:relatedInterval kind:pair kind:plannedWork kind:bookingSlot`;
const button =
  'buttons slot actionId status place part target action operationIds needs contractVersion inputs binding source kind:engineAction kind:userEntry';

type Kind = SingleCustomizationPatch['kind'];
const PLACED: Partial<Record<Kind, Readonly<Record<string, string>>>> = {
  addDateTimeField: {
    [WITH_IT]:
      'target recordTypeId required zoneSource kind:tenantRecordType kind:companyBusinessCalendar kind:perRecordIana',
  },
  addAddressField: { [WITH_IT]: 'required' },
  addMapPlacement: { [SHOWN]: 'placementId sectionId' },
  addRecordType: {
    [WITH_IT]:
      'key fields type required olderRecords unique options code fieldLabel pricedLines quantityLabel companyOwnership companyAccessIndex kind:fixed kind:stored',
    // LIST-LOOK-1: the word for one of them, on its button and its form.
    [SHOWN]: 'one',
  },
  addField: {
    [WITH_IT]:
      'field type required olderRecords unique options code fieldLabel key kind:fixed kind:stored',
    [SHOWN]: 'screens',
    [OFFERED]: 'pickFrom',
  },
  addChoice: { [WITH_IT]: 'enumField option' },
  addLink: { [WITH_IT]: 'recipientScope target required olderRecords' },
  addLineTable: {
    [WITH_IT]:
      'key fields type required olderRecords unique options code fieldLabel maximumLength kind:fixed kind:stored',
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
    [HELD]: 'asked kind:sameName',
    [OFFERED]: 'kind:fillFromFile',
    [SHOWN]:
      'kind:tenant kind:createSection kind:rename kind:move kind:showWhen kind:arrangeParts kind:placePart kind:removePart mode scope edits id parent position edge before after expected destination shown on members part entries source show heading columns columnId ways wayId where resultLayoutDigest',
  },
  addMapViewRevision: {
    [SHOWN]:
      'body viewport listSurfaceId listQueryId recordSurfaceId getQueryId companyScope fieldType addressFieldId group titleFieldId order field direction defaultScope timeZone savedViewId lifecycle kind:byField kind:collection kind:day',
  },
  addPopupActionRevision: {
    [OFFERED]:
      'slot actionId status place part yes scan on fills at where target operationId taskId contractVersion workflowId together asks per figureFieldId action operationIds needs inputs binding source type asked from sourceId columnId beside kind:operation kind:update kind:workflowStart kind:tickedRows kind:engineAction kind:userEntry kind:recordField kind:constant',
  },
  addPresentationRevision: {
    [SHOWN]:
      'status toneRules ruleId target sectionId buttonId tableId metricId tone reason sizing width overflow bar span height size order hidden density viewDensity viewId labels buttons purpose icon place at menuId as opens onForm goesTo nextSteps stateId menus states effect kind:formSection kind:button kind:listCell kind:listRow kind:lineRow kind:lineCell kind:boardCard kind:metricCard kind:listColumn kind:formField kind:card kind:lineColumn kind:lineTable',
  },
  addBoardViewRevision: {
    [SHOWN]: `${view} grouping machineId state stages stateId kind:lifecycleState`,
    [OFFERED]:
      'moves operationId effectKind transitionId fromStateId toStateId',
  },
  addCalendarViewRevision: {
    [SHOWN]: `${view} sources granularity expectedContract logicalType zoneSource start end endConvention boundaryRule axis zone kind:point kind:typedPoint kind:companyBusinessCalendar kind:perRecordIana kind:pair kind:iana`,
  },
  addCalendarResourceRowsRevision: {
    [SHOWN]: `${rows} minted detail permissionId windows resourceEntity metricId`,
  },
  addTimelineViewRevision: { [SHOWN]: rows },
  addWorkPlan: { [SHOWN]: rows },
  addRecordTemplateBindingRevision: {
    [HELD]: 'copyEligible audienceValues',
    [WITH_IT]:
      'status body formId recordId lineEntityId parentRelationId lineQueryId createOperationId createPermissionId required context getQueryId columns fieldType contract kind:wholeType kind:choice',
  },
  addReportRevision: {
    [SHOWN]:
      'reportId body dimensions filters measures measureId outputs shape source grain listSurfaceId readPermissionId scope operands type maximumLength unitId currencyCode via codes basis collation presence classification parentRelationId bands bandId from through absentLabel required raised booked permissionId voidPapers stateId columns subtotals engine sourceId chosen choiceId optionId keep where rows columnId none sums ask against lines lineId turned rest restBy onlyFilled day figures show total balance opening movement closing compare opens csv beside ours theirs on loose emptyMeets pairs difference ofOurs ofTheirs missingIsNothing turns is to differs more chart explain limits per amount percent over try most status apart papers layout least figure kind:direct kind:equals kind:membership kind:dateRange kind:inline kind:count kind:sum kind:table kind:csv kind:chart kind:generatedCollection kind:fixed kind:stored kind:calendar kind:age kind:min kind:max kind:average kind:distinctCount kind:distinctTargets kind:approved kind:by kind:lines kind:sorted',
  },
  addMeasureRevision: {
    [SHOWN]:
      'measureId status body source grain listSurfaceId readPermissionId scope parentRelationId dimensions via bands bandId from through absentLabel filters measures outputs shape required raised booked permissionId operands type maximumLength unitId currencyCode codes basis collation presence classification voidPapers stateId kind:generatedCollection kind:direct kind:calendar kind:age kind:equals kind:membership kind:dateRange kind:inline kind:count kind:sum kind:min kind:max kind:average kind:distinctCount kind:distinctTargets kind:approved kind:table kind:csv kind:chart kind:fixed kind:stored',
  },
  saveListView: {
    [HELD]: 'fileOnce',
    [SHOWN]:
      'columns sort column direction filters field viewer link except conditions chargeSoFar listLabel days view off totals written query columnId sortable format page',
    [TOLD]: 'tells',
    [OFFERED]:
      'fileDates fileLayout separator amounts rowEnd width fill side keep each cut mayBeEmpty sideBySide records before empty fillRows multiple character kind:day kind:fileNumber kind:rowNumber kind:count kind:rows kind:multiples kind:sum kind:digitSum kind:recordNumber kind:column',
  },
  addCalculatedDisplayField: {
    [SHOWN]:
      'field expression decimalType resultType displaySinks kind:calculatedDisplayField kind:decimalArithmetic kind:decimalLiteral kind:record kind:list',
  },
  addMetricCard: { [SHOWN]: 'view sumField' },
  declareDue: {
    [TOLD]:
      'followUp remove about every everyField soonDays meter useAmount useField useSoon doneStates doneDay startDay startReading',
  },
  declareStepDeadline: {
    [TOLD]: 'state dayField days weekdays closedFrom closedTo remove',
  },
  // ASKED-SHORT-1: what was asked for and not to be had is noted, for whom and
  // what it was worth; no price, stock or booking goes by it.
  declareChangeHistory: { [HELD]: 'show', [TOLD]: 'forWhom worth' },
  declareFileImport: {
    [HELD]: 'mustTotal same',
    [OFFERED]:
      'take page buttonText columns labels column months across totals ifSame step stepKind fixed sideAmount side lineType makeMissing',
  },
  declareRecordCodes: { [OFFERED]: `codes camera ${button}` },
  declarePartnerCodes: { [OFFERED]: 'codes partner thing code' },
  declareBudget: {
    [SHOWN]: 'account month amountField remove',
    [OFFERED]:
      'writes button columns column across totals must same then step operationId lines missing fixed sides amount side',
  },
  declareOrderedCost: {
    [SHOWN]:
      'link amountField stages quantityField unitField billedQuantities billedUnits remove',
  },
  declareFirstPage: {
    [SHOWN]:
      'roleKey page roles opensFirstFor menu texts parts asks question yes no unsure most',
  },
  declareCompanyLook: {
    [SHOWN]: 'accent brand ground corners rows mode labels',
  },
  declareMenuCount: { [TOLD]: 'entry counts zero' },
  declareMenu: {
    [SHOWN]: 'top groups group name icon entries noLink asItComes',
  },
  declareTimeCorrections: {
    [HELD]: `credit ${button}`,
  },
  declareRecordCopy: {
    [OFFERED]: `copy off name along starts backLink asksLink asksField ${button}`,
  },
  declareNewBeside: { [OFFERED]: 'where asks at' },
  declareOtherNames: { [OFFERED]: 'names from writes list name link' },
  declareReadySet: {
    [OFFERED]:
      'show set setId about status offered noneIn says unless in questions questionId type required options optionId most asks from sourceId where column answer fills ask steps stepId act each answers row lists typed sides currency',
  },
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
      // What sort of edit, step or source it is, is an option as well: a new
      // one can come in with nothing but names that stand there already.
      if (name === 'kind' && !schemas.includes(schema))
        for (const sort of sorts(next)) names.add(`kind:${sort}`);
      walk(next);
    }
  };
  schemas.forEach(walk);
  return names;
}
const sorts = (schema: unknown): string[] => {
  const { values, entries } = (def(schema) ?? {}) as {
    values?: readonly unknown[];
    entries?: Readonly<Record<string, unknown>>;
  };
  return [...(values ?? []), ...Object.values(entries ?? {})].map(String);
};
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
    'saveLogicBlock',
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
    [
      { kind: 'addLayoutRevision', edits: [{ kind: 'sameName', asked: true }] },
      ['check'],
    ],
    // Without it the form asks again: that is more, not less.
    [
      {
        kind: 'addLayoutRevision',
        edits: [{ kind: 'sameName', asked: false }],
      },
      [],
    ],
    [{ kind: 'guardMove', requires: { kind: 'signed' } }, ['check']],
    [
      { kind: 'guardMove', requires: { kind: 'partsBilled' } },
      ['check', 'money', 'stock'],
    ],
    [{ kind: 'guardMove', requires: { kind: 'noOther' } }, ['check', 'money']],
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
    [{ kind: 'declareTimeCorrections' }, ['right']],
    [{ kind: 'declareTimeCorrections', credit: 'x' }, ['right', 'money']],
  ];
  for (const [change, says] of cases)
    assert.deepEqual(held(change), says, JSON.stringify(change));
});

// CHANGE-COUNT-1. Drive every descriptor, not just the keys in the table.
// Here as above only the discriminants its holds() reads are needed.
test('each financial form names what stays, the work under way and its own way back', () => {
  const guards = GuardMovePatch.shape.requires.options.map((schema) => {
    const [kind] = sorts(def(schema)?.shape?.kind);
    assert.ok(kind, 'an action guard has no discriminant');
    return { requires: { kind } };
  });
  const variants: Partial<Record<Kind, readonly object[]>> = {
    addUploadCategory: [{ required: true }, {}],
    addLayoutRevision: [
      { edits: [] },
      { edits: [{ kind: 'sameName', asked: true }] },
    ],
    saveListView: [{}, { fileOnce: true }],
    addRecordTemplateBindingRevision: [{}, { predecessor: 'before' }],
    guardMove: guards,
    declareLifecycle: [{}, { receiveStock: true }, { sendStockBack: true }],
    extendLifecycle: [{}, { stock: {} }],
    saveLogicBlock: [
      { block: {} },
      { block: { uses: [{ sets: [] }] } },
      { block: { uses: [{ sets: [{ fieldId: 'weight' }] }] } },
    ],
    declareCostPlan: [{}, { keeping: 'byLine' }],
    declareChangeHistory: [{ show: true }, { show: false }],
    declareFileImport: [{}, { mustTotal: true }, { same: ['one'] }],
    declareTimeCorrections: [{}, { credit: 'credit-note' }],
  };
  const money = new Set<string>();
  const moneyGuards = new Set<string>();
  for (const kind of CUSTOMIZATION_PATCH_KINDS) {
    if (kind === 'changeSet') continue;
    const stated = takenOffOf(kind);
    const options = variants[kind];
    assert.equal(
      !!options,
      'holds' in stated && typeof stated.holds === 'function',
      `Review financial choices for ${kind}`,
    );
    for (const option of options ?? [{}]) {
      const form = { kind, ...option } as SingleCustomizationPatch;
      const counts = heldBy(stated, form).includes('money');
      const effect = moneyEffectOf(form);
      if (!counts) {
        assert.equal(effect, null, `Unsupported money row for ${kind}`);
        continue;
      }
      assert.ok(effect, `Missing money review for ${kind}`);
      money.add(kind);
      if (form.kind === 'guardMove') moneyGuards.add(form.requires.kind);
      assert.ok(
        effect.stays.trim() && effect.turnBack.trim(),
        `Silent money review for ${kind}`,
      );
      assert.ok(effect.count.length > 0, `Nothing counted for ${kind}`);
      assert.equal(effect.count.length, new Set(effect.count).size, kind);
      for (const source of effect.count)
        assert.ok(
          Object.hasOwn(MONEY_UNDER_WAY, source),
          `Unsupported count for ${kind}`,
        );
      assert.equal(Object.isFrozen(effect.count), true);
      assert.equal(Object.isFrozen(effect), true);
    }
  }
  assert.deepEqual(
    Object.keys(MONEY_EFFECTS).sort(),
    [...money].sort(),
    'Missing or unsupported money kind',
  );
  assert.deepEqual(
    Object.keys(MONEY_EFFECTS.guardMove).sort(),
    [...moneyGuards].sort(),
    'Missing or unsupported financial guard',
  );
});

test('an opposite entry, a balance and a live application are different questions', () => {
  assert.deepEqual(
    MONEY_EFFECTS.addPostingRule.count,
    ['posted'],
    'a reversal must leave the count',
  );
  assert.deepEqual(
    MONEY_EFFECTS.declareOpenItemApplication.count,
    ['applied', 'issued'],
    'an application still exists at zero balance',
  );
  assert.deepEqual(
    MONEY_EFFECTS.guardMove.partsBilled.count,
    ['taken', 'charge', 'issued', 'request'],
    'unbilled returns disappeared from the review',
  );
  assert.equal(
    moneyEffectOf({
      kind: 'guardMove',
      requires: { kind: 'partsTaken' },
    } as SingleCustomizationPatch),
    null,
  );
  assert.throws(
    () =>
      moneyEffectOf({
        kind: 'constructor',
      } as unknown as SingleCustomizationPatch),
    /does not say what goes without it/u,
  );
  // Nothing here supplies an ending or changes the old posting exception.
  for (const kind of Object.keys(MONEY_EFFECTS) as Kind[]) {
    const stated = takenOffOf(kind);
    assert.equal(
      'ends' in stated && !!stated.ends,
      kind === 'addPostingRule',
      kind,
    );
  }
});
