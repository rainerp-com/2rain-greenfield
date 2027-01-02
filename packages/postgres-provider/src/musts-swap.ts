/**
 * CHANGE-MUST: a design may say "every record has it" of a box or a link that
 * records in use could lack until now, only when none lacks it. It is counted
 * in the switch to that design, on the switch's own transaction and after the
 * live pointer is locked, with the table locked too: whoever writes a record
 * holds that pointer, so none is half done or lands unseen. Otherwise the
 * switch is refused with the number, and nothing is changed for anybody.
 */
import type { PoolClient } from 'pg';

import type { Asked } from '../../canonical-model/src/older-may-lack.js';
import { addressColumnId } from '../../canonical-model/src/address.js';
import { relationLabels } from '../../customization/src/relation-labels.js';
import {
  RecordTreeStoredRefusal,
  storageOf,
  type StoredRelease,
} from './record-tree-swap.js';

/** The Customize service says every refusal of the class it extends in the
 * refusal's own words: what the records that are there do not allow. */
export class MustsLackingRefusal extends RecordTreeStoredRefusal {
  override readonly code = 'CUSTOMIZE_MUSTS_LACKING';
}

type Row = Asked & {
  readonly fieldId?: string;
  readonly relationId?: string;
  readonly label?: string;
  readonly lifecycle?: string;
  readonly fieldType?: { readonly kind: string };
  readonly entity?: { readonly targetId: string };
  readonly sourceEntity?: { readonly targetId: string };
};
interface Design {
  readonly fields?: readonly Row[];
  readonly relations?: readonly Row[];
  readonly entities?: readonly {
    readonly entityId: string;
    readonly label: string;
  }[];
}

/** What every record has in `next`, and need not have in `live`. */
export function mustsThatCome(live: Design, next: Design): readonly Row[] {
  const full = (one: Row) =>
    one.lifecycle !== 'retired' &&
    (one.presence === 'required' || one.required === true);
  const come = (
    before: readonly Row[] = [],
    after: readonly Row[] = [],
    key: 'fieldId' | 'relationId',
  ) => {
    const was = new Map(before.map((one) => [one[key], one]));
    return after.filter((one) => {
      const old = was.get(one[key]);
      return full(one) && !!old && !full(old);
    });
  };
  return [
    ...come(live.fields, next.fields, 'fieldId'),
    ...come(live.relations, next.relations, 'relationId'),
  ];
}

export async function assertMustsFilled(
  client: Pick<PoolClient, 'query'>,
  scope: { readonly tenantId: string; readonly environmentId: string },
  liveReleaseId: string,
  targetReleaseId: string,
): Promise<void> {
  const { rows } = await client.query<StoredRelease>(
    `SELECT release.release_id, release.content_hash, revision.desired_state
       FROM platform.tenant_releases AS release
       JOIN platform.app_package_revisions AS revision
         ON revision.tenant_id = release.tenant_id
        AND revision.revision_id = release.app_package_revision_id
      WHERE release.tenant_id = $1 AND release.environment_id = $2
        AND release.release_id = ANY($3::uuid[])`,
    [scope.tenantId, scope.environmentId, [liveReleaseId, targetReleaseId]],
  );
  const live = rows.find((one) => one.release_id === liveReleaseId);
  const target = rows.find((one) => one.release_id === targetReleaseId);
  if (!live || !target) return;
  const design = (row: StoredRelease) =>
    JSON.parse(row.desired_state.toString('utf8')) as Design;
  const next = design(target);
  const come = mustsThatCome(design(live), next);
  if (!come.length) return;
  const storage = await storageOf(client, target);
  const asked = come.flatMap((one) => {
    const id = String(one.fieldId ?? one.relationId);
    const entityId = (one.entity ?? one.sourceEntity)!.targetId;
    const entity = storage.entities.find((of) => of.entityId === entityId);
    const columnId =
      one.fieldType?.kind === 'addressFieldType'
        ? addressColumnId(id, 'text')
        : id;
    const column =
      entity?.columns.find((of) => of.canonicalFieldId === columnId) ??
      storage.relations.find((of) => of.relationId === id)?.relationColumn;
    if (!entity || !column)
      throw new MustsLackingRefusal(
        `“${one.label ?? id}” could not be counted, so it is not made a must. Nothing was changed.`,
      );
    // The column itself refuses an empty value: there is nothing to count.
    return column.nullable
      ? [
          {
            id,
            type: entityId,
            table: entity.physicalTableName,
            column: column.physicalName,
          },
        ]
      : [];
  });
  if (!asked.length) return;
  const { rows: lacking } = await client.query<{
    id: string;
    many: string;
    archived: string;
  }>(
    'SELECT id, many::text, archived::text FROM north_star_internal.musts_lacking($1, $2, $3::jsonb)',
    [liveReleaseId, targetReleaseId, JSON.stringify(asked)],
  );
  if (!lacking.length) return;
  const links = relationLabels(next);
  const said = lacking.map(({ id, many, archived }) => {
    const one = come.find((of) => (of.fieldId ?? of.relationId) === id)!;
    const entityId = (one.entity ?? one.sourceEntity)!.targetId;
    const type =
      next.entities?.find((of) => of.entityId === entityId)?.label ?? entityId;
    return `${many} ${many === '1' ? 'record' : 'records'} of “${type}” ${many === '1' ? 'has' : 'have'} nothing in “${one.label ?? links(id)}”${archived === '0' ? '' : `, ${archived} of them in the archive`}.`;
  });
  throw new MustsLackingRefusal(
    `Not every record has it yet. ${said.join(' ')} Fill it in on them; some can stand in a company that you do not see. Or say that older records may lack it, then try again. Nothing was changed.`,
  );
}
