/**
 * BILL-IN-1: what the server knows of a paper for one record type
 * (`PaperService`): the target comes from the pinned design, the records it
 * names are found as this person, and its figures are compared by a rehearsal
 * of the one writer, which is always undone. Nothing here writes.
 */
import { designInUse } from '../../canonical-model/src/parts-away.js';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import type { SurfaceDocumentEditor } from '../../canonical-model/src/schemas.js';
import type { PaperService } from '../../runtime/src/file-lines.js';
import type { RecordWithLinesGateway } from '../../runtime/src/record-with-lines.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredQueryFromPinnedView,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { designWords } from './design-words.js';
import { surfacesOf } from './page-labels.js';
import {
  paperGiven,
  paperTargetOf,
  type NameFinder,
  type PaperDesign,
} from './paper-record.js';
import { recordNamed } from './record-by-name.js';
import { withTrustedRequestRead } from './request-context.js';

type EditorField = SurfaceDocumentEditor['headerFields'][number];

/** The type a text field of a form points to, by the field. */
function pickedTypes(view: RequestRuntimeView): ReadonlyMap<string, string> {
  const types = new Map<string, string>();
  for (const { documentEditor, form } of surfacesOf(view)) {
    const editor = documentEditor as SurfaceDocumentEditor | undefined;
    const references = (
      form as
        | {
            readonly references?: readonly {
              readonly field: string;
              readonly queryId?: string;
            }[];
          }
        | undefined
    )?.references;
    for (const [field, queryId] of [
      ...[...(editor?.headerFields ?? []), ...(editor?.lineFields ?? [])].map(
        ({ fieldId, reference }: EditorField) =>
          [fieldId, reference?.getQueryId ?? reference?.queryId] as const,
      ),
      ...(references ?? []).map(
        ({ field: id, queryId: list }) => [id, list] as const,
      ),
    ]) {
      const type =
        queryId && registeredQueryFromPinnedView(view, queryId)?.sourceEntityId;
      if (type) types.set(field, type);
    }
  }
  return types;
}

export function paperService(
  pool: Pool,
  queries: SemanticQueryGateway,
  writer: Pick<RecordWithLinesGateway, 'look'>,
): PaperService {
  /** The last design that was asked for; a release never changes. */
  let last: { readonly root: string; readonly design: PaperDesign } | null =
    null;
  const designOf = async (view: RequestRuntimeView): Promise<PaperDesign> => {
    const root = `${view.tenantId} ${view.environmentId} ${view.release.contentHash}`;
    if (last?.root === root) return last.design;
    const { rows } = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        client.query<{ design: Buffer }>(
          `SELECT revision.desired_state AS design
             FROM platform.tenant_releases AS release
             JOIN platform.app_package_revisions AS revision
               ON (revision.tenant_id, revision.revision_id) =
                  (release.tenant_id, release.app_package_revision_id)
            WHERE (release.tenant_id, release.environment_id, release.release_id, release.content_hash)
                = ($1, $2, $3, $4)`,
          [
            view.tenantId,
            view.environmentId,
            view.release.releaseId,
            view.release.contentHash,
          ],
        ),
    );
    if (!rows[0]) throw new Error('the design of this release is not here');
    const design = designInUse(
      JSON.parse(rows[0].design.toString('utf8')),
    ) as PaperDesign;
    last = { root, design };
    return design;
  };
  return {
    targetOf: async (view, entityId) =>
      paperTargetOf(
        await designOf(view),
        parsePinnedOperationCatalog(view.projections.operation.payload),
        entityId,
        designWords(view, entityId),
        new Set(pickedTypes(view).keys()),
      ),
    given: async (view, { company, target, answer }) => {
      const design = await designOf(view);
      const picked = pickedTypes(view);
      const types = new Map(
        design.relations.map((one) => [
          one.relationId,
          one.targetEntity.targetId,
        ]),
      );
      const codes = new Map<string, string[]>();
      for (const { fieldId, entity, businessKey, fieldType } of design.fields)
        if (businessKey && fieldType.kind === 'textFieldType')
          codes.set(entity.targetId, [
            ...(codes.get(entity.targetId) ?? []),
            fieldId,
          ]);
      const find: NameFinder = (id, label, words) => {
        const type = types.get(id) ?? picked.get(id);
        return type
          ? recordNamed(
              queries,
              view,
              company,
              { entityId: type, label, codes: codes.get(type) },
              words,
            )
          : Promise.resolve({
              reason: `${label} cannot be found by its name.`,
            });
      };
      return {
        ...(await paperGiven(target, answer, find)),
        answer,
        compared: [target, ...target.lines].flatMap(({ fields }) =>
          fields.flatMap(({ fieldId, compared }) =>
            compared ? [fieldId] : [],
          ),
        ),
      };
    },
    compare: async (view, { entityId, company, given }) => {
      const seen = await writer.look(view, {
        entityId,
        company,
        key: randomUUID(),
        channel: 'UI',
        ...given,
      });
      return seen.status === 'ready' ? seen.differs : null;
    },
  };
}
