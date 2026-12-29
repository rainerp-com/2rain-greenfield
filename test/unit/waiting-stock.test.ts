import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  draftLineStockEdit,
  lineStockChangeSentences,
  lineStockEditTargets,
  preparePatchForRecording,
  recordAdditionOffers,
} from '../../packages/customization/src/index.js';
import { drawnFrom } from '../helpers/record-part-pages.js';
import { lineStockEditForms } from '../../apps/web/src/customize-screen.js';
import {
  changed,
  JOB,
  ns,
  relation,
  waitsChange,
  withOrderingFor,
  withoutOrderingFor,
  withWaits,
  type Json,
} from '../helpers/part-for-record-designs.js';

const refusal = (authored: Json, step: string | null) => {
  const applied = applyCustomizationPatches(
    authored,
    [
      preparePatchForRecording(
        CustomizationPatchSchema.parse(waitsChange(step)),
      ),
    ],
    undefined,
    true,
  );
  assert.ok(applied.status !== 'applied', 'it was not refused');
  return JSON.stringify(applied);
};
const waits = (authored: Json) => {
  const [on] = (authored.operations as Json[]).flatMap((o) => {
    const host = (o.lineStock as Json | undefined)?.host as Json | undefined;
    return host?.orderedOn ? [host.orderedOn as Json] : [];
  });
  return on!.waits as { from: string; states: string[] } | undefined;
};
const state = (name: string) => `${ns}state.${JOB}_${name}`;

test('WAITING-STOCK-1: nothing said is nothing stored, and taking it back gives the same bytes', () => {
  const plain = withOrderingFor(true);
  assert.equal(waits(plain), undefined);
  const said = withWaits(plain, 'Draft');
  assert.deepEqual(waits(said), {
    from: state('draft'),
    states: [state('draft'), state('open')],
  });
  assert.equal(
    JSON.stringify(changed(said, waitsChange(null))),
    JSON.stringify(plain),
  );
});

test('WAITING-STOCK-1: from Open on is not a draft, though Open can go back to it', () => {
  // Reopen leads from Open to Draft: a record in Draft may never have been open.
  assert.deepEqual(waits(withWaits(withOrderingFor(), 'Open')), {
    from: state('open'),
    states: [state('open')],
  });
});

test('WAITING-STOCK-1: a step added later follows the one that was said', () => {
  const grown = changed(withWaits(withOrderingFor(), 'Open'), {
    kind: 'extendLifecycle',
    entity: `${ns}entity.${JOB}`,
    states: [{ label: 'Working' }],
    transitions: [
      { label: 'Start', from: 'Open', to: 'Working' },
      { label: 'Finish', from: 'Working', to: 'Closed' },
    ],
  });
  assert.deepEqual(waits(grown)!.states, [state('open'), state('working')]);
});

test('WAITING-STOCK-1: refused in words where it cannot be', () => {
  assert.match(
    refusal(withoutOrderingFor(true), 'Draft'),
    /Say first on what the lines of Jobs are ordered/u,
  );
  assert.match(
    refusal(withOrderingFor(), 'Cancelled'),
    /Nothing is held for a record at Cancelled/u,
  );
  assert.match(refusal(withOrderingFor(), 'Nowhere'), /no step Nowhere/u);
});

test('WAITING-STOCK-1: the form offers the steps, and the approver reads what it does', () => {
  const plain = withOrderingFor(true);
  const targets = lineStockEditTargets(plain);
  const [target] = targets.filter((t) => t.waits);
  assert.deepEqual(target!.waits, { steps: ['Draft', 'Open'], from: null });
  assert.match(
    lineStockEditForms(targets),
    /Its lines wait for stock from this step on.*Only where a move holds stock.*an offer takes no stock/su,
  );
  const drafted = draftLineStockEdit(targets, {
    lines: relation(`${JOB}_lines_parent`),
    moves: {},
    waitsFrom: 'Draft',
    shownWaitsFrom: null,
  });
  assert.deepEqual(drafted.stock, {
    lines: relation(`${JOB}_lines_parent`),
    waitsFrom: 'Draft',
  });
  const said = changed(plain, drafted);
  assert.match(
    lineStockChangeSentences(plain, said).join('\n'),
    /Lines of Jobs wait for stock from Draft on\. Goods that name no line, or more than a line needs, are held for them by themselves/u,
  );
  // Opened before somebody else said it, and not changed: nothing is sent.
  assert.throws(
    () =>
      draftLineStockEdit(lineStockEditTargets(said), {
        lines: relation(`${JOB}_lines_parent`),
        moves: {},
        waitsFrom: null,
        shownWaitsFrom: null,
      }),
    /Change what a move does/u,
  );
});

test('WAITING-STOCK-1: a record this person may not open is another record, and no more', async () => {
  const html = await drawnFrom('northstar.supply:source.given', {
    operationGateway: {},
    orderedFor: {
      forArrival: () =>
        Promise.resolve({ status: 'ready', letGo: false, holds: [null] }),
    },
  });
  assert.match(html, />For another record\.<\/p>/u);
  assert.doesNotMatch(html, /\d EA|Taken/u);
});

test('WAITING-STOCK-1: where a move holds and nothing is said, the approver reads that open lines take free goods', () => {
  // The same words the approver of the change reads (`orderedOnSentence`).
  const read = (authored: Json) =>
    recordAdditionOffers(authored, `${ns}entity.${JOB}`)!.orderedOn!.choices[0]!
      .sentence;
  const said = read(withoutOrderingFor(true));
  assert.match(
    said,
    /is then free stock, or held for the next line that waits/u,
    'the approver is told that it is free stock',
  );
  assert.match(
    said,
    /While a move holds stock for it, goods that name no line are held for it too, the line that waits longest first\./u,
  );
  // No move holds and nothing is said: free stock, and no more is promised.
  const quiet = read(withoutOrderingFor());
  assert.match(quiet, /is then free stock\./u);
  assert.doesNotMatch(quiet, /waits/u);
});
