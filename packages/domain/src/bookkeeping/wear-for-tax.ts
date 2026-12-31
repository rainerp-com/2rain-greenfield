/**
 * TAX-BOXES-1: the classes of `cca-catalog.ts` as rows any list may show, both
 * versions, each saying what it rests on. Nothing claims or books by them.
 */
import { registerWearTable } from '../../../canonical-model/src/wear-tables.js';

import {
  CCA_CATALOG_VERSION,
  CCA_CLASS_ROWS_OF,
  CCA_LAW,
  CCA_PROPOSAL,
  CCA_PROPOSED_VERSION,
} from './cca-catalog.js';

/** Decimals of the catalogue multiplied, in percent and exact: 0.055 is 5.5. */
function percent(...factors: readonly string[]): string {
  let whole = 100n;
  let places = 0;
  for (const one of factors) {
    const [units = '0', rest = ''] = one.split('.');
    whole *= BigInt(units + rest);
    places += rest.length;
  }
  const digits = String(whole).padStart(places + 1, '0');
  const at = digits.length - places;
  let rest = digits.slice(at);
  while (rest.endsWith('0')) rest = rest.slice(0, -1);
  return rest ? `${digits.slice(0, at)}.${rest}` : digits.slice(0, at);
}

registerWearTable('northstar.bookkeeping:wear.classes', () =>
  ([CCA_CATALOG_VERSION, CCA_PROPOSED_VERSION] as const).flatMap((version) => {
    const proposed = version === CCA_PROPOSED_VERSION;
    return CCA_CLASS_ROWS_OF[version].flatMap((row) =>
      row.firstYearFactors.map((one, at) => ({
        rowId: `${String(version)}/${row.classId}/${String(at)}`,
        law: CCA_LAW,
        wearClass: row.classId,
        words: row.description,
        rate: percent(row.rate),
        acquiredFrom: one.acquiredFrom ?? null,
        acquiredBefore: one.acquiredTo ?? null,
        usedFrom: one.from,
        usedBefore: one.to,
        firstYear: percent(row.rate, one.factor),
        leftOut: percent(row.rate, one.ineligibleFactor),
        version: `${String(version)}, ${proposed ? 'a proposal' : 'in use'}`,
        confirmed: proposed
          ? CCA_PROPOSAL.words
          : 'No, confirm with your accountant',
        address: proposed ? CCA_PROPOSAL.address : null,
        lookedUp: proposed ? CCA_PROPOSAL.lookedUpOn : null,
      })),
    );
  }),
);
