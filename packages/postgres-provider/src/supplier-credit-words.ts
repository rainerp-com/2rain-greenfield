import {
  buttonNamed,
  whereButton,
} from '../../canonical-model/src/button-words.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import {
  billPriceSentence,
  stockCostSentence,
} from '../../canonical-model/src/stock-cost.js';
import { fraction, display } from './inventory-valuation.js';

/**
 * SUPPLIER-CREDIT-1: the database's refusals of a credit for goods sent back
 * (0251), and of a bill whose goods went back (0248), in words that say what
 * to do and name no other record.
 */
export function supplierCreditRefusal(error: unknown): string | undefined {
  const message = error instanceof Error ? error.message : '';
  if (message === 'billClaim.goodsReturned')
    return 'Goods of this bill went back to the supplier, so the bill stays as it is. Usually the supplier’s credit note for those goods corrects it, and the bill is not voided. Only when all of them are taken in again can the bill be voided; if a credit is entered for them already, void that credit first.';
  // BILL-PRICE-1: the difference of a bill's price; its one shared refusal is
  // that of any cost whose goods cannot be followed.
  const price = billPriceSentence(message);
  if (price) return price;
  if (message === 'stockCost.notBooked')
    return stockCostSentence(message) ?? undefined;
  const [, key, detail = ''] =
    /^supplierCredit\.([a-z][A-Za-z]+)(?:: (.*))?$/u.exec(message) ?? [];
  if (key === 'moreThanReturned') {
    const [left = '', typed = ''] = detail.split(' ');
    return left === '0'
      ? 'Everything on one of these return lines is credited or back in stock already. Remove the line, or void an earlier credit first.'
      : `Only ${left} of one return line still waits for a credit, and this credit takes ${typed} of it. Lower the quantity, or void an earlier credit first.`;
  }
  // SALES-TAX-T7A: the detail is the tax, as the list of taxes names it.
  if (key === 'taxOverBill')
    return `This credit would give back more “${detail}” than the bill of these goods has left. Lower the amounts, or look at the other credits for them. Nothing was issued.`;
  if (key === 'taxAccountRetired')
    return `The tax of these goods was booked on ${detail}, and that account is switched off. Switch it on before crediting these goods. Nothing was issued.`;
  // TAX-IN-COST-1: an arrival billed on two bills, one of them with tax.
  if (key === 'returnTwoBills')
    return `These goods were billed on two bills with sales tax, and one line can only stand on one of them. Send back at most ${detail} on this line, and the rest on another return after it.`;
  return key === undefined ? undefined : (REFUSALS[key] ?? REFUSALS.fallback);
}
const REFUSALS: Readonly<Record<string, string>> = {
  taxed:
    'The bill of these goods was issued with sales tax, and this kind of credit has none now, so it would not give the tax back. Turn sales tax on for the credit first, in Customize.',
  taxTwoBills:
    'These goods were billed on two bills, and each bill keeps its own sales tax codes. Enter one credit for the goods of each bill.',
  taxAccount:
    'The account the tax of these goods was booked on was not found on their bill, so it cannot be given back. Ask your bookkeeper.',
  taxLinesDiffer:
    'One arrival was billed on two lines with different sales tax, so it cannot be told which of them came back. Ask your bookkeeper to correct the bill first.',
  returnMissing:
    'Name the return these goods went back on, and one of its lines on every line of the credit.',
  lineOfAnotherReturn:
    'A credit line names a line of another return. Every line must be of the return this credit names.',
  nothingWaits:
    'No credit is waiting for one of these lines. The goods went back before the supplier billed them, or have not gone back yet; then there is nothing to credit.',
  stockNotInBooks:
    'This company does not keep its stock in the books, so no credit waits for goods that went back. Enter what the supplier credits as an ordinary credit note, without naming the return.',
  lineTwice:
    'One return line is on this credit twice. Enter its whole quantity and amount on one line.',
  supplierDiffers:
    'These goods were billed by another supplier. The credit goes to the supplier who billed them.',
  currencyDiffers:
    'These goods were billed in another currency. A credit is in the currency of the bill.',
  beforeReturn:
    'The credit is dated before the goods went back. Give it that day or a later one.',
  quantityMissing:
    'A credit line has no quantity. Enter how many the supplier credits, above zero.',
  amountMissing:
    'A credit line has no amount. Enter what the supplier credits for it, above zero.',
  accountMissing: `This company has no Price difference account yet. Use ${buttonNamed('putAccount')} to add one of the kind purchase_price_variance, for example 5100 Price difference, then try again. ${whereButton('putAccount')}`,
  accountInactive:
    'The account goods received and not yet billed were booked on is no longer active. Make it active before crediting these goods.',
  notInBooks:
    'This credit cannot be booked, because the books of this company have not started.',
  exceedsDue:
    'More is credited than went back and is not credited yet. Review the credit again.',
  voidUnavailable:
    'This credit cannot be voided: its entry in the books was not found as it was made.',
  fallback: 'This credit could not be booked. Nothing was changed.',
};

export interface CreditedGoods {
  readonly differenceMinor: string;
  readonly lines: readonly {
    readonly quantity: string;
    readonly clearingMinor: string;
    readonly sentBack: string;
    readonly usedUnits: string;
  }[];
  readonly otherCredits: readonly {
    readonly entity: string;
    readonly record: string;
    readonly currency: string;
    readonly amount: string;
  }[];
}

/** What the person confirms beside the accounts, and what to look at first. */
export async function creditedGoodsSummary(
  gateway: Parameters<typeof readRecordLabels>[0],
  view: Parameters<typeof readRecordLabels>[1],
  company: string,
  goods: CreditedGoods,
  currency: string,
  minorUnit: number,
): Promise<string> {
  const money = (minor: bigint) =>
    `${currency} ${display(fraction(minor, 10n ** BigInt(minorUnit)), minorUnit)}`;
  const cost = goods.lines.reduce((s, l) => s + BigInt(l.clearingMinor), 0n);
  const difference = BigInt(goods.differenceMinor);
  const one = goods.lines.length === 1 ? goods.lines[0] : undefined;
  const named = goods.otherCredits.slice(0, 5);
  const words = await Promise.all(
    named.map(async (credit) => {
      const labels = await readRecordLabels(
        gateway,
        view,
        credit.entity,
        [credit.record],
        company,
      );
      return `${labels.get(credit.record) ?? UNOPENABLE_RECORD} (${credit.currency} ${display(exactOf(credit.amount), 2)})`;
    }),
  );
  const more = goods.otherCredits.length - named.length;
  return (
    (one
      ? `Credits ${display(exactOf(one.quantity), 9, true)} of ${one.sentBack} sent back, booked at ${money(cost)}.`
      : `Credits goods of ${String(goods.lines.length)} return lines, booked at ${money(cost)}.`) +
    (difference === 0n
      ? ' The supplier credits exactly that.'
      : difference > 0n
        ? ` The supplier credits ${money(difference)} less; that goes to Price difference.`
        : ` The supplier credits ${money(-difference)} more; that goes to Price difference.`) +
    ' It does not lower a bill by itself: use the credit from its page afterwards.' +
    (words.length
      ? ` This supplier also has credits that are not used up yet: ${words.join(', ')}${more > 0 ? ` and ${String(more)} more` : ''}. Check that none of them is for the same goods.`
      : '')
  );
}
const exactOf = (value: string) => {
  const [whole = '0', part = ''] = value.split('.');
  return fraction(BigInt(whole + part), 10n ** BigInt(part.length));
};
