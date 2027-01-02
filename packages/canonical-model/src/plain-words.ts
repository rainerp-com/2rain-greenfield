/**
 * APP-QUALITY-1: whether the words of a screen are words a person at work uses.
 * It goes by the words of our own trade and by how a word is written, so no
 * person has to read each screen. It reads names and buttons: what somebody
 * typed into a record is theirs and is never read.
 */
const COMPUTER_WORDS = new Map<string, string>([
  ['api', 'say what it connects to'],
  ['array', 'list'],
  ['backend', 'leave it out'],
  ['boolean', 'yes or no'],
  ['config', 'settings'],
  ['configuration', 'settings'],
  ['crud', 'leave it out'],
  ['datetime', 'date and time'],
  ['dropdown', 'list'],
  ['entities', 'the plural of what it is'],
  ['entity', 'the name of what it is'],
  ['enum', 'choice'],
  ['enumeration', 'choice'],
  ['foreign', 'link'],
  ['idempotency', 'leave it out'],
  ['instance', 'the name of what it is'],
  ['json', 'file'],
  ['lifecycle', 'stages'],
  ['lookup', 'link'],
  ['metadata', 'details'],
  ['null', 'empty'],
  ['parameter', 'setting'],
  ['payload', 'details'],
  ['progression', 'stages'],
  ['schema', 'leave it out'],
  ['slot', 'the name of what goes there'],
  ['sync', 'update'],
  ['timestamp', 'date and time'],
  ['transition', 'step'],
  ['uuid', 'number'],
  ['varchar', 'text'],
]);

/** What to say instead where these words are not plain; null: they are. */
export function plainWordProblem(words: string): string | null {
  const said = words.trim();
  if (/\b[A-Za-z]+_[A-Za-z0-9_]+\b/u.test(said)) return 'Write it with spaces';
  if (/\b[a-z]+[A-Z][a-z]/u.test(said)) return 'Write its words apart';
  if (/\b(?:ID|Id)s?\b/u.test(said))
    return 'A person knows a number or a name, not an ID: say which';
  for (const word of said.toLowerCase().match(/[a-z]+/gu) ?? []) {
    const instead = COMPUTER_WORDS.get(word);
    if (instead)
      return instead.startsWith('leave') || instead.startsWith('say')
        ? `For “${word}”, ${instead}`
        : `Say “${instead}” for “${word}”`;
  }
  return null;
}
