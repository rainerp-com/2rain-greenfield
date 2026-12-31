/**
 * BANK-RULES-1: what is told of a new or changed rule before somebody agrees to it.
 * It stands here, for the page that shows it may know no database.
 */
import type { ProvidedSource } from '../../canonical-model/src/engine-sources.js';
import type { RowRule } from '../../canonical-model/src/row-rule.js';
import type { RequestRuntimeView } from './request-runtime-view.js';

/** The rules of a change nobody agreed to yet, beside those of its design. */
export interface DraftedRules {
  readonly changed: readonly RowRule[];
  readonly all: readonly RowRule[];
  /** What they read, as the changed design has it. */
  readonly sources: readonly ProvidedSource[];
  /** What the design calls the fields, links and choices they fill in. */
  readonly labels: Readonly<Record<string, string>>;
}
export interface RuleTried {
  readonly label: string;
  /** What it comes to, a sentence each. */
  readonly says: readonly string[];
  readonly rows: readonly {
    readonly day: string;
    readonly what: string;
    readonly amount: string;
    readonly would: string;
  }[];
  /** The rule, where all of what it would have done in this company is told here: only
   * then may it go by itself there, once that is noted. */
  readonly whole: RowRule | null;
}
/** A rule that was shown whole for a company. */
export interface RuleLook {
  readonly company: string;
  readonly rule: RowRule;
}

export interface RowRuleTrial {
  readonly looked: (
    view: RequestRuntimeView,
    looks: readonly RuleLook[],
  ) => Promise<void>;
  readonly tries: (
    view: RequestRuntimeView,
    company: string,
    drafted: DraftedRules,
  ) => Promise<readonly RuleTried[]>;
}
