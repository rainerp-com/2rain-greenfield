/** CODE-READ-1: a query in Customize: written, tried with the person's own
 * rows, opened again, copied and taken off, all by the form. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { renderDeclaredList } from '../../apps/web/src/component-registry.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import {
  declaredListCsv,
  readDeclaredListState,
} from '../../apps/web/src/list-declaration.js';
import {
  renderLauncherTiles,
  renderQueuePreview,
} from '../../apps/web/src/surface-launcher.js';
import {
  workedOutWords,
  companyCodeRefused,
  type CompanyAnswer,
  type LogicBlockDefinition,
} from '../../packages/canonical-model/src/index.js';
import {
  customizationTargets,
  logicBlockForm,
} from '../../packages/customization/src/index.js';
import {
  coldKilns,
  QUERIES,
  trades,
} from '../helpers/company-query-fixture.js';
import '../helpers/company-code-here.js';

const { compiled, ...QUERY } = coldKilns();
const FORM = {
  action: 'draft',
  kind: 'saveLogicBlock',
  ...logicBlockForm(QUERY),
};
const answer = (rows: number, title = 'Tall kiln'): CompanyAnswer => ({
  outcome: 'done',
  kind: 'rows',
  complete: true,
  columns: [
    {
      key: 'kiln',
      label: 'Kiln',
      value: { kind: 'record', typeId: 'northstar.app:entity.custom_kilns' },
    },
    { key: 'days', label: 'Days cold', value: { kind: 'count', unit: 'days' } },
  ],
  rows: Array.from({ length: rows }, (_, at) => ({
    rowId: String(at),
    values: { kiln: `record-${String(at)}`, days: String(40 - at) },
    titles: { kiln: title },
  })),
  about: {
    programId: 'cold-kilns',
    label: 'Cold kilns',
    digest: '',
    asAt: '2026-06-30T10:42:00.000Z',
    company: { companyId: 'a', day: '2026-06-30' },
    reader: 'person',
    restsOn: { queryIds: [], fieldIds: [], operationIds: [], companyIds: [] },
    onlyOwn: false,
  },
});

function screen(
  tried: CompanyAnswer = answer(2),
  idlePrograms: readonly string[] = [],
) {
  const drafts: unknown[] = [];
  const asked: LogicBlockDefinition[] = [];
  const targets = customizationTargets(trades(...QUERIES()).authored as never);
  const service = {
    targets: () => Promise.resolve({ ...targets, idlePrograms }),
    status: () =>
      Promise.resolve({
        rollbackAvailable: false,
        activeChain: [],
        activeFence: 2,
        upgrades: [],
        upgradeRefusal: null,
        activeReleaseId: 'r',
        activeReleaseRoot: 'a'.repeat(64),
        patches: [
          {
            patchId: '00000000-0000-4000-8000-000000000001',
            kind: 'saveLogicBlock',
            state: 'drafted',
            label: null,
            createdAt: '2026-06-30T10:00:00.000Z',
          },
        ],
      }),
    checkLogicBlock: () =>
      Promise.resolve({
        status: 'passed',
        examples: [],
        executable: compiled!.executable,
      }),
    recordedQuery: (patchId: string) =>
      Promise.resolve(patchId.endsWith('1') ? coldKilns() : null),
    draft: (member: unknown) => {
      drafts.push(member);
      return Promise.resolve({
        status: 'refused',
        code: 'TEST',
        message: 'Drafted in the test.',
      });
    },
  };
  const show = async (search: string, submission: object | null = null) =>
    (
      await renderCustomizeScreen(
        service as never,
        `/?customize${search}`,
        submission as never,
        '',
        undefined,
        (block) => {
          asked.push(block);
          return Promise.resolve({ company: 'Shop A', answer: tried });
        },
      )
    ).html;
  return { show, drafts, asked };
}

test('a query is tried with the first ten rows of the person who looks, and nothing is drafted', async () => {
  const s = screen(answer(12));
  const page = await s.show('', { ...FORM, intent: 'try' });
  assert.match(
    page,
    /The first 10 of 12 rows, as you may see them in Shop A, as at 10:42 UTC/u,
  );
  assert.equal(page.match(/<td>Tall kiln<\/td>/gu)?.length, 10);
  assert.match(page, /<td>40 days<\/td>/u);
  assert.match(page, /kept nowhere/u);
  assert.equal(s.asked[0]!.compiled!.executable, compiled!.executable);
  assert.deepEqual(s.drafts, []);
  // What was typed stands in the form again.
  assert.match(page, /name="looksUp"[^>]*>\{/u);
});

test('what is not shown is said in one sentence, and a name cannot break out of the page', async () => {
  const kept = await screen(companyCodeRefused('notShown')).show('', {
    ...FORM,
    intent: 'try',
  });
  assert.match(kept, /This rests on something that is not shown to you\./u);
  const planted = await screen(answer(1, '<script>alert(1)</script>')).show(
    '',
    { ...FORM, intent: 'try' },
  );
  assert.doesNotMatch(planted, /<script>alert/u);
  assert.match(planted, /&lt;script&gt;alert/u);
});

test('whoever reviews a recorded query sees their own first rows of it', async () => {
  const s = screen();
  assert.match(
    await s.show('&queryRows=00000000-0000-4000-8000-000000000001'),
    /2 rows, as you may see them/u,
  );
  assert.match(
    await s.show('&queryRows=00000000-0000-4000-8000-000000000002'),
    /holds no query/u,
  );
  assert.match(
    await s.show(''),
    /queryRows=00000000-0000-4000-8000-000000000001/u,
  );
});

test('a query is opened, copied under a new name, drafted, and taken off by clicking', async () => {
  const s = screen();
  const overview = await s.show('');
  assert.match(overview, /data-program="cold-kilns"/u);
  assert.doesNotMatch(overview, /data-program-idle/u);
  assert.match(
    await screen(answer(2), ['cold-kilns']).show(''),
    /data-program="cold-kilns">[^<]*<strong data-program-idle>Idle: This rests on a part of the design that is no longer there\./u,
  );
  assert.match(await s.show('&logicBlock=cold-kilns'), /value="cold-kilns"/u);
  const copy = await s.show('&logicBlock=cold-kilns&copy');
  assert.match(copy, /firing \(copy\)/u);
  assert.doesNotMatch(copy, /value="cold-kilns"/u);
  await s.show('', { ...FORM, intent: 'draft' });
  await s.show('', {
    action: 'draft',
    kind: 'removeCompanyRule',
    logicBlockId: 'cold-kilns',
  });
  assert.deepEqual(s.drafts, [
    { kind: 'saveLogicBlock', block: QUERY },
    { kind: 'removeCompanyRule', logicBlockId: 'cold-kilns' },
  ]);
});

test('rows a program gave from a part never read as the whole: page, tile, first rows, card and file say it', () => {
  const list = {
    pageSize: 25,
    columns: [{ columnId: 'name', field: 'name', label: 'Skiff', orderKey: 1 }],
    defaultSort: [],
    filters: [],
    views: [],
  } as never;
  const mark = {
    by: 'Skiffs over <their> estimate',
    asAt: '2026-06-30T10:42:00.000Z',
  };
  const page = (workedOut?: object) =>
    renderDeclaredList({
      base: new URLSearchParams(),
      coverage: {
        schemaVersion: 'v1',
        totalCount: 1,
        returnedCount: 1,
        effectivePageSize: 25,
        pageOffset: 0,
        ...(workedOut && { workedOut }),
      } as never,
      detailHref: () => null,
      exportLimit: null,
      list,
      now: new Date('2026-06-30T12:00:00Z'),
      present: () => 'Tern',
      progressWithheld: null,
      supplyWithheld: null,
      recordLabel: 'Skiff',
      records: [],
      rowActionHref: () => null,
      selectionCell: null,
      state: readDeclaredListState(list, new URL('https://example.test/')),
    });
  const OWN = /Only from the records that are your own\./u;
  const BY =
    /Worked out by “Skiffs over &lt;their&gt; estimate”, a program of your company, as at 2026-06-30 10:42 UTC\./u;
  assert.doesNotMatch(page(), /Worked out|your own/u);
  assert.match(page(mark), BY);
  assert.doesNotMatch(page(mark), OWN);
  const own = { ...mark, onlyOwn: true as const };
  assert.match(page(own), BY);
  assert.match(page(own), OWN);

  const note = workedOutWords(own);
  const tile = {
    tileId: 'dear',
    label: 'Dear skiffs',
    description: '',
    href: '/',
    count: 1,
    viewLabel: null,
    note,
  };
  const tiles = renderLauncherTiles(
    { label: 'Today', launcher: { tiles: [] } } as never,
    {
      tiles: [tile],
      metrics: [
        {
          metricId: 'over',
          label: 'Over in all',
          href: '/',
          value: '20',
          note,
        },
      ],
      scope: null,
    } as never,
  );
  assert.equal(tiles.match(new RegExp(OWN.source, 'gu'))?.length, 2, tiles);
  assert.match(
    renderQueuePreview({
      ...tile,
      preview: {
        list,
        viewId: null,
        rows: [],
        withoutLabels: new Set<string>(),
      },
    }),
    OWN,
  );
  const [heading, row] = declaredListCsv(
    list,
    [{ recordId: 'one', values: { name: 'Tern' } }] as never,
    (_record, _field, value) => String(value),
    null,
    new Set(),
    new Set(),
    { workedOut: own },
  )
    .trim()
    .split('\r\n');
  assert.match(heading!, OWN);
  assert.equal(row, 'Tern,');
});
