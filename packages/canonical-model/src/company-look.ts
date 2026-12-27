import { z } from 'zod';
import { BRAND_COLOUR } from './brand-colour.js';

/**
 * SCREENS-UPGRADE-1: how a company's own application looks. One optional v6
 * key, `companyLook`, chosen from closed lists, and at most one colour of the
 * company's own, from which the page's colours are worked out so that text
 * stays readable (brand-colour.ts): never CSS or a font. Every accent and
 * every background is measured in light and in dark; a status keeps its own
 * colours.
 */
export const COMPANY_LOOK_SURFACE_READER = 261;

export const LOOK_ACCENTS = [
  'teal',
  'blue',
  'indigo',
  'green',
  'plum',
  'rust',
  'slate',
  /** The company's own, stated in `brand`. */
  'own',
] as const;
/** What lies behind the pages; cards and tables on it stay plain. */
export const LOOK_GROUNDS = [
  'grey',
  'white',
  'warm',
  'sky',
  'sage',
  'rose',
] as const;
export const LOOK_CORNERS = ['soft', 'square', 'round'] as const;
export const LOOK_ROWS = ['comfortable', 'compact'] as const;
/** Where a field's name stands on a page: over what it names, or beside it. */
export const LABEL_PLACES = ['above', 'beside'] as const;
export const LOOK_MODES = ['device', 'light', 'dark'] as const;

/** The whole look; the patch that changes it states the same members. */
export const COMPANY_LOOK_MEMBERS = {
  accent: z.enum(LOOK_ACCENTS),
  /** The company's own colour, exactly when `accent` is `own`. */
  brand: z.string().regex(BRAND_COLOUR).optional(),
  ground: z.enum(LOOK_GROUNDS),
  corners: z.enum(LOOK_CORNERS),
  rows: z.enum(LOOK_ROWS),
  /** What a person who has not chosen sees: their device's, light or dark. */
  mode: z.enum(LOOK_MODES),
  /** Left out where every name stands above its field. */
  labels: z.enum(LABEL_PLACES).optional(),
} as const;
/** A colour of its own is stated, and only where it is used. */
export const brandIsStated = (look: {
  readonly accent: string;
  readonly brand?: string | undefined;
}): boolean => (look.accent === 'own') === (look.brand !== undefined);
export const BRAND_STATED =
  'State the colour of your own as a code like #1F5FBF, and only with accent own.';

export const CompanyLookSchema = z
  .strictObject({ schemaVersion: z.literal('v6'), ...COMPANY_LOOK_MEMBERS })
  .refine(brandIsStated, BRAND_STATED);
export type CompanyLook = z.infer<typeof CompanyLookSchema>;

/** How every application looks until its company says otherwise. */
export const STANDARD_LOOK: CompanyLook = Object.freeze({
  schemaVersion: 'v6',
  accent: 'teal',
  ground: 'grey',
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
  a.brand === b.brand &&
  a.ground === b.ground &&
  a.corners === b.corners &&
  a.rows === b.rows &&
  a.mode === b.mode &&
  (a.labels ?? 'above') === (b.labels ?? 'above');
