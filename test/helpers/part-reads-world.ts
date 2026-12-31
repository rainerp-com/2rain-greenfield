/**
 * PARTS-2, reads: a made-up part over made-up record types, as a test says that it
 * stands. The rows come out of the database as the program reads them.
 */
import pg from 'pg';

import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import type { PartThings } from '../../packages/runtime/src/part-reads.js';

interface Pinned {
  readonly queries: readonly {
    readonly queryId: string;
    readonly sourceEntityId: string;
  }[];
  readonly surfaces: readonly {
    readonly surfaceId: string;
    readonly dataSourceQueryId: string;
    readonly list?: { readonly source?: { readonly sourceId: string } };
  }[];
}
/** All that a release has of one record type: its reads, and the pages over
 * them or over one of `also`. */
export function allOf(
  view: RequestRuntimeView,
  entityId: string,
  also: readonly string[] = [],
): Pick<PartThings, 'reads' | 'pages'> {
  const { queries } = view.projections.query.payload as unknown as Pinned;
  const { surfaces } = view.projections.surface.payload as unknown as Pinned;
  const reads = queries
    .filter((one) => one.sourceEntityId === entityId)
    .map(({ queryId }) => queryId);
  return {
    reads: [...reads, ...also],
    pages: surfaces
      .filter(({ dataSourceQueryId, list }) =>
        list?.source
          ? also.includes(list.source.sourceId)
          : reads.includes(dataSourceQueryId),
      )
      .map(({ surfaceId }) => surfaceId),
  };
}

/** What this process sends while something listens. In place before the
 * application is, which keeps the way to ask it finds. */
let heard: string[] | null = null;
const prototype = pg.Client.prototype as unknown as {
  query: (...of: unknown[]) => unknown;
};
const asked = prototype.query;
prototype.query = function (this: unknown, ...of: unknown[]) {
  const [given] = of;
  const text =
    typeof given === 'string'
      ? given
      : (given as { readonly text?: string } | undefined)?.text;
  heard?.push(text ?? '');
  return asked.apply(this, of);
};
/** Every statement sent while `work` runs; never none, or nobody listened. */
export async function statementsOf(
  work: () => Promise<unknown>,
): Promise<readonly string[]> {
  const sent: string[] = [];
  heard = sent;
  try {
    await work();
  } finally {
    heard = null;
  }
  if (!sent.length) throw new Error('No statement was heard');
  return sent;
}
