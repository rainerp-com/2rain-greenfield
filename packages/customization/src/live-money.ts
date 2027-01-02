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

/** Short names for the checks in Customize. The sources above describe the
 * scope of each count. The live-change page has no access to those counts. */
const checkFor = {
  posted: 'posted records that haven’t been reversed',
  issued: 'documents with an open balance',
  applied: 'payments or credits still applied (even on settled documents)',
  draft: 'unfinished drafts',
  charge: 'outstanding charges or claims',
  clock: 'open time entries',
  time: 'hours still to review or process',
  matched: 'active matches and any differences posted',
  deposit: 'money still held',
  cost: 'costs still to allocate',
  taken: 'lines with goods still out',
  reserved: 'remaining stock holds',
  saved: 'saved values or references still in use',
  linked: 'links needed to finish or undo work',
  request: 'pending requests or approvals still in force',
  engine: 'unfinished work that depends on this part',
} satisfies Record<MoneyCount, string>;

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
    'Review the credit limit separately. Ending the check settles no debt.',
  ),
  billsPaid: effect(
    'Payments and allocations on the bills checked by the action.',
    ['issued', 'applied', 'request'],
    'To undo how a payment was applied, use the action on the original bill.',
  ),
  bankMatched: effect(
    'The link to each matched bank line and any posted difference.',
    ['matched', 'posted', 'request'],
    'Undoing the match must also reverse any difference posted with it.',
  ),
  noOther: effect(
    'The original claim and the link preventing a second bill for it.',
    ['linked', 'charge', 'request'],
    'Release the claim only through the action on the original bill.',
  ),
  partsBilled: effect(
    'The original line and the right to bill for the parts it used.',
    ['taken', 'charge', 'issued', 'request'],
    'Use the original bill for corrections. Record returns against the original line.',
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
    'A permitted edit or a new formula can change the value later.',
  ),
  addLinkedStep: effect(
    'Links to the records made by the step and their separate stock and ledger histories.',
    ['linked', 'draft', 'taken', 'reserved', 'posted'],
    'Follow the link to the other record to reverse an entry or record a return.',
  ),
  addPostingRule: effect(
    'Posted records, their locked lines, account choices and original entries.',
    ['posted'],
    'Only this rule’s reverse step can reverse an entry it posted.',
  ),
  addRatePlanVersion: effect(
    'The version used for each agreed price, charge and issued line.',
    ['charge', 'draft', 'issued'],
    'Use new rates for new work. To adjust billed work, correct or credit the original bill.',
  ),
  addTimeEntries: effect(
    'Recorded hours, their revisions and the links to cost and billing.',
    ['clock', 'time', 'charge', 'cost'],
    'People must still be able to clock out. Correct billed hours against the original charge.',
  ),
  bindRatePlan: effect(
    'The plan and rate version used for each charge.',
    ['charge', 'draft', 'issued'],
    'Use the original billing link to release or credit a charge.',
  ),
  declareClockAsks: effect(
    'Clock answers, break deductions, decisions and the rules used to record them.',
    ['clock', 'time', 'request'],
    'Keep a way to clock out and correct recorded time under the original conditions.',
  ),
  declareCostLines: effect(
    'The cost lines already allocated to the work and their sources.',
    ['cost', 'posted'],
    'A cost correction must use the original allocation and reverse any posted entry.',
  ),
  declareCostPlan: effect(
    'The stage, job or line assignment and costs of parts already used.',
    ['cost', 'taken', 'posted'],
    'Keep the original line for returns and the corresponding cost correction.',
  ),
  declareDayClock: effect(
    'The person’s day entries, job hours and their correction history.',
    ['clock', 'time'],
    'People must still be able to clock out and make permitted corrections to their hours.',
  ),
  declareDocumentGeneration: effect(
    'Documents already created, their sources and the quantities used.',
    ['draft', 'linked', 'charge', 'taken', 'issued'],
    'To cancel a draft or correct an issued document, open that document.',
  ),
  declareDocumentMatch: effect(
    'The order and delivery lines matched to each bill and the quantities already consumed.',
    ['matched', 'linked', 'issued', 'posted'],
    'Keep the bill correction that releases the original match and reverses its entry.',
  ),
  declareDocumentTax: effect(
    'The recorded tax point, exemptions, components and totals on each document.',
    ['draft', 'issued', 'posted'],
    'Credits and reversals must use the original tax figures.',
  ),
  declareDueTerms: effect(
    'The agreed due date and terms of each issued document.',
    ['draft', 'issued'],
    'Payments and corrections must stay linked to the original document.',
  ),
  declareEnginePart: effect(
    'Work done with this part and its history.',
    ['engine'],
    'Check how to finish or undo that work in the original part.',
  ),
  declareHeldMoney: effect(
    'The money held for each record and what has been applied against its price.',
    ['deposit', 'applied', 'issued'],
    'Use the original record to apply or return the money.',
  ),
  declareJournalCostObject: effect(
    'The original cost object on every affected journal line.',
    ['draft', 'cost', 'posted'],
    'Use the same cost object when reversing a journal entry.',
  ),
  declareJournalTax: effect(
    'The tax facts and postings recorded on the original journal lines.',
    ['draft', 'posted'],
    'Reverse those lines in the original journal, using the same tax figures.',
  ),
  declareLabourCost: effect(
    'The worker, hours, applicable rate and cost already assigned to each job.',
    ['clock', 'time', 'cost', 'posted'],
    'Keep corrections linked to the original time and cost allocation.',
  ),
  declareMatching: effect(
    'Bank matches, the original difference account and any posted differences.',
    ['matched', 'posted'],
    'Ending this rule will neither undo a match nor reverse a difference.',
  ),
  declareMonthlyBooks: effect(
    'Journal drafts already prepared for a period and any posted journals.',
    ['draft', 'posted'],
    'Open the journal to cancel a draft or reverse an entry.',
  ),
  declareOpenItem: effect(
    'Each document’s number, who owes whom, the debit or credit and the balance.',
    ['issued', 'applied', 'posted'],
    'Use that document for payments, corrections, credits and any permitted void.',
  ),
  declareOpenItemApplication: effect(
    'Both documents and the amounts applied between them.',
    ['applied', 'issued'],
    'It must remain possible to undo how a payment or credit was applied, even when both balances are zero.',
  ),
  declareOpenItemCarryIn: effect(
    'The opening document, its original balance and links to later payments or credits.',
    ['issued', 'applied', 'posted'],
    'Correct the original opening balance instead of entering it twice.',
  ),
  declareOpenItemPosting: effect(
    'How each issued or applied amount was posted and which accounts it used.',
    ['posted', 'issued', 'applied'],
    'Use the original document to reverse an entry or undo an amount applied.',
  ),
  declareOwnCompanyBills: effect(
    'Both companies’ records and the unique link from one invoice to its bill.',
    ['linked', 'draft', 'issued', 'applied', 'posted'],
    'Each company can correct only its own records, with its usual permissions.',
  ),
  declarePreparedBills: effect(
    'Prepared invoices and the original source charges held by each one.',
    ['draft', 'charge', 'issued'],
    'Cancelling a draft must release the charge. Any credit must refer to the issued invoice.',
  ),
  declareResultMark: effect(
    'The source and category of each income or cost entry.',
    ['draft', 'posted'],
    'Use the same category for a reversal.',
  ),
  declareRowRule: effect(
    'The source row, any resulting journal or record and its claim on the source.',
    ['linked', 'draft', 'matched', 'posted'],
    'Correct the resulting record before releasing its claim on the source row.',
  ),
  declareStartingValue: effect(
    'The values and links copied when existing records were created.',
    ['saved', 'draft'],
    'Only a permitted edit can change them. A new default applies to new records.',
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
    'The earlier rule’s posted records, locked lines and any reverse step it had.',
    ['posted'],
    'Bringing a rule back must never post an old record again.',
  ),
  guardMove: financialGuards,
  saveListView: effect(
    'The link that keeps each record in just one file.',
    ['linked', 'saved'],
    'Correct the original file without filing the record twice.',
  ),
  saveLogicBlock: effect(
    'The values last written by the calculation and any records that used them.',
    ['saved', 'draft', 'posted'],
    'Keep those values until a permitted edit. A calculation change cannot reverse an entry.',
  ),
  setTimeClockRules: effect(
    'Clock entries and their recorded answers, checks and time adjustments.',
    ['clock', 'time', 'request'],
    'People must still be able to clock out, correct hours and get approval.',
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

const items = new Intl.ListFormat('en');

/** What an ending would need to preserve, even where the ending is refused.
 * These are questions for the owner, never a decision or a count. */
export function moneyReviewWords(
  form: SingleCustomizationPatch,
): readonly (readonly [string, string])[] {
  const review = moneyEffectOf(form);
  if (!review) return [];
  const correction =
    form.kind === 'addPostingRule' && form.reverseStep === undefined
      ? 'This rule has no reverse step.'
      : review.turnBack;
  const checks = items.format(review.count.map((source) => checkFor[source]));
  return [
    ['What must stay', `${review.stays} ${correction}`],
    [
      'What to check',
      `Look for ${checks}. This page does not count that work.`,
    ],
  ];
}
