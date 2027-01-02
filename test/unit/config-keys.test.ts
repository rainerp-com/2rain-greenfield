/**
 * SETUP-CHECK-2: nothing of a design is passed over, at any depth. The strict
 * schema says which keys and answers there are, the blocks say how each stands,
 * and a key that nobody names is “not known” wherever it is put. What a block
 * says it reads is held against what is really read.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  unstated,
} from '../../packages/canonical-model/src/config-check.js';
import {
  configBlocks,
  dropConfigBlock,
  namedKeys,
  registerConfigBlock,
} from '../../packages/canonical-model/src/config-contract.js';
import { rows } from '../../packages/canonical-model/src/record-fact.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import {
  beaconVoyage,
  bookingDesign,
  datedWatch,
  errands,
  fullWatch,
  lampWatch,
  ratedShifts,
  shifts,
} from '../helpers/config-booking.js';
import { choose } from '../helpers/booking-making-designs.js';
import {
  eachLine,
  eachLinked,
  gathered,
  movedLines,
  oneOfItsOwn,
  stamped,
  undone,
  whatIsShort,
} from '../helpers/config-flow.js';
import { inWords } from '../helpers/config-flow-cure.js';
import {
  asksFor,
  comesTo,
  COOL,
  created,
  isDue,
  isHot,
  notes,
  saved,
  stoves,
} from '../helpers/config-flow-runs.js';
import {
  designOf,
  entity,
  field,
  id,
  MADE_UP,
  madeUpDesign,
  operation,
  own,
  relation,
  V,
} from '../helpers/config-made-up.js';
import { readerDesign } from '../helpers/config-booking-reader.js';
import { oilCredits, oilPapers } from '../helpers/config-papers.js';
import { ALONE, everyStart } from '../helpers/config-alone.js';
import { ORDINARY, withButtons } from '../helpers/config-ordinary.js';
import {
  dealsDesign,
  listDesign,
  takenDesign,
} from '../helpers/config-taken.js';
import { marked } from '../helpers/config-marks.js';
import { REST } from '../helpers/config-rest.js';
import { PAIRS } from '../helpers/config-reader.js';
import { namedBy, watched } from '../helpers/config-reading.js';
import { errand, outing } from '../helpers/config-rows.js';
import { silentIn, sweep } from '../helpers/config-sweep.js';
import {
  ended,
  ledgerDesign,
  repeating,
  splits,
  wages,
} from '../helpers/config-ledger.js';
import { flowRelease } from '../helpers/workflow-flow-world.js';

test('the sweep: every key and every answer the schema has is read, asks nothing for a reason, or is said to be not known', (t) => {
  const swept = sweep();
  assert.ok(swept.keys.size > 3_000 && swept.answers.size > 3_000);
  // New ones of others are printed, are “not known” in the check, and turn
  // nothing red; the list for new work names each (`config-statements`).
  t.diagnostic(`silent: ${silentIn(swept).join(', ') || 'none'}`);
  // These choices only point to existing buttons and records. They neither
  // run the buttons nor change which actions the person may perform.
  for (const key of ['nextSteps', 'nextSteps.buttons', 'nextSteps.stateId'])
    assert.equal(swept.keys.get(`surfaces.presentation.${key}`), 'quiet', key);
  assert.equal(
    swept.answers.get('surfaces.presentation.buttons.goesTo=made'),
    'quiet',
  );
  for (const place of [
    'stateMachines.transitions.approval.inOrder.steps.when',
    'operations.effect:archiveRecordEffect.keeps.whileLinked.linkedStateIds',
    'documentGenerations.target:create.lines.map.to',
    'stateMachines.transitions.conditions:linkedActive.line.answers.value',
    // The second reader found these called quiet, and wrongly.
    'rollups.filter',
    'rollups.relationId',
    'rollups.maximumLines',
    'derivedDecimals.expression',
    'derivedTotals.expression',
    'derivedDecimals.pricing.percentOffFieldId',
    'dateTimeFields.zoneSource.kind',
    'stateMachines.transitions.linkedSteps.setField.value',
    'stateMachines.transitions.linkedSteps.setField.value:field.fieldId',
    'documentGenerations.target:create.repeat',
  ])
    assert.equal(swept.keys.get(place), 'read', place);
  // Nobody says “asks nothing” without a reason.
  for (const { block, quiet = {}, open = {} } of configBlocks())
    for (const because of [...Object.keys(quiet), ...Object.values(open)])
      assert.match(because, /\S+ \S+|colours/u, block);
});

test('what came since and nobody stated is “not known” by its own name, and stops nobody for sure', () => {
  const swept = sweep();
  const all = new Map([...swept.keys, ...swept.answers]);
  for (const place of [
    ...['askedShort', 'readyBefore', 'rowRules', 'outsideForms'],
    ...['outsideViews.basket', 'outsidePages.parts.kind=form'],
    'surfaces.calendarResourceRows.body.sources.passing',
    'staffRoles.choices=useBeyond',
    'stateMachines.transitions.conditions:linkedHas',
    'stateMachines.transitions.conditions:linkedIn.askedWhen',
    'formulaRules.askedWhen',
  ])
    assert.equal(all.get(place), 'open', place);
  // A check that no trip could pass is a fault. Asked only of some records, it
  // is none, and is told as not known.
  const never = (more: Row) => {
    const design = designOf(MADE_UP[1]!.patches());
    const name = own('voyage_name');
    design.formulaRules = [
      {
        ...{ ruleId: 'moon', message: 'The moon', effect: 'refuse', ...more },
        boundOperationIds: [operation('voyage_create')],
        predicate: {
          ...{ ...V, kind: 'all' },
          terms: [
            { ...V, kind: 'required', operand: name },
            {
              ...{ ...V, kind: 'not' },
              term: { ...V, kind: 'required', operand: name },
            },
          ],
        },
      },
    ];
    const { types, findings } = checkConfig(design);
    return [
      types.get(entity('voyage')),
      findings.some(({ subject }) => subject === 'formulaRules.askedWhen'),
    ];
  };
  assert.deepEqual(never({}), ['doesNotHold', false]);
  assert.deepEqual(
    never({
      askedWhen: { ...V, kind: 'required', operand: own('voyage_name') },
    }),
    ['notKnown', true],
  );
});

const KEY = 'tideOfTheMoon';
/** Each object of it stands in one place. */
const alone = (design: Row) => JSON.parse(JSON.stringify(design)) as Row;
/** Every object of a value, with a way to put something into it. */
function* objectsIn(value: unknown, place: string): Iterable<[string, Row]> {
  if (Array.isArray(value))
    for (const one of value) yield* objectsIn(one, place);
  else if (value && typeof value === 'object') {
    yield [place, value as Row];
    for (const [key, one] of Object.entries(value))
      yield* objectsIn(one, `${place}.${key}`);
  }
}
const active = (row: unknown) => (row as Row | null)?.lifecycle !== 'retired';
/** Each own row of a design, or every row of it. */
const rowsOf = (design: Row, all: boolean) =>
  Object.entries(design).flatMap(([section, value]) =>
    (Array.isArray(value) ? (value as Row[]) : [value as Row])
      .filter(
        (row) =>
          row &&
          typeof row === 'object' &&
          active(row) &&
          (all || JSON.stringify(row).includes('custom_')),
      )
      .map((row) => [section, row] as const),
  );

test('an unknown key in any object of a design that holds takes “nothing found” from the types it touches', () => {
  const designs = [
    ...MADE_UP.filter(({ types }) => !types.includes('wick')).map(
      ({ patches, types }) => [alone(designOf(patches())), types] as const,
    ),
    ...PAIRS.filter(({ key }) => /^(?:01|04|13|33) /u.test(key)).map(
      ({ right, types }) => [alone(right()[0]), types] as const,
    ),
  ];
  let tried = 0;
  const seen = new Set<string>();
  for (const [design, types] of designs) {
    const before = checkConfig(design).types;
    for (const one of types) assert.equal(before.get(entity(one)), 'holds');
    // The same rows without those of ours, which are asked below.
    const own = Object.fromEntries(
      Object.entries(design).map(([section, value]) => [
        section,
        Array.isArray(value)
          ? (value as Row[]).filter((row) =>
              JSON.stringify(row).includes('custom_'),
            )
          : value,
      ]),
    );
    const known = new Set(unstated(own).map(({ subject }) => subject));
    for (const [section, row] of rowsOf(design, false))
      for (const [place, object] of objectsIn(row, section)) {
        // Where the whole part is not known, one more key of it changes nothing.
        if ([...known].some((one) => place.startsWith(one))) continue;
        tried += 1;
        object[KEY] = { deep: 1 };
        const told = unstated(own).filter(({ subject }) =>
          subject.includes(`.${KEY}`),
        );
        assert.equal(told.length, 1, place);
        const { subject, entityIds } = told[0]!;
        const touched = entityIds!.filter((one) => one.includes('custom_'));
        assert.ok(touched.length, `${place} touches nothing`);
        // The whole check once for each kind of place, and the place itself always.
        if (!seen.has(subject)) {
          seen.add(subject);
          const after = checkConfig(design);
          assert.notEqual(after.verdict, 'holds');
          for (const one of touched)
            assert.notEqual(after.types.get(one), 'holds', `${place}: ${one}`);
        }
        delete object[KEY];
      }
  }
  assert.ok(
    tried > 1_000 && seen.size > 60,
    `${String(tried)}, ${String(seen.size)}`,
  );
});

test('and in any object of the application we ship: it is told there too', () => {
  const design = alone(madeUpDesign());
  const seen = new Set<string>();
  for (const [section, row] of rowsOf(design, true))
    for (const [place, object] of objectsIn(row, section)) {
      // The names of the ports of a program: each is a name, and no key.
      if (/^logicBlocks\.examples\.(?:in|out)put/u.test(place)) continue;
      if (seen.has(place)) continue;
      seen.add(place);
      object[KEY] = { deep: 1 };
      const told = unstated(design);
      delete object[KEY];
      assert.ok(
        told.some(
          ({ subject, why }) =>
            subject.includes(`.${KEY}`) ||
            // Said to be not known as a whole.
            (!why.startsWith('Nothing says') &&
              place.startsWith(
                subject.replaceAll(/:\w+/gu, '').split('=')[0]!,
              )),
        ),
        place,
      );
    }
  assert.ok(seen.size > 100, String(seen.size));
});

test('an unknown answer of a closed list, and an unknown shape, are not known either', () => {
  const change = (work: (design: Row) => void) => {
    const design = designOf(MADE_UP[1]!.patches());
    work(design);
    return [
      unstated(design)
        .map(({ subject }) => subject)
        .filter((one) => /moon|Moon/u.test(one)),
      checkConfig(design).types.get(entity('voyage')),
    ];
  };
  const machine = (design: Row) =>
    rows(design, 'stateMachines').find((one) =>
      String(one.machineId).endsWith('voyage'),
    )!;
  const place = 'stateMachines.transitions';
  assert.deepEqual(
    change((design) => {
      rows(machine(design), 'transitions')[0]!.meaning = 'moonrise';
    }),
    [[`${place}.meaning=moonrise`], 'notKnown'],
  );
  assert.deepEqual(
    change((design) => {
      rows(machine(design), 'transitions')[0]!.conditions = [
        { kind: 'moonIsFull', otherwise: 'refuse' },
      ];
    }),
    [[`${place}.conditions:moonIsFull`], 'notKnown'],
  );
  // The same key is known in one kind of condition, and new in another.
  const [stays] = unstated(
    ((design: Row) => {
      rows(machine(design), 'transitions')[0]!.conditions = [
        { kind: 'textGiven', fieldId: field('voyage_name'), whenNone: 'allow' },
      ];
      return design;
    })(designOf(MADE_UP[1]!.patches())),
  ).filter(({ subject }) => subject.includes('textGiven'));
  assert.equal(stays!.subject, `${place}.conditions:textGiven.whenNone`);
});

/** One row at least of what the small designs have not. It need not compile:
 * it is only watched which of its keys are read. */
function everyKey(): Row {
  const design = structuredClone(madeUpDesign());
  const put = (section: string, ...more: Row[]) => {
    design[section] = [...rows(design, section), ...more];
  };
  const [first, name] = [field('boat_name'), field('trip_name')];
  put('derivedDecimals', {
    ...{ fieldId: first, entityId: entity('boat') },
    pricing: { amountOffFieldId: first, percentOffFieldId: first },
  });
  put('dateTimeFields', {
    ...{ entityId: entity('trip'), fieldId: name },
    zoneSource: { kind: 'companyBusinessCalendar' },
  });
  put('derivedTotals', { fieldId: first });
  put('rollups', {
    ...{ fieldId: first, relationId: relation('trip_boat') },
    ...{ operator: 'count', maximumLines: 5 },
  });
  put('calculatedDisplayFields', { fieldId: first });
  put('logicalFields', { fieldId: first, allowedValues: ['one'] });
  const trip = rows(design, 'stateMachines').find((one) =>
    String(one.machineId).endsWith('custom_trip'),
  )!;
  const [leave, back] = rows(trip, 'transitions');
  trip.stateField = { kind: 'derivedStateField', fieldId: id('derived.trip') };
  const boat = relation('trip_boat');
  leave!.linkedSteps = [
    ...rows(leave, 'linkedSteps'),
    {
      ...{ stepId: 'one', operationId: operation('boat_update') },
      ...{ operationKind: 'action', relationId: boat, whenLinkEmpty: 'stop' },
      setField: { fieldId: first, value: { kind: 'field', fieldId: name } },
    },
    {
      ...{ stepId: 'two', operationId: operation('boat_update') },
      ...{ operationKind: 'action', whenLinkEmpty: 'stop', madeBy: 'one' },
    },
  ];
  const at = [id('state.custom_boat_moored')];
  const kinds: Row[] = [
    { kind: 'linkedIn', relationId: boat, stateIds: at },
    { kind: 'linesIn', relationId: boat, fieldId: name, values: at },
    { kind: 'textGiven', fieldId: name },
    { kind: 'countedInFull', measureId: id('measure.trip') },
    { kind: 'noOther', fieldIds: [name], relationIds: [boat], stateIds: at },
    { kind: 'linksAgree', relationId: boat, theirRelationId: boat },
    { kind: 'linkedActive', relationId: boat },
    { kind: 'linkedHereIn', relationId: boat, stateIds: at },
    {
      ...{ kind: 'creditLimit', relationId: boat, limitFieldId: name },
      ...{ amount: { fieldId: name }, agreedStateIds: at },
    },
    ...['notBooked', 'partsTaken', 'partsBack', 'partsBilled'].map((kind) => ({
      kind,
    })),
    ...['clocksStopped', 'billsPaid'].map((kind) => ({ kind })),
    { kind: 'hasLine', relationId: boat },
  ];
  leave!.conditions = kinds.map((one) => ({ ...one, otherwise: 'refuse' }));
  const keeper = { kind: 'role', roleKey: 'keeper' };
  const decider = { targetId: id('permission.custom_oil_order_approve_send') };
  const approve = (more: Row) => ({ decider, ...more });
  back!.approval = approve({
    steps: [{ approver: { ...keeper } }],
    lines: { approver: { ...keeper } },
    inOrder: {
      severalByOne: true,
      steps: [
        { approver: { ...keeper } },
        {
          approver: { ...keeper },
          when: { ...V, kind: 'required', operand: own('trip_name') },
        },
      ],
    },
  });
  rows(
    rows(design, 'stateMachines').find((one) =>
      String(one.machineId).endsWith('custom_boat'),
    ),
    'transitions',
  )[0]!.approval = approve({ approver: { ...keeper } });
  rows(design, 'operations').find(
    ({ operationId }) => operationId === operation('trip_update'),
  )!.changeApproval = approve({
    approver: { ...keeper },
    whileIn: [{ targetId: id('state.custom_trip_out') }],
  });
  const [made] = rows(design, 'documentGenerations');
  made!.gateWhen = {
    facts: [
      { kind: 'choice', field: first, options: ['one'] },
      { kind: 'link', link: boat, is: 'filled' },
    ],
  };
  (made!.target as Row).perLine = { relationId: boat };
  put('documentGenerations', {
    ...{ operationId: operation('boat_create'), label: 'Bill it' },
    sourceEntityId: entity('boat'),
    target: { kind: 'credit', documentEntityId: entity('trip') },
  });
  put(
    'workflows',
    {
      ...{ workflowId: 'one', grants: { operations: [], proposes: [] } },
      trigger: { kind: 'recordCreated', recordTypeId: entity('boat') },
    },
    {
      ...{ workflowId: 'two', grants: { operations: [] } },
      trigger: {
        ...{ kind: 'recordTransitioned', recordTypeId: entity('boat') },
        toStateId: at[0],
      },
    },
  );
  put('documentEmails', {
    ...{ entityId: entity('boat'), templateId: 'a', customerRelationId: boat },
    final: { operationId: operation('boat_action_moor'), stateIds: at },
  });
  put('documentEmails', {
    ...{ entityId: entity('season'), templateId: 'b' },
    customerRelationId: boat,
  });
  put('createOnlyFields', { fieldId: first });
  // A bill with lines, money with an amount, and the use of one on the other.
  const season = field('season_name');
  const states = Object.fromEntries(
    ['open', 'partiallySettled', 'settled'].map((one) => [one, at[0]]),
  );
  const figures = Object.fromEntries(
    ['number', 'subtotal', 'total', 'applied', 'balance'].map((one) => [
      `${one}FieldId`,
      season,
    ]),
  );
  const paper = (type: string, side: string, more: Row) => {
    put('openItems', {
      ...{ ...figures, states, side, direction: 'payable' },
      ...{ entityId: entity(type), currencyFieldId: season },
      counterpartyRelationId: relation('sighting_season'),
      ...{ documentDateFieldId: season, ...more },
    });
    const kind = `northstar.ledger:role.${side === 'debit' ? 'expense' : 'cash'}`;
    put('openItemPostings', {
      openItemEntityId: entity(type),
      counterRole: {
        ...{ defaultRoleId: kind, allowedRoleIds: [kind] },
        ...(side === 'debit' ? { stockLines: { itemFieldId: season } } : {}),
      },
    });
  };
  const does = (name: string) => ({
    ...{ operationId: operation(name), transitionId: 'one' },
  });
  paper('season', 'debit', {
    lines: { relationId: relation('watch_season'), amountFieldId: season },
    ...{ issue: does('season_issue'), void: does('season_archive') },
  });
  paper('sighting', 'credit', {
    ...{ amountFieldId: season, issue: does('sighting_update') },
  });
  paper('voyage', 'credit', {
    ...{ amountFieldId: season, issue: does('voyage_update') },
    credits: { invoiceRelationId: relation('watch_season') },
  });
  put('operations', {
    ...{ operationId: operation('report_use'), label: 'Use it' },
    effect: {
      kind: 'registeredCapabilityEffect',
      capability: { targetId: 'northstar.openitem:capability.open_item_apply' },
    },
  });
  const tripName = field('trip_name');
  put('operations', {
    ...{ operationId: operation('season_issue'), label: 'Issue' },
    effect: { kind: 'registeredCapabilityEffect', capability: {} },
  });
  put('operations', {
    ...{ operationId: operation('trip_send'), label: 'Send back' },
    effect: { kind: 'registeredCapabilityEffect', capability: {} },
    documentPosting: {
      ...{
        effect: 'sendBack',
        options: {},
        header: { entity: entity('trip') },
      },
      ...{ receiveOperation: operation('trip_unload') },
      ...{ state: { from: at[0], to: at[0] } },
      roles: { effectiveAt: first, originalReceipt: boat },
      lines: { relation: boat, originalLine: boat, quantity: tripName },
    },
  });
  put('operations', {
    ...{ operationId: operation('trip_unload'), label: 'Unload' },
    effect: { kind: 'registeredCapabilityEffect', capability: {} },
    documentPosting: {
      ...{ effect: 'receive', options: {}, header: { entity: entity('boat') } },
      ...{ lines: { relation: boat }, state: { from: at[0], to: at[0] } },
      roles: {
        ...{ effectiveAt: first, quantity: tripName, unit: tripName },
        ...{ item: boat, location: boat, costObject: boat },
        ...{ trackingNumber: tripName, unitCost: tripName, currency: first },
      },
    },
  });
  put('openItemApplications', {
    ...{ entityId: entity('report'), amountFieldId: field('report_name') },
    sourceRelationId: relation('report_sighting'),
    targetRelationId: relation('watch_season'),
    applyOperationId: operation('report_use'),
    unapplyOperationId: operation('report_archive'),
  });
  put('documentGenerations', {
    ...{ operationId: operation('boat_update'), label: 'Bill them' },
    sourceEntityId: entity('boat'),
    target: {
      ...{ kind: 'bill', documentEntityId: entity('season') },
      ...{ counterpartyRelationId: boat, currency: { fieldId: first } },
      lines: {
        ...{ kind: 'relation', relationId: boat, amountFieldId: name },
        ...{
          copy: [{ from: name, to: name }],
          words: {
            toFieldId: season,
            ownFieldId: name,
            link: { relationId: boat },
          },
        },
        lock: 'notIssued',
      },
      ...{ earned: { kind: 'field', fieldId: name }, draftNameFieldId: season },
    },
  });
  put('progressLinks', { measureId: id('measure.trip') });
  const [wick] = rows(design, 'logicBlocks');
  const other = structuredClone(wick!);
  other.logicBlockId = 'another';
  rows(rows(other, 'uses')[0], 'sets')[0]!.fieldId = field('wick_hours');
  put('logicBlocks', other);
  put('formulaRules', {
    ...{ message: 'Both.', effect: 'refuse' },
    boundOperationIds: [operation('wick_create')],
    predicate: {
      ...{ ...V, kind: 'all' },
      terms: ['wick_hours', 'wick_length'].map((one) => ({
        ...{ ...V, kind: 'required', operand: own(one) },
      })),
    },
  });
  const readsOf = (block: Row) => {
    const [use] = rows(block, 'uses');
    const reads = rows(use, 'inputs').map(({ fieldId }) => String(fieldId));
    return { ...{ reads, needs: reads }, asksYes: false };
  };
  rows(other, 'outputs').push({ key: 'note', label: 'Note', type: 'text' });
  rows(rows(other, 'uses')[0], 'sets').push({
    ...{ port: 'note', fieldId: field('wick_name'), when: 'always' },
  });
  other.ring = {
    ...{ ...readsOf(other), refuses: [] },
    answers: {
      length: { kind: 'oneOf', values: ['a'] },
      note: { kind: 'text', most: 9, empty: true },
    },
  };
  rows(rows(wick, 'uses')[0], 'sets')[0]!.decimals = 2;
  rows(wick, 'outputs').push({ key: 'why', label: 'Why not', type: 'text' });
  wick!.ring = {
    ...{ ...readsOf(wick!), reasonPort: 'why' },
    answers: {
      length: { kind: 'between', least: 0, most: 9 },
    },
    refuses: [
      {
        ...{ reason: 'a', says: 'No.' },
        helps: { kind: 'act', actId: operation('wick_update') },
      },
      {
        ...{ reason: 'b', says: 'No.' },
        helps: { kind: 'change', fieldIds: [field('wick_hours')] },
      },
    ],
  };
  // RING-1: a workflow that states what it fills in, and for what it waits.
  const starts = operation('wick_create');
  put('workflows', {
    ...{ workflowId: 'states-itself', trigger: 'goodsReceiptPosted' },
    grants: {
      ...{ operations: [starts], proposes: [] },
      states: {
        fills: [{ act: starts, always: [], perhaps: [field('wick_hours')] }],
        waits: [{ for: 'answer', atMostDays: 3, untilDay: true }],
      },
    },
  });
  return design;
}
/** Named by two blocks in one shape: a rule's steps are copied whole into the
 * action's own (`mergedSteps`), and read there. */
const COPIED = /^\.logicBlocks\.uses\.proposes\.steps\.step\./u;

/** SAY-FLOW: buttons that make records in every way, each list with all that a
 * list can say. */
const lamps = (): Row => {
  const design = structuredClone(
    designOf([
      ...[...stamped(), ...eachLine(), ...whatIsShort(), ...oneOfItsOwn()],
      ...[...eachLinked(true), ...undone(), ...movedLines()],
      ...gathered(true, {
        copy: [
          {
            from: field('wick_trip_name'),
            to: field('trip_bills_lines_item'),
          },
        ],
        words: undefined,
      }),
    ]),
  );
  const list = (one: string) => relation(`lamp_list_${one}`);
  const plan = rows(design, 'documentGenerations')
    .map((one) => one.target as Row)
    .find(({ moreLines }) => moreLines !== undefined)!;
  const more = rows(plan, 'moreLines')[0]!;
  const who = rows(more, 'map')[0]!;
  const answers = () => [{ from: 'one', to: 'other' }];
  Object.assign(rows(plan.lines, 'map')[0]!, { options: answers() });
  Object.assign(who, { options: answers() });
  Object.assign(more, {
    backLinkRelationId: list('hands_parent'),
    shortfall: {
      ...{ neededFieldId: who.from, haveFieldId: who.from },
      toFieldId: who.to,
    },
  });
  return design;
};

/** Workflows by every start that is stated. */
const started = (): Row => {
  const design = flowRelease(stoves()).authored;
  return {
    ...design,
    workflows: [
      ...[
        ...[created, comesTo('cold'), isDue, isHot],
        // A date with its time tells its unit too.
        { ...isDue, fieldContract: { logicalType: 'dateTime' } },
      ].map((trigger, at) => saved(notes(`note-${String(at)}`, trigger, true))),
      saved(asksFor('cool-it', COOL, { read: true })),
    ],
  };
};

test('what is read is named, and what is named as read is read', () => {
  const tree = namedKeys();
  const read = new Set<unknown>();
  const unnamed = new Set<string>();
  for (const design of [
    ...[everyKey(), madeUpDesign(), takenDesign(), dealsDesign(), listDesign()],
    // SAY-LEDGER: rules that book, one that ended, and a journal that repeats.
    ...[ledgerDesign(wages(), splits(), ended()), repeating()],
    designOf([...oilPapers(), ...oilCredits()]),
    ...[lamps(), started()],
    designOf(gathered()),
    designOf(inWords('link')),
    ...PAIRS.filter(({ key }) =>
      /^(?:01|04|11|12|13|14|18|25|33) /u.test(key),
    ).map(({ wrong }) => wrong()[0]),
    PAIRS.find(({ key }) => key.startsWith('08'))!.right()[0],
    ...[...ORDINARY, ...REST].map(({ right }) => right()[0]),
    withButtons(),
    marked(),
    ...[ALONE.buttonLines, ALONE.fillTable].map(({ wrong }) =>
      designOf(wrong.patches()),
    ),
    everyStart(),
    // CHECK-JOIN-1: buttons that look at what is lent, and at a clock.
    ...[outing(), errand()],
    // What is booked is written by its own changes, all of them together.
    ...[
      ...[beaconVoyage({ release: true }), datedWatch()],
      ...[shifts(), errands(), fullWatch(), ratedShifts()],
      // PICK-1: what is not asked when it is booked.
      [
        ...lampWatch(),
        choose('watch', { begins: 'now', length: { count: 3, unit: 'days' } }),
      ],
    ].map(bookingDesign),
    // Records that end while somebody is clocked in, or that move what they have.
    ...[readerDesign('ending'), readerDesign('moved')],
  ]) {
    const { design: seen, reading } = watched(design, tree);
    // The walk reads too: whatever a block hands on, and what is its own.
    checkConfig(seen);
    for (const one of reading.nodes) read.add(one);
    for (const one of reading.unnamed) unnamed.add(one);
  }
  assert.deepEqual([...unnamed], []);
  const never = configBlocks().flatMap(({ block }) =>
    [...namedBy(tree, block)].flatMap(([place, node]) =>
      read.has(node) || COPIED.test(place) ? [] : [`${block}: ${place}`],
    ),
  );
  assert.deepEqual(never, []);
});

test('a block that reads a key and does not name it is caught, and one that names a key it does not read', () => {
  const caught = (reads: string, uses: string) => {
    registerConfigBlock({
      block: 'moon',
      reads: { moonPhases: reads },
      states: (design) => {
        for (const one of rows(design, 'moonPhases')) void one[uses];
        return {};
      },
    });
    try {
      const tree = namedKeys();
      const { design, reading } = watched(
        { ...madeUpDesign(), moonPhases: [{ full: 1, empty: 2 }] },
        tree,
      );
      checkConfig(design);
      return [
        [...reading.unnamed],
        [...namedBy(tree, 'moon')].flatMap(([place, node]) =>
          reading.nodes.has(node) ? [] : [place],
        ),
      ];
    } finally {
      dropConfigBlock('moon');
    }
  };
  assert.deepEqual(caught('full', 'full'), [[], []]);
  assert.deepEqual(caught('full', 'empty'), [
    ['.moonPhases.empty'],
    ['.moonPhases.full'],
  ]);
});
