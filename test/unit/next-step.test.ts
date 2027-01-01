/**
 * NEXT-STEP-1: what a company says comes next at each stage of a record, on
 * rounds and papers, types made up in this test. Any button of the record
 * counts, also one that makes another record and one over its list; it is taken
 * back, kept through an upgrade, and a company that says nothing keeps its
 * design byte for byte.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  lookEditor,
  lookSubmission,
} from '../../apps/web/src/customize-page-look.js';
import { chosenNextButtons, pageLook } from '../../apps/web/src/page-look.js';
import {
  joinedPressNotes,
  needsReadingBeforeOpen,
  pressNotes,
} from '../../apps/web/src/press-notes.js';
import { creationNotes } from '../../packages/runtime/src/press-notes.js';
import { insertsWhatItReadsBack } from '../../packages/canonical-model/src/capability-inserts.js';
import {
  canonicalizeAndHash,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { compilePresentation } from '../../packages/canonical-model/src/surface-presentation.js';
import {
  PRESENTATION_NEXT_SURFACE_READER,
  PRESENTATION_PAGE_SURFACE_READER,
} from '../../packages/canonical-model/src/surface-presentation-schema.js';
import { stageOfStep } from '../../packages/canonical-model/src/surface-page-look.js';
import {
  presentationReplayProblem,
  presentationTargets,
} from '../../packages/customization/src/presentation-revision.js';
import { renderReleaseDiff } from '../../packages/customization/src/index.js';
import { pageManifest, ROUND, surface } from '../helpers/first-page-fixture.js';
import {
  BACK,
  LOADING,
  ON_ROAD,
  ROUND_PAGE,
  roundButton,
  roundLook,
  roundPage,
  YARD_WITH_PAPERS,
} from '../helpers/next-step-design.js';
import { changed } from '../helpers/part-for-record-designs.js';
import { shop } from '../helpers/role-reads-fixture.js';
import { REPAIR_SHOP } from '../helpers/starter-repair-shop.js';
import { company, takeAll } from '../helpers/starter-rounds.js';

type Row = Record<string, unknown>;

test('only the receipt for the record being opened can be left unread', () => {
  const receipt = creationNotes('paper', 'Made the paper.', []);
  const named = pressNotes(receipt);
  const warning = pressNotes({ notes: ['One line was left out.'] });
  const before = (...steps: ReturnType<typeof pressNotes>[]) =>
    needsReadingBeforeOpen(joinedPressNotes(steps), 'paper');
  assert.equal(before(pressNotes(null)), false);
  assert.equal(before(named), false);
  assert.equal(needsReadingBeforeOpen(named, 'round'), true);
  assert.equal(before(warning, named), true);
  assert.equal(before(named, warning), true);
  assert.equal(before(pressNotes({ ...receipt, takenBack: true })), true);
  assert.equal(
    before(pressNotes({ notes: warning.notes, namesMade: 1 })),
    true,
  );
  assert.equal(
    before(pressNotes(creationNotes('paper', 'Made it.', warning.notes))),
    true,
  );
  assert.equal(before(pressNotes({ ...receipt, noteReads: [] })), true);
});

const { authored } = shop(...YARD_WITH_PAPERS) as unknown as { authored: Row };
const button = (label: string) => roundButton(authored, label);
const PAPER = button('Write the paper');
const SEND = button('Send off');
const LEAVE = button('Leave');
const next = [
  { stage: LOADING, buttons: [SEND, LEAVE] },
  { stage: ON_ROAD, buttons: [PAPER] },
  { stage: BACK, buttons: [] },
];
const pageIn = (design: Row) =>
  (design.surfaces as Row[]).find((one) => one.surfaceId === ROUND_PAGE)!;
const shown = (design: Row) => {
  const model = normalizeApplicationPackage(
    structuredClone(design) as never,
  ) as unknown as { surfaces: Row[] };
  const page = model.surfaces.find((one) => one.surfaceId === ROUND_PAGE)!;
  return {
    ...page,
    ...(page.presentation
      ? { presentation: compilePresentation(model as never, page) }
      : {}),
  } as never;
};
const at = (stateId: string) => {
  const { fieldId } = (
    pageIn(authored) as {
      composition: {
        presentation: { progression: { steps: never[] } };
      };
    }
  ).composition.presentation.progression.steps
    .map((step) => stageOfStep(step)!)
    .find((one) => one.stateId === stateId)!;
  return { values: { [fieldId]: stateId } } as never;
};

test('every button of the record can come next, also one that makes a record and one of its list', () => {
  const { page } = roundPage(authored);
  assert.deepEqual(
    page!.stages.map((one) => one.label),
    ['Loading', 'On the road', 'Back'],
  );
  assert.deepEqual(
    page!.listButtons.map((one) => [one.label, one.listId]),
    [['Send off', surface(`${ROUND}_list`)]],
  );
  assert.deepEqual(
    page!.buttons.filter((one) => one.makes).map((one) => one.label),
    ['Write the paper'],
  );
  const design = changed(authored, roundLook(authored, { nextSteps: next }));
  const live = shown(design);
  assert.deepEqual(chosenNextButtons(live, at(LOADING)), [SEND, LEAVE]);
  assert.deepEqual(chosenNextButtons(live, at(ON_ROAD)), [PAPER]);
  assert.deepEqual(chosenNextButtons(live, at(BACK)), [], 'nothing comes next');
});

test('what was not said is left to the page, and a design that says nothing keeps every byte', () => {
  assert.equal(chosenNextButtons(shown(authored), at(LOADING)), undefined);
  const design = changed(
    authored,
    roundLook(authored, { nextSteps: [next[1]!] }),
  );
  assert.equal(chosenNextButtons(shown(design), at(LOADING)), undefined);
  // A page with a look of its own and no next step says none of it.
  const only = roundLook(authored, {
    buttons: [{ button: LEAVE, purpose: 'main' }],
  });
  assert.equal('nextSteps' in only, false);
  assert.doesNotMatch(JSON.stringify(only), /goesTo|nextSteps/u);
  const floor = (made: (design: Row) => Row) =>
    pageManifest(...YARD_WITH_PAPERS, made).floor;
  const plain = (design: Row) =>
    roundLook(design, {
      buttons: [{ button: LEAVE, purpose: 'main' }],
    }) as Row;
  assert.ok(floor(plain) < PRESENTATION_NEXT_SURFACE_READER);
  assert.ok(floor(plain) >= PRESENTATION_PAGE_SURFACE_READER);
  assert.ok(
    floor((design) => roundLook(design, { nextSteps: [next[1]!] }) as Row) >=
      PRESENTATION_NEXT_SURFACE_READER,
    'an older reader would offer another button',
  );
});

test('it is changed stage by stage, and taken back, on a live design', () => {
  const live = changed(authored, roundLook(authored, { nextSteps: next }));
  const second = changed(
    live,
    roundLook(live, { nextSteps: [{ stage: ON_ROAD, buttons: [] }] }),
  );
  assert.deepEqual(chosenNextButtons(shown(second), at(ON_ROAD)), []);
  assert.deepEqual(chosenNextButtons(shown(second), at(LOADING)), [
    SEND,
    LEAVE,
  ]);
  const third = changed(
    second,
    roundLook(second, { nextSteps: next.map(({ stage }) => ({ stage })) }),
  );
  assert.equal(chosenNextButtons(shown(third), at(LOADING)), undefined);
  assert.doesNotMatch(JSON.stringify(pageIn(third).presentation), /nextSteps/u);
});

test('after a button that makes one record the person may stand on it, and after no other', () => {
  const look = roundLook(authored, {
    buttons: [{ button: PAPER, goesTo: 'made' }],
  });
  const design = changed(authored, look);
  const page = pageLook(
    { ...(shown(design) as object), surfaceRole: 'record' } as never,
    null,
  )!;
  assert.equal(page.goesToMade(PAPER), true);
  assert.equal(page.goesToMade(LEAVE), false);
  assert.throws(
    () =>
      changed(
        authored,
        roundLook(authored, { buttons: [{ button: LEAVE, goesTo: 'made' }] }),
      ),
    /makes no record a person could stand on/u,
  );
});

test('a stage or a button that is not of this record is refused', () => {
  for (const [step, why] of [
    [
      { stage: ON_ROAD, buttons: ['northstar.app:operation.nowhere'] },
      /Choose the next step at “On the road”/u,
    ],
    [
      { stage: 'northstar.app:state.nowhere', buttons: [] },
      /one of the stages/u,
    ],
  ] as const)
    assert.throws(() => roundLook(authored, { nextSteps: [step] }), why);
  const member = roundLook(authored, { nextSteps: next });
  const twice = {
    ...member,
    nextSteps: [member.nextSteps![0]!, member.nextSteps![0]!],
  };
  assert.throws(() => changed(authored, twice), /Say once what comes next/u);
});

test('on another base what went is named, and a button that was taken off is passed over', () => {
  const member = roundLook(authored, { nextSteps: next });
  const model = (design: Row) =>
    normalizeApplicationPackage(structuredClone(design) as never) as never;
  assert.equal(presentationReplayProblem(model(authored), member), null);
  const without = structuredClone(authored);
  const list = (without.surfaces as Row[]).find(
    (one) => one.surfaceId === surface(`${ROUND}_list`),
  )!;
  delete list.popupActions;
  assert.deepEqual(presentationReplayProblem(model(without), member), {
    subject: SEND,
    message: 'removed button',
  });
  // Taken off a live design: the stage keeps its other button.
  const revision: Row = { ...member };
  delete revision.kind;
  pageIn(without).presentation = revision;
  const target = roundPage(without);
  assert.deepEqual(target.inert, [`${LOADING}/${SEND}`]);
  const again = roundLook(without, {
    buttons: [{ button: LEAVE, purpose: 'main' }],
  });
  assert.deepEqual(
    again.nextSteps?.map((one) => one.buttons),
    [[LEAVE], [PAPER], []],
  );
});

test('the form says what stands, drafts what the assistant would, and the approver reads it', () => {
  const live = changed(authored, roundLook(authored, { nextSteps: next }));
  const html = lookEditor(roundPage(live));
  assert.match(html, /What comes next/u);
  assert.match(html, /Send off \(from its list, for this one\)/u);
  assert.match(
    html,
    /name="next2_0"><option value="">As the page works it out<\/option><option value="none" selected>/u,
  );
  const page = roundPage(authored);
  const value = (label: string) =>
    `b${String(page.page!.buttons.findIndex((one) => one.label === label))}`;
  const form = {
    looks: ROUND_PAGE,
    look: 'next',
    source: canonicalizeAndHash(page as never).contentHash,
    next0_0: 'l0',
    next0_1: value('Leave'),
    next1_0: value('Write the paper'),
    next2_0: 'none',
  };
  const made = lookSubmission([page], form);
  assert.deepEqual(
    made.nextSteps,
    roundLook(authored, { nextSteps: next }).nextSteps,
  );
  assert.throws(
    () => lookSubmission([page], { ...form, next2_1: value('Leave') }),
    /either that nothing comes next, or which button does/u,
  );
  const model = (design: Row) =>
    normalizeApplicationPackage(structuredClone(design) as never) as never;
  const said = renderReleaseDiff({
    diff: {
      changes: [
        {
          constructKind: 'surfaceDefinition',
          changeKind: 'changed',
          subjectId: ROUND_PAGE,
        },
      ],
    } as never,
    from: model(authored),
    to: model(live),
    storage: [],
  }).text;
  assert.match(
    said,
    /the next step at Loading is Send off, else Leave, whichever a person may press first\./u,
  );
  assert.match(said, /the next step at Back is none/u);
});

test('a slip that was made and set ready in one press counts as made; a move of a linked record does not', () => {
  const made = company(REPAIR_SHOP);
  takeAll(made);
  const { operations } = made.design() as unknown as {
    operations: {
      label: string;
      operationId: string;
      effect: { kind: string; capability?: { targetId: string } };
    }[];
  };
  const inserts = (label: string) =>
    operations
      .filter(
        (one) => one.label === label && /custom_repairs/u.test(one.operationId),
      )
      .map(insertsWhatItReadsBack);
  assert.deepEqual(inserts('Take parts and work from stock'), [true]);
  assert.deepEqual(inserts('Take from stock'), [false]);
  assert.deepEqual(inserts('Cancel'), [false]);
});

test('a ready-made step finds the button whatever the company calls its lines', () => {
  const made = company(REPAIR_SHOP);
  takeAll(made);
  const order = presentationTargets(
    normalizeApplicationPackage(made.design() as never) as never,
  ).find((one) => /custom_repairs_detail$/u.test(one.surfaceId))!;
  const label = (id: string) =>
    order.page!.buttons.find((one) => one.id === id)?.label;
  const [, open] = order.current!.nextSteps!;
  assert.deepEqual(open!.buttons.map(label), [
    'Take parts and work from stock',
    'Bill lines',
  ]);
  assert.deepEqual(
    order.current!.buttons?.flatMap((one) =>
      one.goesTo === 'made' ? [label(one.buttonId)] : [],
    ),
    ['Take parts and work from stock', 'Bill lines'],
  );
});
