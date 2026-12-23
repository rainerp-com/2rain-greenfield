/**
 * TOTALS-SHOWN-1: a total an owner adds is seen: on a record page that has an
 * arrangement of its own, under the lines it adds up, and in the list. One
 * function places every added value; a design from before keeps its bytes.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  layoutProblem,
  baseLayout,
  type LayoutDefinition,
} from '../../packages/canonical-model/src/layout.js';
import { SHOWN_TOTAL_SURFACE_READER } from '../../packages/canonical-model/src/constants.js';
import {
  PROJECTION_FAMILY_IDS,
  type CompileResult,
  type ProjectionFamilyId,
} from '../../packages/compiler/src/index.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  renderReleaseDiff,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import {
  currentLayout,
  draftLayoutRevision,
} from '../../packages/customization/src/layout-revision.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import {
  displayFieldValue,
  measuresOfTotals,
  totalText,
} from '../../apps/web/src/field-value-format.js';
import { readListTotals } from '../../apps/web/src/surface-runtime.js';
import { withListTotals } from '../../apps/web/src/component-registry.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { SemanticQueryPolicyDeniedError } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  chainPatchedAuthored,
  DRAFTED_CHAIN,
  FREIGHT,
  LINE_AMOUNT,
} from '../helpers/derived-chains-fixture.js';
import { ratioDraft } from '../../packages/customization/src/ratio-draft.js';
import {
  basePatches,
  compileWorkOrders,
  LINK,
  o,
  ORDER,
  v,
  VISIT,
  workOrderAuthored,
} from '../helpers/filtered-aggregates-fixture.js';
import { projectionPayload } from '../compiler/helpers.js';
import { m, MATERIALS_PARENT } from '../helpers/rollups-nested-fixture.js';
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';
import {
  type Authored,
  compileRental,
  CONTRACT,
  h,
  PARENT,
  query,
} from '../helpers/line-totals-fixture.js';

type Row = Authored;
const member = (value: unknown) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: CONTRACT,
  value,
});
const total = (extra: Row = {}) =>
  member({
    kind: 'total',
    label: 'Order total',
    relationId: PARENT,
    operator: 'sum',
    aggregandFieldId: LINE_AMOUNT,
    ...extra,
  });
const CURRENCY_FIXED = member({ kind: 'createOnly', fieldId: h('currency') });
const BOTH = { showOn: ['page', 'list'] };

/** The fixture's design with its currency fixed and its line amount worked
 * out, which a total of it needs. */
const base = applied(
  chainPatchedAuthored(),
  CURRENCY_FIXED,
  DRAFTED_CHAIN.patches[1],
);
function applied(authored: Row, ...patches: unknown[]): Row {
  const outcome = applyCustomizationPatches(
    authored,
    patches.map((patch) => CustomizationPatchSchema.parse(patch)),
  );
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  return outcome.authored as Row;
}
const surface = (authored: Row, role: string): Row =>
  authored.surfaces.find((s: Row) =>
    String(s.surfaceId).endsWith(`custom_rental_contract_${role}`),
  );
const pageOf = (authored: Row): Row => surface(authored, 'detail').composition;
const listOf = (authored: Row): Row => surface(authored, 'list').list;
const words = (from: Row, to: Row) =>
  renderReleaseDiff({
    diff: { changes: [] } as never,
    from: from as never,
    storage: [],
    to: to as never,
  }).text;

test('a change drafted before the choice existed shows the total nowhere, keeps every surface byte, and the approver now reads so', () => {
  const old = applied(base, total());
  assert.equal(
    canonicalize(old.surfaces),
    canonicalize(base.surfaces),
    'an old change replays to other bytes',
  );
  assert.match(
    words(base, old),
    /“Order total” is shown on no page and in no list yet/u,
  );
});

test('a total stands under its lines on an arranged page and in the list; the reader floor and the approver’s text say so', () => {
  const to = applied(base, total(BOTH));
  const page = pageOf(to);
  const column = page.fields.at(-1);
  assert.equal(column.field, h('order_total'));
  assert.deepEqual(page.children[0].totals, [column.columnId]);
  const listed = listOf(to);
  assert.deepEqual(listed.columns.at(-1), {
    columnId: 'northstar.app:list_column.custom_rental_contract_order_total',
    field: h('order_total'),
    label: 'Order total',
    orderKey: listed.columns.at(-2).orderKey + 10,
    priority: listed.columns.length - 1,
    role: 'value',
    sortable: false,
    total: {
      query: {
        kind: 'queryReference',
        schemaVersion: 'v6',
        targetId: query('get'),
      },
    },
  });
  assert.equal(listed.pageSize, 25);
  const compiled = compileRental(to);
  assert.ok(compiled.status === 'compiled', JSON.stringify(compiled));
  assert.ok(floorOf(compiled) >= SHOWN_TOTAL_SURFACE_READER);
  const without = compileRental(applied(base, total()));
  assert.ok(without.status === 'compiled');
  assert.ok(floorOf(without) < SHOWN_TOTAL_SURFACE_READER);
  const text = words(base, to);
  assert.match(
    text,
    /“Order total” stands on the “[^”]+” page, under “Lines”/u,
  );
  assert.match(text, /in the “[^”]+” list, which then shows at most 25 rows/u);
});

const floorOf = (compiled: CompileResult) => {
  assert.ok(compiled.status === 'compiled');
  return compiled.bundle.releaseManifest.projections.find(
    ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
  )!.requiredRuntimeCapability.minimumVersion;
};

test('a formula over totals stands under the same lines; one place alone, or none, is kept', () => {
  const chain = applied(
    base,
    total({ showOn: [] }),
    member({
      kind: 'derivedTotal',
      label: 'With freight',
      scale: 2,
      expression: {
        kind: 'arithmetic',
        operator: 'add',
        left: { kind: 'value', label: 'Order total' },
        right: { kind: 'field', fieldId: FREIGHT },
      },
      showOn: ['page'],
    }),
  );
  assert.deepEqual(pageOf(chain).children[0].totals, [
    'northstar.app:column.custom_rental_contract_with_freight',
  ]);
  assert.equal(
    canonicalize(listOf(chain)),
    canonicalize(listOf(base)),
    'a list nobody ticked changed',
  );
  assert.equal(compileRental(chain).status, 'compiled');
});

test('a live total shown nowhere is placed without being made again, to the same bytes as one placed at first', () => {
  const live = applied(base, total());
  const targets = customizationTargets(normalizeApplicationPackage(live));
  assert.deepEqual(
    targets.unshownTotals?.map(({ label, missing }) => ({ label, missing })),
    [{ label: 'Order total', missing: ['page', 'list'] }],
  );
  const placed = applied(
    live,
    member({ kind: 'show', label: 'Order total', ...BOTH }),
  );
  assert.equal(
    canonicalize(placed),
    canonicalize(applied(base, total(BOTH))),
    'placing it later is another design',
  );
  const again = applyCustomizationPatches(placed, [
    CustomizationPatchSchema.parse(
      member({ kind: 'show', label: 'Order total', showOn: ['page'] }),
    ),
  ]);
  assert.ok(
    again.status === 'refused' &&
      again.message === '“Order total” is already shown there.',
    JSON.stringify(again),
  );
  assert.equal(
    customizationTargets(normalizeApplicationPackage(placed)).unshownTotals,
    undefined,
  );
});

test('the approver reads which place a total loses, on the page or in the list', () => {
  const shown = applied(base, total(BOTH));
  const without = (change: (authored: Row) => void) => {
    const copy = structuredClone(shown);
    change(copy);
    normalizeApplicationPackage(copy as never);
    return words(shown, copy);
  };
  const offPage = (authored: Row) => {
    pageOf(authored).fields.pop();
    delete pageOf(authored).children[0].totals;
  };
  const offList = (authored: Row) => void listOf(authored).columns.pop();
  assert.match(
    without(offList),
    /“Order total” stands on the “[^”]+” page, under “Lines”\. It is no longer in the list\./u,
  );
  assert.match(
    without(offPage),
    /“Order total” stands in the “[^”]+” list[^.]+\. It is no longer on the page\./u,
  );
  assert.match(
    without((authored) => {
      offPage(authored);
      offList(authored);
    }),
    /“Order total” is shown on no page and in no list any more/u,
  );
  assert.doesNotMatch(words(base, shown), /no longer/u);
});

test('the form and the assistant’s tool input make the same change', async () => {
  const targets = customizationTargets(normalizeApplicationPackage(base));
  let drafted: unknown;
  const service = {
    draft: (patch: unknown) => {
      drafted = patch;
      return Promise.resolve({ status: 'refused', code: 'STOP', message: '' });
    },
    status: () =>
      Promise.resolve({ activeChain: [], patches: [], upgrades: [] }),
    targets: () => Promise.resolve(targets),
  };
  const screen = async (submission: Record<string, string> | null = null) =>
    (
      await renderCustomizeScreen(
        service as never,
        '/?customize',
        submission as never,
      )
    ).html;
  const html = await screen();
  assert.match(html, /Total of its lines/u);
  assert.match(html, /show:page" checked/u);
  assert.match(html, /show:list" checked/u);
  await screen({
    action: 'draft',
    kind: 'addLineTotal',
    offer: `${PARENT} ${LINE_AMOUNT}`,
    label: 'Order total',
    showAsked: '1',
    'show:page': 'on',
    'show:list': 'on',
  });
  const form = CustomizationPatchSchema.parse(drafted);
  let calls = 0;
  const model: DraftingModel = {
    modelId: 'scripted',
    next(request) {
      if (choosesKinds(request))
        return Promise.resolve(kindChoice([total()]) as never);
      calls += 1;
      return Promise.resolve({
        text: '',
        toolCalls:
          calls === 1
            ? [{ id: 'c', input: total(), name: DRAFT_CUSTOMIZATION_TOOL }]
            : [],
      });
    },
  };
  const asked = await draftPatchFromRequest(
    model,
    'On rental contracts, the total of the amount of its lines, as Order total.',
    targets,
  );
  assert.ok(asked.status === 'parsed', JSON.stringify(asked));
  assert.equal(canonicalize(asked.patch), canonicalize(form));
  assert.equal(
    canonicalize(applied(base, asked.patch)),
    canonicalize(applied(base, total(BOTH))),
  );
});

const COLUMN = { field: h('order_total'), columnId: 'c', label: 'Order total' };
const row = (recordId: string) =>
  ({
    recordId,
    archived: false,
    entityId: CONTRACT,
    revision: 1,
    values: {},
  }) as never;

test('a person without the right sees no column and no zero, and is asked about once', async () => {
  let asked = 0;
  const read = (answer: () => unknown) =>
    readListTotals({
      fields: [COLUMN.field],
      records: [row('a'), row('b'), row('c')],
      byRecord: false,
      read: () => {
        asked += 1;
        return Promise.resolve().then(answer) as never;
      },
      text: () => '0.00',
    });
  const refused = await read(() => {
    throw new SemanticQueryPolicyDeniedError(query('get'), {
      release: {},
    } as never);
  });
  assert.equal(asked, 1, 'a missing right is asked about for every row');
  const list = {
    columns: [{ ...COLUMN, total: {} }],
    views: [],
  } as never;
  const shown = withListTotals(list, [row('a')], refused);
  assert.equal(shown.list.columns.length, 0);
  assert.match(shown.note, /Order total: not shown to you\./u);
  asked = 0;
  const withheld = await read(() => ({
    values: {},
    withheldFieldIds: [COLUMN.field],
  }));
  assert.equal(asked, 1);
  assert.deepEqual([...withheld.hidden], [COLUMN.field]);
});

test('one withheld total among others is named, never shown as a figure', async () => {
  const cells = await readListTotals({
    fields: ['open', 'closed'],
    records: [row('a'), row('b')],
    byRecord: true,
    read: (record) =>
      Promise.resolve({
        ...(record as Row),
        values: { open: '0', ...(record.recordId === 'b' && { closed: '7' }) },
        ...(record.recordId === 'a' && { withheldFieldIds: ['closed'] }),
      } as never),
    text: (record, field) => String(record.values[field]),
  });
  assert.deepEqual(cells.rows.get('a'), {
    open: '0',
    closed: { missing: 'not shown to you' },
  });
  assert.deepEqual(cells.rows.get('b'), { open: '0', closed: '7' });
  assert.equal(cells.hidden.size, 0);
});

test('money reads in the record’s own currency, a formula in the currency of its totals, a count and a ratio in none', () => {
  const money = {
    logicalType: 'money',
    currency: {
      kind: 'stored',
      fieldId: 'currency',
      via: 'parent',
      codes: ['CAD', 'USD'],
    },
  };
  const field = (fieldId: string) => ({ kind: 'field', fieldId }) as const;
  const divide = (left: string, right: string) =>
    ({
      kind: 'arithmetic',
      operator: 'divide',
      left: field(left),
      right: field(right),
      scale: 2,
      rounding: 'halfAwayFromZero',
    }) as const;
  const measures = measuresOfTotals(
    [
      {
        rollups: [
          { fieldId: 'total', aggregandFieldId: 'amount' },
          { fieldId: 'lines', operator: 'count' },
        ],
        derivedTotals: [
          { fieldId: 'each', expression: divide('total', 'lines') },
          { fieldId: 'share', expression: divide('each', 'total') },
        ],
      },
    ],
    (id) => (id === 'amount' ? (money as never) : undefined),
  );
  const shown = (id: string, value: string, currency: string) =>
    totalText(measures.get(id)!, value, { values: { currency } });
  assert.equal(shown('total', '1850.00', 'USD'), '1,850.00 USD');
  assert.equal(shown('total', '1850.00', 'CAD'), '1,850.00 CAD');
  assert.equal(shown('each', '925.00', 'CAD'), '925.00 CAD');
  assert.equal(shown('lines', '2', 'CAD'), '2');
  assert.equal(shown('share', '0.50', 'CAD'), '0.50');
});

/** Runs over an issued view of a compiled design, as a page or a list does. */
async function overCompiled(
  compiled: CompileResult,
  body: (view: RequestRuntimeView) => void,
) {
  assert.ok(compiled.status === 'compiled', JSON.stringify(compiled));
  const identity = {
    tenantId: 'c1000000-0000-4000-8000-000000000001',
    environmentId: 'c2000000-0000-4000-8000-000000000002',
    principalId: 'c3000000-0000-4000-8000-000000000003',
  };
  const of = (familyId: ProjectionFamilyId) => ({
    ...compiled.bundle.releaseManifest.projections.find(
      (reference) => reference.familyId === familyId,
    ),
    payload: projectionPayload(compiled, familyId),
  });
  await new AuthenticatedRequestRuntimeEntryAdapter(
    new AuthenticatedRequestEntryAdapter(() => Promise.resolve(identity)),
    {
      load: () =>
        Promise.resolve({
          ...identity,
          pointer: { fence: 1, pointerId: 'test-pointer' },
          projections: {
            agent: of(PROJECTION_FAMILY_IDS.agentDiscovery),
            catalog: of(PROJECTION_FAMILY_IDS.semanticModel),
            operation: of(PROJECTION_FAMILY_IDS.operationCatalog),
            query: of(PROJECTION_FAMILY_IDS.queryCatalog),
            surface: of(PROJECTION_FAMILY_IDS.surfaceManifest),
          },
          release: {
            contentHash: compiled.releaseRoot,
            releaseId: 'test-release',
          },
        } as never),
    },
    {
      authorize: () => Promise.reject(new Error('no right is asked for here')),
      readCurrentVersion: () =>
        Promise.resolve({ policyVersion: 'test-policy' }),
    },
  ).run({ headers: {} }, (view) => Promise.resolve(body(view)));
}

test('compiled: a total of totals keeps its currency, and a share, a percent and a count have none', async () => {
  // Work orders, the visits and expenses that link to them, and each visit's
  // materials.
  const money = (label: string, code: string) => ({
    label,
    type: 'money',
    currency: { kind: 'fixed', code },
    required: true,
  });
  const add = (entity: string, value: Row) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value: { showOn: ['page', 'list'], ...value },
  });
  const sum = (entity: string, label: string, relationId: string, id: string) =>
    add(entity, { kind: 'total', label, relationId, aggregandFieldId: id });
  const EXPENSE = 'northstar.app:entity.custom_expense';
  const patches = [
    {
      kind: 'addRecordType',
      label: 'Expense',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        money('Fee', 'CAD'),
      ],
    },
    { kind: 'addLink', entity: EXPENSE, label: 'Work order', target: ORDER },
    {
      kind: 'addLineTable',
      entity: VISIT,
      label: 'Lines',
      fields: [
        { label: 'Item', type: 'text', required: true },
        money('Cost', 'CAD'),
        money('Duty', 'USD'),
      ],
    },
    sum(VISIT, 'Material cost', MATERIALS_PARENT, m('cost')),
    sum(VISIT, 'Duties', MATERIALS_PARENT, m('duty')),
    add(VISIT, {
      kind: 'total',
      label: 'Items',
      relationId: MATERIALS_PARENT,
      operator: 'count',
    }),
    sum(ORDER, 'All material', LINK, v('material_cost')),
    sum(ORDER, 'All duties', LINK, v('duties')),
    sum(ORDER, 'All items', LINK, v('items')),
    sum(
      ORDER,
      'Fees',
      'northstar.app:relation.custom_expense_work_order',
      'northstar.app:field.custom_expense_fee',
    ),
  ];
  const built = workOrderAuthored({ aggregates: false, patches });
  const target = customizationTargets(
    normalizeApplicationPackage(built),
  ).validationTargets!.find(({ entityId }) => entityId === ORDER)!;
  // As the form "Divide one value by another" drafts them.
  const ratio = (label: string, over: [string, string], percent: boolean) =>
    ratioDraft(target, {
      label,
      numerator: o(over[0]),
      denominator: o(over[1]),
      places: '2',
      percent,
      showOn: ['page', 'list'],
    });
  const value = (label: string) => ({ kind: 'value', label });
  const plus = (label: string, left: string, right: string) =>
    add(ORDER, {
      kind: 'derivedTotal',
      label,
      scale: 2,
      expression: {
        kind: 'arithmetic',
        operator: 'add',
        left: value(left),
        right: value(right),
      },
    });
  const design = applied(
    built,
    ratio('Fee share', ['fees', 'all_material'], false),
    ratio('Fee percent', ['fees', 'all_material'], true),
    ratio('Per item', ['all_material', 'all_items'], false),
    plus('Fees and material', 'Fees', 'All material'),
  );
  await overCompiled(compileWorkOrders(design), (view) => {
    const shown = (fieldId: string, figure: string) =>
      displayFieldValue(
        view,
        { recordId: 'r', values: { [fieldId]: figure } } as never,
        fieldId,
        figure,
      );
    for (const [fieldId, figure, text] of [
      [v('material_cost'), '12345.00', '12,345.00 CAD'],
      [o('all_material'), '12345.00', '12,345.00 CAD'],
      [o('all_duties'), '12345.00', '12,345.00 USD'],
      [o('all_items'), '7', '7'],
      [o('fees'), '6172.50', '6,172.50 CAD'],
      [o('fee_share'), '0.50', '0.50'],
      [o('fee_percent'), '50.00', '50.00'],
      [o('per_item'), '1763.57', '1,763.57 CAD'],
      [o('fees_and_material'), '18517.50', '18,517.50 CAD'],
    ] as const)
      assert.equal(shown(fieldId, figure), text, fieldId);
  });

  // Two currencies are never worked into one figure, by form or by change.
  assert.throws(
    () => ratio('Mixed', ['all_duties', 'all_material'], false),
    /same currency/u,
  );
  const mixed = applyCustomizationPatches(design, [
    CustomizationPatchSchema.parse(plus('Mixed', 'All duties', 'All material')),
  ]);
  assert.notEqual(
    mixed.status === 'applied'
      ? compileWorkOrders(mixed.authored as Row).status
      : 'refused',
    'compiled',
  );
});

test('where one value’s measure cannot be told, nothing worked out from it names a currency', () => {
  const cad = {
    logicalType: 'money',
    currency: { kind: 'fixed', currencyCode: 'CAD' },
  };
  const stored = {
    logicalType: 'money',
    currency: { kind: 'stored', fieldId: 'currency', codes: ['CAD', 'USD'] },
  };
  const field = (fieldId: string) => ({ kind: 'field', fieldId }) as const;
  const measures = measuresOfTotals(
    [
      {
        rollups: [
          { fieldId: 'fees', aggregandFieldId: 'fee' },
          { fieldId: 'dark', aggregandFieldId: 'on no page' },
          {
            fieldId: 'theirs',
            aggregandTotal: { fieldId: 'inner', aggregandFieldId: 'amount' },
          },
        ],
        derivedTotals: [
          {
            fieldId: 'share',
            expression: {
              kind: 'arithmetic',
              operator: 'divide',
              left: field('fees'),
              right: field('dark'),
              scale: 2,
            },
          },
        ],
      },
    ],
    (id) =>
      id === 'fee'
        ? (cad as never)
        : id === 'amount'
          ? (stored as never)
          : undefined,
  );
  const shown = (id: string) =>
    totalText(measures.get(id)!, '50.00', { values: { currency: 'USD' } });
  assert.equal(shown('fees'), '50.00 CAD');
  for (const id of ['dark', 'theirs', 'share'])
    assert.equal(shown(id), '50.00', id);
});

test('a list cannot show another type’s total, a line’s value, or more rows than it reads', () => {
  const good = applied(base, total(BOTH));
  const refused = (change: (list: Row) => void): string => {
    const copy = structuredClone(good);
    change(listOf(copy));
    try {
      normalizeApplicationPackage(copy as never);
      return 'admitted';
    } catch (error) {
      return JSON.stringify((error as { diagnostics?: unknown }).diagnostics);
    }
  };
  assert.equal(
    refused(() => undefined),
    'admitted',
  );
  const foreign = /a total of the List's record type/u;
  assert.match(
    refused((list) => {
      list.columns.at(-1).field = LINE_AMOUNT;
    }),
    foreign,
  );
  assert.match(
    refused((list) => {
      list.columns.at(-1).total.query.targetId = query('lines_get');
    }),
    foreign,
  );
  assert.match(
    refused((list) => {
      list.pageSize = 50;
    }),
    /at most 25 rows a page/u,
  );
  assert.match(
    refused((list) => {
      list.columns.at(-1).sortable = true;
    }),
    /unsorted plain value/u,
  );
});

test('a page the owner has rearranged keeps their arrangement and gains the total', () => {
  // Work orders and the visits that link to them: no table of visits stands
  // on the page, so the count stands among its details, in the owner's layout.
  const built = applied(base, ...basePatches);
  const page = (authored: Row): Row =>
    authored.surfaces.find((s: Row) =>
      String(s.surfaceId).endsWith(':surface.custom_work_order_detail'),
    );
  const layout = currentLayout(
    built as unknown as LayoutDefinition,
    page(built),
    'detail',
  )!;
  const own = 'tenant-section/00000000-0000-4000-8000-000000000001';
  const arranged = applied(
    built,
    draftLayoutRevision(layout, [
      {
        kind: 'createSection',
        schemaVersion: 'v6',
        id: own,
        parent: layout.body.slotId,
        position: { edge: 'first' },
        label: { schemaVersion: 'v6', text: 'Our own part' },
      },
    ]),
  );
  const counted = applied(arranged, {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: ORDER,
    value: {
      kind: 'total',
      label: 'Visits so far',
      relationId: LINK,
      operator: 'count',
      ...BOTH,
    },
  });
  const [kept] = page(counted).layouts;
  assert.equal(kept.body.sections[0].id, own);
  assert.equal(
    kept.body.sections
      .flatMap((section: Row) => section.fields)
      .filter((field: Row) => field.id === o('visits_so_far')).length,
    1,
  );
  assert.equal(
    layoutProblem(
      kept,
      baseLayout(
        counted as unknown as LayoutDefinition,
        page(counted),
        'detail',
      ),
    ),
    null,
  );
  assert.match(
    words(arranged, counted),
    /“Visits so far” stands on the “[^”]+” page, among its details/u,
  );
  normalizeApplicationPackage(counted as never);
});
