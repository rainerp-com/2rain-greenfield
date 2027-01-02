/**
 * ARRANGE-MENU-1: the menu that is suggested, for two trades with names of
 * their own. It is worked out from what the engines do with a type; the names
 * stand in the test alone.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CanonicalIdSchema,
  arrangedMenu,
  linkedEntries,
} from '../../packages/canonical-model/src/index.js';
import { suggestedMenu } from '../../packages/customization/src/menu-suggestion.js';
import { renderFormControl } from '../../apps/web/src/component-registry.js';
import {
  compositionFactIds,
  relatedReferenceActions,
  renderCompositionFields,
  renderCompositionHeader,
  type CompositionData,
} from '../../apps/web/src/surface-composition.js';
import {
  orderedColumns,
  readDeclaredListState,
} from '../../apps/web/src/list-declaration.js';
import type { SurfaceList } from '../../packages/canonical-model/src/index.js';
import { withPageDefaults } from '../../apps/web/src/page-defaults.js';
import type {
  CompiledSurfaceDefinition,
  CompiledSurfaceField,
} from '../../apps/web/src/surface-contract.js';
import { appQualityFindings } from '../../packages/canonical-model/src/app-quality.js';
import { plainWordProblem } from '../../packages/canonical-model/src/plain-words.js';
import { applyCustomizationPatches } from '../../packages/customization/src/apply.js';
import { suggestedWorklists } from '../../packages/customization/src/worklists.js';
import { designOf, entity, type } from '../helpers/config-made-up.js';
import { openItemAuthored } from '../helpers/open-item-fixture.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import { REPAIR_SHOP } from '../helpers/starter-repair-shop.js';
import { company, takeAll } from '../helpers/starter-rounds.js';

for (const [trade, starter, expected] of [
  [
    'a trading company',
    DISTRIBUTION_STARTER,
    {
      Sales: ['Sales orders', 'Customer invoices'],
      Buying: ['Purchase orders', 'Goods receipts', 'Supplier bills'],
      Payments: ['Customer payments', 'Supplier payments'],
      off: ['Customer payment uses', 'Supplier payment uses', 'Refund uses'],
    },
  ],
  [
    'a repair shop under names of its own',
    REPAIR_SHOP,
    {
      Sales: ['Repairs', 'Counter invoices'],
      Buying: ['Parts orders', 'Parts received', 'Parts bills'],
      Payments: ['Counter payments', 'Parts payments'],
      off: ['Counter payment uses', 'Parts payment uses'],
    },
  ],
] as const)
  test(`a menu is suggested for ${trade} from what its engines do`, () => {
    const made = company(starter as never);
    takeAll(made);
    const design = made.design() as Record<string, unknown>;
    const now = arrangedMenu(design);
    const menu = suggestedMenu(design);
    const labels = (ids: readonly string[]) =>
      ids.map((id) => now.entries.get(id)!.label);
    const names = Object.fromEntries(
      menu.groups.map((one) => [one.label, labels(one.entries)]),
    );
    for (const group of ['Sales', 'Buying', 'Payments'] as const) {
      const missing = expected[group].filter(
        (name) => !names[group]?.includes(name),
      );
      assert.deepEqual(missing, [], group);
    }
    // What comes first in the work comes first in the group.
    assert.equal(names.Sales![0], expected.Sales[0]);
    assert.equal(names.Buying![0], expected.Buying[0]);
    // What only stands under another record has no link.
    const off = labels(menu.noLink);
    for (const name of expected.off) assert.ok(off.includes(name), name);
    // The way back stays, and every entry stands once.
    assert.ok(now.toCustomize.length > 0);
    assert.ok(now.toCustomize.every((id) => !menu.noLink.includes(id)));
    assert.deepEqual(
      [...linkedEntries(menu), ...menu.noLink].sort(),
      [...now.entries.keys()].sort(),
    );
  });

test('APP-QUALITY-1: the bar finds too many required boxes and computer words on an invented type', () => {
  const design = designOf([
    type(
      'Lanterns',
      ['Colour', 'Size', 'Shape', 'Glass', 'Wick', 'Metadata'].map((label) => ({
        label,
        type: 'text',
        required: true,
      })),
    ),
  ]);
  const findings = appQualityFindings(design);
  assert.ok(
    findings.some(
      ({ code, on }) => code === 'asksTooMuch' && on === entity('lanterns'),
    ),
  );
  assert.ok(
    findings.some(
      ({ code, says }) => code === 'computerWord' && says.includes('Metadata'),
    ),
  );
  assert.equal(plainWordProblem('Lantern glass'), null);
  assert.notEqual(plainWordProblem('lamp_id'), null);
});

test('APP-QUALITY-1: paper worklists are ordinary replayable changes, without duplicate column orders', () => {
  const { authored } = openItemAuthored({ posting: true });
  const original = JSON.stringify(authored);
  const offered = suggestedWorklists(authored);
  assert.equal(JSON.stringify(authored), original);
  assert.ok(
    offered.some(
      (one) => one.kind === 'saveListView' && one.label === 'Not yet paid',
    ),
  );
  for (const one of offered) {
    if (one.kind !== 'arrangeLayout' || !one.order) continue;
    assert.equal(new Set(one.order).size, one.order.length);
  }
  const applied = applyCustomizationPatches(authored, offered);
  assert.ok(
    applied.status === 'applied',
    JSON.stringify(applied).slice(0, 400),
  );
  assert.deepEqual(suggestedWorklists(applied.authored), []);
});

test('APP-QUALITY-1: a company that chose a column order keeps its order in the renderer', () => {
  const list = {
    surfaceRole: 'list',
    dataSourceQueryId: 'lantern_list',
    list: {
      columns: [
        {
          field: 'lantern_colour',
          columnId: 'colour',
          role: 'value',
          orderKey: 10,
        },
        {
          field: 'lantern_title',
          columnId: 'title',
          role: 'title',
          orderKey: 20,
        },
      ],
      views: [],
    },
  } as unknown as CompiledSurfaceDefinition;
  const after = withPageDefaults([list], () => entity('lanterns'), null)[0]!;
  assert.deepEqual(after.list?.columns, list.list?.columns);
});

test('APP-QUALITY-1: only an unset currency in an initial form is offered a company-scoped preference', () => {
  const field: CompiledSurfaceField = {
    fieldId: 'northstar.app:field.custom_lanterns_money',
    required: true,
    kind: 'textFieldType',
    logical: {
      fieldId: CanonicalIdSchema.parse(
        'northstar.app:field.custom_lanterns_money',
      ),
      entityId: CanonicalIdSchema.parse(entity('lanterns')),
      logicalType: 'currencyCode',
      currencyCodes: ['CAD', 'USD'],
    },
  };
  const input = {
    fieldId: field.fieldId,
    kind: 'textFieldType' as const,
    required: true,
  };
  const render = (value: unknown, initial = false) =>
    renderFormControl(
      field,
      input,
      field.fieldId,
      0,
      value,
      initial ? { startCurrencyForCompany: 'other-company' } : {},
    );
  assert.match(
    render(undefined, true).html,
    /data-currency-choice="must" data-currency-company="other-company"/u,
  );
  for (const value of [undefined, null, '', 'CAD', 'EUR']) {
    assert.doesNotMatch(render(value).html, /data-currency-choice="must"/u);
    if (value !== undefined)
      assert.doesNotMatch(
        render(value, true).html,
        /data-currency-choice="must"/u,
      );
  }
  assert.match(
    render('CAD', true).html,
    /<option value="CAD" selected>CAD<\/option>/u,
  );
  assert.equal(render('EUR', true).storedValueUnavailable, true);
});

test('APP-QUALITY-1: a fresh wide list gets an ordinary compact All view and keeps all columns available', () => {
  const design = designOf([
    type(
      'Lanterns',
      Array.from({ length: 9 }, (_, i) => ({
        label: `Property ${i}`,
        type: 'text',
      })),
    ),
  ]);
  const offers = suggestedWorklists(design).filter(
    (one) => one.kind === 'saveListView',
  );
  const compact = offers.find((one) => one.label === 'All');
  const full = offers.find((one) => one.label === 'All columns');
  assert.ok(compact);
  assert.ok(full);
  assert.equal(compact.columns.length, 7);
  assert.equal(full.columns.length, 10);
  const applied = applyCustomizationPatches(design, offers);
  assert.ok(
    applied.status === 'applied',
    JSON.stringify(applied).slice(0, 500),
  );
  const surface = (
    applied.authored.surfaces as { surfaceId: string; list?: SurfaceList }[]
  ).find((one) => one.surfaceId === compact.surface);
  assert.ok(surface?.list);
  const list = surface.list;
  const state = readDeclaredListState(list, new URL('http://x/'));
  assert.equal(orderedColumns(list, state.viewId).length, 7);
  const fullView = list.views.find((view) => view.label === 'All columns');
  assert.equal(orderedColumns(list, fullView?.viewId).length, 10);
  assert.deepEqual(suggestedWorklists(applied.authored), []);
  // Existing explicit layouts are not trimmed or overwritten by a later offer.
  assert.equal(list.views[0]!.label, 'All');
  assert.deepEqual(list.views[0]!.layout?.columns, compact.columns);

  const drop = (patch: typeof compact, viewId: string) => ({
    ...patch,
    view: viewId,
    off: true as const,
  });
  const allView = list.views[0]!;
  const removeBoth = [
    drop(full, fullView!.viewId),
    drop(compact, allView.viewId),
  ];
  const removed = applyCustomizationPatches(applied.authored, removeBoth);
  assert.ok(
    removed.status === 'applied',
    JSON.stringify(removed).slice(0, 400),
  );
  const on = (authored: typeof applied.authored) =>
    (
      authored.surfaces as {
        surfaceId: string;
        list: SurfaceList;
        slots: { slot: string }[];
      }[]
    ).find((one) => one.surfaceId === compact.surface)!;
  assert.equal(on(removed.authored).list.views.length, 0);
  assert.equal(
    on(removed.authored).slots.filter((slot) => slot.slot === 'savedViews')
      .length,
    0,
  );
  const recreated = applyCustomizationPatches(removed.authored, [
    compact,
    full,
  ]);
  assert.ok(recreated.status === 'applied');
  assert.equal(
    on(recreated.authored).slots.filter((slot) => slot.slot === 'savedViews')
      .length,
    1,
  );
  assert.deepEqual(on(recreated.authored).list.views, list.views);

  // If filtered tabs still stand, removing both chosen unfiltered views
  // restores the ordinary implicit way to all records, with one slot.
  const filtered = {
    ...compact,
    label: 'A lantern',
    conditions: {
      kind: 'comparison' as const,
      schemaVersion: 'v6' as const,
      operator: 'equal' as const,
      left: {
        kind: 'field' as const,
        schemaVersion: 'v6' as const,
        fieldId: list.columns.find((c) => c.role === 'title')!.field,
        select: 'value' as const,
      },
      right: {
        kind: 'literal' as const,
        schemaVersion: 'v6' as const,
        scalar: { kind: 'text' as const, value: 'A lantern' },
      },
    },
  };
  // The explicitly authored All cannot misleadingly keep its name after
  // narrowing. Renaming it is allowed, and narrowing the last unfiltered
  // view restores the ordinary unfiltered path without another slot.
  const misleading = applyCustomizationPatches(applied.authored, [
    { ...filtered, view: allView.viewId, label: 'All' },
  ]);
  assert.notEqual(misleading.status, 'applied');
  const renamed = applyCustomizationPatches(applied.authored, [
    { ...compact, view: allView.viewId, label: 'Wide' },
    filtered,
  ]);
  assert.ok(
    renamed.status === 'applied',
    JSON.stringify(renamed).slice(0, 500),
  );
  assert.notEqual(
    applyCustomizationPatches(renamed.authored, [{ ...filtered, label: 'All' }])
      .status,
    'applied',
  );
  const filteredView = on(renamed.authored).list.views.find(
    (v) => v.label === 'A lantern',
  )!;
  assert.notEqual(
    applyCustomizationPatches(renamed.authored, [
      { ...filtered, view: filteredView.viewId, label: 'All' },
    ]).status,
    'applied',
  );

  const narrowed = applyCustomizationPatches(applied.authored, [
    { ...filtered, view: allView.viewId, label: 'First lantern' },
    { ...filtered, view: fullView!.viewId, label: 'Second lantern' },
  ]);
  assert.ok(
    narrowed.status === 'applied',
    JSON.stringify(narrowed).slice(0, 500),
  );
  const afterEdit = on(narrowed.authored);
  assert.equal(
    afterEdit.slots.filter((slot) => slot.slot === 'savedViews').length,
    1,
  );
  assert.equal(afterEdit.list.views.length, 3);
  assert.ok(
    afterEdit.list.views.some(
      (v) => v.label === 'All' && !v.layout && !v.conditions,
    ),
  );
  assert.equal(afterEdit.list.views.filter((v) => v.conditions).length, 2);

  const withFilter = applyCustomizationPatches(applied.authored, [filtered]);
  assert.ok(
    withFilter.status === 'applied',
    JSON.stringify(withFilter).slice(0, 500),
  );
  const remaining = applyCustomizationPatches(withFilter.authored, removeBoth);
  assert.ok(
    remaining.status === 'applied',
    JSON.stringify(remaining).slice(0, 500),
  );
  const last = on(remaining.authored);
  assert.equal(
    last.slots.filter((slot) => slot.slot === 'savedViews').length,
    1,
  );
  assert.equal(last.list.views.length, 2);
  assert.ok(
    last.list.views.some((v) => v.label === 'A lantern' && v.conditions),
  );
  assert.ok(
    last.list.views.some(
      (v) => v.label === 'All' && !v.layout && !v.conditions,
    ),
  );
});

test('APP-QUALITY-1: unarranged record key facts and related links are governed, compact, and never replace authored placement', () => {
  const columnId = (id: string) =>
    CanonicalIdSchema.parse(`test.widget:column.${id}`);
  const fieldId = (id: string) =>
    CanonicalIdSchema.parse(`test.widget:field.${id}`);
  const reference = {
    query: { targetId: 'q' },
    labelField: { targetId: 'title' },
  };
  const ids = [
    'title',
    'stage',
    'company',
    'start',
    'total',
    'zero',
    'notes',
    'material',
    'withheld',
    'vendor',
    'other',
    'refused',
  ];
  const fields = ids.map((field, orderKey) => ({
    field: fieldId(field),
    columnId: columnId(field),
    label: field,
    orderKey,
    ...(['company', 'vendor', 'other', 'refused'].includes(field)
      ? { reference }
      : {}),
    showWhenEmpty: true,
  }));
  const values = {
    title: 'WO-1',
    stage: 'Ready',
    company: 'customer-id',
    start: '2026-02-01',
    total: '30.00',
    zero: '0',
    notes: 'long text '.repeat(10),
    material: 'Oak',
    withheld: 'restricted',
    vendor: 'vendor-id',
    other: 'other-id',
    refused: 'refused-id',
  };
  const cells = {
    ...values,
    company: 'Example customer',
    vendor: 'Named vendor',
    other: 'Other named record',
    refused: 'Not shown to you',
  };
  const record = {
    recordId: 'row',
    entityId: 'test.widget',
    values: Object.fromEntries(
      Object.entries(values).map(([key, value]) => [fieldId(key), value]),
    ),
    withheldFieldIds: [fieldId('withheld'), fieldId('refused')],
  };
  const surface = {
    surfaceId: 'test:surface.widget',
    surfaceRole: 'record',
    label: 'Widget',
    slots: [{ slot: 'childTables' }],
    fields: ids.map((id) => ({
      fieldId: fieldId(id),
      kind: id === 'start' ? 'dateFieldType' : 'textFieldType',
    })),
    composition: {
      fields,
      children: [],
      actions: ['company', 'vendor', 'other', 'refused'].map((field) => ({
        actionId: 'open-' + field,
        label: 'Open ' + field,
        orderKey: 1,
        conditions: [],
        inputs: [],
        steps: [],
        navigate: {
          surface: { targetId: 'test:surface.target' },
          query: { targetId: 'test:query.target' },
          record: { source: 'record', field: fieldId(field) },
        },
      })),
      presentation: {
        header: {
          title: columnId('title'),
          status: columnId('stage'),
          subtitle: [columnId('company')],
          facts: [],
        },
        recordActions: 'progressive',
      },
    },
  } as unknown as CompiledSurfaceDefinition;
  const data = {
    record,
    fields: {
      record,
      cells: Object.fromEntries(
        Object.entries(cells).map(([key, value]) => [columnId(key), value]),
      ),
    },
    fieldsFailed: false,
    children: [],
    selections: {},
    selected: null,
    selectedDatasetId: null,
    scope: null,
    offeredActionIds: new Set(),
    url: '/',
  } as unknown as CompositionData;
  assert.deepEqual(
    compositionFactIds(surface, data),
    ['start', 'total', 'zero', 'material'].map(columnId),
  );
  assert.deepEqual(
    relatedReferenceActions(surface, data).map(({ action }) => action.actionId),
    ['open-vendor', 'open-other'],
  );
  const header = renderCompositionHeader(surface, data);
  assert.match(header, /aria-label="Key facts"/u);
  assert.match(header, /<dt>zero<\/dt><dd>0<\/dd>/u);
  assert.match(header, /Example customer/u);
  assert.doesNotMatch(header, /Named vendor|restricted|long text/u);
  const details = renderCompositionFields(surface, data);
  assert.match(details, /long text/u);
  assert.doesNotMatch(details, /Example customer|Named vendor|<dt>zero<\/dt>/u);
  const partial = renderCompositionFields(surface, {
    fields: data.fields,
    fieldsFailed: false,
    record: data.record,
  });
  assert.match(partial, /Named vendor/u);
  assert.match(partial, /<dt>zero<\/dt><dd>0<\/dd>/u);

  // The explicit field remains in details even if repeated in a company-authored
  // layout; no runtime guess moves it, and the original navigation stays.
  const authored = {
    ...surface,
    layouts: [{ body: { mode: 'detail' } }],
  } as unknown as CompiledSurfaceDefinition;
  assert.deepEqual(compositionFactIds(authored, data), []);
  assert.deepEqual(relatedReferenceActions(authored, data), []);
  const declared = {
    ...surface,
    composition: {
      ...surface.composition!,
      presentation: {
        ...surface.composition!.presentation!,
        header: {
          ...surface.composition!.presentation!.header!,
          facts: [columnId('total')],
        },
      },
    },
  };
  assert.deepEqual(compositionFactIds(declared, data), [columnId('total')]);
  const blocked = {
    ...surface,
    composition: {
      ...surface.composition!,
      presentation: {
        ...surface.composition!.presentation!,
        header: { ...surface.composition!.presentation!.header!, subtitle: [] },
        blocks: [{ label: 'Declared supplier', columns: [columnId('vendor')] }],
      },
    },
  } as unknown as CompiledSurfaceDefinition;
  assert.ok(
    !relatedReferenceActions(blocked, data).some(
      ({ action }) => action.actionId === 'open-vendor',
    ),
  );
  assert.doesNotMatch(renderCompositionHeader(blocked, data), /Named vendor/u);
  assert.match(
    renderCompositionFields(blocked, data),
    /<dt>Declared supplier<\/dt><dd>Named vendor<\/dd>/u,
  );

  const booked = {
    ...data,
    bookings: {
      status: 'ready' as const,
      zone: 'UTC',
      slots: new Map(),
      titles: new Map(),
      facts: [{ label: 'Equipment', name: 'Unit 72', state: 'In use' }],
    },
  };
  assert.match(
    renderCompositionHeader(surface, booked),
    /<dt>Equipment<\/dt><dd>Unit 72 <span class="booking-fact-state">In use<\/span>/u,
  );
});
