/**
 * YEAR-SLIPS-1: papers for the rows of a report, on types made up for the test
 * and without a word of money: "Warden" has "Rounds", each on a day and some
 * hours long. The layout, the report and the list of the papers are made the
 * way a person makes them in Customize.
 */
import assert from 'node:assert/strict';

import {
  recordColumnId,
  recordSourceId,
} from '../../packages/canonical-model/src/record-sources.js';
import {
  ROW_PAPERS,
  ROW_PAPERS_SOURCE,
} from '../../packages/canonical-model/src/row-paper-source.js';
import { reportQueryId } from '../../packages/canonical-model/src/declared-report.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { customizationTargets } from '../../packages/customization/src/index.js';
import { layoutCommand } from '../../packages/customization/src/layout-revision.js';
import { draftDocumentTemplate } from '../../packages/customization/src/document-template-draft.js';
import { PostgresRowPapers } from '../../packages/postgres-provider/src/row-papers.js';
import type {
  RowPapersAsk,
  RowPapersGateway,
} from '../../packages/runtime/src/row-papers.js';
import { authoredWith, historyRelease, NS } from './change-history-fixture.js';
import type { withHistoryWorld } from './change-history-world.js';
import { paperTargets } from './linked-paper-design.js';
import { sourceReportPatch } from './source-report-designs.js';
import { readyList } from './source-lists.js';

type Json = Record<string, unknown>;
export type World = Parameters<Parameters<typeof withHistoryWorld>[0]>[0];
export const WARDEN = `${NS}:entity.custom_warden`;
export const ROUNDS = `${NS}:surface.custom_round_list`;
export const PAPERS_LIST = `${NS}:surface.custom_papers_made_by_reports_list`;
export const wardenTypes: Json[] = [
  {
    kind: 'addRecordType',
    label: 'Warden',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Hut', type: 'text' },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Round',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Day', type: 'date' },
      { label: 'Hours', type: 'quantity', unit: 'h', scale: 2 },
      { label: 'Steps', type: 'quantity', unit: 'k steps', scale: 2 },
      { label: 'Month', type: 'text' },
    ],
  },
  {
    kind: 'addLink',
    entity: `${NS}:entity.custom_round`,
    target: WARDEN,
    label: 'Warden',
    required: false,
  },
];

/** The changes, each drafted on what the ones before it made. */
export function wardenDesign(
  filled: Readonly<Record<string, string>> = { papersLeast: '2' },
  /** More on the layout, and more types and fields under it. */
  { edit = {}, types = wardenTypes }: { edit?: Json; types?: Json[] } = {},
) {
  const layout = draftDocumentTemplate(paperTargets(authoredWith(types)), {
    kind: 'addDocumentTemplateRevision',
    entity: WARDEN,
    templateEdit: {
      label: 'Hours of a warden',
      documentKind: 'reportRow',
      heading: 'Hours walked',
      companyFields: [`${NS}:field.legal_entity_name`],
      fields: [
        `${NS}:field.custom_warden_name`,
        `${NS}:field.custom_warden_hut`,
      ],
      rowLabel: 'By month',
      ...edit,
    },
  }) as unknown as Json;
  const withLayout = [...types, layout];
  const report = sourceReportPatch(
    authoredWith(withLayout),
    ROUNDS,
    { reads: recordSourceId(ROUNDS) },
    {
      label: 'Hours by warden',
      'by0.column': recordColumnId(`${NS}:entity.custom_round`, [
        `${NS}:relation.custom_round_warden`,
      ]),
      'by1.column': `${NS}:field.custom_round_month`,
      'figure0.column': `${NS}:field.custom_round_hours`,
      'figure0.label': 'Hours',
      'figure1.column': `${NS}:field.custom_round_steps`,
      'figure1.label': 'Steps',
      day: `${NS}:field.custom_round_day`,
      papersLayout: String(layout.templateId),
      ...filled,
    },
  );
  const withReport = [...withLayout, report];
  const list = readyList(ROW_PAPERS_SOURCE)(authoredWith(withReport));
  const withList = [...withReport, list];
  // And beside each warden, on the page of the warden.
  const page = customizationTargets(
    normalizeApplicationPackage(
      structuredClone(authoredWith(withList)) as never,
    ) as never,
  ).layouts!.find(
    ({ body }) =>
      body.surfaceId === `${NS}:surface.custom_warden_detail` &&
      body.mode === 'detail',
  );
  assert.ok(page, 'the page of a warden cannot be arranged');
  const part = layoutCommand(page, {
    action: 'addPart',
    part: {
      label: 'Papers of this warden',
      entries: [
        {
          source: ROW_PAPERS_SOURCE,
          show: 'table',
          columns: [
            ROW_PAPERS.version,
            ROW_PAPERS.figure,
            ROW_PAPERS.quantity,
            ROW_PAPERS.open,
          ].map((columnId) => ({ columnId })),
        },
      ],
    },
  } as never) as unknown as Json;
  return { layout, report, all: [...withList, part] };
}
export const wardenRelease = (
  design: ReturnType<typeof wardenDesign> = wardenDesign(),
) => historyRelease(design.all);
export const YEAR = { from: '2026-01-01', through: '2026-12-31' };

export function madeBy(w: World): RowPapersGateway {
  const papers = w.f.app.runtime.documents?.rowPapers;
  assert.ok(papers, 'the application makes no papers');
  return papers;
}
export function papersOf(
  w: World,
  report: Json,
  parameters: RowPapersAsk['parameters'] = YEAR,
  company: string = w.f.scope,
  papers: RowPapersGateway = madeBy(w),
) {
  const ask: RowPapersAsk = {
    queryId: reportQueryId(String(report.reportId)),
    company,
    parameters,
  };
  type Actor = Parameters<typeof w.as>[0];
  const as =
    <T>(run: (view: Parameters<RowPapersGateway['look']>[0]) => Promise<T>) =>
    (actor: Actor = 'manager') =>
      w.as(actor, run);
  return {
    ask,
    papers,
    look: as((view) => papers.look(view, ask)),
    standing: as((view) => papers.standing(view, ask)),
    make: (
      seen: { readonly digest: string; readonly last: string | null },
      actor: Actor = 'manager',
    ) => w.as(actor, (view) => papers.make(view, ask, seen)),
  };
}

/** The words a PDF of ours prints: it is written uncompressed. */
export function pdfWords(bytes: Buffer): string {
  return [
    ...bytes.toString('latin1').matchAll(/\[((?:<[0-9a-f]*>|[-\d. ])*)\] TJ/gu),
  ]
    .map(([, parts]) =>
      [...parts!.matchAll(/<([0-9a-f]*)>/gu)]
        .map(([, hex]) => Buffer.from(hex!, 'hex').toString('latin1'))
        .join(''),
    )
    .join('\n');
}

/** The maker of papers with something of the test's own in between. */
export function papersWith(
  papers: RowPapersGateway,
  {
    invoke,
    beforeKeeping,
  }: {
    /** Around every list that is read for the printed words. */
    readonly invoke?: (
      queryId: string,
      read: () => Promise<{ readonly records: readonly unknown[] }>,
    ) => Promise<unknown>;
    /** After everything was read, before anything is written. */
    readonly beforeKeeping?: () => Promise<void>;
  },
): RowPapersGateway {
  const own = papers as unknown as {
    readonly pool: ConstructorParameters<typeof PostgresRowPapers>[0];
    readonly queries: ConstructorParameters<typeof PostgresRowPapers>[1];
    readonly release: ConstructorParameters<typeof PostgresRowPapers>[2];
    readonly brand: ConstructorParameters<typeof PostgresRowPapers>[3];
    readonly actors: ConstructorParameters<typeof PostgresRowPapers>[4];
  };
  const queries = new Proxy(own.queries, {
    get(target, name) {
      const value: unknown = Reflect.get(target, name, target);
      if (typeof value !== 'function') return value;
      const bound = value.bind(target) as (...a: unknown[]) => unknown;
      return name === 'invoke' && invoke
        ? (...asked: unknown[]) =>
            invoke(
              String((asked[1] as { queryId?: unknown }).queryId),
              () => bound(...asked) as ReturnType<typeof own.queries.invoke>,
            )
        : bound;
    },
  });
  const actors = {
    issue: async (
      ...asked: Parameters<typeof own.actors.issue>
    ): ReturnType<typeof own.actors.issue> => {
      await beforeKeeping?.();
      return own.actors.issue(...asked);
    },
  } as unknown as typeof own.actors;
  return new PostgresRowPapers(
    own.pool,
    queries,
    own.release,
    own.brand,
    actors,
  );
}
