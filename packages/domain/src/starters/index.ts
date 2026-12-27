import { DISTRIBUTION_STARTER } from './distribution.js';

export { DISTRIBUTION_STARTER };
export { tradeSteps, type TradeNames } from './trade-steps.js';

/** The ready-made apps a signed-in owner may install on Customize. */
export const STARTERS = [DISTRIBUTION_STARTER] as const;
