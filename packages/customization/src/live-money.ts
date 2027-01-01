/**
 * CHANGE-COUNT-1. A review of the financial effects of ending a change.
 * These are obligations for the counting code. No row grants a permission,
 * supplies TakenOff.ends or means the count is zero. A missing counter leaves
 * the question unanswered. No money is added across companies or currencies.
 */
import { takenOffOf } from './change-kinds/index.js';
import type { SingleCustomizationPatch } from './patch.js';
import { heldBy } from './taken-off.js';

type Kind = SingleCustomizationPatch['kind'];

/** The unit is a distinct object in this company, on the stated type and part
 * of the live design. A count is made under the same release and scope for
 * every source. Counts overlap and must never be added together. */
export const MONEY_UNDER_WAY = Object.freeze({
  posted:
    'Records whose latest entry under this posting rule is a post and has not been reversed.',
  issued:
    'Issued papers with an outstanding balance, including partly settled and partly credited papers.',
  applied:
    'Applications that have not been undone, even when the two papers have no balance left.',
  draft: 'Drafts still relying on this rule for completion or cancellation.',
  charge: 'Charges or claims still to be billed, credited or released.',
  clock: 'Open time entries on the block.',
  time: 'Recorded time awaiting approval, correction, charging or allocation to cost.',
  matched:
    'Bank or document matches still in force, including any posted difference.',
  deposit: 'Held amounts that have not been applied or returned.',
  cost: 'Unfinished cost allocations, including costs awaiting distribution to stock.',
  taken:
    'Lines with goods out after putting back and returning, by original line type.',
  reserved: 'Live holds and remaining quantities on partially consumed holds.',
  saved: 'Saved values or references used by a live record or by a later rule.',
  linked:
    'Links, including links to another company, still needed to finish or undo work.',
  request:
    'Pending decisions or granted approvals that can still be used for the action.',
  engine:
    'Work owned by this engine for which its own registered checks are required.',
});

export type MoneyCount = keyof typeof MONEY_UNDER_WAY;

export interface MoneyEffect {
  readonly stays: string;
  readonly count: readonly [MoneyCount, ...MoneyCount[]];
  readonly turnBack: string;
}

const effect = (
  stays: string,
  count: MoneyEffect['count'],
  turnBack: string,
): MoneyEffect =>
  Object.freeze({ stays, count: Object.freeze(count), turnBack });

/** A guard may hold just a check, stock, money or both. Only the guards
 * that can hold money enter this table. */
const financialGuards = Object.freeze({
  creditLimit: effect(
    'Existing credit decisions and the balances they relied on.',
    ['issued', 'request'],
    'Review the limit separately. Ending the check settles no debt.',
  ),
  billsPaid: effect(
    'Payments and allocations on the bills checked by the action.',
    ['issued', 'applied', 'request'],
    'Undo a payment application only through the existing bill action.',
  ),
  bankMatched: effect(
    'The link to each matched bank line and any posted difference.',
    ['matched', 'posted', 'request'],
    'Use the existing match correction and any required opposite entry.',
  ),
  noOther: effect(
    'The original claim and the link preventing a second bill for it.',
    ['linked', 'charge', 'request'],
    'Release the claim only through the action on the original bill.',
  ),
  partsBilled: effect(
    'The line that took the parts and its billing claim.',
    ['taken', 'charge', 'issued', 'request'],
    'Correct the bill through its own action and return parts against the original line.',
  ),
} satisfies Partial<
  Record<
    Extract<
      SingleCustomizationPatch,
      { kind: 'guardMove' }
    >['requires']['kind'],
    MoneyEffect
  >
>);

/** The active rule on each row keeps its own history. A way back names the
 * existing action to preserve, never an action to perform on a release. */
export const MONEY_EFFECTS = Object.freeze({
  addDerivedValue: effect(
    'The last value written and the entries that used it.',
    ['saved', 'draft', 'posted'],
    'Keep the stored answer. A later permitted edit or a new formula can supply a different one.',
  ),
  addLinkedStep: effect(
    'Links to the records made by the step and their separate stock and ledger histories.',
    ['linked', 'draft', 'taken', 'reserved', 'posted'],
    'Follow the original link and use the destination record’s own reversal or return.',
  ),
  addPostingRule: effect(
    'Posted records, their locked lines, account choices and original entries.',
    ['posted'],
    'Keep the reverse step through endPostingRule. Only that step may write the opposite entry.',
  ),
  addRatePlanVersion: effect(
    'The version used for each agreed price, charge and issued line.',
    ['charge', 'draft', 'issued'],
    'Use a new version for new work and the existing correction or credit action for billed work.',
  ),
  addTimeEntries: effect(
    'Recorded hours, their revisions and the links to cost and billing.',
    ['clock', 'time', 'charge', 'cost'],
    'Keep clock-out and permitted correction. Correct billed time against its original charge.',
  ),
  bindRatePlan: effect(
    'The plan binding and rate version of each existing charge.',
    ['charge', 'draft', 'issued'],
    'Keep the original billing link for release or credit. A later binding applies to new charges.',
  ),
  declareClockAsks: effect(
    'Clock answers, break deductions, decisions and the rules used to record them.',
    ['clock', 'time', 'request'],
    'Keep a way to clock out and correct recorded time under the original conditions.',
  ),
  declareCostLines: effect(
    'The cost lines already allocated to the work and their sources.',
    ['cost', 'posted'],
    'Use the source cost correction with its original allocation and opposite entry where posted.',
  ),
  declareCostPlan: effect(
    'The stage, job or line assignment and costs of parts already used.',
    ['cost', 'taken', 'posted'],
    'Keep the original line for returns and the corresponding cost correction.',
  ),
  declareDayClock: effect(
    'The person’s day entries, job hours and their correction history.',
    ['clock', 'time'],
    'Keep clock-out and authorized time corrections. The day cannot be converted to a job.',
  ),
  declareDocumentGeneration: effect(
    'Generated papers, their source claims and the quantities already drawn.',
    ['draft', 'linked', 'charge', 'taken', 'issued'],
    'Cancel a draft or correct an issued paper through its existing action. Do not create its replacement here.',
  ),
  declareDocumentMatch: effect(
    'The order and delivery lines matched to each bill and the quantities already consumed.',
    ['matched', 'linked', 'issued', 'posted'],
    'Keep the bill correction that releases the original match and reverses its entry.',
  ),
  declareDocumentTax: effect(
    'The recorded tax point, exemptions, components and totals on each document.',
    ['draft', 'issued', 'posted'],
    'Keep the existing credit or reversal tied to the original tax facts. Do not recompute past tax.',
  ),
  declareDueTerms: effect(
    'The agreed due date and terms of every paper already issued.',
    ['draft', 'issued'],
    'Keep the existing settlement or correction against that paper and its own date.',
  ),
  declareEnginePart: effect(
    'Existing work and history belonging to this exact registered part.',
    ['engine'],
    'Require the engine’s own way to finish or undo the work. Unknown parts remain unsupported.',
  ),
  declareHeldMoney: effect(
    'The money held for each record and what has been applied against its price.',
    ['deposit', 'applied', 'issued'],
    'Keep the original application and return paths for the held amount.',
  ),
  declareJournalCostObject: effect(
    'The original cost object on every affected journal line.',
    ['draft', 'cost', 'posted'],
    'Keep that object on the corresponding reversal of a posted journal.',
  ),
  declareJournalTax: effect(
    'The tax facts and postings recorded on the original journal lines.',
    ['draft', 'posted'],
    'Reverse against those lines using the existing journal action, preserving the original tax facts.',
  ),
  declareLabourCost: effect(
    'The worker, hours, applicable rate and cost already assigned to each job.',
    ['clock', 'time', 'cost', 'posted'],
    'Keep corrections linked to the original time and cost allocation.',
  ),
  declareMatching: effect(
    'Bank matches, the original difference account and any posted differences.',
    ['matched', 'posted'],
    'Keep the existing unmatch and reversal of a difference. Ending the rule performs neither.',
  ),
  declareMonthlyBooks: effect(
    'Journal drafts already prepared for a period and any posted journals.',
    ['draft', 'posted'],
    'Cancel a draft or reverse a posted journal through its own action. No automatic payment is enabled.',
  ),
  declareOpenItem: effect(
    'The original direction, side, issued number, counterparty and balance of each paper.',
    ['issued', 'applied', 'posted'],
    'Keep settlement, unapplication, credit and permitted void against that paper.',
  ),
  declareOpenItemApplication: effect(
    'The debit and credit endpoints and every recorded application between them.',
    ['applied', 'issued'],
    'Keep unapply on the original application, including when it cleared both balances.',
  ),
  declareOpenItemCarryIn: effect(
    'The opening paper, its original balance and links to later settlements.',
    ['issued', 'applied', 'posted'],
    'Keep the existing opening correction and settlement actions. Never carry the same opening in twice.',
  ),
  declareOpenItemPosting: effect(
    'The original posting disposition and accounts for each issued or applied amount.',
    ['posted', 'issued', 'applied'],
    'Keep the corresponding reversal on the original paper, including any application reversal.',
  ),
  declareOwnCompanyBills: effect(
    'Both companies’ records and the unique link from one invoice to its bill.',
    ['linked', 'draft', 'issued', 'applied', 'posted'],
    'Keep independent company authorization and each side’s own correction. One side cannot undo the other.',
  ),
  declarePreparedBills: effect(
    'Prepared invoices and the original source charges held by each one.',
    ['draft', 'charge', 'issued'],
    'Keep draft cancellation with release of the charge, or credit against the issued invoice.',
  ),
  declareResultMark: effect(
    'The dimension and source used to attribute each income or cost.',
    ['draft', 'posted'],
    'Keep the original attribution when reversing an entry.',
  ),
  declareRowRule: effect(
    'The source row, any resulting journal or record and its claim on the source.',
    ['linked', 'draft', 'matched', 'posted'],
    'Correct the resulting record by its own action before releasing the original source claim.',
  ),
  declareStartingValue: effect(
    'The values and links copied when existing records were created.',
    ['saved', 'draft'],
    'Keep each saved value until a permitted edit. A new default cannot rewrite an older record.',
  ),
  declareStockCosts: effect(
    'Stock allocations, their original supplier bill and the posted cost entries.',
    ['cost', 'taken', 'issued', 'posted'],
    'Keep the cost correction tied to the original bill, movements and entries.',
  ),
  declareTimeCorrections: effect(
    'Time revisions and the link between the billed hours and their credit.',
    ['time', 'charge', 'issued', 'applied'],
    'Keep the correction against the original hours and the existing credit against the billed line.',
  ),
  endPostingRule: effect(
    'The earlier rule’s posted records, locked lines and reverse operation.',
    ['posted'],
    'Keep the original reversal. Removing an ending must never post a past record again.',
  ),
  guardMove: financialGuards,
  saveListView: effect(
    'The original filing claim on each record that can appear in only one file.',
    ['linked', 'saved'],
    'Retain the existing correction for that file without permitting a duplicate filing.',
  ),
  saveLogicBlock: effect(
    'The values last written by the calculation and any records that used them.',
    ['saved', 'draft', 'posted'],
    'Keep those values until a permitted edit. A calculation change cannot reverse an entry.',
  ),
  setTimeClockRules: effect(
    'Clock entries and their recorded answers, checks and time adjustments.',
    ['clock', 'time', 'request'],
    'Keep clock-out and the existing correction and approval paths for recorded hours.',
  ),
} satisfies Partial<Record<Kind, MoneyEffect | typeof financialGuards>>);

export type MoneyKind = keyof typeof MONEY_EFFECTS;

/** Only on a parsed member. The same descriptor used for ending a change
 * decides which variants need a money review. A newly added money form
 * cannot silently become a question with nothing to count. */
export function moneyEffectOf(
  form: SingleCustomizationPatch,
): MoneyEffect | null {
  if (!heldBy(takenOffOf(form.kind), form).includes('money')) return null;
  if (form.kind === 'guardMove') {
    const guard = form.requires.kind;
    if (Object.hasOwn(financialGuards, guard))
      return financialGuards[guard as keyof typeof financialGuards];
  } else if (Object.hasOwn(MONEY_EFFECTS, form.kind)) {
    return MONEY_EFFECTS[form.kind as Exclude<MoneyKind, 'guardMove'>];
  }
  throw new TypeError(`No financial review for ${form.kind}`);
}
