/**
 * The database logins that work with the rights of the application, and the one
 * place that names them. Every check of who a connection is asks here.
 *
 * DOOR-1: the process that answers a company's programs has a login of its own,
 * a member of the first by inheritance (migration 0403). It is never switched to
 * the other: `current_user` and `session_user` are both its own name, a role
 * reset comes back to it, and the database refuses it what only a person does.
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
