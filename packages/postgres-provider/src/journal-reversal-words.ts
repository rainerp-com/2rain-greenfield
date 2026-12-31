import { companyMomentWords } from '../../runtime/src/company-time.js';

/** SIGNIN-CARE-1: a reversal the system tried to post, and why it could not. */
export interface ReversalTried {
  /** The try the system made; null when the time is not known. */
  readonly at: string | null;
  /** LOST-SAYS-1: the zone of the journal's company. */
  readonly zone?: string | null;
  readonly why: string;
}
export const reversalTriedWords = ({ at, why, zone }: ReversalTried): string =>
  `The system tried to post it${at ? ` on ${companyMomentWords(at, zone ?? null)}` : ''} and could not. ${why}`;
