/**
 * STOCK-REASON-1: the words of the setting that says whether a company asks why
 * its stock is corrected by hand. `yes` is the one sentence the owner agrees to;
 * the company is named in it. PICK-1: by the answer it chooses
 * (`stock-correcting.ts`); `between` is said only where that one is offered.
 */
export const STOCK_REASON_SETTING = Object.freeze({
  label: 'Ask why stock is corrected',
  screenText:
    'Sometimes the stock in the system is not what lies on the shelf, and somebody puts goods in or takes them off by hand. A company can ask that person why. If it asks, they choose a reason and write what happened, every time. If it does not ask, the number is enough: the history still says who, when and how many, but not why. A company you add begins as your first company is set that day.',
  screenLimits:
    'On the page of a stock document a Reason is still chosen from the list, and only the written words are left out. Counts and corrections of a count have a rule of their own, which this does not change.',
  between:
    'Between the two: a reason from the list is chosen every time, and what happened is written only if there is something to say.',
  now: {
    told: 'Asks why',
    reason: 'Asks for a reason',
    nothing: 'Does not ask',
  },
  /** It was chosen, and what opens it was shut since. */
  shut: 'It is set to ask for a reason, which is not open here at the moment. Once that is open again, it asks again.',
  press: {
    told: (company: string) => `Ask in ${company}`,
    reason: (company: string) => `Ask only for a reason in ${company}`,
    nothing: (company: string) => `Stop asking in ${company}`,
  },
  yes: {
    told: (company: string) =>
      `From now on ${company} asks everybody who corrects its stock by hand for a reason and for what happened. What was written before stays as it is.`,
    reason: (company: string) =>
      `From now on ${company} asks everybody who corrects its stock by hand for a reason from the list. What happened can be written and can be left empty. What was written before stays as it is.`,
    nothing: (company: string) =>
      `From now on nobody is asked why they correct the stock of ${company}. The number is enough, and the history will not say why. On the page of a stock document a Reason is still chosen from the list. What was written before stays as it is.`,
  },
} as const);
