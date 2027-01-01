/**
 * COPY-LEFT-1: a made-up business: kites are asked for on a wish, and come in
 * crates, several for one wish. No runtime code knows one of these names.
 */
import type { CustomizationPatch } from '../../packages/customization/src/index.js';

const NS = 'northstar.app';
export const id = (kind: string, local: string) => `${NS}:${kind}.${local}`;
export const WISH = 'custom_wish';
export const WISHED = 'custom_wish_lines';
export const CRATE = 'custom_crate';
export const CAME = 'custom_crate_lines';
const entity = (local: string) => id('entity', local);
export const field = (local: string) => id('field', local);
export const relation = (local: string) => id('relation', local);

const decimal = (label: string, required = false, scale = 2) => ({
  label,
  type: 'decimal',
  scale,
  ...(required && { required }),
});
const type = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const link = (from: string, label: string, target: string) => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target: entity(target),
  required: false,
});
export const value = (of: string, member: object) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(of),
  value: member,
});

export const TYPES = [
  type('Wish'),
  {
    kind: 'addLineTable',
    entity: entity(WISH),
    label: 'Kites wished',
    fields: [
      { label: 'Kite', type: 'text' },
      decimal('Wanted', true),
      decimal('Lost'),
    ],
  },
  type('Crate'),
  link(CRATE, 'Wish', WISH),
  {
    kind: 'addLineTable',
    entity: entity(CRATE),
    label: 'Kites in it',
    fields: [
      { label: 'Kite', type: 'text' },
      decimal('Came', true),
      decimal('Whole', false, 0),
    ],
  },
  link(CAME, 'Of', WISHED),
];
/** Worked out from the crate lines that point at the wished line. */
export const CAME_SO_FAR = value(WISHED, {
  kind: 'total',
  label: 'Came so far',
  relationId: relation(`${CAME}_of`),
  aggregandFieldId: field(`${CAME}_came`),
});
/** ... and a figure made of that one and of a number of the line. */
export const DONE_WITH = value(WISHED, {
  kind: 'derivedTotal',
  label: 'Done with',
  expression: {
    kind: 'arithmetic',
    operator: 'add',
    left: { kind: 'value', label: 'Came so far' },
    right: { kind: 'field', fieldId: field(`${WISHED}_lost`) },
  },
  absentAs: [{ fieldId: field(`${WISHED}_lost`), value: '0' }],
  scale: 2,
});

/** "Next crate": only what is left of each line. */
export const nextCrate = (
  have = 'came_so_far',
  into = 'came',
  needed = 'wanted',
) => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Next crate',
  source: entity(WISH),
  target: {
    kind: 'create',
    entity: entity(CRATE),
    backLink: relation(`${CRATE}_wish`),
    header: [{ from: field(`${WISH}_name`), to: field(`${CRATE}_name`) }],
    lines: {
      from: relation(`${WISHED}_parent`),
      to: relation(`${CAME}_parent`),
      map: [{ from: field(`${WISHED}_kite`), to: field(`${CAME}_kite`) }],
      short: {
        needed: field(`${WISHED}_${needed}`),
        have: field(`${WISHED}_${have}`),
        into: field(`${CAME}_${into}`),
      },
      backLink: relation(`${CAME}_of`),
    },
    repeat: 'eachPress',
  },
});
export const DESIGN = [
  ...TYPES,
  CAME_SO_FAR,
  DONE_WITH,
] as unknown as CustomizationPatch[];
