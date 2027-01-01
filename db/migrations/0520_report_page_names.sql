-- REPORT-PAGE-1. The report reads two fields of the same visibility answer.
-- With an inlined CTE PostgreSQL can run the complete access and record check
-- separately for each field. Keep its result for this row in this statement.
-- The numbered page and the list of differences are already bounded (500, 50).
DO $change$
DECLARE
  body text := pg_catalog.pg_get_functiondef(
    'platform.tax_report_page(uuid,uuid,bigint,text,date,date,jsonb,integer,integer)'::regprocedure);
  source text;
BEGIN
  FOREACH source IN ARRAY ARRAY['named', 'listed_named'] LOOP
    IF length(body) - length(replace(body, '), ' || source || ' AS (', ''))
       IS DISTINCT FROM length('), ' || source || ' AS (') THEN
      RAISE EXCEPTION 'REPORT-PAGE-1: expected one % in the current report', source;
    END IF;
    body := replace(body, '), ' || source || ' AS (', '), ' || source || ' AS MATERIALIZED (');
  END LOOP;
  EXECUTE body;
END;
$change$;
