/**
 * SOURCES-MORE-1: what every engine whose rows stand on records does alike: the
 * record of each part a person may read, called as they may see it and kept to
 * their own. The engines themselves only say what is on it.
 */
import type {
  EngineOnly,
  EngineRests,
} from '../../canonical-model/src/engine-sources.js';
import { typePartId } from '../../canonical-model/src/engine-listed-types.js';
import { NAME_KEPT } from './engine-read-common.js';
import type { EngineReadAt } from './engine-source-reads.js';
import { dueStorage } from './meter-readings.js';
import { ownRecordsCondition } from './module-runtime-interpreter.js';

export interface TypedRecords {
  readonly entityId: string;
  readonly rests: EngineRests;
  /** `at.column` of a field of the record; its table stands as `r`. */
  readonly at: ReturnType<typeof dueStorage>;
  /** What the record is called. */
  readonly title: string;
  /** Its joins and its rows: `FROM … r WHERE …`, live or not. */
  readonly from: string;
  readonly where: string;
  readonly live: string;
}

/** The records an engine was asked for, or null for all of them. */
export const recordsAsked = (
  only: EngineOnly | undefined,
): readonly string[] | null =>
  only?.by?.values.map((one) => one.split(' ').at(-1)!) ?? null;

/**
 * The parts of a source this person may read. `values` holds the company first;
 * what a part binds is added to it.
 */
export function typedRecords(
  { view, storage, own, hidden }: EngineReadAt,
  sourceId: string,
  partIds: readonly string[],
  provider: string,
  values: unknown[],
  /** Fields of `nameFieldIds` that are no name. */
  others: ReadonlySet<string> = new Set(),
): readonly TypedRecords[] {
  const source = view.engines?.sources.find((one) => one.sourceId === sourceId);
  return (source?.parts ?? []).flatMap(({ partId, rests }) => {
    if (!partIds.includes(partId)) return [];
    const entityId = storage.entities.find(
      (one) => typePartId(provider, one.entityId) === partId,
    )?.entityId;
    if (entityId === undefined) return [];
    const at = dueStorage(storage, entityId);
    const names = (rests.nameFieldIds ?? []).filter((id) => !others.has(id));
    const said = names.filter((id) => !hidden.has(id));
    const called = [
      ...said.map((id) => `nullif(r.${at.column(id)}::text, '')`),
      // What is kept is said to be kept, never left empty.
      ...(said.length < names.length ? [`'${NAME_KEPT}'`] : []),
    ];
    const where = [
      'r.tenant_id = north_star_internal.trusted_tenant_id()',
      'r.environment_id = north_star_internal.trusted_environment_id()',
      'r.legal_entity_id = $1::uuid',
      ...(own.get(rests.queryIds[0]!) ?? []).map((plan) =>
        ownRecordsCondition(storage, plan, values, 'r'),
      ),
    ].join(' AND ');
    return [
      {
        entityId,
        rests,
        at,
        title: called.length ? `COALESCE(${called.join(', ')})` : 'NULL::text',
        from: `${at.table} r`,
        where,
        live: `r.${at.archived} IS NULL`,
      },
    ];
  });
}

/** A text of ours as SQL; none of them comes from a person. */
export const sqlText = (value: string): string =>
  `'${value.replaceAll("'", "''")}'`;
/** SQL of a choice: the option that goes with each value. */
export const sqlOptions = (
  of: string,
  options: Readonly<Record<string, string>>,
): string =>
  `CASE ${of} ${Object.entries(options)
    .map(([value, option]) => `WHEN ${sqlText(value)} THEN ${sqlText(option)}`)
    .join(' ')} END`;
