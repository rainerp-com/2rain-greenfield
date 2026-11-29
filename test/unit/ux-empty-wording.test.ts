import assert from 'node:assert/strict';
import test from 'node:test';

import { renderDeclaredList } from '../../apps/web/src/component-registry.js';

const render = (
  createLink: { href: string; label: string } | null,
  narrowed: boolean,
) =>
  renderDeclaredList({
    base: new URLSearchParams(),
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
    list: { columns: [], filters: [], sorts: [], views: [] } as never,
    now: new Date('2026-11-22T12:00:00Z'),
    present: () => '',
    progressWithheld: null,
    supplyWithheld: null,
    recordLabel: 'Work order',
    records: [],
    rowActionHref: () => null,
    selectionCell: null,
    state: {
      filterValues: {},
      includeArchived: false,
      page: 1,
      search: narrowed ? 'zzz' : '',
      sort: [],
      sortIsExplicit: false,
      viewId: null,
    },
  });

test('UX-EMPTY-WORDING: an empty list carries its own New link only when creation is offered', () => {
  const offered = render(
    { href: '/?surface=form', label: 'Work order' },
    false,
  );
  assert.match(
    offered,
    /<a class="primary-action" data-empty-create href="\/\?surface=form">New work order<\/a>/u,
  );
  assert.doesNotMatch(offered, /Records appear here as soon as/u);
  // Not offered to this person: the text alone, no way forward invented.
  const withheld = render(null, false);
  assert.match(withheld, /data-list-empty="view"/u);
  assert.doesNotMatch(withheld, /data-empty-create/u);
  // A narrowed view keeps "Clear them", never a New link.
  const narrowed = render(
    { href: '/?surface=form', label: 'Work order' },
    true,
  );
  assert.match(narrowed, /data-list-empty="narrowed"/u);
  assert.match(narrowed, /Clear them<\/a>/u);
  assert.doesNotMatch(narrowed, /data-empty-create/u);
});
