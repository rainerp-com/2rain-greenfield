/**
 * The company's own day, set by a test: every other thing its calendar says
 * stays as it is stored. A company without a row here keeps the calendar's day.
 */
import type pg from 'pg';

export async function companyDays(admin: pg.Pool) {
  await admin.query(
    `CREATE TABLE public.test_company_days (company uuid PRIMARY KEY, day date NOT NULL);
     GRANT SELECT ON public.test_company_days TO PUBLIC;
     ALTER FUNCTION platform.business_calendar_read(uuid) RENAME TO business_calendar_read_stored;
     CREATE FUNCTION platform.business_calendar_read(company uuid)
     RETURNS TABLE (calendar_id uuid, version integer, effective_from timestamptz, time_zone text,
       business_day_boundary time without time zone, week_start smallint, fiscal_year_start_month smallint,
       business_day date)
     LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
       SELECT c.calendar_id, c.version, c.effective_from, c.time_zone, c.business_day_boundary, c.week_start,
              c.fiscal_year_start_month,
              coalesce((SELECT d.day FROM public.test_company_days d WHERE d.company = $1), c.business_day)
         FROM platform.business_calendar_read_stored($1) c $$;
     GRANT EXECUTE ON FUNCTION platform.business_calendar_read(uuid) TO PUBLIC;`,
  );
  return (company: string, day: string) =>
    admin.query(
      `INSERT INTO public.test_company_days VALUES ($1, $2)
       ON CONFLICT (company) DO UPDATE SET day = EXCLUDED.day`,
      [company, day],
    );
}
