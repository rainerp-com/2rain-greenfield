import type { PoolClient } from 'pg';
import type { CompanyCivilDays } from '../../runtime/src/civil-date.js';
import { civilDaysOf } from './runtime-logins.js';

export async function readCompanyCivilDays(
  client: PoolClient,
  company: string,
  instant: Date,
  offsets: readonly number[],
): Promise<CompanyCivilDays> {
  const result = await client.query<{
    day_offset: number;
    day: string;
    starts_at: Date;
  }>(
    `SELECT day_offset, day::text, starts_at FROM ${civilDaysOf(client)}($1::uuid,$2::timestamptz,$3::int[])`,
    [company, instant.toISOString(), offsets],
  );
  return new Map(
    result.rows.map((r) => [
      r.day_offset,
      { day: r.day, start: r.starts_at.toISOString() },
    ]),
  );
}
