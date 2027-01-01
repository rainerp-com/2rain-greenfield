/**
 * RULE-ACCOUNT-1: the two refusals of saying which account of a kind is used, with
 * what the ledger tells beside their code (`ledger_account_name_problem`). The
 * review says them before the yes, and the act refuses with the same.
 */
const unsettled = (papers: number): string =>
  papers === 0
    ? ''
    : papers === 1
      ? ', with one paper that is not settled'
      : `, with ${String(papers)} papers that are not settled`;

/** Another account of the kind that holds something beside the one that is picked. */
export interface AccountBeside {
  readonly name: string;
  readonly currency: string;
  readonly amount: string;
  readonly papers: number;
  readonly active: boolean;
}
/** No account is right for both, so the yes is not refused: this is what it leaves behind. */
export function accountLeaves(one: AccountBeside, picked: string): string {
  const holds = `Account ${one.name} also holds ${one.currency} ${one.amount}${unsettled(one.papers)}${one.active ? '' : ', and it is switched off'}.`;
  if (one.papers === 0)
    return `${holds} No paper of it is open, and that amount stays there.`;
  const first = one.active
    ? `while ${one.name} is the one that is used`
    : `after ${one.name} is switched on again and said to be the one that is used`;
  return `${holds} Payments of its papers would go to ${picked} from now on, and that amount would stay on ${one.name} for good, for no journal may move it. So pay them only ${first}.`;
}

/** Why an account may not be named, in words; the act refuses it with the same code. */
export function accountNameProblem(problem: string): string | null {
  const at = problem.indexOf(':');
  const code = at < 0 ? problem : problem.slice(0, at);
  const parts = problem
    .slice(at + 1)
    .trim()
    .split('|');
  if (code === 'ledger.nameCurrency') {
    const [name = '', takes = '', currency = '', how] = parts;
    return how === 'all'
      ? `Account ${name} takes ${takes} alone, and this company also uses ${currency}. Said for all currencies, whatever books in ${currency} would be refused from then on. Say it for ${takes} alone. Nothing was changed.`
      : `Account ${name} takes ${takes} alone, so it cannot be used for amounts in ${currency}. Nothing was changed.`;
  }
  if (code === 'ledger.nameSplits') {
    const [on, used, currency = '', amount = '', papers = '', holds = ''] =
      parts;
    const name = parts[6] ?? '';
    const off = on === 'off';
    const begins = `Account ${holds} still holds ${currency} ${amount}${unsettled(Number(papers))}${off ? ', and it is switched off' : ''}. Payments would go to ${name} from now on and that amount would stay where it is for good, for no journal may move it.`;
    const then = `once nothing is open on it, ${name} can be said.`;
    // Paid while it is off or not the one that is said, a paper would be booked elsewhere.
    const ways = off
      ? `Do this before its papers are paid: switch ${holds} on again${used === 'used' ? '' : ' and say that it is used'}. Then settle its papers; ${then}`
      : used === 'used'
        ? `Leave ${holds} the one that is used until its papers are settled: ${then}`
        : `There are two ways on, and both begin by saying that ${holds} is used, as until now. Leave it at that. Or settle its papers then: ${then}`;
    return `${begins} ${ways} Nothing was changed.`;
  }
  return null;
}
