/**
 * OUTSIDE-1, the public site: the shop with pictures, lines and links, a host
 * for each of its two companies, written by the installer's command, and the
 * site as `staff site` starts it, on a port of this machine. Hosts and words
 * are made up. Nothing of it is ever started outside a test.
 */
import { execFile } from 'node:child_process';
import { createHash, randomBytes, X509Certificate } from 'node:crypto';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import type { IncomingHttpHeaders } from 'node:http';
import { request } from 'node:https';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import type pg from 'pg';

import { writeSiteHost } from '../../apps/api/src/site-host.js';
import { startSite } from '../../apps/api/src/site-main.js';
import type { PageAnswer, SiteAnswer } from '../../apps/api/src/site-pages.js';
import type { Json } from './outside-door-world.js';
import { jobStage, viewIdOf } from './outside-fixture.js';
import { JOB_NAME, OF_JOB, VIEW, WHAT } from './outside-lines-world.js';
import {
  ALL_VIEW,
  CHANGES_OF_PARTS,
  partsWorld,
} from './outside-parts-world.js';
import { NAME, PRICE, SITE, shopWith, SIZE } from './outside-visitor-world.js';
import { entity, field, JOB, MACHINE, TASK } from './role-reads-fixture.js';

export const WEST = 'shop.harbour.test';
export const EAST = 'shop.eastern.test';
/** A date with a time of a job, of a task and of a machine, each entered with
 * the zone of its place. */
const due = (local: string) => ({
  kind: 'addDateTimeField',
  schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: entity(local) },
  fieldId: field(`${local}_due_back`),
  label: 'Due back',
  required: false,
  zoneSource: { kind: 'perRecordIana', version: 'v1' },
});
export const DUE = {
  job: field(`${JOB}_due_back`),
  task: field(`${TASK}_due_back`),
  machine: field(`${MACHINE}_due_back`),
} as const;
const DUES = 'When it is due';
/** Machines in an order, with a choice and a search. */
export const FIND = 'Find a machine';
export const pageIdOf = (of: Json, title: string) =>
  String(
    (of.outsidePages as Json[]).find((one) => one.title === title)!.pageId,
  );
/** On top of it a page with its parts in an order of its own, words that stand
 * twice among them, and a look. */
export const siteShop = shopWith(
  {
    kind: 'declareCompanyLook',
    accent: 'plum',
    ground: 'warm',
    corners: 'square',
    rows: 'compact',
    mode: 'light',
  },
  ...CHANGES_OF_PARTS,
  ...[JOB, TASK, MACHINE].map(due),
  (now: Json) => ({
    kind: 'declareOutsideView',
    entity: entity(JOB),
    audience: 'everyone',
    title: DUES,
    stages: [jobStage(now, 'Done')],
    fields: [JOB_NAME, DUE.job, `${OF_JOB}>${DUE.machine}`],
    lines: [WHAT, DUE.task],
    // Only with the installer's word for baskets, which only the tests of guests
    // store.
    basket: 'yes',
  }),
  (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    title: DUES,
    parts: [`cards ${viewIdOf(now, DUES)}`],
  }),
  {
    kind: 'declareOutsideView',
    entity: entity(MACHINE),
    audience: 'everyone',
    title: FIND,
    onlyWhen: SITE,
    fields: [NAME, SIZE, SITE, PRICE],
    orderBy: NAME,
    narrowBy: [SIZE],
    search: 'yes',
    basket: 'yes',
  },
  (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    title: FIND,
    parts: [`cards ${viewIdOf(now, FIND)}`],
  }),
  (now: Json) => ({
    kind: 'declareOutsidePage',
    audience: 'everyone',
    title: 'What we do',
    texts: ['# Work and machines', 'Call us before you come.'],
    parts: [
      'text 1',
      'text 2',
      `table ${ALL_VIEW}`,
      `page ${pageIdOf(now, 'Our machines')}`,
      `cards ${viewIdOf(now, 'What we rent')}`,
      `cards ${VIEW}`,
    ],
  }),
);
export const addressOf = (of: Json, title: string) =>
  String(
    (of.outsidePages as Json[]).find((one) => one.title === title)!.address,
  );

export const DUE_VIEW = viewIdOf(siteShop.design, DUES);
export const FIND_VIEW = viewIdOf(siteShop.design, FIND);

const free = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });

export async function siteWorld(admin: pg.Pool, connection: pg.PoolConfig) {
  const w = await partsWorld(admin, connection, siteShop);
  // The tests share one database, and a host is of one company.
  await admin.query('DELETE FROM platform.outside_sites');
  await writeSiteHost(admin, w.scope, w.west, WEST);
  await writeSiteHost(admin, w.scope, w.east, EAST);
  const restoreNumber = async () =>
    (
      await admin.query<{ number: string }>(
        'SELECT restore_generation AS number FROM platform.contact_realms WHERE (tenant_id,environment_id)=($1,$2)',
        [w.scope.tenantId, w.scope.environmentId],
      )
    ).rows[0]!.number;
  const number = await restoreNumber();
  const one = async <T>(sql: string, values: readonly unknown[]) =>
    (await w.visitor.query<{ answer: T }>(sql, [...values])).rows[0]!.answer;
  return {
    ...w,
    number,
    restoreNumber,
    site: (host: string | null = WEST, of: string | null = number) =>
      one<SiteAnswer | null>('SELECT platform.outside_site($1,$2) AS answer', [
        host,
        of,
      ]),
    page: (address: string | null, host: string | null = WEST) =>
      one<PageAnswer | null>('SELECT platform.outside_page($1,$2) AS answer', [
        host,
        address,
      ]),
    /** A backup was put back, and whoever did it gave a new number. */
    restored: async () => {
      await admin.query(
        'UPDATE platform.contact_realms SET restore_generation=gen_random_uuid() WHERE (tenant_id,environment_id)=($1,$2)',
        [w.scope.tenantId, w.scope.environmentId],
      );
      return restoreNumber();
    },
  };
}
export type SiteWorld = Awaited<ReturnType<typeof siteWorld>>;

export interface Got {
  readonly status: number;
  readonly headers: IncomingHttpHeaders;
  readonly body: Buffer;
  readonly text: string;
}
/** The files and settings of a site on a free port of this machine. */
export async function siteFiles(
  connection: pg.PoolConfig,
  restoreNumber: string,
  { host = WEST, settings = {} as NodeJS.ProcessEnv, keyMode = 0o600 } = {},
) {
  const dir = await mkdtemp(join(tmpdir(), 'site-'));
  try {
    const file = (name: string) => join(dir, name);
    await promisify(execFile)('openssl', [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      file('tls-key'),
      '-out',
      file('tls-cert'),
      '-days',
      '1',
      '-subj',
      `/CN=${host}`,
      '-addext',
      `subjectAltName=DNS:${host}`,
    ]);
    const key = randomBytes(32).toString('hex');
    await writeFile(file('site-key'), `1 ${key}\n`, { mode: 0o600 });
    await Promise.all([
      chmod(file('tls-key'), 0o600),
      chmod(file('site-key'), keyMode),
    ]);
    const cert = await readFile(file('tls-cert'));
    const port = await free();
    const environment = {
      SITE_ORIGIN: `https://${host}:${String(port)}`,
      SITE_RESTORE_NUMBER: restoreNumber,
      SITE_TLS_KEY_FILE: file('tls-key'),
      SITE_TLS_CERT_FILE: file('tls-cert'),
      SITE_KEY_FILE: file('site-key'),
      SITE_VISITOR_DATABASE_URL: `postgresql://north_star_visitor@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
      STAFF_RP_ID: 'localhost',
      CONTACT_RP_ID: 'door.test',
      ...settings,
    };
    return {
      origin: environment.SITE_ORIGIN,
      environment,
      key,
      cert,
      port,
      remove: () => rm(dir, { recursive: true }),
    };
  } catch (error) {
    await rm(dir, { recursive: true });
    throw error;
  }
}
/** The site as a process starts it, with its own files and its own login. */
export async function startedSite(...given: Parameters<typeof siteFiles>) {
  const { origin, environment, key, cert, port, remove } = await siteFiles(
    ...given,
  );
  const { hostname, host } = new URL(origin);
  try {
    const started = await startSite(environment);
    return {
      origin,
      environment,
      key,
      spki: createHash('sha256')
        .update(
          new X509Certificate(cert).publicKey.export({
            type: 'spki',
            format: 'der',
          }),
        )
        .digest('base64'),
      /** `form`: pressed on a page of this site, unless `headers` say another. */
      get: (
        path: string,
        headers: Record<string, string> = {},
        form?: Record<string, string>,
      ) =>
        new Promise<Got>((resolve, reject) => {
          request(
            {
              ...(form && { method: 'POST' }),
              host: '127.0.0.1',
              port,
              path,
              ca: cert,
              servername: hostname,
              headers: {
                host,
                ...(form && {
                  origin,
                  'sec-fetch-site': 'same-origin',
                  'content-type': 'application/x-www-form-urlencoded',
                }),
                ...headers,
              },
            },
            (res) => {
              const chunks: Buffer[] = [];
              res.on('data', (chunk: Buffer) => chunks.push(chunk));
              res.on('error', reject);
              res.on('end', () => {
                const body = Buffer.concat(chunks);
                resolve({
                  status: res.statusCode!,
                  headers: { ...res.headers, date: undefined },
                  body,
                  text: body.toString('utf8'),
                });
              });
            },
          )
            .on('error', reject)
            .end(form && new URLSearchParams(form).toString());
        }),
      stop: async () => {
        await started.stop();
        await remove();
      },
    };
  } catch (error) {
    await remove();
    throw error;
  }
}
export const linksIn = (html: string, kind: 'p' | 'r'): readonly string[] =>
  [...html.matchAll(/(?:href|src)="([^"]*)"/gu)]
    .map(([, to]) => to!)
    .filter((to) => to.startsWith(`/${kind}/`));
