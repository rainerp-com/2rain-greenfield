import assert from 'node:assert/strict';
import test from 'node:test';
import type { SurfaceList } from '@north-star/canonical-model';
import { readDeclaredListState } from '../../apps/web/src/list-declaration.js';

import {
  renderDeclaredList,
  renderSurfaceDataComponent,
} from '../../apps/web/src/component-registry.js';

const render = (
  createLink: { href: string; label: string } | null,
  query = '',
) => {
  const base = new URLSearchParams({ surface: 'orders', company: 'chosen' });
  const list = {
    columns: [],
    defaultSort: [],
    filters: [
      {
        filterId: 'state',
        field: 'state',
        label: 'State',
        orderKey: 1,
        options: [{ value: 'new', label: 'New' }],
      },
    ],
    views: [
      {
        viewId: 'late',
        label: 'Late',
        orderKey: 1,
        filters: [],
        before: { field: 'date', anchor: 'startOfTodayUtc' },
      },
      { viewId: 'all-orders', label: 'All', orderKey: 2, filters: [] },
    ],
  } as unknown as SurfaceList;
  return renderDeclaredList({
    base,
    coverage: {
      schemaVersion: 'v1',
      totalCount: 0,
      returnedCount: 0,
      effectivePageSize: 25,
      pageOffset: 0,
    } as never,
    createLink,
    detailHref: () => null,
    exportLimit: null,
    list,
    now: new Date('2026-11-22T12:00:00Z'),
    present: () => '',
    progressWithheld: null,
    supplyWithheld: null,
    recordLabel: 'Work order',
    records: [],
    rowActionHref: () => null,
    selectionCell: null,
    state: readDeclaredListState(
      list,
      new URL('https://example.test/?' + query),
    ),
  });
};

test('UX-EMPTY-WORDING: an empty list carries its own New link only when creation is offered', () => {
  const offered = render(
    { href: '/?surface=form', label: 'New work order' },
    'view=all-orders',
  );
  assert.match(
    offered,
    /<a class="secondary-action" data-empty-create href="\/\?surface=form">New work order<\/a>/u,
  );
  assert.doesNotMatch(offered, /Records appear here as soon as/u);
  // Not offered to this person: the text alone, no way forward invented.
  const withheld = render(null, 'view=all-orders');
  assert.match(withheld, /data-list-empty="view"/u);
  assert.doesNotMatch(withheld, /data-empty-create/u);
});

test('a saved view, filter or search links back to all orders in the same company', () => {
  for (const query of [
    '',
    'view=late',
    'view=all-orders&q=zzz',
    'view=all-orders&state=new',
  ]) {
    const narrowed = render(
      { href: '/?surface=form', label: 'New work order' },
      query,
    );
    assert.match(narrowed, /data-list-empty="narrowed"/u);
    assert.match(narrowed, /No records match this view\./u);
    assert.match(
      narrowed,
      /href="\/\?surface=orders&amp;company=chosen&amp;view=all-orders">Show all records<\/a>/u,
    );
    assert.doesNotMatch(
      narrowed,
      /data-empty-create|first one|has been saved/u,
    );
  }
});

test('only declared money fields format a currency suffix in generated field labels', () => {
  const entityId = 'example:entity.item';
  const cost = 'example:field.item_cost_per_cup';
  const price = 'example:field.item_price_cad';
  const perCup = 'example:field.item_charge_per_cup';
  const fee = 'example:field.item_fee_all';
  const html = renderSurfaceDataComponent({
    data: {
      status: 'READY',
      records: [
        {
          entityId,
          recordId: 'example',
          revision: 1,
          archived: false,
          values: { [cost]: '2', [price]: '12', [perCup]: '1', [fee]: '3' },
        },
      ],
    },
    surface: {
      archetype: 'list',
      dataSourceQueryId: 'example:query.items',
      fieldIds: [cost, price, perCup, fee],
      fields: [
        { fieldId: cost, kind: 'exactDecimalFieldType', required: false },
        { fieldId: price, kind: 'moneyFieldType', required: false },
        // Money fields whose last word is an Intl code the platform cannot
        // store (CUP, ALL) keep it as an ordinary word.
        { fieldId: perCup, kind: 'moneyFieldType', required: false },
        { fieldId: fee, kind: 'moneyFieldType', required: false },
      ],
      label: 'Items',
      lifecycle: 'active',
      slots: [],
      statusRoles: [],
      surfaceId: 'example:surface.items',
      surfaceRole: 'list',
    },
    feedback: null,
    operations: [],
  });
  assert.match(html, /<th scope="col">Cost per cup<\/th>/u);
  assert.match(html, /<th scope="col">Price \(CAD\)<\/th>/u);
  assert.match(html, /<th scope="col">Charge per cup<\/th>/u);
  assert.match(html, /<th scope="col">Fee all<\/th>/u);
});

test('APP-QUALITY-1: a shared query keeps its surfaced fields even when blank or equal to the title', () => {
  const entityId = 'example:entity.lantern';
  const fieldIds = Array.from(
    { length: 9 },
    (_, i) => `example:field.lantern_property_${i}`,
  );
  const displayValues = Object.fromEntries(
    fieldIds.map((id, i) => [
      id,
      i === 2 ? null : i < 2 ? 'Lantern A' : `Value ${i}`,
    ]),
  );
  const records = [
    {
      entityId,
      recordId: 'lantern-a',
      revision: 1,
      archived: false,
      values: displayValues,
      displayValues,
    },
  ];
  const html = renderSurfaceDataComponent({
    data: {
      status: 'READY',
      records,
      result: {
        kind: 'semanticQueryResult',
        outcome: 'exact',
        queryId: 'example:query.lanterns',
        schemaVersion: 'northstar.semantic-query-result/v1',
        records,
        listCoverage: {
          schemaVersion: 'northstar.shared-list-result/v1',
          totalCount: 1,
          returnedCount: 1,
          effectivePageSize: 25,
          requestedPageSize: 25,
          pageOffset: 0,
          projectedSearchValueCount: 0,
          search: '',
          includeArchived: false,
          matchMode: 'none',
          hasMore: false,
          nextCursor: null,
          truncatedByMaximum: false,
          sort: [],
          parentScope: null,
        },
      },
    },
    surface: {
      archetype: 'list',
      dataSourceQueryId: 'example:query.lanterns',
      fieldIds,
      label: 'Lanterns',
      lifecycle: 'active',
      slots: [],
      statusRoles: [],
      surfaceId: 'example:surface.lanterns',
      surfaceRole: 'list',
    },
    feedback: null,
    operations: [],
  } as never);
  for (const field of fieldIds)
    assert.ok(html.includes(`data-field-id="${field}"`), field);
  assert.equal(
    [...html.matchAll(/<th scope="col">Property \d+<\/th>/gu)].length,
    fieldIds.length,
  );
});
