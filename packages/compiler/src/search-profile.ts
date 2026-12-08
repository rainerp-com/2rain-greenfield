/**
 * LIST-SEARCH slice 1: the search profile derived from a record type's
 * definition (design §2.1). Pure: no storage, no SQL.
 */
import {
  SEARCH_PROFILE_FIELD_CAP,
  searchKeySegmentTag,
} from '../../canonical-model/src/search-key.js';

export interface SearchProfileFieldInput {
  readonly canonicalFieldId: string;
  readonly classification: string;
  /** Columns of one address (or any multi-column field) share a group and count once toward the cap. */
  readonly groupId: string;
  readonly identifier: boolean;
  readonly kind: string;
  readonly lifecycle: string;
  readonly orderKey: number;
  readonly physicalName: string;
}

export interface StorageSearchKeySegment {
  canonicalFieldId: string;
  /** The physical column the segment reads. */
  sourceColumn: string;
  /** Two private-use code points derived from `sourceColumn`. */
  tag: string;
  role: 'display' | 'identifier' | 'text';
}

export interface StorageSearchKeyTarget {
  collation: 'C';
  normalizer: 'north_star_module.nsm_search_key_v1';
  physicalName: string;
  postgresqlType: 'text';
  /** Ordered by `sourceColumn`: a set union that merges across tenants (N1). */
  segments: StorageSearchKeySegment[];
}

const SEARCHABLE_KINDS = new Set(['textFieldType', 'integerFieldType']);
/** Classification `confidential` and `restricted` never enter a profile (A3). */
const SEARCHABLE_CLASSIFICATIONS = new Set(['public', 'internal']);

/**
 * A text field that holds another record's id (`..._party_id`, `..._item_id`)
 * is not searched as text: the id is not what a person types. The linked
 * record's name is searched through the relation instead.
 */
function holdsRecordReference(canonicalFieldId: string): boolean {
  const local = canonicalFieldId.split(':field.').at(-1) ?? canonicalFieldId;
  return local.endsWith('_id');
}

export function deriveSearchSegments(
  fields: readonly SearchProfileFieldInput[],
): StorageSearchKeySegment[] {
  const eligible = fields
    .filter(
      (field) =>
        field.lifecycle !== 'retired' &&
        SEARCHABLE_KINDS.has(field.kind) &&
        SEARCHABLE_CLASSIFICATIONS.has(field.classification) &&
        !holdsRecordReference(field.canonicalFieldId),
    )
    .sort(
      (left, right) =>
        left.orderKey - right.orderKey ||
        (left.canonicalFieldId < right.canonicalFieldId ? -1 : 1),
    );
  const display = eligible.find((field) => field.kind === 'textFieldType');
  const rank = (field: SearchProfileFieldInput): number =>
    field === display ? 0 : field.identifier ? 1 : 2;
  // Cut order (A8e): display, identifiers, then by orderKey; the cap counts a group once.
  const groupRank = new Map<string, number>();
  for (const field of eligible)
    groupRank.set(
      field.groupId,
      Math.min(groupRank.get(field.groupId) ?? 2, rank(field)),
    );
  const groupOrder = [...groupRank.keys()].sort(
    (left, right) =>
      groupRank.get(left)! - groupRank.get(right)! ||
      firstIndex(eligible, left) - firstIndex(eligible, right),
  );
  const kept = new Set(groupOrder.slice(0, SEARCH_PROFILE_FIELD_CAP));
  return eligible
    .filter((field) => kept.has(field.groupId))
    .map(
      (field): StorageSearchKeySegment => ({
        canonicalFieldId: field.canonicalFieldId,
        role:
          field === display
            ? 'display'
            : field.identifier
              ? 'identifier'
              : 'text',
        sourceColumn: field.physicalName,
        tag: searchKeySegmentTag(field.physicalName),
      }),
    )
    .sort((left, right) =>
      left.sourceColumn < right.sourceColumn
        ? -1
        : left.sourceColumn > right.sourceColumn
          ? 1
          : 0,
    );
}

function firstIndex(
  fields: readonly SearchProfileFieldInput[],
  groupId: string,
): number {
  return fields.findIndex((field) => field.groupId === groupId);
}
