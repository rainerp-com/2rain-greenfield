import {
  STANDARD_LOOK,
  companyLookOf,
  sameLook,
} from '../../canonical-model/src/company-look.js';

/** SCREENS-UPGRADE-1: what the form, the author and the approver read. */
export const ACCENT_WORDS = {
  teal: 'Teal',
  blue: 'Blue',
  indigo: 'Indigo',
  green: 'Green',
  plum: 'Plum',
  rust: 'Rust',
  slate: 'Slate grey',
} as const;
export const CORNER_WORDS = {
  soft: 'Slightly round',
  square: 'Square',
  round: 'Round',
} as const;
export const ROW_WORDS = {
  comfortable: 'Comfortable',
  compact: 'Compact, more on one screen',
} as const;
export const MODE_WORDS = {
  device: 'As their own device is set',
  light: 'Light',
  dark: 'Dark',
} as const;

export function companyLookSentences(from: unknown, to: unknown): string[] {
  const before = companyLookOf(from) ?? STANDARD_LOOK;
  const after = companyLookOf(to) ?? STANDARD_LOOK;
  if (sameLook(before, after)) return [];
  const changed = [
    ['Colour', ACCENT_WORDS[before.accent], ACCENT_WORDS[after.accent]],
    ['Corners', CORNER_WORDS[before.corners], CORNER_WORDS[after.corners]],
    ['Rows', ROW_WORDS[before.rows], ROW_WORDS[after.rows]],
    ['Light or dark', MODE_WORDS[before.mode], MODE_WORDS[after.mode]],
  ].filter(([, was, is]) => was !== is);
  return [
    `Change how the application looks for everybody in it: ${changed.map(([name, was, is]) => `${name!} from “${was!}” to “${is!}”`).join('; ')}. The colours of a status stay. Whoever chose light or dark for themself keeps it.`,
  ];
}
