/**
 * OUTSIDE-1: the platform's own words on a page for people outside, one closed
 * list for each language. All else there the company wrote itself. The words of
 * the preview for staff are not here: people outside never read them.
 */
export const OUTSIDE_WORD_KEYS = [
  'again',
  'all',
  'basket',
  'basketEmpty',
  'change',
  'changed',
  'empty',
  'emptied',
  'find',
  'forget',
  'full',
  'gone',
  'howMany',
  'keep',
  'keptFor',
  'more',
  'nameless',
  'next',
  'noLines',
  'notAvailable',
  'notDone',
  'notHere',
  'nothing',
  'nothingFound',
  'no',
  'shortly',
  'show',
  'start',
  'takeOut',
  'tooMany',
  'tryAgain',
  'unread',
  'unsure',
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
      again: 'We had to start again, so your basket is empty.',
      all: 'All',
      basket: 'Basket',
      basketEmpty: 'Your basket is empty.',
      change: 'Change',
      changed: 'This list has changed, so it begins again.',
      empty: '–',
      emptied: 'Your basket is empty, and we have forgotten it.',
      find: 'Search',
      forget: 'Empty and forget me',
      full: 'Your basket is full. Take something out first.',
      gone: 'This is not shown any more.',
      howMany: 'How many',
      keep: 'Keep',
      // {days}: as the database says it.
      keptFor:
        'Nothing is ordered or held for you by this. What you keep stays for {days} days after you last used your basket, in this browser alone. Then it is emptied.',
      more: 'There are more. Ask us.',
      nameless: 'Without a name',
      next: 'Show more',
      noLines: 'There are no lines.',
      notAvailable: 'Not available',
      notDone: 'Nothing was kept or changed. Try again in a minute.',
      notHere: 'This page is not here.',
      nothing: 'There is nothing here at the moment.',
      nothingFound: 'Nothing fits. Try other words, or choose less.',
      no: 'No',
      shortly: 'Back shortly.',
      show: 'Show',
      start: 'From the beginning',
      takeOut: 'Take out',
      tooMany: 'Too many at once. Try again in a minute.',
      tryAgain: 'Try again',
      unread: 'This cannot be shown just now.',
      unsure: 'We cannot tell whether that was done. Look in your basket.',
      whose: 'Each customer sees their own here.',
      yes: 'Yes',
    }),
  });
