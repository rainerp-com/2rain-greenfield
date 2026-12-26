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
