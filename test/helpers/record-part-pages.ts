/**
 * RECORD-PARTS-1: what a record page says in a part an engine fills, read by
 * the ID of its source, whatever the part is called and wherever it stands.
 */
import { renderKnownPart } from '../../apps/web/src/component-registry.js';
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
