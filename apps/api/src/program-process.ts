import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import type pg from 'pg';

import { isDatabaseSetting, LIBPQ_HOME_FILES } from './database-settings.js';
import { isProviderSetting } from './provider-settings.js';

/**
 * PROGRAMS-APPS-SIGNED-1: what the two processes of the door for apps, `staff
 * door` and `staff answer`, ask before they listen. Each has a closed list of
 * settings and one login of its own; the word that opens programs is the
 * database's (`programs`, 0499), and no setting stands in for it.
 */
export type ProgramService = 'door' | 'answer';

/** A refusal in one sentence, which names settings and never what they hold. */
export class ProgramProcessRefusal extends Error {
  override readonly name = 'ProgramProcessRefusal';
}
const refuse = (sentence: string): never => {
  throw new ProgramProcessRefusal(sentence);
};

/** Of both: to find Node, and the time zone files every process is given. */
const EVERY = ['PATH', 'ICU_TIMEZONE_FILES_DIR'] as const;
export const PROGRAM_SETTINGS = Object.freeze({
  door: Object.freeze([
    ...EVERY,
    'PROGRAM_DOOR_DATABASE_URL',
    'PROGRAM_ANSWER_SOCKET',
    'PROGRAM_DOOR_ORIGIN',
    'PROGRAM_DOOR_TLS_KEY_FILE',
    'PROGRAM_DOOR_TLS_CERT_FILE',
    'PROGRAM_DOOR_BIND_ADDRESS',
    // Our own servers in front, by address: they say who calls.
    'PROGRAM_DOOR_PROXY_ADDRESSES',
  ] as const),
  answer: Object.freeze([
    ...EVERY,
    'PROGRAM_ANSWER_DATABASE_URL',
    'PROGRAM_ANSWER_SOCKET',
    // Where a company's own rules and calculations run, never here.
    'CODE_ROOM_SOCKET',
  ] as const),
});

export const programEnvironment = (
  service: ProgramService,
  environment: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv =>
  Object.fromEntries(
    PROGRAM_SETTINGS[service].flatMap((key) =>
      environment[key] === undefined ? [] : [[key, environment[key]]],
    ),
  );

/** One of its settings, which has to be there. */
export function programSetting<S extends ProgramService>(
  service: S,
  environment: NodeJS.ProcessEnv,
  name: (typeof PROGRAM_SETTINGS)[S][number],
): string {
  const value = environment[name]?.trim();
  return value ? value : refuse(`staff ${service} needs the setting ${name}.`);
}

/** That no login and no key but its own is within its reach: neither in its
 * settings nor in a file that libpq reads from the account's home by itself. */
export function assertAlone(
  service: ProgramService,
  environment: NodeJS.ProcessEnv,
  home: string = environment.HOME ?? homedir(),
  exists: (path: string) => boolean = existsSync,
): void {
  const beside = Object.keys(environment)
    .filter(
      (key) =>
        environment[key] !== undefined &&
        (isDatabaseSetting(key) ||
          isProviderSetting(key) ||
          key.endsWith('_KEY_FILE')) &&
        !(PROGRAM_SETTINGS[service] as readonly string[]).includes(key),
    )
    .sort();
  if (beside.length)
    refuse(
      `staff ${service} does not start while its environment holds ${beside.join(', ')}. Run it under an account of its own, with its own settings alone.`,
    );
  const files = LIBPQ_HOME_FILES.map((name) => join(home, name)).filter(
    (path) => exists(path),
  );
  if (files.length)
    refuse(
      `staff ${service} does not start while the home of its account holds ${files.join(', ')}: a login in it would be within its reach. Take the file away from this account.`,
    );
}

/** That the login is itself, in no group and without special power, that people
 * sign in to this database, and that programs are open there. */
export async function assertProgramsOpen(
  service: ProgramService,
  login: 'north_star_door' | 'north_star_program',
  pool: Pick<pg.Pool, 'query'>,
): Promise<void> {
  const { rows } = await pool.query<{ itself: boolean }>(
    `SELECT current_user = $1 AND session_user = current_user
          AND NOT (rolsuper OR rolinherit OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
          AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid) AS itself
       FROM pg_roles r WHERE rolname = current_user`,
    [login],
  );
  if (!rows[0]?.itself)
    refuse(
      `staff ${service} signs in to the database as ${login} alone, in no group and without special power.`,
    );
  const { rows: here } = await pool.query<{ open: boolean; signs: boolean }>(
    'SELECT open, signs FROM platform.programs_here()',
  );
  if (!here[0]?.signs)
    refuse(
      `staff ${service} does not start: this database is not one that people sign in to with a passkey.`,
    );
  if (!here[0]!.open)
    refuse(
      `staff ${service} does not start: programs of a company are not open in this database. The owner opens them with a new version of the platform, and no setting does.`,
    );
}
