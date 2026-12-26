import { z } from 'zod';

/**
 * SCREENS-UPGRADE-1: how a company's own application looks. One optional v6
 * key, `companyLook`, chosen from closed lists: never a colour code, CSS or a
 * font. Every accent is checked for contrast in light and in dark
 * (test/unit/company-look.test.ts); a status keeps its own colours.
 */
export const COMPANY_LOOK_SURFACE_READER = 243;

export const LOOK_ACCENTS = [
  'teal',
  'blue',
  'indigo',
  'green',
  'plum',
  'rust',
  'slate',
] as const;
export const LOOK_CORNERS = ['soft', 'square', 'round'] as const;
export const LOOK_ROWS = ['comfortable', 'compact'] as const;
export const LOOK_MODES = ['device', 'light', 'dark'] as const;

export const CompanyLookSchema = z.strictObject({
  schemaVersion: z.literal('v6'),
  accent: z.enum(LOOK_ACCENTS),
  corners: z.enum(LOOK_CORNERS),
  rows: z.enum(LOOK_ROWS),
  /** What a person who has not chosen sees: their device's, light or dark. */
  mode: z.enum(LOOK_MODES),
});
export type CompanyLook = z.infer<typeof CompanyLookSchema>;

/** How every application looks until its company says otherwise. */
export const STANDARD_LOOK: CompanyLook = Object.freeze({
  schemaVersion: 'v6',
  accent: 'teal',
  corners: 'soft',
  rows: 'comfortable',
  mode: 'device',
});

export const companyLookOf = (def: unknown): CompanyLook | null =>
  (def as { readonly companyLook?: CompanyLook } | null | undefined)
    ?.companyLook ?? null;
export const declaresCompanyLook = (def: unknown): boolean =>
  companyLookOf(def) !== null;
export const sameLook = (a: CompanyLook, b: CompanyLook): boolean =>
  a.accent === b.accent &&
  a.corners === b.corners &&
  a.rows === b.rows &&
  a.mode === b.mode;
