/**
 * PARTS-FROM-STOCK slice 1: "Lines take stock" (`declareLineStock`) on a
 * record type built in Customize (`docs/design-notes/PARTS-FROM-STOCK.md`).
 *
 * A repair order and a fabrication job are test cases only (rule 17): the
 * same member, renamed fields, the same slip shape.
 *
 * - C11 oracle: the minted issue and return blocks equal a hand-written
 *   expected block for the repair order; a role swap fails it.
 * - A2 / C12: no create, archive, restore or Ready operation exists on the
 *   slip or the return; their update holds only in Draft; every slip-line
 *   writer inherits that guard.
 * - N4 / C28: the draft operations' permission and read-back are the slip
 *   and the return, never the record; the slip and return have their own
 *   modules; a record whose lines carry a total still takes the block.
 * - N7: the Draft -> Ready transition is declared and has no operation.
 * - Refusals in plain words (§7.1); recorded IDs replay verbatim (D5).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CUSTOMIZATION_PATCH_KINDS,
  LINE_STOCK_DRAFT_CAPABILITY,
  LINE_STOCK_IDS_ASSIGNED,
  authoredLineStockIdsProblem,
  compileInSandbox,
  deriveLineStockIds,
  preparePatchForRecording,
  renderReleaseDiff,
} from '../../packages/customization/src/index.js';
import { LINE_STOCK_SENTENCES } from '../../packages/customization/src/apply/line-stock.js';
import {
  LINE_STOCK_OPERATION_READER,
  hasLineStockLimit,
  limitedSlipQuantity,
  lineStockDeclarationProblem,
  lineStockPosition,
} from '../../packages/canonical-model/src/line-stock.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { guardableMachineIds } from '../../packages/compiler/src/workflows.js';
import { mergeExpectedTables } from '../../packages/postgres-provider/src/module-storage-materializer.js';
import {
  NS,
  acknowledgement,
  applyChain,
  base,
  baseWithArrivals,
  ent,
  fld,
  hostChange,
  lineStockMember,
  parse,
  rel,
  serializeRelease,
  tip,
  type Authored,
} from '../helpers/line-stock-fixture.js';
import { STOCK_NUMBER_OPERATION_READER } from '../../packages/canonical-model/src/inventory-document-posting.js';
import { withoutLineNumbers } from '../helpers/without-line-numbers.js';

type Row = Record<string, unknown> & {
  operationId?: string;
  permissionId?: string;
};
const PARTS = { noun: 'parts' } as const;
const SLIP = ent('repair_order_lines_stock_slip');
const SLIP_LINES = ent('repair_order_lines_stock_slip_lines');
const RETURN = ent('repair_order_lines_stock_return');
const id = (kind: string, local: string) => `${NS}:${kind}.custom_${local}`;

function applied(chain: readonly unknown[]): Authored {
  const result = applyChain(chain);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status === 'applied' ? null : result),
  );
  return (result as { authored: Authored }).authored;
}
const rows = (a: Authored, key: string) => (a[key] ?? []) as Row[];
const operation = (a: Authored, operationId: string) =>
  rows(a, 'operations').find((o) => o.operationId === operationId);
const refusal = (chain: readonly unknown[]) => {
  const result = applyChain(chain);
  return result.status === 'refused'
    ? `${result.code}: ${result.message}`
    : result.status;
};

const repairOrder = () => applied([hostChange(), lineStockMember(PARTS)]);

// ------------------------------------------------------------------ C11

/** The hand-written expected blocks for the repair order (design §12 C11). */
const EXPECTED_ISSUE = {
  bindingVersion: 'documentStock/v3',
  engine: 'northstar.inventory:capability.posting',
  header: { entity: SLIP },
  lines: { relation: rel('repair_order_lines_stock_slip_lines_parent') },
  state: {
    field: `${NS}:derived_state_field.machine.custom_repair_order_lines_stock_slip`,
    from: id('state', 'repair_order_lines_stock_slip_ready'),
    to: id('state', 'repair_order_lines_stock_slip_taken'),
  },
  roles: {
    effectiveAt: fld('repair_order_lines_stock_slip_taken_at'),
    quantity: fld('repair_order_lines_stock_slip_lines_quantity'),
    unit: fld('repair_order_lines_stock_slip_lines_unit'),
    item: rel('repair_order_lines_stock_slip_lines_item'),
    location: rel('repair_order_lines_stock_slip_lines_location'),
    costObject: rel('repair_order_lines_stock_slip_repair_order'),
    trackingNumber: fld('repair_order_lines_stock_slip_lines_lot_or_serial'),
  },
  options: {},
  effect: 'issue',
  costing: 'quantityOnly',
};
const EXPECTED_RETURN = {
  bindingVersion: 'documentStock/v3',
  engine: 'northstar.inventory:capability.posting',
  header: { entity: RETURN },
  state: {
    field: `${NS}:derived_state_field.machine.custom_repair_order_lines_stock_return`,
    from: id('state', 'repair_order_lines_stock_return_ready'),
    to: id('state', 'repair_order_lines_stock_return_returned'),
  },
  roles: {
    effectiveAt: fld('repair_order_lines_stock_return_returned_at'),
    originalIssue: rel('repair_order_lines_stock_return_parts_slip'),
  },
  options: {},
  effect: 'return',
  costing: 'quantityOnly',
  issueOperation: id('operation', 'repair_order_lines_stock_slip_take'),
};

test('C11: the minted issue and return equal the hand-written blocks for the repair order', () => {
  const a = repairOrder();
  const ids = deriveLineStockIds(ent('repair_order_lines'));
  assert.deepEqual(
    operation(a, ids.issueOperationId)?.documentPosting,
    EXPECTED_ISSUE,
  );
  assert.deepEqual(
    operation(a, ids.returnOperationId)?.documentPosting,
    EXPECTED_RETURN,
  );
  // The quantity role names the slip line's quantity, copied from the line's
  // Qty scale; the line's Price never reaches the slip.
  const quantity = rows(a, 'fields').find(
    (f) => f.fieldId === EXPECTED_ISSUE.roles.quantity,
  )!;
  assert.equal((quantity.fieldType as { scale: number }).scale, 2);
  assert.ok(
    !JSON.stringify(operation(a, ids.issueOperationId)).includes('_price'),
  );
});

test('the repair order with its lines taking stock compiles in the isolated worker', async () => {
  const chain = [hostChange(), lineStockMember(PARTS)].map(parse);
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

test('a fabrication job with material lines and the location on each line compiles to the same slip shape', async () => {
  const job = {
    label: 'Fab job',
    lines: 'Material',
    locationOn: 'line',
  } as const;
  const chain = [
    hostChange({ ...job, lifecycle: false }),
    lineStockMember({ ...job, noun: 'material' }),
  ];
  const a = applied(chain);
  const ids = deriveLineStockIds(ent('fab_job_lines'));
  const block = operation(a, ids.issueOperationId)!.documentPosting;
  const shape = (value: unknown) =>
    JSON.parse(
      JSON.stringify(value)
        .replaceAll('fab_job_lines', 'X')
        .replaceAll('repair_order_lines', 'X')
        .replaceAll('_fab_job', '_HOST')
        .replaceAll('_repair_order', '_HOST'),
    );
  assert.deepEqual(shape(block), shape(EXPECTED_ISSUE));
  assert.equal(
    rows(a, 'entities').find((e) => e.entityId === ids.slipEntityId)?.label,
    'Fab job material slip',
  );
  assert.equal(
    operation(a, ids.takeOperationId)?.label,
    'Take material from stock',
  );
  const result = await compileInSandbox({
    acknowledgement: acknowledgement(),
    base: base(),
    chain: chain.map(parse),
    tip: serializeRelease(tip()),
  });
  assert.equal(
    result.status,
    'compiled',
    JSON.stringify(result).slice(0, 2000),
  );
});

// ------------------------------------------------------------- A2 / C12

test('A2: no hand path can make, ready, archive or restore a slip or a return', () => {
  const a = repairOrder();
  for (const entity of [SLIP, RETURN]) {
    const local = entity.split('.').at(-1)!;
    // Each generic writer the compiler owes holds only in Draft: nothing
    // readies a Draft slip by hand, and a Ready slip is frozen.
    for (const [action, needed] of [
      ['update', 'draft'],
      ['archive', 'draft'],
      ['restore', 'draft'],
    ] as const) {
      const writer = operation(a, `${NS}:operation.${local}_${action}`)!;
      assert.equal(
        (writer.precondition as { value: { value: string } }).value.value,
        `${NS}:state.${local}_${needed}`,
        `${local}_${action} holds only in ${needed}`,
      );
    }
    // The Draft -> Ready move is declared (the kernel needs it) and has no
    // operation (N7): only the draft step performs it.
    const machine = rows(a, 'stateMachines').find(
      (m) => (m.entity as { targetId: string }).targetId === entity,
    )!;
    const ready = (machine.transitions as Row[]).find((t) =>
      (t.toState as { targetId: string }).targetId.endsWith('_ready'),
    )!;
    assert.ok(ready, `${local}: Draft -> Ready is declared`);
    // Only a draft capability declares it (X30 capability move); no
    // generic move operation performs it.
    const performers = rows(a, 'operations').filter((o) =>
      JSON.stringify(o.effect).includes(String(ready.transitionId)),
    );
    assert.ok(
      performers.every(
        (o) =>
          (o.effect as { kind: string }).kind ===
            'registeredCapabilityEffect' &&
          (o.effect as { capability: { targetId: string } }).capability
            .targetId === LINE_STOCK_DRAFT_CAPABILITY,
      ),
      `${local}: only the draft step performs Draft -> Ready`,
    );
    assert.equal(
      operation(a, `${NS}:operation.${local}_action_ready`),
      undefined,
      `${local}: no Ready move operation`,
    );
  }
  // Every slip-line writer inherits the header's Draft-only precondition as
  // its parent guard (the runtime's parentGuardsFromCatalog reads every
  // active update operation of the parent).
  const parent = rows(a, 'relations').find(
    (r) => r.relationId === EXPECTED_ISSUE.lines.relation,
  )!;
  assert.equal(parent.ownership, 'parentScopedChild');
  assert.equal((parent.targetEntity as { targetId: string }).targetId, SLIP);
  assert.ok(
    rows(a, 'operations').some(
      (o) =>
        (o.effect as { entity?: { targetId: string } }).entity?.targetId ===
        SLIP_LINES,
    ),
  );
});

test('W8: removing a line or archiving the record is never blocked by slip history', () => {
  const a = repairOrder();
  const behaviour = (relationId: string) =>
    rows(a, 'relations').find((r) => r.relationId === relationId)
      ?.archiveBehavior;
  assert.equal(
    behaviour(rel('repair_order_lines_stock_slip_repair_order')),
    'retainReference',
  );
  assert.equal(
    behaviour(rel('repair_order_lines_stock_slip_lines_repair_order_line')),
    'retainReference',
  );
  assert.equal(
    behaviour(rel('repair_order_lines_stock_return_repair_order')),
    'retainReference',
  );
  assert.equal(
    behaviour(rel('repair_order_lines_stock_return_parts_slip')),
    'restrict',
  );
});

// -------------------------------------------------------------- N4 / C28

test('N4: the draft operations name the slip and the return, each in its own module, never the record', () => {
  const a = repairOrder();
  const ids = deriveLineStockIds(ent('repair_order_lines'));
  const permission = rows(a, 'permissions').find(
    (p) => p.permissionId === ids.draftPermissionId,
  )!;
  assert.equal((permission.resource as { targetId: string }).targetId, SLIP);
  for (const [operationId, entity] of [
    [ids.takeOperationId, SLIP],
    [ids.putBackOperationId, RETURN],
  ] as const) {
    const o = operation(a, operationId)!;
    assert.equal(
      (o.effect as { capability: { targetId: string } }).capability.targetId,
      LINE_STOCK_DRAFT_CAPABILITY,
    );
    assert.equal(
      (o.readBack as { targetId: string }).targetId,
      entity.replace(':entity.', ':query.') + '_get',
    );
  }
  const moduleOf = (entityId: string) =>
    (
      rows(a, 'entities').find((e) => e.entityId === entityId)!.module as {
        targetId: string;
      }
    ).targetId;
  const host = moduleOf(ent('repair_order'));
  assert.notEqual(moduleOf(SLIP), host);
  assert.notEqual(moduleOf(RETURN), host);
  assert.notEqual(moduleOf(SLIP), moduleOf(RETURN));
});

// ------------------------------------------------------------- refusals

test('§7.1: each cause refuses in a plain sentence', () => {
  const S = LINE_STOCK_SENTENCES;
  const code = 'CUSTOMIZE_LINE_STOCK_INVALID: ';
  const shared = {
    ...hostChange(),
    patches: hostChange().patches.map((p) =>
      p.kind === 'addRecordType'
        ? { ...p, companyOwnership: 'tenantShared' }
        : p,
    ),
  };
  assert.equal(
    refusal([shared, lineStockMember(PARTS)]),
    code + S.notCompanyOwned,
  );
  const cases: [Record<string, unknown>, string][] = [
    [{ lines: rel('repair_order_take_from') }, S.lines],
    [{ item: rel('repair_order_lines_take_from') }, S.item],
    [{ quantity: fld('repair_order_lines_description') }, S.quantity],
    [
      { location: { on: 'line', link: rel('repair_order_take_from') } },
      S.location,
    ],
    [{ unit: fld('repair_order_lines_qty') }, S.unit],
    [
      {
        take: {
          when: 'move',
          moves: [id('operation', 'repair_order_action_parts_used')],
        },
      },
      S.takeLater,
    ],
    [{ take: { when: 'line' } }, S.takeLater],
    [
      { settledOn: [id('operation', 'repair_order_action_invoice')] },
      S.movesLater,
    ],
    [
      { putBackOn: [id('operation', 'repair_order_action_cancel')] },
      S.movesLater,
    ],
  ];
  for (const [overrides, sentence] of cases)
    assert.equal(
      refusal([hostChange(), lineStockMember(PARTS, overrides)]),
      code + sentence,
      JSON.stringify(overrides),
    );
  // L8: one block per line table.
  assert.equal(
    refusal([hostChange(), lineStockMember(PARTS), lineStockMember(PARTS)]),
    code + S.duplicate,
  );
});

test('L1 line table: the record type itself, not its lines', () => {
  const a = applied([hostChange()]);
  // A tenant line table is company-owned like its header; it refuses as a
  // line table, not as a shared type.
  const lines = rows(a, 'entities').find(
    (e) => e.entityId === ent('repair_order_lines'),
  )!;
  assert.equal(lines.companyOwnership, 'entityOwned');
  assert.equal(
    refusal([
      hostChange(),
      lineStockMember(PARTS, { recordType: ent('repair_order_lines') }),
    ]),
    'CUSTOMIZE_LINE_STOCK_INVALID: ' + LINE_STOCK_SENTENCES.isLineTable,
  );
});

// --------------------------------------------------------- recorded IDs

test('D5: IDs are recorded once before the change is saved and replay verbatim; an authored ids refuses', () => {
  const recorded = preparePatchForRecording(parse(lineStockMember(PARTS)));
  assert.deepEqual(
    (recorded as { ids?: unknown }).ids,
    deriveLineStockIds(ent('repair_order_lines')),
  );
  assert.equal(authoredLineStockIdsProblem(recorded), LINE_STOCK_IDS_ASSIGNED);
  assert.equal(
    authoredLineStockIdsProblem(parse(lineStockMember(PARTS))),
    null,
  );
  // Replaying the recorded member writes the same release.
  assert.deepEqual(
    applied([hostChange(), recorded]),
    applied([hostChange(), lineStockMember(PARTS)]),
  );
  // A recorded ID already taken refuses instead of overwriting.
  const taken = structuredClone(recorded) as { ids: Record<string, unknown> };
  taken.ids.issueOperationId = id('operation', 'repair_order_update');
  assert.match(
    String(refusal([hostChange(), taken])),
    /^CUSTOMIZE_DUPLICATE_LABEL: .*custom_repair_order_update already exists\.$/u,
  );
  assert.ok(CUSTOMIZATION_PATCH_KINDS.includes('declareLineStock'));
});

// -------------------------------------------------------- change summary

test('the change summary says what the block does in plain words', () => {
  const from = applied([hostChange()]);
  const to = repairOrder();
  const rendered = renderReleaseDiff({
    diff: { changes: diffOf(from, to) } as never,
    from: from as never,
    to: to as never,
    storage: [],
  });
  const text = rendered.lines.join('\n');
  assert.match(
    text,
    /Lines of "Repair order" take stock: "Take parts from stock" offers what is still to take of every line with a stocked item, the person chooses how much per line, and a person confirms the slip before anything leaves stock\. Quantity only, without cost\./u,
  );
  assert.match(
    text,
    /While a slip waits, the lines of that Repair order cannot be changed and it cannot be moved back to where it started\. Nobody can make or change a slip by hand\./u,
  );
  assert.match(
    text,
    /It has no menu entry: it opens from its record\. Only "Take parts from stock" makes one, and nobody can change it by hand\./u,
  );
  assert.doesNotMatch(
    text,
    /can create, change, archive and restore Repair order parts slip records/u,
  );
});

/** The added entities and operations, as the release diff reports them. */
function diffOf(from: Authored, to: Authored) {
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
  return [
    ...added('entities', 'entityId', 'entityDefinition'),
    ...added('operations', 'operationId', 'operationDefinition'),
  ];
}

test('C28 (N4): a record whose lines carry a total takes the block, and the total still compiles', async () => {
  const total = {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: ent('repair_order'),
    value: {
      kind: 'total',
      label: 'Line count',
      relationId: rel('repair_order_lines_parent'),
      operator: 'count',
    },
  };
  const chain = [hostChange(), total, lineStockMember(PARTS)];
  applied(chain);
  const result = await compileInSandbox({
    acknowledgement: acknowledgement(),
    base: base(),
    chain: chain.map(parse),
    tip: serializeRelease(tip()),
  });
  assert.equal(
    result.status,
    'compiled',
    JSON.stringify(result).slice(0, 2000),
  );
});

// ------------------------------------------------------------ arithmetic

const hostLine = (
  lineId: string,
  quantity: string | null,
  itemId: string | null = 'hose',
  stocked = true,
) => ({ lineId, lineNumber: 1, itemId, stocked, direct: false, quantity });
const slipLine = (
  hostLineId: string,
  quantity: string,
  over: Partial<{
    itemId: string;
    slipState: 'waiting' | 'taken' | 'discarded';
    returned: boolean;
    returnedQuantity: string;
    slipId: string;
  }> = {},
) => ({
  slipId: over.slipId ?? 'ps12',
  slipName: 'RP-4/1',
  slipState: over.slipState ?? 'taken',
  returned: over.returned ?? false,
  ...(over.returnedQuantity !== undefined && {
    returnedQuantity: over.returnedQuantity,
  }),
  hostLineId,
  itemId: over.itemId ?? 'hose',
  quantity,
});

test('a slip takes at most the stored limit and only the exact remainder', () => {
  assert.equal(
    limitedSlipQuantity('10000000000.000000002', '10000000000.000000001'),
    '10000000000.000000001',
    'the slip exceeded its exact line limit',
  );
  const remaining = lineStockPosition(
    [hostLine('a', '6.000000001')],
    [slipLine('a', '4')],
  );
  assert.equal(
    limitedSlipQuantity(remaining.lines[0]!.outstanding, '4'),
    '2.000000001',
    'the slip exceeded the exact remaining demand',
  );
  for (const limit of [null, '0', '-1', '0.0000000001', 'NaN', '1e3', '']) {
    assert.equal(
      limitedSlipQuantity('5', limit),
      null,
      'a missing or invalid limit admitted a stock issue',
    );
  }
});

test('a slip limit must be a distinct required decimal on the source line and fit the slip', () => {
  const a = repairOrder();
  const guardable = guardableMachineIds(a as never);
  const { takeOperationId } = deriveLineStockIds(ent('repair_order_lines'));
  const stock = operation(a, takeOperationId)!.lineStock as { host: Row };
  const fields = rows(a, 'fields');
  const limit = structuredClone(
    fields.find((f) => f.fieldId === stock.host.quantity)!,
  );
  limit.fieldId = fld('repair_order_lines_batch');
  limit.presence = 'required';
  fields.push(limit);
  assert.equal(hasLineStockLimit(a), false);
  assert.ok(
    !postingOperationReaderFloors(withoutLineNumbers(a)).includes(120),
    'a prior stock release changed reader floors',
  );
  stock.host.limitPerSlip = limit.fieldId;
  assert.ok(
    postingOperationReaderFloors(withoutLineNumbers(a)).includes(120),
    'a reader that takes all stock could ignore a slip limit',
  );
  assert.equal(
    hasLineStockLimit(a),
    true,
    'a limited operation must request the new reader',
  );
  const check = () => lineStockDeclarationProblem(a, guardable)?.reason;
  assert.equal(check(), undefined);
  const reason = 'lineStock.limitPerSlip';
  limit.presence = 'optional';
  assert.equal(check(), reason, 'optional slip limit admitted');
  limit.presence = 'required';
  const decimal = limit.fieldType as Row;
  limit.fieldType = { kind: 'integerFieldType' };
  assert.equal(check(), reason, 'nondecimal slip limit admitted');
  limit.fieldType = decimal;
  decimal.scale = 3;
  assert.equal(
    check(),
    reason,
    'slip limit admitted finer precision than requested quantity',
  );
  decimal.scale = 2;
  limit.lifecycle = 'retired';
  assert.equal(check(), reason, 'retired slip limit admitted');
  limit.lifecycle = 'active';
  const source = limit.entity;
  limit.entity = { targetId: SLIP_LINES };
  assert.equal(check(), reason, 'slip limit from another line admitted');
  limit.entity = source;
  const request = fields.find((f) => f.fieldId === stock.host.quantity)!;
  request.presence = 'required';
  stock.host.limitPerSlip = stock.host.quantity;
  assert.equal(check(), reason, 'the requested quantity doubled as its limit');
  stock.host.limitPerSlip = limit.fieldId;
  assert.equal(check(), undefined);
  const slip = fields.find((f) => f.fieldId === EXPECTED_ISSUE.roles.quantity)!;
  const capacity = (slip.fieldType as Row).precision;
  (slip.fieldType as Row).precision = 3;
  assert.equal(check(), reason, 'the slip could overflow an admitted limit');
  (slip.fieldType as Row).precision = capacity;
  (slip.fieldType as Row).scale = 1;
  assert.equal(
    check(),
    reason,
    'the slip could round up the remaining request',
  );
});

test('§4.3: outstanding is the line quantity less what Taken slips hold, returns subtracted (C2)', () => {
  const p = lineStockPosition(
    [hostLine('l1', '3')],
    [
      slipLine('l1', '4', { slipId: 'a', returned: true }),
      slipLine('l1', '3', { slipId: 'b' }),
    ],
  );
  assert.deepEqual(p.lines[0]!.status, { kind: 'taken', quantity: '3' });
  assert.equal(p.settled, true);
  assert.equal(p.allBack, false);
  const more = lineStockPosition([hostLine('l1', '6')], [slipLine('l1', '4')]);
  assert.deepEqual(more.lines[0]!.status, {
    kind: 'toTake',
    quantity: '2',
    taken: '4',
  });
  const less = lineStockPosition([hostLine('l1', '3')], [slipLine('l1', '4')]);
  assert.deepEqual(less.lines[0]!.status, { kind: 'toPutBack', quantity: '1' });
  assert.equal(less.settled, false);
});

test('RETURN-PART-1: a part put back leaves the rest out, still to take and still to put back', () => {
  const line = [hostLine('l1', '7')];
  const p = lineStockPosition(line, [
    slipLine('l1', '7', { returnedQuantity: '2' }),
  ]);
  assert.deepEqual(p.lines[0]!.status, {
    kind: 'toTake',
    quantity: '2',
    taken: '5',
  });
  assert.equal(p.allBack, false);
  const all = lineStockPosition(line, [
    slipLine('l1', '7', { returnedQuantity: '7' }),
  ]);
  assert.equal(all.lines[0]!.out, '0');
  assert.equal(all.allBack, true);
  // Of another item by now: only what is still out is to put back.
  const stray = lineStockPosition(
    [hostLine('l1', '7', 'hose16')],
    [slipLine('l1', '7', { returnedQuantity: '2' })],
  );
  assert.deepEqual(
    stray.strays.map((s) => s.quantity),
    ['5'],
  );
});

test('C3, C21 (A9): no item, a non-stocked item, or a quantity of zero or less is not from stock', () => {
  const p = lineStockPosition(
    [
      hostLine('none', '1', null),
      hostLine('labour', '1.5', 'labour', false),
      hostLine('credit', '-1'),
      hostLine('zero', '0'),
    ],
    [],
  );
  assert.deepEqual(
    p.lines.map((l) => l.status.kind),
    ['notFromStock', 'notFromStock', 'notFromStock', 'notFromStock'],
  );
  assert.equal(p.settled, true);
  // With something out, a credit line puts it back, then is settled.
  const out = lineStockPosition(
    [hostLine('credit', '-1')],
    [slipLine('credit', '2')],
  );
  assert.deepEqual(out.lines[0]!.status, { kind: 'toPutBack', quantity: '2' });
});

test('N6: a line with anything out stays a stock line when its item becomes non-stocked', () => {
  const p = lineStockPosition(
    [hostLine('l1', '2', 'hose', false)],
    [slipLine('l1', '2')],
  );
  assert.deepEqual(p.lines[0]!.status, { kind: 'taken', quantity: '2' });
  assert.equal(p.settled, true);
});

test('C13, C22 (A1, A2): a slip line for another line or another item is to put back in full', () => {
  const stray = lineStockPosition(
    [hostLine('l1', '2')],
    [slipLine('l1', '2'), slipLine('rp5-line', '50', { slipId: 'ps13' })],
  );
  assert.equal(stray.strays.length, 1);
  assert.equal(stray.strays[0]!.quantity, '50');
  assert.equal(stray.settled, false);
  const swapped = lineStockPosition(
    [hostLine('l1', '2', 'hose16')],
    [slipLine('l1', '2', { itemId: 'hose' })],
  );
  assert.deepEqual(swapped.lines[0]!.status, {
    kind: 'toTake',
    quantity: '2',
    taken: '0',
  });
  assert.equal(swapped.strays[0]!.itemId, 'hose');
});

test('noneWaiting: a waiting slip shows on its stock lines and nothing else is settled', () => {
  const p = lineStockPosition(
    [hostLine('l1', '2'), hostLine('labour', '1', null)],
    [slipLine('l1', '2', { slipState: 'waiting' })],
  );
  assert.equal(p.noneWaiting, false);
  assert.equal(p.settled, false);
  assert.deepEqual(p.lines[0]!.status, { kind: 'waiting', slipName: 'RP-4/1' });
  assert.deepEqual(p.lines[1]!.status, { kind: 'notFromStock' });
});

// ------------------------------------------------- the compiled binding

test('the compiled binding: the release asks for reader rung 92, and the declaration check refuses a bad binding', () => {
  const a = repairOrder();
  // LOT-SERIAL-2: a slip line that names its lot or serial needs its own rung.
  assert.equal(
    postingOperationReaderFloors(a)[0],
    STOCK_NUMBER_OPERATION_READER,
  );
  assert.equal(
    postingOperationReaderFloors(withoutLineNumbers(a))[0],
    LINE_STOCK_OPERATION_READER,
  );
  assert.equal(LINE_STOCK_OPERATION_READER, 92);
  const guardable = guardableMachineIds(a as never);
  assert.equal(lineStockDeclarationProblem(a, guardable), null);
  const ids = deriveLineStockIds(ent('repair_order_lines'));
  const mutate = (change: (take: Row & { lineStock: Row }) => void) => {
    const copy = structuredClone(a);
    change(operation(copy, ids.takeOperationId) as Row & { lineStock: Row });
    return lineStockDeclarationProblem(copy, guardableMachineIds(copy as never))
      ?.reason;
  };
  // Every move back into Open is listed, exactly.
  assert.equal(
    mutate((take) => {
      (take.lineStock.host as Row).reopenMoves = [];
    }),
    'lineStock.reopenMoves',
  );
  // N4: the draft's permission names the slip, never the record.
  assert.equal(
    mutate((take) => {
      take.permission = {
        kind: 'permissionReference',
        schemaVersion: 'v6',
        targetId: id('permission', 'repair_order_update'),
      };
    }),
    'lineStock.draft',
  );
  assert.equal(
    mutate((take) => {
      (take.lineStock.host as Row).item = rel('repair_order_take_from');
    }),
    'lineStock.item',
  );
  // L11, L14: a record whose lifecycle is moved other than by its own
  // generic moves (here, one of its moves loses its generic operation).
  const approved = structuredClone(a);
  approved.operations = rows(approved, 'operations').filter(
    (o) => o.operationId !== id('operation', 'repair_order_action_done'),
  );
  assert.equal(
    lineStockDeclarationProblem(
      approved,
      guardableMachineIds(approved as never),
    )?.reason,
    'lineStock.unguardable',
  );
});

// ------------------------------------------------ P1: no hand move into Ready

test('P1: a later extendLifecycle cannot add a hand move on the slip or the return; the declaration check refuses one that is present', () => {
  const chain = [hostChange(), lineStockMember(PARTS)];
  for (const entity of [SLIP, RETURN]) {
    const extend = {
      kind: 'extendLifecycle',
      entity,
      states: [],
      transitions: [{ label: 'Release', from: 'Draft', to: 'Ready' }],
    };
    // At apply: a plain sentence. The drafter's patches go through this same
    // apply, so it cannot slip one through either.
    assert.match(
      refusal([...chain, extend]),
      /Parts slips are made ready only by Take\./u,
      `${entity}: Draft -> Ready refused at apply`,
    );
    assert.match(
      refusal([
        ...chain,
        {
          ...extend,
          transitions: [{ label: 'Revive', from: 'Discarded', to: 'Ready' }],
        },
      ]),
      /made ready only by Take/u,
      `${entity}: Discarded -> Ready refused at apply`,
    );
  }
  // Compile, activation and load repeat the declaration rule: the same
  // operation, injected as extendLifecycle would mint it, is refused.
  const a = repairOrder();
  const guardable = guardableMachineIds(a as never);
  assert.equal(lineStockDeclarationProblem(a, guardable), null);
  for (const entity of [SLIP, RETURN]) {
    const local = entity.split('.').at(-1)!;
    const copy = structuredClone(a);
    const machine = rows(copy, 'stateMachines').find(
      (m) => (m.entity as { targetId: string }).targetId === entity,
    )!;
    const ref = (kind: string, targetId: string) => ({
      kind,
      schemaVersion: 'v6',
      targetId,
    });
    (machine.transitions as Row[]).push({
      fromState: ref('stateReference', id('state', `${local}_draft`)),
      kind: 'transitionDefinition',
      label: 'Release',
      orderKey: 999,
      permission: ref(
        'permissionReference',
        id('permission', `${local}_action_release`),
      ),
      schemaVersion: 'v6',
      toState: ref('stateReference', id('state', `${local}_ready`)),
      transitionId: id('transition', `${local}_release`),
    });
    rows(copy, 'operations').push({
      confirmation: 'humanRequired',
      effect: {
        kind: 'transitionStateEffect',
        schemaVersion: 'v6',
        transition: ref(
          'transitionReference',
          id('transition', `${local}_release`),
        ),
      },
      kind: 'operationDefinition',
      operationId: id('operation', `${local}_action_release`),
      schemaVersion: 'v6',
    } as Row);
    assert.equal(
      lineStockDeclarationProblem(copy, guardableMachineIds(copy as never))
        ?.reason,
      'lineStock.handMove',
      `${entity}: a hand move into Ready fails the declaration check`,
    );
  }
});

// ---------------------------------------------- storage of the first slip

test('C29: a release declaring its first stock document names the movement quantity column additively; two names still conflict', () => {
  const movement = (quantityDelta?: string) => ({
    entityId: `${NS}:entity.inventory_movement`,
    physicalTableName: 'nsm_t_movement',
    abiFunctionChecks: [],
    checkConstraints: [],
    columns: [],
    derivedStateFields: [],
    foldedColumns: [],
    indexes: [],
    uniqueKeys: [],
    factStorage: {
      mutability: 'appendOnly',
      fieldColumns: {
        itemId: 'item',
        ...(quantityDelta ? { quantityDelta } : {}),
      },
    },
  });
  const target = (entity: ReturnType<typeof movement>) =>
    ({ entities: [entity] }) as never;
  const merged = mergeExpectedTables([
    target(movement()),
    target(movement('nsm_c_quantity')),
  ]).get('nsm_t_movement') as unknown as ReturnType<typeof movement>;
  assert.equal(merged.factStorage.fieldColumns.quantityDelta, 'nsm_c_quantity');
  const back = mergeExpectedTables([
    target(movement('nsm_c_quantity')),
    target(movement()),
  ]).get('nsm_t_movement') as unknown as ReturnType<typeof movement>;
  assert.equal(back.factStorage.fieldColumns.quantityDelta, 'nsm_c_quantity');
  assert.throws(
    () =>
      mergeExpectedTables([
        target(movement('nsm_c_quantity')),
        target(movement('nsm_c_other')),
      ]),
    /LIVE_SET_SHAPE_CONFLICT|conflicting live roots/u,
    'two names for the quantity column conflict',
  );
  const otherShape = movement('nsm_c_quantity');
  (otherShape.factStorage.fieldColumns as Record<string, string>).itemId = 'x';
  assert.throws(
    () => mergeExpectedTables([target(movement()), target(otherShape)]),
    /conflicting live roots/u,
    'any other change of the fact storage still conflicts',
  );
});
test('a stock block can freeze moving average cost for its issue and matching return', async () => {
  // Taking stock at its cost needs a record that brings goods in at one.
  const base = baseWithArrivals;
  const applied = (changes: readonly unknown[]) => {
    const result = applyChain(changes, base());
    assert.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored as Authored;
  };
  const refusal = (changes: readonly unknown[]) => {
    const result = applyChain(changes, base());
    return result.status === 'refused' ? result.message : result.status;
  };
  const member = lineStockMember(PARTS, { costing: 'withCost' });
  const chain = [hostChange(), member];
  const partial = structuredClone(base());
  const costQuery = rows(partial, 'queries').find(
    (q) =>
      (q.readModel as Row | undefined)?.binding ===
      'northstar.inventory:read_model.item_cost',
  );
  assert.ok(costQuery);
  costQuery.lifecycle = 'retired';
  const refused = applyChain(chain, partial);
  assert.ok(
    refused.status === 'refused' &&
      refused.message === LINE_STOCK_SENTENCES.costReads,
    'the stock block accepted missing cost reads',
  );
  assert.equal(
    applyChain([hostChange(), lineStockMember(PARTS)], partial).status,
    'applied',
  );
  for (const [label, changed] of [
    ['retired', { lifecycle: 'retired' }],
    ['write-only', { action: 'create' }],
    [
      'different resource',
      {
        resource: {
          kind: 'entityReference',
          targetId: 'northstar.app:entity.location',
        },
      },
    ],
  ] as const) {
    const restricted = structuredClone(base());
    const permission = rows(restricted, 'permissions').find(
      (p) =>
        p.permissionId === 'northstar.app:permission.inventory_movement_read',
    );
    assert.ok(permission);
    if ('resource' in changed)
      Object.assign(permission.resource as Row, {
        targetId: changed.resource.targetId,
      });
    else Object.assign(permission, changed);
    const result = applyChain(chain, restricted);
    assert.ok(
      result.status === 'refused' &&
        result.message === LINE_STOCK_SENTENCES.costReads,
      'accepted a ' + label + ' cost permission',
    );
    assert.equal(
      applyChain([hostChange(), lineStockMember(PARTS)], restricted).status,
      'applied',
    );
  }
  const from = applied([chain[0]]);
  const to = applied(chain);
  const ids = deriveLineStockIds(ent('repair_order_lines'));
  const block = (id: string) => operation(to, id)?.documentPosting as Row;
  assert.equal(
    block(ids.issueOperationId).costing,
    'movingAverage',
    'the issue lost its selected cost method',
  );
  assert.equal(
    block(ids.returnOperationId).costing,
    'movingAverage',
    'the return lost its selected cost method',
  );
  assert.equal(
    block(ids.returnOperationId).issueOperation,
    ids.issueOperationId,
  );
  const text = renderReleaseDiff({
    diff: { changes: diffOf(from, to) } as never,
    from: from as never,
    to: to as never,
    storage: [],
  }).lines.join('\n');
  assert.ok(
    text.includes('moving average cost') &&
      !text.includes('Quantity only, without cost.'),
    'approval did not describe the cost method',
  );
  assert.match(
    refusal([...chain, lineStockMember(PARTS)]),
    /already take stock/u,
  );
  assert.match(
    refusal([hostChange(), lineStockMember(PARTS), member]),
    /already take stock/u,
  );
  const result = await compileInSandbox({
    acknowledgement: acknowledgement(),
    base: base(),
    chain: chain.map(parse).map((patch) => preparePatchForRecording(patch)),
    tip: serializeRelease(tip()),
  });
  assert.equal(
    result.status,
    'compiled',
    JSON.stringify(result.status === 'compiled' ? '' : result).slice(0, 1500),
  );
});

test('the optional return panel prepares only a Taken slip and opens its own returns', async () => {
  const ids = deriveLineStockIds(ent('repair_order_lines'));
  const chain = [hostChange(), lineStockMember(PARTS, { returnPanel: true })];
  const panel = (a: Authored) =>
    rows(a, 'surfaces').find(
      (s) =>
        s.surfaceId === id('surface', 'repair_order_lines_stock_slip_detail'),
    )!.composition as { actions: Row[]; children: Row[] };
  const prior = panel(repairOrder());
  const slip = panel(applied(chain));
  const prepare = slip.actions.find((a) => a.label === 'Prepare return');
  assert.ok(prepare, 'missing return preparation');
  assert.deepEqual(
    prepare.conditions,
    [
      {
        value: { source: 'record', field: EXPECTED_ISSUE.state.field },
        operator: 'equals',
        compare: EXPECTED_ISSUE.state.to,
      },
    ],
    'only a Taken slip can prepare a return',
  );
  assert.deepEqual(prepare.inputs, []);
  assert.deepEqual(
    prepare.steps,
    [
      {
        stepId: ids.putBackOperationId.replace(':operation.', ':step.'),
        operation: {
          kind: 'operationReference',
          schemaVersion: 'v6',
          targetId: ids.putBackOperationId,
        },
        bindings: [
          {
            path: ['recordId'],
            value: { source: 'record', field: 'recordId' },
          },
        ],
      },
    ],
    'the draft must use only the current slip',
  );
  const query = (suffix: string) => ({
    kind: 'queryReference',
    schemaVersion: 'v6',
    targetId: id('query', 'repair_order_lines_stock_return_' + suffix),
  });
  const returns = slip.children.find((c) => c.label === 'Returns');
  assert.ok(returns, 'missing returns on the slip');
  assert.deepEqual(returns.query, query('list'));
  assert.deepEqual(
    returns.parent,
    {
      relationId: EXPECTED_RETURN.roles.originalIssue,
      value: { source: 'record', field: 'recordId' },
      ownership: 'reference',
    },
    'the panel must filter by original slip',
  );
  assert.deepEqual(
    (returns.columns as Row[]).map((c) => c.field),
    [
      fld('repair_order_lines_stock_return_name'),
      EXPECTED_RETURN.state.field,
      EXPECTED_RETURN.roles.effectiveAt,
    ],
  );
  const open = slip.actions.find((a) => a.label === 'Open return');
  assert.ok(open);
  assert.deepEqual(open.presentation, { placement: 'row' });
  assert.equal(open.datasetId, returns.datasetId);
  assert.deepEqual(open.steps, []);
  assert.deepEqual(
    open.navigate,
    {
      surface: {
        kind: 'surfaceReference',
        schemaVersion: 'v6',
        targetId: id('surface', 'repair_order_lines_stock_return_detail'),
      },
      query: query('get'),
      record: { source: 'selected', field: 'recordId' },
    },
    'open the selected return for confirmation',
  );
  assert.deepEqual(
    slip.actions.filter((a) => a !== open && a !== prepare),
    prior.actions,
    'legacy slips must keep their original actions',
  );
  assert.deepEqual(
    slip.children.filter((c) => c !== returns),
    prior.children,
    'legacy slips must keep their original panels',
  );
  const result = await compileInSandbox({
    acknowledgement: acknowledgement(),
    base: base(),
    chain: chain.map(parse).map((p) => preparePatchForRecording(p)),
    tip: serializeRelease(tip()),
  });
  assert.equal(
    result.status,
    'compiled',
    JSON.stringify(result.status === 'compiled' ? null : result).slice(0, 1800),
  );
});
