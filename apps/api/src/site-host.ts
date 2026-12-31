import type pg from 'pg';

import {
  OUTSIDE_LANGUAGES,
  type OutsideLanguage,
} from '../../web/src/outside-words.js';
import type { StaffRealm } from './staff-protocol.js';
import { StaffServicesRefusal } from './staff-services.js';

/**
 * OUTSIDE-1: `staff site-host <company> <host> [language]`, run by the installer
 * on its own login. The only writer of `outside_sites`: which web address
 * belongs to which company. It opens nothing. A company that moves gets its new
 * host by the same command; the host of another company is never taken over.
 */
const refuse = (sentence: string): never => {
  throw new StaffServicesRefusal(`${sentence} Nothing was changed.`);
};

export async function writeSiteHost(
  pool: Pick<pg.Pool, 'query'>,
  realm: Pick<StaffRealm, 'tenantId' | 'environmentId'>,
  company: string | undefined,
  host: string | undefined,
  language: string = 'en',
): Promise<{ readonly host: string; readonly language: OutsideLanguage }> {
  const spoken =
    OUTSIDE_LANGUAGES.find((one) => one === language) ??
    refuse(`The site speaks ${OUTSIDE_LANGUAGES.join(', ')}.`);
  if (
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(company ?? '') ||
    !host ||
    host.length > 253 ||
    !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/u.test(
      host,
    )
  )
    return refuse(
      'staff site-host needs the ID of a company and a host in small letters, such as shop.harbour.test.',
    );
  const scope = [realm.tenantId, realm.environmentId, company];
  const { rows } = await pool.query<{ apart: boolean; there: boolean }>(
    `SELECT north_star_internal.outside_host_apart($4) AS apart,
            coalesce(north_star_internal.outside_company_live(north_star_internal.outside_company(
              platform.document_storage($1, $2)), $1, $2, $3, false), false) AS there`,
    [...scope, host],
  );
  if (!rows[0]!.apart)
    return refuse(
      `${host} stands on or below a domain that passkeys belong to, so a page there could ask for one. Give the site a domain of its own.`,
    );
  if (!rows[0]!.there)
    return refuse('There is no such company here, or it is archived.');
  const written = await pool.query(
    `INSERT INTO platform.outside_sites (tenant_id, environment_id, company_id, host, language)
     SELECT $1, $2, $3, $4, $5 WHERE NOT EXISTS (SELECT FROM platform.outside_sites s
       WHERE s.host = $4 AND (s.tenant_id, s.environment_id, s.company_id) <> ($1, $2, $3))
     ON CONFLICT (tenant_id, environment_id, company_id)
       DO UPDATE SET host = excluded.host, language = excluded.language, written_at = clock_timestamp()`,
    [...scope, host, spoken],
  );
  if (written.rowCount !== 1)
    return refuse(`${host} is the site of another company.`);
  return { host, language: spoken };
}
