/**
 * BOOKS-START-1: a company makes a ready-made set of its own in Customize, by the
 * form and through the assistant, changes it and takes it off; and what a set may
 * not be is refused in words. "Open the berth yard" is a made-up set, over a
 * record type no line of the program knows.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { readySetPage } from '../../apps/web/src/ready-set-screen.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  isStep,
  rowStepsOf,
} from '../../packages/canonical-model/src/row-step.js';
import {
  actOnList,
  actsForSets,
  answersKept,
  backOf,
  LIST_GIVEN,
  plannedSteps,
  readySetProblem,
  readySetsOf,
  setIn,
  setOfActs,
  type ReadySet,
} from '../../packages/canonical-model/src/ready-set.js';
import { STEP_CATALOG } from '../../packages/canonical-model/src/step-catalog.js';
import {
  START_THE_BOOKS,
  START_WITH_OLDER_PAPERS,
} from '../../packages/domain/src/starters/start-the-books.js';
import * as customization from '../../packages/customization/src/index.js';
import { readySetKind } from '../../packages/customization/src/change-kinds/index.js';
import {
  fileImportOffers,
  pageChange,
} from '../../packages/customization/src/change-kinds/declare-file-import.js';
import { readySetSentences } from '../../packages/customization/src/change-kinds/declare-ready-set.js';
import { asSaved } from '../helpers/as-saved.js';
import {
  BERTH,
  berthType,
  YARD,
  YARD_ID,
} from '../helpers/ready-set-design.js';
import { shippedApplication } from '../helpers/design-in-use.js';

type Json = Record<string, unknown>;
const base = asSaved(shippedApplication(), berthType);
const save = (design: Json, set: unknown) =>
  asSaved(design, { kind: 'declareReadySet', show: true, set });
const refusalOf = (design: Json, change: unknown): string => {
  const parsed = customization.parseCustomizationPatch(change);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  const applied = customization.applyCustomizationPatches(design, [
    (parsed as { patch: customization.CustomizationPatch }).patch,
  ]);
  assert.equal(applied.status, 'refused', JSON.stringify(change));
  return (applied as { message: string }).message;
};
const targetsOf = (design: Json) =>
  customization.customizationTargets(
    normalizeApplicationPackage(design) as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );

test('every act that may stand in a set leaves a receipt under its own key and says how it goes back', () => {
  assert.deepEqual(actsForSets(), [
    'carryIn',
    'postJournal',
    'openBooks',
    'oldBooks',
    'putAccounts',
    'setBooksStart',
    'putAccount',
  ]);
  for (const act of actsForSets()) {
    // One on the rows of a list is known by its job, and goes back as from its
    // own page: each page of such rows has a way back.
    if (actOnList(act)) {
      const steps = LISTS.flatMap((entityId) =>
        rowStepsOf(base, entityId).filter(({ kind }) => kind === act),
      );
      for (const { undo, undoes, undoneBy } of steps)
        assert.ok(undo && (undoes ?? undoneBy ?? undo), act);
      continue;
    }
    const { button, inSet } = STEP_CATALOG[act];
    assert.ok(typeof button === 'object');
    assert.equal(button.keys, 'form', act);
    assert.ok(button.asksFor, act);
    assert.ok(!button.inParts, act);
    const back = inSet?.takenBack;
    assert.ok(back, act);
    if ('act' in back) assert.ok(STEP_CATALOG[back.act].inSet, act);
  }
});

const LISTS = [
  'northstar.app:entity.legal_entity',
  'northstar.app:entity.bookkeeping_draft',
];
const listStep = (act: string, more: object = {}) => ({
  stepId: act,
  label: act,
  act,
  lists: true as const,
  answers: [],
  ...more,
});
const withPages = (): Json => {
  const pages = fileImportOffers(base).filter(
    ({ entityId, step, page, off }) =>
      step &&
      !page &&
      !off &&
      rowStepsOf(base, entityId).some(
        (one) =>
          ['putAccounts', 'openBooks', 'oldBooks'].includes(one.kind) &&
          isStep(one, step.operationId, step.kind),
      ),
  );
  return pages.reduce<Json>(
    (design, { entityId, starts }) =>
      asSaved(design, pageChange(entityId, starts!)),
    base,
  );
};

test('a step with a list takes one for each page of files whose rows do its act', () => {
  const design = withPages();
  const { offered: _offered, ...yard } = YARD;
  void _offered;
  const set: ReadySet = {
    ...yard,
    questions: [
      ...YARD.questions,
      { questionId: 'money', label: 'Currency', type: 'text' },
      {
        questionId: 'held',
        label: 'Held',
        type: 'rows',
        most: 3,
        asks: [
          { questionId: 'of', label: 'Account', type: 'text' },
          { questionId: 'in', label: 'In', type: 'amount' },
          { questionId: 'out', label: 'Out', type: 'amount' },
        ],
      },
    ],
    steps: [
      ...YARD.steps,
      listStep('putAccounts'),
      listStep('openBooks', {
        typed: {
          each: 'held',
          of: 'of',
          sides: ['in', 'out'],
          currency: 'money',
        },
      }),
      listStep('oldBooks'),
    ] as ReadySet['steps'],
  };
  assert.equal(readySetProblem(set, design), null);
  const here = setIn(set, design);
  assert.deepEqual(
    here.lists!.map(({ stepId }) => stepId),
    ['putAccounts', 'openBooks', 'oldBooks'],
  );
  // Without its page a step waits for nobody, and the set can still be used.
  assert.equal(readySetProblem(set, base), null);
  assert.deepEqual(setIn(set, base).lists, []);

  const [accounts, opening, months] = here.lists!;
  const answers = {
    day: '2026-01-15',
    'accounts.0.code': '1010',
    'accounts.0.name': 'Bank',
    'held.0.of': '1010',
    'held.0.in': '40',
    money: 'CAD',
    [LIST_GIVEN + accounts!.key]: '{"job":"a"}',
    [LIST_GIVEN + months!.key]: '{"job":"b"}',
    'list:nobody': 'gone',
  };
  const kept = answersKept(here, answers);
  assert.equal(kept['list:nobody'], undefined);
  const steps = plannedSteps(here, kept);
  assert.deepEqual(
    steps.map(({ act }) => act),
    ['setBooksStart', 'putAccount', 'putAccounts', 'openBooks', 'oldBooks'],
  );
  assert.deepEqual(steps[3]!.list, {
    entityId: opening!.entityId,
    page: opening!.page,
    typed: { currency: 'CAD', rows: [{ of: '1010', sides: ['40', ''] }] },
  });
  // Back: the lists last first, then the day, then what it keeps.
  assert.deepEqual(
    backOf(steps).map(({ key }) => key.split(':')[0]),
    ['oldBooks', 'openBooks', 'start', 'putAccounts', 'accounts'],
  );
  for (const [step, says] of [
    [{ ...listStep('oldBooks'), lists: undefined }, /done with a list/u],
    [listStep('oldBooks', { each: 'accounts' }), /done with a list/u],
    [
      listStep('openBooks', {
        typed: {
          each: 'held',
          of: 'no',
          sides: ['in', 'out'],
          currency: 'money',
        },
      }),
      /asked by no question/u,
    ],
    [{ ...YARD.steps[0], lists: true }, /not done with a list/u],
  ] as const)
    assert.match(
      readySetProblem(
        { ...set, steps: [step] as unknown as ReadySet['steps'] },
        design,
      ) ?? '',
      says,
    );
});

test('a set is saved, changed and taken off, and nothing else of the design moves', () => {
  const saved = save(base, YARD);
  const rest: Json = { ...saved };
  delete rest.readySets;
  assert.equal(readySetsOf(saved)[0]?.setId, YARD_ID);
  assert.deepEqual(Object.keys(rest), Object.keys(base));
  assert.deepEqual(rest, base);
  const changed = save(saved, { ...YARD, about: 'Another purpose.' });
  assert.equal(readySetsOf(changed)[0]?.about, 'Another purpose.');
  const off = asSaved(changed, {
    kind: 'declareReadySet',
    show: false,
    setId: YARD_ID,
  });
  // It is kept: what it did can still be taken back.
  assert.equal(readySetsOf(off)[0]?.status, 'retired');
  assert.equal(
    customization
      .changeKindOffers(readySetKind, targetsOf(off))
      .filter((one) => (one as { set?: unknown }).set).length,
    0,
  );
  assert.match(
    readySetSentences(base, saved).join(' '),
    /“Open the berth yard” is new.*once for each row.*gives nobody a right.*offered on Today/su,
  );
  assert.match(readySetSentences(changed, off).join(' '), /is taken off/u);
  assert.deepEqual(readySetSentences(saved, saved), []);
});

test('a set reads its older papers before balances and asks the person both questions', () => {
  const set = readySetsOf({ readySets: [START_WITH_OLDER_PAPERS] })[0]!;
  assert.equal(readySetProblem(set, base), null);
  assert.ok(START_THE_BOOKS.offered.unless);
  assert.ok(!actsForSets().includes('bringOlderPapersIn'));
  const older = set.steps.find((one) => one.act === 'bringOlderPapersIn')!;
  const rest = set.steps.filter((one) => one !== older);
  const renamed = {
    ...set,
    label: 'Open the old yard',
    steps: set.steps.map((one) =>
      one === older ? { ...older, label: 'What is still owed' } : one,
    ),
  };
  assert.equal(readySetProblem(renamed, base), null);
  const before = (steps: ReadySet['steps']) =>
    readySetProblem({ ...set, steps }, base);
  for (const act of ['carryIn', 'openBooks', 'oldBooks']) {
    const first = rest.find((one) => one.act === act)!;
    assert.match(
      before([first, older]) ?? '',
      /has to come before/u,
      'a later balance went ahead of the papers',
    );
  }
  const [tax, same] = older.answers;
  const day = rest.find((one) => one.act === 'setBooksStart')!;
  assert.match(before([older, day]) ?? '', /has to come before/u);
  for (const step of [
    { ...older, when: 'olderTax' },
    { ...older, answers: [{ ask: 'tax', says: 'no' }, same!] },
    { ...older, answers: [tax!, { ask: 'same', answer: 'olderTax' }] },
  ])
    assert.match(before([step]) ?? '', /answered by the person/u);
  assert.match(
    before([older, { ...older, stepId: 'again' }]) ?? '',
    /read once/u,
  );
});

test('what a set may not be is refused in words', () => {
  const step = (more: Json) => ({
    ...YARD,
    steps: [{ ...(YARD.steps[0] as unknown as Json), ...more }],
  });
  for (const [set, says] of [
    [step({ act: 'closeBooks' }), /cannot stand in a ready-made set/u],
    [step({ act: 'depositReceipts' }), /cannot stand in a ready-made set/u],
    [step({ act: 'noSuchAct' }), /cannot stand in a ready-made set/u],
    [step({ answers: [] }), /nothing answers “Books start”/u],
    [step({ answers: [{ ask: 'date', answer: 'name' }] }), /does not fit it/u],
    [step({ answers: [{ ask: 'date', says: 'soon' }] }), /is no answer to it/u],
    [
      step({
        answers: [
          { ask: 'date', answer: 'day' },
          { ask: 'expectedPrior', says: '2020-01-01' },
        ],
      }),
      /which is not asked/u,
    ],
    [step({ each: 'day' }), /has no rows/u],
    [step({ when: 'day' }), /not one of yes or no/u],
    [
      {
        ...YARD,
        offered: { noneIn: 'northstar.app:entity.custom_gone', says: 'x' },
      },
      /not there any more/u,
    ],
    [
      {
        ...YARD,
        offered: { noneIn: 'northstar.app:source.no_such_list', says: 'x' },
      },
      /no such list/u,
    ],
  ] as const)
    assert.match(
      refusalOf(base, { kind: 'declareReadySet', show: true, set }),
      says,
    );
  assert.match(
    refusalOf(base, {
      kind: 'declareReadySet',
      show: true,
      set: { ...YARD, setId: 'northstar.app:ready_set.ours' },
    }),
    /set of your own/u,
  );
  assert.match(
    refusalOf(save(base, YARD), {
      kind: 'declareReadySet',
      show: true,
      set: { ...YARD, setId: `${YARD_ID}_two` },
    }),
    /already/u,
  );
  assert.match(
    refusalOf(base, { kind: 'declareReadySet', show: false, setId: YARD_ID }),
    /no such/u,
  );
});

test('the answers come to steps, a row by its own number, and go back in an order that holds', () => {
  const set = YARD as ReadySet;
  assert.equal(readySetProblem(set, base), null);
  const answers = answersKept(set, {
    day: ' 2027-01-01 ',
    'accounts.0.code': '1010',
    'accounts.0.name': 'Bank',
    'accounts.2.code': '1020',
    'accounts.2.name': 'Savings',
    'accounts.2.other': 'not asked',
    stranger: 'x',
    '-accounts:putAccount.2': 'yes',
    '-nothing': 'yes',
  });
  assert.deepEqual(Object.keys(answers).sort(), [
    '-accounts:putAccount.2',
    'accounts.0.code',
    'accounts.0.name',
    'accounts.2.code',
    'accounts.2.name',
    'day',
  ]);
  const steps = plannedSteps(set, answers);
  assert.deepEqual(
    steps.map(({ key }) => key),
    ['start:setBooksStart', 'accounts:putAccount.0', 'accounts:putAccount.2'],
  );
  assert.deepEqual(steps[1]!.answers, {
    active: 'yes',
    expectedLabel: '',
    expectedActive: '',
    code: '1010',
    kind: 'cash',
    label: 'Bank',
  });
  // Last first; but the first day before the accounts that cannot go without it.
  assert.deepEqual(
    backOf(steps.slice(1)).map(({ key, back }) => [key, 'act' in back]),
    [
      ['accounts:putAccount.2', true],
      ['accounts:putAccount.0', true],
    ],
  );
  const whole = backOf(steps);
  assert.deepEqual(
    whole.map(({ key }) => key),
    ['start:setBooksStart', 'accounts:putAccount.2', 'accounts:putAccount.0'],
  );
  assert.deepEqual(whole[0]!.back, {
    act: 'setBooksStart',
    answers: { date: '', expectedPrior: '2027-01-01' },
  });
});

test('the form and the assistant make the same set from a choice of acts', async () => {
  const targets = targetsOf(base);
  const offers = customization.changeKindOffers(readySetKind, targets);
  assert.equal(offers.length, 1);
  const input = customization.changeKindFormInput(readySetKind, offers[0], {
    label: 'Open a small yard',
    about: 'The first day and one account.',
    'acts:1': 'setBooksStart',
    'acts:2': 'putAccount',
    offeredWhileNone: BERTH,
  });
  const [built] = customization.changeKindMembers(readySetKind, input, targets);
  const set = (built as { set: ReadySet }).set;
  assert.equal(readySetProblem(set, base), null);
  assert.deepEqual(
    set,
    setOfActs({
      setId: 'northstar.app:ready_set.custom_open_a_small_yard',
      label: 'Open a small yard',
      about: 'The first day and one account.',
      acts: ['setBooksStart', 'putAccount'],
      offered: {
        noneIn: BERTH,
        says: 'There is nothing under “Berths” here yet.',
      },
    }),
  );
  assert.match(
    set.questions.map(({ label }) => label).join('; '),
    /Set the first day of the books \(books start\): Books start.*Add or change an account \(put account\): Account number/u,
  );
  asSaved(base, built);

  const seen: Parameters<customization.DraftingModel['next']>[0][] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareReadySet'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-ready-set',
      next(request) {
        seen.push(request);
        const answer = answers[seen.length - 1];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer
            ? [{ id: `c${String(seen.length)}`, ...answer }]
            : [],
        });
      },
    },
    'One form that sets the first day and makes the first account',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
  // The acts and what they ask stand in its second step, never in the first.
  assert.doesNotMatch(JSON.stringify(seen[0]), /expectedPrior|"asks"/u);
  assert.match(JSON.stringify(seen[1]), /putAccount/u);
});

test('it goes on by itself only after a yes or "Go on", never for who looks at it', async () => {
  const shown = {
    set: YARD,
    revision: 2,
    answers: {},
    state: 'doing',
    mine: true,
    by: null,
    steps: [
      { key: 'a', label: 'A', does: '', effects: [], parts: [], state: 'todo' },
    ],
    stop: null,
  };
  const said = () => Promise.resolve(shown);
  const page = async (submission: Record<string, string> | null) => {
    const answer = await readySetPage(
      { open: said, yes: said, goOn: said } as never,
      {} as never,
      { setId: YARD_ID, company: '10000000-0000-4000-8000-0000000000aa' },
      submission,
      { url: '/', parts: () => '' },
    );
    assert.ok(answer && 'html' in answer);
    return answer.html.includes('data-step-go-on');
  };
  const pressed = { setRevision: '2', setThen: 'yes' };
  assert.equal(await page(null), false);
  assert.equal(await page({ ...pressed, setStage: 'open' }), false);
  for (const setStage of ['yes', 'yesBack', 'goOn'])
    assert.equal(await page({ ...pressed, setStage }), true, setStage);
});
