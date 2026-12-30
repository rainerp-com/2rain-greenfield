/** EXPLAIN-1: the names of the source of odd entries, apart from it so that the
 * catalogue of steps can say where its button stands. */
export const ODD_PROVIDER = 'northstar.odd';
export const ODD_SOURCE = `${ODD_PROVIDER}:source.entries`;
export const ODD = {
  record: `${ODD_PROVIDER}:column.record`,
  title: `${ODD_PROVIDER}:column.title`,
  rule: `${ODD_PROVIDER}:column.rule`,
  day: `${ODD_PROVIDER}:column.day`,
  amount: `${ODD_PROVIDER}:column.amount`,
  currency: `${ODD_PROVIDER}:column.currency`,
  quantity: `${ODD_PROVIDER}:column.quantity`,
  unit: `${ODD_PROVIDER}:column.unit`,
  about: `${ODD_PROVIDER}:column.about`,
  /** Every line of an entry that is odd in one way, where there are several. */
  lines: `${ODD_PROVIDER}:column.lines`,
  beside: `${ODD_PROVIDER}:column.compared_with`,
  other: `${ODD_PROVIDER}:column.other_record`,
  otherTitle: `${ODD_PROVIDER}:column.other`,
  right: `${ODD_PROVIDER}:column.said_right`,
  saidBy: `${ODD_PROVIDER}:column.said_by`,
  saidOn: `${ODD_PROVIDER}:column.said_on`,
  saidWhy: `${ODD_PROVIDER}:column.said_why`,
} as const;
