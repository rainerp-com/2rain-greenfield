/**
 * OUTSIDE-1-B1, “Try it”: the one list of questions, the part that asks one as
 * the form, the assistant, the approver and the compiler see it, and both locks,
 * over record types made up here and named by no code.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { freeQuestionId } from '../../packages/canonical-model/src/booking-free-question.js';
import {
  engineCatalogue,
  engineQuestions,
  questionProblem,
  registerEngineSourceProvider,
  type EngineQuestionDeclaration,
} from '../../packages/canonical-model/src/engine-sources.js';
import { enginesInUse } from '../../packages/canonical-model/src/engines-in-use.js';
import {
  ownPageProblem,
  OWN_PAGE_SURFACE_READER,
  ownPagesOf,
  TRY_IT_SURFACE_READER,
} from '../../packages/canonical-model/src/own-page.js';
import {
  outsidePartSchema,
  pagePartIsFor,
} from '../../packages/canonical-model/src/page-parts.js';
import { CanonicalIdSchema } from '../../packages/canonical-model/src/schemas.js';
import { changeKindFormInput } from '../../packages/customization/src/change-kinds/builder.js';
import { firstPageOffers as offersOf } from '../../packages/customization/src/change-kinds/declare-first-page.js';
import { firstPageKind } from '../../packages/customization/src/change-kinds/index.js';
import { firstPageSentences } from '../../packages/customization/src/first-page-words.js';
import { freeOf } from '../../packages/postgres-provider/src/booking-free-read.js';
import {
  openedKinds,
  partWaits,
  STAFF_PARTS_OPENABLE,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { pageManifest } from '../helpers/first-page-fixture.js';
import { lastFunctionText } from '../helpers/last-function-text.js';
import { entity, shop } from '../helpers/role-reads-fixture.js';
import {
  asksPage,
  ASKS_PAGE,
  GLINT,
  glint,
  OFFICE,
  SAID,
  TYPES,
  VORPAL,
  ZIBBET,
} from '../helpers/try-it-world.js';

type Row = Record<string, unknown>;
const made = (...changes: readonly unknown[]): Row => {
  const { authored, said } = shop(...TYPES, ...changes);
  assert.equal(said, null);
  return authored;
};
const plain = made();
const FREE = [VORPAL, ZIBBET].map((one) => freeQuestionId(entity(one)));

test('the list of questions is the one place, and a third one comes in by one row', () => {
  // The one closed list of what our engines answer; a new row is written here.
  assert.deepEqual([...engineQuestions(plain).keys()], FREE);
  registerEngineSourceProvider(glint);
  assert.deepEqual([...engineQuestions(plain).keys()], [GLINT, ...FREE]);
  // It is no source: nothing that lists, reports or runs by itself has it.
  const { sources, figures, problems } = engineCatalogue(plain);
  assert.deepEqual(problems, []);
  for (const id of [GLINT, ...FREE])
    assert.ok(!sources.has(id) && !figures.has(id));
});

test('a question that is not well formed is not there', () => {
  const [one] = glint.questions!(plain);
  const each = one!.given.each;
  const no = (more: Partial<EngineQuestionDeclaration>) =>
    questionProblem({ ...one!, ...more });
  assert.equal(no({}), null);
  assert.match(
    no({ rests: { queryIds: [], fieldIds: [] } })!,
    /rests on no right/u,
  );
  assert.match(
    no({ given: { once: [], each: { ...each, most: 26 } } })!,
    /too many lines/u,
  );
  assert.match(no({ howMany: 'sunny' })!, /no quantity/u);
  const { ofType, ...bare } = each.asks[0]!;
  assert.ok(ofType);
  assert.match(
    no({ given: { once: [], each: { ...each, asks: [bare] } } })!,
    /a record of no type/u,
  );
});

test('a page asks, is changed and stops asking; the design holds the words of the company', () => {
  const design = made(asksPage());
  const [page] = ownPagesOf(design);
  assert.equal(page!.pageId, ASKS_PAGE);
  assert.deepEqual(page!.parts[0], {
    kind: 'try',
    question: freeQuestionId(entity(ZIBBET)),
    title: 'Is a Zibbet free?',
    says: SAID,
    most: 2,
  });
  assert.deepEqual(
    enginesInUse(design)!.questions!.map(({ questionId }) => questionId),
    [GLINT, ...FREE],
  );
  // What a change does not say of the questions stays as it is.
  const less = made(asksPage(), {
    kind: 'declareFirstPage',
    page: ASKS_PAGE,
    title: 'Desk',
    parts: ['question 1', 'question 2', 'question 3'],
  });
  assert.deepEqual(ownPagesOf(less)[0]!.parts, page!.parts);
  const [words] = firstPageSentences(plain, design);
  assert.match(
    words!,
    /Up to 2, asking for 1, 2, 3 and so on finds how many there are\. Nothing is saved/u,
  );
  // Where no more than one may be asked for, there is nothing to find.
  assert.equal(words!.match(/finds how many/gu)!.length, 1);
  assert.match(
    words!,
    /1\. Try it \(“Is a Zibbet free\?”\): Is it free: Zibbets\. It answers “Yes, it is yours”, “Sorry, not then” or “Ring the counter”, never how many, and asked for more than 2 of one thing always “Ring the counter”\. /u,
  );
});

test('what a page cannot ask is refused in words', () => {
  const refused = (more: Row) => {
    const { said } = shop(...TYPES, asksPage(more));
    assert.ok(said, 'it was accepted');
    return said;
  };
  const [first] = asksPage().asks;
  assert.match(
    refused({ parts: ['question 1', 'question 2'] }),
    /Question 3 stands nowhere on the page/u,
  );
  assert.match(
    refused({ asks: [first], parts: ['question 1', 'question 2'] }),
    /Question 2 is empty/u,
  );
  assert.match(
    refused({
      asks: [{ ...first, question: 'example.glint:question.nobody' }],
      parts: ['question 1'],
    }),
    /Choose a listed question/u,
  );
  // The engine that answered is gone: the page says what stands in the way.
  const design = made(asksPage());
  assert.match(
    ownPageProblem({ ...design, queries: [] })!.rule,
    /asks a question that nothing would answer any more \(“Is a Zibbet free\?”\)/u,
  );
  // Outside it stands on no page, by the schema and by the list of readers.
  assert.ok(!pagePartIsFor('try', 'everyone'));
  assert.ok(!pagePartIsFor('try', 'customer'));
  assert.equal(
    outsidePartSchema(CanonicalIdSchema).safeParse(
      ownPagesOf(design)[0]!.parts[0],
    ).success,
    false,
  );
});

const firstPageOffers = (design: Row) =>
  offersOf(design, undefined, engineCatalogue(design));

test('the form writes what the assistant writes, and shows it again', () => {
  const offers = firstPageOffers(made(asksPage()));
  const offer = offers.find((one) => 'page' in one && one.page)!;
  const field = firstPageKind.builder.fields!.find(
    ({ name }) => name === 'asks',
  )!;
  const standing = field.groups!(offer);
  assert.equal(standing.length, 3);
  const form = Object.fromEntries([
    ...standing.flatMap((one, at) =>
      Object.entries(one).map(([name, value]) => [
        `asks:${String(at + 1)}:${name}`,
        value,
      ]),
    ),
    // A fourth that nobody chose a question for holds its starting words.
    ['asks:4:question', ''],
    ['asks:4:yes', 'Yes'],
    ['asks:4:most', '1'],
  ]);
  const input = changeKindFormInput(firstPageKind, offer, form);
  assert.deepEqual(input.asks, asksPage().asks);
  // One that is emptied keeps its place, and the others the number they are
  // placed by.
  const emptied = changeKindFormInput(firstPageKind, offer, {
    ...form,
    'asks:1:question': '',
    ...Object.fromEntries(
      asksPage().roles.map((role) => [`roles:${role}`, 'yes']),
    ),
    ...Object.fromEntries(
      ['question 2', 'question 3'].map((part, at) => [
        `parts:${String(at + 1)}`,
        part,
      ]),
    ),
  });
  const [, second, third] = asksPage().asks;
  assert.deepEqual(emptied.asks, [null, second, third]);
  const now = made(asksPage(), { kind: 'declareFirstPage', ...emptied });
  assert.deepEqual(
    ownPagesOf(now)[0]!.parts.map(
      (part) => part.kind === 'try' && part.question,
    ),
    [second!.question, third!.question],
  );
  // The box says what a higher number gives away.
  assert.match(
    field.of!.find(({ name }) => name === 'most')!.label,
    /finds how many there are/u,
  );
});

// BATCH-297: beside the panel at the side, a password, a file and several ticks.
test('a form that asks nothing says nothing of questions, and one whose question is taken off says so', () => {
  const words = {
    kind: 'declareFirstPage',
    title: 'Counter',
    roles: [OFFICE],
    texts: ['Hello'],
    parts: ['text 1'],
  };
  const form = {
    title: 'Counter',
    [`roles:${OFFICE}`]: 'yes',
    'texts:1': 'Hello',
    'parts:1': 'text 1',
    // The boxes of a question nobody chose hold their starting words.
    'asks:1:question': '',
    'asks:1:yes': 'Yes',
  };
  const formOf = (design: Row, own: boolean) =>
    changeKindFormInput(
      firstPageKind,
      firstPageOffers(design).find(
        (one) => 'questions' in one && ('page' in one && !!one.page) === own,
      )!,
      form,
    );
  // The real sign-in keeps every page closed that says the word at all.
  for (const input of [formOf(plain, false), formOf(made(words), true)])
    assert.ok(!('asks' in input), JSON.stringify(input));
  const off = formOf(made(asksPage()), true);
  assert.deepEqual(off.asks, []);
  const now = made(asksPage(), { kind: 'declareFirstPage', ...off });
  assert.deepEqual(
    ownPagesOf(now)[0]!.parts.map(({ kind }) => kind),
    ['words'],
  );
});

test('the panel at the side asks no question, and is offered none', () => {
  const panel = {
    ...asksPage(),
    menu: 'side',
    opensFirstFor: undefined,
  };
  assert.match(
    shop(...TYPES, JSON.parse(JSON.stringify(panel))).said ?? 'accepted',
    /A panel asks no question/u,
  );
  const side = firstPageOffers(plain).filter((one) => 'side' in one);
  assert.ok(side.length > 0);
  for (const one of side) {
    assert.ok(!('questions' in one));
    assert.ok(!JSON.stringify(one).includes('question 1'));
  }
});

test('a question asks for no password, no file and no ticks on a list', () => {
  const [one] = glint.questions!(plain);
  for (const type of [
    'secret',
    'file',
    'several',
    'choice',
    'company',
  ] as const)
    assert.match(
      questionProblem({
        ...one!,
        given: {
          ...one!.given,
          once: [
            {
              id: 'what',
              label: 'What',
              type,
              required: false,
              starts: 'empty',
            },
          ],
        },
      }) ?? 'accepted',
      /what a page cannot ask/u,
      `it asks what a page cannot ask: ${type}`,
    );
  // BOOKS-EASE-1: nor one of a list, or a number that a list helps with.
  for (const more of [
    { from: { sourceId: 'made:source.up', columnId: 'made:column.up' } },
    { written: true },
  ])
    assert.match(
      questionProblem({
        ...one!,
        given: {
          ...one!.given,
          once: [
            {
              id: 'what',
              label: 'What',
              type: 'text',
              required: false,
              starts: 'empty',
              ...(more as object),
            },
          ],
        },
      }) ?? 'accepted',
      /what a page cannot ask/u,
      JSON.stringify(more),
    );
});

test('an older runtime refuses a release whose page asks, and no other', () => {
  const page = { kind: 'declareFirstPage', title: 'Counter', roles: [OFFICE] };
  const asks = pageManifest(...TYPES, asksPage());
  const words = pageManifest(...TYPES, {
    ...page,
    texts: ['Hello'],
    parts: ['text 1'],
  });
  assert.equal(asks.floor, TRY_IT_SURFACE_READER);
  assert.equal(words.floor, OWN_PAGE_SURFACE_READER);
});

test('closed by its own word in all three places, alone and in a set, and by no name that opens it', () => {
  const page = asksPage();
  const set = { kind: 'changeSet', patches: [page] };
  const everything = openedKinds(['declareFirstPage', ...STAFF_PARTS_OPENABLE]);
  assert.equal(partWaits(set, everything), true, 'onNoForm lets it through');
  const { asks, ...without } = page;
  assert.ok(asks);
  assert.equal(
    partWaits({ kind: 'changeSet', patches: [without] }, everything),
    false,
  );
  assert.ok(
    lastFunctionText('north_star_internal.staff_member_closed_part').includes(
      `('declareFirstPage','$.**.asks')`,
    ),
  );
});

test('enough is a yes, too few a no, and what nobody counted neither', () => {
  const asOf = '2027-01-01T08:00:00Z';
  const from = '2027-01-04T09:00:00Z';
  const plain = { from, howMany: '1', planned: false };
  const of = (one: Row, howMany = '1') =>
    freeOf({ asOf, resources: [one] }, { ...plain, howMany });
  assert.equal(of({ kind: 'unit', unit: null, fits: true }), 'yes');
  assert.equal(of({ kind: 'unit', unit: null, fits: false }), 'no');
  assert.equal(of({ kind: 'class', unit: 'each', fits: false }), 'no');
  assert.equal(
    of({ kind: 'class', unit: 'each', fits: false, limit: true }),
    null,
  );
  assert.equal(of({ kind: 'pool', unit: null, fits: false }), null);
  assert.equal(of({ unit: null, fits: false }), null);
  assert.equal(freeOf({ asOf, resources: [] }, plain), null);
  // Begun, over, or no clock to tell it by.
  const unit = { kind: 'unit', unit: null, fits: true };
  for (const at of [from, '2027-01-04T10:00:00Z', undefined])
    assert.equal(freeOf({ asOf: at, resources: [unit] }, plain), null);
  // Finer than it is counted: half a thing, and what a pool does not keep.
  assert.equal(of(unit, '0.5'), null);
  assert.equal(of(unit, '1.0'), null);
  const pool = { kind: 'pool', unit: 'each', fits: true };
  assert.equal(of({ ...pool, available: '3' }, '1.5'), null);
  assert.equal(of({ ...pool, available: '3.00' }, '1.5'), 'yes');
  assert.equal(of({ ...pool, available: '3.00' }, '1.505'), null);
  const hours = (start: string | null) =>
    freeOf(
      {
        asOf,
        resources: [{ fits: true }],
        firstAvailable: { resources: [{ start }] },
      },
      { ...plain, planned: true },
    );
  assert.equal(hours('2027-01-04T09:00:00Z'), 'yes');
  // Free by the count, and closed at that hour.
  assert.equal(hours(null), 'no');
});
