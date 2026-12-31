-- RECORD-TREE-4: which records ever stood in this one. Every change of a link has left its change document since the
-- first day, but a document is found only by the record that changed (0097), never by the records it names. This index
-- finds it by those: every value before and after that is the ID of a record, but for the company a new record names.
-- It is built of the database's own functions. No second table: the documents stay the only truth.
CREATE INDEX trust_business_change_documents_named_idx ON platform.trust_business_change_documents USING gin
  (jsonb_path_query_array(changes, '$[*] ? (@.fieldId != "legalEntityId").*.value ? (@ like_regex "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$" flag "i")'))
  WITH (fastupdate = off);

-- The records of these types whose documents say that one of these links (as a document writes them) led to `named`, or
-- away from it: the last moved first, `most` at the most. An ID that was sent in capitals stands so in its document.
-- Row security lets a login use such an index only through a function. It tells types and IDs alone, of the trusted
-- tenant and environment, which the login may read there anyway; who may see which of them is asked of each record
-- afterwards. Its text of the picked-out IDs is the index's, letter for letter: a test holds the two together.
CREATE FUNCTION north_star_internal.records_once_linked(named uuid, types text[], links text[], most integer)
RETURNS TABLE (record_type text, record_id text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
-- An owner that row security would filter errors here rather than answering "none".
SET row_security = off AS $$
DECLARE
  t uuid := nullif(current_setting('north_star.tenant_id', true), '')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id', true), '')::uuid; BEGIN
  IF t IS NULL OR e IS NULL OR nullif(current_setting('north_star.principal_id', true), '') IS NULL THEN
    RAISE EXCEPTION 'module.trustedScopeRequired'; END IF;
  RETURN QUERY SELECT d.record_type, d.record_id
    FROM platform.trust_business_change_documents d
   WHERE jsonb_path_query_array(d.changes, '$[*] ? (@.fieldId != "legalEntityId").*.value ? (@ like_regex "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$" flag "i")')
         ?| ARRAY[named::text, upper(named::text)]
     AND d.tenant_id = t AND d.environment_id = e AND d.invocation_outcome = 'SUCCEEDED' AND d.record_type = ANY(types)
     AND EXISTS (SELECT FROM jsonb_array_elements(d.changes) c WHERE c->>'fieldId' = ANY(links)
           AND named::text IN (lower(c#>>'{newState,value}'), lower(c#>>'{oldState,value}')))
   GROUP BY d.record_type, d.record_id
   ORDER BY max(d.stored_order) DESC LIMIT most; END $$;
REVOKE ALL ON FUNCTION north_star_internal.records_once_linked(uuid, text[], text[], integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.records_once_linked(uuid, text[], text[], integer) TO north_star_runtime;
