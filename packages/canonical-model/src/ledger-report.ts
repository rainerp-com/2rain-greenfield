export const JOURNAL_INQUIRY_CAPABILITY =
  'northstar.ledger:capability.ledger_report_read';
export const JOURNAL_INQUIRY_BINDING =
  'northstar.ledger:read_model.journal_inquiry_v1';
/**
 * The company record with its stored home currency (ME-1a): a read-model clone
 * of the company's get that the company page reads, so its books-start form can
 * show the stored currency. Reads under the report's own access check.
 */
export const COMPANY_HOME_CURRENCY_BINDING =
  'northstar.ledger:read_model.company_home_currency_v1';
