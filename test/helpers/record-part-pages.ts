/**
 * RECORD-PARTS-1: what a record page says in a part an engine fills, read by
 * the ID of its source, whatever the part is called and wherever it stands.
 */
import { renderKnownPart } from '../../apps/web/src/component-registry.js';
import '../../apps/web/src/engine-answers/index.js';
import { linkedStepsAnswer } from '../../apps/web/src/engine-answers/presses.js';
import { recordTypeLabel } from '../../apps/web/src/surface-composition.js';
import {
  pageForEngines,
  type SurfaceRuntimeGateways,
} from '../../apps/web/src/surface-runtime.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  answersOfRecord,
  type EngineRecordAt,
} from '../../packages/postgres-provider/src/engine-source-reads.js';
import {
  DEFAULT_RECORD_PARTS,
  type RecordPartAnswer,
} from '../../packages/canonical-model/src/index.js';

const words = (html: string) =>
  html
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
    .replaceAll(/\s+/gu, ' ')
    .trim();

/** The markup of one source on a page; null when it is not there. */
export function knownHtml(html: string, source: string): string | null {
  const at = html.indexOf(`data-known="${source}"`);
  if (at < 0) return null;
  const ends = ['data-known="', '</section>']
    .map((end) => html.indexOf(end, at + 12))
    .filter((end) => end > 0);
  return html.slice(html.indexOf('>', at) + 1, Math.min(...ends));
}
/** What these sources say, one after the other; null when none is there. */
export function knownText(html: string, ...sources: string[]): string | null {
  const said = sources.flatMap((source) => knownHtml(html, source) ?? []);
  return said.length ? words(said.join(' ').replace(/<div $/u, '')) : null;
}
/** The rows of a source, each as the words of its cells. */
export const knownRows = (html: string, source: string): string[][] =>
  [
    ...(knownHtml(html, source) ?? '').matchAll(
      /<tr role="row" data-known-row="[^"]*">([\s\S]*?)<\/tr>/gu,
    ),
  ].map(([, row]) =>
    [...row!.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gu)].map(([, cell]) =>
      words(cell!),
    ),
  );

/** These answers, drawn as the default arrangement draws them. */
export const drawnByDefault = (answers: readonly RecordPartAnswer[]): string =>
  DEFAULT_RECORD_PARTS.map(({ title, entries }) =>
    renderKnownPart(
      {
        data: { status: 'READY', records: [], known: answers },
        surfaces: [],
        view: {},
      } as unknown as Parameters<typeof renderKnownPart>[0],
      title,
      entries,
      title,
    ),
  ).join('');

/** What is ordered for a record and not billed, with its order lines. */
export const orderedText = (html: string): string | null =>
  knownText(
    html,
    'northstar.costing:source.ordered',
    'northstar.costing:source.ordered_lines',
  );

/** What one source answers when the process composed only these reads, drawn
 * as the default arrangement draws it. */
export const drawnFrom = async (
  source: string,
  engines: Readonly<Record<string, unknown>>,
  more: Partial<EngineRecordAt> = {},
): Promise<string> =>
  drawnByDefault(
    await answersOfRecord(
      {
        view: {},
        record: { entityId: 'app:entity.any', recordId: 'any', values: {} },
        company: 'company',
        companies: ['company'],
        working: 'company',
        query: new URLSearchParams(),
        beside: {},
        names: {
          own: 'Record',
          type: () => undefined,
          link: () => undefined,
          title: () => 'Record',
        },
        ...more,
        engines,
      } as unknown as EngineRecordAt,
      new Set([source]),
    ),
  );

/** What these sources tell a person of one record in a part its company placed,
 * by the reads this process composed: null where a source says nothing. */
export async function placedWords(
  at: Pick<EngineRecordAt, 'view' | 'engines'> & {
    readonly company: string;
    readonly record: {
      readonly entityId: string;
      readonly recordId: string;
      readonly revision?: number;
    };
  },
  ...sources: readonly string[]
): Promise<Record<string, string | null>> {
  const { view, engines, company } = at;
  const known = await answersOfRecord(
    {
      view,
      engines,
      company,
      companies: [company],
      working: company,
      record: { revision: 1, values: {}, ...at.record },
      query: new URLSearchParams(),
      placed: new Set(sources),
      beside: {},
      names: {
        own: 'Record',
        type: () => undefined,
        link: () => undefined,
        title: () => 'Record',
      },
      page: pageForEngines(view, engines as SurfaceRuntimeGateways),
    } as unknown as EngineRecordAt,
    new Set(sources),
  );
  return Object.fromEntries(
    sources.map((source) => {
      const answer = known.find((one) => one.source === source);
      const html = renderKnownPart(
        {
          data: { status: 'READY', records: [], known },
          surfaces: [],
          view: {},
        } as unknown as Parameters<typeof renderKnownPart>[0],
        'Part',
        [
          {
            source,
            show: 'table',
            columns:
              answer?.columns.map(({ columnId }) => ({ columnId })) ?? [],
          },
        ],
        'part',
        true,
      );
      return [source, html ? knownText(html, source) : null];
    }),
  );
}

/** What presses of other records did on this one, as its page says it. */
export async function linkedStepsHtml(
  view: RequestRuntimeView,
  entityId: string,
  recordId: string,
  company: string,
  gateways: Pick<SurfaceRuntimeGateways, 'queryGateway' | 'operationGateway'>,
): Promise<string> {
  const answer = await linkedStepsAnswer({
    view,
    record: { entityId, recordId },
    company,
    operationGateway: gateways.operationGateway,
    page: pageForEngines(view, gateways as SurfaceRuntimeGateways),
    names: {
      own: 'Record',
      type: (id) => recordTypeLabel(view, id),
      link: () => undefined,
      title: () => 'Record',
    },
  });
  return answer ? drawnByDefault([answer]) : '';
}
