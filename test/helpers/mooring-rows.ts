/**
 * IMPORT-BOOKS-1: the moorings of a harbour, a record type no code knows: one
 * fee for each berth and month. A row of the same berth and month replaces.
 */
import assert from 'node:assert/strict';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { Actor } from './change-history-world.js';
import { asDrafted } from './as-drafted.js';
import { authoredWith, NS } from './change-history-fixture.js';
import {
  said,
  shopRelease,
  shopTypes,
  type ShopWorld,
} from './file-import-world.js';

export const MOORING = `${NS}:entity.custom_mooring`;
export const field = (name: string) => `${NS}:field.custom_mooring_${name}`;
export const LIST = 'custom_mooring';
const design = {
  kind: 'declareFileImport',
  entity: MOORING,
  take: true,
  title: 'Paste the moorings',
  buttonText: 'Keep these moorings',
  columns: [field('berth'), field('month'), field('fee')],
  names: 'Berth = Place',
  months: [field('month')],
  across: field('month'),
  totals: [field('fee')],
  same: [field('berth'), field('month')],
  ifSame: 'replace',
};
const mooringType = {
  kind: 'addRecordType',
  label: 'Mooring',
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Berth', type: 'text', required: true },
    { label: 'Month', type: 'date', required: true },
    {
      label: 'Fee',
      type: 'money',
      currency: { kind: 'fixed', code: 'CAD' },
      required: true,
    },
    { label: 'Remark', type: 'text' },
  ],
};
export const harbour = () =>
  shopRelease([
    mooringType,
    asDrafted(authoredWith([...shopTypes(), mooringType]), design),
  ]);
const CAD = { [`currency:${field('fee')}`]: 'CAD' };
export const rowsOf = (w: ShopWorld) => {
  const column = (name: string) => physicalNameFor('column', field(name));
  /** Everything the check carries, sent as its button sends it. */
  const yes = (html: string) => {
    const form =
      /<form method="post">(?:(?!<\/form>)[\s\S])*name="confirmToken"[\s\S]*?<\/form>/u
        .exec(html)?.[0]
        .split('<form method="post">')
        .at(-1);
    assert.ok(form, said(html));
    return Object.fromEntries(
      [...form.matchAll(/name="([^"]+)" value="([^"]*)"/gu)].map((m) => [
        m[1]!,
        m[2]!.replaceAll('&quot;', '"').replaceAll('&amp;', '&'),
      ]),
    );
  };
  const rows = async () =>
    (await w.live(MOORING))
      .map((row) => {
        const month = row[column('month')] as Date | string;
        return {
          berth: String(row[column('berth')]),
          month: (month instanceof Date ? month.toISOString() : month).slice(
            0,
            7,
          ),
          fee: Number(row[column('fee')]),
        };
      })
      .sort((a, b) => (a.month < b.month ? -1 : 1));
  return {
    rows,
    sum: async () => (await rows()).reduce((all, { fee }) => all + fee, 0),
    paste: (
      pasted: string,
      more: Record<string, string> = {},
      at: { actor?: Actor; company?: string } = {},
    ) =>
      w.post(
        LIST,
        { importAction: 'paste', pasted, ...CAD, ...more },
        at.actor,
        at.company,
      ),
    keep: (html: string, at: { actor?: Actor; company?: string } = {}) =>
      w.post(LIST, yes(html), at.actor, at.company),
  };
};
