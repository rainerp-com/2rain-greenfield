import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import type { SurfaceList } from '@north-star/canonical-model';
import { renderDeclaredList } from '../../apps/web/src/component-registry.js';
import {
  CanonicalModelError,
  normalizeApplicationPackage,
  parseAuthoredApplicationPackageJson,
  CONTEXT_OPERAND_IDS,
  isViewerBoundView,
  VIEWER_OPERAND_IDS,
} from '../../packages/canonical-model/src/index.js';
import {
  parseSharedListArguments,
  requireSharedListEcho,
  SHARED_LIST_QUERY_VERSION,
  SharedListContractError,
  type SharedListCoverage,
} from '../../packages/runtime/src/list-behavior/index.js';
import {
  declaredListArguments,
  declaredViewFilters,
  declaredViewerFilters,
  readDeclaredListState,
} from '../../apps/web/src/list-declaration.js';

const field = 'northstar.app:field.party_default_salesperson_party_id';
const queryId = 'northstar.app:query.party_list';
const parse = (list: Record<string, unknown>) =>
  parseSharedListArguments(
    {
      includeArchived: false,
      list: {
        cursor: null,
        matchMode: 'substring',
        pageSize: 10,
        relationLabels: [],
        schemaVersion: SHARED_LIST_QUERY_VERSION,
        search: '',
        sort: [],
        ...list,
      },
    } as never,
    { declaredParameterIds: [], maximumResultCount: 100, queryId },
  )!;
const mine = [{ fieldId: field, operand: CONTEXT_OPERAND_IDS.currentRecord }];

test('X6 W5: a viewer filter names a reserved operand and never a person', () => {
  assert.deepEqual(parse({ viewerFilters: mine }).viewerFilters, mine);
  assert.equal(new Set(VIEWER_OPERAND_IDS).size, 2);
  for (const bad of [
    // A value from the caller.
    [{ ...mine[0], value: 'someone-else' }],
    // Not a reserved operand.
    [{ fieldId: field, operand: 'northstar.runtime:field.business_date' }],
    [{ fieldId: field }],
    [],
  ])
    assert.throws(
      () => parse({ viewerFilters: bad }),
      SharedListContractError,
      JSON.stringify(bad),
    );
  // A literal on the same field, or an operand spelled as a literal.
  assert.throws(
    () =>
      parse({
        viewerFilters: mine,
        fieldFilters: [{ fieldId: field, value: 'x' }],
      }),
    SharedListContractError,
  );
  assert.throws(
    () =>
      parse({
        fieldFilters: [
          { fieldId: field, value: CONTEXT_OPERAND_IDS.currentRecord },
        ],
      }),
    SharedListContractError,
  );
  assert.throws(
    () =>
      parse({
        viewCounts: [
          {
            viewId: 'northstar.app:view.mine',
            filters: [{ fieldId: field, value: 'x' }],
            viewerFilters: mine,
          },
        ],
      }),
    SharedListContractError,
  );
  // The union: a literal in the main filters and a tab count bound on the same
  // field (and the reverse) are refused, though each alone is well formed.
  assert.throws(
    () =>
      parse({
        fieldFilters: [{ fieldId: field, value: 'x' }],
        viewCounts: [
          {
            viewId: 'northstar.app:view.mine',
            filters: [],
            viewerFilters: mine,
          },
        ],
      }),
    SharedListContractError,
  );
  assert.throws(
    () =>
      parse({
        viewerFilters: mine,
        viewCounts: [
          {
            viewId: 'northstar.app:view.other',
            filters: [{ fieldId: field, value: 'x' }],
          },
        ],
      }),
    SharedListContractError,
  );
});

test('X6 W5: the window is bound to the viewer filter and the executor must echo it', () => {
  const plain = parse({});
  const bound = parse({ viewerFilters: mine });
  const coverage = (extra: Partial<SharedListCoverage>) =>
    ({
      effectivePageSize: 10,
      hasMore: false,
      includeArchived: false,
      matchMode: 'substring',
      nextCursor: null,
      pageOffset: 0,
      parentScope: null,
      projectedSearchValueCount: 0,
      requestedPageSize: 10,
      returnedCount: 0,
      schemaVersion: 'x',
      search: '',
      sort: [],
      totalCount: 0,
      truncatedByMaximum: false,
      ...extra,
    }) as unknown as SharedListCoverage;
  requireSharedListEcho(bound, coverage({ viewerFilters: mine as never }));
  requireSharedListEcho(plain, coverage({}));
  assert.throws(
    () => requireSharedListEcho(bound, coverage({})),
    SharedListContractError,
    'an executor that ignored the viewer filter was accepted',
  );
  assert.throws(
    () =>
      requireSharedListEcho(plain, coverage({ viewerFilters: mine as never })),
    SharedListContractError,
  );
});

test('X6 W5: a declared view sends the operand as a viewer filter, and a reader of literal filters refuses it', () => {
  const list = {
    columns: [],
    filters: [],
    pageSize: 25,
    views: [
      {
        viewId: 'northstar.app:view.mine',
        label: 'Mine',
        filters: [{ field, value: CONTEXT_OPERAND_IDS.currentRecord }],
      },
    ],
  } as never;
  const view = (list as { views: never[] }).views[0]!;
  assert.ok(isViewerBoundView(view));
  assert.deepEqual(declaredViewerFilters(view), mine);
  assert.throws(
    () => declaredViewFilters(list, { filterValues: {} } as never, view),
    /Open this saved view on the List/u,
  );
  assert.deepEqual(
    declaredViewFilters(list, { filterValues: {} } as never, view, true),
    [],
    'the operand reached the request as a literal value',
  );
  assert.equal(typeof declaredListArguments, 'function');
});

test('X6 W5: a saved view binds a viewer operand only on a text field, and a linked-record operand only with a declared link target', () => {
  const authored = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as {
    surfaces: {
      surfaceId: string;
      list?: { views: { filters: unknown[] }[] };
    }[];
    entities: { accountLinkTarget?: unknown }[];
  };
  const normalize = (
    fieldId: string,
    operand: string,
    withoutTarget = false,
  ) => {
    const copy = structuredClone(authored);
    copy.surfaces.find((surface) =>
      surface.surfaceId.endsWith(':surface.sales_order_list'),
    )!.list!.views[1]!.filters = [{ field: fieldId, value: operand }];
    if (withoutTarget)
      for (const entity of copy.entities) delete entity.accountLinkTarget;
    return () =>
      normalizeApplicationPackage(
        parseAuthoredApplicationPackageJson(
          Buffer.from(JSON.stringify(copy)),
        ) as never,
      );
  };
  const text = 'northstar.app:field.sales_order_salesperson_party_id';
  const choice = 'northstar.app:field.sales_order_state';
  assert.doesNotThrow(normalize(text, CONTEXT_OPERAND_IDS.currentRecord));
  assert.doesNotThrow(normalize(text, CONTEXT_OPERAND_IDS.currentUser));
  assert.throws(
    normalize(choice, CONTEXT_OPERAND_IDS.currentRecord),
    CanonicalModelError,
    'a viewer operand was bound to a field that holds no identifier',
  );
  assert.throws(
    normalize(text, CONTEXT_OPERAND_IDS.currentRecord, true),
    CanonicalModelError,
    'a linked-record operand was bound with no declared link target',
  );
  assert.doesNotThrow(
    normalize(text, CONTEXT_OPERAND_IDS.currentUser, true),
    'the signed-in principal needs no link target',
  );
});

test('X6 W5: a view bound to the viewer says it is filtered to them, and tells an unlinked person why it is empty', () => {
  const list = {
    columns: [],
    defaultSort: [],
    filters: [],
    views: [
      {
        viewId: 'mine',
        label: 'Mine',
        orderKey: 1,
        filters: [{ field, value: CONTEXT_OPERAND_IDS.currentRecord }],
      },
      { viewId: 'all', label: 'All', orderKey: 2, filters: [] },
    ],
  } as unknown as SurfaceList;
  const render = (view: string, viewer?: { linked: boolean }) =>
    renderDeclaredList({
      base: new URLSearchParams({ surface: 'jobs' }),
      coverage: {
        schemaVersion: 'v1',
        totalCount: 0,
        returnedCount: 0,
        effectivePageSize: 25,
        pageOffset: 0,
        ...(viewer ? { viewer } : {}),
      } as never,
      createLink: null,
      detailHref: () => null,
      exportLimit: null,
      list,
      now: new Date('2026-12-05T12:00:00Z'),
      present: () => '',
      progressWithheld: null,
      supplyWithheld: null,
      recordLabel: 'Job',
      records: [],
      rowActionHref: () => null,
      selectionCell: null,
      state: readDeclaredListState(
        list,
        new URL('https://example.test/?view=' + view),
      ),
    });
  const unlinked = render('mine', { linked: false });
  assert.match(
    unlinked,
    /Filtered to you\. Others with access can see these records\./u,
  );
  assert.match(unlinked, /You are not linked to a worker\./u);
  const linked = render('mine', { linked: true });
  assert.match(linked, /Filtered to you\./u);
  assert.doesNotMatch(linked, /not linked to a worker/u);
  assert.doesNotMatch(render('all'), /Filtered to you|not linked/u);
});

const window = 'northstar.app:query.custom_technician_diary';
const slot = 'northstar.app:slot.custom_repair_assignment_3';
const booked = { queryId: window, slots: [slot], date: '2030-11-03' };

test('X17 S2: a booked-on list names the diary query, slots and day, never a person', () => {
  assert.deepEqual(parse({ membership: booked }).membership, booked);
  for (const bad of [
    { ...booked, recordId: '00000000-0000-4000-8000-000000000001' },
    { ...booked, slots: [] },
    { ...booked, slots: [slot, slot] },
    { ...booked, date: '2030-02-30' },
    { queryId: window },
  ])
    assert.throws(
      () => parse({ membership: bad }),
      SharedListContractError,
      JSON.stringify(bad),
    );
  // One page of the viewer's own jobs: no tab counts, sum or export.
  assert.throws(
    () =>
      parse({
        membership: booked,
        viewCounts: [{ viewId: 'northstar.app:view.all', filters: [] }],
      }),
    SharedListContractError,
  );
  assert.ok(isViewerBoundView({ filters: [], membership: {} }));
});

test('X17 S2: a booked-on continuation carries the link binding and a bare offset is refused', async () => {
  const { encodeSharedListCursor } =
    await import('../../packages/runtime/src/list-behavior/index.js');
  const query = parse({ membership: booked });
  const viewer = 'a'.repeat(64);
  const bound = encodeSharedListCursor(queryId, query, 10, viewer);
  const continued = parse({ membership: booked, cursor: bound });
  assert.equal(continued.pageOffset, 10);
  assert.equal(continued.cursorViewer, viewer);
  // Minted without a link binding (as an older list cursor is): refused.
  const bare = encodeSharedListCursor(queryId, query, 10);
  assert.throws(
    () => parse({ membership: booked, cursor: bare }),
    SharedListContractError,
  );
  // Another day is another set: the window does not decode.
  assert.throws(
    () =>
      parse({ membership: { ...booked, date: '2030-11-04' }, cursor: bound }),
    SharedListContractError,
  );
  // The executor must echo the membership it applied.
  assert.throws(
    () =>
      requireSharedListEcho(query, {
        effectivePageSize: 10,
      } as unknown as SharedListCoverage),
    SharedListContractError,
  );
});
