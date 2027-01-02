/**
 * RULE-ACCOUNT-1: the two refusals of saying which account of a kind is used, with
 * what the ledger tells beside their code (`ledger_account_name_problem`). The
 * review says them before the yes, and the act refuses with the same.
 */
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
    const [holds = '', currency = '', amount = '', papers = '', name = ''] =
      parts;
    const open =
      papers === '0'
        ? ''
        : papers === '1'
          ? ', with one paper that is not settled'
          : `, with ${papers} papers that are not settled`;
    return `Account ${holds} still holds ${currency} ${amount}${open}. Payments would go to ${name} from now on and that amount would stay where it is for good, for no journal may move it. There are two ways on. Say that ${holds} is used, as until now. Or settle its papers first: once nothing is open on it, ${name} can be said. Nothing was changed.`;
  }
  return null;
}
