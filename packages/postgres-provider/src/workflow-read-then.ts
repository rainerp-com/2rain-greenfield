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

import { enginesInUse } from '../../canonical-model/src/engines-in-use.js';
import {
  listsTold,
  type EngineRests,
} from '../../canonical-model/src/engine-sources.js';
import { fieldsThere } from '../../canonical-model/src/role-reads.js';
import type { RestsAsker } from '../../runtime/src/engine-rests.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { registeredQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';
import { withTrustedRequestTransaction } from './request-context.js';
import {
  mayReadRestsWhole,
  pinnedReads,
  restsOfRead,
} from './workflow-engine-reads.js';

interface DesignThen {
  /** What one read of a workflow rests on there; null: it is not known. */
  readonly restsOf: (id: string) => readonly EngineRests[] | null;
  /** Every field, link and stage that is there. */
  readonly there: ReadonlySet<string>;
}
/** A release never changes, so its design is read once for each process. */
const KEPT_DESIGNS = 16;

export function workflowReadsThen(
  pool: Pool,
  asker: (view: RequestRuntimeView) => Promise<RestsAsker>,
) {
  const kept = new Map<string, Promise<DesignThen | null>>();
  const load = async (
    view: RequestRuntimeView,
    releaseId: string,
  ): Promise<DesignThen | null> => {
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
    if (!rows[0]) return null;
    const design = JSON.parse(rows[0].design.toString('utf8')) as {
      readonly queries?: readonly {
        readonly queryId: string;
        readonly sourceEntity?: { readonly targetId: string };
        readonly selections?: readonly {
          readonly field: { readonly targetId: string };
        }[];
      }[];
      readonly fields?: readonly { readonly fieldId: string }[];
    };
    const engines = enginesInUse(design);
    const reads = pinnedReads(engines ? { engines } : {});
    return {
      there: fieldsThere(design),
      restsOf: (id) => {
        const engine = restsOfRead(reads, id);
        if (engine) return engine;
        const query = design.queries?.find(({ queryId }) => queryId === id);
        const type = query?.sourceEntity?.targetId;
        if (type === undefined) return null;
        // Its own columns, and what is worked out for the type.
        const given = new Set(
          (query!.selections ?? []).map(({ field }) => field.targetId),
        );
        const plain = new Set((design.fields ?? []).map((one) => one.fieldId));
        return [
          {
            queryIds: [id],
            wholeQueryIds: [id],
            fieldIds: [...fieldsThere(design, type)].filter(
              (fieldId) => given.has(fieldId) || !plain.has(fieldId),
            ),
          },
        ];
      },
    };
  };
  const designOf = (view: RequestRuntimeView, releaseId: string) => {
    const key = `${view.tenantId} ${view.environmentId} ${releaseId}`;
    const known = kept.get(key);
    // Asked again last: the first one goes when there are too many.
    kept.delete(key);
    const asked =
      known ??
      load(view, releaseId).catch((error: unknown) => {
        kept.delete(key);
        throw error;
      });
    kept.set(key, asked);
    if (kept.size > KEPT_DESIGNS) kept.delete(kept.keys().next().value!);
    return asked;
  };

  /** Whether they may be told all that this read rested on in that release. */
  return async (
    view: RequestRuntimeView,
    id: string,
    company: string,
    releaseId: string | null,
  ): Promise<boolean> => {
    const was = releaseId && (await designOf(view, releaseId));
    const now = await designOf(view, view.release.releaseId);
    const rests = was ? was.restsOf(id) : null;
    if (!rests || !now) return false;
    for (const one of rests)
      if (
        listsTold(one).some(
          (queryId) => !registeredQueryFromPinnedView(view as never, queryId),
        ) ||
        [
          ...one.fieldIds,
          ...(one.nameFieldIds ?? []),
          ...(one.names ?? []).flatMap(({ fieldIds }) => fieldIds),
          ...(one.links ?? []).map(({ relationId }) => relationId),
        ].some((fieldId) => !now.there.has(fieldId))
      )
        return false;
    return mayReadRestsWhole(await asker(view), view, rests, company);
  };
}
