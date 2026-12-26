/** LINES-FOLLOW-1: what a person reads before a role is held to the lines it
 * made itself: on the form, and before the approval. */
export const ownLinesSentence = (role: string, lines: string): string =>
  `Role "${role}" adds ${lines} as before, and changes, removes, brings back or moves only the ones it made itself, or chooses their item. A line whose maker is not known counts as somebody else's. Another role of the same person that gives these rights without this lifts it, in the company of the record. No permission is added.`;
