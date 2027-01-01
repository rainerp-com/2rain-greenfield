/**
 * BATCH-284: what a run read is told by its words long after. What stands under
 * a source or a query changes: a company saves its query again without the
 * customers, or takes a day to be done by off a stage. So whoever is told of an
 * older run must be allowed all that the read rested on in the design the run is
 * pinned to, and not only what it rests on today. Where that is not known any
 * more (a list or a field that is gone, a release without its design), nobody is
 * told a word: a role may have been kept from exactly that.
 */
import type { Pool } from 'pg';

import {
  engineCatalogue,
  listsTold,
  type EngineRests,
} from '../../canonical-model/src/engine-sources.js';
import { designInUse } from '../../canonical-model/src/parts-away.js';
import { fieldsThere } from '../../canonical-model/src/role-reads.js';
import type { RestsAsker } from '../../runtime/src/engine-rests.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { registeredSemanticQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';
import { withTrustedRequestTransaction } from './request-context.js';
import {
  catalogueReads,
  mayReadRestsWhole,
  restsOfRead,
} from './workflow-engine-reads.js';

/** What the reads of a design's workflows rest on there. `asItself`: a list, a
 * record or a sum named by itself. It stands for the same type for good and is
 * asked about as it is today, by whoever asks this; here only its own fields can
 * have gone, or be kept back. */
type RestsThen = ReadonlyMap<
  string,
  { readonly rests: readonly EngineRests[]; readonly asItself?: true }
>;

interface Design {
  readonly workflows?: readonly {
    readonly grants?: {
      readonly queries?: readonly string[];
      readonly reads?: readonly string[];
    };
  }[];
  readonly queries?: readonly {
    readonly queryId: string;
    readonly sourceEntity?: { readonly targetId: string };
  }[];
  readonly fields?: readonly { readonly fieldId: string }[];
}

function restsThen(design: Design): RestsThen {
  const named = (key: 'queries' | 'reads') =>
    new Set(design.workflows?.flatMap(({ grants }) => grants?.[key] ?? []));
  const engines = [...named('reads')];
  const catalogue = engines.length
    ? catalogueReads(engineCatalogue(design))
    : null;
  const plain = new Set((design.fields ?? []).map(({ fieldId }) => fieldId));
  return new Map([
    ...engines.flatMap((id) => {
      const rests = restsOfRead(catalogue!, id);
      return rests ? [[id, { rests }] as const] : [];
    }),
    ...[...named('queries')].flatMap((id) => {
      const query = design.queries?.find(({ queryId }) => queryId === id);
      const type = query?.sourceEntity?.targetId;
      if (type === undefined) return [];
      // Its columns, what it adds up or is narrowed by, and what is worked out
      // for the type.
      const text = JSON.stringify(query);
      const fieldIds = [...fieldsThere(design, type)].filter(
        (fieldId) => !plain.has(fieldId) || text.includes(`"${fieldId}"`),
      );
      return [
        [id, { rests: [{ queryIds: [], fieldIds }], asItself: true }] as const,
      ];
    }),
  ]);
}

/** A release never changes, so what is asked of its design is worked out once
 * for each process. Only that is kept, never a design. */
function keeping<T>(most: number) {
  const kept = new Map<string, Promise<T>>();
  return (key: string, make: () => Promise<T>): Promise<T> => {
    const asked =
      kept.get(key) ??
      make().catch((error: unknown) => {
        kept.delete(key);
        throw error;
      });
    // Asked again last: the first one goes when there are too many.
    kept.delete(key);
    kept.set(key, asked);
    if (kept.size > most) kept.delete(kept.keys().next().value!);
    return asked;
  };
}

export function workflowReadsThen(
  pool: Pool,
  asker: (view: RequestRuntimeView) => Promise<RestsAsker>,
) {
  // As many releases as one look at the runs can name.
  const rests = keeping<RestsThen | null>(500);
  const there = keeping<ReadonlySet<string> | null>(8);
  const designOf = async <T>(
    view: RequestRuntimeView,
    releaseId: string,
    make: (design: Design) => T,
  ): Promise<T | null> => {
    const context = trustedContextForRequestRuntimeView(view);
    const { rows } = await withTrustedRequestTransaction(
      pool,
      context,
      (client) =>
        client.query<{ design: Buffer }>(
          `SELECT revision.desired_state AS design
             FROM platform.tenant_releases AS release
             JOIN platform.app_package_revisions AS revision
               ON (revision.tenant_id, revision.revision_id) =
                  (release.tenant_id, release.app_package_revision_id)
            WHERE (release.tenant_id, release.environment_id, release.release_id) = ($1, $2, $3)`,
          [context.tenantId, context.environmentId, releaseId],
        ),
      'read committed',
    );
    return rows[0]
      ? // PARTS-1: a box that was put away is gone, and nobody is told of it.
        make(designInUse(JSON.parse(rows[0].design.toString('utf8'))) as Design)
      : null;
  };

  /** Whether they may be told all that this read rested on in that release.
   * What a query named by itself tells today was asked already. */
  return async (
    view: RequestRuntimeView,
    id: string,
    company: string,
    releaseId: string | null,
  ): Promise<boolean> => {
    if (!releaseId) return false;
    const live = view.release.releaseId;
    const at = `${view.tenantId} ${view.environmentId}`;
    const was = (
      await rests(`${at} ${releaseId}`, () =>
        designOf(view, releaseId, restsThen),
      )
    )?.get(id);
    const now = await there(`${at} ${live}`, () =>
      designOf(view, live, (design) => fieldsThere(design)),
    );
    if (!was || !now) return false;
    // Gone from the live design: nobody asked today's question of it.
    if (
      was.asItself &&
      !registeredSemanticQueryFromPinnedView(view as never, id)
    )
      return false;
    for (const one of was.rests)
      if (
        listsTold(one).some(
          (queryId) =>
            !registeredSemanticQueryFromPinnedView(view as never, queryId),
        ) ||
        [
          ...one.fieldIds,
          ...(one.nameFieldIds ?? []),
          ...(one.names ?? []).flatMap(({ fieldIds }) => fieldIds),
          ...(one.links ?? []).map(({ relationId }) => relationId),
        ].some((fieldId) => !now.has(fieldId))
      )
        return false;
    return mayReadRestsWhole(await asker(view), view, was.rests, company);
  };
}
