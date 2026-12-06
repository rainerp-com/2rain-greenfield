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
  NS,
  acknowledgement,
  applyChain,
  base,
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

test('A2: nothing can make, ready, archive or restore a slip or a return by hand', () => {
  const a = repairOrder();
  for (const entity of [SLIP, RETURN]) {
    const local = entity.split('.').at(-1)!;
    const generic = rows(a, 'operations').filter(
      (o) =>
        (o.effect as { entity?: { targetId: string } }).entity?.targetId ===
        entity,
    );
    assert.deepEqual(
      generic.map((o) => o.effect && (o.effect as { kind: string }).kind),
      ['updateRecordEffect'],
      `${local}: only the header update the kernel requires`,
    );
    const update = generic[0]!;
    assert.notEqual(update.tier, 'o0', 'no generic o0 writer of the header');
    assert.deepEqual(
      (update.precondition as { value: { value: string } }).value.value,
      `${NS}:state.${local}_draft`,
      'the update holds only in Draft, where no committed slip is',
    );
    // The Draft -> Ready move is declared (the kernel needs it) and has no
    // operation (N7): only the draft step performs it.
    const machine = rows(a, 'stateMachines').find(
      (m) => (m.entity as { targetId: string }).targetId === entity,
    )!;
    const ready = (machine.transitions as Row[]).find((t) =>
      (t.toState as { targetId: string }).targetId.endsWith('_ready'),
    )!;
    assert.ok(ready, `${local}: Draft -> Ready is declared`);
    assert.ok(
      !rows(a, 'operations').some((o) =>
        JSON.stringify(o.effect).includes(String(ready.transitionId)),
      ),
      `${local}: no operation performs Draft -> Ready`,
    );
    for (const action of ['create', 'archive', 'restore', 'action_ready'])
      assert.equal(
        operation(a, `${NS}:operation.${local}_${action}`),
        undefined,
        `${local}_${action}`,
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
    [{ costing: 'withCost' }, S.costLater],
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
    /Lines of "Repair order" take stock: "Take parts from stock" prepares a slip from every line with a stocked item, and a person confirms the slip before anything leaves stock\. Quantity only, without cost\./u,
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
