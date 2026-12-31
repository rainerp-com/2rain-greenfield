/**
 * PAY-ONLINE-1: the names `online-payment-source.ts` and the step catalogue share, and
 * which types of a design can be paid online. It imports nothing, so neither waits for the
 * other to load.
 */
type Row = Readonly<Record<string, unknown>>;
const P = 'northstar.payonline';
/** Where money stands until it is brought to the bank. */
export const NOT_BANKED_YET = 'northstar.ledger:role.undeposited_funds';
export const PAY_PROVIDER = P;
export const PAY_SOURCE = `${P}:source.payments`;
export const PAY = {
  record: `${P}:column.paper`,
  title: `${P}:column.paper_name`,
  type: `${P}:column.kind`,
  number: `${P}:column.number`,
  amount: `${P}:column.amount`,
  fee: `${P}:column.fee`,
  currency: `${P}:column.currency`,
  stands: `${P}:column.stands`,
  why: `${P}:column.why`,
  asked: `${P}:column.asked_on`,
  until: `${P}:column.open_until`,
  paid: `${P}:column.paid_on`,
  page: `${P}:column.link`,
  waitsFor: `${P}:column.waits_for`,
  service: `${P}:column.account_there`,
  paidOut: `${P}:column.paid_out_on`,
  wentBack: `${P}:column.went_back`,
} as const;
export const PAYOUTS_SOURCE = `${P}:source.payouts`;
export const PAYOUT = {
  reference: `${P}:column.payout`,
  net: `${P}:column.arrives`,
  payments: `${P}:column.payments_in_it`,
  returned: `${P}:column.given_back`,
  fees: `${P}:column.fees`,
  charges: `${P}:column.charges`,
  many: `${P}:column.how_many`,
  currency: `${P}:column.payout_currency`,
  stands: `${P}:column.payout_stands`,
  why: `${P}:column.payout_why`,
  sent: `${P}:column.sent_on`,
  service: `${P}:column.payout_account`,
  way: `${P}:column.payout_way_out`,
} as const;
export const PAYOUT_STANDS = {
  heard: 'On its way, or not confirmed yet',
  waits: 'Paid out, waits to be brought to the bank',
  brought: 'Brought to the bank',
  failed: 'It did not go through',
  trial: 'A trial, no money',
} as const;
export const PAYOUT_WHY = {
  account: 'It is of another account than this connection',
  currency: 'It is in a currency this connection does not pay out',
  other: 'It holds something nobody here knows the meaning of',
  held: 'The service holds a part of it back',
  sum: 'What the service says arrives is not what its parts come to',
  again: 'A payment in it was paid out before',
  before:
    'It holds money from before this company connected the account, so it is not brought here',
  later: 'The service says something else now than when it confirmed this',
  unsaid: 'The service has not confirmed a payment in it yet',
  another: 'A payment in it has another amount than the service confirmed',
  notBooked: 'A payment in it is not booked yet',
  notTakenBack: 'Money went back in it that is not taken back here yet',
  onlyCosts:
    'It holds only what the service charged: post its line of the bank as a cost',
  costsAlone:
    'What the service kept is not in the books: post its line of the bank as a cost',
  notMatched: 'It is not matched with a line of the bank yet',
  away: 'The service cannot be reached',
  refused: 'The service refused to say',
  answer: 'The service answered something that makes no sense',
  notKnown: 'The service does not know it',
} as const;
/** How a link or a payment stands, in the words of the list. */
export const PAY_STANDS = {
  preparing: 'Being prepared',
  open: 'Can be paid',
  closing: 'Being closed',
  closed: 'Closed, not paid',
  left: 'Left open there: the connection was ended',
  heard: 'The service has not confirmed this yet',
  waits: 'Paid, waits to be booked',
  booked: 'Booked',
  cameBack: 'Went back, waits to be taken back here',
  back: 'Went back',
  trial: 'A trial, no money',
} as const;
/** Why somebody has to look, or why a link was closed. */
export const PAY_WHY = {
  unknown: 'Nobody here asked for it: say whose it is',
  twice: 'This link was paid twice',
  amount: 'Another amount or currency than was asked for',
  less: 'More came than is left to pay',
  notOpen: 'The paper is paid, voided or somebody else’s by now',
  account: 'It is of another account than this connection',
  message: 'The message and the service do not say the same amount',
  messages: 'The service sent two different messages with one number',
  later: 'The service says something else now than when it confirmed this',
  returned: 'It went back since: book it first, then take it back',
  person: 'A person ended it',
  until: 'Its last day is over',
  changed: 'The customer, the currency or the stage of the paper changed',
  connection: 'The connection was ended or paused',
  differs: 'The page was a trial, or of another account',
  paid: 'Money came on it',
  away: 'The service cannot be reached',
  refused: 'The service refused to open a page',
  answer: 'The service answered something that makes no sense',
  notKnown: 'The service does not know it',
} as const;

/** The types whose papers can be paid online, from the parts of a design. */
export function paidOnlineTypes(
  part: (name: string) => readonly Row[],
): readonly string[] {
  const items = new Map(
    part('openItems').map((item) => [String(item.entityId), item]),
  );
  const ends = new Map(
    part('relations').map((one) => [
      String(one.relationId),
      String((one.targetEntity as Row | undefined)?.targetId),
    ]),
  );
  const waits = new Set(
    part('openItemPostings').flatMap(({ openItemEntityId, counterRole }) => {
      return (counterRole as Row | undefined)?.defaultRoleId === NOT_BANKED_YET
        ? [String(openItemEntityId)]
        : [];
    }),
  );
  return [
    ...new Set(
      part('openItemApplications').flatMap((use) => {
        const source = ends.get(String(use.sourceRelationId)) ?? '';
        const target = ends.get(String(use.targetRelationId)) ?? '';
        const [pays, owed] = [items.get(source), items.get(target)];
        return waits.has(source) &&
          pays?.direction === 'receivable' &&
          pays.side === 'credit' &&
          owed?.side === 'debit'
          ? [target]
          : [];
      }),
    ),
  ].sort();
}

/** What a row about such a paper gives away of it: its number, currency, what is left, how it
 * stands and whose it is. Kept from a person, the row is kept from them too. */
export function paidOnlineFields(
  openItems: readonly Row[],
  entityId: string,
): readonly string[] {
  const item = openItems.find((one) => one.entityId === entityId);
  if (!item) return [];
  const [namespace, machine] = String(
    (item.states as Row | undefined)?.machineId,
  ).split(':');
  return [
    String(item.numberFieldId),
    String(item.currencyFieldId),
    String(item.balanceFieldId),
    `${namespace!}:derived_state_field.${machine!}`,
    String(item.counterpartyRelationId),
  ];
}
