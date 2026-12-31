import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:https';
import { pathToFileURL } from 'node:url';

import pg from 'pg';

import { survivePoolClientErrors } from '../../../packages/postgres-provider/src/pool-client-errors.js';
import { canonicalAddress, clientAddressOf } from './client-address.js';
import { isDatabaseSetting } from './database-settings.js';
import { readSiteKeys, siteAddresses, SiteKeyRefusal } from './site-address.js';
import type { SiteGuests } from './site-guest.js';
import { siteHandler, type SiteReader } from './site-http.js';
import { siteGate } from './site-limits.js';
import { boundServer, serverTimes, SITE_CONNECTIONS } from './site-server.js';
import { SITE_SETTINGS, type SiteSetting } from './site-settings.js';

/**
 * OUTSIDE-1, `staff site`: the public site of one company, a process of its own
 * with the visitor's login, which reads, and the guest's beside it where the site
 * keeps baskets, and nothing else. It is started from this file, so
 * that nothing of the application for staff is ever loaded beside what strangers
 * reach: `test/unit/site.test.ts` holds the closed list of what is.
 *
 * No installation starts it. Its logins have no password until somebody sets one.
 */
export class SiteRefusal extends Error {
  override readonly name = 'SiteRefusal';
}
const refuse = (sentence: string): never => {
  throw new SiteRefusal(sentence);
};
const setting = (environment: NodeJS.ProcessEnv, name: SiteSetting): string => {
  const value = environment[name]?.trim();
  return value ? value : refuse(`The site needs the setting ${name}.`);
};

/** A passkey belongs to a domain and to every host below it. */
export const underPasskey = (host: string, domain: string): boolean =>
  host === domain.toLowerCase() || host.endsWith(`.${domain.toLowerCase()}`);

export interface SiteSettings {
  readonly origin: URL;
  readonly restoreNumber: string;
  /** Our own servers in front: only they may say who asks. */
  readonly proxies: ReadonlySet<string>;
}
/** What must hold before a database is asked. */
export function siteSettings(environment: NodeJS.ProcessEnv): SiteSettings {
  const beside = Object.keys(environment)
    .filter(
      (key) =>
        environment[key] !== undefined &&
        isDatabaseSetting(key) &&
        !(SITE_SETTINGS as readonly string[]).includes(key),
    )
    .sort();
  if (beside.length)
    return refuse(
      `The site does not start while its environment holds ${beside.join(', ')}. Run it under an account of its own, with its own settings alone.`,
    );
  const text = setting(environment, 'SITE_ORIGIN');
  const origin = URL.canParse(text) ? new URL(text) : null;
  if (origin?.protocol !== 'https:' || origin.origin !== text)
    return refuse(
      'SITE_ORIGIN is the address of the site alone, such as https://shop.harbour.test.',
    );
  for (const domain of [
    setting(environment, 'STAFF_RP_ID'),
    environment.CONTACT_RP_ID?.trim(),
  ])
    if (domain && underPasskey(origin.hostname, domain))
      return refuse(
        'The site stands on or below a domain that passkeys belong to, so a page there could ask for one. Give it a domain of its own.',
      );
  const restoreNumber = setting(environment, 'SITE_RESTORE_NUMBER');
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(restoreNumber))
    return refuse('SITE_RESTORE_NUMBER is no restore number.');
  const proxies = (environment.SITE_PROXY_ADDRESSES ?? '')
    .split(',')
    .map((one) => one.trim())
    .filter(Boolean)
    .map(
      (one) =>
        canonicalAddress(one) ??
        refuse(
          'SITE_PROXY_ADDRESSES is a list of IP addresses with commas between.',
        ),
    );
  return { origin, restoreNumber, proxies: new Set(proxies) };
}

/** That a login of the site is itself, in no group and without special power. */
async function assertItself(
  pool: Pick<pg.Pool, 'query'>,
  login: 'north_star_guest' | 'north_star_visitor',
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
      `The site signs in to the database as ${login} alone, in no group and without special power.`,
    );
}
/** That each login is itself, and that the database knows this host under this
 * restore number. */
export async function assertSiteLogin(
  pool: Pick<pg.Pool, 'query'>,
  { origin, restoreNumber }: SiteSettings,
  guests?: Pick<pg.Pool, 'query'>,
): Promise<void> {
  await assertItself(pool, 'north_star_visitor');
  if (guests) await assertItself(guests, 'north_star_guest');
  const { rows: site } = await pool.query<{ known: boolean }>(
    'SELECT platform.outside_site($1, $2) IS NOT NULL AS known',
    [origin.hostname, restoreNumber],
  );
  if (!site[0]?.known)
    refuse(
      'The database does not know this site under this restore number. After a backup was put back the number is a new one.',
    );
}

/** `left`: the milliseconds that this answer still has. The database itself
 * ends a question after them, so that a place that is given back is free. An
 * error says whether the question was sent (`sent`): each is one statement, so
 * what the database refuses was not done. */
const asking =
  (pool: Pick<pg.Pool, 'connect'>, left: () => number) =>
  async <T>(call: string, values: readonly unknown[]): Promise<T | null> => {
    const client = await pool.connect();
    let sent = false;
    try {
      const ms = Math.floor(left());
      if (ms < 1) throw Object.assign(new Error('too long'), { code: 'LATE' });
      await client.query(`SET statement_timeout = ${String(ms)}`);
      sent = true;
      const { rows } = await client.query<{ answer: T | null }>(
        `SELECT platform.${call} AS answer`,
        [...values],
      );
      client.release();
      return rows[0]!.answer;
    } catch (error) {
      client.release(true);
      throw Object.assign(error as Error, { sent });
    }
  };
export function siteReader(
  pool: Pick<pg.Pool, 'connect'>,
  { origin, restoreNumber }: SiteSettings,
  left: () => number,
): SiteReader {
  const ask = asking(pool, left);
  return {
    site: () => ask('outside_site($1, $2)', [origin.hostname, restoreNumber]),
    page: (address) => ask('outside_page($1, $2)', [origin.hostname, address]),
    records: (door, view, after, asked) =>
      ask('outside_records($1, $2, $3, $4)', [door, view, after, asked]),
    record: (door, view, record) =>
      ask('outside_record($1, $2, $3)', [door, view, record]),
    picture: (door, view, record, field) =>
      ask('outside_picture($1, $2, $3, $4)', [door, view, record, field]),
  };
}

/** The same for the four functions of the guest's login. The key goes to the
 * database as it is, which keeps its digest alone and logs neither. */
export function siteGuests(
  pool: Pick<pg.Pool, 'connect'>,
  { origin: { hostname }, restoreNumber }: SiteSettings,
  left: () => number,
): SiteGuests {
  const ask = asking(pool, left);
  const said = async (call: string, values: readonly unknown[]) =>
    (await ask<Awaited<ReturnType<SiteGuests['begin']>>>(call, values)) ??
    'none';
  return {
    begin: (key, view, record) =>
      said('guest_begin($1, $2, $3, $4, $5)', [
        hostname,
        restoreNumber,
        key,
        view,
        record,
      ]),
    keep: (key, view, record, many) =>
      said('guest_keep($1, $2, $3, $4, $5, $6)', [
        hostname,
        restoreNumber,
        key,
        view,
        record,
        many,
      ]),
    kept: (key) =>
      ask('guest_kept($1, $2, $3)', [hostname, restoreNumber, key]),
    empty: async (key) => {
      await ask('guest_empty($1, $2)', [hostname, key]);
    },
  };
}

/** `most`: one connection less than the login has, for a start beside a stop. */
export const sitePool = (connection: pg.PoolConfig, most = 5): pg.Pool =>
  survivePoolClientErrors(
    new pg.Pool({
      ...connection,
      max: most,
      statement_timeout: 2_000,
      // And where the database does not answer at all, not even that it is late.
      query_timeout: 2_500,
      connectionTimeoutMillis: 2_000,
      idleTimeoutMillis: 30_000,
      // The staff worker ends a session of this login after five minutes.
      maxLifetimeSeconds: 240,
    }),
  );

/** Says of each file that holds a key whether others than the account of the site
 * can read it. */
async function sayOpenKeys(environment: NodeJS.ProcessEnv): Promise<void> {
  for (const name of ['SITE_TLS_KEY_FILE', 'SITE_KEY_FILE'] as const)
    if ((await stat(setting(environment, name))).mode & 0o077)
      process.stderr.write(
        `The file of ${name} can be read by others than the account of the site. Let that account alone read it.\n`,
      );
}

/** Starts it; `stop` ends it. */
export async function startSite(environment: NodeJS.ProcessEnv): Promise<{
  readonly stop: () => Promise<void>;
}> {
  const settings = siteSettings(environment);
  const [key, cert, keys] = await Promise.all(
    (['SITE_TLS_KEY_FILE', 'SITE_TLS_CERT_FILE', 'SITE_KEY_FILE'] as const).map(
      (name) => readFile(setting(environment, name)),
    ),
  );
  await sayOpenKeys(environment);
  const siteKeys = readSiteKeys(keys!.toString('utf8'), Date.now());
  const pool = sitePool({
    connectionString: setting(environment, 'SITE_VISITOR_DATABASE_URL'),
  });
  // The guest's login has four connections.
  const guestUrl = environment.SITE_GUEST_DATABASE_URL?.trim();
  const guests = guestUrl
    ? sitePool({ connectionString: guestUrl }, 3)
    : undefined;
  const ended = () => Promise.all([pool.end(), guests?.end()]);
  try {
    await assertSiteLogin(pool, settings, guests);
    const { origin, proxies } = settings;
    const server = createServer(
      { ...serverTimes(), key: key!, cert: cert! },
      siteHandler({
        host: origin.host,
        reader: (left) => siteReader(pool, settings, left),
        ...(guests && {
          guests: (left) => siteGuests(guests, settings, left),
        }),
        addresses: siteAddresses(siteKeys, origin.hostname, Date.now),
        gate: siteGate(),
        from: clientAddressOf(proxies),
        takenMs: SITE_CONNECTIONS.takenMs,
        failed: (code) =>
          process.stderr.write(
            `SITE_READ_FAILED ${JSON.stringify({ code })}\n`,
          ),
      }),
    );
    const { stop } = boundServer(server, proxies);
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(
        Number(origin.port || 443),
        environment.SITE_BIND_ADDRESS?.trim() || '127.0.0.1',
        resolve,
      );
    });
    return {
      stop: async () => {
        await stop();
        await ended();
      },
    };
  } catch (error) {
    await ended();
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  startSite(process.env).then(
    ({ stop }) => {
      process.stdout.write('SITE_STARTED\n');
      for (const signal of ['SIGINT', 'SIGTERM'] as const)
        process.once(signal, () => void stop());
    },
    (error: unknown) => {
      // A refusal names a setting and never what it holds.
      process.stderr.write(
        error instanceof SiteRefusal || error instanceof SiteKeyRefusal
          ? `${error.message}\n`
          : 'The site did not start. Check its settings, its files and its database login.\n',
      );
      process.exitCode = 1;
    },
  );
