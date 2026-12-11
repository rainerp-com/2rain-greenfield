/**
 * PARTS-FROM-STOCK-S2 ("Lines take stock", take on a move) and MFG block 9
 * (approval and line stock agree in either order).
 *
 * - Block 9: one rule, the same answer in both orders. An approval on a
 *   stocked record's moves refuses at apply whichever comes first (L11 from
 *   one side, L14 from the other), and the declaration check that compile,
 *   activation and load run refuses the pair however it was written.
 * - Take on a move (design §4.4, L6, L7, N7): the chosen moves, named by
 *   their move or their transition, are recorded with every sibling move
 *   into the same state; a move back into the initial state, a non-move and
 *   a record without a lifecycle refuse in a sentence. The declaration check
 *   refuses a binding that leaves a sibling out or lists a move back.
 * - Cost stays out (INV-VALUATION-DESIGN): `withCost` still refuses by name.
 *
 * A repair order and a work order are test cases only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  compileInSandbox,
  preparePatchForRecording,
  renderReleaseDiff,
} from '../../packages/customization/src/index.js';
import { LINE_STOCK_SENTENCES } from '../../packages/customization/src/apply/line-stock.js';
import { lineStockDeclarationProblem } from '../../packages/canonical-model/src/line-stock.js';
import { guardableMachineIds } from '../../packages/compiler/src/workflows.js';
import {
  NS,
  acknowledgement,
  applyChain,
  base,
  ent,
  hostChange,
  lineStockMember,
  parse,
  serializeRelease,
  tip,
  type Authored,
} from '../helpers/line-stock-fixture.js';

type Row = Record<string, unknown>;
const PARTS = { noun: 'parts' } as const;
const CODE = 'CUSTOMIZE_LINE_STOCK_INVALID: ';
const S = LINE_STOCK_SENTENCES;
const op = (local: string) => `${NS}:operation.custom_${local}`;
const tr = (local: string) => `${NS}:transition.custom_${local}`;
const RO = ent('repair_order');

const outcome = (chain: readonly unknown[]) => {
  const result = applyChain(chain);
  return result.status === 'refused'
    ? `${result.code}: ${result.message}`
    : result.status;
};
const applied = (chain: readonly unknown[]): Authored => {
  const result = applyChain(chain);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Authored }).authored;
};
const rows = (a: Authored, key: string) => (a[key] ?? []) as Row[];
const binding = (a: Authored) =>
  (
    rows(a, 'operations').find((o) => o.lineStock !== undefined)!.lineStock as {
      host: Row & { takeMoves?: string[] };
    }
  ).host;
const declaration = (a: Authored) =>
  lineStockDeclarationProblem(a, guardableMachineIds(a as never))?.reason ??
  null;

const approval = (action: string) => ({
  kind: 'requireApproval',
  entity: RO,
  action,
});
const onMove = (moves: string[]) => ({ take: { when: 'move', moves } });

/** A work order whose Start has a sibling: Resume also leads to In progress. */
const workOrder = () => ({
  ...hostChange({ label: 'Work order', lifecycle: false }),
  patches: [
    ...hostChange({ label: 'Work order', lifecycle: false }).patches,
    {
      kind: 'declareLifecycle',
      entity: ent('work_order'),
      initial: 'Planned',
      states: [
        { label: 'Planned' },
        { label: 'In progress', role: 'inProgress' },
        { label: 'On hold', role: 'blocked' },
        { label: 'Completed', role: 'success' },
      ],
      transitions: [
        { label: 'Start', from: 'Planned', to: 'In progress' },
        { label: 'Pause', from: 'In progress', to: 'On hold' },
        { label: 'Resume', from: 'On hold', to: 'In progress' },
        { label: 'Complete', from: 'In progress', to: 'Completed' },
        { label: 'Replan', from: 'On hold', to: 'Planned' },
      ],
    },
  ],
});
const WORK = { label: 'Work order', noun: 'materials' } as const;

// ------------------------------------------------------------- block 9

test('MFG block 9: an approval beside line stock refuses in either order, by one rule', () => {
  // Alone, an approval on the repair order is fine (MFG C07).
  assert.equal(outcome([hostChange(), approval('Done')]), 'applied');
  // Approval first, then stock (MFG D01a): L11.
  assert.equal(
    outcome([hostChange(), approval('Done'), lineStockMember(PARTS)]),
    CODE + S.unguardable('Repair order', 'an approval'),
  );
  // Stock first, then approval (MFG D01c, accepted before this packet): L14.
  for (const action of ['Done', 'Parts used', 'Reopen'])
    assert.equal(
      outcome([hostChange(), lineStockMember(PARTS), approval(action)]),
      CODE + S.guardedMachine('Repair order', 'parts'),
      action,
    );
  // The same with a move take, where the slip would post before the
  // move's approval exists.
  assert.equal(
    outcome([
      hostChange(),
      lineStockMember(PARTS, onMove([op('repair_order_action_parts_used')])),
      approval('Parts used'),
    ]),
    CODE + S.guardedMachine('Repair order', 'parts'),
  );
  // Taking an approval off is never refused by stock (nothing to take off
  // here: the refusal is the approval block's own).
  assert.match(
    outcome([
      hostChange(),
      lineStockMember(PARTS),
      { ...approval('Done'), required: false },
    ]),
    /does not need an approval/u,
  );
});

test('MFG block 9: the declaration check refuses an approval on a stocked record, however it was written', () => {
  const a = applied([hostChange(), lineStockMember(PARTS)]);
  assert.equal(declaration(a), null);
  // An approval written straight into the release, as a later change, an
  // upgrade replay or a hand-edited definition would carry it.
  const machine = rows(a, 'stateMachines').find(
    (m) => (m.entity as { targetId: string }).targetId === RO,
  )!;
  const done = (machine.transitions as Row[]).find((t) => t.label === 'Done')!;
  done.approval = {
    decider: {
      kind: 'permissionReference',
      schemaVersion: 'v6',
      targetId: `${NS}:permission.custom_repair_order_approve_done`,
    },
    kind: 'moveApproval',
    schemaVersion: 'v6',
  };
  // X3 alone would admit it: an approval does not make a machine unguardable.
  assert.ok(
    guardableMachineIds(a as never).has(String(machine.machineId)),
    'the machine stays guardable for X3',
  );
  assert.equal(declaration(a), 'lineStock.approval');
});

// ------------------------------------------------------- take on a move

test('S2: a move take records the chosen move, named by move or transition', () => {
  for (const named of [
    op('repair_order_action_parts_used'),
    tr('repair_order_parts_used'),
  ]) {
    const a = applied([hostChange(), lineStockMember(PARTS, onMove([named]))]);
    assert.deepEqual(binding(a).takeMoves, [
      op('repair_order_action_parts_used'),
    ]);
    assert.deepEqual(binding(a).reopenMoves, [
      op('repair_order_action_reopen'),
    ]);
    assert.equal(declaration(a), null);
  }
  // A button take records none.
  assert.equal(
    binding(applied([hostChange(), lineStockMember(PARTS)])).takeMoves,
    undefined,
  );
});

test('S2 (N7): every sibling move into the same state waits for the stock too', () => {
  const a = applied([
    workOrder(),
    lineStockMember(WORK, onMove([op('work_order_action_start')])),
  ]);
  assert.deepEqual(binding(a).takeMoves, [
    op('work_order_action_resume'),
    op('work_order_action_start'),
  ]);
  assert.deepEqual(binding(a).reopenMoves, [op('work_order_action_replan')]);
  assert.equal(declaration(a), null);
  // A binding that leaves the sibling out, or lists a move back into the
  // initial state, fails the declaration check.
  const drop = structuredClone(a);
  binding(drop).takeMoves = [op('work_order_action_start')];
  assert.equal(declaration(drop), 'lineStock.takeMoves');
  const back = structuredClone(a);
  binding(back).takeMoves = [
    op('work_order_action_replan'),
    op('work_order_action_resume'),
    op('work_order_action_start'),
  ];
  assert.equal(declaration(back), 'lineStock.takeMoves');
  const empty = structuredClone(a);
  binding(empty).takeMoves = [];
  assert.equal(declaration(empty), 'lineStock.shape');
});

test('S2 (L6, L7): a move back, a non-move, no lifecycle and per line refuse in a sentence; cost stays out', () => {
  assert.equal(
    outcome([
      hostChange(),
      lineStockMember(PARTS, onMove([op('repair_order_action_reopen')])),
    ]),
    CODE + S.initialMove('Open'),
  );
  assert.equal(
    outcome([
      hostChange(),
      lineStockMember(PARTS, onMove([op('repair_order_update')])),
    ]),
    CODE + S.notAMove('Repair order'),
  );
  assert.equal(
    outcome([
      hostChange({ lifecycle: false }),
      lineStockMember(PARTS, onMove([op('repair_order_action_parts_used')])),
    ]),
    CODE + S.lifecycle('parts'),
  );
  assert.equal(
    outcome([hostChange(), lineStockMember(PARTS, { take: { when: 'line' } })]),
    CODE + S.takeLater,
  );
  // The named seam: taking with cost (moving average) belongs to
  // INV-VALUATION-DESIGN and still refuses by name.
  assert.equal(
    outcome([
      hostChange(),
      lineStockMember(PARTS, {
        ...onMove([op('repair_order_action_parts_used')]),
        costing: 'withCost',
      }),
    ]),
    CODE + S.costLater,
  );
});

test('S2: the change summary names the move that waits for the stock', () => {
  const from = applied([hostChange()]);
  const to = applied([
    hostChange(),
    lineStockMember(PARTS, onMove([op('repair_order_action_parts_used')])),
  ]);
  const added = (key: string, idKey: string, constructKind: string) =>
    rows(to, key)
      .filter(
        (row) => !rows(from, key).some((old) => old[idKey] === row[idKey]),
      )
      .map((row) => ({
        changeKind: 'added',
        constructKind,
        subjectId: String(row[idKey]),
      }));
  const rendered = renderReleaseDiff({
    diff: {
      changes: [
        ...added('entities', 'entityId', 'entityDefinition'),
        ...added('operations', 'operationId', 'operationDefinition'),
      ],
    } as never,
    from: from as never,
    to: to as never,
    storage: [],
  });
  assert.match(
    rendered.lines.join('\n'),
    /"Parts used" moves a Repair order on only once every line with a stocked item is taken from stock; until then it refuses and names each line still to take\. A line with more taken than it now needs does not hold it\./u,
  );
});

test('S2: a repair order whose Parts used takes the parts compiles in the isolated worker', async () => {
  const chain = [
    hostChange(),
    lineStockMember(PARTS, onMove([op('repair_order_action_parts_used')])),
  ].map(parse);
  const result = await compileInSandbox({
    acknowledgement: acknowledgement(),
    base: base(),
    chain: chain.map((patch) => preparePatchForRecording(patch)),
    tip: serializeRelease(tip()),
  });
  assert.equal(
    result.status,
    'compiled',
    JSON.stringify(result.status === 'compiled' ? '' : result).slice(0, 2000),
  );
});
