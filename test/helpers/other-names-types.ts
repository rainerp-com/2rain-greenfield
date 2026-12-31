/**
 * OTHER-NAMES-1: a kennel's own types, which no line of the program names. A
 * harness, of one company; a trail that all companies share; a walk that names a
 * harness; and a list of nicknames the company had already.
 */
const N = 'northstar.app:';
export const entity = (local: string) => `${N}entity.custom_${local}`;
export const field = (local: string) => `${N}field.custom_${local}`;
export const link = (local: string) => `${N}relation.custom_${local}`;

const type = (
  label: string,
  companyOwnership = 'entityOwned',
  fields: readonly object[] = [],
) => ({
  kind: 'addRecordType',
  label,
  companyOwnership,
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
export const HARNESS = entity('harness');
export const TRAIL = entity('trail');
/** The lists that turning it on makes. */
export const HARNESS_NAMES = 'custom_other_names_of_harness';
export const TRAIL_NAMES = 'custom_other_names_of_trail';
export const WORDS = 'custom_words_that_mean_the_same';
export const kennelTypes = (): Record<string, unknown>[] => [
  type('Harness', 'entityOwned', [{ label: 'Note', type: 'text' }]),
  type('Trail', 'tenantShared'),
  type('Walk'),
  {
    kind: 'addLink',
    entity: entity('walk'),
    target: HARNESS,
    label: 'Harness',
  },
  type('Nickname'),
  {
    kind: 'addLink',
    entity: entity('nickname'),
    target: HARNESS,
    label: 'Harness',
    required: true,
  },
];
export const named = (thing: string, more: Record<string, unknown> = {}) => ({
  kind: 'declareOtherNames',
  entity: thing,
  names: 'on',
  ...more,
});
export const SAME_WORDS = { kind: 'declareOtherNames', names: 'on' };
