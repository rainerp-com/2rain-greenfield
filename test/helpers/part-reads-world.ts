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

/** Every statement this process sends while `work` runs. */
export async function statementsOf<T>(
  work: () => Promise<T>,
): Promise<{ readonly answer: T; readonly sent: readonly string[] }> {
  const sent: string[] = [];
  const { query } = pg.Client.prototype;
  pg.Client.prototype.query = function (this: pg.Client, ...args: unknown[]) {
    const [first] = args as [string | { text?: string }];
    sent.push(typeof first === 'string' ? first : (first?.text ?? ''));
    return (query as (...all: unknown[]) => unknown).apply(this, args);
  } as never;
  try {
    return { answer: await work(), sent };
  } finally {
    pg.Client.prototype.query = query;
  }
}
