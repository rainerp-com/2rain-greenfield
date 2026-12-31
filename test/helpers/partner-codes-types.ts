/**
 * PARTNER-CODES-1: a garden's own types, which no line of the program names. A
 * grower and a bulb; a tag says what a grower calls a bulb; a bed names both; a
 * crate names a grower and has lines with bulbs.
 */
const N = 'northstar.app:';
export const entity = (local: string) => `${N}entity.custom_${local}`;
export const field = (local: string) => `${N}field.custom_${local}`;
export const link = (local: string) => `${N}relation.custom_${local}`;

const type = (label: string, fields: readonly object[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const names = (
  of: string,
  target: string,
  label: string,
  required = false,
) => ({
  kind: 'addLink',
  entity: entity(of),
  target: entity(target),
  label,
  ...(required && { required }),
});
export const gardenTypes = (): Record<string, unknown>[] => [
  type('Grower'),
  type('Bulb'),
  {
    kind: 'addRecordType',
    label: 'Tag',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Mark', type: 'text', required: true },
      { label: 'Their words', type: 'text' },
    ],
  },
  names('tag', 'grower', 'Grower', true),
  names('tag', 'bulb', 'Bulb', true),
  type('Bed'),
  names('bed', 'grower', 'Grower'),
  names('bed', 'bulb', 'Bulb'),
  type('Crate'),
  names('crate', 'grower', 'Grower'),
  {
    kind: 'addLineTable',
    entity: entity('crate'),
    label: 'Packed',
    fields: [
      { label: 'Note', type: 'text' },
      { label: 'How many', type: 'decimal', scale: 0 },
    ],
  },
  names('crate_lines', 'bulb', 'Bulb'),
];
/** A nursery and a pot every company shares, and each company's own stickers. */
export const sharedGarden = (): Record<string, unknown>[] => [
  { ...type('Nursery'), companyOwnership: 'tenantShared' },
  { ...type('Pot'), companyOwnership: 'tenantShared' },
  type('Sticker'),
  names('sticker', 'nursery', 'Nursery', true),
  names('sticker', 'pot', 'Pot', true),
  {
    kind: 'declarePartnerCodes',
    entity: entity('sticker'),
    codes: 'on',
    partner: link('sticker_nursery'),
    thing: link('sticker_pot'),
    code: field('sticker_name'),
  },
];
export const TAGS_ARE_CODES = {
  kind: 'declarePartnerCodes',
  entity: entity('tag'),
  codes: 'on',
  partner: link('tag_grower'),
  thing: link('tag_bulb'),
  code: field('tag_mark'),
  words: field('tag_their_words'),
};
export const NO_CODES = {
  kind: 'declarePartnerCodes',
  entity: entity('tag'),
  codes: 'none',
};
