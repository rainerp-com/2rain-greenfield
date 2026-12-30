/**
 * CLOSE-LIST-1: "ready before" in Customize. One member puts a list before a
 * step, changes it and takes it off; the form and the assistant propose the same
 * one; and no step or list is offered that would not really hold anything back.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import {
  PRESSES_THAT_ASK,
  readyBeforeProblem,
  sourceRefusal,
  untilCondition,
} from '../../packages/canonical-model/src/ready-before.js';
import { BANK_LEFT_SOURCE } from '../../packages/canonical-model/src/standing-open-sources.js';
import {
  readyBeforeKind,
  readyBeforeSentences,
  type ReadyBeforeOffer,
} from '../../packages/customization/src/change-kinds/declare-ready-before.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  parseGonePast,
  duringPress,
  inputWithPast,
} from '../../packages/runtime/src/ready-before-press.js';
import { withAllParts } from '../helpers/books-design.js';
import {
  booksAuthored,
  booksChain,
  NS,
  type Json,
} from '../helpers/monthly-books-designs.js';
import {
  CHORE,
  choreColumn,
  choreList,
  FIRING,
  kilnTypes,
  notDoneYet,
  readyBefore,
  tabOf,
} from '../helpers/ready-before-designs.js';

interface List {
  views: { viewId: string }[];
  columns: { columnId: string }[];
}
const base = [...kilnTypes(), notDoneYet];
const design = booksAuthored(base);
const tab = tabOf(design, choreList, 'Not done yet');
const FIRE = `${FIRING}_action_fire`;
const link = `${NS}:relation.${CHORE}_firing`;
const fires = (more: Json = {}) => readyBefore(FIRE, choreList, tab, more);
const refused = (...patches: readonly Json[]) => {
  const answer = booksChain([...base, ...patches]);
  assert.equal(answer.status, 'refused', JSON.stringify(answer).slice(0, 300));
  return String((answer as { message?: unknown }).message);
};
const targets = customization.customizationTargets(
  // It keeps its books here (BOOKS-PARTS-1): without the part no button closes them.
  normalizeApplicationPackage(withAllParts(design) as never) as never,
);
const offers = (targets.readyBeforeOffers ?? []) as readonly ReadyBeforeOffer[];

test('a check is put on, changed and taken off, and then nothing is left of it', () => {
  const on = booksAuthored([...base, fires()]);
  assert.deepEqual(on.readyBefore, [
    {
      operationId: `${NS}:operation.${FIRE}`,
      checks: [{ surfaceId: choreList, viewId: tab }],
    },
  ]);
  const changed = booksAuthored([...base, fires(), fires({ link })]);
  assert.deepEqual(changed.readyBefore, [
    {
      operationId: `${NS}:operation.${FIRE}`,
      checks: [{ surfaceId: choreList, viewId: tab, linkId: link }],
    },
  ]);
  const off = booksAuthored([...base, fires(), fires({ remove: 'yes' })]);
  assert.deepEqual(off, design, 'a step without it is not as it was before');
});

test('what does not hold together is refused in words', () => {
  assert.match(refused(fires(), fires()), /already waits for this list/u);
  assert.match(refused(fires({ remove: 'yes' })), /does not wait/u);
  assert.match(
    refused(fires({ until: choreColumn('name') })),
    /“Name” .* is not a day/u,
  );
  assert.match(
    refused(readyBefore(`${CHORE}_action_do`, choreList, tab, { link })),
    /do not name the record of this press/u,
  );
  assert.match(
    refused(readyBefore(`${FIRING}_create`, choreList, tab)),
    /only writes down what a person typed/u,
  );
});

test('a tab or a list that a step waits for is not taken away under it', () => {
  const on = booksAuthored([...base, fires({ due: choreColumn('until') })]);
  const { sources } = engineCatalogue(on);
  const problem = (change: (list: List) => void) => {
    const design = structuredClone(on);
    const surface = (design.surfaces as Json[]).find(
      ({ surfaceId }) => surfaceId === choreList,
    )!;
    change(surface.list as List);
    return readyBeforeProblem(
      design,
      () => sources,
      () => new Set([`${NS}:machine.${FIRING}`]),
    )?.message;
  };
  assert.equal(
    problem(() => undefined),
    undefined,
  );
  assert.match(
    problem((list) => {
      list.views = list.views.filter(({ viewId }) => viewId !== tab);
    })!,
    /“Fire” waits for a list\. “Kiln chore” has no such tab any more/u,
  );
  assert.match(
    problem((list) => {
      list.columns = list.columns.filter(
        ({ columnId }) => columnId !== choreColumn('until'),
      );
    })!,
    /does not show that column/u,
  );
  assert.match(
    refused(readyBefore(FIRE, choreList, `${NS}:list_view.custom_no_such_tab`)),
    /has no such tab any more/u,
  );
});

test('no step is offered that does not ask, and none that could lock a company out', () => {
  const offered = readyBeforeKind.builder.fields!.find(
    ({ name }) => name === 'step',
  )!.options!(offers.find(({ why }) => !why)!);
  const ids = offered.map(({ value }) => value);
  assert.ok(ids.includes(`${NS}:operation.${FIRE}`));
  const CLOSE = `${NS}:operation.bookkeeping_books_close`;
  assert.ok(ids.includes(CLOSE));
  const without = readyBeforeKind.targets!.offers(
    booksAuthored(base),
    undefined,
    engineCatalogue(booksAuthored(base)),
  ) as readonly ReadyBeforeOffer[];
  const steps = readyBeforeKind.builder.fields!.find(
    ({ name }) => name === 'step',
  )!.options!(without.find(({ why }) => !why)!).map(({ value }) => value);
  assert.ok(steps.includes(`${NS}:operation.${FIRE}`));
  assert.ok(!steps.includes(CLOSE), 'no page has a button that closes');
  const operations = design.operations as {
    operationId: string;
    effect: { kind: string; capability?: { targetId: string } };
  }[];
  for (const id of ids) {
    const { effect } = operations.find(
      ({ operationId }) => operationId === id,
    )!;
    assert.ok(
      effect.kind === 'transitionStateEffect' ||
        PRESSES_THAT_ASK[effect.capability!.targetId],
      `${id} is offered and does not ask`,
    );
  }
  // A check on one of these that nobody may go past could never be taken off.
  for (const capability of Object.keys(PRESSES_THAT_ASK))
    assert.match(
      capability,
      /^northstar\.(?:ledger|booking|time|worklog):capability\./u,
    );
  assert.deepEqual(
    ids.filter((id) => /custom.*(?:release|role)|staff|sign_in/iu.test(id)),
    [],
  );
});

test('a source that leaves rows out is not offered, whichever way it does', () => {
  const { sources } = engineCatalogue(design);
  const whole = sources.get(BANK_LEFT_SOURCE)!;
  assert.equal(sourceRefusal(whole), null);
  const ways = [
    { reaches: { column: { columnId: 'a' }, days: 1, most: 1 } },
    { untold: { one: 'a', many: 'b' } },
    { elsewhere: { one: 'a', many: 'b' } },
    { rows: 'mine' as const },
    { answersText: true as const },
    { ownStep: true as const },
    { ofOneRecord: true as const },
    { speaksOf: 'period' as const },
    { tellsAll: undefined },
  ];
  for (const way of ways)
    assert.ok(
      sourceRefusal({ ...whole, ...way } as never),
      `${Object.keys(way)[0]!} is offered`,
    );
  assert.ok(sourceRefusal(undefined));
});

test('the form and the assistant propose the same member', async () => {
  const at = offers.findIndex(({ view }) => view === tab);
  assert.ok(at >= 0, 'the list is not offered');
  const input = customization.changeKindFormInput(readyBeforeKind, offers[at], {
    step: `${NS}:operation.${FIRE}`,
    link,
    who: choreColumn('has_it'),
    due: choreColumn('until'),
    past: 'yes',
  });
  const [built] = customization.changeKindMembers(
    readyBeforeKind,
    input,
    targets,
  );
  assert.deepEqual(
    built,
    fires({
      link,
      who: choreColumn('has_it'),
      due: choreColumn('until'),
      past: 'yes',
    }),
  );
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareReadyBefore'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  let asked = 0;
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-ready-before',
      next: () => {
        const answer = answers[asked++];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
        });
      },
    },
    'Nobody fires the kiln while a chore of it is open',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

test('the approver reads what waits, for what, and who may go past it', () => {
  const to = booksAuthored([
    ...base,
    fires({ link, until: choreColumn('until'), past: 'yes' }),
  ]);
  const [said] = readyBeforeSentences(design, to);
  assert.match(
    said!,
    /“Fire \(Kiln firing\)” waits until “Kiln chore”, tab “Not done yet”, is empty/u,
  );
  assert.match(said!, /for the rows that name its record as Kiln firing/u);
  assert.match(said!, /go past open rows with a reason, which is kept/u);
  assert.match(
    readyBeforeSentences(to, design)[0]!,
    /no longer waits .* The reasons people gave stay/u,
  );
  assert.deepEqual(readyBeforeSentences(design, design), []);
  // A wait before the way back from a step can shut that way.
  const back = readyBefore('bookkeeping_books_reopen', choreList, tab);
  assert.match(
    readyBeforeSentences(design, booksAuthored([...base, back]))[0]!,
    /is the way back from another step.* better leave it off/u,
  );
  assert.doesNotMatch(said!, /way back/u);
});

test('a reason belongs to the yes and to the key of the form', async () => {
  const seen = 'a'.repeat(64);
  const past = parseGonePast([{ key: 'k', seen, reason: ' late ' }])!;
  assert.deepEqual(past, [{ key: 'k', seen, reason: 'late' }]);
  for (const wrong of [
    [{ key: 'k', seen, reason: ' ' }],
    [{ key: 'k', seen: 'x', reason: 'late' }],
    [{ key: 'k', seen, reason: 'x'.repeat(501) }],
    [past[0], past[0]],
    'late',
  ])
    assert.equal(parseGonePast(wrong), null);
  const input = { recordId: 'r' };
  assert.equal(inputWithPast('op', input), input);
  await duringPress(
    { view: {} as never, operationId: 'op', input, past, byPerson: true },
    () => {
      assert.deepEqual(inputWithPast('op', input), { input, readyPast: past });
      assert.equal(inputWithPast('other', input), input);
      return Promise.resolve();
    },
  );
});

test('the cut by the day of the press keeps a row without a day', () => {
  const operand = {
    kind: 'field',
    schemaVersion: 'v6',
    fieldId: 'a.b:field.c',
    select: 'value',
  } as never;
  assert.deepEqual(
    (untilCondition(undefined, operand, '2026-05-31').where as { kind: string })
      .kind,
    'any',
  );
  const joined = untilCondition(
    { where: { kind: 'required', schemaVersion: 'v6', operand } as never },
    operand,
    '2026-05-31',
  );
  assert.equal(joined.where.kind, 'all');
});
