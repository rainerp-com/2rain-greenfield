/**
 * ACCT-BANK-1 slice 1: suggested matches for one statement line. A suggestion is
 * one journal line of the exact amount, or a set of up to four whose amounts sum
 * exactly to it (amendment 15c: one deposit covers several receipts). Suggestions
 * are ranked; the database refuses any confirmed set that does not sum exactly.
 */
export interface MatchCandidate {
  readonly entryId: string;
  readonly lineNumber: number;
  readonly entryNumber: string;
  readonly accountingDate: string;
  readonly amount: bigint;
}

export interface MatchSuggestion {
  readonly lines: readonly MatchCandidate[];
  readonly total: bigint;
  /** The largest distance in days between the statement line and a member. */
  readonly dayGap: number;
  /** The statement line's reference or description names an entry number. */
  readonly referenceHit: boolean;
}

const MAX_SET = 4;
const MAX_POOL = 24;
const MAX_SUGGESTIONS = 10;
const MAX_STEPS = 200_000;

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

export function suggestMatches(
  line: {
    readonly amount: bigint;
    readonly postedOn: string;
    readonly reference: string | null;
    readonly description: string;
  },
  candidates: readonly MatchCandidate[],
): MatchSuggestion[] {
  const target = line.amount < 0n ? -line.amount : line.amount;
  const posted = dayNumber(line.postedOn);
  const gap = (c: MatchCandidate) =>
    Math.abs(dayNumber(c.accountingDate) - posted);
  const tokens = new Set(
    `${line.reference ?? ''} ${line.description}`
      .split(/[^0-9A-Za-z]+/u)
      .filter(Boolean),
  );
  const describe = (lines: MatchCandidate[]): MatchSuggestion => ({
    lines,
    total: lines.reduce((sum, c) => sum + c.amount, 0n),
    dayGap: Math.max(...lines.map(gap)),
    referenceHit: lines.some((c) => tokens.has(c.entryNumber)),
  });
  const usable = candidates.filter((c) => c.amount > 0n && c.amount <= target);
  const found: MatchSuggestion[] = usable
    .filter((c) => c.amount === target)
    .map((c) => describe([c]));
  // Sets: the nearest candidates by date, searched in descending amount with
  // pruning on the remaining sum; bounded in size, pool and steps.
  const pool = usable
    .filter((c) => c.amount < target)
    .sort(
      (a, b) =>
        gap(a) - gap(b) || Number(a.entryNumber) - Number(b.entryNumber),
    )
    .slice(0, MAX_POOL)
    .sort((a, b) => (a.amount === b.amount ? 0 : a.amount > b.amount ? -1 : 1));
  const suffix: bigint[] = new Array<bigint>(pool.length + 1).fill(0n);
  for (let i = pool.length - 1; i >= 0; i--)
    suffix[i] = suffix[i + 1]! + pool[i]!.amount;
  let steps = 0;
  const chosen: MatchCandidate[] = [];
  const walk = (start: number, remaining: bigint) => {
    if (found.length >= MAX_SUGGESTIONS * 4 || ++steps > MAX_STEPS) return;
    if (remaining === 0n) {
      if (chosen.length > 1) found.push(describe([...chosen]));
      return;
    }
    if (chosen.length === MAX_SET) return;
    for (let i = start; i < pool.length; i++) {
      if (suffix[i]! < remaining) return;
      if (pool[i]!.amount > remaining) continue;
      chosen.push(pool[i]!);
      walk(i + 1, remaining - pool[i]!.amount);
      chosen.pop();
    }
  };
  walk(0, target);
  return found
    .sort(
      (a, b) =>
        Number(b.referenceHit) - Number(a.referenceHit) ||
        a.lines.length - b.lines.length ||
        a.dayGap - b.dayGap ||
        Number(a.lines[0]!.entryNumber) - Number(b.lines[0]!.entryNumber),
    )
    .slice(0, MAX_SUGGESTIONS);
}
