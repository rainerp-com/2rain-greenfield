/**
 * BOM-5 ITEM-FLOW: "Lines count toward stock planning" (`declareItemFlow`,
 * `docs/design-notes/BOM-PLANNING.md` §5, design read amendments 13 and 14).
 *
 * - Without a flow, Stock by item and the Buying worklist are byte for byte
 *   what they were (amendment 13): the domain declarations, the release and
 *   any unrelated Customize change.
 * - One flow adds exactly one figure sum per List and, with the first flow,
 *   Committed and On order; Projected becomes usable + On order - Committed
 *   (a hand-written oracle of the figures).
 * - One lines table counts once per direction (amendment 14): declared
 *   again, the flow changes in place; a state a later lifecycle extension
 *   adds joins it when records can leave that state.
 * - A hidden Incoming or Open demand is refused by name, a person's own
 *   column names stay, and flows named in any script get distinct ids.
 * - Refusals in plain words; the release compiles, its change summary says
 *   what the flow does, and it is refused below reader rung 112.
 *
 * A repair order is a test case only (rule 17).
 */
import '../helpers/use-orders-design.js';
import { withoutNumberInputs } from '../helpers/without-line-numbers.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import {
  ITEM_FLOW_SURFACE_READER,
  SETTLED_STOCK_SURFACE_READER,
  stockSettlementRead,
  itemFlowsOf,
} from '../../packages/canonical-model/src/item-flow.js';
import { SURFACE_READER_RUNGS } from '../../packages/canonical-model/src/reader-rungs.js';
import {
  CUSTOMIZATION_PATCH_KINDS,
  ITEM_FLOW_SENTENCES,
  compileInSandbox,
  preparePatchForRecording,
  renderReleaseDiff,
  type DiffDefinition,
} from '../../packages/customization/src/index.js';
import { composedApplicationDefinition } from '../helpers/design-in-use.js';
import {
  itemFlowMember,
  state,
  usedField,
} from '../helpers/item-flow-fixture.js';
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

type Row = Record<string, unknown>;
const LISTS = ['item_stock_list', 'item_buying_list'] as const;
const surface = (a: Authored, local: string) =>
  (a.surfaces as Row[]).find((s) => s.surfaceId === `${NS}:surface.${local}`)!;
const figures = (a: Authored, local: string) =>
  (surface(a, local).list as Row).figures as {
    sums: Row[];
    totals: Row[];
  };
const digest = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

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

/**
 * The two Lists as REPLENISHMENT and CATALOG-EXTRAS declared them, pinned on
 * the base this packet was cut from (TRAIN-3): a business that declares no
 * flow sees exactly these bytes.
 */
const PINNED_LISTS =
  '22a051c1bbd397bba204f1fc1507bbcdb3fe3207337f170e585d8b3033bb51fc';

test('amendment 13: without a flow both stock Lists are byte for byte as before', () => {
  const declared = composedApplicationDefinition();
  const lists = (a: Authored) => LISTS.map((local) => surface(a, local));
  assert.equal(
    digest(lists(declared)),
    PINNED_LISTS,
    'the domain declarations of Stock by item and the Buying worklist changed',
  );
  assert.deepEqual(lists(base()), lists(declared));
  // An unrelated change -- a record type with lines and a lifecycle --
  // leaves them untouched, and no flow is read from them.
  const repair = applied([hostChange()]);
  assert.deepEqual(lists(repair), lists(declared));
  assert.deepEqual(itemFlowsOf(repair), []);
  assert.ok(CUSTOMIZATION_PATCH_KINDS.includes('declareItemFlow'));
});

test('one demand flow adds one sum per List, Committed and On order, and Projected nets them (oracle)', () => {
  const a = applied([hostChange(), itemFlowMember()]);
  for (const local of LISTS) {
    const figure = (name: string) => `${NS}:list_figure.${local}_${name}`;
    const query = (name: string) => ({
      kind: 'queryReference',
      schemaVersion: 'v6',
      targetId: `${NS}:query.${name}`,
    });
    const { sums, totals } = figures(a, local);
    const before = figures(base(), local);
    assert.deepEqual(sums.slice(0, -1), before.sums);
    assert.deepEqual(sums.at(-1), {
      figureId: figure('flow_repair_orders'),
      rows: {
        query: query('custom_repair_order_lines_list'),
        match: rel('repair_order_lines_item'),
        quantity: fld('repair_order_lines_qty'),
        relation: true,
      },
      within: {
        relation: rel('repair_order_lines_parent'),
        query: query('custom_repair_order_list'),
        field: `${NS}:derived_state_field.machine.custom_repair_order`,
        values: [
          state('repair_order', 'parts_used'),
          state('repair_order', 'done'),
        ],
      },
      sum: 'rows',
    });
    const total = (id: string) => totals.find((t) => t.figureId === figure(id));
    assert.deepEqual(total('committed'), {
      figureId: figure('committed'),
      plus: [
        { figure: figure('open_demand') },
        { figure: figure('flow_repair_orders') },
      ],
      minus: [],
    });
    assert.deepEqual(total('on_order'), {
      figureId: figure('on_order'),
      plus: [{ figure: figure('incoming') }],
      minus: [],
    });
    assert.deepEqual(total('projected'), {
      figureId: figure('projected'),
      plus: [{ figure: figure('usable') }, { figure: figure('on_order') }],
      minus: [{ figure: figure('committed') }],
    });
    // Totals name only figures declared before them.
    const order = totals.map((t) => t.figureId);
    assert.ok(
      order.indexOf(figure('committed')) < order.indexOf(figure('projected')),
    );
    const columns = ((surface(a, local).list as Row).columns as Row[]).map(
      (c) => c.label,
    );
    assert.deepEqual(
      columns.filter((label) =>
        [
          'Purchase orders',
          'On order',
          'Sales orders',
          'Committed',
          'Projected',
        ].includes(String(label)),
      ),
      ['Purchase orders', 'On order', 'Sales orders', 'Committed', 'Projected'],
    );
  }
  assert.deepEqual(
    itemFlowsOf(a).map((flow) => [flow.direction, flow.figureId]),
    [['demand', `${NS}:list_figure.item_buying_list_flow_repair_orders`]],
  );
});

test('a settled number subtracts per line; a supply flow adds into On order', () => {
  const a = applied([
    hostChange(),
    usedField,
    itemFlowMember({
      settled: { kind: 'field', field: fld('repair_order_lines_used') },
    }),
    itemFlowMember({ label: 'Returns in', direction: 'supply' }),
  ]);
  const { sums, totals } = figures(a, 'item_buying_list');
  const flow = sums.find(
    (s) =>
      s.figureId === `${NS}:list_figure.item_buying_list_flow_repair_orders`,
  )!;
  assert.equal(flow.sum, 'remaining');
  assert.equal(flow.settled, fld('repair_order_lines_used'));
  assert.deepEqual(
    totals.find(
      (t) => t.figureId === `${NS}:list_figure.item_buying_list_on_order`,
    )!.plus,
    [
      { figure: `${NS}:list_figure.item_buying_list_incoming` },
      { figure: `${NS}:list_figure.item_buying_list_flow_returns_in` },
    ],
  );
  assert.deepEqual(
    itemFlowsOf(a).map((f) => [f.direction, f.settledFieldId ?? null]),
    [
      ['demand', fld('repair_order_lines_used')],
      ['supply', null],
    ],
  );
});

test('amendment 14: one lines table counts once per direction, and at most four flows', () => {
  // Declared again for the same lines and direction: that flow changes in
  // place (its states and settled number), under the figure id it had.
  const again = applied([
    hostChange(),
    usedField,
    itemFlowMember(),
    itemFlowMember({
      label: 'Repair parts',
      states: [state('repair_order', 'parts_used')],
      settled: { kind: 'field', field: fld('repair_order_lines_used') },
    }),
  ]);
  for (const local of LISTS) {
    const { sums, totals } = figures(again, local);
    const flows = sums.filter((sum) =>
      String(sum.figureId).startsWith(`${NS}:list_figure.${local}_flow_`),
    );
    assert.deepEqual(
      flows.map((sum) => [
        sum.figureId,
        (sum.within as Row).values,
        sum.settled,
      ]),
      [
        [
          `${NS}:list_figure.${local}_flow_repair_orders`,
          [state('repair_order', 'parts_used')],
          fld('repair_order_lines_used'),
        ],
      ],
      'one lines table counts once per direction: declared again, it changes in place',
    );
    assert.deepEqual(
      totals.find((t) => t.figureId === `${NS}:list_figure.${local}_committed`)!
        .plus,
      [
        { figure: `${NS}:list_figure.${local}_open_demand` },
        { figure: `${NS}:list_figure.${local}_flow_repair_orders` },
      ],
    );
  }
  assert.equal(
    refusal([
      hostChange(),
      itemFlowMember(),
      itemFlowMember({ direction: 'supply' }),
    ]),
    `CUSTOMIZE_ITEM_FLOW_INVALID: ${ITEM_FLOW_SENTENCES.label('Repair orders')}`,
  );
  const job = (label: string) => ({
    ...hostChange({ label }),
  });
  const flowOn = (label: string) => {
    const local = label.toLowerCase().replaceAll(' ', '_');
    return itemFlowMember({
      label,
      recordType: ent(local),
      lines: rel(`${local}_lines_parent`),
      item: rel(`${local}_lines_item`),
      quantity: fld(`${local}_lines_qty`),
      states: [state(local, 'parts_used')],
    });
  };
  const five = ['Job a', 'Job b', 'Job c', 'Job d', 'Job e'];
  assert.equal(
    refusal([...five.map(job), ...five.map(flowOn)]),
    `CUSTOMIZE_ITEM_FLOW_INVALID: ${ITEM_FLOW_SENTENCES.tooMany}`,
  );
  const four = applied([
    ...five.slice(0, 4).map(job),
    ...five.slice(0, 4).map(flowOn),
  ]);
  assert.equal(figures(four, 'item_buying_list').sums.length, 6 + 4);
});

test('refusals in plain words', () => {
  const refused = (overrides: Record<string, unknown>, extra: unknown[] = []) =>
    refusal([hostChange(), ...extra, itemFlowMember(overrides)]);
  const code = 'CUSTOMIZE_ITEM_FLOW_INVALID: ';
  assert.equal(
    refused({ recordType: `${NS}:entity.item` }),
    code + ITEM_FLOW_SENTENCES.notCompanyOwned,
  );
  assert.equal(
    refused({ recordType: ent('repair_order_lines') }),
    code + ITEM_FLOW_SENTENCES.isLineTable,
  );
  assert.equal(
    refused({ lines: rel('repair_order_take_from') }),
    code + ITEM_FLOW_SENTENCES.lines,
  );
  assert.equal(
    refused({ item: rel('repair_order_take_from') }),
    code + ITEM_FLOW_SENTENCES.item,
  );
  assert.equal(
    refused({ quantity: fld('repair_order_lines_description') }),
    code + ITEM_FLOW_SENTENCES.quantity,
  );
  assert.equal(
    refused({
      settled: { kind: 'field', field: fld('repair_order_lines_qty') },
    }),
    code + ITEM_FLOW_SENTENCES.settled,
  );
  assert.equal(
    refused({ settled: { kind: 'lineStock' } }),
    code + ITEM_FLOW_SENTENCES.settledLater,
  );
  // A draft (the first state) never counts, and a record that can never
  // leave a state would count for ever.
  for (const local of ['open', 'invoiced', 'cancelled', 'nowhere'])
    assert.equal(
      refused({ states: [state('repair_order', local)] }),
      code + ITEM_FLOW_SENTENCES.states('Repair order'),
      `a draft, or a state a record never leaves, is refused: ${local}`,
    );
  assert.equal(
    refusal([hostChange({ lifecycle: false }), itemFlowMember()]),
    code + ITEM_FLOW_SENTENCES.lifecycle('Repair order'),
  );
});

test('the release compiles, says what the flow counts, and needs reader rung 107', async () => {
  assert.equal(
    SURFACE_READER_RUNGS.ITEM_FLOW_SURFACE_READER,
    ITEM_FLOW_SURFACE_READER,
  );
  const result = await compileInSandbox({
    acknowledgement: acknowledgement(),
    // LOT-SERIAL-2: without the later rung the shipped number inputs need.
    base: withoutNumberInputs(base()),
    chain: [
      hostChange(),
      usedField,
      itemFlowMember({
        settled: { kind: 'field', field: fld('repair_order_lines_used') },
      }),
    ].map((patch) => preparePatchForRecording(parse(patch))),
    tip: serializeRelease(tip()),
  });
  assert.equal(
    result.status,
    'compiled',
    JSON.stringify(result.status === 'compiled' ? '' : result).slice(0, 2000),
  );
  const steps = (
    result as unknown as {
      steps: { release: unknown; rendered: { lines: string[] } }[];
    }
  ).steps;
  const last = steps.at(-1)!;
  assert.ok(
    last.rendered.lines.includes(
      'Lines of "Repair order" count toward stock planning as demand (Committed) on Stock by item and the Buying worklist while the repair order is “Parts used”, “Done”, less what each line records as done.',
    ),
    last.rendered.lines.join('\n'),
  );
  const floors = (release: unknown) =>
    [
      ...JSON.stringify(release).matchAll(
        /surface-manifest\\?"(?:[^{}]*?)minimumVersion\\?":(\d+)/gu,
      ),
    ].map((match) => Number(match[1]));
  assert.ok(
    floors(last.release).includes(ITEM_FLOW_SURFACE_READER),
    String(floors(last.release)),
  );
  assert.ok(
    !floors(steps[0]!.release).includes(ITEM_FLOW_SURFACE_READER),
    String(floors(steps[0]!.release)),
  );
});

test('a state a later lifecycle extension adds joins the flow when records can leave it', () => {
  // Parts used -> In repair -> Done: a record moved into In repair stays in
  // Committed (review finding 3). On hold, which records cannot leave, is
  // done and does not join.
  const extended = applied([
    hostChange(),
    itemFlowMember({ states: [state('repair_order', 'parts_used')] }),
    {
      kind: 'extendLifecycle',
      entity: ent('repair_order'),
      states: [{ label: 'In repair' }, { label: 'On hold' }],
      transitions: [
        { label: 'Repair', from: 'Parts used', to: 'In repair' },
        { label: 'Finish repair', from: 'In repair', to: 'Done' },
        { label: 'Hold', from: 'Parts used', to: 'On hold' },
      ],
    },
  ]);
  for (const local of LISTS)
    assert.deepEqual(
      (
        figures(extended, local).sums.find(
          (sum) =>
            sum.figureId === `${NS}:list_figure.${local}_flow_repair_orders`,
        )!.within as Row
      ).values,
      [state('repair_order', 'parts_used'), state('repair_order', 'in_repair')],
      'a new state records can leave joins the flow',
    );
  const from = applied([
    hostChange(),
    itemFlowMember({ states: [state('repair_order', 'parts_used')] }),
  ]);
  const text = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: from as unknown as DiffDefinition,
    to: extended as unknown as DiffDefinition,
    storage: [],
  }).text;
  assert.ok(
    text.includes(
      'Lines of "Repair order" now count toward stock planning as demand (Committed) on Stock by item and the Buying worklist while the repair order is “Parts used”, “In repair”.',
    ),
    text,
  );
  // Past eight counted states the extension is refused, in a sentence:
  // Parts used and Done, and seven new stages records can leave.
  const stages = Array.from({ length: 7 }, (_, index) => ({
    label: `Stage ${String.fromCharCode(97 + index)}`,
  }));
  assert.equal(
    refusal([
      hostChange(),
      itemFlowMember(),
      {
        kind: 'extendLifecycle',
        entity: ent('repair_order'),
        states: stages,
        transitions: stages.map((stage) => ({
          label: `To ${stage.label}`,
          from: stage.label,
          to: 'Done',
        })),
      },
    ]),
    `CUSTOMIZE_ITEM_FLOW_INVALID: ${ITEM_FLOW_SENTENCES.joinedTooMany('Repair order')}`,
  );
});

test('a hidden Incoming or Open demand is refused by name; a person’s own column names stay', () => {
  const figure = (local: string, name: string) =>
    `${NS}:list_figure.${local}_${name}`;
  for (const [local, listLabel] of [
    ['item_stock_list', 'Stock by item'],
    ['item_buying_list', 'Buying worklist'],
  ] as const)
    for (const [name, shipped] of [
      ['incoming', 'Incoming'],
      ['open_demand', 'Open demand'],
    ] as const) {
      let outcome = '';
      assert.doesNotThrow(() => {
        outcome = refusal([
          {
            kind: 'arrangeLayout',
            surface: `${NS}:surface.${local}`,
            hide: [figure(local, name)],
          },
          hostChange(),
          itemFlowMember(),
        ]);
      }, 'declareItemFlow never throws when a stock List column is hidden');
      assert.equal(
        outcome,
        `CUSTOMIZE_ITEM_FLOW_INVALID: ${ITEM_FLOW_SENTENCES.hiddenColumn(listLabel, shipped)}`,
      );
    }
  const relabelled = applied([
    {
      kind: 'arrangeLayout',
      surface: `${NS}:surface.item_buying_list`,
      relabel: [
        { field: figure('item_buying_list', 'incoming'), label: 'Inbound POs' },
      ],
    },
    hostChange(),
    itemFlowMember(),
  ]);
  const labels = (local: string) =>
    ((surface(relabelled, local).list as Row).columns as Row[]).map(
      (c) => c.label,
    );
  assert.ok(
    labels('item_buying_list').includes('Inbound POs') &&
      !labels('item_buying_list').includes('Purchase orders'),
    `a person's own name for Incoming stays: ${labels('item_buying_list').join(', ')}`,
  );
  assert.ok(labels('item_stock_list').includes('Purchase orders'));
  assert.ok(labels('item_buying_list').includes('Sales orders'));
});

test('flows named in a non-Latin script take distinct ids', () => {
  const chain = [
    hostChange(),
    hostChange({ label: 'Transfer in' }),
    itemFlowMember({ label: '修理部品' }),
    itemFlowMember({
      label: '入庫予定',
      direction: 'supply',
      recordType: ent('transfer_in'),
      lines: rel('transfer_in_lines_parent'),
      item: rel('transfer_in_lines_item'),
      quantity: fld('transfer_in_lines_qty'),
      states: [state('transfer_in', 'parts_used')],
    }),
  ];
  assert.equal(
    refusal(chain),
    'applied',
    'two flows named in a non-Latin script both apply',
  );
  const ids = itemFlowsOf(applied(chain)).map((flow) => flow.figureId);
  assert.equal(
    new Set(ids).size,
    2,
    `two flows named in Japanese take two ids: ${ids.join(', ')}`,
  );
  // Each is the script-less local plus a hash of the name itself.
  assert.ok(ids.every((id) => /_flow_field_[0-9a-f]{8}$/u.test(id)));
});

test('a net demand flow follows its own stock button and raises the surface reader only for this option', async () => {
  const choice = { settled: { kind: 'lineStock' } };
  const stock = lineStockMember();
  const demand = itemFlowMember(choice);
  const chain = [hostChange(), stock, demand];
  const definition = applied(chain);
  const action = NS + ':operation.custom_repair_order_lines_stock_draft_take';
  assert.equal(itemFlowsOf(definition)[0]?.settledStockOperationId, action);
  const read = stockSettlementRead(definition, action);
  assert.ok(read);
  assert.equal(read.hostItemRelationId, demand.item);
  assert.equal(read.hostQuantityFieldId, demand.quantity);
  assert.equal(
    read.lineOriginRelationId,
    rel('repair_order_lines_stock_slip_lines_repair_order_line'),
  );
  for (const name of LISTS) {
    const sum = figures(definition, name).sums.find(
      (sum) => sum.settledStock === action,
    );
    assert.ok(sum, 'stock remainder absent on ' + name);
    assert.equal(sum.sum, 'remaining');
    assert.equal(sum.related, undefined);
    assert.equal(sum.settled, undefined);
  }
  const reason =
    'CUSTOMIZE_ITEM_FLOW_INVALID: ' + ITEM_FLOW_SENTENCES.settledLater;
  assert.equal(
    refusal([hostChange(), stock, { ...demand, direction: 'supply' }]),
    reason,
    'a stock issue cannot fulfill incoming supply',
  );
  assert.equal(
    refusal([
      hostChange(),
      stock,
      usedField,
      { ...demand, quantity: fld('repair_order_lines_used') },
    ]),
    reason,
    'a stock issue cannot fulfill a different quantity',
  );
  const built = await compileInSandbox({
    acknowledgement: acknowledgement(),
    // LOT-SERIAL-2: without the later rung the shipped number inputs need.
    base: withoutNumberInputs(base()),
    chain: chain.map((entry) => preparePatchForRecording(parse(entry))),
    tip: serializeRelease(tip()),
  });
  assert.ok(
    built.status === 'compiled',
    JSON.stringify(built.status === 'compiled' ? null : built).slice(0, 1800),
  );
  const steps = (built as unknown as { steps: { release: unknown }[] }).steps;
  const readsStock = (i: number) =>
    [
      ...JSON.stringify(steps[i]!.release).matchAll(
        /surface-manifest\\?"(?:[^{}]*?)minimumVersion\\?":(\d+)/gu,
      ),
    ].some((m) => Number(m[1]) === SETTLED_STOCK_SURFACE_READER);
  assert.equal(
    readsStock(1),
    false,
    'standalone stock changed the reader floor',
  );
  assert.equal(
    readsStock(2),
    true,
    'a reader could silently count confirmed demand twice',
  );
});
