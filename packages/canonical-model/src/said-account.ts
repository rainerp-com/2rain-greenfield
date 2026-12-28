/**
 * BILL-ACCOUNT-1: the accounts the lines of a document may say, and the words
 * for a line that says none, or one it cannot go to. The database decides; this
 * only words what it answered.
 */
export interface LineAccountOffer {
  readonly accountId: string;
  readonly code: string;
  readonly label: string;
  readonly roleId: string;
  /** Where a line of this kind goes when it says nothing. */
  readonly usual: boolean;
}

/** Said of the field, whatever a person calls it. */
const FIELD = '“Account number”';
/** Said of the field of the kind, whatever a person calls it. */
const KIND_FIELD = '“Posting role”';
const kindOf = (roleId: string) => {
  const words = roleId.split('.').at(-1)!.replaceAll('_', ' ');
  return `“${words.charAt(0).toUpperCase()}${words.slice(1)}”`;
};

/** A credit note that names an invoice whose income is booked over months. */
export const creditsMonths = (recognition: unknown): boolean =>
  typeof recognition === 'object' &&
  recognition !== null &&
  'creditsRelationId' in recognition;

/** The accounts a line that says nothing is asked for; none where one is the
 * usual one, or where there is no choice. */
export function accountsAsked(
  offers: readonly LineAccountOffer[],
  roleId: string,
): readonly LineAccountOffer[] {
  const own = offers.filter((one) => one.roleId === roleId);
  return own.length > 0 && !own.some((one) => one.usual) ? own : [];
}

const listed = (offers: readonly LineAccountOffer[]) => {
  const shown = offers.slice(0, 8).map(({ code, label }) => `${code} ${label}`);
  const more = offers.length - shown.length;
  return shown.join(', ') + (more > 0 ? ` and ${String(more)} more` : '');
};

/** On the draft, at the line itself. */
export const lineAccountAsked = (offers: readonly LineAccountOffer[]) =>
  `Choose the account. This line can go to ${listed(offers)}.`;

/** On the page of the draft and at Issue: which lines say none, and between
 * what a person chooses. */
export function lineAccountsMissing(
  lines: readonly string[],
  offers: readonly LineAccountOffer[],
): string {
  const one = lines.length < 2;
  const which = lines.length ? lines.slice(0, 5).join(', ') : 'A line';
  const more =
    lines.length > 5 ? ` and ${String(lines.length - 5)} more lines` : '';
  const text = `${which}${more} ${one ? 'says' : 'say'} no account, and this company has more than one of the kind ${kindOf(offers[0]!.roleId)}: ${listed(offers)}. Choose one in ${FIELD} on ${one ? 'that line' : 'each of them'}; until then it is not issued.`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** SMALL-CURES-1: lines that say neither a kind nor, where they could, an
 * account that is of one. `says`: whether the lines have a field for it. */
export function lineKindsMissing(
  lines: readonly string[],
  roleIds: readonly string[],
  says: boolean,
): string {
  const one = lines.length < 2;
  const which = lines.length ? lines.slice(0, 5).join(', ') : 'A line';
  const more =
    lines.length > 5 ? ` and ${String(lines.length - 5)} more lines` : '';
  const text = `${which}${more} ${one ? 'does not say what it is' : 'do not say what they are'} booked as. Choose ${roleIds.map(kindOf).join(' or ')} in ${KIND_FIELD} on ${one ? 'that line' : 'each of them'}${says ? `, or its account in ${FIELD}` : ''}; until then it is not issued.`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The account's own kind stands where the line says none: `-`. */
const REFUSED =
  /^openItemPost\.lineAccount(Unknown|Retired|Kind|Reserved|Role): ([0-9a-f-]{36}) (northstar\.ledger:role\.[a-z_]+|-) (.*)$/su;
/** The line a refusal of the database is about; undefined for any other. */
export const lineOfAccountRefusal = (message: string): string | undefined =>
  REFUSED.exec(message)?.[2];

/** What the database refused of a line's account; undefined for anything else.
 * `line` is how a person knows the line. */
export function lineAccountSentence(
  message: string,
  line = 'a line',
): string | undefined {
  const retired = /^recognition\.accountRetired: (.*)$/su.exec(message)?.[1];
  if (retired)
    return `A month that is due goes to account ${retired}, as its line said, and that account is switched off. Switch it on again, then book the months. Nothing was booked.`;
  const months = /^recognition\.creditAccount: (.*)$/su.exec(message)?.[1];
  if (months)
    return `The months of this invoice go to account ${months}, and a line of the credit note goes somewhere else. Clear ${FIELD} on that line, or choose that account, and let the line be of its kind. Nothing was booked.`;
  const several = /^recognition\.creditAccounts: (apart|again)$/u.exec(message);
  if (several)
    return `The lines of this invoice go to more than one account, so a credit note that names it cannot say whose income it takes back. ${
      several[1] === 'apart'
        ? `Make the credit note without naming this invoice, and choose in ${FIELD} on each of its lines the account it takes back; the months of the invoice then go on as they are. Or void`
        : 'Void'
    } the invoice and issue it again with the right amounts. Nothing was booked.`;
  if (message === 'openItemPost.lineAccountGoods')
    return `A line says an account, but this bill is for goods that came in: they are booked where those goods wait, and no account is chosen for them. Clear ${FIELD} on its lines, then issue it again. Nothing was issued.`;
  const [, why, , roleId = '', code = ''] = REFUSED.exec(message) ?? [];
  if (why === undefined) return undefined;
  const reason = {
    Unknown: 'this company has no account with that number',
    Retired: 'that account is switched off',
    Kind: `that account is not of the kind ${kindOf(roleId)}, which the line posts to`,
    Reserved: 'that account is set aside for dealings with another company',
    Role: `that account is of the kind ${kindOf(roleId)}, which this document does not post to`,
  }[why]!;
  const text = `${line} says account ${code.length > 40 ? `${code.slice(0, 40)}…` : code}, and ${reason}. Choose another one in ${FIELD} on that line, then issue it again. Nothing was issued.`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
