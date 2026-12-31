/**
 * The name of a linked record, inside a statement: "Title (CODE)" as
 * `recordLabel` writes it. Only for a relation whose reader already asked who
 * may read the type.
 */
import type {
  StorageEntityTarget,
  StorageTargetPayloadV1,
} from '../../compiler/src/storage.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { quoteFulfillmentIdentifier as q } from './fulfillment.js';
import { recordLabelFields, UNTITLED_RECORD } from './record-labels.js';

export interface RecordNameSql {
  readonly entity: StorageEntityTarget;
  /** Its ID, as text. */
  readonly id: string;
  /** The name; null where the record is not there. */
  readonly sql: string;
  /** The code alone; null for a type that has none. */
  readonly code: string | null;
  /** The name alone, without the code; null for a type that has none. */
  readonly name: string | null;
  /** Joins the record whose ID the expression is; `company` is its `$n`. */
  on(id: string, company: string): string;
}

export function recordNameSql(
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  typeId: string,
  alias: string,
): RecordNameSql | null {
  const entity = storage.entities.find((e) => e.entityId === typeId);
  if (!entity) return null;
  const fields = recordLabelFields(view, typeId);
  const at = (fieldId: string | undefined) => {
    const column = entity.columns.find((c) => c.canonicalFieldId === fieldId);
    return column
      ? `nullif(btrim(${alias}.${q(column.physicalName)}::text),'')`
      : null;
  };
  const title = at(fields.title) ?? at(fields.name);
  const code = at(fields.code);
  const said =
    title && code
      ? `CASE WHEN ${title}<>${code} THEN ${title}||' ('||${code}||')' ELSE coalesce(${title},${code}) END`
      : (title ?? code ?? 'NULL::text');
  const id = `${alias}.${q(entity.recordIdentity.column)}`;
  return {
    entity,
    id: `${id}::text`,
    code,
    name: title,
    sql: `CASE WHEN ${id} IS NOT NULL THEN coalesce(${said},'${UNTITLED_RECORD}') END`,
    on: (of, company) =>
      `LEFT JOIN north_star_module.${q(entity.physicalTableName)} ${alias}
         ON ${alias}.tenant_id=north_star_internal.trusted_tenant_id()
        AND ${alias}.environment_id=north_star_internal.trusted_environment_id()
        AND ${id}=(${of})::uuid${entity.legalEntity ? ` AND ${alias}.${q(entity.legalEntity.column)}=${company}::uuid` : ''}`,
  };
}
