/**
 * BOOKS-START-1: a design beside `ready-set-lists-world.ts` whose invoices name a
 * bulb, and whose customers call a bulb by codes of their own. Invented names.
 */
import assert from 'node:assert/strict';

import {
  fileImportDeclarations,
  importIdOf,
} from '../../packages/canonical-model/src/file-import.js';
import { pageChange } from '../../packages/customization/src/change-kinds/declare-file-import.js';
import { INVOICE } from './move-in-design.js';
import { entity, TAGS_ARE_CODES } from './partner-codes-types.js';

const NS = 'northstar.app';
export const BULB_OF_INVOICE = `${NS}:relation.${INVOICE}_bulb`;
const names = (of: string, target: string, label: string) => ({
  kind: 'addLink',
  entity: of,
  target,
  label,
});
const PARTY = `${NS}:entity.party`;
/** What a customer calls a bulb, and invoices that name one. */
const GARDEN = [
  {
    kind: 'addRecordType',
    label: 'Bulb',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addRecordType',
    label: 'Tag',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Mark', type: 'text', required: true },
      { label: 'Their words', type: 'text' },
    ],
  },
  { ...names(entity('tag'), PARTY, 'Grower'), required: true },
  { ...names(entity('tag'), entity('bulb'), 'Bulb'), required: true },
  names(`${NS}:entity.${INVOICE}`, entity('bulb'), 'Bulb'),
  TAGS_ARE_CODES,
];
/** One release: its links are of a type nobody has used yet. Then the page of
 * old invoices takes the bulb as a column too. */
export const A_GARDEN = [
  {
    name: 'A garden',
    draft: () => ({ kind: 'changeSet', patches: GARDEN }),
  },
  {
    name: 'A column for the bulb',
    draft: (authored: Record<string, unknown>) => {
      const now = fileImportDeclarations(authored).find(
        (one) => one.entityId === `${NS}:entity.${INVOICE}`,
      );
      assert.ok(now, 'no page of old invoices');
      const page = pageChange(now.entityId, now);
      return {
        ...page,
        page: importIdOf(now),
        columns: [...page.columns!, BULB_OF_INVOICE],
      };
    },
  },
];
