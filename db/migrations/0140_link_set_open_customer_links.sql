-- LINK-SET-LATER S2 (docs/design-notes/LINK-SET-LATER.md §3.5, §4, P5, A1b):
-- how many open customer links on one record stop working if one of its links
-- is set, changed or cleared. The set operation is always confirmed by a person;
-- this count is the disclosure that person reads first ("1 open customer link for
-- this record stops working if you change this").
--
-- Keyed on the RECORD, not only the contact link (A1b): a set bumps the record
-- revision and a decide link re-checks the revision (0127 contact_decide), so a set
-- on ANY link of the type kills an open decide link. A view or submit-files link
-- checks only its contact (0116 contact_live_grant), so it is counted only when the
-- link being set is that definition's contact link. Any other purpose (sign, and
-- any purpose added later) is counted on every set: over-telling is safe, under-
-- telling is the silent harm.
--
-- Independent of the caller's issue permission (contact_outstanding_grants returns
-- rows only to people who may issue, 0116): a person who may change the record's
-- links sees the count without the right to issue. The caller (the runtime) checks
-- the set operation's own permission first; here the principal must hold a live
-- membership in the record's company. Only a number leaves the function.
--
-- The FUNCTION takes no lock: no row lock and no advisory lock (staff_observed_time
-- takes one), so the function itself never joins decide's lock order (account, grant,
-- record; 0127). Its caller reads the record under a share lock, like any record read.
-- A grant issued or redeemed after the count is read is the accepted race of note §3.5.

-- Which open links a set stops: the contact link's own definitions always; any
-- purpose other than view and submit-files on every set (decide checks the revision).
CREATE FUNCTION platform.contact_link_stops_on_set(link jsonb,relation text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT link->>'contactRelationId'=relation OR coalesce(link #>> '{purpose,kind}','') NOT IN ('view','submitFiles')
$$;
REVOKE ALL ON FUNCTION platform.contact_link_stops_on_set(jsonb,text) FROM PUBLIC;

CREATE FUNCTION platform.contact_open_link_count(co uuid,entity text,record_key uuid,relation text)
RETURNS integer LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT count(*)::integer FROM platform.document_identity() i
    JOIN platform.active_release_pointers p USING(tenant_id,environment_id)
    JOIN platform.contact_grants g USING(tenant_id,environment_id,release_id,fence)
    JOIN platform.contact_realms r USING(tenant_id,environment_id,restore_generation)
    JOIN platform.contact_accounts a USING(tenant_id,environment_id,company_id,account_id,generation)
    CROSS JOIN LATERAL (SELECT d FROM jsonb_array_elements(platform.document_app(i.tenant_id,i.environment_id,p.release_id)
      ->'customerLinks') d WHERE d->>'definitionId'=g.definition_id AND d->>'entityId'=g.entity_id) link
    WHERE (g.company_id,g.entity_id,g.record_id)=(co,entity,record_key)
      AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp()
      AND platform.contact_link_stops_on_set(link.d,relation)
      AND EXISTS(SELECT FROM platform.current_policy_memberships m WHERE
        (m.tenant_id,m.environment_id,m.principal_id)=(i.tenant_id,i.environment_id,i.principal_id)
        AND m.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id=co))
$$;
REVOKE ALL ON FUNCTION platform.contact_open_link_count(uuid,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.contact_open_link_count(uuid,text,uuid,text) TO north_star_runtime;
