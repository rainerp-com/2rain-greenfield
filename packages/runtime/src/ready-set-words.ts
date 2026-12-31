/** BOOKS-START-1: what the database refuses of a ready-made set (0414), in words:
 * for its own page, and for any other place such a refusal comes to. */
const SENTENCES: Readonly<Record<string, string>> = {
  'readySet.changed':
    'Somebody went on with this since you looked. Read it again; nothing of yours was done.',
  'readySet.agreed':
    'This was agreed to already, so its answers cannot be saved any more. Read it again.',
  'readySet.notAllowed': 'You do not have every right this needs.',
  'readySet.notYourYes':
    'Somebody else gave the yes to this. Read all of it and give your own to what is left.',
  'readySet.onlyAPerson':
    'Only a person can say yes to this. An assistant can fill it in.',
  'readySet.kept':
    'What was answered, agreed to and done is kept as it was. Nothing was changed.',
  'readySet.stopped':
    'This step was not done. Read the set again: it says why it stopped.',
  'readySet.listUnderWay':
    'A list of this is still coming in, or going back. Press “Go on” until it is over, or stop it on its own page; then go on with this. If somebody else began that list, they stop it, or an owner of the business does. Nothing was done.',
  'readySet.tooLong': 'These answers are too long to be kept.',
};

/** The sentence of a refusal by its name; null for anything else. */
export const readySetSentence = (message: string): string | null =>
  SENTENCES[message.trim()] ?? null;
