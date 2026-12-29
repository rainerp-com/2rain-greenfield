/**
 * The database logins that work with the rights of the application, and the one
 * place that names them. Every check of who a connection is asks here.
 *
 * DOOR-1: the process that answers a company's programs has a login of its own
 * with rights of its own, a member of nothing (migration 0404). It never changes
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
export const readsAsProgram = (client: object): void =>
  void programs.add(client);
export const changesNoRole = (client: object): boolean => programs.has(client);
export const moduleRoleOf = (client: object): string =>
  programs.has(client) ? PROGRAM_LOGIN : 'north_star_module_runtime';
