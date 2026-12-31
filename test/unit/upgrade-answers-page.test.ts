/**
 * UPGRADE-REPAIR-1: the page on which a person answers what stops a newer
 * version, and the assistant that fills it in: what stands there, what is sent,
 * and what is never chosen for anybody.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  answerAgainPage,
  answerUpgradePage,
  proposedAnswersPage,
  signedUpgradePanel,
  submittedAnswers,
  upgradePanel,
  upgradeQuestionsForm,
  type SignedUpgradeAnswers,
  type UpgradeAnswering,
} from '../../apps/web/src/customize-upgrade-answers.js';
import { sent } from '../helpers/bakery.js';
import type { DraftingModel } from '../../packages/customization/src/ai-draft.js';
import { proposeAnswers } from '../../packages/customization/src/propose-answers.js';
import type {
  UpgradeQuestion,
  UpgradeQuestions,
} from '../../packages/postgres-provider/src/customization-service.js';

const place = (n: number) => ({
  patchId: `0000000${String(n)}-0000-4000-8000-000000000000`,
  member: 0,
});
const SECRET = 'northstar.app:field.item_shelf_life';
const field = {
  kind: 'addField',
  entity: 'northstar.app:entity.item',
  screens: 'record',
  field: { type: 'text', label: 'Crate <count>' },
};
const asked = (
  n: number,
  title: string,
  over: Partial<UpgradeQuestion> = {},
  leaveOut: object = {},
): UpgradeQuestion =>
  ({
    place: place(n),
    title,
    findings: [
      {
        code: 'RETIRED_TARGET',
        subject: SECRET,
        expected: null,
        observed: null,
      },
    ],
    about: ['Shelf life'],
    change: field,
    fit: null,
    saved: [],
    stuck: [],
    goesOn: [],
    leaveOut: {
      with: [],
      words: ['It is not there any more.'],
      decides: false,
      asksMore: [],
      stops: [],
      goesOn: [],
      stored: [],
      ...leaveOut,
    },
    ...over,
  }) as never;
const questions: UpgradeQuestions = {
  sourceReleaseId: '11111111-1111-4111-8111-111111111111',
  baseReleaseRoot: 'a'.repeat(64),
  asks: [
    asked(1, 'Adds the field “Crate <count>”', {
      fit: {
        words: [{ path: 'field.label', value: 'Crate <count>' }],
        instead: [],
      } as never,
      saved: [{ label: 'Crate <count>', records: 3 }],
    }),
    asked(
      2,
      'Keeps “Fire” from the role “Seller”',
      {},
      {
        decides: true,
        words: ['The role “Seller” can press “Fire” again.'],
        said: 'b'.repeat(64),
      },
    ),
    asked(3, 'Adds the button “Lend”', {
      stuck: ['2 bookings of “Oven” are out.'],
    }),
    asked(
      4,
      'Words that people sign',
      { fit: { words: [], instead: [] } as never },
      {},
    ),
  ],
  last: [],
} as never;
const cannot = {
  ...questions,
  asks: [
    {
      ...questions.asks[3]!,
      fit: null,
      leaveOut: { cannot: 'It was signed.' },
    },
  ],
} as UpgradeQuestions;
/** One question of the page, by its place on it. */
const fieldset = (html: string, n: number) =>
  html.split('<fieldset').at(n)!.split('</fieldset>')[0]!;
const chosen = (html: string, n: number) =>
  /name="q\d+\.do" value="(\w+)" required checked/u.exec(
    fieldset(html, n),
  )?.[1];

test('the page says in words what stops each change, what is lost and what is kept, and offers nothing that cannot be', () => {
  const html = upgradeQuestionsForm(questions);
  const [, crate, fire, lend] = html.split('<fieldset');
  assert.match(crate!, /The new version has no “Shelf life” any more\./u);
  assert.match(crate!, /Crate &lt;count&gt;/u);
  assert.doesNotMatch(html, /<count>/u, 'a name of the company is markup');
  assert.match(
    crate!,
    /3 records have something saved in “Crate &lt;count&gt;”\. It is put away and kept/u,
  );
  assert.match(crate!, /\(our advice\)/u);
  assert.match(fire!, /I have read what is lost/u);
  assert.match(fire!, /The role “Seller” can press “Fire” again\./u);
  assert.doesNotMatch(
    fire!,
    /our advice/u,
    'it is advised to let somebody do more',
  );
  assert.match(lend!, /value="leaveOut" required disabled/u);
  assert.match(
    lend!,
    /<strong>Not yet:<\/strong> 2 bookings of “Oven” are out\./u,
  );
  assert.equal(
    chosen(html, 2),
    undefined,
    'something is chosen for the person',
  );
  const closed = upgradeQuestionsForm(cannot);
  assert.match(closed, /It cannot be left out\. It was signed\./u);
  assert.match(closed, /No answer of yours makes this fit/u);
  // Without scripts: one form, one button, and no ID in what a person reads.
  assert.equal(html.match(/<form/gu)?.length, 1);
  assert.doesNotMatch(html, /<script|onclick/u);
  assert.doesNotMatch(
    html.replaceAll(/value="[^"]*"/gu, ''),
    /northstar\.app/u,
    'an ID stands on the page',
  );
});

/** What a browser sends of that page, with these choices. */
test('an answer carries what was read; where something is lost only with the words that were read', () => {
  const html = upgradeQuestionsForm(questions);
  const form = sent(html, {
    'q0.do': 'change',
    'q0.word.field.label': 'Trays',
    'q1.do': 'leaveOut',
  });
  const answers = submittedAnswers(form, questions);
  assert.equal(answers.sourceReleaseId, questions.sourceReleaseId);
  assert.deepEqual(answers.read, ['b'.repeat(64)]);
  const [crate, fire] = answers.answers as {
    findings: unknown;
    answer: { do: string; to?: typeof field };
  }[];
  assert.equal(answers.answers.length, 2, 'an open question was answered');
  assert.equal(crate!.answer.to?.field.label, 'Trays');
  assert.equal(crate!.answer.to.entity, field.entity);
  assert.deepEqual(fire!.findings, [
    { code: 'RETIRED_TARGET', subject: SECRET },
  ]);
  assert.deepEqual(submittedAnswers(sent(html, {}), questions).read, []);
});

test('what does not fit comes back as it was sent, with why; answering again starts from the answers before', async () => {
  const service: UpgradeAnswering = {
    upgradeQuestions: async () => questions,
    answerUpgrade: async () =>
      ({
        status: 'refused',
        code: 'X',
        message: 'Two answers are missing.',
      }) as never,
  };
  const form = sent(upgradeQuestionsForm(questions), {
    'q0.do': 'change',
    'q0.word.field.label': 'Trays "new"',
  });
  const page = await answerUpgradePage(service, form, () => 'never');
  assert.equal(page?.done, false);
  assert.match(page.body, /data-upgrade-problem>Two answers are missing\.</u);
  assert.equal(chosen(page.body, 1), 'change');
  assert.match(page.body, /value="Trays &quot;new&quot;"/u);

  // The last answers stand there again. What lets somebody do more is told and
  // not ticked: whoever presses now decides it.
  const last = (n: number, answer: object) =>
    ({ ...place(n), findings: [], from: '', answer }) as never;
  const before = {
    ...questions,
    last: [
      last(1, {
        do: 'change',
        to: { ...field, field: { type: 'text', label: 'Trolleys' } },
      }),
      last(2, { do: 'leaveOut', with: [] }),
    ],
  } as UpgradeQuestions;
  const again = await answerAgainPage(
    { upgradeQuestions: async () => before },
    'u',
  );
  assert.equal(chosen(again!, 1), 'change');
  assert.match(fieldset(again!, 1), /value="Trolleys"/u);
  assert.equal(
    chosen(again!, 2),
    undefined,
    'the last person decided for this one who may do more',
  );
  assert.match(fieldset(again!, 2), /The last answer was to leave it out\./u);
  assert.match(again!, /the last answers that somebody gave/u);
  assert.match(again!, /name="instead" value="u"/u);
});

test('a tick and a word stay with the question they were given to', async () => {
  const form = sent(upgradeQuestionsForm(questions), {
    'q0.do': 'change',
    'q0.word.field.label': 'Trays',
    'q1.do': 'leaveOut',
  });
  // By the time it is sent other things are asked, in another order: the first
  // is gone, and the words of the second are others.
  const [crate, fire, lend] = questions.asks;
  const reworded = {
    ...fire!,
    leaveOut: { ...fire!.leaveOut, said: 'c'.repeat(64) },
  };
  let round = 0;
  const service = (now: readonly unknown[]): UpgradeAnswering => ({
    upgradeQuestions: async () =>
      ((round += 1) % 2 ? questions : { ...questions, asks: now }) as never,
    answerUpgrade: async () =>
      ({ status: 'refused', code: 'X', message: 'Others.' }) as never,
  });
  const moved = await answerUpgradePage(
    service([fire, crate]),
    form,
    () => 'never',
  );
  assert.equal(chosen(moved!.body, 1), 'leaveOut');
  assert.equal(chosen(moved!.body, 2), 'change');
  assert.match(fieldset(moved!.body, 2), /value="Trays"/u);
  const other = await answerUpgradePage(
    service([lend, reworded]),
    form,
    () => 'never',
  );
  for (const n of [1, 2])
    assert.equal(
      chosen(other!.body, n),
      undefined,
      'a tick moved to a question it was not given to',
    );
  // The same question, and by now more goes along than was read.
  const more = {
    ...crate!,
    leaveOut: {
      ...crate!.leaveOut,
      with: [{ place: place(9), title: 'A list' }],
    },
  };
  const longer = await answerUpgradePage(
    service([more]),
    sent(upgradeQuestionsForm(questions), { 'q0.do': 'leaveOut' }),
    () => 'never',
  );
  assert.equal(
    chosen(longer!.body, 1),
    undefined,
    'a tick stays where more goes along than was read',
  );
});

test('another part in the place of one that protected something: filled in, never chosen, and sent with the words that were read', async () => {
  const OTHER = 'northstar.app:field.item_keeps_for';
  const rule = (of: string) => ({ kind: 'addValidation', about: of });
  const ask = asked(
    5,
    'Bread keeps at least one day.',
    {
      change: rule(SECRET) as never,
      fit: {
        words: [],
        instead: [
          {
            id: SECRET,
            label: 'Shelf life',
            options: [{ value: OTHER, label: 'Keeps for' }],
          },
        ],
      },
    },
    { decides: true, words: ['It is checked no more.'], said: 'd'.repeat(64) },
  );
  const one = {
    ...questions,
    asks: [ask],
    last: [
      {
        ...place(5),
        findings: [],
        from: '',
        answer: { do: 'change', to: rule(OTHER) },
      },
    ],
  } as unknown as UpgradeQuestions;
  const filled = (html: string, by: string) => {
    assert.match(html, new RegExp(`value="${OTHER}" selected`, 'u'));
    assert.equal(chosen(html, 1), undefined, `${by} chose what is lost`);
  };
  const again = await answerAgainPage(
    { upgradeQuestions: async () => one },
    'u',
  );
  filled(again!, 'the last person');
  assert.match(again!, /It is not ticked, because of what is lost/u);
  assert.match(again!, /<form [^>]*autocomplete="off"/u);
  const proposed = await proposedAnswersPage(
    {
      upgradeQuestions: async () => ({ ...one, last: [] }),
      proposeUpgradeAnswers: async () => ({
        proposals: [
          {
            question: 1,
            do: 'change',
            words: [],
            instead: [[0, 0]],
            because: 'It is the same.',
          } as never,
        ],
      }),
    },
    '',
    () => '',
  );
  filled(proposed!, 'the assistant');
  assert.match(proposed!, /This one it does not choose for you/u);
  const read = (part: string) =>
    submittedAnswers(
      sent(upgradeQuestionsForm(one), {
        'q0.do': 'change',
        [`q0.part.${SECRET}`]: part,
      }),
      one,
    ).read;
  assert.deepEqual(read(OTHER), ['d'.repeat(64)]);
  assert.deepEqual(read(''), []);
});

test('the second of two people reads that somebody else answered', async () => {
  const page = await answerUpgradePage(
    {
      upgradeQuestions: async () => null,
      answerUpgrade: async (input) => {
        assert.deepEqual((input as { answers: unknown }).answers, []);
        return {
          status: 'refused',
          code: 'CUSTOMIZE_ANSWERED_ALREADY',
          message: 'Somebody else answered this in the meantime.',
        } as never;
      },
    },
    sent(upgradeQuestionsForm(questions), { 'q0.do': 'leaveOut' }),
    () => 'never',
  );
  assert.match(page!.body, /Somebody else answered this in the meantime\./u);
});

test('a letter in several paragraphs comes back to the letter', () => {
  const letter = 'Dear customer,\n\nyour oven is ready.\nThe bakery';
  const change = {
    kind: 'declareDocumentEmail',
    words: letter,
    title: 'Ready',
  };
  const fit = {
    words: [
      { path: 'words', value: letter },
      { path: 'title', value: 'Ready' },
    ],
    instead: [],
  };
  const asks = [{ ...questions.asks[0]!, change, fit }];
  const html = upgradeQuestionsForm({ ...questions, asks } as never);
  assert.match(
    html,
    /<textarea name="q0\.word\.words" rows="8">\nDear customer,/u,
  );
  assert.doesNotMatch(html, /maxlength/u);
  // As a browser sends it: with its own line ends.
  const given = (words: string, title: string) =>
    submittedAnswers(
      sent(html, {
        'q0.do': 'change',
        'q0.word.words': words,
        'q0.word.title': title,
      }),
      { ...questions, asks } as never,
    ).answers[0] as { answer: { to: typeof change } };
  const browser = letter.replaceAll('\n', '\r\n');
  assert.deepEqual(given(browser, 'Ready now').answer.to, {
    ...change,
    title: 'Ready now',
  });
  assert.equal(
    given(`${browser}\r\nMonday`, 'Ready').answer.to.words,
    `${letter}\nMonday`,
  );
});

test('where a change still does not fit, the page says which one, without a code or a sentence of a report', async () => {
  const page = await answerUpgradePage(
    {
      upgradeQuestions: async () => questions,
      answerUpgrade: async () =>
        ({
          status: 'refused',
          code: 'RETIRED_TARGET',
          message: 'A referenced subject is absent on the destination.',
          report: {
            findings: [
              { ...place(3), memberIndex: 0, code: 'RETIRED_TARGET' },
              { ...place(1), memberIndex: 0, code: 'FIELD_COLLISION' },
            ],
          },
        }) as never,
    },
    sent(upgradeQuestionsForm(questions), { 'q0.do': 'leaveOut' }),
    () => 'never',
  );
  assert.match(page!.body, /does not fit yet\. Adds the button “Lend”: /u);
  assert.match(
    page!.body,
    /Adds the field “Crate &lt;count&gt;”: This name is taken in the new version too\. Choose another one\./u,
  );
  assert.doesNotMatch(page!.body, /absent on the destination|>[^<]*RETIRED/u);
});

test('while the questions are not ready the page says so and can ask for them', async () => {
  const status = {
    upgradeStands: { state: 'asks', answers: 2 },
    upgradeRefusal: { code: 'FIELD_COLLISION', message: 'A field.' },
    upgrades: [],
  } as never;
  const html = await upgradePanel(
    {
      upgradeQuestions: async () => null,
      workOutUpgradeQuestions: async () => true,
    },
    status,
    (action, label) => `<button value="${action}">${label}</button>`,
    '',
  );
  assert.match(html, /The questions to you are not ready yet\./u);
  assert.match(html, /value="workOutUpgradeQuestions"/u);
  assert.match(html, /you can go on changing it/u);
});

test('a version that was refused since is not offered as ready', async () => {
  const shown = (refusal: object) =>
    upgradePanel(
      { upgradeQuestions: async () => null },
      {
        upgradeStands: { state: 'ours' },
        upgradeRefusal: { code: 'X', message: 'Why.', ...refusal },
        upgrades: [{ upgradeId: 'u', state: 'drafted' }],
      } as never,
      (action) => `<button value="${action}"></button>`,
      '',
    );
  const refused = await shown({});
  assert.doesNotMatch(refused, /reviewUpgrade/u);
  assert.match(refused, /This is a fault of ours/u);
  // One that could only not be put up for a decision can be read.
  assert.match(await shown({ staging: true }), /reviewUpgrade/u);
});

/** A model that says these things one after the other. */
const model = (...says: unknown[]) => {
  const heard: string[] = [];
  return {
    heard,
    next: (async ({ conversation }) => {
      heard.push(JSON.stringify(conversation));
      const input = says[heard.length - 1];
      return {
        text: '',
        toolCalls: input ? [{ id: 't', name: 'propose_answers', input }] : [],
      };
    }) as DraftingModel['next'],
  } as DraftingModel & { heard: string[] };
};
const proposals = {
  answers: [
    {
      question: 1,
      do: 'change',
      words: [{ word: 1, value: 'Trays' }],
      because: 'Only the name is taken.',
    },
    {
      question: 2,
      do: 'leaveOut',
      // It says more than it was asked: only a change has words.
      words: [{ word: 1, value: 'Fire away' }],
      because: 'Sellers could fire <again>.',
    },
    { question: 3, do: 'unsure', because: 'Ask who has the ovens.' },
    { question: 4, do: 'unsure', because: 'Read it.' },
  ],
};

test('the assistant fills the page in, presses nothing, and never chooses what lets somebody do more', async () => {
  const says = model(proposals);
  const page = await proposedAnswersPage(
    {
      upgradeQuestions: async () => questions,
      proposeUpgradeAnswers: async (read) => ({
        proposals: (await proposeAnswers(says, read))!,
      }),
    },
    '',
    () => '',
  );
  assert.equal(chosen(page!, 1), 'change');
  assert.match(fieldset(page!, 1), /value="Trays"/u);
  assert.equal(
    chosen(page!, 2),
    undefined,
    'the assistant chose what lets somebody do more',
  );
  assert.match(
    fieldset(page!, 2),
    /The assistant proposes: leave it out\.<\/strong> Sellers could fire &lt;again&gt;\. <strong>This one it does not choose for you/u,
  );
  assert.equal(chosen(page!, 3), undefined);
  // It is given what stands on the page and nothing else.
  assert.doesNotMatch(says.heard[0]!, /northstar\.app|00000001-|[ab]{64}/u);
  assert.match(says.heard[0]!, /2 bookings of “Oven” are out/u);
});

test('a wrong proposal is told once and then given up; one that cannot be is none', async () => {
  const read = [
    {
      title: 'Adds the button “Lend”',
      stops: [],
      leaveOut: {
        words: [],
        goesWithIt: [],
        decides: false,
        asksMore: false,
        saved: [],
        notYet: ['2 bookings of “Oven” are out.'],
      },
      changeToFit: null,
    },
  ];
  const one = (what: string, more: object = {}) => ({
    answers: [{ question: 1, do: what, because: 'So.', ...more }],
  });
  const learns = model(one('leaveOut'), one('unsure'));
  assert.equal((await proposeAnswers(learns, read))?.[0]?.do, 'unsure');
  assert.match(learns.heard[1]!, /Question 1 cannot be left out now\./u);
  assert.equal(await proposeAnswers(model(one('change'), {}), read), null);
  assert.equal(await proposeAnswers(model(null, null), read), null);
  assert.equal(
    await proposeAnswers(
      model(
        { answers: [{ question: 7, do: 'unsure', because: 'x' }] },
        one('leaveOut'),
      ),
      read,
    ),
    null,
  );
});

test('a signed-in person is asked only while it is open, and reads who answered and how their own answers ended', async () => {
  type State = Awaited<ReturnType<SignedUpgradeAnswers['state']>>;
  const asks = { state: 'asks', answers: 4 } as const;
  const shown = (
    state: State,
    about: Awaited<ReturnType<SignedUpgradeAnswers['questions']>> = questions,
    stands: Parameters<typeof signedUpgradePanel>[1] = asks,
  ) =>
    signedUpgradePanel(
      {
        state: async () => state,
        questions: async () => about,
        withdraw: async () => true,
      },
      stands,
      false,
      (action) => `<button value="${action}">`,
    );
  const mine = {
    requestId: 'one',
    status: 'REFUSED',
    sentence: 'Your answers were not used: it is not so.',
    open: false,
    findings: [],
  };
  const open = { open: true, asked: null, mine: null };
  const form = /data-customize-form="answerUpgrade"/u;
  for (const shut of [null, { ...open, open: false }]) {
    const html = await shown(shut);
    assert.doesNotMatch(html, form, 'it is asked while it is shut');
    assert.match(html, /It cannot be answered on this page yet/u);
  }
  assert.match(await shown(open), form);
  // Nobody is asked beside somebody who answered.
  const beside = await shown({ ...open, asked: { me: false, name: 'A <b>' } });
  assert.doesNotMatch(beside, form);
  assert.match(beside, /A &lt;b&gt; answered what the new version asked/u);
  const waits = await shown({
    ...open,
    asked: { me: true, name: 'Me' },
    mine: { ...mine, status: 'REQUESTED', sentence: 'Sent.', open: true },
  });
  assert.doesNotMatch(waits, form);
  assert.match(waits, /Sent\..*value="withdrawUpgradeAnswers"/su);
  // What did not fit stands above the questions, once.
  assert.equal(
    (await shown({ ...open, mine })).split('it is not so.').length,
    2,
  );
  const which = await shown({
    ...open,
    mine: {
      ...mine,
      findings: [
        { code: 'FIELD_COLLISION', patchId: place(1).patchId, memberIndex: 0 },
      ],
    },
  });
  assert.match(
    which,
    /data-upgrade-problem>With these answers the new version does not fit yet\. Adds the field “Crate &lt;count&gt;”: This name is taken/u,
  );
  assert.match(await shown(open, null), /data-upgrade-not-ready/u);
  const kept = await shown(open, { withheld: 'Not yours to read.' });
  assert.match(kept, /Not yours to read\./u);
  assert.doesNotMatch(kept, form);
  assert.doesNotMatch(await shown(open, questions, { state: 'waits' }), form);
});
