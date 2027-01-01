-- CHANGE-RULE-SOURCE-1. When a person replaces a rule, the new rule says
-- what to post next. The earlier entry is still held against what its own
-- rule read. Two rules may have the same version on different branches of
-- the release history. Neither the active rule nor a version alone proves
-- which amount, day, currency or dimension an earlier posting read.
--
-- The holder is the exact result of posting_rule_last_entry, with the
-- company of the locked row. The trigger on the change document records
-- the writing transaction (0098), as does the ledger (0519). One and only
-- one receipt of that write must identify the release. Never follow a
-- record ID alone, use the newest receipt or fall back to today's rule.
-- The only caller is the edit guard below. No access to the old rule is
-- granted to the runtime or the module writer.
CREATE FUNCTION north_star_internal.posting_rule_source(
  held platform.ledger_entries, current_rule jsonb
) RETURNS jsonb LANGUAGE plpgsql STABLE STRICT SECURITY INVOKER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE original jsonb; issued uuid; BEGIN
  IF (held.tenant_id,held.environment_id,held.reason_code,held.source_type_id,held.rule_id)
     IS DISTINCT FROM (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
        'postingRule.post'::text,current_rule->>'sourceTypeId',current_rule->>'ruleId') THEN RETURN NULL; END IF;
  -- A second check inside this same press can precede its receipt. This
  -- transaction still holds the release fence of the original post.
  IF held.written_xact=pg_current_xact_id_if_assigned()
    AND held.rule_version=(current_rule->>'version')::integer THEN RETURN current_rule; END IF;
  SELECT d.release_id INTO STRICT issued FROM platform.trust_business_change_documents d
   WHERE (d.tenant_id,d.environment_id,d.writer_xid)=(held.tenant_id,held.environment_id,held.written_xact)
     AND (d.record_type,d.record_id,d.revision)=(held.source_type_id,held.record_id::text,held.source_header_revision)
     AND d.invocation_outcome='SUCCEEDED';
  SELECT r INTO STRICT original FROM jsonb_array_elements(
    north_star_internal.ledger_release_projection(issued,'northstar.compiler:projection-family.query-catalog')
      #>'{postingRules,rules}') r
   WHERE (r->>'sourceTypeId',r->>'ruleId',r->>'version')=(held.source_type_id,held.rule_id,held.rule_version::text)
     AND NOT coalesce((r->>'retired')::boolean,false);
  -- Step IDs follow the names of actions. Keep their actual stages too.
  -- A new destination cannot free a record already posted at the old one.
  IF (original->>'stateFieldId',original->'post',original->'reverse') IS DISTINCT FROM
     (current_rule->>'stateFieldId',current_rule->'post',current_rule->'reverse') THEN RETURN NULL; END IF;
  RETURN original;
  EXCEPTION WHEN no_data_found OR too_many_rows THEN RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.posting_rule_source(platform.ledger_entries,jsonb) FROM PUBLIC;

-- Preserve the released kernel's lock order, grants, post and mirror
-- exactly. Only re-plan an edit of a held record. Read the original IDs in
-- today's physical storage under the same header lock and company. A
-- missing projection, column or receipt fails the existing edit guard.
DO $repair$ DECLARE
  body text := pg_catalog.pg_get_functiondef('platform.posting_rule_step(uuid,text,text,uuid,uuid)'::regprocedure);
  before_edit constant text := $old$  <<plan>> BEGIN
  IF doc.day IS NULL THEN RAISE EXCEPTION 'postingRule.dateMissing'; END IF;$old$;
  with_source constant text := $new$  <<plan>> BEGIN
  IF step = 'edit' THEN
    rule := north_star_internal.posting_rule_source(held,rule);
    IF rule IS NULL OR doc.state IS DISTINCT FROM rule#>>'{post,toStateId}' THEN
      RAISE EXCEPTION 'postingRule.recordPosted'; END IF;
    EXECUTE format('SELECT h.legal_entity_id AS company, h.%I AS day, h.%I::text AS currency FROM north_star_module.%I h'
      ' WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.record_id=$3 AND h.legal_entity_id=$4 AND h.archived_at IS NULL',
      north_star_internal.ledger_bound_column(header, rule->>'dateFieldId'),
      north_star_internal.ledger_bound_column(header, rule->>'currencyFieldId'),
      header->>'physicalTableName') INTO STRICT doc USING t, e, record, written_company; END IF;
  IF doc.day IS NULL THEN RAISE EXCEPTION 'postingRule.dateMissing'; END IF;$new$; BEGIN
  IF cardinality(string_to_array(body,before_edit))<>2 THEN
    RAISE EXCEPTION 'posting rule guard changed before its source check'; END IF;
  EXECUTE replace(body,before_edit,with_source); END $repair$;
