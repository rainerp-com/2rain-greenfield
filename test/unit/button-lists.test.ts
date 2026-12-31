/**
 * OUTSIDE-1-A5: what a button that makes a record with several lists may say,
 * what it is refused for, what the approver reads, and that the form, the
 * assistant and the member come to the same bytes. Made-up types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { declaresCreatedLists } from '../../packages/canonical-model/src/created-lists.js';
import {
  type DocumentGenerationDeclaration,
  documentGenerationsOf,
} from '../../packages/canonical-model/src/document-generation.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/normalize.js';
import { applyOne } from '../../packages/customization/src/apply.js';
import {
  CustomizationPatchSchema,
  type SingleCustomizationPatch,
} from '../../packages/customization/src/patch.js';
import {
  answerButtons,
  draftButtonAnswers,
} from '../../packages/customization/src/button-answers-draft.js';
import { changedAnswerSentences } from '../../packages/customization/src/created-lists-words.js';
import {
  documentGenerationSentence,
  documentGenerationTargets,
  draftDocumentGeneration,
} from '../../packages/customization/src/document-generation-draft.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import {
  answer,
  crew,
  draftedQuillon,
  entity,
  field,
  gaffles,
  lent,
  MAKE,
  makeQuillon,
  paces,
  pairs,
  QUIL,
  quillonHouse,
  sold,
  thing,
  THINGS,
  ZIB,
} from '../helpers/button-lists-design.js';

const plain = quillonHouse([]);
type Authored = typeof plain.authored;
/** The design after one more change, or what the change is refused for. */
const after = (before: Authored, patch: object) => {
  const authored = structuredClone(before);
  const refused = applyOne(
    authored,
    CustomizationPatchSchema.parse(patch) as SingleCustomizationPatch,
    [],
  );
  return { authored, message: refused && JSON.stringify(refused) };
};
const buttonOf = (authored: Authored) =>
  (
    authored.documentGenerations as unknown as DocumentGenerationDeclaration[]
  ).find((one) => one.operationId === MAKE);
const refusedFor = (target: object): string =>
  after(plain.authored, makeQuillon(target)).message ?? 'nothing was refused';

void test('OUTSIDE-1-A5: a line never stands in two lists: the design says so', () => {
  const both = /copies Things into two lists.*no line stands in two lists/u;
  // No choice at all, one of them without, another choice, a shared answer.
  assert.match(
    refusedFor({
      lines: { ...lent, only: undefined },
      moreLines: [{ ...sold, only: undefined }],
    }),
    both,
  );
  assert.match(refusedFor({ lines: { ...lent, only: undefined } }), both);
  assert.match(
    refusedFor({
      moreLines: [
        {
          ...sold,
          only: {
            field: field(THINGS, 'shade'),
            options: [answer(THINGS, 'shade', 'red')],
          },
        },
      ],
    }),
    both,
  );
  assert.match(
    refusedFor({
      moreLines: [
        {
          ...sold,
          only: { ...sold.only, options: [thing('sell'), thing('lend')] },
        },
      ],
    }),
    both,
  );
});

void test('OUTSIDE-1-A5: an answer without a partner refuses the button', () => {
  assert.match(
    refusedFor({ answers: [{ ...paces[0], map: paces[0]!.map.slice(1) }] }),
    /does not say what “Quick” of Pace becomes/u,
  );
  assert.match(
    refusedFor({
      answers: [
        {
          ...paces[0],
          map: [
            ...paces[0]!.map.slice(1),
            { ...paces[0]!.map[0], to: answer(ZIB, 'pace', 'quick') },
          ],
        },
      ],
    }),
    /give each answer one partner from the answers of both/u,
  );
  // A choice under the plain copies has no partners at all.
  assert.match(
    refusedFor({
      answers: undefined,
      header: pairs([ZIB, 'name', QUIL, 'name'], [ZIB, 'pace', QUIL, 'speed']),
    }),
    /say which answer of Speed each answer becomes/u,
  );
});

void test('OUTSIDE-1-A5: what is closed by its own word cannot come in under another', () => {
  assert.match(
    refusedFor({
      addresses: undefined,
      header: pairs([ZIB, 'name', QUIL, 'name'], [ZIB, 'spot', QUIL, 'site']),
    }),
    /Spot is an address\. List it among the addresses/u,
  );
  assert.match(
    refusedFor({
      lines: {
        ...lent,
        moments: undefined,
        map: [...lent.map, ...lent.moments],
      },
    }),
    /Needed has a time\. List it among the dates/u,
  );
});

void test('OUTSIDE-1-A5: a second button never copies a list of the first again', () => {
  const { message } = after(quillonHouse().authored, {
    ...makeQuillon({
      moments: undefined,
      addresses: undefined,
      answers: undefined,
      lines: crew,
      moreLines: undefined,
    }),
    label: 'Only the crew',
  });
  assert.match(message ?? '', /already has a button that creates/u);
});

void test('OUTSIDE-1-A5: the form’s choice, the listed offer and the member are one', () => {
  const targets = documentGenerationTargets(plain.authored);
  const target = targets.find(
    (one) => one.source === entity(ZIB) && one.entity === entity(QUIL),
  )!;
  assert.ok(target, 'the made-up pair is offered');
  const member = draftDocumentGeneration(targets, draftedQuillon(target));
  assert.deepEqual(
    member,
    makeQuillon(),
    'drafted from the list, it is the member as it is written by hand',
  );
  assert.equal(
    documentGenerationSentence(target, member),
    '“Make a quillon” on a Zibbet creates a Quillon that links back, copying Name into Name, From into Begins, Spot into Site, Pace into Speed, each Things line that is Lend in Use as a Lent things line, each Things line that is Sell in Use as a Sold things line, each Helpers line as a Crew line; once per record.',
  );
  const without = { ...draftedQuillon(target), answers: undefined };
  assert.throws(
    () => draftDocumentGeneration(targets, without),
    /Say what “Quick”, “Slow” of Pace becomes in Speed on Quillon: Fast, Calm, Other/u,
  );
});

void test('OUTSIDE-1-A5: an answer added later is named, and gets its partner', () => {
  const house = quillonHouse();
  const added = after(house.authored, {
    kind: 'addChoice',
    enumField: field(ZIB, 'pace'),
    option: 'Dawdling',
  });
  assert.equal(added.message, null, 'a company can add an answer first');
  const standing = buttonOf(house.authored)!;
  const fields = (authored: Authored) =>
    authored.fields as unknown as Parameters<typeof changedAnswerSentences>[0];
  assert.deepEqual(
    changedAnswerSentences(
      fields(house.authored),
      fields(added.authored),
      standing,
      standing,
    ),
    [
      '“Make a quillon” does not say what “Dawdling” of “Pace” becomes. Until it does, it refuses a record or line that holds it, and makes nothing.',
    ],
    'the approver of the answer reads it',
  );
  const buttons = answerButtons(added.authored);
  const pace = buttons.find((one) => one.to === field(QUIL, 'speed'))!;
  assert.deepEqual(
    pace.answers.map((one) => [one.label, one.now !== undefined]),
    [
      ['Quick', true],
      ['Slow', true],
      ['Dawdling', false],
    ],
  );
  const given = [
    ...paces[0]!.map,
    {
      from: answer(ZIB, 'pace', 'dawdling'),
      to: answer(QUIL, 'speed', 'other'),
    },
  ];
  assert.throws(
    () =>
      draftButtonAnswers(buttons, {
        button: pace.button,
        to: pace.to,
        map: paces[0]!.map,
      }),
    /Say what “Dawdling” becomes in Speed: Fast, Calm, Other/u,
  );
  const done = after(
    added.authored,
    draftButtonAnswers(buttons, {
      button: pace.button,
      to: pace.to,
      map: given,
    }),
  );
  assert.equal(done.message, null);
  const button = buttonOf(done.authored);
  assert.ok(button?.target.kind === 'create');
  assert.deepEqual(
    button.target.header.find(({ to }) => to === field(QUIL, 'speed'))?.options,
    given,
  );
  const before = buttonOf(house.authored);
  assert.deepEqual(
    { ...button.target, header: [] },
    { ...before!.target, header: [] },
    'nothing else of the button changes',
  );
});

/** To the letter what the program before these parts said of this button. */
const OLDER_WORDS =
  '“Make a quillon” on “Zibbet”: creates one “Quillon” linked back to it, copying “Name”, and up to 100 “Helpers” lines into “Crew” (copying “Who”), each calculated and checked as if a person added it. Pressing it again names the “Quillon” it made; once that is archived, or cancelled for good, it makes another. Who can use it: whoever holds this button’s own permission (at first, roles that hold every permission) and may read the first one.';
/** What the approver of a change reads of one button. */
const readOf = (before: Authored, authored: Authored, label: string) => {
  const def = (one: Authored) => normalizeApplicationPackage(one) as never;
  const { text } = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: def(before),
    to: def(authored),
    storage: [],
  });
  const line = text.split('\n').find((one) => one.includes(`“${label}” on `));
  assert.ok(line, `nothing is read of ${label}: ${text}`);
  return line;
};

void test('OUTSIDE-1-A5: the approver reads into which field each thing goes, and an older button as before', () => {
  const wide = readOf(
    plain.authored,
    quillonHouse().authored,
    'Make a quillon',
  );
  for (const said of [
    '“Name” into “Name”',
    '“From” into “Begins”',
    '“Spot” into “Site”',
    '“Needed” into “Starts”',
    '“Who” into “Who”',
    'From “Pace” into “Speed”: “Quick” becomes “Fast”, “Slow” becomes “Calm”.',
    'From “Shade” into “Colour”: “Red” becomes “Rose”, “Blue” becomes “Navy”.',
  ])
    assert.ok(wide.includes(said), `${said}\n${wide}`);
  const older = after(
    plain.authored,
    makeQuillon({
      addresses: undefined,
      answers: undefined,
      moments: undefined,
      moreLines: undefined,
      lines: crew,
    }),
  );
  assert.equal(
    readOf(plain.authored, older.authored, 'Make a quillon'),
    OLDER_WORDS,
  );
});

void test('OUTSIDE-1-A5: only such a button asks for the new reader', () => {
  const asks = (authored: Authored) => {
    const def = normalizeApplicationPackage(authored) as unknown as Parameters<
      typeof declaresCreatedLists
    >[0];
    return declaresCreatedLists(def, documentGenerationsOf(def));
  };
  const older = after(
    plain.authored,
    makeQuillon({
      addresses: undefined,
      answers: undefined,
      moments: undefined,
      moreLines: undefined,
      lines: crew,
    }),
  );
  assert.equal(older.message, null);
  assert.equal(asks(older.authored), false);
  assert.equal(asks(quillonHouse().authored), true);
  // A date with a time of a press that makes several records: none had one.
  const linked = (moments: object[] | undefined) => {
    const house = quillonHouse(gaffles.slice(0, -2));
    const all = gaffles.at(-1) as { target: object };
    const { authored, message } = after(house.authored, {
      ...all,
      target: { ...all.target, moments },
    });
    assert.equal(message, null);
    return asks(authored);
  };
  assert.equal(linked(pairs([ZIB, 'from', QUIL, 'begins'])), true);
  assert.equal(linked(undefined), false);
  const older2 = older.authored.documentGenerations as readonly {
    readonly target: object;
  }[];
  assert.deepEqual(
    Object.keys(older2[0]!.target),
    ['kind', 'entityId', 'backLinkRelationId', 'header', 'lines', 'repeat'],
    'a button of before is written as before',
  );
});
