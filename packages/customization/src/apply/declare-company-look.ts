import {
  STANDARD_LOOK,
  companyLookOf,
  sameLook,
  type CompanyLook,
} from '../../../canonical-model/src/company-look.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, refusal, version } from './shared.js';

/** SCREENS-UPGRADE-1: the whole look; the standard one leaves nothing stored. */
export function applyCompanyLook(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareCompanyLook' }>,
): Outcome | null {
  const { accent, brand, ground, corners, rows, mode } = patch;
  // Not stated, where names stand stays as it is.
  const labels = patch.labels ?? companyLookOf(authored)?.labels;
  const next: CompanyLook = {
    schemaVersion: version,
    accent,
    ...(brand === undefined ? {} : { brand }),
    ground,
    corners,
    rows,
    mode,
    ...(labels === 'beside' ? { labels } : {}),
  };
  if (sameLook(next, companyLookOf(authored) ?? STANDARD_LOOK))
    return refusal(
      'CUSTOMIZE_COMPANY_LOOK_INVALID',
      'The application looks exactly like this already.',
    );
  if (sameLook(next, STANDARD_LOOK)) delete authored.companyLook;
  else authored.companyLook = next;
  return null;
}
