/**
 * OUTSIDE-1: the platform's own words on a page for people outside, one closed
 * list for each language. All else there the company wrote itself. The words of
 * the preview for staff are not here: people outside never read them.
 */
export const OUTSIDE_WORD_KEYS = [
  'all',
  'changed',
  'empty',
  'find',
  'more',
  'nameless',
  'next',
  'noLines',
  'notAvailable',
  'notHere',
  'nothing',
  'nothingFound',
  'no',
  'shortly',
  'show',
  'start',
  'tooMany',
  'unread',
  'whose',
  'yes',
] as const;
export type OutsideWordKey = (typeof OUTSIDE_WORD_KEYS)[number];
export type OutsideWords = Readonly<Record<OutsideWordKey, string>>;

export const OUTSIDE_LANGUAGES = ['en'] as const;
export type OutsideLanguage = (typeof OUTSIDE_LANGUAGES)[number];

export const OUTSIDE_WORDS: Readonly<Record<OutsideLanguage, OutsideWords>> =
  Object.freeze({
    en: Object.freeze({
      all: 'All',
      changed: 'This list has changed, so it begins again.',
      empty: '–',
      find: 'Search',
      more: 'There are more. Ask us.',
      nameless: 'Without a name',
      next: 'Show more',
      noLines: 'There are no lines.',
      notAvailable: 'Not available',
      notHere: 'This page is not here.',
      nothing: 'There is nothing here at the moment.',
      nothingFound: 'Nothing fits. Try other words, or choose less.',
      no: 'No',
      shortly: 'Back shortly.',
      show: 'Show',
      start: 'From the beginning',
      tooMany: 'Too many at once. Try again in a minute.',
      unread: 'This cannot be shown just now.',
      whose: 'Each customer sees their own here.',
      yes: 'Yes',
    }),
  });
