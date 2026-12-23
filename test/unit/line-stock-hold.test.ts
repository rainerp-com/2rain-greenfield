/**
 * CUSTOM-RESERVATION-SOURCE-1: "Hold stock for open lines" on the existing
 * "Lines take stock" change (`declareLineStock.hold`). The owner chooses the
 * moves that hold and release; nothing is held unless a move is chosen; a
 * move back to the start can never hold. APPROVAL-COMPOSES-1 (review round
 * 4, rule A): only the chosen moves release, and every move that ends the
 * record must be chosen as a release (rule B(iii)). The visual
 * builder and the AI drafter share one catalog and one member builder, so
 * they propose the same change.
 *
 * A repair order and a customer order are test cases only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { LINE_STOCK_SENTENCES } from '../../packages/customization/src/apply/line-stock.js';
import {
  draftLineStock,
  lineStockHoldSentence,
  lineStockTargets,
} from '../../packages/customization/src/line-stock-draft.js';
import {
  LINE_STOCK_HOLD_OPERATION_READER,
  lineStockDeclarationProblem,
} from '../../packages/canonical-model/src/line-stock.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { guardableMachineIds } from '../../packages/compiler/src/workflows.js';
import { compileCustomizationCandidate } from '../../packages/customization/src/index.js';
import {
  NS,
  acknowledgement,
  applyChain,
  ent,
  fld,
  hostChange,
  lineStockMember,
  parse,
  rel,
  tip,
  type Authored,
} from '../helpers/line-stock-fixture.js';
import { withoutLineNumbers } from '../helpers/without-line-numbers.js';

type Row = Record<string, unknown>;
const id = (kind: string, local: string) => `${NS}:${kind}.custom_${local}`;
const move = (record: string, label: string) =>
  id('operation', `${record}_action_${label}`);
const PARTS_USED = move('repair_order', 'parts_used');
const CANCEL = move('repair_order', 'cancel');
const REOPEN = move('repair_order', 'reopen');
/** Into Invoiced, a state no move leaves: it must be declared a release. */
const INVOICE = move('repair_order', 'invoice');
const HOLD = {
  hold: { on: [PARTS_USED], releaseOn: [CANCEL, INVOICE, REOPEN] },
};

function applied(chain: readonly unknown[]): Authored {
  const result = applyChain(chain);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status === 'applied' ? null : result),
  );
  return (result as { authored: Authored }).authored;
}
const refusal = (chain: readonly unknown[]) => {
  const result = applyChain(chain);
  return result.status === 'refused'
    ? `${result.code}: ${result.message}`
    : result.status;
};
const rows = (a: Authored, key: string) => (a[key] ?? []) as Row[];
const takeOf = (a: Authored) =>
  rows(a, 'operations').find(
    (o) =>
      o.operationId === id('operation', 'repair_order_lines_stock_draft_take'),
  ) as Row & { lineStock: { host: Row } };

test('the chosen moves become the binding hold; the release asks for the hold rung', () => {
  const a = applied([hostChange(), lineStockMember({ noun: 'parts' }, HOLD)]);
  // Exactly the chosen moves (rule A), nothing added.
  assert.deepEqual(takeOf(a).lineStock.host.hold, {
    placeMoves: [PARTS_USED],
    releaseMoves: [CANCEL, INVOICE, REOPEN],
    // APPROVAL-COMPOSES-1: where the record holds on every way in.
    holdingStates: [
      id('state', 'repair_order_done'),
      id('state', 'repair_order_parts_used'),
    ],
  });
  // Rule B(iii): with no release chosen, the moves that end the record are
  // not added; the change is refused naming them.
  assert.equal(
    refusal([
      hostChange(),
      lineStockMember({ noun: 'parts' }, { hold: { on: [PARTS_USED] } }),
    ]),
    'CUSTOMIZE_LINE_STOCK_INVALID: ' +
      LINE_STOCK_SENTENCES.holdEnding('Repair order', ['Cancel', 'Invoice']),
  );
  assert.ok(
    postingOperationReaderFloors(withoutLineNumbers(a)).includes(
      LINE_STOCK_HOLD_OPERATION_READER,
    ),
  );
  assert.equal(
    lineStockDeclarationProblem(a, guardableMachineIds(a as never)),
    null,
  );
  // Nothing is held unless a move is chosen.
  const plain = applied([hostChange(), lineStockMember({ noun: 'parts' })]);
  assert.equal(takeOf(plain).lineStock.host.hold, undefined);
  assert.ok(
    !postingOperationReaderFloors(withoutLineNumbers(plain)).includes(
      LINE_STOCK_HOLD_OPERATION_READER,
    ),
  );
});

test('a hold move must be the record own move, never a move back to the start, never both', () => {
  const code = 'CUSTOMIZE_LINE_STOCK_INVALID: ';
  const S = LINE_STOCK_SENTENCES;
  const ends = [CANCEL, INVOICE];
  for (const hold of [
    { on: [REOPEN], releaseOn: ends },
    { on: [PARTS_USED], releaseOn: [...ends, PARTS_USED] },
    { on: [id('operation', 'repair_order_update')], releaseOn: ends },
    {
      on: [PARTS_USED],
      releaseOn: [...ends, id('operation', 'other_action_x')],
    },
    // A move that ends the record must release; it can never also hold.
    { on: [INVOICE], releaseOn: ends },
  ])
    assert.equal(
      refusal([hostChange(), lineStockMember({ noun: 'parts' }, { hold })]),
      code + S.holdMoves,
      JSON.stringify(hold),
    );
  assert.equal(
    refusal([
      hostChange({ lifecycle: false }),
      lineStockMember({ noun: 'parts' }, { hold: { on: [PARTS_USED] } }),
    ]),
    code + S.holdLifecycle,
  );
});

test('the declaration check refuses a hold that places on a reopen or names no live move', () => {
  const a = applied([hostChange(), lineStockMember({ noun: 'parts' }, HOLD)]);
  const broken = (change: (hold: Row) => void) => {
    const copy = structuredClone(a);
    change(takeOf(copy).lineStock.host.hold as Row);
    return lineStockDeclarationProblem(copy, guardableMachineIds(copy as never))
      ?.reason;
  };
  assert.equal(
    broken((h) => {
      h.placeMoves = [REOPEN];
    }),
    'lineStock.hold',
  );
  assert.equal(
    broken((h) => {
      h.releaseMoves = [id('operation', 'repair_order_update')];
    }),
    'lineStock.hold',
  );
  assert.equal(
    broken((h) => {
      h.releaseMoves = [PARTS_USED];
    }),
    'lineStock.hold',
  );
  // A hold that a move ending the record would not release is refused.
  assert.equal(
    broken((h) => {
      h.releaseMoves = [CANCEL, REOPEN];
    }),
    'lineStock.hold',
  );
  // Rule B(iii) alone: Cancel leaves Open, where the record never holds
  // (Reopen releases), so dropping it changes no derived list; the check
  // that every move ending the record is a declared release refuses it.
  assert.equal(
    broken((h) => {
      h.releaseMoves = [INVOICE, REOPEN];
    }),
    'lineStock.hold',
  );
  // A drifted derived list is refused.
  assert.equal(
    broken((h) => {
      h.holdingStates = [id('state', 'repair_order_parts_used')];
    }),
    'lineStock.hold',
  );
});

test('the AI drafter and the visual builder propose the same hold from one catalog', () => {
  const host = applied([hostChange()]);
  const [target] = lineStockTargets(host);
  assert.ok(target);
  const moves = Object.fromEntries(target.moves.map((m) => [m.id, m.toStart]));
  assert.equal(moves[PARTS_USED], false);
  assert.equal(moves[REOPEN], true);
  const ends = Object.fromEntries(target.moves.map((m) => [m.id, m.ends]));
  assert.deepEqual(
    [ends[PARTS_USED], ends[CANCEL], ends[INVOICE]],
    [false, true, true],
  );
  const choice = {
    kind: 'declareLineStock',
    lineTable: rel('repair_order_lines_parent'),
    noun: 'parts',
    item: rel('repair_order_lines_item'),
    quantity: fld('repair_order_lines_qty'),
    location: { on: 'header', link: rel('repair_order_take_from') },
    hold: { on: [PARTS_USED], releaseOn: [CANCEL, INVOICE, REOPEN] },
  };
  const drafted = draftLineStock([target], choice);
  assert.deepEqual(drafted, lineStockMember({ noun: 'parts' }, HOLD));
  const viaDrafter = applied([hostChange(), drafted]);
  const viaBuilder = applied([
    hostChange(),
    lineStockMember({ noun: 'parts' }, HOLD),
  ]);
  assert.deepEqual(viaDrafter, viaBuilder);
  assert.match(
    lineStockHoldSentence(target, choice.hold),
    /held at Parts used.*released at Cancel, Invoice, Reopen, and a confirmed slip takes what it holds; until then the stock stays held\. No other move holds or releases it;.*Take works at every step/u,
  );
  // A move that ends the record is listed but can never hold.
  assert.throws(
    () => draftLineStock([target], { ...choice, hold: { on: [INVOICE] } }),
    /Choose when stock is held/u,
  );
  // A move back to the start is listed but can never hold.
  assert.throws(
    () => draftLineStock([target], { ...choice, hold: { on: [REOPEN] } }),
    /Choose when stock is held/u,
  );
  assert.throws(
    () =>
      draftLineStock([target], {
        ...choice,
        hold: { on: [PARTS_USED], releaseOn: [ent('repair_order')] },
      }),
    /Choose when the hold is released/u,
  );
});

test('review round 5 ruling 1: a second lines table of one record type cannot hold too; refused by name at draft, for the AI drafter and at compile', () => {
  const second = (extra: Row) =>
    lineStockMember(
      { noun: 'consumables' },
      {
        lines: rel('repair_order_consumables_parent'),
        item: rel('repair_order_consumables_item'),
        quantity: fld('repair_order_consumables_qty'),
        ...extra,
      },
    );
  const chain = [
    hostChange(),
    {
      kind: 'addLineTable',
      entity: ent('repair_order'),
      label: 'Consumables',
      fields: [
        { label: 'Description', type: 'text' },
        { label: 'Qty', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addLink',
      entity: ent('repair_order_consumables'),
      label: 'Item',
      target: `${NS}:entity.item`,
    },
    lineStockMember({ noun: 'parts' }, HOLD),
  ];
  const sentence = LINE_STOCK_SENTENCES.secondHold(
    'Repair order',
    'Lines',
    'Consumables',
  );
  assert.match(sentence, /Repair order already holds stock for its Lines\./u);
  assert.equal(
    refusal([...chain, second(HOLD)]),
    `CUSTOMIZE_LINE_STOCK_INVALID: ${sentence}`,
  );
  // The form and the AI drafter share this catalog: refused before apply.
  const [target] = lineStockTargets(applied(chain));
  assert.equal(target?.heldLines, 'Lines');
  const choice = {
    kind: 'declareLineStock',
    lineTable: rel('repair_order_consumables_parent'),
    item: rel('repair_order_consumables_item'),
    quantity: fld('repair_order_consumables_qty'),
    location: { on: 'header', link: rel('repair_order_take_from') },
  };
  assert.throws(() => draftLineStock([target], { ...choice, ...HOLD }), {
    message: sentence,
  });
  assert.equal(draftLineStock([target], choice).hold, undefined);
  // The second table still takes stock without a hold.
  const a = applied([...chain, second({})]);
  const problem = (authored: Authored) =>
    lineStockDeclarationProblem(
      authored,
      guardableMachineIds(authored as never),
    )?.reason;
  assert.equal(problem(a), undefined);
  // The declaration check alone, with the same valid hold on both bindings.
  const both = structuredClone(a);
  const other = rows(both, 'operations').find(
    (o) =>
      o.operationId ===
      id('operation', 'repair_order_consumables_stock_draft_take'),
  ) as Row & { lineStock: { host: Row } };
  other.lineStock.host.hold = structuredClone(takeOf(both).lineStock.host.hold);
  assert.equal(problem(both), 'lineStock.secondHold');
  // The compiler refuses the same release, naming the rule in plain words.
  const result = compileCustomizationCandidate({
    acknowledgement: acknowledgement(),
    base: both,
    chain: [
      parse({
        kind: 'addRecordType',
        label: 'Note',
        fields: [{ label: 'Name', type: 'text', required: true }],
      }),
    ],
    parent: tip(),
    sandbox: {
      kind: 'processIsolatedCompile',
      heapLimitBytes: 2 * 1024 * 1024 * 1024,
      wallClockLimitMilliseconds: 120_000,
    },
  });
  assert.equal(result.status, 'rejected');
  const refused = (
    result as unknown as { diagnostics: readonly Row[] }
  ).diagnostics.find((d) => d.rule === 'lineStock.secondHold');
  assert.equal(
    refused?.acceptedAlternative,
    'hold stock for one lines table of a record type only; leave out the hold on its other lines tables',
  );
});
