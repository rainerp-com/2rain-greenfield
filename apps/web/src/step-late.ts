import type {
  LateAnswer,
  LateRow,
} from '../../../packages/canonical-model/src/step-deadline.js';

/**
 * FIRST-PAGE-1: what is late: the page's address and every word it says. The
 * markup is in the component registry.
 */
export const LATE_PARAMETER = 'late';

export interface LatePageGateway {
  read(view: never, request: { readonly company: string }): Promise<LateAnswer>;
}
export type LateList = Extract<LateAnswer, { kind: 'late' }>;

export const lateHref = (company: string | null): string => {
  const query = new URLSearchParams({ [LATE_PARAMETER]: '' });
  if (company) query.set('company', company);
  return '/?' + query.toString();
};

export const LATE_REFUSALS: Record<
  Exclude<LateAnswer['kind'], 'late'>,
  string
> = {
  undeclared:
    'Nothing says by when a stage must be done yet. In Customize, choose When a stage is late.',
  unavailable:
    'This page is not available to you for this company. It needs your access to the list of what can be late, and to the list of closed days where those count.',
  narrow:
    'There is too much to work this out at once, so nothing is shown. Open the list of the records instead.',
  failed:
    'What is late could not be worked out just now. Try again; if it keeps happening, ask for help.',
};

const days = (n: number) => `${String(n)} ${n === 1 ? 'day' : 'days'}`;
/** “3 days late”, “due today”, or why it cannot be said. */
export function lateWords(row: LateRow): string {
  if (row.daysLate !== null)
    return row.daysLate === 0 ? 'due today' : `${days(row.daysLate)} late`;
  switch (row.gap) {
    case 'noDate':
      return `“${row.fieldLabel ?? 'The date'}” is empty, so it cannot be said when it is late. Fill it in on the record.`;
    case 'noDay':
      return 'The closed days leave no working day, so it cannot be said when it is late. Correct the closed days.';
    default:
      return 'It is not known when this stage began, so it cannot be said when it is late.';
  }
}
