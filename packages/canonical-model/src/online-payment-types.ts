/**
 * PAY-ONLINE-1: the names `online-payment-source.ts` and the step catalogue share, and
 * which types of a design can be paid online. It imports nothing, so neither waits for the
 * other to load.
 */
type Row = Readonly<Record<string, unknown>>;
const P = 'northstar.payonline';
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
  person: 'A person ended it',
  until: 'Its last day is over',
  changed: 'The customer, the currency or the stage of the paper changed',
  connection: 'The connection was ended or paused',
  differs: 'The page was a trial, or of another account',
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
      const roles = (counterRole as Row | undefined)?.allowedRoleIds;
      return Array.isArray(roles) &&
        roles.includes('northstar.ledger:role.undeposited_funds')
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
