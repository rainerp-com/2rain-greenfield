import { z } from 'zod';
import {
  LOOK_ACCENTS,
  LOOK_CORNERS,
  LOOK_MODES,
  LOOK_ROWS,
  STANDARD_LOOK,
  companyLookOf,
  type CompanyLook,
} from '../../../canonical-model/src/company-look.js';
import { applyCompanyLook } from '../apply/declare-company-look.js';
import { defineChangeKind } from './descriptor.js';
import {
  ACCENT_WORDS,
  CORNER_WORDS,
  MODE_WORDS,
  ROW_WORDS,
} from '../company-look-words.js';

/** The look the application has now; a company has one. */
export interface CompanyLookOffer {
  readonly now: CompanyLook;
}

/** SCREENS-UPGRADE-1. The persisted member: the whole look, each time. */
export const CompanyLookPatch = z.strictObject({
  kind: z.literal('declareCompanyLook'),
  accent: z.enum(LOOK_ACCENTS),
  corners: z.enum(LOOK_CORNERS),
  rows: z.enum(LOOK_ROWS),
  mode: z.enum(LOOK_MODES),
});

export const companyLookOffers = (
  definition: Readonly<Record<string, unknown>>,
): CompanyLookOffer[] => [{ now: companyLookOf(definition) ?? STANDARD_LOOK }];

const choices =
  <Value extends string>(
    values: readonly Value[],
    words: Readonly<Record<Value, string>>,
    of: (look: CompanyLook) => Value,
  ) =>
  (offer: unknown) => {
    // The one it has now stands first, so saving without a choice keeps it.
    const now = of((offer as CompanyLookOffer).now);
    return [now, ...values.filter((value) => value !== now)].map((value) => ({
      value,
      label: words[value],
    }));
  };

export const companyLookKind = defineChangeKind({
  kind: 'declareCompanyLook',
  upgrade: true,
  // It names no record type: a replay refused is one the destination has already.
  replayBlockingId: { expected: (patch) => patch },
  refusal: {
    code: 'CUSTOMIZE_COMPANY_LOOK_INVALID',
    repairable: true,
    rules: [
      'declareCompanyLook states the whole look: accent, corners, rows and mode, each one of its listed words. It is refused when nothing changes. A colour code, a font, CSS and a picture are not offered, and the colours of a status never change.',
    ],
  },
  targets: { key: 'companyLookOffers', offers: companyLookOffers },
  apply: applyCompanyLook,
  drafter: {
    input: CompanyLookPatch,
    guidance:
      'Use declareCompanyLook when the owner wants the whole application to look different ("make it blue", "rounder", "tighter rows", "start in dark"). State all four, taking what they did not mention from the listed look it has now. accent is teal, blue, indigo, green, plum, rust or slate: choose the nearest to a colour they name. corners is soft (rounded, the standard), round (extra round) or square. rows is comfortable or compact. mode is what a person sees who has not chosen for themself: device follows their computer, or light, or dark. The standard look is teal, soft, comfortable, device.',
    examples: [
      {
        kind: 'declareCompanyLook',
        accent: 'blue',
        corners: 'round',
        rows: 'comfortable',
        mode: 'device',
      },
    ],
  },
  builder: {
    reviewLabel: () => 'How the application looks',
    fields: [
      {
        name: 'accent',
        label: 'Colour of buttons, links and what is chosen',
        control: 'select',
        required: true,
        options: choices(LOOK_ACCENTS, ACCENT_WORDS, (look) => look.accent),
      },
      {
        name: 'corners',
        label: 'Corners',
        control: 'select',
        required: true,
        options: choices(LOOK_CORNERS, CORNER_WORDS, (look) => look.corners),
      },
      {
        name: 'rows',
        label: 'Rows and buttons',
        control: 'select',
        required: true,
        options: choices(LOOK_ROWS, ROW_WORDS, (look) => look.rows),
      },
      {
        name: 'mode',
        label: 'Light or dark, for whoever has not chosen',
        control: 'select',
        required: true,
        options: choices(LOOK_MODES, MODE_WORDS, (look) => look.mode),
      },
    ],
    offerLabel: () => 'The whole application',
    listed: true,
  },
});
