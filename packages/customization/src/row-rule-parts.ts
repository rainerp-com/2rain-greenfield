/**
 * BANK-RULES-1: the parts of a rule as a person writes them, one on each line:
 *
 *   6050                              all of it, or what is left
 *   5400 80%                          a share of it
 *   6100 12.50                        an amount
 *   5900 6% a year of 2500            a month's part of a year's percent of what
 *                                     stands on an account
 *
 * The form, the assistant and the approver's words use this one way.
 */
import {
  ROW_RULE_AMOUNT,
  ROW_RULE_PARTS,
  ROW_RULE_PERCENT,
  type RowTake,
} from '../../canonical-model/src/row-rule.js';
import { ACCOUNT_NUMBER } from '../../canonical-model/src/amount-matching.js';

export interface WrittenPart {
  readonly to: string;
  readonly take:
    | Exclude<RowTake, { readonly kind: 'rate' | 'amount' }>
    /** Its currency is said once, for the whole rule. */
    | { readonly kind: 'amount'; readonly amount: string }
    | {
        readonly kind: 'rate';
        readonly percent: string;
        readonly over: number;
        /** The account whose balance it is worked out from. */
        readonly on: string;
      };
}

/** What is written, or why it cannot be read, in words. */
export function writtenParts(
  text: string,
): { readonly parts: readonly WrittenPart[] } | { readonly problem: string } {
  const lines = text
    .split(/\r?\n/u)
    .map((line) => line.trim().replaceAll(/\s+/gu, ' '))
    .filter(Boolean);
  if (!lines.length)
    return { problem: 'Say which account it goes to, one on each line.' };
  if (lines.length > ROW_RULE_PARTS)
    return { problem: `Name at most ${String(ROW_RULE_PARTS)} parts.` };
  const parts: WrittenPart[] = [];
  for (const [at, line] of lines.entries()) {
    const where = `Line ${String(at + 1)}, “${line}”`;
    const [to = '', ...rest] = line.split(' ');
    const how = rest.join(' ');
    if (!ACCOUNT_NUMBER.test(to))
      return { problem: `${where}: begin with the number of the account.` };
    const [, yearly, on] =
      /^([\d.]+) ?% a year of ([A-Za-z0-9.-]+)$/u.exec(how) ?? [];
    const share = /^([\d.]+) ?%$/u.exec(how)?.[1];
    const percent = yearly ?? share;
    if (percent !== undefined) {
      if (!ROW_RULE_PERCENT.test(percent) || Number(percent) === 0)
        return { problem: `${where}: write the percent as 80 or 12.5.` };
      if (share !== undefined && Number(share) >= 100)
        return { problem: `${where}: a share is less than 100 percent.` };
      if (on !== undefined && !ACCOUNT_NUMBER.test(on))
        return { problem: `${where}: “${on}” is no number of an account.` };
      parts.push({
        to,
        take:
          on === undefined
            ? { kind: 'share', percent }
            : { kind: 'rate', percent, over: 12, on },
      });
    } else if (how === '' || how === 'rest')
      parts.push({ to, take: { kind: 'rest' } });
    else if (ROW_RULE_AMOUNT.test(how) && Number(how) > 0)
      parts.push({ to, take: { kind: 'amount', amount: how } });
    else
      return {
        problem: `${where}: write an amount as 12.50, a share as 80%, or nothing where it takes what is left.`,
      };
  }
  const lasts = parts.filter(({ take }) => take.kind === 'rest');
  if (lasts.length !== 1)
    return {
      problem: lasts.length
        ? 'Only one account takes what is left. Say how much each other one is.'
        : 'One account takes what is left: write its number alone, so that nothing is missing.',
    };
  return {
    parts: [...parts.filter(({ take }) => take.kind !== 'rest'), ...lasts],
  };
}

/** The way back: a stored take as it is written. */
export const takeWritten = (take: RowTake): string => {
  switch (take.kind) {
    case 'amount':
      return ` ${take.amount}`;
    case 'share':
      return ` ${take.percent}%`;
    case 'rate':
      return ` ${take.percent}% a year of ${take.of.where.value}`;
    default:
      return '';
  }
};
