import assert from 'node:assert/strict';
import { readFileSync, globSync } from 'node:fs';
import test from 'node:test';

import {
  kindTitle,
  runStaffKindsCommand,
  staffKindsRequest,
} from '../../apps/api/src/staff-open-kinds.js';
import { StaffServicesRefusal } from '../../apps/api/src/staff-services.js';
import {
  CUSTOMIZATION_PATCH_KINDS,
  type CustomizationPatch,
} from '../../packages/customization/src/patch.js';
import {
  everyKindOpened,
  isReviewedPart,
  mayLoosenApproval,
  openedKinds,
  PARTS_AFTER_OWN_REVIEW,
  partWaits,
  readyFormMember,
  STAFF_ACTS_OPENABLE,
  REVIEWED_PARTS,
  STAFF_FORM_KINDS,
  STAFF_KINDS_AFTER_OWN_REVIEW,
  STAFF_KINDS_NEVER_OPENED,
  STAFF_KINDS_OPEN_FROM_START,
  STAFF_KINDS_OPENABLE,
  STAFF_KINDS_WITH_TRIPS,
  STAFF_PARTS_CLOSED,
  staffReviewAdmits,
  staffEndingMemberAdmitted,
  staffReturningPartsAdmitted,
  holdsClosedPart,
  treesOnlyAdded,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  enginePart,
  engineParts,
} from '../../packages/canonical-model/src/engine-parts.js';
import { STEP_CATALOG } from '../../packages/canonical-model/src/step-catalog.js';
import { applyChain, authoredWith } from '../helpers/change-history-fixture.js';
import { lastFunctionText } from '../helpers/last-function-text.js';
import { patchFieldNames } from '../helpers/patch-field-names.js';
import {
  entity,
  shoreTypes,
  WHERE_IT_IS,
} from '../helpers/record-tree-types.js';
import { pageOfType, treeOn, treesByHand } from '../helpers/tree-by-hand.js';

const RULING = "the owner's yes of 2026-12-23, Q1";

const partsClosed = (kind: string) =>
  Object.values(STAFF_PARTS_CLOSED).flatMap((kinds) => kinds[kind] ?? []);

test('every change kind is openable, waits for its own review or is never opened, and SQL holds the same closed list', () => {
  assert.deepEqual(
    [
      ...STAFF_KINDS_OPENABLE,
      ...STAFF_KINDS_AFTER_OWN_REVIEW,
      ...STAFF_KINDS_NEVER_OPENED,
    ].sort(),
    [...CUSTOMIZATION_PATCH_KINDS].sort(),
    'a new change kind must be put on one of the three lists',
  );
  const list = /kind=ANY\(ARRAY\[([^\]]*)\]\)\) IS NOT FALSE/u.exec(
    lastFunctionText('north_star_internal.staff_kind_never_opened'),
  );
  assert.deepEqual(
    [...list![1]!.matchAll(/'(\w+)'/gu)].map((m) => m[1]).sort(),
    [...STAFF_KINDS_NEVER_OPENED].sort(),
  );
});

test('every field of every kind that may ever open has an answer, open or closed', () => {
  const answered = JSON.parse(
    readFileSync('test/helpers/staff-kind-fields.json', 'utf8'),
  ) as Record<string, string>;
  const fields = patchFieldNames();
  const kinds = [...STAFF_KINDS_OPENABLE, ...STAFF_KINDS_AFTER_OWN_REVIEW];
  assert.deepEqual(Object.keys(answered).sort(), [...kinds].sort());
  for (const kind of kinds) {
    const known = [...answered[kind]!.split(' '), ...partsClosed(kind)];
    const held = fields.get(kind)!;
    assert.deepEqual(
      held.filter((name) => !known.includes(name)),
      [],
      `${kind} has a field nobody ruled on. Does it post, move money or stock, book, change who may do what, end or make a customer link, choose a tax, start something by itself or reach the network? Then STAFF_PARTS_CLOSED and staff_member_closed_part; else staff-kind-fields.json`,
    );
    assert.deepEqual(
      known.filter((name) => !held.includes(name)),
      [],
      `${kind} no longer has a field that was ruled on`,
    );
  }
});

// OPEN-MORE-1: what nobody has to type a word for. Its list stands in the
// database; a kind that waits for its review, or never opens, is not on it.
test('what is open from the first day is one list, the same in SQL, of reviewed kinds alone', () => {
  const body = lastFunctionText('north_star_internal.staff_open_change_kinds');
  const list = (name: string) =>
    [
      ...new RegExp(
        `${name}\\(change_kind\\) AS \\(SELECT unnest\\(ARRAY\\[([^\\]]*)\\]`,
        'u',
      )
        .exec(body)![1]!
        .matchAll(/'(\w+)'/gu),
    ].map((m) => m[1]);
  assert.deepEqual(list('from_start'), [...STAFF_KINDS_OPEN_FROM_START]);
  assert.deepEqual(
    [...STAFF_KINDS_OPEN_FROM_START],
    [
      'declareOtherNames',
      'declareLinkLater',
      'declareChangeHistory',
      'declareRecordTree',
    ],
    'another kind from the first day: who said yes to it, and was it read?',
  );
  for (const kind of STAFF_KINDS_OPEN_FROM_START)
    assert.ok(STAFF_KINDS_OPENABLE.includes(kind), kind);
  // What the buttons for trips stand on goes by their words, in both.
  assert.deepEqual(list('with_trips'), [...STAFF_KINDS_WITH_TRIPS.kinds]);
  assert.deepEqual(
    [
      ...body
        .split('with_trips')[1]!
        .split(' IN (')[1]!
        .split(')')[0]!
        .matchAll(/'(\w+)'/gu),
    ].map((m) => m[1]),
    [...STAFF_KINDS_WITH_TRIPS.words],
  );
  for (const kind of STAFF_KINDS_WITH_TRIPS.kinds)
    for (const mode of ['open-kinds', 'close-kinds'] as const)
      assert.throws(
        () => staffKindsRequest(mode, ['--ruling', RULING, kind]),
        /has no word of its own/u,
        kind,
      );
});

test('with a tree of records only that part of a page opens, and with a word for trips only the times and links of a set', () => {
  const tree = 'northstar.tree:source.custom_where_it_is';
  const part = (...sources: string[]) => ({
    kind: 'placePart',
    part: { entries: sources.map((source) => ({ source })) },
  });
  const page = (...edits: object[]) => ({ kind: 'addLayoutRevision', edits });
  const asks = (names: string[], ...members: object[]) =>
    everyKindOpened(
      (members.length === 1
        ? members[0]
        : { kind: 'changeSet', patches: members }) as CustomizationPatch,
      openedKinds(names),
    );
  const TREE = ['declareRecordTree'];
  const first = { kind: 'arrangeParts' };
  const own = 'northstar.history:source.changes';
  assert.equal(asks(TREE, page(part(tree))), true);
  assert.equal(
    asks(TREE, page(first, part(own), { kind: 'move' }, part(tree))),
    true,
    'what stood on the page by itself may not go along',
  );
  assert.equal(asks([], page(part(tree))), false);
  for (const closed of [
    page(part(own)),
    page(part(tree, own)),
    page(part(tree), part(own)),
    page(first, part(own)),
    page(first, part(tree), part('northstar.ledger:source.accounts')),
    page(part(tree), { kind: 'move' }),
    page(first, part(tree), { kind: 'removePart' }),
    page(part(tree), { kind: 'rename' }),
  ])
    assert.equal(asks(TREE, closed), false, JSON.stringify(closed));
  // A total from below in a view: no column of another engine, no new list, and
  // not what the books hold as cost.
  const sum = 'northstar.under:figure.custom_where.custom_cabin';
  const view = (columns: string[], more: object = {}) => ({
    kind: 'saveListView',
    written: { columns: columns.map((columnId) => ({ columnId })), ...more },
  });
  const VIEWS = ['saveListView', ...TREE];
  for (const open of [
    `${sum}.of.custom_room`,
    `${sum}.hours`,
    `${sum}.of.cost`,
  ])
    assert.equal(asks(VIEWS, view([open], { page: 50 })), true, open);
  for (const closed of [
    view([`${sum}.cost`]),
    view([`${sum}.cost.currency`]),
    view([`${sum}.hours`, 'northstar.time:figure.hours']),
    view([`${sum}.hours`], { query: 'x' }),
    view([]),
    { ...view([`${sum}.hours`]), totals: ['a'] },
  ])
    assert.equal(asks(VIEWS, closed), false, JSON.stringify(closed));
  assert.equal(asks(['saveListView'], view([`${sum}.hours`])), false);
  assert.equal(asks(TREE, view([`${sum}.hours`])), false);
  const set = (choices: object, more: object = {}) => ({
    kind: 'declareBookingSet',
    choices,
    ...more,
  });
  const both = set({ times: true, links: [{}] });
  // As the database hands them out: the kind with its word.
  for (const word of STAFF_KINDS_WITH_TRIPS.words)
    assert.equal(asks([word, 'declareBookingSet'], both), true, word);
  assert.equal(asks(['declareBookingSet'], both), false);
  assert.equal(asks(['fitIn'], both), false);
  assert.equal(
    asks(['fitIn', 'declareBookingSet'], set({ deep: { times: true } })),
    false,
  );
  // And what was asked for and not to be had stays shut beside “Changes”.
  const changes = { kind: 'declareChangeHistory', show: true };
  assert.equal(asks(['declareChangeHistory'], changes), true);
  assert.equal(
    asks(['declareChangeHistory'], { ...changes, of: 'askedShort' }),
    false,
  );
});

// The shape of a change does not tell what else stood on its page: the draft and
// the staff worker ask the design.
test('a tree takes no other part off its page, also in a change made by hand', () => {
  const opened = openedKinds(['declareRecordTree']);
  // Two parts stand on each page by themselves.
  const live = authoredWith([
    ...shoreTypes(),
    WHERE_IT_IS,
    ...['cabin', 'nook'].flatMap((type) => [
      { kind: 'declareChangeHistory', entity: entity(type), show: true },
      { kind: 'declareOtherNames', entity: entity(type), names: 'on' },
    ]),
  ]);
  const asks = (change: object, design: unknown = live) =>
    treesOnlyAdded(change as CustomizationPatch, opened, design);
  const after = (change: object, design = live) => {
    const applied = applyChain([change as Record<string, unknown>], design);
    assert.ok(applied.status === 'applied', JSON.stringify(applied));
    return applied.authored as Record<string, unknown>;
  };
  for (const type of ['cabin', 'nook']) {
    const first = treeOn(pageOfType(live, type));
    assert.equal(asks(first), true, `what the form writes is shut: ${type}`);
    const arranged = after(first);
    const next = treeOn(pageOfType(arranged, type));
    assert.equal(next.edits.length, 1);
    assert.equal(asks(next, arranged), true, 'an arranged page takes no tree');
    for (const design of [live, arranged])
      for (const [way, change] of Object.entries(
        treesByHand(pageOfType(design, type)),
      )) {
        // Nothing else in the program stops it.
        after(change, design);
        assert.equal(everyKindOpened(change, opened), true, way);
        assert.equal(asks(change, design), false, `it was let through: ${way}`);
      }
    // Made on another design than the live one, and behind another change.
    assert.equal(asks(first, arranged), false);
    assert.equal(asks({ kind: 'changeSet', patches: [first] }), false);
  }
  // A page with a table: its parts are put in their places among its members.
  const tabled = after({
    kind: 'addLineTable',
    entity: entity('cabin'),
    label: 'Cabin doors',
    fields: [{ label: 'Door', type: 'text', required: true }],
  });
  const page = pageOfType(tabled, 'cabin');
  assert.ok(page.body.blocks.some(({ kind }) => kind === 'children'));
  const whole = treeOn(page);
  assert.ok(whole.edits.some(({ kind }) => kind === 'move'));
  assert.equal(asks(whole, tabled), true, 'a page with a table takes no tree');
  const edits = whole.edits.filter(({ kind }) => kind !== 'move');
  const out = 'parts out of their places';
  assert.equal(asks({ ...whole, edits }, tabled), false, out);
  // What is no tree on a page is not asked here.
  assert.equal(asks({ kind: 'addField' }), true);
});

// CALENDAR-SET-1: an act of an engine that opens by its own name, and it alone.
test('one act behind a button opens by its name, the same in SQL, and nothing else with it', () => {
  const body = lastFunctionText('north_star_internal.staff_act_opened');
  assert.deepEqual(
    [
      ...body
        .split('ARRAY[')[1]!
        .split(']')[0]!
        .matchAll(/'(\w+)'/gu),
    ].map((m) => m[1]),
    [...STAFF_ACTS_OPENABLE],
  );
  const button = (action: string, more: object = {}) => ({
    kind: 'addPopupActionRevision',
    target: { kind: 'engineAction', action },
    ...more,
  });
  const open = (names: string[], ...members: object[]) =>
    everyKindOpened(
      (members.length === 1
        ? members[0]
        : { kind: 'changeSet', patches: members }) as CustomizationPatch,
      openedKinds(names),
    );
  // OPEN-FOUR-1: each of the six by its own name, and by no other's.
  assert.deepEqual(
    [...STAFF_ACTS_OPENABLE],
    [
      'setCalendar',
      'fitIn',
      'bookNewTimes',
      'planDay',
      'addStock',
      'takeOffStock',
    ],
    'another act: who said yes to it by name?',
  );
  for (const act of STAFF_ACTS_OPENABLE) {
    const name = [act];
    assert.equal(open(name, button(act)), true);
    assert.equal(open([], button(act)), false);
    assert.equal(
      open(['addPopupActionRevision'], button(act)),
      false,
      'opened with every other button',
    );
    for (const other of [
      button('addAiLimit'),
      button('countLine'),
      ...STAFF_ACTS_OPENABLE.filter((one) => one !== act).map((one) =>
        button(one),
      ),
      button(act, { scan: true }),
      button(act, { more: { kind: 'workflowStart' } }),
      { kind: 'addPopupActionRevision', target: { kind: 'task' } },
      { kind: 'addField' },
      { kind: 'declarePlacePlan' },
      { kind: 'declareBookingSet', times: true },
    ]) {
      assert.equal(open(name, other), false, JSON.stringify(other));
      assert.equal(open(name, button(act), other), false);
    }
  }
});

// OPEN-FOUR-1: a press of a person. No workflow, app or assistant does or
// prepares one of the three by itself.
test('the three acts on trips are a person’s own press', () => {
  for (const act of ['fitIn', 'bookNewTimes', 'planDay'] as const) {
    const entry = STEP_CATALOG[act] as object;
    assert.ok(!('workflowMayPrepare' in entry), act);
    assert.ok(!('byAssistant' in entry), act);
    assert.ok('notAStep' in entry, act);
  }
});

// PART-OPEN-1: the yes to the kind is a yes to the parts that were read, no more.
test('every part of an engine was reviewed for the real sign-in, act by act, or waits', () => {
  const known = engineParts().filter(
    ({ partId }) => !PARTS_AFTER_OWN_REVIEW.includes(partId),
  );
  assert.deepEqual(
    Object.fromEntries(
      known.map(({ partId, acts = [], lists = [] }) => [
        partId,
        { acts: [...acts], ...(lists.length && { lists: [...lists] }) },
      ]),
    ),
    REVIEWED_PARTS,
    'a new part, act or list of a part: does it post, pay, book, move stock, give access or reach the network? Read it for the real sign-in and name it in REVIEWED_PARTS, or put the part in PARTS_AFTER_OWN_REVIEW',
  );
  // What a part brings beside its own acts and lists was read as well: buttons
  // of another part, pages, statements.
  const read = Object.values(REVIEWED_PARTS).flatMap(({ acts }) => acts);
  for (const { partId, needs = [] } of known)
    for (const act of needs)
      assert.ok(
        read.includes(act),
        `${partId} brings ${act}, which nobody read`,
      );
  assert.deepEqual(
    known
      .filter(({ pages, statements }) => pages || statements)
      .map(({ partId }) => partId),
    ['northstar.ledger:part.books'],
    'another part brings pages or statements: read them for the real sign-in',
  );
  const open = (...parts: string[]) => {
    const members = parts.map((part) => ({
      kind: 'declareEnginePart',
      part,
      page: 'p',
      show: true,
    }));
    return everyKindOpened(
      (members.length === 1
        ? members[0]
        : { kind: 'changeSet', patches: members }) as CustomizationPatch,
      openedKinds(['declareEnginePart']),
    );
  };
  const [bank, books] = [
    'northstar.ledger:part.bank',
    'northstar.ledger:part.books',
  ];
  assert.equal(open(bank), true);
  const registered = enginePart(bank)! as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries({
    width: 'company',
    finishes: ['depositReceipts'],
    open: 'held',
    answers: { question: 'tracking', is: 'pieces' },
    stops: ['held'],
  })) {
    assert.ok(!Object.hasOwn(registered, key), key);
    try {
      registered[key] = value;
      assert.equal(open(bank), false, 'a changed registration opened ' + key);
      assert.equal(open(books, bank), false, 'a set opened ' + key);
      assert.equal(open(books), true);
    } finally {
      delete registered[key];
    }
  }
  assert.equal(open(bank, books), true);
  for (const other of ['northstar.ledger:part.later', 'constructor']) {
    assert.equal(isReviewedPart(other), false);
    assert.equal(open(other), false, 'a part nobody read is open');
    assert.equal(open(bank, other), false);
  }
  // OPEN-FOUR-1: the owner's yes of 31 December 2026 is to these six, with the
  // buttons they had that day. Registered now: a seventh, and one button more in
  // one of the six. Both are shut by themselves, though the kind is open.
  assert.equal(Object.keys(REVIEWED_PARTS).length, 6);
  for (const partId of PARTS_AFTER_OWN_REVIEW) {
    assert.ok(enginePart(partId), partId);
    assert.equal(open(partId), false, 'a seventh part is open');
    assert.equal(open(bank, partId), false);
  }
  const listed = enginePart(bank)! as { acts?: readonly string[] };
  const { acts } = listed;
  try {
    listed.acts = [...acts!, 'payByItself'];
    assert.equal(open(bank), false, 'a new button of a part is open');
    assert.equal(open(books), true);
  } finally {
    listed.acts = acts!;
  }
  assert.equal(open(bank), true);
});

test('a ready form writes the same kinds in the worker and in SQL, and never a part that waits for its review', () => {
  const body = lastFunctionText('north_star_internal.staff_form_set_member');
  const list = /=ANY\(ARRAY\[([^\]]*)\]\)/u.exec(body)![1]!;
  assert.deepEqual(
    [...list.matchAll(/'(\w+)'/gu)].map((m) => m[1]).sort(),
    [...STAFF_FORM_KINDS].sort(),
  );
  assert.deepEqual(
    [...body.split('ELSE')[0]!.matchAll(/WHEN '(\w+)'/gu)].map((m) => m[1]),
    [
      'guardMove',
      'addDocumentField',
      'addBookingSlotTasks',
      'declareStockCosts',
    ],
    'SQL asks for the shape of another kind',
  );
  const member = (kind: string, more: object = {}) =>
    readyFormMember({ kind, ...more } as never);
  const tasks = (choices: object) => member('addBookingSlotTasks', { choices });
  assert.equal(tasks({ exchange: {} }), true);
  assert.equal(tasks({ stock: {} }), true);
  // BATCH-268: each has a tick of its own in Customize, none for a signed-in owner.
  assert.equal(tasks({ corrections: {} }), false, 'corrections are taken');
  assert.equal(tasks({ dates: {} }), false, 'dates are taken');
  assert.equal(tasks({ exchange: null }), false);
  assert.equal(
    member('declarePreparedBills', { prepare: 'whenDue' }),
    false,
    'drafts that prepare themselves are taken',
  );
  assert.equal(member('declareStockCosts'), true);
  assert.equal(
    member('declareStockCosts', { billPrice: true }),
    false,
    'a bill at another price is taken',
  );
  assert.equal(
    member('declareStockCosts', { refused: true }),
    false,
    'refused goods are taken',
  );
  assert.equal(member('guardMove', { requires: { kind: 'signed' } }), true);
  assert.equal(member('guardMove', { requires: { kind: 'linkedIn' } }), false);
  assert.equal(member('addDocumentField', { type: 'signature' }), true);
  assert.equal(member('addDocumentField', { type: 'text' }), false);
  assert.equal(member('bindRatePlan'), true);
});

test('prices that differ wait for a name of their own in a price rule set, and what no form writes for none', () => {
  const rule = (more: object, plan: object = {}) => ({
    kind: 'changeSet',
    patches: [
      { kind: 'addRatePlanVersion', ratePlan: plan },
      { kind: 'bindRatePlan', ...more },
    ],
  });
  const waits = (change: object, ...names: string[]) =>
    partWaits(change, openedKinds(names));
  assert.equal(waits(rule({})), false, 'a price rule without them waits');
  const differs = rule({ pricedBy: { item: {} } });
  assert.equal(waits(differs), true, 'prices that differ are taken unopened');
  assert.equal(waits(differs, 'pricedBy'), false);
  const filled = rule({ pricedBy: { item: {}, gaps: 'fromList' } });
  assert.equal(
    waits(filled, 'pricedBy'),
    true,
    'a left-out price is filled unopened',
  );
  assert.equal(waits(filled, 'pricedBy', 'fillGaps'), false);
  // REPEAT-BILL-1 and HIRE-CORRECT-1: no name opens these inside a set.
  const all = ['pricedBy', 'fillGaps', 'approvalStock'];
  assert.equal(
    waits(rule({}, { drafts: { prepared: 'whenDue' } }), ...all),
    true,
  );
  // SEVERAL-UNITS-1: a line billed with its record, whatever else is open.
  assert.equal(waits(rule({ within: { record: 'r' } }), ...all), true);
  assert.equal(waits(rule({}, { drafts: { within: {} } }), ...all), true);
  // RHYTHM-CUSTOMER-1: how often is billed as a customer or a record says.
  assert.equal(waits(rule({ rhythm: {} }), ...all), true);
  assert.equal(waits(rule({}, { bindings: { rhythm: {} } }), ...all), true);
  assert.equal(waits(rule({}, { schedule: { closingDay: 5 } }), ...all), true);
  // FEE-AT-28-1: a fee charged once that goes with the first bill of its time.
  assert.equal(
    waits(rule({}, { schedule: { orWith: 'firstTimeBill' } }), ...all),
    true,
    'a fee that goes with its time is taken',
  );
  // CLOCK-FIX-1: only "Correct time" writes the credit button of its time.
  // START-UNDO-1: one yes that calls off all that a press made.
  // FACTS-OF-DATES-1: when a button is there.
  // STAGE-BILLS-1: an agreed total, what waits, a difference, a deposit.
  for (const kind of [
    'correctedTime',
    'takeBack',
    'condition',
    'moveLines',
    'rules',
  ])
    assert.equal(
      waits(
        {
          kind: 'changeSet',
          patches: [{ kind: 'declareDocumentGeneration', target: { kind } }],
        },
        ...all,
      ),
      true,
      `a button of the kind ${kind} is taken`,
    );
  // SMALL-GAPS-275: what is still to bill of many records, on one list.
  assert.equal(
    waits(
      {
        kind: 'changeSet',
        patches: [
          {
            kind: 'declareDocumentGeneration',
            target: { kind: 'ready', button: 'b', states: ['s'] },
          },
        ],
      },
      ...all,
    ),
    true,
    'the list of what is ready to bill is taken',
  );
  // BATCH-276: a credit that lowers the account each of its lines was billed
  // to; line by line on one account it goes on as before.
  for (const [eachAccount, held] of [
    [{ eachAccount: true }, true],
    [{}, false],
  ] as const)
    assert.equal(
      waits(
        {
          kind: 'changeSet',
          patches: [
            {
              kind: 'declareOpenItem',
              creditsLines: { invoice: 'i', line: 'l', ...eachAccount },
            },
          ],
        },
        ...all,
      ),
      held,
      'a credit on the accounts of its lines',
    );
  for (const choice of [
    'corrections',
    'dates',
    'asks',
    'placeChanges',
    'losses',
    'byKind',
  ])
    assert.equal(
      waits(
        {
          kind: 'changeSet',
          patches: [
            {
              kind: 'addBookingSlotTasks',
              choices: { stock: {}, [choice]: {} },
            },
          ],
        },
        ...all,
      ),
      true,
      `${choice} are taken`,
    );
});

test('every field of the posting of a ready form has an answer: only months wait', () => {
  // The kind is never opened alone; the ready forms' sets hold it by its kind.
  const OPEN =
    'allowedRoleIds costObjectLink creditsInvoiceRelationId defaultRoleId direction entity itemFieldId lineChoosesAccount lineEntityId lineRoleFieldId orderAccountRelationId orderUnitPriceFieldId quantityFieldId receiptComparison receiptLink ruleId shape side stockLines supplierMoney';
  const names = new Set(
    patchFieldNames()
      .get('declareOpenItemPosting')!
      .map((name) => name.split('=')[0]!),
  );
  const waits = (name: string) =>
    partWaits(
      {
        kind: 'changeSet',
        patches: [{ kind: 'declareOpenItemPosting', [name]: 'x' }],
      },
      openedKinds(['declareOpenItemPosting', name]),
    );
  assert.deepEqual(
    [...names].filter(waits).sort(),
    // BILL-ACCOUNT-1: and lines that say their account. BILL-FIRST-1: a bill
    // compared with its arrival alone has a name of its own, below.
    [
      'arrivalAccountRelationId',
      'lineAccounts',
      'recognizeOverTime',
      'spreadCosts',
    ],
    'income or costs over months are taken inside a set',
  );
  assert.deepEqual(
    [...names].filter((name) => !waits(name)).sort(),
    OPEN.split(' '),
    'the posting has a field nobody ruled on',
  );
  const alone = {
    kind: 'changeSet',
    patches: [
      {
        kind: 'declareOpenItemPosting',
        receiptComparison: { arrivalAccountRelationId: 'x' },
      },
    ],
  };
  assert.equal(
    partWaits(
      alone,
      openedKinds(['declareOpenItemPosting', 'billArrivalAlone']),
    ),
    false,
  );
  // BILL-CONTROL-1: a supplier's money opens by its own name, not with the kind.
  assert.ok(
    partWaits(
      {
        kind: 'changeSet',
        patches: [{ kind: 'declareOpenItemPosting', supplierMoney: 'ahead' }],
      },
      openedKinds(['declareOpenItemPosting']),
    ),
  );
});

test('the walk reads a second object that looks like the first and differs further down', () => {
  // The parts of a parsed schema that the walk reads.
  const schema = (def: object) => ({ _zod: { def } });
  const object = (shape: object) => schema({ type: 'object', shape });
  const inner = (more: object) =>
    object({ rule: object({ name: schema({ type: 'string' }), ...more }) });
  assert.deepEqual(
    patchFieldNames(
      object({
        kind: schema({ type: 'literal', values: ['sample'] }),
        first: inner({}),
        second: schema({
          type: 'array',
          element: inner({
            paysOut: schema({ type: 'enum', entries: { now: 'now' } }),
          }),
        }),
      }),
    ).get('sample'),
    ['first', 'name', 'paysOut', 'paysOut=now', 'rule', 'second'],
  );
});

test('the worker and SQL close the same parts, at any depth and for every one of them', () => {
  const sql = lastFunctionText('north_star_internal.staff_member_closed_part');
  const listed = [
    ...sql.split(') closed(kind,part)')[0]!.matchAll(/\('(\w+)','([^']+)'\)/gu),
  ].map(([, kind, path]) => `${kind!} ${path!}`);
  const expected = CUSTOMIZATION_PATCH_KINDS.flatMap((kind) =>
    partsClosed(kind).map((part) => {
      const [field, value] = part.split('=');
      return `${kind} $.**.${field!}${value ? ` ? (@ == "${value}")` : ''}`;
    }),
  );
  assert.deepEqual(listed.sort(), expected.sort());
  for (const kind of CUSTOMIZATION_PATCH_KINDS)
    for (const part of partsClosed(kind)) {
      const [field, value] = part.split('=');
      // A part of an engine opens only once it was reviewed: one that was.
      const it = {
        kind,
        ...(kind === 'declareEnginePart' && {
          part: 'northstar.ledger:part.bank',
        }),
      };
      const deep = { ...it, a: [{ b: { [field!]: value ?? ['x'] } }] };
      const other = { ...it, a: [{ b: { [field! + '_']: value ?? ['x'] } }] };
      const opened = openedKinds([kind]);
      const admits = (change: unknown) =>
        everyKindOpened(change as CustomizationPatch, opened);
      assert.equal(admits(deep), false, `${kind} opens with ${part}`);
      assert.equal(
        admits({ kind: 'changeSet', patches: [deep] }),
        false,
        `a set opens with ${part} in ${kind}`,
      );
      assert.equal(admits(other), true, kind);
    }
});

test('what may get round a live approval is told from what cannot', () => {
  const live = {
    entities: [{ entityId: 'hire' }, { entityId: 'visit' }],
    operations: [
      {},
      { changeApproval: { whileIn: [{ targetId: 'quote.sent' }] } },
    ],
    stateMachines: [
      {
        entity: { targetId: 'quote' },
        states: [{ stateId: 'quote.sent' }],
        transitions: [{}],
      },
      { entity: { targetId: 'hire' }, transitions: [{}, { approval: {} }] },
      { entity: { targetId: 'visit' }, transitions: [{}] },
    ],
  };
  const extend = (entity: string) => ({ kind: 'extendLifecycle', entity });
  const approval = (entity: string, more: object) => ({
    kind: 'requireApproval',
    entity,
    ...more,
  });
  const set = (...patches: unknown[]) => ({ kind: 'changeSet', patches });
  for (const [change, asks] of [
    [extend('hire'), true],
    [extend('visit'), false],
    [extend('quote'), true],
    [set({ kind: 'addField' }, extend('hire')), true],
    [set(approval('hire', { required: false })), true],
    [set(approval('hire', { approver: {} })), true],
    [set(approval('hire', {})), false],
    [set(approval('made_here', { approver: {} })), false],
    // Alone, 0235's own clause asks it.
    [approval('hire', { required: false }), false],
  ] as const)
    assert.equal(
      mayLoosenApproval(change as unknown as CustomizationPatch, live),
      asks,
      JSON.stringify(change),
    );
});

test('with nothing opened a review admits exactly the kinds it admitted before', () => {
  const nothing = openedKinds([]);
  const admitted = (channel: string) =>
    CUSTOMIZATION_PATCH_KINDS.filter((kind) =>
      staffReviewAdmits({ channel, kind }, nothing),
    ).sort();
  assert.deepEqual(admitted('visualBuilder'), [
    'addField',
    'changeSet',
    'requireApproval',
    'saveStaffRole',
  ]);
  assert.deepEqual(admitted('conversationalAi'), [
    'changeSet',
    'requireApproval',
    'saveStaffRole',
  ]);
  assert.deepEqual(admitted('reviewedCode'), []);
});

test('an ending checks the channel and closed parts of each earlier change', () => {
  const admits = (kind: string, channel = 'visualBuilder', more = {}) =>
    staffEndingMemberAdmitted(
      channel,
      { kind, ...more } as Parameters<typeof staffEndingMemberAdmitted>[1],
      openedKinds(['saveListView']),
    );
  assert.ok(admits('saveStaffRole'));
  const role = { choices: ['closeMonth'] };
  assert.equal(admits('saveStaffRole', 'visualBuilder', { role }), false);
  assert.ok(
    staffEndingMemberAdmitted(
      'visualBuilder',
      { kind: 'saveStaffRole', role } as never,
      openedKinds(['roleChoices', 'roleMonthClose']),
    ),
  );
  assert.ok(admits('requireApproval', 'conversationalAi'));
  assert.ok(admits('addField'));
  assert.equal(admits('addField', 'conversationalAi'), false);
  assert.equal(admits('saveStaffRole', 'reviewedCode'), false);
  assert.equal(admits('declareLiveChange'), false);
  assert.ok(admits('saveListView'));
  assert.equal(
    admits('saveListView', 'visualBuilder', { fileLayout: {} }),
    false,
    'the earlier change carried a closed part',
  );
});

test('a restored option still needs its own opening on the resulting design', () => {
  const check = (prior: object, next: object, ...open: string[]) =>
    staffReturningPartsAdmitted(
      'visualBuilder',
      prior as never,
      next as never,
      openedKinds(open),
    );
  const ticks = { staffRoles: [{ roleKey: 'desk', choices: ['closeMonth'] }] };
  assert.equal(
    check({}, ticks, 'roleChoices'),
    false,
    'month close came back without its own review',
  );
  assert.ok(check({}, ticks, 'roleChoices', 'roleMonthClose'));
  assert.ok(check(ticks, ticks));
  assert.ok(check(ticks, {}));
  const template = (activeRevisionId: string | null) => ({
    documentTemplatePointers: [{ templateId: 'a', activeRevisionId }],
    documentTemplateRevisions: [
      { templateId: 'a', revisionId: 'plain', layout: [] },
      {
        templateId: 'a',
        revisionId: 'linked',
        layout: [{ kind: 'linkedTable' }],
      },
    ],
  });
  const admitTemplate = (revision: string) =>
    check(template(null), template(revision), 'addDocumentTemplateRevision');
  assert.ok(admitTemplate('plain'));
  assert.equal(
    admitTemplate('linked'),
    false,
    'a linked table came back through a retired template',
  );
  assert.equal(admitTemplate('missing'), false);
  for (const [kind, design] of [
    [
      'declareFileImport',
      { fileImports: [{ step: { operationId: 'import' } }] },
    ],
    ['declareRoleReads', { roleReads: [{ ownTreeId: 'people' }] }],
    [
      'addWorkPlan',
      {
        surfaces: [
          {
            surfaceId: 'one',
            calendarResourceRows: {
              body: {
                sources: [{ kind: 'plannedWork', afterRows: 'earlier' }],
              },
            },
          },
        ],
      },
    ],
    [
      'requireApproval',
      {
        stateMachines: [
          { transitions: [{ transitionId: 't', approval: { inOrder: [{}] } }] },
        ],
      },
    ],
    [
      'requireApproval',
      {
        operations: [
          { operationId: 'o', changeApproval: { whileIn: ['new'] } },
        ],
      },
    ],
    [
      'addReportRevision',
      { surfaces: [{ report: { body: { kind: 'chart' } } }] },
    ],
    [
      'addMeasureRevision',
      { surfaces: [{ measure: { body: { raised: true } } }] },
    ],
    ['declareRowRule', { rowRules: [{ ruleId: 'one', alone: true }] }],
    ['declareMatching', { amountMatching: [{ itself: true }] }],
    ['declareRecordCodes', { recordCodes: [{ camera: true }] }],
    [
      'declareStartingValue',
      { resolvedValues: [{ remembers: { guess: true } }] },
    ],
    [
      'declareNumbering',
      { fields: [{ fieldId: 'n', numbering: { onMoves: ['send'] } }] },
    ],
    ['declareFollower', { recordFollowers: [{ date: { stopOf: 'end' } }] }],
    [
      'declareFirstPage',
      { ownPages: [{ pageId: 'p', parts: [{ kind: 'try' }] }] },
    ],
  ] as const) {
    assert.equal(
      check({}, design, kind),
      false,
      kind + ' regained a closed option',
    );
    assert.ok(check(design, design), kind + ' itself did not change');
    assert.ok(check(design, {}), kind + ' went away');
  }
});

test('an opened kind is admitted, a closed member closes the whole set, and a closed kind stays closed', () => {
  const opened = openedKinds(['saveListView', ...STAFF_KINDS_NEVER_OPENED]);
  assert.deepEqual([...opened], ['saveListView']);
  const set = (...kinds: string[]) =>
    ({
      kind: 'changeSet',
      patches: kinds.map((kind) => ({ kind })),
    }) as unknown as CustomizationPatch;
  assert.equal(everyKindOpened(set('saveListView'), opened), true);
  assert.equal(everyKindOpened(set('saveListView', 'addField'), opened), false);
  assert.equal(
    everyKindOpened(set('saveListView', 'saveStaffRole'), opened),
    false,
  );
  assert.equal(everyKindOpened(set(), opened), false);
});

test('the command refuses without a named ruling, an unknown kind and a closed kind, before it opens a database', async () => {
  const refused = (args: string[], words: RegExp) =>
    assert.throws(
      () => staffKindsRequest('open-kinds', args),
      (error: unknown) =>
        error instanceof StaffServicesRefusal && words.test(error.message),
    );
  refused(['saveListView'], /needs the owner's ruling by name/u);
  refused(['saveListView', '--ruling'], /needs the owner's ruling by name/u);
  refused(
    ['saveListView', '--ruling', '  yes  '],
    /needs the owner's ruling by name/u,
  );
  refused(['--ruling', RULING], /at least one change kind/u);
  refused(['--ruling', RULING, 'saveListViews'], /not a change kind/u);
  refused(['--ruling', RULING, 'addLink', 'addLink'], /named twice/u);
  for (const kind of STAFF_KINDS_NEVER_OPENED)
    refused(['--ruling', RULING, kind], /stays closed/u);
  for (const kind of STAFF_KINDS_AFTER_OWN_REVIEW.filter(
    (one) => !STAFF_KINDS_WITH_TRIPS.kinds.includes(one),
  ))
    refused(['--ruling', RULING, kind], /only after its own full review/u);
  // What is open can always be closed.
  assert.deepEqual(
    staffKindsRequest('close-kinds', ['--ruling', RULING, 'declareLineStock']),
    { kinds: ['declareLineStock'], ruling: RULING },
  );
  await assert.rejects(
    runStaffKindsCommand('open-kinds', {} as never, ['addLink'], () =>
      assert.fail('the database was opened'),
    ),
    StaffServicesRefusal,
  );
  assert.deepEqual(
    staffKindsRequest('open-kinds', [
      '--ruling',
      RULING,
      'saveListView',
      'addMetricCard',
    ]),
    { kinds: ['saveListView', 'addMetricCard'], ruling: RULING },
  );
  for (const kind of STAFF_KINDS_OPENABLE)
    assert.notEqual(kindTitle(kind), 'Changes ' + kind);
});

test('only the installer command writes the list: no migration, starter, release or service does', () => {
  const writers = globSync(
    [
      'db/migrations/*.sql',
      '{apps,packages,scripts}/**/*.{ts,mjs,js,sh,sql,json}',
    ],
    { exclude: (path) => String(path).includes('node_modules') },
  ).filter((file) =>
    /(?:INSERT\s+INTO|COPY|UPDATE|MERGE\s+INTO)\s+(?:north_star_internal\.)?staff_change_admissions/iu.test(
      readFileSync(file, 'utf8'),
    ),
  );
  assert.deepEqual(writers, ['apps/api/src/staff-open-kinds.ts']);
});

test('a billing button with a customer on each line waits for a ruling, one for the record does not', () => {
  const button = (lines: object) =>
    ({
      kind: 'declareDocumentGeneration',
      target: { kind: 'bill', lines },
    }) as never;
  assert.equal(
    holdsClosedPart(button({ kind: 'relation', eachCustomer: true })),
    true,
  );
  assert.equal(holdsClosedPart(button({ kind: 'relation' })), false);
});

test('TIME-PRICE-1: a block of hours, an end of its own and a worked-out line wait for a ruling', () => {
  const plan = (more: object) =>
    ({ kind: 'addRatePlanVersion', ratePlan: more }) as never;
  const ends = { serviceEnds: { kind: 'firstBack' } };
  const bill = (rules: object) =>
    ({
      kind: 'declareDocumentGeneration',
      target: { kind: 'rules', button: 'b', rules },
    }) as never;
  for (const [name, patch] of Object.entries({
    blockHours: plan({ components: [{ blockHours: 4 }] }),
    'serviceEnds of a plan': plan({ bindings: ends }),
    'serviceEnds of its binding': { kind: 'bindRatePlan', ...ends } as never,
    workedOut: bill({ workedOut: [] }),
  }))
    assert.equal(holdsClosedPart(patch), true, name);
  assert.equal(holdsClosedPart(plan({ components: [{ rates: {} }] })), false);
  assert.equal(holdsClosedPart({ kind: 'bindRatePlan' } as never), false);
});
