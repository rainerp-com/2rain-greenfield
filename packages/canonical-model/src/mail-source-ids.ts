/** MAIL-1: the names of the lists of `mail-source.ts`, apart: the catalogue of
 * what can be done needs only these, and imports no source. */
export const MAIL_PROVIDER = 'northstar.mail';
export const MAIL_SOURCES = {
  mailboxes: `${MAIL_PROVIDER}:source.mailboxes`,
  sent: `${MAIL_PROVIDER}:source.sent`,
  open: `${MAIL_PROVIDER}:source.not_arrived`,
  stops: `${MAIL_PROVIDER}:source.stopped`,
} as const;
