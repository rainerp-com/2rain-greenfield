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
  submittedAnswers,
  upgradeQuestionsForm,
  type UpgradeAnswering,
} from '../../apps/web/src/customize-upgrade-answers.js';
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
const sent = (html: string, choices: Readonly<Record<string, string>>) => ({
  ...Object.fromEntries(
    [
      ...html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/gu),
    ].map(([, name, value]) => [
      name!,
      value!
        .replaceAll('&quot;', '"')
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&amp;', '&'),
    ]),
  ),
  ...choices,
});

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

  const again = await answerAgainPage(
    service,
    {
      upgradeRefusal: null,
      upgrades: [
        {
          upgradeId: 'u',
          state: 'drafted',
          answers: [
            {
              ...place(2),
              findings: [],
              from: '',
              answer: { do: 'leaveOut', with: [] },
            } as never,
          ],
        },
      ],
    },
    'u',
  );
  assert.equal(chosen(again!, 2), 'leaveOut');
  assert.equal(chosen(again!, 1), undefined);
  assert.match(again!, /name="instead" value="u"/u);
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
    { question: 2, do: 'leaveOut', because: 'Sellers could fire <again>.' },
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
