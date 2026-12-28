import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  draftLineStockEdit,
  lineStockChangeSentences,
  lineStockEditTargets,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import {
  hasOwnLines,
  ownLineRoles,
} from '../../packages/canonical-model/src/own-lines.js';
import { ownLinesSentence } from '../../packages/customization/src/own-lines-words.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  lineStockBindings,
  lineStockDeclarationProblem,
  LINES_FOLLOW_OPERATION_READER,
} from '../../packages/canonical-model/src/line-stock.js';
import {
  lineStockEditForms,
  lineStockEditSubmission,
} from '../../apps/web/src/customize-screen.js';
import {
  ALL,
  followChange,
  HELPER,
  itemLaterChange,
  ownLinesChange,
  SALE,
  TRADES,
  withFollowing,
  withoutFollowing,
} from '../helpers/lines-follow-designs.js';
import {
  changed,
  entity,
  JOB,
  type Json,
  ns,
  relation,
  withoutOrderingFor,
} from '../helpers/part-for-record-designs.js';

const NONE = { held: false, putBack: false, help: false };
const refusal = (authored: Json, change: unknown) => {
  const applied = applyCustomizationPatches(
    authored,
    [preparePatchForRecording(CustomizationPatchSchema.parse(change))],
    undefined,
    true,
  );
  assert.ok(applied.status !== 'applied', 'it was not refused');
  return JSON.stringify(applied);
};
const said = (authored: Json, record: string) =>
  lineStockBindings(authored).find(
    ({ binding }) => binding.host.entity === entity(record),
  )!.binding.host.linesFollow;

test('LINES-FOLLOW-1: nothing chosen is nothing stored, and taken back the design has its bytes again', () => {
  const plain = withoutFollowing();
  const before = JSON.stringify(plain);
  for (const record of TRADES) {
    assert.equal(said(plain, record), undefined);
    const chosen = changed(plain, followChange(record, ALL));
    assert.deepEqual(said(chosen, record), ALL);
    assert.equal(
      JSON.stringify(changed(chosen, followChange(record, NONE))),
      before,
    );
  }
  // One company record type says nothing for another one.
  assert.equal(said(changed(plain, followChange(JOB, ALL)), SALE), undefined);
  assert.equal(JSON.stringify(plain), before);
});

test('LINES-FOLLOW-1: an older runtime does not serve it', () => {
  const plain = withoutFollowing();
  const asks = (design: Json) =>
    postingOperationReaderFloors(design).includes(
      LINES_FOLLOW_OPERATION_READER,
    );
  assert.equal(asks(plain), false);
  assert.equal(asks(changed(plain, followChange(JOB, ALL))), true);
});

test('LINES-FOLLOW-1: refused in words where it has nothing to stand on', () => {
  const free = withoutOrderingFor(false);
  assert.match(
    refusal(free, followChange(JOB, { ...NONE, held: true })),
    /No move of Jobs holds stock/u,
  );
  assert.match(
    refusal(free, followChange(JOB, { ...NONE, help: true })),
    /nothing to help each other with/u,
  );
  assert.match(
    refusal(withoutOrderingFor(true), followChange(JOB, ALL)),
    /Say first that part of a slip can come back/u,
  );
  // A design written by hand is refused by compile as well.
  const forged = structuredClone(free);
  const take = (forged.operations as Json[]).find((o) => o.lineStock)!;
  ((take.lineStock as Json).host as Json).linesFollow = { held: true };
  assert.equal(
    lineStockDeclarationProblem(
      forged,
      new Set(
        (forged.stateMachines as { machineId: string }[]).map(
          ({ machineId }) => machineId,
        ),
      ),
    )?.reason,
    'lineStock.linesFollow',
  );
});

test('LINES-FOLLOW-1: the form asks three things, and the approver reads each in words', () => {
  const plain = withoutFollowing();
  const targets = lineStockEditTargets(plain);
  const form = lineStockEditForms(targets);
  assert.match(form, /When a line is changed later/u);
  const drafted = draftLineStockEdit(targets, {
    ...lineStockEditSubmission({
      lines: relation(`${SALE}_lines_parent`),
      follow_shown: '1',
      'follow:held': '1',
      'follow:help': '1',
    } as never),
  });
  assert.deepEqual(drafted.stock.linesFollow, {
    held: true,
    putBack: false,
    help: true,
  });
  const chosen = changed(plain, drafted);
  const words = lineStockChangeSentences(plain, chosen).join('\n');
  assert.match(
    words,
    /A line of Counter sales can be changed while stock is held/u,
  );
  assert.match(words, /Never the stock of another record/u);
  assert.doesNotMatch(words, /goes back and where/u);
  assert.match(
    lineStockChangeSentences(plain, withFollowing()).join('\n'),
    /One yes puts it back in stock at the cost it left at and changes the line, or does neither/u,
  );
  // Somebody else chose in between.
  assert.throws(
    () =>
      draftLineStockEdit(lineStockEditTargets(chosen), {
        lines: relation(`${SALE}_lines_parent`),
        moves: {},
        linesFollow: ALL,
        shownLinesFollow: NONE,
      }),
    /Someone changed this since you opened it: what happens when a line is changed/u,
  );
});

test('LINES-FOLLOW-1: a line may stand without its item, chosen later by one action with the right that edits it', () => {
  const plain = withoutFollowing({ billed: true });
  const later = changed(plain, itemLaterChange(JOB));
  const operations = later.operations as Json[];
  const { host } = lineStockBindings(later).find(
    ({ binding }) => binding.host.entity === entity(JOB),
  )!.binding;
  const setter = operations.find(
    (o) => o.operationId === host.itemLater!.setBy,
  )!;
  const edit = operations.find(
    (o) =>
      (o.effect as Json).kind === 'updateRecordEffect' &&
      ((o.effect as Json).entity as Json).targetId === host.lineEntity,
  )!;
  assert.deepEqual(setter.permission, edit.permission);
  assert.equal(setter.confirmation, 'humanRequired');
  assert.match(String(host.itemLater!.words), /lines_description$/u);
  const link = (design: Json) =>
    (design.relations as Json[]).find((r) => r.relationId === host.item)!;
  assert.equal(link(plain).required, true);
  assert.equal(link(later).required, false);
  assert.ok(
    postingOperationReaderFloors(later).includes(LINES_FOLLOW_OPERATION_READER),
  );
  // Said once; the approver reads all of it, and the other type keeps its own.
  assert.match(
    refusal(later, itemLaterChange(JOB)),
    /can be chosen later already/u,
  );
  const words = lineStockChangeSentences(plain, later).join('\n');
  assert.match(words, /no bill takes it/u);
  assert.match(words, /no permission is added/u);
  assert.doesNotMatch(words, /Counter sales/u);
  const form = lineStockEditForms(lineStockEditTargets(later));
  assert.match(form, /name="item_later"/u);
  assert.match(form, /written in words alone \(“Description”\)/u);
  assert.deepEqual(
    draftLineStockEdit(
      lineStockEditTargets(plain),
      lineStockEditSubmission({
        lines: relation(`${JOB}_lines_parent`),
        item_later: '1',
      } as never),
    ).stock,
    itemLaterChange(JOB).stock,
  );
  // Written by hand: a link every line must have cannot be chosen later.
  const forged = structuredClone(later);
  link(forged).required = true;
  const machines = new Set(
    (forged.stateMachines as { machineId: string }[]).map((m) => m.machineId),
  );
  assert.equal(
    lineStockDeclarationProblem(forged, machines)?.reason,
    'lineStock.itemLater',
  );
});

test('LINES-FOLLOW-1: one choice holds a role to its own lines for every action that touches one', () => {
  const plain = changed(withoutFollowing(), itemLaterChange(JOB));
  assert.equal(ownLineRoles(plain).size, 0);
  const own = changed(plain, ownLinesChange(JOB));
  const table = entity(`${JOB}_lines`);
  const touching = (own.operations as Json[]).filter(
    (o) => ((o.effect as Json).entity as Json | undefined)?.targetId === table,
  );
  const kinds = (of: readonly Json[]) =>
    of.map((o) => (o.effect as Json).kind).sort();
  const held = ownLineRoles(own);
  assert.deepEqual(
    kinds(touching.filter((o) => held.has(String(o.operationId)))),
    [
      'archiveRecordEffect',
      'restoreRecordEffect',
      'setRelationEffect',
      'updateRecordEffect',
    ],
  );
  assert.deepEqual([...held.values()], Array(4).fill([HELPER]));
  assert.ok(hasOwnLines(own));
  assert.ok(
    postingOperationReaderFloors(own).includes(LINES_FOLLOW_OPERATION_READER),
  );
  // Only on lines, once, and taken back it is gone.
  assert.match(
    refusal(plain, {
      ...ownLinesChange(JOB),
      target: { kind: 'operation', id: `${ns}operation.${JOB}_update` },
    }),
    /Choose lines of a record/u,
  );
  assert.match(refusal(own, ownLinesChange(JOB)), /already restricted/u);
  const { target, roleKey } = ownLinesChange(JOB);
  assert.equal(
    JSON.stringify(
      changed(own, { kind: 'unNarrowPermission', target, roleKey }),
    ),
    JSON.stringify(plain),
  );
  const words = ownLinesSentence('helper', 'Jobs lines');
  assert.match(words, /adds Jobs lines as before/u);
  assert.match(words, /Another role of the same person .+ lifts it/u);
  assert.match(words, /No permission is added/u);
});
