/** NEW-YEAR-1: the month a company's book year begins in, as its calendar says. */
import type { PoolClient } from 'pg';

import { asRuntime } from './record-facts.js';

export const companyBookYear = async (
  client: PoolClient,
  company: string,
): Promise<number> => {
  const { rows } = await asRuntime(client, () =>
    client.query<{ month: number }>(
      'SELECT fiscal_year_start_month::integer AS month FROM platform.business_calendar_read($1::uuid)',
      [company],
    ),
  );
  if (!rows[0]) throw new Error('Company calendar unavailable');
  return rows[0].month;
};
