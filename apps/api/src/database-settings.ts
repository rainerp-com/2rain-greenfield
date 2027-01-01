/**
 * A database setting: every name that a process is kept from unless it is its
 * own. One rule for the supervisor's refusal, for what a child is given
 * (staff-services.ts) and for the public site when it is started by itself, so a
 * new `*_DATABASE_URL` is refused until a service names it.
 */
export const isDatabaseSetting = (key: string): boolean =>
  /DATABASE_URL$/u.test(key) || /^PG[A-Z]+$/u.test(key);

/** What libpq and node-postgres read from an account's home without a setting. */
export const LIBPQ_HOME_FILES = ['.pgpass', '.pg_service.conf'] as const;
