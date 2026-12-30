/**
 * EXPLAIN-1: the made-up types and rules of the odd entries, without a
 * database, so that a unit test can use them too.
 */
import { ODD_SOURCE } from '../../packages/canonical-model/src/odd-source.js';
import { applied } from './books-ask-design.js';
import type { Json } from './monthly-books-designs.js';
import { readyList } from './source-lists.js';

const NS = 'northstar.app';
export const GROWER = `${NS}:entity.custom_grower`;
export const CASK = `${NS}:entity.custom_cask`;
export const CASKS = `${NS}:source.records_of_custom_cask_list`;
export const CHECKED = `${NS}:entity.custom_checked_entry`;
export const cask = (local: string) => `${NS}:field.custom_cask_${local}`;
export const checked = (local: string) =>
  `${NS}:field.custom_checked_entry_${local}`;
export const CASK_GROWER = `${NS}:relation.custom_cask_grower`;
/** What the cask's grower is called, as a column of the list of casks. */
export const GROWER_NAME = `${NS}:linked.relation.custom_cask_grower.to.field.custom_grower_name`;

/** What the company adds before any rule: its types, and a cask's grower. */
export const CASK_TYPES = [
  {
    kind: 'addRecordType',
    label: 'Grower',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addRecordType',
    label: 'Cask',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Cellar', type: 'choice', options: ['Upper', 'Lower'] },
      { label: 'Filled on', type: 'date' },
      { label: 'Sealed on', type: 'date' },
      { label: 'Litres', type: 'quantity', scale: 2, unit: 'l' },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Checked entry',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Mark', type: 'text', required: true, unique: 'company' },
      { label: 'Reason', type: 'text' },
    ],
  },
] as const;
export const GROWER_LINK = {
  kind: 'addLink',
  label: 'Grower',
  entity: CASK,
  target: GROWER,
} as const;
export const withCasks = (authored: Json): Json =>
  applied(applied(authored, CASK_TYPES), [GROWER_LINK]);

export const RIGHT = { right: checked('mark'), why: checked('reason') };
const over = (label: string, more: object) => ({
  kind: 'declareOddRule',
  source: CASKS,
  label,
  day: cask('filled_on'),
  figure: cask('litres'),
  ...RIGHT,
  ...more,
});
export const CASK_RULES = {
  twice: over('Filled twice', {
    how: 'twice',
    by: [GROWER_NAME, cask('cellar')],
    days: '1',
  }),
  together: over('A new cellar', {
    how: 'together',
    first: GROWER_NAME,
    second: cask('cellar'),
    least: '3',
  }),
  side: over('Less than nothing', { how: 'side', must: 'above' }),
  round: over('Round casks', { how: 'round', round: ['100 from 500'] }),
  month: over('Sealed in another month', {
    how: 'month',
    other: cask('sealed_on'),
  }),
};
export const oddList = readyList(ODD_SOURCE);
