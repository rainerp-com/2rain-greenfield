/**
 * CHANGE-JOIN-1, slice 4: what whoever says yes to an ending reads beside the
 * design: the words of it (`live-change-words.ts`), bound to the approval, and
 * the number of records it is about, which is counted each time and stands
 * beside that text, never in it. It names no kind of change and no record type.
 */
import type { PoolClient } from 'pg';

import { mustBeGiven } from '../../canonical-model/src/older-may-lack.js';
import { parseNormalizedApplicationPackageJson } from '@north-star/canonical-model';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import type { CustomizationPatch } from '../../customization/src/index.js';
import {
  liveChangeEffects,
  liveChangeWords,
} from '../../customization/src/live-change-words.js';
import { restoredRights } from '../../customization/src/live-rights.js';
import { relationLabels } from '../../customization/src/relation-labels.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { lacksSql } from './musts-asked.js';
import { quotedIdentifier } from './record-table.js';

type Row = Record<string, unknown>;
const list = (design: Row, table: string) => (design[table] ?? []) as Row[];
const target = (reference: unknown) => String((reference as Row).targetId);

/** The words of a change that ends, brings back or puts something in another
 * form; of any other change none. */
export function liveWords(
  patch: CustomizationPatch | undefined,
  live: { readonly normalizedDefinitionBytes: Uint8Array },
  candidate: { readonly normalizedDefinitionBytes: Uint8Array },
): readonly string[] {
  if (patch?.kind !== 'declareLiveChange') return [];
  const [was, next] = [live, candidate].map(
    (one) =>
      parseNormalizedApplicationPackageJson(
        one.normalizedDefinitionBytes,
      ) as unknown as Row,
  ) as [Row, Row];
  const rights = restoredRights(was as never, next as never);
  const words = liveChangeWords(patch, was, next);
  return rights ? [...words, rights.sentence] : words;
}

/** What is a must in `next` and was none in `live`, where it stood before. */
function newMusts(live: Row, next: Row) {
  const links = relationLabels(next);
  return (
    [
      ['fields', 'fieldId', 'entity'],
      ['relations', 'relationId', 'sourceEntity'],
    ] as const
  ).flatMap(([table, key, owner]) =>
    list(next, table).flatMap((row) => {
      const was = list(live, table).find((one) => one[key] === row[key]);
      const id = String(row[key]);
      return was &&
        row.lifecycle !== 'retired' &&
        mustBeGiven(row) &&
        !mustBeGiven(was)
        ? [
            {
              id,
              entityId: target(row[owner]),
              label: String(row.label ?? links(id)),
            },
          ]
        : [];
    }),
  );
}

export async function liveChangeNumbers(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  live: Row,
  next: Row,
): Promise<readonly string[]> {
  const name = (entityId: string) =>
    String(
      list(live, 'entities').find((one) => one.entityId === entityId)?.label ??
        'a record type',
    );
  const count = async (
    entityId: string,
    fieldId: string | null,
    lacks: boolean,
  ): Promise<number | null> => {
    const entity = storage.entities.find((one) => one.entityId === entityId);
    const column =
      fieldId === null
        ? null
        : (entity?.columns.find((one) => one.canonicalFieldId === fieldId)
            ?.physicalName ??
          storage.relations.find((one) => one.relationId === fieldId)
            ?.relationColumn.physicalName);
    if (!entity || column === undefined) return null;
    const { rows } = await client.query<{ many: string }>(
      `SELECT count(*)::text AS many
         FROM north_star_module.${quotedIdentifier(entity.physicalTableName)}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND archived_at IS NULL
          ${column === null ? '' : `AND ${lacks ? '' : 'NOT '}${lacksSql(quotedIdentifier(column))}`}`,
    );
    return Number(rows[0]!.many);
  };
  const records = (many: number, type: string) =>
    `${many.toLocaleString('en')} ${many === 1 ? 'record' : 'records'} of ${type}`;
  const { boxes, rules } = liveChangeEffects(live, next);
  return withModuleRuntimeRole(client, async () => {
    const said: string[] = [];
    for (const { fieldId, entityId, label, type } of boxes) {
      const many = await count(entityId, fieldId, false);
      if (many !== null)
        said.push(
          `${records(many, type)} ${many === 1 ? 'has' : 'have'} something in “${label}”. It is kept.`,
        );
    }
    for (const entityId of new Set(rules.map((one) => one.entityId))) {
      const many = await count(entityId, null, false);
      if (many !== null)
        said.push(
          `${records(many, name(entityId))} ${many === 1 ? 'is' : 'are'} there. None is changed.`,
        );
    }
    for (const { id, entityId, label } of newMusts(live, next)) {
      const many = await count(entityId, id, true);
      if (many !== null)
        said.push(
          `${records(many, name(entityId))} ${many === 1 ? 'has' : 'have'} nothing in “${label}”.`,
        );
    }
    return said;
  });
}
