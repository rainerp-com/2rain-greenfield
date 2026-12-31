/**
 * OUTSIDE-1-A2: what an action asks before it goes on, by kind. A design keeps
 * it in two places: the conditions of the action (`move-condition.ts`) and the
 * guard rules bound to it (a signature, a file, "when, then", a linked stage).
 * Here both are one list of kinds. What answers a kind is the function the
 * action itself is judged by (`step-needs.ts` of the provider).
 *
 * `outside`: what of it somebody outside the company may be shown and can bring
 * themselves. A kind that says nothing is the company's own to answer. Every
 * kind has to stand here; the compiler and a test ask for a later one.
 */
import type { RulePredicate } from './formula-validation.js';
import {
  linkedStatesOf,
  type CompiledMoveCondition,
} from './move-condition.js';

export type GuardNeedKind =
  | 'signed'
  | 'filesGiven'
  | 'linkedStage'
  /** "When …, then … is filled in", and that alone. */
  | 'filledWhen'
  /** "When …, then …" with a certain answer. */
  | 'whenThen';
export type NeedKind = CompiledMoveCondition['kind'] | GuardNeedKind;
export type BroughtByOutside = 'filledIn' | 'file' | 'line' | 'words';

export const NEED_KINDS: Readonly<
  Record<NeedKind, { readonly outside?: BroughtByOutside }>
> = Object.freeze({
  textGiven: { outside: 'filledIn' },
  filledWhen: { outside: 'filledIn' },
  filesGiven: { outside: 'file' },
  hasLine: { outside: 'line' },
  wordsAgreed: { outside: 'words' },
  linkedIn: {},
  notBooked: {},
  linesIn: {},
  partsTaken: {},
  clocksStopped: {},
  partsBack: {},
  partsBilled: {},
  linkedHereIn: {},
  countedInFull: {},
  linkedActive: {},
  linksAgree: {},
  noOther: {},
  creditLimit: {},
  billsPaid: {},
  bankMatched: {},
  unchangedFor: {},
  linkedHas: {},
  planHolds: {},
  signed: {},
  linkedStage: {},
  whenThen: {},
});
/** What somebody outside can bring of it; null: only the company answers it. */
export const broughtByOutside = (kind: string): BroughtByOutside | null =>
  Object.hasOwn(NEED_KINDS, kind)
    ? (NEED_KINDS[kind as NeedKind].outside ?? null)
    : null;

/** Whether a predicate only wants something of the record filled in. */
const wantsFilled = (one: RulePredicate): boolean =>
  one.kind === 'required' &&
  (one.operand.kind === 'field' || one.operand.kind === 'link');

/** Which kind a guard rule of an action is, as a release carries it. */
export function guardNeedKind({
  rule,
  evidence,
}: {
  readonly rule: { readonly predicate: RulePredicate };
  readonly evidence?: readonly object[] | undefined;
}): GuardNeedKind {
  const { predicate } = rule;
  // A rule over several pieces of evidence wants more than the one.
  if (evidence?.length === 1 && predicate.kind === 'required')
    return 'kind' in evidence[0]! ? 'signed' : 'filesGiven';
  if (evidence?.length) return 'whenThen';
  if (linkedStatesOf(predicate)) return 'linkedStage';
  if (wantsFilled(predicate)) return 'filledWhen';
  // `whenThenPredicate`: it is not so, or what follows is.
  if (predicate.kind === 'any' && predicate.terms.length === 2) {
    const [when, then] = predicate.terms as readonly [
      RulePredicate,
      RulePredicate,
    ];
    if (when.kind === 'not' && wantsFilled(then)) return 'filledWhen';
  }
  return 'whenThen';
}

/** What a page says of one thing an action asks. */
export const NEED_STATES = Object.freeze({
  missing: 'Still needed',
  press: 'Filled in with the action',
  met: 'Done',
  unread: 'Could not be told just now',
  /** Neither what it is nor how it stands. */
  looked: 'Somebody of the company looks at this.',
});
export const ASKED_WORDS = Object.freeze({
  unknown:
    'Asked only of some records. Somebody of the company looks at whether it is asked of this one.',
  press:
    'Asked only of some records. Whether of this one depends on what the action itself fills in.',
});
export type AskedOfThis = 'yes' | keyof typeof ASKED_WORDS;

/**
 * One thing an action asks of one record, for one person. `what`, `about` and
 * `sentence` are absent where it says `looked`: the person may not see all it
 * rests on, and is told the same whether it is met or not.
 */
export interface StepNeed {
  /** The guard rule, or the place among the conditions of the action. */
  readonly key: string;
  readonly kind: NeedKind;
  readonly asked: AskedOfThis;
  readonly state: keyof typeof NEED_STATES;
  /** The field, link or list it is about, by its ID. */
  readonly about?: string;
  /** What is asked, in a few words. */
  readonly what?: string;
  /** Why the action would be refused now, in the words of the refusal. */
  readonly sentence?: string;
}
/** What one action asks of one record. */
export interface StepNeeds {
  readonly operationId: string;
  readonly action: string;
  /** Where the record stands: `here`: the action starts from its stage;
   * `over`: it was done, or the record is finished; null: not told. */
  readonly stands: 'here' | 'elsewhere' | 'over' | null;
  /** The stage the action starts from. */
  readonly from: string;
  readonly needs: readonly StepNeed[];
}
