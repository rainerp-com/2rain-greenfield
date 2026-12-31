/**
 * OUTSIDE-1, `staff site`: every setting its process may have. The supervisor
 * hands on these and nothing else, and the site reads no other by the type of
 * `SiteSetting`; so what another service needs one day never arrives here by
 * itself.
 */
export const SITE_SETTINGS = Object.freeze([
  'SITE_ORIGIN',
  'SITE_RESTORE_NUMBER',
  'SITE_VISITOR_DATABASE_URL',
  // The login of guests, beside it; without it the site keeps no basket.
  'SITE_GUEST_DATABASE_URL',
  'SITE_TLS_KEY_FILE',
  'SITE_TLS_CERT_FILE',
  'SITE_KEY_FILE',
  'SITE_BIND_ADDRESS',
  // Our own servers in front, by address: they say who asks (site-limits.ts).
  'SITE_PROXY_ADDRESSES',
  // Only to refuse a host on or below them.
  'STAFF_RP_ID',
  'CONTACT_RP_ID',
  // To find Node, and the time zone files every process of ours is given.
  'PATH',
  'ICU_TIMEZONE_FILES_DIR',
] as const);
export type SiteSetting = (typeof SITE_SETTINGS)[number];
