/**
 * The database logins that work with the rights of the application, and the one
 * place that names them. Every check of who a connection is asks here.
 *
 * DOOR-1: the process that answers a company's programs has a login of its own
 * with rights of its own, a member of nothing (migration 0469). It never changes
 * its role: `current_user` and `session_user` are always its own name.
 */
export const RUNTIME_LOGIN = 'north_star_runtime';
export const PROGRAM_LOGIN = 'north_star_program';

export const isRuntimeLogin = (login: string | undefined): boolean =>
  login === RUNTIME_LOGIN || login === PROGRAM_LOGIN;

/** Not switched to another role: the connection works as the login it is. */
export const worksAsRuntimeLogin = (
  current: string | undefined,
  session: string | undefined,
): boolean => current === session && isRuntimeLogin(session);

/**
 * The role under which this connection reads the tables of the modules. The
 * pages' login takes it for the read; a program's has its own rights on them and
 * changes its role for nothing.
 */
const programs = new WeakSet<object>();
/**
 * DOOR-2: a program's login has no right to change a table, so PostgreSQL gives
 * it no lock on a row either. The one function that writes for it locks the
 * record, what it names and what stands above it, and asks it all again
 * (`program_act_write`, 0469); the reads before that are only read.
 */
const ROW_LOCK =
  /\bFOR (?:NO KEY UPDATE|KEY SHARE|UPDATE|SHARE)\b(?: OF [\w", ]+)?(?: NOWAIT| SKIP LOCKED)?/gu;
export const readsAsProgram = (client: {
  query: (...asked: never[]) => unknown;
}): void => {
  if (programs.has(client)) return;
  programs.add(client);
  const query = client.query.bind(client) as (...asked: unknown[]) => unknown;
  client.query = (text: unknown, ...more: unknown[]) =>
    query(
      typeof text === 'string' ? text.replace(ROW_LOCK, '') : text,
      ...more,
    );
};
export const changesNoRole = (client: object): boolean => programs.has(client);
export const moduleRoleOf = (client: object): string =>
  programs.has(client) ? PROGRAM_LOGIN : 'north_star_module_runtime';

/** The function that says which day a moment is in a company: an app's asks for
 * its open act. */
export const civilDaysOf = (client: object): string =>
  programs.has(client)
    ? 'platform.program_act_days'
    : 'north_star_internal.module_civil_days';

/** What the database says no to because a person has to say yes; else null. */
export class AppActAsksError extends Error {
  override readonly name = 'AppActAsksError';
  readonly code = 'PROGRAM_ACT_ASKS' as const;
}
/** As many as the owner allowed for one day were done. */
export class AppActTooManyError extends Error {
  override readonly name = 'AppActTooManyError';
  readonly code = 'PROGRAM_TOO_MANY_TODAY' as const;
}
export const appActTooMany = (error: unknown): AppActTooManyError | null =>
  error instanceof Error && error.message === 'program.tooManyToday'
    ? new AppActTooManyError(error.message)
    : null;
export const appActAsks = (error: unknown): AppActAsksError | null =>
  error instanceof Error &&
  ['program.asks', 'program.beyondTheAct'].includes(error.message)
    ? new AppActAsksError(error.message)
    : null;
