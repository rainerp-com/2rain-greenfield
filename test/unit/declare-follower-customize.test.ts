/**
 * RECORD-FOLLOWS-1: "a record that follows" in Customize: what applies, what
 * is refused and in which words, that the form and the scripted AI drafter
 * propose the same member, and the one table that decides what a press does.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  bindRecordFollowers,
  recordFollowerProblem,
  RECORD_FOLLOWER_OPERATION_READER,
} from '../../packages/canonical-model/src/record-follower.js';
import * as customization from '../../packages/customization/src/index.js';
import { followerKind } from '../../packages/customization/src/change-kinds/index.js';
import { followerChangeSentences } from '../../packages/customization/src/follower-words.js';
import {
  dayWords,
  followAct,
  type Follower,
} from '../../packages/runtime/src/record-follows.js';
import {
  act,
  applyFollows,
  assemblyFollower,
  checkFollower,
  followButtons,
  followsAuthored,
  followTypes,
  generate,
  id,
  LINE,
  lineFollower,
  testFollower,
  type Json,
} from '../helpers/record-follows-fixture.js';
import { N } from '../helpers/proof-names.js';
import { BILL } from '../helpers/proof2-make-contract.js';
import { REMINDER_STEPS } from '../helpers/record-follows-invoice.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const before = [...followTypes(), ...followButtons()];
const refusal = (...members: Json[]): string => {
  const answer = applyFollows([...before, ...members]) as {
    status: string;
    code?: string;
    message?: string;
  };
  assert.equal(answer.status, 'refused', JSON.stringify(answer).slice(0, 300));
  assert.equal(answer.code, 'CUSTOMIZE_FOLLOWER_INVALID');
  return answer.message!;
};

test('three trades take the part; without it a design keeps its bytes; taken off, nothing is left', () => {
  const authored = followsAuthored();
  assert.equal((authored.recordFollowers as Json[]).length, 4);
  const plain = normalizeApplicationPackage(followsAuthored(before));
  assert.ok(!('recordFollowers' in plain));
  const off = followsAuthored([
    ...before,
    lineFollower(),
    {
      kind: 'declareFollower',
      entity: id('entity', LINE),
      madeBy: generate(LINE, 'collection'),
      remove: 'yes',
    },
  ]);
  assert.deepEqual(off, followsAuthored(before));
  // A block the runtime does not know is dropped in silence nowhere.
  const kept = normalizeApplicationPackage(authored) as unknown as Json;
  assert.equal((kept.recordFollowers as Json[]).length, 4);
  assert.equal(bindRecordFollowers(kept).length, 4);
  assert.ok(RECORD_FOLLOWER_OPERATION_READER > 233);
});

test('the same button named again changes the entry', () => {
  const authored = followsAuthored([
    ...before,
    assemblyFollower(),
    assemblyFollower({ withoutRight: 'goOn' }),
  ]);
  const followers = authored.recordFollowers as Json[];
  assert.deepEqual(
    followers.map((one) => one.withoutRight),
    ['goOn'],
  );
  // The first stage only, when the owner ticks none.
  assert.deepEqual(followers[0]!.followStateIds, [
    id('state', 'assembly_planned'),
  ]);
});

test('what does not hold together is refused in words', () => {
  assert.match(
    refusal(lineFollower({ dateFrom: undefined, dateTo: undefined })),
    /^Say when a Line needs a Collection/u,
  );
  assert.match(
    refusal(lineFollower({ dateTo: undefined })),
    /^Choose both dates/u,
  );
  assert.match(
    refusal(assemblyFollower({ callOff: [act('assembly', 'start')] })),
    /“Start” cannot call an Assembly off/u,
  );
  assert.match(
    refusal(lineFollower({ takeUp: act('collection', 'schedule') })),
    /“Schedule” cannot take a Collection up again/u,
  );
  assert.match(
    refusal(lineFollower({ follows: [id('state', 'collection_scheduled')] })),
    /follows in the first stage/u,
  );
  assert.match(
    refusal(
      lineFollower({
        aboveStages: [id('state', 'collection_planned')],
      }),
    ),
    /^Choose stages of Order\.$/u,
  );
});

test('an action that asks for a link does not call off by itself', () => {
  const bench = id('relation', 'assembly_bench');
  assert.match(
    refusal(
      {
        kind: 'addLink',
        entity: id('entity', 'assembly'),
        label: 'Bench',
        target: id('entity', 'repair'),
        required: false,
      },
      {
        kind: 'declareLinkLater',
        entity: id('entity', 'assembly'),
        links: [bench],
        change: 'yes',
      },
      {
        kind: 'extendLifecycle',
        entity: id('entity', 'assembly'),
        states: [],
        transitions: [],
        asking: [{ action: 'Call off', asks: [bench], mustFill: [bench] }],
      },
      assemblyFollower(),
    ),
    /“Call off” asks for a value/u,
  );
});

test('records do not follow one another in a circle, nor more than three deep', () => {
  const link = (from: string, to: string): Json => ({
    kind: 'addLink',
    entity: id('entity', from),
    label: to[0]!.toUpperCase() + to.slice(1),
    target: id('entity', to),
    required: false,
  });
  const button = (from: string, to: string): Json => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: `Make ${to}`,
    source: id('entity', from),
    target: {
      kind: 'create',
      entity: id('entity', to),
      backLink: id('relation', `${to}_${from}`),
      header: [
        { from: id('field', `${from}_name`), to: id('field', `${to}_name`) },
      ],
      repeat: 'once',
    },
  });
  const follow = (from: string, to: string, stage: string): Json => ({
    kind: 'declareFollower',
    entity: id('entity', from),
    madeBy: generate(from, to),
    stages: [id('state', `${from}_${stage}`)],
  });
  const circle = [
    link('unit', 'assembly'),
    button('assembly', 'unit'),
    assemblyFollower(),
    follow('assembly', 'unit', 'planned'),
  ];
  assert.match(
    refusal(...circle),
    /in a circle: “Unit”, then “Assembly”, then “Unit”/u,
  );
  const deep = [
    link('test', 'check'),
    button('check', 'test'),
    link('assembly', 'test'),
    button('test', 'assembly'),
    lineFollower(),
    checkFollower(),
    follow('check', 'test', 'planned'),
  ];
  assert.equal(applyFollows([...before, ...deep]).status, 'applied');
  assert.match(
    refusal(...deep, follow('test', 'assembly', 'planned')),
    /^At most 3 records follow one another/u,
  );
});

test('where changes wait for an approval nothing can follow, in either order', () => {
  const approval: Json = {
    kind: 'requireApproval',
    entity: id('entity', 'repair'),
    changes: true,
    whileIn: ['Agreed'],
  };
  const first = applyFollows([...before, approval]) as { status: string };
  assert.equal(first.status, 'applied', JSON.stringify(first).slice(0, 400));
  assert.match(
    refusal(approval, testFollower()),
    /^Changes of “Repair” wait for an approval/u,
  );
  const later = applyFollows([...before, testFollower(), approval]) as {
    status: string;
    message?: string;
  };
  assert.equal(later.status, 'refused');
  assert.match(later.message!, /^Changes of “Repair” wait for an approval/u);
});

test('a customer’s answer by a link changes no stage that a rule names, in either order', () => {
  const answers = (local: string): Json => ({
    kind: 'declareCustomerLink',
    schemaVersion: 'northstar.customer-link/v1',
    definitionId: `northstar.app:customer_link.custom_${local}`,
    label: 'Your answer',
    entityId: id('entity', local),
    contactRelationId: id('relation', `${local}_client`),
    maximumLifetimeHours: 24,
    purpose: {
      kind: 'decide',
      revisionId: 'northstar.app:document_template_revision.custom_x',
      templateId: 'northstar.app:document_template.custom_x',
      disclosedFieldIds: [id('field', `${local}_name`)],
      includeCompanyName: true,
      approveOperationId: act(local, local === 'order' ? 'confirm' : 'agree'),
      declineOperationId: act(local, 'drop'),
    },
  });
  const drops = (local: string, from: string): Json => ({
    kind: 'extendLifecycle',
    entity: id('entity', local),
    states: [{ label: 'Dropped' }],
    transitions: [{ label: 'Drop', from, to: 'Dropped' }],
  });
  const words =
    /^By “Your answer” the customer moves (an Order|a Repair) from “(Quote|Estimate)” to “(Confirmed|Agreed)”, and nobody of the company then reads that a (Collection|Test) follows\./u;
  for (const [local, from, follower] of [
    ['repair', 'Estimate', testFollower()],
    ['order', 'Quote', lineFollower()],
  ] as const) {
    assert.match(refusal(drops(local, from), answers(local), follower), words);
    assert.match(refusal(drops(local, from), follower, answers(local)), words);
  }
  // A rule that names no stage is not touched by it.
  const dated = applyFollows([
    ...before,
    drops('repair', 'Estimate'),
    answers('repair'),
    testFollower({ stages: undefined }),
  ]) as { status: string };
  assert.equal(dated.status, 'applied', JSON.stringify(dated).slice(0, 400));
});

test('a record that all companies share says nothing of one company’s record', () => {
  const shared: Json[] = [
    {
      kind: 'addRecordType',
      label: 'Client',
      companyOwnership: 'tenantShared',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'declareLifecycle',
      entity: id('entity', 'client'),
      initial: 'Active',
      states: [{ label: 'Active' }, { label: 'On hold' }],
      transitions: [{ label: 'Hold', from: 'Active', to: 'On hold' }],
    },
    {
      kind: 'addLink',
      entity: id('entity', 'repair'),
      label: 'Client',
      target: id('entity', 'client'),
      required: false,
    },
  ];
  assert.match(
    refusal(
      ...shared,
      testFollower({
        above: id('relation', 'repair_client'),
        aboveStages: [id('state', 'client_active')],
      }),
    ),
    /^All companies share Client, so its stage cannot say whether a Repair of one company needs a Test\./u,
  );
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(
      followsAuthored([...before, ...shared]),
    ) as never,
  );
  const offer = customization
    .changeKindOffers(followerKind, targets)
    .find((one) => (one as { button: string }).button.includes('repair_test'));
  assert.deepEqual((offer as { aboves: unknown }).aboves, []);
});

test('an invoice: no stage that money recorded elsewhere changes, and not the draft a button makes', () => {
  const invoices = composeSteps(REMINDER_STEPS).authored as unknown as Json;
  const rule = (...stages: string[]) => ({
    ...invoices,
    recordFollowers: [
      {
        ...(invoices.recordFollowers as Json[]).find((one) =>
          String(one.operationId).includes('reminder'),
        ),
        stateIds: stages.map((one) => `${N}state.${BILL}_${one}`),
      },
    ],
  });
  const problem = (...stages: string[]) =>
    recordFollowerProblem(rule(...stages));
  assert.equal(problem('open', 'partially_settled', 'settled'), null);
  // The approver reads that its Issue only says what follows.
  const said = (def: Json) =>
    followerChangeSentences({ ...def, recordFollowers: [] }, def).join(' ');
  assert.match(
    said(rule('open', 'partially_settled', 'settled')),
    /A press that posts to stock or to the books does nothing to the Reminder/u,
  );
  assert.doesNotMatch(said(followsAuthored()), /posts to stock/u);
  assert.match(
    problem('open')!,
    /when money is recorded on another page, .* Choose all three of them, or none\.$/u,
  );
  assert.match(
    problem('draft', 'open', 'partially_settled', 'settled')!,
    /drafts .* on the page of another record, .* without its first one/u,
  );
});

test('a line makes one record, once, and nothing else', () => {
  const each = applyFollows([
    ...followTypes(),
    {
      ...followButtons()[0]!,
      target: { ...(followButtons()[0]!.target as Json), repeat: 'eachPress' },
    },
  ]) as { status: string; message?: string };
  assert.equal(each.status, 'refused');
  assert.match(
    each.message!,
    /^A button on a line of Order makes one record, once/u,
  );
});

test('the approver reads what a press does, in stages and days by name', () => {
  const [from, to] = [followsAuthored(before), followsAuthored()];
  const said = followerChangeSentences(from, to);
  assert.equal(said.length, 4);
  const line = said.find((one) => one.startsWith('Each Line'))!;
  assert.match(
    line,
    /while it has a date in “Stops on” and the Order it links to/u,
  );
  assert.match(line, /It follows only while it is “Planned” or “Scheduled”/u);
  assert.match(line, /“Call off” or “Drop” calls the Collection off/u);
  assert.match(line, /Nothing runs by itself/u);
  assert.deepEqual(followerChangeSentences(to, to), []);
  assert.match(followerChangeSentences(to, from)[0]!, /no longer follows its/u);
});

test('the form and the AI drafter propose the same member', async () => {
  const definition = normalizeApplicationPackage(followsAuthored(before));
  const targets = customization.customizationTargets(
    definition as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const offers = customization.changeKindOffers(followerKind, targets);
  const at = offers.findIndex(
    (one) =>
      (one as { button: string }).button === generate(LINE, 'collection'),
  );
  assert.ok(at >= 0, 'the line’s button is offered');
  const input = customization.changeKindFormInput(followerKind, offers[at], {
    dateFrom: id('field', `${LINE}_stops_on`),
    dateTo: id('field', 'collection_day'),
    above: id('relation', `${LINE}_parent`),
    [`aboveStages:${id('state', 'order_confirmed')}`]: 'yes',
    [`follows:${id('state', 'collection_planned')}`]: 'yes',
    [`follows:${id('state', 'collection_scheduled')}`]: 'yes',
    [`callOff:${act('collection', 'call_off')}`]: 'yes',
    [`callOff:${act('collection', 'drop')}`]: 'yes',
    takeUp: act('collection', 'plan_again'),
  });
  assert.deepEqual(input, { ...lineFollower(), stages: [] });
  const [built] = customization.changeKindMembers(followerKind, input, targets);
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareFollower'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  let asked = 0;
  const model: customization.DraftingModel = {
    modelId: 'declare-follower',
    next: () => {
      const answer = answers[asked];
      asked += 1;
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
      });
    },
  };
  const result = await customization.draftPatchFromRequest(
    model,
    'When a line stops, a collection job must stand on that day',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

test('the table: what one press does to the follower', () => {
  const entry = {
    date: { from: 'a', to: 'b' },
    takeUpOperationId: 'up',
  };
  const job = (more: Partial<Follower> = {}): Follower => ({
    recordId: 'J',
    revision: 1,
    day: '2031-06-12',
    title: 'J',
    calledOff: false,
    started: false,
    callOff: 'off',
    billed: false,
    ...more,
  });
  const on = (day: string | null, needed = day !== null) => ({ day, needed });
  const [d12, d15] = [on('2031-06-12'), on('2031-06-15')];
  const says = (...args: Parameters<typeof followAct>) => {
    const found = followAct(...args);
    return found && (found.act === 'leave' ? found.why : found.act);
  };
  const none = on(null);
  const rows: [string, ReturnType<typeof says>, string | null][] = [
    ['given', says(entry, none, d12, []), 'make'],
    ['a new record', says(entry, undefined, d12, []), 'make'],
    ['never made before', says(entry, d12, d15, []), 'make'],
    ['the same day', says(entry, d12, d12, []), null],
    ['moved', says(entry, d12, d15, [job()]), 'move'],
    ['started', says(entry, d12, d15, [job({ started: true })]), 'started'],
    ['billed', says(entry, d12, d15, [job({ billed: true })]), 'billed'],
    [
      'its own day',
      says(entry, d12, d15, [job({ day: '2031-06-14' })]),
      'otherDay',
    ],
    [
      'called off by hand',
      says(entry, d12, d15, [job({ calledOff: true })]),
      'gone',
    ],
    ['taken away', says(entry, d12, none, [job()]), 'callOff'],
    [
      'taken away, started',
      says(entry, d12, none, [job({ started: true })]),
      'started',
    ],
    [
      'no action for it',
      says(entry, d12, none, [job({ callOff: null })]),
      'noAction',
    ],
    ['again', says(entry, none, d15, [job({ calledOff: true })]), 'takeUp'],
    [
      'again, no action',
      says({ date: entry.date }, none, d15, [job({ calledOff: true })]),
      'make',
    ],
    ['again, one stands', says(entry, none, d15, [job()]), 'move'],
    [
      'again, a started one',
      says(entry, none, d15, [job({ started: true })]),
      'started',
    ],
    ['two by hand', says(entry, d12, d15, [job(), job()]), 'several'],
  ];
  for (const [name, found, expected] of rows)
    assert.equal(found, expected, name);
  assert.equal(dayWords('2031-06-12'), '12 June 2031');
});
