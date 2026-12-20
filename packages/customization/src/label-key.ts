/**
 * FIELD-ID-CHOICE-1: the one authoring rule that gives an added field or
 * record type a fresh identity when the identity its label gives is taken by
 * storage of another shape that no live item of this application holds (a
 * change that was abandoned, refused, or another company's). The identity is
 * decided here once, when the change is drafted, and stored in the change as
 * its `key`; replay, the worker, an upgrade and a second author read the
 * stored key and never decide again. The label stays what the owner typed.
 *
 * Shape is the physical column's PostgreSQL type. An abandoned item of the
 * same shape keeps its identity (its column is reused, as before). Nothing
 * that exists physically is ever chosen as a fresh identity, so nothing that
 * ever held a record is reused for another type.
 */
import {
  physicalNameFor,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import {
  LABEL_KEY_MAXIMUM_SUFFIX,
  labelKeyFor,
} from '../../canonical-model/src/record-members.js';
import type { CustomizationPatch, SingleCustomizationPatch } from './patch.js';
import {
  TENANT_LOCAL_PREFIX,
  isTenantId,
  localOf,
  recordTypeEntityId,
  slug,
} from './apply/shared.js';

type StorageEntity = StorageTargetPayloadV1['entities'][number];

/** The field ID `addField` gives a label (or key) on a record type. */
export function addedFieldId(
  namespace: string,
  entityId: string,
  identity: string,
): string {
  const entityLocal = localOf(entityId);
  return `${namespace}:field.${isTenantId(entityId) ? '' : TENANT_LOCAL_PREFIX}${entityLocal}_${identity}`;
}

/** Physical tables, by name, whose columns the rule reads: every table the
 *  change's added fields and record types would use, and every table a
 *  numbered record-type identity could take. */
export function labelKeyTables(
  change: CustomizationPatch,
  namespace: string,
  candidate: readonly StorageEntity[],
): string[] {
  const tables = new Set<string>();
  for (const member of membersOf(change)) {
    if (member.kind === 'addField' && member.key === undefined) {
      const entity = candidate.find((e) => e.entityId === member.entity);
      if (entity) tables.add(entity.physicalTableName);
    }
    if (member.kind === 'addRecordType' && member.key === undefined) {
      tables.add(
        physicalNameFor('table', recordTypeEntityId(namespace, member.label)),
      );
      for (let n = 2; n <= LABEL_KEY_MAXIMUM_SUFFIX; n += 1)
        tables.add(
          physicalNameFor(
            'table',
            recordTypeEntityId(
              namespace,
              member.label,
              labelKeyFor(member.label, n),
            ),
          ),
        );
    }
  }
  return [...tables].sort();
}

export interface LabelKeyInput {
  readonly change: CustomizationPatch;
  readonly namespace: string;
  /** the drafted candidate's storage target, compiled without keys */
  readonly candidate: readonly StorageEntity[];
  /** the storage target of the release the change is drafted on */
  readonly live: readonly StorageEntity[];
  /** every entity and field ID the candidate definition declares */
  readonly declaredIds: ReadonlySet<string>;
  /** what exists physically: table -> column -> PostgreSQL type */
  readonly physical: ReadonlyMap<string, ReadonlyMap<string, string>>;
}

export type LabelKeyOutcome =
  | { readonly status: 'unchanged' }
  | { readonly status: 'keyed'; readonly change: CustomizationPatch }
  | { readonly status: 'exhausted'; readonly label: string };

/**
 * The change with a key on each added field or record type whose label's
 * identity is taken by physical storage of another shape that the release it
 * is drafted on does not hold. Members that already carry a key, and every
 * other member, are returned byte for byte.
 */
export function chooseLabelKeys(input: LabelKeyInput): LabelKeyOutcome {
  const { namespace, candidate, live, declaredIds, physical } = input;
  const members = membersOf(input.change);
  const chosen = new Set<string>();
  let keyed = false;
  let exhausted: string | null = null;
  const next = members.map((member): SingleCustomizationPatch => {
    if (exhausted !== null) return member;
    if (member.kind === 'addField' && member.key === undefined) {
      if ('legacy' in member) return member;
      const fieldId = addedFieldId(
        namespace,
        member.entity,
        slug(member.field.label),
      );
      const entity = candidate.find((e) => e.entityId === member.entity);
      const columns =
        entity?.columns.filter((c) => c.canonicalFieldId === fieldId) ?? [];
      const held = live
        .find((e) => e.entityId === member.entity)
        ?.columns.some((c) => c.canonicalFieldId === fieldId);
      const present = entity ? physical.get(entity.physicalTableName) : null;
      if (
        !entity ||
        held ||
        !present ||
        !columns.some(
          (c) =>
            present.has(c.physicalName) &&
            present.get(c.physicalName) !== c.postgresqlType,
        )
      )
        return member;
      for (let n = 2; n <= LABEL_KEY_MAXIMUM_SUFFIX; n += 1) {
        const key = labelKeyFor(member.field.label, n);
        const id = addedFieldId(namespace, member.entity, key);
        if (
          declaredIds.has(id) ||
          chosen.has(id) ||
          present.has(physicalNameFor('column', id))
        )
          continue;
        chosen.add(id);
        keyed = true;
        return { ...member, key };
      }
      exhausted = member.field.label;
      return member;
    }
    if (member.kind === 'addRecordType' && member.key === undefined) {
      const entityId = recordTypeEntityId(namespace, member.label);
      const entity = candidate.find((e) => e.entityId === entityId);
      const present = entity ? physical.get(entity.physicalTableName) : null;
      if (
        !entity ||
        live.some((e) => e.entityId === entityId) ||
        !present ||
        !entity.columns.some(
          (c) =>
            present.has(c.physicalName) &&
            present.get(c.physicalName) !== c.postgresqlType,
        )
      )
        return member;
      for (let n = 2; n <= LABEL_KEY_MAXIMUM_SUFFIX; n += 1) {
        const key = labelKeyFor(member.label, n);
        const id = recordTypeEntityId(namespace, member.label, key);
        if (
          declaredIds.has(id) ||
          chosen.has(id) ||
          physical.has(physicalNameFor('table', id))
        )
          continue;
        chosen.add(id);
        keyed = true;
        return { ...member, key };
      }
      exhausted = member.label;
      return member;
    }
    return member;
  });
  if (exhausted !== null) return { status: 'exhausted', label: exhausted };
  if (!keyed) return { status: 'unchanged' };
  return {
    status: 'keyed',
    change:
      input.change.kind === 'changeSet'
        ? { ...input.change, patches: next as never }
        : next[0]!,
  };
}

function membersOf(
  change: CustomizationPatch,
): readonly SingleCustomizationPatch[] {
  return change.kind === 'changeSet'
    ? (change.patches as readonly SingleCustomizationPatch[])
    : [change];
}
