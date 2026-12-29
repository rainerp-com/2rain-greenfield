/**
 * SETS-1: a line that stands for a set, as a company says it in Customize:
 * chosen, changed and taken off; what is refused and why; what the approver
 * and the owner read; and what an older runtime does with it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  LINE_STOCK_SETS_OPERATION_READER,
  lineStockBindings,
  lineStockDeclarationProblem,
} from '../../packages/canonical-model/src/line-stock.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  draftLineStockEdit,
  lineStockChangeSentences,
  lineStockEditSentences,
  lineStockEditTargets,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import {
  lineStockEditForms,
  lineStockEditSubmission,
} from '../../apps/web/src/customize-screen.js';
import { base } from '../helpers/line-stock-fixture.js';
import {
  ent,
  fld,
  OFFERS,
  ORDER,
  orderChange,
  PIECES,
  quibChange,
  rel,
  setsChange,
  stockChange,
} from '../helpers/sets-design.js';

type Json = Record<string, unknown>;
const attempt = (authored: Json, change: unknown) =>
  applyCustomizationPatches(
    authored,
    [preparePatchForRecording(CustomizationPatchSchema.parse(change))],
    undefined,
    true,
  );
const changed = (authored: Json, change: unknown): Json => {
  const applied = attempt(authored, change);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return applied.authored as Json;
};
const refusal = (authored: Json, change: unknown) => {
  const applied = attempt(authored, change);
  assert.ok(applied.status !== 'applied', 'it was not refused');
  return JSON.stringify(applied);
};
const plain = [quibChange, orderChange, stockChange()].reduce<Json>(
  changed,
  base() as Json,
);
const chosen = changed(plain, setsChange('quib'));
const host = (authored: Json) =>
  lineStockBindings(authored).find(
    ({ binding }) => binding.host.entity === ent(ORDER),
  )!.binding.host;
const LINES = rel(`${PIECES}_parent`);

test('SETS-1: chosen, changed and taken off again', () => {
  assert.equal(host(plain).sets, undefined);
  const said = {
    lines: rel(`${OFFERS}_parent`),
    thing: rel(`${OFFERS}_quib`),
    quantity: fld(`${OFFERS}_how_many`),
    of: rel(`${PIECES}_part_of`),
    each: fld(`${PIECES}_for_one`),
  };
  assert.deepEqual(host(chosen).sets, said);
  // By the item instead: the link and the number of the parts stay the same.
  const other = changed(chosen, setsChange('thing'));
  assert.deepEqual(host(other).sets, {
    ...said,
    thing: rel(`${OFFERS}_thing`),
  });
  const off = changed(other, setsChange(null));
  assert.equal(host(off).sets, undefined);
  // What was written stays readable: the link and the number are ordinary.
  assert.ok(
    (off.relations as Json[]).some((r) => r.relationId === said.of) &&
      (off.fields as Json[]).some((f) => f.fieldId === said.each),
  );
  assert.deepEqual(host(changed(off, setsChange('quib'))).sets, said);
});

test('SETS-1: refused in words where it could go wrong', () => {
  const [offers, pieces] = [rel(`${OFFERS}_parent`), LINES];
  assert.match(refusal(chosen, setsChange('quib')), /by that link already/u);
  assert.match(refusal(plain, setsChange(null)), /nothing to take off/u);
  // Its own link.
  assert.match(
    refusal(plain, {
      ...setsChange('quib'),
      stock: {
        lines: pieces,
        sets: {
          thing: rel(`${PIECES}_item`),
          quantity: fld(`${PIECES}_pieces`),
        },
      },
    }),
    /the one whose lines are sold/u,
  );
  // A number of other lines.
  assert.match(
    refusal(plain, {
      ...setsChange('quib'),
      stock: {
        lines: pieces,
        sets: {
          thing: rel(`${OFFERS}_quib`),
          quantity: fld(`${PIECES}_pieces`),
        },
      },
    }),
    /Choose a number on the same lines/u,
  );
  // Both tables take stock: the goods would leave twice.
  const both = changed(
    plain,
    stockChange({
      lines: offers,
      item: rel(`${OFFERS}_thing`),
      quantity: fld(`${OFFERS}_how_many`),
    }),
  );
  assert.match(
    refusal(both, setsChange('quib')),
    /take stock themselves, so goods would leave twice/u,
  );
});

test('SETS-1: a design written by hand is refused by compile as well', () => {
  const reason = (change: (sets: Json, forged: Json) => void) => {
    const forged = structuredClone(chosen);
    const take = (forged.operations as Json[]).find(
      (o) => ((o.lineStock as Json | undefined)?.host as Json)?.sets,
    )!;
    change(((take.lineStock as Json).host as Json).sets as Json, forged);
    return lineStockDeclarationProblem(
      forged,
      new Set(
        (forged.stateMachines as { machineId: string }[]).map(
          ({ machineId }) => machineId,
        ),
      ),
    )?.reason;
  };
  assert.equal(
    reason(() => undefined),
    undefined,
  );
  assert.equal(
    reason((sets) => (sets.of = rel(`${PIECES}_item`))),
    'lineStock.sets.of',
  );
  assert.equal(
    reason((sets) => (sets.thing = rel(`${PIECES}_part_of`))),
    'lineStock.sets.thing',
  );
  assert.equal(
    reason((sets) => (sets.each = fld(`${OFFERS}_price`))),
    'lineStock.sets.each',
  );
  // Nothing the platform does not know may be required on a part.
  assert.equal(
    reason((_, forged) => {
      (forged.fields as Json[]).push({
        ...(forged.fields as Json[]).find(
          (f) => f.fieldId === fld(`${PIECES}_for_one`),
        )!,
        fieldId: fld(`${PIECES}_shade`),
        presence: 'required',
      });
    }),
    'lineStock.sets.required',
  );
});

test('SETS-1: an older runtime does not serve it', () => {
  const asks = (design: Json) =>
    postingOperationReaderFloors(design).includes(
      LINE_STOCK_SETS_OPERATION_READER,
    );
  assert.equal(asks(plain), false);
  assert.equal(asks(chosen), true);
});

test('SETS-1: the form offers the lines that can, and both sides read what happens', () => {
  const targets = lineStockEditTargets(plain).filter(
    ({ lines }) => lines === LINES,
  );
  const [target] = targets;
  const quib = `${rel(`${OFFERS}_quib`)} ${fld(`${OFFERS}_how_many`)}`;
  assert.equal(target!.sets.chosen, null);
  // Two links, each with two numbers.
  assert.equal(target!.sets.ways.length, 4);
  assert.match(
    lineStockEditForms(targets),
    /One line that stands for a set.*Offers: what “Quib” names, as many as “How many” says/su,
  );
  const drafted = draftLineStockEdit(targets, {
    ...lineStockEditSubmission({
      lines: LINES,
      shown_sets: '',
      sets: quib,
    } as never),
  });
  assert.deepEqual(drafted.stock.sets, setsChange('quib').stock.sets);
  assert.match(
    lineStockEditSentences(target!, drafted.stock).join('\n'),
    /keeps its one price and its one row/u,
  );
  assert.match(
    lineStockChangeSentences(plain, chosen).join('\n'),
    /a later version of the list changes no saved line/u,
  );
  assert.match(
    lineStockChangeSentences(chosen, changed(chosen, setsChange(null))).join(
      '\n',
    ),
    /stands for its parts any more/u,
  );
  // Somebody else chose in between.
  assert.throws(
    () =>
      draftLineStockEdit(
        lineStockEditTargets(chosen).filter(({ lines }) => lines === LINES),
        { lines: LINES, moves: {}, sets: null, shownSets: null },
      ),
    /Change what a move does/u,
  );
  assert.throws(
    () =>
      draftLineStockEdit(
        lineStockEditTargets(chosen).filter(({ lines }) => lines === LINES),
        { lines: LINES, moves: {}, sets: quib, shownSets: null },
      ),
    /Someone changed this since you opened it: which lines stand/u,
  );
});
