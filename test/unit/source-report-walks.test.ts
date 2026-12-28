/**
 * BOOKS-REPORT-1: what a change costs. Forty reports over a source ask the
 * engines for their sources as often as one does: once for the design. And a
 * list's columns are worked out only when that list is chosen.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  engineSourceIndex,
  registerEngineSourceProvider,
  type EngineSourceDeclaration,
} from '../../packages/canonical-model/src/engine-sources.js';
import { reportBindingProblem } from '../../packages/canonical-model/src/declared-report.js';
import {
  resolveSourceReport,
  openedSourceReport,
} from '../../packages/canonical-model/src/source-report-body.js';
import { SourceReportChoicesSchema } from '../../packages/canonical-model/src/source-report.js';

const walked = { all: 0, names: 0, one: 0 };
const WEATHER = 'invented.weather:source.readings';
const readings: EngineSourceDeclaration = {
  sourceId: WEATHER,
  label: 'Readings',
  row: 'one reading',
  columns: [
    {
      columnId: 'invented.weather:column.station',
      label: 'Station',
      value: { kind: 'text' },
    },
    {
      columnId: 'invented.weather:column.rain',
      label: 'Rain',
      value: { kind: 'quantity', unit: 'mm' },
      adds: true,
    },
    {
      columnId: 'invented.weather:column.never_used',
      label: 'Never used',
      value: { kind: 'text' },
    },
  ],
  parts: [
    {
      partId: 'invented.weather:part.all',
      label: 'All',
      rests: { queryIds: ['invented.weather:query.all'], fieldIds: [] },
    },
  ],
  companies: 'one',
  speaksOf: 'now',
  order: [],
  limits: { rows: 10 },
};
registerEngineSourceProvider({
  provider: 'invented.weather',
  sources() {
    walked.all += 1;
    return [readings];
  },
});
registerEngineSourceProvider({
  provider: 'invented.lists',
  names() {
    walked.names += 1;
    return [];
  },
  named(_design, sourceId) {
    if (!sourceId.startsWith('invented.lists:')) return null;
    walked.one += 1;
    return { ...readings, sourceId };
  },
});

const choices = SourceReportChoicesSchema.parse({
  sourceId: WEATHER,
  rows: {
    kind: 'by',
    columns: [{ columnId: 'invented.weather:column.station' }],
  },
  figures: [
    { columnId: 'invented.weather:column.rain', label: 'Rain', show: 'net' },
  ],
  total: 'Total',
  csv: false,
});
const list = 'invented.app:surface.station_list';
const design = {
  entities: [{ entityId: 'invented.app:entity.station' }],
  fields: [],
  queries: [
    {
      queryId: 'invented.app:query.station_list',
      queryType: 'list',
      tier: 'q0',
      sourceEntity: { targetId: 'invented.app:entity.station' },
      permission: { targetId: 'invented.app:permission.station_read' },
    },
  ],
  surfaces: [
    {
      surfaceId: list,
      archetype: 'list',
      dataSource: { targetId: 'invented.app:query.station_list' },
    },
  ],
};
const host = {
  kind: 'generatedCollection',
  grain: 'record',
  listSurfaceId: list,
  queryId: 'invented.app:query.station_list',
  entityId: 'invented.app:entity.station',
  readPermissionId: 'invented.app:permission.station_read',
  scope: 'tenant',
} as unknown as Parameters<typeof resolveSourceReport>[1];

void test('forty reports walk the design as often as one', () => {
  const walks = (reports: number) => {
    Object.assign(walked, { all: 0, names: 0, one: 0 });
    const sources = engineSourceIndex(design);
    for (let n = 0; n < reports; n += 1) {
      const body = resolveSourceReport(sources, host, choices);
      assert.ok(typeof body !== 'string', JSON.stringify(body));
      assert.equal(reportBindingProblem(design, body, sources), null);
      assert.ok(openedSourceReport(sources, choices));
    }
    return { ...walked };
  };
  assert.deepEqual(walks(1), { all: 1, names: 0, one: 0 });
  assert.deepEqual(walks(40), walks(1));
});

void test('a list is worked out when it is chosen, and once', () => {
  Object.assign(walked, { all: 0, names: 0, one: 0 });
  const sources = engineSourceIndex(design);
  assert.equal(walked.one, 0);
  sources.of('invented.lists:source.a');
  sources.of('invented.lists:source.a');
  sources.of('invented.lists:source.b');
  assert.deepEqual(walked, { all: 1, names: 0, one: 2 });
});

void test('a run is given the columns a report uses, not all of a source', () => {
  const { source } = openedSourceReport(engineSourceIndex(design), choices)!;
  assert.deepEqual(
    source.columns.map((c) => c.label),
    ['Station', 'Rain'],
  );
});
