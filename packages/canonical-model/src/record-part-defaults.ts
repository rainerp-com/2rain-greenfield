import type { ArrangedParts, RecordPartEntry } from './record-parts.js';

/**
 * RECORD-PARTS-1: what a record page shows of the engines while its company
 * has arranged nothing. Data alone: the ID of a source, the title, how it is
 * shown and its columns, in the order of the page. A source that is not named
 * here stands on no page until a company adds it.
 *
 * The first time a company changes a part of a page these are written into its
 * layout as ordinary parts, and this list no longer speaks for them.
 */
export interface DefaultPart {
  readonly title: string;
  /** Where on the page, among what stands there that is no part yet. */
  readonly stands: 'early' | 'middle' | 'end';
  readonly entries: readonly RecordPartEntry[];
}
const part = (
  stands: DefaultPart['stands'],
  title: string,
  source: string,
  show: RecordPartEntry['show'],
  columns: readonly string[],
): DefaultPart => ({
  title,
  stands,
  entries: [
    {
      source: `northstar.${source.replace('/', ':source.')}`,
      show,
      columns: columns.map((column) => ({
        columnId: `northstar.${source.split('/')[0]!}:column.${column}`,
      })),
    },
  ],
});

export const DEFAULT_RECORD_PARTS: readonly DefaultPart[] = [
  part('early', 'Due', 'due/due', 'table', [
    'due',
    'record',
    'about',
    'status',
    'next',
    'last_done',
    'in_progress',
  ]),
  part('middle', 'Ordered for this record', 'supply/ordered_for', 'table', [
    'line',
    'order',
    'ordered',
    'expected',
    'received',
    'open',
  ]),
  part('middle', 'Held for this record', 'supply/held_in_part', 'sentence', [
    'said',
  ]),
  part(
    'middle',
    'Lines that have no item yet',
    'supply/without_item',
    'sentence',
    ['said'],
  ),
  part('middle', 'Where it is', 'custody/where_it_is', 'sentence', ['place']),
  part('middle', 'Who has it now', 'custody/who_has', 'sentence', [
    'holder',
    'said',
  ]),
  part('middle', 'What this record has now', 'custody/still_has', 'sentence', [
    'held',
    'said',
  ]),
  part('end', 'Changes', 'history/changes', 'table', [
    'when',
    'who',
    'what',
    'from',
    'to',
  ]),
];

const sourceIn = ({ entries }: DefaultPart) => entries[0]!.source;

/** The defaults that still speak for a page: neither placed nor taken off. */
export function defaultPartsFor(
  { parts = [], partsOff = [] }: ArrangedParts,
  offered?: ReadonlySet<string>,
): readonly DefaultPart[] {
  const settled = new Set([
    ...partsOff,
    ...parts.flatMap(({ entries }) => entries.map(({ source }) => source)),
  ]);
  return DEFAULT_RECORD_PARTS.flatMap((one) => {
    const entries = one.entries.filter(
      ({ source }) =>
        !settled.has(source) && (offered === undefined || offered.has(source)),
    );
    return entries.length ? [{ ...one, entries }] : [];
  });
}
/** What a default part is called by, before it has a place of its own. */
export const defaultPartId = (one: DefaultPart) => `default/${sourceIn(one)}`;
