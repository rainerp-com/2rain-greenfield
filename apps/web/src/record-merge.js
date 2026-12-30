import { companyDayWords } from '../../../packages/runtime/src/company-time.js';
export const landingWords = (parts) => parts
    .map(({ from, into }) => `${from} was merged into ${into} after these goods went out. When they are put back, they come in as ${into}.`)
    .join(' ');
/** "22 December 2026", in the record's company; one that all companies share
 * has none, and says so. */
export const mergeDay = (at, zone) => companyDayWords(at, zone);
