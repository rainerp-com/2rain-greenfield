-- INTERCO-STOCK-1 (shared with INTERCO-BILL-1): whether sales tax stands in the way of something two of your own
-- companies do with each other. How tax applies between them is not decided, so both refuse while it does.
--   'first', 'second', 'both': which of the two has a registration that has not ended;
--   one that begins later counts, one that ended does not.
--   'document': the paper itself was assessed for tax, also at 0.00, and that assessment was not withdrawn.
--   null: no tax. `entity` and `record` are null where there is no paper.
-- It says nothing to a person: the caller has proved the right in both companies before it asks.
CREATE FUNCTION north_star_internal.companies_taxed(first uuid,second uuid,entity text,record uuid) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH at AS (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e),
    registered AS (SELECT coalesce(bool_or(g.company_id=first),false) AS one,coalesce(bool_or(g.company_id=second),false) AS two
      FROM at JOIN platform.tax_registrations g ON (g.tenant_id,g.environment_id)=(at.t,at.e) AND g.company_id IN (first,second)
      -- The range is half open: it has ended on the day it names. Asked of the earliest day it is anywhere, so that
      -- no company's calendar is needed and nothing passes a few hours too soon.
      WHERE g.effective_to IS NULL OR g.effective_to>(clock_timestamp() AT TIME ZONE 'UTC'-interval '12 hours')::date)
  SELECT CASE WHEN one AND two THEN 'both' WHEN one THEN 'first' WHEN two THEN 'second'
    WHEN record IS NOT NULL AND EXISTS (SELECT FROM at JOIN platform.document_tax_assessments a ON (a.tenant_id,a.environment_id)=(at.t,at.e)
        WHERE (a.document_entity_id,a.record_id)=(entity,record) AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w
          WHERE (w.tenant_id,w.environment_id,w.assessment_id)=(a.tenant_id,a.environment_id,a.assessment_id))) THEN 'document' END
    FROM registered
$$;
REVOKE ALL ON FUNCTION north_star_internal.companies_taxed(uuid,uuid,text,uuid) FROM PUBLIC;
