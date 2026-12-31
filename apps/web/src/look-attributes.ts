import {
  STANDARD_LOOK,
  type CompanyLook,
} from '../../../packages/canonical-model/src/company-look.js';
import { escapeHtml } from './html.js';
import { brandStylesheetHref } from './surface-assets.js';

/** SCREENS-UPGRADE-1: the company's look, where it chose one of its own, as the
 * attributes of a page that the tokens (design-tokens.ts) answer to. */
export function lookAttributes(look: CompanyLook | null): string {
  if (!look) return '';
  return [
    ['accent', look.accent, STANDARD_LOOK.accent],
    ['ground', look.ground, STANDARD_LOOK.ground],
    ['corners', look.corners, STANDARD_LOOK.corners],
    ['density', look.rows, STANDARD_LOOK.rows],
    ['theme', look.mode, STANDARD_LOOK.mode],
    ['labels', look.labels ?? 'above', 'above'],
  ]
    .filter(([, chosen, standard]) => chosen !== standard)
    .map(([name, chosen]) => ` data-${name!}="${escapeHtml(chosen!)}"`)
    .join('');
}

/** The sheet of a colour of its own; nothing for one of the listed colours. */
export const brandLink = (look: CompanyLook | null): string =>
  look?.brand
    ? `<link rel="stylesheet" href="${brandStylesheetHref(look.brand)}">`
    : '';
